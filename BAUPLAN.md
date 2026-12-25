# Bauplan Hossegor (Beachbreak)

Stand 25.12.2026, Teil A. **Es sind keine Mess- oder Kartendaten heruntergeladen und nichts am Spiel gebaut.** Gelesen wurden Katalogseiten, Produktbeschreibungen und Dateigrößen (Kopfzeilen der Server), angesehen wurde die öffentliche Karte des Shom. Der Rechenweg ist an einem erfundenen Boden ausprobiert (Abschnitt 3).

## Kurz

- **Abschnitt: La Gravière bis La Nord** (43,666 bis 43,677 N). Dort hat der Laser die Sandbänke fast lückenlos erfasst, weiter nördlich (Estagnots) nicht
- **Eine Linke gibt es, aber keine feste.** Jede Sandbank bricht nach beiden Seiten. Die Rechnung sucht sich je Swell die beste Linke. Aus Westnordwest ist in echt oft die Rechte die längere, die fehlt im Spiel
- **Closeouts kommen aus der Rechnung**, nicht aus dem Zufall: Am erfundenen Boden macht die Welle auf 21 bis 34 % der Bruchlinie zu, bei höherem Wasser auf 53 %
- **Fünf Downloads, zusammen rund 1,1 GB**, alle frei und ohne Anmeldung. Frei sind auf der Platte noch 8,1 GB. Beim Auspacken braucht es geschätzt 2 bis 3 GB, danach bleiben einige hundert MB (Laserpunkte am Strand) oder ohne die Punkte rund 150 MB

## 1. Downloads

| Datei | Quelle | Lizenz | Größe | Wofür |
|---|---|---|---|---|
| `0340_6300.7z` | Shom/IGN, Litto3D Nouvelle-Aquitaine 2020-2022, [Adresse](https://services.data.shom.fr/INSPIRE/telechargement/prepackageGroup/LITTO3D_NAQ_2020_2022_PACK_DL/prepackage/0340_6300/file/0340_6300.7z) | Licence Ouverte 2.0 | 1.041.117.418 Byte | Meeresboden, Strand, Düne und Gelände in 1 m, dazu die Laserpunkte |
| `540_DTM_1-64_Canyon.emo.zip` | EMODnet/Shom, [Adresse](https://downloads.emodnet-bathymetry.eu/high_resolution/540_DTM_1-64_Canyon.emo.zip) | CC BY 4.0 | 1.514.462 Byte | tiefer Boden mit dem Canyon von Capbreton, rund 30 m, September 2013 |
| `LHD_FXX_…_MNH_…tif`, 8 Kacheln: 0341_6295 bis 0341_6297, 0342_6295 bis 0342_6299 | IGN, LiDAR HD (Flug 4. bis 27.9.2023), Dienst `data.geopf.fr/wms-r` | Licence Ouverte 2.0 | gerechnet: in 1 m zusammen 32 MB, in 0,5 m 128 MB. Der Dienst erzeugt sie beim Abruf und nennt keine Größe | Höhe von Kiefern, Hecken und Dächern |
| Gebäude und Vegetation im Ausschnitt 341400, 6294600 bis 342700, 6298600 (2963 Gebäude, 49 Flächen) | IGN, BD TOPO, Dienst `data.geopf.fr/wfs`, `BDTOPO_V3:batiment` und `zone_de_vegetation` | Licence Ouverte 2.0 ([data.gouv.fr](https://www.data.gouv.fr/datasets/bd-topo-r)) | geschätzt unter 10 MB | Umrisse, Höhen und Stockwerke der Häuser |
| `Copernicus_DSM_COG_10_N43_00_W002_00_DEM.tif` | Copernicus GLO-30, [Adresse](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N43_00_W002_00_DEM/Copernicus_DSM_COG_10_N43_00_W002_00_DEM.tif) | wie bei Saint-Leu und Pipeline, mit Nennung | 32.420.100 Byte | Hinterland und Baskenland im Süden |

MD5 von `0340_6300.7z`: `e1a244c7221cecd08a2e21476870421c`. Geladen am 25.12.2026, die nötigen Kacheln sind ausgepackt, das Archiv ist wieder gelöscht.

Nennung: „Shom - IGN, 2025. https://doi.org/10.17183/LITTO3D_NAQ_2020_2022“.

- **Kleiner geht das große Paket nicht.** Der Shom gibt nur 5-km-Pakete ab, Raster und Punkte zusammen. Ausgepackt werden nur die Kacheln am Strand, dann kann das Archiv weg. `tar` auf dem Mac liest `.7z` laut Versionsangabe, ausprobiert ist es nicht
- **Nicht nötig:** die Nachbarpakete 0340_6295 (1,30 GB) und 0340_6305 (1,07 GB), HOMONIM (425 MB), OpenStreetMap, die LiDAR-HD-Punktwolken (39 bis 264 MB je Kachel), weitere Bergkacheln (bei 40 km deckt der Dunst im Spiel schon 93 % zu)
- **Nachgelegt werden könnte:** Umrisse der Aufnahmejahre (`LITTO3D_NAQ_2020_2022_Assemblage_MNT.7z`, 1.369.420 Byte), falls die Zeitstempel in den Punkten den Tag nicht verraten. Sand und Wellblech von Poly Haven (CC0) liegen von Pipeline schon da. Rote Dachziegel fehlen, die lassen sich in Blender selbst bauen. Ein Bild dafür müsste eigens angefragt werden
- Abruf mit `curl`, beim IGN höchstens eine Anfrage je Sekunde. Pythons eigener Abruf wird dort abgewiesen

## 2. Hat der Laser die Sandbänke erfasst?

Angesehen in der [Auswahlkarte des Shom](https://diffusion.shom.fr/multiproduct/product/configure/id/441), Lücken sind dort grau. Entfernungen aus dem Bild, auf etwa 20 m genau. Tiefen lassen sich daraus nicht ablesen.

| Abschnitt | Breite Nord | Abdeckung |
|---|---|---|
| La Nord | 43,665 bis 43,671 | vom Strand bis etwa 800 m hinaus praktisch lückenlos |
| La Gravière | 43,671 bis 43,677 | Strand, Rinne und innere Bank lückenlos. 450 bis 600 m draußen ein Streifen ohne Werte, etwa 100 m breit |
| Les Culs Nuls | 43,677 bis 43,683 | große Lücke 300 bis 600 m draußen |
| Les Estagnots, Les Bourdaines | 43,683 bis 43,695 | schlecht, lange Lücken genau auf den Bänken |

- Die Lücke vor La Gravière betrifft vor allem große Swells, die schon draußen brechen. Das Raster nimmt je Gegend nur ein Jahr, die Punktwolke enthält alle drei Flugzeiten. Vielleicht füllt ein anderes Jahr die Lücke, sonst wird sie glatt geschlossen und als geschätzt geführt
- Geflogen wurde 7.9. bis 29.10.2020, 30.8. bis 30.10.2021 und 15.4. bis 18.6.2022. Welcher Tag hier gilt, zeigt erst die Datei. Er kommt in den Fußtext im Menü
- Masken mit dem Abstand zum nächsten Messpunkt, wie es sie für La Réunion gibt, nennt die Produktbeschreibung nicht. Den Abstand rechnen wir aus der Punktwolke

## 3. Der Rechenweg am erfundenen Beachbreak

Geprüft mit `saintleu.fall` und `sektionen.ablesen`, unverändert, an einem **erfundenen** Boden (Bank draußen, innere Bank mit Rinnen alle 550 m, Canyon im Süden, 8 m Gitter). Das prüft die Methode und sagt nichts über Hossegor.

| Swell | fahrbare Linke, längste | fahrbare Rechte, längste | macht zu |
|---|---|---|---|
| 1,5 m 12 s aus 300°, Mittelwasser | 84 m | 112 m | 23 % |
| 2,5 m 14 s aus 300° | 54 m | 138 m | 21 % |
| 1,5 m 12 s aus 285° | 90 m | 94 m | 26 % |
| 1,5 m 12 s aus 270° | 122 m | 120 m | 34 % |
| aus 300°, 0,9 m tiefer | 68 m | 76 m | 28 % |
| aus 300°, 0,9 m höher | 96 m | 114 m | 53 % |

- **Das trägt:** Der Löser läuft durch (rund 10 s je Fall), findet je Bank einen Gipfel mit einer Linken und einer Rechten, und die Welle macht bei Flut öfter zu
- **Das trägt nicht: ein einzelner glatter Swell.** Nahe dem Canyon entstehen Streifen, auf 1 km schwankt die Höhe zwischen 0,2 und 3,2 m. Echter Swell hat Streuung. Mit 3 Richtungen und 3 Perioden gemittelt sind es 1,8 bis 2,8 m. Jeder Swell braucht also **neun Läufe**
- Die Tabelle stammt noch aus einzelnen glatten Läufen. Ihre Längen und Anteile ändern sich mit der Mittelung
- **Das trägt nicht: die Bruchlinie quer durch die Rinnen.** `ablesen` überbrückt Stellen, an denen nichts bricht. Am Riff richtig, hier muss die Fahrt dort enden
- Der Canyon dreht die Welle in seiner Nähe um bis zu 8° nach Norden. Das passt zu Mazières u. a. ([EGU2013-375](https://meetingorganizer.copernicus.org/EGU2013/EGU2013-375.pdf)): Bei kleinem bis mittlerem Seegang läuft die Strömung dort nach Norden, vom Wasser aus nach links. Dass die Linken dadurch deutlich besser werden, zeigt die Probe nicht

## 4. Was an den Dateien anders wird

| Datei | Änderung |
|---|---|
| `colab/spots.py` | Eintrag `hossegor`: Lambert-93, `ecke` vor La Gravière, `vor` bis etwa 9 km (der Canyon liegt draußen genau westlich), `seite` 3,3 km, damit der Canyonkopf im Süden mit drin ist. Neu: `nordung` 3,22° (so weit weicht das Lambert-Gitter hier von Nord ab, bei den anderen Spots höchstens rund 1°), `null` 0,316 m (Mittelwasser über IGN69), `streuung` für die neun Läufe, `kante=ufer` |
| `colab/boden_hossegor.py` (neu) | liest `.asc` und Punkte aus Litto3D und das Canyon-Modell. Dessen Höhen gelten über dem niedrigsten Gezeitenstand, also 2,064 m unter IGN69. Danach alles auf Mittelwasser. Lücken wie in `boden_pipeline.py`, Herkunft aus dem Abstand zum nächsten Punkt |
| `colab/saintleu.py`, `riff.py` | neun Läufe je Swell mitteln: Höhe nach Energie, Bruch als Anteil. Ankunftszeit nicht aus der Phase (die springt an den Streifen), sondern aus der gemittelten Laufrichtung entlang der Bruchlinie. Zwei Stufen: außen grob einmal je Richtung und Periode, innen 4 m. Vorgaben für die anderen Spots bleiben gleich |
| `colab/sektionen.py` | statt der Riffkante eine **Grundlinie**: die Uferlinie, über 150 m geglättet, von Süd nach Nord. Die Linke läuft wie in Saint-Leu nach Norden. Braucht kein `contourpy`, das in `daten/venv` fehlt. Neu: `baenke()` trennt an den Rinnen, `strecke()` wählt je Swell die beste Linke. Je Fahrt ein **Schluss**: `rinne` oder `zu`, dazu der Anteil der neun Läufe, in denen sie dort zumacht |
| `colab/riffwellen.py` | Querschnitte an drei Stellen der Bank statt der Riffkante. Ab welcher Höhe sie eine Lippe wirft (`hohl_ab`), wird neu geeicht |
| `colab/einlesen.mjs` | unverändert: `--riff hossegor` |
| `colab/landschaft_hossegor.py` (neu) | nach dem Vorbild der neuen `landschaft_pipeline.py` in `kueste`, mit Dachhöhen aus BD TOPO und Pflanzen aus dem Höhenraster statt aus Punkten |
| `kueste/bauen.py` | neue Pflanzen: Strandkiefer (hoher kahler Stamm, Schirm), junge Kiefer, Tamariske, Ginster, Strandhafer. Wände im baskisch-landaisen Stil: weiß, dunkelrotes Holz, rote Ziegel |
| `src/land.js` | Der trockengefallene Strand fehlt bei Ebbe, weil Dreiecke unter 0 m wegfallen. Grenze auf `stand` minus 0,5 m |
| `src/spot.js` | Eintrag in `SPOTS`, Texte, `strand` je Wasserstand statt fest bei 0,3 m, Schluss `zu` an die Closeouts aus `fahren` übergeben |
| `src/lineup.js`, `ablauf.js`, `main.js` | „Im Kanal“ wird je Spot ein Wort („in der Rinne“). In der Rinne zieht die Strömung hinaus, dort kommt man schneller voran. Stärke geschätzt |
| `tests/spot.mjs` | Erwartungen für Hossegor: nicht „alle bis in den Kanal“, sondern jede Fahrt endet in der Rinne oder im Closeout. Dazu Anteil der Closeouts, Ebbe gegen Flut, Lage des Strands |
| `index.html`, `englisch.js`, `quellen.html` | Menü, Übersetzung, Quellen |

**Swells:** 1,0 / 1,6 / 2,4 m, 10 und 14 s, aus 270° / 285° / 300°, Wasserstand -0,9 / 0 / +0,9 m (mittleres Nippniedrig- und Nipphochwasser, bei Springtide sind es -1,8 und +1,9 m). Zum Vergleich: Am Truc Vert, rund 115 km nördlich, sind es im Mittel 1,7 m und 10,3 s aus Westnordwest ([Quelle](https://pmc.ncbi.nlm.nih.gov/articles/PMC7679394)).

## 5. Reihenfolge

1. Downloads nach Freigabe, auspacken, Archiv löschen
2. `boden_hossegor.py`: Boden bauen, Lücken und Flugtag bestimmen, Karte ansehen. **Hier entscheidet sich, ob La Gravière trägt oder La Nord besser ist**
3. Neun Läufe und zwei Stufen in `riff.py`, `saintleu.py`. Prüfen, dass Pipeline und Saint-Leu dieselben Zahlen liefern
4. 54 Swells rechnen, mit neun Läufen je Swell also 486. Geschätzt 15 bis 30 Minuten auf dem Mac mit sechs Prozessen, hochgerechnet aus rund 10 s je Lauf in der Probe. Vorher mit einem Swell messen
5. `sektionen.py` mit Bänken und Schluss, Karte der Fahrten ansehen
6. `riffwellen.py`, `einlesen.mjs`
7. Küste: Landschaft, Pflanzen und Häuser, Bilder. Erst nach `kueste` in `weiter`, darauf baut sie auf
8. Teil C, sobald die Closeouts in `weiter` sind: Eintrag im Spiel, Rinne, Texte, Tests, Bilder

2 bis 6 und 7 hängen nicht aneinander.

## 6. Was wird was sein

- **Gemessen:** Boden bis etwa 15 bis 20 m Tiefe, Strand, Düne, Gelände, Höhe von Bäumen und Dächern, Umrisse der Häuser, Canyon (2013), Gezeitenstände von Capbreton (Shom)
- **Gerechnet:** wo, wann und wie hoch sie bricht, Tempo, Länge der Linken, wo sie zumacht, Form der Lippe
- **Geschätzt:** Boden in den Lücken und zwischen Laser und Canyon-Modell, Strömung in der Rinne, Pflanzenarten, Fassaden, Farben
- **Angepasst:** Weite der Lippe und Öffnung der Tube (`PASSUNG` wie an den anderen Spots), Höchsttempo des Bruchs, Fahrplan der Sets
- **Muss dabeistehen:** Sandbänke wandern. Gerechnet wird die Lage vom Tag des Fluges, heute liegen sie anders. Der Canyon stammt aus einem anderen Jahr als der Strand
- **Fehlt:** die Rechte, der Einfluss der Strömung auf die Welle

## 7. Fragen an den Nutzer

1. Dürfen die fünf Posten aus Abschnitt 1 geladen werden (rund 1,1 GB bei 8,1 GB freiem Platz)?
2. Vorgabe beim Start: Swell aus West (längere Linke) oder Westnordwest (häufiger, die Linke ist kürzer)?
3. Wie oft soll sie zumachen: so oft wie gerechnet, oder mindestens etwa jede zweite Welle?
4. Licht: Vorschlag ist ein Nachmittag Anfang Oktober gegen 17.30 Uhr. Die Sonne steht dann rund 22° hoch über dem Meer (Richtung 240°), so hoch wie in Pipeline. Oder früh am Morgen mit der Sonne hinter den Kiefern?

## 8. Risiken

- Die Bank vom Flugtag könnte bei La Gravière keine gute Linke haben. Dann La Nord, dieselben Dateien reichen
- Eine Fahrt ist kurz, eher 50 bis 120 m als 250 m wie in Saint-Leu. Das ist in echt so
- Bei Flut bricht sie fast am Strand, dann ist womöglich nichts fahrbar. Solche Swells fallen aus der Liste oder bekommen einen Hinweis
- Die flache Neigung wirft im Löser vielleicht keine Lippe, obwohl La Gravière für Tubes bekannt ist. Dann käme die Form aus der Übungswelle und hieße geschätzt
