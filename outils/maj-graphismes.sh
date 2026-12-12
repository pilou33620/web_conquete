#!/usr/bin/env bash
# Les graphismes de ce jeu viennent du moteur web_engine_3D : ne pas les modifier ici, mais dans web_engine_3D.
# Le moteur (src/engine, src/anciens) et three.js sont regroupés en un seul module, web/graphismes/moteur3d.js
# (point d'entrée : outils/moteur3d.js), pour que le jeu marche hors ligne (Raspberry Pi, réseau local) sans étape de construction.
#   outils/maj-graphismes.sh [réf]       rebâtit le module depuis web_engine_3D (réf : branche, étiquette ou commit ; main par défaut)
#   outils/maj-graphismes.sh --verifier  vérifie que le module est celui du commit noté dans VERSION.json (CI)
# Il faut git, node et npm (esbuild et three.js aux versions de package-lock.json de web_engine_3D).
set -euo pipefail
cd "$(dirname "$0")/.."
DEST=web/graphismes
DEPOT=https://github.com/pilou33620/web_engine_3D.git
# (SPEC-QUARTIERS.md) le moteur (src/engine : quartiers, cartes…) suit main ; la couche de web_engine que le jeu emploie (src/anciens)
# reste celle de ce commit : web_engine_3D l'a depuis remplacée par src/rendu, d'une autre interface. À reporter quand plateau.js passera à src/rendu.
ANCIENS=5a12bcee9203a0cc42ecbc75db3bd888ff4b300c
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
git clone -q "$DEPOT" "$TMP/moteur"
batir() {   # $1 : commit ; $2 : dossier de sortie
  git -C "$TMP/moteur" checkout -q "$1"
  git -C "$TMP/moteur" checkout -q "$ANCIENS" -- src/anciens
  (cd "$TMP/moteur" && npm ci --silent --no-audit --no-fund >/dev/null)
  cp outils/moteur3d.js "$TMP/moteur/src/conquete.js"
  mkdir -p "$2"
  "$TMP/moteur/node_modules/.bin/esbuild" "$TMP/moteur/src/conquete.js" --bundle --format=esm --minify --legal-comments=none --log-level=warning --outfile="$2/moteur3d.js"
  cp "$TMP/moteur/node_modules/three/LICENSE" "$2/LICENSE-three"
}
if [ "${1:-}" = "--verifier" ]; then
  COMMIT=$(python3 -c "import json; print(json.load(open('$DEST/VERSION.json'))['commit'])")
  batir "$COMMIT" "$TMP/attendu"
  if cmp -s "$TMP/attendu/moteur3d.js" "$DEST/moteur3d.js" && cmp -s "$TMP/attendu/LICENSE-three" "$DEST/LICENSE-three"; then echo "$DEST/moteur3d.js est web_engine_3D ($COMMIT)"
  else echo "$DEST/moteur3d.js diffère de web_engine_3D ($COMMIT) : modifiez les graphismes dans web_engine_3D, puis lancez outils/maj-graphismes.sh" >&2; exit 1; fi
else
  batir "${1:-main}" "$DEST"
  COMMIT=$(git -C "$TMP/moteur" rev-parse HEAD)
  printf '{\n  "commit": "%s",\n  "anciens": "%s",\n  "depot": "https://github.com/pilou33620/web_engine_3D"\n}\n' "$COMMIT" "$ANCIENS" > "$DEST/VERSION.json"
  echo "$DEST/moteur3d.js : web_engine_3D $COMMIT"
fi
