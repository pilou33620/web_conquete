//! Les règles des quartiers (src/quartiers.rs) : hexagones, prise quartier par quartier, ruines, besoins, automatique, plafonds.
use conquete::diplomacy as D;
use conquete::engine::{marine as M, politique as PO, Game};
use conquete::geo::{GeoMap, VERSION_FRANCE};
use conquete::py::Val;
use conquete::{cities as CT, dict, list, quartiers as QU, rules as R};
use std::rc::Rc;

fn partie() -> Game {
    partie_de("1790")
}

fn partie_de(epoque: &str) -> Game {
    let d = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("geo_quartiers");
    std::fs::create_dir_all(&d).unwrap();
    std::env::set_var("CONQUETE_DATA", &d);
    Game::new(Rc::new(GeoMap::new(VERSION_FRANCE)), "FPA", &Val::from("normal"), &Val::from(1), &Val::from(epoque))
}

fn armee_de(g: &Game, camp: &str) -> Val {
    g.armies.values().into_iter().find(|a| a.at_is("owner", camp)).unwrap()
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
    // … et ses façades se ternissent, tout à fait en 25 ans ; satisfaite, elle se rénove en 5 ans
    let us = |g: &Game| { let d = dict! {}; QU::vue(g, &g.nodes.at(nid), &d); d.get_or("us", 0).i() };
    for _ in 0..13 * 12 { QU::vieillir(&g); }
    assert_eq!(us(&g), 2);
    for _ in 0..13 * 12 { QU::vieillir(&g); }
    assert_eq!(us(&g), 4);
    CT::slots(&cap).set("eglise", 1);
    assert_eq!(QU::humeur(&g, &cap).0, mieux.0);
    for _ in 0..5 * 12 + 1 { QU::vieillir(&g); }
    assert!(!cap.has("usure"));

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
    a.set("supply", 0.5);
    g.attrition(1.0);
    assert!(a.atf("supply") > 0.5, "l'armée se nourrit dans le quartier pris");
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

/// L'IA endettée renvoie des garnisons, mais garde un régiment dans sa capitale.
#[test]
fn ia_endettee_licencie() {
    let mut g = partie();
    let n = g.nodes.iter().find(|n| n.at("owner") == "FNI").unwrap();
    let r = g.nodes.iter().find_map(|n| n.at("garrison").iter().next()).expect("une garnison au départ");
    let regs: Val = (0..40).map(|i| { let x = r.copy(); x.set("id", format!("essai{i}")); x }).collect();
    n.set("garrison", regs);
    g.compute_income();
    let f = g.factions.at("FNI");
    assert!(f.at("income").at("livres") < 0i64);
    QU::mois(&mut g);
    assert_eq!(n.at("garrison").len(), 40, "pas de dette : personne ne part");
    f.at("res").set("livres", -500);
    QU::mois(&mut g);
    assert!((1..40).contains(&n.at("garrison").len()));
    g.compute_income();
    assert!(f.at("income").at("livres") > 0i64 || n.at("garrison").len() == 1);

    // les prises de guerre partent avant les garnisons ; la flotte vidée disparaît
    let reste = n.at("garrison").len();
    let (guerre, commerce) = (Val::from("essai_g"), Val::from("essai_c"));
    for (id, ordre) in [(&guerre, "garde"), (&commerce, "commerce")] {
        let fl = dict! {"id" => id, "owner" => "FNI", "x" => 0, "y" => 0, "navires" => dict! {}, "pv" => dict! {}, "ordre" => ordre, "bord" => Val::None};
        (0..60).for_each(|_| M::ajouter(&fl, "fregate", 1.0));
        g.flottes.set(id, fl);
    }
    g.compute_income();
    f.at("res").set("livres", -500);
    QU::mois(&mut g);
    assert_eq!(M::nb_navires(&g.flottes.at(&commerce)), 60);
    let partis = 60 - g.flottes.get(&guerre).truthy().then(|| M::nb_navires(&g.flottes.at(&guerre))).unwrap_or(0);
    assert!(partis > 0);
    assert!(partis == 60 || n.at("garrison").len() == reste, "les garnisons ne partent qu'après les navires");
}

/// Un trésor d'IA démesuré fond, un trésor ordinaire reste ; celui du joueur n'est jamais touché.
#[test]
fn ia_trop_riche_depense() {
    let mut g = partie();
    let camp = g.ais.keys().find(|c| **c != g.player).unwrap().clone();
    let joueur = g.player.clone();
    let livres = |g: &Game, c: &str| g.factions.at(c).at("res").atf("livres");
    for c in [&camp, &joueur] {
        g.factions.at(c.as_str()).at("res").set("livres", 1e6);
    }
    QU::mois(&mut g);
    assert!((740_000.0..800_000.0).contains(&livres(&g, &camp)), "{}", livres(&g, &camp));
    assert!(g.ais.contains_key(&joueur) || livres(&g, &joueur) > 950_000.0);
    (0..120).for_each(|_| QU::mois(&mut g));
    assert!(livres(&g, &camp) < 30_000.0);
    g.factions.at(camp.as_str()).at("res").set("livres", 3000);
    QU::faste(&mut g, &camp);
    assert_eq!(livres(&g, &camp), 3000.0);
}

/// Une guerre civile qui éclate juste après le calcul des revenus (refait au plus une fois par jour à plus de cinq camps) :
/// le camp rebelle a les siens avant de tenir ses comptes.
#[test]
fn camp_rebelle_ne_en_cours_de_journee() {
    let mut g = partie();
    g.step(0.1);
    for n in g.nodes.iter().filter(|n| n.at("owner") == "neutre").take(5) {
        n.set("owner", "FNI");
        n.set("stab", 0.1);
    }
    g._income_t = g.t;
    conquete::engine::politique::guerre_civile(&mut g, "FNI", "peuple", "republique").expect("pas de guerre civile");
    g.step(0.1);
}

/// Battue devant sa propre ville, une armée s'y enferme : le vainqueur qui arrive met le siège, sans nouvelle bataille chaque jour.
#[test]
fn armee_battue_chez_elle_s_enferme() {
    let mut g = partie();
    D::declare_war(&mut g, "FLI", "FPA", true);
    let (d, s) = (armee_de(&g, "FLI"), armee_de(&g, "FPA"));
    let lille = g.capital_of("FLI");
    d.set("at_node", &lille);
    s.set("at_node", Val::None);
    s.set("state", "move");
    assert!(!g.behind_walls(&d, &s), "fraîche, elle sort se battre");
    g.retreat(&d);
    assert!(d.at_is("state", "idle") && g.behind_walls(&d, &s));
    g.t += 31.0;
    assert!(!g.behind_walls(&d, &s), "un mois plus tard, elle peut ressortir");
}

/// La capitale tombe : l'offre de paix du vaincu, sans objet, disparaît, et l'annonce dit la vraie trêve.
#[test]
fn capitale_prise_traite_sans_offre_perimee() {
    let mut g = partie();
    let voisine = g.geo.nodes.iter().find(|n| g.nodes.at(n.at("id")).at("owner") == "neutre").unwrap().ati("id");
    let mut reste = 8;
    for n in g.nodes.iter() {
        if reste > 0 && n.at_is("owner", "neutre") && n.at("id") != voisine {
            n.set("owner", "FLI");
            reste -= 1;
        }
    }
    D::declare_war(&mut g, "FLI", "FPA", true);
    for (id, frm) in [("a", "FLI"), ("b", "FLY")] {
        g.proposals.push(dict! {"id" => id, "frm" => frm, "action" => "paix", "amount" => 0, "expires" => 1e9});
    }
    let lille = g.capital_of("FLI").i();
    g.capture(lille, "FPA", false);
    assert_eq!(g.nodes.at(lille).ats("owner"), "FLI", "le traité rend la capitale");
    assert_eq!(g.proposals.iter().map(|p| p.ats("frm")).collect::<Vec<_>>(), ["FLY"]);
    let texte = |g: &Game| g.events.iter().map(|e| e.ats("text")).filter(|t| t.starts_with("Paix signée")).collect::<Vec<_>>();
    assert!(texte(&g).iter().all(|t| t.contains("60 tours")) && !texte(&g).is_empty(), "{:?}", texte(&g));
}

#[test]
fn ia_ruinee_revolution() {
    // en 1760, un camp ruiné, battu et las de la guerre finit par connaître une révolution ; un camp en paix et à l'aise, non
    let mut g = partie_de("1700");
    g.t += 60.0 * 365.25;
    assert_eq!(g.year() as i64, 1760);
    let f = g.factions.at("FNI");
    let mois = |g: &mut Game, ruine: bool| {
        for m in 1..=24 {
            f.set("banqueroute", ruine);
            f.set("weary", if ruine { 80.0 } else { 0.0 });
            if ruine { PO::choc(g, "FNI", &dict! {"peuple" => 4, "noblesse" => 4}); } // (deux défaites par mois)
            PO::mois(g, conquete::engine::Date { year: 1760, month: (m - 1) % 12 + 1, day: 1 });
        }
    };
    mois(&mut g, false);
    assert_eq!(f.at("politique").get_or("revolutions", 0), 0i64);
    mois(&mut g, true);
    assert!(f.at("politique").get_or("revolutions", 0) > 0i64, "{}", f.at("politique").at("classes"));
}
