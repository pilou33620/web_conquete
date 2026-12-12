// La petite bataille sur l'hexagone, en 3D (SPEC-BATAILLE.md, lot 2 ; maquette bataille.html de web_engine_3D) : de près, les
// scènes de carte/combat.js (deux lignes face à face, la redoute, la garnison sur le rempart, l'assaut) sont jouées en figurines du
// moteur (KIT : figurine, cavalierF, piece) aux couleurs des camps et à l'uniforme de l'année ; salves et boulets en fumée et en
// éclairs (particules du moteur). combat.js garde tout le déroulé (phases, marche, tirs, pertes) : ce fichier ne fait que le montrer.
// De loin (ou sans plateau), combat.js peint la scène en 2D comme avant.

const H = 3.2;    // taille des figurines (KIT, k) : plus grandes que dans les quartiers, qu'on les lise
const PAS_SC = 1.25;   // les distances de la scène (unités de combat.js) agrandies en 3D, que les lignes tiennent sur leur hexagone

export class Combat3D {
  // pl : le plateau ; X : le moteur (moteur3d.js)
  constructor(pl, X, e) {
    this.pl = pl; this.X = X; this.e = e; const T = X.THREE;
    this.groupe = new T.Group(); this.groupe.name = 'batailles'; X.S.scene.add(this.groupe);   // (comme les armées : sur le plateau de web_engine, hauteurEn)
    this.mat = new T.MeshLambertMaterial({ vertexColors: true });
    this.flamme = new T.MeshBasicMaterial({ color: 0xffd080, toneMapped: false });
    this.boule = new T.SphereGeometry(0.035, 6, 4);
    this.geos = new Map(); this.vues = new Map(); this.actif = false;
  }
  // la géométrie d'une figure : sorte (inf, tir, cav, art, mit), couleur du camp, coiffe, grenadier, porte-drapeau
  geo(f, col, E) {
    const cle = `${f.type}|${col}|${E.coiffe}|${!!f.gren}|${!!f.drapeau}`; let g = this.geos.get(cle); if (g) return g;
    const X = this.X, K = X.KIT, G = new X.Geo(), c = new X.THREE.Color(col).getHex();
    const coiffe = f.gren && E.coiffe !== 'kepi' ? 'bonnet' : E.coiffe === 'kepi' ? 'shako' : E.coiffe;
    const t = { ...K.tenue(), habit: f.type === 'tir' ? new X.THREE.Color(col).multiplyScalar(0.7).getHex() : c, coiffe, plumet: f.gren ? 0xc8322c : undefined };
    if (f.type === 'cav') K.cavalierF(G, 0, 0, { ...t, arme: 'epee', robe: 0x5b3a1e, selle: c }, H);
    else if (f.type === 'art' || f.type === 'mit') { K.piece(G, 0, 0.05, H * 1.3); K.figurine(G, -0.07, -0.05, { ...t, arme: null }, H); K.figurine(G, 0.07, -0.06, { ...t, arme: null }, H); }
    else K.figurine(G, 0, 0, { ...t, arme: f.drapeau ? null : 'fusil' }, H);
    if (f.drapeau) { G.box(0.006, 0.3, 0.006, 0x5b3a1e, { y: 0.15 }); G.box(0.004, 0.07, 0.1, c, { y: 0.26, z: -0.05 }); }
    g = G.build(); this.geos.set(cle, g); return g;
  }
  // chaque image, après combat.js (avancer) : rend vrai si une scène est montrée. pres : les armées sont en figurines (armees.js)
  maj(pres) {
    const pl = this.pl, mp = pl.mp, C = mp.combatDe?.(), f = pl.fen, X = this.X, T = X.THREE;
    this.actif = !!(pres && C && f); this.groupe.visible = this.actif;
    if (!this.actif) return false;
    const K = mp.K || 1, an = mp.state?.year || 1700, vus = new Set(), u = 4 / 75 * PAS_SC;   // (combat.js : UK km par unité de scène)
    X.KIT.style(an < 1750 ? 'ancien' : an < 1789 ? 'lumieres' : an < 1816 ? 'empire' : 'industrie');
    for (const S of C.scenes.values()) {
      if (!S.figs.length || S.q !== 1) C.former(S, 1);   // (en 3D, la scène à son échelle : pas celle du zoom de la carte 2D)
      vus.add(S.id);
      let V = this.vues.get(S.id);
      if (!V) { V = { g: new T.Group(), figs: [], parts: new WeakSet(), ouvrage: null }; this.groupe.add(V.g); this.vues.set(S.id, V); }
      const versM = (x, y) => { const kx = S.x + x * u, ky = S.y + y * u / K, X0 = kx / f.u - f.ox, Z0 = ky / f.u - f.oz; return [X0, Math.max(X.P.hauteurEn(X0, Z0), 0), Z0]; };
      // la redoute (ou la tranchée) : une levée de terre, une fois
      if (!V.ouvrage && (S.ouvrage || S.tranchee)) {
        const G = new X.Geo(), pts = S.ouvrage ? Array.from({ length: S.ouvrage.n + 1 }, (_, k) => { const a = k * 6.283 / S.ouvrage.n + S.ouvrage.tour; return [S.ouvrage.x + Math.cos(a) * S.ouvrage.R, S.ouvrage.y + Math.sin(a) * S.ouvrage.R * 0.7]; }) : S.tranchee;
        const [ox, oy, oz] = versM(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) { const [ax, , az] = versM(...pts[k - 1]), [bx, , bz] = versM(...pts[k]); G.box(Math.hypot(bx - ax, bz - az) + 0.04, 0.05, 0.07, 0x9a8050, { x: (ax + bx) / 2 - ox, y: 0.025, z: (az + bz) / 2 - oz, ry: -Math.atan2(bz - az, bx - ax) }); }
        V.ouvrage = new T.Mesh(G.build(), this.mat); V.ouvrage.position.set(ox, oy, oz); V.ouvrage.castShadow = true; V.g.add(V.ouvrage);
      }
      // les figures : un maillage chacune, posé où combat.js l'a mise ; à terre si tombée, effacée si elle fuit à la fin
      S.figs.forEach((fg, i) => {
        let m = V.figs[i]; const E = S.eq[fg.camp], col = S.cols[fg.camp], geo = this.geo(fg, col, E);
        if (!m) { m = V.figs[i] = new T.Mesh(geo, this.mat); m.castShadow = true; V.g.add(m); }
        if (m.geometry !== geo) m.geometry = geo;
        const [x, y, z] = versM(fg.x, fg.y), versE = (fg.camp ? -1 : 1) * (fg.fuit ? -1 : 1);
        m.position.set(x, y + (fg.marche ? Math.abs(Math.sin(performance.now() / 110 + fg.ph)) * 0.008 : 0), z);
        m.rotation.set(fg.mort ? Math.PI / 2 : 0, Math.atan2(S.D[0] * versE, S.D[1] * versE / K), 0);   // (tourné vers l'ennemi ; couché s'il est tombé)
        const a = fg.fuit && !fg.mort ? Math.max(0, 1 - (S.av || 0) / 3.2) : 1; m.visible = a > 0.05; m.scale.setScalar(fg.pose === 'genou' ? 0.8 : 1);
      });
      for (let i = S.figs.length; i < V.figs.length; i++) V.figs[i].visible = false;
      // la fumée et les éclairs des coups (S.parts de combat.js) : une bouffée du moteur par coup, un éclair bref
      for (const p of S.parts) {
        if (V.parts.has(p) || p.age < 0) continue; V.parts.add(p);
        const [x, y, z] = versM(p.x, p.y);
        if (p.feu) { const o = new T.Mesh(this.boule, this.flamme); o.position.set(x, y + 0.08, z); o.scale.setScalar(p.r); this.groupe.add(o); setTimeout(() => this.groupe.remove(o), 90); }
        else if (p.noir || Math.random() < 0.35) this.e.particles?.emit(p.noir ? 'dark_q' : 'smoke_q', x, y + 0.08 - this.X.S.MER, z);   // (une bouffée pour quelques coups : la poudre noire, pas un brouillard)
      }
    }
    for (const [id, V] of this.vues) if (!vus.has(id)) { this.groupe.remove(V.g); this.vues.delete(id); }
    return this.vues.size > 0;
  }
}
