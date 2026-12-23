// Wind: das Modell, die Fahrt bei jedem Wind, Kabbelwellen im Liegen und der Kreislauf auf beiden Spots.
//   node tests/wind.mjs                         alles nacheinander
//   node tests/wind.mjs modell|fahrt|welle|spot nur ein Teil, npm test rechnet sie gleichzeitig
import { readFileSync } from 'node:fs';
import { Wave } from '../src/wave.js';
import { TYPES, buildProfile, leseFormen } from '../src/profile.js';
import { Surfer } from '../src/surfer.js';
import { Ablauf } from '../src/ablauf.js';
import { Autopilot, PaddelPilot } from '../src/autopilot.js';
import { baueSpot, typenFuer, waehlen, PASSUNG } from '../src/spot.js';
import { RUHE, Wind, windform } from '../src/wind.js';

const teil = process.argv[2], an = (t) => !teil || teil === t, DT = 1 / 240, NICHTS = { a: false, d: false, sitz: false, tauch: false, auf: false };
let bad = 0; const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; }, median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const LAGEN = { ablandig: [35, 180], cross: [35, 90], auflandig: [35, 0] }, wind = ([kmh, grad]) => new Wind({ kmh, grad }), tabelle = (l) => { const w = wind(l); return buildProfile({ typen: TYPES.map((T) => w.formen(T)) }); };
const welle = (P, l, opt) => { const w = new Wave(P, opt); w.wind.setze({ kmh: l[0], grad: l[1] }); return w; };

if (an('modell')) {
  const r = new Wind(), T = TYPES[2]; check('Beim gewohnten Wind ändert sich nichts', r.ruhig && r.formen(T) === T && r.passen(PASSUNG) === PASSUNG && r.druck(8, -9, 0.005).every((x) => x === 0) && r.mehr.every((x) => Math.abs(x) < 1e-9) && r.H === 0 && r.riff === 1 && r.basis === 1, `${RUHE.kmh} km/h ablandig`);
  const mess = (l) => { const w = wind(l); let q = 0, m = 0, n = 0, kamm = 0, war = false; for (let t = 0; t < 900; t += 0.1) { w.step(0.1, t); const h = w.hoehe(37, -51); q += h * h; m += h; n++; const k = w.kamm(37, -51) > 0; if (k && !war) kamm++; war = k; } return { w, H: 4 * Math.sqrt(q / n - (m / n) ** 2), alle: 900 / kamm }; };
  const a = mess([40, 90]), b = mess([40, 0]), c = mess([15, 90]);
  check('Die Windsee ist so hoch wie gerechnet', [a, b].every((x) => Math.abs(x.H / x.w.H - 1) < 0.12), [a, b].map((x) => `${x.H.toFixed(2)} statt ${x.w.H.toFixed(2)} m`).join(', '));
  check('Ablandig bleibt das Meer glatt, seitlich und auflandig wird es rau', wind([40, 180]).H < 0.1 && a.w.H > 0.4 && b.w.H > a.w.H, [180, 90, 0].map((g) => wind([40, g]).H.toFixed(2)).join(' / ') + ' m');
  check('Bei viel Wind brechen die Kabbelwellen alle paar Sekunden, bei wenig nie', a.alle > 4 && a.alle < 20 && c.alle === Infinity, `alle ${a.alle.toFixed(0)} s`);
  check('Im Weißwasser und an der Lippe ist die Windsee gedämpft', windform(30, 0, -30, 12) === 1 && windform(2, 0, 10, 12) < 0.2 && windform(1, 3, -2, 0.1) === 0, 'offenes Wasser 1');
  const t = (l) => wind(l).formen(T); check('Ablandig hält die Tube offen, auflandig drückt sie zu', t([35, 180]).bore[0] > T.bore[0] && t([35, 0]).bore[0] < T.bore[0] - 2 && t([35, 0]).jetV < T.jetV, `Ende der Tube bei ${[180, 90, 0].map((g) => t([35, g]).bore[0].toFixed(1)).join(' / ')} m`);
}

if (an('fahrt')) {
  const fahrt = (l) => { const P = tabelle(l), o = []; for (let seed = 1; seed <= 7; seed++) { const w = welle(P, l, { seed }), s = new Surfer(w), p = new Autopilot(); let t = 0; for (; t < 45 && s.status === 'ride'; t += DT) { w.step(DT); s.step(DT, p.read(s, DT)); } o.push({ t, tube: s.tubeBest, ok: [...s.p, ...s.v].every(Number.isFinite) }); } return o; };
  const r = Object.fromEntries(Object.entries(LAGEN).map(([n, l]) => [n, fahrt(l)])), tube = (n) => median(r[n].map((x) => x.tube));
  for (const n in r) check(`Fahrbar bei 35 km/h ${n}`, r[n].every((x) => x.ok) && median(r[n].map((x) => x.t)) > 30, r[n].map((x) => x.t.toFixed(0)).join(' ') + ' s');
  check('Tube: ablandig am längsten, auflandig fast keine', tube('ablandig') > 2.5 && tube('auflandig') < tube('ablandig') - 1, `${tube('ablandig').toFixed(1)} / ${tube('auflandig').toFixed(1)} s`);
}

// Weit draußen gegen die Kabbelwellen: wie weit kommt man in 40 s?
function gegenan(tauchen, brett) {
  const l = [40, 90], w = welle(buildProfile(), l, { seed: 1, laenge: 260 }), s = new Surfer(w, brett), A = new Ablauf(w, s); A.start({ seed: 1, warte: 300 }); const p = A.paddler; p.setzen(-100, -60, -Math.PI / 2); const z0 = p.muster[1]; let i = 0, next = 0, halt = 0;
  for (let t = 0; t < 40; t += DT) { if (t >= next) { next += 0.42; i++; } halt = Math.max(0, halt - DT); if (tauchen && !halt && !p.sperre && p.tief === 0 && p.kabbel(0.35)) halt = 0.75; const o = { ...NICHTS }; if (halt) o.tauch = true; else if (next - t > 0.21) o[i % 2 ? 'd' : 'a'] = true; A.step(DT, () => o); }
  return { weit: z0 - A.paddler.muster[1], treffer: p.treffer };
}
function kreislauf(w, seed, dauer = 420) {
  const s = new Surfer(w), A = new Ablauf(w, s); A.start({ seed }); const pi = new PaddelPilot({ weg: 'aussen' }), au = new Autopilot(); let alt = null, luft = false, sprung = 0, wechsel = 0, x = 0, gueltig = true;
  for (let t = 0; t < dauer; t += DT) {
    const vor = A.modus; A.step(DT, () => pi.read(A.paddler, DT), () => au.read(s, DT)); const q = A.wer; if (A.modus !== vor) { au.reset(); pi.reset(); if (A.modus === 'ride' && A.wellen >= 2) break; }
    const ort = [q.p[0] + A.muster[0], q.p[1], q.p[2] + A.muster[1]]; if (alt && !luft) { const d = Math.hypot(...ort.map((c, i) => c - alt[i])); if (Math.abs(q.p[0] - x) > 20) wechsel = Math.max(wechsel, d); else sprung = Math.max(sprung, d); } alt = ort; luft = q.air; x = q.p[0]; if (![...q.p, ...q.v, ...q.h].every(Number.isFinite)) { gueltig = false; break; }
  }
  return { wellen: A.wellen, sprung, wechsel, gueltig };
}
const pruefe = (name, l) => { check(`${name}: zwei Wellen mit Rückweg bei jedem Wind`, l.every((r) => r.wellen >= 2), l.map((r) => r.wellen).join(' ')); check(`${name}: keine Sprünge, keine ungültigen Werte`, l.every((r) => r.gueltig && r.sprung < 0.3), `höchstens ${Math.max(...l.map((r) => r.sprung)).toFixed(2)} m. Bekannt und nicht geprüft: beim Wechsel der Bezugswelle bis ${Math.max(...l.map((r) => r.wechsel)).toFixed(1)} m, auch ohne Wind`); };
if (an('welle')) {
  const mit = gegenan(true), ohne = gegenan(false); check('Gegen die Kabbelwellen: wer taucht, kommt weiter', mit.weit > ohne.weit + 5 && mit.treffer < ohne.treffer, `${mit.weit.toFixed(0)} statt ${ohne.weit.toFixed(0)} m in 40 s, ${mit.treffer} statt ${ohne.treffer} Treffer`);
  pruefe('Übungswelle', Object.values(LAGEN).flatMap((l) => { const P = tabelle(l); return [1, 2].map((seed) => kreislauf(welle(P, l, { seed, laenge: 260 }), seed)); }));
}
if (an('spot')) {
  const daten = JSON.parse(readFileSync(new URL('../public/saint-leu.json', import.meta.url))), fb = readFileSync(new URL('../public/saint-leu-formen.bin', import.meta.url)), formen = leseFormen(fb.buffer.slice(fb.byteOffset, fb.byteOffset + fb.length));
  pruefe('Saint-Leu', [1, 1.8, 2.8].flatMap((hoehe, i) => Object.values(LAGEN).map((l) => { const sw = waehlen(daten, { hoehe }), w = baueSpot(sw, { formen }); w.wind.setze({ kmh: l[0], grad: l[1] }); w.form(buildProfile({ typen: typenFuer(sw, formen, PASSUNG, w.wind) })); return kreislauf(w, i + 1); })));
}
process.exit(bad ? 1 : 0);
