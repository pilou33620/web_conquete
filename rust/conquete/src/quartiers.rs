//! Les règles des quartiers (SPEC-QUARTIERS.md) sur les cartes de France et du monde : prise quartier par quartier, terrain,
//! pillage et ruines, besoins des habitants, villes en automatique. Les autres cartes gardent leurs règles (`actif`).
//!
//! L'état tient dans la place : `qcase` {chaîne: hexagone}, `qb` {chaîne: bonus du terrain}, `qr` {chaîne: 1} en ruine,
//! `qp` {chaîne: occupant} pris par l'assiégeant (ne vaut que tant que ce siège dure : voir `pris`), `auto` (absent : oui, sauf capitale).
use std::collections::HashSet;

use crate::cities as CT;
use crate::engine::{marine as M, Game};
use crate::py::{self, Val};
use crate::{dict, list};
use crate::rules as R;
use crate::turns as TT;

pub fn actif(g: &Game) -> bool {
    matches!(g.geo.version, crate::geo::VERSION_FRANCE | crate::geo::VERSION_MONDE)
}

/// Quartiers autour du centre-ville selon la population : (à partir de, nom, nombre). La capitale d'un camp en a deux de plus.
pub const PALIERS: [(f64, &str, i64); 4] = [(0.0, "Bourg", 1), (5000.0, "Ville", 2), (20000.0, "Grande ville", 3), (60000.0, "Métropole", 4)];
pub const CAPITALE_PLUS: i64 = 2;
/// Défense du centre-ville en moins par quartier pris, et au plus.
pub const DEFENSE_PAR_QUARTIER: f64 = 0.1;
pub const DEFENSE_MAX: f64 = 0.5;
/// Un seul coup de main par armée et par tour (jours).
const REPOS: f64 = 25.0;

fn palier(n: &Val) -> usize {
    let pop = n.get_or("pop", 0).f();
    PALIERS.iter().rposition(|p| pop >= p.0).unwrap_or(0)
}
pub fn slot_count(g: &Game, n: &Val) -> i64 {
    PALIERS[palier(n)].2 + if g.geo.nodes.at(n.at("id")).at_is("type", "capitale") { CAPITALE_PLUS } else { 0 }
}

// ------------------------------------------------------------------ hexagones du plateau (web/js/hex/grille.js : Grille, pas de 4 cases)

const PAS: f64 = 4.0;
fn grille(g: &Game) -> (i64, i64, f64) {
    let h = 1.5 * PAS / 3f64.sqrt(); // d'une ligne à l'autre
    ((g.geo.W as f64 / PAS).floor() as i64 + 1, (g.geo.H as f64 / h).floor() as i64 + 1, h)
}
fn centre(g: &Game, k: i64) -> (f64, f64) {
    let (cols, _, h) = grille(g);
    let (c, r) = (k % cols, k / cols);
    (PAS * (c as f64 + 0.5 * (r & 1) as f64), h * r as f64)
}
/// L'hexagone sous un point de la carte (le centre le plus proche), ou −1 hors de la grille.
pub fn hexagone(g: &Game, x: f64, y: f64) -> i64 {
    let (cols, rows, h) = grille(g);
    let r0 = (y / h).floor() as i64;
    let mut best = (f64::INFINITY, -1);
    for r in r0..=r0 + 1 {
        let c = (x / PAS - 0.5 * (r & 1) as f64).round() as i64;
        let (dx, dy) = (PAS * (c as f64 + 0.5 * (r & 1) as f64) - x, h * r as f64 - y);
        let d = dx * dx + dy * dy;
        if d < best.0 {
            best = (d, if c < 0 || r < 0 || c >= cols || r >= rows { -1 } else { r * cols + c });
        }
    }
    best.1
}
fn voisins(g: &Game, k: i64) -> Vec<i64> {
    let (cols, rows, _) = grille(g);
    let (c, r) = (k % cols, k / cols);
    let d = r & 1; // (lignes impaires décalées d'un demi-hexagone)
    [(c - 1, r), (c + 1, r), (c - 1 + d, r - 1), (c + d, r - 1), (c - 1 + d, r + 1), (c + d, r + 1)]
        .into_iter()
        .filter(|&(c, r)| c >= 0 && r >= 0 && c < cols && r < rows)
        .map(|(c, r)| r * cols + c)
        .collect()
}
/// Ce que porte un hexagone : surtout de l'eau, une rivière y passe, son terrain le plus répandu.
fn sol(g: &Game, k: i64) -> (bool, bool, i64) {
    let (x, y) = centre(g, k);
    let (mut n, mut eau, mut riv) = ([0u8; 16], 0, false);
    for j in -2..=2 {
        for i in -2..=2 {
            let (px, py) = ((x.floor() + i as f64) + 0.5, (y.floor() + j as f64) + 0.5);
            if hexagone(g, px, py) != k {
                continue;
            }
            let t = g.geo.terrain_at(px, py);
            if t <= 1 { eau += 1 } else { n[(t as usize).min(15)] += 1 }
            let c = g.geo.cell(px, py);
            riv |= c >= 0 && g.geo.river[c as usize] > 0;
        }
    }
    let t = (2..16).max_by_key(|&t| (n[t], -(t as i64))).unwrap_or(2);
    (eau >= n.iter().map(|&v| v as i32).sum::<i32>(), riv, t as i64)
}
/// Ce que le terrain ajoute à un quartier : (part de ses effets en plus ou en moins, pourquoi).
pub fn terrain(g: &Game, k: i64, chain: &str) -> (f64, &'static str) {
    let q = CT::quartier_de(chain);
    let (_, riv, t) = sol(g, k);
    let autour: Vec<_> = voisins(g, k).into_iter().map(|v| sol(g, v)).collect();
    let (riviere, eau) = (riv || autour.iter().any(|s| s.1), autour.iter().any(|s| s.0));
    // (terrains : 2 plaine, 3 forêt, 5 marais, 6 collines, 7 et 8 montagne, 10 vigne)
    match q {
        "port" => if eau { (0.15, "Au bord de l’eau") } else { (0.0, "") },
        _ if t == 5 => (-0.2, "Marais malsains"),
        "industrie" if riviere => (0.25, "La rivière fait tourner les roues"),
        "industrie" if t == 3 => (0.1, "Le bois est tout près"),
        "camp" if (6..=8).contains(&t) => (0.2, "Sur les hauteurs"),
        "commerce" if riviere => (0.15, "Les bateliers y accostent"),
        "commerce" | "residentiel" if t == 2 || t == 10 => (0.1, "En terrain plat"),
        "culte" | "campus" if t == 2 || t == 6 => (0.1, "Un bel emplacement"),
        _ => (0.0, ""),
    }
}

/// Les hexagones déjà pris : centres des places et quartiers bâtis.
fn occupes(g: &Game) -> HashSet<i64> {
    let mut s: HashSet<i64> = g.geo.nodes.iter().map(|n| hexagone(g, n.atf("x"), n.atf("y"))).collect();
    for n in g.nodes.iter() {
        if n.has("qcase") {
            s.extend(n.at("qcase").values().into_iter().map(|v| v.i()));
        }
    }
    s
}
/// Les hexagones où bâtir ce quartier : libres, à terre, d'un seul tenant avec la ville ; [(hexagone, bonus, pourquoi)], les meilleurs d'abord.
pub fn cases(g: &Game, n: &Val, chain: &str, pris: &HashSet<i64>) -> Vec<(i64, f64, &'static str)> {
    let gn = g.geo.nodes.at(n.at("id"));
    let c = hexagone(g, gn.atf("x"), gn.atf("y"));
    if c < 0 {
        return vec![];
    }
    // (d'un seul tenant : contre le centre, puis contre un quartier déjà bâti, dans la même enceinte)
    let mut tous = voisins(g, c);
    let qcase = n.get("qcase");
    for s in if qcase.truthy() { qcase.values() } else { vec![] } {
        for w in voisins(g, s.i()) {
            if w != c && !tous.contains(&w) {
                tous.push(w);
            }
        }
    }
    let mut l: Vec<_> = tous
        .into_iter()
        .enumerate()
        .filter(|(_, k)| !pris.contains(k) && { let s = sol(g, *k); !s.0 && !s.1 }) // (une rivière garde son lit)
        .map(|(i, k)| { let (b, w) = terrain(g, k, chain); (i, k, b, w) })
        .collect();
    // (à égalité, contre le centre-ville)
    l.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap().then(a.0.cmp(&b.0)));
    l.into_iter().map(|(_, k, b, w)| (k, b, w)).collect()
}
pub fn cases_libres(g: &Game, nid: i64, chain: &str) -> Vec<(i64, f64, &'static str)> {
    cases(g, &g.nodes.at(nid), chain, &occupes(g))
}
/// Donne son hexagone à un quartier : celui du joueur s'il est permis, sinon le meilleur.
fn poser(g: &Game, n: &Val, chain: &str, case: Option<i64>, pris: &mut HashSet<i64>) {
    let l = cases(g, n, chain, pris);
    let Some(&(k, b, _)) = case.and_then(|c| l.iter().find(|x| x.0 == c)).or(l.first()) else { return };
    pris.insert(k);
    n.setdefault("qcase", dict! {}).set(chain, k);
    if b != 0.0 {
        n.setdefault("qb", dict! {}).set(chain, b);
    }
}
pub fn poser_en(g: &Game, n: &Val, chain: &str, case: &Val) {
    poser(g, n, chain, if case.is_int() { Some(case.i()) } else { None }, &mut occupes(g));
}
/// Un quartier démoli : son hexagone est libéré.
pub fn oublier(n: &Val, chain: &str) {
    for k in ["qcase", "qb", "qr", "qp"] {
        if n.has(k) {
            n.at(k).pop(chain);
        }
    }
}

/// Au début d'une partie, les villes ont déjà leurs premiers quartiers, par la vie du lieu : le port, la spécialité, le marché…
/// Un village n'a que son bourg : la carte reste lisible.
pub fn fonder(g: &mut Game) {
    let mut pris = occupes(g);
    for n in g.nodes.iter() {
        let nid = n.ati("id");
        let typ = g.geo.nodes.at(nid).ats("type");
        let (nb, l): (i64, &[&str]) = match typ.as_str() {
            "capitale" => (4, &["port", "quai", "marche", "eglise", "caserne", "atelier"]),
            "ville" => ((slot_count(g, &n) + 1) / 2, &["port", "specialite", "quai", "marche", "eglise"]),
            "fort" => (1, &["caserne"]),
            _ => continue,
        };
        let s = CT::slots(&n);
        for &c in l {
            if (s.len() as i64) < nb && CT::fits(g, nid, c) && !(c == "quai" && s.has("port")) {
                s.set(c, 1);
                CT::_milice(&n, c, 0, 1);
                poser(g, &n, c, None, &mut pris);
            }
        }
    }
}

// ------------------------------------------------------------------ quartiers pris, en ruine

fn siege_par(n: &Val) -> Option<String> {
    let s = n.get("siege");
    if s.truthy() && !s.getb("occupy") { Some(s.ats("by")) } else { None }
}
/// Les quartiers aux mains de l'assiégeant.
pub fn pris(n: &Val) -> Vec<String> {
    let qp = n.get("qp");
    if !qp.truthy() {
        return vec![];
    }
    let Some(by) = siege_par(n) else { return vec![] };
    qp.items().into_iter().filter(|(_, o)| *o == by.as_str()).map(|(c, _)| c.string()).collect()
}
/// L'armée assiège une ville dont elle tient un quartier debout : elle y loge et s'y nourrit (un quartier brûlé ne nourrit personne).
pub fn loge(g: &Game, a: &Val) -> bool {
    if !actif(g) || a.at("at_node").is_none() {
        return false;
    }
    let n = g.nodes.at(a.at("at_node"));
    siege_par(&n).is_some_and(|o| a.at("owner") == o.as_str()) && pris(&n).iter().any(|c| !ruine(&n, c))
}
pub fn ruine(n: &Val, chain: &str) -> bool {
    n.has("qr") && n.at("qr").has(chain)
}
/// Le quartier sert-il encore son maître ?
pub fn sert(n: &Val, chain: &str) -> bool {
    !ruine(n, chain) && !(n.getb("qp") && pris(n).iter().any(|c| c == chain))
}
/// Les quartiers achevés que l'assiégeant n'a pas encore, les plus riches d'abord : (chaîne, niveau).
pub fn a_prendre(n: &Val) -> Vec<(String, i64)> {
    let deja = pris(n);
    let l: Vec<_> = CT::slots(n).items().into_iter().map(|(c, l)| (c.string(), l.i())).filter(|(c, l)| *l > 0 && !deja.contains(c)).collect();
    py::sorted_by_key(l, |(c, l)| (ruine(n, c), -l))
}
/// Ce qui reste de la défense du centre-ville, ses quartiers perdus.
pub fn defense_k(n: &Val) -> f64 {
    if !n.getb("qp") {
        return 1.0;
    }
    1.0 - (pris(n).len() as f64 * DEFENSE_PAR_QUARTIER).min(DEFENSE_MAX)
}

/// Ce qu'un quartier livre à qui le prend (le double s'il le brûle), selon ce qu'on y trouve.
pub fn butin(chain: &str, lvl: i64) -> Val {
    let l = lvl.max(1);
    match CT::quartier_de(chain) {
        "commerce" => dict! {"livres" => 90 * l},
        "industrie" => dict! {"fer" => 30 * l, "outils" => 12 * l},
        "camp" => dict! {"armes" => 60 * l},
        "port" => dict! {"livres" => 60 * l, "vivres" => 40 * l},
        "campus" => dict! {"livres" => 50 * l},
        "culte" => dict! {"livres" => 40 * l},
        _ => dict! {"vivres" => 70 * l},
    }
}
fn encaisser(g: &Game, code: &str, b: &Val) {
    if g.factions.has(code) {
        for (k, v) in b.items() {
            g.factions.at(code).at("res").inc(&k, &v);
        }
    }
}
fn butin_txt(b: &Val) -> String {
    b.items().into_iter().map(|(k, v)| format!("{v} {}", R::RES_LABEL().get_or(&k, &k).s().to_lowercase())).collect::<Vec<_>>().join(", ")
}
/// Ce que rapportent par jour à `code` les quartiers qu'il occupe chez les autres.
pub fn detourne(g: &Game, code: &str) -> Val {
    let tot = dict! {};
    if !actif(g) {
        return tot;
    }
    for n in g.nodes.iter() {
        if !n.getb("qp") || siege_par(&n).as_deref() != Some(code) {
            continue;
        }
        let sk = CT::SIZE_K().atf(g.geo.nodes.at(n.at("id")).at("type"));
        for c in pris(&n) {
            if ruine(&n, &c) {
                continue;
            }
            let l = CT::niveau(&n, &c).max(1);
            let fx = CT::CHAINS().at(&c).at("levels").at(l - 1).at("fx");
            CT::_add(&tot, &Val::dict_from(CT::PROD().iter().filter(|r| fx.has(r)).map(|r| (r.clone(), fx.at(&r))).collect()), sk);
            // (le négoce, l'artisanat et le reste : quelques livres)
            tot.set("livres", &tot.get_or("livres", 0) + (fx.get_or("trade", 0).f() + 0.5 * fx.get_or("spec", 0).f() + 0.05) * sk);
        }
    }
    tot
}

/// Part de la garnison qui défend un quartier de ce niveau.
fn part(lvl: i64) -> f64 { 0.3 + 0.05 * lvl as f64 }
/// Chances de l'armée contre cette part de la garnison.
fn chances(g: &mut Game, a: &Val, nid: i64, part: f64) -> f64 {
    let gn = g.geo.nodes.at(nid);
    let p = g.army_power(a, &crate::army_actions::terrain_name(g, &gn));
    let d = g.node_defense_power(nid, true) * part;
    (p / (p + d + 1.0)).clamp(0.05, 0.95)
}
/// Pour l'écran, ce que l'armée peut tenter devant une ville ennemie : `qo` [[chaîne, chances en %, butin]…] ; `qf` : déjà fait ce tour.
pub fn vue_armee(g: &mut Game, a: &Val, d: &Val) {
    if !actif(g) || a.at("at_node").is_none() || !(a.at_is("state", "idle") || a.at_is("state", "siege")) {
        return;
    }
    let (nid, code) = (a.ati("at_node"), a.ats("owner"));
    let n = g.nodes.at(nid);
    let (o, s) = (n.ats("owner"), n.get("siege"));
    if o == code || !(o == R::NEUTRAL || g.at_war(&code, &o)) || s.truthy() && (s.at("by") != code.as_str() || s.getb("occupy")) {
        return;
    }
    let l: Val = a_prendre(&g.nodes.at(nid)).into_iter()
        .map(|(c, l)| { let p = chances(g, a, nid, part(l)); let r = ruine(&g.nodes.at(nid), &c); list![c.as_str(), py::round(p * 100.0), if r { String::new() } else { butin_txt(&butin(&c, l)) }] })
        .collect();
    d.set("qo", l);
    if g.t - a.get_or("qt", -1e9).f() < REPOS {
        d.set("qf", 1);
    }
}

/// L'armée se jette sur un quartier (« » : le plus riche) de la place devant laquelle elle est ; bruler : elle le met à sac.
/// Prendre le centre-ville donne toute la ville ; les quartiers d'abord, la ville tombe plus facilement, et intacte.
pub fn prendre(g: &mut Game, code: &str, a: &Val, chain: &str, bruler: bool) -> (bool, String) {
    let non = |s: &str| (false, s.to_string());
    if !actif(g) {
        return non("Pas de prise de quartier sur cette carte.");
    }
    if !a.truthy() || a.at("owner") != code || a.at("at_node").is_none() || !(a.at_is("state", "idle") || a.at_is("state", "siege")) {
        return non("Cette armée n'est pas devant une ville.");
    }
    let nid = a.ati("at_node");
    let (n, gn) = (g.nodes.at(nid), g.geo.nodes.at(nid));
    let o = n.ats("owner");
    if o == code || !(o == R::NEUTRAL || g.at_war(code, &o)) {
        return non("Cette ville n'est pas à prendre.");
    }
    let s = n.at("siege");
    if s.truthy() && (s.at("by") != code || s.getb("occupy")) {
        return non(if s.at("by") != code { "La place est déjà investie par un autre camp." } else { "La place est en train de se rallier." });
    }
    if g.battles.values().iter().any(|b| b.at("node") == nid) {
        return non("Une bataille se livre déjà ici.");
    }
    if g.t - a.get_or("qt", -1e9).f() < REPOS {
        return non("Cette armée a déjà attaqué un quartier ce tour-ci.");
    }
    let l = a_prendre(&n);
    let Some((c, lvl)) = l.iter().find(|x| chain.is_empty() || x.0 == chain).cloned() else {
        return non(if l.is_empty() { "Tous les quartiers sont pris : il ne reste que le centre-ville." } else { "Ce quartier n'est pas à prendre." });
    };
    let p = chances(g, a, nid, part(lvl));
    let ok = g.rng.random() < p;
    // les pertes : d'autant plus lourdes que la ville se défend
    let (pa, pd) = if ok { (0.05 * (1.0 - p), 0.08) } else { (0.04 + 0.08 * (1.0 - p), 0.03) };
    let mut morts = 0.0;
    for r in a.at("regs").iter() {
        let x = r.atf("n") * pa;
        r.dec("n", x);
        morts += x;
    }
    let f = g.factions.at(code);
    f.set("_lost_m", &f.get_or("_lost_m", 0.0) + morts);
    n.set("milice", n.atf("milice") * (1.0 - pd));
    for r in n.at("garrison").iter() {
        r.set("n", r.atf("n") * (1.0 - pd));
    }
    a.set("qt", g.t);
    a.pop("ask");
    a.set("hold", false);
    a.set("path", list![]);
    if TT::planning(g) {
        a.set("mp", 0.0);
    }
    if !n.at("siege").truthy() {
        n.set("siege", dict! {"by" => code, "dmg" => 0.0, "since" => g.t});
    }
    a.set("state", "siege");
    let (qui, nom, ville) = (g.fname(code), CT::level_name(g, nid, &c, lvl).to_lowercase(), gn.ats("name"));
    let mut msg = if ok {
        n.setdefault("qp", dict! {}).set(c.as_str(), code);
        n.set("stab", (n.atf("stab") - 0.04).max(0.05));
        g._dirty_income = true;
        let mut b = if ruine(&n, &c) { dict! {} } else { butin(&c, lvl) };
        if bruler && b.truthy() {
            b = Val::dict_from(b.items().into_iter().map(|(k, v)| (k, &v * 2i64)).collect());
            n.setdefault("qr", dict! {}).set(c.as_str(), 1);
            if g.factions.has(o.as_str()) {
                let rel = g.factions.at(o.as_str()).at("rel");
                rel.set(code, (rel.at(code).f() - 10.0).max(-100.0));
            }
        }
        encaisser(g, code, &b);
        let quoi = if bruler { "brûle" } else { "prend" };
        let pris_txt = if b.truthy() { format!(" Butin : {}.", butin_txt(&b)) } else { String::new() };
        format!("{qui} {quoi} un quartier {} ({nom}) : défense du centre-ville −{} %.{pris_txt}", R::de(&ville), py::round((1.0 - defense_k(&n)) * 100.0))
    } else {
        format!("L'attaque d'un quartier {} ({nom}) échoue.", R::de(&ville))
    };
    if morts >= 1.0 {
        msg += &format!(" Pertes : {} hommes.", py::round(morts));
    }
    g.prune(a);
    if code == g.player || o == g.player {
        g.log("siege", &msg, &dict! {"x" => gn.at("x"), "y" => gn.at("y"), "who" => code, "important" => o == g.player});
    }
    (true, msg)
}

/// La ville change de maître (avant que la place ne soit vidée). Rend (intacte, quartiers ravagés) : la moitié des quartiers prise
/// d'abord, la ville se rend en bon état ; le centre emporté d'assaut, un ou deux quartiers brûlent.
pub fn chute(g: &mut Game, nid: i64, peaceful: bool) -> (bool, i64) {
    let n = g.nodes.at(nid);
    if !actif(g) {
        return (false, 0);
    }
    let (p, reste) = (pris(&n).len(), a_prendre(&n));
    n.pop("qp");
    if peaceful || p > 0 && p >= reste.len() {
        return (true, 0);
    }
    let sains: Vec<_> = reste.into_iter().filter(|(c, _)| !ruine(&n, c)).collect();
    let nb = sains.len().min(if g.rng.random() < 0.5 { 1 } else { 2 });
    for (c, _) in &sains[..nb] {
        n.setdefault("qr", dict! {}).set(c.as_str(), 1);
    }
    (false, nb as i64)
}

/// Remise en état d'un quartier en ruine : la moitié du prix de son niveau.
pub fn reparer(g: &mut Game, code: &str, nid: i64, chain: &str) -> (bool, String) {
    let n = g.nodes.at(nid);
    let non = |s: &str| (false, s.to_string());
    if n.at("owner") != code {
        return non("Cette ville ne vous appartient pas.");
    }
    if !ruine(&n, chain) || !CT::slots(&n).has(chain) {
        return non("Ce quartier n'est pas en ruine.");
    }
    if n.atb("siege") {
        return non("La place est assiégée.");
    }
    if n.at("queue").iter().any(|q| q.at_is("kind", "slot") && q.at_is("what", &chain)) {
        return non("Déjà en chantier.");
    }
    if n.at("queue").len() >= 4 {
        return non("File de production pleine.");
    }
    let (lvl, cost, days) = devis(g, code, &n, chain);
    if !g.can_pay(code, &cost) {
        return non("Ressources insuffisantes.");
    }
    g.pay(code, &cost);
    n.at("queue").push(dict! {"kind" => "slot", "what" => chain, "lvl" => lvl, "left" => days, "total" => days});
    (true, format!("{} : on relève les ruines à {}.", CT::level_name(g, nid, chain, lvl), g.geo.nodes.at(nid).at("name")))
}
fn devis(g: &Game, code: &str, n: &Val, chain: &str) -> (i64, Val, f64) {
    let lvl = CT::niveau_brut(n, chain).max(1);
    let L = CT::CHAINS().at(chain).at("levels").at(lvl - 1);
    let demi = Val::dict_from(L.at("cost").items().into_iter().map(|(k, v)| (k, &v * 0.5)).collect());
    (lvl, g.build_cost(code, &demi), g.build_days(code, L.atf("days")) * 0.5)
}

// ------------------------------------------------------------------ habitants et besoins

/// Les besoins des habitants : (nom, satisfait, ce qu'il faut). Un bourg veut manger, une ville veut aussi son église ou son
/// hospice, une grande ville du travail. Rien pour les places fortes.
pub fn besoins(g: &Game, n: &Val) -> Vec<(&'static str, bool, &'static str)> {
    if !actif(g) || g.geo.nodes.at(n.at("id")).at_is("type", "fort") {
        return vec![];
    }
    let (p, s) = (palier(n), CT::slots(n));
    let a = |f: &dyn Fn(&str) -> bool| s.items().into_iter().any(|(c, l)| l > 0i64 && f(c.s()) && sert(n, c.s()));
    let f = g.factions.get(n.at("owner"));
    let faim = f.truthy() && f.getb("famine");
    let mut l = vec![("Vivres", !faim && (p == 0 || a(&|c| c == "moulins" || CT::quartier_de(c) == "commerce")), "un marché ou des moulins")];
    if p >= 1 {
        l.push(("Foi et soins", a(&|c| CT::quartier_de(c) == "culte"), "une église ou un hospice"));
    }
    if p >= 2 {
        l.push(("Travail", a(&|c| matches!(CT::quartier_de(c), "industrie" | "port")), "des ateliers ou un port"));
    }
    l
}
/// Leur effet : (ordre public visé, croissance).
pub fn humeur(g: &Game, n: &Val) -> (f64, f64) {
    besoins(g, n).iter().fold((0.0, 0.0), |(s, c), b| if b.1 { (s + 0.03, c + 0.05) } else { (s - 0.05, c - 0.1) })
}

/// Pour l'IA : ce que vaut un quartier qui comble un besoin (livres par jour, comme CT::_ai_value).
pub fn envie(g: &Game, n: &Val, chain: &str) -> f64 {
    let q = CT::quartier_de(chain);
    besoins(g, n).iter().any(|b| !b.1 && match b.0 { "Vivres" => q == "commerce" || chain == "moulins", "Travail" => q == "industrie" || q == "port", _ => q == "culte" }) as i64 as f64 * 0.5
}

// ------------------------------------------------------------------ villes en automatique

pub fn auto(g: &Game, n: &Val) -> bool {
    let a = n.get("auto");
    if a.is_none() { !g.geo.nodes.at(n.at("id")).at_is("type", "capitale") } else { a.truthy() }
}
pub fn regler_auto(g: &mut Game, code: &str, nid: i64, v: bool) -> (bool, String) {
    let n = g.nodes.at(nid);
    if n.at("owner") != code {
        return (false, "Cette ville ne vous appartient pas.".to_string());
    }
    n.set("auto", v);
    let nom = g.geo.nodes.at(nid).ats("name");
    (true, if v { format!("{nom} se gère toute seule, selon sa politique.") } else { format!("{nom} : à vous de choisir ses quartiers.") })
}
/// Les chaînes que vise une ville selon sa politique.
fn visees(pol: &str) -> &'static [&'static str] {
    match pol {
        "commerce" => &["port", "quai", "marche", "specialite", "douane"],
        "recrutement" | "armes" => &["caserne", "fonderie", "haras", "ecole_militaire"],
        "grenier" => &["moulins", "marche", "hospice"],
        "fetes" => &["eglise", "hospice", "universite"],
        _ => &["specialite", "marche", "atelier", "universite"],
    }
}
/// Un chantier utile pour cette ville : relever une ruine, combler un besoin, puis suivre la politique (niveau 2 au plus : une
/// ville laissée à elle-même ne devient pas une capitale). None : elle est bien comme elle est.
fn projet(g: &Game, code: &str, n: &Val) -> Option<(String, bool)> {
    if let Some(c) = CT::slots(n).keys().into_iter().find(|c| ruine(n, c.s())) {
        return Some((c.string(), true));
    }
    let peut = |c: &&&str| { let (l, why) = CT::check(g, code, n, c); why.is_none() && l.unwrap_or(9) <= 2 };
    for (nom, ok, _) in besoins(g, n) {
        let l: &[&str] = match nom { "Vivres" => &["marche", "moulins"], "Travail" => &["port", "quai", "atelier", "specialite", "moulins"], _ => &["eglise", "hospice"] };
        if !ok && !l.iter().any(|c| CT::slots(n).has(*c)) {
            if let Some(c) = l.iter().find(peut) {
                return Some((c.to_string(), false));
            }
        }
    }
    let p = n.get("pol");
    let pol = if p.truthy() && p.get("o") == code { p.ats("k") } else { "equilibre".to_string() };
    visees(&pol).iter().find(peut).map(|c| (c.to_string(), false))
}
/// Un chantier dans cette ville s'il en faut un et que `budget` le permet ; rend ce qu'il coûte en livres.
fn conduire(g: &mut Game, code: &str, n: &Val, budget: f64) -> f64 {
    if n.atb("siege") || n.atb("queue") {
        return 0.0;
    }
    let Some((c, rep)) = projet(g, code, n) else { return 0.0 };
    let cost = if rep { devis(g, code, n, &c).1 } else { let l = CT::check(g, code, n, &c).0.unwrap(); g.build_cost(code, &CT::CHAINS().at(&c).at("levels").at(l - 1).at("cost")) };
    let prix = cost.get_or("livres", 0).f();
    if prix > budget {
        return 0.0;
    }
    let nid = n.ati("id");
    if (if rep { reparer(g, code, nid, &c) } else { CT::slot_build(g, code, nid, &c) }).0 { prix } else { 0.0 }
}

/// Un camp de l'IA qui n'a plus rien à bâtir ni à lever mène grand train : au-delà d'un trésor de guerre et demi, un quart du
/// surplus part chaque mois (sans cela, des IA dormaient sur des millions de livres, à prendre par un simple traité).
pub fn faste(g: &mut Game, code: &str) {
    let Some(garde) = g.ais.get(code).and_then(Option::as_ref).map(|ai| 1.5 * ai.reserve(g)) else { return };
    let r = g.factions.at(code).at("res");
    r.dec("livres", 0.25 * (r.atf("livres") - garde).max(0.0));
}

/// Un camp de l'IA endetté dont les comptes plongent encore désarme ses navires (les prises de guerre s'entassent ; pas ceux
/// qui commercent, se battent ou portent une armée), puis renvoie ses garnisons, les plus chers d'abord, jusqu'à dégager de
/// quoi rembourser (un dixième du revenu brut) ; la capitale garde un régiment. (Les armées en campagne, elles, désertent : attrition.)
fn licencier(g: &mut Game, code: &str) {
    let f = g.factions.at(code);
    let net = f.at("income").atf("livres");
    if f.at("res").atf("livres") >= 0.0 || net >= 0.0 {
        return;
    }
    let mut manque = 0.1 * f.get_or("_gross_livres", 0).f() - net;
    let k = 1.0 + g.mod_(code, "upkeep", 0.0);
    for f in g.flottes.values().into_iter().filter(|f| f.at("owner") == code && f.get("ordre") != "commerce" && !f.getb("bataille") && !M::armee_a_bord(f).truthy()) {
        let cout = |t: &str| k * R::NAVIRES().at(t).atf("entretien");
        let mut l = M::liste(&f);
        l.sort_by(|a, b| cout(&b.0).partial_cmp(&cout(&a.0)).unwrap());
        let partis: Vec<_> = l.into_iter().map(|(t, i, _)| (t, i)).take_while(|(t, _)| { let encore = manque > 0.0; manque -= if encore { cout(t) } else { 0.0 }; encore }).collect();
        M::retirer(&f, &partis);
        if M::nb_navires(&f) == 0 {
            M::supprimer(g, &f);
        }
    }
    let cap = g.capital_of(code);
    let mut l: Vec<(f64, Val, Val)> = vec![];
    for n in g.owned_nodes(code).iter().filter(|n| !n.atb("siege")) {
        let mut regs: Vec<_> = n.at("garrison").iter().map(|r| (k * R::UNITS().at(r.at("type")).atf("upkeep_l") * r.atf("n") / 100.0, n.clone(), r)).collect();
        regs.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
        l.extend(regs.into_iter().skip((n.at("id") == cap) as usize));
    }
    l.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());
    for (solde, n, r) in l {
        if manque <= 0.0 {
            break;
        }
        manque -= solde;
        n.set("garrison", n.at("garrison").iter().filter(|x| x.at("id") != r.at("id")).collect::<Val>());
    }
    g._dirty_income = true;
}

/// Chaque mois : les assiégeants des autres camps avancent d'un quartier (le joueur choisit les siens), les garnisons en reprennent, les villes en automatique bâtissent.
pub fn mois(g: &mut Game) {
    if !actif(g) || g.over.truthy() {
        return;
    }
    let humain = if g.ais.contains_key(&g.player) { String::new() } else { g.player.clone() };
    for n in g.nodes.iter() {
        let nid = n.ati("id");
        let Some(by) = siege_par(&n) else {
            if n.has("qp") {
                n.pop("qp"); // siège levé : les quartiers reviennent à la ville
                g._dirty_income = true;
            }
            continue;
        };
        if n.has("qp") {
            let qp: Val = n.at("qp");
            for (c, o) in qp.items() { if o != by.as_str() { qp.pop(&c); } }
        }
        let Some(a) = g.besiegers(&n).iter().next() else { continue };
        if by != humain && !a_prendre(&n).is_empty() && g.t - a.get_or("qt", -1e9).f() >= REPOS {
            let bruler = g.rng.random() < 0.15;
            prendre(g, &by, &a, "", bruler);
        }
        // une garnison plus forte que l'assiégeant reprend un quartier
        let tenus = pris(&n);
        if !tenus.is_empty() && chances(g, &a, nid, 1.0) < 0.5 && g.rng.random() < 0.4 {
            n.at("qp").pop(tenus[0].as_str());
            g._dirty_income = true;
            let (o, gn) = (n.ats("owner"), g.geo.nodes.at(nid));
            if by == g.player || o == g.player {
                g.log("siege", &format!("La garnison {} reprend un quartier.", R::de(&gn.ats("name"))), &dict! {"x" => gn.at("x"), "y" => gn.at("y"), "who" => &o});
            }
        }
    }
    vieillir(g);
    for (code, f) in g.factions.items() {
        let code = code.string();
        if !f.atb("alive") {
            continue;
        }
        let moi = code == humain;
        if !moi {
            licencier(g, &code);
            faste(g, &code);
        }
        let mut budget = ((f.at("res").atf("livres") - 200.0) * 0.35).max(0.0);
        let mut faits = 0;
        for n in py::sorted_by_key(g.owned_nodes(&code).vec(), |n| -n.atf("pop")) {
            if faits >= 2 {
                break;
            }
            // (les autres camps bâtissent par ai_build : ici, seulement leurs ruines)
            if if moi { auto(g, &n) } else { n.getb("qr") } {
                let prix = conduire(g, &code, &n, budget);
                if prix > 0.0 {
                    budget -= prix;
                    faits += 1;
                }
            }
        }
    }
}

/// Les façades (`usure`, 0 à 1, absente quand elles sont neuves) : une ville à qui il manque quelque chose se ternit en
/// USURE_ANS ans, une ville contente se rénove en RENOVATION_ANS. Cela se voit sur la carte, sans autre effet.
const USURE_ANS: f64 = 25.0;
const RENOVATION_ANS: f64 = 5.0;
pub fn vieillir(g: &Game) {
    for n in g.nodes.iter() {
        let u = n.get_or("usure", 0.0).f();
        let manque = besoins(g, &n).iter().any(|b| !b.1);
        let v = if manque { (u + 1.0 / (12.0 * USURE_ANS)).min(1.0) } else { u - 1.0 / (12.0 * RENOVATION_ANS) };
        if v > 0.0 {
            n.set("usure", py::round_n(v, 4));
        } else if u > 0.0 {
            n.pop("usure");
        }
    }
}

// ------------------------------------------------------------------ vues

/// Ce que la carte montre d'une place : `qs` [[chaîne, niveau, hexagone ou −1, état, occupant ou null]…] ; état : 0 debout,
/// 1 en ruine, ou l'avancement d'un chantier (−1 à 0, exclu). `us` : usure des façades (vieillir). `qd` : défense perdue (%) quand des quartiers sont pris.
pub fn vue(g: &Game, n: &Val, d: &Val) {
    if !actif(g) {
        return;
    }
    let (s, tenus) = (CT::slots(n), pris(n));
    let l: Val = s.items().into_iter().map(|(c, l)| {
        let c = c.s();
        let q = n.at("queue").iter().find(|q| q.at_is("kind", "slot") && q.at_is("what", &c));
        let etat = match q {
            Some(q) => Val::from(py::round_n((q.atf("left") / q.atf("total").max(1e-6)).clamp(0.05, 1.0) * -1.0, 2)),
            None => Val::from(ruine(n, c) as i64),
        };
        let k = if n.has("qcase") { n.at("qcase").get_or(c, -1) } else { Val::from(-1) };
        list![c, l, k, etat, if tenus.iter().any(|t| t == c) { n.at("siege").at("by") } else { Val::None }]
    }).collect();
    if l.truthy() {
        d.set("qs", l);
    }
    let u = (n.get_or("usure", 0.0).f() * 4.0).floor() as i64;
    if u > 0 {
        d.set("us", u); // (l'usure des façades, de 1 à 4)
    }
    if !tenus.is_empty() {
        d.set("qd", py::round((1.0 - defense_k(n)) * 100.0));
    }
}
/// Le reste, pour le maître de la place : besoins, automatique, prix des ruines, bonus du terrain.
pub fn vue_maitre(g: &Game, n: &Val, d: &Val) {
    if !actif(g) {
        return;
    }
    d.set("bes", besoins(g, n).into_iter().map(|(a, b, c)| list![a, b, c]).collect::<Val>());
    d.set("auto", auto(g, n));
    d.set("pal", PALIERS[palier(n)].1);
    if n.getb("qb") {
        d.set("qb", n.at("qb").copy());
    }
    if n.getb("qr") {
        let code = n.ats("owner");
        d.set("qrc", Val::dict_from(n.at("qr").keys().into_iter().map(|c| { let v = devis(g, &code, n, c.s()).1; (c, v) }).collect()));
    }
}
