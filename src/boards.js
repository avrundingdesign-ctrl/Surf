// Surfbretter: aus den Maßen werden Fahrwerte.
//
// Woher die Zahlen kommen:
//   [Formel]   Gleitfläche nach Savitsky (1964), Tragflügel kleiner Streckung nach Helmbold,
//              Finnen als Flügel mit Spiegelung am Rumpf, Auftrieb nach Archimedes, Geometrie.
//   [Eichung]  Das Shortboard ist der Maßstab. Seine Werte (BASE) sind die von Hand abgestimmten
//              des Spiels. Aus den Formeln kommt nur das VERHÄLTNIS eines Bretts zum Shortboard.
//   [Gefühl]   Frei gewählt, weil es dafür keine brauchbare Formel gibt. Steht jeweils dabei.
//
// Es ist also eine Näherung mit nachvollziehbaren Unterschieden, keine exakte Berechnung.
import { clamp, lerp } from './profile.js';

const G = 9.81, RHO = 1025, NU = 1.05e-6, FT = 0.3048;   // FT: Nose und Tail misst man 12 Zoll vor dem Ende
export const RIDER = 75;                                 // Gewicht des Fahrers, kg

// Maße in Metern. nose/tail: Breite 12 Zoll vor dem Ende, block: Breite ganz am Heck,
// wide: Lage der breitesten Stelle (0 Heck, 1 Nase), notch: Tiefe des Schwalbenschwanzes,
// round: Rundung des Umrisses am Heck, 0.9 läuft fast gerade auf den Block zu, 0.5 ist ein Bogen (runder Tail).
// Finnen: x Abstand vom Heck, y Abstand von der Mitte, depth Tiefe, area Fläche einer Seite.
export const BOARDS = {
  shortboard: {
    name: 'Shortboard', text: 'Griffig und direkt. Das Heck hält, bis du es wegtrittst.',
    length: 1.83, width: 0.49, thick: 0.060, nose: 0.3187, tail: 0.3975, block: 0.235, wide: [0.42, 0.46], point: 0.72,
    noseRocker: 0.135, tailRocker: 0.055, mass: 2.8, tailShape: 'squash', finSet: 'Thruster',
    fins: [{ x: 0.27, y: 0.16, depth: 0.115, area: 0.0096 }, { x: 0.27, y: -0.16, depth: 0.115, area: 0.0096 }, { x: 0.10, y: 0, depth: 0.115, area: 0.0096 }],
    look: { base: '#efece2', nose: '#c8452c', band: '#1d4a57', pad: true },
  },
  fish: {
    name: 'Fish', text: 'Locker und schnell. Im harten Turn mit S rutscht das Heck früh und weich weg.',
    length: 1.68, width: 0.533, thick: 0.0635, nose: 0.415, tail: 0.435, block: 0.30, wide: [0.44, 0.50], point: 0.62, notch: 0.13,
    noseRocker: 0.090, tailRocker: 0.038, mass: 3.0, tailShape: 'swallow', finSet: 'Twin Keel',
    fins: [{ x: 0.24, y: 0.17, depth: 0.115, area: 0.0148 }, { x: 0.24, y: -0.17, depth: 0.115, area: 0.0148 }],
    look: { base: '#f0e6cf', nose: '#2f8f86', band: '#e9b44c', pad: false },
  },
  midlength: {                                           // Maße wie bei gängigen 7'0" mit rundem Tail (CI Mid, Pyzel Mid Length Crisis), Fläche der Finnen geschätzt
    name: 'Midlength', text: 'Gleitet früh an und zieht weite, runde Turns. Verzeiht viel, will aber geführt werden.',
    length: 2.134, width: 0.546, thick: 0.070, nose: 0.425, tail: 0.385, block: 0, round: 0.5, wide: [0.46, 0.52], point: 0.56,
    noseRocker: 0.112, tailRocker: 0.060, mass: 4.2, tailShape: 'round', finSet: '2+1',
    fins: [{ x: 0.36, y: 0.165, depth: 0.095, area: 0.0062 }, { x: 0.36, y: -0.165, depth: 0.095, area: 0.0062 }, { x: 0.21, y: 0, depth: 0.178, area: 0.0155 }],
    look: { base: '#dfe5da', nose: '#326582', band: '#e0a13c', pad: false },
  },
  longboard: {
    name: 'Longboard', text: 'Gleitet sehr früh an und klebt in der Spur. Dreht weit und träge, also früh lenken.',
    length: 2.77, width: 0.578, thick: 0.076, nose: 0.455, tail: 0.375, block: 0.18, wide: [0.46, 0.52], point: 0.50,
    noseRocker: 0.115, tailRocker: 0.080, mass: 6.5, tailShape: 'squash', finSet: 'Single',
    fins: [{ x: 0.30, y: 0, depth: 0.24, area: 0.0270 }],
    look: { base: '#e8d3a6', nose: '#8c2f2a', band: '#f4efe4', pad: false },
  },
};
// Versuch: derselbe Fish, nur dreimal so dick. Zeigt, was allein die Dicke ausmacht
BOARDS.fishdick = {
  ...BOARDS.fish, name: 'Fish 3× dick', text: 'Derselbe Fish mit 100 Litern. Trägt sofort, kommt aber kaum auf die Kante.', thick: BOARDS.fish.thick * 3, trial: true,
  look: { base: '#f0e6cf', nose: '#d9772b', band: '#2f8f86', pad: false },
};
export const BOARD_IDS = Object.keys(BOARDS);
// Tow-Brett: nur in Nazaré, dort immer. Es steht nicht in der Auswahl. Belegt ist nur die Spanne (5'5" bis 6'2", 4,5 bis 9 kg), Umriss, Rocker und Finnen sind geschätzt.
// Mit gut 20 Litern trägt es erst ab rund 7 m/s (slowV, saeuft [Gefühl]). werte: ersetzt, was für 3-m-Wellen abgestimmt ist. drag kommt aus Formeln bei 20 m/s: 3,4 m/s² im Wasser (Savitsky) und 1,4 von der Luft (0,5 m² Widerstandsfläche). Die Querbeschleunigung bleibt bei rund 2 g, mehr hält auf Kabbel niemand
export const TOW = {
  name: 'Tow-Brett', text: 'Schmal, schwer und mit Schlaufen für die Füße. Ruhig bei 70 km/h, dafür nur weite Turns.',
  length: 1.80, width: 0.42, thick: 0.050, nose: 0.250, tail: 0.320, block: 0.13, wide: [0.44, 0.48], point: 0.66,
  noseRocker: 0.110, tailRocker: 0.035, mass: 8, tailShape: 'squash', finSet: 'Thruster', straps: true,
  fins: [{ x: 0.27, y: 0.13, depth: 0.10, area: 0.0075 }, { x: 0.27, y: -0.13, depth: 0.10, area: 0.0075 }, { x: 0.10, y: 0, depth: 0.10, area: 0.0075 }],
  look: { base: '#e9e6dc', nose: '#d8432b', band: '#16323c', pad: true },
  werte: { gezogen: true, drag: 0.012, dragK: Array(14).fill(1), slowV: 7.0, saeuft: 3.4, sinkV: 6.2, carveG: 19, backG: 25, leanT: 0.20, leanBackT: 0.15, pump: 0.8, start: 9, rise: 1, lead: 0 },
};

// --- Form: dieselben Kurven für Physik, Modell und Menübild ---
export function shape(b) {
  const L = b.length, B = b.width, t1 = FT / L, [wn, wt] = b.wide, rund = b.round ?? 0.9;
  const pn = Math.log(1 - (b.nose / B) ** (1 / b.point)) / Math.log((1 - t1 - wn) / (1 - wn));
  const a0 = 1 - (b.block / B) ** (1 / rund), a1 = 1 - (b.tail / B) ** (1 / rund);
  const pt = Math.log(a1 / a0) / Math.log((wt - t1) / wt), ct = wt / a0 ** (1 / pt);
  const cut = (x, p, q) => Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, x), p)), q);
  return {
    width: (t) => B * cut((t - wn) / (1 - wn), pn, b.point) * cut((wt - t) / ct, pt, rund),    // t: 0 Heck .. 1 Nase
    rocker: (t) => b.noseRocker * Math.pow(Math.max(0, (t - 0.45) / 0.55), 2.3) + b.tailRocker * Math.pow(Math.max(0, (0.40 - t) / 0.40), 2),
    slope: (t) => (b.noseRocker * 2.3 / 0.55 * Math.pow(Math.max(0, (t - 0.45) / 0.55), 1.3) - b.tailRocker * 5 * Math.max(0, (0.40 - t) / 0.40)) / L,
    start: (a) => (b.notch || 0) / L * (1 - Math.min(1, Math.abs(a) / 0.72) ** 1.2),              // Einschnitt im Heck
  };
}

// Bis hierhin reicht das Farbfeld der Nase, in der Mitte gemessen: Meter hinter der Mitte des Bretts, also kurz vor dem vorderen Fuß (setBrett in pose.js)
export const farbrand = (b) => Math.min(0.325 * b.length, 0.60) - 0.99;

function body(b) {                                                       // [Formel] Fläche und Volumen
  const f = shape(b), n = 300; let area = 0, vol = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, w = f.width(t), foil = Math.pow(Math.min(1, Math.sin(Math.PI * t ** 0.9) * 1.35 + 0.12), 0.8);
    area += w * b.length / n; vol += w * b.thick * foil * 0.80 * b.length / n;
  }
  return { area, vol };
}

// --- [Formel] Gleiten nach Savitsky: Fahrer steht x Meter vor dem Heck, das Brett fährt mit V ---
// Der gebogene Boden (Rocker) wirkt wie eine falsch herum gewölbte Platte: weniger Auftrieb, mehr Widerstand.
function planing(b, f, V, x) {
  const m = RIDER + b.mass, N = m * G, L = b.length, q = 0.5 * RHO * V * V;
  const mean = (l) => { let s = 0; for (let i = 0; i < 12; i++) s += f.width((i + 0.5) / 12 * Math.min(l / L, 1)); return s / 12; };
  let beam = mean(0.8), lam = 2;
  for (let k = 0; k < 7; k++) {
    const Cv2 = V * V / (G * beam); let lo = 0.1, hi = 10;
    for (let i = 0; i < 30; i++) { const c = (lo + hi) / 2; c * beam * (0.75 - 1 / (5.21 * Cv2 / c / c + 2.39)) < x ? (lo = c) : (hi = c); }
    lam = lo; beam = 0.5 * (beam + mean(Math.min(lam * beam, L)));
  }
  const Cv2 = V * V / (G * beam), wet = lam * beam, turn = f.slope(Math.min(1, wet / L)) - f.slope(0);
  const trim = (N / (q * beam * beam) / (0.012 * Math.sqrt(lam) + 0.0055 * lam ** 2.5 / Cv2)) ** (1 / 1.1) * Math.PI / 180;
  const Cf = 0.075 / (Math.log10(V * wet / NU) - 2) ** 2 + 0.0004;
  const fins = b.fins.reduce((s, i) => s + 2 * i.area, 0) * 0.007;
  return { wet, trim, drag: (N * Math.tan(trim + 0.45 * turn) + q * wet * beam * Cf + q * fins) / m };   // m/s²
}
// Der Fahrer stellt sich im normalen Stand so hin, dass es am besten läuft
function trimmed(b, f, V) {
  let best = null;
  for (let k = 0; k <= 8; k++) { const p = planing(b, f, V, b.length * lerp(0.30, 0.42, k / 8)); if (!best || p.drag < best.drag) best = p; }
  return best;
}

// --- [Formel] Finnen als kleine Flügel, der Boden spiegelt sie: doppelte Streckung ---
const CL_MAX = 1.05;                                                     // darüber reißt die Strömung ab
const liftSlope = (fin) => { const A = 2 * fin.depth ** 2 / fin.area; return 2 * Math.PI * A / (2 + Math.sqrt(4 + A * A)); };

// Auf der Kante wird die Biegung des Bodens zur Kurve: so stark krümmt der Rocker die Spur, 1/m
const bend = (f, wet, L) => (f.slope(Math.min(1, wet / L)) - f.slope(0)) / wet;

const V0 = 2, VN = 15;                                                   // Tempobereich der Tabellen, m/s
// Schräglage: Der Hebel der Füße ist bei allen gleich, das Brett wehrt sich mit seiner Breite, dicke Kanten etwas mehr. 0,66 rad: so weit legt sich das Shortboard im Spiel
export const neigung = (b) => 0.66 * (0.49 / b.width) * (0.060 / b.thick) ** 0.35;
export const volumen = (b) => body(b).vol;      // m³
function measure(b) {
  const f = shape(b), { area, vol } = body(b), m = RIDER + b.mass, L = b.length;
  const bank = neigung(b);
  const heel = b.tail - 0.25 * (b.notch || 0);                            // [Gefühl] der Einschnitt lässt ein breites Heck wie ein schmaleres einsinken
  const sin = Math.sin(bank), sink = 0.030 * (0.3975 / heel) ** 2;        // breites Heck schwimmt höher auf
  // Welcher Teil jeder Finne steckt bei dieser Schräglage noch im Wasser?
  const wetPart = (fin) => clamp(1 - (fin.y * sin - sink) / (fin.depth * Math.cos(bank)));
  const xFront = 0.36 * L, xBack = Math.max(0.45, 0.22 * L), front = planing(b, f, 9, xFront), back = planing(b, f, 9, xBack);
  const railDepth = Math.min(b.width / 2 * sin * 0.80, 0.16), rail = Math.PI * railDepth ** 2;   // eingetauchte Kante: Flügel kleinster Streckung
  let fin = 0, hook = 0, pull = 0, dampF = 0, dampB = 0, span = 0, slope = 0;
  for (const i of b.fins) {
    const s = liftSlope(i), k = i.area * s, w = wetPart(i);
    fin += k; hook += i.area * w * (xBack - i.x); pull += k * (xFront - i.x); span += w * i.depth ** 2; slope += s / b.fins.length;
    dampF += k * (xFront - i.x) ** 2; dampB += k * (xBack - i.x) ** 2;
  }
  dampF += rail * front.wet ** 2 / 3; dampB += rail * back.wet ** 2 / 3;  // so sehr sträubt sich das Brett gegen das Drehen
  const drag = []; for (let V = V0; V <= VN; V++) drag.push(trimmed(b, f, V).drag);
  return {
    area, vol, bank, drag, rail, curveF: sin * bend(f, front.wet, L), curveB: sin * bend(f, back.wet, L), fin, span, dampF, dampB, wetF: front.wet, wetB: back.wet,
    pull: pull / dampF,
    // Kippen: Die Kante muss gegen Breite, Dicke und Länge ins Wasser, und Brett samt mitgerissenem Wasser drehen mit
    swing: RIDER * 0.22 ** 2 + 3 * b.mass * L * L / 12, tilt: front.wet * b.width * b.thick,
    // Tempo, ab dem Auftrieb und Gleitfläche den Fahrer tragen
    lift: Math.sqrt(2 * Math.max(m * G - vol * RHO * G, 0) / (RHO * area)),
    // Haltekraft des Hecks im harten Turn (1,5 g): schräger Rumpf fest, Finnen mit dem Quadrat des Tempos.
    // Gegen das Ausbrechen zählt der Hebel hinter dem Standfuß, bezogen auf 0,24 m wie beim Shortboard
    holdHull: 1.5 * G * Math.tan(bank), holdFin: 0.5 * RHO * hook / 0.24 * CL_MAX / m,
    stall: CL_MAX / slope,                                                // Anstellwinkel beim Abriss, rad
  };
}

// --- [Eichung] So fährt das Shortboard im Spiel ---
export const BASE = {
  drag: 0.0175,        // Gleitwiderstand
  slowV: 4.2,          // darunter säuft das Board langsam ab, m/s
  sinkV: 6.2,          // darunter bleibt es im Wellental stehen, m/s
  turnDrag: 0.30,      // Tempo, das ein Turn kostet
  carveG: 19,          // größte Querbeschleunigung beim normalen Carve, m/s²
  carveR: 3.4,         // engster Radius normal, m
  backG: 27,           // Gewicht hinten (S): enger und härter
  backR: 2.0,
  leanT: 0.15, leanBackT: 0.10,   // so schnell legt es sich auf die Kante, s
  sideL: 1.15,         // Seitenkraft je Anstellwinkel: kleiner = greift direkter, m
  vane: 1.4,           // so stark richten die Finnen das Brett in Fahrtrichtung aus
  stall: 4.4,          // S ohne Turn bremst: so lässt man sich in die Tube fallen, m/s²
  pump: 3.0,           // Verstärkung des Pumpens gegenüber der reinen Physik
  popUp: 1.0, popOut: 0.8,   // Absprung an der Lippe nach oben / nach vorn, m/s
  spin: 6.2,           // Drehtempo in der Luft, rad/s
  start: 9,            // so weit vor dem Bruch geht es los, m
  // Heckrutsch [Gefühl], die Unterschiede kommen aus Finnen und Heck
  hold: 27.5,          // so viel Seitenkraft hält das Heck, m/s². Knapp über dem, was der S-Turn allein verlangt
  slide: 0.52,         // Rest davon, wenn die Strömung abgerissen ist
  breakRate: 16,       // Ausbrechen: je Überlast und Sekunde
  gripRate: 6.5,       // Fangen, 1/s
  kick: 16,            // Tritt mit dem hinteren Bein, m/s²
};

const SHORT = measure(BOARDS.shortboard);
const HALF = 0.5;      // [Gefühl] Der Fahrer gleicht einen Teil aus: diese Verhältnisse gehen nur mit der Wurzel ein

// Weg zum Umdrehen, wenn man mit v die Wand hochschießt: erst auf die Kante legen, dann den Bogen fahren
const room = (v, leanT, R) => v * leanT * 2 + (v * v) / (2 * 64 / R);
function riseFor(leanT, R) {                                             // so schnell darf es werden, damit derselbe Platz reicht
  const have = room(4.8, BASE.leanT, BASE.carveR); let v = 4.8; while (v > 1 && room(v, leanT, R) > have) v -= 0.02; return v / 4.8;
}

// Alle Fahrwerte eines Bretts. Für das Shortboard kommt genau BASE heraus.
export function rideValues(b) {
  const m = measure(b), S = SHORT, B = BASE, r = (k) => m[k] / S[k];
  const steep = Math.tan(m.bank) / Math.tan(S.bank);
  // Kurve = Krümmung durch den Rocker + was der Fahrer gegen den Widerstand von Finnen und Kante herausdreht
  const radius = (R, curve, damp) => R / (R * m[curve] + (1 - R * S[curve]) / r(damp) ** HALF);
  const lazy = (r('tilt') * r('swing')) ** 0.4;                           // [Gefühl] Exponent
  const carveR = radius(B.carveR, 'curveF', 'dampF'), backR = radius(B.backR, 'curveB', 'dampB'), soft = m.stall / S.stall;              // kurze, breite Finnen reißen spät und weich ab
  const lift = Math.max(r('lift'), 0.45);                                 // [Gefühl] Untergrenze: ganz ohne Tempo geht es nie
  return {
    ...B, measured: m,
    dragK: m.drag.map((d, i) => d / S.drag[i]),
    slowV: B.slowV * lift, sinkV: B.sinkV * lift ** HALF,
    turnDrag: B.turnDrag * (0.6 * S.span / m.span + 0.4 * (m.wetF / carveR) ** 2 / (S.wetF / B.carveR) ** 2) ** HALF,   // [Gefühl] 60 % Finnen, 40 % Kante
    carveG: B.carveG * steep, backG: B.backG * steep, carveR, backR,
    leanT: B.leanT * lazy, leanBackT: B.leanBackT * lazy,
    rise: riseFor(B.leanT * lazy, carveR),                                // so steil lassen die Fahrhilfen es höchstens hoch und runter
    lead: Math.max(0, B.leanT * (lazy - 1)),                              // um so viel früher müssen Fahrhilfen und Autopilot lenken, s
    sideL: B.sideL * ((S.fin + S.rail) / (m.fin + m.rail)), vane: B.vane * r('pull'),
    stall: B.stall * (b.tail / BOARDS.shortboard.tail),
    pump: B.pump / lazy, popUp: B.popUp / lazy, popOut: B.popOut / lazy ** HALF, spin: B.spin / r('swing') ** HALF,
    start: B.start + 5 * (1 - lift),                                      // [Gefühl] Wer früher angleitet, nimmt die Welle weiter außen
    holdHull: m.holdHull, holdFin: m.holdFin,
    slide: clamp(B.slide * soft ** HALF, 0.3, 0.75), breakRate: B.breakRate / soft, gripRate: B.gripRate * r('pull') / r('swing') ** HALF,
    ...b.werte,
  };
}
// Verhältnis des Widerstands bei diesem Tempo
export function dragRatio(T, w) {
  const g = clamp(w - V0, 0, VN - V0 - 1e-6), i = Math.floor(g), K = T.dragK;
  return lerp(K[i], K[i + 1], g - i);
}
// So viel Seitenkraft hält das Heck bei diesem Tempo, m/s²
export const holdAt = (T, w) => T.hold * (T.holdHull + T.holdFin * w * w) / (SHORT.holdHull + SHORT.holdFin * w * w);
// 0..1 für die Balken im Menü, gerechnet aus denselben Fahrwerten
export function traits(T) {
  const c = (x, a, b) => clamp((x - a) / (b - a), 0.06, 1), spare = holdAt(T, 11) / T.backG - 0.85;
  const turn = Math.min(7 / T.carveR, T.carveG / 7) + Math.min(11 / T.backR, T.backG / 11);      // Drehtempo langsam und schnell, rad/s
  return {
    Griff: clamp(spare / (spare + 0.12), 0.06, 1), Wendigkeit: c(turn / (1 + 2 * T.leanT), 1.2, 3.9),
    Tempo: c(1 / dragRatio(T, 12), 0.7, 1.08), Angleiten: c(1 / (dragRatio(T, 4) * Math.sqrt(T.slowV / BASE.slowV)), 0.6, 2.2),
  };
}
