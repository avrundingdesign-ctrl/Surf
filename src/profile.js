// Querschnitt der brechenden Welle als Tabelle.
//
// Koordinaten: x zeigt zum Strand, y nach oben, die Welle läuft nach +x.
// u  läuft entlang der Wasseroberfläche: Strandseite -> Wand hoch -> Lippe -> Rückseite
// s  ist der Abstand entlang des Wellenkamms zum Einschlagpunkt der Lippe in Metern:
//    s < 0 offene Schulter, s = 0 Lippe schlägt ein, s > 0 Weißwasser.
//
// Der Rest des Spiels kennt nur diese Tabelle. Eine simulierte Welle (Colab)
// kann sie später 1:1 ersetzen.

export const WAVE = {
  g: 9.81,
  c: 8.0,        // Laufgeschwindigkeit der Welle in m/s
  peel: 5.2,     // so schnell läuft der Bruch durch die Tabelle, m/s
};

// Sektionstypen. k = wie stark sich s pro Meter ändert: kleine Werte brechen schnell
// und auf voller Länge (zumachend), große Werte langsam (viel Zeit auf der Schulter).
//   H Wandhöhe, jetV Lippenwurf m/s, face wie senkrecht die Wand wird, early Meter früher steil,
//   hollow Höhlung der Tube, bore [Beginn, Ende] des Zusammenbruchs, boreH Höhe des Weißwassers
export const TYPES = [
  { id: 'weich', H: 2.45, k: 1.25, jetV: 1.7, face: 0.60, early: -1.0, hollow: 0, bore: [-2.0, 4.5], boreH: 1.9 },
  { id: 'steil', H: 3.00, k: 1.00, jetV: 3.2, face: 1.00, early: 0.0, hollow: 0, bore: [1.2, 8.5], boreH: 2.3 },
  { id: 'hohl', H: 3.40, k: 0.90, jetV: 4.0, face: 1.00, early: 2.0, hollow: 1, bore: [6.5, 13.5], boreH: 2.5 },
  { id: 'zu', H: 2.90, k: 0.26, jetV: 2.8, face: 1.00, early: 2.5, hollow: 0, bore: [1.0, 7.0], boreH: 2.3 },
];
export const TYPE = Object.fromEntries(TYPES.map((t, i) => [t.id, i]));

// Riesenswell: jede Wand ist um so viel höher, m. Von uns gesetzt, nicht gerechnet.
// Es ist dieselbe Welle in größer: Längen wachsen mit q, Zeiten und damit s und jedes Tempo mit der Wurzel daraus (Froude).
// mal: so viel größer als die Grundform ihres Typs (nicht weit, das ist der Wurf der Lippe am Riff), damit wächst sie auch in die Breite und wird nicht einfach nur steiler
export const RIESIG = 2;
export function hoeher(T, plus = RIESIG) { const H = T.H + plus, q = H / T.H, w = Math.sqrt(q); return { ...T, H, jetV: T.jetV * w, bore: T.bore.map((b) => b * w), boreH: T.boreH * q, mal: H / TYPES[TYPE[T.id]].H }; }
// Wellentempo zur mittleren Wandhöhe: gleiches Verhältnis wie 8 m/s bei 3 m
export const tempoZu = (H) => 8 * Math.sqrt(H / 3);
// Längenmaßstab dazu. Die Grenzen in surfer.js, paddler.js und lineup.js sind auf 3 m Wandhöhe abgestimmt, kleiner werden sie nie
export const massstab = () => Math.max(1, (WAVE.c / 8) ** 2);
// Auf der Übungswelle bricht der Riesenswell auch schneller: Faktor auf k. Genau in größer wären es 0,78, dann ließe er kaum noch Zeit zum Turnen
export const RIESIG_K = 0.85;

export const fallTime = (T) => Math.sqrt((2 * T.H) / WAVE.g) * 1.02;       // so lange fällt die Lippe
export const lipX = (T) => 0.55 * (T.H / 3) + T.jetV * fallTime(T);          // hier schlägt sie ein

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// monotone kubische Kurve durch Stützpunkte
export function curve(pts) {
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]);
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i]
      + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

const Hs = curve([[-120, 1.0], [-70, 1.1], [-42, 1.2], [-30, 1.7], [-20, 2.5], [-9, 3.0], [2, 3.0], [12, 2.6]]);
const Wf = curve([[-120, 11], [-70, 10], [-42, 8.6], [-30, 6.6], [-20, 4.8], [-10, 3.9], [0, 3.6]]);
const Wb = curve([[-120, 12], [-40, 9], [-10, 6.5], [0, 6]]);
const breakW = curve([[-24, 0], [-17, 0.18], [-12, 0.42], [-8, 0.70], [-5, 0.92], [-3, 1]]);
const boreH = curve([[0, 1], [8, 0.89], [20, 0.67], [45, 0.48]]);
const boreW = (s, T) => smooth(T.bore[0], T.bore[1], s);

const FRONT = [880, 480, 230, 100, 45, 22, 10, 4];
const BACK = [6, 25, 90, 350];
export const N_CTRL = FRONT.length + 8 + 9 + 6 + BACK.length;
const iFace = FRONT.length, iLip = iFace + 8, iBack = iLip + 9;

const sech2 = (a) => { const c = Math.cosh(a); return 1 / (c * c); };

function shoulderPts(s, T) {
  const H = Hs(s) * (T.H / 3), wf = Wf(s), wb = Wb(s), p = [];
  for (const f of FRONT) p.push([wf * 2.6 + f, 0]);
  const at = (a) => p.push([a * (a > 0 ? wf : wb), H * sech2(a)]);
  [2.3, 1.8, 1.4, 1.08, 0.8, 0.56, 0.37, 0.22].forEach(at);
  [0.13, 0.08, 0.045, 0.02, 0, -0.012, -0.025, -0.045, -0.075].forEach(at);
  [-0.16, -0.34, -0.62, -1.0, -1.5, -2.2].forEach(at);
  for (const f of BACK) p.push([-wb * 2.4 - f, 0]);
  return p;
}

function breakingPts(s, T) {
  const { g, peel } = WAVE, { jetV, hollow } = T, tMax = fallTime(T), sLip = -tMax * peel;
  const H = Hs(s) * (T.H / 3), k = H / 3, p = [];
  for (const f of FRONT) p.push([7.4 * k + f, 0]);
  [[6.6, -0.08, 0], [4.9, -0.26, 0], [3.4, -0.30, 0.02], [2.1, -0.08, 0.10], [1.05, 0.42, 0.24], [0.36, 1.08, 0.38], [0.02, 1.80, 0.42], [0.06, 2.42, 0.24]]
    .forEach(([x, y, d]) => p.push([(x - d * hollow) * k, y * k]));
  const raw = (s - sLip) / peel;                       // Sekunden seit Abwurf
  const t = Math.min(lerp(0.05, 0.17, smooth(-10, -5, s)) + Math.log(1 + Math.exp(raw * 14)) / 14, tMax);
  const xc = 0.55 * k;
  const at = (f, side) => {
    const tau = t * f, th = lerp(0.34 + 0.12 * hollow, 0.07, f) * 0.5 * smooth(0.1, 0.5, t + 0.12);
    const l = Math.hypot(g * tau, jetV);
    p.push([xc + jetV * tau + side * th * g * tau / l, H - 0.5 * g * tau * tau + side * th * jetV / l]);
  };
  at(0, -1); at(0.35, -1); at(0.68, -1); at(0.92, -1); at(1, 0); at(0.92, 1); at(0.68, 1); at(0.35, 1); at(0, 1);
  [[-0.7, 0.99], [-1.9, 0.90], [-3.6, 0.72], [-5.8, 0.46], [-8.6, 0.22], [-12.5, 0.07]].forEach(([x, y]) => p.push([x, H * y]));
  for (const f of BACK) p.push([-14 - f, 0]);
  return p;
}

function borePts(s, T) {
  const k = (boreH(s) * T.boreH) / 1.9, p = [];
  for (const f of FRONT) p.push([8.4 + f, 0]);
  [[7.2, 0], [6.2, 0.02], [5.4, 0.16], [4.9, 0.52], [4.5, 0.98], [4.05, 1.36], [3.5, 1.64], [2.85, 1.80]]
    .forEach(([x, y]) => p.push([x, y * k]));
  for (let i = 0; i < 9; i++) p.push([lerp(2.3, -1.2, i / 8), lerp(1.88, 1.74, i / 8) * k]);
  [[-2.2, 1.6], [-3.6, 1.32], [-5.6, 0.95], [-8.6, 0.55], [-12.6, 0.25], [-18, 0.08]].forEach(([x, y]) => p.push([x, y * k]));
  for (const f of BACK) p.push([-19 - f, 0]);
  return p;
}

export function controlPoints(s, T) {
  if (T.mal) { const q = T.mal, w = Math.sqrt(q); return controlPoints(s / w, { ...T, mal: 0, H: T.H / q, jetV: T.jetV / w, bore: T.bore.map((b) => b / w), boreH: T.boreH / q }).map(([x, y]) => [x * q, y * q]); }
  const a = shoulderPts(s, T), b = breakingPts(s, T), c = borePts(s, T), w = breakW(s + T.early) * T.face, v = boreW(s, T);
  return a.map((_, i) => [0, 1].map((d) => lerp(lerp(a[i][d], b[i][d], w), c[i][d], v)));
}

// Verteilung der Stützstellen: dicht auf Wand und Lippe, grob in der Ferne
const density = [[0, 7], [iFace - 1, 9], [iFace, 15], [iFace + 7, 15], [iLip, 10], [iBack, 10], [iBack + 5, 7], [N_CTRL - 1, 4]];

// Wellenform aus der Colab-Datei (public/welle_colab.bin)
export function readSim(buf) {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  return { ...h, type: TYPE[h.typ], data: new Float32Array(buf, 4 + n) };
}

// Mischt die simulierte Form in die von Hand geformte: davor (weit draußen) und danach (Weißwasser) gilt die alte
function blendSim(sim, s, nu, px, py) {
  const S = sim.s, w = smooth(S[0] + 1, S[0] + 9, s) * (1 - smooth(S[S.length - 1] - 2.5, S[S.length - 1], s)); if (w <= 0) return;
  const q = clamp(s, S[0], S[S.length - 1]); let j = 0; while (j < S.length - 2 && S[j + 1] < q) j++;
  const t = (q - S[j]) / (S[j + 1] - S[j]), D = sim.data;
  for (let i = 0; i < nu; i++) { const a = (j * nu + i) * 2, b = a + nu * 2; px[i] = lerp(px[i], lerp(D[a], D[b], t), w); py[i] = lerp(py[i], lerp(D[a + 1], D[b + 1], t), w); }
}

// Wellenformen vom echten Riff (public/saint-leu-formen.bin), Längen in Metern
export function leseFormen(buf) {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n;
  return h.formen.map((f) => { const m = f.s.length * h.nu * 2, data = Float32Array.from(new Int16Array(buf.slice(o, o + m * 2)), (v) => v / 500); o += m * 2; return { ...f, nu: h.nu, data }; });
}
// Dasselbe für eine Form in anderer Größe: Längen wachsen mit q, Zeiten und damit s mit der Wurzel daraus
// weit: um so viel fliegt die Lippe weiter als gerechnet, heb: um so viel (Anteil der Wandhöhe) bleibt sie beim
// Einschlag höher, dehn: um so viel länger bleibt die Tube danach offen. 1, 0, 1 = genau wie gerechnet
function blendRiff(sim, q, { weit = 1, heb = 0, dehn = 1, ab = [-9, -4] }, s, nu, px, py, kOf) {
  const S = sim.s, r = s / Math.sqrt(q) / (s > 0 ? dehn : 1), end = S[S.length - 1], w = smooth(ab[0], ab[1], r) * (1 - smooth(end - 1.6, end, r)); if (w <= 0) return;
  const p = clamp(r, S[0], end); let j = 0; while (j < S.length - 2 && S[j + 1] < p) j++;
  const t = (p - S[j]) / (S[j + 1] - S[j]), D = sim.data; let c = 0; while (kOf[c] < iLip) c++; const kamm = lerp(D[(j * nu + c) * 2], D[(j * nu + nu + c) * 2], t), hoch = heb * sim.H * smooth(-4.5, -1.5, r) * (1 - smooth(0.5, 2.5, r));
  for (let i = 0; i < nu; i++) { const a = (j * nu + i) * 2, b = a + nu * 2; let x = lerp(D[a], D[b], t); if (x > kamm) x += (weit - 1) * (x - kamm) * smooth(iLip - 1, iLip, kOf[i]); const v = w * (1 - smooth(36, 60, Math.abs(x))); px[i] = lerp(px[i], x * q, v); py[i] = lerp(py[i], (lerp(D[a + 1], D[b + 1], t) + hoch * smooth(iLip - 1.5, iLip + 1, kOf[i]) * (1 - smooth(iBack - 2, iBack + 1, kOf[i]))) * q, v); }
}

// typen: eigene Sektionstypen statt TYPES, zum Beispiel die eines echten Spots. L: Längenmaßstab der Welle für alles, was mit ihr wächst, 1 außer im Riesenswell
// gross: derselbe Maßstab noch einmal, aber nur für Wellen ab etwa 10 m (Nazaré). Dort wachsen auch Aussehen und Fahrhilfen mit, die im Riesenswell bleiben, wie sie sind
export function buildProfile({ nu = 384, ns = 384, sMin = -120, sMax = 45, sim = null, only = null, typen = TYPES, L = 1, gross = 1 } = {}) {
  const mz = Math.sqrt(gross); sMin *= mz; sMax *= mz;
  // u-Index -> Spline-Parameter
  const K = N_CTRL - 1, M = 4000, cum = [0], dens = curve(density);
  for (let i = 0; i < M; i++) cum.push(cum[i] + dens(((i + 0.5) / M) * K));
  const kOf = new Float64Array(nu);
  for (let i = 0, j = 0; i < nu; i++) {
    const want = (i / (nu - 1)) * cum[M];
    while (j < M - 1 && cum[j + 1] < want) j++;
    kOf[i] = ((j + clamp((want - cum[j]) / (cum[j + 1] - cum[j]))) / M) * K;
  }
  const types = only === null ? typen : [typen[only]], nt = types.length, A = new Float32Array(nu * ns * nt * 4), B = new Float32Array(nu * ns * nt * 4);
  const ds = (sMax - sMin) / (ns - 1), { c, g } = WAVE;
  const px = new Float64Array(nu), py = new Float64Array(nu);

  // Die Typen liegen übereinander in einer Tabelle: Zeile = Typ * ns + s-Index
  for (let row = 0; row < ns * nt; row++) {
    const j = row, T = types[Math.floor(row / ns)], s = sMin + (row % ns) * ds, cp = controlPoints(s, T), get = (i) => cp[clamp(i, 0, K)];
    for (let i = 0; i < nu; i++) {
      const k = Math.min(Math.floor(kOf[i]), K - 1), t = kOf[i] - k, t2 = t * t, t3 = t2 * t;
      const w = [(1 - 3 * t + 3 * t2 - t3) / 6, (4 - 6 * t2 + 3 * t3) / 6, (1 + 3 * t + 3 * t2 - 3 * t3) / 6, t3 / 6];
      let x = 0, y = 0;
      for (let q = 0; q < 4; q++) { const P = get(k - 1 + q); x += w[q] * P[0]; y += w[q] * P[1]; }
      px[i] = x; py[i] = y;
    }
    if (sim && types[Math.floor(row / ns)] === typen[sim.type]) blendSim(sim, s, nu, px, py);
    if (T.sim) blendRiff(T.sim, T.H / T.sim.H, T, s, nu, px, py, kOf);
    const tLip = clamp(1 + s / WAVE.peel / fallTime(T)), bore = boreW(s, T), white = smooth(-0.6 * mz, 1.6 * mz, s), hit = lipX(T) + 0.5;
    let X0 = px[0];
    for (let i = 0; i < nu; i++) {
      const o = (j * nu + i) * 4, a = Math.max(0, i - 1), b = Math.min(nu - 1, i + 1), k = kOf[i];
      const tx = px[b] - px[a], ty = py[b] - py[a], l = Math.hypot(tx, ty) || 1;
      if (i) {
        const qSpeed = Math.sqrt(Math.max(c * c - 2 * g * py[i], 14));
        X0 -= Math.hypot(px[i] - px[i - 1], py[i] - py[i - 1]) * c / qSpeed;
      }
      A[o] = px[i]; A[o + 1] = py[i]; A[o + 2] = X0;
      // Schaum: Lippenspitze, Einschlag, Walze, auslaufender Teppich
      const tip = Math.exp(-(((k - (iLip + 4)) / 0.95) ** 2)) * 0.95;
      const inBore = smooth(iFace + 0.5, iFace + 2.5, k) * (1 - smooth(iBack + 2, iBack + 6.5, k) * 0.75);
      const splash = Math.exp(-(((px[i] - hit) / (1.9 * (T.mal || 1))) ** 2)) * (k < iLip ? 1 : 0) * white;
      A[o + 3] = clamp(Math.max(tip * smooth(0.05, 0.9, tLip), inBore * bore, splash));
      // Tangente T zeigt von der Strandseite über den Kamm nach hinten, Normale zeigt in die Luft
      B[o] = ty / l; B[o + 1] = -tx / l;
      B[o + 3] = clamp(Math.max(inBore * bore, splash * 0.9));   // wie stark es brodelt
    }
    // Wasserdicke senkrecht zur Oberfläche (für durchscheinendes Licht)
    const st = 3;
    for (let i = 0; i < nu; i += st) {
      const o = (j * nu + i) * 4, nx = -B[o], ny = -B[o + 1], ox = px[i], oy = py[i];
      let best = 12;
      for (let m = 0; m + st < nu; m += st) {
        if (Math.abs(m - i) <= st * 2) continue;
        const ex = px[m + st] - px[m], ey = py[m + st] - py[m], den = nx * ey - ny * ex;
        if (Math.abs(den) < 1e-9) continue;
        const rx = px[m] - ox, ry = py[m] - oy, dist = (rx * ey - ry * ex) / den, e = (rx * ny - ry * nx) / den;
        if (dist > 0.02 && dist < best && e >= 0 && e <= 1) best = dist;
      }
      for (let r = 0; r < st && i + r < nu; r++) B[o + r * 4 + 2] = best;
    }
    for (let pass = 0; pass < 3; pass++) for (let i = 1; i < nu - 1; i++) {
      const o = (j * nu + i) * 4 + 2; B[o] = 0.25 * B[o - 4] + 0.5 * B[o] + 0.25 * B[o + 4];
    }
  }
  const idx = (k) => { let i = 0; while (i < nu - 1 && kOf[i] < k) i++; return i; };
  return { nu, ns, nt, L, gross, typen: types, sMin, sMax, ds, A, B, uTrough: idx(iFace), uFace: idx(iFace + 3), uCrest: idx(iLip), uTip: idx(iLip + 4), uBack: idx(iBack) };
}
