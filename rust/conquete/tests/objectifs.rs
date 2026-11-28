//! Banc d'essai des objectifs de campagne (SPEC-OBJECTIFS.md) : tables (chaque place nommée existe sur sa carte, sans
//! ambiguïté), règle générale, victoire par les objectifs puis « continuer », défaite à la date limite, épisode réussi,
//! épisode manqué, épisodes d'une partie sans fin, sauvegarde relue, IA sans objectif. Sur la carte d'Aquitaine.

mod fabrique_campagne;

use conquete::engine::objectifs::{self as OB, Cond};
use conquete::engine::{Date, Game};
use conquete::py::{json, Val};
use conquete::rules as R;
use conquete::turns as TT;
use conquete::views as V;
use fabrique_campagne::{jouer_mois, partie, partie_avec, GEO};

/// (nom, code, type) des lieux d'une carte (« aquitaine » ou l'id d'un théâtre), tels que ses fichiers les donnent.
fn lieux(carte: &str) -> Vec<(String, String, String)> {
    let l = if carte == "aquitaine" {
        conquete::places::PLACES()
    } else {
        json::loads(conquete::geo::THEATRES.iter().find(|t| t.id == carte).unwrap().places).unwrap()
    };
    l.iter().map(|p| (p.ats(0), p.ats(3), p.ats(4))).collect()
}

/// La ville de ce nom se trouve sans ambiguïté : une seule ville de ce nom, ou une seule capitale.
fn sans_ambiguite(lieux: &[(String, String, String)], nom: &str) -> bool {
    let v: Vec<_> = lieux.iter().filter(|l| l.0 == nom && (l.2 == "capitale" || l.2 == "ville")).collect();
    v.len() == 1 || v.iter().filter(|l| l.2 == "capitale").count() == 1
}

#[test]
fn chaque_place_nommee_existe_sur_sa_carte() {
    for &(code, nc, pc, nl, pl) in OB::table() {
        let carte = OB::carte_du_camp(code);
        let l = lieux(carte);
        assert!(l.iter().any(|x| x.1 == code), "{code} n'est pas un camp de {carte}");
        assert!(nc < nl, "{code} : Longue doit demander plus que Courte");
        let depart = l.iter().filter(|x| x.1 == code && (x.2 == "capitale" || x.2 == "ville")).count() as i64;
        assert!(nc > depart, "{code} : {nc} villes en Courte, il en a déjà {depart}");
        for nom in pc.iter().chain(pl) {
            assert!(sans_ambiguite(&l, nom), "{code} : « {nom} » introuvable ou ambiguë sur la carte {carte}");
            assert!(l.iter().any(|x| x.0 == *nom && x.1 != code), "{code} : « {nom} » est déjà à lui");
        }
    }
    let mut ids = std::collections::HashSet::new();
    for e in OB::EPISODES {
        assert!(ids.insert(e.id), "épisode en double : {}", e.id);
        let l = lieux(e.carte);
        for q in e.qui {
            assert!(l.iter().any(|x| x.1 == *q), "{} : {q} n'est pas de la carte {}", e.id, e.carte);
        }
        assert!(e.mois > 0 && !e.conds.is_empty() && !e.texte.is_empty(), "{}", e.id);
        for c in e.conds {
            match c {
                Cond::Tenir(noms) => {
                    for nom in *noms {
                        assert!(sans_ambiguite(&l, nom), "{} : « {nom} » introuvable ou ambiguë", e.id);
                    }
                }
                Cond::Guerre(o) => assert!(l.iter().any(|x| x.1 == *o), "{} : {o}", e.id),
                Cond::Tech(t) => assert!(R::TECH().has(*t), "{} : technologie {t}", e.id),
                _ => {}
            }
        }
        for t in [e.gain.tech, e.perte.tech] {
            assert!(t.is_empty() || R::TECH().has(t), "{} : technologie {t}", e.id);
        }
    }
}

#[test]
fn la_regle_generale_et_les_dates_limites() {
    let g = partie();
    let (n, places) = OB::regle(&g, "33", false);
    assert_eq!(n, 13); // 10 villes au départ, + 3
    assert_eq!(places.len(), 2);
    let (n, places) = OB::regle(&g, "33", true);
    assert_eq!(n, 16);
    assert_eq!(places.len(), 4);
    assert!(g.geo.nodes.at(places[0]).at_is("type", "capitale")); // la capitale étrangère la plus proche
    for &p in &places {
        assert!(!g.geo.nodes.at(p).at_is("dept", "33"));
    }
    // dates limites : 1790 → 1811 et 1841 ; 1870 → 1891 et 1900 (au plus)
    for (epoque, camp, fin) in [("1790", "courte", 1811), ("1790", "longue", 1841), ("1870", "courte", 1891), ("1870", "longue", 1900)] {
        let mut g = partie_avec("24", epoque, 1, "normal");
        OB::choisir(&mut g, &Val::from(camp));
        assert_eq!(Date::fromordinal(g.objectifs.ati("fin")), Date::new(fin, 1, 1), "{epoque} {camp}");
        assert_eq!(g.objectifs.at("places").at(0), g.capital_of("24"));
    }
}

/// Le joueur prend toutes les places nommées, puis des villes jusqu'au compte.
fn tout_prendre(g: &mut Game) {
    let p = g.player.clone();
    for n in g.objectifs.at("places").iter() {
        g.nodes.at(&n).set("owner", &p);
    }
    let reste: Vec<Val> = g.geo.nodes.iter().filter(|n| n.at_is("type", "ville")).map(|n| n.at("id")).collect();
    for nid in reste {
        if OB::villes(g, &p) >= g.objectifs.ati("villes") {
            break;
        }
        g.nodes.at(&nid).set("owner", &p);
    }
}

#[test]
fn victoire_par_les_objectifs_puis_continuer() {
    let mut g = partie();
    OB::choisir(&mut g, &Val::from("courte"));
    assert_eq!(g.objectifs.ati("villes"), 14);
    let noms: Vec<String> = g.objectifs.at("places").iter().map(|n| g.geo.nodes.at(n).ats("name")).collect();
    assert_eq!(noms, ["Bordeaux", "Bergerac", "Marmande"]);
    assert!(g.events.iter().any(|e| e.ats("text").starts_with("Objectif de la campagne courte : tenir 14 villes")));
    jouer_mois(&mut g, 1);
    assert!(!g.over.truthy());
    tout_prendre(&mut g);
    // le tour des IA s'arrête sur la victoire
    TT::go(&mut g);
    for _ in 0..600 {
        if g.over.truthy() || g.tour.at("end").is_none() {
            break;
        }
        TT::advance(&mut g, 1.0);
        if g.tour.at("stop").truthy() {
            TT::go(&mut g);
        }
    }
    assert!(g.over.is_dict() && g.over.at_is("result", "victoire") && g.over.getb("objectifs"), "{}", g.over);
    assert_eq!(g.objectifs.at("etat"), "gagne");
    let vue = V::player_state(&mut g, 0);
    assert!(vue.at("objectifs").getb("remplis"));
    // la partie continue
    let r = OB::commande(&mut g, &conquete::dict! {"cmd" => "objectifs", "sub" => "continuer"});
    assert!(r.getb("ok"), "{r}");
    assert!(!g.over.truthy());
    assert_eq!(g.objectifs.at("etat"), "continue");
    let t = g.t;
    jouer_mois(&mut g, 1);
    assert!(g.t > t + 20.0 && !g.over.truthy());
    assert!(!OB::commande(&mut g, &conquete::dict! {"sub" => "continuer"}).getb("ok")); // plus rien à continuer
}

#[test]
fn defaite_a_la_date_limite() {
    let mut g = partie();
    OB::choisir(&mut g, &Val::from("courte"));
    g.objectifs.at("vus").extend(&OB::EPISODES.iter().map(|e| Val::from(e.id)).collect::<Val>()); // (sans épisodes)
    g.t = (g.objectifs.ati("fin") - g.start_ord) as f64 - 20.0;
    g._last_day = g.t as i64;
    jouer_mois(&mut g, 2);
    assert!(g.over.is_dict() && g.over.at_is("result", "defaite") && g.over.getb("objectifs"), "{}", g.over);
    assert!(g.over.ats("text").contains("il manque Bergerac et Marmande"), "{}", g.over);
    assert_eq!(g.objectifs.at("etat"), "perdu");
    assert!(!OB::commande(&mut g, &conquete::dict! {"sub" => "continuer"}).getb("ok"));
}

/// Avance la partie au jour d'avant cette date, sans la jouer (les épisodes d'avant sont marqués vus).
fn au_jour(g: &mut Game, d: Date) {
    let o = d.toordinal();
    for e in OB::EPISODES {
        if Date::new(e.date.0, e.date.1, e.date.2).toordinal() < o {
            g.objectifs.at("vus").push(e.id);
        }
    }
    g.t = (o - g.start_ord) as f64 - 1.0;
    g._last_day = g.t as i64;
}

#[test]
fn un_episode_reussi_et_un_episode_manque() {
    let mut g = partie();
    let p = g.player.clone();
    OB::choisir(&mut g, &Val::from("longue"));
    // « La patrie en danger » (11 juillet 1792) : 14 régiments en deux ans
    au_jour(&mut g, Date::new(1792, 7, 11));
    jouer_mois(&mut g, 1);
    let ep = |g: &Game, id: &str| g.objectifs.at("episodes").iter().find(|x| x.at_is("id", &id));
    let x = ep(&g, "aq_patrie").expect("l'épisode a commencé");
    assert_eq!(x.at("etat"), "en_cours");
    assert!(g.events.iter().any(|e| e.at_is("kind", "objectif") && e.at_is("issue", "debut") && e.ats("text").starts_with("La patrie en danger")));
    let vue = V::player_state(&mut g, 0).at("objectifs");
    let v = vue.at("episodes").iter().find(|e| e.at_is("id", "aq_patrie")).unwrap();
    assert!(!v.at("conds").at(0).getb("ok") && v.at("gain").len() == 2, "{v}");
    let (recrues, gloire) = (g.factions.at(&p).at("res").atf("recrues"), g.factions.at(&p).get_or("glory", 0.0).f());
    let cap = g.capital_of(&p);
    while OB::regiments(&g, &p) < 14 {
        let r = g.new_reg("ligne", &Val::None, &Val::from(p.as_str()));
        g.nodes.at(&cap).at("garrison").push(r);
    }
    jouer_mois(&mut g, 1);
    assert_eq!(ep(&g, "aq_patrie").unwrap().at("etat"), "reussi");
    assert!(g.factions.at(&p).at("res").atf("recrues") > recrues + 300.0);
    assert!(g.factions.at(&p).get_or("glory", 0.0).f() >= gloire + 8.0);
    // « La guerre d'Espagne » (2 mai 1808) : tenir Bayonne jusqu'à l'échéance, la Gironde ne l'a pas : manqué
    au_jour(&mut g, Date::new(1808, 5, 2));
    jouer_mois(&mut g, 1);
    assert_eq!(ep(&g, "aq_espagne").unwrap().at("etat"), "en_cours");
    let fin = ep(&g, "aq_espagne").unwrap().atf("fin");
    g.t = fin - 3.0;
    g._last_day = g.t as i64;
    jouer_mois(&mut g, 2);
    assert_eq!(ep(&g, "aq_espagne").unwrap().at("etat"), "echoue");
    assert!(g.events.iter().any(|e| e.get("issue") == "echoue" &&e.ats("text").contains("mission manquée")));
    // un épisode d'avant le début de la partie (1701) n'a jamais commencé
    assert!(ep(&g, "aq_succession").is_none());
}

#[test]
fn une_partie_sans_fin_ne_change_rien() {
    let mut g = partie();
    OB::choisir(&mut g, &Val::from("sans_fin"));
    assert!(!g.objectifs.truthy());
    g.t = (Date::new(1792, 7, 11).toordinal() - g.start_ord) as f64 - 1.0;
    g._last_day = g.t as i64;
    jouer_mois(&mut g, 2);
    assert!(!g.objectifs.truthy());
    assert!(!g.events.iter().any(|e| e.at_is("kind", "objectif")));
    assert!(!V::to_dict(&mut g).has("objectifs"));
    assert!(!V::player_state(&mut g, 0).has("objectifs"));
}

#[test]
fn les_objectifs_se_sauvegardent() {
    let mut g = partie_avec("64", "1813", 3, "normal");
    OB::choisir(&mut g, &Val::from("longue"));
    jouer_mois(&mut g, 2);
    let d = json::loads(&json::dumps(&V::to_dict(&mut g))).unwrap();
    let mut h = V::from_dict(GEO(), &d).unwrap();
    assert_eq!(json::dumps(&h.objectifs), json::dumps(&g.objectifs));
    let vue = V::player_state(&mut h, 0).at("objectifs");
    assert_eq!(vue.at("campagne"), "longue");
    assert_eq!(vue.at("fin"), "1er janvier 1864");
    assert!(vue.ati("jours") > 365 * 49);
    assert_eq!(vue.at("places").at(0).at("nom"), "Pau");
    // une sauvegarde d'avant les objectifs se charge « sans fin »
    d.del("objectifs");
    let k = V::from_dict(GEO(), &d).unwrap();
    assert!(!k.objectifs.truthy());
}

#[test]
fn une_ia_ne_gagne_pas_par_les_objectifs() {
    let mut g = partie();
    OB::choisir(&mut g, &Val::from("courte"));
    // les Landes tiennent toutes leurs places de la table et assez de villes : rien ne se passe
    let (n, places) = OB::objectifs_du_camp(&g, "40", false);
    for p in &places {
        g.nodes.at(*p).set("owner", "40");
    }
    let autres: Vec<Val> = g.geo.nodes.iter().filter(|x| x.at_is("type", "ville") && !x.at_is("dept", "33")).map(|x| x.at("id")).collect();
    for nid in autres.iter().take(n as usize) {
        g.nodes.at(nid).set("owner", "40");
    }
    assert!(OB::villes(&g, "40") >= n);
    jouer_mois(&mut g, 1);
    assert!(!g.over.truthy(), "{}", g.over);
}

#[test]
fn la_regle_generale_sur_un_theatre() {
    // la Côte de l'Ivoire : aucun camp dans la table, l'Ashanti prend la règle générale
    let geo = fabrique_campagne::geo(conquete::geo::THEATRES.iter().find(|t| t.id == "guinee").unwrap().geo);
    let mut g = Game::new(geo, "GAS", &Val::from("normal"), &Val::from(1), &Val::from("1790"));
    let depart = OB::villes(&g, "GAS");
    OB::choisir(&mut g, &Val::from("longue"));
    assert_eq!(g.objectifs.ati("villes"), depart + 6.max((0.6 * depart as f64).round() as i64));
    let places: Vec<i64> = g.objectifs.at("places").iter().map(|n| n.i()).collect();
    assert_eq!(places.len(), 5);
    assert_eq!(places[0], g.capital_of("GAS").i());
    assert!(g.geo.nodes.at(places[1]).at_is("type", "capitale") && !g.geo.nodes.at(places[1]).at_is("dept", "GAS"));
    assert_eq!(V::player_state(&mut g, 0).at("objectifs").at("episodes").len(), 0);
}
