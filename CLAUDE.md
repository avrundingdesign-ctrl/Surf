# Szurf

Surfdemo aus der Ich-Perspektive im Browser: Three.js, eigene GLSL-Shader, reines JavaScript, Vite. Ziel: extrem realistisch in Aussehen und Fahrgefühl, dabei 60 Bilder pro Sekunde auf einem Notebook ohne eigene Grafikkarte. Oberfläche, Kommentare und Commits sind deutsch.

## Starten und prüfen

- `npm install`, dann `npm run dev` (http://localhost:5173), `npm test`, `npm run build`
- Adresszusätze: `?spot=saint-leu` echter Spot, dazu `&hoehe=1|1.8|2.8&richtung=200|215|235&periode=12|16&stand=-0.3|0.1|0.5`. `?spot=pipeline` mit `&hoehe=1|1.4|1.8&richtung=285|300|310&periode=13|17&stand=-0.3|0|0.3`. `?nur=hohl|steil|zu|weich` hält eine Sektion fest, `?skala=0.75` feste Auflösung, `?schaum=alt` altes Weißwasser, `?fenster=1` kein Vollbild, `?stufe=leicht|mittel|schwer`. Dazu `?fps` für die Bildrate, `?brett=shortboard|fish|longboard|fishdick` und `?form=hand` (echter Spot ohne gerechnete Wellenformen)
- `werkzeug/` fernsteuert ein unsichtbares Chrome: `bilder.mjs` (welle, fahrt, tube, uebergang), `bildrate.mjs`, `weisspruefen.mjs`, `notebook_probe.py`. Aufruf steht jeweils oben in der Datei, die Adresse des Spiels in der Variablen `SPIEL`
- Änderungen am Aussehen immer mit `bilder.mjs` ansehen, Shaderfehler erscheinen dort als FEHLER. Standbilder reichen nicht: bei allem, was sich bewegt, mehrere Bilder kurz nacheinander vergleichen, im Liegen genauso wie auf der Welle. Der Nutzer spielt auf dem Mac in **Safari**, `werkzeug/safari.swift` macht Bilder in dessen Engine. Die Warnung X3595 unter Windows ist harmlos

## Steuerung (Vorgabe des Nutzers)

Goofy auf einer Linken. `A`/`D` carven die Wand hoch und runter, `Strg` geht in die Knie und bringt am richtigen Punkt Tempo, `S` allein schaut über die Schulter und bremst leicht. `Strg`+`S` ist der Stall: hart bremsen, auch mit `A`/`D`, ohne Schub aus der Hocke, Blick bleibt vorn. Kurz vor der Lippe geht er in die sanfte Bremse über, je schneller sie näher kommt, desto früher (`TUNE.stall*` in `surfer.js`). Cutback: `D`+`S`, dann `S`+`A`. Mit den Brettern: im Turn mit `S` kurz `Strg` antippen löst das Heck.

## Aufbau

- Bezugssystem der Welle: x zum Strand, y nach oben, gefahren wird nach -z. `s` = Meter bis zum Einschlag der Lippe, 0 ist der Einschlag, positiv dahinter
- `profile.js` baut die Wellentabelle je Sektionstyp, `wave.js` ist die Wasseroberfläche für die Physik, `water.js` rechnet **dieselben Formeln** im Shader. Beides immer zusammen ändern. Der Seegang (`chop`) ist nur Aussehen und hebt Brett und Kamera, die Fahrphysik kennt ihn nicht. Im Wasser liegt um das Brett ein eigenes feines Netz (`userData.see`), das große hat dort nur alle 14 m einen Punkt
- Muster auf dem Wasser (Riffel, Schaum, Seegang): Auf der Wand läuft es mit dem Wasser hoch und ist dahinter bis zu 30 m versetzt. Beim Paddeln gilt hinter dem Kamm das feste Muster (`ruecken` in `water.js`), dazwischen wird überblendet. Nie verschieben, das gibt Strudel. Das Loch im großen Netz (`uLoch`) muss in Spalten und Reihen zum feinen Netz passen, sonst sieht man hindurch
- `surfer.js` Physik, `autopilot.js` fährt für Startbild und Tests, `rig.js` Kamera und Körper, `spray.js` Gischt, `sky.js`, `audio.js`, `input.js`
- `weisswasser.js`: 3D-Weißwasser aus der Simulation. Zeit wird zu Ort: Die Stelle z zeigt das Bild zur Zeit t = s / perT. Jeder Sektionstyp nimmt seine eigene Aufnahme, fehlt sie, springt „hohl" ein. `wwformat.js` packt und liest die Datei
- `spot.js` (Sektionen aus 54 gerechneten Swells je Spot, `PASSUNG` = bewusste Abweichungen, damit die Tube fahrbar ist): Saint-Leu und Pipeline, eigene Sektionstypen je Swell statt `TYPES`. Alles, was je Spot anders ist, steht in der Tabelle `SPOTS`. `land.js`: Küste, Ort, Berge. Nahes Land hat seine echte Tiefe, fernes liegt gestaffelt hinter dem Wasser (`TIEFE`)
- `lineup.js`: Unter 180 m Riff wird der Rückweg weniger gerafft. `strand` in `pipeline.json` ist der gemessene Abstand zum Sand, 12 m davor ist für den Paddler Schluss
- `boards.js` rechnet Fahrwerte aus den Maßen, `boardmenu.js` ist die Auswahl
- `stufen.js`: Schwierigkeitsgrade, gewählt im Menü oder in der Pause mit Pfeil hoch/runter, gültig ab dem nächsten Start im Line-up (`R`). „mittel" ist voreingestellt. Ab „mittel" holt einen nach `D` nichts mehr in die Wand zurück (`echt` in `surfer.js`), und die Übungswelle bricht schneller (`tempo` auf `k`, `WAVE.peel` bleibt 5,2). In Saint-Leu ändern sich nur die Fahrhilfen
- Tests: `ride.mjs` Übungswelle, `stufen.mjs` die Schwierigkeitsgrade, `spot.mjs [pipeline]` alle 54 Swells eines Spots, `paddel.mjs [pipeline]` Paddeln, Tauchen und Rückweg, `boards.mjs` die Bretter

## Colab

Nur zum Vorausberechnen, das Spiel selbst läuft lokal. Der Nutzer hat Colab Pro und startet die Notebooks selbst.

- `colab/szurf_voll.ipynb`: Weißwasser je Sektion, gebaut von `bauen_voll.py` aus `wasser.py`, `ablauf.py`, `voll.py`, `bilder.py`. Notebook nie von Hand ändern, sondern neu bauen
- Gemessen auf einer T4: Feinheit 48 (Standard) 7 bis 8 Minuten je Sektion, Feinheit 64 bei „hohl" 29 Minuten. Der Rechner darf dabei nicht in den Standby gehen
- Ergebnis einbauen: `node colab/weisswasser.mjs szurf_voll_hohl.szurf szurf_voll_steil.szurf szurf_voll_zu.szurf szurf_voll_weich.szurf` schreibt `public/weisswasser.bin`. Danach `weisspruefen.mjs`, Bilder aller vier Sektionen und der Übergänge. Der Umrechner greift an drei Stellen ein, das ist nicht simuliert: Löcher oben am Schaumberg werden geschlossen, vor dem Einschlag gibt es kein Spritzwasser, die Linie hinten folgt einer geglätteten Grenze
- `colab/szurf_saintleu.ipynb`: Swells über dem Riff, ist gelaufen und eingebaut

## Pipeline (Oʻahu), gerechnet auf dem Mac ohne Colab

Dieselbe Kette wie Saint-Leu, der Spot steht in `colab/spots.py` und wird mit `SPOT=pipeline` gewählt. Reihenfolge, jeweils `SPOT=pipeline daten/venv/bin/python -I colab/…`: `boden_pipeline.py`, `saintleu.py` (54 Swells, rund 13 Minuten), `sektionen.py`, `riffwellen.py 48` (2 Minuten), dann `node colab/einlesen.mjs --riff pipeline`, dazu `landschaft_pipeline.py`.

- **Nicht das globale Python nehmen:** numpy 2.2.6 rechnet unter Python 3.14 bei großen Feldern still falsch. `daten/venv` hat numpy 2.5.5
- Gemessen: Boden (Laser USACE/NOAA, Herbst 2013, unter allen Fahrten 100 %), Strand, Gelände, Hausumrisse (OpenStreetMap, ODbL). Tiefer als der Laser reicht: CUDEM von NOAA
- Gerechnet: wo, wann und wie hoch sie bricht, Tempo, Form der Lippe. Ab 2,2 m Höhe wirft der Löser eine Lippe, die Iribarren-Zahl trennt dort nicht. Er lässt sie erst 28 bis 51 m hinter der Bruchstelle des Swell-Rechners überschlagen, im Spiel sitzt sie an dessen Bruchstelle
- Angepasst: Weite der Lippe und Öffnung der Tube (`PASSUNG`, dieselben Werte wie Saint-Leu). Der Start liegt am Rand des Gipfels, nicht darin (`anlauf`), sonst kommt man aus dem Paddeln nicht hinein
- Geschätzt: Bäume, Haushöhen, Farben, ab welcher Höhe die Düne bewachsen ist. Die Sonne steht wie an einem Januarnachmittag
- Fehlt: die Rechte (Backdoor), Höhlen im Riff, und der Sand kann heute anders liegen. Aus Nordwest ist die Linke kurz oder macht zu, das ist in echt auch so

Nicht im Projektarchiv: `*.szurf` und `daten/` (rund 870 MB Rohdaten zu Saint-Leu von Shom, IGN und Copernicus, in `daten/pipeline` rund 230 MB zu Pipeline). Zum Spielen und Entwickeln nicht nötig, nur um Boden, Land und Wellenformen neu zu berechnen.

## Regeln

- 60 Bilder pro Sekunde halten. Nur Werte aus derselben Fahrt vergleichen und nur messen, wenn nichts anderes die Grafikkarte nutzt. Zuletzt gemessen (Intel-Notebook, Auflösung 0,75): 60 fps ohne verpasstes Bild, auf der Übungswelle und in Saint-Leu bei großem Swell. Auf dem M4 (Chrome, 0,75) ebenfalls 60 fps, in Safari noch nicht gemessen
- Das Shortboard ist der Maßstab und muss bei gutem Fahren genau so fahren wie bisher. Bezug ist die Stufe „leicht": Alle Tests außer `stufen.mjs` fahren darauf, dort nichts ändern
- Wer nach rechts aus der Wand fährt und keinen Schwung mehr hat, soll wie in echt den Moment zum Zurückdrehen verpassen können (Wunsch des Nutzers, ab „mittel")
- Tempo muss man sich holen (Wunsch des Nutzers): Nach 5 s ohne gelungenen Pump verliert man Schwung (`ruhe`, `schwer`, `netto`), hektische Kantenwechsel bremsen, dauernd `Strg` bringt nichts
- `public/saint-leu*` nicht neu erzeugen, wenn die Rohdaten fehlen. Auf dem Mac liegen sie nicht
- Beim echten Spot immer sagen, was gemessen, gerechnet, geschätzt oder angepasst ist
- Vor jedem Download fragen: Datei, Quelle, Größe

## Stand 22.12.2026

Saint-Leu, Surfbretter und 3D-Weißwasser sind auf `main` zusammengeführt. Die Branches `saint-leu`, `claude/surfbretter-3939ce` und `weisswasser` sind darin enthalten, neue Arbeit geht von `main` aus.

- Saint-Leu und das Aussehen des Weißwassers hat der Nutzer abgenommen
- Die Bretter warten auf seine Rückmeldung vom Probefahren. „Fish 3× dick" ist ein Versuch und kommt vielleicht wieder raus
- Alle Bretter sind in Saint-Leu mit dem Autopiloten auf neun Swells gefahren, ohne Sprünge und ähnlich weit wie das Shortboard. Von Hand ist das noch nicht probiert

Seit 23.12.2026 hat jede Sektion ihre eigene Weißwasser-Aufnahme in Feinheit 48. Das neue Aussehen hat der Nutzer noch nicht abgenommen.

Die Schwierigkeitsgrade ist der Nutzer noch nicht selbst gefahren. Mit dem Autopiloten kommt man gut gepumpt auf jeder Stufe durch, nur „Fish 3× dick" schafft auf „schwer" bloß etwa die Hälfte.

Pipeline ist seit 23.12.2026 auf dem Branch `pipeline` fertig gebaut, aber noch nicht vom Nutzer gefahren. Mit dem Autopiloten sind alle 54 Swells im Stehen ganz zu schaffen, aus dem Paddeln auf „mittel" schafft es das Shortboard bei 9 von 27 Starts bis in den Kanal, im Mittel fährt es 10 s. 60 fps in Chrome auf dem M4 bei Auflösung 0,75, auf dem Intel-Notebook noch nicht gemessen.

Offen: eigenes Brett des Nutzers, Arme und Füße, besserer Ton, ein seltener Sprung ins Wellental, wenn man unter der Lippe durchtaucht (`fly` in `src/surfer.js`, bis 8,5 m; kleinere Rucke beim Aufsetzen klingen weich aus). Ungeprüft: Ton, Vollbild mit Tastatursperre, alles auf dem Mac. Bekannt: Der Schaum wirkt ganz nah eher wie Schnee oder Fels.
