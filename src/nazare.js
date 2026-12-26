// Nazaré, Praia do Norte: aus den gerechneten Linken (public/nazare.json, colab/nazare.py) werden Sektionen fürs Spiel.
//
// Gerechnet: wo und wie schnell die Welle bricht, ihre Wandhöhe entlang der Fahrt, die Laufrichtung.
// Angepasst: Das Spiel braucht für eine Wand von 15 m rund 17 m/s Wellentempo, gerechnet sind über der Sandbank 11 bis 16 m/s
// (sonst liefe das Wasser nicht bis an die Lippe, siehe frame in wave.js). Geschätzt: welche Stelle hohl wird, denn die
// Rechnung kennt keine Lippe. Die Form ist die der Übungswelle, im gleichen Verhältnis vergrößert.
import { TYPES, TYPE, tempoZu } from './profile.js';

// Vorn steil zum Hineinfallen. Danach hohl, wo sie schnell bricht (k klein): Dort holt die Lippe einen ein. Wo sie langsam bricht, liefe sie nie über einen hinweg
const HOHL = 0.70;
const MIN = 26;                                                    // kürzer darf eine Sektion nicht sein, sonst liegen zwei Übergänge ineinander, m

export const WAENDE = [12, 15, 20];
// Ergänzt je Swell die Sektionen. H ist hier die Wandhöhe selbst, nicht die Wellenhöhe wie an den Riffen
export function sektionen(swell) {
  const { laenge, hoehe_wand: H, k, netz = 2 } = swell, mittelK = (von, bis) => { const t = k.slice(Math.round(von / netz), Math.round(bis / netz) + 1); return t.reduce((a, b) => a + b, 0) / t.length; }, n = Math.max(3, Math.min(5, Math.floor(laenge / Math.max(MIN, 7 * Math.sqrt(swell.wand))))), hoch = (z) => { const g = Math.min(Math.max(z / 10, 0), H.length - 1.001), i = Math.floor(g); return H[i] + (H[i + 1] - H[i]) * (g - i); };
  return Array.from({ length: n }, (_, i) => { const von = Math.round(laenge * i / n), bis = i === n - 1 ? laenge : Math.round(laenge * (i + 1) / n); return { art: i && mittelK(von, bis) < HOHL && !(i === n - 1 && n > 4) ? 'hohl' : 'steil', von, bis, H: Math.round(hoch(von * 0.7 + bis * 0.3) * 10) / 10, gross: true }; });
}
// In der Datei stehen zu jeder Größe eine Linke und eine Rechte. Die Rechte ist wie eine Linke gerechnet und trägt seite: -1, gespiegelt wird erst das Bild.
// In der Liste bleiben die Linken, jede kennt ihre Rechte
export function vorbereiten(daten) {
  for (const s of daten.swells) s.teile = sektionen(s); const links = daten.swells.filter((s) => s.seite !== -1);
  for (const s of links) { s.rechte = daten.swells.find((r) => r.seite === -1 && r.wand === s.wand) ?? null; if (s.rechte) s.rechte.linke = s; } return { ...daten, swells: links };
}

// Sektionstyp in voller Größe: Längen wachsen mit q, Zeiten und Tempo mit der Wurzel (Froude)
export function grosserTyp(t) {
  const B = TYPES[TYPE[t.art]], q = t.H / B.H, w = Math.sqrt(q); return { ...B, H: t.H, jetV: B.jetV * w, bore: B.bore.map((b) => b * w), boreH: B.boreH * q, mal: q };
}
// Das Wasser soll bis knapp unter die Lippe der höchsten Stelle steigen, darum zählt die mehr als das Mittel
export function grossesTempo(swell, typen) {
  const T = swell.teile, mittel = T.reduce((a, t, i) => a + typen[i].H * (t.bis - t.von), 0) / swell.laenge; return tempoZu((mittel + Math.max(...T.map((t) => t.H))) / 2);
}

// --- Küste ---
// Geladen wird erst, wenn der Spot gewählt ist. Welche Bilder dazugehören, steht in nazareland.js. hole: Funktion (Dateiname) -> Promise<ArrayBuffer>, aus laden.js
export const ladeKueste = async (hole, shared, aniso = 4) => (await import('./nazareland.js')).ladeNazareLand(hole, shared, aniso);

// Lage der Küste zur Welle, wenn der Surfer bei z ist. Sie steht dort, wo die Rechnung den Bruch an dieser Stelle hat (ort), dazu kommt der Weg, den die
// Welle bis dahin noch vor sich hat (s): Draußen am Seil ist die Klippe also weiter weg und kommt näher
const RAD = Math.PI / 180;
export function lage(wave, z) {
  const S = wave.swell, seite = S.seite ?? 1, zc = Math.min(0, Math.max(wave.ende, z)), w = (wave.lauf(zc) - 90) * RAD, [e, n] = wave.ort(zc), c = Math.cos(w), q = Math.sin(w), vor = -S.c * wave.sVon(zc, false) / 5.2;
  return { w, c, q, seite, x: vor - (e * c - n * q), z: seite * zc + e * q + n * c };
}
// Seitenrichtig ist die Küste nur in der Welt. Gerechnet wird immer eine Linke, Welt-z = seite · z: Bei der Rechten steht hier also alles gespiegelt, und das gespiegelte Bild dreht es wieder um.
// Das ist die einzige Stelle, an der die Küste von Nazaré gespiegelt wird. Alles andere (Kameras auf der Klippe, Brandung am Fels) geht über vonKarte
export function stelleKueste(gruppe, wave, z, oz) { const l = lage(wave, z); gruppe.rotation.y = l.seite * l.w; gruppe.scale.z = l.seite; gruppe.position.set(l.x, -wave.swell.stand, l.seite * l.z - oz); return l; }
// Ein Punkt der Karte (Ost, Nord in m ab dem Leuchtturm, Höhe) im Bezugssystem der Welle, und zurück
export const vonKarte = (l, [e, n], h) => [l.x + e * l.c - n * l.q, h, l.seite * (l.z - e * l.q - n * l.c)];
export const aufKarte = (l, x, z) => { const a = x - l.x, b = l.seite * z - l.z; return [a * l.c - b * l.q, -a * l.q - b * l.c]; };
