// La carte de campagne en plateau d'hexagones (SPEC-HEX.md), dessinée par le moteur graphique web_engine_3D
// (web/graphismes/moteur3d.js : piliers hexagonaux, eau, végétation, bâtiments d'époque vivants, lumière de l'heure, météo,
// particules, post-traitement). Ce fichier ne dessine presque rien lui-même : il traduit la carte et l'état du jeu pour le
// moteur, et cale sa caméra sur la caméra 2D du jeu. Les graphismes se modifient dans web_engine_3D (outils/maj-graphismes.sh).
//
// - Carte : hex/carte-moteur.js met les cases de 1 km au format de carte de web_engine ; seule une fenêtre autour de la caméra
//   est bâtie, en hexagones de 4 km de près et plus grands de loin (niveaux de détail), refaite quand la vue en sort. Ici, la
//   fenêtre devient la grille du moteur (mêmes hexagones, pointe en haut, rayon 1), centrée sur son origine.
// - Caméra : orthographique, inclinée comme la vue du jeu (grille.js : K, C), calée à chaque image, si bien que les calques 2D
//   (vie, armées, interface, map.js) tombent pile sur le plateau. Le conteneur du moteur (#carte) est sous le canevas du jeu,
//   qui garde les gestes. Le moteur ne tourne pas sa propre boucle : image(), appelée par la boucle de map.js, avance ses
//   systèmes et dessine, à chaque image si les animations sont permises, sinon seulement quand quelque chose a changé.
// - Bâtiments : ceux du catalogue du moteur (époques de 1700 à 1816), aux couleurs du camp (teinter), avec leur vie (artisans,
//   fumées, ailes des moulins, fenêtres allumées la nuit) ; liserés des territoires en rubans posés sur les piliers.
// - Vie, champs, rivières, chemins et ponts : ceux de web_engine portés sur la grille du moteur (src/anciens : vie.js, quartiers.js,
//   faune.js, eau.js, plateau.js), qui reçoivent la carte de la fenêtre et l'état au format de web_engine.
// - Armées et marine : les modules de web_engine portés sur la grille du moteur (src/anciens de web_engine_3D), comme avant.
import { K, C, SQ3, clamp, hache } from './grille.js';
import { Niveau, choisirPas, cadrer, couvre, fenetre, indexEn, routesDe } from './carte-moteur.js';
import { AMB, meteoEn } from '../carte/ambiance.js';
import { Marine } from './marine.js';
import { PALIERS, Regulateur, fluidite } from './qualite.js';
import { ArmeesPlateau } from './armees.js';
import { Combat3D } from './combat3d.js';
import { AgentsPlateau } from './agents.js';   // (SPEC-POLITIQUE, P8 : les agents de près)

export { K, C };

// rien dans les workers qui peignent les tuiles (peintre.js : ils importent map.js sans avoir de page)
const PAGE = typeof document !== 'undefined';
const CLE_Q = 'conquete.plateau.qualite';   // réglage de la qualité (menu ☰) : 'auto', ou un niveau (leger, normal, riche)
const NIVEAU_MOTEUR = { leger: 'basse', normal: 'moyenne', riche: 'haute' };
const D = 400;   // recul de la caméra orthographique (unités du moteur)
let X = null, e = null, cont = null;
// (seulement sur la page du jeu : la maquette js/dev/carte3d.html importe map.js sans carte)
if (PAGE && document.getElementById('map')) try {
  const carte2d = document.getElementById('map');
  cont = document.getElementById('carte');
  if (!cont && carte2d) { cont = document.createElement('div'); cont.id = 'carte'; cont.setAttribute('aria-hidden', 'true'); carte2d.parentNode.insertBefore(cont, carte2d); }
  // (SPEC-EMPIRE, P2) les étiquettes HTML des modules de web_engine (marine) prennent leur calque #etiquettes à l'import
  if (!document.getElementById('etiquettes')) { const d = document.createElement('div'); d.id = 'etiquettes'; carte2d?.after(d); }
  X = await import('../../graphismes/moteur3d.js');
  let reglage = null;
  try { reglage = new URLSearchParams(location.search).get('qualite') || localStorage.getItem(CLE_Q); } catch (err) { /* stockage indisponible */ }
  // (sans réglage : la qualité moyenne sur un écran tactile, la haute ailleurs)
  const tactile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  e = new X.Engine(cont, { quality: NIVEAU_MOTEUR[reglage] || (tactile ? 'moyenne' : 'haute') });
  // la caméra du jeu : orthographique (fov : la taille des particules et des flocons, calée sur l'échelle, caler)
  const cam = new X.THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2 * D);
  cam.fov = 30; e.camera = e.rig.cam = cam; e.rig.enabled = false;
  e.weather = e.add(new X.Weather(e));
  e.ambiance = e.add(new X.Ambiance(e)); e.ambiance.setShadowSize(e.q.shadow);
  e.terrain = e.add(new X.Terrain(e));
  e.vegetation = new X.Vegetation(e);
  e.buildings = e.add(new X.Buildings(e));
  e.particles = e.add(new X.Particles(e));
  e.lights = e.add(new X.LightPools(e));
  e.ambient = e.add(new X.Ambient(e));
  e.liaisons = e.add(new X.Liaisons(e));
  e.anciens = e.add(new X.Anciens(e));   // (les remparts des places : Anciens.remparts, leur brèche au siège)
  e.buildings.setPlotStyle('herbe');   // (bâtiments posés sur l'herbe, sans dalle : époques passées)
  e.scene.add(X.S.scene); X.S.prendreCamera(cam);
  e.post.build();   // (le post-traitement avec la caméra du jeu)
} catch (err) {
  console.warn('Moteur graphique web_engine_3D indisponible', err);
  cont?.remove(); cont = null; e = null;
}

const RANG = { capitale: 0, fort: 1, ville: 2, village: 3 };
const SAISON = { hiver: 0, printemps: 1, 'été': 2, ete: 2, automne: 3 };
// seuls les bâtiments qui ont un sens vus de haut sur la carte de campagne (on n'y bâtit pas une ville pièce à pièce) :
// grande ville, petite ville, village, fort, et dans les campagnes des fermes et des moulins
const FERMES = 0.06, MOULINS = 0.02;   // part des hexagones cultivés qui portent une ferme, un moulin
const epoqueDe = an => an < 1750 ? 'ancien' : an < 1789 ? 'lumieres' : an < 1816 ? 'empire' : 'industrie';
// le style des quartiers d'une place ou d'une campagne : indien dans le cadre de l'Inde (QuartiersInde.js de web_engine_3D), sauf chez les
// Européens (Goa et ses places, la capitale de Ceylan) ; en Orient (QuartiersOrient.js), ottoman ou, en Afrique du Nord, en Égypte et en
// Syrie, maghreb ; ailleurs celui de l'époque. n : { x, y (cases), dept, type }
export function styleDe(md, n, epoque) {
  const c = (md?.theatres || []).find(t => t.id === 'inde')?.cadre;
  if (c && n.x >= c[0] && n.x < c[0] + c[2] && n.y >= c[1] && n.y < c[1] + c[3]) return n.dept !== 'IGO' && !(n.dept === 'ICY' && n.type === 'capitale') ? 'inde' : epoque;
  const e = (md?.theatres || []).find(t => t.id === 'europe')?.cadre;
  if (!e || !['OT', 'CR', 'AL', 'TU', 'TR', 'MA'].includes(n.dept)) return epoque;
  const x = n.x - e[0], y = n.y - e[1];   // (la Syrie à l'est de Chypre et au sud de l'Anatolie, l'Égypte plus au sud encore)
  return n.dept === 'CR' || (n.dept === 'OT' && !(y > 655 || (y > 565 && x > 707))) ? 'ottoman' : 'maghreb';
}
// l'heure du jeu (carte/ambiance.js) en heure du moteur (Ambiance : lumière, ciel, fenêtres, lueurs)
const HEURE = { matin: 8, midi: 13, soir: 19.2, nuit: 0.5 };
// le temps du jeu (carte/ambiance.js, meteoEn) en météo du moteur
const METEO = { pluie: 'pluie', orage: 'orage', tempete: 'tempete', neige: 'neige', brume: 'brume', brouillard: 'brume', couvert: 'nuageux', nuages: 'nuageux' };
const NEUTRE = '#8d8a7a';
const NIV_VILLE = { capitale: 4, fort: 2, ville: 3, village: 1 };
// (SPEC-EMPIRE, module 4) les bâtiments des emplacements qui se posent au bord de l'eau (le moteur les tourne vers elle)
const MER = new Set(['port', 'chantier_naval', 'cale_seche', 'phare']);
// (SPEC-QUARTIERS.md) le quartier de web_engine_3D (Quartiers.js) de chaque chaîne d'emplacement : une place est faite de quartiers
export const QUARTIER_DE = { marche: 'commerce', depot: 'commerce', douane: 'commerce', moulins: 'industrie', specialite: 'industrie', atelier: 'industrie', fonderie: 'industrie',
  caserne: 'camp', haras: 'camp', ecole_militaire: 'camp', hospice: 'culte', eglise: 'culte', universite: 'campus', quai: 'port', port: 'port', phare: 'port', plantation: 'residentiel', commerce: 'commerce', grenier: 'commerce', recrutement: 'camp' }; // (le même que quartier_de de cities.rs)
export const PALIERS_PLACE = [[0, 'Bourg', 1], [5000, 'Ville', 3], [20000, 'Grande ville', 5], [60000, 'Capitale', 7]]; // (repli : les règles les donnent, rules.cities.paliers)
const VIG = 128;      // côté des vignettes des bâtiments (px de l'image), pour le panneau de la place
// les terrains de web_engine (carte-moteur.js : 0 mer, 1 haut-fond, 2 lac, 3 sable, 4 plaine, 5 colline, 6 montagne) en
// hauteur du dessus des piliers du moteur (la mer à 0 ; la pleine mer au plus profond : la même teinte que l'eau hors de la fenêtre)
const HAUT = [-2.5, -0.3, -0.25, 0.1, 0.14, 0.42, 0.98];

const ROY = '#2f5fa8';   // (la couleur des bâtiments du catalogue : les relevés des quartiers partagent ainsi leurs modèles)

export class Plateau {
  // mp : la carte (map.js) ; cont : le conteneur du moteur (#carte)
  constructor(mp, conteneur) {
    if (!e) throw new Error('moteur graphique indisponible (WebGL)');
    this.mp = mp; this.cv = conteneur;
    this.niveaux = new Map();     // pas → Niveau (la carte entière à ce niveau de détail)
    this.lieux = new Map();       // id de la place → { n, t, hex, cle } (t, hex : centres en unités du plateau, 10 par hexagone)
    this.g = { f: 4 / SQ3 / 10 }; // km par unité du plateau (combat.js, towns.js), au niveau en cours
    this.fen = null; this.saison = 2; this.neige = 0; this.era = null;
    this.fac = null; this.codes = null; this.colors = {};
    this.st = null; this.cleCam = ''; this.tCam = 0; this.tRendu = 0; this.sale = true;
    this.emp = []; this.sigEmp = '';                        // bâtiments des emplacements : [place, hexagone, clé, eau, avancement]
    this.habitants = new X.THREE.Group(); X.S.scene.add(this.habitants);   // (les bâtiments en chantier)
    this.chantiers = new Map();                             // clé (avancement compris) → bâtiment en chantier posé (maillageEnChantier)
    this.vignettes = new Map();                             // clé, couleur, époque → image du bâtiment
    // liserés des territoires : des rubans posés sur les piliers
    this.matRuban = new X.THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
    this.liseres = null;
    this.marine = new Marine(this, X.Mar);                 // (SPEC-EMPIRE, P2 : flottes, blocus, comptoirs, balises)
    this.armees = new ArmeesPlateau(this, { S: X.S, M: X.M, P: X.P });   // les armées de près, en figurines (hex/armees.js)
    this.agents = new AgentsPlateau(this, { S: X.S, P: X.P }, X.Ag, epoqueDe);   // (SPEC-POLITIQUE, P8 : les agents de près, hex/agents.js)
    this.combat3d = new Combat3D(this, X, e);   // les batailles de près, en figurines (hex/combat3d.js)
    // (qualité : le niveau choisi (?qualite=, menu) ou deviné ; en automatique, le régulateur baisse les paliers de qualite.js
    // quand les images se suivent trop lentement, et les remonte)
    let reglage = null;
    try { reglage = new URLSearchParams(location.search).get('qualite') || localStorage.getItem(CLE_Q); } catch (err) { /* stockage indisponible */ }
    this.manuel = NIVEAU_MOTEUR[reglage] ? reglage : null;
    this.base = e.qualityId; this.q = PALIERS[0]; this.palier = 0; this.nRendus = 0;
    this.regul = new Regulateur(); this.iv = [];   // (iv : intervalles des mille dernières images)
    this.heure = null; this.h0 = this.h1 = 13; this.tHeure = -1e9;
  }
  // le réglage du menu : 'auto', ou un niveau que le régulateur ne touche plus
  reglerQualite(v) {
    try { localStorage.setItem(CLE_Q, v); } catch (err) { /* le choix vaut pour cette visite */ }
    this.manuel = NIVEAU_MOTEUR[v] ? v : null;
    if (this.manuel) this.base = NIVEAU_MOTEUR[v];
    this.regul = new Regulateur();
    this.appliquer(0);
  }
  qualiteTexte() { return `${this.manuel || 'auto'} ${e.qualityId} palier ${this.palier} ×${e.renderer.getPixelRatio().toFixed(2)}`; }
  // la mesure du menu ☰ : ce que l'appareil tient vraiment, et ce que la qualité automatique a dû baisser
  fluiditeTexte() {
    const f = fluidite(this.iv), q = this.palier ? `allégée de ${this.palier} cran${this.palier > 1 ? 's' : ''} sur ${PALIERS.length - 1}` : 'entière';
    return f ? `Mesuré ici : ${f.ips || 'moins d’une'} image${f.ips > 1 ? 's' : ''} par seconde, ${f.bas || 'moins d’une'} dans les moments lents ; qualité ${q}.` : 'Fluidité : pas encore mesurée (animations coupées, ou partie à peine ouverte).';
  }
  // un palier de qualite.js : niveau du moteur (plus bas d'un cran passé le palier 1), ombres, définition, décor, vie, cadence
  appliquer(p) {
    const q = PALIERS[p], avant = this.q, ordre = ['ultra', 'haute', 'moyenne', 'basse'];
    this.q = q; this.palier = p;
    const niv = p >= 2 ? ordre[Math.min(3, ordre.indexOf(this.base) + 1)] : this.base;
    if (niv !== e.qualityId) e.setQuality(niv);
    e.ambiance.sun.castShadow = q.ombres;
    e.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, e.q.dpr) * q.echelle); e.post.resize();
    X.S.qualite.niveau = niv === 'basse' ? 'leger' : 'normal'; X.S.qualite.vie = q.vie;   // (figurines des armées allégées)
    // (fenêtre rebâtie à la prochaine image : moins de cases, ou la végétation clairsemée)
    if (q.cases !== avant.cases || q.decor !== avant.decor || q.vie !== avant.vie) this.refaire = true;
    this.sale = true;
  }

  niveau(pas, leger) {
    const cle = pas + (leger ? 'l' : '');
    let N = this.niveaux.get(cle);
    if (!N) { N = new Niveau(this.mp, pas, leger); this.placer(N); this.niveaux.set(cle, N); }
    return N;
  }
  // chaque place sur son hexagone, les grandes villes sur quelques voisins ; de loin, seules les plus grandes
  placer(N) {
    const g = N.g, p = N.pas, loin = N.leger; N.places = new Map(); N.ville = new Set();
    // des quartiers sur les voisins seulement quand l'hexagone est petit devant la ville : sur la carte de l'Europe (cases de
    // 5 km, hexagones de 20 km), Paris en couvrait 7 (60 km) et chaque ville de 7 000 âmes 2, prenant la place des voisines
    const quartiers = !loin && p * 111.32 / (this.mp.m?.KY || 111.32) <= 6;
    const ordre = this.mp.nodes.slice().sort((a, b) => RANG[a.type] - RANG[b.type] || (b.pop0 || 0) - (a.pop0 || 0));
    for (const n of ordre) {
      if (loin && (n.type === 'village' || n.type === 'ville' && (p > 4 || (n.pop0 || 0) < 7000))) continue;   // (de loin, les grandes seulement)
      let h = indexEn(g, n.x, n.y);
      if (h < 0) continue;
      const libres = k => g.voisins(g.liste[k]).map(v => v.i).filter(v => !N.ville.has(v) && !N.estEau(v));
      if (N.ville.has(h) || N.estEau(h)) h = libres(h).sort((a, b) => dist(g, a, n) - dist(g, b, n))[0] ?? -1;
      if (h < 0) continue;
      const nb = !quartiers ? 0 : n.type === 'capitale' ? (n.pop0 > 50000 ? 6 : 2) : n.type === 'ville' && n.pop0 > 7000 ? 1 : 0;
      const hex = [h, ...libres(h).slice(0, nb)];
      for (const k of hex) N.ville.add(k);
      N.places.set(n.id, { n, hex });
    }
    // les routes, d'hexagone en hexagone (sur les hexagones de 4 cases seulement : plus loin, ce ne serait que des traits)
    N.routes = p === 4 ? routesDe(N, this.mp.edges || [], N.places, N.ville) : { paires: [], sansPont: new Set() };
    const surRoute = new Set(N.routes.paires.flatMap(([a, b]) => [a, b]));
    // fermes et moulins dans les campagnes cultivées, à l'écart des places et des routes (de près seulement)
    // (ni là où une ville peut étendre ses quartiers : à deux hexagones de son centre, quartiers.rs)
    const faubourg = new Set([...N.places.values()].flatMap(p => p.hex.flatMap(k => g.voisins(g.liste[k]).flatMap(v => [v.i, ...g.voisins(v).map(w => w.i)]))));
    N.campagne = [];
    if (!loin) for (const t of g.liste) {
      const k = t.i, r = hache(t.col, t.row, 31);
      if (r >= FERMES + MOULINS || !N.fertile[k] || N.riviere[k] || surRoute.has(k) || N.ville.has(k) || faubourg.has(k) || g.voisins(t).some(v => N.ville.has(v.i))) continue;
      N.campagne.push([k, r < FERMES ? 'ferme' : 'moulin']); N.ville.add(k);
    }
    // (SPEC-EMPIRE, module 4) les hexagones où poser les bâtiments des emplacements de chaque place : libres (ni place, ni
    // ferme, ni eau, ni rivière, ni route), autour d'elle puis un cran plus loin ; [hexagone, hexagone d'eau voisin ou −1]
    if (!loin) for (const p of N.places.values()) {
      const vu = new Set(p.hex), anneaux = [];
      let bord = p.hex;
      for (let r = 0; r < 2; r++) {
        const suivant = [];
        for (const k of bord) for (const v of g.voisins(g.liste[k])) if (!vu.has(v.i)) { vu.add(v.i); suivant.push(v.i); }
        anneaux.push(...suivant); bord = suivant;
      }
      p.autour = anneaux.filter(k => !N.ville.has(k) && !N.estEau(k) && !N.riviere[k] && !surRoute.has(k))
        .map(k => [k, g.voisins(g.liste[k]).find(v => N.estEau(v.i))?.i ?? -1]);
    }
  }
  // les bâtiments des emplacements des places, posés autour d'elles : [id de la place, hexagone, clé du bâtiment, hexagone
  // d'eau voisin ou −1, avancement du chantier (0 à 1) ou null s'il est achevé]. Seules les places dont la vue donne les
  // emplacements (`chains` : celles du joueur) en ont ; ceux du bord de l'eau d'abord, sur les hexagones qui la touchent. Un
  // chantier (file `q`, `kind: "slot"`) est placé comme le bâtiment qu'il sera (un niveau de plus : à la place de l'ancien).
  // De près seulement (hexagones de 4 cases, décor complet).
  emplacements() {
    const N = this.N, out = [], pris = new Set(), niv = this.mp.rules?.cities?.chains || {};
    if (!N || N.leger || !this.st?.nodes) return out;
    // (SPEC-QUARTIERS.md, règles de France et du monde) la vue donne les quartiers de toutes les places et leur hexagone (ns.qs) ; un
    // hexagone que ce plateau ne peut pas bâtir (de l'eau, une autre place) : le premier de libre autour de la ville
    const libre = k => k >= 0 && k < N.g.liste.length && !pris.has(k) && !N.ville.has(k) && !N.estEau(k);
    const eauDe = k => N.g.voisins(N.g.liste[k]).find(v => N.estEau(v.i))?.i ?? -1;
    for (const [id, p] of N.places) for (const [chaine, niveau, k, etat, occ] of this.st.nodes[id]?.qs || []) {
      const h = libre(k) ? k : p.autour?.find(([v]) => libre(v))?.[0];
      if (h == null) continue;
      pris.add(h); out.push([id, h, '', QUARTIER_DE[chaine] === 'port' ? eauDe(h) : -1, etat < 0 ? 1 + etat : null, chaine, niveau, etat === 1, occ]);
    }
    for (const [id, p] of N.places) {
      const ns = this.st.nodes[id], chs = ns?.chains;
      if (!chs || ns.qs || !p.autour) continue;
      const bats = [];
      for (const c of chs) {
        const q = ns.q?.find(e => e.kind === 'slot' && e.what === c.id);
        // (la clé du niveau en chantier : celle des règles ; la plantation a la denrée de la place, déjà dans c.bat)
        const bat = !q ? c.bat : c.id === 'plantation' || !c.niveau ? c.bat : niv[c.id]?.levels?.[q.lvl - 1]?.bat || c.bat;
        if (bat && (q || c.niveau > 0)) bats.push([bat, q ? Math.round(20 * (1 - q.left / (q.total || 1))) / 20 : null, c.id, c.niveau]);
      }
      const mer = b => MER.has(b[0]) || QUARTIER_DE[b[2]] === 'port', choisi = b => ns.qcase?.[b[2]];
      bats.sort((a, b) => (choisi(b) != null) - (choisi(a) != null) || mer(b) - mer(a));   // (les hexagones choisis par le joueur d'abord : ils restent les leurs)
      const libres = p.autour.filter(([k]) => !pris.has(k));
      for (const b of bats) {
        const ic = libres.findIndex(([k]) => k === choisi(b)), [bat, av, chaine, niveau] = b, j = ic >= 0 ? ic : mer(b) ? Math.max(0, libres.findIndex(([, eau]) => eau >= 0)) : 0, h = libres.splice(j, 1)[0];
        if (!h) break;
        pris.add(h[0]); out.push([id, h[0], bat, mer(b) ? h[1] : -1, av, chaine, niveau]);
      }
    }
    return out;
  }

  // (SPEC-QUARTIERS.md) le mode « placer un quartier » : les hexagones libres autour de la place (le port : ceux qui touchent l'eau)
  candidats(id, chaine) {
    const p = this.N?.places.get(id); if (!p?.autour) return [];
    const pris = new Set(this.emp?.map(x => x[1]) || []), port = QUARTIER_DE[chaine] === 'port';
    return p.autour.filter(([k, eau]) => !pris.has(k) && (!port || eau >= 0)).map(([k]) => k);
  }
  /** L'hexagone (indice de la grille entière) sous un point de la carte, en km. */
  hexEn(x, y) { return this.N ? indexEn(this.N.g, x, y) : -1; }
  /** Allume les hexagones ks (vides : éteint) ; [hexagone, bonus du terrain] : en or s'il est bon, en rouge s'il est mauvais. */
  surligner(ks = []) {
    this.allumes = ks;
    if (this.surb) { e.scene.remove(this.surb); this.surb = null; }
    if (ks.length && e.grid) {
      const T = X.THREE, geo = new T.CircleGeometry(0.86, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6), mat = c => new T.MeshBasicMaterial({ color: new T.Color(...c), transparent: true, opacity: 0.45, depthWrite: false });
      const vert = mat([0.5, 2.2, 1]), or = mat([2.4, 1.7, 0.3]), rouge = mat([2.2, 0.5, 0.4]);
      this.surb = new T.Group();
      for (const x of ks) { const [k, b = 0] = [].concat(x), c = e.grid.cells[this.local(k)]; if (!c) continue; const m = new T.Mesh(geo, b > 0 ? or : b < 0 ? rouge : vert); m.position.set(c.x, Math.max(c.h, 0) + 0.12, c.z); m.renderOrder = 20; this.surb.add(m); }
      e.scene.add(this.surb);
    }
    this.sale = true;
  }

  // ---------------------------------------------------------------- la fenêtre bâtie par le moteur
  batir(v, cx, cy) {
    const N = this.niveau(v.pas, v.leger), f = cadrer(N, cx, cy, v.l, v.h);
    this.refaire = false;
    // (la fenêtre centrée sur l'origine du moteur : sa texture de profondeur de l'eau couvre la grille autour de l'origine ;
    // ligne du centre paire, le décalage des lignes impaires reste le même)
    f.cc = f.l >> 1; f.rc = (f.h >> 1) & ~1; f.ox += SQ3 * f.cc; f.oz += 1.5 * f.rc;
    this.N = N; this.fen = f; f.niv = v.niv; this.g.f = f.u / 10;
    const Cm = this.C = fenetre(N, f, N.ville, N.routes.sansPont);
    // les routes de la fenêtre (indices de la fenêtre)
    this.chemins = N.routes.paires.map(([a, b, niv]) => [this.local(a), this.local(b), niv]).filter(([a, b]) => a >= 0 && b >= 0);
    e.grid = this.grille(Cm, f, N.leger || !this.q.decor);
    e.terrain.build(e.grid);
    X.S.brancher(e); X.P.nouvelleCarte(Cm);   // (les modules de web_engine sur cette grille et cette carte : indices = ceux de la fenêtre)
    this.lieuxDu(N);
    this.proprios();
    this.batirLiseres();
    this.batirVilles();
    X.P.majRivieres();
    this.marine.maj(this.st, true);   // (SPEC-EMPIRE, P2 : les indices de case ont changé)
    this.sale = true;
  }
  // la grille du moteur (HexGrid) d'après la carte de la fenêtre : une cellule par case, à l'indice de la case
  grille(Cm, f, clair) {
    const g = Object.create(X.HexGrid.prototype), n = Cm.l * Cm.h;
    g.cells = new Array(n); g.map = new Map(); g.seed = `${f.pas}:${f.c0}:${f.r0}`;
    for (let i = 0; i < n; i++) {
      const c = i % Cm.l - f.cc, r = ((i / Cm.l) | 0) - f.rc, q = c - ((r - (r & 1)) >> 1), t = Cm.terrain[i];
      let h = HAUT[t];
      if (t === 6) h += hache(c, r, 5) < 0.4 ? 0.28 : 0;   // (les massifs en deux paliers)
      const biome = t === 0 ? 'deep' : t < 3 ? 'shallow' : t === 3 ? 'beach' : t === 6 ? 'rock' : Cm.foret[i] ? 'forest' : 'grass';
      const cell = { q, r, i, x: SQ3 * (c + (r & 1) / 2), z: 1.5 * r, h, biome, temp: 0.5, moist: 0.5 };
      g.cells[i] = cell; g.map.set(q + ',' + r, cell);
    }
    for (const c of g.cells) c.n = X.DIRS.map(([dq, dr]) => g.get(c.q + dq, c.r + dr) || null);
    for (const c of g.cells) c.coast = c.h >= 0 && c.n.some(v => v && v.h < 0);
    g.radius = Math.max(Cm.l, Cm.h);
    g.extent = Math.max(SQ3 * (Cm.l / 2 + 1), 1.5 * (Cm.h / 2 + 1));
    g.clair = clair;
    return g;
  }
  // centre d'un hexagone de la grille entière, en unités du moteur (grille entière : la fenêtre en est décalée de ox, oz)
  centre(N, k) { const t = N.g.liste[k]; return [t.x / 10, t.z / 10]; }
  local(k) { const G = this.N.g.cols, c = k % G - this.fen.c0, r = ((k / G) | 0) - this.fen.r0; return c >= 0 && r >= 0 && c < this.fen.l && r < this.fen.h ? r * this.fen.l + c : -1; }

  // les places de ce niveau (combat.js et guerre.js y posent sièges et batailles), en unités du plateau (10 par hexagone)
  lieuxDu(N) {
    for (const [id, p] of N.places) {
      const hex = p.hex.map(k => { const [x, z] = this.centre(N, k); return { x: x * 10, z: z * 10 }; });
      const ns = this.st?.nodes?.[id];
      this.lieux.set(id, { n: p.n, t: hex[0], hex, cle: this.cleLieu(ns), ns });
    }
    for (const id of [...this.lieux.keys()]) if (!N.places.has(id)) this.lieux.delete(id);
  }
  // (avec les bâtiments achevés de ses emplacements : la place n'est rebâtie que si ce qu'on y voit change)
  // (et ses chantiers, au vingtième près : refaite quand un chantier avance, pas à chaque état)
  cleLieu(ns) {
    if (ns?.qs) return `${ns.o}|${ns.f || 0}|${ns.lv?.[0] === 'incendie' ? 1 : 0}|${ns.us || 0}|${ns.qs.map(q => `${q[0]}${q[1]}${q[2]}${q[3] < 0 ? 'c' : q[3]}${q[4] || ''}`)}`;
    return ns ? `${ns.o}|${ns.f || 0}|${ns.lv?.[0] === 'incendie' ? 1 : 0}|${ns.chains?.filter(c => c.niveau > 0).map(c => c.bat) || ''}|${ns.chains ? ns.q?.filter(e => e.kind === 'slot').map(e => `${e.what}${e.lvl}:${Math.round(20 * e.left / (e.total || 1))}`) || '' : ''}` : '-';
  }
  majLieux(st) {
    if (!st) return;
    this.st = st;
    let change = false;
    for (const l of this.lieux.values()) {
      const ns = st.nodes?.[l.n.id], cle = this.cleLieu(ns);
      if (cle !== l.cle) { l.cle = cle; change = true; }
      l.ns = ns;
    }
    if (change && this.fen) this.batirVilles();
    try { this.marine.maj(st); } catch (err) { console.error('Marine', err); }   // (SPEC-EMPIRE, P2 : flottes et blocus de cet état ; une erreur du rendu n'arrête pas la page)
  }
  // le camp de chaque case de la fenêtre (indice dans codes ; −1 : eau, hors jeu ou sans camp) : liserés et vie du moteur
  proprios() {
    const cs = e.grid.cells, W = this.mp.W;
    this.proprio = cs.map(c => {
      const k = this.C.gl(c.i), t = this.N.g.liste[k];
      if (!this.fac || !this.N.jeu[k] || c.h < 0) return -1;
      const x = Math.floor(t.gx), y = Math.floor(t.gy);   // (le camp de la case de 1 km au centre de l'hexagone)
      return x >= 0 && y >= 0 && x < W && y < this.mp.H ? this.fac[y * W + x] : -1;
    });
    // (pour la vie du moteur, une case de terre du jeu est habitée même sans camp : bêtes dans les prés)
    this.habite = this.proprio.map((o, i) => o >= 0 ? o : this.N.jeu[this.C.gl(i)] && cs[i].h >= 0 ? 99 : -1);
  }
  // les bâtiments des places, des campagnes et des emplacements de la fenêtre, aux couleurs du camp qui les tient et au style de
  // l'année ; puis les champs, les ponts, la végétation (ni sous les bâtiments, ni dans les champs) et la vie
  batirVilles() {
    const B = e.buildings, grid = e.grid, N = this.N, f = this.fen, an = this.st?.year || this.mp.epoque?.year || 1700, epoque = epoqueDe(an);
    B.clear();
    for (const c of grid.cells) c.road = c.reserve = false;
    const neutre = this.mp.rules?.neutral_color || NEUTRE, bats = [], camp = o => Math.max(-1, this.codes?.indexOf?.(o) ?? -1);
    // (bats : les bâtiments au format de web_engine, pour sa vie : id, clé, case, ville, camp ; une ruine ne vit plus, reste 1)
    const poser = (i, cle, couleur, ruine = false, b = {}) => {
      const cell = grid.cells[i], type = `${epoque}_${cle}${ruine ? '_ruine' : ''}`;
      if (!cell || !X.CATALOG[type]) return;
      if (cell.h < 0) cell.h = 0.14;   // (une place au bord de l'eau : jamais sous les flots)
      if (B.add(cell, ruine ? type : X.teinter(e, type, couleur), { animate: false, variant: cle === 'hotel' ? 4 : undefined, rng: () => hache(i, 3, 11) }))
        bats.push({ id: 5e5 + i, cle, case: i, reste: ruine ? 1 : 0, face: 0, proprio: -1, ...b });
    };
    // (SPEC-QUARTIERS.md) une place est faite de quartiers (Quartiers.js de web_engine_3D) : son centre-ville (le fort d'une place forte),
    // au niveau de son palier de population, les autres hexagones de la ville en quartiers résidentiels ; de près, ses emplacements autour
    const paliers = this.mp.rules?.cities?.paliers || PALIERS_PLACE, ETATS = X.QU.ETATS;
    // (les routes d'abord : les rues des quartiers vont à leur rencontre, Buildings.relier)
    const pres = !N.leger && this.q.decor, routes = new Set();
    if (pres) for (const [a, b] of this.chemins) { grid.cells[a].road = grid.cells[b].road = true; routes.add(a); routes.add(b); }
    const quartier = (i, qid, etat, rot = 0, style = epoque, usure = 0) => {
      const cell = grid.cells[i], type = `${style}_q_${qid}`;
      if (!cell || !X.CATALOG[type]) return false;
      if (cell.h < 0) cell.h = 0.14;   // (une place au bord de l'eau : jamais sous les flots)
      const it = B.add(cell, type, { animate: false, force: true, variant: ETATS.indexOf(etat), rot }); if (it) it.usure = usure / 4;   // (façades ternies : ns.us)
      return !!it;
    };
    for (const [id, p] of N.places) {
      const ns = this.lieux.get(id)?.ns, ruine = ns?.lv?.[0] === 'incendie', pop = ns?.pop ?? p.n.pop0 ?? 0;
      const niv = Math.min(3, paliers.filter(x => pop >= x[0]).length);
      p.hex.forEach((k, j) => { const i = this.local(k); if (i >= 0) quartier(i, j ? 'residentiel' : p.n.type === 'fort' ? 'fort' : 'centre', ruine && !j ? 'ruine' : 'niveau' + (j ? Math.max(1, niv - 1) : niv), 0, styleDe(this.mp.m, p.n, epoque), ns?.us); });
    }
    for (const [k, cle] of N.campagne) { const i = this.local(k); if (i < 0) continue; const t = N.g.liste[k], mp = this.mp, style = styleDe(mp.m, { x: t.gx, y: t.gy, dept: mp.deptCodes?.[mp.dept?.[(t.gy | 0) * mp.W + (t.gx | 0)] - 1] }, epoque); if (style !== epoque) quartier(i, 'agricole', 'niveau1', 0, style); else poser(i, cle, neutre); }
    // (SPEC-EMPIRE, module 4) les bâtiments des emplacements ; un chantier : le bâtiment monté jusqu'à son avancement sous ses
    // échafaudages, ouvriers au travail (maillageEnChantier de web_engine), gardé tant que son avancement ne change pas
    this.emp = this.emplacements(); this.sigEmp = this.emp.map(x => x[1]).join();
    // un emplacement : le quartier de sa chaîne, à son niveau (chantier : le quartier en chantier ; incendie : en ruine) ; le port tourné
    // vers l'eau, les manufactures au fil de l'eau quand une rivière borde l'hexagone (canal d'amenée tourné vers elle, ROT_EAU)
    const vers = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
    for (const [id, k, cle, eau, av, chaine, niveau, abime] of this.emp) {
      const i = this.local(k), cell = grid.cells[i]; if (i < 0 || !cell) continue;
      const ns = this.lieux.get(id)?.ns, etat = av != null ? 'chantier' : abime || ns?.lv?.[0] === 'incendie' ? 'ruine' : 'niveau' + Math.max(1, Math.min(3, niveau || 1));
      let qid = QUARTIER_DE[chaine] || 'residentiel', rot = 0; const style = styleDe(this.mp.m, N.places.get(id)?.n || {}, epoque);
      const w = eau >= 0 && grid.cells[this.local(eau)]; if (w) rot = vers(cell, w);
      if (qid === 'industrie') {
        const r = N.g.voisins(N.g.liste[k]).find(v => N.riviere[v.i]), ri = r ? this.local(r.i) : -1;
        if (ri >= 0 && X.CATALOG[`${style}_q_industrie_eau`]) { qid = 'industrie_eau'; rot = vers(cell, grid.cells[ri]) - X.QU.ROT_EAU; }
      }
      quartier(i, qid, etat, rot, style, ns?.us);
    }
    for (const [, m] of this.chantiers) X.T.jeter(m.groupe);   // (les anciens chantiers dessinés à part : un quartier en chantier les remplace)
    this.chantiers = new Map();
    B.relier();
    if (this.surb) this.surligner(this.allumes);   // (la fenêtre a bougé pendant le choix d'un hexagone)
    this.majOccupants();
    this.majMurs(epoque);
    // de près : les champs (parcellaire de web_engine), les chemins et leurs ponts ; pas d'arbres sur les chemins
    const bati = [...B.items.keys(), ...grid.cells.filter(c => c.reserve).map(c => c.i)];
    this.champs = new Set(X.P.majChamps(pres ? { bati, routes: [...routes], saison: this.saison, neige: this.neige } : null));
    X.P.majRoutes(pres ? this.chemins : []);   // (et leurs ponts, leurs arbres d'alignement)
    this.vegetation();
    this.majVie(pres && this.q.vie ? bats : [], epoque);
    this.sale = true;
  }
  // (SPEC-QUARTIERS.md) un quartier aux mains de l'assiégeant : un liseré et un drapeau à ses couleurs
  majOccupants() {
    const T = X.THREE; X.S.scene.remove(this.occupants); this.occupants?.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    const G = this.occupants = new T.Group(); X.S.scene.add(G);
    for (const [, k, , , , , , , occ] of this.emp) {
      const c = occ && e.grid.cells[this.local(k)]; if (!c) continue;
      const teinte = new T.Color(this.colors[occ] || NEUTRE), y = Math.max(c.h, 0);
      const anneau = new T.Mesh(new T.RingGeometry(0.8, 0.96, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6), new T.MeshBasicMaterial({ color: teinte, transparent: true, opacity: 0.9, depthWrite: false }));
      const hampe = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 1.5, 6), new T.MeshStandardMaterial({ color: 0x5a3d22 }));
      const toile = new T.Mesh(new T.PlaneGeometry(0.62, 0.4), new T.MeshStandardMaterial({ color: teinte, emissive: teinte, emissiveIntensity: 0.25, side: T.DoubleSide }));
      anneau.position.set(c.x, y + 0.1, c.z); anneau.renderOrder = 15; hampe.position.set(c.x, y + 0.75, c.z); toile.position.set(c.x + 0.32, y + 1.28, c.z); toile.castShadow = hampe.castShadow = true;
      G.add(anneau, hampe, toile);
    }
  }
  // (SPEC-QUARTIERS.md) les remparts de chaque place fortifiée (ns.f : 1 palissade … 4 bastions) autour de tous ses hexagones, quartiers
  // compris ; assiégée et battue au canon (ns.sg.dmg ≥ 0,5), le pan qui fait face à l'assiégeant tombe : la brèche
  majMurs(epoque) {
    const A = e.anciens, grid = e.grid, N = this.N, f = this.fen, mp = this.mp; A.clear(); A.etat = { villes: [] };
    const parPlace = new Map();
    for (const [id, k] of this.emp || []) { if (!parPlace.has(id)) parPlace.set(id, []); parPlace.get(id).push(k); }
    for (const [id, p] of N.places) {
      const ns = this.lieux.get(id)?.ns, niv = Math.min(4, ns?.f || 0); if (!niv) continue;
      const cells = [...p.hex, ...(parPlace.get(id) || [])].map(k => this.local(k)).filter(i => i >= 0).map(i => grid.cells[i]).filter(Boolean);
      if (!cells.length) continue;
      const S = new Set(cells), sg = ns.sg; let breches = null;
      if (sg && !sg.bl && !sg.occ && sg.dmg >= 0.5) {
        const d = [...(mp.disp?.values() || [])].find(d => d.a?.st === 'siege' && Math.hypot(d.x - p.n.x, d.y - p.n.y) < 12);
        const bx = d ? d.x / f.u - f.ox : cells[0].x, bz = d ? d.y / f.u - f.oz : cells[0].z + 50;   // (sans armée en vue : le pan du sud)
        let best = null, dm = Infinity;
        for (const c of cells) c.n.forEach((v, i) => {
          if (v && S.has(v)) return; const [ax, az] = X.CORNERS[i], [cx, cz] = X.CORNERS[(i + 1) % 6], mx = c.x + (ax + cx) / 2, mz = c.z + (az + cz) / 2, dd = Math.hypot(mx - bx, mz - bz);
          if (dd < dm) { dm = dd; best = c.i * 6 + i; }
        });
        if (best != null) breches = new Set([best]);
      }
      X.KIT.style(styleDe(mp.m, p.n, epoque));   // (la pierre, les tours et les gardes du pays)
      A.remparts(cells[0], niv, cells, breches);
    }
    X.KIT.style(epoque);
  }
  // la vie de web_engine (vie.js : passants des places, voyageurs et charrettes des routes, troupeaux et bergers, faune des
  // lisières, travaux des champs selon la saison, barques des rivières, bateaux, fenêtres la nuit) et, tout près du regard, la
  // vie des quartiers (quartiers.js : marché, promeneurs, linge, lanternes, allumeur de réverbères). De près seulement.
  majVie(bats, epoque) {
    const N = this.N, villes = [];
    if (bats.length) for (const [id, p] of N.places) {
      const ns = this.lieux.get(id)?.ns, c = this.local(p.hex[0]);
      if (c >= 0) villes.push({ id, case: c, proprio: Math.max(-1, this.codes?.indexOf?.(ns?.o) ?? -1), capitale: p.n.type === 'capitale', niveau: NIV_VILLE[p.n.type] || 1,
        pop: ns?.pop ?? p.n.pop0, assiegee: !!(ns?.sg || ns?.bk), jour_marche: true });
    }
    const etat = { batiments: bats, villes, routes: bats.length ? this.chemins.map(([a, b]) => [a, b]) : [], saison: this.saison, tour: 0, mois: 0,
      epoque: { cle: epoque }, royaumes: (this.codes || []).map((c, id) => ({ id, couleur: this.colors[c] || '#999999' })), joueur: {},
      cases: { foret: this.C.foret, proprio: this.habite || [] }, meteo: { genre: 'soleil' } };
    // (les bâtiments hors quartiers ont déjà leurs gens dans le modèle du moteur : vie.js les garde comme bâtis, sans leur métier)
    X.V.majVie({ ...etat, batiments: bats.map(b => X.M.QUARTIER.has(b.cle) ? b : { ...b, reste: 1 }) });
    // (les repères des maisons, tavernes, marchés… pour quartiers.js : la pose du moteur et les relevés du modèle, portes et fenêtres)
    X.W.batis.clear();
    for (const b of bats) {
      const it = e.grid.cells[b.case].building;
      if (b.reste || !it || !X.M.QUARTIER.has(b.cle)) continue;
      const mesh = new X.THREE.Object3D(); mesh.position.set(it.cell.x, it.cell.h + X.S.MER, it.cell.z); mesh.rotation.y = it.rot; mesh.scale.setScalar(0.1);
      X.W.batis.set(b.id, { cle: b.cle, mesh, rel: X.M.maillageBatiment({ cle: b.cle, couleur: ROY, epoque, saison: this.saison, niveau: it.variant + 1 }).rel });
    }
    X.Q.majQuartiers(etat);
  }
  // la végétation de la fenêtre ; de loin (ou en décor clairsemé), seulement les forêts et les massifs
  vegetation() {
    const V = e.vegetation, grid = e.grid;
    V.clear();
    let s = 0x9e3779b9 ^ grid.seed.length;
    const rng = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
    rng.int = (a, b) => a + Math.floor(rng() * (b - a + 1)); rng.pick = arr => arr[Math.floor(rng() * arr.length)];
    for (const c of grid.cells) if ((!grid.clair || c.biome === 'forest' || c.biome === 'rock') && !this.champs?.has(c.i)) V.populateCell(c, rng);
    V.rebuild();
  }
  // les liserés des territoires : une bande aux couleurs du camp le long des bords de ses hexagones qui touchent un autre camp
  batirLiseres() {
    if (this.liseres) { e.scene.remove(this.liseres); this.liseres.geometry.dispose(); this.liseres = null; }
    if (!this.fac || !this.C) return;
    const T = X.THREE, mb = new X.MeshBuilder(), cs = e.grid.cells, UP = [0, 1, 0], cols = new Map(), proprio = this.proprio;
    for (const c of cs) {
      const o = proprio[c.i];
      if (o < 0) continue;
      let col = cols.get(o);
      if (!col) cols.set(o, col = new T.Color(this.colors[this.codes?.[o]] || '#999999'));
      const y = c.h + 0.008;
      for (let d = 0; d < 6; d++) {
        const v = c.n[d];
        if (!v || proprio[v.i] < 0 || proprio[v.i] === o) continue;   // (entre deux camps seulement)
        const [x0, z0] = X.CORNERS[d], [x1, z1] = X.CORNERS[(d + 1) % 6];
        mb.quad([c.x + x0 * 0.88, y, c.z + z0 * 0.88], [c.x + x1 * 0.88, y, c.z + z1 * 0.88], [c.x + x1 * 0.7, y, c.z + z1 * 0.7], [c.x + x0 * 0.7, y, c.z + z0 * 0.7], col, col, col, col, UP);
      }
    }
    this.liseres = new T.Mesh(mb.build(), this.matRuban); this.liseres.userData.noAO = true;
    e.scene.add(this.liseres);
  }

  // la maille d'un quartier seul, hors de la carte
  maquette(type, v) {
    const T = X.THREE, m = e.buildings.model(type, v), mesh = new T.Group();
    this.vigMat ||= new T.MeshLambertMaterial({ vertexColors: true });
    for (const o of ['body', 'win']) { const g = m._geo ? m._geo[o] : m[o].empty ? null : m[o].build(); if (g) mesh.add(new T.Mesh(g, this.vigMat)); }
    return mesh;
  }
  // la vignette d'un bâtiment (clé web_engine) pour le panneau de la place : une image (data: PNG à fond transparent)
  // rendue par le moteur dans une cible hors écran, et gardée ; null tant que le plateau n'est pas prêt,
  // undefined pour « plus tard » : deux nouvelles par tranche de 50 ms, la liste des chaînes se remplit sans figer la page
  // (en Inde et en Orient, le quartier du pays que la chaîne bâtit sur la carte, à son niveau : les bâtiments du catalogue sont d'Europe)
  vignette(cle, couleur = NEUTRE, an = 1700, n = null, chaine = null, niv = 1) {
    const epoque = epoqueDe(an), pays = n ? styleDe(this.mp.m, n, epoque) : epoque, type = `${pays}_q_${QUARTIER_DE[chaine]}`;
    const local = pays !== epoque && X.CATALOG[type], v = Math.min(3, Math.max(1, niv)) - 1, k = local ? `${type}|${v}` : `${cle}|${couleur}|${epoque}`;
    if (this.vignettes.has(k)) return this.vignettes.get(k);
    if (!this.fen) return null;
    const now = performance.now();
    if (now - (this.vigT || 0) > 50) { this.vigT = now; this.vigN = 0; }
    if (this.vigN++ >= 2) return undefined;
    const T = X.THREE, r = e.renderer, px = VIG;
    if (!this.vigScene) {
      const sc = new T.Scene(), soleil = new T.DirectionalLight(0xfff0d4, 2.6);
      soleil.position.set(4, 8, 6); sc.add(new T.HemisphereLight(0xeef7ff, 0x7d8466, 1.5), soleil);
      const cible = new T.WebGLRenderTarget(px, px, { samples: 4 }); cible.texture.colorSpace = T.SRGBColorSpace;
      this.vigScene = { sc, cam: new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 50), cible, pix: new Uint8Array(px * px * 4) };
    }
    const { sc, cam, cible, pix } = this.vigScene, mesh = local ? this.maquette(type, v) : X.M.maillageBatiment({ cle, couleur, epoque }).mesh;
    sc.add(mesh);
    const bb = new T.Box3().setFromObject(mesh), c = bb.getCenter(new T.Vector3()), t = bb.getSize(new T.Vector3()), R = local ? t.x * 0.34 : t.length() / 2 * 0.9;   // (un quartier : cadré sur son cœur, où est son grand sujet)
    Object.assign(cam, { left: -R, right: R, top: R, bottom: -R });
    cam.position.copy(c).add(new T.Vector3(1, 0.85, 1.25).setLength(20)); cam.lookAt(c); cam.updateProjectionMatrix();
    const fond = r.getClearAlpha(), fondC = r.getClearColor(new T.Color());
    r.setRenderTarget(cible); r.setClearColor(0x000000, 0); r.clear(); r.render(sc, cam);
    r.readRenderTargetPixels(cible, 0, 0, px, px, pix);
    r.setRenderTarget(null); r.setClearColor(fondC, fond);
    sc.remove(mesh);
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    const g = cv.getContext('2d'), img = g.createImageData(px, px);
    for (let y = 0; y < px; y++) img.data.set(pix.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4);   // (la cible est à l'envers)
    g.putImageData(img, 0, 0);
    const url = cv.toDataURL('image/png');
    this.vignettes.set(k, url);
    this.sale = true;
    return url;
  }

  // ---------------------------------------------------------------- ce que le jeu demande au plateau (map.js)
  // le camp qui tient chaque case de 1 km (indice dans codes) et les couleurs des camps
  territoire(cellFac, codes, colors) { this.fac = cellFac; this.codes = codes; this.colors = colors; if (this.fen) { this.proprios(); this.batirLiseres(); this.batirVilles(); } }
  // saison ('hiver'…) et neige au sol : bâtiments de la saison (champs, vignes, arbres), neige du moteur
  colorer(saison, neige) {
    const s = SAISON[saison] ?? 2, n = neige ? 0.8 : 0;
    if (s === this.saison && n === this.neige) return;
    this.saison = s; this.neige = n;
    X.setSaison(e, s); this.sale = true;
    if (this.fen) this.batirVilles();
  }
  // la carte d'époque ('cassini', 'etatmajor' ou null) : le sol teinté au papier (map.js passe le conteneur au sépia)
  papier(era) {
    if (era === this.era) return;
    this.era = era;
    e.terrain.material.color.set(era === 'cassini' ? 0xf3e6c4 : era ? 0xf7f0dc : 0xffffff);
    this.sale = true;
  }
  // shortcut: le paysage des siècles (pinèdes, marais drainés, vigne roussie, epoque.js 2c) n'a pas d'équivalent dans le
  // moteur web_engine_3D ; à y ajouter si on le veut sur le plateau
  paysage() {}
  // pas d'enceinte dessinée par le moteur sur la carte : les sièges se posent autour du rayon de la place
  // l'enceinte d'une place fortifiée, pour combat.js (la garnison sur le rempart) : centre et rayon, en unités du plateau, autour de
  // tous ses hexagones (quartiers compris), comme les remparts 3D de majMurs
  murDe(l) {
    if (!(l.ns?.f > 0) || !this.N) return null;
    const pts = [...l.hex, ...(this.emp || []).filter(e => e[0] === l.n.id).map(e => { const [x, z] = this.centre(this.N, e[1]); return { x: x * 10, z: z * 10 }; })];
    const x = pts.reduce((a, p) => a + p.x, 0) / pts.length, z = pts.reduce((a, p) => a + p.z, 0) / pts.length;
    return { x, z, rad: Math.max(...pts.map(p => Math.hypot(p.x - x, p.z - z))) + 8.7 };   // (8,7 : du centre d'un hexagone au milieu de son côté)
  }
  // rayon de la place sur le plateau, en km (les étiquettes, les camps et les tranchées se posent au-delà)
  rayon(n) {
    const l = this.lieux.get(n.id);
    // (gardé avec la place : demandé pour chaque place à chaque image, map.js drawNodes ; refait avec la fenêtre, lieuxDu)
    return l ? l.r ??= (Math.max(...l.hex.map(h => Math.hypot(h.x - l.t.x, h.z - l.t.z))) / 10 + 0.95) * this.fen?.u || 0 : 0;
  }
  // hauteur du sol (km) sous un point du jeu : les calques 2D y posent ce qui est debout
  hauteur(x, y) {
    const f = this.fen, c = f && e.grid?.at(x / f.u - f.ox, y / f.u - f.oz);
    return c ? Math.max(c.h, 0) * f.u : 0;
  }

  // ---------------------------------------------------------------- chaque image (boucle de map.js)
  // la fenêtre suit la vue (refaite quand la vue en sort ou change de niveau de détail, une fois la caméra posée),
  // la caméra du moteur est calée sur celle du jeu, ses systèmes avancent et l'image est dessinée si quelque chose a changé
  image(cam, vw, vh, dpr, budget = 8, anim = false) {
    const now = performance.now(), cle = `${cam.x.toFixed(3)}|${cam.y.toFixed(3)}|${cam.z.toFixed(4)}|${vw}|${vh}`;
    if (cle !== this.cleCam) { this.cleCam = cle; this.tCam = now; this.sale = true; }
    const hx = vw / 2 / cam.z, hy = vh / 2 / (cam.z * K), v = [cam.x - hx, cam.x + hx, cam.y - hy, cam.y + hy];
    const voulu = choisirPas(vw, vh, cam.z, K, this.mp.W, this.mp.H, this.q.cases), f = this.fen;
    const dehors = !f || !couvre(f, ...v), detail = f && voulu.niv < f.niv;   // (en zoomant, plus fin ; en dézoomant, la vue sort de la fenêtre)
    if (dehors || detail) {
      // pendant un geste on garde la fenêtre (sauf si la vue en sort tout entière) : on rebâtit quand la caméra se pose
      const loin = !f || v[1] < f.x0 || v[0] > f.x1 || v[3] < f.y0 || v[2] > f.y1;
      // en dézoomant, la fenêtre est bâtie pour une vue 1,6 fois plus large (au même niveau de détail) : le cran suivant
      // tombe encore dedans, au lieu d'arrêter l'image une fois de plus
      const large = f && cam.z < f.z ? choisirPas(vw, vh, cam.z / 1.6, K, this.mp.W, this.mp.H, this.q.cases) : voulu;
      if (loin || now - this.tCam > 250) { this.batir(large.niv === voulu.niv ? large : voulu, cam.x, cam.y); this.fen.z = cam.z; this.regul.attendre(now); }
    } else if (this.refaire) { this.batir(voulu, cam.x, cam.y); this.fen.z = cam.z; }
    // animations permises : une image à chaque tour de la boucle (30 par seconde au plus en qualité basse) ; animations
    // coupées (réglage, mouvement réduit) : seulement quand quelque chose a changé
    const pas = anim ? Math.max(e.qualityId === 'basse' ? 30 : 0, this.q.cadence) : Infinity;
    // l'heure du jeu (sélecteur de ciel.js) : la lumière de la scène y va en deux secondes, dessinée même sans animations
    if (AMB.heure !== this.heure) { this.heure = AMB.heure; this.h0 = e.ambiance.hour; this.h1 = HEURE[AMB.heure] ?? 13; this.tHeure = now; }
    const th = clamp((now - this.tHeure) / 2000, 0, 1);
    if (th < 1 || e.ambiance.hour !== this.h1) {
      let dh = this.h1 - this.h0; if (dh > 12) dh -= 24; else if (dh < -12) dh += 24;   // (par le plus court, minuit compris)
      e.ambiance.setHour(this.h0 + dh * th * th * (3 - 2 * th)); this.sale = true;
    }
    if (this.armees.maj(cam)) this.sale = true;   // (les armées de près : posées, tournées, en marche)
    if (this.agents.maj(cam)) this.sale = true;   // (SPEC-POLITIQUE, P8 : les agents de près, et les scènes de mission)
    if (this.combat3d.maj(this.armees.pres)) this.sale = true;   // (une bataille en cours de près : elle s'anime)
    if (!this.sale && now - this.tRendu < pas) return false;
    if (anim && this.tRendu && now - this.tRendu < 5000 && this.iv.push(now - this.tRendu) > 1000) this.iv.shift();   // (5 s : onglet caché)
    // (qualité automatique : seulement quand le plateau est dessiné à chaque image, animations permises)
    if (anim && !this.manuel && this.tRendu) { const p = this.regul.noter(now, now - this.tRendu); if (p !== this.palier) this.appliquer(p); }
    this.nRendus++;   // (images dessinées : banc de la fluidité)
    const dt = this.tRendu ? Math.min((now - this.tRendu) / 1000, 0.1) : 0;
    this.caler(cam, vw, vh);
    this.majMeteo(cam);
    // les systèmes du moteur (météo, lumière, bâtiments et leur vie, particules, oiseaux…), puis les modules de web_engine
    e.time += dt; X.U.uTime.value = e.time;
    for (const s of e.systems) s.update?.(dt, e.time, dt);
    if (e.ambient.birds) e.ambient.birds.visible &&= e.rig.dist > 12;   // (les oiseaux du moteur, faits pour sa caméra en perspective, sont énormes de tout près ; restent ceux de faune.js)
    if (this.neige) X.U.uSnow.value = Math.max(X.U.uSnow.value, this.neige);   // (la neige au sol du jeu, même sans flocons)
    X.V.majClimat(); X.S.image(dt, e.time);
    e.scene.fog.near = 1e5; e.scene.fog.far = 2e5;   // (pas de brume de distance en vue de dessus : la brume de vallée reste)
    e.post.render(dt, e.time);
    this.sale = e.liaisons.dirty; this.tRendu = now;   // (les raccords et les faubourgs se font trois images plus tard : animations coupées, il faut encore les dessiner)
    return true;
  }
  // le temps qu'il fait sous la caméra (carte/ambiance.js) : la météo du moteur, qui y passe en douceur
  majMeteo(cam) {
    const k = meteoEn(cam.x, cam.y), w = METEO[k] || 'clair';
    if (w !== e.weather.current) e.weather.set(w);
  }
  // la caméra du moteur : orthographique, inclinée de ELEV, centrée sur la caméra du jeu, à son échelle
  caler(cam, vw, vh) {
    const f = this.fen, z = cam.z * f.u, hw = vw / 2 / z, hh = vh / 2 / z, cx = cam.x / f.u - f.ox, cz = cam.y / f.u - f.oz, c = e.camera;
    c.position.set(cx, D * K, cz + D * C); c.up.set(0, 1, 0); c.lookAt(cx, 0, cz);
    Object.assign(c, { left: -hw, right: hw, top: hh, bottom: -hh, near: 1, far: 2 * D });
    c.fov = 2 * Math.atan(hh / D) * 180 / Math.PI;   // (particules et flocons : leur taille à l'écran suit l'échelle de la vue)
    c.updateProjectionMatrix(); c.updateMatrixWorld();
    // le soleil, ses ombres, la pluie et les oiseaux suivent le point visé (CameraRig du moteur, qui ne bouge pas seul ici)
    e.rig.yaw = 0; e.rig.target.set(cx, 0, cz); e.rig.dist = e.rig.goalDist = clamp(Math.max(hw, hh / K) * 1.05, 6, 120);
  }
  pret() { return !!this.fen; }
  dispose() { X.S.scene.remove(this.habitants); X.S.scene.remove(this.armees.groupe); this.agents.dispose(); }
}
const dist = (g, k, n) => Math.hypot(g.liste[k].gx - n.x, g.liste[k].gy - n.y);
