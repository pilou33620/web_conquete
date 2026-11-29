// La carte du jeu (cases de 1 km : map.terrain, map.dept, map.rivers…) mise au format de carte du moteur commun
// web_engine (graphismes/rendu/plateau.js, celui du serveur de web_royaumes : l, h, terrain, riviere, fertile, arbres,
// foret, rivieres, bras…). Sans three.js : testé par tests/hex.test.mjs.
//
// Le moteur est fait pour des cartes de quelques milliers de cases, toutes bâties d'un coup (décor par case). La France
// d'un coup, le décor (arbres, parcelles) coûte cher : le plateau ne bâtit qu'une fenêtre autour de la caméra. La
// géographie doit rester lisible de loin (côtes, fleuves, pays) : les hexagones gardent donc la taille des anciennes
// versions du jeu (4 cases d'un bord plat à l'autre) aussi longtemps que possible ; de loin c'est le décor qui s'allège
// (NIVEAUX : un arbre par hexagone de forêt, pas de parcelles, les massifs restent), et les hexagones ne grossissent
// qu'en dernier (l'Europe entière : 8 cases).
import { Grille, SQ3, bruit, DIRS } from './grille.js';

// du plus fin au plus large : taille des hexagones, décor allégé ? (et hexagones simples de web_engine, hexagonesSimples :
// hexagones de moins d'une trentaine de pixels), cases bâties au plus par le moteur
// (sobre : seulement quand la qualité automatique allège la fenêtre, part < 1 dans choisirPas : toute la carte Monde)
export const NIVEAUX = [{ pas: 4, leger: false, max: 1500 }, { pas: 4, leger: true, max: 12000 }, { pas: 8, leger: true, max: 12000 }, { pas: 16, leger: true, max: 12000 },
  { pas: 32, leger: true, max: 12000, sobre: true }];
const MARGE = 1.5;            // la fenêtre couvre l'écran × MARGE : on peut glisser un peu sans rebâtir
// terrains du jeu (map.js, T) → terrains du moteur : 0 mer, 1 haut-fond, 2 lac, 3 sable, 4 plaine, 5 colline, 6 montagne
const T = { OCEAN: 0, EAU: 1, PLAINE: 2, FORET: 3, LANDE: 4, MARAIS: 5, COLLINES: 6, MONTAGNE: 7, HAUTE: 8, DUNES: 9, VIGNE: 10 };
const VERS = [0, 2, 4, 4, 4, 4, 5, 6, 6, 3, 4];
// rivières montrées selon la taille des hexagones (rang 1 : les fleuves)
const RANG_MAX = { 4: 3, 8: 3, 16: 2 };
// bras d'eau étroits (brasDEau) en hexagones de mer jusqu'aux hexagones de 4 cases, là où l'eau couvre au moins PART_MER de
// l'hexagone ; ailleurs et plus loin en ruban de mer (des hexagones de mer de 8 cases mangeraient les presqu'îles qui les
// bordent, le Médoc ; un chenal d'une ou deux cases en hexagones de 4 serait une étendue d'eau)
const PAS_MER = 4, PART_MER = 0.4;
// les bras d'eau courts (moins de deux hexagones, au moins COURT_MIN hexagones de profondeur : rias, petits golfes,
// lagunes) en ruban d'eau jusqu'aux hexagones de 8 cases ; plus loin, il y en aurait sur toute côte découpée
const PAS_COURTS = 8, COURT_MIN = 0.75;

// l'hexagone (indice ligne × colonnes + colonne) sous un point du jeu, ou −1 hors de la grille
export function indexEn(g, x, y) {
  const px = x / g.f, pz = y / g.f, q = (SQ3 / 3 * px - pz / 3) / g.R, r = (2 / 3 * pz) / g.R, s = -q - r;
  let rq = Math.round(q), rr = Math.round(r); const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
  const col = rq + (rr - (rr & 1)) / 2;
  return col < 0 || rr < 0 || col >= g.cols || rr >= g.rows ? -1 : rr * g.cols + col;
}

// Un niveau de détail : toute la carte du jeu en hexagones de `pas` km, au vocabulaire du moteur.
// mp : { W, H, terrain, playable, m: { rivers } } (la carte de map.js)
export class Niveau {
  constructor(mp, pas, leger = false) {
    const g = this.g = new Grille(mp.W, mp.H, pas), n = g.liste.length, W = mp.W, H = mp.H;
    this.pas = pas; this.leger = leger; this.u = pas / SQ3;   // u : km par unité du moteur (rayon d'un hexagone = 1)
    const cnt = new Uint16Array(n * 11), jeu = new Uint16Array(n), terre = new Uint16Array(n), hexDe = new Int32Array(W * H), etroit = new Uint16Array(n);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const h = hexDe[j * W + i] = indexEn(g, i + 0.5, j + 0.5); if (h < 0) continue;
      const c = j * W + i, k = mp.terrain[c];
      cnt[h * 11 + k]++;
      if (k > T.EAU) { terre[h]++; jeu[h] += mp.playable[c] ? 1 : 0; }
    }
    // (les cases de chenal, comptées seulement dans les hexagones où l'eau est la plus présente sans couvrir la moitié)
    if (pas <= PAS_COURTS) {
      const doute = new Uint8Array(n);
      for (let h = 0; h < n; h++) {
        const eau = cnt[h * 11 + T.OCEAN] + cnt[h * 11 + T.EAU];
        doute[h] = eau > 0 && eau < terre[h] && cnt.subarray(h * 11 + 2, h * 11 + 11).every(v => v <= Math.max(cnt[h * 11], cnt[h * 11 + 1])) ? 1 : 0;
      }
      for (let c = 0; c < W * H; c++) { const h = hexDe[c]; if (h >= 0 && doute[h] && mp.terrain[c] <= T.EAU && chenal(mp, c)) etroit[h]++; }
    }
    const ter = this.terrain = new Uint8Array(n), arbres = this.arbres = new Uint8Array(n), foret = this.foret = new Uint8Array(n);
    const fertile = this.fertile = new Uint8Array(n); this.jeu = new Uint8Array(n); this.riviere = new Uint8Array(n);
    for (let h = 0; h < n; h++) {
      let b = 0, bv = -1, tot = 0;
      for (let k = 0; k < 11; k++) { const v = cnt[h * 11 + k]; tot += v; if (v > bv) { bv = v; b = k; } }
      if (!tot) b = T.OCEAN;   // (hors de la carte : la mer)
      // un chenal (de la terre des deux côtés : la rivière Sainte-Claire, le Saint-Laurent sous Montréal, la Musi) qui ne
      // couvre pas la moitié d'un hexagone d'au plus PAS_COURTS cases : la terre la plus présente ; il y passe en ruban de mer
      // (brasDEau) au lieu d'une file d'hexagones d'eau. (Une côte, un lac plus large que le chenal : la plus présente.)
      const eau = cnt[h * 11 + T.OCEAN] + cnt[h * 11 + T.EAU];
      if (b <= T.EAU && 2 * eau < tot && 4 * etroit[h] >= 3 * eau) {
        bv = -1; for (let k = 2; k < 11; k++) if (cnt[h * 11 + k] > bv) { bv = cnt[h * 11 + k]; b = k; }
      }
      const t = g.liste[h], bois = tot ? (cnt[h * 11 + T.FORET] + cnt[h * 11 + T.LANDE] * 0.5) / tot : 0;
      ter[h] = VERS[b];
      this.jeu[h] = terre[h] > 0 && jeu[h] * 2 >= terre[h] ? 1 : 0;
      if (ter[h] < 3) continue;
      fertile[h] = b === T.PLAINE || b === T.VIGNE ? 1 : 0;
      foret[h] = b === T.FORET || bois > 0.6 ? 1 : 0;
      // arbres comptés par le moteur (0 à 6 par case) : la part des bois, et quelques arbres épars dans les prés
      arbres[h] = b === T.FORET ? 6 : b === T.LANDE ? 3 : Math.min(6, Math.round(bois * 6 + (bruit(t.col * 0.4, t.row * 0.4, 9) > 0.7 ? 1 : 0)));
      if (b === T.MARAIS) arbres[h] = Math.max(arbres[h], 1);
      if (leger) arbres[h] = foret[h];   // (de loin, un arbre par hexagone de forêt : ce sont eux qui coûtent)
    }
    // les bras d'eau plus étroits qu'un hexagone (estuaires, détroits, rias, chenaux) : la majorité les effacerait ; de près,
    // les hexagones de leur chaîne où l'eau est large (PART_MER) deviennent de la mer, sauf le port du fond, qui garde son
    // hexagone au bord de l'eau ; le reste (un chenal d'une ou deux cases : le Saint-Laurent sous Montréal, la rivière
    // Sainte-Claire, la Musi) est un ruban de mer (bras du moteur), comme les bras courts et, plus loin, tous les bras
    const bras = brasDEau(g, mp, hexDe, ter, pas);
    if (pas <= PAS_MER) {
      const places = new Set((mp.nodes || []).map(n => indexEn(g, n.x, n.y)));
      for (const ch of bras) {
        if (ch.court) continue;
        let fin = ch.length; while (fin && places.has(ch[fin - 1])) fin--;
        for (let k = 0; k < fin; k++) {
          const h = ch[k], tot = cnt.subarray(h * 11, h * 11 + 11).reduce((a, v) => a + v, 0);
          if (ter[h] >= 3 && (cnt[h * 11 + T.OCEAN] + cnt[h * 11 + T.EAU]) >= PART_MER * tot) { ter[h] = 0; fertile[h] = foret[h] = arbres[h] = 0; }
        }
      }
    }
    // la côte : la mer au bord des terres devient haut-fond (le sable sous l'eau translucide)
    for (let h = 0; h < n; h++) if (ter[h] === 0 && g.voisins(g.liste[h]).some(v => ter[v.i] >= 3)) ter[h] = 1;
    // les rivières : chaînes d'hexagones voisins, d'amont en aval ; les vallées qu'elles traversent sont mises à plat
    this.rivieres = []; this.bras = [];
    const rmax = RANG_MAX[pas] ?? 1;
    // (les bras d'eau en ruban de mer, du fond vers l'eau : les longs (ce qui reste de terre dans leur chaîne), les courts à
    // tous les niveaux qui en ont, sauf là où passe déjà une rivière ; leurs montagnes mises à plat, comme une vallée)
    const ruban = ch => {
      ch.reverse();
      if (!ch.some(h => ter[h] >= 3)) return;
      for (const h of ch) if (ter[h] >= 3) { this.riviere[h] = 1; fertile[h] = 0; if (ter[h] === 6) ter[h] = 5; }
      if (ch.length > 1) this.bras.push(ch);
    };
    for (const ch of bras) if (!ch.court) ruban(ch);
    // (une rivière qui suit un bras long, le Saint-Laurent sous Montréal : son ruban s'arrête au premier hexagone du bras, où
    // le ruban de mer prend le relais)
    // (tous les hexagones du bras, ceux d'eau compris : une rivière qui longe le lac Saint-Pierre n'y repasse pas en dessous)
    const enBras = new Set(this.bras.flat());
    for (const rv of mp.m.rivers || []) {
      if (rv.rank > rmax) continue;
      const ch = chaine(g, rv.pts, pas);
      for (const h of ch) if (ter[h] >= 3) { this.riviere[h] = 1; fertile[h] = 0; if (ter[h] === 6) ter[h] = rv.rank < 3 ? 4 : 5; }
      let cur = [];
      // (dans le bras : un de ses hexagones, ou un détour d'un hexagone hors de lui entre deux des siens)
      const dans = j => enBras.has(ch[j]) || j > 0 && j < ch.length - 1 && enBras.has(ch[j - 1]) && enBras.has(ch[j + 1]);
      ch.forEach((h, k) => {
        if (!dans(k) || !dans(k - 1) && k > 0 || !dans(k + 1) && k < ch.length - 1) cur.push(h);
        else { if (cur.length > 1) this.rivieres.push(cur); cur = []; }
      });
      if (cur.length > 1) this.rivieres.push(cur);
    }
    for (const ch of bras) if (ch.court && !ch.some(h => this.riviere[h])) ruban(ch);
    // les rades et lagunes plus petites qu'une case (PETITES_EAUX : la grille du jeu ne les a pas) : un ruban d'eau de mer du
    // fond jusqu'au premier hexagone d'eau, comme un bras court, là où leur tracé passe sur la terre
    if (pas <= PAS_COURTS) for (const [, ...ll] of PETITES_EAUX) {
      const pts = ll.map(([lon, lat]) => versCase(mp.m || {}, lon, lat));
      if (pts.some(p => !p)) continue;
      // (du premier hexagone de terre du tracé au premier hexagone d'eau qui suit : une lagune le long de la côte commence en mer)
      const ch = chaine(g, pts, pas), a = ch.findIndex(h => ter[h] >= 3), k = a < 0 ? -1 : ch.findIndex((h, i) => i > a && ter[h] < 3);
      if (k < 0 || ch.slice(a, k).some(h => this.riviere[h])) continue;   // (rien sur la terre, pas de débouché, ou déjà un autre ruban)
      ruban(ch.slice(a, k + 1).reverse());
    }
    // les lacs étroits (Finlande, Canada) dont aucun hexagone n'est d'eau : la majorité les effacerait ; jusqu'aux hexagones
    // de PAS_COURTS cases, un ruban d'eau fermé aux deux bouts, à leur largeur (bras du moteur, { cases, largeur }) ; les lacs
    // ramassés, plus petits qu'un hexagone, une mare (mares du moteur : { h, taille, dx, dz })
    this.mares = [];
    this.lacs = pas <= PAS_COURTS ? lacsEtroits(g, mp, hexDe, ter, pas, this.mares) : [];
    for (const l of this.lacs) for (const h of l.cases) { this.riviere[h] = 1; fertile[h] = 0; if (ter[h] === 6) ter[h] = 5; }
    for (const { h } of this.mares) { fertile[h] = 0; if (ter[h] === 6) ter[h] = 5; }   // (ni champs ni massif sur la mare)
  }
  estEau(h) { return this.terrain[h] < 3; }
}

// la case d'eau c est-elle dans un chenal : de la terre des deux côtés, à deux cases au plus (pas le bord d'une côte droite) ?
function chenal({ W, H, terrain }, c) {
  const i = c % W, j = (c - i) / W, terreEn = (x, y) => x >= 0 && y >= 0 && x < W && y < H && terrain[y * W + x] > T.EAU;
  return [[1, 0], [0, 1], [1, 1], [1, -1]].some(([a, b]) => (terreEn(i + a, j + b) || terreEn(i + 2 * a, j + 2 * b)) && (terreEn(i - a, j - b) || terreEn(i - 2 * a, j - 2 * b)));
}

// Les bras d'eau que la majorité efface : des chaînes d'hexagones voisins, chacune de l'eau des hexagones vers le fond.
// Les cases d'eau (mer, lac) d'un hexagone de terre sont parcourues depuis celles d'un hexagone d'eau (4 voisins) : un
// bras qui s'enfonce d'au moins deux hexagones (2 × `pas` cases), ou qui relie deux eaux d'au moins 3 hexagones que les
// hexagones sépareraient (un détroit), donne une chaîne ; le bras le plus profond d'abord, les suivants jusqu'à la chaîne
// qu'ils rejoignent. (Moins profond, un rivage découpé ; une eau plus petite, une flaque : de loin, ce serait partout.)
// Jusqu'aux hexagones de PAS_COURTS cases, les bras plus courts (d'au moins COURT_MIN hexagones) donnent aussi une chaîne,
// marquée `court` (un ruban d'eau, qui ne mange pas de terre), quand son fond est un chenal (de la terre des deux côtés)
// loin des autres chaînes : sur une côte découpée (fjords, rias, îles), seul le plus profond de chaque groupe d'hexagones
// voisins (pas deux fonds voisins, ni un fond contre une autre chaîne), et sans prendre un hexagone d'une autre chaîne.
function brasDEau(g, mp, hexDe, ter, pas) {
  const { W, H, terrain } = mp, N = W * H, n = g.liste.length;
  // (les cases d'eau d'un hexagone de terre, et celles d'une eau de moins de 3 hexagones, une flaque au fil d'un chenal : Trois-Rivières)
  const eau = c => terrain[c] <= T.EAU && hexDe[c] >= 0, perdue = c => eau(c) && (ter[hexDe[c]] >= 3 || taille[comp[hexDe[c]]] < 3);
  const comp = new Int32Array(n).fill(-1), taille = [];   // les eaux des hexagones : composantes des hexagones d'eau
  for (let h0 = 0; h0 < n; h0++) {
    if (comp[h0] >= 0 || ter[h0] >= 3) continue;
    const file = [h0]; comp[h0] = taille.length;
    for (let q = 0; q < file.length; q++) for (const v of g.voisins(g.liste[file[q]])) if (comp[v.i] < 0 && ter[v.i] < 3) { comp[v.i] = taille.length; file.push(v.i); }
    taille.push(file.length);
  }
  const v4 = (c, f) => { const i = c % W; if (i > 0) f(c - 1); if (i < W - 1) f(c + 1); if (c >= W) f(c - W); if (c < N - W) f(c + W); };
  const dist = new Map(), par = new Map(), qui = new Map(), file = [], ponts = new Map();
  for (let c = 0; c < N; c++) if (perdue(c)) v4(c, v => { if (eau(v) && !perdue(v) && !dist.has(v)) { dist.set(v, 0); qui.set(v, comp[hexDe[v]]); file.push(v); } });
  for (let q = 0; q < file.length; q++) {
    const u = file[q];
    v4(u, v => {
      if (!perdue(v)) return;
      if (!dist.has(v)) { dist.set(v, dist.get(u) + 1); par.set(v, u); qui.set(v, qui.get(u)); file.push(v); }
      else if (qui.get(v) !== qui.get(u) && taille[qui.get(u)] >= 3 && taille[qui.get(v)] >= 3) { const k = Math.min(qui.get(u), qui.get(v)) + '|' + Math.max(qui.get(u), qui.get(v)); if (!ponts.has(k)) ponts.set(k, [u, v]); }
    });
  }
  // les hexagones du fond c jusqu'à l'eau (ou jusqu'à un hexagone de `pris`), rendus de l'eau vers le fond
  const remonter = (c, pris) => {
    const ch = [];
    for (let m = c; m !== undefined; m = par.get(m)) { const h = hexDe[m]; if (h !== ch[ch.length - 1]) ch.push(h); if (pris?.has(h)) break; }
    return ch.reverse();
  };
  const out = [], pris = new Set(), proches = new Set();   // les hexagones de terre des chaînes ; eux et leurs voisins
  const garder = (ch, court) => {
    ch = simple(ch);
    for (const h of ch) if (ter[h] >= 3) { pris.add(h); proches.add(h); for (const v of g.voisins(g.liste[h])) proches.add(v.i); }
    ch.court = court; out.push(ch);
  };
  for (const [u, v] of ponts.values()) garder([...remonter(u), ...remonter(v).reverse()].filter((h, k, ch) => h !== ch[k - 1]), false);
  // (un fond court entre deux terres, à deux cases au plus de part et d'autre : un chenal, pas le bord d'une côte droite)
  const etroit = c => chenal(mp, c);
  const dmin = pas <= PAS_COURTS ? Math.ceil(COURT_MIN * pas) : 2 * pas;
  const fonds = [...dist].filter(([c, d]) => (d >= 2 * pas || d >= dmin && etroit(c)) && perdue(c) && ![c - 1, c + 1, c - W, c + W].some(v => (dist.get(v) ?? -1) > d)).sort((a, b) => b[1] - a[1]);
  for (const [c, d] of fonds) {
    const court = d < 2 * pas;
    if ((court ? proches : pris).has(hexDe[c])) continue;
    const ch = court ? remonter(c) : remonter(c, pris);
    if (!court || !ch.some(h => pris.has(h))) garder(ch, court);
  }
  return out;
}

// Les lacs (cases T.EAU) dont toutes les cases tombent dans des hexagones de terre : [{ cases, largeur }], chaque chaîne
// d'hexagones voisins le long du lac, d'un bout à l'autre (son plus long tracé de case en case), puis ses bras d'au moins
// autant de cases, chacun depuis l'hexagone du lac où il se branche. largeur : le facteur de la largeur du ruban de bras du
// moteur (0,1 de demi-largeur au fond d'un bras fermé), d'après la largeur moyenne du lac. Un lac de moins de COURT_MIN
// hexagones de long, ou qui tient dans un hexagone, n'a pas de chaîne : c'est une mare, ajoutée à `mares` ({ h : l'hexagone de
// la case du lac la plus proche de son centre, taille : le rayon d'un disque de même surface, dx, dz : le décalage de son
// centre, en unités du moteur (rayon d'un hexagone = 1) }).
const LAC_DEMI = 0.1, LAC_MAX = 4;
export function lacsEtroits(g, { W, H, terrain }, hexDe, ter, pas, mares = []) {
  const N = W * H, comp = new Map(), out = [], lmin = Math.ceil(COURT_MIN * pas);   // (des Map : peu de cases de lac, une carte de millions de cases)
  const v4 = (c, f) => { const i = c % W; if (i > 0) f(c - 1); if (i < W - 1) f(c + 1); if (c >= W) f(c - W); if (c < N - W) f(c + W); };
  const lac = c => terrain[c] === T.EAU && hexDe[c] >= 0;
  // (en largeur depuis une case, dans `dans` : distances et précédents ; rend la plus lointaine)
  let dist = new Map(), prev = new Map();
  const parcourir = (c0, dans) => {
    dist = new Map([[c0, 0]]); prev = new Map([[c0, -1]]);
    const file = [c0];
    for (let q = 0; q < file.length; q++) v4(file[q], v => { if (!dist.has(v) && dans(v)) { dist.set(v, dist.get(file[q]) + 1); prev.set(v, file[q]); file.push(v); } });
    return file[file.length - 1];
  };
  const chaineDe = b => { const ch = []; for (let c = b; c >= 0; c = prev.get(c)) if (hexDe[c] !== ch[ch.length - 1]) ch.push(hexDe[c]); return ch; };
  for (let c0 = 0; c0 < N; c0++) {
    if (comp.has(c0) || !lac(c0)) continue;
    const cases = [c0]; comp.set(c0, c0);
    for (let q = 0; q < cases.length; q++) v4(cases[q], v => { if (!comp.has(v) && lac(v)) { comp.set(v, c0); cases.push(v); } });
    if (cases.some(c => ter[hexDe[c]] < 3)) continue;   // (un lac qui a déjà ses hexagones d'eau)
    const mare = () => {
      const u = pas / SQ3, cx = cases.reduce((s, c) => s + c % W, 0) / cases.length + 0.5, cy = cases.reduce((s, c) => s + Math.floor(c / W), 0) / cases.length + 0.5;
      const pres = cases.reduce((m, c) => Math.hypot(c % W + 0.5 - cx, Math.floor(c / W) + 0.5 - cy) < Math.hypot(m % W + 0.5 - cx, Math.floor(m / W) + 0.5 - cy) ? c : m), h = hexDe[pres], t = g.liste[h];
      mares.push({ h, taille: Math.sqrt(cases.length / Math.PI) / u, dx: (cx - t.gx) / u, dz: (cy - t.gy) / u });
    };
    if (cases.length < lmin) { mare(); continue; }
    const dans = v => comp.get(v) === c0, a = parcourir(c0, dans), b = parcourir(a, dans), long = dist.get(b) + 1;
    if (long < lmin) { mare(); continue; }
    const largeur = clampL(cases.length / long * SQ3 / pas / 2 / LAC_DEMI);
    const tronc = simple(chaineDe(b)), pris = new Set(tronc);
    if (tronc.length < 2) { mare(); continue; }   // (long, mais dans un seul hexagone)
    out.push({ cases: tronc, largeur });
    // (les bras : les cases hors des hexagones du tronc, par morceaux d'un seul tenant, depuis la case qui touche le tronc)
    const reste = cases.filter(c => !pris.has(hexDe[c])), vu = new Set();
    for (const c of reste) {
      if (vu.has(c)) continue;
      let pied = -1, attache = -1;
      const morceau = [c]; vu.add(c);
      for (let q = 0; q < morceau.length; q++) v4(morceau[q], v => {
        if (!dans(v)) return;
        if (pris.has(hexDe[v])) { if (pied < 0) { pied = morceau[q]; attache = hexDe[v]; } return; }
        if (!vu.has(v)) { vu.add(v); morceau.push(v); }
      });
      if (pied < 0) continue;
      const ici = new Set(morceau), bout = parcourir(pied, v => ici.has(v));
      if (dist.get(bout) + 1 < lmin) continue;
      const ch = simple(chaineDe(bout));
      if (ch[ch.length - 1] !== attache) ch.push(attache);
      if (ch.length > 1) out.push({ cases: ch, largeur });
    }
  }
  return out;
}
const clampL = v => Math.max(1, Math.min(LAC_MAX, v));

// Les rades et lagunes plus petites qu'une case de 5 km (la grille des théâtres les efface) : [nom, [lon, lat]…], du fond vers
// la mer (les derniers points en mer). Tracés à la main, à quelques kilomètres près.
export const PETITES_EAUX = [
  ['Lagune de Venise', [12.45, 45.55], [12.33, 45.44], [12.28, 45.31], [12.31, 45.23], [12.45, 45.21]],
  ['Rade de Brest', [-4.22, 48.31], [-4.42, 48.33], [-4.58, 48.345], [-4.76, 48.33]],
  ['Rade de Lorient', [-3.33, 47.77], [-3.36, 47.72], [-3.41, 47.67]],
  ['Golfe du Morbihan', [-2.70, 47.62], [-2.85, 47.58], [-2.92, 47.55], [-3.0, 47.49]],
];
// la case [x, y] du jeu d'un point [lon, lat] (projection de geo.rs : celle de la carte, ou sur la carte Monde celle du
// théâtre qui le contient), null hors de la carte
export function versCase(m, lon, lat) {
  const t = (m.theatres || []).find(t => lon >= t.lon0 && (lon - t.lon0) * t.KX < t.cadre[2] && lat <= t.lat1 && (t.lat1 - lat) * m.KY < t.cadre[3]);
  const x = t ? t.cadre[0] + (lon - t.lon0) * t.KX : (lon - m.lon0) * m.KX, y = t ? t.cadre[1] + (t.lat1 - lat) * m.KY : (m.lat1 - lat) * m.KY;
  return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x < m.W && y < m.H ? [x, y] : null;
}

// une chaîne d'hexagones sans retour en arrière : un tracé de case en case qui longe le bord de deux hexagones les alterne
// (A B A B), et le ruban du moteur repassait sur lui-même (de près, des traits clairs dans le ruban du Saint-Laurent) ; chaque
// boucle est coupée là où elle se referme
export function simple(ch) {
  const out = [], ou = new Map();
  for (const h of ch) {
    const i = ou.get(h);
    if (i != null) { for (const k of out.splice(i + 1)) ou.delete(k); continue; }
    ou.set(h, out.length); out.push(h);
  }
  return out;
}

// les hexagones voisins, d'un bout à l'autre, sous une ligne de points du jeu (rivière)
function chaine(g, pts, pas) {
  const ch = [];
  for (let a = 0; a < pts.length - 1; a++) {
    const [ax, ay] = pts[a], [bx, by] = pts[a + 1], nb = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (pas / 4)));
    for (let s = a ? 1 : 0; s <= nb; s++) {
      const h = indexEn(g, ax + (bx - ax) * s / nb, ay + (by - ay) * s / nb);
      if (h >= 0 && h !== ch[ch.length - 1]) ch.push(h);
    }
  }
  return simple(ch);
}

// Les routes de la carte (mp.edges, sans les voies d'eau) en paires d'hexagones voisins [a, b, niveau] pour le moteur
// (graphismes/rendu/routes.js : 1 chemin de terre, 3 route royale bordée d'arbres), chacune une seule fois (les troncs
// communs de geo.rs ne se tracent pas deux fois). Jamais sur l'eau ; chaque route part de l'hexagone où sa place est
// bâtie (places : id → { hex }, Plateau.placer), même quand la place a dû quitter l'eau. Rend aussi `sansPont` : les
// hexagones de rivière où passe une route sans pont du serveur (e.bx, e.ponts) ; routes.js poserait un pont sur toute
// case de rivière où passe une route : ce sont les gués, les rivières que la route longe, les bacs, et les places (ville).
export function routesDe(N, edges, places = new Map(), ville = new Set()) {
  const g = N.g, n = g.liste.length, paires = new Map(), pontes = new Set(), bacs = new Set();
  const vois = h => {   // (les voisins par le calcul : Grille.voisins passe par des clés en texte, trop lent ici)
    const t = g.liste[h], o = [];
    for (const [a, b] of DIRS) { const r = t.r + b, c = t.q + a + (r - (r & 1)) / 2; if (r >= 0 && r < g.rows && c >= 0 && c < g.cols) o.push(r * g.cols + c); }
    return o;
  };
  const lier = (a, b, niv) => { const k = Math.min(a, b) * n + Math.max(a, b); paires.set(k, Math.max(paires.get(k) || 0, niv)); };
  for (const e of edges) {
    if (e.kind === 'water' || e.pts.length < 2) continue;
    // (le pont du serveur, sur l'hexagone de rivière où il tombe, ou sur ceux d'à côté s'il tombe juste hors du ruban)
    for (const [x, y] of [...(e.bx != null ? [[e.bx, e.by]] : []), ...(e.ponts || [])]) {
      const h = indexEn(g, x, y);
      if (h >= 0) for (const k of N.riviere[h] ? [h] : vois(h).filter(v => N.riviere[v])) pontes.add(k);
    }
    const niv = e.royal ? 3 : 1, ch = [], pousser = h => { if (h >= 0 && !N.estEau(h) && h !== ch[ch.length - 1]) ch.push(h); };
    pousser(places.get(e.a)?.hex[0] ?? -1);
    for (let a = 0; a < e.pts.length - 1; a++) {
      const [ax, ay] = e.pts[a], [bx, by] = e.pts[a + 1], nb = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (N.pas / 4)));
      for (let s = a ? 1 : 0; s <= nb; s++) pousser(indexEn(g, ax + (bx - ax) * s / nb, ay + (by - ay) * s / nb));
    }
    pousser(places.get(e.b)?.hex[0] ?? -1);
    for (let k = 1; k < ch.length; k++) {
      const a = ch[k - 1], b = ch[k], va = vois(a);
      if (e.ferry) for (const h of [a, b]) bacs.add(h);
      if (va.includes(b)) { lier(a, b, niv); continue; }
      // (le tracé passe par un coin, ou saute l'eau : par un voisin commun à terre, sinon la route s'interrompt)
      const c = va.find(v => !N.estEau(v) && vois(v).includes(b));
      if (c != null) { lier(a, c, niv); lier(c, b, niv); }
    }
  }
  // pas de route qui finit dans le vide (coupée par la mer, ou vers une place que la vue de loin ne bâtit pas) : on
  // retire les bouts, d'hexagone en hexagone, jusqu'à une place ou un carrefour
  const de = new Map(), coeurs = new Set([...places.values()].map(p => p.hex[0])), bouts = [];
  for (const [k] of paires) for (const h of [Math.floor(k / n), k % n]) { if (!de.has(h)) de.set(h, new Set()); de.get(h).add(k); }
  for (const [h, ks] of de) if (ks.size === 1 && !coeurs.has(h)) bouts.push(h);
  while (bouts.length) {
    const h = bouts.pop(), [k] = de.get(h);
    if (k == null) continue;
    const v = Math.floor(k / n) === h ? k % n : Math.floor(k / n);
    paires.delete(k); de.get(h).delete(k); de.get(v).delete(k);
    if (de.get(v).size === 1 && !coeurs.has(v)) bouts.push(v);
  }
  const sansPont = new Set();
  for (const [k] of paires) for (const h of [Math.floor(k / n), k % n]) if (N.riviere[h] && (!pontes.has(h) || bacs.has(h) || ville.has(h))) sansPont.add(h);
  return { paires: [...paires].map(([k, niv]) => [Math.floor(k / n), k % n, niv]), sansPont };
}

// Le niveau de détail pour un écran de vw × vh px à z px par case (vue aplatie de k sur la verticale) sur une carte de
// W × H cases : le plus fin dont la fenêtre tient dans son maximum de cases. Rend { niv, pas, leger, l, h } (rang dans
// NIVEAUX, colonnes et lignes de la fenêtre). part : la part du maximum de cases permise (qualité automatique, hex/qualite.js :
// moins de cases, des hexagones plus grands plus tôt).
export function choisirPas(vw, vh, z, k, W = Infinity, H = Infinity, part = 1) {
  const fin = part < 1 ? NIVEAUX.length - 1 : NIVEAUX.findLastIndex(n => !n.sobre);
  for (let niv = 0; niv <= fin; niv++) {
    const { pas, leger, max } = NIVEAUX[niv], d = dims(pas, vw, vh, z, k);
    d.l = Math.min(d.l, Math.floor(W / pas) + 1); d.h = Math.min(d.h, Math.floor(H / (1.5 * pas / SQ3)) + 1);
    if (d.l * d.h <= max * part || niv === fin) return { niv, pas, leger, ...d };
  }
}
function dims(pas, vw, vh, z, k) {
  const u = pas / SQ3;
  return { l: Math.max(12, Math.ceil(MARGE * vw / z / pas) + 2), h: Math.max(12, Math.ceil(MARGE * vh / (z * k) / (1.5 * u)) + 2) };
}

// La fenêtre de l colonnes × h lignes centrée sur (cx, cy) km, dans la grille du niveau N : première colonne c0, première
// ligne r0 (paire : le décalage des lignes impaires reste celui de la grille entière), et son emprise en km.
export function cadrer(N, cx, cy, l, h) {
  const g = N.g, u = N.u;
  l = Math.min(l, g.cols); h = Math.min(h, g.rows);
  const c0 = Math.max(0, Math.min(g.cols - l, Math.round(cx / N.pas - l / 2)));
  let r0 = Math.max(0, Math.min(g.rows - h, Math.round(cy / (1.5 * u) - h / 2)));
  r0 -= r0 & 1;
  return { pas: N.pas, u, c0, r0, l, h, ox: SQ3 * c0, oz: 1.5 * r0,
    x0: N.pas * (c0 - 0.5), x1: N.pas * (c0 + l), y0: 1.5 * u * r0 - u, y1: 1.5 * u * (r0 + h - 1) + u,
    bordX0: c0 === 0, bordX1: c0 + l >= g.cols, bordY0: r0 === 0, bordY1: r0 + h >= g.rows };
}
// la fenêtre f couvre-t-elle la vue (x0, x1, y0, y1 km) ? (aux bords de la carte, ce qui dépasse ne compte pas)
export function couvre(f, x0, x1, y0, y1) {
  return (f.bordX0 || x0 >= f.x0) && (f.bordX1 || x1 <= f.x1) && (f.bordY0 || y0 >= f.y0) && (f.bordY1 || y1 <= f.y1);
}

// La carte du moteur pour la fenêtre f du niveau N (indices de la fenêtre : ligne × l + colonne). ville : les hexagones
// des places (on y bâtit : ni arbres, ni champs) ; sansPont : les hexagones de rivière où le moteur ne doit pas poser de
// pont (routesDe). gl(i) : l'hexagone de la grille entière sous la case i de la fenêtre.
export function fenetre(N, f, ville = new Set(), sansPont = new Set()) {
  const { c0, r0, l, h } = f, n = l * h, G = N.g.cols;
  const gl = i => (r0 + ((i / l) | 0)) * G + c0 + (i % l);
  const C = { l, h, version: 1, terrain: new Array(n), riviere: new Array(n), fertile: new Array(n), poissons: new Array(n).fill(0),
    gisement: new Array(n).fill(null), arbres: new Array(n), foret: new Array(n), rivieres: [], bras: [], gl };
  for (let i = 0; i < n; i++) {
    const k = gl(i), v = ville.has(k);
    C.terrain[i] = v && N.terrain[k] >= 3 ? 4 : N.terrain[k];
    C.riviere[i] = sansPont.has(k) ? 0 : N.riviere[k]; C.fertile[i] = v ? 0 : N.fertile[k];
    C.arbres[i] = v ? 0 : N.arbres[k]; C.foret[i] = v ? 0 : N.foret[k];
  }
  // les rivières et les bras de mer coupés au bord de la fenêtre
  const loc = k => { const c = k % G - c0, r = ((k / G) | 0) - r0; return c >= 0 && r >= 0 && c < l && r < h ? r * l + c : -1; };
  // (les lacs étroits : des bras du moteur fermés, à leur largeur)
  for (const [de, vers] of [[N.rivieres, C.rivieres], [N.bras, C.bras], [N.lacs || [], C.bras]]) for (const ch of de) {
    let cur = [];
    const pousser = () => { if (cur.length > 1) vers.push(ch.largeur ? { cases: cur, largeur: ch.largeur } : cur); cur = []; };
    for (const k of ch.cases || ch) { const i = loc(k); if (i >= 0) cur.push(i); else pousser(); }
    pousser();
  }
  // (les mares : { case, taille, dx, dz } du moteur)
  C.mares = (N.mares || []).map(m => ({ case: loc(m.h), taille: m.taille, dx: m.dx, dz: m.dz })).filter(m => m.case >= 0);
  return C;
}
