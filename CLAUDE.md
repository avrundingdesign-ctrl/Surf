# Szurf

Surfdemo aus der Ich-Perspektive im Browser: Three.js, eigene GLSL-Shader, reines JavaScript, Vite. Ziel: extrem realistisch in Aussehen und Fahrgefühl, dabei 60 Bilder pro Sekunde auf einem Notebook ohne eigene Grafikkarte. Oberfläche, Kommentare und Commits sind deutsch.

## Starten und prüfen

- Das Spiel heißt nach außen „Surf It“ (by TRIN), im Code weiter `szurf`
- `npm install`, dann `npm run dev` (http://localhost:5173), `npm test`, `npm run build`
- Adresszusätze: `?spot=saint-leu` echter Spot, dazu `&hoehe=1|1.8|2.8&richtung=200|215|235&periode=12|16&stand=-0.3|0.1|0.5`. `?spot=pipeline` mit `&hoehe=1|1.4|1.8&richtung=285|300|310&periode=13|17&stand=-0.3|0|0.3`. `?spot=hossegor` mit `&hoehe=1|1.6|2.4&richtung=270|285|300&periode=10|14&stand=-0.9|0|0.9`. `?spot=nias` mit `&hoehe=1|1.6|2.4&stand=-0.2|0.3`. `?spot=nazare` mit `&wand=12|15|20`. `?seite=rechts|links` jede Welle andersherum (zum Testen). `?nur=hohl|steil|zu|weich` hält eine Sektion fest, `?skala=0.75` feste Auflösung, `?schaum=alt` altes Weißwasser, `?fenster=1` kein Vollbild, `?stufe=leicht|mittel|schwer`, `?riesig` jede Welle 2 m höher (`?riesig=0` normal), `?wind=0…60&weht=ablandig|cross|auflandig` oder ein Winkel in Grad (0 = zum Strand, 180 = aufs Meer). Dazu `?fps` für die Bildrate, `?brett=shortboard|fish|midlength|longboard|fishdick`, `?closeout=0…1` (Anteil der Wellen, die am Ende zumachen, zählt nicht für Rekorde) und `?form=hand` (echter Spot ohne gerechnete Wellenformen), `?figur=aus` ohne Körper, `?schatten=aus` ohne Schatten von Figur und Brett
- `werkzeug/` fernsteuert ein unsichtbares Chrome: `koerper.mjs` (der Körper im Spiel: unten, hocke, turn, zug, seite, zurueck, liegen, sitzen, tauchen, pop, aussen, zugaussen), `figur.mjs` (die Figur allein), `bilder.mjs` (welle, fahrt, tube, paddel, uebergang, linse, schaum), `bildrate.mjs`, `weisspruefen.mjs`, `notebook_probe.py`. Aufruf steht jeweils oben in der Datei, die Adresse des Spiels in der Variablen `SPIEL`
- Änderungen am Aussehen immer mit `bilder.mjs` ansehen, Shaderfehler erscheinen dort als FEHLER. Standbilder reichen nicht: bei allem, was sich bewegt, mehrere Bilder kurz nacheinander vergleichen, im Liegen genauso wie auf der Welle. Der Nutzer spielt auf dem Mac in **Safari**, `werkzeug/safari.swift` macht Bilder in dessen Engine. `bedienung.mjs` klickt sich durch Menü, Pause und Wiederholung, `ton.mjs` rechnet eine Fahrt als WAV-Datei zum Messen und Anhören. Die Warnung X3595 unter Windows ist harmlos

## Steuerung (Vorgabe des Nutzers)

Goofy auf einer Linken. `A`/`D` carven die Wand hoch und runter, `Strg` oder `Option` (Mac, Wunsch des Nutzers; am PC `Alt`) geht in die Knie und bringt am richtigen Punkt Tempo, `S` allein schaut über die Schulter und bremst leicht. `Strg`+`S` ist der Stall: hart bremsen, auch mit `A`/`D`, ohne Schub aus der Hocke, Blick bleibt vorn. Kurz vor der Lippe geht er in die sanfte Bremse über, je schneller sie näher kommt, desto früher (`TUNE.stall*` in `surfer.js`). Ab „mittel“ ist er ein Balanceakt (Wunsch des Nutzers, `bremse` in `stufen.js`, `TUNE.zuLang`): Kurz halten bringt in die Tube, wer länger hält, wird langsamer als die Welle, und die Tube verschluckt ihn. Draußen beißt er bis zu kleinerem Tempo (`stallB`). „leicht“ bremst wie bisher. Cutback: `D`+`S`, dann `S`+`A`. Überall, wo hier `Strg` steht, gilt genauso `Option`, auch beim Duckdive. Hinweise im Code mit `<kbd>Strg</kbd>` schreiben, auf dem Mac macht `beschrifte` in `input.js` daraus „Option“. Mit den Brettern: im Turn mit `S` kurz `Strg` antippen löst das Heck.

Rechte (Vorgabe des Nutzers): `A` lenkt immer nach links, `D` immer nach rechts. Auf einer Rechten geht `D` also die Wand hoch, Cutback `A`+`S`, dann `S`+`D`. Goofy oder Regular im Menü und in der Pause, voreingestellt Goofy. In Hossegor wählt man beim Aufstehen: `A` oder `D` halten, ohne Taste zählt, wohin das Brett zeigt.

Maus: Taste halten und ziehen dreht nur den Kopf, beim Loslassen geht der Blick weich zurück. `K` oder der Knopf im Menü blendet den Körper aus und ein, die Wahl bleibt gespeichert.

Wind: Im Menü und in der Pause mit Windrose, Regler und fünf Vorgaben (`VORGABEN` in `windmenu.js`), die Wahl bleibt gespeichert. Bricht im Liegen eine Kabbelwelle über einem, kurz mit `Strg` drunter durch.

Drumherum: `P` oder `Esc` Pause, `R` zurück ins Line-up, `V` auf der Welle von außen, im Wasser und in der Pause die letzte Welle als Wiederholung (dort `V` Kamera, `S` Zeitlupe, Leertaste anhalten, Pfeile 3 s springen), `H` Hinweise, `K` Körper, `M` Ton. Alles mit `Cmd` gehört dem Browser.

## Aufbau

- Bezugssystem der Welle: x zum Strand, y nach oben, gefahren wird nach -z. `s` = Meter bis zum Einschlag der Lippe, 0 ist der Einschlag, positiv dahinter
- `profile.js` baut die Wellentabelle je Sektionstyp, `wave.js` ist die Wasseroberfläche für die Physik, `water.js` rechnet **dieselben Formeln** im Shader. Beides immer zusammen ändern. Der Seegang (`chop`) ist nur Aussehen und hebt Brett und Kamera, die Fahrphysik kennt ihn nicht. Im Wasser liegt um das Brett ein eigenes feines Netz (`userData.see`), das große hat dort nur alle 14 m einen Punkt
- Muster auf dem Wasser (Riffel, Schaum, Seegang): Auf der Wand läuft es mit dem Wasser hoch und ist dahinter bis zu 30 m versetzt. Beim Paddeln gilt hinter dem Kamm das feste Muster (`ruecken` in `water.js`), dazwischen wird überblendet. Nie verschieben, das gibt Strudel. Das Loch im großen Netz (`uLoch`) muss in Spalten und Reihen zum feinen Netz passen, sonst sieht man hindurch
- `surfer.js` Physik, `autopilot.js` fährt für Startbild und Tests, `rig.js` Kamera und Körper, `spray.js` Gischt, `sky.js`, `audio.js`, `input.js`
- `weisswasser.js`: 3D-Weißwasser aus der Simulation. Zeit wird zu Ort: Die Stelle z zeigt das Bild zur Zeit t = s / perT. Jeder Sektionstyp nimmt seine eigene Aufnahme, fehlt sie, springt „hohl" ein. `wwformat.js` packt und liest die Datei. Ab 9 m zeichnet `fern()` (abgenommen, nicht ändern), unter 4,5 m `nahe()` mit Blasen, Streifen und Löchern, dazwischen wird überblendet. Knubbel nie auf den flachen Schaum legen, das flimmert. `uBrett` ist die Größe des Bretts gemessen am Shortboard, daran läuft der Schaum aus
- `spot.js` (Sektionen aus 54 gerechneten Swells je Spot, `PASSUNG` = bewusste Abweichungen, damit die Tube fahrbar ist): Saint-Leu und Pipeline, eigene Sektionstypen je Swell statt `TYPES`. Alles, was je Spot anders ist, steht in der Tabelle `SPOTS`. `land.js`: Küste, Ort, Berge. Nahes Land hat seine echte Tiefe, fernes liegt gestaffelt hinter dem Wasser (`TIEFE`)
- Hossegor (Beachbreak): 36 von 54 Swells haben eine fahrbare Linke, sonst gilt der nächstliegende. Boden gemessen im September 2020, das Gitter ist 3,22° gegen Nord verdreht (die Fälle nennen die wahre Richtung, Land und Sonne liegen im Gitter), gerechnet mit `SPOT=hossegor`. `verlege` legt die Bank weiter hinaus und streckt die Wellen (Wunsch des Nutzers vom 25.12.2026, vorher endete jede Fahrt am Strand): Ende mindestens 100 m vor dem Sand, 82 bis 120 m lang, Tempo 4,5 bis 6,5 m/s. Wer `hossegor.json` liest, muss es danach durch `verlege` schicken. `closeoutFuer` legt fest, wie oft es zumacht (angepasst, gut jede zweite Welle, auf „leicht“ etwa jede dritte). Fast die Hälfte davon macht schon mitten auf der Strecke zu (`frueh`, dritte Bahn in `wave.js`, `zu` ist dann 2). `rinne: true` in `SPOTS` heißt: kein Kanal, sondern eine Rinne mit Strömung hinaus. Welche Spots die Bestenliste annimmt, steht in `SPOTS_ONLINE` in `online.js`
- Rechte (`spiegel.js`): Gerechnet wird **immer eine Linke**, gefahren nach -z. `wave.seite` (+1 links, -1 rechts) klappt die Projektion der Kamera um, Welt-z = seite · z. Was in echt nicht gespiegelt ist (Sonne, Muster, Land, Logo, Körper, Tasten, Ton), wird vorher zurückgespiegelt. Hinweise mit `A`/`D` im Code immer für die Linke schreiben, `fuerSeite()` tauscht sie. Nazaré: Etwa jede dritte Welle ist eine Rechte
- Gipfelwelle (`gipfel.js`, nur Hossegor): Jede Welle hat ihre eigene Bahn und bricht vom Gipfel nach beiden Seiten. `Ablauf.wende()` dreht die Tabellen um, im Raum ändert sich nichts. Nie `wave.wende()` allein aufrufen, sonst wissen Kamera, Gischt und Spur nichts davon. `waehleSeite()` in `ablauf.js` entscheidet beim Aufstehen, `Surfer.herum()` dreht das Brett, wenn die Taste gegen seine Richtung steht. Gemessen mit dem Autopiloten: mit dem Brett in Fahrtrichtung stehen nach 5 s alle noch, gerade angepaddelt mit Taste rund zwei Drittel, gegen die Richtung des Bretts meist nicht
- Nias (`public/nias.json` aus `colab/nias.py`): die erste echte Rechte. Gemessen sind nur Riffkante, Lage und Berge, **Tiefendaten gibt es nicht**. Höhe, Länge und Tempo sind geschätzt, die Lippenformen aus Saint-Leu übernommen
- Nazaré (12, 15 oder 20 m Wand, mit dem Jetski hineingezogen, immer Tow-Brett): `schlepp.js` ist der Ablauf statt `ablauf.js`, `nazarespiel.js` alles, was es nur dort gibt (Klippenkameras, Szene danach), `jetski.js` Modell und Seil, `nazareland.js` die Küste mit ihren Bildern, `public/nazare.json` die drei Wellen. Maßstab: `wave.ml` für Längen, `wave.mz` für Zeiten, Tempo und `s`, bei allen anderen Wellen 1, im Shader heißt der Schalter `GROSS`. Klippenkameras brauchen die nahe Bildgrenze bei 6 m. Angepasst: Die Welle läuft 27 bis 34 % schneller als gerechnet, damit sie fahrbar ist. Küste neu rechnen: Schritte oben in `colab/kueste_nazare.py`
- `shorebreak.js`: kleine Welle am Sand, nur Aussehen, nur bei Spots mit `rinne`. `UFER` darin sagt, wie weit ein Punkt hinter der Wasserlinie liegt, `water.js` und `weisswasser.js` lassen die große Welle damit auslaufen, `wave.js` kennt das bewusst nicht. In `main.js` muss das Land vor dem Wasser entstehen, sonst fehlt dem Wasser die Wasserlinie
- `kueste.js` zeichnet Küsten der Fassung 2 (`fassung` im Kopf der Landschaftsdatei), so soll jede Küste gebaut werden (Wort des Nutzers, 25.12.2026): Orte und Höhen aus Laserdaten (`colab/kronen.py`, `colab/landschaft_pipeline.py`), Pflanzen, Fassaden, Dächer und Sand mit fertigem Licht aus Blender (`kueste/bauen.py`), im Spiel nur noch Bilder. Die Bilder nie von Hand ändern. Saint-Leu hat noch die einfache Küste aus `land.js`. Ansehen mit `bilder.mjs kueste bild "spot=pipeline"`
- `lineup.js`: Unter 180 m Riff wird der Rückweg weniger gerafft. `strand` in `pipeline.json` ist der gemessene Abstand zum Sand, 12 m davor ist für den Paddler Schluss
- `wind.js`: Windsee, Schaumkronen, Böen, Luftwiderstand und was der Wind mit der Wellenform macht. Was gerechnet, geschätzt und angepasst ist, steht oben in der Datei. Bei `RUHE` (10 km/h ablandig) ändert sich an Fahrgefühl und Wellenform nichts, daran hängen alle Tests außer `wind.mjs`. Physik, Kamera und Shader lesen dieselben Wellen (`hoehe` und `windhoehe`, `windform` steht zweimal: `wind.js` und `water.js`). Dreht der Wind, baut `neueForm` in `main.js` die Wellentabelle neu, am echten Spot mit dessen `passung`. `windmenu.js` ist das Bedienfeld im Menü und in der Pause
- Körper: `figur.js` lädt `public/surfer.glb` und macht nasse Haut und Stoff daraus, `pose.js` rechnet die Haltung im Raum des Bretts (ohne Bild, testbar). Nur Aussehen: Der Körper richtet sich nach Auge und Brett, nie umgekehrt. Haltungen sind geschätzt, nicht aufgenommen. Hände und Unterarme weichen dem Brett aus (`frei` in `pose.js`), die Beine schwingen im Liegen mit eigener Trägheit (`beine`). `eintauchen.js` macht Tropfen, Schaumwirbel und Ringe an den Händen (`uHand` im Wasser-Shader). Was unter Wasser liegt, wird ein zweites Mal durchscheinend gezeichnet, dafür hinterlässt das Wasser eine Marke im Schablonenbild (`MARKE` in `water.js`)
- `surfer.glb` nie von Hand ändern, sondern mit `figur/bauen.py` neu bauen (Blender 5.2 ohne Fenster, dazu die Erweiterung MPFB; Haut, Haare und Hände aus den CC0-Paketen von MakeHuman in `daten/figur/`)
- `wertung.js`: 0 bis 10 Punkte je Welle, die zwei besten zählen, dazu Rekorde je Spot und Stufe im Browserspeicher. Schaut nur zu, die Punktwerte sind nach Augenmaß gesetzt. Mit `?nur`, `?auto`, `?form` und `?welle` zählt kein Rekord. `lernen.js`: Einführung auf der ersten Welle, ein Schritt nach dem anderen
- `aufnahme.js` speichert 60-mal je Sekunde den Zustand der Fahrt (kein Film) und spielt ihn ab, das echte Spiel steht solange still. `kamera.js`: Kameras von außen und die Regie. `darstellen()` in `main.js` bringt alles Sichtbare auf einen Stand und gilt für Spiel und Wiederholung. Braucht das Bild einen neuen Wert vom Surfer, muss er in die Listen oben in `aufnahme.js`
- `audio.js`: Klang komplett erzeugt, keine Aufnahmen
- Riesenswell (`riesenmenu.js`, `hoeher()` in `profile.js`, `plus` in `spot.js`): jede Wand 2 m höher, gewählt im Feld über dem Wind, gültig ab dem nächsten Start im Line-up, eigene Rekorde. Längen wachsen mit der Größe, Zeiten und Tempo mit der Wurzel (Froude). `wave.L` und `wave.Z` sind dieser Längen- und Zeitmaßstab, sonst genau 1. Neue Grenzen in Metern oder in `s` damit malnehmen. An den echten Spots ist die Höhe angepasst und nicht gerechnet, Bruchlinie und Bruchtempo bleiben die des gewählten Swells
- `boards.js` rechnet Fahrwerte aus den Maßen, `boardmenu.js` ist die Auswahl. `farbrand()` legt fest, wo das Farbfeld endet (Modell und Menübild), wer die Fußstellung in `pose.js` ändert, zieht es nach. `board.js` zeichnet Ober- und Unterseite nebeneinander in ein Bild, in Metern, mit dem TRIN-Logo aus `public/trin-logo.svg`. Fünf Karten passen gerade so ins Menü, für ein sechstes Brett muss es umgebaut werden
- Closeouts (Wunsch des Nutzers): Das letzte Stück bricht fast auf einmal statt in den Kanal zu laufen. `Wave.bahnen` hält beide Fassungen als fertige Tabelle, `waehle(zu)` schaltet um, `lineup.planen()` entscheidet je Welle mit eigenem Zufall (`welle.zu`). Die Bruchlinie des Riffs (`sRoh`) bleibt immer die alte. Übungswelle: Anteil in `stufen.js`, auf „leicht“ keine. Spots: `closeout: { anteil, laenge, k }` im Eintrag in `SPOTS`, Saint-Leu und Pipeline haben keine. Eine eigene Wave-Klasse verlängert ihre Tabelle in `weiter`, nicht in `extend`
- `linse.js`: Wasser auf der Linse nach Sturz, Duckdive und Kabbelwelle, nur aus den eigenen Augen. `Naesse` ist das Modell ohne Bild, `Linse` zeichnet es über das fertige Bild, trocken kostet es nichts. `renderer.render` allein zeigt keine Tropfen, dafür `linse.zeichne()` hinterher aufrufen
- `stufen.js`: Schwierigkeitsgrade, gewählt im Menü oder in der Pause mit Pfeil hoch/runter, gültig ab dem nächsten Start im Line-up (`R`). „mittel" ist voreingestellt. Ab „mittel" holt einen nach `D` nichts mehr in die Wand zurück (`echt` in `surfer.js`), und die Übungswelle bricht schneller (`tempo` auf `k`, `WAVE.peel` bleibt 5,2). An den echten Spots ändern sich nur die Fahrhilfen
- Tests: `ride.mjs` Übungswelle, `stufen.mjs` die Schwierigkeitsgrade, `spot.mjs [pipeline]` alle 54 Swells eines Spots, `paddel.mjs [pipeline]` Paddeln, Tauchen und Rückweg, `boards.mjs` die Bretter, `riesenwelle.mjs` und `nazare.mjs` Nazaré, `closeout.mjs` die Closeouts, `linse.mjs` das Wasser auf der Linse, `paddel.mjs [pipeline] wild` ob das Brett in wilden Fahrten irgendwo springt, `wind.mjs` Fahrt und Kreislauf bei Wind, `wertung.mjs` Punkte, Rekorde und Einführung, `riesen.mjs` der Riesenswell, `aufnahme.mjs [pipeline]` ob die Wiederholung genau die gefahrene Welle zeigt, `figur.mjs` der Körper über den ganzen Kreislauf (Füße auf dem Brett, nichts springt, Hände nicht im Brett, aber im Wasser), `seite.mjs` ob die Rechte genau wie die Linke fährt, `gipfel.mjs` die Gipfelwelle und die Seitenwahl, `nias.mjs`, `seil.mjs` das Seil in Nazaré
- **Speicher:** Am 26.12.2026 ist der Mac (16 GB) abgestürzt, sehr wahrscheinlich an drei gleichzeitigen Läufen von `closeout.mjs`. Tests dürfen gefahrene Wellen nicht sammeln, nur Messwerte. Nicht mehrere Agenten gleichzeitig alle Tests laufen lassen

## Zweige

- **`main` = was live ist.** Neues sammelt sich auf `weiter` (Wunsch des Nutzers vom 25.12.2026: erst fertig bauen, nicht jedes Mal live gehen). Nach `main`, auf GitHub und live nur auf sein ausdrückliches Wort. Das Repo auf GitHub ist öffentlich
- Probefahren immer auf http://localhost:5173, dort läuft `weiter`
- Größere Teile entstehen in eigenen Ordnern unter `.claude/worktrees/` und kommen dann nach `weiter`. In jedem steht in `STAND.md` (nicht im Archiv), was fertig ist und was als Nächstes kommt, damit eine neue Sitzung dort weitermachen kann

### Beim nächsten Livegang

- Neue Manöver oder Spots: zuerst der Shop (TRIN-Repo), dann das Spiel. Formel in `src/lib/surf-game-score.ts`, Spots in `GAME_SPOTS` dort, dazu eine Migration (`surf_scores` prüft den Spot) und die Texte in `surfIt.ts` (de, en). Im Spiel `SPOTS_ONLINE` in `online.js` und `FASSUNG` in `wertung.js`, danach `node werkzeug/beispiele.mjs schreiben` und die Datei in beide Repos
- Vorher die Live-Datenbank sichern und nachsehen, ob der Server genau den Stand von `main` im TRIN-Repo hat
- Dann `weiter` nach `main` und erst danach `werkzeug/hochladen.sh live`

## Online (trin-clothing.de)

- **Live seit 25.12.2026:** https://trin-clothing.de/surf-it. Das Spiel liegt auf dem Server in `/var/www/surf-it/` und kommt unter `/surf-it/play/` direkt von nginx (`/etc/nginx/snippets/surf-it.conf`), die Seite davor und die Bestenliste liegen im TRIN-Repo („Avrunding SIte“, `/surf-it` und `/api/surf-it/…`). Hochladen: `werkzeug/hochladen.sh`, ohne `live` zeigt es nur an. **Auch Updates gehen nur auf ausdrückliches Wort des Nutzers live**
- `start.js` ist der Einstieg (Sprache, Handy-Hinweis, WebGL, Ladeanzeige) und holt erst dann `main.js`. `laden.js` lädt mit Fortschritt, `vollbild.js` Vollbild und Tastensperre
- Texte: im Code steht Deutsch, `t('…')` übersetzt, Tabelle in `englisch.js`. Neuer Text heißt neuer Eintrag, `tests/sprache.mjs` findet fehlende. `?lang=de|en`
- Bestenliste (`online.js`): eine Liste je Welle, Punkte nach oben offen (`punkteVon` in `wertung.js`). Der Server rechnet nach, **dieselbe Formel steht im TRIN-Repo in `src/lib/surf-game-score.ts`**. Wer sie oder die Fahrphysik ändert: `node werkzeug/beispiele.mjs schreiben`, Datei `tests/surf-it-beispiele.json` in beide Repos, Formel in beiden ändern, `FASSUNG` erhöhen. Gibt es den Server nicht, spielt es sich wie bisher
- `paket.js` verkleinert die Aufnahme, der Admin sieht sie mit `?fahrt=ID`. Schummeln ist erschwert, aber nicht ausgeschlossen: Preise nie automatisch vergeben
- Beides zusammen lokal: TRIN bauen und starten, `npm run build`, `TRIN_URL=http://localhost:3300 node werkzeug/vorschau.mjs 5178`. Prüfen mit `werkzeug/vollbild.mjs` und `werkzeug/online.mjs`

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

## Stand 26.12.2026

Live seit dem Abend des 26.12.2026 (`main` = 35c6fbb, Shop = 2d216a2), vom Nutzer mit „passt alles“ abgenommen: Rechte mit Goofy/Regular, Nias, Hossegor mit A-Frames und Seitenwahl, Durchtauchen im Closeout, Seil und Griff in Nazaré. Bekannt: Mit dem Rücken zur Welle ragt der Körper an der Lippe manchmal groß ins Bild und wirkt von außen in tiefer Hocke zu krumm. Bildrate auf dem M4 in Chrome (0,75, 1440x900): 60 fps ohne verpasstes Bild in Hossegor, Nias und auf der Übungswelle, in Safari und auf dem Intel-Notebook nicht gemessen.

## Stand 25.12.2026

Auf `weiter`, gebaut und getestet, vom Nutzer noch nicht gefahren: Closeouts, kein Sprung mehr unter der Lippe, Wasser auf der Linse, Weißwasser aus der Nähe, Midlength 7'0", TRIN-Logo auf allen Brettern, neue Küste von Pipeline (Aussehen vom Nutzer freigegeben), Hossegor, Nazaré. Hossegor ist der Nutzer gefahren („macht keinen Spaß“, Closeout immer am Strand) und danach umgebaut worden, neues Urteil steht aus.

## Stand 23.12.2026

Schwierigkeitsgrade, Wind, Körper und Pipeline laufen zusammen in einem Spiel und sind auf `main`. Der Nutzer ist den gemeinsamen Stand probegefahren („macht super viel Spaß, passt erstmal“), dazu alles Frühere (Saint-Leu, Surfbretter, 3D-Weißwasser, Paddeln).

- Abgenommen vom Nutzer: Saint-Leu und das Aussehen des alten Weißwassers
- Gebaut und geprüft, aber vom Nutzer noch nicht abgenommen: Schwierigkeitsgrade, Wind, Körper, Pipeline, die Weißwasser-Aufnahme je Sektion (Feinheit 48) und die Bretter. „Fish 3× dick" ist ein Versuch und kommt vielleicht wieder raus
- Schwierigkeitsgrade: Mit dem Autopiloten kommt man gut gepumpt auf jeder Stufe durch, nur „Fish 3× dick" schafft auf „schwer" bloß etwa die Hälfte
- Körper: kostet auf dem M4 höchstens 0,4 ms je Bild. Bekannt: Im Cutback in der Hocke ragt der Ärmel rechts ins Bild. Auf dem Longboard springt eine Hand selten für ein Bild, `figur.mjs` trifft das mit seinen festen Startwerten nicht
- Pipeline: Mit dem Autopiloten sind alle 54 Swells im Stehen ganz zu schaffen, aus dem Paddeln auf „mittel" schafft es das Shortboard bei 9 von 27 Starts bis in den Kanal, im Mittel fährt es 10 s
- Neu und vom Nutzer noch nicht abgenommen: Wertung mit Rekorden, Einführung, neue Pause, neuer Ton, Außenansicht, Wiederholung und Riesenswell. Bildrate auf dem M4 in Chrome (0,75): 60 fps ohne verpasstes Bild aus jeder Kamera, auch im Riesenswell. Der Ton ist nur gemessen, gehört hat ihn noch niemand

Offen: eigenes Brett des Nutzers. Ungeprüft: Vollbild mit Tastatursperre, Bildrate auf dem Intel-Notebook mit Wind, Körper und Pipeline. Bekannt: Zwischen 4,5 und 9 m und beim Riesenswell erinnert das Weißwasser noch an Fell oder Fels, am Kamm stehen einzelne spitze Zacken.
