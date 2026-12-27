// Zappelt der Körper, wenn jemand mit Tasten fährt? Lenkt hart links und rechts, dazu Hocke im doppelten Takt, und misst, wie schnell sich Arme, Rumpf und Beine im Raum drehen
//   node tests/unruhe.mjs [Ordner mit src]      Ordner: ein anderer Stand zum Vergleich
// Mit dem Bauch zur Welle ist die Bewegung vom Nutzer abgenommen, darum ist sie der Maßstab: Mit dem Rücken zur Welle darf nichts deutlich unruhiger sein.
// Unter 100 Grad je Sekunde ist nichts Gezappel. Gemessen an echten Turns mit dem Rücken zur Welle (Grad je Sekunde, Mitte / 90 %): Arme 58 bis 85 / 169 bis 406, Rumpf 72 / 316
import * as THREE from 'three'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path'; import { skelett } from './skelett.mjs';
const O = pathToFileURL(resolve(process.argv[2] ?? new URL('..', import.meta.url).pathname) + '/src/').href, Q = (n) => import(O + n + '.js');
const { Wave } = await Q('wave'), { buildProfile } = await Q('profile'), { Surfer } = await Q('surfer'), { Autopilot } = await Q('autopilot'), { Ablauf } = await Q('ablauf'), { Rig } = await Q('rig'), { BOARDS } = await Q('boards'), { Koerper, ZURUECK, andersherum, eingabe } = await Q('pose');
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
// Beine mit dem Bauch zur Welle, wie der Nutzer sie am 27.12.2026 abgenommen hat (Mitte / 90 %, gemessen auf 2f405e2). Seit das Brett auf der Kante liegt (lage.js), sind sie dort ruhiger, der Maßstab bleibt aber der abgenommene
const BEINE = { 1: { 'hinterer Oberschenkel': [100, 231], 'vorderer Oberschenkel': [67, 139] }, 2: { 'hinterer Oberschenkel': [60, 126], 'vorderer Oberschenkel': [66, 120] } };
for (const hz of [1, 2]) {
  const a = fahre(1, hz), b = fahre(-1, hz); let arme = 0;
  for (const n in a) { const B = BEINE[hz][n] ?? [0, 0], [am, ae, bm, be] = [Math.max(B[0], teil(a[n], 0.5)), Math.max(B[1], teil(a[n], 0.9)), teil(b[n], 0.5), teil(b[n], 0.9)]; if (n.includes('arm')) arme += bm / am / 4; ok(be < 100 || (bm < am * 1.4 && be < ae * 1.3), `Tasten ${hz}-mal je Sekunde: ${n} mit dem Rücken zur Welle nicht unruhiger`, `${bm.toFixed(0)} / ${be.toFixed(0)} statt ${am.toFixed(0)} / ${ae.toFixed(0)} Grad je Sekunde`); if (n === 'Rumpf') ok(be < 320, `Tasten ${hz}-mal je Sekunde: Rumpf nicht schneller als in echt`, `90 % unter ${be.toFixed(0)} Grad je Sekunde`); }
  ok(arme < 1.15, `Tasten ${hz}-mal je Sekunde: beide Arme zusammen`, `${arme.toFixed(2)}-mal so schnell wie mit dem Bauch zur Welle`);
}
// Aus den eigenen Augen mit dem Rücken zur Welle rückt das Becken nur fürs Bild zurück (becken in pose.js). Die Rechnung darf davon nichts merken, die Füße auch nicht, und die Hose bleibt aus dem Bild
if (ZURUECK) {
  const bau = () => { const { wurzel, auge } = skelett(), k = new Koerper(wurzel, auge); k.setBrett(BOARDS.shortboard); return k; }, A = bau(), C = bau(), FUSS = ['foot_l', 'foot_r', 'ball_r'], stand = (k) => k.folge.map((b) => [...b.o.quaternion.toArray(), ...b.o.position.toArray()]).flat();
  const wave = new Wave(P), s = new Surfer(wave), lauf = new Ablauf(wave, s), pilot = new Autopilot(), rig = new Rig(new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), new THREE.Group()), a = 39 * Math.PI / 180, b = Math.atan(Math.tan(a) * 1.6), null0 = new THREE.Vector3(); let fuss = 0, zurueck = 0, fremd = 0, alle = 0; const hose = [[], []];
  const los = (x) => { lauf.stehend({ seed: x }); pilot.reset(); rig.reset(); rig.vorn = -1; A.neu(); C.neu(); }; lauf.setBoard(BOARDS.shortboard); wave.reset({ seed: 3, laenge: 400 }); los(3);
  for (let i = 0; i < 60 * 40; i++) {
    let c = pilot.read(s, dt); if (i > 1200 && s.f.s <= -4 && s.f.s >= -22) { const x = Math.sin(i * dt * 2 * Math.PI); c = { steer: x > 0.25 ? 1 : x < -0.25 ? -1 : 0, crouch: Math.sin(i * dt * 4 * Math.PI + 1) > 0.2, back: false }; }
    for (let j = 0; j < 4; j++) lauf.step(dt / 4, () => ({}), () => c); if (lauf.modus !== 'ride' || s.status === 'wipeout') { los(3 + i); continue; }
    const oz = Math.round(lauf.wer.z / 64) * 64; if (lauf.sprung) { rig.schieben(lauf.sprung); lauf.sprung = 0; } rig.update(dt, s, c, oz, wave.time, null, lauf.muster); const neu = () => andersherum(eingabe(rig, false, s, lauf.paddler, wave.time));
    A.update(dt, neu()); C.update(dt, neu()); const soll = stand(C), f0 = FUSS.map((n) => C.b[n].p.clone()); rig.cam.updateMatrixWorld(true); const Z = rig.cam.matrixWorld.clone().invert().multiply(rig.leib).scale(new THREE.Vector3(-1, 1, 1));
    // So weit ragt ein Bein über dem Knie ins Bild, in Metern. Dicke von Oberschenkel und Hose 10 cm
    const rein = (k) => Math.max(...['l', 'r'].flatMap((n) => [0, 0.25, 0.5, 0.75, 1].map((q) => { const p = k.b['thigh_' + n].p.clone().lerp(k.b['calf_' + n].p, q).applyMatrix4(Z), z = -p.z; return z < 0.02 ? -1 : Math.min(p.y * Math.cos(a) + z * Math.sin(a), z * Math.sin(b) - Math.abs(p.x) * Math.cos(b)) + 0.10; })));
    alle++; hose[0].push(rein(A)); A.becken(ZURUECK); hose[1].push(rein(A)); FUSS.forEach((n, j) => { fuss = Math.max(fuss, A.b[n].p.distanceTo(f0[j])); });
    if (i % 5 === 0) { A.becken(null0); zurueck = Math.max(zurueck, ...stand(A).map((x, j) => Math.abs(x - soll[j]))); } fremd = Math.max(fremd, A.lokal && C.lokal ? Math.max(...Object.keys(C.lokal).map((n) => 1 - Math.abs(A.lokal[n].dot(C.lokal[n])))) : 0);
  }
  const rate = (l) => 100 * l.filter((x) => x > 0).length / alle;
  ok(fuss < 1e-3, 'Eigene Augen: Die Füße bleiben auf dem Brett stehen, wenn das Becken zurückrückt', `höchstens ${(fuss * 1000).toFixed(2)} mm`);
  ok(zurueck < 1e-6 && fremd < 1e-9, 'Eigene Augen: Von außen steht wieder genau der gerechnete Körper da', `Abweichung ${zurueck.toExponential(1)}, ${fremd.toExponential(1)}`);
  // Nach harten Landungen ist das Auge nur 60 cm über dem Deck, da gehört das vordere Bein samt Fuß kurz ins Bild
  ok(rate(hose[1]) < 5 && teil(hose[1], 0.97) < 0.02, 'Eigene Augen: Oberschenkel und Hose bleiben aus dem Bild', `${rate(hose[1]).toFixed(0)} % der Bilder am Rand, höchstens ${(100 * teil(hose[1], 1)).toFixed(0)} cm. Ohne Zurückrücken ${rate(hose[0]).toFixed(0)} %, ${(100 * teil(hose[0], 1)).toFixed(0)} cm`);
}
console.log(fehler ? `${fehler} Fehler` : 'Alles in Ordnung'); process.exit(fehler ? 1 : 0);
