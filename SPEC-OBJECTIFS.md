# Spec : objectifs de campagne (28/11/2026)

État : voir la section « État » en fin de fichier. Demande : section 6 de `RESTE-A-FAIRE.md`, « Objectifs de campagne
(régions à tenir avant une date, campagne courte ou longue, épisodes historiques) ».

## Ce qui existe (relevé du 28/11)

- Fin de partie : `Game.over` (None, ou dict(result = "victoire" | "defaite", t, text)), posé par `check_end` (capitale
  perdue : défaite ; toutes les capitales prises ou soumises : victoire) et `end_campaign` (le 1er janvier 1900, le plus
  prestigieux l'emporte, appelé par `check_era`). `over` arrête le temps ; la page ouvre l'écran de fin (`endModal`).
- Écran de départ (`ui.js` `drawStart`) : carte, début (1700, 1790, 1813, 1870), camp, difficulté ; `/api/new` reçoit
  `dept`, `difficulty`, `scenario`, `geo`.
- Événements datés (`events.rs` `HIST`, Aquitaine seulement) et leurs effets (`EV::apply`, `EV::describe`).

## Choix faits

1. **Trois campagnes** : « Courte », « Longue », « Sans fin ». « Sans fin » est le jeu d'avant, à l'identique (fin en
   1900 au prestige, ou conquête totale) : c'est la valeur du serveur quand la page n'envoie rien (`/api/new` sans
   `campagne`, les essais, les outils, les anciennes sauvegardes), et elle ne change rien à la partie (ni au hasard, ni
   à la sauvegarde, ni à la vue : les empreintes des essais de référence restent les mêmes). **La page propose
   « Longue » par défaut** (comme Empire) : rien ne casse, puisque le serveur garde « Sans fin » pour tout le reste ;
   le joueur garde le choix d'avant d'un clic.
2. **Date limite** : Courte, le 1er janvier de l'année de départ + 21 (1700 → 1721, 1790 → 1811, 1813 → 1834,
   1870 → 1891 : une vingtaine d'années) ; Longue, le 1er janvier de l'année de départ + 51, au plus le 1er janvier
   1900 (1751, 1841, 1864, 1900).
3. **Objectifs de victoire** : tenir **N villes** (places de type capitale ou ville, à soi, sans les villages ni les
   forts ; les places d'un protectorat ne comptent pas), **dont certaines nommées** : toujours sa capitale, plus des
   places historiquement convoitées. Victoire dès que tout est rempli en même temps, avant la date : `over` = victoire,
   avec un bouton « Continuer la partie » (la partie reprend, sans objectif ; elle finit alors comme une partie sans fin,
   en 1900 ou par la conquête). À la date limite sans les objectifs : défaite. Les règles d'avant restent : capitale
   perdue, défaite ; conquête totale, victoire.
4. **Table écrite à la main** pour les camps majeurs (ci-dessous) ; **règle générale** pour les autres, avec S le nombre
   de villes du camp au départ (celles de la carte qui portent son code) :
   - Courte : N = S + max(3, S/4 arrondi) ; places : la capitale et les 2 villes étrangères les plus proches d'elle ;
   - Longue : N = S + max(6, 0,6 × S arrondi) ; places : la capitale, la capitale étrangère la plus proche et les
     3 villes étrangères les plus proches (distinctes).
5. **Épisodes historiques** : seulement en Courte et Longue (une partie sans fin reste celle d'avant). Chaque épisode a
   une carte (Aquitaine, Europe, Amérique, Inde ; la carte monde prend ceux du théâtre du camp du joueur), une date,
   les camps concernés (tous, en Aquitaine), des conditions, une échéance (en mois), une récompense et parfois une
   conséquence en cas d'échec. Le jour venu, s'il concerne le camp du joueur et que ses conditions sont vérifiables
   (camp nommé présent et vivant, places trouvées), il commence : annonce (journal, avis, la fenêtre des objectifs
   s'ouvre), le jeu se met en pause. Il est facultatif : rien à accepter ; seul l'échec de certains coûte quelque chose.
   Deux sortes : **« avant »** (réussi dès que toutes les conditions sont vraies ensemble avant l'échéance) et
   **« jusqu'à »** (défendre : réussi si elles sont vraies à l'échéance). Un épisode daté d'avant le début de la partie
   est sauté ; les épisodes d'un même début donnent 3 à 6 missions au joueur selon son camp.
6. **Conditions** vérifiables par le moteur : `tenir` (des places nommées, toutes à soi), `guerre` (en guerre avec un
   camp), `tech` (connaître une technologie), `regiments` (N régiments, en armée ou en garnison), `villes` (N villes).
7. **Récompenses** : livres, recrues, prestige (« histoire »), ordre public, et une technologie (donnée avec ses
   prérequis). Elles passent par `EV::apply` / `EV::describe` (les effets des événements), plus la technologie.
8. **IA** : jamais tenues par des objectifs ni des épisodes ; une IA qui remplirait des objectifs ne gagne rien
   (seul le joueur gagne ou perd par les objectifs).
9. **Page** : choix de la campagne à l'écran de départ (sous la difficulté) ; fenêtre « Objectifs » ouverte en touchant
   la date dans la barre du haut, et depuis le menu de la partie (pas de huitième bouton au rail) ; annonce des épisodes
   (avis, journal « Histoire ») ; l'écran de fin dit si la victoire vient des objectifs et propose de continuer.

## Table des objectifs (camps majeurs)

Villes à tenir (N) et places nommées, en plus de la capitale. Longue reprend les places de Courte et en ajoute.

| Camp | Courte : N, places | Longue : N, places |
|---|---|---|
| **Aquitaine** (10 villes chacun) | | |
| 33 Gironde | 14 : Bergerac, Marmande | 22 : Bergerac, Marmande, Agen, Périgueux, Dax |
| 24 Dordogne | 14 : Libourne, Villeneuve-sur-Lot | 22 : Libourne, Villeneuve-sur-Lot, Bordeaux, Agen |
| 40 Landes | 14 : Bayonne, Casteljaloux | 22 : Bayonne, Casteljaloux, Pau, Bazas, Nérac |
| 47 Lot-et-Garonne | 14 : Bergerac, Aire-sur-l'Adour | 22 : Bergerac, Aire-sur-l'Adour, La Réole, Mont-de-Marsan, Périgueux |
| 64 Basses-Pyrénées | 14 : Dax, Saint-Sever | 22 : Dax, Saint-Sever, Mont-de-Marsan, Aire-sur-l'Adour, Nérac |
| **Europe** | | |
| FR France (49) | 58 : Bruxelles, Anvers, Mayence | 75 : + Cologne, Turin, Milan, Barcelone |
| GB Grande-Bretagne (41) | 46 : Hanovre, Mahón | 60 : + La Valette, Corfou, Le Caire |
| ES Espagne (36) | 42 : Naples, Oran | 55 : + Palerme, Milan, Lisbonne |
| AU Habsbourg (30) | 38 : Milan, Belgrade | 52 : + Venise, Bruxelles, Breslau |
| PR Prusse (25) | 32 : Dresde, Dantzig | 45 : + Posen, Hanovre, Cologne |
| RU Russie (25) | 32 : Bakhtchissaraï, Mitau | 45 : + Varsovie, Wilno, Helsingfors, Iassy |
| OT Empire ottoman (66) | 72 : Corfou, Bakhtchissaraï | 85 : + Budapest, Tunis, Alger |
| SE Suède (25) | 31 : Riga, Stralsund | 42 : + Revel, Christiania, Copenhague, Saint-Pétersbourg |
| NL Provinces-Unies (25) | 30 : Anvers | 40 : + Bruxelles, Liège, Gand |
| PL Deux Nations (25) | 30 : Kiev | 40 : + Smolensk, Königsberg, Riga |
| **Amérique** | | |
| AFR Nouvelle-France (25) | 30 : Pittsburgh, Saint-Jean de Terre-Neuve | 40 : + Albany, New York, Boston, La Nouvelle-Orléans |
| AGB Couronne britannique (25) | 30 : Fort-Royal, Halifax | 40 : + Québec, Montréal, La Havane, Cap-Français |
| ATC Treize Colonies (25) | 30 : Pittsburgh, Saint-Augustin | 42 : + Pensacola, La Nouvelle-Orléans, Saint-Louis, Montréal |
| AES Nouvelle-Espagne (25) | 30 : La Nouvelle-Orléans | 40 : + Saint-Louis, Natchez, Kingston, Cap-Français |
| **Inde** | | |
| IMO Empire moghol (62) | 66 : Satara | 76 : + Poona, Lahore, Kandahar, Seringapatam |
| IMA Marathes (34) | 40 : Gwalior, Agra | 52 : + Delhi, Ahmedabad, Seringapatam |
| IMY Mysore (25) | 30 : Arcot | 40 : + Madras, Trichinopoly, Goa, Poona |

Tous les autres camps (petits pays d'Europe, d'Amérique et d'Inde, théâtres de la Côte de l'Ivoire, du Brésil, de
Madagascar et des Indes orientales) : la règle générale. Un nom est cherché parmi les villes de la carte (sur la carte
monde, d'abord dans le théâtre du joueur ; une capitale avant une ville du même nom).

## Épisodes

Échéance en mois après le début de l'épisode. « jusqu'à » : à tenir à l'échéance. Récompense (+) et échec (−).

### Aquitaine (tous les départements)

| Date | Épisode | Condition | Mois | + / − |
|---|---|---|---|---|
| 1/5/1701 | La guerre de Succession d'Espagne | 10 régiments | 36 | 400 livres, prestige 6 / prestige −3 |
| 1/6/1756 | La guerre de Sept Ans : la côte en alerte | technologie Fonderie de canons | 60 | 500 livres, prestige 5 / ordre −5 % |
| 11/7/1792 | La patrie en danger | 14 régiments | 24 | 400 recrues, prestige 8 / prestige −4 |
| 2/5/1808 | La guerre d'Espagne | jusqu'à : tenir Bayonne | 36 | 600 livres, prestige 6 |
| 7/10/1813 | Wellington franchit la Bidassoa | 12 régiments | 8 | prestige 8, 300 recrues / ordre −5 % |
| 11/6/1842 | La loi des chemins de fer | technologie Chemins de fer | 96 | 800 livres, prestige 5 |
| 24/2/1848 | La révolution de 1848 | technologie Suffrage universel | 60 | ordre +8 %, prestige 5 |
| 19/7/1870 | La guerre de 1870 | 18 régiments | 12 | prestige 10, 500 recrues / prestige −5, ordre −5 % |
| 1/1/1878 | Le phylloxéra | technologie Vignes greffées | 120 | 1 000 livres, prestige 4 |
| 28/3/1882 | Les écoles de Jules Ferry | technologie Écoles de Jules Ferry | 60 | ordre +5 %, prestige 5 |

### Europe

| Date | Épisode | Camps | Condition | Mois | + / − |
|---|---|---|---|---|---|
| 1/8/1700 | La Grande guerre du Nord | SE | tenir Riga | 120 | 1 000 livres, prestige 15 |
| 1/8/1700 | La fenêtre sur la Baltique | RU | tenir Åbo | 156 | 1 000 livres, prestige 15 |
| 1/5/1701 | La guerre de Succession d'Espagne | FR, ES | tenir Milan | 72 | 1 500 livres, prestige 15 / prestige −5 |
| 1/5/1701 | La Grande Alliance | AU, GB, NL | en guerre avec FR, tenir Lille | 96 | 1 500 livres, prestige 15 |
| 16/12/1740 | La guerre de Succession d'Autriche | PR | tenir Prague | 60 | 1 200 livres, prestige 12 |
| 16/12/1740 | Maurice de Saxe en Flandre | FR | tenir Bruxelles | 84 | 1 200 livres, prestige 12 |
| 29/8/1756 | La guerre de Sept Ans | PR | tenir Dresde | 84 | prestige 15, technologie Artillerie à cheval |
| 29/8/1756 | Reprendre la Silésie | AU | tenir Breslau | 84 | 1 500 livres, prestige 15 |
| 29/8/1756 | La Prusse orientale | RU | tenir Königsberg | 84 | 1 200 livres, prestige 12 |
| 20/4/1792 | La première coalition | AU, PR, GB, ES, NL, SA | en guerre avec FR | 12 | 1 200 livres |
| 11/7/1792 | La patrie en danger | FR | 25 régiments | 24 | 1 500 recrues, prestige 15, technologie Levée en masse |
| 19/5/1798 | La campagne d'Égypte | FR | tenir Le Caire | 36 | prestige 20, 1 000 livres / prestige −5 |
| 19/5/1798 | L'Égypte menacée | OT | jusqu'à : tenir Le Caire | 36 | 1 000 livres, prestige 10 |
| 24/6/1812 | La campagne de Russie | FR | tenir Moscou | 12 | prestige 25 / prestige −10, ordre −5 % |
| 24/6/1812 | Défendre la Sainte Russie | RU | jusqu'à : tenir Saint-Pétersbourg et Smolensk | 12 | prestige 15, 1 000 livres |
| 12/8/1813 | La bataille des Nations | AU, PR, RU, SE | en guerre avec FR, tenir Leipzig | 12 | 1 500 livres, prestige 15 |
| 12/8/1813 | La campagne de France | FR | jusqu'à : tenir Strasbourg et Lyon | 12 | prestige 15 / ordre −5 % |
| 25/3/1821 | L'indépendance grecque | GB, FR, RU | en guerre avec OT, tenir Athènes | 96 | prestige 15, 1 000 livres |
| 25/3/1821 | La révolte grecque | OT | jusqu'à : tenir Athènes et Tripolitza | 96 | prestige 10, 1 000 livres |
| 16/10/1853 | La guerre de Crimée | GB, FR, SA | en guerre avec RU, tenir Sébastopol | 36 | prestige 15, 1 500 livres |
| 29/4/1859 | L'unité italienne | SA | tenir Milan | 24 | prestige 15, 1 500 livres |
| 19/7/1870 | La guerre franco-allemande | PR | tenir Strasbourg et Metz | 18 | prestige 25, technologie Chemins de fer militaires |
| 19/7/1870 | L'Alsace et la Lorraine | FR | jusqu'à : tenir Strasbourg et Metz | 18 | prestige 15 / prestige −10, ordre −8 % |
| 24/4/1877 | La guerre russo-turque | RU | en guerre avec OT, tenir Sofia | 24 | prestige 15, 1 500 livres |
| 24/4/1877 | Les Balkans menacés | OT | jusqu'à : tenir Sofia et Andrinople | 24 | prestige 10, 1 000 livres |
| 24/4/1881 | Le protectorat de Tunisie | FR | tenir Tunis | 24 | prestige 10, 1 500 livres |
| 11/7/1882 | L'Égypte britannique | GB | tenir Le Caire | 24 | prestige 10, 1 500 livres |

### Amérique

| Date | Épisode | Camps | Condition | Mois | + / − |
|---|---|---|---|---|---|
| 15/5/1702 | La guerre de la reine Anne | ATC, AGB | tenir Halifax | 108 | 800 livres, prestige 10 |
| 15/5/1702 | L'Acadie menacée | AFR | jusqu'à : tenir Halifax | 108 | 800 livres, prestige 10 |
| 28/5/1754 | La guerre de la Conquête | AFR | tenir Pittsburgh | 36 | 800 livres, prestige 12 |
| 28/5/1754 | Prendre Québec | AGB, ATC | tenir Québec | 72 | 1 000 livres, prestige 15 |
| 6/6/1762 | Le siège de La Havane | AGB | tenir La Havane | 18 | 1 000 livres, prestige 10 |
| 19/4/1775 | La guerre d'Indépendance | ATC | en guerre avec AGB, 8 régiments | 72 | prestige 20, 500 recrues |
| 19/4/1775 | Mater les rebelles | AGB | tenir New York | 36 | prestige 10, 800 livres |
| 19/4/1775 | Venger le traité de Paris | AFR, AES | en guerre avec AGB | 60 | 800 livres, prestige 8 |
| 30/4/1803 | L'achat de la Louisiane | ATC | tenir La Nouvelle-Orléans | 60 | 1 000 livres, prestige 10 |
| 18/6/1812 | La guerre de 1812 | ATC | tenir Montréal | 30 | prestige 12, 800 livres |
| 25/4/1846 | La guerre du Mexique | ATC | tenir Mexico | 24 | prestige 15, 1 500 livres |
| 25/4/1846 | Défendre le Mexique | AES | jusqu'à : tenir Veracruz et Puebla | 24 | prestige 10, 800 livres |
| 10/10/1868 | La guerre des Dix Ans | ACU | jusqu'à : tenir Santiago de Cuba et Bayamo | 120 | prestige 10, 1 000 livres |
| 25/4/1898 | La guerre hispano-américaine | ATC | tenir La Havane | 12 | prestige 15, 1 000 livres |

### Inde

| Date | Épisode | Camps | Condition | Mois | + / − |
|---|---|---|---|---|---|
| 3/3/1707 | La mort d'Aurangzeb | IMO | jusqu'à : tenir Aurangabad et Hyderabad | 120 | prestige 15, 1 500 livres / ordre −5 % |
| 3/3/1707 | L'essor marathe | IMA | tenir Aurangabad | 156 | prestige 15, 1 000 livres |
| 24/2/1739 | Le sac de Delhi | IMO | 10 régiments | 24 | prestige 8, 800 recrues |
| 24/2/1739 | Les Afghans au Pendjab | IAF | tenir Lahore | 120 | prestige 12, 1 000 livres |
| 1/4/1758 | Les Marathes à Lahore | IMA | tenir Lahore | 36 | prestige 12, 1 000 livres |
| 1/4/1758 | Panipat | IAF | tenir Delhi | 48 | prestige 20, 1 500 livres |
| 1/8/1767 | Les guerres du Mysore | IMY | tenir Arcot | 60 | prestige 12, technologie Fonderie de canons |
| 7/7/1799 | Ranjit Singh | IPU | tenir Srinagar et Peshawar | 240 | prestige 20, 1 500 livres |
| 10/5/1857 | La révolte des cipayes | IMO | jusqu'à : tenir Delhi et Lucknow | 24 | prestige 20 |
| 21/11/1878 | La seconde guerre anglo-afghane | IAF | jusqu'à : tenir Kaboul et Kandahar | 24 | prestige 15, 1 000 livres |

## Format sauvegardé

`Game.objectifs` : un dict, vide pour une partie sans fin (et alors absent de la sauvegarde et de la vue, comme
`agents`) ; une ancienne sauvegarde se charge donc « Sans fin ». Sinon, sous la clé `"objectifs"` de la sauvegarde :

```
{ "campagne": "courte" | "longue",
  "fin": ordinal de la date limite (int),
  "villes": N,
  "places": [numéros des places nommées, la capitale d'abord],
  "etat": "en_cours" | "gagne" | "perdu" | "continue",
  "vus": [identifiants des épisodes déjà passés : commencés ou sautés],
  "episodes": [{ "id", "etat": "en_cours" | "reussi" | "echoue", "debut": t, "fin": t de l'échéance }] }
```

Les textes, conditions et récompenses des épisodes restent dans le moteur (`engine/objectifs.rs`, table `EPISODES`) ;
la vue (`player_state`, clé `objectifs`) les donne en clair à la page : objectifs avec ce qui est rempli, date limite et
jours restants, épisodes en cours (conditions remplies ou non, échéance, récompense, conséquence), épisodes passés.
`over` gagne une clé `"objectifs": true` quand la victoire vient des objectifs (bouton « Continuer la partie ») ;
commande `{cmd: "objectifs", sub: "continuer"}`.

## État

**Fait le 28/11/2026**, moteur et page :

- Moteur : `rust/conquete/src/engine/objectifs.rs` (tables, règle générale, épisodes, vue, commande « continuer ») ;
  `Game.objectifs` (engine/mod.rs) ; appel quotidien dans `check_era` (prise.rs), avant la fin du siècle ; sauvegarde et
  vue (views.rs), seulement quand la partie a des objectifs ; `/api/new` lit `campagne`, commande `objectifs`
  (serveur.rs). `Game::new` ne change pas : `objectifs::choisir` se fait après.
- Page : `web/js/objectifs.js` (choix à l'écran de départ, fenêtre, annonces, bouton de l'écran de fin) ; ui.js (la date
  de la barre du haut et un bouton du menu ouvrent la fenêtre ; « Histoire » du journal montre les épisodes) ; main.js
  (`campagne` envoyé à `/api/new`) ; style.css (quelques classes `ob-`). Rien d'ajouté au rail : la règle
  `@media (max-height: 780px)` n'a pas bougé.
- Essais : `rust/conquete/tests/objectifs.rs` (chaque place nommée existe sur sa carte sans ambiguïté, chaque
  technologie et chaque camp des épisodes existe ; règle générale en Aquitaine et sur la Côte de l'Ivoire ; dates
  limites ; victoire puis « continuer » ; défaite à la date ; épisode réussi et épisode manqué ; partie sans fin
  inchangée ; sauvegarde relue et ancienne sauvegarde ; IA sans objectif) ; `tests/objectifs.test.mjs` (fenêtre, choix,
  annonces, écran de fin). Tous les essais du dépôt passent, **aucune référence à refaire** (une partie sans fin ne
  change ni la sauvegarde, ni la vue, ni le hasard).
- Vérifié dans le navigateur (1280 × 800 et 1024 × 768) : écran de départ avec les trois choix, fenêtre des objectifs de
  chaque campagne, un épisode qui commence en jouant.

Reste (idées, non demandées) : montrer les objectifs du camp choisi dès l'écran de départ ; des épisodes pour les petits
théâtres (Côte de l'Ivoire, Brésil, Madagascar, Indes orientales) ; une IA qui viserait les places de ses propres
objectifs.
