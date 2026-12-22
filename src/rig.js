// Kopf und Körper: Die Kamera sitzt auf federnden Beinen, legt sich in Turns und schaut voraus
import * as THREE from 'three';
import { clamp, lerp } from './profile.js';
import { chop } from './water.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const spring = (o, k, target, w, dt) => { const v = k + 'V'; const a = (target - o[k]) * w * w - 2 * w * o[v]; o[v] += a * dt; o[k] += o[v] * dt; };

export class Rig {
  constructor(camera, board) { this.cam = camera; this.board = board; this.reset(); }
  reset() {
    Object.assign(this, { yaw: 0.2, yawV: 0, pitch: -0.2, pitchV: 0, roll: 0, rollV: 0, fov: 78, fovV: 0, back: 0, flight: 0, first: true, tumble: 0 });
    this.body = new THREE.Vector3(0, 1, 0);
  }
  update(dt, s, input, oz, t, external) {
    const n = V(s.nb), h = V(s.h), right = V(s.right), p = V(s.p); p.z -= oz;
    const X0 = s.f.x, bump = s.air ? 0 : chop(X0 + 8 * t, s.z);
    p.addScaledVector(n, bump + 0.05);

    // Board
    const roll = s.lean * lerp(0.42, 0.66, s.weight), up = n.clone().multiplyScalar(Math.cos(roll)).addScaledVector(right, Math.sin(roll));
    const nose = h.clone().addScaledVector(up, 0.05 + 0.14 * s.weight + (s.air ? 0.1 : 0)).normalize();
    const bx = nose.clone().cross(up).normalize(), by = bx.clone().cross(nose);
    this.board.matrixAutoUpdate = false;
    this.board.matrix.makeBasis(bx, by, nose.clone().negate()).setPosition(p.x, p.y, p.z);
    this.board.matrixWorldNeedsUpdate = true;

    // Körper stellt sich in die Richtung der wirkenden Last
    const load = n.clone().multiplyScalar(Math.max(s.load, 2)).addScaledVector(right, s.side).normalize();
    load.lerp(new THREE.Vector3(0, 1, 0), s.air ? 0.85 : 0.35).normalize();
    this.body.lerp(load, 1 - Math.exp(-dt / 0.13)).normalize();
    const eye = p.clone().addScaledVector(this.body, s.leg).addScaledVector(h, -0.30);

    // Blick
    // In der Luft folgt der Blick dem Board und sucht die Landung
    this.flight += ((s.air && s.popped ? 1 : 0) - this.flight) * (1 - Math.exp(-dt / 0.12));
    const look = h.clone().multiplyScalar(s.w * lerp(0.55, 1.1, this.flight)).add(V(s.v).multiplyScalar(lerp(0.75, 0.12, this.flight))); look.y *= 0.75; look.normalize();
    let yaw = Math.atan2(look.x, -look.z);
    yaw += s.lean * lerp(0.20, 0.85, s.weight);
    const glance = input.back && Math.abs(input.steer) < 0.05 ? 1 : 0;
    this.back += (glance - this.back) * (1 - Math.exp(-dt / 0.09));
    if (s.dir > 0) yaw = lerp(yaw, -2.72, this.back); else yaw += 2.4 * this.back;   // S allein: Blick über die Schulter
    while (yaw - this.yaw > Math.PI) yaw -= 2 * Math.PI; while (yaw - this.yaw < -Math.PI) yaw += 2 * Math.PI;
    const pitch = -0.27 + clamp(look.y, -0.5, 0.5) * 0.55 - 0.05 * s.crouch + 0.10 * this.back - this.flight * clamp(0.10 - s.v[1] * 0.035, 0, 0.32);
    if (this.first) { this.yaw = yaw; this.pitch = pitch; this.first = false; }
    spring(this, 'yaw', yaw, 8.5 + 4 * this.back, dt); spring(this, 'pitch', pitch, 7, dt);
    spring(this, 'fov', 76 + clamp((s.w - 7) * 1.5, 0, 11) + 5 * this.flight, 3, dt);

    const sh = clamp(s.w / 12) * 0.006 + s.f.white * 0.035 + s.skid * 0.007, a = t * 23;
    const y = this.yaw + Math.sin(a * 0.7) * sh * 0.6, pi = this.pitch + (Math.sin(a) + Math.sin(a * 1.9 + 1)) * sh * 0.5;
    const d = new THREE.Vector3(Math.sin(y) * Math.cos(pi), Math.sin(pi), -Math.cos(y) * Math.cos(pi));
    const headUp = new THREE.Vector3(0, 1, 0).lerp(this.body, lerp(0.45, 0.28, this.flight)).normalize();
    const c = this.cam;
    if (s.status === 'wipeout') {
      this.tumble += dt; const q = this.tumble;
      eye.y -= Math.min(1.9, q * 2.6); d.applyAxisAngle(headUp, Math.sin(q * 3) * 1.1); headUp.applyAxisAngle(d, q * 3.6);
    }
    if (external) { const e = p.clone().add(new THREE.Vector3(...external)); c.position.copy(e); c.up.set(0, 1, 0); c.lookAt(p.x - 0.3, p.y + 0.7, p.z); c.fov = 50; }
    else { c.position.copy(eye); c.up.copy(headUp); c.lookAt(eye.clone().add(d)); c.fov = this.fov; }
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
