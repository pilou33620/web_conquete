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

## Reste à faire

Rien de prévu. (Carte de France : non, décision du 12/12/2026 — l'Aquitaine seule, rendue par web_engine_3D.)
