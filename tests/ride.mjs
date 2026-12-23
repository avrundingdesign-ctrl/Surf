// Automatische Testfahrten: verhält sich die Physik so, wie das Spiel es verspricht?
import { Wave } from '../src/wave.js';
import { Surfer } from '../src/surfer.js';
import { buildProfile } from '../src/profile.js';
import { Autopilot } from '../src/autopilot.js';

const profile = buildProfile(), DT = 1 / 240, IN = 1 / 60;
export function ride(seconds, pilot, opt = { only: 'steil' }) {
  const wave = new Wave(profile, opt), s = new Surfer(wave, opt.board), rows = [];
  let inp, n = 0;
  for (let t = 0; t < seconds && s.status === 'ride'; t += DT) {
    if (n++ % 4 === 0) inp = { steer: 0, crouch: false, back: false, ...pilot(t, s) };      // Eingabe mit 60 Hz wie im Spiel
    wave.step(DT); s.step(DT, inp);
    rows.push({ t, s: s.f.s, w: s.w, load: s.load, air: s.air, y: s.p[1], x: s.p[0], kmh: s.kmh, lastPump: s.lastPump });
  }
  return { rows, s, t: rows.at(-1).t, ahead: rows.reduce((m, r) => m + r.s, 0) / rows.length, max: Math.max(...rows.map((r) => r.w)) };
}
let bad = 0;
const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
const auto = (o) => { const a = new Autopilot(o); return (t, s) => a.read(s, IN); };

if (process.argv[1].endsWith('ride.mjs')) {
  const good = ride(40, auto({ pump: 'gut', cutback: false })), none = ride(40, auto({ pump: 'ohne', cutback: false })), wrong = ride(40, auto({ pump: 'falsch', cutback: false }));
  check('Richtig pumpen hält 40 s durch', good.s.status === 'ride', `${good.t.toFixed(0)} s, max ${good.max.toFixed(1)} m/s, letzter Pump +${good.s.lastPump.toFixed(1)} m/s`);
  check('Richtig pumpen ist besser als nicht pumpen', good.ahead < none.ahead - 1.5, `${good.ahead.toFixed(1)} m / ${none.ahead.toFixed(1)} m vor dem Schaum`);
  check('Falsches Timing ist schlechter als keins', wrong.ahead > none.ahead + 0.5 || wrong.t < none.t, `${wrong.ahead.toFixed(1)} m / ${none.ahead.toFixed(1)} m, ${wrong.t.toFixed(0)} s`);
  const cut = ride(60, auto({}));
  check('Cutbacks gelingen und die Fahrt geht weiter', cut.s.cutbacks >= 2 && cut.t > 40, `${cut.s.cutbacks} Cutbacks in ${cut.t.toFixed(0)} s ${cut.s.reason}`);
  const idle = ride(60, () => ({}), { seed: 1 });
  check('Ohne Eingabe hält er zuerst die Linie, eine Sektion holt ihn dann', idle.t > 12 && idle.s.status === 'wipeout', `${idle.t.toFixed(0)} s, ${idle.s.reason}`);
  const d = ride(15, () => ({ steer: 1 }));
  check('Nur D dreht nicht um', d.s.dir === 1, d.s.reason);
  const st = ride(8, () => ({ back: true }));
  check('S allein bremst', st.rows.at(-1).w < ride(8, () => ({})).rows.at(-1).w - 0.4, `${st.rows.at(-1).w.toFixed(1)} m/s`);
  // Stallen: 4 s fahren, dann bremsen. Auch beim Lenken muss es wirken, und Strg darf dabei nicht schieben
  const halt = (keys) => { const a = new Autopilot({ pump: 'ohne', cutback: false, air: false, tube: false }); return ride(5.2, (t, s) => (t < 4 ? a.read(s, IN) : keys)).rows.at(-1).w; };
  const [frei, nurS, stall, stallA, stallD] = [{}, { back: true }, { back: true, crouch: true }, { back: true, crouch: true, steer: -1 }, { back: true, crouch: true, steer: 1 }].map(halt);
  check('Strg + S bremst härter als S, auch mit A und D', stall < frei - 2.5 && stall < nurS - 0.8 && Math.max(stallA, stallD) < frei - 2, `nach 1,2 s ${[frei, nurS, stall, stallA, stallD].map((w) => w.toFixed(1)).join(' / ')} m/s: nichts, S, Strg+S, mit A, mit D`);
  // Tempo muss man sich holen: dauernd Strg hilft nicht, hektisches Lenken und Nichtstun kosten die Welle, ein kurzer Durchhänger nicht
  const vorn = (r) => r.rows.filter((q) => q.t > 3 && q.t < 10), mw = (r) => vorn(r).reduce((m, q) => m + q.w, 0) / vorn(r).length, hocke = ride(60, () => ({ crouch: true }), { seed: 1 }), zappel = ride(60, (t) => ({ steer: Math.floor(t / 0.3) % 2 ? 1 : -1 }), { seed: 1 });
  check('Dauernd Strg halten bringt kein Tempo', mw(hocke) < mw(idle) + 0.2, `${mw(hocke).toFixed(1)} / ${mw(idle).toFixed(1)} m/s`);
  check('Hektisch lenken kostet die Welle', zappel.t < 30 && zappel.s.status === 'wipeout', `${zappel.t.toFixed(0)} s, ${zappel.s.reason}`);
  const spaet = [1, 2, 3].map((seed) => { const a = new Autopilot({}); return ride(40, (t, s) => (t < 8 ? {} : a.read(s, IN)), { seed }).t; });
  check('Nach 8 s Nichtstun kommt man mit gutem Pumpen wieder in Fahrt', spaet.every((t) => t > 39), spaet.map((t) => t.toFixed(0)).join(' ') + ' s');
  // --- Sektionen, Tube und Airs auf acht verschiedenen Wellen ---
  const waves = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => ride(80, auto({}), { seed })), num = (f) => waves.filter(f).length;
  const times = waves.map((w) => w.t).sort((a, b) => a - b);
  check('Volle Fahrten auf den meisten Wellen', times[3] > 40, times.map((t) => t.toFixed(0)).join(' ') + ' s');
  check('Airs klappen an der zumachenden Sektion', num((w) => w.s.airs > 0) >= 5, waves.map((w) => w.s.airs).join(' ') + `, längster ${Math.max(...waves.map((w) => w.s.airBest)).toFixed(1)} s`);
  check('Tube klappt in der hohlen Sektion', num((w) => w.s.tubeBest > 1) >= 5, waves.map((w) => w.s.tubeBest.toFixed(1)).join(' ') + ' s');
  const noPop = [1, 3, 5].map((seed) => { const a = new Autopilot({}); return ride(40, (t, s) => ({ ...a.read(s, IN), crouch: false }), { seed }); });
  check('Ohne Strg kein Air', noPop.every((w) => w.s.airs === 0), noPop.map((w) => w.s.airs).join(' '));
  const spins = [1, 2, 3, 5, 6, 7].map((seed) => { const a = new Autopilot({}); let best = 0; const r = ride(60, (t, s) => { const i = a.read(s, IN); if (s.event?.type === 'air') best = Math.max(best, s.event.deg); return s.air && s.popped && s.spin > -5.2 ? { ...i, steer: -1 } : i; }, { seed }); return best; });
  check('360 in der Luft ist möglich', spins.some((d) => d === 360), spins.join(' ') + ' Grad');
  // Wie ein Mensch: Tasten nur an oder aus, 90 ms Reaktionszeit mit Streuung, Blick etwas voraus
  const people = [1, 3, 5, 7, 9, 12, 13, 16].map((seed) => {
    const a = new Autopilot({}), q = []; let cur = {}, next = 0, ps = null, r = seed * 7919; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    return ride(60, (t, s) => {
      if (t >= next) {
        next = t + 0.045; const p = Object.create(s), k = 0.072, vs = ps === null ? 0 : (s.f.s - ps) / 0.045; ps = s.f.s;
        if (!s.air) { p.hf = s.hf + s.climb * s.f.up[1] / (s.wave.crestY(s.f.s, s.f.mx) + 0.3) * k; p.f = { ...s.f, s: s.f.s + vs * k }; }
        const i = a.read(p, 0.045); q.push([t + 0.063 + 0.054 * rnd(), { ...i, steer: i.steer < -0.3 ? -1 : i.steer > 0.3 ? 1 : 0 }]);
      }
      while (q.length && q[0][0] <= t) cur = q.shift()[1];
      return cur;
    }, { seed });
  });
  const pt = people.map((w) => w.t).sort((a, b) => a - b);
  check('Mit menschlicher Reaktionszeit fahrbar', pt[3] > 45 && people.filter((w) => w.s.airs > 0).length >= 4, pt.map((t) => t.toFixed(0)).join(' ') + ' s, Airs ' + people.map((w) => w.s.airs).join(' '));
  // Größter Sprung der Position in einem Rechenschritt: das Board darf nirgends ruckartig versetzt werden
  let jump = 0;
  for (const seed of [1, 6, 8, 12]) { const a = new Autopilot({}); let p = null, pv = 0; ride(50, (t, s) => { const v = Math.hypot(...s.v); if (p) jump = Math.max(jump, Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) - Math.max(v, pv) * IN); p = [...s.p]; pv = v; return a.read(s, IN); }, { seed }); }
  check('Keine Sprünge in der Bewegung', jump < 0.25, `höchstens ${jump.toFixed(2)} m`);
  const all = [...waves, ...people, ...noPop, good, none, wrong, cut, idle, d, st].flatMap((r) => r.rows);
  check('Keine unmöglichen Werte', all.every((r) => [r.x, r.y, r.w, r.load].every(Number.isFinite)) && all.every((r) => r.w < 20 && r.y > -1.5 && r.y < 8), `max ${all.reduce((m, r) => Math.max(m, r.w), 0).toFixed(1)} m/s, ${all.reduce((m, r) => Math.max(m, r.load / 9.81), 0).toFixed(1)} g`);
  process.exit(bad ? 1 : 0);
}
