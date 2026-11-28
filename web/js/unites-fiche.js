// Cartes d'unité (SPEC-UNITES.md) : chevrons d'expérience, forces et faiblesses d'une unité, et sa fiche, montrée au
// survol (souris) ou au toucher du coin « i » (téléphone, tablette). Rien ici ne touche au DOM : ui.js pose la fiche.
import { esc } from './battle/formes.js';

const SEUILS = [10, 25, 40, 60, 80];   // (rules.chevrons, envoyé par le serveur : R::CHEVRONS)
const nb = n => (Math.round(n * 100) / 100).toLocaleString('fr-FR');
const pct = k => `${k > 1 ? '+' : '−'}${Math.round(Math.abs(k - 1) * 100)} %`;

// nombre de chevrons d'un régiment (0 à 5) selon son expérience
export function chevrons(xp, seuils = SEUILS) {
  return seuils.filter(s => xp >= s).length;
}

// les chevrons dessinés, de bas en haut (rien sans chevron)
export function chevronsSvg(n, titre = '') {
  if (!n) return '';
  const traits = Array.from({ length: n }, (_, i) => `<path d="M2 ${17 - i * 3.2}l5-3.4 5 3.4"/>`).join('');
  return `<svg class="chev" viewBox="0 0 14 19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${n} chevron${n > 1 ? 's' : ''}">${titre ? `<title>${esc(titre)}</title>` : ''}${traits}</svg>`;
}

// forces et faiblesses d'une unité, comparée à sa famille (la ligne pour une famille) : deux listes de textes courts
export function forcesFaiblesses(units, type) {
  const u = units[type], f = [], w = [];
  if (!u) return { forces: f, faiblesses: w };
  const b = units[u.base && u.base !== type ? u.base : 'ligne'] || u;
  const ref = u.base && u.base !== type ? 'sa famille' : 'la ligne';
  const cmp = (k, plus, moins, seuil = 0.03) => {
    const r = (u[k] || 0) / (b[k] || 1);
    if (r > 1 + seuil) (k === 'cost' ? w : f).push(`${plus} (${pct(r)})`);
    else if (r < 1 - seuil) (k === 'cost' ? f : w).push(`${moins} (${pct(r)})`);
  };
  if (b !== u) {
    cmp('power', `Frappe plus fort que ${ref}`, `Frappe moins fort que ${ref}`);
    cmp('speed', 'Plus rapide', 'Plus lent');
    const c = (u.cost?.livres || 0) / (b.cost?.livres || 1);
    if (c < 0.97) f.push(`Moins cher (${pct(c)} de livres)`); else if (c > 1.03) w.push(`Plus cher (${pct(c)} de livres)`);
    if ((u.men || 0) > (b.men || 0)) f.push(`Plus nombreux (${u.men} hommes)`);
  }
  if ((u.morale0 || 0) > 0) f.push(`Moral élevé (+${u.morale0})`);
  if ((u.morale0 || 0) < 0) w.push(`Moral fragile (${u.morale0})`);
  if (u.moral_k && u.moral_k < 1) f.push(`Plie plus tard sous le feu (${pct(u.moral_k)} de pertes de moral)`);
  if ((u.xp0 || 0) >= 10) f.push(`Levés aguerris (${chevrons(u.xp0)} chevron${chevrons(u.xp0) > 1 ? 's' : ''})`);
  if (u.irregulier) f.push('Levés sans bâtiment');
  if (u.amphibie) f.push('Débarquent et passent les fleuves sans rien perdre');
  if (u.cols) f.push('S’usent peu en montagne');
  if (u.garrison_only) w.push('Ne quittent pas leur ville');
  return { forces: f, faiblesses: w };
}

// terrains où l'unité vaut nettement plus ou moins que d'ordinaire
export function terrains(u) {
  const t = Object.entries(u?.terrain || {});
  return { bons: t.filter(([, k]) => k >= 1.15).map(([n, k]) => `${n} ×${nb(k)}`), mauvais: t.filter(([, k]) => k <= 0.8).map(([n, k]) => `${n} ×${nb(k)}`) };
}

// La fiche d'une unité. o : { reg: [id, type, n, max, xp, moral…] ou null, cost : coût pour le joueur (sinon celui des
// règles), days : délai de levée (texte), costHtml(cost), per(v) et perU (par jour ou par tour), camps : rules.factions }
export function ficheHtml(rules, type, o = {}) {
  const U = rules.units, u = U[type];
  if (!u) return '';
  const r = o.reg, seuils = rules.chevrons || SEUILS, per = o.per || (v => v), perU = o.perU || '/j';
  const ch = r ? chevrons(r[4], seuils) : chevrons(u.xp0 || 0, seuils);
  const { forces, faiblesses } = forcesFaiblesses(U, type), { bons, mauvais } = terrains(u);
  const fam = u.base && u.base !== type ? U[u.base] : null;
  const tags = [];
  if (u.camps) tags.push(`Régiment national : ${u.camps.map(c => esc(o.camps?.[c]?.name || c)).join(', ')}`);
  if (u.capitale) tags.push('Garde : levée à la capitale');
  if (u.max) tags.push(`${u.max} régiment${u.max > 1 ? 's' : ''} au plus`);
  const ligne = (t, v) => v ? `<dt>${t}</dt><dd>${v}</dd>` : '';
  const moralK = Math.round(ch * (rules.chevron_moral ?? 0.05) * 100);
  return `<div class="uf-t">${esc(u.name)}</div>${fam ? `<div class="uf-s">Variante : ${esc(fam.short)}${tags.length ? ' · ' + tags.join(' · ') : ''}</div>` : tags.length ? `<div class="uf-s">${tags.join(' · ')}</div>` : ''}
    ${u.desc ? `<p class="uf-d">${esc(u.desc)}</p>` : ''}<dl class="uf-kv">
    ${r ? ligne('Effectif', `${r[2]} / ${r[3]}`) + ligne('Moral', `${Math.round(r[5])}`) : ligne('Hommes', u.men)}
    ${ligne('Expérience', `${r ? Math.round(r[4]) : u.xp0 || 0}${ch ? ` · ${ch} chevron${ch > 1 ? 's' : ''} (puissance +${Math.round((r ? r[4] : u.xp0 || 0) / 2.5)} %, pertes de moral −${moralK} %)` : ''}`)}
    ${ligne('Puissance', `×${nb(u.power)}`)}${ligne('Vitesse', `${u.speed} km/j`)}
    ${ligne('Terrains', [bons.length ? 'à l’aise : ' + bons.join(', ') : '', mauvais.length ? 'gênés : ' + mauvais.join(', ') : ''].filter(Boolean).join(' ; '))}
    ${ligne('Coût', o.costHtml ? o.costHtml(o.cost || u.cost) : '')}${ligne('Délai', o.days != null ? o.days : '')}
    ${ligne('Entretien', `${nb(per(u.upkeep_l * u.men / 100))} livres, ${nb(per(u.upkeep_v * u.men / 100))} vivres ${perU}`)}</dl>
    ${forces.length ? `<div class="uf-f"><b>Forces</b> : ${forces.map(esc).join(' ; ')}.</div>` : ''}${faiblesses.length ? `<div class="uf-w"><b>Faiblesses</b> : ${faiblesses.map(esc).join(' ; ')}.</div>` : ''}`;
}
