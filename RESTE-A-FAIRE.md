# Reste à faire (mis en pause le 24/11/2026)

Point de reprise des chantiers « Empire » (`SPEC-EMPIRE.md`) et « agents, politique, diplomatie, équilibre »
(`SPEC-POLITIQUE.md`). Tout ce qui est fait est sur `main` (web_conquete `1dd99a8`, web_engine 2.34.0 `ac985d5`).
Le détail de chaque module (fait, pas fait, écarts) est dans la section « État » de ces deux specs.

**27/12/2026** : l'écran de départ ne propose plus que la France et le Monde, avec les règles de quartiers (`SPEC-QUARTIERS.md`).

## 2. Équilibre (outil sur le PC du joueur)

- Lancer `lancer-equilibre.cmd` (Windows) ou `./lancer-equilibre.sh` sur un PC puissant (série par défaut : 9 cartes ×
  32 parties de 50 ans, 2 à 5 h sur 8 à 16 cœurs ; `--rapide` pour un essai), puis donner
  `equilibre/resume-<date>.json` à l'assistant pour les réglages. Le lanceur Windows et le téléchargement de
  l'exécutable n'ont pas encore été essayés pour de vrai.
- Points déjà repérés à régler, hors France et Monde (déjà réglés, SPEC-POLITIQUE) : révolutions des IA très rares hors des
  dates historiques ; l'IA recrute peu de prêtres (2 contre 64 diplomates en Europe) et garde au plus 2 agents par type ; seuils des ultimatums et
  valeur des clauses diplomatiques ; équilibre des navires jamais mesuré sur une longue partie.

## 3. Moteur : manques connus

- **Diplomatie** : pas d'estimation de l'accueil d'une proposition avant l'envoi ; la vue ne donne ni les technologies
  des autres camps, ni leurs alliances entre eux, ni le montant réel du tribut d'un protectorat, ni l'échéance
  (`expires`) des propositions reçues ; l'IA n'échange pas d'elle-même régions ni technologies avec les autres IA.
- **Politique** : `POL_IMPOT`, `POL_INJUSTICE` et l'effet du cadastre ne sont pas envoyés à la page (elle recopie les
  constantes) ; titre « Révolution de Royaume de France » (`R::de` sur le nom long) ; `me.politique.revolution` vide
  pendant la décision de guerre civile ; les camps rebelles n'ont ni flotte ni caractère.
- **Agents** : l'entretien n'apparaît pas dans `me.upkeep` ; pas de défense active des universités par l'IA ;
  l'assassinat d'un général écrit « tombé au combat ».
- **Marine et commerce** : `chemin_mer` abandonne au-delà de 400 000 cases (un trajet très long comme Antilles–Québec
  peut échouer, donc pas de route commerciale) ; routes commerciales seulement dans un même théâtre ; comptoirs
  seulement sur la carte Monde ; les corsaires ne pillent pas les comptoirs ; l'IA ne ramène pas ses flottes
  d'expédition ; le revenu du commerce est un taux par jour recalculé chaque mois.
- **Vitesse du tour des IA** : 2,4 s sur la carte Monde ici (plus sur Raspberry). Pistes qui changent un peu les
  parties (accord du joueur nécessaire) : départage des chemins sur l'eau (≈ 0,16 s gagnées), puissance des camps
  calculée en un passage ; le gros gain viendrait de structures typées au lieu des `Val` (gros chantier).

## 4. Page et rendu (web_engine_3D d'abord, règle du joueur)

- **Villes d'Inde et d'Orient** : un seul style indien, un ottoman et un maghrébin de 1700 à 1899 (`styleDe`) ; dans le
  panneau de la place, deux chaînes d'un même quartier (paroisse et hospice) y ont la même vignette : celle du quartier.
- **Carte** : noms des chenaux des Grands Lacs (Sainte-Marie, Sainte-Claire, Détroit) ; petits lacs étroits devenus de
  la terre aux niveaux 4 et 8 cases (vérifier Finlande et Canada) ; quelques traits sur le ruban du Saint-Laurent de très
  près ; lagune de Venise et rades bretonnes plus petites qu'une case de 5 km.
- **Marine** : départs ennemis visibles seulement s'ils sont vus ; interception d'une armée en cabotage sans scène ;
  bataille navale hors de la vue non montrée.
- **Armées en figurines** : les arbres du décor peuvent traverser une troupe ; une colonne qui traverse une ville passe
  sur les maisons.
- **Bâtiments** : ils peuvent changer d'hexagone quand un chantier commence dans la ville ; plantations identiques à tous
  les niveaux.
- **Nuit** : les lumières 2D de `ciel.js` se superposent à celles du moteur 3D ; armées et étiquettes 2D ne suivent pas
  l'éclairage.

## 5. Mesures à faire sur le vrai matériel

- Raspberry Pi et iPad : fluidité réelle, à lire dans le menu ☰ sous « Qualité du plateau » (tout a été mesuré en simulation, processeur ralenti, sans carte graphique ; mise en page et
  gestes de l'iPad essayés en simulation le 27/12/2026 à 1180 × 746, 1133 × 670 et 820 × 1106),
  seuils de la qualité automatique (55 / 36 ms), temps du tour des IA, ouverture de la carte Monde.

## 6. Plus tard : ce qui manque encore pour ressembler à Empire Total War (hors graphismes)

- **Batailles terrestres dirigées par le joueur** (placement, formations, ordres ; une bataille au tour par tour sur
  hexagones suffirait) — retirées le 17/11/2026 par décision du joueur : à lui de trancher.
- **Batailles navales dirigées par le joueur.**
- **Variété des unités** (gardes, régiments nationaux, unités propres à chaque pays, cartes d'unité, chevrons).
- **Objectifs de campagne** (`objectifs.rs`, faits le 27/12/2026) : seuils mesurés en France (en campagne courte, 5 à 6 camps d'IA sur 13
  réussissent) ; sur le Monde, 25 ans mesurés puis seuils adoucis (places et prestige), pas remesurés sur
  50 ans ; les IA n'ont pas d'objectifs et ne cherchent pas à empêcher les vôtres.
- **Finition de l'interface** (encyclopédie, infobulles, raccourcis, conseiller) et **son / musique** (à vérifier).

## Pour les prochaines sessions

- Les agents parallèles doivent être lancés **depuis le dossier du dépôt web_conquete** (sinon leur copie isolée se crée
  dans web_engine).
- Compiler avec un dossier `CARGO_TARGET_DIR` propre à chaque agent, **dans** le dépôt (le serveur cherche `web/` à
  côté), et en release seulement : un dossier partagé fait échouer des tests au hasard.
