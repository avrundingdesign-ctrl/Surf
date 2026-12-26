# Bauplan Nias: Lagundri Bay

Die erste richtige Rechte. Wunsch des Nutzers: „es braucht auch mal eine gute rechte, zum beispiel nias“.

## Lage und Blick
- Südspitze von Nias, 0,57° N, 97,73° O. Hufeisenförmige Bucht, nach Süden offen. Das Riff liegt an der Westseite vor Sorake
- Der Swell kommt aus Südwest, die Welle läuft nach Norden in die Bucht. Der Bruch wandert vom Riffeck 118 m nach Nordost, die Fahrt geht also nach rechts
- Beim Fahren liegen voraus die Hügel der Ostseite und die Bucht. Zurück an den Start geht es nach Südwest, Sorake mit seinen Losmen liegt dann 43° rechts voraus
- Sonne: Mitte Juni gegen 16.55 Uhr, 22° hoch in Westnordwest, also hinter den Palmen von Sorake

## Die Welle
- Weg der Bruchstelle: etwa 20 m vor der gemessenen Riffkante (`WEG` in `nias.py`). Es ist ein Riff, jede Welle bricht an derselben Stelle
- Drei Größen (Wellen bis 1,9 / 2,9 / 3,7 m, die Wand ist 1,15-mal so hoch), je Ebbe und Flut, 100 / 118 / 130 m lang. Nur eine Swellrichtung: Ohne Tiefenplan wäre jede weitere erfunden
- Start am Riffeck, lange Wand, Tube, Schulter in den Kanal. Klein bleibt ohne Tube. Bei Ebbe ist sie hohler und schneller als bei Flut
- Datei `public/nias.json` wie `saint-leu.json`, gerechnet als Linke, `seite: -1` an jedem Swell. `ort` und `lauf` stehen wie auf der Karte

## Echt oder geschätzt
| | |
|---|---|
| Gemessen | Berge, Lage und Kante der Riffplatte: Copernicus GLO-30, Raster 30 m, Radar 2011 bis 2015, also nach dem Beben von 2005. Küstenlinie, Strand, Wege, Felder, Umrisse der Häuser, Lage von fünf Losmen: OpenStreetMap |
| Gerechnet | Schatten und Licht am Boden, was man vom Wasser aus sieht |
| Übernommen | Form der Lippe: gerechnet am Riff von Saint-Leu, nicht an diesem |
| Geschätzt | Boden unter Wasser, Höhe, Tempo, Länge und Sektionen der Welle, Wasserstand, Höhe der Riffplatte unter 30 m Auflösung, 28 weitere Losmen, alle Haushöhen, alle Pflanzen, Farben |

Einen Tiefenplan der Bucht haben wir nicht gefunden. Wie viel das Beben das Riff gehoben hat, geben die Quellen verschieden an (0,8 bis 2,9 m), im Spiel steckt davon keine Zahl.

## Küste
Ablauf wie bei Pipeline und Hossegor, `src/kueste.js` zeichnet. Reihenfolge:

1. `SPOT=nias python colab/nias.py`: Welle und Lippenformen
2. Blender mit `kueste/nias.py -- baeume haeuser`: Palmen und Fassaden mit fertigem Licht
3. `SPOT=nias python colab/landschaft_nias.py`: Riff, Boden, Häuser, Pflanzen
4. Blender mit `kueste/nias.py -- boden`: Bild vom Boden

Neu in `kueste.js` ist das trockene Riff (`riff` im Kopf der Landdatei): Fels mit Algen, in den Tümpeln spiegelt sich der Himmel. Bei Ebbe liegen 61 % der Platte frei, bei Flut 3 %.

Prüfen: `node tests/nias.mjs`, `node tests/paddel.mjs nias weg`
