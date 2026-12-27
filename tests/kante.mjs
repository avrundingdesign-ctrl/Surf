// node tests/kante.mjs [uebung|saint-leu|pipeline|uluwatu|bretter]     Lage des Bretts auf der Welle (lage.js)
// Geprüft wird: Beim Hochfahren und Höhehalten steckt die Kante auf der Wandseite im Wasser, die Nase nie. Nichts springt, auch nicht bei schnellen Tasten. Und die Fahrt selbst weiß nichts davon
import { readFileSync } from 'node:fs'; import * as THREE from 'three'; import { Wave } from '../src/wave.js'; import { buildProfile, leseFormen } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot } from '../src/autopilot.js';
import { BOARDS, shape } from '../src/boards.js'; import { SPOTS, baueSpot, verlege, waehlen } from '../src/spot.js'; import { Rig } from '../src/rig.js'; import { Lage, liegend, stelle, woelbung } from '../src/lage.js'; import { chop } from '../src/water.js';

const nur = process.argv[2], G = 180 / Math.PI, DT = 1 / 240; let bad = 0; const check = (n, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${n}  (${info})`); if (!ok) bad++; };
const lies = (n) => { const b = readFileSync(new URL('../public/' + n, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, V = (a) => new THREE.Vector3(...a), mitte = (q, p = 0.5) => q.length ? q.slice().sort((a, b) => a - b)[Math.min(q.length - 1, Math.floor(q.length * p))] : NaN;
const P = buildProfile(), bauer = (id) => { if (id === 'uebung') return (seed) => new Wave(P, { seed, laenge: 260 }); const S = SPOTS[id], D = verlege(JSON.parse(readFileSync(new URL('../public/' + S.datei + '.json', import.meta.url))), S), f = leseFormen(lies(S.datei + '-formen.bin')), sw = waehlen(D, S.vorgabe); return () => baueSpot(sw, { formen: f, passung: S.passung, rinne: S.rinne }); };

// Eine Fahrt. hand(t): Tasten statt Autopilot oder null. bild: mit Kamera und Brett, sonst nur die Fahrt
function fahrt(w, seed, brett, hand, sek, bei, bild = true) {
  const s = new Surfer(w, BOARDS[brett]), rig = new Rig(new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), new THREE.Group()), ap = new Autopilot(); w.reset?.({ seed, laenge: 260 }); s.reset(); let hf = s.hf;
  for (let i = 0; i < 240 * sek && s.status === 'ride'; i++) { const c = hand?.(i * DT) ?? ap.read(s, DT); w.step(DT); s.step(DT, c); if (i % 4 !== 3) continue; if (bild) rig.update(1 / 60, s, c, 0, w.time, null, [0, 0]); bei?.(s, rig, (s.hf - hf) * 60, i * DT); hf = s.hf; }
  return [s.p, s.v, s.w, s.lean, s.side].flat().join();
}
const TASTEN = { ruhig: null, hoch: (t) => (t > 3 && t % 4 < 0.7 ? { steer: -1, back: false, crouch: false } : null), wild: (t) => (t > 2 ? { steer: [-1, 1, 0, 1, -1, 0, -1][Math.floor(t / 0.17) % 7], back: Math.floor(t / 0.41) % 3 === 0, crouch: Math.floor(t / 0.29) % 2 === 0 } : null) };

function pruefe(id, brett = 'shortboard') {
  const bau = bauer(id), B = BOARDS[brett], F = shape(B), hoch = [], halt = [], taste = [], flach = [], turn = [], nase = [], heck = [], hinten = []; let ruck = 0, tempo = 0, altR = 0, altT = 0;
  for (const [art, hand] of Object.entries(TASTEN)) for (const seed of id === 'uebung' ? [1, 2, 3, 4] : [1]) { let vor = null, vorT = null, luft = 9;
    fahrt(bau(seed), seed, brett, hand, 24, (s, rig, steigt, t) => {
      const m = rig.board.matrix.elements, bx = V([m[0], m[1], m[2]]), by = V([m[4], m[5], m[6]]), vorn = V([-m[8], -m[9], -m[10]]), o = V([m[12], m[13], m[14]]), n = V(s.nb), p = V(s.p);
      const see = (d, r) => { const { u, z, f } = stelle(s, d, r), w = s.wave; return chop(f.x + w.versatz(u, f.s, f.mx), w.seite * z, w.time, 0, w.wind.basis) + (w.windsee(f, u)?.() ?? 0); };      // Seegang wie im Shader
      // Punkt des Bretts (x quer, y hoch, d nach vorn) über dem Wasser, m
      const ueber = (x, y, d) => { const q = o.clone().addScaledVector(bx, x).addScaledVector(by, y).addScaledVector(vorn, d); q.sub(p); return q.dot(n) - woelbung(s, q.dot(V(s.h)), q.dot(V(s.right))) - see(q.dot(V(s.h)), q.dot(V(s.right))); };
      luft = s.air ? 0 : luft + 1 / 60;
      const kipp = rig.lage.kipp, alt = s.lean * (0.42 + 0.24 * s.weight);      // alt: So kippte es bis zum 28.12.2026, nur mit der Taste. Das hat der Nutzer abgenommen, ruckartiger darf es nicht sein
      if (vor && !s.air && luft > 1) { const T = (kipp - vor.k) * 60, A = (alt - vor.a) * 60; tempo = Math.max(tempo, Math.abs(T)); altT = Math.max(altT, Math.abs(A)); if (vorT !== null) { ruck = Math.max(ruck, Math.abs(T - vorT[0]) * 60); altR = Math.max(altR, Math.abs(A - vorT[1]) * 60); } vorT = [T, A]; } else vorT = null; vor = { a: alt, k: kipp };
      if (s.air || luft < 0.5 || t < 1.5 || s.f.white > 0.3) return; const steil = Math.acos(Math.min(1, s.f.n[1])) * G, W = B.width / 2, wand = s.right[1] > 0 ? 1 : -1;
      const nl = ueber(0, F.rocker(0.97), 0.51 * B.length); nase.push(nl); if (process.env.ZEIG && nl < 0.01) console.log('   Nase', (nl * 100).toFixed(1), art, seed, t.toFixed(2), 'hf', s.hf.toFixed(2), 'heb', rig.lage.heb.toFixed(2), 'gewölbt', woelbung(s, 0.52 * B.length).toFixed(3), 'nach Luft', luft.toFixed(1), 'kipp', kipp.toFixed(2), 'seit', rig.lag?.r?.t); heck.push(ueber(0, F.rocker(0.08) + 0.3 * B.thick, -0.38 * B.length));
      if (Math.abs(s.lean) > 0.7) { turn.push(Math.abs(kipp) * G); const x = Math.sign(kipp); hinten.push(-Math.min(...[0.05, 0.1, 0.16].map((q) => ueber(x * F.width(q) / 2, F.rocker(q), (q - 0.46) * B.length)))); } if (steil < 15) return; const an = (x) => -Math.min(ueber(x * W, 0, 0), ueber(x * 0.98 * W, 0, -0.25), ueber(x * 0.92 * W, F.rocker(0.21), -0.46)), k = [an(wand), wand * kipp * G, an(-wand)];
      if (art === 'hoch' && hand(t)) { if (t % 4 > 0.25) taste.push(k); } else if (art === 'ruhig') (steigt > 0.24 ? hoch : steigt > -0.24 ? halt : flach).push(k);
    }); }
  const z = (q) => `${(mitte(q.map((k) => k[0])) * 100).toFixed(1)} cm (${(mitte(q.map((k) => k[0]), 0.1) * 100).toFixed(0)} bis ${(mitte(q.map((k) => k[0]), 0.9) * 100).toFixed(0)}), ${mitte(q.map((k) => k[1])).toFixed(0)} Grad zur Wand, andere Kante ${(-mitte(q.map((k) => k[2])) * 100).toFixed(0)} cm darüber`;
  const N = `${id === 'uebung' ? 'Übungswelle' : SPOTS[id].name.split(',')[0]}, ${B.name}`;
  check(`${N}: Beim Hochfahren steckt die Kante auf der Wandseite im Wasser`, mitte(hoch.map((k) => k[0])) > (brett === 'fishdick' ? 0.01 : 0.03) && mitte(hoch.map((k) => k[1])) > 7, z(hoch)); check(`${N}: Mit der Taste nach oben greift sie`, mitte(taste.map((k) => k[0])) > (brett === 'shortboard' ? 0.03 : 0.01), z(taste)); if (halt.length > 40) console.log(`       Höhe halten: ${z(halt)}`);
  check(`${N}: Die Nase taucht nie ein`, mitte(nase, 0.001) > -0.01, `mindestens ${(mitte(nase, 0) * 100).toFixed(1)} cm Luft, in der Mitte ${(mitte(nase) * 100).toFixed(0)}, Heck oben ${(mitte(heck) * 100).toFixed(0)} cm (${(mitte(heck, 0.05) * 100).toFixed(0)} bis ${(mitte(heck, 0.95) * 100).toFixed(0)})`);
  check(`${N}: Im Turn liegt es auf der Kante, und nichts springt`, mitte(turn, 0.9) > 22 && mitte(turn, 1) < 55 && tempo < altT * 1.15 && ruck < altR * 1.1, `Turns ${mitte(turn).toFixed(0)}, höchstens ${mitte(turn, 1).toFixed(0)} Grad, Heck ${(mitte(hinten) * 100).toFixed(1)} cm (${(mitte(hinten, 0.1) * 100).toFixed(0)} bis ${(mitte(hinten, 0.9) * 100).toFixed(0)}) im Wasser, kippt mit höchstens ${(tempo * G).toFixed(0)} Grad/s, vorher ${(altT * G).toFixed(0)}, Ruck ${ruck.toFixed(0)} rad/s², vorher ${altR.toFixed(0)}`);
}
if (!nur || nur === 'bretter') for (const b of ['fish', 'midlength', 'longboard', 'fishdick']) pruefe('uebung', b);
for (const id of ['uebung', 'saint-leu', 'pipeline', 'uluwatu']) if (!nur || nur === id) pruefe(id);
if (!nur || nur === 'uebung') {
  const a = [1, 2, 3].map((seed) => fahrt(bauer('uebung')(seed), seed, 'shortboard', TASTEN.wild, 12, null, true)), b = [1, 2, 3].map((seed) => fahrt(bauer('uebung')(seed), seed, 'shortboard', TASTEN.wild, 12, null, false)); check('Die Fahrt weiß nichts von der Lage', a.join() === b.join(), 'mit und ohne Bild auf die Zahl gleich');
  const w = bauer('uebung')(2), s = new Surfer(w, BOARDS.shortboard); s.reset(); s.step(DT, { steer: 0, back: false, crouch: false }); Object.assign(s, { lean: 0.7, side: 11, load: 14, weight: 0.4 }); const r = new Lage().step(DT, s).kipp; s.lean *= -1; s.side *= -1; check('Links und rechts legt es sich gleich weit', Math.abs(r + new Lage().step(DT, s).kipp) < 1e-9 && r > 0.2, `${(r * G).toFixed(1)} Grad`);
}
if (!nur || nur === 'bretter') { const t = Object.values(BOARDS).map((b) => [b.name, (liegend(b) + b.thick / 2) * 100, -liegend(b) * 100]); check('Im Liegen steht das Wasser beim Shortboard an der Kante, die anderen schwimmen höher', t[0][1] > 1 && t[0][1] < 3 && t.slice(1).every((q) => q[1] > t[0][1]), t.map((q) => `${q[0]} ${q[1].toFixed(1)} cm Deck über dem Wasser`).join(', ')); }
process.exit(bad ? 1 : 0);
