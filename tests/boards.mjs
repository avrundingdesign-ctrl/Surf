// Surfbretter: Gehen die Unterschiede in die richtige Richtung, und ist jedes Brett fahrbar?
import { ride } from './ride.mjs';
import { Autopilot } from '../src/autopilot.js';
import { BOARDS, BOARD_IDS as ALL, rideValues, holdAt, dragRatio, shape } from '../src/boards.js';
import { readFileSync } from 'node:fs'; import { leseFormen } from '../src/profile.js'; import { SPOTS, baueSpot, waehlen } from '../src/spot.js'; import { Surfer, TUNE } from '../src/surfer.js';

const BOARD_IDS = ALL.filter((id) => !BOARDS[id].trial);      // Versuchsbretter haben eigene Prüfungen
let bad = 0;
const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
const T = Object.fromEntries(BOARD_IDS.map((id) => [id, rideValues(BOARDS[id])])), S = T.shortboard;
const f = (x, n = 1) => x.toFixed(n);

console.log('--- Formeln ---');
// Diese Zahlen standen vor den Brettern fest im Spiel. Das Shortboard muss sie genau treffen.
const old = { drag: 0.0175, turnDrag: 0.30, carveG: 19, carveR: 3.4, backG: 27, backR: 2.0, stall: 4.4, pump: 3.0, popUp: 1.0, popOut: 0.8, spin: 6.2, leanT: 0.15, leanBackT: 0.10, sideL: 1.15, vane: 1.4, slowV: 4.2, sinkV: 6.2, start: 9, lead: 0, rise: 1 };
const off = Object.keys(old).filter((k) => S[k] !== old[k]);
check('Shortboard fährt mit genau den bisherigen Werten', !off.length && S.dragK.every((k) => k === 1), off.join(' ') || 'alle gleich');
const LITER = { shortboard: [27, 33], fish: [30, 37], midlength: [45, 51], longboard: [62, 80] }, vol = BOARD_IDS.map((id) => T[id].measured.vol * 1000);
check('Volumen passt zu echten Brettern', BOARD_IDS.every((id, i) => vol[i] > LITER[id][0] && vol[i] < LITER[id][1]), vol.map((v) => f(v)).join(' / ') + ' Liter');
const M = T.midlength, F = T.fish, L = T.longboard, dazwischen = { Radius: (t) => t.carveR, 'Radius hinten': (t) => t.backR, Kippen: (t) => t.leanT, 'Tempo zum Tragen': (t) => t.slowV, 'Widerstand bei 4 m/s': (t) => dragRatio(t, 4), Querkraft: (t) => t.carveG, Pumpen: (t) => t.pump, Halt: (t) => holdAt(t, 11) };
const daneben = Object.entries(dazwischen).filter(([, g]) => (g(M) - g(F)) * (g(M) - g(L)) >= 0).map(([k]) => k);
check('Das Midlength fährt zwischen Fish und Longboard', !daneben.length, daneben.join(', ') || `Radius ${[F, M, L].map((t) => f(t.carveR)).join(' / ')} m, trägt ab ${[F, M, L].map((t) => f(t.slowV)).join(' / ')} m/s`);
const um = shape(BOARDS.midlength), rand = [0, 0.004, 0.02, 0.06, 0.1, 0.2, 0.46].map((x) => um.width(x));
check('Runder Tail: läuft ohne Kante rund zusammen', rand[0] === 0 && rand.every((w, i) => !i || w > rand[i - 1]) && rand[2] > 0.13 && Math.abs(um.width(0.3048 / 2.134) - BOARDS.midlength.tail) < 0.002, rand.map((w) => f(w * 100, 0)).join(' / ') + ' cm breit');

// Ein Maß am Shortboard ändern, alles andere bleibt: So muss es sich auswirken
const b0 = BOARDS.shortboard, alter = (o) => rideValues({ ...b0, ...o });
const long = alter({ length: 2.13 }), wide = alter({ width: 0.53, nose: b0.nose * 1.08, tail: b0.tail * 1.08, block: b0.block * 1.08 }), thick = alter({ thick: 0.070 });
const curved = alter({ tailRocker: 0.075 }), big = alter({ fins: b0.fins.map((i) => ({ ...i, depth: i.depth * 1.12, area: i.area * 1.25 })) }), twin = alter({ fins: b0.fins.slice(0, 2) });
const broad = alter({ tail: b0.tail * 1.08 });
check('Länger: weitere Bögen, trägt früher', long.carveR > S.carveR && long.leanT > S.leanT && long.slowV < S.slowV, `Radius ${f(S.carveR)} -> ${f(long.carveR)} m`);
check('Breiter: gleitet früher an, lässt sich weniger auf die Kante stellen', dragRatio(wide, 4) < 0.98 && wide.slowV < S.slowV && wide.backG < S.backG, `Widerstand bei 4 m/s ${f(dragRatio(wide, 4), 2)}, Querkraft ${f(wide.backG)} statt 27`);
check('Dicker: trägt früher, kippt träger', thick.slowV < S.slowV && thick.leanT > S.leanT, `${f(thick.slowV)} statt 4.2 m/s`);
check('Mehr Rocker: engere Bögen, weniger Tempo', curved.carveR < S.carveR && curved.backR < S.backR && dragRatio(curved, 10) > 1.02, `Radius ${f(curved.backR, 2)} statt 2.00 m, Widerstand ${f(dragRatio(curved, 10), 2)}`);
check('Größere Finnen: mehr Halt, weitere Bögen', holdAt(big, 10) > holdAt(S, 10) * 1.05 && big.carveR > S.carveR, `${f(holdAt(big, 10))} statt ${f(holdAt(S, 10))} m/s²`);
check('Ohne Mittelfinne hält das Heck weniger', holdAt(twin, 10) < holdAt(S, 10) * 0.9, `${f(holdAt(twin, 10))} m/s²`);
check('Breiteres Heck hält weniger', holdAt(broad, 10) < holdAt(S, 10), `${f(holdAt(broad, 10))} m/s²`);

console.log('--- Bretter in derselben Lage, ' + BOARD_IDS.join(' / ') + ' ---');
// Setzt jedes Brett an dieselbe Stelle der Wand und gibt ihm Tempo w in Fahrtrichtung
function place(s, w) {
  const f = s.f = s.wave.frame(s.u, s.z = s.wave.zAt(-9)), q = f.q * TUNE.flow, n = f.n, vn = f.pt[0] * n[0] + f.pt[1] * n[1];
  s.p = [f.x, f.y, s.z]; const d = s.h[0] * n[0] + s.h[1] * n[1] + s.h[2] * n[2], h = s.h.map((c, i) => c - n[i] * d), l = Math.hypot(...h);
  s.h = h.map((c) => c / l); s.v = s.h.map((c, i) => c * w + f.up[i] * q + n[i] * vn);
}
function move(id, w, keys, sec = 1.6, only = 'steil') {
  const log = { skid: 0, slip: 0, turn: null, loose: null, end: 0 }; let set = false;
  const r = ride(sec, (t, s) => {
    if (!set) { set = true; place(s, w); }
    const k = keys(t);
    if (s.skid > 0.35) { log.skid += 1 / 60; log.loose = null; } else if (log.skid && s.skid === 0 && log.loose === null) log.loose = t;
    if (k.back) { log.slip = Math.max(log.slip, Math.abs(s.slip) / Math.max(s.w, 1)); log.end = t; }
    if (log.turn === null && s.h[2] > 0) log.turn = t;
    return k;
  }, { only, board: BOARDS[id] });
  return { ...log, r, s: r.s };
}
const per = (g) => Object.fromEntries(BOARD_IDS.map((id) => [id, g(id)]));
const hard = (steer, tap) => (q) => (q < 0.75 ? { steer, back: true, crouch: tap && q > 0.25 && q < 0.38 } : {});
const plain = per((id) => move(id, 11, hard(1, false))), tapped = per((id) => move(id, 11, hard(1, true)));
const show = (m) => BOARD_IDS.map((id) => `${f(m[id].skid)} s`).join(' / ');
check('Harter S-Turn: der Fish rutscht, Shortboard und Longboard halten', plain.fish.skid > 0.15 && !plain.shortboard.skid && !plain.longboard.skid, show(plain));
check('Mit Tritt (Strg antippen) bricht auch das Shortboard aus', tapped.shortboard.skid > 0.2 && tapped.fish.skid >= tapped.shortboard.skid && tapped.longboard.skid < tapped.shortboard.skid, show(tapped));
const back = ['shortboard', 'fish'].map((id) => tapped[id].loose - tapped[id].end);
check('Nach dem Loslassen greift das Heck wieder', back.every((t) => t > 0 && t < 0.35) && ['shortboard', 'fish'].every((id) => tapped[id].s.status === 'ride'), back.map((t) => f(t, 2)).join(' / ') + ' s');
check('Das Rutschen bleibt unter 60 Grad', BOARD_IDS.every((id) => tapped[id].slip < 0.87), BOARD_IDS.map((id) => f(Math.asin(Math.min(1, tapped[id].slip)) * 57.3, 0)).join(' / ') + ' Grad');
const fat = move('fishdick', 11, hard(1, false)), tf = rideValues(BOARDS.fishdick);
check('Fish 3× dick: rutscht nicht mehr von selbst, bei Tempo weitere Bögen, trägt früher', !fat.skid && tf.carveG < T.fish.carveG * 0.8 && tf.slowV < T.fish.slowV * 0.6, `Querkraft ${f(tf.carveG)} statt ${f(T.fish.carveG)} m/s², ${f(tf.measured.vol * 1000, 0)} Liter`);
const spin = per((id) => move(id, 8, () => ({ steer: 1, back: true })).turn);
check('Longboard braucht länger zum Umdrehen, das Midlength liegt dazwischen', spin.longboard > spin.shortboard * 1.25 && spin.longboard < 2 && spin.midlength > spin.shortboard && spin.midlength < spin.longboard, BOARD_IDS.map((id) => f(spin[id], 2)).join(' / ') + ' s bis quer');
const edge = per((id) => { const r = move(id, 8, () => ({ steer: 1 }), 0.15); return r.s.lean; });
check('Longboard legt sich träger auf die Kante, das Midlength etwas träger', edge.longboard < edge.shortboard * 0.75 && edge.midlength < edge.shortboard && edge.midlength > edge.longboard, BOARD_IDS.map((id) => f(edge[id], 2)).join(' / ') + ' nach 0,15 s');
const speed = (id, w, only) => { const m = move(id, w, () => ({}), 1.0, only); return m.r.rows.at(-1).w; };
const slow = per((id) => speed(id, 4, 'weich')), fast = per((id) => speed(id, 13, 'steil'));
check('Langsam in weicher Welle: Longboard kommt zuerst in Fahrt, dann Midlength, dann Fish', slow.longboard > slow.midlength && slow.midlength > slow.fish && slow.fish > slow.shortboard, BOARD_IDS.map((id) => f(slow[id], 2)).join(' / ') + ' m/s nach 1 s, gestartet mit 4');
check('Schnell auf steiler Welle: Longboard verliert, Fish hält Tempo', fast.longboard < fast.shortboard && fast.fish > fast.shortboard, BOARD_IDS.map((id) => f(fast[id], 2)).join(' / ') + ' m/s nach 1 s, gestartet mit 13');

console.log('--- Ganze Wellen mit 90 ms Reaktionszeit ---');
// Wie in ride.mjs: Tasten nur an oder aus, Reaktion mit Streuung, Blick etwas voraus
function human(seed) {
  const a = new Autopilot({}), q = []; let cur = {}, next = 0, ps = null, r = seed * 7919; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  return (t, s) => {
    if (t >= next) {
      next = t + 0.045; const p = Object.create(s), k = 0.072, vs = ps === null ? 0 : (s.f.s - ps) / 0.045; ps = s.f.s;
      if (!s.air) { p.hf = s.hf + s.climb * s.f.up[1] / (s.wave.crestY(s.f.s, s.f.mx) + 0.3) * k; p.f = { ...s.f, s: s.f.s + vs * k }; }
      const i = a.read(p, 0.045); q.push([t + 0.063 + 0.054 * rnd(), { ...i, steer: i.steer < -0.3 ? -1 : i.steer > 0.3 ? 1 : 0 }]);
    }
    while (q.length && q[0][0] <= t) cur = q.shift()[1];
    return cur;
  };
}
for (const id of ALL) {
  const w = [1, 3, 5, 7, 9, 12, 13, 16].map((seed) => ride(60, human(seed), { seed, board: BOARDS[id] })), t = w.map((r) => r.t).sort((a, b) => a - b);
  const sum = (k) => w.reduce((n, r) => n + r.s[k], 0);
  check(`${BOARDS[id].name}: mit menschlicher Reaktionszeit fahrbar`, t[3] > (BOARDS[id].trial ? 35 : 45) && sum('cutbacks') >= 16, `${t.map((x) => f(x, 0)).join(' ')} s, ${sum('cutbacks')} Cutbacks, ${sum('airs')} Airs, ${sum('slides')} Rutscher`);
  if (id === 'shortboard') check('Shortboard rutscht im normalen Fahren nie von selbst', sum('slides') === 0, sum('slides') + ' Rutscher');
  const rows = w.flatMap((r) => r.rows);
  check(`${BOARDS[id].name}: keine unmöglichen Werte`, rows.every((r) => Number.isFinite(r.x + r.y + r.w + r.load) && r.w < 20 && r.y > -1.5 && r.y < 8), `max ${f(rows.reduce((m, r) => Math.max(m, r.w), 0))} m/s`);
}

// Wie in spot.mjs zählt die ruhige Linie. Mit Manövern sucht der Autopilot in Saint-Leu am Anfang die Tube und kommt dort je nach Swell mit keinem Brett heraus
console.log('--- Midlength an den echten Spots, im Stehen gestartet ---'); const LINIE = { tube: false, air: false, cutback: false };
const datei = (n) => { const b = readFileSync(new URL('../public/' + n, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
for (const S of Object.values(SPOTS).filter((o) => !o.gross)) {
  const sw = waehlen(JSON.parse(readFileSync(new URL(`../public/${S.datei}.json`, import.meta.url), 'utf8')), S.vorgabe), w = baueSpot(sw, { formen: leseFormen(datei(S.datei + '-formen.bin')), passung: S.passung });
  const los = (pilot) => {
    const s = new Surfer(w, BOARDS.midlength), a = new Autopilot(pilot); w.reset(); s.reset(); let i, n = 0, sprung = 0, p = null, v = 0, luft = false, heil = true;
    while (s.time < 90 && s.status === 'ride' && s.z > w.ende) { if (n++ % 4 === 0) i = a.read(s, 1 / 60); w.step(1 / 240); s.step(1 / 240, i); const q = Math.hypot(...s.v); if (p && !(luft && !s.air)) sprung = Math.max(sprung, Math.hypot(...s.p.map((c, k) => c - p[k])) - Math.max(q, v) / 240); p = [...s.p]; v = q; luft = s.air; heil &&= [...s.p, ...s.v, s.load].every(Number.isFinite); }
    return { weit: Math.min(1, s.z / w.ende) * 100, t: s.time, sprung, heil };
  };
  const m = los(LINIE), k = los({});
  check(`${S.name}: ganz durchgefahren, nichts springt`, m.weit > 95 && m.heil && k.heil && Math.max(m.sprung, k.sprung) < 0.25, `${f(m.weit, 0)} % der Welle in ${f(m.t, 0)} s, größter Sprung ${f(Math.max(m.sprung, k.sprung), 2)} m, mit Manövern ${f(k.weit, 0)} %`);
}
process.exit(bad ? 1 : 0);
