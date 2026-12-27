// Le théâtre « France » (géographie 14) : 13 camps, les 13 villes modélisées par le moteur 3D (web_engine_3D, src/france),
// chacune avec sa région, à 3 km la case. Lu par outils/theatre.mjs (voir outils/THEATRES.md) ; villes.json et epoques.json
// à côté. Estimations et choix d'auteur : le découpage suit les départements d'aujourd'hui, regroupés autour des 13 villes ;
// Nice, la Savoie et la Corse sont de la partie dès 1700. Au départ un camp ne tient que sa ville : les autres villes de sa
// région (Rennes, Dijon, Limoges…) sont neutres, à rallier ou à prendre (engine::Game::new).

const REGIONS = {
  FPA: "Paris|Hauts-de-Seine|Seine-Saint-Denis|Val-de-Marne|Val-d'Oise|Yvelines|Essonne|Seine-et-Marne|Oise|Eure|Eure-et-Loir|Loiret|Loir-et-Cher|Seine-Maritime|Calvados|Orne|Aube|Marne|Yonne",
  FLI: 'Nord|Pas-de-Calais|Somme|Aisne|Ardennes',
  FST: 'Bas-Rhin|Haut-Rhin|Moselle|Meurthe-et-Moselle|Meuse|Vosges|Haute-Marne|Territoire-de-Belfort',
  FLY: "Rhône|Métropole de Lyon|Ain|Isère|Loire|Savoy|Upper Savoy|Drôme|Ardèche|Saône-et-Loire|Côte-d'Or|Jura|Doubs|Haute-Saône",
  FNI: 'Maritime Alps|Alpes-de-Haute-Provence|Hautes-Alpes|Haute-Corse|South Corsica',
  FMA: 'Bouches-du-Rhône|Vaucluse|Var',
  FMO: 'Hérault|Gard|Aude|Pyrénées-Orientales|Lozère|Aveyron',
  FTO: 'Haute-Garonne|Ariège|Tarn|Tarn-et-Garonne|Gers|Lot',
  FBA: 'Pyrénées-Atlantiques|Hautes Pyrenees|Landes',
  FBO: 'Gironde|Dordogne|Lot-et-Garonne|Charente|Charente-Maritime',
  FNA: 'Loire-Atlantique|Vendée|Maine-et-Loire|Mayenne|Sarthe|Indre-et-Loire|Deux-Sèvres|Vienne',
  FBR: "Finistère|Côtes-d'Armor|Morbihan|Ille-et-Vilaine|Manche",
  FCL: 'Puy-de-Dôme|Cantal|Haute-Loire|Allier|Corrèze|Creuse|Haute-Vienne|Indre|Cher|Nièvre',
};
// « ~Nom » : terre hors jeu (lands)
const ENTIERS = {
  Monaco: 'FNI', Spain: '~Espagne', Andorra: '~Andorre', Italy: '~Italie', Switzerland: '~Suisse', Liechtenstein: '~Suisse', Austria: '~Autriche',
  Germany: '~Allemagne', Luxembourg: '~Luxembourg', Belgium: '~Pays-Bas', Netherlands: '~Pays-Bas', 'United Kingdom': '~Angleterre',
  Jersey: '~Îles Anglo-Normandes', Guernsey: '~Îles Anglo-Normandes',
};
const COUPES = {
  France: { carte: 'fr/fr-all-all', defaut: '~Outre-mer',
    regions: Object.fromEntries(Object.entries(REGIONS).flatMap(([c, l]) => l.split('|').map(r => [r, c]))) },
};
const DETROITS = [];
// estuaires creusés jusqu'au port, comme en Europe (la grille de 3 km les couperait) : [nom, largeur en km, axe de la mer vers l'amont]
const ESTUAIRES = [
  ['Gironde', 7, [[-1.12, 45.62], [-1.06, 45.615], [-1.02, 45.59], [-0.945, 45.51], [-0.85, 45.43], [-0.784, 45.35], [-0.745, 45.27], [-0.715, 45.19],
    [-0.70, 45.13], [-0.675, 45.09], [-0.62, 45.05], [-0.56, 45.03]]],
  ['Garonne maritime', 5, [[-0.56, 45.03], [-0.535, 44.98], [-0.53, 44.92], [-0.55, 44.88]]],
  ['Loire', 5, [[-2.27, 47.21], [-2.15, 47.245], [-2.03, 47.275], [-1.93, 47.25], [-1.80, 47.21], [-1.67, 47.20]]],
  ['Seine', 5, [[0.05, 49.45], [0.15, 49.45], [0.30, 49.45], [0.47, 49.47], [0.60, 49.50], [0.73, 49.52], [0.82, 49.47], [0.90, 49.44], [0.98, 49.43]]],
  ['Adour', 4.5, [[-1.60, 43.53], [-1.53, 43.53], [-1.49, 43.51]]],
  ['Charente', 4.5, [[-1.15, 45.97], [-1.05, 45.96], [-0.98, 45.95]]],
];
const PASSAGES = [
  ['Gironde', [-1.3, 45.6], [-0.53, 44.93]], ['Loire', [-2.4, 47.2], [-1.68, 47.2]], ['Seine', [0.0, 49.5], [0.97, 49.43]],
  ['rade de Brest', [-4.95, 48.3], [-4.45, 48.33]], ['pas de Calais', [1.4, 50.6], [1.8, 51.1]], ['Méditerranée', [4.0, 43.0], [9.6, 43.2]],
];
// [nom, rang (1 fleuve, 2 grande rivière, 3 rivière), [lon, lat] vers la source, à l'embouchure ou au confluent, noms admis]
const FLEUVES = [
  ['Loire', 1, [4.2, 44.85], [-2.1, 47.28], /^Loire$/], ['Seine', 1, [4.7, 47.5], [0.3, 49.45], /^Seine$/], ['Rhône', 1, [8.3, 46.6], [4.8, 43.35], /^Rh.?ne$/],
  ['Garonne', 1, [0.9, 42.65], [-0.5, 44.9], /^Garonne$/], ['Rhin', 1, [9.4, 46.8], [6.55, 51.7], /^Rh(ein|ine|in)$/],
  ['Dordogne', 2, [2.8, 45.55], [-0.5, 45.02], /^Dordogne$/], ['Marne', 2, [5.4, 47.85], [2.42, 48.82], /^Marne$/],
  ['Saône', 2, [6.2, 48.1], [4.83, 45.73], /^Sa.?ne$/], ['Moselle', 2, [6.9, 47.95], [7.6, 50.36], /^Mos/], ['Meuse', 2, [5.6, 48.0], [6.0, 51.65]],
  ['Escaut', 2, [[3.24, 50.0], [3.23, 50.17], [3.4, 50.28], [3.53, 50.36], [3.5, 50.5], [3.39, 50.61], [3.5, 50.8], [3.6, 50.9], [3.72, 51.05], [3.95, 51.02], [4.2, 51.07], [4.35, 51.24], [4.25, 51.35]]], ['Allier', 2, [3.85, 44.6], [3.07, 46.96], /^Allier$/], ['Cher', 2, [2.5, 46.0], [0.48, 47.34], /^Cher$/],
  ['Vienne', 2, [1.9, 45.7], [0.08, 47.21], /^Vienne$/], ['Creuse', 3, [2.1, 45.8], [0.55, 47.0], /^Creuse$/], ['Lot', 2, [3.75, 44.52], [0.33, 44.32], /^Lot$/],
  ['Tarn', 2, [3.8, 44.4], [1.02, 44.09], /^Tarn$/], ['Charente', 2, [0.75, 45.85], [-0.98, 45.95], /^Charente$/], ['Adour', 2, [0.15, 42.95], [-1.45, 43.5], /^Adour$/],
  ['Durance', 2, [6.7, 44.95], [4.75, 43.92], /^Durance$/], ['Isère', 2, [[6.95, 45.5], [6.77, 45.62], [6.5, 45.57], [6.38, 45.67], [6.1, 45.48], [5.9, 45.3], [5.72, 45.19], [5.63, 45.24], [5.4, 45.17], [5.2, 45.06], [4.87, 44.98]]], ['Doubs', 2, [6.2, 46.7], [5.02, 46.9], /^Doubs$/],
  ['Yonne', 2, [4.0, 47.0], [2.95, 48.38], /^Yonne$/], ['Oise', 2, [[4.05, 49.92], [3.62, 49.91], [3.36, 49.68], [3.2, 49.58], [3.0, 49.56], [2.83, 49.42], [2.6, 49.32], [2.42, 49.24], [2.2, 49.12], [2.08, 48.98]]], ['Aisne', 3, [[5.05, 48.98], [4.9, 49.2], [4.7, 49.4], [4.37, 49.5], [4.05, 49.43], [3.7, 49.4], [3.33, 49.38], [2.85, 49.42]]],
  ['Aube', 3, [4.95, 47.8], [3.73, 48.56], /^Aube$/], ['Somme', 2, [3.35, 49.9], [1.65, 50.18], /^Somme$/], ['Vilaine', 2, [-1.1, 48.1], [-2.45, 47.52], /^Vilaine$/],
  ['Sarthe', 3, [[0.4, 48.58], [0.1, 48.43], [0.05, 48.3], [0.17, 48.15], [0.2, 48.0], [-0.05, 47.87], [-0.33, 47.84], [-0.4, 47.7], [-0.52, 47.58], [-0.56, 47.47], [-0.62, 47.41]]], ['Aude', 3, [2.1, 42.7], [3.2, 43.2], /^Aude$/],
];
const NOM_LAC = { 'Lac Léman': 'Lac Léman', 'Lake Geneva': 'Lac Léman', Geneva: 'Lac Léman', Constance: 'Lac de Constance', 'Lac de Neuchatel': 'Lac de Neuchâtel' };

// ------------------------------------------------------------------ les camps : le format du jeu (rules.rs, FACTIONS)
const P = (name, short, adj, color, title, pros, cons, mods, [aggr, trade, expand, tech], specialty) =>
  ({ name, short, capital: '', color, adj, title, pros, cons, mods, personality: { aggr, trade, expand, tech }, specialty });
const PAYS = {
  FPA: P("Paris et l'Île-de-France", 'Paris', 'parisien', '#2b3fc4', 'La Capitale', ['Capitale du royaume : livres +15 %', 'Universités et académies : recherche +15 %'], ['Bouches à nourrir : vivres −15 %', 'Loin de la mer : ports −10 %'],
    { livres: 0.15, research_speed: 0.15, vivres: -0.15, port: -0.1 }, [0.55, 0.7, 0.75, 'civil'], 'livres'),
  FLI: P('Lille et la Flandre', 'Lille', 'lillois', '#d9a400', "Le Pré carré de Vauban", ['Filatures et charbon : industrie +15 %', 'Ceinture de Vauban : fortifications +15 %'], ['Pays ouvert : embuscades −15 %', 'Peu de forêts : bois −15 %'],
    { industrie: 0.15, fort_bonus: 0.15, ambush: -0.15, bois: -0.15 }, [0.5, 0.7, 0.5, 'industriel'], 'armes'),
  FST: P('Strasbourg et la Lorraine', 'Strasbourg', 'strasbourgeois', '#b03a2e', 'Les Marches de l\'Est', ['Arsenal de Strasbourg : artillerie +15 %', 'Fer lorrain : fer +15 %'], ['Frontière exposée : entretien des troupes +10 %'],
    { art_power: 0.15, fer: 0.15, upkeep: 0.1 }, [0.65, 0.5, 0.6, 'militaire'], 'fer'),
  FLY: P('Lyon et la Bourgogne', 'Lyon', 'lyonnais', '#c2408f', 'Les Soyeux', ['Soieries et foires : accords commerciaux +20 %', 'Vins de Bourgogne : vin +20 %'], ['Canuts remuants : recrues −10 %'],
    { trade: 0.2, vin: 0.2, recrues: -0.1 }, [0.45, 0.85, 0.6, 'industriel'], 'livres'),
  FNI: P('Nice et les Alpes', 'Nice', 'niçois', '#48c9b0', 'Les Barbets', ['Gens des montagnes : montagne +30 %', 'Contrebande : embuscades +20 %'], ['Terres pauvres : vivres −15 %', 'Peu d\'ateliers : industrie −10 %'],
    { mountain: 0.3, ambush: 0.2, vivres: -0.15, industrie: -0.1 }, [0.55, 0.5, 0.5, 'militaire'], 'recrues'),
  FMA: P('Marseille et la Provence', 'Marseille', 'marseillais', '#e67e22', 'La Porte du Levant', ['Négoce du Levant : ports +25 %', 'Savonneries et huiles : livres +10 %'], ['Sécheresses : vivres −10 %'],
    { port: 0.25, livres: 0.1, vivres: -0.1 }, [0.45, 0.9, 0.5, 'civil'], 'livres'),
  FMO: P('Montpellier et le Languedoc', 'Montpellier', 'languedocien', '#c0392b', 'Les États de Languedoc', ['Grande faculté : recherche +10 %', 'Vignoble du Languedoc : vin +30 %'], ['Peu de fer : fer −15 %'],
    { research_speed: 0.1, vin: 0.3, fer: -0.15 }, [0.4, 0.75, 0.5, 'civil'], 'vivres'),
  FTO: P('Toulouse et la Gascogne', 'Toulouse', 'toulousain', '#ec7a8c', 'Les Capitouls', ['Blé du Lauragais : vivres +20 %', 'Cadets de Gascogne : cavalerie +10 %'], ['Loin des ports : accords commerciaux −10 %'],
    { vivres: 0.2, cav_power: 0.1, trade: -0.1 }, [0.5, 0.5, 0.6, 'agricole'], 'vivres'),
  FBA: P('Bayonne et les Pyrénées', 'Bayonne', 'bayonnais', '#1e8449', 'Les Bandes gramontoises', ['Fantassins basques et béarnais : infanterie +12 %', 'Montagnards : montagne +20 %', 'Pins des Landes : bois +15 %'], ['Pays écarté : livres −10 %'],
    { inf_power: 0.12, mountain: 0.2, bois: 0.15, livres: -0.1 }, [0.7, 0.45, 0.65, 'militaire'], 'bois'),
  FBO: P('Bordeaux et la Guyenne', 'Bordeaux', 'bordelais', '#7b241c', 'Le Port de la Lune', ['Grands vins : vin +30 %', 'Commerce des îles : ports +20 %'], ['Bourgeois peu guerriers : infanterie −8 %'],
    { vin: 0.3, port: 0.2, inf_power: -0.08 }, [0.35, 0.95, 0.5, 'civil'], 'livres'),
  FNA: P('Nantes et le Val de Loire', 'Nantes', 'nantais', '#7f8c1f', 'Le Jardin de la France', ['Val de Loire : vivres +15 %', 'Armateurs nantais : ports +15 %', 'Bocage : embuscades +10 %'], ['Pays divisé : diplomatie −5'],
    { vivres: 0.15, port: 0.15, ambush: 0.1, diplo: -5 }, [0.5, 0.75, 0.55, 'agricole'], 'vivres'),
  FBR: P('Brest et la Bretagne', 'Brest', 'breton', '#34495e', "L'Arsenal du Ponant", ['Arsenal royal : ports +20 %', 'Gens de mer : recrues +15 %'], ['Terres maigres : livres −10 %', 'Mauvaises routes : marches −10 %'],
    { port: 0.2, recrues: 0.15, livres: -0.1, road_speed: -0.1 }, [0.6, 0.6, 0.5, 'militaire'], 'recrues'),
  FCL: P("Clermont et l'Auvergne", 'Clermont', 'auvergnat', '#6c3483', 'Le Pays des volcans', ['Hautes terres : montagne +20 %', 'Citadelle naturelle : fortifications +10 %', 'Troupeaux et blé de Limagne : vivres +10 %'], ['Ni mer ni grande route : accords commerciaux −15 %'],
    { mountain: 0.2, fort_bonus: 0.1, vivres: 0.1, trade: -0.15 }, [0.5, 0.4, 0.6, 'agricole'], 'vivres'),
};
// armée de paix (milliers d'hommes, 1700, 1790, 1813, 1870 : un régiment du jeu pour 10 000 en 1700, 25 000 en 1870, voir
// engine::regiments_pays) et trésor (multiples de 500 livres) : un équilibre de jeu, chaque camp part à armes comparables
const MOYENS = {
  FPA: [[60, 90, 120, 150], 1.3], FLI: [[60, 90, 120, 150], 1.1], FST: [[60, 90, 120, 150], 1], FLY: [[60, 90, 120, 150], 1.2], FNI: [[50, 75, 100, 125], 1],
  FMA: [[50, 75, 100, 125], 1.2], FMO: [[50, 75, 100, 125], 1], FTO: [[50, 75, 100, 125], 1], FBA: [[50, 75, 100, 125], 1], FBO: [[50, 75, 100, 125], 1.2],
  FNA: [[60, 90, 120, 150], 1.1], FBR: [[60, 90, 120, 150], 1], FCL: [[50, 75, 100, 125], 1],
};
const MAISONS = {
  FPA: ["d'Orléans", 'de Condé', 'de Noailles', 'de Montmorency', 'Le Tellier', 'Colbert', 'Molé', "d'Aligre"],
  FLI: ['de Croÿ', 'de Mailly', 'de Boufflers', 'de Melun', 'de Béthune', 'de Lannoy', 'Scrive', 'de Créquy'],
  FST: ['de Rohan', 'de Choiseul', 'de Dietrich', 'de Lorraine', 'de Ligniville', 'de Custine', 'de Berckheim', 'Ney'],
  FLY: ['de Villeroy', 'de Lesdiguières', 'de Clermont-Tonnerre', 'de Vergennes', 'de Bauffremont', 'Perier', 'de Virieu', 'Jacquard'],
  FNI: ['Lascaris', 'Grimaldi', 'Thaon de Revel', 'Masséna', 'Bonaparte', 'Paoli', 'de Villeneuve', 'de Castellane'],
  FMA: ['de Vintimille', 'de Sabran', 'de Forbin', 'de Mirabeau', 'Borély', 'Roux', 'de Pontevès', 'de Suffren'],
  FMO: ['de Lévis', 'de Cambacérès', 'de La Fare', 'de Castries', 'de Calvisson', 'Riquet', 'de Roquefeuil', 'de Polignac'],
  FTO: ['de Foix', 'de Montesquiou', "d'Armagnac", 'de Fimarcon', 'de Caraman', 'Lannes', 'Murat', 'de Resseguier'],
  FBA: ['de Gramont', "d'Albret", 'de Béarn', 'de Belzunce', "d'Artagnan", 'Bernadotte', 'Laffitte', 'de Navailles'],
  FBO: ['de Durfort', 'de La Force', 'de Montesquieu', 'de La Rochefoucauld', 'de Biron', 'de Ségur', 'Gradis', 'de Talleyrand'],
  FNA: ['de La Trémoille', 'de Brissac', 'de Charette', 'de La Rochejaquelein', 'de Bonchamps', 'Cassard', 'Cambronne', "d'Argenson"],
  FBR: ['de Kerguelen', 'du Couëdic', 'de Guichen', 'de Rosmadec', 'Surcouf', 'de La Tour d\'Auvergne', 'de Kersaint', 'de Tourville'],
  FCL: ['de La Tour', 'de La Fayette', "d'Estaing", 'de Chabannes', 'de Polignac d\'Auvergne', 'Desaix', 'de Bonneval', 'de Ventadour'],
};
for (const [c, p] of Object.entries(PAYS)) Object.assign(p, { moyens: MOYENS[c], maisons: MAISONS[c], culture: 'francaise' });

export default {
  id: 'france', geo: 14, nom: 'France',
  cadre: { LON0: -5.3, LON1: 9.75, LAT0: 41.2, LAT1: 51.5, LAT_REF: 46.4, KM: 3 }, // 386 × 381 cases, 0,14 million
  places: [150, 230], espace: 58,
  villes_max: 0, // (toute ville de 10 000 âmes est une ville, le reste des bourgs)
  ENTIERS, COUPES, DETROITS, ESTUAIRES, PASSAGES, FLEUVES, NOM_LAC,
  NE: { rivieres: ['ne_10m_rivers_europe'], lacs: ['ne_10m_lakes_europe'] },
  PAYS,
  CULTURES: {},
};
