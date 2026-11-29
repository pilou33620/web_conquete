# SPEC-UNITES : variété des unités

Demande du joueur (RESTE-A-FAIRE, section 6) : « Variété des unités (gardes, régiments nationaux, unités propres à
chaque pays, cartes d'unité, chevrons) ». Quatre volets : la Garde, les régiments nationaux, les chevrons, les cartes
d'unité dans la page.

## Principe : une variante d'une classe existante

Chaque unité nouvelle est une **variante** d'une sorte de régiment existante, sa **famille** (`base` dans
`R::UNITS`) : ligne, légère, grenadiers ou cavalerie. Elle en prend tout (classe `cls`, légèreté, bâtiment exigé,
technologie, arme de la bataille par stratégie, fiche chiffrée, figurine 3D, icône, uniforme des portraits) et n'en
change que ses chiffres : effectif, puissance, vitesse, terrains, moral, expérience de départ, coût, délai, entretien.
Toutes les unités ont désormais `base` (la leur pour les familles). Le moteur (`R::arme_de`, `fiche::stats`) et la page
(icônes, portraits, colonnes de la carte) lisent la famille là où ils lisaient le type.

Clés nouvelles d'une unité (`rules.rs`, toutes facultatives) :

| clé | sens |
|---|---|
| `base` | la famille (le type lui-même pour les familles) |
| `camps` | camps qui la lèvent, et seulement dans leurs terres d'origine (le `dept` du lieu parmi `camps`) |
| `max` | plafond par camp (régiments en service et en file) |
| `capitale` | ne se lève qu'à la capitale (au chef-lieu) |
| `irregulier` | levée sans bâtiment (pas de `UNIT_REQ` hérité de la famille) |
| `moral_k` | multiplie ce que les pertes ôtent à son moral (< 1 : plie plus tard) |
| `amphibie` | ni la pénalité du débarquement ni celle du franchissement d'un fleuve |
| `cols` | s'use peu en montagne et en collines, comme les chasseurs basques (`engine/prise.rs`) |

`UNIT_REQ` d'une variante : celui de sa famille, sauf `irregulier` ; la Garde a le sien.

## La Garde

La clé `garde` reste la Garde nationale (milice). La Garde d'élite :

| clé | famille | hommes | puissance | vitesse | coût (livres, armes, recrues, vivres) | entretien (vivres, livres /j) | xp, moral | règles |
|---|---|---|---|---|---|---|---|---|
| `garde_pied` Gardes à pied | grenadiers | 240 | 1,70 | 22 | 420, 60, 240 | 0,8 ; 2,6 | 50 ; +20 | capitale, école militaire 2, 2 au plus |
| `garde_cheval` Gardes à cheval | cavalerie | 200 | 1,85 | 38 | 480, 35, 200, 80 | 1,3 ; 2,8 | 50 ; +20, `moral_k` 0,7 | capitale, école militaire 2, 1 au plus |

Les Gardes à pied sont dans l'arme « grenadiers » (choc, assaut, moral de l'élite `GREN_MORAL`). La baïonnette
(technologie des grenadiers) est exigée des Gardes à pied.

## Régiments nationaux

Valeurs : puissance (ligne 1,0 ; légère 0,95 ; grenadiers 1,45 ; cavalerie 1,35), vitesse (ligne 22, légère 26,
cavalerie 40), coût en livres (ligne 150, légère 170, grenadiers 260, cavalerie 260). « irr. » : irrégulier.

| camp | clé : nom | famille | puissance, vitesse, livres | forces / faiblesses |
|---|---|---|---|---|
| FR | `grenadiers_cheval` : Grenadiers à cheval | cavalerie | 1,55 ; 36 ; 320 | charge lourde en plaine, moral +10 ; lents, chers |
| GB | `highlanders` : Highlanders (dès 1740) | ligne | 1,15 ; 24 ; 190 | charge, moral +10, collines et montagne, `cols` |
| PR | `hussards_mort` : Hussards de la Mort (dès 1741) | cavalerie | 1,30 ; 46 ; 240 | très rapides, moral +15, moins gênés en forêt ; moins lourds |
| PR | `grenadiers_potsdam` : Grands Grenadiers de Potsdam (jusqu'en 1740) | grenadiers | 1,65 ; 20 ; 340 | la plus forte infanterie ; lents, hors de prix, 2 au plus |
| RU | `cosaques` : Cosaques | cavalerie, irr. | 1,05 ; 50 ; 140 | très rapides, bon marché, steppe et lande ; moral −5, perdus en forêt et marais |
| AU | `grenzer` : Grenzer et pandours | légère, irr. | 1,00 ; 26 ; 140 | 280 hommes, forêt et montagne, `cols`, bon marché |
| ES | `miquelets` : Miquelets catalans | légère, irr. | 0,90 ; 28 ; 110 | montagne, `cols`, bon marché ; faibles en plaine |
| NL | `mariniers` : Mariniers | ligne | 1,05 ; 22 ; 180 | `amphibie`, xp 10 |
| OT | `janissaires` : Janissaires (jusqu'en 1826) | ligne | 1,20 ; 22 ; 210 | xp 20, moral +10 ; chers à entretenir |
| OT | `sipahis` : Sipahis | cavalerie, irr. | 1,25 ; 44 ; 180 | plaine et lande, bon marché ; moins solides |
| SE | `caroleens` : Caroléens (jusqu'en 1721) | ligne | 1,20 ; 23 ; 180 | moral +15, `moral_k` 0,85 |
| SE | `chasseurs_finlandais` : Chasseurs finlandais (dès 1770) | légère | 1,00 ; 27 ; 160 | forêt, marais, lande |
| PL | `uhlans` : Uhlans | cavalerie | 1,45 ; 42 ; 250 | plaine 1,5 ; perdus en forêt |
| PL | `hussards_ailes` : Hussards ailés (jusqu'en 1776) | cavalerie | 1,70 ; 34 ; 380 | charge irrésistible, moral +15 ; lents, hors de prix, 2 au plus |
| AGB, ATC | `rangers` : Rangers | légère | 1,05 ; 30 ; 170 | forêt, marais, collines |
| ATC | `minutemen` : Minutemen | ligne, irr. | 0,85 ; 24 ; 90 | levés vite et pour rien ; moral −5 |
| AFR | `coureurs_bois` : Coureurs des bois | légère, irr. | 1,00 ; 30 ; 120 | forêt, marais ; faibles en plaine |
| AES | `dragons_cuir` : Dragons de cuir | cavalerie | 1,20 ; 42 ; 200 | lande, dunes, endurants (entretien bas) |
| AIR, AHU, ACH | `guerriers_bois` : Guerriers des Bois | légère, irr. | 1,00 ; 32 ; 70 | forêt, marais, collines, presque gratuits ; faibles en plaine, moral −5 |
| APL | `cavaliers_plaines` : Cavaliers des Plaines | cavalerie, irr. | 1,10 ; 52 ; 90 | les plus rapides, plaine, lande ; perdus en forêt |
| IMA | `cavalerie_marathe` : Cavalerie marathe | cavalerie, irr. | 1,15 ; 50 ; 150 | rapide, collines ; moins lourde |
| IMO | `sowars` : Cavalerie moghole | cavalerie | 1,45 ; 36 ; 300 | charge lourde ; lente, chère |
| IMY | `fuseens` : Fuséens de Mysore (dès 1765) | légère | 1,15 ; 24 ; 190 | plaine ; gênés en forêt |
| IPU | `akalis` : Akalis | ligne | 1,20 ; 24 ; 170 | moral +15, `moral_k` 0,85 |
| IAF | `cavaliers_durrani` : Cavaliers durranis | cavalerie, irr. | 1,30 ; 44 ; 200 | montagne et collines mieux que la cavalerie |
| ICY, IGO | `cipayes` : Cipayes | ligne | 0,90 ; 22 ; 90 | nombreux, bon marché ; un peu moins solides |

Les chasseurs basques (Basses-Pyrénées, `where`) restent tels quels ; ils gagnent `cols` (déjà leur effet).

Recrutement : `Game::can_recruit` refuse une unité d'un autre camp (« Réservée à… ») ou levée hors des terres
d'origine ; la page ne montre pas les unités des autres camps (`views`, `ru`/`rw`). L'IA (`ai/gouvernement.rs
recruit`) : quand elle tire une famille (ligne, légère, grenadiers, cavalerie) et qu'une variante de son camp (ou la
Garde) se lève dans une de ses villes et se paie, elle la prend une fois sur deux.

## Chevrons

L'expérience (`xp`, 0 à 100) donne de 0 à 5 chevrons, aux seuils **10, 25, 40, 60, 80** (`R::CHEVRONS`,
`R::chevrons(xp)`). L'expérience rend déjà le régiment plus fort (`reg_power` : ×(1 + xp/250), jusqu'à +40 %) et plus
vif (`fiche` : tir, rechargement, carré) : les chevrons n'y ajoutent rien. Ils ajoutent le **sang-froid** : chaque
chevron ôte 5 % de ce que les pertes enlèvent au moral (`R::CHEVRON_MORAL`, `apply_typed_losses`), −25 % à cinq. Les
grenadiers (xp 30) naissent avec 2 chevrons, la Garde (xp 50) avec 3.

## Cartes d'unité (page)

- Régiments d'une armée et de la garnison : cartes portrait (`cardsHtml`) : figurine de la famille à l'uniforme de
  l'époque, nom court, effectif, barres effectif/moral, chevrons (`unites-fiche.js chevronsSvg`).
- Recrutement : cartes avec l'icône de la famille, nom, effectif, coût, délai ; une marque pour la Garde et les régiments
  nationaux.
- Fiche au survol (souris) ou au toucher du coin « i » (téléphone, tablette) : nom, description, effectif/maximum,
  moral, expérience et chevrons, puissance, vitesse, terrains favorables et défavorables, coût, entretien, forces et
  faiblesses (comparées à la famille), réservé à quel camp, plafond. Une seule fiche flottante (`#ufiche`), hors du
  panneau (les rafraîchissements du panneau ne la ferment pas).

## Sauvegardes

Rien de nouveau n'est stocké : un régiment garde `type` et `xp`. Les anciennes sauvegardes se chargent telles quelles.

## État

Fait le 28/11/2026, tout ce qui précède :

- moteur : `rules.rs` (NATIONALES, `base` partout, UNIT_REQ hérité, dates, `variantes`, `chevrons`, `arme_de` par la
  famille), `engine/utilitaires.rs` (`can_recruit`, `compte_regs`), `engine/batailles.rs` (moral : chevrons, `moral_k`,
  grenadiers par leur arme ; `amphibie` ; cavalerie comptée par son arme), `engine/armees.rs` (trait Cavalier par la
  classe), `engine/prise.rs` (`cols`), `fiche.rs`, `views.rs` (unités des autres camps cachées ; `chevrons` dans les
  règles), `ai/gouvernement.rs` (variante une fois sur deux) ;
- page : `web/js/unites-fiche.js` (chevrons, forces et faiblesses, fiche), `ui.js` (cartes de la garnison, de l'armée et
  du recrutement, fiche flottante au survol ou au coin « i », aide), `map.js`, `carte/guerre.js` (figurines et uniformes
  de la famille), `style.css` ; vérifié dans le navigateur à la souris (1400 × 900) et au toucher (390 × 844) ;
- essais : `tests/bancs_unites.rs` (familles, chevrons et moral, Garde, réservé au camp, terres d'origine, dates, vue,
  variantes de l'IA ; `partie`, ignoré, écrit une partie d'essai pour la page), `tests/europe.rs` (les IA lèvent leurs
  régiments nationaux en deux ans), `tests/unites.test.mjs` ;
- références refaites : les écarts des parties du Sud-Ouest viennent tous des chevrons.

Figurines propres, fait le 29/11/2026 (web_engine, branche `we-modeles`, pour la 2.35.0 : `maillageTroupe({ genres })`) :

- 3D (armées de près, `hex/armees.js`) : `TENUES` (type → arme de `maillageTroupe`, genre) ; `armesTroupe(armes, vt)` (les
  fuséens de Mysore comptent dans l'artillerie : le chevalet lance-fusées) et `tenuesTroupe(armes, vt)` (pour chaque arme, la
  part de ses effectifs dans chaque tenue ; web_engine habille cette part de ses figurines, à partir du premier rang, une au
  moins). La clé du groupe suit la tenue de chaque figurine (`genresTroupe` du moteur), pas les parts : une perte ne rebâtit
  rien. Tenues : Gardes à pied (bonnet à poil, plastron blanc), Gardes à cheval et Grenadiers à cheval (bonnet à poil,
  chevaux noirs), Grands Grenadiers de Potsdam (bonnet d'onglet des grenadiers), Highlanders (kilt, bonnet bleu à plumes),
  janissaires (bonnet blanc à voile, robe longue), cipayes et akalis (turban), Guerriers des Bois (torse nu, plumes, écharpe
  à la couleur du camp), uhlans (chapska, lance à flamme), hussards ailés (cuirasse, ailes, longue lance, chevaux gris),
  Hussards de la Mort (hussard), cosaques (bonnet de fourrure, caftan sombre, lance, petits chevaux), sipahis, marathes,
  moghols et durranis (turban, bouclier rond), Cavaliers des Plaines (torse nu, plumes, lance, cheval pie), fuséens (chevalet
  lance-fusées). Les autres variantes gardent la figurine de leur famille.
- Moteur : `views.rs` donne `vt` (effectifs des variantes) pour chaque armée visible, même d'un autre camp.
- 2D (cartes d'unité, formations de la carte) : `portraits.js` `TENUE_2D` et `figureKind({ …, tenue })` (« inf~highlander ») ;
  `battle/unites.js` peint la coiffure (bonnet écossais, bonnet de janissaire, turban, plumes, fourrure, chapska, casque), le
  kilt, le torse nu du guerrier, le caftan du cosaque, les ailes de la husaria, les lances, les robes des chevaux. Sur les
  cartes en portrait, la tête des cavaliers sort du cadre : leur tenue s'y voit surtout au cheval et à l'habit.
- Vérifié dans Chromium : armée russe de la partie de `bancs_unites.rs` (Gardes, cosaques) de près, cartes de l'armée,
  planche des figurines peintes ; maquette `troupes.html` de web_engine (« Régiments »). Essais : `tests/hex.test.mjs`
  (tenues demandées, fuséens, types connus du moteur), `tests/portraits.test.mjs` (`figureKind` et tenue).

Reste : l'IA ne bâtit pas exprès l'école militaire de niveau 2 pour la Garde.
