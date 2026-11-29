// Les armées de près sur le plateau (SPEC-HEX.md, « Armées de près ») : chacune en petit groupe de figurines 3D de web_engine
// (graphismes/rendu/modeles.js, maillageTroupe) d'après ce qu'elle compte, aux couleurs de son camp et à l'uniforme de l'année ;
// au repos en carré au bivouac sur un hexagone voisin de sa place, en marche en colonne courte tournée vers où elle va, qui glisse
// sur son trajet pendant la marche du tour (map.js, disp : d.anim) en marchant au pas. De loin, le jeton 2D de map.js reste.
// Ce fichier ne dessine rien : il pose et oriente les groupes du moteur. Un groupe par armée, gardé tant que sa composition, son
// allure, son camp et son époque ne changent pas (rien n'est rebâti à chaque image).
// - Arbres : une troupe arrêtée sur un hexagone boisé y fait une clairière (plateau.js etatDuMoteur : ni arbres ni bois sur cet
//   hexagone, qui prend la teinte d'un pré), une fois la marche du tour finie ; les clairières restent tant que le niveau de détail ne
//   change pas (chacune refait le décor du moteur, majEtat). Au bivouac, un hexagone sans arbres d'abord.
// - Villes : une colonne en marche qui passe sur l'hexagone d'une place y entre (masquée) au lieu de marcher sur les maisons.
import { indexEn } from './carte-moteur.js';

export const TROUPES_PX = 64;   // largeur d'un hexagone à l'écran (px) à partir de laquelle les armées sont des figurines
const ECH = 0.18;               // échelle des figurines (les bâtiments : 0,1) : lisibles dès TROUPES_PX, la troupe au repos tient dans son hexagone
const ANS = [1703, 1765, 1793, 1825, 1832];   // les paliers d'uniforme de web_engine (PALIERS : silex, Gribeauval, levée en masse…)
export const palierDeAn = an => ANS.filter(a => an >= a).length;
// (SPEC-UNITES) les figurines propres de la Garde et des régiments nationaux : type → [arme de maillageTroupe, genre de web_engine] ;
// les autres variantes gardent la figurine de leur famille
export const TENUES = {
  garde_pied: ['inf', 'garde'], grenadiers_potsdam: ['inf', 'grenadier'], highlanders: ['inf', 'highlander'], janissaires: ['inf', 'janissaire'],
  cipayes: ['inf', 'turban'], akalis: ['inf', 'turban'], guerriers_bois: ['leg', 'guerrier'], fuseens: ['art', 'fusees'],
  garde_cheval: ['cav', 'garde'], grenadiers_cheval: ['cav', 'garde'], uhlans: ['cav', 'uhlan'], hussards_ailes: ['cav', 'aile'], hussards_mort: ['cav', 'hussard'],
  cosaques: ['cav', 'cosaque'], sipahis: ['cav', 'turban'], cavalerie_marathe: ['cav', 'turban'], sowars: ['cav', 'turban'], cavaliers_durrani: ['cav', 'turban'],
  cavaliers_plaines: ['cav', 'guerrier'],
};
// ce que compte l'armée, dans le vocabulaire de maillageTroupe (les grenadiers avec la ligne, les tirailleurs en infanterie légère) ;
// vt : les effectifs de ses variantes (views : a.vt) ; les fuséens de Mysore, des tirailleurs, ont la figurine de l'artillerie (le chevalet)
export function armesTroupe(ar, vt = {}) {
  const f = vt.fuseens || 0;
  return { inf: (ar.inf || 0) + (ar.grenadiers || 0), leg: Math.max(0, (ar.tir || 0) - f), cav: ar.cav || 0, art: (ar.art || 0) + f };
}
// les tenues à demander à maillageTroupe : pour chaque arme, { genre: part de ses effectifs } (rien sans variante habillée)
export function tenuesTroupe(armes, vt = {}) {
  const g = {};
  for (const [t, n] of Object.entries(vt)) {
    const [k, genre] = TENUES[t] || [];
    if (!k || !(armes[k] > 0) || !(n > 0)) continue;
    (g[k] ??= {})[genre] = Math.min(1, (g[k][genre] || 0) + n / armes[k]);
  }
  return g;
}

export class ArmeesPlateau {
  // pl : le plateau (hex/plateau.js) ; E : les modules du moteur
  constructor(pl, E) {
    this.pl = pl; this.E = E;
    this.groupe = new E.S.THREE.Group(); E.S.scene.add(this.groupe);
    this.vues = new Map();   // id de l'armée → { grp, cle, x, y } (x, y : où elle est posée, en unités du jeu)
    this.pres = false;       // les armées sont-elles des figurines (lu par map.js après image())
    this.rayonPx = 0;        // demi-largeur d'une troupe à l'écran (anneau de sélection, étiquette)
    this.clairs = new Set(); this.nClairs = null;   // hexagones (grille entière) sans arbres sous les troupes, et leur niveau
  }
  // chaque image, avant le rendu : rend vrai si quelque chose a bougé
  maj(cam) {
    const pl = this.pl, mp = pl.mp, N = pl.N, f = pl.fen, st = mp.state;
    const pres = !!(st && f && N && !N.leger && !mp.papierVu?.() && N.pas * cam.z >= TROUPES_PX);
    let bouge = pres !== this.pres;
    this.pres = pres; this.groupe.visible = pres;
    if (!pres) return bouge;
    const E = this.E, M = E.M, an = st.year || 1700, palier = palierDeAn(an), leger = E.S.qualite.niveau === 'leger' || !pl.q.habitants;
    this.rayonPx = 3.6 * ECH * cam.z * f.u;   // (la troupe : environ 7 unités du modèle de large)
    const vus = new Set(), ici = new Set();   // ici : les hexagones boisés où une troupe s'arrête
    let enMarche = false;
    if (this.nClairs !== N) { this.nClairs = N; this.clairs = new Set(); this.villes = new Set([...N.places.values()].flatMap(p => p.hex)); }
    for (const d of mp.disp.values()) {
      const a = d.a;
      if (!a || !this.montre(a)) continue;
      vus.add(a.id);
      const marche = a.st === 'move' || a.st === 'retreat' || !!d.anim, armes = armesTroupe(mp.armesDe(a), a.vt), genres = tenuesTroupe(armes, a.vt);
      const couleur = mp.colors[a.o] || '#999999', c = M.compoTroupe(armes, leger);
      const cle = `${couleur}|${palier}|${c.ligne},${c.leg},${c.cav},${c.art}|${marche}|${leger}|${JSON.stringify(M.genresTroupe?.(genres, c) ?? '')}`;   // (la tenue de chaque figurine, pas les parts : une perte ne rebâtit rien)
      let v = this.vues.get(a.id);
      if (!v || v.cle !== cle) {
        if (v) M.jeterTroupe(v.grp);
        v = { grp: M.maillageTroupe({ couleur, palier, armes, marche, leger, genres }), cle, x: v?.x, y: v?.y };
        v.grp.scale.setScalar(ECH); this.groupe.add(v.grp); this.vues.set(a.id, v);
        bouge = true;
      }
      v.grp.userData.avance = !!d.anim;
      // (de la route à son hexagone près de la place, ou d'un hexagone à l'autre : elle y glisse en un quart de seconde environ)
      let [x, y] = this.place(d);
      const pose = !d.anim && Math.hypot(d.x - (d.tx ?? d.x), d.y - (d.ty ?? d.y)) < 0.05 && v.x != null && Math.hypot(x - v.x, y - v.y) < 0.05;   // (arrêtée : ni en marche, ni en train de glisser)
      if (!d.anim && v.x != null && Math.hypot(x - v.x, y - v.y) > 1e-3) { x = v.x + (x - v.x) * 0.25; y = v.y + (y - v.y) * 0.25; }
      const X = x / f.u - f.ox, Z = y / f.u - f.oz, ry = a.n != null && !marche ? 0.35 : Math.PI / 2 - d.head;   // (rangée près de sa place : face à la caméra, le bivouac derrière)
      const Y = Math.max(E.P.hauteurEn(X, Z), 0);
      const g = v.grp, h = indexEn(N.g, x, y), dedans = !!d.anim && this.villes.has(h);
      if (g.position.x !== X || g.position.z !== Z || g.rotation.y !== ry || g.position.y !== Y) { g.position.set(X, Y, Z); g.rotation.y = ry; bouge = true; }
      if (g.visible === dedans) { g.visible = !dedans; bouge = true; }
      if (!pose) enMarche = true; else if (h >= 0 && (N.arbres[h] || N.foret[h]) && !this.clairs.has(h)) ici.add(h);
      v.x = x; v.y = y;
    }
    // (une fois la marche finie : le décor n'est refait qu'à l'arrêt, pas à chaque pas)
    if (ici.size && !enMarche) {
      for (const h of ici) this.clairs.add(h);
      pl.etatMoteur(); bouge = true;
    }
    for (const [id, v] of this.vues) if (!vus.has(id)) { this.E.M.jeterTroupe(v.grp); this.vues.delete(id); bouge = true; }
    return bouge;
  }
  // en figurines : ni en train, ni en bateau, ni dans une bataille ou un siège que montre la petite scène (carte/combat.js)
  montre(a) { return !(a.rail && a.n == null) && !(a.boat && a.n == null) && a.st !== 'battle' && a.st !== 'siege' && !this.pl.mp.combatDe?.().montre(a); }
  // où poser l'armée (unités du jeu) : sur la route ou en campagne, là où elle est ; dans une place, au centre d'un hexagone libre
  // (ni eau, ni bâtiment, ni emplacement) qui touche ses bâtiments, ou au plus un cran plus loin ; au sud d'abord (devant la place,
  // vue de la caméra), hors des rivières, des bois et des montagnes si possible ; plusieurs armées : un hexagone chacune
  place(d) {
    const a = d.a, pl = this.pl, N = pl.N, u = pl.fen.u, n = a.n != null && pl.mp.nodes[a.n], p = n && N.places.get(n.id);
    if (!p || d.anim) return [d.x, d.y];
    const g = N.g, pris = new Set(pl.emp.map(e => e[1])), vu = new Set(p.hex), libres = [], loin = new Set();
    let bord = p.hex;
    for (let r = 0; r < 2; r++) {
      const suivant = [];
      for (const k of bord) for (const v of g.voisins(g.liste[k])) if (!vu.has(v.i)) {
        vu.add(v.i); suivant.push(v.i);
        if (!N.estEau(v.i) && !N.ville.has(v.i) && !pris.has(v.i)) { libres.push(v.i); if (r) loin.add(v.i); }
      }
      bord = suivant;
    }
    if (!libres.length) return [d.x, d.y];
    const c = g.liste[p.hex[0]], note = k => ((g.liste[k].gy - c.gy) - Math.abs(g.liste[k].gx - c.gx) * 0.3) / N.pas - (N.riviere[k] ? 2 : 0) - (loin.has(k) ? 1 : 0)
      - (N.foret[k] ? 4 : N.arbres[k] ? 3 : 0) - (N.terrain[k] >= 5 ? 0.5 : 0);   // (à découvert d'abord : les arbres traversaient la troupe ; ni bois ni montagne)
    libres.sort((i, j) => note(j) - note(i));
    const [cx, cz] = pl.centre(N, libres[(d.slot || 0) % libres.length]);
    return [cx * u, cz * u];
  }
  // l'armée posée en figurines : où elle est (unités du jeu), ou null
  pos(id) { const v = this.pres && this.vues.get(id); return v ? [v.x, v.y] : null; }
}
