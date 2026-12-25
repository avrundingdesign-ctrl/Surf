// Riesenswell: Ist jede Welle wirklich 2 m höher, kommt man durch, und bleibt die normale, wie sie war?
//   node tests/riesen.mjs [welle|rueckweg|saint-leu|pipeline]     ohne Angabe alles nacheinander
import { readFileSync } from 'node:fs';
import { RIESIG, TYPES, WAVE, buildProfile, hoeher, leseFormen, massstab, tempoZu } from '../src/profile.js';
import { Wave } from '../src/wave.js'; import { Surfer } from '../src/surfer.js'; import { Ablauf } from '../src/ablauf.js';
import { Autopilot, PaddelPilot } from '../src/autopilot.js'; import { STUFEN, STUFEN_IDS } from '../src/stufen.js'; import { SPOTS, baueSpot, waehlen } from '../src/spot.js';

const TEIL = process.argv[2], an = (t) => !TEIL || TEIL === t, DT = 1 / 240, LAENGE = 260; let bad = 0;
const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
const riesig = () => { const typen = TYPES.map((T) => hoeher(T)); WAVE.c = tempoZu(typen.reduce((a, T) => a + T.H, 0) / typen.length); return buildProfile({ typen, L: massstab() }); };
// höchster Punkt der Welle dort, wo die Lippe gleich fällt
const kamm = (P, t) => { const w = new Wave(P), o = [0, 0]; let m = 0; for (let u = P.uFace; u < P.uBack; u++) m = Math.max(m, w.profile(u, -7 * w.Z, { a: t, b: t, m: 0 }, o)[1]); return m; };

if (an('welle')) {
  WAVE.c = 8; const N = buildProfile(), n = TYPES.map((_, i) => kamm(N, i)), R = riesig(), r = TYPES.map((_, i) => kamm(R, i));
  check('Jede Sektion ist 2 m höher', r.every((h, i) => Math.abs(h - n[i] - RIESIG) < 0.25), n.map((h, i) => `${TYPES[i].id} ${h.toFixed(1)} auf ${r[i].toFixed(1)}`).join(', ') + ' m');
  check('Sie läuft schneller', WAVE.c > 9.5 && WAVE.c < 11, `${WAVE.c.toFixed(1)} statt 8 m/s`); check('Die normale Welle hat keinen Maßstab', new Wave(N).L === 1 && new Wave(N).Z === 1 && TYPES.every((T) => !T.mal), 'L = Z = 1');
  const fahrt = (stufe, seed, pilot) => {
    const w = new Wave(R, { seed, tempo: STUFEN[stufe].tempo }), s = new Surfer(w, undefined, STUFEN[stufe]), a = new Autopilot(pilot); let i, n = 0, p = null, sprung = 0, v = 0, heil = true;
    while (s.time < 45 && s.status === 'ride') { if (n++ % 4 === 0) i = a.read(s, 1 / 60); w.step(DT); s.step(DT, i); if (p) sprung = Math.max(sprung, Math.hypot(...p.map((c, k) => s.p[k] - c))); p = [...s.p]; v = Math.max(v, s.w); heil &&= [...s.p, ...s.v].every(Number.isFinite); }
    return { t: s.time, tube: s.tubeBest, cut: s.cutbacks, sprung, v, heil };
  };
  for (const st of STUFEN_IDS) {
    const linie = [1, 2, 3].map((s) => fahrt(st, s, { tube: false, air: false, cutback: false })), alles = [1, 2, 3].map((s) => fahrt(st, s, {})), alle = [...linie, ...alles], max = (f) => Math.max(...alle.map(f));
    check(`${STUFEN[st].name}: gut gepumpt kommt man durch`, linie.every((f) => f.t >= 45), linie.map((f) => f.t.toFixed(0)).join(' ') + ` s, bis ${(max((f) => f.v) * 3.6).toFixed(0)} km/h`);
    check(`${STUFEN[st].name}: Tube und Cutback gehen`, alles.filter((f) => f.tube > 3).length >= 2 && alles.some((f) => f.cut), alles.map((f) => `Tube ${f.tube.toFixed(1)} s, ${f.cut} Cutbacks`).join(' / '));
    check(`${STUFEN[st].name}: keine Sprünge`, alle.every((f) => f.heil) && max((f) => f.sprung) < 0.2, max((f) => f.sprung).toFixed(2) + ' m je Rechenschritt');
  }
}
if (an('rueckweg')) {
  const R = riesig(), neu = (seed) => new Ablauf(new Wave(R, { seed, laenge: LAENGE, tempo: STUFEN.mittel.tempo }), new Surfer(new Wave(R), undefined, STUFEN.mittel));
  const weg = (art, seed) => { const A = neu(seed); A.surfer.wave = A.wave; A.start({ seed }); const p = A.paddler, pi = new PaddelPilot({ weg: art }); p.setzen(A.wave.ende + 3, -3); let t = 0; for (; t < 240 && p.z < -14; t += DT) A.step(DT, () => pi.read(p, DT), () => ({ steer: 0 })); return t; };
  const mittel = (a) => a.reduce((x, y) => x + y, 0) / a.length, aussen = [1, 2, 3, 4].map((s) => weg('aussen', s)), innen = [1, 2, 3, 4].map((s) => weg('innen', s));
  check('Rückweg innen 35 bis 90 s, außen herum unter 130 s', innen.every((t) => t > 35 && t < 90) && aussen.every((t) => t < 130) && mittel(innen) < mittel(aussen), `innen ${innen.map((t) => t.toFixed(0)).join(' ')}, außen ${aussen.map((t) => t.toFixed(0)).join(' ')} s`);
  const start = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => { const A = neu(seed); A.surfer.wave = A.wave; A.start({ seed }); const pi = new PaddelPilot(); let t = 0; for (; t < 150 && A.modus !== 'ride'; t += DT) A.step(DT, () => pi.read(A.paddler, DT), () => ({ steer: 0 })); return { t, hoch: A.modus === 'ride' ? A.surfer.p[1] : 0 }; });
  check('Aus dem Line-up erwischt man sie', start.every((s) => s.hoch > 1.5) && start.filter((s) => s.t < 20).length >= 4, `${start.filter((s) => s.t < 20).length} von 8 gleich die erste, Aufstehen auf ${start.map((s) => s.hoch.toFixed(1)).join(' ')} m Höhe`);
}
// Die echten Spots: je Höhe und Richtung ein Swell, zwei Wellen mit Rückweg
for (const ORT of Object.keys(SPOTS)) if (an(ORT) && !SPOTS[ORT].gross) {
  const S = SPOTS[ORT], D = JSON.parse(readFileSync(new URL(`../public/${S.datei}.json`, import.meta.url))), b = readFileSync(new URL(`../public/${S.datei}-formen.bin`, import.meta.url)), formen = leseFormen(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), alle = (k) => [...new Set(D.swells.map((s) => s[k]))], opt = { formen, passung: S.passung }, r = [];
  for (const hoehe of alle('hoehe')) for (const richtung of alle('richtung')) {
    const sw = waehlen(D, { ...S.vorgabe, hoehe, richtung }), klein = baueSpot(sw, opt).typen.map((T) => T.H), w = baueSpot(sw, { ...opt, plus: RIESIG }), plus = w.typen.map((T, i) => T.H - klein[i]), s = new Surfer(w), A = new Ablauf(w, s); A.start({ seed: r.length + 1 }); const pi = new PaddelPilot({ weg: r.length % 2 ? 'aussen' : 'innen' }), au = new Autopilot(); let alt = null, luft = false, sprung = 0, heil = true;
    for (let t = 0; t < 420 && heil; t += DT) { const vor = A.modus; A.step(DT, () => pi.read(A.paddler, DT), () => au.read(s, DT)); if (A.modus !== vor) { au.reset(); pi.reset(); if (A.modus === 'paddeln' && A.wellen >= 2) break; } const p = A.wer.p, o = [p[0] + A.muster[0], p[1], p[2] + A.muster[1]]; if (alt && !(luft && !A.wer.air)) sprung = Math.max(sprung, Math.hypot(...o.map((c, i) => c - alt[i]))); alt = o; luft = A.wer.air; heil = [...p, ...A.wer.v].every(Number.isFinite); }
    r.push({ name: `${hoehe} m aus ${richtung}°`, plus, H: Math.max(...w.typen.map((T) => T.H)), wellen: A.wellen, sprung, heil });
  }
  const name = S.name.split(',')[0]; check(`${name}: jede Sektion genau 2 m höher als gerechnet`, r.every((x) => x.plus.every((p) => Math.abs(p - RIESIG) < 1e-9)), `Wand bis ${Math.max(...r.map((x) => x.H)).toFixed(1)} m`);
  check(`${name}: auf jedem Swell zwei Wellen mit Rückweg`, r.every((x) => x.wellen >= 2), `${r.filter((x) => x.wellen >= 2).length} von ${r.length}${r.filter((x) => x.wellen < 2).map((x) => ', nicht ' + x.name).join('')}`);
  check(`${name}: keine Sprünge, keine ungültigen Werte`, r.every((x) => x.heil && x.sprung < 0.3), `höchstens ${Math.max(...r.map((x) => x.sprung)).toFixed(2)} m`);
}
process.exit(bad ? 1 : 0);
