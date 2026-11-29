// Banc du rendu en plateau d'hexagones (web/js/hex, SPEC-HEX.md ; dessiné par le moteur web_engine) : node --test tests/
//
// POURQUOI CE BANC EXISTE. Le plateau 3D et les calques 2D (vie, armées, interface) doivent tomber au même endroit : la
// grille doit retrouver l'hexagone sous un point, et la projection inclinée (K) doit faire l'aller-retour exact entre
// l'écran et le terrain, sinon un toucher choisirait le mauvais régiment ou la mauvaise ville sans que rien ne plante.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grille, K, versEcran, versJeu } from '../web/js/hex/grille.js';
import { Niveau, NIVEAUX, choisirPas, cadrer, couvre, fenetre, indexEn, simple, versCase } from '../web/js/hex/carte-moteur.js';
import { PALIERS, Regulateur } from '../web/js/hex/qualite.js';
import { palierDeAn, armesTroupe, tenuesTroupe, TENUES } from '../web/js/hex/armees.js';

test('la grille retrouve l’hexagone sous chaque point', () => {
  const g = new Grille(272, 337, 4);
  for (let k = 0; k < 2000; k++) {
    const x = (k * 37.3) % 270 + 1, y = (k * 53.1) % 330 + 1, t = g.en(x, y);
    if (!t) continue;
    // le point est dans l'hexagone trouvé : au plus le rayon du centre, et plus près de lui que de tout voisin
    assert.ok(Math.hypot(t.gx - x, t.gy - y) <= g.RK + 1e-9);
    for (const v of g.voisins(t)) assert.ok(Math.hypot(t.gx - x, t.gy - y) <= Math.hypot(v.gx - x, v.gy - y) + 1e-9);
  }
  assert.equal(g.voisins(g.get(5, 5)).length, 6);
});

test('vue inclinée : aller-retour exact écran ↔ terrain', () => {
  const cam = { x: 120, y: 80, z: 7 };
  for (const [x, y] of [[0, 0], [120, 80], [200.5, 13.25]]) {
    const [sx, sy] = versEcran(cam, 1200, 800, x, y), [x2, y2] = versJeu(cam, 1200, 800, sx, sy);
    assert.ok(Math.abs(x2 - x) < 1e-9 && Math.abs(y2 - y) < 1e-9);
  }
  // le centre de la caméra est au centre de l'écran ; le sol est aplati de K sur la verticale
  assert.deepEqual(versEcran(cam, 1200, 800, 120, 80), [600, 400]);
  assert.ok(Math.abs(versEcran(cam, 1200, 800, 120, 90)[1] - (400 + 10 * 7 * K)) < 1e-9);
});

// La carte du moteur (carte-moteur.js) : le moteur web_engine bâtit toute sa carte d'un coup, sa grille décale les lignes
// impaires. Une fenêtre qui commencerait sur une ligne impaire décalerait tout le plateau d'un demi-hexagone sous les
// calques 2D, et une fenêtre trop grande gèlerait la page plusieurs secondes : rien ne planterait.
test('carte du moteur : indice d’hexagone, fenêtre alignée, taille bornée', () => {
  const g = new Grille(272, 337, 4);
  for (let k = 0; k < 500; k++) { const x = (k * 37.3) % 270 + 1, y = (k * 53.1) % 330 + 1, t = g.en(x, y); assert.equal(indexEn(g, x, y), t ? t.row * g.cols + t.col : -1); }
  // une carte de 60 × 50 km : mer à l'ouest, plaine à l'est, une forêt, une rivière d'ouest en est
  const W = 60, H = 50, terrain = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) terrain[j * W + i] = i < 15 ? 0 : i > 40 && j < 20 ? 3 : 2;
  const mp = { W, H, terrain, playable: new Uint8Array(W * H).fill(1), m: { rivers: [{ rank: 1, pts: [[20, 30], [58, 30]] }] } };
  const N = new Niveau(mp, 4);
  assert.equal(N.terrain[indexEn(N.g, 5, 25)], 0);          // la mer au large
  assert.equal(N.terrain[indexEn(N.g, 15, 25)] <= 1, true); // la côte (haut-fond) ou la mer
  assert.equal(N.foret[indexEn(N.g, 50, 8)], 1);
  assert.equal(N.riviere[indexEn(N.g, 40, 30)], 1);
  // un chenal d'une case de large (y = 10, de la mer à x = 38) : effacé par la majorité, gardé par brasDEau en ruban de mer
  // (bras), de près comme de loin, sans hexagone de mer en plus ; plus large (trois cases), de près, en hexagones de mer, le
  // port du fond gardant son hexagone
  const estu = { ...mp, terrain: terrain.map((t, c) => c % W < 38 && ((c / W) | 0) === 10 ? 0 : t) };
  for (const pas of [4, 8]) {
    const E = new Niveau(estu, pas), h = indexEn(E.g, 30, 10), ch = E.bras.find(ch => ch.includes(h));
    assert.ok(!E.estEau(h) && E.riviere[h] === 1 && ch && E.estEau(ch[ch.length - 1]) && !E.rivieres.some(ch => ch.includes(h)), `chenal à ${pas} cases`);
    assert.equal(E.terrain.filter(t => t < 3).length, new Niveau(mp, pas).terrain.filter(t => t < 3).length);
  }
  // (dans une terre de quatre sortes, l'eau du chenal est la plus présente de ses hexagones : il reste un ruban)
  const mele = { ...estu, terrain: estu.terrain.map((t, c) => t && c % W >= 15 ? 2 + (c % W + ((c / W) | 0)) % 4 : t) };
  for (const pas of [4, 8]) { const E = new Niveau(mele, pas), h = indexEn(E.g, 30, 10); assert.ok(!E.estEau(h) && E.bras.some(ch => ch.includes(h)), `chenal mêlé à ${pas} cases`); }
  const large = { ...mp, terrain: terrain.map((t, c) => c % W < 38 && Math.abs(((c / W) | 0) - 10) <= 1 ? 0 : t) };
  const E4 = new Niveau(large, 4);
  assert.ok(E4.estEau(indexEn(E4.g, 30, 10)) && E4.estEau(indexEn(E4.g, 36, 10)));
  large.nodes = [{ x: 37, y: 10 }];
  const P4 = new Niveau(large, 4);
  assert.ok(!P4.estEau(indexEn(P4.g, 37, 10)) && P4.estEau(indexEn(P4.g, 30, 10)));
  // une côte à peine découpée (une case d'eau dans un hexagone de terre) ne bouge pas
  assert.equal(new Niveau({ ...mp, terrain: terrain.map((t, c) => c === 10 * W + 15 ? 0 : t) }, 4).terrain[indexEn(N.g, 15.5, 10.5)], N.terrain[indexEn(N.g, 15.5, 10.5)]);
  // un golfe court (y = 40, 6 cases depuis la mer : le golfe d'Izmit) : un ruban d'eau du fond jusqu'à un hexagone d'eau,
  // de près et à 8 cases, sans qu'aucun hexagone de terre ne devienne de la mer ; rien à 16 cases
  const golfe = { ...mp, terrain: terrain.map((t, c) => c % W < 21 && ((c / W) | 0) === 40 ? 0 : t) };
  for (const pas of [4, 8]) {
    const G = new Niveau(golfe, pas), h = indexEn(G.g, 19.5, 40.5), ch = G.bras.find(ch => ch.includes(h));
    assert.ok(!G.estEau(h) && G.riviere[h] === 1 && ch && G.estEau(ch[ch.length - 1]), `golfe à ${pas} cases`);
    assert.equal(G.terrain.filter(t => t < 3).length, new Niveau(mp, pas).terrain.filter(t => t < 3).length);
  }
  assert.equal(new Niveau(golfe, 16).riviere[indexEn(new Niveau(golfe, 16).g, 19.5, 40.5)], 0);
  // une côte droite, quel que soit son angle, ne gagne aucun ruban
  for (let a = 0; a < 180; a += 15) for (const o of [0, 0.6, 1.7]) {
    const t = a * Math.PI / 180, dr = new Uint8Array(80 * 80).map((_, c) => (c % 80 - 39.5) * Math.cos(t) + (((c / 80) | 0) - 39.5) * Math.sin(t) + o > 0 ? 2 : 0);
    for (const pas of [4, 8]) assert.equal(new Niveau({ W: 80, H: 80, terrain: dr, playable: dr, m: { rivers: [] } }, pas).bras.length, 0, `côte à ${a}°`);
  }
  // une côte en peigne (un fjord de 5 cases sur deux lignes) : quelques rubans, jamais deux fonds voisins
  const peigne = { ...mp, m: { rivers: [] }, terrain: terrain.map((t, c) => c % W < 20 && ((c / W) | 0) % 2 ? 0 : t) }, P = new Niveau(peigne, 4);
  const fonds = P.bras.map(ch => ch[0]);
  assert.ok(fonds.length >= 1 && fonds.length <= Math.ceil(P.g.rows / 2));
  for (const f of fonds) assert.ok(!P.g.voisins(P.g.liste[f]).some(v => fonds.includes(v.i)));
  for (const [cx, cy] of [[30, 25], [0, 0], [59, 49], [33, 17]]) {
    const f = cadrer(N, cx, cy, 6, 5), C = fenetre(N, f);
    assert.equal(f.r0 % 2, 0);
    assert.equal(C.terrain.length, f.l * f.h);
    for (const ch of C.rivieres) for (const i of ch) assert.ok(i >= 0 && i < f.l * f.h && C.riviere[i] === 1);
    // (un bras de mer finit par son hexagone d'eau)
    for (const ch of fenetre(new Niveau(estu, 4), cadrer(new Niveau(estu, 4), cx, cy, 6, 5)).bras) for (const i of ch) assert.ok(i >= 0 && i < 30);
    assert.ok(couvre(f, f.x0, f.x1, f.y0, f.y1));
  }
  const dernier = NIVEAUX.findLastIndex(n => !n.sobre);
  for (const z of [0.5, 1, 3, 8, 30, 240]) { const c = choisirPas(1400, 900, z, K); assert.ok(c.l * c.h <= NIVEAUX[c.niv].max || c.niv === dernier); }
  // la qualité automatique allège la fenêtre (part < 1) : des hexagones plus grands plus tôt, jusqu'au niveau sobre ; jamais sans elle
  assert.equal(choisirPas(1400, 900, 0.5, K, 2607, 1254).pas, 16);
  assert.equal(choisirPas(1400, 900, 0.5, K, 2607, 1254, 0.3).pas, 32);
  assert.equal(choisirPas(1400, 900, 2.5, K, 272, 337, 0.3).pas, 8);
  // la géographie reste fine de loin : l'Aquitaine entière (272 × 337) en hexagones de 4, l'Europe entière (867 × 733) de 8
  assert.equal(choisirPas(1400, 900, 2.5, K, 272, 337).pas, 4);
  assert.equal(choisirPas(1400, 900, 1.25, K, 867, 733).pas, 8);
  assert.equal(choisirPas(1400, 900, 30, K, 867, 733).leger, false);
});

// les lacs étroits, les chaînes sans retour, les petites eaux tracées à la main (RESTE-A-FAIRE, « Carte »)
test('carte du moteur : lacs étroits en rubans, chaînes sans retour, cases des petites eaux', () => {
  // un tracé qui longe le bord de deux hexagones (A B A B C) : une chaîne sans retour
  assert.deepEqual(simple([1, 2, 1, 2, 3]), [1, 2, 3]);
  assert.deepEqual(simple([5, 6, 7, 6, 8]), [5, 6, 8]);
  // une plaine de 60 × 50 cases avec un lac d'une case de large (y = 25, x de 12 à 42) et un bras qui en part vers le sud
  const W = 60, H = 50, terrain = new Uint8Array(W * H).fill(2);
  for (let i = 12; i <= 42; i++) terrain[25 * W + i] = 1;
  for (let j = 26; j <= 36; j++) terrain[j * W + 30] = 1;
  const mp = { W, H, terrain, playable: new Uint8Array(W * H).fill(1), m: { rivers: [] } };
  for (const pas of [4, 8]) {
    const N = new Niveau(mp, pas);
    const sec = new Niveau({ ...mp, terrain: new Uint8Array(W * H).fill(2) }, pas);   // (les hexagones hors de la carte sont de la mer)
    assert.equal(N.terrain.filter(t => t < 3).length, sec.terrain.filter(t => t < 3).length, `aucun hexagone d'eau de plus à ${pas} cases`);
    const tronc = N.lacs.find(l => l.cases.includes(indexEn(N.g, 14.5, 25.5)) && l.cases.includes(indexEn(N.g, 40.5, 25.5)));
    assert.ok(tronc && tronc.largeur >= 1 && tronc.largeur <= 4, `le lac en ruban à ${pas} cases`);
    assert.ok(N.lacs.some(l => l !== tronc && l.cases.includes(indexEn(N.g, 30.5, 35.5))), `son bras à ${pas} cases`);
    for (const l of N.lacs) { assert.equal(new Set(l.cases).size, l.cases.length); for (const h of l.cases) assert.equal(N.riviere[h], 1); }
    // (dans la fenêtre : des bras fermés du moteur, { cases, largeur })
    const C = fenetre(N, cadrer(N, 30, 25, 30, 30));
    assert.ok(C.bras.some(b => b.largeur && b.cases.length > 1 && b.cases.every(i => i >= 0 && i < C.l * C.h)));
  }
  assert.equal(new Niveau(mp, 16).lacs.length, 0);
  // une mare (deux cases) n'a pas de ruban : une mare du moteur, dans l'hexagone du lac, à sa taille et à sa place
  const mare = new Uint8Array(W * H).fill(2); mare[10 * W + 10] = mare[10 * W + 11] = 1;
  for (const pas of [4, 8]) {
    const N = new Niveau({ ...mp, terrain: mare }, pas), u = pas / Math.sqrt(3);
    assert.equal(N.lacs.length, 0);
    assert.equal(N.mares.length, 1, `une mare à ${pas} cases`);
    const [m] = N.mares, t = N.g.liste[m.h];
    assert.ok([indexEn(N.g, 10.5, 10.5), indexEn(N.g, 11.5, 10.5)].includes(m.h));
    assert.ok(Math.abs(m.taille - Math.sqrt(2 / Math.PI) / u) < 1e-9);
    assert.ok(Math.hypot(t.gx + m.dx * u - 11, t.gy + m.dz * u - 10.5) < 1e-9, 'au centre du lac');
    assert.equal(N.fertile[m.h], 0);
    const C = fenetre(N, cadrer(N, 11, 10, 20, 20));
    assert.deepEqual(C.mares.map(x => C.gl(x.case)), [m.h]);
  }
  assert.equal(new Niveau({ ...mp, terrain: mare }, 16).mares.length, 0);
  // (le lac étroit du haut et son bras ne sont pas des mares)
  assert.equal(new Niveau(mp, 4).mares.length, 0);
  // [lon, lat] → case : la carte d'un théâtre, ou sur la carte Monde le théâtre qui contient le point ; null hors de la carte
  const eu = { lon0: -11, lat1: 62, KX: 15.4659, KY: 22.19, W: 867, H: 733 };
  assert.deepEqual(versCase(eu, -4.5, 48).map(v => Math.round(v)), [101, 311]);
  assert.equal(versCase(eu, -20, 48), null);
  const monde = { lon0: -110, lat1: 62, KX: 17.54, KY: 22.19, W: 2607, H: 1254, theatres: [{ cadre: [1038, 0, 867, 733], lon0: -11, lat1: 62, KX: 15.4659 }] };
  assert.deepEqual(versCase(monde, -4.5, 48).map(v => Math.round(v)), [1139, 311]);
});

// qualité automatique (hex/qualite.js) : baisser quand les images se suivent lentement quelques secondes, remonter quand tout
// va bien assez longtemps, sans osciller ; un à-coup isolé (fenêtre rebâtie) ou un onglet caché ne comptent pas
test('qualité automatique : baisse, remonte, ne s’emballe pas', () => {
  const r = new Regulateur(), suite = (t0, ms, dt) => { let t = t0; for (; t < t0 + ms; t += dt) r.noter(t, dt); return t; };
  let t = suite(0, 2000, 30);
  assert.equal(r.palier, 0);
  t = suite(t, 12000, 6000);              // (des intervalles de plus de 5 s : onglet caché, ignorés)
  t = suite(t, 2000, 30);
  for (let k = 0; k < 6; k++) { r.noter(t, 400); t = suite(t + 400, 300, 30); }   // (à-coups isolés : la médiane reste bonne)
  assert.equal(r.palier, 0);
  t = suite(t, 2500, 80);                 // lent, moins longtemps que l'attente
  assert.equal(r.palier, 0);
  t = suite(t, 2000, 80);
  assert.equal(r.palier, 1);
  t = suite(t, 30000, 80);                // toujours lent : jusqu'au palier le plus sobre, pas au-delà
  assert.equal(r.palier, PALIERS.length - 1);
  t = suite(t, 9000, 33);
  assert.equal(r.palier, PALIERS.length - 1);
  t = suite(t, 4000, 33);                 // à l'aise dix secondes (sans compter le calme qui suit un changement) : un cran
  assert.equal(r.palier, PALIERS.length - 2);
  t = suite(t, 6000, 80);                 // la remontée ne tient pas : on redescend, et la prochaine attendra deux fois plus
  assert.equal(r.palier, PALIERS.length - 1);
  t = suite(t, 14000, 33);
  assert.equal(r.palier, PALIERS.length - 1);
  t = suite(t, 10000, 33);
  assert.equal(r.palier, PALIERS.length - 2);
  // un palier qui ne change rien sur l'appareil (sans ombres) est passé d'un coup, dans les deux sens
  const s = new Regulateur(); s.saute = new Set([1]);
  assert.equal(s.changer(0, 1), 2);
  assert.equal(s.changer(0, 1), 0);
});

test('les armées de près : uniforme de l’année et armes des figurines', () => {
  // (les paliers de web_engine : 1700 piques, 1703 silex, 1765 Gribeauval, 1793 levée en masse, 1825 percussion, 1832 chemin de fer)
  assert.deepEqual([1700, 1702, 1703, 1790, 1793, 1830, 1832, 1900].map(palierDeAn), [0, 0, 1, 2, 3, 4, 5, 5]);
  // les grenadiers avec la ligne, les tirailleurs en infanterie légère
  assert.deepEqual(armesTroupe({ inf: 300, grenadiers: 50, tir: 240, cav: 200 }), { inf: 350, leg: 240, cav: 200, art: 0 });
});

// (SPEC-UNITES) la Garde et les régiments nationaux demandent leurs figurines à web_engine (maillageTroupe, genres)
test('troupes de près : les tenues des variantes', async () => {
  // sans variante : rien à demander
  assert.deepEqual(tenuesTroupe(armesTroupe({ inf: 600, cav: 200 })), {});
  // un régiment de la Garde à pied (240, avec 360 de ligne), des uhlans et des hussards ailés : la part de chacun dans son arme
  const ar = { inf: 360, grenadiers: 240, cav: 400 }, vt = { garde_pied: 240, uhlans: 200, hussards_ailes: 100, caroleens: 300 };
  assert.deepEqual(tenuesTroupe(armesTroupe(ar, vt), vt), { inf: { garde: 0.4 }, cav: { uhlan: 0.5, aile: 0.25 } });
  // les fuséens de Mysore (des tirailleurs) prennent la figurine de l'artillerie : le chevalet lance-fusées
  const vf = { fuseens: 240, cipayes: 300 }, af = armesTroupe({ inf: 300, tir: 240 }, vf);
  assert.deepEqual(af, { inf: 300, leg: 0, cav: 0, art: 240 });
  assert.deepEqual(tenuesTroupe(af, vf), { inf: { turban: 1 }, art: { fusees: 1 } });
  // chaque type habillé est bien une unité du moteur
  const { readFile } = await import('node:fs/promises');
  const regles = await readFile(new URL('../rust/conquete/src/rules.rs', import.meta.url), 'utf8');
  for (const t of Object.keys(TENUES)) assert.ok(regles.includes(`("${t}", "`), t);
});

// (RESTE-A-FAIRE, « Bâtiments ») un chantier qui commence ne déplace pas les bâtiments déjà posés autour de la place
test('bâtiments des emplacements : chacun garde son hexagone quand un chantier commence', async () => {
  const { batimentsPlace } = await import('../web/js/hex/plateau.js');
  // huit hexagones libres, dont trois au bord de l'eau (hexagone d'eau voisin 90)
  const autour = [[1, -1], [2, 90], [3, -1], [4, -1], [5, 90], [6, -1], [7, 90], [8, -1]];
  const chaine = (id, bat, niveau) => ({ id, bat, niveau });
  const chains = [chaine('marche', 'marche', 1), chaine('caserne', 'caserne', 0), chaine('haras', 'haras', 2), chaine('port', 'port', 1), chaine('phare', 'phare', 0)];
  const ou = l => Object.fromEntries(l.map(([h, bat]) => [bat, h]));
  const avant = ou(batimentsPlace({ chains }, autour, new Set()));
  assert.deepEqual(avant, { marche: 1, haras: 4, port: 2 });   // (la caserne, rang 2 de la terre, garde l'hexagone 3 ; le port sur l'eau)
  // une caserne et un phare en chantier : le marché, le haras et le port ne bougent pas ; le chantier a son niveau et son avancement
  const q = [{ kind: 'slot', what: 'caserne', lvl: 1, left: 1, total: 4 }, { kind: 'slot', what: 'phare', lvl: 1, left: 2, total: 2 }];
  const apres = batimentsPlace({ chains, q }, autour, new Set());
  assert.deepEqual(ou(apres), { ...avant, caserne: 3, phare: 5 });
  assert.deepEqual(apres.find(b => b[1] === 'caserne').slice(2), [-1, 0.75, 1]);
  assert.equal(apres.find(b => b[1] === 'phare')[2], 90);
  // le niveau achevé suit (plantation : la même clé à tous les niveaux, le niveau les distingue)
  assert.equal(batimentsPlace({ chains: [chaine('plantation', 'plantation_sucre', 3)] }, autour, new Set())[0][4], 3);
  // un hexagone déjà pris par une autre place : le suivant libre
  assert.equal(ou(batimentsPlace({ chains }, autour, new Set([1]))).marche, 3);
});
