// Zappelt der Körper, wenn jemand mit Tasten fährt? Lenkt hart links und rechts, dazu Hocke im doppelten Takt, und misst, wie schnell sich Arme, Rumpf und Beine im Raum drehen
//   node tests/unruhe.mjs [Ordner mit src]      Ordner: ein anderer Stand zum Vergleich
// Mit dem Bauch zur Welle ist die Bewegung vom Nutzer abgenommen, darum ist sie der Maßstab: Mit dem Rücken zur Welle darf nichts deutlich unruhiger sein.
// Unter 100 Grad je Sekunde ist nichts Gezappel. Gemessen an echten Turns mit dem Rücken zur Welle (Grad je Sekunde, Mitte / 90 %): Arme 58 bis 85 / 169 bis 406, Rumpf 72 / 316
import * as THREE from 'three'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path'; import { skelett } from './skelett.mjs';
const O = pathToFileURL(resolve(process.argv[2] ?? new URL('..', import.meta.url).pathname) + '/src/').href, Q = (n) => import(O + n + '.js');
const { Wave } = await Q('wave'), { buildProfile } = await Q('profile'), { Surfer } = await Q('surfer'), { Autopilot } = await Q('autopilot'), { Ablauf } = await Q('ablauf'), { Rig } = await Q('rig'), { BOARDS } = await Q('boards'), { Koerper, Schulterblick, andersherum, eingabe } = await Q('pose');
const dt = 1 / 60, G = 180 / Math.PI, UM = new THREE.Vector3(-1, 1, 1), P = buildProfile({}), TEILE = { 'vorderer Oberarm': ['upperarm_r', 'lowerarm_r'], 'vorderer Unterarm': ['lowerarm_r', 'hand_r'], 'hinterer Oberarm': ['upperarm_l', 'lowerarm_l'], 'hinterer Unterarm': ['lowerarm_l', 'hand_l'], Rumpf: ['pelvis', 'neck_01'], Becken: ['thigh_l', 'thigh_r'], 'hinterer Oberschenkel': ['thigh_l', 'calf_l'], 'vorderer Oberschenkel': ['thigh_r', 'calf_r'] }; let fehler = 0;
const ok = (gut, was, wert) => { if (!gut) fehler++; console.log(`${gut ? 'ok    ' : 'FEHLER'} ${was}  (${wert})`); }, teil = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))] ?? 0; };
function fahre(vorn, hz) {
  const M = Object.fromEntries(Object.keys(TEILE).map((n) => [n, []]));
  for (const seed of [3, 8, 21]) {
    const wave = new Wave(P), s = new Surfer(wave), lauf = new Ablauf(wave, s), pilot = new Autopilot(), rig = new Rig(new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), new THREE.Group()), { wurzel, auge } = skelett(), k = new Koerper(wurzel, auge); let alt = [];
    const los = (x) => { lauf.stehend({ seed: x }); pilot.reset(); rig.reset(); rig.vorn = vorn; alt = []; }; lauf.setBoard(BOARDS.shortboard); k.setBrett(BOARDS.shortboard); wave.reset({ seed, laenge: 400 }); los(seed);
    for (let i = 0; i < 60 * 30; i++) {
      let c = pilot.read(s, dt); const t = i * dt, x = Math.sin(t * 2 * Math.PI * hz); if (s.f.s <= -4 && s.f.s >= -22) c = { steer: x > 0.25 ? 1 : x < -0.25 ? -1 : 0, crouch: Math.sin(t * 4 * Math.PI * hz + 1) > 0.2, back: false };      // zu nah an der Lippe oder zu weit davor fährt der Autopilot zurück
      for (let j = 0; j < 4; j++) lauf.step(dt / 4, () => ({}), () => c); if (lauf.modus !== 'ride' || s.status === 'wipeout') { los(seed + i); k.neu(); continue; }
      const oz = Math.round(lauf.wer.z / 64) * 64; if (lauf.sprung) { rig.schieben(lauf.sprung); lauf.sprung = 0; } rig.update(dt, s, c, oz, wave.time, null, lauf.muster); const e = eingabe(rig, false, s, lauf.paddler, wave.time); k.update(dt, vorn < 0 ? andersherum(e) : e); if (i % 4) continue;
      const R = rig.leib.clone(); if (vorn < 0) R.scale(UM); const w = (n) => k.b[n].p.clone().applyMatrix4(R), o = {}; for (const [n, [a, b]] of Object.entries(TEILE)) o[n] = w(b).sub(w(a)).normalize();
      // über vier Messungen gemittelt, wie bei den Videos
      alt.push(o); if (alt.length > 3 && i > 120) { const f = alt.slice(-4); for (const n in M) M[n].push(f[0][n].clone().add(f[1][n]).normalize().angleTo(f[2][n].clone().add(f[3][n]).normalize()) * G / (8 * dt)); }
    }
  }
  return M;
}
for (const hz of [1, 2]) {
  const a = fahre(1, hz), b = fahre(-1, hz); let arme = 0;
  for (const n in a) { const [am, ae, bm, be] = [teil(a[n], 0.5), teil(a[n], 0.9), teil(b[n], 0.5), teil(b[n], 0.9)]; if (n.includes('arm')) arme += bm / am / 4; ok(be < 100 || (bm < am * 1.4 && be < ae * 1.3), `Tasten ${hz}-mal je Sekunde: ${n} mit dem Rücken zur Welle nicht unruhiger`, `${bm.toFixed(0)} / ${be.toFixed(0)} statt ${am.toFixed(0)} / ${ae.toFixed(0)} Grad je Sekunde`); if (n === 'Rumpf') ok(be < 320, `Tasten ${hz}-mal je Sekunde: Rumpf nicht schneller als in echt`, `90 % unter ${be.toFixed(0)} Grad je Sekunde`); }
  ok(arme < 1.15, `Tasten ${hz}-mal je Sekunde: beide Arme zusammen`, `${arme.toFixed(2)}-mal so schnell wie mit dem Bauch zur Welle`);
}
// Aus den eigenen Augen mit dem Rücken zur Welle: Die Schulter bleibt neben dem Blick, der Arm in der unteren linken Ecke, nichts davon zuckt. x rechts, y hoch, z nach vorn von der Kamera aus
if (Schulterblick) for (const hz of [0, 1]) {
  const M = { upperarm_r: [], lowerarm_r: [], hand_r: [] }, wege = [];
  for (const seed of [3, 8]) {
    const wave = new Wave(P), s = new Surfer(wave), lauf = new Ablauf(wave, s), pilot = new Autopilot(), rig = new Rig(new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), new THREE.Group()), { wurzel, auge } = skelett(), k = new Koerper(wurzel, auge), sb = new Schulterblick(); let vor = null, seit = 0;
    const los = (x) => { lauf.stehend({ seed: x }); pilot.reset(); rig.reset(); rig.vorn = -1; k.neu(); sb.neu(); vor = null; seit = 0; }; lauf.setBoard(BOARDS.shortboard); k.setBrett(BOARDS.shortboard); wave.reset({ seed, laenge: 400 }); los(seed);
    for (let i = 0; i < 60 * 30; i++) {
      let c = pilot.read(s, dt); const t = i * dt, x = Math.sin(t * 2 * Math.PI * hz); if (hz && s.f.s <= -4 && s.f.s >= -22) c = { steer: x > 0.25 ? 1 : x < -0.25 ? -1 : 0, crouch: Math.sin(t * 4 * Math.PI * hz + 1) > 0.2, back: false };
      for (let j = 0; j < 4; j++) lauf.step(dt / 4, () => ({}), () => c); if (lauf.modus !== 'ride' || s.status === 'wipeout') { los(seed + i); continue; }
      const oz = Math.round(lauf.wer.z / 64) * 64; if (lauf.sprung) { rig.schieben(lauf.sprung); lauf.sprung = 0; } rig.update(dt, s, c, oz, wave.time, null, lauf.muster); const e = andersherum(eingabe(rig, false, s, lauf.paddler, wave.time)); sb.halte(k, e, rig, dt, k.mix >= 1); k.update(dt, e); if ((seit += dt) < 1) continue;
      const o = {}; for (const n in M) { o[n] = sb.ort(k, n); M[n].push(o[n]); } if (vor) { const w = o.hand_r.distanceTo(vor); wege.push(w * 100); } vor = o.hand_r.clone();
    }
  }
  const g = (n, a, p) => teil(M[n].map((x) => x[a]), p), wer = hz ? `Tasten ${hz}-mal je Sekunde` : 'Autopilot', cm = (x) => (100 * x).toFixed(0);
  // Im Bild ist, was weniger als 39 Grad unter der Mitte liegt. Die Schulter liegt neben oder hinter der Kamera
  ok(g('upperarm_r', 'z', 0.99) < 0.06 && g('upperarm_r', 'y', 0.99) < -0.10, `Eigene Augen, ${wer}: Schulter nicht im Bild`, `höchstens ${cm(g('upperarm_r', 'z', 0.99))} cm vor und ${cm(-g('upperarm_r', 'y', 0.99))} cm unter der Kamera`);
  ok(g('lowerarm_r', 'y', 0.99) < -0.22, `Eigene Augen, ${wer}: Ellbogen klappt nicht hoch`, `mindestens ${cm(-g('lowerarm_r', 'y', 0.99))} cm unter der Kamera`);
  ok(g('hand_r', 'x', 0.99) < 0 && g('hand_r', 'y', 0.99) < -0.12 && g('hand_r', 'y', 0.5) > -0.36, `Eigene Augen, ${wer}: Hand unten links im Bild`, `rechts ${cm(g('hand_r', 'x', 0.01))} bis ${cm(g('hand_r', 'x', 0.99))}, hoch ${cm(g('hand_r', 'y', 0.01))} bis ${cm(g('hand_r', 'y', 0.99))} cm`);
  ok(teil(wege, 0.95) < 2 && teil(wege, 1) < 6, `Eigene Augen, ${wer}: Hand zuckt nicht`, `95 % unter ${teil(wege, 0.95).toFixed(1)}, höchstens ${teil(wege, 1).toFixed(1)} cm je Bild`);
}
console.log(fehler ? `${fehler} Fehler` : 'Alles in Ordnung'); process.exit(fehler ? 1 : 0);
