//! Les règles des quartiers (src/quartiers.rs) : hexagones, prise quartier par quartier, ruines, besoins, automatique, plafonds.
use conquete::engine::Game;
use conquete::geo::{GeoMap, VERSION_FRANCE};
use conquete::py::Val;
use conquete::{cities as CT, dict, list, quartiers as QU, rules as R};
use std::rc::Rc;

fn partie() -> Game {
    let d = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("geo_quartiers");
    std::fs::create_dir_all(&d).unwrap();
    std::env::set_var("CONQUETE_DATA", &d);
    Game::new(Rc::new(GeoMap::new(VERSION_FRANCE)), "FPA", &Val::from("normal"), &Val::from(1), &Val::from("1790"))
}

#[test]
fn quartiers() {
    let mut g = partie();
    let camp = "FPA";
    let cap = g.nodes.iter().find(|n| n.at("owner") == camp).unwrap();
    // les hexagones : le centre d'une place retombe sur lui-même, six voisins, chaque quartier a le sien, à terre
    let mut vus = std::collections::HashSet::new();
    for n in g.nodes.iter() {
        assert!(CT::slots(&n).len() as i64 <= CT::slot_count(&g, &n), "plafond de départ");
        for c in CT::slots(&n).keys() {
            let k = n.at("qcase").get(&c);
            assert!(k.is_some() && vus.insert(k.i()), "{} : {c} sans hexagone à lui", g.geo.nodes.at(n.at("id")).at("name"));
        }
    }
    assert!(vus.len() > 40, "les villes naissent avec des quartiers");
    // le plafond : on ne bâtit plus quand la ville est pleine
    let nid = cap.ati("id");
    for r in ["livres", "bois", "fer", "outils"] { g.factions.at(camp).at("res").set(r, 1e6); }
    for c in ["marche", "moulins", "atelier", "universite", "hospice", "haras", "fonderie"] { CT::slot_build(&mut g, camp, nid, c); cap.set("queue", list![]); let s = CT::slots(&cap); if s.get(c) == 0i64 { s.set(c, 1); } }
    assert_eq!(CT::slots(&cap).len() as i64, CT::slot_count(&g, &cap));
    assert!(CT::slot_count(&g, &cap) <= 6);
    // une ruine ne sert plus, puis on la relève
    let avant = CT::niveau(&cap, "marche");
    cap.set("qr", dict! {"marche" => 1});
    assert_eq!((avant, CT::niveau(&cap, "marche")), (1, 0));
    assert!(QU::reparer(&mut g, camp, nid, "marche").0);
    let q = cap.at("queue").pop(0);
    CT::finish(&mut g, &cap, &q);
    assert_eq!(CT::niveau(&cap, "marche"), 1);
    // les besoins : sans église ni hospice, une grande ville grogne
    let mieux = QU::humeur(&g, &cap);
    for c in ["eglise", "hospice"] { CT::slots(&cap).pop(c); }
    assert!(QU::humeur(&g, &cap).0 < mieux.0);

    // la prise : une armée énorme devant une ville neutre à trois quartiers
    let v = g.nodes.iter().find(|n| n.at("owner") == R::NEUTRAL && g.geo.nodes.at(n.at("id")).at("type") == "ville").unwrap();
    let vid = v.ati("id");
    v.set("slots", dict! {"marche" => 1, "eglise" => 1, "atelier" => 1});
    v.set("siege", Val::None);
    v.set("fort", 0);
    v.set("milice", 400.0);
    let a = g.armies.values().into_iter().find(|a| a.at("owner") == camp).unwrap();
    for r in a.at("regs").iter() { r.set("n", 20000.0); }
    a.set("at_node", vid);
    a.set("state", "idle");
    let d0 = g.node_defense_power(vid, true);
    let or = g.factions.at(camp).at("res").atf("livres");
    assert!(QU::prendre(&mut g, camp, &a, "marche", false).0);
    assert!(!QU::prendre(&mut g, camp, &a, "eglise", false).0, "un quartier par tour");
    assert_eq!(QU::pris(&v), ["marche"]);
    assert!(g.factions.at(camp).at("res").atf("livres") > or, "butin");
    assert!(g.node_defense_power(vid, true) < d0 * 0.95, "le centre-ville se défend moins bien");
    assert!(QU::detourne(&g, camp).get_or("livres", 0).f() > 0.0, "revenus détournés");
    while !QU::pris(&v).contains(&"eglise".to_string()) { // (une chance sur vingt d'échouer)
        a.set("qt", -100.0);
        assert!(QU::prendre(&mut g, camp, &a, "eglise", true).0);
    }
    assert!(QU::ruine(&v, "eglise"), "quartier brûlé");
    // la ville tombe : deux quartiers sur trois pris, elle se rend intacte
    g.capture(vid, camp, false);
    assert!(v.atf("stab") > 0.5 && !v.has("qp") && !QU::ruine(&v, "atelier") && !QU::ruine(&v, "marche"));
    // assaut direct du centre : des quartiers brûlent, les habitants sont en colère
    v.set("owner", R::NEUTRAL);
    v.set("qr", dict! {});
    g.capture(vid, camp, false);
    assert!(v.at("qr").len() >= 1 && v.atf("stab") < 0.3);
    // siège levé : les quartiers reviennent
    v.set("owner", R::NEUTRAL);
    v.set("qp", dict! {"marche" => camp});
    assert!(QU::pris(&v).is_empty());

    // l'automatique : la ville laissée à elle-même relève d'abord ses ruines, la capitale attend son maître
    v.set("owner", camp);
    v.set("queue", list![]);
    cap.set("queue", list![]);
    assert!(QU::auto(&g, &v) && !QU::auto(&g, &cap));
    QU::mois(&mut g);
    assert!(v.at("queue").iter().any(|q| v.at("qr").has(q.at("what"))), "relève ses ruines");
    assert!(cap.at("queue").len() == 0);
}
