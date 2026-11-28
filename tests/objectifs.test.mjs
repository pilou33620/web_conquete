// Banc de la page des objectifs de campagne (web/js/objectifs.js, SPEC-OBJECTIFS) : node --test tests/
//
// La fenêtre « Objectifs » se lit dans un état écrit à la main (un épisode en cours, un passé), plus le choix de la
// campagne à l'écran de départ, l'annonce d'un épisode et le bouton « Continuer la partie » de l'écran de fin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installer } from './dom.mjs';

installer();
const { Objectifs, anneeLimite, duree } = await import('../web/js/objectifs.js');

function fausseUi(objectifs) {
  return {
    st: { objectifs, over: null }, md: { nodes: { 3: { x: 10, y: 20 }, 8: { x: 30, y: 40 } } },
    modal: null, toasts: [], ouvertes: [], rendus: 0,
    toast(t, k) { this.toasts.push([t, k]); }, openModal(k) { this.ouvertes.push(k); }, renderStart() { this.rendus++; },
  };
}
const OBJ = {
  campagne: 'courte', etat: 'en_cours', fin: '1er janvier 1811', jours: 4400, villes: 12, villes_min: 14,
  places: [{ id: 3, nom: 'Bordeaux', ok: true }, { id: 8, nom: 'Bergerac <24>', ok: false }], remplis: false,
  episodes: [
    { id: 'aq_patrie', titre: 'La patrie en danger', texte: 'Levez des bataillons.', etat: 'en_cours', jusqu: false, debut: '11 juillet 1792',
      fin: '11 juillet 1794', tn: 24, conds: [{ txt: 'Avoir 14 régiments (vous en avez 6)', ok: false }], gain: ['+400 recrues'], perte: ['prestige (histoire) −4'] },
    { id: 'aq_espagne', titre: 'La guerre d’Espagne', texte: '…', etat: 'echoue', jusqu: true, debut: '2 mai 1808', fin: '2 mai 1811', tn: 0, conds: [], gain: [], perte: [] },
  ],
};

test('dates limites et durées', () => {
  assert.equal(anneeLimite('courte', 1790), 1811);
  assert.equal(anneeLimite('longue', 1870), 1900);
  assert.equal(anneeLimite('sans_fin', 1700), 1900);
  assert.equal(duree(400), '1 an et 1 mois');
  assert.equal(duree(4400), '12 ans');
  assert.equal(duree(10), 'moins d’un mois');
});

test('la fenêtre des objectifs', () => {
  const ob = new Objectifs(fausseUi(OBJ));
  const [html] = ob.modal();
  assert.match(html, /Campagne courte : remplir les objectifs avant le 1er janvier 1811 \(encore 12 ans\)/);
  assert.match(html, /<b>12 \/ 14<\/b>/);
  assert.match(html, /Bergerac &lt;24&gt;/);   // (échappé)
  assert.match(html, /data-act="goto" data-x="30" data-y="40"/);
  assert.match(html, /Avant le 11 juillet 1794 \(24 tours\)/);
  assert.match(html, /Récompense : \+400 recrues/);
  assert.match(html, /En cas d’échec : prestige/);
  assert.match(html, /Épisodes passés.*La guerre d’Espagne.*mission manquée/s);
  // une partie sans fin
  const [sf, sig] = new Objectifs(fausseUi(undefined)).modal();
  assert.equal(sig, 'sans-fin');
  assert.match(sf, /Partie sans fin/);
});

test('le choix de la campagne, les annonces, la fin', () => {
  const ui = fausseUi(OBJ), ob = new Objectifs(ui);
  assert.equal(ob.campagne, 'longue');
  assert.match(ob.startHtml(1813), /class="on" data-act="ob-camp" data-v="longue"/);
  assert.match(ob.startHtml(1813), /1er janvier 1864/);
  ob.action('ob-camp', { v: 'courte' });
  assert.equal(ob.campagne, 'courte');
  assert.equal(ui.rendus, 1);
  assert.match(ob.startHtml(1813), /1er janvier 1834/);
  ob.onEvent({ kind: 'objectif', issue: 'debut', text: 'La patrie en danger…' });
  assert.deepEqual(ui.ouvertes, ['objectifs']);
  ob.onEvent({ kind: 'objectif', issue: 'reussi', text: 'Mission accomplie.' });
  assert.deepEqual(ui.toasts.at(-1), ['Mission accomplie.', 'good']);
  ob.onEvent({ kind: 'info', text: 'rien' });
  assert.equal(ui.toasts.length, 2);
  assert.match(ob.finBouton({ result: 'victoire', objectifs: true }), /ob-continuer/);
  assert.equal(ob.finBouton({ result: 'victoire' }), '');
  assert.equal(ob.finBouton({ result: 'defaite', objectifs: true }), '');
});
