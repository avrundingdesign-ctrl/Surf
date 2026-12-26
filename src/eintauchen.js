// Was das Wasser macht, wenn eine Hand hindurchgeht: Spritzer beim Eintauchen, ein Schaumwirbel, der im Wasser stehen bleibt,
// Ringe darum und Tropfen, wenn sie wieder herauskommt. Nur Aussehen, der Vortrieb kommt allein aus paddler.js.
import * as THREE from 'three';
const R = Math.random, S = ['l', 'r'];

export class Eintauchen {
  // platz: die acht Einträge von uHand im Wasser-Shader
  constructor(spray, platz) { this.spray = spray; this.platz = platz; this.spur = platz.map(() => ({ X: 0, Z: 0, alter: 9, kraft: 0 })); this.i = 0; this.h = S.map(() => ({ tief: 0, p: new THREE.Vector3(), seit: 0, nass: 0, neu: true })); this.m = null; }
  marke(x, z, kraft) { const s = this.spur[this.i]; this.i = (this.i + 1) % this.spur.length; s.X = x + this.m[0]; s.Z = z + this.m[1]; s.alter = 0; s.kraft = kraft; }

  klappen() { for (const s of this.spur) s.Z *= -1; for (const h of this.h) h.p.z *= -1; if (this.m) this.m[1] *= -1; }      // z ist jetzt sein Gegenteil, siehe rig.js

  // m = Versatz zwischen Welle und ruhendem Wasser [x, z], oz = Nullpunkt der Szene
  // M: Lage der Figur
  update(dt, koerper, M, rig, m, oz) {
    // Das ruhende Wasser bewegt sich im Bezugssystem der Welle, Spritzer müssen mit
    const alt = this.m ?? m, wx = dt > 0 ? THREE.MathUtils.clamp((alt[0] - m[0]) / dt, -14, 14) : 0; this.m = [m[0], m[1]];
    if (koerper && dt > 0) {
      const E = rig.spiegel, welt = (n) => koerper.b[n].p.clone().applyMatrix4(M), tief = (p) => -(E.x * p.x + E.y * p.y + E.z * p.z + E.w);
      S.forEach((s, i) => {
        const h = this.h[i], finger = welt('middle_03_' + s), hand = welt('hand_' + s), ell = welt('lowerarm_' + s), t = tief(finger), v = h.neu ? new THREE.Vector3() : finger.clone().sub(h.p).divideScalar(dt); if (v.length() > 12) v.set(0, 0, 0); h.seit += dt;
        // Stelle, an der der Arm gerade durch die Oberfläche geht
        const kette = [finger, hand, ell], k = tief(hand) > 0 ? 1 : 0, a = tief(kette[k]), b = tief(kette[k + 1]), p = kette[k].clone().lerp(kette[k + 1], a > 0 && b < 0 ? a / (a - b) : 0), add = (q, vx, vy, vz, g, al, leben, w = 1) => this.spray.add(q.x, q.y, q.z + oz, wx + vx, vy, vz, g, al, leben, w), tropfen = (q, vx, vy, vz, leben) => this.spray.add(q.x, q.y, q.z + oz, wx + vx, vy, vz, 0.0025 + 0.0065 * R() * R(), 0.95, leben, 0, 0, true);
        if (!h.neu && h.tief <= 0 && t > 0) {                                      // eintauchen
          const wucht = Math.min(1, -v.y / 2.2 + 0.25); this.marke(finger.x, finger.z + oz, 0.62 + 0.22 * wucht); h.seit = 0;
          for (let n = 0; n < 46; n++) { const w = R() * 6.283, r = 0.15 + R() * 0.75; tropfen(finger, Math.cos(w) * r, (0.6 + R() * 1.7) * (0.5 + 0.7 * wucht), Math.sin(w) * r, 0.25 + R() * 0.25); }
          for (let n = 0; n < 5; n++) { const w = R() * 6.283, q = finger.clone(); q.y += 0.05; add(q, Math.cos(w) * 0.3, 0.5 + R() * 0.5, Math.sin(w) * 0.3, 0.05 + R() * 0.05, 0.42, 0.16 + R() * 0.12, 1.2); }
        } else if (t > 0) {                                                        // durchziehen: alle paar Zentimeter ein Wirbel
          if (h.seit > 0.13) { h.seit = 0; this.marke(p.x, p.z + oz, 0.46); } h.nass = 0.55;
          this.spray.rate('arm' + s, 60, dt, () => tropfen(p, (R() - 0.5) * 0.8, 0.3 + R() * 0.8, (R() - 0.5) * 0.8, 0.12 + R() * 0.15));
        } else if (h.nass > 0) {                                                   // heraus: Es läuft von Hand und Unterarm
          if (h.nass === 0.55) this.marke(finger.x, finger.z + oz, 0.55); h.nass -= dt;
          this.spray.rate('tropf' + s, 190 * h.nass + 20, dt, () => { const q = finger.clone().lerp(ell, R() * R()); tropfen(q, v.x * 0.3 + (R() - 0.5) * 0.2, v.y * 0.25 - 0.1, v.z * 0.3 + (R() - 0.5) * 0.2, 0.30 + R() * 0.20); });
        }
        h.tief = t; h.p.copy(finger); h.neu = false;
      });
    } else for (const h of this.h) { h.neu = true; h.nass = 0; }
    this.spur.forEach((s, i) => { s.alter += dt; if (s.alter > 3) s.kraft = 0; this.platz[i].set(s.X - m[0], s.Z - m[1] - oz, s.alter, s.kraft); });
  }
}
