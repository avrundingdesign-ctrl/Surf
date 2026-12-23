// Macht aus der Colab-Datei die Wellenform fürs Spiel: node colab/einlesen.mjs szurf_test.szurf
// Ergebnis: public/welle_colab.bin, im Spiel mit ?welle=colab
// node colab/einlesen.mjs --riff [pipeline] liest alle Formen des Spots aus daten/formen oder daten/pipeline/formen (colab/riffwellen.py) und schreibt public/<spot>-formen.bin
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { TYPES, TYPE, WAVE, clamp, lerp, smooth, buildProfile } from '../src/profile.js';

export function lesen(datei) {
  const b = gunzipSync(readFileSync(datei));
  if (b.toString('latin1', 0, 8) !== 'SZURF001') throw new Error('Das ist keine Szurf-Datei');
  const n = b.readUInt32LE(8), kopf = JSON.parse(b.toString('utf8', 16, 16 + n)), feld = {}, T = { uint8: Uint8Array, int8: Int8Array, int16: Int16Array, float32: Float32Array };
  for (const f of kopf.felder) { const len = f.form.reduce((a, c) => a * c, 1), t = T[f.typ], ab = 16 + n + f.ab; feld[f.name] = Object.assign(new t(b.buffer.slice(b.byteOffset + ab, b.byteOffset + ab + len * t.BYTES_PER_ELEMENT)), { form: f.form }); }
  return { kopf, feld };
}

// Verfolgt die Wasseroberfläche vom Strand bis hinter die Welle. f[x][y], Oberfläche bei 128.
function umriss(f, o, nx, ny, start = null) {
  const at = (i, j) => (i < 0 || j < 0 || i >= nx ? 255 : j >= ny ? 0 : f[o + i * ny + j]) - 128;
  let i = nx - 4, j = ny - 2; if (start) [i, j] = start; else while (j > 0 && at(i, j) <= 0) j--;
  // Kante zwischen (i,j) nass und (i,j+1) trocken. Zelle links davon betreten, Wasser liegt links in Laufrichtung.
  const pts = [], cut = (a, b, c, d) => { const p = at(a, b), q = at(c, d), t = p / (p - q); return [a + (c - a) * t, b + (d - b) * t]; };
  let W = [i, j], D = [i, j + 1];
  for (let n = 0; n < 40000; n++) {
    if (start && n > 3 && W[0] === i && W[1] === j && D[1] === j + 1 && D[0] === i) break;
    pts.push(cut(W[0], W[1], D[0], D[1])); if (W[0] < 3) break;
    const dx = D[0] - W[0], dy = D[1] - W[1], sx = -dy, sy = dx;            // Laufrichtung: bei Wasser unten, Luft oben geht es nach links
    const w2 = [W[0] + sx, W[1] + sy], d2 = [D[0] + sx, D[1] + sy], wn = at(...w2) > 0, dn = at(...d2) > 0;
    if (wn && !dn) { W = w2; D = d2; } else if (!wn) D = w2; else W = d2;
  }
  return pts;
}

// Nach dem Einschlag: Luft in der Tube suchen und ihren Rand von vorn unten über die Wand bis zur Lippenspitze verfolgen
function tube(f, o, nx, ny, nah) {
  const mark = new Uint8Array(nx * ny), flut = (list, m) => { let size = 0, sx = 0, lo = null; while (list.length) { const q = list.pop(), i = Math.floor(q / ny), j = q % ny; size++; sx += i; if (!lo || i > lo[0] || (i === lo[0] && j < lo[1])) lo = [i, j]; for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (a >= 0 && b >= 0 && a < nx && b < ny && !mark[a * ny + b] && f[o + a * ny + b] <= 128) { mark[a * ny + b] = m; list.push(a * ny + b); } } return { size, x: sx / size, lo }; };
  mark[ny - 1] = 1; const top = []; for (let i = 0; i < nx; i++) { mark[i * ny + ny - 1] = 1; top.push(i * ny + ny - 1); } flut(top, 1);
  let best = null; const boden = Math.round(ny * 0.33);
  for (let i = 0; i < nx; i++) for (let j = boden; j < ny; j++) if (!mark[i * ny + j] && f[o + i * ny + j] <= 128) { mark[i * ny + j] = 2; const c = flut([i * ny + j], 2); if (Math.abs(c.x - nah) < nx * 0.05 && (!best || c.size > best.size)) best = c; }
  if (!best) return null; let [i, j] = best.lo; i -= 1; while (f[o + i * ny + j] > 128) j++; while (f[o + i * ny + j - 1] <= 128) j--;
  return { ...best, rand: umriss(f, o, nx, ny, [i, j - 1]) };
}

// echt: in der wirklichen Größe am Riff statt auf die Wandhöhe des Sektionstyps gebracht
export function wellenform({ kopf, feld }, echt = false) {
  const w = kopf.welle, [nt, nx, ny] = feld.f2.form, n = w.n, id = w.typ;
  if (!w.einschlag) throw new Error('In dieser Datei ist die Lippe nicht eingeschlagen');
  // Umrisse holen, in h0, y = 0 ist Ruhewasser
  const fr = []; let H = 0, tx = null, ts = 0, leer = 0;
  for (let k = 0; k < nt; k++) {
    const t = feld.t2[k] - w.einschlag; if (t < -7.5 || t > 1.5) continue;
    const p = umriss(feld.f2, k * nx * ny, nx, ny).map(([x, y]) => [(x + 0.5) / n, (y + 0.5) / n - 1]); let c = 0; p.forEach((q, i) => { if (q[1] > p[c][1]) c = i; });
    let q = p, loop = null;
    if (t > -0.001) {                                                                      // Tube und Außenseite der Lippe zu einer Linie verbinden, der Spritzer davor entfällt
      if (tx === null) { tx = 0; p.forEach((a) => { if (a[1] > 0.12) tx = Math.max(tx, a[0]); }); tx = (tx - 0.2) * n; }
      const h = tube(feld.f2, k * nx * ny, nx, ny, tx); if (!h || h.size < 0.35 * ts || h.size < 0.006 * n * n) { if (echt && ++leer < 5) continue; break; } leer = 0; ts = Math.max(ts, h.size); tx = h.x + 0.05 * n;
      const r0 = h.rand[0], r1 = h.rand.at(-1); if (Math.hypot(r0[0] - r1[0], r0[1] - r1[1]) > 3) continue;       // Rand nicht geschlossen: Bild auslassen
      loop = h.rand.map(([x, y]) => [(x + 0.5) / n, (y + 0.5) / n - 1]); const e = loop.at(-1); c = 0;
      p.forEach((a, i) => { if (a[0] < e[0] + 0.05 && a[1] > p[c][1]) c = i; }); let i = c; while (i > 0 && p[i][0] < e[0] + 0.06 && p[i][1] > e[1]) i--;
      q = [...Array.from({ length: 60 }, (_, m) => [loop[0][0] + (60 - m) * 0.08, 0]), ...loop, ...p.slice(i + 1)]; loop = 60 + loop.length - 1;
    }
    fr.push({ t, tx: tx / n, p: q, xc: p[c][0], top: p[c][1], loop }); if (t < 0 && t > -1.5) H = Math.max(H, p[c][1]);
  }
  const T = echt ? { ...TYPES[TYPE[id]], H: H * kopf.h0 } : TYPES[TYPE[id]], P = buildProfile({ typen: [T] }), { nu, ns, sMin, ds } = P;
  const h0 = T.H / H, sek = Math.sqrt(h0 / WAVE.g), perT = sek * WAVE.peel;                 // Meter und Sekunden je Einheit
  // Bezugspunkt fährt gleichmäßig mit dem Kamm mit
  const fit = fr.filter((f) => f.t < -0.9 && f.t > -4), m = fit.length, mt = fit.reduce((a, f) => a + f.t, 0) / m, mx = fit.reduce((a, f) => a + f.xc, 0) / m, tempo = fit.reduce((a, f) => a + (f.t - mt) * (f.xc - mx), 0) / fit.reduce((a, f) => a + (f.t - mt) ** 2, 0);
  // Nach dem Einschlag wird die Welle langsamer: dann der Tube folgen
  const nach = fr.filter((f) => f.t > 0), n2 = nach.length || 1, at2 = nach.reduce((a, f) => a + f.t, 0) / n2, ax2 = nach.reduce((a, f) => a + f.tx, 0) / n2, tempo2 = nach.length > 4 ? nach.reduce((a, f) => a + (f.t - at2) * (f.tx - ax2), 0) / nach.reduce((a, f) => a + (f.t - at2) ** 2, 0) : tempo;
  const ref = (f) => (f.t > 0 ? mx - tempo * mt + tempo2 * f.t : f.t > -0.9 ? mx + tempo * (f.t - mt) : lerp(f.xc, mx + tempo * (f.t - mt), smooth(-5, -1.5, f.t)));
  const rows = [], { uTrough, uCrest, uTip, uBack } = P, shift = 0.45 * (T.H / 3);
  for (const f of fr) {
    const s = f.t * perT, x0 = ref(f), p = f.p.map(([x, y]) => [(x - x0) * h0 + shift, y * h0]); let c = f.loop ?? 0; p.forEach((q, i) => { if (q[1] > p[c][1] && i > (f.loop ?? 0)) c = i; });
    const arc = [0]; for (let i = 1; i < p.length; i++) arc.push(arc[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    // Überhang: das größte Stück, auf dem die Oberfläche wieder nach vorn läuft
    let inn = c, tip = c, rise = 0; for (let i = 0, lo = 0; i <= c; i++) { if (p[i][0] < p[lo][0]) lo = i; if (p[i][1] > 0.05 * T.H && p[i][0] - p[lo][0] > rise) { rise = p[i][0] - p[lo][0]; inn = lo; tip = i; } }
    if (f.loop) tip = f.loop;
    let roof = inn; for (let i = inn; i < tip; i++) if (p[i][1] > p[roof][1]) roof = i;
    const v = smooth(0.15, 0.9, rise);
    rows.push({ s, p, arc, crest: lerp(arc[c] - 0.5, arc[roof], v), tip: lerp(arc[c] - 0.22, arc[tip], v), back: arc[c] + 0.25 });
  }
  const M = rows.length, out = new Float32Array(M * nu * 2), hand = (s) => { const j = clamp((s - sMin) / ds, 0, ns - 1.001), a = Math.floor(j), t = j - a, x = new Float64Array(nu), y = new Float64Array(nu); for (let i = 0; i < nu; i++) for (let d = 0; d < 2; d++) (d ? y : x)[i] = lerp(P.A[(a * nu + i) * 4 + d], P.A[((a + 1) * nu + i) * 4 + d], t); return [x, y]; };
  rows.forEach((r, k) => {
    const [hx, hy] = hand(r.s), ha = [0]; for (let i = 1; i < nu; i++) ha.push(ha[i - 1] + Math.hypot(hx[i] - hx[i - 1], hy[i] - hy[i - 1]));
    const seg = (i, a, b, A, B) => lerp(A, B, (ha[i] - ha[a]) / (ha[b] - ha[a])); let q = 0; const end = r.arc.length - 1;
    for (let i = 0; i < nu; i++) {
      const g = i <= uCrest ? r.crest - (ha[uCrest] - ha[i]) : i <= uTip ? seg(i, uCrest, uTip, r.crest, r.tip) : i <= uBack ? seg(i, uTip, uBack, r.tip, r.back) : r.back + ha[i] - ha[uBack];
      let x, y;
      if (g <= 0) { x = r.p[0][0] - g; y = 0; } else if (g >= r.arc[end]) { x = r.p[end][0] - (g - r.arc[end]); y = r.p[end][1]; }
      else { while (q < end - 1 && r.arc[q + 1] < g) q++; while (q > 0 && r.arc[q] > g) q--; const t = (g - r.arc[q]) / (r.arc[q + 1] - r.arc[q] || 1); x = lerp(r.p[q][0], r.p[q + 1][0], t); y = lerp(r.p[q][1], r.p[q + 1][1], t); }
      y *= smooth(24, 14, Math.max(x, 0)) * smooth(-34, -6, Math.min(x, 0));                 // weit weg läuft alles auf Ruhewasser aus
      out[(k * nu + i) * 2] = x; out[(k * nu + i) * 2 + 1] = y;
    }
  });
  // Rauschen der Teilchen glätten: entlang der Oberfläche und über die Zeit
  const tmp = new Float32Array(out.length), pass = (step, n0, n1, stride1, stride0) => { tmp.set(out); for (let a = 0; a < n0; a++) for (let b = step; b < n1 - step; b++) for (let d = 0; d < 2; d++) { const o = (a * stride0 + b * stride1) * 2 + d; out[o] = 0.25 * tmp[o - step * stride1 * 2] + 0.5 * tmp[o] + 0.25 * tmp[o + step * stride1 * 2]; } };
  for (let q = 0; q < 5; q++) { pass(1, M, nu, 1, nu); pass(1, nu, M, nu, 1); }
  for (let q = 0; q < 3; q++) pass(2, nu, M, nu, 1);
  return { typ: id, h0, tempo: tempo * h0 / sek, s: rows.map((r) => r.s), nu, daten: out, reihen: rows, H: T.H, uTip: P.uTip };
}

// Alle Formen eines Riffs in eine Datei: Kopf als JSON, dahinter je Form [Schnitt][nu][x, y] in Schritten von 2 mm
export function riffDatei(ordner) {
  const kopf = [], teile = [], SCHRITT = 0.4;
  for (const f of readdirSync(ordner).filter((f) => f.endsWith('.szurf')).sort()) {
    const d = lesen(ordner + '/' + f), w = wellenform(d, true), s = []; for (let q = Math.ceil(w.s[0] / SCHRITT) * SCHRITT; q <= w.s.at(-1); q += SCHRITT) s.push(+q.toFixed(3));
    const a = new Int16Array(s.length * w.nu * 2); let j = 0, wurf = 0, h = Infinity;
    s.forEach((q, k) => { while (j < w.s.length - 2 && w.s[j + 1] < q) j++; const t = clamp((q - w.s[j]) / (w.s[j + 1] - w.s[j])); for (let i = 0; i < w.nu * 2; i++) a[k * w.nu * 2 + i] = clamp(lerp(w.daten[j * w.nu * 2 + i], w.daten[(j + 1) * w.nu * 2 + i], t) * 500, -32767, 32767); if (Math.abs(q) < h) { h = Math.abs(q); wurf = a[(k * w.nu + w.uTip) * 2] / 500; } });
    kopf.push({ name: f.slice(0, -6), ort: d.kopf.ort, H: +w.H.toFixed(3), h0: d.kopf.h0, tempo: +w.tempo.toFixed(2), gemessen: d.kopf.herkunft[0], geschaetzt: d.kopf.herkunft[2], wurf: +wurf.toFixed(2), s }); teile.push(Buffer.from(a.buffer));
  }
  const h = Buffer.from(JSON.stringify({ nu: 384, formen: kopf })), pad = Buffer.alloc((4 - (h.length % 4)) % 4, 32), l = Buffer.alloc(4); l.writeUInt32LE(h.length + pad.length); return { kopf, datei: Buffer.concat([l, h, pad, ...teile]) };
}

if (process.argv[1]?.endsWith('einlesen.mjs') && process.argv[2] === '--riff') {
  const r = riffDatei(new URL(process.argv[3] ? `../daten/${process.argv[3]}/formen` : '../daten/formen', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')); for (const f of r.kopf) console.log(`${f.name}: ${f.H.toFixed(1)} m hoch, Lippe trifft ${f.wurf.toFixed(1)} m vor dem Kamm auf, Tempo ${f.tempo} m/s, s ${f.s[0]} bis ${f.s.at(-1)}, Boden ${Math.round(f.gemessen * 100)} % gemessen`);
  writeFileSync(new URL(`../public/${process.argv[3] ?? 'saint-leu'}-formen.bin`, import.meta.url), r.datei); console.log(Math.round(r.datei.length / 1000), 'kB');
} else if (process.argv[1]?.endsWith('einlesen.mjs')) {
  const d = lesen(process.argv[2] ?? 'szurf_test.szurf'), k = d.kopf, w = wellenform(d);
  console.log(`Gerechnet auf ${k.karte}: Welle ${k.welle.sekunden.toFixed(0)} s (Feinheit ${k.welle.n}), Weißwasser ${k.weisswasser ? k.weisswasser.sekunden.toFixed(0) + ' s (Feinheit ' + k.weisswasser.n + ')' : 'fehlt'}`, k.probe ?? '');
  console.log(`${w.typ}: Wassertiefe ${w.h0.toFixed(1)} m, Tempo ${w.tempo.toFixed(1)} m/s, s von ${w.s[0].toFixed(1)} bis ${w.s.at(-1).toFixed(1)} m, ${w.s.length} Schnitte`);
  const h = Buffer.from(JSON.stringify({ typ: w.typ, nu: w.nu, s: w.s.map((x) => +x.toFixed(4)) })), pad = Buffer.alloc((4 - ((4 + h.length) % 4)) % 4, 32), l = Buffer.alloc(4); l.writeUInt32LE(h.length + pad.length);
  writeFileSync(new URL('../public/welle_colab.bin', import.meta.url), Buffer.concat([l, h, pad, Buffer.from(w.daten.buffer)]));
}
