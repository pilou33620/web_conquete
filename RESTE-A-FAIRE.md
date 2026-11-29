# Reste à faire (mis en pause le 24/11/2026, repris le 28/11/2026)

Point de reprise des chantiers « Empire » (`SPEC-EMPIRE.md`) et « agents, politique, diplomatie, équilibre »
(`SPEC-POLITIQUE.md`). Tout ce qui est fait est sur `main` (web_conquete `1dd99a8`, web_engine 2.34.0 `ac985d5`).
Le détail de chaque module (fait, pas fait, écarts) est dans la section « État » de ces deux specs.

## 1. À finir en premier — fait le 28/11/2026

Les trois points sont faits : P8 appliqué sur `main` et vérifié dans le navigateur (duel, prêtre en poste, diplomate en
ambassade, recrutement ; le « bug du duel » venait de deux agents homonymes : les noms sont maintenant distincts, et le
résultat d'une mission s'annonce une fois, après la scène) ; ancien espion retiré ; rail compact jusqu'à 780 px de haut
(iPad à l'horizontale, Safari compris). Le correctif `travaux/p8-page-des-agents-en-cours.patch` est retiré (appliqué). Reste à
voir : la scène de mission jouée hors du cadre quand la carte est déjà de près (le groupe d'agents est sur l'hexagone
voisin de la place) ; boutons du rail compact à 42 px (un peu sous les 44 px conseillés au toucher).

1. ~~**Page des agents (P8) : en cours, non vérifiée.**~~ Le travail est sauvé dans
   `travaux/p8-page-des-agents-en-cours.patch` (fait sur le commit `39b12f2` ; il ne s'applique plus tel quel sur `main`,
   où les pages de la politique et de la diplomatie ont touché `ui.js`). Pour le reprendre :
   `git checkout -b p8 39b12f2 && git am travaux/p8-page-des-agents-en-cours.patch && git merge main` (conflits attendus
   dans `web/js/ui.js`, à résoudre en gardant les deux côtés). Contenu : pions 3D des agents (`web/js/hex/agents.js`,
   `maillageAgent` de web_engine), fenêtre de l'agent (`web/js/agents.js` : missions et chance de réussite, scènes
   `sceneMission`), recrutement dans le panneau des places, essais (`tests/agents.test.mjs`,
   `rust/conquete/tests/partie_agents.rs`). Il en était à **déboguer le bouton du duel** ; restaient : prêtre en poste,
   diplomate en ambassade, captures, vérification dans le navigateur.
2. ~~**Retirer l'ancien espion**~~ (commande `spy`, `g.spies`, `rules.spy`, bouton de `ui.js`) une fois P8 fini.
3. ~~**Colonne de boutons à droite (le rail) sur iPad**~~ : avec les boutons Gouvernement et agents, elle risque de ne plus
   tenir en 768 px de haut ; réduire les boutons ou les regrouper (`--rail-n` dans `style.css`).

## 2. Équilibre (outil sur le PC du joueur)

- Lancer `lancer-equilibre.cmd` (Windows) ou `./lancer-equilibre.sh` sur un PC puissant (série par défaut : 9 cartes ×
  32 parties de 50 ans, 2 à 5 h sur 8 à 16 cœurs ; `--rapide` pour un essai), puis donner
  `equilibre/resume-<date>.json` à l'assistant pour les réglages. Le lanceur Windows et le téléchargement de
  l'exécutable n'ont pas encore été essayés pour de vrai.
- Points déjà repérés à régler : révolutions des IA très rares hors des dates historiques ; l'IA recrute peu de prêtres
  (2 contre 64 diplomates en Europe sur l'essai rapide) et garde au plus 2 agents par type ; seuils des ultimatums et
  valeur des clauses diplomatiques ; équilibre des navires jamais mesuré sur une longue partie.

## 3. Moteur : manques connus — fait le 28/11/2026

Tout est fait (détail dans les sections « État » de `SPEC-POLITIQUE.md` et `SPEC-EMPIRE.md`) : estimation de l'accueil
d'une proposition, technologies et alliances des autres camps, tribut réel, échéance des propositions, échanges de
technologies et de places entre IA ; constantes de l'impôt envoyées à la page, « Révolution de France », révolution
gardée pendant la guerre civile, flottes et caractère des rebelles ; entretien des agents dans `me.upkeep`, défense des
universités par l'IA, assassinat d'un général ; plus de plafond à `chemin_mer` (Antilles–Québec), routes commerciales
entre théâtres, comptoirs sur les théâtres coloniaux, corsaires qui pillent les comptoirs, retour des expéditions de
l'IA, revenu de la mer recalculé chaque jour ; tour des IA sur la carte Monde 2,4 s → 2,15 s (départage, repères,
forces des camps en un passage).

Reste :
- **À surveiller avec l'outil d'équilibre** : les échanges de technologies entre IA peuvent accélérer leur diffusion ;
  le prix des denrées suit maintenant l'offre du jour.
- **Vitesse** : la cible de 1,5 s n'est pas atteinte (profil plat ; le gros gain viendrait des structures typées au lieu
  des `Val`). Les repères des chemins sur l'eau coûtent 0,25 s et 19 Mo au premier chemin sur la carte Monde (à mesurer
  sur Raspberry).

## 4. Page et rendu — fait côté jeu le 28/11/2026

Fait (détail : `SPEC-EMPIRE.md`, « Page et rendu », et `SPEC-HEX.md`, « Lacs étroits, rades, chenaux ») : noms des
chenaux des Grands Lacs, lacs étroits en rubans aux niveaux 4 et 8 cases, Saint-Laurent sans retours en arrière, rades
bretonnes et lagune de Venise ; flotte ennemie perdue de vue qui gagne sa balise, scène d'interception, bataille navale
hors de la vue rejouée quand on y va ; clairière sous une troupe arrêtée, colonne masquée dans une ville ; bâtiments à
hexagone fixe ; plus de lumières 2D en double la nuit, calques 2D teintés selon l'heure.

**Demandes à web_engine : faites le 29/11/2026** (web_engine 2.35.0, branche `claude/jolly-franklin-sm7v6k` de web_engine,
**pas encore fusionnée dans `main`** de web_engine : à fusionner, puis `outils/maj-graphismes.sh` sur `main`) : bras de mer sans
repli aux virages (`bornerLargeur`), arbres ajourés sous les troupes (`eclaircir`, plus de clairières), `etat.degages` (prêt, non
utilisé par le jeu), mares des lacs plus petits qu'un hexagone, plantations à trois niveaux, tenues propres des régiments (Garde,
Highlanders, janissaires, turbans, guerriers des Bois, uhlans, hussards ailés, cosaques, fusées de Mysore ; aussi en 2D sur les
cartes d'unité), scènes d'agents (inciter, voler une technologie, université, dénoncer, expulsion) et d'interception en chaloupes.
Reste : plantations pas vues dans une vraie partie coloniale ; ombres et buissons restent pleins sous les troupes ; sur une case de
pleine mer, les chaloupes interceptées ne rejoignent pas la côte ; la coiffure des cavaliers se voit peu sur les cartes d'unité.

Défauts restants : l'étiquette de Détroit recouvre en partie « Rivière de Détroit » ; la lagune de Venise ne fait qu'un
petit ruban à 20 km ; une bataille navale hors de la vue n'est rejouée que si la vue y va dans les deux minutes.

## 5. Mesures à faire sur le vrai matériel

- Raspberry Pi et iPad : fluidité réelle (tout a été mesuré en simulation, processeur ralenti, sans carte graphique),
  seuils de la qualité automatique (55 / 36 ms), temps du tour des IA, ouverture de la carte Monde.

## 6. Plus tard : ce qui manque encore pour ressembler à Empire Total War (hors graphismes)

- **Batailles terrestres dirigées par le joueur** (placement, formations, ordres ; une bataille au tour par tour sur
  hexagones suffirait) — retirées le 17/11/2026 par décision du joueur : à lui de trancher.
- **Batailles navales dirigées par le joueur.**
- ~~**Variété des unités**~~ : fait le 28/11/2026 (`SPEC-UNITES.md`) : Garde à pied et à cheval, 26 régiments nationaux,
  chevrons (0 à 5, sang-froid), cartes d'unité avec fiche. Reste : l'IA ne bâtit pas exprès l'école militaire pour la Garde.
- ~~**Objectifs de campagne**~~ : fait le 28/11/2026 (`SPEC-OBJECTIFS.md`) : campagnes courte, longue, sans fin ; villes et
  places à tenir avant une date ; 61 épisodes historiques. Reste : objectifs visibles dès l'écran de départ, épisodes des
  petits théâtres, réglage de la difficulté à l'usage.
- **Finition de l'interface** (encyclopédie, infobulles, raccourcis, conseiller) et **son / musique** (à vérifier).

## Pour les prochaines sessions

- Les agents parallèles doivent être lancés **depuis le dossier du dépôt web_conquete** (sinon leur copie isolée se crée
  dans web_engine).
- Compiler avec un dossier `CARGO_TARGET_DIR` propre à chaque agent, **dans** le dépôt (le serveur cherche `web/` à
  côté), et en release seulement : un dossier partagé fait échouer des tests au hasard.
