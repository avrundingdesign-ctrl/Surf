// Schwierigkeitsgrade: was der Fahrer von selbst macht und wie schnell die Übungswelle bricht.
//   welle  steht im Menü nur bei der Übungswelle, denn Saint-Leu bricht auf jeder Stufe gleich
//   echt   0: ohne Taste geht es zurück auf halbe Wandhöhe. 1: nichts holt einen zurück, auf dem Flachen geht die Fahrt weg,
//          ohne Fahrt greift die Kante nicht, und wer dann vor der Lippe liegt, wird getroffen
//   linie  ohne Taste hält der Fahrer in der Wand seine Höhe
//   kante  oben dreht er von selbst um
//   schwung  so viel stärker verliert man ohne Pumpen die Fahrt (TUNE.schwer in surfer.js)
//   bremse  1: Strg + S zu lange gehalten macht langsamer als die Welle, die Tube holt einen ein (TUNE.zuLang in surfer.js)
//   tempo  Faktor auf k je Sektionstyp (profile.js), klein = bricht schneller. Gilt nur für die Übungswelle, Saint-Leu bleibt wie gerechnet
//   closeout  so viele Wellen (anteil) machen am Ende auf so vielen Metern (laenge) auf einmal zu, statt im Kanal auszulaufen. Nur Übungswelle, ein echter Spot hat seine eigene Angabe (SPOTS in spot.js)
// „leicht" ist das Fahrverhalten, an dem die Tests und Bretter eingestellt sind. Dort nichts ändern.
export const STUFEN = {
  leicht: { name: 'Leicht', text: 'Lässt du los, kommst du von selbst in die Wand zurück', echt: 0, linie: 1, kante: 1, schwung: 1, tempo: {} },
  mittel: { name: 'Mittel', text: 'Du hältst die Höhe, aber zurück in die Wand musst du selbst', welle: 'Die Welle bricht schneller', echt: 1, linie: 1, kante: 1, bremse: 1, schwung: 1, tempo: { weich: 0.85, steil: 0.85, hohl: 0.95 }, closeout: { anteil: 0.55, laenge: 45 } },
  schwer: { name: 'Schwer', text: 'Keine Hilfe: Das Brett fährt, wohin die Nase zeigt', welle: 'Die Welle bricht am schnellsten', echt: 1, linie: 0, kante: 0, bremse: 1, schwung: 1.6, tempo: { weich: 0.77, steil: 0.77, hohl: 0.90 }, closeout: { anteil: 0.65, laenge: 50 } },
};
export const STUFEN_IDS = Object.keys(STUFEN);
