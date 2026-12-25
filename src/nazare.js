// Nazaré, Praia do Norte: aus den gerechneten Linken (public/nazare.json, colab/nazare.py) werden Sektionen fürs Spiel.
//
// Gerechnet: wo und wie schnell die Welle bricht, ihre Wandhöhe entlang der Fahrt, die Laufrichtung.
// Angepasst: Das Spiel braucht für eine Wand von 15 m rund 17 m/s Wellentempo, gerechnet sind über der Sandbank 11 bis 16 m/s
// (sonst liefe das Wasser nicht bis an die Lippe, siehe frame in wave.js). Geschätzt: welche Stelle hohl wird, denn die
// Rechnung kennt keine Lippe. Die Form ist die der Übungswelle, im gleichen Verhältnis vergrößert.
import { TYPES, TYPE, tempoZu } from './profile.js';

// Vorn steil zum Hineinfallen, in der Mitte hohl, am Ende weich. Anteil der Strecke, ab dem die Art gilt
const ARTEN = [[0, 'steil'], [0.30, 'hohl'], [0.72, 'steil']];
const MIN = 26;                                                    // kürzer darf eine Sektion nicht sein, sonst liegen zwei Übergänge ineinander, m

export const WAENDE = [12, 15, 20];
// Ergänzt je Swell die Sektionen. H ist hier die Wandhöhe selbst, nicht die Wellenhöhe wie an den Riffen
export function sektionen(swell) {
  const { laenge, hoehe_wand: H } = swell, n = Math.max(3, Math.min(5, Math.floor(laenge / Math.max(MIN, 7 * Math.sqrt(swell.wand))))), hoch = (z) => { const g = Math.min(Math.max(z / 10, 0), H.length - 1.001), i = Math.floor(g); return H[i] + (H[i + 1] - H[i]) * (g - i); };
  return Array.from({ length: n }, (_, i) => { const von = Math.round(laenge * i / n), bis = i === n - 1 ? laenge : Math.round(laenge * (i + 1) / n), mitte = (i + 0.5) / n; return { art: ARTEN.findLast(([ab]) => mitte >= ab)[1], von, bis, H: Math.round(hoch(von * 0.7 + bis * 0.3) * 10) / 10, gross: true }; });
}
export function vorbereiten(daten) { for (const s of daten.swells) s.teile = sektionen(s); return daten; }

// Sektionstyp in voller Größe: Längen wachsen mit q, Zeiten und Tempo mit der Wurzel (Froude)
export function grosserTyp(t) {
  const B = TYPES[TYPE[t.art]], q = t.H / B.H, w = Math.sqrt(q); return { ...B, H: t.H, jetV: B.jetV * w, bore: B.bore.map((b) => b * w), boreH: B.boreH * q, mal: q };
}
// Das Wasser soll bis knapp unter die Lippe der höchsten Stelle steigen, darum zählt die mehr als das Mittel
export function grossesTempo(swell, typen) {
  const T = swell.teile, mittel = T.reduce((a, t, i) => a + typen[i].H * (t.bis - t.von), 0) / swell.laenge; return tempoZu((mittel + Math.max(...T.map((t) => t.H))) / 2);
}
