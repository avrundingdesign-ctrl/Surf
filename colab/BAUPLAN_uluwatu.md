# Uluwatu bauen

Alles auf dem Mac, ohne Colab. Python immer `daten/venv/bin/python -I`, davor `SPOT=uluwatu`.

1. `colab/sentinel.py` lädt 24 Ausschnitte von Sentinel-2 (AWS, ohne Konto). Achtung: Übertragen werden rund 470 MB, übrig bleiben 30 MB. Vorher fragen
2. `colab/bruchlinie.py`: 16 davon sind über der Welle wolkenfrei. Außenkante des Weißwassers, Richtung der Wellenkämme, daraus das Bruchtempo. Schreibt `daten/uluwatu/bruchlinie.json` und ein Kontrollbild
3. `colab/uluwatu.py`: die zwölf Swells, `public/uluwatu.json` und `uluwatu-formen.bin`. Weg (`RIFF`, `AUSSEN`) aus Schritt 2, Sektionen und Tempo von Hand (`WELLEN`)
4. `colab/fels_uluwatu.py` (rund 10 s): die Klippe als Band entlang der Küste, fein fürs Licht (`daten/uluwatu/zwischen/fels.npz`) und grob fürs Spiel (`public/uluwatu-fels.bin`), dazu 32 lose Blöcke. Längen zählen ab der Bucht von Suluban, positiv nach Nordosten
5. `kueste/uluwatu.py -- baeume` und `-- haeuser` in Blender (je rund 25 s, dürfen gleichzeitig laufen): Tafeln mit acht Pflanzen und den Fassaden. Vor Schritt 6, der liest ihre Maße
6. `colab/landschaft_uluwatu.py`: Gelände (weicht unter dem Fels aus), Riff, Häuser, Pflanzen, `public/uluwatu-land.bin` und `licht.npy`. Höhen: Copernicus `S09_E115` (16,4 MB), Karte: OpenStreetMap über Overpass (5,6 MB)
   Schreibt auch `public/uluwatu-flach.webp`, die Karte der Riffplatte für die Wasserfarbe
7. `kueste/uluwatu.py -- fels boden` in Blender (rund 2 Minuten, `-- probe boden` in 15 s grob): Licht auf den Fels, `public/uluwatu-fels.webp` und `-boden.webp`. Schnell ansehen ohne Spiel: `-- ansicht Ordner`
8. `node tests/uluwatu.mjs`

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
| Lage und Höhe der Klippenkante, Ort von Suluban, Tempel, Häuser oben | gemessen, Copernicus 30 m und OpenStreetMap |
| Querschnitt der Klippe (Schichten, Hang, Blöcke, Überhang), Warungs auf Stützen, Pflanzen, Fassaden, Riffflecken, alle Farben | geschätzt nach Fotos und Video, nichts übernommen |
| Licht auf Fels, Boden, Pflanzen | gerechnet für Ende Juni, 16.40 Uhr |
| Dünung bis zum Horizont (`duenung.js`): Takt und Richtung aus den geplanten Wellen | Höhe angepasst (rund 1,6-mal so hoch wie in echt), kurze Kreuzdünung geschätzt |
| Offene Wand mit bröckelnder Kante (`WAND` in `spot.js`) | nach dem Video vom 3-m-Tag gesetzt |

Tube ja oder nein entscheidet jede Welle für sich (`tube` je Swell, `lineup.js`), Tempo und Bruchlinie sind dabei gleich. Hohle Stücke und das steile Stück direkt dahinter haben dafür einen offenen Zwilling (`offen` in `typenFuer`). Zum Ansehen: `?tube=1` immer, `?tube=0` nie.

Schneller als 10 m/s fällt der Autopilot aus der Tube. Enden Tuben zu abrupt, schließt sie hinter einem: `k` nach jeder hohlen Sektion erst steigen lassen.

## Fallen bei der Klippe

- Flächen müssen nach außen zeigen (`normalen` in `fels_uluwatu.py`), sonst rechnet Blender sie schwarz. Das gilt auch für die losen Blöcke
- `boden` und `top` kennen je Quadratmeter nur die höchste Stelle. In der Wand ist das die Oberkante, darum bekommen Pflanzen am Fels ihre Sonne aus der Richtung der Felsfläche (letzte Spalte von `kandidaten`)
- Schattenkörper der Büsche müssen Licht durchlassen, sonst steht auf dem Fels ein schwarzer Fleck
- Der Tempel steht am richtigen Ort, ist aber von keiner Stelle der Welle zu sehen, die nähere Klippe verdeckt ihn
