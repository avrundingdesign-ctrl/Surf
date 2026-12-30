# Auftrag: Online-Modus 1 gegen 1 für „Surf It“

Du baust in mein bestehendes Surfspiel einen Online-Modus ein. Zwei Menschen surfen live im selben Line-up, sehen sich im Wasser, fahren nach Prioritätsregeln Wellen, bekommen Noten wie im echten Contest, und am Ende gibt es einen Sieger und eine Elo-Zahl.

Arbeite in dieser Reihenfolge: **zuerst mit dem echten Code abgleichen (Phase 0), dann in Phasen umsetzen.** Dieser Auftrag wurde anhand des GitHub-Stands vom 28.12.2026 geschrieben. Wo der echte Code etwas anderes sagt, gilt der Code. Schreib mir dann kurz, was abweicht.

---

## 1. Was schon da ist

Lies zuerst `CLAUDE.md` im Surf-Repo ganz. Die Regeln dort gelten weiter, vor allem: 60 Bilder pro Sekunde, Fahrphysik nicht verändern, live gehen nur auf mein ausdrückliches Wort, deutsche Kommentare und Commits, neue Texte auch in `englisch.js`.

**Spiel (Repo `Surf`):** Three.js, eigene Shader, reines JavaScript, Vite. Kein Framework, dabei bleibt es.

| Datei | Was der Online-Modus davon nutzt |
|---|---|
| `wave.js`, `lineup.js`, `paddler.js`, `surfer.js`, `ablauf.js` | Physik und Ablauf, laufen ohne Bild auch in Node |
| `wertung.js` | Note 0 bis 10 je Welle, die zwei besten zählen, Punkte aus den Manövern |
| `aufnahme.js`, `paket.js` | Zustand einer Fahrt als 53 Zahlen je Bild, gepackt fürs Netz |
| `figur.js`, `pose.js`, `board.js`, `rig.js` | Körper, Haltung und Brett |
| `kamera.js`, `jetski.js` | Kameras von außen, Jetski-Modell aus Nazaré |
| `online.js` | Bestenliste über `/api/surf-it/…` |
| `welt.js`, `weltmenu.js`, `start.js`, `laden.js` | Weltkarte, Einstieg, Laden mit Fortschritt |

**Shop (Repo `trin-clothing`):** Next.js und SQLite in einem Docker-Container, davor nginx. Dort liegen Konten, Anmeldung, Surfernamen und Bestenliste (`src/lib/surf-game.ts`, `surf-game-score.ts`, `surf-game-api.ts`, `db.ts`, `auth.ts`). Spiel und Shop haben dieselbe Adresse, also gilt die Anmeldung in beiden.

**Gemessen oder geprüft:**
- 10 Minuten Spielzeit eines Surfers rechnen in Node in rund 1,6 s. Ein Server kann also viele Heats mitrechnen. Auf dem echten Server nachmessen.
- Derselbe Seed ergibt in Node zweimal exakt dieselbe Fahrt und denselben Wellenplan, auch mit verschiedenem `vorlauf`.
- Es kommen je nach Spot 2,6 bis 3,4 Wellen pro Minute. Das reicht für zwei Surfer.
- Der Rückweg ins Line-up dauert mit dem Autopiloten auf Übungswelle, Saint-Leu und Uluwatu meist rund 80 bis 130 s. Für einen kurzen Heat ist das zu lang, siehe Abholung in Abschnitt 4.

**Nicht geprüft:** ob Safari, Chrome, Firefox und Node auf die letzte Stelle gleich rechnen. Geh davon aus, dass sie es nicht tun.

---

## 2. Phase 0: Abgleich, bevor du etwas baust

1. **Den aktuellen Stand finden.** Auf GitHub kennt das Spiel sieben Wellen und verlangt eine Tastatur. Live gibt es acht Wellen (auch Montañita) und eine Handysteuerung. Der GitHub-Stand ist also älter als die Live-Seite. Such den neuen Stand in `/Users/christophhesse/Surf`, in `.claude/worktrees/` und in nicht hochgeladenen Commits. Dasselbe für das Shop-Repo.
2. **Nichts überschreiben.** `werkzeug/hochladen.sh live` lädt `main` hoch und löscht auf dem Server alles, was dort nicht dazugehört. Mit einem alten `main` wären Montañita und die Handysteuerung weg. Findest du den neuen Stand nicht, halte an und frag mich.
3. **Eigener Zweig** im Worktree, abgezweigt vom wirklich aktuellen Stand. Vorher alle Tests laufen lassen und das Ergebnis notieren.
4. **Diesen Auftrag Punkt für Punkt prüfen** und `ONLINE_PLAN.md` schreiben: was stimmt, was anders ist, welche Dateien du änderst, welche neu sind, welche Risiken du siehst.
5. Zeig mir die Abweichungen in höchstens 15 Zeilen. Ändert keine davon den Plan grundsätzlich, mach direkt weiter.

---

## 3. Feste Entscheidungen

Davon nur abweichen, wenn der Abgleich zeigt, dass es nicht geht.

| Thema | Entscheidung |
|---|---|
| Server | Eigener kleiner Node-Dienst `surf-live` mit WebSocket (Paket `ws`), eigener Container neben dem Shop, nginx leitet `/surf-it/live/` dorthin. Konten, Datenbank und Physik sind schon da, darum kein fremder Dienst |
| Schutz des Shops | Feste Grenzen für CPU und Speicher am Container. Fällt `surf-live` aus, laufen Shop und Einzelspiel normal weiter |
| Eigene Fahrt | Rechnet der eigene Browser, sofort und ohne Verzögerung, genau wie heute |
| Uhr, Wellen, Priorität, Strafen, Noten, Ergebnis, Elo | Entscheidet nur der Server |
| Gegner im Bild | Rund 120 ms verzögert und weich überblendet |
| Gewertete Heats | Alle am selben **Spot des Tages** mit gleichem Swell, Wind und Stufe „Mittel“. So teilen sich die Spieler nicht auf, und jeder lädt nur einen Spot |
| Spots am Anfang | Übungswelle, Saint-Leu, Uluwatu, danach Nias und Pipeline. Hossegor später (jede Welle hat eine eigene Bahn, Seitenwahl). Nazaré nicht (Jetski-Ablauf). Montañita nach dem Abgleich einordnen |
| Bretter | Shortboard, Fish, Midlength, Longboard. „Fish 3× dick“ und Tow-Brett nicht |
| Chat | Kein freier Text, nur feste Gesten: Shaka, „Schöne Welle“, „Deine“, „Revanche?“ |

---

## 4. Der Heat

### Ablauf
1. **Gegner gefunden:** Tafel mit beiden Surfern, Rang, Spot, Trikotfarbe und dem möglichen Elo-Gewinn und -Verlust. Beide bestätigen in 15 s.
2. **Start:** Beide sitzen im Line-up, 4 m auseinander. Countdown 5 s, dann Hupe.
3. **Heat:** 6 Minuten. Die **zwei besten Wellen zählen**, höchstens 20 Punkte. Das ist die echte Regel, nicht drei Wellen. Höchstens 6 Wellen je Surfer.
4. **Schluss:** Hupe bei einer Minute und am Ende. Wer bei der Schlusshupe schon steht, darf die Welle zu Ende fahren, und sie zählt.
5. **Ergebnis**, dann Revanche, neuer Gegner oder Lobby.

Alle Werte stehen in einer Datei (`src/online/regeln.js`), die Spiel und Server gemeinsam benutzen: `dauer`, `zaehlen`, `maxWellen`, alle Abstände und Zeiten.

### Abholung statt langem Zurückpaddeln
Nach jeder Welle holt einen der Jetski: 10 s plus 0,05 s je gefahrenem Meter, höchstens 25 s. In dieser Zeit sieht man **den Gegner live aus der Außenkamera**, dazu die eigene Note, sobald sie da ist. Danach sitzt man auf der sicheren Seite des Line-ups. Die Raffung (`PLAN.raffung`) ist online aus, sonst schießt der Gegner mit siebenfachem Tempo durchs Bild.

### Priorität
- Am Anfang hat niemand Priorität. Nimmt einer die erste Welle, bekommt der andere sie.
- Wer Priorität hat, darf jede Welle nehmen. Der andere darf dieselbe Welle nur fahren, wenn er nicht stört.
- Man verliert sie, wenn man eine Welle nimmt oder sie ernsthaft anpaddelt und verpasst. Ernsthaft heißt: Das Brett hat geglitten (`gleitet` in `paddler.js`), aber man ist nicht aufgestanden.
- Sind beide gefahren, bekommt sie, wer zuerst zurück im Line-up ist. Bei weniger als 0,5 s Unterschied der, der sie zuletzt nicht hatte.
- Wer das Line-up verlässt, dessen Priorität ruht, bis er zurück ist.
- Wer mit Priorität drei gut fahrbare Wellen in Folge auslässt, verliert sie. Das ist eine Spielregel von mir gegen Blockieren, keine aus dem echten Sport.

### Behinderung
- Im Weg ist, wer ohne Priorität auf derselben Welle steht, vor dem anderen in dessen Fahrtrichtung und näher als 25 m.
- Dann erscheint sofort groß „Raus da, {Name} hat Priorität“. Wer innerhalb von 1,5 s aus der Welle fährt, bekommt keine Strafe. Wer danach noch im Weg ist, hat behindert.
- Strafe mit Priorität im Spiel: Die störende Welle zählt 0 und die zweitbeste Welle zählt 0.
- Strafe ohne vergebene Priorität: Vorfahrt hat, wer näher am brechenden Teil aufgestanden ist. Die störende Welle zählt 0, die zweitbeste zählt halb.
- Zweite Behinderung: Heat verloren.
- Der Gestörte bekommt die Priorität zurück.
- Die beiden stoßen nie hart zusammen. Näher als 2 m schiebt es sie sanft auseinander.

### Noten
- Grundlage ist die vorhandene `note` aus `wertung.js`. Der Server rechnet sie aus den gemeldeten Manövern selbst.
- Dargestellt wie im Fernsehen: fünf Richter, höchste und niedrigste Note fallen weg, der Schnitt der drei übrigen zählt, zwei Nachkommastellen.
- Jeder Richter gewichtet anders: Schwierigkeit, neue Manöver, Kombination, Abwechslung, Tempo und Fluss. **Kein Zufall:** Dieselbe Fahrt gibt immer dieselbe Note. Höchstens 0,4 Abstand zur Grundnote.
- Die Note erscheint 4 bis 6 s nach dem Ende der Welle.
- Gleichstand: beste Einzelwelle, dann die drittbeste, dann die viertbeste. Sonst unentschieden.

---

## 5. Technik

### Laden erst bei Bedarf (harte Vorgabe)
- Vor dem Klick auf „Online“ gibt es **keine** zusätzliche Anfrage, keinen WebSocket und keinen Online-Code. Das vorhandene Paket wächst höchstens um 3 KB gzip.
- Alles liegt in `src/online/` und kommt über `import()`. Ziel für das Paket: unter 120 KB gzip.
- Stufen: Klick lädt Code und Lobby. Die Lobby holt die Figur (3,8 MB). Erst „Gegner suchen“ oder „Freund einladen“ holt Weißwasser (12 MB) und den Spot. Was im Cache liegt, wird nicht neu geholt.
- Vor dem großen Laden steht dort, wie viel noch kommt, z. B. „lädt noch 14 MB“.
- Verlässt man den Online-Modus, werden Verbindung, zweite Figur und Texturen freigegeben.

### Gemeinsame Uhr und gleiche Wellen
- Der Server verschickt Seed, Spot, Swell, Wind, Stufe und Startzeit. Beide bauen daraus denselben Wellenplan.
- Uhrabgleich über mehrere Ping-Messungen, davon den Median nehmen, alle 10 s nachmessen.
- Die Wellenzeit richtet sich nach der Serveruhr, nicht nach aufaddierten Bildzeiten. Kleine Abweichungen mit höchstens 3 % schnellerem oder langsamerem Lauf ausgleichen. Nach einem verdeckten Tab direkt auf die richtige Zeit setzen.
- Jede Welle im Plan bekommt eine feste Nummer. Auf die Position in der Liste ist kein Verlass, weil `lineup.js` alte Wellen entfernt.

### Der Gegner in meiner Welt
Das ist die schwierigste Stelle. Jeder Spieler rechnet relativ zu **seiner** Bezugswelle, und die ist bei beiden oft verschieden.

- Übertragen wird immer: Nummer der Bezugswelle, x und z dazu, Zustand.
- Umrechnen: `x_bei_mir = x_beim_Gegner − WAVE.c · (t0_seine_Welle − t0_meine_Welle)`. Zuerst mit einem Test belegen.
- Der Gegner bekommt eine eigene `Wave` mit demselben Seed (die Formentabelle wird geteilt), einen eigenen `Surfer` und `Paddler` als Hülle, ein eigenes `Rig` mit Attrappenkamera, eine eigene Figur und ein eigenes Brett. Vorbild ist `Abspieler` in `aufnahme.js`. Der geht so nicht direkt, denn er hält das echte Spiel an.
- Die Höhe kommt aus der Wasserfläche an dieser Stelle, nicht aus dem Netz, sonst schwebt er. Gegen das **gezeichnete** Wasser prüfen, denn die Nachbarwellen haben ein gröberes Netz.
- Geometrie und Texturen der Figur teilen. In `figur.js` ist `OBEN` eine Variable für alle Figuren. Der Gegner braucht eine eigene, sonst verschwinden ihm die Arme, sobald ich aufstehe.
- `uBoard`, `uHand` und das feine Wassernetz gibt es nur einmal, für mein Brett. Der Gegner bekommt eine einfache Spur und Gischt, ab 60 m weniger Einzelheiten.

### Weitere Fallen im Code
- **`WAVE.c` ist eine globale Variable** und wird je Spot gesetzt. Zwei Heats an verschiedenen Spots im selben Prozess würden sich gegenseitig verstellen. Auf dem Server je Spot und Swell ein eigener Worker.
- `main.js` lädt den Spot beim Start fest, ein Wechsel lädt die Seite neu. Die Lobby muss also vor `main.js` laufen, und die Sitzung muss ein Neuladen überstehen.
- Pause gibt es online nicht. `P`, `Esc`, `R` und das Anhalten beim Verlassen des Fensters anders behandeln: Das Menü liegt über dem laufenden Spiel, Tasten werden losgelassen.
- Adresszusätze wie `nur`, `tube`, `closeout`, `wind`, `auto`, `seite`, `riesig` gelten online nicht.
- Baue `main.js` nicht um. Setz wenige klar benannte Haken hinein (Uhr, Seed, nach jedem Schritt, nach jedem Bild, Pause erlaubt).

### Nachrichten
- **Zustand:** 20-mal je Sekunde, binär, höchstens 120 Byte. Nur was der Gegner fürs Bild braucht, nicht alle 53 Werte. Höchstens 5 KB/s je Richtung.
- **Ereignisse als JSON:** `anmelden`, `suche`, `gefunden`, `bereit`, `start`, `angepaddelt`, `aufgestanden`, `manoever`, `welleEnde`, `note`, `prio`, `strafe`, `abgeholt`, `geste`, `ende`, `elo`, `weg`, `wieder`.
- Jede Nachricht prüfen: Länge, Felder, Wertebereiche, Anzahl je Sekunde.
- Beim Verbinden vergleichen beide Seiten ihre Fassung. Passt sie nicht: „Bitte neu laden“.

### Schummelschutz
- Der Server prüft: Gibt es die Welle, war der Surfer dort, passt die Fahrtdauer zur Serveruhr, ist das Tempo möglich, springt die Position nicht?
- Zusätzlich rechnet er die Fahrt aus den Tasten im Hintergrund mit. Weicht das Ergebnis stark ab, wird der Heat nur **markiert**, nie automatisch bestraft, denn Browser können leicht verschieden rechnen.
- Die Aufnahme jedes gewerteten Heats bleibt 30 Tage im Admin ansehbar.
- Das Surf-Repo ist öffentlich: Schlüssel und genaue Grenzwerte gehören in die Umgebung des Servers, nicht ins Repo.

### Verbindung weg
- 30 s Zeit zum Zurückkommen. Der Surfer sitzt solange im Wasser, seine laufende Welle zählt bis zum Abbruch.
- Danach gewinnt der andere. Sind noch nicht beide eine Welle gefahren, wird der Heat nicht gewertet.
- Wer an einem Tag zum dritten Mal abbricht, wartet 10 Minuten bis zum nächsten gewerteten Heat.
- Bei schlechter Leitung (über 250 ms) erscheint ein kleines Zeichen, und die Suche bevorzugt andere.

---

## 6. Konto, Elo, Datenbank

- **Gäste** dürfen Freundes-Heats und ungewertete Heats spielen. **Gewertet** nur mit Konto, Surfername und bestätigter E-Mail, wie bei der Bestenliste.
- **Anmeldung am Spielserver:** Der Shop stellt eine signierte Karte aus, 60 s gültig, einmal benutzbar. Sie steht in der ersten Nachricht, nicht in der Adresse. Der Spielserver prüft auch die Herkunft der Verbindung.
- **Ergebnis:** Der Spielserver meldet es signiert an eine interne Schnittstelle des Shops. Nur der Shop schreibt in die Datenbank. Dieselbe Heat-Nummer wird nie zweimal gewertet.
- **Elo:** Start bei 1000. Erwartung `1 / (1 + 10^((Gegner − Ich) / 400))`. K = 40 in den ersten 10 Heats, danach 24, ab 1600 dann 16. Unentschieden zählt 0,5. Nie unter 100.
- **Gegen Absprachen:** Höchstens 3 gewertete Heats am Tag gegen denselben Gegner.
- **Ränge:** Grommet (unter 900), Local (900), Charger (1100), Ripper (1300), Pro (1500), Legende (1700). In den ersten 10 Heats steht „Einstufung 4 von 10“.
- **Tabellen:** `surf_ratings`, `surf_heats`, `surf_heat_surfer` (Wellen, Noten, Strafen, Elo vorher und nachher), `surf_looks` (Aussehen). Die Migration kommt als letzte dazu. Vorher prüfen, welche Fassung live ist, und die Datenbank sichern.
- Beim Löschen eines Kontos bleibt in alten Heats nur „Gelöschter Surfer“ stehen.
- Neue Online-Rangliste auf `/surf-it`, getrennt von der Punkteliste. Im Admin: Heats ansehen, für ungültig erklären (Elo wird zurückgerechnet), Spieler sperren.
- Datenschutztext vorbereiten (gespeicherte Heats, sichtbarer Name, Aufnahmen), mir zum Prüfen geben.

---

## 7. Lobby und Menüs

**Einstieg:** Auf der Weltkarte steht neben „Hinfliegen“ ein zweiter Knopf „Gegen jemanden surfen“, ebenso im Menü am Spot.

**Gestaltung:** Es soll aussehen wie ein Teil von Surf It, nicht wie ein fremdes Spielmenü. Nimm die vorhandene Sprache: tiefes Blaugrün `--deep`, Creme `--ink`, Koralle `--coral`, große kursive Georgia-Überschriften, Bahnschrift für Zahlen, viel Luft, das Meer im Hintergrund. Keine Kartenraster, keine Neonfarben, keine Emojis als Symbole, kein Glaseffekt überall. **Eine** Hauptaktion je Bildschirm.

| Bildschirm | Inhalt |
|---|---|
| **Lobby** | Rechts mein Surfer am Strand, drehbar, mit Brett. Links groß „Gegner suchen“, darunter „Freund einladen“ und „Üben“. Dazu Spot des Tages mit Wellenhöhe, mein Rang mit Elo, die letzten 5 Heats, wie viele gerade online sind (echte Zahl) |
| **Mein Surfer** | Aussehen und Brett, sofort am Modell sichtbar |
| **Suche** | Man wartet nicht im Menü, sondern **surft sich am Spot des Tages ein**. Oben eine schmale Zeile mit Suchzeit und „Abbrechen“ |
| **Gefunden** | Beide Surfer nebeneinander, Name, Rang, Trikot, Elo „+14 / −10“, „Bereit“ |
| **Freund einladen** | Link kopieren oder teilen, Spot und Stufe frei wählbar, zählt nicht für Elo. Wer den Link öffnet, landet direkt in diesem Raum |
| **Ergebnis** | Sieger groß, beide Noten untereinander mit den zwei gezählten hervorgehoben, Elo zählt hoch oder runter, beste Welle beider als Wiederholung, „Revanche“ |
| **Rangliste** | Top 100, mein Platz mit den fünf darüber und darunter |

**Im Heat auf dem Bildschirm:** oben in der Mitte Restzeit und beide Summen in Trikotfarbe. Daneben die **Priorität als farbige Scheibe**, dazu das Wort „Du hast Priorität“. Klein darunter, was ich brauche: „Du brauchst 6,43“. Ein Pfeil am Rand zeigt, wo der Gegner ist, über ihm stehen Name und Farbe, ab 80 m nur noch ein Punkt. Kurze Ansagen: „Mara fährt“, „Mara: 7,20“, „Priorität gewechselt“. Alles andere vom Einzelspiel (Wind, Rekorde, Einführung) ist aus.

**Zustände, die jeder Bildschirm braucht:** lädt, leer, Verbindung weg, Server aus, Fassung veraltet, Gegner ist gegangen. Immer mit einem Satz, was man jetzt tun kann. Bedienbar mit Maus, Tastatur und Finger, sichtbarer Fokus, `prefers-reduced-motion` beachten. Farbe nie als einziges Zeichen: Trikots haben auch eine Form (Streifen und voll).

---

## 8. Charaktere

- **Stufe 1, ohne neue Dateien:** Hautton, Haarfarbe, Trikot, Shorts und Brettfarben über den Shader in `figur.js`. Je 6 bis 8 gut abgestimmte Töne statt freiem Farbwähler. Goofy oder Regular.
- **Im Heat** trägt jeder ein Contest-Trikot: Koralle oder Türkis, zugeteilt vom Server, mit großer Nummer auf dem Rücken. Das eigene Aussehen bleibt sonst sichtbar.
- **Stufe 2:** zwei bis drei weitere Körper, darunter mindestens eine Frau, gebaut mit `figur/bauen.py`. Jeder ist eine eigene Datei bis 4 MB und lädt nur, wenn ihn jemand im Heat trägt. Bis dahin steht der Grundkörper da. Vor jedem Download fragst du mich.
- **Freischalten durch Spielen:** Trikotmuster und Brettdesigns für Ränge und besondere Wellen (erste Note über 8, 6 s Tube). Kein Vorteil beim Fahren, nichts zu kaufen.
- Der Server lässt nur bekannte und freigeschaltete Werte zu.

---

## 9. Gegner finden, auch wenn wenig los ist

Am Anfang sind oft nur wenige gleichzeitig da. Der Modus muss sich trotzdem lebendig anfühlen, **ohne zu täuschen**.

1. **Suche:** zuerst ±100 Elo, alle 5 s um 50 weiter, nach 45 s jeder.
2. **Nach 60 s ohne Gegner** anbieten: „Gerade ist niemand da. Surf gegen eine Aufnahme von {Name}.“ Das ist ein **Geister-Heat** gegen die aufgezeichneten Wellen eines echten Spielers am selben Spot. Deutlich als Aufnahme gekennzeichnet, ohne Elo. Die Suche läuft weiter.
3. **Üben gegen den Trainer:** Autopilot in drei Stärken, immer „Trainer“ genannt, nie als Mensch ausgegeben.
4. **Freundeslink** überall gut sichtbar, er ist am Anfang der wichtigste Weg.

---

## 10. Phasen

Jede Phase endet mit grünen Tests, einem Commit, einem Eintrag in `STAND.md` und einer Adresse, unter der ich es selbst ausprobieren kann (zwei Browserfenster). Schreib mir dann in wenigen Sätzen, was geht und was nicht.

| Phase | Inhalt | Fertig, wenn |
|---|---|---|
| **0** | Abgleich, `ONLINE_PLAN.md` | Abweichungen genannt, alte Tests laufen |
| **1** | Server, Raum per Link, gemeinsame Uhr, gleicher Wellenplan | Zwei Browser zeigen nach 6 Minuten dieselbe Welle, höchstens 30 ms auseinander |
| **2** | Gegner sichtbar: sitzen, paddeln, tauchen, aufstehen, fahren, stürzen | Er liegt immer auf dem Wasser (höchstens 10 cm daneben), ruckelt bei 150 ms Verzögerung nicht, 60 Bilder bleiben |
| **3** | Heat: Zeit, Priorität, Behinderung, Noten, Abholung, Ergebnis | Ein ganzer Heat über den Freundeslink macht Spaß und endet richtig. **Hier probiere ich ausführlich, bevor es weitergeht** |
| **4** | Lobby, Aussehen Stufe 1, Suche mit Einsurfen, alle Bildschirme | Vom Klick bis zum Heat ohne Sackgasse, auf Deutsch und Englisch |
| **5** | Konten, Elo, Datenbank, Rangliste, Admin | Ergebnis kommt genau einmal an, auch wenn der Server mittendrin neu startet |
| **6** | Geister-Heat, Trainer, Handy, Wiederverbinden, Körper Stufe 2 | Alle Fälle aus Abschnitt 5 und 9 durchgespielt |
| **7** | Lasttest, Datenschutztext, Livegang vorbereiten | Checkliste fertig. **Live erst auf mein Wort** |

Livegang in dieser Reihenfolge: Datenbank sichern, Shop, Spielserver, nginx, Spiel. Ein Schalter blendet den Online-Knopf sofort wieder aus, ohne neu zu bauen. Bei Updates dürfen laufende Heats zu Ende gehen.

---

## 11. Tests

Schreib sie im Stil der vorhandenen `tests/*.mjs`, die ohne Bild laufen, und häng sie in `alle.mjs` ein.

- **Umrechnung:** Derselbe Punkt im Wasser ergibt bei beiden Spielern denselben Ort, auch während die Bezugswelle wechselt.
- **Priorität und Strafen:** Eine Tabelle mit mindestens 20 Fällen. Darunter: beide stehen gleichzeitig auf, angepaddelt und verpasst, Welle über die Schlusshupe, Abbruch auf der Welle, zweite Behinderung.
- **Elo:** gleiche und ungleiche Gegner, Unentschieden, Untergrenze, doppelte Meldung.
- **Laden:** Beim normalen Spielstart gibt es keine Anfrage aus dem Online-Paket. Im Browser prüfen, nicht nur im Code.
- **Netz:** 50, 150 und 300 ms Verzögerung, 2 % verlorene Pakete, 10 s Aussetzer.
- **Dauerlauf:** 50 Heats Autopilot gegen Autopilot, der Speicher wächst nicht. Bei 50 Heats gleichzeitig CPU und Speicher messen.
- **Bildrate:** mit Gegner in Sicht, auf der Welle und aus der Außenkamera. In Safari ansehen, dort spiele ich.
- **Fahrgefühl:** Alle alten Tests bleiben grün, das Einzelspiel fährt sich unverändert.

Lass nicht mehrere schwere Tests gleichzeitig laufen, der Mac ist daran schon einmal abgestürzt.

---

## 12. Was ich nicht will

- Keine neue Engine, kein Umbau der Fahrphysik, kein Umschreiben von `main.js`
- Keine erfundenen Spielerzahlen und keine Bots, die sich als Menschen ausgeben
- Keine Käufe, keine Vorteile durch Freigeschaltetes, keine Preise nach Elo
- Kein „fertig“, wenn etwas nicht getestet ist. Sag dann, was fehlt

Fang jetzt mit Phase 0 an.
