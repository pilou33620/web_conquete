//! Le commerce maritime (SPEC-EMPIRE, module 7), sur la carte monde : plantations et prix des denrées, flûtes sur un
//! comptoir, route commerciale née d'un accord puis coupée par un blocus et par un corsaire, incident diplomatique et
//! casus belli, traversée de l'Europe à l'Amérique avec une armée qui débarque et prend une place, IA, sauvegarde.
//! Les IA sont retirées des parties (sauf pour l'essai de l'IA) : un mois s'y joue vite.

use conquete::cities as CT;
use conquete::diplomacy as D;
use conquete::engine::commerce as C;
use conquete::engine::marine as M;
use conquete::engine::Game;
use conquete::geo::{self, GeoMap, VERSION_MONDE};
use conquete::py::{json, Val};
use conquete::rules as R;
use conquete::turns as TT;
use conquete::views as V;
use conquete::{dict, list};
use std::rc::Rc;
use std::sync::Mutex;

fn carte() -> Rc<GeoMap> {
    static VERROU: Mutex<()> = Mutex::new(());
    thread_local! {
        static MONDE: std::cell::OnceCell<Rc<GeoMap>> = const { std::cell::OnceCell::new() };
    }
    MONDE.with(|c| {
        c.get_or_init(|| {
            let _verrou = VERROU.lock().unwrap_or_else(|e| e.into_inner());
            std::env::set_var("WEB_CONQUETE_NOLOG", "1");
            let d = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("geo");
            std::fs::create_dir_all(&d).unwrap();
            std::env::set_var("CONQUETE_DATA", &d);
            Rc::new(GeoMap::new(VERSION_MONDE))
        })
        .clone()
    })
}

/// Une partie monde de 1700, sans IA.
fn partie(joueur: &str) -> Game {
    let mut g = Game::new(carte(), joueur, &Val::from("normal"), &Val::from(13), &Val::from("1700"));
    g.ais.clear();
    g
}

/// « Tour suivant » : le mois se joue jusqu'au tour suivant du joueur.
fn jouer_mois(g: &mut Game) {
    TT::go(g);
    for _ in 0..2000 {
        if g.tour.at("end").is_none() {
            return;
        }
        TT::advance(g, 1.0);
        if g.tour.at("stop").truthy() {
            TT::go(g);
        }
    }
    panic!("le mois ne finit pas");
}

/// Le port de mer du camp le plus proche de la case (x, y), d'où la mer y mène.
fn port_vers(g: &Game, code: &str, (x, y): (i64, i64)) -> i64 {
    let mut ports: Vec<(f64, i64)> = g
        .owned_nodes(code)
        .iter()
        .map(|n| n.ati("id"))
        .filter(|&n| C::port_de_mer(g, n))
        .map(|n| {
            let (cx, cy) = M::case_port(&g.geo, n).unwrap();
            (((cx - x).pow(2) + (cy - y).pow(2)) as f64, n)
        })
        .collect();
    ports.sort_by(|a, b| a.0.total_cmp(&b.0));
    ports.into_iter().map(|p| p.1).find(|&n| M::chemin_mer(&g.geo, M::case_port(&g.geo, n).unwrap(), (x, y)).is_some()).expect("pas de port")
}

/// Une flotte du camp au port nid, faite de ces navires, par le chantier de la place.
fn flotte(g: &mut Game, code: &str, nid: i64, navires: &[&str]) -> Val {
    CT::slots(&g.nodes.at(nid)).set("port", 3);
    for t in navires {
        for (k, v) in [("livres", 100000), ("bois", 10000), ("fer", 10000)] {
            g.factions.at(code).at("res").set(k, v);
        }
        let (ok, msg) = M::construire(g, code, nid, &Val::from(*t));
        assert!(ok, "{msg}");
        for e in g.nodes.at(nid).at("queue").iter() {
            e.set("left", 0.0001);
        }
        g.update_queues(0.01);
    }
    g.flottes.values().into_iter().find(|f| f.at("owner") == code && f.at("a_quai") == nid).expect("pas de flotte au port")
}

fn comptoir(g: &Game, id: &str) -> (i64, i64) {
    let c = g.geo.comptoirs.iter().find(|c| c.at("id") == id).unwrap();
    (c.ati("x"), c.ati("y"))
}

/// Un port de mer colonial (une place qui a sa denrée) tenu par un camp : (place, camp, denrée).
fn port_colonial(g: &Game) -> (i64, String, &'static str) {
    for n in g.nodes.iter() {
        let nid = n.ati("id");
        let o = n.ats("owner");
        if o != R::NEUTRAL && CT::est_colonie(g, nid) && C::port_de_mer(g, nid) {
            if let Some(d) = C::denree_place(&g.geo, nid) {
                return (nid, o, d);
            }
        }
    }
    panic!("pas de port colonial");
}

#[test]
fn une_plantation_produit_la_denree_de_sa_place() {
    let mut g = partie("FR");
    let (nid, o, d) = port_colonial(&g);
    assert_eq!(CT::bat_de(&g, nid, "plantation", 1), format!("plantation_{d}"), "le bâtiment montre la denrée de la place");
    // la géographie : le Saint-Laurent donne des fourrures, le sud de l'Inde des épices
    let mut lieu = |lat: f64, lon: f64| {
        let (x, y) = g.geo.xy(lat, lon);
        g.nearest_node(x, y, None, 1e9).i()
    };
    let (quebec, cochin, paris) = (lieu(46.8, -71.2), lieu(9.9, 76.3), lieu(48.85, 2.35));
    assert_eq!(C::denree_place(&g.geo, quebec), Some("fourrures"), "Québec");
    assert_eq!(C::denree_place(&g.geo, cochin), Some("epices"), "Cochin");
    assert_eq!(C::denree_place(&g.geo, paris), None, "Paris");
    C::revenus(&mut g);
    assert_eq!(g.commerce.at("marche").at(d).atf("offre"), 0.0);
    CT::slots(&g.nodes.at(nid)).set("plantation", 1);
    assert_eq!(C::production(&g.nodes.at(nid)), 1.0);
    C::revenus(&mut g);
    let m = g.commerce.at("marche").at(d);
    assert_eq!(m.atf("offre"), 1.0);
    let attendu = C::prix(d, 1.0) * R::PLANTATION_K;
    let mer = g.factions.at(&o).at("_mer");
    assert!((mer.atf("plantations") - attendu).abs() < 0.01, "{mer} : {attendu}");
    // le revenu entre dans le commerce du camp
    g.compute_income();
    assert!(g.factions.at(&o).at("_trade").atf("livres") >= attendu - 0.01);
    CT::slots(&g.nodes.at(nid)).set("plantation", 3);
    assert_eq!(C::production(&g.nodes.at(nid)), 3.0, "la sucrerie produit trois unités");
}

#[test]
fn le_prix_baisse_quand_l_offre_monte() {
    let (lo, hi) = R::DENREE_PRIX;
    let base = R::DENREES().at("sucre").atf("prix");
    assert!(C::prix("sucre", 1.0) > C::prix("sucre", 6.0) && C::prix("sucre", 6.0) > C::prix("sucre", 20.0));
    assert!((C::prix("sucre", R::DENREE_DEMANDE) - base).abs() < 1e-9, "à l'équilibre, le prix de base");
    assert!((C::prix("sucre", 0.0) - base * hi).abs() < 1e-9 && (C::prix("sucre", 1e6) - base * lo).abs() < 1e-9, "bornes");
    // dans la partie : tout le monde plante la même denrée, son prix tombe
    let mut g = partie("FR");
    let (nid, o, d) = port_colonial(&g);
    CT::slots(&g.nodes.at(nid)).set("plantation", 1);
    C::revenus(&mut g);
    let p1 = g.commerce.at("marche").at(d).atf("prix");
    let autres: Vec<i64> = (0..g.nodes.len() as i64).filter(|&n| n != nid && C::denree_place(&g.geo, n) == Some(d)).take(8).collect();
    assert!(autres.len() >= 4, "{d} : trop peu de places");
    for n in &autres {
        g.nodes.at(*n).set("owner", o.as_str());
        CT::slots(&g.nodes.at(*n)).set("plantation", 3);
    }
    C::revenus(&mut g);
    let m = g.commerce.at("marche").at(d);
    assert!(m.atf("prix") < p1, "le prix ne baisse pas : {p1} puis {m}");
    assert!(m.atf("offre") > 10.0);
    let vue = V::player_state(&mut g, 0);
    assert_eq!(vue.at("marche").at(d).at("prix"), m.at("prix"));
    assert!(V::rules_payload().at("denrees").has("epices"));
}

#[test]
fn des_flutes_sur_un_comptoir_rapportent() {
    let mut g = partie("FR");
    let c = comptoir(&g, "mogador");
    let p = port_vers(&g, "FR", c);
    let f = flotte(&mut g, "FR", p, &["flute", "flute"]);
    let fid = f.at("id");
    // un comptoir inconnu, une flotte sans flûte : refusés
    assert!(!M::commande(&mut g, "FR", &dict! {"sub" => "ordre", "flotte" => &fid, "ordre" => "commerce", "cible" => "atlantide"}).atb("ok"));
    let res = M::commande(&mut g, "FR", &dict! {"sub" => "ordre", "flotte" => &fid, "ordre" => "commerce", "cible" => "mogador"});
    assert!(res.atb("ok"), "{}", res.at("msg"));
    assert_eq!((f.at("ordre"), f.at("cible")), (Val::from("commerce"), Val::from("mogador")));
    let occupe = |g: &mut Game| {
        V::player_state(g, 0).at("comptoirs").iter().find(|c| c.at("id") == "mogador").unwrap().at("navires").iter().any(|n| n.at("flotte") == fid)
    };
    for _ in 0..8 {
        if occupe(&mut g) {
            break;
        }
        jouer_mois(&mut g);
    }
    assert!(occupe(&mut g), "la flotte n'a pas pris place au comptoir ({}, {} ; comptoir {c:?})", f.at("x"), f.at("y"));
    let vc = V::player_state(&mut g, 0).at("comptoirs").iter().find(|c| c.at("id") == "mogador").unwrap();
    assert_eq!(vc.at("denree"), "ivoire");
    assert!(!vc.atb("dispute") && vc.at("case") == list![c.0, c.1]);
    C::revenus(&mut g);
    let attendu = 2.0 * C::prix_du_mois(&g, "ivoire");
    let mer = g.factions.at("FR").at("_mer");
    assert!((mer.atf("comptoirs") - attendu).abs() < 0.02, "{mer} : {attendu}");
    let vue = V::player_state(&mut g, 0);
    assert!(vue.at("me").at("mer").atf("comptoirs") > 0.0, "le revenu dans la vue du joueur");
}

/// Un autre camp d'Europe qui a un port de mer, ni le joueur ni ceux qu'on écarte.
fn autre_port(g: &Game, sauf: &[&str]) -> String {
    for c in ["ES", "GB", "PT", "NL", "SE", "DK"] {
        if g.factions.has(c) && !sauf.contains(&c) && g.owned_nodes(c).iter().any(|n| C::port_de_mer(g, n.ati("id"))) {
            return c.to_string();
        }
    }
    panic!("pas d'autre port");
}

#[test]
fn une_route_commerciale_nait_d_un_accord_puis_se_coupe() {
    let mut g = partie("FR");
    let b = autre_port(&g, &["FR"]);
    D::apply(&mut g, "FR", &b, "commerce", 0, &Val::None, &Val::None);
    let id = if "FR" < b.as_str() { format!("FR-{b}") } else { format!("{b}-FR") };
    let r = g.commerce.at("routes").at(&id);
    assert!(r.at("de").is_some() && r.at("chemin").len() > 3, "pas de chemin : {r}");
    let vr = |g: &mut Game| V::player_state(g, 0).at("routes_mer").iter().find(|x| x.at("id") == id.as_str()).expect("route absente de la vue");
    let v = vr(&mut g);
    assert!(v.at("coupee").is_none() && v.atf("valeur") > 0.0, "{v}");
    assert!(g.factions.at("FR").at("_mer").atf("routes") > 0.0);
    // un blocus d'un des deux ports la coupe
    g._blockade.push(r.at("de"));
    assert_eq!(vr(&mut g).at("coupee"), "blocus");
    g._blockade = conquete::pyset![];
    assert!(vr(&mut g).at("coupee").is_none());
    // un corsaire d'un troisième camp sur son chemin la coupe et prend sa part, sans guerre
    let x = autre_port(&g, &["FR", &b]);
    let xp = g.owned_nodes(&x).iter().map(|n| n.ati("id")).find(|&n| C::port_de_mer(&g, n)).unwrap();
    let fl = flotte(&mut g, &x, xp, &["flute"]);
    assert!(!M::ordre(&mut g, &x, &fl.at("id"), &dict! {"ordre" => "corsaire", "cible" => "FR"}).0, "des flûtes ne font pas la course");
    let e = flotte(&mut g, &x, xp, &["corvette"]);
    let (ok, msg) = M::ordre(&mut g, &x, &e.at("id"), &dict! {"ordre" => "corsaire", "cible" => "FR"});
    assert!(ok, "{msg}");
    let ch = r.at("chemin");
    let m = ch.at(ch.len() as i64 / 2);
    e.update(&dict! {"x" => m.at(0), "y" => m.at(1), "a_quai" => Val::None});
    assert!(!g.at_war(&x, "FR"));
    assert_eq!(vr(&mut g).at("coupee"), "corsaire");
    C::revenus(&mut g);
    assert!(g.factions.at(&x).at("_mer").atf("corsaires") > 0.0);
    assert_eq!(g.factions.at("FR").at("_mer").atf("routes"), 0.0);
    // chaque mois de course, le risque d'un incident : la victime se fâche et tient un casus belli
    let rel0 = g.factions.at("FR").at("rel").at(&x).f();
    for _ in 0..40 {
        if C::casus_belli(&g, "FR", &x) {
            break;
        }
        g.t += 30.0;
        C::mois(&mut g);
    }
    assert!(C::casus_belli(&g, "FR", &x), "aucun incident en quarante mois");
    assert!(g.factions.at("FR").at("rel").at(&x).f() < rel0);
    assert!(g.events.iter().any(|e| e.ats("text").contains("casus belli")));
    let fx = V::player_state(&mut g, 0).at("factions").iter().find(|f| f.at("code") == x.as_str()).unwrap();
    assert!(fx.getb("cb"), "la vue montre le casus belli");
    // la route et le marché se sauvegardent
    let d = json::loads(&json::dumps(&V::to_dict(&mut g))).unwrap();
    let h = V::from_dict(carte(), &d).unwrap();
    assert_eq!(json::dumps(&h.commerce), json::dumps(&g.commerce));
    // la guerre déclarée avec un casus belli ne fâche pas un camp lointain
    let z = "IMO";
    let rz = g.factions.at(z).at("rel").at("FR").f();
    let (ok, msg) = D::declare_war(&mut g, "FR", &x, false);
    assert!(ok, "{msg}");
    assert_eq!(g.factions.at(z).at("rel").at("FR").f(), rz);
    assert!(!C::casus_belli(&g, "FR", &x), "le casus belli sert une fois");
}

/// Dans une partie, sans rien forcer : un corsaire posé sur une route commerciale y prend un marchand en quelques tours,
/// et l'événement porte ce que la page joue (le corsaire, la route, la victime).
#[test]
fn un_corsaire_sur_une_route_prend_un_marchand_en_quelques_tours() {
    let mut g = partie("FR");
    let b = autre_port(&g, &["FR"]);
    D::apply(&mut g, "FR", &b, "commerce", 0, &Val::None, &Val::None);
    let id = if "FR" < b.as_str() { format!("FR-{b}") } else { format!("{b}-FR") };
    let r = g.commerce.at("routes").at(&id);
    let x = autre_port(&g, &["FR", &b]);
    let xp = g.owned_nodes(&x).iter().map(|n| n.ati("id")).find(|&n| C::port_de_mer(&g, n)).unwrap();
    let e = flotte(&mut g, &x, xp, &["corvette"]);
    let (ok, msg) = M::ordre(&mut g, &x, &e.at("id"), &dict! {"ordre" => "corsaire", "cible" => "FR"});
    assert!(ok, "{msg}");
    let ch = r.at("chemin");
    let m = ch.at(ch.len() as i64 / 2);
    e.update(&dict! {"x" => m.at(0), "y" => m.at(1), "a_quai" => Val::None});
    let pris = |g: &Game| g.events.iter().find(|ev| ev.ats("text").contains("prennent un navire marchand"));
    let mut tours = 0;
    while pris(&g).is_none() {
        tours += 1;
        assert!(tours <= 6, "aucun marchand pris en six tours");
        jouer_mois(&mut g);
    }
    let ev = pris(&g).unwrap();
    assert_eq!((ev.at("corsaire"), ev.at("route"), ev.at("victime")), (e.at("id"), Val::from(id.as_str()), Val::from("FR")), "{ev}");
    assert!(e.at("navires").at("flute").i() >= 1, "le marchand pris rejoint la flotte du corsaire");
    eprintln!("marchand pris au tour {tours}");
}

#[test]
fn traversee_de_l_europe_a_l_amerique_avec_une_armee() {
    let mut g = partie("FR");
    let route = geo::route_mer(&g.geo, "europe-amerique").unwrap();
    let (dx, dy) = (route.at("de").at(0).i(), route.at("de").at(1).i());
    let (vx, vy) = (route.at("vers").at(0).i(), route.at("vers").at(1).i());
    let p = port_vers(&g, "FR", (dx, dy));
    let f = flotte(&mut g, "FR", p, &["fregate", "flute", "flute"]);
    let fid = f.at("id");
    let regs: Val = (0..3).map(|_| g.new_reg("ligne", &Val::None, &Val::from("FR"))).collect();
    let (nx, ny) = g.node_xy(p);
    let a = g.create_army("FR", nx, ny, &regs, &Val::from(p), &Val::None, &Val::None);
    let aid = a.at("id");
    let (ok, msg) = M::embarquer(&mut g, "FR", &fid, &aid);
    assert!(ok, "{msg}");
    // une route inconnue : refusée
    assert!(!M::commande(&mut g, "FR", &dict! {"sub" => "ordre", "flotte" => &fid, "ordre" => "route", "route" => "europe-lune"}).atb("ok"));
    let res = M::commande(&mut g, "FR", &dict! {"sub" => "ordre", "flotte" => &fid, "ordre" => "route", "route" => "europe-amerique"});
    assert!(res.atb("ok"), "{}", res.at("msg"));
    // la flotte gagne le large, puis quitte la carte
    let mut n = 0;
    while g.flottes.has(&fid) {
        jouer_mois(&mut g);
        n += 1;
        assert!(n < 4, "la flotte n'a pas pris la mer ({}, {})", f.at("x"), f.at("y"));
    }
    assert!(C::est_en_mer(&g, &fid) && !g.armies.has(&aid));
    // la vue montre le départ (ceux de tout camp que le joueur voit), pour que la page le joue
    let dep = V::player_state(&mut g, 0).at("departs");
    let d = dep.iter().find(|d| d.at("id") == fid).expect("le départ n'est pas dans la vue");
    assert_eq!(json::dumps(&d.at("case")), json::dumps(&list![dx, dy]));
    assert_eq!((d.at("proprio"), d.at("route")), (Val::from("FR"), Val::from("europe-amerique")));
    assert_eq!(d.at("navires").at("flute"), 2i64);
    assert!(!M::commande(&mut g, "FR", &dict! {"sub" => "deplacer", "flotte" => &fid, "x" => 10.0, "y" => 10.0}).atb("ok"), "en mer, pas d'ordre");
    let em = V::player_state(&mut g, 0).at("en_mer");
    let e = em.iter().find(|e| e.at("id") == fid).expect("la flotte en mer n'est pas dans la vue");
    let tours = e.ati("arrivee");
    assert!((1..=2).contains(&tours), "{e}");
    assert_eq!(e.at("route"), "europe-amerique");
    g.compute_income();
    assert!(g.factions.at("FR").at("_upkeep").get_or("navires", 0.0).f() > 0.0, "l'entretien des navires en mer");
    // sauvegarde en pleine traversée
    let d = json::loads(&json::dumps(&V::to_dict(&mut g))).unwrap();
    let mut h = V::from_dict(carte(), &d).unwrap();
    h.ais.clear();
    assert!(C::est_en_mer(&h, &fid));
    for g in [&mut g, &mut h] {
        for _ in 0..tours {
            assert!(!g.flottes.has(&fid), "arrivée trop tôt");
            jouer_mois(g);
        }
        let f = g.flottes.get(&fid);
        assert!(f.truthy(), "la flotte n'est pas arrivée");
        assert_eq!((f.ati("x"), f.ati("y")), (vx, vy));
        assert_eq!(f.at("armee"), aid, "l'armée arrive avec la flotte");
        assert!(!C::est_en_mer(g, &fid));
        // l'arrivée dans la vue ; le départ, d'avant le dernier tour des IA, n'y est plus
        let v = V::player_state(g, 0);
        let a = v.at("arrivees").iter().find(|a| a.at("id") == fid).expect("l'arrivée n'est pas dans la vue");
        assert_eq!(json::dumps(&a.at("case")), json::dumps(&list![vx, vy]));
        assert_eq!((a.at("proprio"), a.at("route")), (Val::from("FR"), Val::from("europe-amerique")));
        assert!(!v.at("departs").iter().any(|d| d.at("id") == fid));
    }
    // en Amérique : la flotte gagne la côte devant une place (sans défense), l'armée débarque et la prend
    let f = g.flottes.at(&fid);
    let cible = (0..g.nodes.len() as i64)
        .filter(|&n| g.geo.theatre_de(n) == Some("amerique") && M::case_port(&g.geo, n).is_some())
        .filter_map(|n| {
            let c = M::case_port(&g.geo, n).unwrap();
            M::chemin_mer(&g.geo, (vx, vy), c).map(|ch| (ch.len(), n))
        })
        .min()
        .expect("aucun port d'Amérique joignable")
        .1;
    let nd = g.nodes.at(cible);
    nd.update(&dict! {"owner" => R::NEUTRAL, "milice" => 0.0, "milice_max" => 0, "garrison" => list![], "fort" => 0});
    let (ok, msg) = M::deplacer(&mut g, "FR", &fid, &Val::from(cible), &Val::None, &Val::None);
    assert!(ok, "{msg}");
    for _ in 0..4 {
        if !f.atb("chemin") {
            break;
        }
        jouer_mois(&mut g);
    }
    assert!(!f.atb("chemin"), "la flotte n'arrive pas devant {}", g.geo.nodes.at(cible).at("name"));
    // (sur la case même de la place)
    let (px, py) = g.node_xy(cible);
    let (ok, msg) = M::debarquer(&mut g, "FR", &fid, &Val::from(px), &Val::from(py));
    assert!(ok, "{msg}");
    let a = g.armies.at(&aid);
    assert_eq!(g.geo.cell(a.atf("x"), a.atf("y")), g.geo.cell(px, py), "l'armée n'a pas débarqué sur la case de la place");
    jouer_mois(&mut g);
    for _ in 0..3 {
        if g.nodes.at(cible).at("owner") == "FR" {
            break;
        }
        nd.update(&dict! {"milice" => 0.0, "milice_max" => 0});
        let (ok, msg) = g.order_move("FR", &aid, &dict! {"node" => cible, "mode" => "champs"});
        assert!(ok != Some(false), "{msg}");
        TT::settle(&mut g); // (comme le serveur après un ordre : l'armée marche tout de suite)
        if g.nodes.at(cible).at("owner") == "FR" {
            break;
        }
        jouer_mois(&mut g);
    }
    assert_eq!(g.nodes.at(cible).at("owner"), "FR", "la place n'est pas prise");
}

#[test]
fn l_ia_envoie_ses_flutes_au_comptoir_et_une_expedition_aux_colonies() {
    let mut g = Game::new(carte(), "IMO", &Val::from("normal"), &Val::from(13), &Val::from("1700"));
    let c = comptoir(&g, "mogador");
    let p = port_vers(&g, "FR", c);
    let f = flotte(&mut g, "FR", p, &["flute"]);
    C::mois(&mut g); // (les comptoirs se posent au premier mois)
    let mut ai = g.ais.get_mut("FR").unwrap().take().unwrap();
    conquete::ai::commerce::jouer(&mut g, &mut ai);
    assert_eq!((f.at("ordre"), f.at("cible")), (Val::from("commerce"), Val::from("mogador")), "les flûtes de l'IA ne vont pas au comptoir");
    *g.ais.get_mut("FR").unwrap() = Some(ai);
    // une colonie en guerre : la métropole y envoie une flotte de guerre et l'armée qui attend au port
    let mut g = Game::new(carte(), "IMO", &Val::from("normal"), &Val::from(13), &Val::from("1700"));
    let mut ai = g.ais.get_mut("FR").unwrap().take().unwrap();
    g.set_status("AFR", "AGB", "guerre");
    let q = p;
    let w = flotte(&mut g, "FR", q, &["fregate", "fregate"]);
    let regs: Val = (0..1).map(|_| g.new_reg("ligne", &Val::None, &Val::from("FR"))).collect();
    let (nx, ny) = g.node_xy(q);
    let a = g.create_army("FR", nx, ny, &regs, &Val::from(q), &Val::None, &Val::None);
    for _ in 0..200 {
        if w.get("ordre") == "route" || C::est_en_mer(&g, &w.at("id")) {
            break;
        }
        g.t += 1.0;
        ai.commerce_clock = 0.0;
        conquete::ai::commerce::jouer(&mut g, &mut ai);
    }
    *g.ais.get_mut("FR").unwrap() = Some(ai);
    assert!(w.get("ordre") == "route" || C::est_en_mer(&g, &w.at("id")), "pas d'expédition");
    assert_eq!(w.at("route"), "europe-amerique");
    assert_eq!(w.at("armee"), a.at("id"), "l'armée du port n'a pas embarqué");
}

/// Un port de lac, même le plus peuplé du camp, ne porte pas la route commerciale : on prend le port suivant, relié à
/// celui du partenaire par la mer (Sandusky, sur le lac Érié, puis un port des Antilles, pour une route avec une colonie
/// anglaise qui n'a de ports qu'en Amérique).
#[test]
fn la_route_commerciale_evite_un_port_de_lac() {
    let mut g = partie("FR");
    let place = |g: &Game, nom: &str| (0..g.nodes.len() as i64).find(|&n| g.geo.nodes.at(n).at("name") == nom).unwrap();
    let b = "AGB";
    let kingston = M::case_port(&g.geo, place(&g, "Kingston")).unwrap();
    // un port de mer des Antilles qui n'est pas anglais, à moins de 200 cases de Kingston par la mer
    let antilles = (0..g.nodes.len() as i64)
        .find(|&n| {
            g.nodes.at(n).at("owner") != b
                && g.geo.theatre_de(n) == Some("amerique")
                && C::port_de_mer(&g, n)
                && M::case_port(&g.geo, n).and_then(|c| M::chemin_mer(&g.geo, c, kingston)).is_some_and(|ch| ch.len() < 200)
        })
        .expect("pas de port des Antilles");
    let sandusky = place(&g, "Sandusky");
    for (n, pop) in [(sandusky, 10_000_000), (antilles, 5_000_000)] {
        g.nodes.at(n).update(&dict! {"owner" => "FR", "pop" => pop});
    }
    D::apply(&mut g, "FR", b, "commerce", 0, &Val::None, &Val::None);
    let r = g.commerce.at("routes").at("AGB-FR");
    assert!(r.at("de").is_some(), "pas de route : {r}");
    assert!(r.at("de") != sandusky && r.at("vers") != sandusky, "la route part du lac Érié : {r}");
}

fn place(g: &Game, nom: &str) -> i64 {
    (0..g.nodes.len() as i64).find(|&n| g.geo.nodes.at(n).at("name") == nom).unwrap_or_else(|| panic!("{nom} absent"))
}

/// Un port de mer des Antilles (au sud du 19e parallèle, à l'est du 75e méridien ouest).
fn port_des_antilles(g: &Game) -> i64 {
    (0..g.nodes.len() as i64)
        .find(|&n| {
            let gn = g.geo.nodes.at(n);
            g.geo.theatre_de(n) == Some("amerique") && C::port_de_mer(g, n) && g.geo.lat_of(gn.atf("y")) < 19.0 && g.geo.lon_of(gn.atf("x")) > -75.0
        })
        .expect("pas de port des Antilles")
}

/// Un très long trajet sur l'eau, des Antilles à Québec, réussit (avant, la recherche renonçait au-delà de 400 000 cases) ;
/// la route commerciale entre les deux se fait.
#[test]
fn un_long_trajet_des_antilles_a_quebec() {
    let mut g = partie("FR");
    let (quebec, antilles) = (place(&g, "Québec"), port_des_antilles(&g));
    let (cq, ca) = (M::case_port(&g.geo, quebec).unwrap(), M::case_port(&g.geo, antilles).unwrap());
    let ch = M::chemin_mer(&g.geo, ca, cq).expect("pas de chemin des Antilles à Québec");
    assert!(ch.len() > 300, "{} cases seulement", ch.len());
    assert_eq!(*ch.last().unwrap(), cq);
    assert!(M::chemin_mer(&g.geo, cq, ca).is_some(), "ni de Québec aux Antilles");
    // la route commerciale : Québec au joueur (son seul port d'Amérique), le port des Antilles à une colonie anglaise
    for (n, o, pop) in [(quebec, "FR", 10_000_000), (antilles, "AGB", 10_000_000)] {
        g.nodes.at(n).update(&dict! {"owner" => o, "pop" => pop});
    }
    D::apply(&mut g, "FR", "AGB", "commerce", 0, &Val::None, &Val::None);
    let r = g.commerce.at("routes").at("AGB-FR");
    assert_eq!((r.at("de"), r.at("vers")), (Val::from(antilles), Val::from(quebec)), "{r}");
    assert!(!r.has("saut"), "une route d'un seul théâtre ne saute pas");
}

/// Deux camps sans port dans un même théâtre : la route commerciale passe de l'un à l'autre par la route maritime qui les
/// relie (le chemin saute de sa case de départ à sa case d'arrivée) ; elle rapporte et se coupe comme les autres.
#[test]
fn une_route_commerciale_relie_deux_theatres() {
    let mut g = partie("FR");
    // la colonie anglaise n'a de ports qu'en Amérique, la France qu'en Europe
    assert!(g.owned_nodes("AGB").iter().all(|n| g.geo.theatre_de(n.ati("id")) == Some("amerique")));
    assert!(g.owned_nodes("FR").iter().all(|n| g.geo.theatre_de(n.ati("id")) == Some("europe")));
    D::apply(&mut g, "FR", "AGB", "commerce", 0, &Val::None, &Val::None);
    let r = g.commerce.at("routes").at("AGB-FR");
    assert!(r.at("de").is_some(), "pas de route : {r}");
    let (de, vers) = (r.ati("de"), r.ati("vers"));
    assert_eq!((g.geo.theatre_de(de), g.geo.theatre_de(vers)), (Some("amerique"), Some("europe")), "{r}");
    let rm = geo::route_mer(&g.geo, "amerique-europe").unwrap();
    let (ch, s) = (r.at("chemin"), r.ati("saut"));
    assert_eq!(json::dumps(&ch.at(s - 1)), json::dumps(&rm.at("de")), "avant le saut : le départ de la route maritime");
    assert_eq!(json::dumps(&ch.at(s)), json::dumps(&rm.at("vers")), "après le saut : son arrivée");
    // chaque morceau suit l'eau, case à case
    for (i, (a, b)) in ch.iter().zip(ch.iter().skip(1)).enumerate() {
        let pas = (a.at(0).i() - b.at(0).i()).abs().max((a.at(1).i() - b.at(1).i()).abs());
        assert!(pas == 1 || i as i64 + 1 == s, "saut au rang {}", i + 1);
    }
    let v = V::player_state(&mut g, 0).at("routes_mer").iter().find(|x| x.at("id") == "AGB-FR").expect("route absente de la vue");
    assert_eq!(v.ati("saut"), s);
    assert!(v.at("coupee").is_none() && g.factions.at("FR").at("_mer").atf("routes") > 0.0);
    // un corsaire sur le morceau d'Amérique la coupe
    let x = autre_port(&g, &["FR"]);
    let xp = g.owned_nodes(&x).iter().map(|n| n.ati("id")).find(|&n| C::port_de_mer(&g, n)).unwrap();
    let e = flotte(&mut g, &x, xp, &["corvette"]);
    assert!(M::ordre(&mut g, &x, &e.at("id"), &dict! {"ordre" => "corsaire", "cible" => "FR"}).0);
    let m = ch.at(s / 2);
    e.update(&dict! {"x" => m.at(0), "y" => m.at(1), "a_quai" => Val::None});
    C::revenus(&mut g);
    assert_eq!(g.factions.at("FR").at("_mer").atf("routes"), 0.0);
    assert!(g.factions.at(&x).at("_mer").atf("corsaires") > 0.0);
}

/// Le revenu de la mer suit les routes réellement ouvertes, jour après jour : une route coupée au milieu du mois ne
/// rapporte plus dès le lendemain, et rapporte de nouveau le jour où elle se rouvre.
#[test]
fn le_revenu_de_la_mer_suit_les_routes_du_jour() {
    let mut g = partie("FR");
    let b = autre_port(&g, &["FR"]);
    D::apply(&mut g, "FR", &b, "commerce", 0, &Val::None, &Val::None);
    let id = if "FR" < b.as_str() { format!("FR-{b}") } else { format!("{b}-FR") };
    let r = g.commerce.at("routes").at(&id);
    let routes = |g: &Game| g.factions.at("FR").at("_mer").atf("routes");
    assert!(routes(&g) > 0.0);
    g._blockade.push(r.at("de"));
    g.new_day();
    assert_eq!(routes(&g), 0.0, "la route coupée rapporte encore");
    g._blockade = conquete::pyset![];
    g.new_day();
    assert!(routes(&g) > 0.0, "la route rouverte ne rapporte pas");
    // et ce revenu entre au trésor chaque jour (compute_income le lit)
    g.compute_income();
    assert!(g.factions.at("FR").at("_trade").atf("livres") >= routes(&g) - 0.01);
}

/// Un corsaire sur un comptoir pille les marchands de sa cible : leur vente est perdue, il en prend sa part, la vue le
/// montre, et il finit par leur prendre une flûte.
#[test]
fn un_corsaire_pille_un_comptoir() {
    let mut g = partie("FR");
    let c = comptoir(&g, "mogador");
    let p = port_vers(&g, "FR", c);
    let f = flotte(&mut g, "FR", p, &["flute", "flute"]);
    f.update(&dict! {"x" => c.0, "y" => c.1, "a_quai" => Val::None});
    assert!(M::ordre(&mut g, "FR", &f.at("id"), &dict! {"ordre" => "commerce", "cible" => "mogador"}).0);
    C::revenus(&mut g);
    assert!(g.factions.at("FR").at("_mer").atf("comptoirs") > 0.0, "les marchands ne vendent pas");
    let x = autre_port(&g, &["FR"]);
    let xp = g.owned_nodes(&x).iter().map(|n| n.ati("id")).find(|&n| C::port_de_mer(&g, n)).unwrap();
    let k = flotte(&mut g, &x, xp, &["fregate"]);
    assert!(M::ordre(&mut g, &x, &k.at("id"), &dict! {"ordre" => "corsaire", "cible" => "FR"}).0);
    k.update(&dict! {"x" => c.0, "y" => c.1, "a_quai" => Val::None, "chemin" => list![], "dest" => Val::None});
    assert!(!g.at_war(&x, "FR"));
    C::revenus(&mut g);
    assert_eq!(g.factions.at("FR").at("_mer").atf("comptoirs"), 0.0, "la vente pillée rapporte encore");
    let attendu = R::CORSAIRE_PART * 2.0 * C::prix_du_mois(&g, "ivoire");
    assert!((g.factions.at(&x).at("_mer").atf("corsaires") - attendu).abs() < 0.02);
    assert!(C::comptoir_pille(&g, &k).is_some());
    let vc = V::player_state(&mut g, 0).at("comptoirs").iter().find(|c| c.at("id") == "mogador").unwrap();
    assert!(vc.atb("pille") && !vc.atb("dispute"), "{vc}");
    for _ in 0..30 {
        if f.at("navires").get_or("flute", 0).i() < 2 {
            break;
        }
        g.t += 30.0;
        C::mois(&mut g);
    }
    assert_eq!(f.at("navires").at("flute").i(), 1, "aucune flûte prise en trente mois");
    assert_eq!(k.at("navires").at("flute").i(), 1, "la flûte prise rejoint le corsaire");
}

/// L'IA ramène sa flotte d'expédition : restée dans un théâtre où elle n'a pas de port, l'armée débarquée, elle rentre
/// par la route maritime quand sa colonie n'est plus en guerre (pas avant).
#[test]
fn l_ia_ramene_sa_flotte_d_expedition() {
    let mut g = Game::new(carte(), "IMO", &Val::from("normal"), &Val::from(13), &Val::from("1700"));
    let mut ai = g.ais.get_mut("FR").unwrap().take().unwrap();
    // une flotte de guerre française au quai de Québec (la Nouvelle-France, vassale)
    let quebec = place(&g, "Québec");
    let route = geo::route_mer(&g.geo, "europe-amerique").unwrap();
    let p = port_vers(&g, "FR", (route.at("de").ati(0), route.at("de").ati(1)));
    let w = flotte(&mut g, "FR", p, &["fregate"]);
    let (qx, qy) = M::case_port(&g.geo, quebec).unwrap();
    w.update(&dict! {"x" => qx, "y" => qy, "a_quai" => quebec});
    g.set_status("AFR", "AGB", "guerre");
    ai.commerce_clock = 0.0;
    conquete::ai::commerce::jouer(&mut g, &mut ai);
    assert_eq!(w.at("ordre"), "", "la flotte rentre alors que la colonie est en guerre");
    g.set_status("AFR", "AGB", "paix");
    g.t += 1.0;
    ai.commerce_clock = 0.0;
    conquete::ai::commerce::jouer(&mut g, &mut ai);
    *g.ais.get_mut("FR").unwrap() = Some(ai);
    assert!(w.get("ordre") == "route" || C::est_en_mer(&g, &w.at("id")), "la flotte ne rentre pas : {w}");
    assert_eq!(w.at("route"), "amerique-europe");
}

/// Le coût d'un chemin sur l'eau (10 par pas droit, 14 en diagonale), depuis la case de départ.
fn cout_chemin(de: (i64, i64), ch: &[(i64, i64)]) -> u32 {
    let mut p = de;
    ch.iter().map(|&c| {
        let pas = if c.0 != p.0 && c.1 != p.1 { 14 } else { 10 };
        assert!((c.0 - p.0).abs() <= 1 && (c.1 - p.1).abs() <= 1, "le chemin saute de {p:?} à {c:?}");
        p = c;
        pas
    }).sum()
}

/// La plus courte distance sur l'eau (Dijkstra, mêmes pas que chemin_mer) dans la partie de la carte monde du départ.
fn distance_mer(geo: &GeoMap, de: (i64, i64), vers: (i64, i64)) -> Option<u32> {
    let p = geo.parties.iter().find(|p| p.ox <= de.0 && de.0 < p.ox + p.W && p.oy <= de.1 && de.1 < p.oy + p.H).unwrap();
    let mut d: std::collections::HashMap<(i64, i64), u32> = std::collections::HashMap::new();
    let mut tas = std::collections::BinaryHeap::new();
    d.insert(de, 0);
    tas.push(std::cmp::Reverse((0u32, de)));
    while let Some(std::cmp::Reverse((dc, c))) = tas.pop() {
        if c == vers {
            return Some(dc);
        }
        if d[&c] != dc {
            continue;
        }
        for (dx, dy, pas) in [(1, 0, 10), (-1, 0, 10), (0, 1, 10), (0, -1, 10), (1, 1, 14), (1, -1, 14), (-1, 1, 14), (-1, -1, 14)] {
            let v = (c.0 + dx, c.1 + dy);
            if v.0 < p.ox || v.1 < p.oy || v.0 >= p.ox + p.W || v.1 >= p.oy + p.H || !M::est_mer(geo, v.0, v.1) {
                continue;
            }
            if d.get(&v).is_none_or(|&x| dc + pas < x) {
                d.insert(v, dc + pas);
                tas.push(std::cmp::Reverse((dc + pas, v)));
            }
        }
    }
    None
}

/// chemin_mer (repères, départage) donne toujours un plus court chemin : son coût est celui d'une recherche simple, sur des
/// trajets longs que barre une terre (Méditerranée → Baltique, golfe du Mexique → Saint-Laurent), depuis un quai à terre.
#[test]
fn chemin_mer_reste_le_plus_court() {
    let g = partie("FR");
    let geo = &g.geo;
    let case = |nom: &str| M::case_port(geo, place(&g, nom)).unwrap_or_else(|| panic!("{nom} : pas de quai"));
    let quai = |nom: &str| {
        let n = g.geo.nodes.at(place(&g, nom));
        (n.atf("x") as i64, n.atf("y") as i64)
    };
    for (a, b, depuis_le_quai) in [("Marseille", "Stockholm", false), ("Venise", "Brest", true), ("Québec", "La Havane", false), ("Lisbonne", "Riga", true),
                                   ("La Nouvelle-Orléans", "Boston", false), ("Bombay", "Calcutta", true)] {
        let de = if depuis_le_quai { quai(a) } else { case(a) };
        let vers = case(b);
        let ch = M::chemin_mer(geo, de, vers).unwrap_or_else(|| panic!("{a} → {b} : pas de chemin"));
        assert_eq!(*ch.last().unwrap(), vers);
        let dep = if depuis_le_quai { ch[0] } else { de };
        let reste = if depuis_le_quai { &ch[1..] } else { &ch[..] };
        assert_eq!(Some(cout_chemin(dep, reste)), distance_mer(geo, dep, vers), "{a} → {b} : pas le plus court");
    }
}
