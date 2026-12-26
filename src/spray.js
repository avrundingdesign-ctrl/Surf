// Gischt: Lippe, Einschlag, Walze und Board. Partikel im Bezugssystem der Welle.
import * as THREE from 'three';
import { WAVE, dot } from './wave.js';
import { smooth } from './profile.js';
import { SUN } from './sky.js';

const VIELE = 6400, GROSS = 9000, R = Math.random;       // so viele Tropfen gleichzeitig, das zweite auf sehr großen Wellen

// So sieht ein Tropfen oder eine Flocke aus. vL: Größe, Deckung, Art. Auch für die Gischt am Einschlag (lippe.js)
export const GISCHT_FS = /* glsl */`varying vec3 vL; varying float vF, vN;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
        float n(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 c = gl_PointCoord * 2. - 1.; float r = dot(c, c); if (r > 1.) discard;
          // Einzelner Tropfen: klein, scharf, oben hell, unten dunkel wie das Wasser dahinter
          if (vL.z > 1.5 && vL.z < 2.5) { gl_FragColor = vec4(mix(vec3(.20,.42,.44), vec3(1.15,1.12,1.05), smoothstep(.35, -.55, c.y + .35 * c.x)), smoothstep(1., .55, r) * vL.y); }
          else {
          float t = n(c * 2.6 + vL.z * 37.) * .6 + n(c * 6.5 + vL.z * 91.) * .4;
          float a = smoothstep(1., .05, r + (t - .45) * 1.1) * vL.y * vF;
          vec3 col = mix(vec3(.60,.70,.78), vec3(1.05,.98,.88), clamp(.55 - c.y * .45 + (t - .5) * .5, 0., 1.));
          if (vN > 0.) {      // aus der Nähe ist es keine Flocke, sondern ein Schwarm kleiner Tropfen mit etwas Dunst dazwischen
            vec2 q = (c * mat2(.8, .6, -.6, .8) + 1.5) * (vL.z > 2.5 ? 2.6 : 1.9), z = floor(q), f = fract(q); float k = h(z + vL.z * 53.), g = fract(k * 57.3), R = .05 + .17 * g * g; vec2 o = .22 + .56 * vec2(fract(k * 13.7), fract(k * 91.1)); vec2 d = f - o; d.y *= .75;
            float s = smoothstep(R, R * .45, length(d)) * step(.25, k) * smoothstep(1., .7, r); vec3 hell = mix(vec3(.55,.70,.74), vec3(1.12,1.09,1.02), smoothstep(.9, -.6, d.y / R));
            float a2 = a * .16, a3 = max(s * min(1., vL.y * 1.3) * vF, a2); col = mix(col, mix(col, hell, s), vN); a = mix(a, a3, vN); }
          gl_FragColor = vec4(col, a); }
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`;

export class Spray {
  constructor(wave) {
    // Auf der großen Welle fällt dasselbe Wasser weiter und länger: Tempo und Lebensdauer mit mz, Größe der Wolken mit wolke. Je Meter Welle sind es weniger, dafür größere
    const MAX = this.max = wave.ml > 1 ? GROSS : VIELE; this.wolke = wave.ml ** 0.62; this.lang = wave.ml ** 0.75;
    this.wave = wave; this.n = 0; this.carry = {};
    this.p = new Float32Array(MAX * 3); this.v = new Float32Array(MAX * 3); this.a = new Float32Array(MAX * 4); // Größe, Alpha, Alter, Leben
    this.k = new Float32Array(MAX * 3); // Grundgröße, Grundalpha, Wachstum
    this.ruht = new Float32Array(MAX); // Tempo der stehenden Luft: 0 = läuft mit der Welle, -c = steht über Grund
    this.fall = new Float32Array(MAX).fill(1); // wie schnell es fällt: 1 = Tropfen, kleiner = Dunst, der in der Luft hängt
    this.out = new Float32Array(MAX * 3); this.look = new Float32Array(MAX * 3); this.i = 0;
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.out, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('look', new THREE.BufferAttribute(this.look, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uPx: { value: 800 }, uSun: { value: SUN } },
      // look.z: 0 bis 1 Gischt, 2 einzelner Tropfen, 3 bis 4 feiner Nebel (nur nah zu sehen)
      vertexShader: `attribute vec3 look; uniform float uPx; varying vec3 vL; varying float vF, vN;
        void main(){ vec4 p = viewMatrix * vec4(position, 1.); vL = look; vF = smoothstep(.25, 1.1, -p.z);
        gl_Position = projectionMatrix * p; gl_PointSize = look.y <= 0. ? 0. : clamp(look.x * uPx / max(-p.z, .1), 1.5, 170.);
        float nah = smoothstep(9., 5., -p.z); vN = nah * smoothstep(7., 18., gl_PointSize); if (look.z > 2.5) { vL.y *= nah; if (nah <= 0.) gl_PointSize = 0.; } else vN *= smoothstep(.5, .28, look.x); }`,
      fragmentShader: GISCHT_FS,
    });
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }

  add(x, y, z, vx, vy, vz, size, alpha, life, grow = 1, ruht = 0, art = 0, fall = 1) {
    const i = this.i; this.ruht[i] = ruht; this.fall[i] = fall; this.i = (i + 1) % this.max;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.a[i * 4 + 2] = 0; this.a[i * 4 + 3] = life; this.k[i * 3] = size; this.k[i * 3 + 1] = alpha; this.k[i * 3 + 2] = grow; this.look[i * 3 + 2] = art === true ? 2 : art || R();
  }

  // Sehr große Wellen: Die Welle läuft schneller, als der Wind weht. Vom Kamm bleibt Dunst in der Luft stehen, und wo die Lippe einschlägt, steigt das Wasser
  // in Schüben höher als die Wand [Höhe und Menge geschätzt nach Fotos]
  riesig(along, at, o, mz, G) {
    const { P, time: T } = this.wave, c = WAVE.c;
    along('dunst', 5, (z, s) => { s /= mz; if (R() > smooth(-15, -4, s) * smooth(9, 1, s)) return; at(P.uTip - 14 + R() * 16, z, Math.min(s, 0) * mz); const k = R(); this.add(o[0] - k * 2, o[1] + 0.2 + k, z, -c * (0.10 + 0.25 * k), (0.7 + 1.5 * R()) * mz, (R() - 0.5) * 2, (0.35 + 0.75 * k) * G, 0.12, (1.3 + 1.5 * R()) * mz, 2.6, -c * (0.45 + 0.25 * k), 0, 0.10); });
    along('schlag', 16, (z, s) => { s /= mz; const schub = 0.5 + 0.5 * Math.sin(z * 0.19 + T * 1.1) * Math.sin(z * 0.071 - T * 0.7 + 1); if (s < 0 || s > 3.4 || R() > schub * smooth(3.4, 1.2, s)) return; at(P.uTip, z, 0.1 * mz); const k = R(), h = R(); this.add(o[0] + 1 + h * 2 * mz, 0.8 + h, z, (0.2 + 1.6 * h) * mz, (2.2 + 6.2 * k * (0.4 + 0.6 * schub)) * mz, (R() - 0.5) * 2.4 * mz, (0.28 + 0.62 * h) * G, 0.42, (0.9 + 0.9 * k) * mz, 2.2, 0, 0, 0.62); });
  }

  // die Bezugswelle hat gewechselt: alles, was in der Luft ist, bleibt über Grund, wo es war
  schieben(dx) { for (let i = 0; i < this.max; i++) this.p[i * 3] += dx; }

  klappen() { for (let i = 2; i < this.p.length; i += 3) { this.p[i] *= -1; this.v[i] *= -1; } }      // z ist jetzt sein Gegenteil, siehe rig.js
  leeren() { for (let i = 0; i < this.max; i++) this.a[i * 4 + 3] = 0; }

  rate(key, perSec, dt, fn) { let c = (this.carry[key] || 0) + perSec * dt; while (c >= 1) { c--; fn(); } this.carry[key] = c; }

  update(dt, surfer, oz) {
    const w = this.wave, { mz, ml } = w, G = this.wolke, P = w.P, o = [0, 0], zb = w.zBreak, at = (u, z, s) => w.profile(u, s, w.mixAt(z), o);
    // Überall gleich dicht pro Meter Welle: bricht eine Sektion auf voller Länge, spritzt es auch auf voller Länge
    // Am Beachbreak bricht es an vielen Stellen zugleich: Die gefahrene Seite spritzt wie sonst, die andere fast so viel, weiter weg genügt weniger
    const F = w.gipfel ? w.fronten(surfer.p[2]) : null, along = F ? (key, perM, fn) => F.forEach(([f, r], i) => { const eigen = f > w.ende - 5 && f < w.hinten + 5; this.rate(key + i, perM * 62 * (eigen ? (r < 0 ? 1 : 0.8) : 0.3), dt, () => { const z = f + r * (26 - 62 * R()); fn(z, w.sAt(z)); }); })
      : (key, perM, fn) => this.rate(key, perM * 62, dt, () => { const z = zb - 26 * this.lang + R() * 62 * this.lang; fn(z, w.sAt(z)); });
    // Wind reißt feine Gischt von der Kante
    // Ablandig weht sie als Fahne über den Rücken der Welle und regnet dahinter herunter, auflandig bleibt sie an der Lippe
    const wi = w.wind, ab = Math.max(smooth(3.5, 10.5, -wi.auf) * wi.boe, ml > 1 ? 0.22 : 0), auf = wi.auflandig, U = wi.U;
    along('lip', 13 - 5 * auf, (z, s) => { if (s < -10 * mz || s > mz) return; at(P.uTip - 6 + R() * 12, z, s); this.add(o[0], o[1] + 0.05, z, (-2.5 - R() * 3) * mz + auf * 5, (1.2 + R() * 2.2) * mz, (R() - 0.5) * mz, (0.10 + R() * 0.16) * G, 0.20, (0.7 + R() * 0.7) * mz, 3); });
    // Die Fahne: dicht an der Kante, wo die Lippe gerade wirft, und schubweise mit den Böen
    if (ab > 0.02) along('fahne', 150 * ab, (z, s) => { s /= mz; const d = smooth(-17, -5, s) * smooth(2.5, -0.5, s) * (0.55 + 0.45 * Math.sin(z * 0.9 + w.time * 1.7) * Math.sin(z * 0.37 - w.time * 0.8)); if (R() > d) return; at(P.uTip - 12 + R() * 14, z, s * mz); const k = R(); this.add(o[0], o[1] + 0.06, z, (-4 - k * 4) * mz - U * 0.3, (1.6 + R() * 3.4) * mz, (R() - 0.5) * 1.4 * mz, (0.16 + k * 0.34) * G, 0.50, (0.8 + R() * 1.3) * mz, 4.2); });
    if (ab > 0.05) along('regen', 22 * ab, (z, s) => { if (s < -14 * mz || s > 0.5 * mz) return; at(P.uTip - 4 + R() * 8, z, s); this.add(o[0], o[1] + 0.08, z, -3 - R() * 3 - U * 0.3, 1.8 + R() * 3.2, (R() - 0.5) * 1.5, 0.015 + R() * 0.03, 0.75, 1.5 + R() * 0.8, 0.3); });
    if (ml > 1) this.riesig(along, at, o, mz, G);
    // Von brechenden Kämmen der Windsee reißt der Wind Tropfen ab
    if (wi.stark > 0.5 && wi.form > 0.5 && wi.schwelle < 2.4) this.rate('kamm', 1500 * smooth(2.4, 1.6, wi.schwelle), dt, () => {
      const r = 3 + 42 * R(), q = R() * 6.283, x = surfer.p[0] + r * Math.cos(q), z = surfer.p[2] + r * Math.sin(q); if (x > -10 && x < 16) return; const X = x + w.muster[0], Z = z + w.muster[1], k = wi.kamm(X, Z); if (k < 0.05) return;
      const [dx, dz] = wi.richtung, m = 0.35 + R() * 0.3; this.add(x, wi.hoehe(X, Z) + 0.03, z, dx * U * m - WAVE.c, 0.5 + R() * 1.5, dz * U * m, 0.03 + R() * 0.12, 0.35 + R() * 0.3, 0.35 + R() * 0.5, 2.5, -WAVE.c);
    });
    // Eine Kabbelwelle klatscht dem Liegenden ins Gesicht
    if (surfer.spritzer) { const s = surfer, [dx, dz] = wi.richtung; for (let i = 0; i < 90 * s.spritzer; i++) { const k = R(), l = (R() - 0.5) * 1.6; this.add(s.p[0] + s.h[0] * 0.9 + s.right[0] * l, s.p[1] + 0.25 + R() * 0.3, s.p[2] + s.h[2] * 0.9 + s.right[2] * l, dx * (1 + 3 * k) - WAVE.c, 1.0 + R() * 2.6, dz * (1 + 3 * k), 0.02 + R() * 0.08, 0.75, 0.4 + R() * 0.5, 1.5, -WAVE.c); } s.spritzer = 0; }
    // Lippe schlägt ein, danach die Walze: aus der Simulation, sonst gewürfelt
    // Steht oder liegt der Surfer nah am Schaum, kommt um ihn herum feiner Sprühnebel dazu
    const px = surfer.p[0], pz = surfer.p[2], weit = Math.hypot(Math.max(0, px - 7.5 * w.L, -2 - px), Math.max(0, w.sAt(pz) > 0 ? 0 : Math.abs(pz - zb))), nah = (fn) => { const d = smooth(9, 3, weit); if (d > 0) this.rate('nebel', 520 * d, dt, () => { this.nz = ((this.nz ?? 0) + 0.618034) % 1; const z = pz + (this.nz - 0.5) * 10; fn(z, w.sAt(z)); }); };
    if (this.sim) this.sim(this, along, nah); else {
    along('hit', 105, (z, s) => { if (s < -0.4 || s > w.param(z, 'bore', 0) + 2.4) return; const k = R(); at(P.uTip, z, Math.min(s, 0.2)); this.add(o[0] + R() * 1.0, Math.max(0, o[1]) + 0.1 + R() * 0.4, z, 0.5 + R() * 3.4, 2.2 + k * 4.6, (R() - 0.6) * 3, 0.16 + R() * 0.42, 0.62, 0.6 + k * 0.6, 1.8); });
    // Walze
    along('roll', 62, (z, s) => { const d = s - w.param(z, 'bore', 0) - 1.2; if (d < 0 || R() > Math.exp(-d / 11)) return; const y = R(); this.add(5.0 - y * 1.6 + R() * 0.5, y * 1.75, z, 0.4 + R() * 2.4, 0.5 + R() * 2.9, (R() - 0.5) * 1.6, 0.30 + R() * 0.70, 0.55, 0.45 + R() * 0.55, 1.6); });
    }
    // Kopfüber in die Wand (Closeout): Wo die Hände hineingehen, spritzt es kurz auf
    const tief = surfer.status === 'ride' ? surfer.tief || 0 : 0; if (tief > 0.12 && this.tief > 0 && this.tief <= 0.12) for (let s = surfer, i = 0; i < 110; i++) { const k = R(), a = R() * 6.283, q = (c) => s.p[c] + s.nb[c] * (s.leg + 0.25) + (s.right[c] * Math.cos(a) + s.h[c] * Math.sin(a)) * 0.35 * k, vv = (c) => -s.nb[c] * (1 + 2.6 * R()) + (s.right[c] * Math.cos(a) + s.h[c] * Math.sin(a)) * (0.6 + 1.8 * R()); this.add(q(0), q(1), q(2), vv(0), vv(1) + 1.6, vv(2) - 1, 0.03 + R() * 0.12, 0.7, 0.35 + R() * 0.5, 2.0); }
    this.tief = tief;
    // Board
    if (surfer.status === 'ride' && !surfer.air && !tief) {
      const s = surfer, side = Math.abs(s.side), dir = Math.sign(s.side) || 1, f = s.f, power = Math.max(0, side + 9 * s.skid - 5.5) * Math.min(1.4, s.w / 8) * mz;
      const emit = (n, str) => this.rate('b' + n, str, dt, () => {
        const l = 0.09 - 0.46 * s.board.length + R() * 0.7, e = s.board.width / 2 - 0.025, k = R();
        const out = (0.8 + side * 0.20 * (0.4 + k)) * mz, up = (0.7 + side * 0.13 * (0.3 + R())) * mz;
        const q = (c) => s.p[c] + s.h[c] * l - s.right[c] * dir * e + f.n[c] * 0.04;
        const vv = (c) => s.v[c] * 0.55 + f.up[c] * f.q * 0.35 - s.right[c] * dir * out + f.n[c] * up + (R() - 0.5) * 1.1;
        this.add(q(0), q(1), q(2), vv(0), vv(1), vv(2), (0.035 + R() * 0.13) * mz, 0.62, (0.35 + R() * 0.65) * mz, 2.4);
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
    const { p, v, a, k, out, look, ruht, fall } = this, [wx, wz] = wi.stark || !wi.ruhig ? wi.mehr : [0, 0], zug = dt * 1.4;      // Wind nimmt die Tropfen mit, gerechnet als Unterschied zum gewohnten Wind
    for (let i = 0; i < this.max; i++) {
      const i3 = i * 3, i4 = i * 4;
      if (a[i4 + 3] <= 0) { look[i3 + 1] = 0; continue; }
      a[i4 + 2] += dt; const t = a[i4 + 2] / a[i4 + 3];
      if (t >= 1) { a[i4 + 3] = 0; look[i3 + 1] = 0; continue; }
      const drag = Math.exp(-dt * 0.9);
      v[i3] = ruht[i] + (v[i3] - ruht[i]) * drag + wx * zug; v[i3 + 1] = v[i3 + 1] * drag - WAVE.g * dt * 0.85 * fall[i]; v[i3 + 2] = v[i3 + 2] * drag + wz * zug;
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
  klappen() { for (const p of this.pts) { p.z *= -1; p.r[2] *= -1; } }
  update(dt, s, oz) {
    const w = this.wave; this.acc += dt;
    if (this.acc > 0.045 && s.status === 'ride') {
      this.acc = 0; this.run = (this.run || 0) + s.w * 0.045;
      if (!s.air && !s.tief && !(w.zu && s.u > w.P.uTip)) this.pts.unshift({ u: s.u, z: s.z - s.h[2] * (0.46 * s.board.length - 0.14), r: [...s.right], t: 0, d: this.run, k: Math.min(1, 0.45 + Math.abs(s.side) * 0.045) });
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
