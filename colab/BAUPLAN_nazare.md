> Der Abschnitt zur Küste ist überholt: Seit 25.12.2026 ist sie nach dem Küsten-Ablauf gebaut, die Schritte stehen oben in `colab/kueste_nazare.py`.

# Bauplan Nazaré (Praia do Norte)

Teil A, Stand 25.12.2026. Es ist nichts heruntergeladen, kein Konto angelegt und am Spiel nichts geändert. Teil B (Boden und Küste) wartet auf die Freigabe der Downloads, Teil C (Welle im Spiel) auf die Closeouts in `weiter`.

## Das Wichtigste

1. **Die Linke passt.** Sie führt vom Felsen weg nach Norden, das Spiel muss nicht gespiegelt werden. Eine Quelle widerspricht, siehe Abschnitt 2.
2. **Die Welle trägt schon heute bis 20 m**, wenn man sie nur vergrößert: Der Autopilot kommt in 15 von 16 Fahrten 45 s durch, ohne Sprünge und ohne ungültige Werte. Kaputt sind zwei Kameras, der Kanal, der Rand des Wassers, Weißwasser, Gischt, Line-up und die Sichtprüfung der Küste (Abschnitt 3).
3. **Der Meeresboden vor dem Leuchtturm ist bis in den Canyon vermessen**, aber aus zwei Dateien: Der Laserscan endet schon bei 7 bis 11 m Tiefe, das Fächerlot schließt dort an. Weiter als 450 m nördlich des Turms bleibt zwischen 8 und 40 m nur ein 115-m-Raster.
4. Ohne Konto sind es rund 195 MB Downloads. Davon sind 158 MB das Landmodell, das sich durch wenige Kacheln mit DGT-Konto ersetzen ließe.

## 1. Daten

Größen kommen aus reinen Kopfabfragen an die Server, geladen wurde nichts.

| Nr. | Datei | Quelle | Lizenz | Größe | Wofür | Anmeldung |
|---|---|---|---|---|---|---|
| 1 | [`590_HR_Lidar_Centro.emo.zip`](https://downloads.emodnet-bathymetry.eu/high_resolution/590_HR_Lidar_Centro.emo.zip) | Instituto Hidrográfico, APA, IGP über EMODnet, [Datenblatt](https://sextant.ifremer.fr/geonetwork/srv/api/records/SDN_CPRD_590_HR_Lidar_Centro) | CC BY 4.0, „nicht für die Navigation“ | 22,9 MB | Sandbank und Strand, Raster rund 11 x 14 m, Laserscan 2011 | nein |
| 2 | Ausschnitt aus dem [EMODnet-DTM](https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCapabilities) (Schicht `emodnet__mean`), 39,45 bis 39,75° N, 9,45 bis 9,05° W | EMODnet Bathymetry | CC BY 4.0 ([Katalog](https://emodnet.ec.europa.eu/geonetwork/srv/api/records/cf51df64-56f9-4a99-b1aa-36b8d7b743a1), nachgelesen) | rund 0,4 MB (gerechnet: 384 x 288 Punkte) | Canyon und tiefes Wasser, Raster rund 115 m | nein |
| 3 | [`590_HR_Nazare.emo.zip`](https://downloads.emodnet-bathymetry.eu/high_resolution/590_HR_Nazare.emo.zip) | Instituto Hidrográfico über EMODnet | CC BY 4.0 | 1,8 MB | Canyonkopf und Bucht südlich der Landspitze, rund 22 x 29 m, Fächerlot 2011, reicht bis 450 m nördlich des Leuchtturms | nein |
| 4a | [`mdt_2014_dados.zip`](https://gis.ciimar.up.pt/gisData/geral/costa/mdt_2014_dados.zip) | Kopie der Universität Porto (CIIMAR) vom 2-m-Küstenmodell 2014/2015 der DGT | DGT: CC BY 4.0. Inhalt der Kopie nicht geprüft | 157,8 MB (ganze Küste) | **unbrauchbar:** geladen, enthält nur 40,97 bis 41,92° N, also nicht Nazaré, wieder gelöscht. Das Land kommt jetzt aus Nr. 1 | nein |
| 4b | statt 4a: 6 bis 8 Kacheln Gelände- und Oberflächenmodell 2024, 50 cm oder 2 m, aus dem [Datenzentrum der DGT](https://cdd.dgterritorio.gov.pt) | DGT | CC BY laut [dados.gov.pt](https://dados.gov.pt) und [lidar.pt](https://lidar.pt/) | je Kachel höchstens 1 MB (2 m) oder 16 MB (50 cm), gerechnet für 1 km Kantenlänge | dasselbe, zehn Jahre neuer, mit Häusern | **ja**, kostenloses [Konto mit E-Mail](https://www.generic-mapping-tools.org/GMTjl_doc/tutorials/dgt_lidar/tut_dgt_lidar_pt.html) |
| 5 | [`Copernicus_DSM_COG_10_N39_00_W010_00_DEM.tif`](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N39_00_W010_00_DEM/Copernicus_DSM_COG_10_N39_00_W010_00_DEM.tif) | Copernicus GLO-30 | frei, auch Bearbeiten und Weitergeben, mit fester Nennung ([Lizenz](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf), nachgelesen) | 9,9 MB | ferne Hügel | nein |
| 6 | Umrisse von Häusern, Wegen, Fort, etwa 3 x 5 km über die Overpass-Abfrage | OpenStreetMap | ODbL | 1 bis 3 MB (geschätzt) | Ort auf dem Sítio | nein |

Nur wenn Nr. 1 vor dem Praia do Norte zu früh aufhört: „LIDAR DSM Nazaré“, 25 m, 39,49 bis 39,75° N und 9,21 bis 9,00° W, CC BY 4.0, [Datenblatt](https://emodnet.ec.europa.eu/geonetwork/srv/api/records/219da730-8d84-4d60-9f2e-fd722b3158d7). Der Server mit der Datei zeigt gerade ein falsches Zertifikat, darum ist die Größe unbekannt. So nicht laden.

**Pflichttexte Copernicus** (gehören zu den Quellen des Spiels): „produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved“ und „The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30“.

### Was die Dateien wirklich hergeben (geladen am 25.12.2026)

| Tiefe | bis 450 m nördlich des Leuchtturms, mit Canyonkopf | weiter nördlich |
|---|---|---|
| 0 bis 11 m | Laser, 11 x 14 m | Laser, 11 x 14 m (Rand bei 7 bis 11 m Tiefe) |
| 11 bis 40 m | **Fächerlot, 22 x 29 m** | nur EMODnet-DTM, 115 m |
| tiefer | Fächerlot, sonst DTM | DTM |

Der Laserscan allein reicht also nicht. Das Fächerlot (Nr. 3) reicht aber viel weiter, als sein Datenblatt angibt, und deckt die Stelle vor dem Leuchtturm ab, an der die großen Wellen brechen. Beide passen im Median auf 0,0 m zusammen. Nördlich davon ist der Hang im groben Raster glatt und flach.

Verworfen: EMODnet-Kachel F6 (156,5 MB, der Ausschnitt Nr. 2 reicht), Gebäudekarte der DGT (751 MB, ganz Portugal), OSM-Auszug Portugal (432 MB), Küstenmodelle direkt von der DGT (nur per Kontaktformular, eventuell mit Kosten). Eine Vermessung des Praia do Norte mit Jetski oder Schnorchel habe ich nicht gefunden.

Zu beachten:
- **Bezugshöhen:** Der Boden zählt ab tiefster Gezeit (LAT), das Land ab Cascais 1938. Belegt durch das Instituto Hidrográfico: Das Seekartennull liegt auf dem portugiesischen Festland 2,00 m unter Cascais 1938. Damit ist gerechnet.
- **Alter:** Der Boden ist von 2011, Sandbänke wandern. Die Form der Bank am Tag einer echten Riesenwelle kennt niemand.
- **Genauigkeit:** Eine [Arbeit von 2026](https://egusphere.copernicus.org/preprints/2026/egusphere-2026-2778/) bezweifelt selbst, dass die vorhandenen Tiefen genau genug sind.

## 2. Fahrtrichtung

**Ergebnis: Die Linke wird gefahren, sie führt nach Norden vom Felsen weg. Kein Spiegeln.**

Gerechnet: Der Leuchtturm steht bei [39,6044° N, 9,0853° W](https://en.wikipedia.org/wiki/Fort_of_S%C3%A3o_Miguel_Arcanjo), der Strand bei [39,6119° N, 9,0856° W](https://en.wikipedia.org/wiki/Praia_do_Norte_(Nazar%C3%A9)), also 830 m genau nördlich. Wer zum Strand schaut, blickt nach Osten und hat Norden links. Die Linke entfernt sich vom Felsen, die Rechte läuft auf ihn zu.

Belege dafür:
- [Surfer](https://www.surfer.com/culture/surfing-nazare): Gesucht sind die Linken, sie führen von der Landspitze weg. Rechte nimmt man selten, ein Sturz endet in den Felsen (Seite gesperrt, nur in der Zusammenfassung der Suche gelesen)
- [Surfer Today](https://www.surfertoday.com/surfing/things-you-didnt-know-about-nazare): Rechte werden selten gefahren, der schlechteste Ort für das Ende einer Fahrt ist an der Klippe. Bildunterschrift „never go right“ (ebenfalls nur über die Suche)
- [Waves](https://www.waves.com.br/expedicao/portugal-classico-a-nazare-dos-tubos/): eine Linke bricht nahe der Klippe mit dem Fort (Seite gelesen)
- [Windsurf](https://www.windsurf.co.uk/featured/winters-tale-nazare/4): Wer die Rechte suchte, kam genau vor dem Leuchtturm heraus, „the most dangerous place to finish your ride“ (Seite gelesen)

**Widerspruch:** Ein zweiter Text von [Surfer Today](https://www.surfertoday.com/surfing/how-to-successfully-ride-a-big-wave-in-nazare) nennt ausgerechnet die Linke gefährlich, sie ende über Felsen. Nach der Lage geht das nur, wenn von Land aus gesehen links gemeint ist. Klären konnte ich es nicht, die Seite ist für mich gesperrt. Wer Nazaré kennt, sollte einmal draufschauen.

**Wo stehen Klippe und Leuchtturm im Bild?** Gerechnet für angenommene Startplätze 250 bis 600 m vor und 100 bis 800 m nördlich des Turms, Welle aus 285 bis 315°: 67 bis 138° rechts der Fahrtrichtung, 270 bis 890 m entfernt. Das Bild reicht nur 54 bis 60° nach rechts.
- Geradeaus die Wand entlang: nicht im Bild, voraus liegt der lange Strand
- Beim Hinabfahren, im Bottom Turn und im Cutback dreht der Blick nach rechts: **dann steht die Klippe voll im Bild**
- Blick über die Schulter (`S`): zeigt über die Welle nach hinten, die Klippe bleibt knapp draußen
- Beim Hineinziehen, im Wasser, im Replay und vom Strand: im Bild

Würde man doch die Rechte wollen, müsste die ganze Szene samt Bewegung an der z-Achse gespiegelt werden (Wasser, Körper, Tasten, Ton, Aufnahmen). Das wäre ein eigenes Projekt und ist hier nicht nötig.

### Was die Rechnung ergeben hat (25.12.2026)

18 Swells (5, 6,5 und 9 m draußen, 14 und 18 s, aus 285, 300 und 315°), Raster 10 m. Gerechnet mit einer Periode und einer Richtung je Swell. An der steilen Canyonwand ist das Verfahren nur eine Näherung.

- Es brechen einzelne Spitzen nebeneinander, nicht eine lange Wand: Der Swell kreuzt sich mit dem Teil, den der Canyon ablenkt. Am Bruch 10 bis 18 m hoch, das 1,6- bis 2,4-fache der Höhe draußen
- Die Linke läuft von der Spitze 90 bis 220 m nach Norden, 7 bis 20 s ab dem Einschlag. Mit dem Anlauf auf dem noch glatten Swell sind 15 bis 25 s eine echte Fahrt
- Die drei Größen im Spiel (`public/nazare.json`, gebaut mit `colab/nazare.py spiel`):

| Wand | Swell draußen | Start (Ost, Nord ab Leuchtturm) | ab Einschlag | über Grund | angepasst um | Boden dort |
|---|---|---|---|---|---|---|
| 12 m | 6,5 m, 18 s, 285° | −375, 345 | 13,5 s, 96 m | 45 bis 83 km/h | +3 % | Laser |
| 15 m | 9 m, 14 s, 285° | −425, 79 | 14,6 s, 122 m | 53 bis 87 km/h | −3 % | halb vermessen, halb Modell |
| 20 m | 9 m, 18 s, 315° | −840, 259 | 12 s, 172 m | 74 bis 91 km/h | −1 % | Fächerlot |

## 3. Was bei 15 bis 20 m bricht

Gerechnet mit den echten Klassen des Spiels, alle Sektionen im gleichen Verhältnis vergrößert. Gefahren vom Autopiloten mit dem Shortboard.

| | 3 m (heute) | 15 m | 20 m |
|---|---|---|---|
| Tempo der Welle `c` | 8,0 m/s | 17,9 m/s (64 km/h) | 20,7 m/s (74 km/h) |
| Maßstab `L` / `Z` | 1 / 1 | 5,0 / 2,24 | 6,7 / 2,58 |
| höchste Stelle, Sektion „hohl“ | 3,5 m | 17,6 m | 23,4 m |
| Lippe fällt | 0,85 s | 1,90 s | 2,19 s |
| Lippe schlägt ein bei x | 4,0 m | 20 m | 27 m |
| Punktabstand der Tabelle, Wand / Lippe | 0,09 / 0,14 m | 0,45 / 0,70 m | 0,60 / 0,94 m |
| Fahrt über Grund, Mittel | 37 km/h | 70 km/h | 80 km/h |
| Autopilot, nur Linie, 8 Fahrten zu 45 s | 8 geschafft | 8 geschafft | 7 geschafft |
| Weg zum Strand in 45 s | 360 m | 805 m | 930 m |

Zum Vergleich: [Porsche](https://newsroom.porsche.com/en/2024/scene-passion/porsche-sebastian-steudtner-big-wave-arena-nazare-portugal-christophorus-410-35991.html) nennt für Nazaré „up to 80 km/h“. `c` passt auch zur Einzelwelle in 15 bis 26 m Tiefe (16 bis 21 m/s).

**Seitliches Brechen:** Es bleibt heute bei jeder Größe gleich schnell (`WAVE.peel` 5,2). Streng im Maßstab wäre es 2,2- bis 2,6-mal so schnell, dann sind Autopilot-Fahrten nach 5 bis 21 s vorbei. Mit 1,5-mal hält er 18 bis 45 s. Vorschlag: aus dem gerechneten Swell nehmen und so begrenzen, dass über Grund rund 80 km/h herauskommen. Das ist dann **angepasst**.

| Was bricht | Warum | Abhilfe | Aufwand |
|---|---|---|---|
| Kameras „Aus dem Wasser“ und „Von oben“ | Öffnung `40 − 9·(L−1)`: 4° und 8° bei 15 m, **−11° und −7°** bei 20 m | Formel mit Untergrenze | klein |
| Kamera „Vom Strand“, „Hinterher“ | feste 58 m und 4 m Abstand, die Wand ist 23 m hoch | Abstand mit `L` | klein |
| Deckel der Wandhöhe | `sektionstyp()` schneidet bei 4,6 m ab | Deckel je Spot | klein |
| Kanal | `KANAL = −13` ohne `Z`: Die Lippe hängt dort schon 2 bis 3 m über, das Ende der Welle bräche | mal `Z`, in `wave.js` und im Shader von `water.js` zusammen. Ändert auch den Riesenswell leicht | klein, Tests nötig |
| Rand des Wassers | Das Netz endet nach 900 m. Aus 18 bis 24 m Höhe liegt der Rand 10 bis 14 px unter dem Horizont, im Tele 26 bis 36 px | bis 2.500 m: 263 statt 219 Reihen | klein, rund 20 % mehr Reihen |
| Feines Netz am Brett | 22 m Radius, die Wand ist höher | größer mit gleicher Punktzahl | mittel |
| Farben, Schaumreste, Riffel | feste Meter (`ruecken`, `form`, `windform`, `vH`) | mit `L` | mittel |
| Weißwasser | Netz nur 66 m lang, das sind 10 bis 13 m im Maß der Übungswelle. Knubbel 5- bis 7-mal zu groß | Reihen strecken, Feinrelief in echten Metern lassen | groß, größte Frage beim Aussehen |
| Gischt | nur 62 m Strecke, Tropfen leben 0,7 bis 1,6 s, die Lippe fällt 2 s | Strecke und Lebensdauer mit `L` und `Z`, mehr Teilchen | mittel, kostet Bildrate |
| Tabelle der Welle | `s` reicht nur bis −54 bis 20 bzw. −47 bis 17 im Übungsmaß | Grenzen mit `Z` | klein |
| Fahrphysik | Kurvenradius 21 m bei 20 m/s, Schwellen in Metern und m/s gelten für 3 m | eigener Satz Werte nur für das Tow-Brett, Shortboard auf „leicht“ bleibt unberührt | groß |
| Brettwerte | Tabelle des Widerstands endet bei 15 m/s | bis 30 m/s | klein |
| Landung und Absprung | Grenzen 7,2 und 11,5 m/s: Bei schnellerem Brechen stürzt der Autopilot oft mit „Hart gelandet“ | Grenzen für das Brett mit Schlaufen, Airs abschalten | mittel |
| Paddeln | 18 bis 21 m/s holt niemand paddelnd ein | Jetski, Abschnitt 4 | groß |
| Line-up | Abstand der Wellen rund 300 m (17 s), Nachbarwellen nur bis 330 m, `raffung` wächst mit `L` | eigene Werte | mittel |
| Küste | `sichtbar()` in `land.js` rechnet mit höchstens 230 m Weg und 6 m Augenhöhe und ließe zu viel weg | 900 m und 25 m | klein |
| `formen.bin` | Int16 in 2-mm-Schritten endet bei 65 m | Faktor im Kopf der Datei | klein |
| Riesenswell | 2 m mehr sind hier sinnlos | Schalter ausblenden | klein |

Kein Problem, anders als zuerst vermutet: Das Dach der Tube wird bei 20 m an allen geprüften Stellen gefunden, Sprünge je Rechenschritt bleiben unter 0,15 m, das Aufnahmeformat passt sich dem Wertebereich an, das Rechnen der Tabelle dauert wie bisher 0,1 s.

**Nicht gemessen:** die Bildrate. Am teuersten werden Gischt und Weißwasser, weil sie viel mehr Bild füllen.

## 4. Einstieg, Brett, Rückweg (Vorschlag)

- **Hineinziehen:** Start draußen hinter dem Jetski an der Leine, schon im Stehen. Der Jetski fährt mit der Welle, 65 bis 75 km/h. `A` und `D` schwingen seitlich, `Strg` lässt los. Der Jetski dreht nach Norden über die Schulter ab. Zu früh losgelassen: Die Welle läuft durch. Zu spät: Man steht zu tief und die Lippe kommt.
- **Übergabe an die Fahrt:** oben auf der Wand, `s` um −20·`Z`, mit Schwung nach vorn. Dazu kommt ein neuer Modus in `ablauf.js` neben Paddeln und Fahren.
- **Brett „Tow“:** rund 1,83 m, schmal, etwa 8 kg, Schlaufen. Belegt ist nur die Spanne: [4,5 bis 9 kg](http://www.surfscience.com/topics/types-of-surfboard/other/the-tow-in-surfboard), 5'5" bis 6'2", andere Quellen 8 kg und mehr mit Blei. Breite, Finnen und Rocker sind geschätzt. Hier das einzige Brett, sonst nicht wählbar.
- **Zurück:** Der Jetski holt einen ab, 3 bis 4 s Szene mit Griff an den Schlitten, dann Schnitt nach draußen. Nach einem Sturz kommt nach 14 bis 18 s die nächste Welle, so lange hat er Zeit. Durch die Bruchzone zu paddeln wäre falsch.
- **Ende der Welle:** Bis zum Strand sind es nur einige hundert Meter. Realistisch sind eher 15 bis 30 s je Fahrt (geschätzt), nicht 45.

## 5. Küste in Blender

Größe im Bild bei 1080 Zeilen und 74° Öffnung:

| Entfernung | Klippe unter dem Turm, 50 m | Sítio, 110 m | Turm, 8 m | Haus, 7 m | Mensch |
|---|---|---|---|---|---|
| 300 m | 119 px | 263 px | 19 px | 17 px | 4 px |
| 500 m | 72 px | 158 px | 12 px | 10 px | 2,5 px |
| 800 m | 45 px | 99 px | 7 px | 6 px | 1,6 px |
| 1.500 m | 24 px | 53 px | 4 px | 3 px | 0,8 px |

Höhen: Sítio 110 m laut Porsche. Turm 26 und Licht 164 laut [Foghorn](https://www.foghornpublishing.com/Digest/database/uniquelighthouse.cfm?value=1585), ohne Einheit, vermutlich Fuß, also 8 und 50 m. Ganz rot, auf der Westecke der Terrasse (nach freien Fotos; die Datenbank nennt fälschlich einen weißen Turm).

- **Modell:** Landspitze und Klippe (Raster 2 m reicht, ab 800 m unter 2 px), Fort und Leuchtturm fein genug für 150 m, weil Replay und Klippenkamera näher herangehen. Gelände als Polarnetz wie in `kueste`
- **Bild:** Häuser mit Wandstücken aus einem Atlas wie in `kueste/bauen.py`, Zuschauer als 4 bis 6 Pappfiguren in Gruppen, Büsche, ferne Hügel
- **Licht:** fest eingebacken wie bei `kueste`. Die Nordseite der Klippe liegt im Winter den ganzen Tag im Schatten, das muss so aussehen
- **Dunst:** Mit dem heutigen Wert sind nach 500 m noch 52 %, nach 1.500 m 14 % übrig. Für Nazaré schwächer stellen
- **Neue Kamera „Von der Klippe“** neben dem Leuchtturm: der Blick, den alle kennen

### Gebaut am 25.12.2026

`colab/kueste_nazare.py` (Gelände, Karte, Häuser) → `kueste/nazare.py backen` in Blender (rund 1,5 Minuten) → `colab/kueste_nazare.py packen` → `src/nazareland.js`. Ansehen mit `werkzeug/nazare.html` und `werkzeug/nazare.mjs`, prüfen mit `tests/nazare.mjs`. Noch nicht ins Spiel eingebunden, das ist Teil C.

- 2,8 MB, rund 100.000 Dreiecke, dazu 520 Zuschauer mit je rund 170
- Licht: 15. Februar, gegen 16.30 Uhr UTC, Sonne 16,4° hoch aus 236°. Gewählt, weil die Seite zum Surfer im Januar ganz im Schatten läge. Himmel und Rücklicht etwas heller als an den anderen Spots, wegen des weißen Wassers davor (angepasst)
- Bei 78° Öffnung ist die Klippe aus 850 m (20-m-Welle) nur etwa 35 px hoch, aus 400 m (12 und 15 m) etwa 75 px. Ein engerer Blickwinkel für Nazaré würde sie größer machen, das ist in Teil C zu entscheiden
- Die gestaffelte Tiefe aus `land.js` löst in 800 m nur rund 1,5 m auf. Gegen genaue Tiefe verglichen sind je Bild unter 0,1 % der Bildpunkte falsch verdeckt
- Quellen für die Seite `public/quellen.html` fehlen noch: EMODnet mit den drei portugiesischen Stellen, OpenStreetMap, Copernicus (Wortlaut in Abschnitt 1)

| Budget | MB (geschätzt) |
|---|---|
| Wellenformen und Swells | 0,9 |
| Gelände mit Lichtkarte | 1,5 |
| Klippe, Texturen | 1,2 |
| Fort und Leuchtturm | 0,4 |
| Häuser, Zuschauer, Büsche | 0,5 |
| Jetski mit Fahrer | 0,8 |
| Summe | 5,3 von 8 |

## 6. Änderungen am vorhandenen Weg

| Datei | Änderung |
|---|---|
| `colab/spots.py` | Eintrag `nazare`, UTM 29, `meridian=-9`, `tief` 300, Gebiet rund 10 x 10 km, Wellen aus 285, 300, 315°, 14 und 18 s, zwei Wasserstände |
| `colab/raster.py` | liest nur GeoTIFF. Kleiner Leser für `.emo` (Textdatei) dazu |
| `colab/boden_pipeline.py` | als Vorlage für `boden_nazare.py`: drei Raster zusammensetzen, Bezugshöhen, Naht im Brechbereich zeigen |
| `colab/riff.py`, `saintleu.py` | Raster 8 bis 10 m reicht (die Welle ist in 25 m Tiefe über 200 m lang), damit bleibt das große Gebiet bei 1 bis 1,6 Mio. Punkten. Die Gleichung gilt für sanfte Hänge, am steilen Canyonrand nur ungefähr |
| `colab/sektionen.py` | feste Grenzen (`ZU`, `WEICH`, `KURZ`, `BLICK`, `MACHBAR` 10,5 m/s, 3 bis 20 m/s) mit der Größe, Sandbank statt Riffkante |
| `colab/riffwellen.py` | Querschnitt −220 bis 80 m ist zu kurz, Tiefe am Eingang 25 bis 34 m |
| `colab/einlesen.mjs`, `src/profile.js` | Faktor für Int16 |
| `colab/landschaft_pipeline.py` | als Vorlage. Erst nach dem Zusammenführen von `kueste`, sonst doppelte Arbeit |
| `src/spot.js` | Eintrag in `SPOTS`, Deckel und eigene `PASSUNG` |
| `src/land.js` | Grenzen in `sichtbar()`, Farben |
| `src/lineup.js`, `ablauf.js`, `paddler.js` | Jetski statt Paddeln |
| `src/main.js`, `englisch.js` | Ort im Menü, neue Texte, Riesenswell aus |
| `tests/` | eigenes `nazare.mjs`. `spot.mjs` prüft Wand unter 6 m und Höhe unter 9 m, `riesen.mjs` läuft über alle Spots: Nazaré dort ausnehmen |
| Bestenliste | neuer Ort braucht eine Migration im TRIN-Repo |

## 7. Reihenfolge

1. Downloads freigeben, Nr. 1 und 2 zuerst. **Prüfen, wie weit Nr. 1 vor dem Praia do Norte hinausreicht.** Bei einer Lücke zwischen 10 und 50 m Tiefe über das 25-m-Raster neu entscheiden
2. Boden zusammensetzen, Karte und Schnitte ansehen
3. Swell rechnen und mit der Arbeit von 2026 vergleichen: Bündelung am Nordrand des Canyons, am stärksten aus 275 bis 315°
4. Bruchlinie, Lage zum Leuchtturm und Länge der Fahrt bestimmen. Danach die Annahmen aus Abschnitt 2 und 5 berichtigen
5. Küste in Blender: Gelände, Klippe, Fort, dann Ort und Zuschauer. Vorher `kueste` abwarten
6. Nach den Closeouts: Maßstab in Wasser, Kameras, Kanal, Line-up, mit Vergleich, dass die anderen Spots gleich bleiben
7. Tow-Brett und Fahrphysik, dann Jetski und Rückweg
8. Weißwasser und Gischt, dann Bildrate messen
9. Tests, Texte, Bestenliste

## 8. Was woher kommt

- **Gemessen:** Meeresboden (2011), Gelände (Laser 2011, 11 x 14 m, dahinter Copernicus). **Kartiert:** Umrisse von Häusern und Fort, Klippenkanten, Höhle, Wege (OpenStreetMap)
- **Gerechnet:** Bündelung durch den Canyon, Bruchstelle, Laufrichtung, Tempo, Form der Welle im Querschnitt
- **Geschätzt:** Steilheit und Schichten der Klippe, Höhen und Stufen des Forts, Sandbank von heute, Haushöhen, Farben, Pflanzen, Zuschauer, Breite und Finnen des Bretts, Abläufe mit dem Jetski
- **Angepasst:** Höhe der Welle (auf 15 bis 20 m gesetzt, genannt wird, welcher Swell draußen dazu nötig wäre), Tempo des Brechens, Weißwasser aus den Aufnahmen für 3 m

## 9. Fragen an den Nutzer

1. Dürfen die Dateien 1, 2, 3, 5 und 6 geladen werden, zusammen rund 38 MB?
2. Land: die Kopie aus Porto mit 158 MB ohne Konto, oder legst du ein kostenloses DGT-Konto an und lädst 6 bis 8 Kacheln? Die Kacheln sind neuer und enthalten die Häuser. Meine Empfehlung: Konto
3. Welche Größen sollen wählbar sein? Vorschlag: 12, 15 und 20 m
4. Kurze echte Fahrten von 15 bis 30 s oder länger als in echt?
5. Jetski selbst mitlenken (Vorschlag oben) oder nur den Moment des Loslassens wählen?
6. Rückweg als kurze Szene mit Schnitt, oder jedes Mal ganz mitfahren?
7. Tube und Airs an dieser Welle erlauben? Vorschlag: Tube ja, Airs nein
8. Wetter: klarer Wintertag mit tiefer Sonne oder grauer Sturmtag?
9. Soll Nazaré in die Bestenliste, mit eigener Wertung?
10. Eine eigene Weißwasser-Simulation in dieser Größe über Colab: erst entscheiden, wenn die gestreckte Fassung zu sehen ist?

Rechenskripte: `rechnen.mjs` und `rechnen2.mjs` in `/private/tmp/claude-501/s/756646487342/scratchpad/nazare/` (nicht im Projekt, werden irgendwann gelöscht).
