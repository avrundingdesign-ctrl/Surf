// Wie hält ein Surfer Rumpf und Arme? Winkel aus drei Aufnahmen eines Profis, gemessen mit werkzeug/haltung.swift, darunter die Mischung für jeden Moment der Fahrt.
//
// Richtungen im Raum des Rumpfs: [vor, zur Nase, hoch]. hoch = vom Becken zum Hals, zur Nase = zur Schulter des vorderen Arms, vor = aus der Brust heraus.
// ober = Schulter zum Ellbogen, unter = Ellbogen zur Hand. brust: so weit dreht die Brust von quer zum Brett (0) zur Nase (90), Grad. finger: wie weit sie gekrümmt sind
// Woher: M = gemessen (Mitte über mehrere Bilder, aus einem einzigen Blickwinkel, nach vorn und hinten darum auf rund 15 Grad unsicher), B = nach dem Bild eingestellt, G = geschätzt
// Hat die Erkennung links und rechts vertauscht, ist das Bild nur in der Tiefe gespiegelt: mit zurückgetauschten Seiten stimmen die Winkel im Raum des Rumpfs trotzdem
import { clamp, lerp, smooth } from './profile.js';

const H = (brust, v1, v2, h1, h2, finger = 0.30) => ({ brust, vorn: { ober: v1, unter: v2 }, hinten: { ober: h1, unter: h2 }, finger });
export const STIL = {
  bauch: {      // Bauch zur Welle
    trimm: H(56, [0.44, 0.41, -0.80], [0.85, -0.30, -0.44], [0.30, -0.40, -0.87], [0.83, -0.02, -0.56]),    // M, 24 Bilder
    hocke: H(64, [0.70, 0.42, -0.58], [0.98, -0.11, -0.19], [0.58, -0.44, -0.68], [0.88, -0.08, -0.47]),    // M, 44 Bilder
    tube: H(72, [0.80, 0.32, -0.50], [0.76, -0.48, 0.05], [0.74, -0.30, -0.58], [0.78, 0.40, 0.00], 0.34),   // M
    unten: H(30, [0.25, 0.64, -0.71], [0.70, 0.64, -0.30], [-0.27, -0.52, -0.80], [-0.12, -0.42, -0.86]),     // M: Bottom Turn, der hintere Arm streckt sich nach hinten
    auf: H(22, [0.06, 0.92, -0.38], [0.45, 0.88, -0.05], [0.04, -0.83, -0.50], [0.40, -0.70, -0.52]),         // M: hoch zur Lippe, Arme offen
    lippe: H(76, [0.52, 0.72, -0.20], [0.82, 0.25, 0.30], [0.40, -0.66, -0.52], [0.66, 0.05, -0.10]),         // vorn M, hinten B: Turn an der Lippe und Cutback
    luft: H(52, [0.30, 0.86, -0.20], [0.66, 0.62, 0.22], [0.16, -0.88, -0.28], [0.50, -0.62, 0.12]),          // G, aus „auf“
  },
  ruecken: {    // Rücken zur Welle, eigene Aufnahmen. Seine Schultern stehen dabei fast längs zum Brett (unter 10 Grad), nur der Kopf schaut zur Nase. Hier dreht die Brust 20 bis 40 Grad mit, sonst müsste der Hals zu weit
    trimm: H(22, [0.03, 0.42, -0.91], [0.50, 0.13, -0.85], [0.00, -0.58, -0.82], [0.52, -0.07, -0.85]),       // M, 53 Bilder
    hocke: H(28, [0.73, 0.37, -0.57], [0.94, -0.25, -0.23], [0.72, -0.56, -0.41], [0.99, 0.05, -0.05]),       // M, 78 Bilder
    tube: H(40, [0.48, 0.37, -0.80], [0.87, -0.20, -0.37], [0.53, -0.39, -0.75], [0.89, 0.21, -0.41], 0.34),   // M, 75 Bilder: aufrecht, beide Hände tief vor dem Körper
    unten: H(20, [-0.02, 0.47, -0.89], [0.34, 0.51, -0.79], [0.17, -0.71, -0.67], [0.60, -0.30, -0.74]),      // M, 43 Bilder
    auf: H(30, [0.56, 0.61, -0.55], [0.75, -0.32, -0.57], [0.67, -0.55, -0.50], [0.99, 0.03, -0.11]),         // M, 17 Bilder
    lippe: H(34, [0.54, 0.75, -0.20], [0.85, -0.05, -0.05], [0.66, -0.65, -0.10], [0.94, 0.10, 0.20]),        // B, Mitte aus „auf“ und den 19 Bildern an der Lippe: dort hängt er kopfüber, so weit kippt der Rumpf im Spiel nicht
    luft: H(34, [0.30, 0.86, -0.20], [0.66, 0.62, 0.22], [0.16, -0.88, -0.28], [0.50, -0.62, 0.12]),          // G
  },
};
const misch = (a, b, k) => (typeof a === 'number' ? lerp(a, b, k) : Array.isArray(a) ? a.map((x, i) => lerp(x, b[i], k)) : Object.fromEntries(Object.keys(a).map((n) => [n, misch(a[n], b[n], k)])));
// hocke 0 bis 1, zurWelle: Kante -1 (von der Welle weg) bis 1 (zur Welle hin, Bottom Turn), hoch: Tempo die Wand hinauf in m/s, luft und tube 0 bis 1
export function stil({ ruecken, hocke, zurWelle, hoch, luft, tube }) {
  const S = ruecken ? STIL.ruecken : STIL.bauch; let h = misch(S.trimm, S.hocke, smooth(0.05, 0.85, hocke));
  h = misch(h, S.auf, 0.85 * smooth(1.2, 4.5, hoch) * (1 - smooth(0.35, 0.9, Math.abs(zurWelle)))); h = misch(h, S.unten, smooth(0.12, 0.80, zurWelle)); h = misch(h, S.lippe, smooth(0.12, 0.80, -zurWelle)); h = misch(h, S.luft, clamp(luft)); return misch(h, S.tube, clamp(tube));
}
