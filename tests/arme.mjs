// Bewegen sich Arme und Kopf wie bei einem Menschen? Fährt mit dem Autopiloten, misst Beschleunigungen in der Welt und Gelenkwinkel, ohne Bild
//   node tests/arme.mjs [zeig]      zeig: die schlimmsten Stellen mit Zeitpunkt
// Hände werden gegenüber ihrer Schulter gemessen, sonst zählte jede Kurve der Fahrt mit. 1 g = 9,81 m/s². Ein kräftig geschwungener Arm kommt auf 3 bis 5 g
import * as THREE from 'three';
import { Wave } from '../src/wave.js'; import { buildProfile } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot, PaddelPilot } from '../src/autopilot.js'; import { Ablauf } from '../src/ablauf.js'; import { Rig } from '../src/rig.js'; import { BOARDS } from '../src/boards.js'; import { Koerper, andersherum, eingabe } from '../src/pose.js'; import { skelett } from './skelett.mjs';
// Grenzen: Beim Fahren darf höchstens jedes 2000. Bild über 6 g liegen, das sind die härtesten Landungen. Der Kopf darf beim Aufsetzen bis 13 g, dort bremst das Brett in einem Bild um rund 6 m/s
// Beim Paddeln gibt es beim Eintauchen neben der Brettkante Spitzen bis 17 g
// Im Sitzen liegen die Hände auf dem Brett und gehen mit, wenn eine Welle es kippt. Das zählt nicht als Paddeln
const zeig = process.argv.includes('zeig'), P = buildProfile({}), dt = 1 / 60, G = 180 / Math.PI, UM = new THREE.Vector3(-1, 1, 1), LEER = { steer: 0, back: false, crouch: false }; let fehler = 0;
const ok = (gut, was, wert) => { if (!gut) fehler++; console.log(`${gut ? 'ok    ' : 'FEHLER'} ${was}  (${wert})`); }, teil = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))] ?? 0; };
for (const vorn of [1, -1]) {
  const wer = vorn > 0 ? 'Gesicht' : 'Rücken', M = {}, dazu = (n, w, wo) => (M[n] ??= []).push([w, wo]), nur = (n) => (M[n] ?? []).map((x) => x[0]), max = (n) => (M[n] ?? [[0]]).reduce((a, b) => (b[0] > a[0] ? b : a));
  for (const [seed, stehend] of [[3, true], [8, true], [3, false], [8, false]]) {
    const wave = new Wave(P), s = new Surfer(wave), lauf = new Ablauf(wave, s), pilot = new Autopilot(), pw = new PaddelPilot({ weg: 'innen' }), rig = new Rig(new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), new THREE.Group()), { wurzel, auge } = skelett(), k = new Koerper(wurzel, auge);
    lauf.setBoard(BOARDS.shortboard); k.setBrett(BOARDS.shortboard); wave.reset({ seed, laenge: stehend ? 400 : 170 }); if (stehend) lauf.stehend({ seed }); else lauf.start({ seed }); pilot.reset(); pw.reset(); rig.reset(); rig.vorn = vorn;
    const vor = {}, tempo = {}, acht = (n, p) => { let a = null; if (vor[n]) { const v = p.clone().sub(vor[n]).divideScalar(dt); if (tempo[n]) a = v.clone().sub(tempo[n]).length() / dt / 9.81; tempo[n] = v; } vor[n] = p.clone(); return a; }, neu = () => { for (const o of [vor, tempo]) for (const n in o) delete o[n]; }; let lage = null, seit = 9, war = false;
    for (let i = 0; i < 60 * (stehend ? 60 : 85); i++) {
      const m0 = lauf.modus, c = m0 === 'ride' ? pilot.read(s, dt) : null; for (let j = 0; j < 4; j++) lauf.step(dt / 4, () => pw.read(lauf.paddler, dt / 4), () => c ?? LEER); if (lauf.modus !== m0) { pilot.reset(); pw.reset(); }
      const see = lauf.modus === 'paddeln', oz = Math.round(lauf.wer.z / 64) * 64; if (lauf.sprung) { rig.schieben(lauf.sprung); lauf.sprung = 0; delete vor.kopf; delete tempo.kopf; } rig.see += ((see ? 1 : 0) - rig.see) * (1 - Math.exp(-dt / 0.4));
      if (see) rig.paddeln(dt, lauf.paddler, {}, oz, wave.time, lauf.muster); else rig.update(dt, s, c ?? LEER, oz, wave.time, null, lauf.muster);
      const e0 = eingabe(rig, see, s, lauf.paddler, wave.time), e = vorn < 0 ? andersherum(e0) : e0; k.update(dt, e); const R = rig.leib.clone(); if (vorn < 0) R.scale(UM); const w = (n) => k.b[n].p.clone().applyMatrix4(R);
      if (!see && s.status === 'wipeout') { neu(); lage = null; continue; } if (see && ['unten', 'tauchen'].includes(lauf.paddler.zustand)) { neu(); continue; }      // im Waschgang darf es wirbeln
      seit = !see && war && !s.air ? 0 : seit + dt; war = !see && s.air; const wo = `seed ${seed}, ${(i * dt).toFixed(2)} s, ${see ? lauf.paddler.zustand : s.air ? 'Luft' : s.inTube ? 'Tube' : 'Welle'}`, art = k.mix < 1 ? (see ? 'hinlegen' : 'aufstehen') : see ? (k.sitz > 0.05 ? 'sitzen' : 'liegen') : 'fahren';
      const kopf = rig.kopf.clone(); kopf.z += oz; const ak = acht('kopf', kopf); if (ak !== null && i > 60) { if (!see && k.mix >= 1) dazu('kopf', ak, wo); if (seit < 0.3) dazu('landung', ak, wo); }
      const q = new THREE.Quaternion().setFromRotationMatrix(rig.leib); if (lage && !see && k.mix >= 1 && i > 60) dazu('brett', q.angleTo(lage) * G, wo); lage = q;
      for (const n of ['l', 'r']) {
        const sch = w('upperarm_' + n), el = w('lowerarm_' + n), h = w('hand_' + n), a = acht(n, h.clone().sub(sch)), ae = acht('e' + n, el.clone().sub(sch)); if (i < 60) continue; if (a !== null) dazu(art, a, `${n === 'l' ? 'hintere' : 'vordere'} Hand, ${wo}`); if (ae !== null && art === 'fahren') dazu('ellbogen', ae, `${n}, ${wo}`);
        if (art === 'fahren') { const b = 180 - el.clone().sub(sch).angleTo(h.clone().sub(el)) * G; dazu('streck', b, wo); dazu('beuge', -b, wo);
          // Hand und Ellbogen im Rumpf? Achse vom Becken zum Hals, der Rumpf ist breiter als tief
          const u = w('pelvis'), o = w('neck_01'), d = o.clone().sub(u), l = d.length(); d.normalize(); const quer = w('upperarm_r').sub(w('upperarm_l')); quer.addScaledVector(d, -quer.dot(d)).normalize(); const tiefe = d.clone().cross(quer); for (const [p, r] of [[h, 0.04], [el, 0.04]]) { const x = p.clone().sub(u), t = x.dot(d); if (t < 0 || t > l * 0.92) continue; const f = Math.hypot(x.dot(quer) / (0.155 + r), x.dot(tiefe) / (0.10 + r)); dazu('rumpf', f < 1 ? (1 - f) * 14 : 0, `${n}, ${wo}`); } }
      }
    }
  }
  const z = (n) => `95 % ${teil(nur(n), 0.95).toFixed(1)} g, höchstens ${max(n)[0].toFixed(1)} g: ${max(n)[1] ?? ''}`, ueber = (n, g) => nur(n).filter((x) => x > g).length;
  ok(max('fahren')[0] < 10 && teil(nur('fahren'), 0.95) < 2.5 && ueber('fahren', 6) < nur('fahren').length / 2000, `${wer}: Hände beim Fahren ohne Ruck`, `${z('fahren')}, ${ueber('fahren', 6)} von ${nur('fahren').length} über 6 g`);
  ok(max('ellbogen')[0] < 10, `${wer}: Ellbogen beim Fahren ohne Ruck`, z('ellbogen'));
  ok(max('aufstehen')[0] < 12, `${wer}: Hände beim Aufstehen ohne Sprung`, z('aufstehen')); ok(M.hinlegen && max('hinlegen')[0] < 12, `${wer}: Hände beim Hinlegen ohne Sprung`, z('hinlegen'));
  ok(max('liegen')[0] < 17, `${wer}: Hände beim Paddeln ohne Sprung`, z('liegen'));
  ok(max('landung')[0] < 13, `${wer}: Kopf bei der Landung`, z('landung')); ok(max('kopf')[0] < 13, `${wer}: Kopf beim Fahren`, z('kopf')); ok(max('brett')[0] < 9, `${wer}: Das Brett springt nicht in eine neue Lage`, `höchstens ${max('brett')[0].toFixed(1)} Grad je Bild: ${max('brett')[1]}`);
  ok(-max('beuge')[0] > 35 && max('streck')[0] < 176, `${wer}: Ellbogen in seinen Grenzen`, `${(-max('beuge')[0]).toFixed(0)} bis ${max('streck')[0].toFixed(0)} Grad`); ok(max('rumpf')[0] < 4, `${wer}: Kein Arm im Rumpf`, `höchstens ${max('rumpf')[0].toFixed(1)} cm: ${max('rumpf')[1] ?? ''}`);
  if (zeig) for (const n of ['fahren', 'ellbogen', 'aufstehen', 'hinlegen', 'liegen', 'kopf', 'brett', 'rumpf']) console.log('  ', n, (M[n] ?? []).sort((a, b) => b[0] - a[0]).slice(0, 6).map((x) => `${x[0].toFixed(1)} (${x[1]})`).join(' | '));
}
console.log(fehler ? `${fehler} Fehler` : 'Alles in Ordnung'); process.exit(fehler ? 1 : 0);
