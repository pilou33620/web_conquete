// Les agents côté page (SPEC-POLITIQUE, module 4, page P8) : espions, gentilshommes, prêtres et diplomates sur la carte.
// Sélection d'un agent, sa fenêtre (traits, mission en poste, ordres, missions possibles avec leur chance de réussite),
// recrutement dans le panneau de la place, fenêtre d'un agent étranger (et les missions de nos agents qui peuvent le viser),
// scène de la mission jouée (sceneMission de web_engine, par hex/agents.js) puis son résultat. Les figurines sont dessinées
// par graphismes/rendu/agents.js (via hex/agents.js) ; ici, du HTML, et de loin un pion 2D (pastille et icône du type).
// Contrat du moteur : state.agents, state.agents_camp ; rules.AGENTS, rules.MISSIONS, rules.agent_traits, rules.agent_ordre ;
// commandes {cmd: "agent", sub: "recruter" | "deplacer" | "mission" | "chance" | "annuler", …} qui rendent {ok, msg}.
import { esc } from './battle/formes.js';
import { ICON } from './icons.js';
import { partTour } from './map.js';
import { placer } from './hex/agents.js';

const SVG = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
// une icône par type (le pion de loin, la fenêtre, le recrutement)
export const ICONE_AGENT = {
  espion: ICON.spy,
  gentilhomme: ICON.swords,
  pretre: SVG('<path d="M12 3v18"/><path d="M7 8.5h10"/><path d="M8.5 21h7"/>'),
  diplomate: ICON.diplo,
};
const XP = [0, 2, 5, 9, 14];   // expérience des niveaux 1 à 5 (rules.rs AGENT_XP, que rules_payload ne donne pas)
// la scène de web_engine (TYPES_MISSION) de chaque mission (une scène que la bibliothèque installée n'a pas encore : la plus
// proche, hex/agents.js SECOURS)
export const SCENE_MISSION = {
  espionner: 'espionnage', saboter_remparts: 'sabotage', saboter_batiment: 'sabotage', saboter_armee: 'sabotage', inciter: 'inciter',
  assassiner: 'assassinat', duel: 'duel', voler_tech: 'voler_tech', universite: 'universite', apaiser: 'apaisement', denoncer: 'denoncer',
  ambassade: 'diplomate',
};

/** L'issue d'une mission d'après la réponse du moteur ({ok, msg} : le message dit ce qui s'est passé) : la scène à jouer et
 *  si elle est réussie. nom : celui de notre agent (au duel, le vainqueur est nommé le premier). eux : l'agent de la scène est
 *  l'agent visé (dénoncer : notre prêtre le désigne, les gardes l'emmènent). Rend null sans scène. */
export function issueMission(mission, msg = '', nom = '') {
  const type = SCENE_MISSION[mission];
  if (!type) return null;
  if (/^Échec/.test(msg)) return /a été pris/.test(msg) ? { type: 'pris', reussite: false } : { type, reussite: false, ...(mission === 'denoncer' && { eux: true }) };
  if (mission === 'duel') return { type, reussite: msg.startsWith(`Duel : ${nom} `) };
  if (mission === 'denoncer') return { type, reussite: true, eux: true };
  return { type, reussite: true };
}

/** Un événement du journal qui dit qu'un de nos diplomates est expulsé (ambassade fermée par la guerre, agents::mois du
 *  moteur) : le nom du diplomate, sinon null. */
export function expulse(ev) {
  return ev?.kind === 'espion' && /^Ambassade fermée à .+ : (.+) est expulsé\.$/.exec(ev.text || '')?.[1] || null;
}

/** Peut-on former cet agent dans cette place ? (comme agents::peut_recruter du moteur, d'après la vue) : {ok, why}. */
export function recrue(R, st, gn, ns, type, nomBat = (k, l) => k) {
  const A = R.AGENTS[type], me = st.me.code, c = st.agents_camp?.[type] || { n: 0, plafond: 1 };
  const ici = A.batiments.some(([k, l]) => k === 'capitale' ? gn.type === 'capitale' && gn.dept === me : (ns.slots?.[k] || 0) >= l);
  if (!ici) return { ok: false, why: `Il faut dans la place : ${A.batiments.map(([k, l]) => k === 'capitale' ? 'votre capitale' : nomBat(k, l).toLowerCase()).join(' ou ')}` };
  if (c.n >= c.plafond) return { ok: false, why: `Plafond atteint (${c.plafond}) : bâtissez d’autres ${type === 'diplomate' ? 'comptoirs' : 'bâtiments'} de niveau 2 pour en avoir plus` };
  if (ns.sg) return { ok: false, why: 'La place est assiégée' };
  if ((ns.q || []).length >= 4) return { ok: false, why: 'File de production pleine (4 maximum)' };
  if ((st.me.res.livres || 0) < A.cout) return { ok: false, why: 'Livres insuffisantes' };
  return { ok: true, why: '' };
}

// l'image d'une icône, pour le pion de loin (canevas) : blanche, gardée
const IMG = new Map();
function iconeImg(type) {
  if (typeof Image === 'undefined') return null;
  let im = IMG.get(type);
  if (!im) {
    im = new Image();
    im.src = 'data:image/svg+xml,' + encodeURIComponent(ICONE_AGENT[type].replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" style="color:#fff"'));
    IMG.set(type, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

export class Agents {
  constructor(ui) {
    this.ui = ui;
    this.vise = null;     // ordre qui attend un toucher sur la carte : { id, mode: 'deplacer' | 'cible', mission }
    this.essai = null;    // la chance demandée pour une cible touchée : { id, mission, cible, ok, chance, msg }
    this.enCours = false; // une mission de nos agents en cours (ordre puis scène) : son résultat s'annonce après
  }
  get st() { return this.ui.st; }
  get R() { return this.ui.rules; }
  get plateau() { return this.ui.map.hex ? this.ui.map.plateau?.agents || null : null; }
  liste() { return placer(this.st?.agents || [], this.ui.md.nodes); }
  get(id) { return this.liste().find(a => a.id === id); }
  mien(a) { return a && a.proprio === this.st.me.code; }
  cmd(sub, body, toast = true) { return this.ui.cmd({ cmd: 'agent', sub, ...body }, toast); }
  nomType(t) { return this.R.AGENTS?.[t]?.nom || t; }
  nomPlace(id) { return this.ui.md.nodes[id]?.name || ''; }
  // ce que vise une mission : une place (numéro), une armée (« a… ») ou un agent (« ag… »)
  nomCible(c) {
    if (typeof c === 'number') return this.nomPlace(c);
    const b = this.get(c);
    if (b) return `${b.nom} (${this.nomType(b.type).toLowerCase()})`;
    return this.ui.armyById(c)?.name || c;
  }
  pos(id) { const a = this.get(id); return a ? this.ou(a) : null; }
  // l'agent sur la carte : là où le plateau pose sa figurine, sinon sa case
  ou(a) { return this.plateau?.pos(a.id) || a.case; }

  // ------------------------------------------------------------------ carte (map.js hitTest, draw)
  // à l'écran : la figurine de près ; de loin, le pion à côté de sa place (en rang avec les autres agents qui y sont)
  ecran(a) {
    const m = this.ui.map, p3 = this.plateau?.pos(a.id);
    if (p3) return [...m.toScreen(p3[0], p3[1]), true];
    if (a.at_node == null || !this.ui.md.nodes[a.at_node]) return [...m.toScreen(a.case[0], a.case[1]), false];
    const n = this.ui.md.nodes[a.at_node], [x, y] = m.toScreen(n.x, n.y), s = m.nodeSize(n);
    const ici = this.liste().filter(b => b.at_node === a.at_node), i = ici.indexOf(a);
    return [x + s * 0.5 + 10 + i * 21, y - s * 0.4, false];
  }
  touche(sx, sy, pad) {
    let best = null;
    const r3 = Math.max(10, this.plateau?.rayonPx || 0);
    for (const a of this.liste()) {
      const [x, y, p3] = this.ecran(a), d = Math.hypot(sx - x, sy - (p3 ? y - r3 * 0.6 : y));
      if (d < (p3 ? r3 : 11) + pad && (!best || d < best.d)) best = { kind: 'agent', id: a.id, d };
    }
    return best;
  }
  dessin(ctx) {
    const m = this.ui.map, s = this.ui.sel, r3 = Math.max(10, this.plateau?.rayonPx || 0);
    ctx.save();
    for (const a of this.liste()) {
      const [x, y, p3] = this.ecran(a);
      if (x < -40 || y < -40 || x > m.vw + 40 || y > m.vh + 40) continue;
      const sel = s?.kind === 'agent' && s.id === a.id, col = m.colors[a.proprio] || '#888';
      if (sel && a.chemin?.length) {   // la route de notre agent choisi
        ctx.strokeStyle = 'rgba(243,217,142,0.85)'; ctx.lineWidth = 2; ctx.setLineDash([5, 6]);
        ctx.beginPath(); ctx.moveTo(x, y);
        for (const nid of a.chemin) { const n = this.ui.md.nodes[nid]; if (n) ctx.lineTo(...m.toScreen(n.x, n.y)); }
        ctx.stroke(); ctx.setLineDash([]);
      }
      if (p3) {   // la figurine 3D : l'anneau de sélection et l'étiquette
        if (sel) { ctx.strokeStyle = '#f3d98e'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(x, y, r3, r3 * 0.54, 0, 0, Math.PI * 2); ctx.stroke(); }
        if (sel || this.mien(a) && !this.liste().some(b => b !== a && b.at_node != null && b.at_node === a.at_node)) this.etiquette(ctx, a, x, y + Math.max(12, r3 * 0.7));   // (en groupe : le nom du choisi seulement)
        continue;
      }
      // le pion : pastille à la couleur du camp, l'icône du type ; caché : bord en pointillés
      if (sel) { ctx.strokeStyle = '#f3d98e'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(x + 1, y + 1.5, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f6efdc'; ctx.lineWidth = 1.5; if (a.cache) ctx.setLineDash([2.5, 2.5]);
      ctx.stroke(); ctx.setLineDash([]);
      const im = iconeImg(a.type);
      if (im) ctx.drawImage(im, x - 6.5, y - 6.5, 13, 13);
      if (sel) this.etiquette(ctx, a, x, y + 14);
    }
    ctx.restore();
  }
  // le nom et le niveau sous l'agent
  etiquette(ctx, a, x, y) {
    const t = `${a.nom} · ${'★'.repeat(a.niveau || 1)}`;
    ctx.font = 'italic 500 12px "EB Garamond", Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(32,35,38,0.85)'; ctx.strokeText(t, x, y);
    ctx.fillStyle = '#f6efdc'; ctx.fillText(t, x, y);
  }

  // ------------------------------------------------------------------ ordres par toucher (ui.onTap, ui.onContext)
  viser(id, mode, mission, msg) {
    this.ui.stopTargeting();
    this.vise = { id, mode, mission };
    this.ui.targeting = 'agent';
    this.ui.map.cv.classList.add('targeting');
    this.ui.toast(msg);
  }
  // rend vrai si le toucher était pour un ordre d'agent
  tap(e) {
    const v = this.vise;
    if (!v) return false;
    this.ui.stopTargeting();
    const h = e.hit;
    if (v.mode === 'deplacer') {
      if (h?.kind !== 'node') this.ui.toast('Touchez une place.', 'bad');
      else this.cmd('deplacer', { agent: v.id, node: h.id });
      return true;
    }
    const cible = h?.kind === 'node' ? h.id : h?.kind === 'army' || h?.kind === 'agent' ? h.id : null;
    if (cible == null) { this.ui.toast('Touchez une place, une armée ou un agent.', 'bad'); return true; }
    this.demander(v.id, v.mission, cible);
    return true;
  }
  // clic droit (ou appui long) sur une place, notre agent choisi : il y va
  contexte(e) {
    const s = this.ui.sel, a = s?.kind === 'agent' && this.get(s.id);
    if (!this.mien(a) || e.hit?.kind !== 'node') return false;
    this.cmd('deplacer', { agent: a.id, node: e.hit.id });
    return true;
  }
  // la chance d'une mission sur une cible, avant l'ordre (sub « chance ») : montrée dans la fenêtre de l'agent
  demander(id, mission, cible) {
    this.essai = { id, mission, cible, attente: true };
    this.ui.renderPanel(true);
    this.cmd('chance', { agent: id, mission, cible }, false).then(r => {
      if (this.essai?.id !== id || this.essai.cible !== cible) return;
      this.essai = { id, mission, cible, ok: r.ok, chance: r.chance, msg: r.msg };
      this.ui.renderPanel(true);
    });
  }

  // ------------------------------------------------------------------ fenêtre d'un agent (ui.renderPanel)
  tete(a) {
    const col = this.ui.map.colors[a.proprio] || '#ccc', camp = this.R.factions[a.proprio]?.name || a.proprio;
    return `<div class="p-head">${ICONE_AGENT[a.type].replace('<svg', `<svg style="width:34px;height:34px;color:${col}"`)}<div><div class="p-title">${esc(a.nom)}</div>
      <div class="p-sub">${esc(this.nomType(a.type))}${this.mien(a) ? '' : ` de ${esc(camp)}`}, niveau ${a.niveau} <span style="color:var(--laiton-clair)">${'★'.repeat(a.niveau || 1)}</span></div></div></div>`;
  }
  traitsHtml(a) {
    const T = this.R.agent_traits || {};
    if (!a.traits?.length) return '<p class="muted small">Aucun trait encore : chaque niveau gagné en apporte un.</p>';
    return `<div class="chips">${a.traits.map(t => `<span class="chip" title="${esc(T[t]?.desc || '')}">${esc(T[t]?.nom || t)}</span>`).join('')}</div>
      <ul class="small" style="margin:4px 0 0;padding-left:18px">${a.traits.map(t => `<li><b>${esc(T[t]?.nom || t)}</b> : ${esc(T[t]?.desc || '')}</li>`).join('')}</ul>`;
  }
  posteTxt(a) {
    const m = a.mission, M = this.R.MISSIONS?.[m?.type];
    return m ? `${esc(M?.nom || m.type)} à ${esc(this.nomCible(m.cible))}${m.tours ? ` depuis ${m.tours} mois` : ''}` : '';
  }
  panneau(id) {
    const a = this.get(id);
    if (!a) return [null, ''];
    if (!this.mien(a)) return this.etrangerHtml(a);
    const R = this.R, MI = R.MISSIONS || {}, A = R.AGENTS[a.type];
    const ou = a.mission ? `En poste : ${this.posteTxt(a)}` : a.chemin?.length ? `En route vers ${esc(this.nomPlace(a.dest))}${a.mp ? `, encore ${String(a.mp).replace('.', ',')} jours de route ce tour` : ' : il repartira au prochain tour'}`
      : a.at_node != null ? `À ${esc(this.nomPlace(a.at_node))}` : 'En chemin';
    const prochain = XP[a.niveau] ?? null;
    let h = this.tete(a) + `<div class="p-state">${ou}</div>
      <dl class="kv"><dt>Expérience</dt><dd>${a.xp ?? 0}${prochain != null ? ` <span class="muted small">(niveau ${a.niveau + 1} à ${prochain})</span>` : ' <span class="muted small">(niveau maximal)</span>'}</dd>
      ${A.cache ? `<dt>Discrétion</dt><dd>${a.cache ? 'caché' : '<span style="color:#ff9a85">démasqué</span>'}</dd>` : ''}
      ${a.repos ? `<dt>Repos</dt><dd>se remet de sa mission : il agira ${a.repos > 1 ? `dans ${a.repos} tours` : 'au prochain tour'}</dd>` : ''}
      <dt>Entretien</dt><dd>${A.entretien} livres par mois</dd></dl>
      <div class="section-t">Traits</div>${this.traitsHtml(a)}`;
    // missions possibles d'ici (vue du moteur), avec leur chance
    const poss = a.possibles || [];
    h += `<div class="section-t">Missions possibles</div>`;
    h += poss.length ? `<div class="btns">${poss.map(p => {
      const M = MI[p.mission] || {}, pc = Math.round(p.chance * 100);
      return `<button class="btn${M.poste ? '' : pc >= 60 ? ' primary' : ''}" data-act="ag-mission" data-id="${esc(a.id)}" data-v="${esc(p.mission)}" data-c="${esc(String(p.cible))}" title="${esc(M.desc || '')}">${esc(M.nom || p.mission)} : ${esc(this.nomCible(p.cible))}
        <small>${M.poste ? 'poste (réussite assurée)' : `${pc} % de réussite`} — ${esc(M.desc || '')}</small></button>`;
    }).join('')}</div>`
      : `<p class="muted small">${a.mission ? 'En poste : quittez le poste pour une autre mission.' : a.chemin?.length ? 'En route : il agira une fois arrivé dans une place.' : a.repos ? 'Il se remet de sa dernière mission.' : 'Rien à faire ici : menez-le dans une place (la sienne pour un poste, une place étrangère pour espionner, saboter…), près d’une armée ou d’un agent étranger.'}</p>`;
    // une autre cible : la chance demandée au moteur avant l'ordre
    const miens = Object.entries(MI).filter(([, M]) => M.agent === a.type);
    const e = this.essai?.id === a.id ? this.essai : null;
    h += `<details class="small"${e ? ' open' : ''}><summary>Viser une autre cible…</summary><div class="btns">${miens.map(([k, M]) =>
      `<button class="btn" data-act="ag-viser" data-id="${esc(a.id)}" data-v="${esc(k)}" title="${esc(M.desc)}">${esc(M.nom)}<small>${esc(M.desc)}</small></button>`).join('')}</div>`;
    if (e) {
      const M = MI[e.mission] || {};
      h += e.attente ? '<p class="muted small">Chance demandée…</p>'
        : `<div class="${e.ok ? '' : 'warnline'}" style="margin-top:6px">${esc(M.nom || e.mission)} : ${esc(this.nomCible(e.cible))} — ${e.ok ? `<b>${Math.round(e.chance * 100)} %</b> de réussite` : esc(e.msg || 'impossible')}</div>
          ${e.ok ? `<div class="btns"><button class="btn primary" data-act="ag-mission" data-id="${esc(a.id)}" data-v="${esc(e.mission)}" data-c="${esc(String(e.cible))}">Donner l’ordre</button></div>` : ''}`;
    }
    h += '</details>';
    // ordres
    const b = [`<button class="btn" data-act="ag-deplacer" data-id="${esc(a.id)}">Se déplacer…<small>touchez une place (ou clic droit sur la carte)</small></button>`];
    if (a.mission) b.push(`<button class="btn" data-act="ag-annuler" data-id="${esc(a.id)}">Quitter le poste</button>`);
    else if (a.chemin?.length) b.push(`<button class="btn" data-act="ag-annuler" data-id="${esc(a.id)}">S’arrêter à la prochaine place</button>`);
    h += `<div class="section-t">Ordres</div><div class="btns">${b.join('')}<button class="btn" data-act="center">Centrer la carte</button></div>
      <p class="muted small">${esc(A.desc)} Une mission par tour ; un échec peut coûter l’agent (pris : incident diplomatique).</p>`;
    return [h, JSON.stringify([a, e])];
  }
  // un agent étranger : ce qu'on en voit, et les missions de nos agents qui peuvent le viser
  etrangerHtml(a) {
    const MI = this.R.MISSIONS || {}, A = this.R.AGENTS[a.type] || {};
    let h = this.tete(a);
    h += `<div class="p-state">${a.mission ? `En poste : ${this.posteTxt(a)}` : 'Agent étranger'}${A.cache && !a.cache ? ' — démasqué' : ''}</div>
      <p class="small">${esc(A.desc || '')}</p><div class="section-t">Traits</div>${this.traitsHtml(a)}`;
    const contre = this.liste().filter(b => this.mien(b)).flatMap(b => (b.possibles || []).filter(p => p.cible === a.id).map(p => [b, p]));
    h += `<div class="section-t">Vos agents</div>`;
    h += contre.length ? `<div class="btns">${contre.map(([b, p]) => {
      const M = MI[p.mission] || {};
      return `<button class="btn" data-act="ag-mission" data-id="${esc(b.id)}" data-v="${esc(p.mission)}" data-c="${esc(a.id)}" title="${esc(M.desc || '')}">${esc(M.nom || p.mission)} : ${esc(b.nom)} (${esc(this.nomType(b.type).toLowerCase())})
        <small>${Math.round(p.chance * 100)} % de réussite — ${esc(M.desc || '')}</small></button>`;
    }).join('')}</div>`
      : '<p class="muted small">Aucun de vos agents ne peut le viser d’ici : un gentilhomme le provoque en duel (contre un gentilhomme), un espion l’assassine, un prêtre le dénonce dans une de vos places (à moins de 6 km, dans une place).</p>';
    h += `<div class="btns"><button class="btn" data-act="center">Centrer la carte</button></div>`;
    return [h, JSON.stringify([a, contre.map(([b, p]) => [b.id, p.mission, p.chance])])];
  }

  // ------------------------------------------------------------------ recrutement (ui.nodePanel, place à soi)
  recrutementHtml(gn, ns) {
    const R = this.R, st = this.st;
    if (!R.AGENTS) return '';
    const nomBat = (k, l) => R.cities?.chains[k] ? this.ui.slotName(gn, k, l) : k;
    const cartes = (R.agent_ordre || Object.keys(R.AGENTS)).map(t => {
      const A = R.AGENTS[t], c = st.agents_camp?.[t] || { n: 0, plafond: 1 }, { ok, why } = recrue(R, st, gn, ns, t, nomBat);
      return `<button class="btn unit-card" data-act="ag-recruter" data-v="${esc(t)}" ${ok ? '' : 'disabled'} title="${esc(why || A.desc)}">
        ${ICONE_AGENT[t]}<span class="un">${esc(A.nom)} <span class="muted" style="font-weight:400">(${c.n} / ${c.plafond})</span></span>
        <span class="uc">${A.cout} livres, ${partTour(A.jours)}, entretien ${A.entretien} livres par mois${why ? ` — ${esc(why)}` : ''}</span></button>`;
    }).join('');
    return `<div class="section-t">Former un agent</div><div class="units-grid">${cartes}</div>`;
  }
  // les agents dans une place (tout panneau de place) : de quoi les choisir
  dansPlaceHtml(id) {
    const l = this.liste().filter(a => a.at_node === id);
    if (!l.length) return '';
    return `<div class="section-t">Agents dans la place</div><div class="btns">${l.map(a => `<button class="btn" data-act="ag-voir" data-v="${esc(a.id)}">${ICONE_AGENT[a.type].replace('<svg', `<svg style="width:16px;height:16px;vertical-align:-3px;margin-right:4px;color:${this.ui.map.colors[a.proprio] || '#ccc'}"`)}${esc(a.nom)}<small>${esc(this.nomType(a.type))}${this.mien(a) ? '' : `, ${esc(this.R.factions[a.proprio]?.name || a.proprio)}`}${a.mission ? ` — ${esc(this.R.MISSIONS?.[a.mission.type]?.nom || '')}` : ''}</small></button>`).join('')}</div>`;
  }

  // ------------------------------------------------------------------ actions (ui.action, data-act="ag-…")
  action(act, d) {
    switch (act) {
      case 'ag-recruter': this.cmd('recruter', { node: this.ui.sel.id, type: d.v }); break;
      case 'ag-voir': this.ui.select({ kind: 'agent', id: d.v }); break;
      case 'ag-deplacer': this.viser(d.id, 'deplacer', null, 'Touchez la place où l’envoyer.'); break;
      case 'ag-viser': this.viser(d.id, 'cible', d.v, `${this.R.MISSIONS[d.v]?.nom || d.v} : touchez la cible (une place, une armée ou un agent).`); break;
      case 'ag-annuler': this.cmd('annuler', { agent: d.id }); break;
      case 'ag-mission': this.mission(d.id, d.v, /^\d+$/.test(d.c) ? +d.c : d.c); break;
      default: return false;
    }
    return true;
  }
  // l'ordre de mission ; une mission jouée sur-le-champ : sa scène, puis son résultat (bandeau ; le journal du moteur le garde) ;
  // la scène se joue là où se tient notre agent (sur un hexagone dégagé près de la place, la cible à portée)
  async mission(id, mission, cible) {
    const a = this.get(id);
    if (!a) return;
    const lieu = this.ou(a), autre = this.get(cible)?.proprio
      ?? (typeof cible === 'number' ? this.st.nodes[cible]?.o : this.ui.armyById(cible)?.o);
    const poste = this.R.MISSIONS[mission]?.poste;
    this.essai = null;
    // shortcut: pendant la mission, tout bandeau « espion » du journal est tu (ui.onEvent), pas seulement le sien
    this.enCours = true;
    const r = await this.cmd('mission', { agent: id, mission, cible }, false);
    if (!r.ok) { this.enCours = false; this.ui.toast(r.msg || 'Ordre refusé.', 'bad'); return; }
    const is = issueMission(mission, r.msg, a.nom), C = this.ui.map.colors;
    const nous = C[a.proprio] || '#3b6fd1', eux = C[autre] || '#8d8a7a';
    const ms = is ? this.jouer({ id, type: is.type, x: lieu[0], y: lieu[1], reussite: is.reussite, couleurs: [nous, eux],
      agent: is.eux ? this.get(cible)?.type || 'espion' : a.type }) : 0;
    const bon = poste || !/^Échec/.test(r.msg) && (!is || is.reussite);
    setTimeout(() => { this.enCours = false; this.ui.toast(r.msg, bon ? 'good' : 'bad'); }, ms ? ms * 0.8 : 300);
  }
  // la scène de la mission sur le plateau (hex/agents.js) ; la carte s'en approche d'abord si les figurines n'y sont pas (de loin,
  // elle serait trop petite ; déjà de près, la vue ne bouge pas : rebâtir le plateau ferait sauter des images de la scène) ;
  // rend sa durée (ms), 0 sans plateau
  jouer(o) {
    const P = this.plateau, m = this.ui.map;
    if (!P || !m.ambient?.on) return 0;
    const [sx, sy] = m.toScreen(o.x, o.y), z = Math.max(m.cam.z, 30), loin = !P.pres || sx < 0 || sy < 0 || sx > m.vw || sy > m.vh;
    if (!loin) return P.scene(o);
    m.moveTo(o.x, o.y, z);
    const att = 700;   // (le plateau rebâtit sa fenêtre autour de la nouvelle vue avant d'y poser la scène)
    setTimeout(() => { const p = P.pos(o.id); P.scene(p ? { ...o, x: p[0], y: p[1] } : o); }, att);   // (l'agent posé de près, s'il est encore là)
    return att + 4000;
  }
  // un événement du journal (ui.onEvent) : un de nos diplomates expulsé, sa scène (raccompagné à sa voiture par les gardes de la
  // place) si le joueur en est témoin, la place de près à l'écran ; la vue ne bouge pas pour lui. Rend la durée (ms), 0 sinon.
  temoin(ev) {
    const nom = expulse(ev), P = this.plateau, m = this.ui.map;
    if (!nom || !P?.pres || !m.ambient?.on || ev.x == null) return 0;
    const a = (this.st?.agents || []).find(x => x.nom === nom && x.proprio === this.st.me?.code), [x, y] = a ? this.ou(a) : [ev.x, ev.y];
    const [sx, sy] = m.toScreen(x, y);
    if (sx < 0 || sy < 0 || sx > m.vw || sy > m.vh) return 0;
    const C = m.colors, hote = this.st.nodes?.[a?.at_node]?.o;
    return P.scene({ id: a?.id, type: 'expulsion', x, y, reussite: false, couleurs: [C[this.st.me.code] || '#3b6fd1', C[hote] || '#8d8a7a'], agent: 'diplomate' });
  }
}
