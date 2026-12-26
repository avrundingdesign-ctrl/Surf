#!/bin/bash
# Bringt das gebaute Spiel auf den TRIN-Server: https://trin-clothing.de/surf-it/play/
#   bash werkzeug/hochladen.sh            zeigt nur, was übertragen würde
#   bash werkzeug/hochladen.sh live       überträgt wirklich
# Voraussetzung: ssh prod, und nginx kennt /surf-it/play/ (TRIN-Repo, deploy/nginx-surf-it.conf).
set -euo pipefail
cd "$(dirname "$0")/.."
ZIEL="prod:/var/www/surf-it/"
# Live geht nur, was auf main steht und eingecheckt ist. Neues entsteht in eigenen Zweigen, siehe CLAUDE.md
if [ "${1:-}" = "live" ] && { [ "$(git rev-parse HEAD)" != "$(git rev-parse main)" ] || [ -n "$(git status --porcelain)" ]; }; then echo "Abgebrochen: Hier liegt nicht genau der Stand von main. Nichts hochgeladen."; exit 1; fi
npm run build
[ -f dist/index.html ] && [ -f dist/weisswasser.bin ] && [ ! -f dist/welle_colab.bin ] || { echo "dist ist unvollständig"; exit 1; }
if [ "${1:-}" != "live" ]; then rsync -avzn --delete dist/ "$ZIEL"; echo "Nur angezeigt. Wirklich hochladen: bash werkzeug/hochladen.sh live"; exit 0; fi
# Erst die Dateien, dann die Startseite, dann aufräumen: So findet auch während der Übertragung jeder alles, was er braucht
rsync -avz --exclude index.html dist/ "$ZIEL"
rsync -avz dist/index.html "$ZIEL"
rsync -avz --delete dist/ "$ZIEL"
curl -sSI https://trin-clothing.de/surf-it/play/ | head -1
