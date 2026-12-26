# Uluwatu bauen

Alles auf dem Mac, ohne Colab. Python immer `daten/venv/bin/python -I`, davor `SPOT=uluwatu`.

1. `colab/sentinel.py` lädt 24 Ausschnitte von Sentinel-2 (AWS, ohne Konto). Achtung: Übertragen werden rund 470 MB, übrig bleiben 30 MB. Vorher fragen
2. `colab/bruchlinie.py`: 16 davon sind über der Welle wolkenfrei. Außenkante des Weißwassers, Richtung der Wellenkämme, daraus das Bruchtempo. Schreibt `daten/uluwatu/bruchlinie.json` und ein Kontrollbild
3. `colab/uluwatu.py`: die zwölf Swells, `public/uluwatu.json` und `uluwatu-formen.bin`. Weg (`RIFF`, `AUSSEN`) aus Schritt 2, Sektionen und Tempo von Hand (`WELLEN`)
4. `colab/landschaft_uluwatu.py`: Klippe, Riff, Häuser, Pflanzen, `public/uluwatu-land.bin` und `licht.npy`. Höhen: Copernicus `S09_E115` (16,4 MB), Karte: OpenStreetMap über Overpass (5,6 MB)
5. `kueste/uluwatu.py -- boden` in Blender: `public/uluwatu-boden.webp`
6. `node tests/uluwatu.mjs`

## Was woher kommt

| | Herkunft |
|---|---|
| Lage der Bruchlinie, zweiter Brechpunkt 200 m weiter draußen | gemessen, Satellitenbilder, 10 m |
| Bruchtempo 6 bis 11 m/s zwischen The Peak und Racetrack | gerechnet aus Bruchlinie und Kammrichtung, Wellentempo dabei mit 6 m/s angenommen |
| Ablauf der Vorgabe (47 s), Wandhöhen, 8 bis 11 m/s am 3-m-Tag | aus Videos abgelesen, ±20 %, Wasserstand dort unbekannt |
| Welche Welle bei welchem Stand, Closeout am Racetrack, Südwest schneller | Surfguides |
| Anteil der Closeouts, Tempo im Spiel (5 bis 10 m/s) | angepasst, damit der Autopilot mit jedem Brett durchkommt |
| Boden, Form der Welle, Tidenhub ±0,7 m, wie viel schneller Südwest ist | geschätzt |
| Wie viele Wellen eine Tube haben: Vorgabe 20 %, Racetrack bei Ebbe 60 %, groß 15 und 25 %, klein keine | geschätzt. Surfguides nennen nur die Orte: Racetrack bei Ebbe, Outside Corner selten |
| Offene Wand mit bröckelnder Kante (`WAND` in `spot.js`) | nach dem Video vom 3-m-Tag gesetzt |

Tube ja oder nein entscheidet jede Welle für sich (`tube` je Swell, `lineup.js`), Tempo und Bruchlinie sind dabei gleich. Hohle Stücke und das steile Stück direkt dahinter haben dafür einen offenen Zwilling (`offen` in `typenFuer`). Zum Ansehen: `?tube=1` immer, `?tube=0` nie.

Schneller als 10 m/s fällt der Autopilot aus der Tube. Enden Tuben zu abrupt, schließt sie hinter einem: `k` nach jeder hohlen Sektion erst steigen lassen.
