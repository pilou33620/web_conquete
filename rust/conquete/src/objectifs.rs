//! Les objectifs de campagne (cartes de France et du monde), au choix à l'écran de départ : quatre buts, un de chaque sorte (places à
//! tenir, richesse et prestige, épisode historique, villes satisfaites), et une date. Trois buts sur quatre : campagne réussie. Dans tous
//! les cas la partie continue jusqu'en 1899. Une campagne libre n'a rien (`g.but` vide), comme les anciennes sauvegardes.
//!
//! `g.but` = {duree, fin (année), etat: ''|'reussi'|'manque', liste: [{id, an, txt, etat, …ses nombres}]}.
use crate::engine::{Date, Game};
use crate::py::{self, Val};
use crate::rules as R;
use crate::{dict, list, quartiers as QU};

/// Buts à réussir sur les quatre.
pub const REUSSITE: usize = 3;

enum But {
    /// une place à prendre, à n'importe quel moment avant la date
    Prendre(&'static str),
    /// jugés au 1er janvier de l'année dite
    Garder(&'static [&'static str]),
    Mer,
    Savoir,
    Revolution,
    Paix,
}
use But::*;

/// (camps ; aucun : tous, année, but, texte). Le dernier qui tombe dans la campagne est choisi, ceux du camp d'abord. Les places sont
/// prises sur la carte du jeu (en 1700 la Prusse y tient déjà la Silésie), pas dans les livres : voir l'essai `histoire`.
const HISTOIRE: &[(&[&str], i64, But, &str)] = &[
    (&["GB"], 1759, Prendre("Québec"), "Prendre Québec, comme Wolfe en 1759"),
    (&["GB"], 1805, Mer, "Trafalgar : avoir la première flotte du monde"),
    (&["AFR"], 1763, Garder(&["Québec", "Montréal"]), "Garder Québec et Montréal malgré la guerre de Sept Ans"),
    (&["ATC"], 1776, Prendre("Québec"), "Prendre Québec, l’invasion manquée de 1775"),
    (&["FR"], 1745, Prendre("Bruxelles"), "Prendre Bruxelles, après Fontenoy"),
    (&["FR"], 1799, Revolution, "Traverser la Révolution"),
    (&["PR"], 1772, Prendre("Dantzig"), "Prendre Dantzig, le partage de la Pologne"),
    (&["AU"], 1742, Prendre("Breslau"), "Reprendre la Silésie : Breslau"),
    (&["SE"], 1721, Prendre("Riga"), "Reprendre Riga, la grande guerre du Nord"),
    (&["RU"], 1795, Prendre("Varsovie"), "Prendre Varsovie, le dernier partage de la Pologne"),
    (&["PL"], 1795, Garder(&["Varsovie", "Cracovie", "Dantzig"]), "Échapper aux partages : garder Varsovie, Cracovie et Dantzig"),
    (&["ES"], 1783, Prendre("Gibraltar"), "Reprendre Gibraltar, le grand siège"),
    (&["OT"], 1739, Prendre("Azov"), "Reprendre Azov à la Russie"),
    (&["IMA"], 1771, Prendre("Delhi"), "Entrer à Delhi, comme les Marathes en 1771"),
    (&["IMO"], 1771, Garder(&["Delhi", "Agra"]), "Garder Delhi et Agra, le cœur de l’empire"),
    (&[], 1748, Paix, "La paix d’Aix-la-Chapelle : en paix avec tous, et au moins un allié"),
    (&[], 1799, Revolution, "Traverser la Révolution"),
    (&[], 1815, Paix, "Le congrès de Vienne : en paix avec tous, et au moins un allié"),
    (&[], 1851, Revolution, "Traverser le printemps des peuples"),
    (&[], 1882, Savoir, "L’école pour tous : un collège ou une université dans cinq villes"),
    (&[], 1889, Savoir, "L’Exposition universelle : un collège ou une université dans cinq villes"),
];

fn ville(g: &Game, n: &Val) -> bool {
    matches!(g.geo.nodes.at(n.at("id")).ats("type").as_str(), "ville" | "capitale")
}
/// Les villes d'un camp sans ruine et dont tous les besoins sont satisfaits.
fn villes(g: &Game, code: &str) -> usize {
    g.owned_nodes(code).iter().filter(|n| ville(g, n) && !n.getb("qr") && QU::besoins(g, n).iter().all(|b| b.1)).count()
}
/// Le rang du joueur (1 : le premier) parmi les camps en vie, selon une mesure.
fn rang(g: &Game, x: impl Fn(&str) -> i64) -> usize {
    let moi = x(&g.player);
    1 + g.factions.items().into_iter().filter(|(c, f)| f.atb("alive") && *c != g.player && x(c.s()) > moi).count()
}
fn tient(g: &Game, nom: &str) -> bool {
    g.geo.nodes.iter().any(|n| n.at_is("name", nom) && g.nodes.at(n.at("id")).at("owner") == g.player)
}

/// Donne ses objectifs à une partie neuve ; duree : 'courte' (50 ans) ou 'longue' (100 ans), au plus tard en 1899.
pub fn poser(g: &mut Game, duree: &str) {
    if !QU::actif(g) || !matches!(duree, "courte" | "longue") {
        return;
    }
    let (long, moi) = (duree == "longue", g.player.clone());
    let debut = g.date(&Val::None).year;
    let fin = if long { (debut + 100).min(1899) } else { (debut + 50).min((debut + 1899) / 2) };
    // les places : ce qu'on a et sa part des places neutres, selon sa taille (en France, chaque camp part d'une seule ville) et
    // la part de la carte encore libre (sur le Monde, où la moitié est prise, les IA vont moins loin), plus un quart (campagne
    // longue : un peu plus de la moitié), dont la ville étrangère la plus proche de la capitale
    let miennes = g.owned_nodes(&moi);
    let neutres = g.nodes.iter().filter(|n| n.at("owner") == R::NEUTRAL).count();
    let part = miennes.len() as f64 * neutres as f64 / (g.nodes.len() - neutres).max(1) as f64;
    let n = (miennes.len() as f64 + part * neutres as f64 / g.nodes.len() as f64).floor();
    let places = n as i64 + if long { (n * 0.6).ceil().clamp(8.0, 30.0) } else { (n * 0.25).ceil().clamp(3.0, 10.0) } as i64;
    let cap = g.geo.nodes.at(g.capital_of(&moi));
    let loin = |n: &Val| (n.atf("x") - cap.atf("x")).powi(2) + (n.atf("y") - cap.atf("y")).powi(2);
    let cible = g.nodes.iter().filter(|n| ville(g, n) && n.at("owner") != moi).map(|n| g.geo.nodes.at(n.at("id")))
        .min_by(|a, b| loin(a).total_cmp(&loin(b))).map(|n| n.ats("name")).unwrap_or_default();
    // le prestige : la première moitié (le premier quart) de ceux qui sont devant, sans demander plus de 10 (20) rangs gagnés
    let r = rang(g, |c| g.prestige(c));
    let r = r.div_ceil(if long { 4 } else { 2 }).max(r.saturating_sub(if long { 20 } else { 10 }));
    // le trésor : un an de revenus (deux ans et demi), au moins 10 000 livres (25 000)
    let revenu = g.factions.at(&moi).at("income").atf("livres") * 30.4 / 1000.0;
    let livres = if long { (revenu * 30.0).ceil().max(25.0) } else { (revenu * 12.0).ceil().max(10.0) } as i64 * 1000;
    // les villes : plus de la moitié de celles qui réclament, et quelques autres
    let (sat, v) = (villes(g, &moi), miennes.iter().filter(|n| ville(g, n)).count());
    let reste = (v - sat) as f64;
    let sat = if long { (sat + (reste * 0.9).ceil() as usize + 5).max(8) } else { (sat + (reste * 0.6).ceil() as usize + 2).max(5) };
    let liste = list![
        dict! {"id" => "places", "an" => fin, "n" => places, "cible" => &cible,
               "txt" => format!("Tenir {places} places, dont {cible}")},
        dict! {"id" => "richesse", "an" => fin, "livres" => livres, "rang" => r as i64,
               "txt" => format!("Avoir {} livres et être {} au prestige", R::nb(livres as f64), if r == 1 { "le premier".into() } else { format!("parmi les {r} premiers") })}
    ];
    let dans = |h: &&(&[&str], i64, But, &str)| h.1 >= debut + 5 && h.1 <= fin && !matches!(h.2, Prendre(p) if tient(g, p));
    let i = HISTOIRE.iter().rposition(|h| h.0.contains(&moi.as_str()) && dans(&h)).or_else(|| HISTOIRE.iter().rposition(|h| h.0.is_empty() && dans(&h)));
    if let Some(i) = i {
        let h = &HISTOIRE[i];
        let detail = if matches!(h.2, Revolution) { " : ni guerre civile, ni peuple en colère (moins de 50)" } else { "" };
        liste.push(dict! {"id" => "histoire", "an" => h.1, "h" => i as i64, "txt" => format!("{}{detail}", h.3), "jour" => !matches!(h.2, Prendre(_))});
    }
    liste.push(dict! {"id" => "villes", "an" => fin, "n" => sat as i64, "txt" => format!("Avoir {sat} villes sans ruine, tous leurs besoins satisfaits")});
    for o in liste.iter() {
        o.set("etat", "");
    }
    g.but = dict! {"duree" => duree, "fin" => fin, "etat" => "", "liste" => liste};
    let t = format!("Campagne {duree} : {REUSSITE} objectifs sur {} avant {fin}. Ensuite, la partie continue jusqu'en 1899.", g.but.at("liste").len());
    g.log("info", &t, &dict! {"important" => true});
}

/// Où en est un but : (atteint à cet instant, « 12 / 15 »).
fn mesure(g: &Game, o: &Val) -> (bool, String) {
    let moi = g.player.as_str();
    let f = g.factions.at(moi);
    match o.ats("id").as_str() {
        "places" => {
            let (n, c) = (g.owned_nodes(moi).len() as i64, tient(g, &o.ats("cible")));
            (n >= o.ati("n") && c, format!("{n} / {}, {} {}", o.ati("n"), o.ats("cible"), if c { "tenue" } else { "à prendre" }))
        }
        "richesse" => {
            let (l, r) = (py::int(f.at("res").atf("livres")), rang(g, |c| g.prestige(c)) as i64);
            (l >= o.ati("livres") && r <= o.ati("rang"), format!("{} livres, {r}{} au prestige", R::nb(l as f64), if r == 1 { "er" } else { "e" }))
        }
        "villes" => {
            let n = villes(g, moi) as i64;
            (n >= o.ati("n"), format!("{n} / {}", o.ati("n")))
        }
        _ => match &HISTOIRE[o.ati("h") as usize].2 {
            Prendre(p) => (tient(g, p), String::new()),
            Garder(l) => {
                let n = l.iter().filter(|p| tient(g, p)).count();
                (n == l.len(), format!("{n} / {}", l.len()))
            }
            Mer => {
                let navires = |c: &str| g.flottes.values().iter().filter(|x| x.at("owner") == c).map(crate::engine::marine::nb_navires).sum::<i64>();
                let (n, r) = (navires(moi), rang(g, navires));
                (n > 0 && r == 1, format!("{n} navires, {r}{} flotte", if r == 1 { "re" } else { "e" }))
            }
            Savoir => {
                let n = g.owned_nodes(moi).iter().filter(|n| crate::cities::niveau(n, "universite") > 0).count();
                (n >= 5, format!("{n} / 5"))
            }
            Revolution => {
                let guerre = g.factions.values().iter().any(|x| x.atb("alive") && x.get_or("politique", dict! {}).get("rebelle_de") == moi);
                let m = f.at("politique").at("classes").at("peuple").atf("mecontentement");
                (!guerre && m < 50.0, format!("colère du peuple {}{}", py::round(m), if guerre { ", guerre civile" } else { "" }))
            }
            Paix => {
                let etat = |s: &str| g.factions.items().into_iter().filter(|(c, x)| x.atb("alive") && *c != moi && g.status(moi, c.s()) == s).count();
                let (gu, al) = (etat("guerre"), etat("alliance"));
                (gu == 0 && al > 0, format!("{gu} guerre{}, {al} allié{}", if gu > 1 { "s" } else { "" }, if al > 1 { "s" } else { "" }))
            }
        },
    }
}

/// Chaque mois : les buts atteints le restent, les dates passées tombent, et la campagne se conclut une fois.
pub fn mois(g: &mut Game, d: Date) {
    if !g.but.truthy() || g.but.at("etat").truthy() || g.over.truthy() {
        return;
    }
    let liste = g.but.at("liste");
    for o in liste.iter().filter(|o| !o.at("etat").truthy()) {
        let echu = d.year >= o.ati("an");
        if o.getb("jour") && !echu {
            continue;
        }
        let ok = mesure(g, &o).0;
        if ok || echu {
            o.set("etat", if ok { "fait" } else { "manque" });
            let t = format!("Objectif {} : {}.", if ok { "atteint" } else { "manqué" }, o.ats("txt"));
            g.log("info", &t, &dict! {"important" => true});
        }
    }
    let (faits, reste) = (liste.iter().filter(|o| o.at_is("etat", "fait")).count(), liste.iter().any(|o| !o.at("etat").truthy()));
    if reste {
        return;
    }
    let win = faits >= REUSSITE;
    g.but.set("etat", if win { "reussi" } else { "manque" });
    let t = format!("Campagne {} : {faits} objectifs sur {}. La partie continue.", if win { "réussie" } else { "manquée" }, liste.len());
    g.log("epoque", &t, &dict! {"important" => true});
    g.alert_pause(true);
}

/// Pour la page : les buts et où ils en sont.
pub fn vue(g: &Game, out: &Val) {
    if !g.but.truthy() {
        return;
    }
    let liste: Val = g.but.at("liste").iter().map(|o| {
        let ou = if o.at("etat").truthy() { String::new() } else { mesure(g, &o).1 };
        dict! {"id" => o.at("id"), "txt" => o.at("txt"), "an" => o.at("an"), "jour" => o.getb("jour"), "etat" => o.at("etat"), "ou" => ou}
    }).collect();
    out.set("but", dict! {"duree" => g.but.at("duree"), "fin" => g.but.at("fin"), "etat" => g.but.at("etat"), "faut" => REUSSITE as i64, "liste" => liste});
}
