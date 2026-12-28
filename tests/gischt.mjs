// node tests/gischt.mjs     Der Fächer vom Brett (faecher.js) und die Fahne von der Lippe (createFahne in lippe.js), ohne Bild
// Geprüft wird: Das Wasser fliegt aus jeder Kurve nach außen, startet am Brett, wird mit dem Druck mehr, bricht nie mitten im Flug ab, und die Fahrt weiß nichts davon
import { Wave } from '../src/wave.js'; import { buildProfile } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot } from '../src/autopilot.js'; import { BOARDS } from '../src/boards.js'; import { Spray } from '../src/spray.js'; import { FAECHER, wurfkraft } from '../src/faecher.js'; import { fahnenkraft } from '../src/lippe.js'; import { Wind } from '../src/wind.js';
const DT = 1 / 240, P = buildProfile(); let bad = 0; const check = (n, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${n}  (${info})`); if (!ok) bad++; };
const TASTEN = [null, (t) => (t > 2 && t % 5 < 1.2 ? { steer: 1, back: true, crouch: false } : null), (t) => (t > 2 ? { steer: [-1, 1, 0, 1, -1][Math.floor(t / 0.4) % 5], back: Math.floor(t / 0.7) % 3 === 0, crouch: Math.floor(t / 0.5) % 2 === 0 } : null)];
function fahrt(brett, hand, seed, mit, bei) {
  const w = new Wave(P, { seed, laenge: 260 }), s = new Surfer(w, BOARDS[brett]), ap = new Autopilot(), g = mit ? new Spray(w) : null; s.reset();
  for (let i = 0; i < 240 * 20 && s.status === 'ride'; i++) { const c = hand?.(i * DT) ?? ap.read(s, DT); w.step(DT); s.step(DT, c); if (g && i % 4 === 3) { g.update(1 / 60, s, 0); bei?.(s, g.faecher, i * DT); } }
  return [s.p, s.v, s.w, s.lean, s.side].flat().join();
}
for (const brett of ['shortboard', 'longboard', 'fishdick']) {
  let raus = 0, falsch = 0, weg = 0, eng = 9, hoch = 0, n = 0, voll = 0, gleich = true; const still = [], druck = [];
  for (const [h, hand] of TASTEN.entries()) for (const seed of [1, 2]) {
    const mit = fahrt(brett, hand, seed, true, (s, f) => {
      const k = wurfkraft(s); if (Math.abs(s.side) < FAECHER.ab) still.push(k); if (Math.abs(s.side) > 14 && s.w > 9 && !s.air && !(s.f.white > 0.1)) druck.push(k); if (!f.alt || f.kraft < 0.2) return; n++;
      const j = 10, v = [0, 1, 2].map((c) => f.bv[j * 3 + c] - f.bv[c]), q = v.reduce((a, x, c) => a + x * s.right[c], 0); if (q * s.side < 0) raus++; else falsch++;      // die oberste Spalte gegenüber der untersten
      weg = Math.max(weg, Math.hypot(...[0, 1, 2].map((c) => f.bp[c] - s.p[c]))); hoch = Math.max(hoch, v.reduce((a, x, c) => a + x * s.f.n[c], 0));
      const i = f.i, da = f.tw[i * 4 + 1] ? f.tw[i * 4] + f.tw[i * 4 + 1] - f.zeit : -1; eng = Math.min(eng, -da); if (f.bp.some((x) => !Number.isFinite(x)) || f.bv.some((x) => !Number.isFinite(x))) voll++;
    }); if (mit !== fahrt(brett, hand, seed, false)) gleich = false; void h; }
  const m = (a) => a.reduce((x, y) => x + y, 0) / Math.max(a.length, 1);
  check(`${brett}: Das Wasser fliegt aus der Kurve nach außen`, n > 200 && falsch < 0.01 * n && voll === 0, `${raus} Bilder mit Fächer, ${falsch} in die falsche Richtung, höchstens ${hoch.toFixed(1)} m/s vom Wasser weg`);
  check(`${brett}: Er beginnt am Brett`, weg < 0.6 * BOARDS[brett].length, `höchstens ${(weg * 100).toFixed(0)} cm von der Mitte`);
  check(`${brett}: Geradeaus nichts, im harten Turn voll`, m(still) < 0.02 && (druck.length ? m(druck) > 0.75 : brett === 'fishdick'), `${m(still).toFixed(2)} und ${druck.length ? m(druck).toFixed(2) : 'so hart dreht es nie'}`);
  check(`${brett}: Kein Tropfen verschwindet im Flug, weil der Vorrat zu Ende ist`, eng > 0, `der älteste Platz ist seit mindestens ${eng.toFixed(2)} s frei`);
  check(`${brett}: Die Fahrt ist mit und ohne Gischt auf die Zahl dieselbe`, gleich, '6 Fahrten');
}
{ // verschieben und umklappen: alles, was fliegt, bleibt über Grund, wo es war
  const w = new Wave(P, { seed: 1, laenge: 260 }), s = new Surfer(w, BOARDS.shortboard), ap = new Autopilot(), g = new Spray(w), f = g.faecher; s.reset(); for (let i = 0; i < 1800; i++) { w.step(DT); s.step(DT, ap.read(s, DT)); if (i % 4 === 3) g.update(1 / 60, s, 0); }
  const a = [f.bp.slice(), f.tp.slice()]; g.schieben(7); const x = Math.abs(f.bp[0] - a[0][0] - 7) + Math.abs(f.tp[0] - a[1][0] - 7), z = f.bp[2], vz = f.tv[2]; g.klappen(); check('Wechselt die Welle oder die Seite, bleibt der Fächer am Ort', x < 1e-4 && f.bp[2] === -z && f.tv[2] === -vz, 'verschoben und gespiegelt'); g.leeren(); check('Beim Neustart ist er weg', f.bw.every((q) => q === 0) && f.tw.every((q) => q === 0), 'leer');
}
{ const k = (kmh, grad) => fahnenkraft(new Wind({ kmh, grad })), a = [0, 5, 10, 20, 35, 50].map((x) => k(x, 180));
  check('Fahne: beim normalen Wind leicht, mit ablandigem Wind immer mehr', a.every((x, i) => !i || x > a[i - 1]) && a[2] > 0.3 && a[2] < 0.6 && a[4] > 0.85 && a[5] <= 1, a.map((x) => x.toFixed(2)).join(', ') + ' bei 0, 5, 10, 20, 35, 50 km/h');
  check('Fahne: auflandiger Wind weht keine', k(15, 0) === 0 && k(40, 0) === 0, `${k(15, 0)} und ${k(40, 0)}`); }
console.log(bad ? `${bad} FEHLER` : 'alles ok'); process.exit(bad ? 1 : 0);
