// Banc des cartes d'unité (SPEC-UNITES.md, web/js/unites-fiche.js et ui.js) : chevrons, forces et faiblesses, fiche,
// cartes des régiments et du recrutement.
//
// POURQUOI CE BANC EXISTE. La fiche d'une unité ne se voit qu'au survol ou au toucher d'une carte : un chiffre faux
// (coût, entretien, chevrons) ou un nom non échappé passerait inaperçu en jouant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installer } from './dom.mjs';

installer();
const JS = join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'js');
const charger = f => import(pathToFileURL(join(JS, f)).href);
const { chevrons, chevronsSvg, forcesFaiblesses, terrains, ficheHtml } = await charger('unites-fiche.js');
const { UI } = await charger('ui.js');

const UNITS = {
  ligne: { name: 'Infanterie de ligne', short: 'Ligne', base: 'ligne', cls: 'inf', men: 300, speed: 22, power: 1, cost: { livres: 150, armes: 40, recrues: 300 },
    upkeep_v: 0.6, upkeep_l: 1, terrain: { Plaine: 1, Forêt: 0.9 } },
  cavalerie: { name: 'Cavalerie', short: 'Cavalerie', base: 'cavalerie', cls: 'cavalerie', men: 200, speed: 40, power: 1.35, cost: { livres: 260 },
    upkeep_v: 1.1, upkeep_l: 1.6, terrain: { Plaine: 1.4, Forêt: 0.55 } },
  cosaques: { name: 'Cosaques <b>', short: 'Cosaques', base: 'cavalerie', cls: 'cavalerie', camps: ['RU'], men: 200, speed: 50, power: 1.05, cost: { livres: 140 },
    upkeep_v: 0.9, upkeep_l: 0.9, morale0: -5, irregulier: true, desc: 'Cavaliers des steppes.', terrain: { Plaine: 1.25, Forêt: 0.7 } },
  garde_pied: { name: 'Gardes à pied', short: 'Gardes', base: 'ligne', cls: 'inf', men: 240, speed: 22, power: 1.7, cost: { livres: 420 }, upkeep_v: 0.8,
    upkeep_l: 2.6, xp0: 50, morale0: 20, max: 2, capitale: true, terrain: {} },
};
const RULES = { units: UNITS, chevrons: [10, 25, 40, 60, 80], chevron_moral: 0.05, factions: { RU: { name: 'Empire de Russie' } } };

test('chevrons : un par seuil atteint, de 0 à 5', () => {
  assert.deepEqual([0, 9, 10, 25, 39, 40, 60, 80, 100].map(x => chevrons(x)), [0, 0, 1, 2, 2, 3, 4, 5, 5]);
  assert.equal(chevronsSvg(0), '');
  assert.equal((chevronsSvg(3).match(/<path/g) || []).length, 3);
  assert.match(chevronsSvg(1), /aria-label="1 chevron"/);
});

test('forces et faiblesses d’une variante, comparée à sa famille', () => {
  const { forces, faiblesses } = forcesFaiblesses(UNITS, 'cosaques');
  assert.ok(forces.some(f => /Plus rapide \(\+25 %\)/.test(f)), forces.join(' | '));
  assert.ok(forces.some(f => /Moins cher/.test(f)) && forces.some(f => /sans bâtiment/.test(f)));
  assert.ok(faiblesses.some(f => /Frappe moins fort que sa famille/.test(f)) && faiblesses.some(f => /Moral fragile/.test(f)));
  const g = forcesFaiblesses(UNITS, 'garde_pied');
  assert.ok(g.forces.some(f => /3 chevrons/.test(f)) && g.forces.some(f => /Moral élevé/.test(f)));
  assert.deepEqual(terrains(UNITS.cosaques), { bons: ['Plaine ×1,25'], mauvais: ['Forêt ×0,7'] });
});

test('la fiche : nom échappé, camp, effectif, chevrons et entretien', () => {
  const h = ficheHtml(RULES, 'cosaques', { reg: [null, 'cosaques', 150, 200, 42, 70], camps: RULES.factions, costHtml: c => `${c.livres} livres` });
  assert.ok(h.includes('Cosaques &lt;b&gt;') && !h.includes('Cosaques <b>'));
  assert.match(h, /Régiment national : Empire de Russie/);
  assert.match(h, /150 \/ 200/);
  assert.match(h, /3 chevrons \(puissance \+17 %, pertes de moral −15 %\)/);
  assert.match(h, /1,8 livres, 1,8 vivres \/j/);   // (0,9 pour cent hommes, 200 hommes)
  assert.match(h, /140 livres/);
  const g = ficheHtml(RULES, 'garde_pied', {});
  assert.match(g, /Garde : levée à la capitale/);
  assert.match(g, /2 régiments au plus/);
  assert.equal(ficheHtml(RULES, 'inconnue'), '');
});

test('cartes des régiments : chevrons dessinés, fiche au survol et coin « i »', () => {
  const ui = Object.create(UI.prototype);
  ui.rules = RULES;
  ui.checked = new Set();
  const h = ui.cardsHtml([['r1', 'cosaques', 150, 200, 42, 70, 1], ['r2', 'ligne', 300, 300, 0, 80, 1]], 'RU', true);
  assert.match(h, /data-fiche="cosaques" data-freg="150,200,42,70"/);
  assert.equal((h.match(/class="chev"/g) || []).length, 1, 'la recrue n’a pas de chevron');
  assert.equal((h.match(/data-act="ufiche"/g) || []).length, 2);
  assert.match(h, /class="cu  nat"|class="cu nat"/);
});
