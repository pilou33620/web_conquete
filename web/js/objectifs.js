// Les objectifs de campagne côté page (SPEC-OBJECTIFS.md) : le choix de la campagne à l'écran de départ (courte, longue,
// sans fin), la fenêtre « Objectifs » (villes et places à tenir, date limite, épisodes en cours et passés), ouverte en
// touchant la date de la barre du haut ou depuis le menu, l'annonce des épisodes, « Continuer la partie » après une
// victoire par les objectifs.
// Contrat du moteur : st.objectifs = {campagne, etat, fin, jours, villes, villes_min, places [{id, nom, ok}], remplis,
// episodes [{id, titre, texte, etat, jusqu, debut, fin, tn, conds [{txt, ok}], gain [], perte []}]} (absent : sans fin) ;
// st.over.objectifs ; événements du journal {kind: 'objectif', issue: 'debut' | 'reussi' | 'echoue'} ; commande
// {cmd: 'objectifs', sub: 'continuer'} ; /api/new reçoit {campagne}.
import { esc } from './battle/formes.js';

export const CAMPAGNES = [['courte', 'Courte'], ['longue', 'Longue'], ['sans_fin', 'Sans fin']];

// la date limite d'une campagne qui commence en `annee` (moteur : objectifs.rs date_limite)
export function anneeLimite(campagne, annee) {
  return campagne === 'courte' ? annee + 21 : campagne === 'longue' ? Math.min(annee + 51, 1900) : 1900;
}

// « 12 ans et 3 mois », « 5 mois », « moins d'un mois »
export function duree(jours) {
  const ans = Math.floor(jours / 365.25), mois = Math.floor((jours - ans * 365.25) / 30.44);
  const a = ans ? `${ans} an${ans > 1 ? 's' : ''}` : '', m = mois ? `${mois} mois` : '';
  return a && m ? `${a} et ${m}` : a || m || 'moins d’un mois';
}

const marque = ok => `<span class="ob-marque ${ok ? 'ok' : 'non'}" aria-label="${ok ? 'rempli' : 'à faire'}">${ok ? '✓' : '✗'}</span>`;

export class Objectifs {
  constructor(ui) {
    this.ui = ui;
    this.campagne = 'longue';   // le choix proposé à l'écran de départ (voir SPEC-OBJECTIFS.md)
  }
  get st() { return this.ui.st; }

  // l'écran de départ : la ligne du choix et ce qu'il veut dire pour le début choisi
  startHtml(annee) {
    const btns = CAMPAGNES.map(([k, l]) => `<button class="${k === this.campagne ? 'on' : ''}" data-act="ob-camp" data-v="${k}" aria-pressed="${k === this.campagne}">${l}</button>`).join('');
    const fin = anneeLimite(this.campagne, annee || 1790);
    const txt = {
      courte: `Une vingtaine d’années, jusqu’au 1er janvier ${fin} : tenir un nombre de villes, dont votre capitale et quelques places voisines. Des épisodes historiques proposent des missions.`,
      longue: `Jusqu’au 1er janvier ${fin} : des objectifs plus larges, les places que votre pays a toujours convoitées. Des épisodes historiques proposent des missions.`,
      sans_fin: 'Jusqu’en 1900 : le plus prestigieux l’emporte, ou celui qui prend toutes les capitales. Ni date limite ni épisodes.',
    }[this.campagne];
    return `<div class="row"><span class="lab">Campagne</span><span class="seg" role="group" aria-label="Campagne">${btns}</span></div><p class="muted small start-era">${txt}</p>`;
  }

  action(act, d) {
    if (act === 'ob-camp') { this.campagne = d.v; this.ui.renderStart(); }
    else if (act === 'ob-continuer') {
      this.ui.cmd({ cmd: 'objectifs', sub: 'continuer' }).then(r => { if (r && r.ok) this.ui.closeModal(); });
    }
  }

  // un épisode commence, réussit ou échoue : un avis ; au début, la fenêtre s'ouvre si rien d'autre n'est ouvert
  onEvent(ev) {
    if (ev.kind !== 'objectif') return;
    this.ui.toast(ev.text, ev.issue === 'reussi' ? 'good' : ev.issue === 'echoue' ? 'bad' : '');
    if (ev.issue === 'debut' && !this.ui.modal && !this.st?.over) this.ui.openModal('objectifs');
  }

  // l'écran de fin : la victoire par les objectifs se poursuit si le joueur le veut
  finBouton(o) {
    return o.objectifs && o.result === 'victoire' ? '<button class="btn" data-act="ob-continuer">Continuer la partie</button>' : '';
  }

  episodeHtml(e) {
    const conds = e.conds.map(c => `<li>${marque(c.ok)}<span>${esc(c.txt)}</span></li>`).join('');
    const quand = e.jusqu ? `À tenir jusqu’au ${esc(e.fin)}` : `Avant le ${esc(e.fin)}`;
    return `<div class="ob-ep"><div class="ob-ep-t"><b>${esc(e.titre)}</b> <span class="muted small">depuis le ${esc(e.debut)}</span></div>
      <p class="small" style="margin:2px 0 4px">${esc(e.texte)}</p><ul class="ob-liste">${conds}</ul>
      <p class="small" style="margin:4px 0 0">${quand} (${e.tn} ${e.tn > 1 ? 'tours' : 'tour'}).
      ${e.gain.length ? ` Récompense : ${esc(e.gain.join(', '))}.` : ''}${e.perte.length ? ` <span class="ob-perte">En cas d’échec : ${esc(e.perte.join(', '))}.</span>` : ''}</p></div>`;
  }

  modal() {
    const st = this.st, o = st.objectifs;
    if (!o) {
      const html = `<h2 class="m-title" id="m-title">Objectifs</h2><p class="m-sub">Partie sans fin, jusqu’en 1900.</p>
        <p>Le 1er janvier 1900, le plus prestigieux l’emporte (classement dans le menu de la partie). Prendre toutes les capitales, ou obtenir la soumission de leurs pays, donne la victoire plus tôt ; perdre la vôtre, c’est la défaite.</p>
        <p class="muted small">Les campagnes courte et longue, avec leurs objectifs et leurs épisodes historiques, se choisissent à l’écran de départ d’une nouvelle partie.</p>`;
      return [html, 'sans-fin'];
    }
    const nodes = this.ui.md.nodes;
    const places = o.places.map(p => { const n = nodes[p.id]; return `<li>${marque(p.ok)}<span>${n ? `<button class="linkish" data-act="goto" data-x="${n.x}" data-y="${n.y}">${esc(p.nom)}</button>` : esc(p.nom)}${p.id === o.places[0].id ? ' <span class="muted small">(votre capitale)</span>' : ''}</span></li>`; }).join('');
    const etat = { gagne: 'Objectifs remplis : victoire !', continue: 'Objectifs remplis : la campagne continue jusqu’en 1900.', perdu: 'Date limite passée : objectifs manqués.' }[o.etat];
    const enCours = o.episodes.filter(e => e.etat === 'en_cours'), passes = o.episodes.filter(e => e.etat !== 'en_cours');
    const html = `<h2 class="m-title" id="m-title">Objectifs</h2>
      <p class="m-sub">Campagne ${o.campagne === 'courte' ? 'courte' : 'longue'} : ${o.etat === 'en_cours' ? `remplir les objectifs avant le ${esc(o.fin)} (encore ${duree(o.jours)}).` : esc(etat)}</p>
      <h3 class="section-t">Victoire</h3>
      <div class="row" style="justify-content:space-between"><span>${marque(o.villes >= o.villes_min)} Villes tenues</span><b>${o.villes} / ${o.villes_min}</b></div>
      <div class="bar ${o.villes >= o.villes_min ? 'green' : ''}"><i style="width:${Math.min(100, Math.round(100 * o.villes / o.villes_min))}%"></i></div>
      <p class="muted small" style="margin:4px 0">Capitales et villes à vous (sans les villages ni les forts). Dont ces places :</p>
      <ul class="ob-liste">${places}</ul>
      <p class="muted small">Tout rempli en même temps : la victoire (vous pourrez continuer). À la date limite sans les objectifs : la défaite.</p>
      <h3 class="section-t">Épisodes en cours</h3>
      ${enCours.map(e => this.episodeHtml(e)).join('') || '<p class="muted">Aucun pour l’instant : l’histoire en proposera au fil des années.</p>'}
      ${passes.length ? `<h3 class="section-t">Épisodes passés</h3><ul class="ob-liste">${passes.map(e => `<li>${marque(e.etat === 'reussi')}<span><b>${esc(e.titre)}</b> <span class="muted small">(${e.etat === 'reussi' ? 'mission accomplie' : 'mission manquée'}, ${esc(e.debut)})</span></span></li>`).join('')}</ul>` : ''}`;
    return [html, JSON.stringify([o.etat, o.villes, o.places.map(p => p.ok), o.episodes.map(e => [e.id, e.etat, e.tn, e.conds.map(c => c.ok)]), Math.floor(o.jours / 30)])];
  }
}
