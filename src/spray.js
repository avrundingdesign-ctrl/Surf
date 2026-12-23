// Gischt: Lippe, Einschlag, Walze und Board. Partikel im Bezugssystem der Welle.
import * as THREE from 'three';
import { WAVE, dot } from './wave.js';
import { SUN } from './sky.js';

const MAX = 4400, R = Math.random;

export class Spray {
  constructor(wave) {
    this.wave = wave; this.n = 0; this.carry = {};
    this.p = new Float32Array(MAX * 3); this.v = new Float32Array(MAX * 3); this.a = new Float32Array(MAX * 4); // Größe, Alpha, Alter, Leben
    this.k = new Float32Array(MAX * 3); // Grundgröße, Grundalpha, Wachstum
    this.out = new Float32Array(MAX * 3); this.look = new Float32Array(MAX * 3); this.i = 0;
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.out, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('look', new THREE.BufferAttribute(this.look, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uPx: { value: 800 }, uSun: { value: SUN } },
      vertexShader: `attribute vec3 look; uniform float uPx; varying vec3 vL; varying float vF;
        void main(){ vec4 p = viewMatrix * vec4(position, 1.); vL = look; vF = smoothstep(.25, 1.1, -p.z);
        gl_Position = projectionMatrix * p; gl_PointSize = look.y <= 0. ? 0. : clamp(look.x * uPx / max(-p.z, .1), 1.5, 170.); }`,
      fragmentShader: `varying vec3 vL; varying float vF;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
        float n(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 c = gl_PointCoord * 2. - 1.; float r = dot(c, c); if (r > 1.) discard;
          float t = n(c * 2.6 + vL.z * 37.) * .6 + n(c * 6.5 + vL.z * 91.) * .4;
          float a = smoothstep(1., .05, r + (t - .45) * 1.1) * vL.y * vF;
          vec3 col = mix(vec3(.60,.70,.78), vec3(1.05,.98,.88), clamp(.55 - c.y * .45 + (t - .5) * .5, 0., 1.));
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }

  add(x, y, z, vx, vy, vz, size, alpha, life, grow = 1) {
    const i = this.i; this.i = (i + 1) % MAX;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.a[i * 4 + 2] = 0; this.a[i * 4 + 3] = life; this.k[i * 3] = size; this.k[i * 3 + 1] = alpha; this.k[i * 3 + 2] = grow; this.look[i * 3 + 2] = R();
  }

  // die Bezugswelle hat gewechselt: alles, was in der Luft ist, bleibt über Grund, wo es war
  schieben(dx) { for (let i = 0; i < MAX; i++) this.p[i * 3] += dx; }

  rate(key, perSec, dt, fn) { let c = (this.carry[key] || 0) + perSec * dt; while (c >= 1) { c--; fn(); } this.carry[key] = c; }

  update(dt, surfer, oz) {
    const w = this.wave, P = w.P, o = [0, 0], zb = w.zBreak, at = (u, z, s) => w.profile(u, s, w.mixAt(z), o);
    // Überall gleich dicht pro Meter Welle: bricht eine Sektion auf voller Länge, spritzt es auch auf voller Länge
    const along = (key, perM, fn) => this.rate(key, perM * 62, dt, () => { const z = zb - 26 + R() * 62; fn(z, w.sAt(z)); });
    // Wind reißt feine Gischt von der Kante
    along('lip', 13, (z, s) => { if (s < -10 || s > 1) return; at(P.uTip - 6 + R() * 12, z, s); this.add(o[0], o[1] + 0.05, z, -2.5 - R() * 3, 1.2 + R() * 2.2, (R() - 0.5), 0.10 + R() * 0.16, 0.20, 0.7 + R() * 0.7, 3); });
    // Lippe schlägt ein, danach die Walze: aus der Simulation, sonst gewürfelt
    if (this.sim) this.sim(this, along); else {
    along('hit', 105, (z, s) => { if (s < -0.4 || s > w.param(z, 'bore', 0) + 2.4) return; const k = R(); at(P.uTip, z, Math.min(s, 0.2)); this.add(o[0] + R() * 1.0, Math.max(0, o[1]) + 0.1 + R() * 0.4, z, 0.5 + R() * 3.4, 2.2 + k * 4.6, (R() - 0.6) * 3, 0.16 + R() * 0.42, 0.62, 0.6 + k * 0.6, 1.8); });
    // Walze
    along('roll', 62, (z, s) => { const d = s - w.param(z, 'bore', 0) - 1.2; if (d < 0 || R() > Math.exp(-d / 11)) return; const y = R(); this.add(5.0 - y * 1.6 + R() * 0.5, y * 1.75, z, 0.4 + R() * 2.4, 0.5 + R() * 2.9, (R() - 0.5) * 1.6, 0.30 + R() * 0.70, 0.55, 0.45 + R() * 0.55, 1.6); });
    }
    // Board
    if (surfer.status === 'ride' && !surfer.air) {
      const s = surfer, side = Math.abs(s.side), dir = Math.sign(s.side) || 1, f = s.f, power = Math.max(0, side + 9 * s.skid - 5.5) * Math.min(1.4, s.w / 8);
      const emit = (n, str) => this.rate('b' + n, str, dt, () => {
        const l = 0.09 - 0.46 * s.board.length + R() * 0.7, e = s.board.width / 2 - 0.025, k = R();
        const out = 0.8 + side * 0.20 * (0.4 + k), up = 0.7 + side * 0.13 * (0.3 + R());
        const q = (c) => s.p[c] + s.h[c] * l - s.right[c] * dir * e + f.n[c] * 0.04;
        const vv = (c) => s.v[c] * 0.55 + f.up[c] * f.q * 0.35 - s.right[c] * dir * out + f.n[c] * up + (R() - 0.5) * 1.1;
        this.add(q(0), q(1), q(2), vv(0), vv(1), vv(2), 0.035 + R() * 0.13, 0.62, 0.35 + R() * 0.65, 2.4);
      });
      emit(1, 40 + power * 85);
      // Strg + S: Das eingesunkene Heck schiebt Wasser zu beiden Seiten weg und wirft es nach hinten hoch
      this.rate('heck', 260 * s.stall * Math.min(1.3, s.w / 7), dt, () => {
        const l = 0.12 - 0.5 * s.board.length + R() * 0.45, e = (R() < 0.5 ? -1 : 1) * s.board.width * (0.28 + R() * 0.2), k = R();
        const q = (c) => s.p[c] + s.h[c] * l + s.right[c] * e + f.n[c] * 0.03;
        const vv = (c) => s.v[c] * 0.45 + f.up[c] * f.q * 0.35 - s.h[c] * k * 1.2 + s.right[c] * Math.sign(e) * (0.5 + R() * 1.3) + f.n[c] * (0.7 + k * 1.7) + (R() - 0.5) * 0.7;
        this.add(q(0), q(1), q(2), vv(0), vv(1), vv(2), 0.03 + R() * 0.11, 0.55, 0.3 + R() * 0.5, 2.2);
      });
    }
    const { p, v, a, k, out, look } = this;
    for (let i = 0; i < MAX; i++) {
      const i3 = i * 3, i4 = i * 4;
      if (a[i4 + 3] <= 0) { look[i3 + 1] = 0; continue; }
      a[i4 + 2] += dt; const t = a[i4 + 2] / a[i4 + 3];
      if (t >= 1) { a[i4 + 3] = 0; look[i3 + 1] = 0; continue; }
      const drag = Math.exp(-dt * 0.9);
      v[i3] = v[i3] * drag; v[i3 + 1] = v[i3 + 1] * drag - WAVE.g * dt * 0.85; v[i3 + 2] *= drag;
      p[i3] += v[i3] * dt; p[i3 + 1] += v[i3 + 1] * dt; p[i3 + 2] += v[i3 + 2] * dt;
      out[i3] = p[i3]; out[i3 + 1] = p[i3 + 1]; out[i3 + 2] = p[i3 + 2] - oz;
      look[i3] = k[i3] * (1 + k[i3 + 2] * t); look[i3 + 1] = k[i3 + 1] * Math.min(1, t * 12) * (1 - t) ** 1.3;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.look.needsUpdate = true;
  }
}

// Spur des Boards: wird vom strömenden Wasser die Wand hochgetragen
export class Trail {
  constructor(wave, shared, n = 64) {
    this.wave = wave; this.n = n; this.pts = []; this.acc = 0;
    this.pos = new Float32Array(n * 2 * 3); this.inf = new Float32Array(n * 2 * 3);
    const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('inf', new THREE.BufferAttribute(this.inf, 3)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: shared, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec3 inf; varying vec3 vI; void main(){ vI = inf; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vI; uniform sampler2D tFoam;
        void main(){ float e = abs(vI.x); float l = texture2D(tFoam, vec2(vI.x * .16, vI.y * .27)).r * .8 + texture2D(tFoam, vec2(vI.x * .4 + .3, vI.y * .8)).r * .45;
          float c = vI.z * (smoothstep(1., .55, e) * (.55 + .45 * smoothstep(.25, .8, e)));
          float a = smoothstep(1. - c, 1.35 - c, l + c * .35); gl_FragColor = vec4(vec3(.66,.73,.76), a * .8 * min(1., vI.z * 3.));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  reset() { this.pts.length = 0; }
  update(dt, s, oz) {
    const w = this.wave; this.acc += dt;
    if (this.acc > 0.045 && s.status === 'ride') {
      this.acc = 0; this.run = (this.run || 0) + s.w * 0.045;
      if (!s.air) this.pts.unshift({ u: s.u, z: s.z - s.h[2] * (0.46 * s.board.length - 0.14), r: [...s.right], t: 0, d: this.run, k: Math.min(1, 0.45 + Math.abs(s.side) * 0.045) });
      if (this.pts.length > this.n) this.pts.pop();
    }
    const c = this.pts.length;
    this.pts.forEach((p, i) => {
      p.t += dt; const f = w.frame(p.u, p.z); p.u = Math.min(w.P.uTip, p.u + (f.q / Math.max(f.lu, 1e-3)) * dt);
      const half = 0.16 + p.t * 0.28, a = i < 1 ? 0 : p.k * Math.exp(-p.t * 0.75) * (1 - i / this.n);
      for (const side of [0, 1]) {
        const o = (i * 2 + side) * 3, q = side ? half : -half;
        this.pos[o] = f.x + p.r[0] * q + f.n[0] * 0.05; this.pos[o + 1] = f.y + p.r[1] * q + f.n[1] * 0.05; this.pos[o + 2] = p.z + p.r[2] * q - oz;
        this.inf[o] = side ? 1 : -1; this.inf[o + 1] = p.d; this.inf[o + 2] = a;
      }
    });
    this.geo.setDrawRange(0, Math.max(0, c - 1) * 6);
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.inf.needsUpdate = true;
  }
}
