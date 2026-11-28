//! Banc de la variété des unités (SPEC-UNITES.md) : la Garde, les régiments nationaux, les chevrons.
//!
//! POURQUOI CE BANC EXISTE. Une variante prend tout de sa famille (classe, arme, bâtiment, fiche) : un oubli la ferait
//! combattre dans la mauvaise arme. Un régiment national ne se lève que par son camp, la Garde à la capitale et en
//! nombre compté ; les chevrons ôtent de la perte de moral, sans compter deux fois la puissance de l'expérience.

mod fabrique_campagne;

use conquete::engine::{Date, Game};
use conquete::fiche as ST;
use conquete::geo::VERSION_EUROPE;
use conquete::py::Val;
use conquete::rules as R;
use conquete::views as V;
use conquete::{dict, list, tup};
use fabrique_campagne::{geo, partie_avec};

fn au(g: &mut Game, annee: i64) {
    g.start_ord = Date { year: annee, month: 6, day: 1 }.toordinal() - g.t as i64;
}

/// Une partie d'Europe, en 1750.
fn europe(pays: &str) -> Game {
    Game::new(geo(VERSION_EUROPE), pays, &Val::from("normal"), &Val::from(1), &Val::from("1750"))
}

/// Toutes les places tenues ont tous les bâtiments militaires, et le camp sait tout et a de quoi payer.
fn tout_bati(g: &mut Game, code: &str) {
    for n in g.owned_nodes(code).iter() {
        n.set("slots", dict! {"ecole_militaire" => 3, "haras" => 3, "fonderie" => 3});
        n.set("queue", list![]);
    }
    let f = g.factions.at(code);
    for t in R::TECH().keys().iter() {
        if !f.at("techs").has(t) {
            f.at("techs").push(t);
        }
    }
    for (k, v) in [("livres", 100000), ("armes", 10000), ("recrues", 10000), ("vivres", 10000), ("fer", 1000), ("bois", 1000)] {
        f.at("res").set(k, v);
    }
}

#[test]
fn chaque_variante_prend_sa_famille() {
    let units = R::UNITS();
    let mut n = 0;
    for (k, u) in units.items() {
        let b = u.at("base");
        assert!(units.has(&b), "{k} : famille {b} inconnue");
        if b == k {
            continue;
        }
        n += 1;
        let fam = units.at(&b);
        assert_eq!(u.at("cls"), fam.at("cls"), "{k} : classe");
        assert_eq!(u.at("light"), fam.at("light"), "{k} : légèreté");
        assert_eq!(R::arme_de(k.s()), R::arme_de(b.s()), "{k} : arme");
        assert!(R::UNIT_ORDER().has(&k), "{k} : absent de UNIT_ORDER");
        assert!(!u.at("short").s().is_empty() && !u.at("desc").s().is_empty(), "{k} : nom court ou description");
        if u.getb("irregulier") {
            assert!(!R::UNIT_REQ().has(&k), "{k} : irrégulier, sans bâtiment");
        } else {
            assert!(R::UNIT_REQ().has(&k) || !R::UNIT_REQ().has(&b), "{k} : le bâtiment de sa famille");
        }
        for c in u.get_or("camps", list![]).iter() {
            assert!(R::FACTIONS().has(&c), "{k} : camp {c} inconnu");
        }
        // la fiche : celle de la famille, à la mesure de la puissance
        let (fu, fb) = (ST::stats(k.s(), &Val::from(1), 0.0, &Val::None, false, 0.0, &Val::None), ST::stats(b.s(), &Val::from(1), 0.0, &Val::None, false, 0.0, &Val::None));
        let (mu, mb) = (fu.at("mel").at(0).f(), fb.at("mel").at(0).f());
        assert!((mu - mb * u.atf("power") / fam.atf("power")).abs() <= 1.0, "{k} : mêlée {mu} contre {mb}");
    }
    assert!(n >= 28, "{n} variantes");
    assert_eq!(R::arme_de("garde_pied"), "grenadiers");
    assert_eq!(R::arme_de("cosaques"), "cav");
    assert_eq!(R::arme_de("milice"), "inf");
    assert_eq!(R::arme_de("inconnue"), "inf");
    assert_eq!(R::UNIT_REQ().at("garde_pied"), tup!["ecole_militaire", 2]);
    assert!(!R::UNIT_REQ().has("highlanders") && !R::UNIT_REQ().has("cosaques"));
    assert_eq!(R::UNIT_REQ().at("uhlans"), R::UNIT_REQ().at("cavalerie"));
}

#[test]
fn chevrons() {
    for (xp, n) in [(0.0, 0), (9.9, 0), (10.0, 1), (24.0, 1), (25.0, 2), (40.0, 3), (59.0, 3), (60.0, 4), (80.0, 5), (100.0, 5)] {
        assert_eq!(R::chevrons(xp), n, "xp {xp}");
    }
    // la Garde naît avec 3 chevrons, les grenadiers avec 2
    assert_eq!(R::chevrons(R::UNITS().at("garde_pied").atf("xp0")), 3);
    assert_eq!(R::chevrons(R::UNITS().at("grenadiers").atf("xp0")), 2);
}

/// Deux régiments de ligne pareils sous le même feu : le vétéran à cinq chevrons perd un quart de moral de moins ; la
/// puissance ne bouge pas (reg_power compte déjà l'expérience, une seule fois).
#[test]
fn chevrons_et_moral() {
    let mut g = partie_avec("33", "1790", 1, "normal");
    let reg = |g: &mut Game, xp: f64| {
        let r = g.new_reg("ligne", &Val::None, &Val::from("33"));
        r.set("xp", xp);
        r.set("morale", 100.0);
        r
    };
    let (bleu, vieux) = (reg(&mut g, 0.0), reg(&mut g, 80.0));
    let side = || dict! {"owner" => "33", "armies" => list![], "node" => Val::None, "lost" => 0.0, "strat" => Val::None};
    let bt = dict! {"sides" => list![side(), side()]};
    let tg = list![tup![300, "ligne", "ligne", false, &bleu, Val::None, 1.0, 1.0], tup![300, "ligne", "ligne", false, &vieux, Val::None, 1.0, 1.0]];
    g.apply_typed_losses(&bt, 0, &tg, &[30.0, 30.0], 600.0, 1.0);
    let (pb, pv) = (100.0 - bleu.atf("morale"), 100.0 - vieux.atf("morale"));
    assert!(pb > 0.0);
    assert!((pv / pb - (1.0 - 5.0 * R::CHEVRON_MORAL)).abs() < 1e-9, "{pv} / {pb}");
    // la Garde à cheval plie encore moins (moral_k)
    let garde = g.new_reg("garde_cheval", &Val::None, &Val::from("33"));
    garde.set("xp", 0.0);
    garde.set("morale", 100.0);
    let tg = list![tup![200, "garde_cheval", "ligne", false, &garde, Val::None, 1.0, 1.0]];
    g.apply_typed_losses(&bt, 0, &tg, &[60.0], 600.0, 1.0);
    assert!((100.0 - garde.atf("morale") - pb * 0.7).abs() < 1e-6);
}

#[test]
fn la_garde_a_la_capitale_en_nombre_compte() {
    let mut g = partie_avec("33", "1790", 1, "normal");
    let code = g.player.clone();
    tout_bati(&mut g, &code);
    let cap = g.capital_of(&code).i();
    let ville = g.owned_nodes(&code).iter().map(|n| n.ati("id")).find(|&i| i != cap && g.geo.nodes.at(i).at("type") == "ville").unwrap();
    let gp = Val::from("garde_pied");
    assert!(g.can_recruit(&code, cap, &gp).0, "{}", g.can_recruit(&code, cap, &gp).1);
    let (ok, why) = g.can_recruit(&code, ville, &gp);
    assert!(!ok && why.contains("chef-lieu"), "{why}");
    // sans école militaire de niveau 2 : refusée
    g.nodes.at(cap).at("slots").set("ecole_militaire", 1);
    assert!(!g.can_recruit(&code, cap, &gp).0);
    g.nodes.at(cap).at("slots").set("ecole_militaire", 2);
    // deux au plus (en service ou en file)
    assert!(g.recruit(&code, cap, &gp).0);
    let r = g.new_reg("garde_pied", &Val::None, &Val::from(code.as_str()));
    g.nodes.at(cap).at("garrison").push(r);
    let (ok, why) = g.can_recruit(&code, cap, &gp);
    assert!(!ok && why.contains("2 régiments"), "{why}");
    // la Garde à cheval a son propre plafond, d'un régiment
    assert!(g.recruit(&code, cap, &Val::from("garde_cheval")).0);
    assert!(!g.can_recruit(&code, cap, &Val::from("garde_cheval")).0);
    // levée avec 3 chevrons et un moral au plus haut
    let r = g.new_reg("garde_pied", &Val::None, &Val::from(code.as_str()));
    assert_eq!(r.atf("xp"), 50.0);
    assert_eq!(r.atf("morale"), 100.0);
}

#[test]
fn regiments_nationaux_reserves_a_leur_camp() {
    let mut g = europe("RU");
    let ru = "RU";
    tout_bati(&mut g, ru);
    tout_bati(&mut g, "PL");
    let cap = g.capital_of(ru).i();
    let cos = Val::from("cosaques");
    assert!(g.can_recruit(ru, cap, &cos).0, "{}", g.can_recruit(ru, cap, &cos).1);
    let cap_pl = g.capital_of("PL").i();
    let (ok, why) = g.can_recruit("PL", cap_pl, &cos);
    assert!(!ok && why.contains("Réservé"), "{why}");
    assert!(g.can_recruit("PL", cap_pl, &Val::from("uhlans")).0);
    // hors des terres d'origine : une place polonaise prise par la Russie ne lève pas de cosaques
    g.nodes.at(cap_pl).set("owner", ru);
    let (ok, why) = g.can_recruit(ru, cap_pl, &cos);
    assert!(!ok && why.contains("origine"), "{why}");
    // les dates : la husaria est dissoute en 1776, les hussards de la Mort n'existent pas avant 1741
    au(&mut g, 1780);
    let cap_pl2 = g.owned_nodes("PL").iter().map(|n| n.ati("id")).find(|&i| g.geo.nodes.at(i).at("dept") == "PL").unwrap();
    assert!(!g.can_recruit("PL", cap_pl2, &Val::from("hussards_ailes")).0);
    // la page ne montre au joueur que ses régiments nationaux
    let nodes = V::player_state(&mut g, 0).at("nodes");
    let d = nodes.iter().find(|d| d.at("id") == cap).unwrap();
    let vus = |k: &str| d.at("ru").has(k) || d.at("rw").has(k);
    assert!(vus("cosaques") && vus("garde_pied"));
    assert!(!vus("uhlans") && !vus("highlanders"));
    // l'IA : la variante de son camp, puis la Garde
    let v: Vec<String> = R::variantes(ru, "cavalerie").iter().map(|x| x.string()).collect();
    assert_eq!(v, vec!["cosaques".to_string(), "garde_cheval".to_string()]);
    assert!(R::variantes("PL", "ligne").is_empty());
}

/// Une partie d'essai pour la page (cartes d'unité, fiche, chevrons) : la Russie de 1750, sa capitale bâtie, une garnison
/// de cosaques, de Gardes et de vétérans. `CONQUETE_PARTIE_UNITES=$PWD/saves cargo test --release -p conquete --test
/// bancs_unites partie -- --ignored` écrit `essai-unites.json` dans ce dossier.
#[test]
#[ignore]
fn partie() {
    let Some(dossier) = std::env::var_os("CONQUETE_PARTIE_UNITES") else { return };
    let mut g = europe("RU");
    tout_bati(&mut g, "RU");
    let cap = g.capital_of("RU").i();
    for (t, xp) in [("cosaques", 0.0), ("cosaques", 45.0), ("garde_pied", 50.0), ("garde_cheval", 85.0), ("ligne", 12.0), ("grenadiers", 30.0)] {
        let r = g.new_reg(t, &Val::None, &Val::from("RU"));
        r.set("xp", xp);
        g.nodes.at(cap).at("garrison").push(r);
    }
    let meta = dict! {"player" => "RU", "faction" => g.fname("RU"), "date" => g.date_str(&Val::None), "t" => g.t, "difficulty" => "normal", "auto" => false};
    let data = dict! {"meta" => meta, "game" => V::to_dict(&mut g)};
    std::fs::write(std::path::Path::new(&dossier).join("essai-unites.json"), conquete::py::json::dumps_avec(&data, conquete::py::json::Ecriture::default())).unwrap();
}
