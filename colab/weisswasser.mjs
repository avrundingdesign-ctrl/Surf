// Macht aus dem 3D-Teil der Colab-Dateien das Weißwasser fürs Spiel, eine Aufnahme je Sektionstyp:
//   node colab/weisswasser.mjs szurf_voll_hohl.szurf szurf_voll_steil.szurf ... [ziel.bin]
// Fehlt ein Typ, nimmt das Spiel dafür die Aufnahme „hohl". Fertig umgerechnete Dateien werden wiederverwendet.
// Ergebnis: public/weisswasser.bin, gelesen von src/weisswasser.js
//
// Zu jedem Zeitpunkt läuft eine Linie von vorn (Strand) über das aufspritzende Wasser bis hinter die Welle.
// Von dieser Linie aus wird an jeder Stelle z nachgemessen, wie weit das Wasser heraussteht. Gespeichert werden
//   C  Linie:        [v, t]     x, y, Winkel der Normalen, Weg entlang der Linie; Meter, x wie im Spiel (Welle steht still)
//   G  Gischt:       [t, 160]   x, y, z in mm, Geschwindigkeit in 1/500 m/s, y = 0 heißt leer
//   D  Oberfläche:   [v, z, t]  Abstand von der Linie, Schaum, Sonne, offener Himmel   je 0..255
//   N  Richtung:     [v, z, t]  Normale x, y, z und Deckung                            je 0..255
// D und N liegen gepackt in der Datei, siehe src/wwformat.js
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { gzipSync } from 'node:zlib';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { lesen } from './einlesen.mjs';
import { packeFelder } from '../src/wwformat.js';
import { WAVE, TYPES, TYPE, lipX, clamp, lerp, smooth } from '../src/profile.js';

const SONNE = (() => { const v = [-0.50, 0.40, -0.77], l = Math.hypot(...v); return v.map((a) => a / l); })();   // wie SUN in src/sky.js
export const AUS = 1.5, INNEN = 1.1;                    // so weit wird außerhalb und innerhalb der Linie gesucht, Meter

export function weisswasser({ kopf, feld }, { nv = 112, von = 0, bis = Infinity } = {}) {
  const w = kopf.weisswasser, W = kopf.welle, n = w.n, [nt, nx, ny, nz] = feld.f3.form, T = TYPES[TYPE[W.typ]];
  const h0 = 5.3, m = h0 / n, sek = Math.sqrt(h0 / WAVE.g), perT = WAVE.peel * sek;      // m = Meter je Zelle, perT = Meter s je Zeiteinheit
  const boden = Math.round((1 - w.y0) * n);                                            // Zeile des Ruhewassers
  const N = nx * ny * nz, id = (i, j, k) => (i * ny + j) * nz + k, wrap = (k) => ((k % nz) + nz) % nz;

  // Tempo der Welle und Ort des Einschlags aus dem 2D-Querschnitt
  const { tempo, x0, kamm } = bezug(kopf, feld);
  const NG = 160, G = new Int16Array(nt * NG * 6), C = new Float32Array(nt * nv * 4), D = new Uint8Array(nt * nz * nv * 4), Q = new Uint8Array(nt * nz * nv * 4), tt = [];
  const stats = { max: 0, leer: 0 };

  const enden = schaumbereich(kopf, feld, tempo, x0);
  for (let q = 0; q < nt; q++) {
    const t = feld.t3[q] - W.einschlag; tt.push(t); if (q < von || q >= bis) continue;
    const wx = feld.x3?.[q] ?? w.x0;                                                   // im vollen Lauf fährt das Rechengebiet mit
    const raw = feld.f3.subarray(q * N, (q + 1) * N), foam = feld.foam3.subarray(q * N, (q + 1) * N);
    const V = haupt(raw, nx, ny, nz);                                                  // ohne lose Tropfen
    // Lose Tropfen: an 3000 je Zeiteinheit gespeichert, Tempo im Bezug der Welle. Am Ende des Rechengebiets und unter Wasser zählen sie nicht
    { const P = feld.tropfen, nd = P.form[1], v0 = Math.sqrt(WAVE.g * h0), lies = []; for (let i = 0; i < nd; i++) { const o = (q * nd + i) * 6, y = (P[o + 1] / 3000 + w.y0 - 1) * h0; if (P[o] && P[o] / 3000 < nx / n - 0.35 && y > 0.12) lies.push(o); }
      for (let i = 0; i < Math.min(NG, lies.length); i++) { const o = lies[Math.floor((i * lies.length) / Math.min(NG, lies.length))], p = (q * NG + i) * 6, ms = (c, a = 0) => clamp((P[o + c] / 3000 - a) * v0 * 500, -32000, 32000); G[p] = clamp(((P[o] / 3000 + wx - x0 - tempo * t) * h0 + lipX(T)) * 1000, -32000, 32000); G[p + 1] = (P[o + 1] / 3000 + w.y0 - 1) * h0 * 1000; G[p + 2] = (P[o + 2] / 3000) * h0 * 1000; G[p + 3] = ms(3, tempo); G[p + 4] = ms(4); G[p + 5] = ms(5); } }
    const xg = (i) => ((i + 0.5) / n + wx - x0 - tempo * t) * h0 + lipX(T), yg = (j) => ((j + 0.5) / n + w.y0 - 1) * h0;   // Zelle -> Spiel
    const at = (F, i, j, k) => {                                                       // dreifach linear, z läuft rundherum
      if (j < 0) return 255; if (j > ny - 1.001) return 0; i = clamp(i, 0, nx - 1.001);
      const a = Math.floor(i), b = Math.floor(j), c = Math.floor(k), u = i - a, v = j - b, e = k - c, c0 = wrap(c), c1 = wrap(c + 1), o = a * ny + b;
      const f = (p) => lerp(F[p * nz + c0], F[p * nz + c1], e);
      return lerp(lerp(f(o), f(o + 1), v), lerp(f(o + ny), f(o + ny + 1), v), u);
    };
    // Schaumbereich
    const a = (enden[0][q] + x0 + tempo * t - wx) * n, b = (enden[1][q] + x0 + tempo * t - wx) * n;
    const i0 = clamp(b + 0.9 / m, 0, nx - 2), i1 = clamp(a - 2.2 / m, 1, nx - 1);
    const L = linie(V, nx, ny, nz, i0, i1, boden, 0.55 / m, nv), H = new Float32Array(nv * nz);      // H = Abstand von der Linie in Zellen
    for (let v = 0; v < nv; v++) for (let k = 0; k < nz; k++) {                                       // von außen nach innen bis zum ersten Wasser
      const [px, py, dx, dy] = L[v]; let d = -INNEN / m, last = 0; const step = 0.5;
      for (let e = AUS / m; e >= -INNEN / m; e -= step) { const f = at(V, px + dx * e - 0.5, py + dy * e - 0.5, k); if (f > 128) { d = e + step * (e >= AUS / m ? 0 : (f - 128) / (f - last || 1)); break; } last = f; }
      if (d <= -INNEN / m + 0.01) stats.leer++; H[v * nz + k] = d;
    }
    const dv = Math.hypot(L[nv >> 1][0] - L[(nv >> 1) - 1][0], L[nv >> 1][1] - L[(nv >> 1) - 1][1]) || 1; glatt(H, nv, nz, dv); const berg = new Float32Array(nv * nz);      // 1 oben am Schaumberg, 0 im flachen Schaum davor
    // Punkte, Richtung aus den Nachbarn
    const P = (v, k) => { const l = L[clamp(v, 0, nv - 1)], d = H[clamp(v, 0, nv - 1) * nz + wrap(k)]; return [l[0] + l[2] * d - 0.5, l[1] + l[3] * d - 0.5, k]; };
    for (let v = 0; v < nv; v++) {
      const [px, py, dx, dy] = L[v], o = (q * nv + v) * 4; C[o] = xg(px - 0.5); C[o + 1] = yg(py - 0.5); C[o + 2] = Math.atan2(dy, dx); C[o + 3] = v ? C[o - 1] + Math.hypot(C[o] - C[o - 4], C[o + 1] - C[o - 3]) : 0;
      const rand = smooth(0, 6, v) * smooth(0, 9, nv - 1 - v) * smooth(nx - 3, nx - 12, px);             // am Ende des Rechengebiets ausblenden
      for (let k = 0; k < nz; k++) {
        const [X, Y] = P(v, k), A = P(v + 1, k), B = P(v - 1, k), E = P(v, k + 1), F = P(v, k - 1), a1 = [A[0] - B[0], A[1] - B[1], 0], b1 = [E[0] - F[0], E[1] - F[1], 2];
        let g = [a1[1] * b1[2], -a1[0] * b1[2], a1[0] * b1[1] - a1[1] * b1[0]]; if (g[0] * dx + g[1] * dy < 0) g = g.map((c) => -c); const l = Math.hypot(...g) || 1; g = g.map((c) => c / l);
        let sch = 0; for (const e of [0.2, 1, 2]) sch = Math.max(sch, at(foam, X - g[0] * e, Y - g[1] * e, k - g[2] * e));
        // Himmel: wie viele Richtungen sind frei
        let frei = 0, sum = 0; for (const [hx, hy, hz] of KUGEL) { const c = hx * g[0] + hy * g[1] + hz * g[2]; if (c < 0.05) continue; let hit = 1; for (let e = 1.8; e < 13; e *= 1.45) { const f = at(V, X + hx * e, Y + hy * e, k + hz * e); if (f > 128) { hit = 0.7 * Math.min(1, e / 13); break; } } const gw = c * (0.45 + 0.55 * Math.max(0, hy)); sum += gw; frei += gw * hit; }
        // Sonne: durch wie viel Wasser muss sie bis hierher
        let dick = 0; for (let e = 1.6; e < 60; e += 1.2) { const Yy = Y + SONNE[1] * e; if (Yy > ny) break; dick += Math.max(0, at(V, X + SONNE[0] * e, Yy, k + SONNE[2] * e) - 60) / 195 * 1.2 * m; }
        // Vor dem Einschlag gibt es kein Spritzwasser, danach steigt es erst auf. Sonst klebt Schaum an der fallenden Lippe. „weich“ schäumt von oben herunter, da gilt das nicht
        const hoch = (Y - boden + 0.5) * m, p = ((q * nz + k) * nv + v) * 4, steigt = W.typ === 'weich' ? 1 : smooth(0.9 + 5 * t, 0.3 + 5 * t, hoch), deck = rand * steigt * clamp(Math.max((sch / 255) * 1.4, X > (a + b) / 2 ? 0.75 * smooth(0.25, 0.7, hoch) * smooth(0.2, 0.55, t) : 0));
        D[p] = clamp((H[v * nz + k] * m + INNEN) / (AUS + INNEN)) * 255; D[p + 1] = sch; D[p + 2] = 255 * Math.exp(-dick * 0.9); D[p + 3] = 255 * (frei / (sum || 1));
        Q[p] = 127.5 + 127 * g[0]; Q[p + 1] = 127.5 + 127 * g[1]; Q[p + 2] = 127.5 + 127 * g[2]; Q[p + 3] = 255 * deck;
        stats.max = Math.max(stats.max, hoch); berg[k * nv + v] = smooth(0.35, 0.9, hoch);
      }
    }
    // Löcher in der Deckung, die ringsum Schaum haben, schließen: Dort ist das Wasser nur kurz klar, durchsehen kann man nicht. Kleine klare Flecken werden trüb. Der flache Schaum vorn behält seine Lücken
    const o = q * nv * nz * 4; schliessen(Q, o + 3, nv, nz, dv, 0.8 / m, 1, berg); schliessen(D, o + 1, nv, nz, dv, 0.8 / m, 0.75, berg);
  }
  return { nv, nz, nt, ng: NG, breite: nz * m, m, perT, t0: tt[0], dt: (tt.at(-1) - tt[0]) / (nt - 1), typ: W.typ, kamm: kamm * h0, C, G, D, N: Q, stats, tempo, x0 };
}

const KUGEL = Array.from({ length: 26 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 26, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)]; }).filter((d) => d[1] > -0.5);

// Wie schnell läuft die Welle und wo schlägt die Lippe ein (in h0)
function bezug(kopf, feld) {
  const w = kopf.welle, [nt, nx, ny] = feld.f2.form; let sx = 0, st = 0, xx = 0, xt = 0, c = 0, tip = 0, kamm = 0;
  for (let k = 0; k < nt; k++) {
    const t = feld.t2[k] - w.einschlag; if (t < -1.5 || t > 0.6) continue;
    let bx = 0, by = 0; for (let i = 0; i < nx; i++) for (let j = ny - 1; j > by; j--) if (feld.f2[(k * nx + i) * ny + j] > 128) { by = j; bx = i; break; }
    if (t < -0.8) kamm = Math.max(kamm, (by + 1) / w.n - 1);                            // Höhe des Kamms über Ruhewasser, bevor die Lippe fällt
    const x = bx / w.n; sx += x; st += t; xx += t * t; xt += x * t; c++;
    if (t <= 0.001) { const j = Math.round(1.1 * w.n); for (let i = nx - 1; i > 0; i--) if (feld.f2[(k * nx + i) * ny + j] > 128) { tip = i / w.n; break; } }
  }
  return { tempo: (c * xt - sx * st) / (c * xx - st * st), x0: tip, kamm };
}

// Hinteres und vorderes Ende des Schaums je Bild, im Bezug der Welle (h0). Zeitlich geglättet, sonst springt die Linie bei jedem Fetzen, der vorauseilt
function schaumbereich({ weisswasser: w, welle: W }, feld, tempo, x0) {
  const [nt, nx, ny, nz] = feld.f3.form, n = w.n, A = [], B = [], N = nx * ny * nz;
  for (let q = 0; q < nt; q++) {
    const z = new Float64Array(nx); let sum = 0; for (let i = 0; i < nx; i++) { let c = 0; for (let o = q * N + i * ny * nz, e = o + ny * nz; o < e; o++) if (feld.foam3[o] > 70 && feld.f3[o] > 128) c++; z[i] = c; sum += c; }
    const t = feld.t3[q] - W.einschlag, ort = (i) => (i + 0.5) / n + (feld.x3?.[q] ?? w.x0) - x0 - tempo * t; if (sum < 0.002 * n ** 3 * (nz / n)) { A.push(0); B.push(0); continue; }
    let c = 0, a = 0, b = nx - 1; while ((c += z[a]) < sum * 0.004) a++; c = 0; while ((c += z[b]) < sum * 0.004) b--; A.push(ort(a)); B.push(ort(b));
  }
  const ruhig = (X, f) => { let Y = X.map((_, i) => { let v = X[i]; for (let k = -5; k <= 5; k++) v = f(v, X[clamp(i + k, 0, nt - 1)]); return v; }); for (let p = 0; p < 14; p++) Y = Y.map((v, i) => 0.25 * Y[Math.max(0, i - 1)] + 0.5 * v + 0.25 * Y[Math.min(nt - 1, i + 1)]); return Y; };
  // Das Rechengebiet rückt ruckweise nach. Reicht der Schaum hinten bis an seinen Rand, folgt die Linie einer ruhigen Grenze davor, sonst springt sie bei jedem Ruck um 2,6 m
  const rand = ruhig(A.map((_, q) => 2.5 / n + (feld.x3?.[q] ?? w.x0) - x0 - tempo * (feld.t3[q] - W.einschlag) + 2.2 / 5.3), Math.max);
  return [ruhig(A, Math.min).map((v, q) => Math.max(v, rand[q])), ruhig(B, Math.max)];
}

// Zusammenhängendes Wasser behalten, einzelne Tropfen entfernen (die fliegen als Gischt)
function haupt(V, nx, ny, nz) {
  const m = new Uint8Array(V.length), st = new Int32Array(V.length); let c = 0;
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) for (let j = 3; j < 14; j++) { const o = (i * ny + j) * nz + k; if (V[o] > 128 && !m[o]) { m[o] = 1; st[c++] = o; } }
  while (c) {
    const o = st[--c], k = o % nz, r = (o - k) / nz, j = r % ny, i = (r - j) / ny, go = (p) => { if (V[p] > 128 && !m[p]) { m[p] = 1; st[c++] = p; } };
    if (i) go(o - ny * nz); if (i < nx - 1) go(o + ny * nz); if (j) go(o - nz); if (j < ny - 1) go(o + nz); go(o - k + (k + 1) % nz); go(o - k + (k + nz - 1) % nz);
  }
  const out = new Uint8Array(V.length); for (let o = 0; o < V.length; o++) out[o] = V[o] > 128 && !m[o] ? 60 : V[o]; return out;
}
// Keine Zacken: Von Punkt zu Punkt darf die Fläche nur begrenzt steigen, Löcher werden vom Rand her gefüllt, danach leicht weich
function glatt(H, nv, nz, dv) {
  const N = [[1, 0, dv], [-1, 0, dv], [0, 1, 1], [0, -1, 1], [1, 1, Math.hypot(dv, 1)], [1, -1, Math.hypot(dv, 1)], [-1, 1, Math.hypot(dv, 1)], [-1, -1, Math.hypot(dv, 1)]], T = new Float32Array(H.length);
  const lauf = (fn) => { T.set(H); for (let v = 0; v < nv; v++) for (let k = 0; k < nz; k++) { let x = T[v * nz + k]; for (const [a, b, d] of N) { const u = v + a; if (u < 0 || u >= nv) continue; x = fn(x, T[u * nz + ((k + b + nz) % nz)], d); } H[v * nz + k] = x; } };
  for (let i = 0; i < 9; i++) lauf((x, y, d) => Math.max(x, y - 2.2 * d));
  for (let i = 0; i < 9; i++) lauf((x, y, d) => Math.min(x, y + 1.3 * d));
  for (let i = 0; i < 1; i++) { T.set(H); for (let v = 0; v < nv; v++) for (let k = 0; k < nz; k++) { const g = (a, b) => T[clamp(v + a, 0, nv - 1) * nz + ((k + b + nz) % nz)]; H[v * nz + k] = 0.36 * g(0, 0) + 0.12 * (g(1, 0) + g(-1, 0) + g(0, 1) + g(0, -1)) + 0.04 * (g(1, 1) + g(1, -1) + g(-1, 1) + g(-1, -1)); } }
}

// Füllt Lücken bis zum doppelten Radius R (Zellen), ohne den äußeren Rand zu verschieben: erst das Größte, dann das Kleinste der Umgebung. dv = Abstand in v
function schliessen(F, o, nv, nz, dv, R, k, wo) {
  const a = Math.floor(R / dv), halb = Array.from({ length: 2 * a + 1 }, (_, i) => Math.floor(Math.sqrt(R * R - ((i - a) * dv) ** 2)));      // Breite der Umgebung in z je Abstand in v
  const lauf = (X, f) => {                                                             // Größtes über 1, 2, 4, 8 Zellen in z vorab, dann reichen zwei Blicke je Zeile
    const M = [X]; for (let w = 1; 2 * w <= 2 * halb[a] + 1; w *= 2) { const V = M.at(-1), Y = new Float32Array(X.length); for (let z = 0; z < nz; z++) for (let v = 0; v < nv; v++) Y[z * nv + v] = f(V[z * nv + v], V[((z + w) % nz) * nv + v]); M.push(Y); }
    const blick = halb.map((h) => { const e = Math.floor(Math.log2(2 * h + 1)); return [M[e], -h, h + 1 - 2 ** e]; }), Y = new Float32Array(X.length);
    for (let z = 0; z < nz; z++) { const zz = blick.map(([V, p, q]) => [V, ((z + p + nz) % nz) * nv, ((z + q + nz) % nz) * nv]); for (let v = 0; v < nv; v++) { let w = X[z * nv + v]; for (let i = Math.max(0, a - v); i <= Math.min(2 * a, nv - 1 - v + a); i++) { const [V, p, q] = zz[i], u = v + i - a; w = f(w, f(V[p + u], V[q + u])); } Y[z * nv + v] = w; } }
    return Y; };
  let X = new Float32Array(nv * nz); for (let i = 0; i < X.length; i++) X[i] = F[o + i * 4]; X = lauf(lauf(X, Math.max), Math.min); for (let i = 0; i < X.length; i++) F[o + i * 4] += Math.max(0, X[i] * k - F[o + i * 4]) * wo[i];
}

// Ruhige Linie über das Weißwasser: gemitteltes Wasser, Höhlen kleiner als R geschlossen, geglättet, gleichmäßig unterteilt
function linie(V, nx, ny, nz, i0, i1, boden, R, nv) {
  const M = new Float32Array(nx * ny); for (let o = 0; o < nx * ny; o++) { let s = 0; for (let k = 0; k < nz; k++) if (V[o * nz + k] > 128) s++; M[o] = s / nz; }
  const r = Math.ceil(R), ring = []; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (i * i + j * j <= R * R) ring.push([i, j]);
  const voll = (i, j) => j < 0 || (i >= 0 && i < nx && j < ny && M[i * ny + j] > 0.4), dick = new Uint8Array(nx * ny), zu = new Float32Array(nx * ny);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) dick[i * ny + j] = ring.some(([a, b]) => voll(i + a, j + b)) ? 1 : 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) zu[i * ny + j] = ring.every(([a, b]) => { const x = clamp(i + a, 0, nx - 1), y = j + b; return y < 0 || (y < ny && dick[x * ny + y]); }) ? 1 : 0;
  // Strahlen von einem Pfad unter Wasser: von vorn nach oben nach hinten. Mittelpunkt wandert, so bleibt die Linie ohne Schleifen
  const pts = [], K = 240, mid = boden - 1;
  for (let c = 0; c <= K; c++) {
    const i = lerp(i0, i1, c / K), o = Math.round(i) * ny; let j = ny - 1; while (j > 0 && !zu[o + j]) j--;
    pts.push([i, Math.max(j + 0.5, mid)]);
  }
  // Höhenlinie glätten, steile Stellen behalten durch gleichmäßige Unterteilung
  let P = pts; for (let p = 0; p < 26; p++) P = P.map((a, i) => (i && i < P.length - 1 ? [a[0], 0.25 * P[i - 1][1] + 0.5 * a[1] + 0.25 * P[i + 1][1]] : a));
  const arc = [0]; for (let i = 1; i < P.length; i++) arc.push(arc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const out = []; let e = 0;
  for (let v = 0; v < nv; v++) { const g = (v / (nv - 1)) * arc.at(-1); while (e < P.length - 2 && arc[e + 1] < g) e++; const u = (g - arc[e]) / (arc[e + 1] - arc[e] || 1); out.push([lerp(P[e][0], P[e + 1][0], u), lerp(P[e][1], P[e + 1][1], u), 0, 0]); }
  for (let v = 0; v < nv; v++) { const a = out[Math.max(0, v - 2)], b = out[Math.min(nv - 1, v + 2)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; out[v][2] = ty / l; out[v][3] = -tx / l; }
  for (let p = 0; p < 6; p++) { const c = out.map((a) => [a[2], a[3]]); for (let v = 1; v < nv - 1; v++) { const x = c[v - 1][0] + 2 * c[v][0] + c[v + 1][0], y = c[v - 1][1] + 2 * c[v][1] + c[v + 1][1], l = Math.hypot(x, y) || 1; out[v][2] = x / l; out[v][3] = y / l; } }
  return out;
}

// Mehrere Aufnahmen in eine Datei: in der Zeit hintereinander gestapelt. Unterschiedlich viele Zeilen in z werden angeglichen
export function packen(rs) {
  const { nv, ng } = rs[0], nz = Math.max(...rs.map((r) => r.nz)); let ab = 0; const aufnahmen = [], teile = { C: [], G: [], D: [], N: [] };
  for (const r of rs) {
    const { nv: _, nz: alt, ng: __, C, G, D, N, stats, ...rest } = r; aufnahmen.push({ ...rest, ab }); ab += r.nt; teile.C.push(C); teile.G.push(G);
    for (const [f, F] of [['D', D], ['N', N]]) {
      if (alt === nz) { teile[f].push(F); continue; }
      const X = new Uint8Array(r.nt * nz * nv * 4), z = nv * 4; for (let q = 0; q < r.nt; q++) for (let k = 0; k < nz; k++) { const g = (k * alt) / nz, i = Math.floor(g), u = g - i, a = (q * alt + i) * z, b = (q * alt + ((i + 1) % alt)) * z, o = (q * nz + k) * z; for (let c = 0; c < z; c++) X[o + c] = F[a + c] * (1 - u) + F[b + c] * u; }
      teile[f].push(X);
    }
  }
  const h = Buffer.from(JSON.stringify({ nv, nz, nt: ab, ng, AUS, INNEN, aufnahmen })), l = Buffer.alloc(4), pad = Buffer.alloc((4 - (h.length % 4)) % 4, 32); l.writeUInt32LE(h.length + pad.length);
  const roh = (f) => Buffer.concat(teile[f].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))); return gzipSync(Buffer.concat([l, h, pad, roh('C'), roh('G'), packeFelder(roh('D'), roh('N'), nv, nz, ab)]), { level: 9 });
}

// Die Zeitpunkte sind unabhängig voneinander und laufen auf mehreren Kernen. Alle lesen dieselben Daten aus gemeinsamem Speicher
async function verteilt(datei) {
  const { kopf, feld } = lesen(datei), nt = feld.f3.form[0], teile = Math.min(nt, Math.max(1, Math.min(8, availableParallelism() - 4))), g = (i) => Math.round((i * nt) / teile), gemeinsam = {}; let ganz = null;
  for (const f of ['f2', 't2', 'f3', 'foam3', 'tropfen', 't3', 'x3']) { const a = feld[f]; if (!a) continue; const b = new a.constructor(new SharedArrayBuffer(a.byteLength)); b.set(a); gemeinsam[f] = { a: b, form: a.form }; }
  await Promise.all(Array.from({ length: teile }, (_, i) => new Promise((ok, nein) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { kopf, gemeinsam, von: g(i), bis: g(i + 1) } }); w.on('error', nein);
    w.on('message', (r) => { if (!ganz) ganz = r; else { const z = r.nv * 4; ganz.C.set(r.C.subarray(g(i) * z, g(i + 1) * z), g(i) * z); ganz.G.set(r.G.subarray(g(i) * r.ng * 6, g(i + 1) * r.ng * 6), g(i) * r.ng * 6); for (const f of ['D', 'N']) ganz[f].set(r[f].subarray(g(i) * z * r.nz, g(i + 1) * z * r.nz), g(i) * z * r.nz); ganz.stats.leer += r.stats.leer; ganz.stats.max = Math.max(ganz.stats.max, r.stats.max); } ok(); });
  })));
  return ganz;
}

// Umgerechnete Aufnahmen bleiben liegen, bis sich die Quelldatei oder dieses Programm ändert
async function aufnahme(datei) {
  const ich = fileURLToPath(import.meta.url), ort = fileURLToPath(new URL('../node_modules/.cache/weisswasser/', import.meta.url)), z = `${ort}${basename(datei, '.szurf')}-${Math.round(statSync(datei).mtimeMs)}-${statSync(datei).size}-${Math.round(statSync(ich).mtimeMs)}.v8`, t0 = Date.now();
  const alt = existsSync(z), r = alt ? deserialize(readFileSync(z)) : await verteilt(datei); if (!alt) { mkdirSync(ort, { recursive: true }); writeFileSync(z, serialize(r)); }
  console.log(`${r.typ.padEnd(6)} ${r.nv} x ${r.nz} x ${r.nt}, ${r.breite.toFixed(1)} m breit, ${(r.t0 * r.perT).toFixed(1)}..${((r.t0 + r.dt * (r.nt - 1)) * r.perT).toFixed(1)} m hinter dem Einschlag, Kamm ${r.kamm.toFixed(2)} m, Schaum bis ${r.stats.max.toFixed(1)} m, ${r.stats.leer} leere Strahlen, ${alt ? 'lag schon vor' : ((Date.now() - t0) / 1000).toFixed(0) + ' s'}`);
  return r;
}

if (!isMainThread) { const { kopf, gemeinsam, ...teil } = workerData; parentPort.postMessage(weisswasser({ kopf, feld: Object.fromEntries(Object.entries(gemeinsam).map(([f, { a, form }]) => [f, Object.assign(a, { form })])) }, teil)); }
else if (process.argv[1]?.endsWith('weisswasser.mjs')) {
  const arg = process.argv.slice(2), ziel = arg.at(-1)?.endsWith('.bin') ? arg.pop() : new URL('../public/weisswasser.bin', import.meta.url), rs = []; if (!arg.length) arg.push('szurf_test.szurf');
  for (const d of arg) { const r = await aufnahme(d); if (rs.some((x) => x.typ === r.typ)) console.log(`  ${r.typ} gibt es schon, ${d} wird nicht verwendet`); else rs.push(r); }
  const b = packen(rs); writeFileSync(ziel, b); console.log(`${rs.length} Aufnahme${rs.length > 1 ? 'n' : ''}, ${(b.length / 1e6).toFixed(1)} MB`);
}
