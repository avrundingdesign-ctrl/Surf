// Schwierigkeitsgrade: holt einen nichts mehr von selbst zurück, und bleibt jede Stufe mit gutem Fahren schaffbar?
// „leicht" prüfen alle anderen Tests, hier geht es um den Unterschied.
import { readFileSync } from 'node:fs';
import { Wave, WAVE } from '../src/wave.js';
import { buildProfile, leseFormen } from '../src/profile.js';
import { Surfer } from '../src/surfer.js';
import { Ablauf } from '../src/ablauf.js';
import { Autopilot, PaddelPilot } from '../src/autopilot.js';
import { BOARDS } from '../src/boards.js';
import { STUFEN, STUFEN_IDS } from '../src/stufen.js';
import { baueSpot, waehlen } from '../src/spot.js';

const P = buildProfile(), DT = 1 / 240, IN = 1 / 60, RUHIG = { cutback: false, air: false, tube: false }, NICHTS = { steer: 0, back: false, crouch: false }, ACHT = [1, 2, 3, 4, 5, 6, 7, 8];
let bad = 0; const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
const start = (st, seed, brett = 'shortboard') => { const w = new Wave(P, { seed, laenge: 260, tempo: STUFEN[st].tempo }); return { w, s: new Surfer(w, BOARDS[brett], STUFEN[st]) }; };
let jump = 0;
function lauf({ w, s }, sek, eingabe, ende = false) {                      // eingabe(t) mit 60 Hz. ende: bis in den Kanal
  let i, n = 0, t = 0, p = null, v = 0;
  for (; t < sek && s.status === 'ride' && !(ende && s.z < w.ende - 17); t += DT) {
    if (n++ % 4 === 0) i = { ...NICHTS, ...eingabe(t) };
    w.step(DT); s.step(DT, i); const nv = Math.hypot(...s.v); if (p && !s.air) jump = Math.max(jump, Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) - Math.max(v, nv) * DT); p = [...s.p]; v = nv;
  }
  return t;
}
const auto = (s, o) => { const a = new Autopilot(o); return () => a.read(s, IN); };
const durch = (st, o, brett) => ACHT.filter((seed) => { const f = start(st, seed, brett); lauf(f, 90, auto(f.s, o), true); return f.s.status === 'ride'; }).length;

// --- Nach D: eine Weile gut fahren, runter, treiben lassen, dann A und normal weiter ---
function los(st, seed) {                                                  // 1,5 s D, dann nichts mehr
  const f = start(st, seed); lauf(f, 5 + seed * 0.4, auto(f.s, RUHIG)); lauf(f, 3.5, (t) => (t < 1.5 ? { steer: 1 } : {})); return { tempo: f.s.w * 3.6, hf: f.s.hf };
}
function rettung(st, runter, warten) {                                    // Anteil der 16 Starts, bei denen man danach noch 8 s weiterfährt
  let ok = 0; for (const seed of ACHT) for (const t0 of [5, 6.7]) {
    const f = start(st, seed), gut = auto(f.s, RUHIG); lauf(f, t0, gut); lauf(f, runter + warten + 1.2, (t) => (t < runter ? { steer: 1 } : t < runter + warten ? {} : { steer: -1 })); lauf(f, 8, gut); if (f.s.status === 'ride') ok++;
  }
  return ok / 16;
}
const D3 = Object.fromEntries(STUFEN_IDS.map((st) => [st, ACHT.map((n) => los(st, n))])), mitte = (a, k) => a.map((r) => r[k]).sort((x, y) => x - y)[a.length >> 1];
const zeig = (k, n) => STUFEN_IDS.map((st) => `${st} ${mitte(D3[st], k).toFixed(n)}`).join(', ');
check('Nach D loslassen: nur auf leicht bleibt man in Fahrt', mitte(D3.leicht, 'tempo') > 18 && mitte(D3.mittel, 'tempo') < 18 && mitte(D3.schwer, 'tempo') < 18, zeig('tempo', 0) + ' km/h nach 3,5 s');
check('Nach D loslassen: nur auf leicht geht es zurück in die Wand', mitte(D3.leicht, 'hf') > 0.2 && mitte(D3.mittel, 'hf') < 0.2 && mitte(D3.schwer, 'hf') < 0.2, zeig('hf', 2) + ' Wandhöhe');
const kurz = STUFEN_IDS.map((st) => rettung(st, 0.7, 0)), treib = STUFEN_IDS.map((st) => rettung(st, 1, 2)), proz = (a) => STUFEN_IDS.map((st, i) => `${st} ${Math.round(a[i] * 100)}`).join(', ') + ' %';
check('Kurz runter und gleich wieder hoch klappt auf jeder Stufe', kurz.every((r) => r >= 0.85), proz(kurz));
check('1 s runter und 2 s treiben lassen: nur auf leicht kommt man zurück', treib[0] >= 0.85 && treib[1] <= 0.25 && treib[2] <= 0.25, proz(treib));

// --- Schaffbar mit gutem Fahren, ohne Pumpen nicht ---
const T = Object.fromEntries(STUFEN_IDS.map((st) => [st, { gut: durch(st, RUHIG), tricks: durch(st, {}), ohne: durch(st, { ...RUHIG, pump: 'ohne' }), falsch: durch(st, { ...RUHIG, pump: 'falsch' }) }])), je = (k) => STUFEN_IDS.map((st) => `${st} ${T[st][k]}`).join(', ') + ' von 8';
check('Gut gepumpt schafft man jede Stufe', STUFEN_IDS.every((st) => T[st].gut >= 7), je('gut'));
check('Mit Tricks bleibt jede Stufe schaffbar', STUFEN_IDS.every((st) => T[st].tricks >= 4), je('tricks'));
check('Ohne Pumpen wird es von Stufe zu Stufe enger', T.leicht.ohne >= T.mittel.ohne && T.mittel.ohne >= T.schwer.ohne && T.schwer.ohne <= 2, je('ohne'));
check('Falsches Timing reicht nur auf leicht', T.mittel.falsch <= 1 && T.schwer.falsch <= 1, je('falsch'));
const bretter = ['fish', 'midlength', 'longboard'].flatMap((b) => ['mittel', 'schwer'].map((st) => [b, st, durch(st, RUHIG, b)]));
check('Auch Fish, Midlength und Longboard schaffen mittel und schwer', bretter.every((b) => b[2] >= 6), bretter.map((b) => b.join(' ')).join(', ') + ' von 8');

// --- Bremse: kurz halten bringt in die Tube, dauernd halten kostet die Welle, dosieren hält einen drin (Wunsch des Nutzers) ---
function bremsen(st, nur, bremst, brett = 'shortboard') {                // bremst(Sekunden seit 3 m vor dem Einschlag, s): ist S gedrückt? Mit 0,15 s Reaktionszeit
  return [[4, 1], [4.7, 2], [5.3, 3], [6, 1], [6.6, 2]].map(([t0, seed]) => {
    const w = new Wave(P, { only: nur, seed, tempo: STUFEN[st].tempo }), s = new Surfer(w, BOARDS[brett], STUFEN[st]), f = { w, s }; lauf(f, t0, auto(s, RUHIG)); let da = null; const spur = [];
    const t = lauf(f, 14, (t) => { if (da === null && s.f.s > -3) da = t; const x = Math.max(-1, Math.min(1, (s.hf - 0.33) * 3 + s.climb * 0.22)); spur.push(da === null || bremst(t - da, s)); return { steer: Math.abs(x) < 0.25 ? 0 : x, crouch: true, back: spur[Math.max(0, spur.length - 10)] }; });
    return { ok: s.status === 'ride', nach: t - (da ?? t), tube: Math.max(s.tube, s.tubeBest), grund: s.reason };
  });
}
const gut = (r) => r.filter((x) => x.ok).length, FAELLE = ['mittel', 'schwer'].flatMap((st) => ['hohl', 'steil'].map((nur) => [st, nur]));
const dauer = FAELLE.map((f) => bremsen(...f, () => true)), kurzB = FAELLE.map((f) => bremsen(...f, (t) => t < 0.7)), dosiert = FAELLE.map((f) => bremsen(...f, (t, s) => s.f.s + 0.5 * s.naeher < 0.5)), namen = (a) => FAELLE.map((f, i) => `${f.join(' ')} ${a[i]}`).join(', ');
check('Bremse dauernd gehalten: Die Tube holt einen ein', dauer.every((r) => gut(r) === 0 && r.every((x) => x.nach > 1.5 && x.nach < 6)), namen(dauer.map((r) => Math.max(...r.map((x) => x.nach)).toFixed(1))) + ' s bis zum Sturz');
check('Dabei steht der Grund da', dauer.flat().every((x) => /Zu lange gebremst|erwischt/.test(x.grund)), [...new Set(dauer.flat().map((x) => x.grund))].join(' / '));
check('Kurz gebremst kommt man wieder heraus', kurzB.every((r) => gut(r) >= 4), namen(kurzB.map(gut)) + ' von 5');
check('Wer dosiert, bleibt lange in der Tube', dosiert.every((r) => r.filter((x) => x.tube > 6).length >= 4), namen(dosiert.map((r) => r.map((x) => x.tube.toFixed(0)).join('/'))) + ' s');

// --- Der ganze Weg: anpaddeln, aufstehen, fahren ---
for (const st of ['mittel', 'schwer']) {
  const r = [2, 3, 4, 5].map((seed) => {
    const { w, s } = start(st, seed), A = new Ablauf(w, s), p = new PaddelPilot({}), a = new Autopilot(RUHIG); A.start({ seed, warte: 12 }); A.paddler.setzen(-3, A.eStart); let stand = 0, n = 0, i = NICHTS;
    for (let t = 0; t < 40; t += DT) { A.step(DT, () => p.read(A.paddler, DT), () => (n++ % 4 ? i : (i = a.read(s, IN)))); if (A.modus === 'ride') stand += DT; else if (stand) return A.meldung.grund; if (stand > 10) return 'ja'; }
    return 'keine Welle';
  });
  check(`${STUFEN[st].name}: anpaddeln, aufstehen und 10 s fahren`, r.filter((x) => x === 'ja').length >= 3, r.join(', '));
}

// --- Die Welle: Übungswelle schneller, Saint-Leu unverändert ---
const bruch = (st) => { const w = start(st, 1).w; let m = 0; for (let z = -10; z > -200; z -= 1) m += w.sAt(z) - w.sAt(z - 1); return WAVE.peel / (m / 190); }, B = STUFEN_IDS.map(bruch);
check('Die Übungswelle bricht von Stufe zu Stufe schneller', B[1] > B[0] * 1.08 && B[2] > B[1] * 1.05 && WAVE.peel === 5.2, B.map((v) => v.toFixed(1)).join(' / ') + ' m/s im Mittel');
const D = JSON.parse(readFileSync(new URL('../public/saint-leu.json', import.meta.url))), b = readFileSync(new URL('../public/saint-leu-formen.bin', import.meta.url)), leu = baueSpot(waehlen(D, {}), { formen: leseFormen(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }), vor = leu.sAt(-100);
leu.reset({ seed: 3, laenge: 260, tempo: STUFEN.schwer.tempo }); check('Saint-Leu bricht auf jeder Stufe wie gerechnet', leu.sAt(-100) === vor, `s = ${vor.toFixed(2)} m bei 100 m`);
check('Keine Sprünge in der Bewegung', jump < 0.25, `höchstens ${jump.toFixed(3)} m`);
process.exit(bad ? 1 : 0);
