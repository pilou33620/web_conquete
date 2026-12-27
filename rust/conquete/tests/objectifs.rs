//! Les objectifs de campagne (src/objectifs.rs) : posés au départ, atteints ou manqués à leur date, gardés dans la sauvegarde.
use conquete::engine::{Date, Game};
use conquete::geo::{GeoMap, VERSION_FRANCE, VERSION_MONDE};
use conquete::py::Val;
use conquete::{dict, objectifs as O, views as V};
use std::rc::Rc;

fn geo(v: i64) -> Rc<GeoMap> {
    let d = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("geo_objectifs");
    std::fs::create_dir_all(&d).unwrap();
    std::env::set_var("CONQUETE_DATA", &d);
    Rc::new(GeoMap::new(v))
}
fn partie(geo: &Rc<GeoMap>, camp: &str, an: &str, duree: &str) -> Game {
    let mut g = Game::new(geo.clone(), camp, &Val::from("normal"), &Val::from(1), &Val::from(an));
    O::poser(&mut g, duree);
    g
}
fn but(g: &Game, id: &str) -> Val {
    g.but.at("liste").iter().find(|o| o.at_is("id", id)).unwrap()
}

#[test]
fn campagne() {
    let geo = geo(VERSION_FRANCE);
    assert!(!partie(&geo, "FPA", "1700", "libre").but.truthy());
    let mut g = partie(&geo, "FPA", "1700", "courte");
    assert_eq!((g.but.ati("fin"), g.but.at("liste").len()), (1750, 4));
    // rien n'est acquis au départ
    O::mois(&mut g, Date::new(1700, 4, 1));
    assert!(g.but.at("liste").iter().all(|o| !o.at("etat").truthy()));
    // l'argent et le rang, une fois atteints, le restent
    g.factions.at("FPA").at("res").set("livres", 50000.0);
    g.factions.at("FPA").set("prestige", 1e6);
    O::mois(&mut g, Date::new(1700, 5, 1));
    g.factions.at("FPA").at("res").set("livres", 0.0);
    O::mois(&mut g, Date::new(1700, 6, 1));
    assert_eq!(but(&g, "richesse").at("etat"), "fait");
    // les places : le compte, et la ville voulue
    let p = but(&g, "places");
    for n in g.nodes.iter() { n.set("owner", "FPA"); }
    O::mois(&mut g, Date::new(1700, 7, 1));
    assert_eq!(p.at("etat"), "fait");
    // la sauvegarde garde les buts
    let d = V::to_dict(&mut g);
    assert_eq!(d.at("but").at("liste").len(), 4);
    // la date passée : le reste est manqué ou atteint, la campagne se conclut une fois, la partie continue
    O::mois(&mut g, Date::new(1750, 1, 1));
    assert!(g.but.at("liste").iter().all(|o| o.at("etat").truthy()) && g.but.at("etat").truthy() && !g.over.truthy());
    let out = dict! {};
    O::vue(&g, &out);
    assert_eq!(out.at("but").at("liste").len(), 4);
}

/// Chaque épisode daté se joue sur la carte : sa place existe, et le but tient entre le début et la fin de la campagne.
#[test]
fn histoire() {
    let geo = geo(VERSION_MONDE);
    for (camp, an, duree, mot) in [("GB", "1700", "longue", "Québec"), ("GB", "1790", "courte", "flotte"), ("FR", "1700", "courte", "Bruxelles"),
        ("FR", "1700", "longue", "Révolution"), ("PR", "1700", "longue", "Dantzig"), ("AU", "1700", "courte", "Breslau"), ("SE", "1700", "courte", "Riga"),
        ("RU", "1700", "longue", "Varsovie"), ("PL", "1700", "longue", "Cracovie"), ("ES", "1700", "longue", "Gibraltar"), ("OT", "1700", "courte", "Azov"),
        ("IMA", "1700", "longue", "Delhi"), ("IMO", "1700", "longue", "Agra"), ("AFR", "1700", "longue", "Montréal"), ("ATC", "1700", "longue", "Québec")] {
        let g = partie(&geo, camp, an, duree);
        let h = but(&g, "histoire");
        assert!(h.ats("txt").contains(mot), "{camp} {an} : {}", h.ats("txt"));
        for p in ["Québec", "Montréal", "Bruxelles", "Dantzig", "Breslau", "Riga", "Varsovie", "Cracovie", "Gibraltar", "Azov", "Delhi", "Agra"] {
            assert!(geo.nodes.iter().any(|n| n.at_is("name", p)), "{p} n'est pas sur la carte");
        }
        assert!(h.ati("an") <= g.but.ati("fin"));
    }
}

/// Tous les camps, toutes les époques : quatre buts, dont aucun n'est déjà atteint au départ.
#[test]
fn tous_les_camps() {
    for v in [VERSION_FRANCE, VERSION_MONDE] {
        let geo = geo(v);
        for an in ["1700", "1790", "1813", "1870"] {
            for duree in ["courte", "longue"] {
                for c in geo.playable_codes.to_list().iter().step_by(if v == VERSION_MONDE { 9 } else { 4 }) {
                    let mut g = partie(&geo, c.s(), an, duree);
                    let d = g.date(&Val::None);
                    O::mois(&mut g, d);
                    let l = g.but.at("liste");
                    println!("{c} {an} {duree} : {}", l.iter().map(|o| o.ats("txt")).collect::<Vec<_>>().join(" | "));
                    assert!(l.len() == 4 && l.iter().all(|o| !o.at("etat").truthy()), "{c} {an} {duree} {l}");
                }
            }
        }
    }
}
