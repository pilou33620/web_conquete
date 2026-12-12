// Point d'entrée du paquet graphique du jeu (web/graphismes/moteur3d.js), bâti depuis web_engine_3D par outils/maj-graphismes.sh :
// copié dans src/ du clone de web_engine_3D, puis regroupé avec three.js en un seul module. Rien de neuf ici : ce que le jeu
// importe du moteur (hex/plateau.js), sous les noms qu'il emploie.
export * as THREE from 'three';
export * from './engine/index.js';
// les modules de web_engine qui tournent sur la grille du moteur (src/anciens/)
export * as S from './anciens/scene.js';
export * as P from './anciens/plateau.js';
export * as M from './anciens/modeles.js';
export * as V from './anciens/vie.js';
export * as W from './anciens/monde.js';
export * as Q from './anciens/quartiers.js';
export * as MO from './anciens/modernes.js';
export * as A from './anciens/animations.js';
export * as T from './anciens/toon.js';
export * as Mar from './anciens/marine.js';
export * as Ag from './anciens/agents.js';
// les quartiers (Quartiers.js : QUARTIERS, ETATS, ROT_EAU) et la carte de France en hexagones (france/carte.js)
export * as QU from './engine/Quartiers.js';
export * as FR from './france/carte.js';
// le kit de figurines du moteur (Empire.js : figurine, cavalierF, piece, tenue, style) : les batailles de près (hex/combat3d.js)
export { KIT } from './engine/Empire.js';
