// Banc du rendu en plateau d'hexagones (web/js/hex, SPEC-HEX.md ; dessiné par le moteur web_engine) : node --test tests/
//
// POURQUOI CE BANC EXISTE. Le plateau 3D et les calques 2D (vie, armées, interface) doivent tomber au même endroit : la
// grille doit retrouver l'hexagone sous un point, et la projection inclinée (K) doit faire l'aller-retour exact entre
// l'écran et le terrain, sinon un toucher choisirait le mauvais régiment ou la mauvaise ville sans que rien ne plante.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grille, K, versEcran, versJeu } from '../web/js/hex/grille.js';
import { Niveau, NIVEAUX, choisirPas, cadrer, couvre, fenetre, indexEn } from '../web/js/hex/carte-moteur.js';
import { PALIERS, Regulateur, fluidite } from '../web/js/hex/qualite.js';
import { palierDeAn, armesTroupe } from '../web/js/hex/armees.js';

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
  // la mesure du menu : l'ordinaire et le pire moment, rien sans assez d'images
  assert.deepEqual(fluidite([...Array(90).fill(20), ...Array(10).fill(100)]), { ips: 50, bas: 10 });
  assert.equal(fluidite([16, 16]), null);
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
