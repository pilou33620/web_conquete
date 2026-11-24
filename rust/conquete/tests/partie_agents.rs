//! Une partie d'essai pour la page des agents (SPEC-POLITIQUE, module 4, page P8) : la Gironde (Aquitaine, 1790) en guerre
//! contre les Landes, Bordeaux avec un bureau de douane, une paroisse et un collège (espion, prêtre, gentilhomme et diplomate
//! s'y forment), de quoi payer ; Mont-de-Marsan avec des remparts (à saboter). Dans Bordeaux : un gentilhomme, un prêtre et un
//! diplomate à nous, un gentilhomme landais (duel, dénonciation) et un espion landais démasqué (assassinat). La page y forme un
//! espion, l'envoie saboter, livre un duel, poste le prêtre et envoie le diplomate en ambassade à Périgueux.
//! Écrit la sauvegarde là où le dit CONQUETE_PARTIE_AGENTS (un chemin de fichier .json) :
//! `CONQUETE_PARTIE_AGENTS=$PWD/saves/essai-agents.json cargo test --release -p conquete --test partie_agents -- --ignored`

mod fabrique_campagne;

use conquete::cities as CT;
use conquete::diplomacy as D;
use conquete::engine::agents as AG;
use conquete::py::{json, Val};
use conquete::views as V;
use conquete::dict;
use fabrique_campagne::partie;

#[test]
#[ignore]
fn partie_agents() {
    let Some(chemin) = std::env::var_os("CONQUETE_PARTIE_AGENTS") else { return };
    let mut g = partie();
    let p = g.player.clone();
    D::declare_war(&mut g, "40", &p, true);
    let (bdx, mdm) = (g.capital_of(&p).i(), g.capital_of("40").i());
    let n = g.nodes.at(bdx);
    for (ch, l) in [("douane", 1), ("eglise", 1), ("universite", 1)] {
        CT::slots(&n).set(ch, l);
    }
    n.set("stab", 0.45);
    g.nodes.at(mdm).set("fort", 1);
    g.factions.at(&p).at("res").set("livres", 20000);
    for t in ["gentilhomme", "pretre", "diplomate"] {
        AG::nouvel_agent(&mut g, &p, t, bdx);
    }
    AG::nouvel_agent(&mut g, "40", "gentilhomme", bdx);
    AG::nouvel_agent(&mut g, "40", "espion", bdx).set("cache", false);
    let meta = dict! {"player" => &p, "faction" => g.fname(&p), "date" => g.date_str(&Val::None), "t" => g.t, "difficulty" => "normal", "auto" => false};
    let data = dict! {"meta" => meta, "game" => V::to_dict(&mut g)};
    std::fs::write(chemin, json::dumps_avec(&data, json::Ecriture::default())).unwrap();
}
