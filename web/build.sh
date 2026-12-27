#!/bin/bash
# Writes the browser version (the game plus a phone frame) to the folder given.
set -euo pipefail
cd "$(dirname "$0")"; A=../app/src/main/assets; OUT=$1
mkdir -p "$OUT"; cp $A/{app,engine,i18n}.js $A/style.css phone.css phone.js "$OUT/"
META='<meta name="claude:search" content="Pasianssi, a solitaire card game to play in the browser with a mouse or by touch, shown on a computer in the shape of an Android phone. Klondike with draw 1 or 3, Spider with 1, 2 or 4 suits, and FreeCell. Undo, hints with a 30 second wait, timer and statistics, in Finnish and English. Cards on a deep green table.">'
sed -e "s|</title>|</title>\n$META|" -e 's|<link rel="stylesheet" href="style.css">|&\n<link rel="stylesheet" href="phone.css">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;600;700\&display=swap">|' \
  -e 's|<script src="engine.js">|<script src="phone.js"></script>\n&|' $A/index.html > "$OUT/index.html"
