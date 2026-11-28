//! Objectifs de campagne (SPEC-OBJECTIFS.md) : campagne courte ou longue, villes à tenir avant une date (dont des places
//! nommées), épisodes historiques datés qui proposent au joueur une mission facultative.
//!
//! `Game::objectifs` est un dict, vide pour une partie « sans fin » (le jeu d'avant, à l'identique : rien n'est tiré au
//! hasard, sauvegardé ni montré). Sinon : campagne, fin (ordinal de la date limite), villes, places (numéros, la capitale
//! d'abord), etat ('en_cours', 'gagne', 'perdu', 'continue'), vus (épisodes déjà passés), episodes (ceux qui ont
//! commencé : id, etat, debut, fin). Les IA n'ont pas d'objectifs : seul le joueur gagne ou perd par eux.

use super::{Date, Game};
use crate::events as EV;
use crate::py::{self, Val};
use crate::rules as R;
use crate::turns as TT;
use crate::{dict, list};

// ------------------------------------------------------------------ objectifs de victoire
/// Les camps majeurs : (camp, villes en Courte, places en Courte, villes en Longue, places ajoutées en Longue). Les
/// autres prennent la règle générale (`regle`). La capitale est toujours exigée, en plus de ces places.
const TABLE: &[(&str, i64, &[&str], i64, &[&str])] = &[
    // l'Aquitaine (10 villes chacun)
    ("33", 14, &["Bergerac", "Marmande"], 22, &["Agen", "Périgueux", "Dax"]),
    ("24", 14, &["Libourne", "Villeneuve-sur-Lot"], 22, &["Bordeaux", "Agen"]),
    ("40", 14, &["Bayonne", "Casteljaloux"], 22, &["Pau", "Bazas", "Nérac"]),
    ("47", 14, &["Bergerac", "Aire-sur-l'Adour"], 22, &["La Réole", "Mont-de-Marsan", "Périgueux"]),
    ("64", 14, &["Dax", "Saint-Sever"], 22, &["Mont-de-Marsan", "Aire-sur-l'Adour", "Nérac"]),
    // l'Europe
    ("FR", 58, &["Bruxelles", "Anvers", "Mayence"], 75, &["Cologne", "Turin", "Milan", "Barcelone"]),
    ("GB", 46, &["Hanovre", "Mahón"], 60, &["La Valette", "Corfou", "Le Caire"]),
    ("ES", 42, &["Naples", "Oran"], 55, &["Palerme", "Milan", "Lisbonne"]),
    ("AU", 38, &["Milan", "Belgrade"], 52, &["Venise", "Bruxelles", "Breslau"]),
    ("PR", 32, &["Dresde", "Dantzig"], 45, &["Posen", "Hanovre", "Cologne"]),
    ("RU", 32, &["Bakhtchissaraï", "Mitau"], 45, &["Varsovie", "Wilno", "Helsingfors", "Iassy"]),
    ("OT", 72, &["Corfou", "Bakhtchissaraï"], 85, &["Budapest", "Tunis", "Alger"]),
    ("SE", 31, &["Riga", "Stralsund"], 42, &["Revel", "Christiania", "Copenhague", "Saint-Pétersbourg"]),
    ("NL", 30, &["Anvers"], 40, &["Bruxelles", "Liège", "Gand"]),
    ("PL", 30, &["Kiev"], 40, &["Smolensk", "Königsberg", "Riga"]),
    // l'Amérique
    ("AFR", 30, &["Pittsburgh", "Saint-Jean de Terre-Neuve"], 40, &["Albany", "New York", "Boston", "La Nouvelle-Orléans"]),
    ("AGB", 30, &["Fort-Royal", "Halifax"], 40, &["Québec", "Montréal", "La Havane", "Cap-Français"]),
    ("ATC", 30, &["Pittsburgh", "Saint-Augustin"], 42, &["Pensacola", "La Nouvelle-Orléans", "Saint-Louis", "Montréal"]),
    ("AES", 30, &["La Nouvelle-Orléans"], 40, &["Saint-Louis", "Natchez", "Kingston", "Cap-Français"]),
    // l'Inde
    ("IMO", 66, &["Satara"], 76, &["Poona", "Lahore", "Kandahar", "Seringapatam"]),
    ("IMA", 40, &["Gwalior", "Agra"], 52, &["Delhi", "Ahmedabad", "Seringapatam"]),
    ("IMY", 30, &["Arcot"], 40, &["Madras", "Trichinopoly", "Goa", "Poona"]),
];

/// Les camps de la table (pour les essais).
pub fn table() -> &'static [(&'static str, i64, &'static [&'static str], i64, &'static [&'static str])] {
    TABLE
}

fn est_ville(gn: &Val) -> bool {
    let t = gn.at("type");
    t == "capitale" || t == "ville"
}

/// La carte d'un camp pour les épisodes : le théâtre de son pays, ou « aquitaine » pour un département.
pub fn carte_du_camp(code: &str) -> &'static str {
    R::theatre_du_pays(code).unwrap_or("aquitaine")
}

/// Le numéro de la ville de ce nom (capitale ou ville) ; sur la carte monde d'abord dans le théâtre du joueur, une
/// capitale avant une ville du même nom.
pub fn trouver(g: &Game, nom: &str) -> Option<i64> {
    let chez = R::theatre_du_pays(&g.player);
    g.geo
        .nodes
        .iter()
        .filter(|n| n.at_is("name", &nom) && est_ville(n))
        .min_by_key(|n| {
            let id = n.ati("id");
            (g.geo.theatre_de(id) != chez, !n.at_is("type", "capitale"), id)
        })
        .map(|n| n.ati("id"))
}

/// Les villes de la carte qui portent le code du camp (celles qu'il tient au départ).
fn villes_de_depart(g: &Game, code: &str) -> i64 {
    g.geo.nodes.iter().filter(|n| n.at_is("dept", &code) && est_ville(n)).count() as i64
}

/// La règle générale (camps hors de la table) : (villes, places nommées hors capitale).
pub fn regle(g: &Game, code: &str, longue: bool) -> (i64, Vec<i64>) {
    let s = villes_de_depart(g, code);
    let n = if longue { s + 6.max((0.6 * s as f64).round() as i64) } else { s + 3.max((s as f64 / 4.0).round() as i64) };
    let cap = g.geo.nodes.at(g.capital_of(code));
    let (cx, cy) = (cap.atf("x"), cap.atf("y"));
    let mut autres: Vec<(f64, i64, bool)> = g
        .geo
        .nodes
        .iter()
        .filter(|n| est_ville(n) && !n.at_is("dept", &code) && R::FACTIONS().has(n.at("dept")))
        .map(|n| ((n.atf("x") - cx).powi(2) + (n.atf("y") - cy).powi(2), n.ati("id"), n.at_is("type", "capitale")))
        .collect();
    autres.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    let mut places = vec![];
    if longue {
        places.extend(autres.iter().find(|a| a.2).map(|a| a.1));
    }
    for a in &autres {
        if places.len() >= if longue { 4 } else { 2 } {
            break;
        }
        if !places.contains(&a.1) {
            places.push(a.1);
        }
    }
    (n, places)
}

/// (villes à tenir, places nommées, la capitale d'abord) pour ce camp et cette campagne.
pub fn objectifs_du_camp(g: &Game, code: &str, longue: bool) -> (i64, Vec<i64>) {
    let (n, mut places) = match TABLE.iter().find(|e| e.0 == code) {
        Some(&(_, nc, pc, nl, pl)) => {
            let noms = pc.iter().chain(if longue { pl.iter() } else { [].iter() });
            (if longue { nl } else { nc }, noms.filter_map(|nom| trouver(g, nom)).collect())
        }
        None => regle(g, code, longue),
    };
    places.insert(0, g.capital_of(code).i());
    (n, places)
}

/// Le nombre de villes (capitales et villes, sans villages ni forts) que tient le camp.
pub fn villes(g: &Game, code: &str) -> i64 {
    g.owned(code).iter().filter(|n| est_ville(&g.geo.nodes.at(n.at("id")))).count() as i64
}

/// Le nombre de régiments du camp, en armée ou en garnison.
pub fn regiments(g: &Game, code: &str) -> i64 {
    let armees: usize = g.armies.values().iter().filter(|a| a.at_is("owner", &code)).map(|a| a.at("regs").len()).sum();
    let garnisons: usize = g.owned(code).iter().map(|n| n.at("garrison").len()).sum();
    (armees + garnisons) as i64
}

/// Le 1er janvier de l'année de départ + 21 (Courte) ou + 51 (Longue), au plus le 1er janvier 1900 : son ordinal.
fn date_limite(g: &Game, longue: bool) -> i64 {
    let y = Date::fromordinal(g.start_ord).year + if longue { 51 } else { 21 };
    Date::new(y.min(1900), 1, 1).toordinal()
}

/// Pose les objectifs de la campagne choisie (« courte », « longue ») ; toute autre valeur : une partie sans fin, rien
/// ne change. Appelé juste après `Game::new` (serveur, /api/new).
pub fn choisir(g: &mut Game, campagne: &Val) {
    let c = if campagne.is_str() { campagne.s() } else { "" };
    if c != "courte" && c != "longue" {
        return;
    }
    let longue = c == "longue";
    let p = g.player.clone();
    let (n, places) = objectifs_du_camp(g, &p, longue);
    g.objectifs = dict! {
        "campagne" => c, "fin" => date_limite(g, longue), "villes" => n,
        "places" => places.into_iter().map(Val::from).collect::<Val>(),
        "etat" => "en_cours", "vus" => list![], "episodes" => list![]
    };
    // (le message d'accueil disait l'objectif d'une partie sans fin)
    let t = format!("Objectif de la campagne {} : {}.", if longue { "longue" } else { "courte" }, resume(g));
    if let Some(e) = g.events.iter().rev().find(|e| e.at("text").s().starts_with("Objectif")) {
        e.set("text", t);
    }
}

fn nom_place(g: &Game, nid: i64) -> String {
    g.geo.nodes.at(nid).ats("name")
}

fn liste_noms(noms: &[String]) -> String {
    match noms.len() {
        0 => String::new(),
        1 => noms[0].clone(),
        k => format!("{} et {}", noms[..k - 1].join(", "), noms[k - 1]),
    }
}

/// « tenir 14 villes, dont Bordeaux, Bergerac et Marmande, avant le 1er janvier 1811 ».
fn resume(g: &Game) -> String {
    let o = &g.objectifs;
    let noms: Vec<String> = o.at("places").iter().map(|n| nom_place(g, n.i())).collect();
    format!("tenir {} villes, dont {}, avant le {}", o.at("villes"), liste_noms(&noms), date_fin_str(g, o.ati("fin")))
}

fn date_fin_str(g: &Game, ord: i64) -> String {
    g.date_str(&Val::from(ord - g.start_ord))
}

/// Vrai quand le joueur tient assez de villes et toutes les places nommées.
pub fn remplis(g: &Game) -> bool {
    let o = &g.objectifs;
    let p = g.player.as_str();
    villes(g, p) >= o.ati("villes") && o.at("places").iter().all(|n| g.nodes.at(n).at_is("owner", &p))
}

// ------------------------------------------------------------------ épisodes historiques
/// Une condition d'épisode, vérifiable par le moteur.
pub enum Cond {
    /// Tenir toutes ces places.
    Tenir(&'static [&'static str]),
    /// Être en guerre avec ce camp.
    Guerre(&'static str),
    /// Connaître cette technologie.
    Tech(&'static str),
    /// Avoir au moins tant de régiments (armées et garnisons).
    Regiments(i64),
    /// Tenir au moins tant de villes.
    Villes(i64),
}

/// Une récompense ou une conséquence : livres, recrues, prestige (« histoire »), ordre public de toutes les places,
/// technologie ("" : aucune).
#[derive(Clone, Copy)]
pub struct Effet {
    pub livres: i64,
    pub recrues: i64,
    pub gloire: i64,
    pub ordre: f64,
    pub tech: &'static str,
}
const RIEN: Effet = Effet { livres: 0, recrues: 0, gloire: 0, ordre: 0.0, tech: "" };

pub struct Episode {
    pub id: &'static str,
    /// « aquitaine », « europe », « amerique », « inde » (la carte monde prend ceux du théâtre du joueur).
    pub carte: &'static str,
    pub date: (i64, i64, i64),
    /// Les camps concernés ; vide : tous ceux de la carte.
    pub qui: &'static [&'static str],
    pub titre: &'static str,
    pub texte: &'static str,
    pub conds: &'static [Cond],
    /// L'échéance, en mois après le début.
    pub mois: i64,
    /// Vrai : à tenir à l'échéance (défendre) ; faux : réussi dès que les conditions sont remplies.
    pub jusqu: bool,
    pub gain: Effet,
    pub perte: Effet,
}

use Cond::*;
const fn ep(
    id: &'static str, carte: &'static str, date: (i64, i64, i64), qui: &'static [&'static str], titre: &'static str,
    texte: &'static str, conds: &'static [Cond], mois: i64, jusqu: bool, gain: Effet, perte: Effet,
) -> Episode {
    Episode { id, carte, date, qui, titre, texte, conds, mois, jusqu, gain, perte }
}
const fn gain(livres: i64, gloire: i64) -> Effet {
    Effet { livres, gloire, ..RIEN }
}

pub const EPISODES: &[Episode] = &[
    // ---------------------------------------------------------------- Aquitaine (tous les départements)
    ep("aq_succession", "aquitaine", (1701, 5, 1), &[], "La guerre de Succession d'Espagne",
       "Louis XIV soutient son petit-fils sur le trône d'Espagne contre l'Europe coalisée : l'intendant demande des régiments.",
       &[Regiments(10)], 36, false, gain(400, 6), Effet { gloire: -3, ..RIEN }),
    ep("aq_sept_ans", "aquitaine", (1756, 6, 1), &[], "La guerre de Sept Ans : la côte en alerte",
       "Les vaisseaux anglais croisent devant la côte : il faut des canons pour les batteries.",
       &[Tech("fonderie")], 60, false, gain(500, 5), Effet { ordre: -0.05, ..RIEN }),
    ep("aq_patrie", "aquitaine", (1792, 7, 11), &[], "La patrie en danger",
       "L'Assemblée appelle les volontaires aux frontières : levez des bataillons.",
       &[Regiments(14)], 24, false, Effet { recrues: 400, gloire: 8, ..RIEN }, Effet { gloire: -4, ..RIEN }),
    ep("aq_espagne", "aquitaine", (1808, 5, 2), &[], "La guerre d'Espagne",
       "Madrid se soulève ; Bayonne devient la base de l'armée d'Espagne. Tenez-la jusqu'à la fin de la campagne.",
       &[Tenir(&["Bayonne"])], 36, true, gain(600, 6), RIEN),
    ep("aq_bidassoa", "aquitaine", (1813, 10, 7), &[], "Wellington franchit la Bidassoa",
       "Les Anglais, les Espagnols et les Portugais passent la frontière : il faut des troupes pour couvrir le pays.",
       &[Regiments(12)], 8, false, Effet { recrues: 300, gloire: 8, ..RIEN }, Effet { ordre: -0.05, ..RIEN }),
    ep("aq_rail", "aquitaine", (1842, 6, 11), &[], "La loi des chemins de fer",
       "La loi du 11 juin 1842 dessine les grandes lignes : soyez prêt quand le rail arrivera.",
       &[Tech("chemins_fer")], 96, false, gain(800, 5), RIEN),
    ep("aq_1848", "aquitaine", (1848, 2, 24), &[], "La révolution de 1848",
       "Louis-Philippe abdique ; la République proclame le suffrage universel.",
       &[Tech("suffrage")], 60, false, Effet { ordre: 0.08, gloire: 5, ..RIEN }, RIEN),
    ep("aq_1870", "aquitaine", (1870, 7, 19), &[], "La guerre de 1870",
       "La France déclare la guerre à la Prusse ; bientôt la Défense nationale lève des armées en province.",
       &[Regiments(18)], 12, false, Effet { recrues: 500, gloire: 10, ..RIEN }, Effet { gloire: -5, ordre: -0.05, ..RIEN }),
    ep("aq_phylloxera", "aquitaine", (1878, 1, 1), &[], "Le phylloxéra",
       "Le puceron venu d'Amérique ravage les vignes du Bordelais : il faut des plants greffés.",
       &[Tech("greffe")], 120, false, gain(1000, 4), RIEN),
    ep("aq_ferry", "aquitaine", (1882, 3, 28), &[], "Les écoles de Jules Ferry",
       "L'école devient gratuite, laïque et obligatoire : ouvrez des écoles dans chaque commune.",
       &[Tech("ferry")], 60, false, Effet { ordre: 0.05, gloire: 5, ..RIEN }, RIEN),
    // ---------------------------------------------------------------- Europe
    ep("eu_nord_suede", "europe", (1700, 8, 1), &["SE"], "La Grande guerre du Nord",
       "Le Danemark, la Saxe-Pologne et la Russie se liguent contre le jeune Charles XII : prenez Riga.",
       &[Tenir(&["Riga"])], 120, false, gain(1000, 15), RIEN),
    ep("eu_nord_russie", "europe", (1700, 8, 1), &["RU"], "La fenêtre sur la Baltique",
       "Pierre le Grand veut la Baltique et la Finlande suédoise : prenez Åbo.",
       &[Tenir(&["Åbo"])], 156, false, gain(1000, 15), RIEN),
    ep("eu_succession_bourbon", "europe", (1701, 5, 1), &["FR", "ES"], "La guerre de Succession d'Espagne",
       "Philippe V règne à Madrid, mais l'empereur réclame l'héritage espagnol : tenez le Milanais.",
       &[Tenir(&["Milan"])], 72, false, gain(1500, 15), Effet { gloire: -5, ..RIEN }),
    ep("eu_succession_allies", "europe", (1701, 5, 1), &["AU", "GB", "NL"], "La Grande Alliance",
       "La France et l'Espagne unies menacent l'équilibre de l'Europe : en guerre contre Louis XIV, prenez Lille.",
       &[Guerre("FR"), Tenir(&["Lille"])], 96, false, gain(1500, 15), RIEN),
    ep("eu_autriche_prusse", "europe", (1740, 12, 16), &["PR"], "La guerre de Succession d'Autriche",
       "Marie-Thérèse succède à son père ; Frédéric II envahit la Silésie et marche sur la Bohême : prenez Prague.",
       &[Tenir(&["Prague"])], 60, false, gain(1200, 12), RIEN),
    ep("eu_autriche_france", "europe", (1740, 12, 16), &["FR"], "Maurice de Saxe en Flandre",
       "La France entre dans la guerre de Succession d'Autriche : conquérez les Pays-Bas autrichiens.",
       &[Tenir(&["Bruxelles"])], 84, false, gain(1200, 12), RIEN),
    ep("eu_sept_ans_prusse", "europe", (1756, 8, 29), &["PR"], "La guerre de Sept Ans",
       "Frédéric II frappe le premier et entre en Saxe : prenez Dresde.",
       &[Tenir(&["Dresde"])], 84, false, Effet { gloire: 15, tech: "art_cheval", ..RIEN }, RIEN),
    ep("eu_sept_ans_autriche", "europe", (1756, 8, 29), &["AU"], "Reprendre la Silésie",
       "Le renversement des alliances unit Vienne, Versailles et Saint-Pétersbourg : reprenez Breslau.",
       &[Tenir(&["Breslau"])], 84, false, gain(1500, 15), RIEN),
    ep("eu_sept_ans_russie", "europe", (1756, 8, 29), &["RU"], "La Prusse orientale",
       "La tsarine Élisabeth entre en guerre contre Frédéric II : occupez Königsberg.",
       &[Tenir(&["Königsberg"])], 84, false, gain(1200, 12), RIEN),
    ep("eu_coalition", "europe", (1792, 4, 20), &["AU", "PR", "GB", "ES", "NL", "SA"], "La première coalition",
       "La France révolutionnaire déclare la guerre aux rois : entrez dans la coalition, l'Angleterre paie des subsides.",
       &[Guerre("FR")], 12, false, gain(1200, 0), RIEN),
    ep("eu_patrie", "europe", (1792, 7, 11), &["FR"], "La patrie en danger",
       "Les armées coalisées marchent sur la France : levez des volontaires, bientôt la levée en masse.",
       &[Regiments(25)], 24, false, Effet { recrues: 1500, gloire: 15, tech: "levee", ..RIEN }, RIEN),
    ep("eu_egypte", "europe", (1798, 5, 19), &["FR"], "La campagne d'Égypte",
       "Bonaparte embarque à Toulon pour couper la route des Indes : prenez Le Caire.",
       &[Tenir(&["Le Caire"])], 36, false, gain(1000, 20), Effet { gloire: -5, ..RIEN }),
    ep("eu_egypte_ot", "europe", (1798, 5, 19), &["OT"], "L'Égypte menacée",
       "Une flotte française a quitté Toulon vers l'Orient : gardez l'Égypte.",
       &[Tenir(&["Le Caire"])], 36, true, gain(1000, 10), RIEN),
    ep("eu_russie", "europe", (1812, 6, 24), &["FR"], "La campagne de Russie",
       "La Grande Armée franchit le Niémen : entrez à Moscou.",
       &[Tenir(&["Moscou"])], 12, false, Effet { gloire: 25, ..RIEN }, Effet { gloire: -10, ordre: -0.05, ..RIEN }),
    ep("eu_russie_ru", "europe", (1812, 6, 24), &["RU"], "Défendre la Sainte Russie",
       "Six cent mille hommes passent le Niémen : tenez Saint-Pétersbourg et Smolensk.",
       &[Tenir(&["Saint-Pétersbourg", "Smolensk"])], 12, true, gain(1000, 15), RIEN),
    ep("eu_nations", "europe", (1813, 8, 12), &["AU", "PR", "RU", "SE"], "La bataille des Nations",
       "L'Europe se lève contre Napoléon : en guerre contre la France, prenez Leipzig.",
       &[Guerre("FR"), Tenir(&["Leipzig"])], 12, false, gain(1500, 15), RIEN),
    ep("eu_campagne_france", "europe", (1813, 8, 12), &["FR"], "La campagne de France",
       "Les coalisés approchent du Rhin : tenez Strasbourg et Lyon.",
       &[Tenir(&["Strasbourg", "Lyon"])], 12, true, gain(0, 15), Effet { ordre: -0.05, ..RIEN }),
    ep("eu_grece", "europe", (1821, 3, 25), &["GB", "FR", "RU"], "L'indépendance grecque",
       "Les Grecs se soulèvent contre le sultan ; l'Europe s'émeut : en guerre contre les Ottomans, prenez Athènes.",
       &[Guerre("OT"), Tenir(&["Athènes"])], 96, false, gain(1000, 15), RIEN),
    ep("eu_grece_ot", "europe", (1821, 3, 25), &["OT"], "La révolte grecque",
       "La Morée se soulève : tenez Athènes et Tripolitza.",
       &[Tenir(&["Athènes", "Tripolitza"])], 96, true, gain(1000, 10), RIEN),
    ep("eu_crimee", "europe", (1853, 10, 16), &["GB", "FR", "SA"], "La guerre de Crimée",
       "Le tsar menace Constantinople : en guerre contre la Russie, prenez Sébastopol.",
       &[Guerre("RU"), Tenir(&["Sébastopol"])], 36, false, gain(1500, 15), RIEN),
    ep("eu_italie", "europe", (1859, 4, 29), &["SA"], "L'unité italienne",
       "Cavour a l'appui de Napoléon III : chassez l'Autriche de Lombardie, prenez Milan.",
       &[Tenir(&["Milan"])], 24, false, gain(1500, 15), RIEN),
    ep("eu_1870_prusse", "europe", (1870, 7, 19), &["PR"], "La guerre franco-allemande",
       "La France déclare la guerre : les armées allemandes passent le Rhin. Prenez Strasbourg et Metz.",
       &[Tenir(&["Strasbourg", "Metz"])], 18, false, Effet { gloire: 25, tech: "rail_militaire", ..RIEN }, RIEN),
    ep("eu_1870_france", "europe", (1870, 7, 19), &["FR"], "L'Alsace et la Lorraine",
       "La guerre est déclarée à la Prusse : ne perdez ni Strasbourg ni Metz.",
       &[Tenir(&["Strasbourg", "Metz"])], 18, true, gain(0, 15), Effet { gloire: -10, ordre: -0.08, ..RIEN }),
    ep("eu_russo_turque", "europe", (1877, 4, 24), &["RU"], "La guerre russo-turque",
       "La Russie vole au secours des Slaves des Balkans : en guerre contre les Ottomans, prenez Sofia.",
       &[Guerre("OT"), Tenir(&["Sofia"])], 24, false, gain(1500, 15), RIEN),
    ep("eu_balkans_ot", "europe", (1877, 4, 24), &["OT"], "Les Balkans menacés",
       "Les armées du tsar passent le Danube : tenez Sofia et Andrinople.",
       &[Tenir(&["Sofia", "Andrinople"])], 24, true, gain(1000, 10), RIEN),
    ep("eu_tunisie", "europe", (1881, 4, 24), &["FR"], "Le protectorat de Tunisie",
       "Des tribus khroumirs ont passé la frontière algérienne : établissez le protectorat, prenez Tunis.",
       &[Tenir(&["Tunis"])], 24, false, gain(1500, 10), RIEN),
    ep("eu_egypte_gb", "europe", (1882, 7, 11), &["GB"], "L'Égypte britannique",
       "La flotte bombarde Alexandrie ; le canal de Suez doit rester ouvert : prenez Le Caire.",
       &[Tenir(&["Le Caire"])], 24, false, gain(1500, 10), RIEN),
    // ---------------------------------------------------------------- Amérique
    ep("am_reine_anne", "amerique", (1702, 5, 15), &["ATC", "AGB"], "La guerre de la reine Anne",
       "La guerre de Succession d'Espagne gagne l'Amérique : prenez l'Acadie française.",
       &[Tenir(&["Halifax"])], 108, false, gain(800, 10), RIEN),
    ep("am_acadie", "amerique", (1702, 5, 15), &["AFR"], "L'Acadie menacée",
       "Les miliciens de Nouvelle-Angleterre lorgnent l'Acadie : gardez-la.",
       &[Tenir(&["Halifax"])], 108, true, gain(800, 10), RIEN),
    ep("am_conquete_fr", "amerique", (1754, 5, 28), &["AFR"], "La guerre de la Conquête",
       "Les Virginiens de Washington attaquent près du fort Duquesne : tenez la vallée de l'Ohio.",
       &[Tenir(&["Pittsburgh"])], 36, false, gain(800, 12), RIEN),
    ep("am_conquete_gb", "amerique", (1754, 5, 28), &["AGB", "ATC"], "Prendre Québec",
       "La guerre éclate dans l'Ohio : frappez au cœur de la Nouvelle-France.",
       &[Tenir(&["Québec"])], 72, false, gain(1000, 15), RIEN),
    ep("am_havane", "amerique", (1762, 6, 6), &["AGB"], "Le siège de La Havane",
       "L'Espagne est entrée dans la guerre de Sept Ans : prenez La Havane.",
       &[Tenir(&["La Havane"])], 18, false, gain(1000, 10), RIEN),
    ep("am_independance", "amerique", (1775, 4, 19), &["ATC"], "La guerre d'Indépendance",
       "Les coups de feu de Lexington : en guerre contre la Couronne, levez l'armée continentale.",
       &[Guerre("AGB"), Regiments(8)], 72, false, Effet { recrues: 500, gloire: 20, ..RIEN }, RIEN),
    ep("am_rebelles", "amerique", (1775, 4, 19), &["AGB"], "Mater les rebelles",
       "Les colonies se soulèvent : prenez New York, leur grand port.",
       &[Tenir(&["New York"])], 36, false, gain(800, 10), RIEN),
    ep("am_revanche", "amerique", (1775, 4, 19), &["AFR", "AES"], "Venger le traité de Paris",
       "Les Insurgents demandent de l'aide : entrez en guerre contre la Couronne britannique.",
       &[Guerre("AGB")], 60, false, gain(800, 8), RIEN),
    ep("am_louisiane", "amerique", (1803, 4, 30), &["ATC"], "L'achat de la Louisiane",
       "Bonaparte veut vendre la Louisiane : tenez La Nouvelle-Orléans et l'embouchure du Mississippi.",
       &[Tenir(&["La Nouvelle-Orléans"])], 60, false, gain(1000, 10), RIEN),
    ep("am_1812", "amerique", (1812, 6, 18), &["ATC"], "La guerre de 1812",
       "Le Congrès déclare la guerre à la Grande-Bretagne : envahissez le Canada, prenez Montréal.",
       &[Tenir(&["Montréal"])], 30, false, gain(800, 12), RIEN),
    ep("am_mexique", "amerique", (1846, 4, 25), &["ATC"], "La guerre du Mexique",
       "Accrochage sur le Rio Grande : marchez sur Mexico.",
       &[Tenir(&["Mexico"])], 24, false, gain(1500, 15), RIEN),
    ep("am_mexique_es", "amerique", (1846, 4, 25), &["AES"], "Défendre le Mexique",
       "Les Américains passent le Rio Grande : tenez Veracruz et Puebla, les portes de Mexico.",
       &[Tenir(&["Veracruz", "Puebla"])], 24, true, gain(800, 10), RIEN),
    ep("am_dix_ans", "amerique", (1868, 10, 10), &["ACU"], "La guerre des Dix Ans",
       "Céspedes soulève l'Oriente cubain : gardez Santiago de Cuba et Bayamo.",
       &[Tenir(&["Santiago de Cuba", "Bayamo"])], 120, true, gain(1000, 10), RIEN),
    ep("am_1898", "amerique", (1898, 4, 25), &["ATC"], "La guerre hispano-américaine",
       "Le Maine a sauté en rade de La Havane : prenez la ville.",
       &[Tenir(&["La Havane"])], 12, false, gain(1000, 15), RIEN),
    // ---------------------------------------------------------------- Inde
    ep("in_aurangzeb", "inde", (1707, 3, 3), &["IMO"], "La mort d'Aurangzeb",
       "Le dernier grand Moghol est mort ; ses fils se disputent l'empire : gardez le Deccan.",
       &[Tenir(&["Aurangabad", "Hyderabad"])], 120, true, gain(1500, 15), Effet { ordre: -0.05, ..RIEN }),
    ep("in_marathes", "inde", (1707, 3, 3), &["IMA"], "L'essor marathe",
       "L'empire moghol vacille : prenez Aurangabad, la capitale du Deccan.",
       &[Tenir(&["Aurangabad"])], 156, false, gain(1000, 15), RIEN),
    ep("in_nader", "inde", (1739, 2, 24), &["IMO"], "Le sac de Delhi",
       "Nader Shah a pillé Delhi et emporté le trône du Paon : relevez l'armée impériale.",
       &[Regiments(10)], 24, false, Effet { recrues: 800, gloire: 8, ..RIEN }, RIEN),
    ep("in_afghans", "inde", (1739, 2, 24), &["IAF"], "Les Afghans au Pendjab",
       "L'empire moghol est à genoux : descendez dans les plaines, prenez Lahore.",
       &[Tenir(&["Lahore"])], 120, false, gain(1000, 12), RIEN),
    ep("in_attock", "inde", (1758, 4, 1), &["IMA"], "Les Marathes à Lahore",
       "Raghunath Rao pousse jusqu'à l'Indus : prenez Lahore.",
       &[Tenir(&["Lahore"])], 36, false, gain(1000, 12), RIEN),
    ep("in_panipat", "inde", (1758, 4, 1), &["IAF"], "Panipat",
       "Ahmad Shah Durrani rassemble les Afghans contre les Marathes : prenez Delhi.",
       &[Tenir(&["Delhi"])], 48, false, gain(1500, 20), RIEN),
    ep("in_mysore", "inde", (1767, 8, 1), &["IMY"], "Les guerres du Mysore",
       "Haidar Ali descend sur le Carnatic : prenez Arcot.",
       &[Tenir(&["Arcot"])], 60, false, Effet { gloire: 12, tech: "fonderie", ..RIEN }, RIEN),
    ep("in_ranjit", "inde", (1799, 7, 7), &["IPU"], "Ranjit Singh",
       "Ranjit Singh est entré à Lahore : étendez l'empire sikh au Cachemire et jusqu'à Peshawar.",
       &[Tenir(&["Srinagar", "Peshawar"])], 240, false, gain(1500, 20), RIEN),
    ep("in_cipayes", "inde", (1857, 5, 10), &["IMO"], "La révolte des cipayes",
       "Les cipayes de Meerut se soulèvent et proclament le vieux Bahadur Shah : tenez Delhi et Lucknow.",
       &[Tenir(&["Delhi", "Lucknow"])], 24, true, gain(0, 20), RIEN),
    ep("in_afghan", "inde", (1878, 11, 21), &["IAF"], "La seconde guerre anglo-afghane",
       "Une armée venue des Indes franchit la passe de Khyber : tenez Kaboul et Kandahar.",
       &[Tenir(&["Kaboul", "Kandahar"])], 24, true, gain(1000, 15), RIEN),
];

fn episode(id: &str) -> Option<&'static Episode> {
    EPISODES.iter().find(|e| e.id == id)
}

/// Les places d'une condition « tenir », trouvées sur la carte ; None s'il en manque une.
fn places_de(g: &Game, noms: &[&str]) -> Option<Vec<i64>> {
    noms.iter().map(|n| trouver(g, n)).collect()
}

/// La condition est-elle vérifiable dans cette partie (camp présent et vivant, places sur la carte) ?
fn verifiable(g: &Game, c: &Cond) -> bool {
    match c {
        Tenir(noms) => places_de(g, noms).is_some(),
        Guerre(o) => *o != g.player && g.factions.has(*o) && g.factions.at(*o).atb("alive"),
        Tech(t) => R::TECH().has(*t),
        _ => true,
    }
}

fn cond_ok(g: &Game, c: &Cond) -> bool {
    let p = g.player.as_str();
    match c {
        Tenir(noms) => places_de(g, noms).is_some_and(|v| v.iter().all(|&n| g.nodes.at(n).at_is("owner", &p))),
        Guerre(o) => g.at_war(p, o),
        Tech(t) => g.factions.at(p).at("techs").has(*t),
        Regiments(n) => regiments(g, p) >= *n,
        Villes(n) => villes(g, p) >= *n,
    }
}

fn cond_txt(g: &Game, c: &Cond) -> String {
    let p = g.player.as_str();
    match c {
        Tenir(noms) => format!("Tenir {}", liste_noms(&noms.iter().map(|s| s.to_string()).collect::<Vec<_>>())),
        Guerre(o) => format!("Être en guerre avec {}", g.fname(o)),
        Tech(t) => format!("Connaître la technologie « {} »", R::TECH().at(*t).at("name")),
        Regiments(n) => format!("Avoir {n} régiments (vous en avez {})", regiments(g, p)),
        Villes(n) => format!("Tenir {n} villes (vous en tenez {})", villes(g, p)),
    }
}

fn effet_fx(e: &Effet) -> Val {
    let fx = dict! {};
    let res = dict! {};
    if e.livres != 0 {
        res.set("livres", e.livres);
    }
    if e.recrues != 0 {
        res.set("recrues", e.recrues);
    }
    if res.truthy() {
        fx.set("res", res);
    }
    if e.gloire != 0 {
        fx.set("glory", e.gloire);
    }
    if e.ordre != 0.0 {
        fx.set("stab", e.ordre);
    }
    fx
}

/// L'effet en clair (liste de textes ; vide : aucun).
fn decrire(g: &Game, e: &Effet) -> Val {
    let fx = effet_fx(e);
    let out = if fx.truthy() { EV::describe(g, &g.player, &fx, &Val::None) } else { list![] };
    if !e.tech.is_empty() {
        out.push(format!("technologie « {} »", R::TECH().at(e.tech).at("name")));
    }
    out
}

/// Donne la technologie au joueur, avec ses prérequis qui lui manquent.
fn donner_tech(g: &mut Game, tech: &str) {
    let p = g.player.clone();
    let f = g.factions.at(&p);
    let mut a_faire = vec![Val::from(tech)];
    while let Some(t) = a_faire.pop() {
        if f.at("techs").has(&t) {
            continue;
        }
        f.at("techs").push(&t);
        f.setdefault("tech_dates", dict! {}).set(&t, list![g.date_str(&Val::None), py::round_n(g.t, 2)]);
        let br = R::TECH().at(&t).at("branch");
        if f.at("research").get(&br).is_dict() && f.at("research").at(&br).at("tech") == t {
            f.at("research").set(&br, Val::None);
        }
        a_faire.extend(R::TECH().at(&t).at("req").iter());
    }
    g.recompute_mods(&p);
}

fn appliquer(g: &mut Game, e: &Effet) {
    let fx = effet_fx(e);
    let p = g.player.clone();
    if fx.truthy() {
        EV::apply(g, &p, &fx, &Val::None);
    }
    if !e.tech.is_empty() {
        donner_tech(g, e.tech);
    }
}

/// Le jour de la partie (t) qui tombe `mois` mois après le jour t0.
fn apres_mois(g: &Game, t0: f64, mois: i64) -> f64 {
    let d = g.date(&Val::from(t0));
    let m0 = d.year * 12 + d.month - 1 + mois;
    let (y, m) = (m0.div_euclid(12), m0.rem_euclid(12) + 1);
    (Date::new(y, m, d.day.min(Date::days_in_month(y, m))).toordinal() - g.start_ord) as f64
}

fn annonce(g: &mut Game, text: &str, id: &str, issue: &str) {
    let cap = g.geo.nodes.at(g.capital_of(&g.player.clone()));
    g.log("objectif", text, &dict! {"important" => true, "x" => cap.at("x"), "y" => cap.at("y"),
                                    "extra" => dict! {"ep" => id, "issue" => issue}});
}

/// Les épisodes du jour : ceux qui commencent, ceux qui réussissent ou échouent.
fn episodes_du_jour(g: &mut Game, today: i64) {
    let o = g.objectifs.clone();
    let carte = carte_du_camp(&g.player);
    for e in EPISODES.iter().filter(|e| e.carte == carte) {
        let od = Date::new(e.date.0, e.date.1, e.date.2).toordinal();
        if od > today || o.at("vus").has(e.id) {
            continue;
        }
        o.at("vus").push(e.id);
        // (d'avant le début de la partie, d'un autre camp, ou invérifiable ici : sauté)
        if od < g.start_ord || !(e.qui.is_empty() || e.qui.contains(&g.player.as_str())) || !e.conds.iter().all(|c| verifiable(g, c)) {
            continue;
        }
        let fin = apres_mois(g, g.t, e.mois);
        o.at("episodes").push(dict! {"id" => e.id, "etat" => "en_cours", "debut" => py::round_n(g.t, 2), "fin" => fin});
        let quoi: Vec<String> = e.conds.iter().map(|c| cond_txt(g, c)).collect();
        let t = format!("{} : {} Mission : {} {} le {}.", e.titre, e.texte, quoi.join(", ").to_lowercase(),
                        if e.jusqu { "jusqu'au" } else { "avant" }, g.date_str(&Val::from(fin)));
        annonce(g, &t, e.id, "debut");
        g.alert_pause(true);
    }
    for x in o.at("episodes").iter() {
        if !x.at_is("etat", "en_cours") {
            continue;
        }
        let Some(e) = episode(x.at("id").s()) else { continue };
        let ok = e.conds.iter().all(|c| cond_ok(g, c));
        let echu = g.t >= x.atf("fin");
        if ok && (!e.jusqu || echu) {
            x.set("etat", "reussi");
            let d = decrire(g, &e.gain);
            appliquer(g, &e.gain);
            let suite = if d.truthy() { format!(" ({})", d.iter().map(|s| s.string()).collect::<Vec<_>>().join(", ")) } else { String::new() };
            annonce(g, &format!("{} : mission accomplie{suite}.", e.titre), e.id, "reussi");
        } else if echu {
            x.set("etat", "echoue");
            let d = decrire(g, &e.perte);
            appliquer(g, &e.perte);
            let suite = if d.truthy() { format!(" ({})", d.iter().map(|s| s.string()).collect::<Vec<_>>().join(", ")) } else { String::new() };
            annonce(g, &format!("{} : mission manquée{suite}.", e.titre), e.id, "echoue");
        }
    }
}

/// Chaque jour (check_era, avant la fin du siècle) : épisodes, victoire par les objectifs, défaite à la date limite.
/// Une partie sans fin n'a rien à faire ici.
pub fn jour(g: &mut Game, d: Date) {
    if !g.objectifs.truthy() || g.over.truthy() {
        return;
    }
    let today = d.toordinal();
    episodes_du_jour(g, today);
    if !g.objectifs.at_is("etat", "en_cours") || g.over.truthy() {
        return;
    }
    let p = g.player.clone();
    if remplis(g) {
        g.objectifs.set("etat", "gagne");
        let text = format!("Objectifs de la campagne remplis : vous tenez {} villes, dont {}. Victoire !", villes(g, &p),
                           liste_noms(&g.objectifs.at("places").iter().map(|n| nom_place(g, n.i())).collect::<Vec<_>>()));
        fin(g, "victoire", &text);
    } else if today >= g.objectifs.ati("fin") {
        g.objectifs.set("etat", "perdu");
        let manque: Vec<String> = g.objectifs.at("places").iter().filter(|n| !g.nodes.at(n).at_is("owner", &p)).map(|n| nom_place(g, n.i())).collect();
        let text = format!(
            "Le {} est arrivé : objectifs de la campagne manqués ({} villes sur {}{}). Défaite.",
            date_fin_str(g, g.objectifs.ati("fin")), villes(g, &p), g.objectifs.at("villes"),
            if manque.is_empty() { String::new() } else { format!(" ; il manque {}", liste_noms(&manque)) }
        );
        fin(g, "defaite", &text);
    }
}

fn fin(g: &mut Game, result: &str, text: &str) {
    g.over = dict! {"result" => result, "t" => g.t, "text" => text, "objectifs" => true};
    g.speed_idx = 0;
    g.log("fin", text, &dict! {"important" => true});
}

/// `{cmd: "objectifs", sub: "continuer"}` : après une victoire par les objectifs, la partie reprend (sans objectif ; elle
/// finit alors comme une partie sans fin).
pub fn commande(g: &mut Game, body: &Val) -> Val {
    let sub = body.get("sub");
    if !(sub.is_str() && sub.s() == "continuer") {
        return dict! {"ok" => false, "msg" => "Commande inconnue."};
    }
    if !(g.over.is_dict() && g.over.getb("objectifs") && g.over.at_is("result", "victoire")) {
        return dict! {"ok" => false, "msg" => "Rien à continuer."};
    }
    g.over = Val::None;
    g.objectifs.set("etat", "continue");
    g.log("info", "La campagne continue au-delà de ses objectifs : elle s'achèvera en 1900, ou par la conquête.", &dict! {"important" => true});
    dict! {"ok" => true, "msg" => "La partie continue."}
}

/// Dans la vue du joueur (player_state), sous la clé `objectifs` (rien pour une partie sans fin) : la campagne, la date
/// limite et les jours restants, les villes (tenues et à tenir), les places nommées (tenues ou non), les épisodes en cours
/// (conditions remplies ou non, échéance, récompense, conséquence) et passés.
pub fn vue(g: &mut Game, out: &Val) {
    let o = g.objectifs.clone();
    if !o.truthy() {
        return;
    }
    let p = g.player.clone();
    let today = g.start_ord + py::int(g.t);
    let places: Val = o.at("places").iter().map(|n| dict! {"id" => &n, "nom" => nom_place(g, n.i()), "ok" => g.nodes.at(&n).at_is("owner", &p)}).collect();
    let eps = list![];
    for x in o.at("episodes").iter() {
        let Some(e) = episode(x.at("id").s()) else { continue };
        let conds: Val = e.conds.iter().map(|c| dict! {"txt" => cond_txt(g, c), "ok" => cond_ok(g, c)}).collect();
        eps.push(dict! {
            "id" => e.id, "titre" => e.titre, "texte" => e.texte, "etat" => x.at("etat"), "jusqu" => e.jusqu,
            "debut" => g.date_str(&x.at("debut")), "fin" => g.date_str(&x.at("fin")), "tn" => TT::tours_left(g, x.atf("fin")),
            "conds" => conds, "gain" => decrire(g, &e.gain), "perte" => decrire(g, &e.perte)
        });
    }
    out.set("objectifs", dict! {
        "campagne" => o.at("campagne"), "etat" => o.at("etat"), "fin" => date_fin_str(g, o.ati("fin")),
        "jours" => (o.ati("fin") - today).max(0), "villes" => villes(g, &p), "villes_min" => o.at("villes"),
        "places" => places, "remplis" => remplis(g), "episodes" => eps
    });
}
