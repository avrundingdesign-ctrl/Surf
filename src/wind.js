// Wind: Windsee, Schaumkronen, Böen und was der Wind mit Welle, Gischt und Surfer macht.
//
// Richtung a in Grad, wohin er weht, im Bezugssystem der Welle: 0 = zum Strand (auflandig), 180 = aufs Meer (ablandig),
// 90 = nach +z (gegen die Fahrt), -90 = nach -z (mit der Fahrt).
//
// Gerechnet: Höhe und Länge der Windsee aus Tempo und Anlaufstrecke (JONSWAP, Hasselmann 1973), Neigung der Riffel aus dem
// Tempo (Cox und Munk 1954), Luftwiderstand. Geschätzt: die Anlaufstrecken. Angepasst: ab wann ein Kamm als Kabbelwelle
// bricht, wie hart sie trifft und wie der Wind die Lippe verändert (formen).
// RUHE ist der Wind, mit dem das Spiel abgestimmt wurde. Bei ihm ändert sich an Fahrgefühl und Wellenform nichts.
import { clamp, lerp, smooth } from './profile.js';

export const RUHE = { kmh: 10, grad: 180 }, MAX_KMH = 60;
export const TEILE = 8, GROSS = 5;                         // so viele Wellen hat die Windsee, und so viele davon stecken als Form im Netz. Der Rest ist nur Licht
const G = 9.81, RAD = Math.PI / 180, SPITZ = 1.4;           // SPITZ: 0 = runde Sinuswellen, mehr = spitze Kämme und flache Täler
const STREU = [[0.86, 9, 0.4], [1.0, -7, 2.1], [1.16, 24, 4.4], [1.38, -31, 5.6], [1.66, 13, 1.2], [2.1, -44, 3.3], [2.7, 38, 0.9], [3.5, -12, 2.7]];      // Frequenz geteilt durch die häufigste, Abweichung von der Windrichtung in Grad, Phase
const ANLAUF = { ab: 0.4, seite: 12, auf: 18 };            // [geschätzt] so viele km Wasser hatte der Wind, um Wellen aufzubauen

// Spitze Welle mit Mittelwert 0 und derselben Energie wie ein Sinus
const [MITTE, HUB] = (() => { let m = 0, q = 0; const n = 720; for (let i = 0; i < n; i++) { const e = Math.exp(SPITZ * (Math.sin(i / n * 2 * Math.PI) - 1)); m += e / n; q += e * e / n; } return [m, Math.SQRT1_2 / Math.sqrt(q - m * m)]; })();

// Windsee nach JONSWAP: signifikante Höhe in m und Periode in s
export function windsee(kmh, grad) {
  const U = kmh / 3.6, c = Math.cos(grad * RAD), km = c < 0 ? ANLAUF.ab * (ANLAUF.seite / ANLAUF.ab) ** smooth(-0.95, 0, c) : lerp(ANLAUF.seite, ANLAUF.auf, c); if (U < 0.5) return { H: 0, T: 0.5, km };
  const x = G * km * 1000 / (U * U), voll = 0.21 * U * U / G; return { H: Math.min(0.0016 * Math.sqrt(x) * U * U / G, voll), T: 1 / Math.max(3.5 * G / U * x ** -0.33, 0.13 * G / U), km };
}
// Zu kurzen Wellen hin fällt die Energie mit f^-4 (Donelan 1985): mehr steile, kurze Wellen als bei JONSWAP selbst
const jonswap = (f) => f ** -4 * Math.exp(-(f ** -4)) * 3.3 ** Math.exp(-((f - 1) ** 2) / (2 * (f > 1 ? 0.09 : 0.07) ** 2));

export class Wind {
  seite = 1;      // 1 = Linke, -1 = Rechte: Dort steht z andersherum, darum klappt die Windsee mit. grad bleibt die echte Richtung
  // grund: Kabbel, der ohne Wind schon da ist, Höhe in m. Nur in Nazaré, dort werfen die Klippe und der Canyon das Wasser kreuz und quer zurück
  constructor(w = RUHE) { this.grund = 0; this.wellen = new Float32Array(TEILE * 4); this.omega = new Float64Array(TEILE); this.phase = new Float64Array(TEILE); this.weg = [0, 0]; this.boe = 1; this.setze(w); }

  setze({ kmh = this.kmh, grad = this.grad } = {}) {
    this.kmh = clamp(Math.round(kmh), 0, MAX_KMH); this.grad = ((Math.round(grad) + 180) % 360 + 360) % 360 - 180; if (this.grad === -180) this.grad = 180;
    const U = this.U = this.kmh / 3.6, a = this.grad * RAD, d = this.richtung = [Math.cos(a), this.seite * Math.sin(a)], S = windsee(this.kmh, this.grad);
    this.auf = U * d[0];                                                                        // m/s zum Strand, negativ = ablandig
    this.stark = smooth(12, 24, this.kmh);                                                      // darunter merkt der Surfer nichts
    this.basis = lerp(0.35, 1, Math.min(1, this.kmh / RUHE.kmh));                                // bei Flaute wird auch das Grundgekräusel glatt
    this.riff = Math.sqrt((0.003 + 0.00512 * U) / (0.003 + 0.00512 * RUHE.kmh / 3.6));             // Neigung der Riffel
    // Das Grundgekräusel (CH in water.js) hat schon rund 9 cm. Dazu kommt nur, was darüber hinausgeht
    if (this.grund) S.T = Math.max(S.T, 2.6); const H = this.H = Math.sqrt(Math.max(0, S.H * S.H - 0.09 * 0.09) + this.grund ** 2), fp = this.fp = 1 / S.T, sigma = this.sigma = H / 4; this.T = S.T; this.L = G * S.T * S.T / (2 * Math.PI); this.kp = 2 * Math.PI / this.L;
    this.form = sigma ? smooth(2.5, 6, this.L) : 0;                                             // kurze Wellen zeigt nur das Licht, dafür ist das Netz zu grob
    this.tempo = G / (2 * Math.PI) * S.T;                                                       // so schnell laufen die Kämme, m/s
    // Ab so vielen Standardabweichungen bricht ein Kamm. Bei wenig Wind nie
    this.schwelle = lerp(3.0, 1.55, smooth(14, 42, this.kmh)) + 1.3 * (1 - smooth(0.12, 0.35, H)) + (this.kmh < 15 ? 9 : 0);
    let e = 0; const amp = STREU.map(([f], i) => { const b = (STREU[Math.min(i + 1, TEILE - 1)][0] - STREU[Math.max(i - 1, 0)][0]) / 2, s = jonswap(f) * b; e += s; return s; });
    STREU.forEach(([f, dreh, p], i) => {
      const w = 2 * Math.PI * fp * f, k = w * w / G, r = a + dreh * RAD; this.omega[i] = w; this.phase[i] = p;
      this.wellen.set([sigma * Math.SQRT2 * Math.sqrt(amp[i] / e) * HUB, k * Math.cos(r), this.seite * k * Math.sin(r), p], i * 4);
    });
    return this;
  }

  // Von der Linken auf die Rechte und zurück, ohne dass sich über Grund etwas bewegt
  aufSeite(s) { if (s === this.seite) return; this.seite = s; this.richtung[1] *= -1; this.weg[1] *= -1; for (let i = 0; i < TEILE; i++) this.wellen[i * 4 + 2] *= -1; }

  get ruhig() { return this.kmh === RUHE.kmh && this.grad === RUHE.grad; }

  // t: Zeit der Welle. Die Phasen stehen fertig in der Liste, Shader und Physik lesen dieselbe
  step(dt, t) {
    for (let i = 0; i < TEILE; i++) this.wellen[i * 4 + 3] = (this.phase[i] - this.omega[i] * t) % (2 * Math.PI);
    this.boe = 1 + this.stark * (0.13 * Math.sin(t * 0.61 + 1) + 0.09 * Math.sin(t * 1.43) + 0.06 * Math.sin(t * 2.9 + 2));
    for (const k of [0, 1]) this.weg[k] = (this.weg[k] + this.richtung[k] * this.U * 0.8 * dt) % 960;      // so weit sind die Böenflecken gewandert
  }

  // Höhe der Windsee, ohne Dämpfung (siehe windform). dazu: Sekunden voraus
  hoehe(X, Z, dazu = 0) {
    if (!this.form) return 0; const w = this.wellen; let h = 0;
    for (let i = 0; i < GROSS; i++) { const o = i * 4; h += w[o] * (Math.exp(SPITZ * (Math.sin(X * w[o + 1] + Z * w[o + 2] + w[o + 3] - this.omega[i] * dazu) - 1)) - MITTE); }
    return h * this.form;
  }
  // Bricht hier ein Kamm? Ab 0 beginnt er, 1 ist kräftig
  kamm(X, Z, dazu = 0) { return this.form > 0.5 ? this.hoehe(X, Z, dazu) / (this.sigma * this.form) - this.schwelle : -9; }

  // Luft gegen einen Körper, der sich mit [x, z] über Grund bewegt, m/s². Gerechnet wird nur der Unterschied zum Wind RUHE,
  // denn dessen Widerstand steckt schon in den Fahrwerten. flaeche: angeströmte Fläche mal Beiwert je kg, m²/kg
  druck(vx, vz, flaeche) {
    if (this.ruhig || !this.stark) return [0, 0]; const U = this.U * this.boe, k = 0.6 * flaeche * this.stark, zug = (wx, wz) => { const x = wx - vx, z = wz - vz, l = Math.hypot(x, z); return [x * l, z * l]; };
    const a = zug(U * this.richtung[0], U * this.richtung[1]), b = zug(-RUHE.kmh / 3.6, 0); return [k * (a[0] - b[0]), k * (a[1] - b[1])];
  }
  // Um so viel anders als bei RUHE bewegt sich die Luft, m/s [x, z]
  get mehr() { const U = this.U * this.boe; return [U * this.richtung[0] + RUHE.kmh / 3.6, U * this.richtung[1]]; }

  // Ablandiger Wind hält die Lippe auf: Die Welle steilt später auf, wirft weiter, die Tube bleibt länger offen.
  // Auflandiger drückt sie um: früher, weicher, die Tube fällt schnell zusammen. 0 bis 1
  get ablandig() { return smooth(5, 14, -this.auf); }
  get auflandig() { return smooth(1.5, 12, this.auf); }
  formen(T) {
    const p = this.ablandig, q = this.auflandig; if (!p && !q) return T;
    const kurz = Math.min(T.bore[1] - T.bore[0], 6.5), b0 = T.bore[0] + 1.4 * p * (T.hollow > 0 ? 1 : 0.4) - q * Math.max(0, 0.55 * (T.bore[0] + 0.5));
    return { ...T, jetV: T.jetV * (1 + 0.07 * p - 0.30 * q), hollow: clamp(T.hollow * (1 - 0.75 * q) + (T.hollow > 0 ? 0.10 * p : 0), 0, 1.2), early: T.early - 0.8 * p + 1.5 * q, bore: [b0, b0 + lerp(T.bore[1] - T.bore[0], kurz, q)] };
  }
  // Dasselbe für die gerechneten Formen am Riff (PASSUNG in spot.js)
  passen(P) { const q = this.auflandig, p = this.ablandig, f = (x) => 1 + (x - 1) * (1 + 0.12 * p - 0.55 * q); return !p && !q ? P : { ...P, weit: f(P.weit), ...(P.dehn ? { dehn: f(P.dehn) } : {}) }; }

  // --- Worte fürs Menü ---
  get name() { const c = Math.cos(this.grad * RAD); return this.kmh < 3 ? 'Flaute' : c < -0.93 ? 'ablandig' : c < -0.35 ? 'schräg ablandig' : c < 0.35 ? 'seitlich' : c < 0.93 ? 'schräg auflandig' : 'auflandig'; }
  get staerke() { return [1, 6, 12, 20, 29, 39, 50, 62].findIndex((g) => this.kmh < g); }          // Beaufort
  get hoechste() { return Math.min(1.6 * this.H, 0.12 * this.L); }                               // so hoch werden die größten, Tal bis Kamm
}

// Wie viel von der Windsee an dieser Stelle als Form im Wasser steckt, 0 bis 1. Der Shader rechnet dasselbe (windform):
// auf der Wand halb so viel, an der dünnen Lippe nichts, und hinter dem Einschlag schluckt das Weißwasser kurze Wellen
// ml, mz: Maßstab sehr großer Wellen (wave.js)
export const windform = (x, y, s, dick, ml = 1, mz = 1) => { x /= ml; y /= ml; s /= mz; return lerp(1, 0.5, smooth(0.2, 1.4, y)) * smooth(0.15, 1.2, dick) * (1 - 0.85 * smooth(-2, 1, s) * (1 - smooth(26, 44, s)) * smooth(-7, -3, x) * (1 - smooth(12, 18, x))); };

// Windsee im Shader. uWi: Höhe, kx, kz, Phase. uWa: Standardabweichung, Schwelle der Kronen, Windrichtung. uWb: Anteil im Netz, Riffel, stark, Grundgekräusel. uWeg: Weg der Böen
const f = (x) => (Number.isInteger(x) ? x + '.' : String(+x.toFixed(6)));
export const WIND_GLSL = /* glsl */`
#define SPITZ ${f(SPITZ)}
#define MITTE ${f(MITTE)}
uniform highp vec4 uWi[${TEILE}]; uniform highp vec4 uWa; uniform vec4 uWb; uniform highp vec2 uWeg;
float windhoehe(highp vec2 m){ float h = 0.; for (int i = 0; i < ${GROSS}; i++){ highp vec4 w = uWi[i]; h += w.x * (exp(SPITZ * (sin(dot(m, w.yz) + w.w) - 1.)) - MITTE); } return h; }
// Höhe und Neigung: die großen Wellen in xyz, die Neigung der kurzen in kurz
vec3 windneigung(highp vec2 m, out vec2 kurz){ vec3 r = vec3(0.); kurz = vec2(0.);
  for (int i = 0; i < ${TEILE}; i++){ highp vec4 w = uWi[i]; highp float p = dot(m, w.yz) + w.w; float e = w.x * exp(SPITZ * (sin(p) - 1.)); vec2 g = SPITZ * e * cos(p) * w.yz; if (i < ${GROSS}) r += vec3(e - w.x * MITTE, g); else kurz += g; }
  return r; }`;
export const windUniforms = (w) => ({ uWi: { value: w.wellen }, uWa: { value: [0, 9, -1, 0] }, uWb: { value: [0, 1, 0, 1] }, uWeg: { value: w.weg } });
export function fuelleUniforms(u, w) { u.uWa.value = [w.sigma, w.schwelle, ...w.richtung]; u.uWb.value = [w.form, w.riff, w.stark, w.basis]; }
