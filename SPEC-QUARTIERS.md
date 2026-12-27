# Spec : les villes en quartiers (façon Rome II), sur web_engine_3D

État : **étape 1 faite le 12/12/2026** (maquette validée : `conquete.html` de web_engine_3D).

## Choix du joueur (questionnaires du 12/12/2026)

- Rendu : campagne, batailles et sièges sur web_engine_3D, en hexagones.
- Affichage mixte : de loin une case par ville, de près ses quartiers sur les cases voisines.
- Nombre de quartiers selon la population ; contenu d'un quartier : les types du City Builder (web_cites, `src/ville` de web_engine_3D).
- Bâtiments hors ville : du décor (moulins, fermes, mines) ; les **forts restent** (quartier « Fort » du moteur).
- Règles : refonte complète ; anciennes sauvegardes abandonnées ; maquette d'abord.

## Fait

- **Moteur** (web_engine_3D, main) : quartiers 1700-1816 différenciés (sols, toits, remplissage), fort, gare de 1816, manufactures
  au moulin à vent ou au fil de l'eau (`<époque>_q_industrie_eau`, `ROT_EAU`), rues raccordées aux seuls côtés reliés, train à vapeur,
  cartes de France (15 km) et d'Aquitaine (8 km) en hexagones.
- **Règles** (`cities.rs`) : le nombre d'emplacements suit le **palier de population** (`PALIERS`, `palier`, `slot_count`) : bourg 1
  quartier autour du centre, ville (≥ 5 000) 3, grande ville (≥ 20 000) 5, capitale (≥ 60 000) 7. Les paliers vont au client
  (`rules.cities.paliers`). Références d'essai mises à jour pour ce changement voulu (campagnes, IA, serveur, tours, villes).
- **Rendu** (`hex/plateau.js`) : une place est faite de quartiers du moteur : centre-ville au niveau de son palier (fort pour une place
  forte), ses autres hexagones en quartiers résidentiels, et de près ses emplacements, chacun le quartier de sa chaîne (`QUARTIER_DE`) à
  son niveau (chantier, ruine après un incendie) ; port tourné vers l'eau, manufactures au fil de l'eau près d'une rivière.
- **Villes d'Inde** : dans le cadre de l'Inde de la carte Monde, les types `inde_q_…` (`QuartiersInde.js` de web_engine_3D : palais, mosquées, temples, bazars,
  bassins, fort rouge ; un hameau à la place des fermes) ; Goa et la capitale de Ceylan gardent le style européen (`styleDe`, `hex/plateau.js`).
- **Graphismes** (`outils/maj-graphismes.sh`) : le moteur et la couche du jeu suivent main de web_engine_3D. La couche (scène,
  plateau, modèles, vie, quartiers, marine : `brancher(moteur)`) y vit dans `src/conquete/` (12/12/2026, d'après l'ancien
  `src/anciens`) ; `src/rendu` n'est pas pour le jeu : il possède son propre Engine, créé à l'import.

- **Placement** : un nouveau quartier se pose sur l'hexagone que choisit le joueur (les libres autour de la place s'allument, un port
  sur l'eau) ; le serveur le garde (`n['qcase']`, `slot_build_en`, `case` de la commande `slot_build`), le rendu l'y remet.
- **Panneau de ville** façon Rome II : « Quartiers (n / max) · palier », le nom du quartier de chaque chaîne, et les emplacements
  verrouillés avec la population qui les débloque.

- **Voisinages** façon Rome II (`VOISINAGES` de cities.rs, dans `bfx`) : deux quartiers d'une même ville qui se répondent
  (négoce maritime, débouchés, arsenal, collège, école de guerre ; un malus : les fumées) ; le panneau les montre, et chaque choix
  de bâtiment dit lequel il ouvrirait.

- **Batailles** : de près, la scène de la stratégie en figurines 3D (`hex/combat3d.js`) ; remparts 3D et brèche (SPEC-BATAILLE.md).

## Le jeu refait autour des quartiers : France et Monde (27/12/2026)

Choix du joueur : deux cartes à l'écran de départ, la **France** (13 camps, une capitale chacun, des villes neutres à rallier) et le
**Monde** (Amérique, Europe, Inde), de 1700 à 1899. Les règles sont dans `rust/conquete/src/quartiers.rs`, et ne valent que pour ces
deux cartes (`actif`) : l'Aquitaine et les théâtres seuls gardent leurs règles, leurs sauvegardes et leurs essais, sans être proposés.

- **Prendre une ville** : l'assaut du centre-ville fait tomber toute la ville, mais elle est ravagée et en colère. Quartier par quartier (un par
  armée et par tour), chaque prise donne un butin, détourne les revenus du quartier et retire 10 % à la défense du centre (50 % au
  plus) ; la moitié des quartiers prise, la ville tombe intacte. Un quartier peut être brûlé : double butin, mais une ruine à relever.
  L'armée qui tient un quartier debout s'y nourrit (`loge`) : sans cela, prendre une ville par morceaux l'affamait en deux mois.
- **Le terrain compte** : manufactures près d'une rivière +25 %, port au bord de l'eau et marché près d'une rivière +15 %, caserne sur les
  collines +20 %, marais −20 %… Le joueur choisit l'hexagone (en or : bon terrain), collé à la ville ou à l'un de ses quartiers.
- **Habitants** : trois besoins par ville (vivres, foi et soins, travail), qui jouent sur l'ordre public et la croissance.
- **Façades** (`vieillir`) : une ville à qui il manque quelque chose se ternit en 25 ans, une ville contente se rénove en 5 ans (`ns.us`, de 1 à 4) ;
  cela se voit sur la carte et dans le panneau de la ville, sans autre effet.
- **Mode automatique** : par défaut pour toutes les villes sauf la capitale ; la ville relève ses ruines, comble ses besoins, suit sa politique,
  sans dépasser le niveau 2, deux chantiers par mois et 35 % du trésor.
- **Limite de construction** (`PALIERS`) : bourg 1 quartier, ville 2, grande ville 3, métropole 4, et 2 de plus pour une capitale.
- **Les IA** jouent les mêmes règles : leurs sièges avancent d'un quartier par mois. Endettées et en perte, elles désarment leurs
  navires puis renvoient des garnisons (`licencier`) ; avant, des camps traînaient plus de 100 000 livres de dette pendant des décennies.
  Trop riches (au-delà d'un trésor de guerre et demi), elles dépensent un quart du surplus par mois en faste (`faste`), et la caisse d'épargne ne
  rapporte que sur 50 000 livres au plus (joueur compris) : sinon une IA finissait avec 2,4 millions de livres.
- Commandes : `quartier`, `slot_cases`, `slot_repair`, `ville_auto` ; vue : `qs`, `qd` (places), `qo`, `qf` (armées), `bes`, `auto`, `qb`,
  `qrc` (ses villes). Essai : `rust/conquete/tests/quartiers.rs`.

## Reste à faire

- Les centres-villes modernes de web_engine_3D ne servent pas : le jeu s'arrête en 1899.
- La carte Monde demande environ 4 s de calcul par mois (2386 places).
