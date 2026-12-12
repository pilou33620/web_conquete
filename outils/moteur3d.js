// Point d'entrée du paquet graphique du jeu (web/graphismes/moteur3d.js), bâti depuis web_engine_3D par outils/maj-graphismes.sh :
// copié dans src/ du clone de web_engine_3D, puis regroupé avec three.js en un seul module. Rien de neuf ici : ce que le jeu
// importe du moteur (hex/plateau.js), sous les noms qu'il emploie.
export * as THREE from 'three';
export * from './engine/index.js';
// la couche du jeu, sur la grille du moteur (src/conquete/ de web_engine_3D)
export * as S from './conquete/scene.js';
export * as P from './conquete/plateau.js';
export * as M from './conquete/modeles.js';
export * as V from './conquete/vie.js';
export * as W from './conquete/monde.js';
export * as Q from './conquete/quartiers.js';
export * as MO from './conquete/modernes.js';
export * as A from './conquete/animations.js';
export * as T from './conquete/toon.js';
export * as Mar from './conquete/marine.js';
export * as Ag from './conquete/agents.js';
// les quartiers (Quartiers.js : QUARTIERS, ETATS, ROT_EAU) et la carte de France en hexagones (france/carte.js)
export * as QU from './engine/Quartiers.js';
export * as FR from './france/carte.js';
// le kit de figurines du moteur (Empire.js : figurine, cavalierF, piece, tenue, style) : les batailles de près (hex/combat3d.js)
export { KIT } from './engine/Empire.js';
