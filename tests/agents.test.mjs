// Banc des agents côté page (SPEC-POLITIQUE, module 4, page P8) : node --test tests/
//
// POURQUOI CE BANC EXISTE. La réponse du moteur à une mission n'est qu'un message ({ok, msg}) : la page en déduit la scène à
// jouer et si elle est réussie. Un message lu de travers jouerait un duel gagné pour un duel perdu, ou un sabotage réussi pour
// un agent pris, sans que rien ne plante. Et le recrutement grisé doit dire la même raison que le moteur (agents::peut_recruter).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installer } from './dom.mjs';

installer();
const { issueMission, recrue, SCENE_MISSION, expulse } = await import('../web/js/agents.js');
const { SECOURS } = await import('../web/js/hex/agents.js');

test('chaque mission du moteur a sa scène de web_engine (et une de secours pour une bibliothèque 2.34)', () => {
  const v234 = new Set(['duel', 'sabotage', 'assassinat', 'espionnage', 'apaisement', 'diplomate', 'pris']);   // (TYPES_MISSION de la 2.34)
  const scenes = new Set([...v234, 'inciter', 'voler_tech', 'universite', 'denoncer', 'expulsion']);
  for (const m of ['espionner', 'saboter_remparts', 'saboter_batiment', 'saboter_armee', 'assassiner', 'inciter', 'duel', 'universite', 'voler_tech', 'apaiser', 'denoncer', 'ambassade']) {
    assert.ok(scenes.has(SCENE_MISSION[m]), m);
    assert.ok(v234.has(SECOURS[SCENE_MISSION[m]] || SCENE_MISSION[m]), `${m} (secours)`);
  }
  assert.ok(v234.has(SECOURS.expulsion));
  assert.deepEqual([SCENE_MISSION.inciter, SCENE_MISSION.voler_tech, SCENE_MISSION.universite, SCENE_MISSION.denoncer], ['inciter', 'voler_tech', 'universite', 'denoncer']);
});

test('un de nos diplomates expulsé : le journal du moteur (agents::mois)', () => {
  assert.equal(expulse({ kind: 'espion', text: 'Ambassade fermée à Londres : Jean Bel est expulsé.' }), 'Jean Bel');
  assert.equal(expulse({ kind: 'espion', text: 'Jean Bel quitte son poste à Londres.' }), null);
  assert.equal(expulse({ kind: 'diplo', text: 'Ambassade fermée à Londres : Jean Bel est expulsé.' }), null);
});

test('l’issue d’une mission d’après le message du moteur', () => {
  assert.deepEqual(issueMission('saboter_remparts', 'Sabotage réussi à Mont-de-Marsan.'), { type: 'sabotage', reussite: true });
  assert.deepEqual(issueMission('saboter_remparts', 'Échec : Jean Garat a été pris.'), { type: 'pris', reussite: false });
  assert.deepEqual(issueMission('assassiner', 'Échec : Jean Garat a été tué à Dax.'), { type: 'assassinat', reussite: false });
  assert.deepEqual(issueMission('espionner', 'Échec : Jean Garat s\'est échappé, démasqué.'), { type: 'espionnage', reussite: false });
  // au duel, le vainqueur est nommé le premier
  assert.equal(issueMission('duel', 'Duel : Paul Roux tue Jean Bel en duel.', 'Paul Roux').reussite, true);
  assert.equal(issueMission('duel', 'Duel : Jean Bel blesse Paul Roux ; il gardera la chambre deux tours.', 'Paul Roux').reussite, false);
  // dénoncer : notre prêtre désigne l'agent étranger (l'agent de la scène), les gardes l'emmènent ; manqué, il s'échappe ;
  // notre prêtre pris : « pris »
  assert.deepEqual(issueMission('denoncer', 'Jean Garat est arrêté.'), { type: 'denoncer', reussite: true, eux: true });
  assert.deepEqual(issueMission('denoncer', 'Échec : Paul Roux s\'est échappé, démasqué.'), { type: 'denoncer', reussite: false, eux: true });
  assert.deepEqual(issueMission('denoncer', 'Échec : Paul Roux a été pris.'), { type: 'pris', reussite: false });
  assert.deepEqual(issueMission('inciter', 'Agitation à Dax : des meneurs soulèvent la population.'), { type: 'inciter', reussite: true });
  assert.deepEqual(issueMission('voler_tech', 'Échec : Paul Roux a été tué à Dax.'), { type: 'voler_tech', reussite: false });
  assert.equal(issueMission('inconnue', 'x'), null);
});

test('recrutement : bâtiment, plafond, file, livres', () => {
  const R = { AGENTS: {
    espion: { cout: 120, batiments: [['douane', 1], ['port', 1], ['marche', 1]] },
    diplomate: { cout: 200, batiments: [['capitale', 1], ['douane', 3]] },
  } };
  const st = { me: { code: '33', res: { livres: 150 } }, agents_camp: { espion: { n: 0, plafond: 1 }, diplomate: { n: 0, plafond: 1 } } };
  const ville = { type: 'ville', dept: '33' }, cap = { type: 'capitale', dept: '33' };
  assert.deepEqual(recrue(R, st, ville, { slots: { douane: 1 } }, 'espion'), { ok: true, why: '' });
  assert.match(recrue(R, st, ville, { slots: {} }, 'espion').why, /^Il faut dans la place : douane ou port ou marche/);
  assert.match(recrue(R, st, ville, { slots: {} }, 'diplomate').why, /votre capitale/);
  assert.match(recrue(R, st, cap, { slots: {} }, 'diplomate').why, /Livres insuffisantes/);
  assert.match(recrue(R, st, ville, { slots: { douane: 1 }, q: [1, 2, 3, 4] }, 'espion').why, /File de production pleine/);
  st.agents_camp.espion.n = 1;
  assert.match(recrue(R, st, ville, { slots: { douane: 1 } }, 'espion').why, /^Plafond atteint \(1\)/);
});
