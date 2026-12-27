//! Une partie d'essai pour la page des agents (SPEC-POLITIQUE, module 4, page P8) : Paris (France, 1790) en guerre contre Lille,
//! Paris avec un bureau de douane, une paroisse et un collège (espion, prêtre, gentilhomme et diplomate s'y forment), de quoi
//! payer ; Lille avec des remparts (à saboter), un espion à nous dedans. À Lyon, un diplomate à nous ; dans Paris : un gentilhomme
//! et un prêtre à nous, un gentilhomme lillois (duel, dénonciation) et un espion lillois démasqué (assassinat).
//! Écrit la sauvegarde là où le dit CONQUETE_PARTIE_AGENTS (un chemin de fichier .json) :
//! `CONQUETE_PARTIE_AGENTS=$PWD/saves/essai-agents.json cargo test --release -p conquete --test partie_agents -- --ignored`

mod fabrique_campagne;

use conquete::cities as CT;
use conquete::dict;
use conquete::diplomacy as D;
use conquete::engine::{agents as AG, Game};
use conquete::geo::VERSION_FRANCE;
use conquete::py::{json, Val};
use conquete::views as V;

#[test]
#[ignore]
fn partie_agents() {
    let Some(chemin) = std::env::var_os("CONQUETE_PARTIE_AGENTS") else { return };
    let mut g = Game::new(fabrique_campagne::geo(VERSION_FRANCE), "FPA", &Val::from("normal"), &Val::from(1), &Val::from("1790"));
    let p = g.player.clone();
    D::declare_war(&mut g, "FLI", &p, true);
    let (paris, lille) = (g.capital_of(&p).i(), g.capital_of("FLI").i());
    let n = g.nodes.at(paris);
    for (ch, l) in [("douane", 2), ("eglise", 1), ("universite", 1)] {
        CT::slots(&n).set(ch, l);
    }
    n.set("stab", 0.45);
    g.nodes.at(lille).set("fort", 2);
    g.factions.at(&p).at("res").set("livres", 20000);
    let lyon = g.capital_of("FLY").i();
    AG::nouvel_agent(&mut g, &p, "diplomate", lyon);
    for t in ["gentilhomme", "pretre"] {
        AG::nouvel_agent(&mut g, &p, t, paris);
    }
    AG::nouvel_agent(&mut g, &p, "espion", lille);
    AG::nouvel_agent(&mut g, "FLI", "gentilhomme", paris);
    AG::nouvel_agent(&mut g, "FLI", "espion", paris).set("cache", false);
    let meta = dict! {"player" => &p, "faction" => g.fname(&p), "date" => g.date_str(&Val::None), "t" => g.t, "difficulty" => "normal", "auto" => false};
    let data = dict! {"meta" => meta, "game" => V::to_dict(&mut g)};
    std::fs::write(chemin, json::dumps_avec(&data, json::Ecriture::default())).unwrap();
}
