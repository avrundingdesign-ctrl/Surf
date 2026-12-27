// Kopf und Körper: Die Kamera sitzt auf federnden Beinen, legt sich in Turns und schaut voraus
import * as THREE from 'three';
import { clamp, lerp, smooth } from './profile.js';
import { chop, ruecken } from './water.js';
import { TUNE } from './surfer.js';
import { RUHIG } from './tauchgang.js';
import { ALT, Lage, liegend } from './lage.js';

const vor = new THREE.Vector3();
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const spring = (o, k, target, w, dt) => { const v = k + 'V'; const a = (target - o[k]) * w * w - 2 * w * o[v]; o[v] += a * dt; o[k] += o[v] * dt; };

const LEASH = 1.9;      // vom Knöchel bis zum Heck, m
export class Rig {
  // leib: Raum, in dem die Haltung gerechnet wird. Das ist das Brett, nur beim Durchtauchen der Körper selbst
  constructor(camera, board) { this.seite = this.vorn = 1;      // vorn: -1 = Rücken zur Welle
    this.spiegel = new THREE.Vector4(0, 1, 0, 0); this.leib = board.matrix; this.cam = camera; this.board = board; this.lage = new Lage(); this.eben = new THREE.Quaternion(); this.reset(); }
  reset() {
    Object.assign(this, { yaw: 0.2, yawV: 0, pitch: -0.2, pitchV: 0, roll: 0, rollV: 0, fov: 78, fovV: 0, back: 0, allein: 0, hub: 0, flight: 0, frei: 0, freiV: 0, first: true, tumble: 0, um: 0, see: this.see ?? 0, rest: new THREE.Vector3(), auge: null, art: null, unter: 0, kopf: new THREE.Vector3(0, 1.4, 0), schau: [0, 0], leine: null, leib: this.board.matrix, sanft: null, lag: null });
    this.body = new THREE.Vector3(0, 1, 0); this.bodyV = new THREE.Vector3(); this.lage.neu();
  }
  // Beim Aufstehen und Hinlegen sitzt der Kopf plötzlich anders. Der Unterschied klingt weich ab
  uebergang(art, eye, oz, dt) {
    if (this.art && this.art !== art && this.auge) this.rest.set(this.auge.x - eye.x, this.auge.y - eye.y, this.auge.z - oz - eye.z);
    this.art = art; this.rest.multiplyScalar(Math.exp(-dt / 0.17)); eye.add(this.rest); this.auge = { x: eye.x, y: eye.y, z: eye.z + oz };
  }
  // Dasselbe fürs Brett: Beim Hinlegen läge es sonst in einem Bild bis zu 36 Grad anders, beim Aufstehen 12 cm daneben
  wechsel(art, oz, dt) {
    const M = this.board.matrix, p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), a = this.lag; M.decompose(p, q, s); p.z += oz; let r = a?.r ?? null;
    if (a && a.art !== art && a.p.distanceTo(p) < 1.5) r = { p: a.p.clone().sub(p), q: a.q.clone().multiply(q.clone().invert()), t: 0 }; else if (r) { r.t += dt; if (r.t > 0.8) r = null; }
    if (r) { const k = (1 + 13 * r.t) * Math.exp(-13 * r.t); p.addScaledVector(r.p, k); q.premultiply(new THREE.Quaternion().slerp(r.q, k)); M.compose(p.clone().setZ(p.z - oz), q, s); }
    this.lag = { art, p, q, r };
  }
  // Absprung und Landung: In der Rechnung liegt das Brett sofort in der neuen Lage, bis zu 30 Grad in einem Bild. Zu sehen ist, wie es sich hineindreht und der Kopf nachgibt.
  // Im ersten Bild geht alles weiter wie bisher, im zweiten ist auch das neue Tempo bekannt, dann klingt der Unterschied in Ort und Tempo aus. Nur Bild, die Fahrt weiß nichts davon
  weich(dt, luft, eye, oz) {
    const M = this.board.matrix, p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), Z = (v) => v.clone().setZ(v.z + oz); M.decompose(p, q, s); const roh = { luft, p: Z(p), q: q.clone(), e: Z(eye), eben: this.eben.clone() }, a = this.sanft;
    if (!a) { this.sanft = { roh, zeig: roh, v: null, x: [], t: 9 }; return; }
    if (dt > 0) {
      const v = (n, o) => roh[n].clone().sub(o[n]).divideScalar(dt), knick = roh.eben.angleTo(a.roh.eben) > 0.12;      // springt die Fläche unter dem Brett? Die Schräglage zählt nicht mit, die hat ihre eigene Feder (lage.js)
      if (roh.e.distanceTo(a.roh.e) > 1.2) { a.x = []; a.t = 9; a.v = null; }                                      // in der Wiederholung gesprungen
      else if ((luft !== a.roh.luft || knick) && a.v) { const wie = (n) => a.zeig[n].clone().addScaledVector(a.v[n], dt).sub(roh[n]); a.x = { p: wie('p'), e: wie('e'), q: a.zeig.q.clone().multiply(roh.q.clone().invert()), alt: a.v, vp: null, ve: null }; a.t = 0; }
      else if (a.t < 1) { if (!a.x.ve) { a.x.vp = a.x.alt.p.clone().sub(v('p', a.roh)).clampLength(0, 7); a.x.ve = a.x.alt.e.clone().sub(v('e', a.roh)).clampLength(0, 7); a.x.w = clamp(80 / (2 * a.x.ve.length() + 1e-3), 7.5, 11); } a.t += dt; }      // je härter der Aufprall, desto länger federt der Kopf aus
    }
    const zeig = { p: roh.p.clone(), q: roh.q.clone(), e: roh.e.clone() };
    if (a.t < 1) { const x = a.x, aus = (o, w, r, u) => o.addScaledVector(r, (1 + w * a.t) * Math.exp(-w * a.t)).addScaledVector(u ?? r, u ? a.t * Math.exp(-w * a.t) : 0); aus(zeig.p, 26, x.p, x.vp); aus(zeig.e, x.w ?? 11, x.e, x.ve); zeig.q.premultiply(new THREE.Quaternion().slerp(x.q, (1 + 24 * a.t) * Math.exp(-24 * a.t)));
      M.compose(zeig.p.clone().setZ(zeig.p.z - oz), zeig.q, s); eye.set(zeig.e.x, zeig.e.y, zeig.e.z - oz); }
    if (dt > 0) { a.v = { p: zeig.p.clone().sub(a.zeig.p).divideScalar(dt), e: zeig.e.clone().sub(a.zeig.e).divideScalar(dt) }; a.roh = roh; a.zeig = zeig; }
  }
  // Blick mit der Maus: kommt auf den Blick des Spiels obendrauf und klingt nach dem Loslassen aus. Ohne Maus ändert sich nichts.
  // Wer nach unten schaut, beugt den Kopf vor: das Auge wandert ein Stück nach vorn
  umsehen(dt, eye, y, pi) {
    const m = this.maus ?? { an: false, x: 0, y: 0 }, s = this.schau, mx = m.x * this.seite, k = 1 - Math.exp(-dt / (m.an ? 0.045 : 0.20)); s[0] += ((m.an ? mx : 0) - s[0]) * k; s[1] += ((m.an ? m.y : 0) - s[1]) * k; if (!m.an && Math.abs(s[0]) + Math.abs(s[1]) < 1e-4) s[0] = s[1] = 0;
    if (!s[0] && !s[1]) return [y, pi]; const p = clamp(pi + s[1], Math.min(pi, -1.32), Math.max(pi, 1.2)), vor = 0.075 * smooth(0.35, 1.25, -p) * smooth(0, 0.5, -s[1]); y += s[0]; eye.x += Math.sin(y) * vor; eye.z -= Math.cos(y) * vor; eye.y -= vor * 0.3; return [y, p];
  }
  // die Bezugswelle hat gewechselt
  schieben(dx) { if (this.auge) this.auge.x += dx; if (this.lag) this.lag.p.x += dx; if (this.leine) this.leine.p.x += dx; if (this.sanft) for (const o of [this.sanft.roh, this.sanft.zeig]) { o.p.x += dx; o.e.x += dx; } }

  // Die Welle hat mitten im Spiel die Seite gewechselt, und z ist jetzt sein Gegenteil: derselbe Blick, nur andersherum gerechnet. Auf dem Bildschirm bewegt sich nichts
  klappen() {
    this.lage.klappen(); this.yaw = Math.PI - this.yaw; this.yawV *= -1; this.schau[0] *= -1; for (const v of [this.body, this.bodyV, this.kopf, this.rest, this.auge, this.spiegel]) if (v) v.z *= -1; this.leine = null; this.sanft = this.lag = null; this.leib = this.board.matrix;
  }

  // Im Wasser: liegen, sitzen, tauchen, durchgewirbelt werden. m = Versatz des Musters [x, z]
  paddeln(dt, p, input, oz, t, m) {
    this.sanft = null; this.bodyV.set(0, 0, 0); const G = p.gang ?? RUHIG, unter = clamp(G.unten);      // wie Brett und Körper durchs Wasser gehen, steht in tauchgang.js
    const liegt = p.auflage(), n = V(liegt.n), h = V(liegt.h), right = h.clone().cross(n), pos = V(p.p).addScaledVector(n, liegt.heb), oben = V([p.f.x, p.f.y, p.z - oz]), nOben = V(p.f.n); pos.z -= oz; const ab = 1 - unter, unten = p.zustand === 'unten';
    // Je tiefer man taucht, desto weniger folgt das Brett der Fläche darüber: Die Welle zieht drüber weg und reißt es nicht mit herum
    if (unter > 0) { n.lerp(new THREE.Vector3(0, 1, 0), smooth(0, 0.7, unter)).normalize(); h.lerp(new THREE.Vector3(Math.cos(p.psi), 0, Math.sin(p.psi)), smooth(0, 0.7, unter)); h.addScaledVector(n, -h.dot(n)).normalize(); right.crossVectors(h, n); }
    const blick = h.clone();                                                    // vor dem Seegang, sonst nickt der Kopf bei jeder kleinen Welle
    const X = p.f.x + m[0], Z = p.z + m[1], w = ruecken(p.f.x, p.f.n[1], this.see), D = p.u === null ? 0 : p.wave.versatz(p.u, p.f.s, p.f.mx), e = 0.6,
      B = p.wave.wind.basis, WS = p.wave.windsee(p.f, p.u, w),
      sw = p.wave.seite, H = (a, b) => (1 - w) * chop(X + D + a, sw * (Z + b), t, this.see, B) + w * chop(X + a, sw * (Z + b), t, this.see, B) + (WS ? WS(a, b) : 0),      // dieselben zwei Muster wie im Shader
      sx = (H(e, 0) - H(-e, 0)) / (2 * e), sz = (H(0, e) - H(0, -e)) / (2 * e);
    const tief = liegend(p.board); pos.addScaledVector(n, (H(0, 0) + tief) * ab); n.addScaledVector(new THREE.Vector3(1, 0, 0), -sx * ab).addScaledVector(new THREE.Vector3(0, 0, 1), -sz * ab).normalize(); h.addScaledVector(n, -h.dot(n)).normalize(); right.crossVectors(h, n);      // das Brett liegt auf dem Seegang
    // Brett: im Sitzen taucht das Heck ein, beim Duckdive bewegt es das Wasser
    const kipp = 0.22 * p.sitz + G.nick, roll = p.roll * 0.9 + G.roll + G.um, vorn = h.clone().multiplyScalar(Math.cos(G.gier)).addScaledVector(right, Math.sin(G.gier)), seit = vorn.clone().cross(n);
    const up = n.clone().multiplyScalar(Math.cos(roll)).addScaledVector(seit, Math.sin(roll)), nose = vorn.clone().multiplyScalar(Math.cos(kipp)).addScaledVector(n, Math.sin(kipp)).normalize(), bx = nose.clone().cross(up).normalize(), by = bx.clone().cross(nose), b = pos.clone().addScaledVector(n, -0.12 * p.sitz).addScaledVector(h, G.laengs).addScaledVector(right, G.quer);
    this.board.matrixAutoUpdate = false; this.board.matrix.makeBasis(bx, by, nose.clone().negate()).setPosition(b.x, b.y, b.z); this.wechsel('wasser', oz, dt); this.board.matrixWorldNeedsUpdate = true; this.anDerLeine(dt, oz);
    this.spiegel.set(n.x, n.y, n.z, -n.dot(pos) + tief * ab + liegt.heb);      // Wasserspiegel am Brett als Ebene, für alles, was darunter durchscheint

    this.body.lerp(n.clone().lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize(), 1 - Math.exp(-dt / 0.15)).normalize();
    // Beim Tauchen hängt der Kopf mit den Armen am Brett und kommt ihm träge nach: in der Neigung, zur Seite und bei der Turtle Roll um das Brett herum bis darunter
    const lN = G.leibN, lR = G.leibR + G.um, vorL = h.clone().multiplyScalar(Math.cos(lN)).addScaledVector(n, Math.sin(lN)), hochL = n.clone().multiplyScalar(Math.cos(lN)).addScaledVector(h, -Math.sin(lN)).multiplyScalar(Math.cos(lR)).addScaledVector(right, Math.sin(lR));
    const eye = pos.clone().addScaledVector(hochL, G.arm * (1 - p.sitz)).addScaledVector(this.body, 0.84 * p.sitz).addScaledVector(vorL, lerp(G.vor, -0.25, p.sitz)).addScaledVector(h, G.leibL).addScaledVector(right, G.leibQ);
    this.neigung = G.ruht ? 0 : clamp(G.blick + 0.25 * lN - G.nick, -0.8, 0.8);      // so weit schaut er gegenüber dem Brett hinauf oder hinunter
    const vor = Math.cos(p.psi), bx0 = vor > 0 ? Math.max(blick.x, 0.3 * vor) : Math.min(blick.x, 0.3 * vor);      // an einer überhängenden Wand zeigt die Nase nach hinten, der Kopf schaut trotzdem weiter nach vorn
    let yaw = Math.atan2(bx0, -blick.z); this.um += ((input.um && !unten ? 1 : 0) - this.um) * (1 - Math.exp(-dt / 0.1)); if (input.um && !unten) yaw = Math.atan2(-1, -0.25);      // umschauen: aufs Meer, dorthin, wo sie bricht
    while (yaw - this.yaw > Math.PI) yaw -= 2 * Math.PI; while (yaw - this.yaw < -Math.PI) yaw += 2 * Math.PI;
    const pitch = -0.10 + 0.05 * p.sitz + clamp(blick.y, -0.7, 0.7) * 0.75 * (1 - this.um) + 0.06 * this.um;
    if (this.first) { this.yaw = yaw; this.pitch = pitch; this.first = false; }
    spring(this, 'yaw', yaw, 7 + 4 * this.um, dt); spring(this, 'pitch', pitch, 7, dt); spring(this, 'fov', 74 + 8 * clamp((p.w - 2.5) / 4), 3, dt); this.back = this.flight = 0;
    this.tumble = unten ? this.tumble + dt : 0; const q = Math.min(1, this.tumble * 3) * clamp(p.untenT, 0, 1), a = p.armT, schwung = (Math.exp(-((a[1] - 0.18) ** 2) / 0.02) - Math.exp(-((a[0] - 0.18) ** 2) / 0.02)) * 0.035 * ab;
    this.uebergang('wasser', eye, oz, dt); this.kopf.copy(eye); { const g = this.schau[0], k = smooth(1.0, 2.3, Math.abs(g)) * ab; eye.addScaledVector(right, Math.sign(g) * 0.13 * k).addScaledVector(n, 0.12 * k).addScaledVector(h, 0.05 * k); }      // Blick zurück: Kopf und Schulter drehen auf, man schaut an sich entlang
    const [y, pi] = this.umsehen(dt, eye, this.yaw + G.dreh + Math.sin(t * 3.1) * 0.9 * q, this.pitch + G.blick + 0.25 * lN - 0.08 * unter + Math.sin(t * 2.3 + 1) * 0.7 * q);      // unter Wasser schaut er etwas nach unten, dort liegt das Riff
    const d = new THREE.Vector3(Math.sin(y) * Math.cos(pi), Math.sin(pi), -Math.cos(y) * Math.cos(pi)), kopf = new THREE.Vector3(0, 1, 0).lerp(this.body, 0.35).normalize().applyAxisAngle(d, schwung + p.roll * 0.25 + 0.65 * G.leibR + 0.35 * Math.sin(G.um) + Math.sin(t * 2.7) * 1.6 * q);
    this.unter = lerp(smooth(0.3, 0.7, p.tief), 1 - smooth(-0.05, 0.10, eye.clone().sub(oben).dot(nOben) - H(0, 0)), smooth(0.3, 0.7, nOben.y)); const c = this.cam;      // Auge unter der Oberfläche? An der steilen Wand taugt der Vergleich mit der Ebene nicht, dort zählt, wie tief er ist
     c.position.copy(eye); c.up.copy(kopf); c.lookAt(eye.clone().add(d)); c.fov = this.fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  // Kopfüber vom Brett durch die Welle (Closeout, tauchen() in surfer.js): p sind die Füße, nb zeigt von ihnen zum Kopf, der Bauch von rechts nach links
  springen(dt, s, oz, t, external) {
    this.sanft = this.lag = null; this.bodyV.set(0, 0, 0);
    const M = this.board.matrix, ort = (v) => v.set(v.x, v.y, v.z - oz), n = V(s.nb), h = V(s.h), r = V(s.right), eye = ort(V(s.p)).addScaledVector(n, s.leg), fuss = eye.clone().addScaledVector(n, -TUNE.lang), k = smooth(0.005, 0.09, s.tief), W = s.wave;
    if (this.art !== 'sprung' || !this.leine) this.leine = { p: new THREE.Vector3(), q: new THREE.Quaternion(), x: null, u: s.u, z: s.p[2] - (this.art === 'stehen' ? 0 : 1), v: s.v[2], h: h.clone(), straff: this.art !== 'stehen', dreh: null, weich: 0 };
    const l = this.leine, lang = 0.46 * s.board.length;
    // Der Körper: Am Anfang steht er noch so, wie das Brett ihn trug
    const B = new THREE.Matrix4().makeBasis(r, n, h.clone().negate()), q = new THREE.Quaternion().setFromRotationMatrix(B); l.dreh ??= this.art === 'stehen' ? q.clone().invert().multiply(new THREE.Quaternion().setFromRotationMatrix(M)) : new THREE.Quaternion(); l.dreh.slerp(new THREE.Quaternion(), 1 - Math.exp(-dt / 0.09)); q.multiply(l.dreh);
    this.leib = new THREE.Matrix4().compose(eye.clone().addScaledVector(n, -s.leg), q, new THREE.Vector3(1, 1, 1)); this.body.lerp(n, 1 - Math.exp(-dt / 0.05)).normalize();
    // Das Brett: Ohne ihn läuft es auf der Wand weiter und wird hochgesogen, bis die Leash straff ist. Dann zieht er es am Heck hinter sich her durch die Welle
    if (!l.straff) {
      l.v *= Math.exp(-dt / 1.2); l.z += l.v * dt; let f = W.frame(l.u, l.z); l.u = Math.min(W.P.uCrest, l.u + 0.2 * f.q / Math.max(f.lu, 1e-3) * dt); f = W.frame(l.u, l.z); const N = V(f.n), H = l.h.clone().addScaledVector(N, -l.h.dot(N)).normalize();
      l.p.set(f.x, f.y, l.z).addScaledVector(N, 0.05); if (!l.neben) l.neben = new THREE.Vector3().setFromMatrixPosition(M).setZ(M.elements[14] + oz).sub(l.p); l.p.add(l.neben.multiplyScalar(Math.exp(-dt / 0.2))); l.q.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(H.clone().cross(N), N, H.clone().negate())), l.weich ? 1 - Math.exp(-dt / 0.08) : 0); if (!l.weich) { l.weich = 1; l.q.setFromRotationMatrix(M); }
    }
    const F = new THREE.Vector3(fuss.x, fuss.y, fuss.z + oz), nase = new THREE.Vector3(0, 0, -1).applyQuaternion(l.q), heck = l.x ?? l.p.clone().addScaledVector(nase, -lang), seil = heck.clone().sub(F), weit = seil.length();
    if (weit > LEASH || l.straff) { if (!l.straff) { l.straff = true; l.x = heck; } if (!l.x) l.x = F.clone().addScaledVector(n, -LEASH); else if (weit > LEASH) l.x.copy(F).addScaledVector(seil, LEASH / weit);
      const zu = l.x.clone().sub(F).normalize(), N = new THREE.Vector3(0, 1, 0).applyQuaternion(l.q); N.addScaledVector(zu, -N.dot(zu)).normalize(); l.q.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(zu.clone().cross(N), N, zu.clone().negate())), 1 - Math.exp(-dt / 0.18)); l.p.copy(l.x).addScaledVector(nase.set(0, 0, -1).applyQuaternion(l.q), lang); }
    this.board.matrixAutoUpdate = false; M.compose(ort(l.p.clone()), l.q, new THREE.Vector3(1, 1, 1)); this.board.matrixWorldNeedsUpdate = true;

    // Er schaut dorthin, wo die Hände ins Wasser gehen
    const d0 = h.clone().lerp(n, smooth(0.005, 0.09, s.tief)).normalize(); let yaw = Math.atan2(d0.x, -d0.z); while (yaw - this.yaw > Math.PI) yaw -= 2 * Math.PI; while (yaw - this.yaw < -Math.PI) yaw += 2 * Math.PI;
    spring(this, 'yaw', yaw, 15, dt); spring(this, 'pitch', clamp(Math.asin(clamp(d0.y, -1, 1)), -0.75, -0.08), 10, dt); spring(this, 'fov', 82, 3, dt); this.back = this.flight = this.allein = 0; this.unter = smooth(0.12, 0.45, s.tief);
    this.uebergang('sprung', eye, oz, dt); this.kopf.copy(eye); const [y, pi] = this.umsehen(dt, eye, this.yaw + Math.sin(t * 5.1) * 0.03 * this.unter, this.pitch + Math.sin(t * 6.7 + 1) * 0.03 * this.unter), d = new THREE.Vector3(Math.sin(y) * Math.cos(pi), Math.sin(pi), -Math.cos(y) * Math.cos(pi)), c = this.cam;
    if (external) { c.position.copy(eye).add(new THREE.Vector3(...external)); c.up.set(0, 1, 0); c.lookAt(eye); c.fov = 50; } else { c.position.copy(eye); c.up.set(0, 1, 0).applyAxisAngle(d, -0.22 * k * (1 - this.unter)); c.lookAt(eye.clone().add(d)); c.fov = this.fov; }
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  // Nach dem Durchtauchen kommt das Brett von hinten wieder unter ihn
  anDerLeine(dt, oz) {
    const l = this.leine, M = this.board.matrix; this.leib = M; if (!l) return; this.leib = M.clone(); const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); M.decompose(p, q, s); p.z += oz;
    if (!l.rest) { l.rest = l.p.clone().sub(p); l.dreh = l.q.clone().multiply(q.clone().invert()); } const g = Math.exp(-dt / 0.16); l.rest.multiplyScalar(g); l.dreh.slerp(new THREE.Quaternion(), 1 - g); if (l.rest.length() < 0.01) { this.leine = null; this.leib = M; return; }
    p.add(l.rest); M.compose(p.setZ(p.z - oz), l.dreh.clone().multiply(q), s);
  }

  update(dt, s, input, oz, t, external, m) {
    if (s.tief > 0.004) return this.springen(dt, s, oz, t, external); this.leine = null; this.leib = this.board.matrix; this.unter = 0;
    const n = V(s.nb), h = V(s.h), right = V(s.right), p = V(s.p); p.z -= oz;
    const bump = s.air ? 0 : chop(s.f.x + m[0], s.wave.seite * (s.z + m[1]), t, this.see, s.wave.wind.basis);
    p.addScaledVector(n, bump + ALT);
    // Das gezeichnete Wasser trägt sein Muster auf der Wand mit hinauf (versatz). Das Auge kennt das nicht und soll es nicht, das Brett läge sonst bis zu 4 cm daneben
    const D = s.air || this.amSeil ? 0 : s.wave.versatz(s.u, s.f.s, s.f.mx), seegang = D ? chop(s.f.x + D + m[0], s.wave.seite * (s.z + m[1]), t, this.see, s.wave.wind.basis) - bump : 0;
    // Kabbelige Wand: Das Board geht mit jeder kleinen Welle mit und kippt darauf, die Knie fangen die Hälfte ab
    const WS = s.air ? null : s.wave.windsee(s.f, s.u), hub = WS ? WS() : 0, e = 0.5; this.hub += (hub - this.hub) * (1 - Math.exp(-dt / 0.35));
    if (WS) { p.addScaledVector(n, hub); n.addScaledVector(V(s.f.up), (WS(e, 0) - WS(-e, 0)) / (2 * e)).addScaledVector(new THREE.Vector3(0, 0, 1), -(WS(0, e) - WS(0, -e)) / (2 * e)).normalize(); h.addScaledVector(n, -h.dot(n)).normalize(); right.crossVectors(h, n); }

    // Board: Kante, Tiefe und Nase rechnet lage.js. Das Auge hängt weiter an p, daran ändert die Lage nichts
    const L = this.lage.step(dt, s, { fest: !!this.amSeil, frisch: this.art !== 'stehen' }), roll = L.kipp, b = p.clone().addScaledVector(n, L.hoch - ALT + seegang), up = n.clone().multiplyScalar(Math.cos(roll)).addScaledVector(right, Math.sin(roll));
    const nose = h.clone().addScaledVector(up, L.nick).normalize();
    const bx = nose.clone().cross(up).normalize(), by = bx.clone().cross(nose);
    this.board.matrixAutoUpdate = false; this.eben.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, n, h.clone().negate()));
    this.board.matrix.makeBasis(bx, by, nose.clone().negate()).setPosition(b.x, b.y, b.z); this.wechsel('stehen', oz, dt);
    this.spiegel.set(n.x, n.y, n.z, ALT - seegang - n.dot(p));      // Wasserspiegel am Brett als Ebene, wie im Liegen
    this.board.matrixWorldNeedsUpdate = true;

    // Körper stellt sich in die Richtung der wirkenden Last
    const load = n.clone().multiplyScalar(Math.max(s.load, 2)).addScaledVector(right, s.side).normalize();
    if (this.amSeil) { this.frei = s.air ? 1 : 0; this.freiV = 0; } else { const w = 14, x = this.frei - (s.air ? 1 : 0), u = this.freiV + w * x, k = Math.exp(-w * dt); this.frei += (x + u * dt) * k - x; this.freiV = (this.freiV - w * u * dt) * k; }      // wie sehr er in der Luft ist, 0 bis 1
    load.lerp(new THREE.Vector3(0, 1, 0), lerp(0.35, 0.85, clamp(this.frei))).normalize();
    // Gedämpfte Feder statt einfachem Nachlaufen: gleich träge (0,13 s), aber mit begrenzter Kraft. An der Lippe schwingt der Körper von fast waagrecht nach oben, schneller als 75 rad/s² dreht ihn nichts
    if (this.amSeil) { this.body.lerp(load, 1 - Math.exp(-dt / 0.13)).normalize(); this.bodyV.set(0, 0, 0); } else { const w = 2 / 0.13, n = Math.ceil(dt * 240 - 1e-6), d = dt / Math.max(n, 1); for (let i = 0; i < n; i++) { const a = load.clone().sub(this.body).multiplyScalar(w * w).addScaledVector(this.bodyV, -2 * w).clampLength(0, 75); this.bodyV.addScaledVector(a, d); this.body.addScaledVector(this.bodyV, d).normalize(); this.bodyV.addScaledVector(this.body, -this.bodyV.dot(this.body)); } }
    // Die Beine kommen erst nach dem Glätten dazu: body läuft schon weich, zweimal geglättet gäbe es beim Abheben einen neuen Ruck
    const eye = p.clone().addScaledVector(h, -0.30); if (WS) eye.addScaledVector(n, (this.hub - hub) * 0.55);
    if (this.amSeil) this.sanft = null; else this.weich(dt, s.air, eye, oz);      // am Seil bleibt es, wie es abgenommen ist
    eye.addScaledVector(this.body, s.leg);

    // Blick
    // In der Luft folgt der Blick dem Board und sucht die Landung
    this.flight += ((s.air && s.popped ? 1 : 0) - this.flight) * (1 - Math.exp(-dt / 0.12));
    const look = h.clone().multiplyScalar(s.w * lerp(0.55, 1.1, this.flight)).add(V(s.v).multiplyScalar(lerp(0.75, 0.12, this.flight))); look.y *= 0.75; look.normalize();
    let yaw = Math.atan2(look.x, -look.z);
    yaw += s.lean * lerp(0.20, 0.85, s.weight);
    if (this.amSeil) yaw = lerp(yaw, this.amSeil.yaw, 0.45);      // am Seil sucht der Blick zwischen Welle und Jetski
    // Strg + S: Langsam dreht sich das Board in die hochlaufende Strömung, der Fahrer schaut trotzdem die Welle entlang
    if (s.dir > 0) yaw = lerp(yaw, clamp(yaw, -0.25, 0.30), s.stall);
    // Erst nach einem Moment S allein: Strg und S kommen und gehen nie genau gleichzeitig, sonst zuckt der Kopf nach hinten
    this.allein = input.back && !input.crouch && Math.abs(input.steer) < 0.05 ? this.allein + dt : 0;
    const glance = this.allein > 0.12 ? 1 : 0;
    this.back += (glance - this.back) * (1 - Math.exp(-dt / 0.09));
    if (s.dir > 0) yaw = lerp(yaw, this.vorn > 0 ? -2.72 : 2.86, this.back); else yaw += 2.4 * this.back;   // S allein: Blick über die Schulter, mit dem Rücken zur Welle also über die Strandseite. Strg + S: Blick bleibt vorn
    while (yaw - this.yaw > Math.PI) yaw -= 2 * Math.PI; while (yaw - this.yaw < -Math.PI) yaw += 2 * Math.PI;
    const pitch = -0.27 + clamp(look.y, -0.5, 0.5) * 0.55 - 0.05 * s.crouch + 0.10 * this.back - (this.amSeil ? 0.12 : 0) - this.flight * clamp(0.10 - s.v[1] * 0.035, 0, 0.32);
    if (this.first) { this.yaw = yaw; this.pitch = pitch; this.first = false; }
    spring(this, 'yaw', yaw, 8.5 + 4 * this.back, dt); spring(this, 'pitch', pitch, 7, dt);
    spring(this, 'fov', this.amSeil ? 65 : 76 + clamp((s.w / s.wave.mz - 7) * 1.5, 0, 11) + 5 * this.flight, 3, dt);      // amSeil: Nazaré, die Klippe voraus soll groß sein. Beim Loslassen geht der Blick auf

    const sh = clamp(s.w / 12) * 0.006 + s.f.white * 0.035 + s.skid * 0.007 + (s.wave.ml > 1 && !s.air ? 0.0065 * smooth(13, 32, s.w) : 0), a = t * 23;      // Nazaré: Bei 100 km/h zittert das Brett auf der Kabbel
    const [y, pi] = this.umsehen(dt, vor.set(0, 0, 0), this.yaw + Math.sin(a * 0.7) * sh * 0.6, this.pitch + (Math.sin(a) + Math.sin(a * 1.9 + 1)) * sh * 0.5);
    const d = new THREE.Vector3(Math.sin(y) * Math.cos(pi), Math.sin(pi), -Math.cos(y) * Math.cos(pi));
    const headUp = new THREE.Vector3(0, 1, 0).lerp(this.body, this.amSeil ? 0.2 : lerp(0.45, 0.28, this.flight)).normalize();
    const c = this.cam;
    if (s.status === 'wipeout') {
      this.tumble += dt; const q = this.tumble;
      eye.y -= Math.min(1.9, q * 2.6); d.applyAxisAngle(headUp, Math.sin(q * 3) * 1.1); headUp.applyAxisAngle(d, q * 3.6);
    }
    this.uebergang('stehen', eye, oz, dt); this.kopf.copy(eye); eye.add(vor);
    if (external) { const e = p.clone().add(new THREE.Vector3(...external)); c.position.copy(e); c.up.set(0, 1, 0); c.lookAt(p.x - 0.3, p.y + 0.7, p.z); c.fov = 50; }
    else { c.position.copy(eye); c.up.copy(headUp); c.lookAt(eye.clone().add(d)); c.fov = this.fov; }
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
