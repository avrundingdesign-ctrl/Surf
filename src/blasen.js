// Luftblasen beim Tauchen: Sie kommen von den Händen, der Nase des Bretts und aus dem Mund, und unter dem Weißwasser hängt das Wasser voll davon.
// Alle treiben mit derselben Strömung, die auch am Brett zieht (strom in tauchgang.js). So sieht man, wohin das Wasser läuft. Nur Aussehen, Mengen und Größen sind geschätzt.
// Rollt die Schaumwalze über einen, kommen dazu große, weiche Schwaden dicht unter der Oberfläche: Der Schaum quillt von oben herunter und zieht mit ihr über einen weg.
// Gezeichnet werden sie nur, solange das Auge unter Wasser ist. Orte liegen fest über Grund wie die Muster auf dem Wasser (m = Versatz dazwischen), darum stört kein Wechsel der Bezugswelle.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { clamp, lerp } from './profile.js';

const R = Math.random, N = 300, LEER = -99, SCHWADE = 0.04;      // größer ist keine Blase, sondern eine Schwade, Halbmesser in m
export class Blasen {
  // uPx: Größe eines Meters in einem Meter Abstand, in Bildpunkten (dieselbe wie bei der Gischt)
  constructor(shared, uPx) {
    this.p = Array.from({ length: N }, () => ({ x: 0, y: LEER, z: 0, vx: 0, vy: 0, vz: 0, r: 0, t: 1, leben: 0, auf: 0, w: 0 })); this.i = 0; this.quellen = {}; this.rest = {}; this.war = 0;
    const g = this.geo = new THREE.BufferGeometry(); this.ort = new Float32Array(N * 3); this.art = new Float32Array(N * 2); g.setAttribute('position', new THREE.BufferAttribute(this.ort, 3)); g.setAttribute('art', new THREE.BufferAttribute(this.art, 2));
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...shared, uPx },
      vertexShader: `attribute vec2 art; uniform float uPx; varying vec3 vP; varying float vA, vG, vS, vW; void main(){ vP = position; vec4 e = viewMatrix * vec4(position, 1.); float d = max(.05, -e.z), g = 2. * art.x * uPx / d; vS = step(${SCHWADE}, art.x); vG = min(g, mix(46., 420., vS)); vA = art.y * min(1., g / 2.2) * smoothstep(.10, mix(.28, 1.1, vS), d); vW = fract(art.x * 371.) * 6.283; gl_PointSize = max(vG, 2.2); gl_Position = art.y > 0. ? projectionMatrix * e : vec4(2., 2., 2., 1.); }`,
      // Eine Blase ist am Rand hell und in der Mitte fast durchsichtig, oben spiegelt sich das Licht. Ganz kleine sind nur ein Punkt
      fragmentShader: `varying vec3 vP; varying float vA, vG, vS, vW; uniform float uUnter; ${SKY_GLSL}
        void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = length(q); if (r > 1.) discard; float gross = smoothstep(5., 14., vG), rand = mix(1., .16 + .75 * smoothstep(.55, .92, r), gross), licht = gross * smoothstep(.42, .1, length(q - vec2(-.28, -.42))), weich = smoothstep(1., mix(.2, .86, gross), r);
          if (vS > .5) { vec2 t = mat2(cos(vW), sin(vW), -sin(vW), cos(vW)) * q * .11 + vW; float n = texture2D(tFoam, t * 1.6).b * .55 + texture2D(tFoam, t * 4.3).b * .45; weich = smoothstep(.10, 1.15, 1. - r + (n - .5) * 2.2) * smoothstep(1., .6, r); rand = 1.; licht = 0.; }
          vec3 V = vP - cameraPosition; float dist = length(V); vec3 c = mix(vec3(.52,.78,.84) * (1.05 - .30 * q.y), vec3(1.1), licht); c = mix(c, wassertiefe(V / dist), 1. - exp(-uTief.w * 1.5 * dist)); gl_FragColor = vec4(c, vA * uUnter * weich * max(rand, licht));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.visible = false;
  }
  leeren() { for (const b of this.p) b.y = LEER; this.quellen = {}; this.war = 0; }
  klappen() { for (const b of this.p) { b.z *= -1; b.vz *= -1; } this.quellen = {}; }      // z ist jetzt sein Gegenteil, siehe rig.js
  // r: Halbmesser, m. auf: so schnell steigt sie, m/s
  neu(x, y, z, vx, vy, vz, r, leben) { const b = this.p[this.i]; this.i = (this.i + 1) % N; Object.assign(b, { x, y, z, vx, vy, vz, r, leben, t: 0, auf: r < SCHWADE ? 0.10 + 14 * r : 0, w: R() * 6.283 }); }
  // je Sekunde so viele, unabhängig von der Bildrate
  rate(was, n, dt, tu) { let k = (this.rest[was] ?? 0) + n * dt; while (k >= 1) { k--; tu(); } this.rest[was] = k; }

  // paddler im Wasser, sonst null. m, oz: Lage des Musters und der Szene wie in main.js
  update(dt, paddler, rig, m, oz) {
    const G = paddler?.gang, unter = paddler ? rig.unter : 0; if (!G || (unter < 0.02 && this.war < 0.02 && !(G.mitte > 0.05))) { if (this.mesh.visible) { this.mesh.visible = false; this.leeren(); } return; }
    const B = rig.board.matrix, L = paddler.board.length, W = paddler.board.width * 0.42, c = Math.cos(paddler.psi), s = Math.sin(paddler.psi), [vo, ho, re] = G.strom, sx = vo * c - re * s, sz = vo * s + re * c, roll = 3.0 * G.walze, oben = paddler.f.y - 0.02, X = m[0], Z = oz + m[1];      // Strömung in den Achsen der Szene
    const heraus = (was, ort, viel) => { const p = new THREE.Vector3(...ort).applyMatrix4(B), a = this.quellen[was]; p.x += X; p.z += Z; const v = a && dt > 0 ? p.clone().sub(a.p).divideScalar(dt) : new THREE.Vector3(); if (v.length() > 9) v.set(0, 0, 0); const nass = p.y < oben, schnell = Math.hypot(v.x - sx, v.y - ho, v.z - sz), eins = (k) => { const q = 0.05 * k; this.neu(p.x + (R() - 0.5) * q * 2, p.y + (R() - 0.5) * q, p.z + (R() - 0.5) * q * 2, v.x * 0.5 + (R() - 0.5) * 0.5 * k, v.y * 0.5 + (R() - 0.5) * 0.4 * k, v.z * 0.5 + (R() - 0.5) * 0.5 * k, 0.0014 + 0.0075 * R() ** 2.5, 0.35 + 0.7 * R()); };
      if (nass && a && !a.nass) for (let i = 0; i < viel; i++) eins(2.4);      // beim Eintauchen reißt es Luft mit hinunter
      else if (nass) this.rate(was, clamp((schnell - 0.35) * 28, 0, 45) + 10 * clamp(G.wild[0]), dt, () => eins(1)); this.quellen[was] = { p, nass }; };
    if (dt > 0) {
      const wild = clamp((G.wild[0] + G.wild[1]) / 2); heraus('l', [-W, 0.05, -0.36], 16); heraus('r', [W, 0.05, -0.36], 16); heraus('nase', [0, 0.06, -0.50 * L], 14);
      const auge = rig.cam.position, d = new THREE.Vector3(); rig.cam.getWorldDirection(d); const q = new THREE.Vector3(0, 1, 0).cross(d).normalize();
      // Der Kopf geht unter: ein Schwall Blasen vor den Augen, der gleich wieder aufsteigt
      if (unter > 0.9 && this.war <= 0.9) for (let i = 0; i < 120; i++) { const e = 0.28 + 0.9 * R(), a = (R() - 0.5) * 1.8 * e; this.neu(auge.x + X + d.x * e + q.x * a, Math.min(oben - 0.05 - 0.15 * R(), auge.y + d.y * e + (R() - 0.5) * 1.1 * e), auge.z + Z + d.z * e + q.z * a, sx, -0.7 - 0.9 * R(), sz, 0.0018 + 0.010 * R() ** 2.5, 0.3 + 0.55 * R()); }
      // Atem: Er hält die Luft an und lässt sie stoßweise heraus, beim Auftauchen mehr
      const stoss = G.art === 'hoch' ? 26 : G.t % 1.25 < 0.28 ? 20 : 1.5; if (unter > 0.6) this.rate('mund', stoss, dt, () => { const e = 0.24 + 0.08 * R(); this.neu(auge.x + X + d.x * e + q.x * (R() - 0.5) * 0.10, auge.y - 0.17 + 0.05 * R(), auge.z + Z + d.z * e + q.z * (R() - 0.5) * 0.10, d.x * 0.5, 0.15, d.z * 0.5, 0.002 + 0.006 * R() * R(), 0.5 + 0.7 * R()); });
      // Unter dem Weißwasser: feine Blasen überall vor ihm, sie ziehen mit dem Wasser
      this.rate('schaum', (130 * wild + 170 * G.walze) * clamp(unter), dt, () => { const e = 0.5 + 2.6 * R(), a = (R() - 0.5) * 1.9 * e; this.neu(auge.x + X + d.x * e + q.x * a, Math.min(oben - 0.03, auge.y + (R() - 0.40) * 1.1 * e), auge.z + Z + d.z * e + q.z * a, sx, ho, sz, 0.0026 + 0.0090 * R() ** 2.2, 0.5 + 0.8 * R()); });
      // Die Walze selbst: Schwaden, von vorn und oben. Sie rollt zum Strand, also in der Szene nach +x
      this.rate('walze', 48 * clamp(1.3 * G.walze - 0.1) * clamp(unter), dt, () => { const a = (R() - 0.5) * 7; this.neu(auge.x + X - (1.8 + 4.2 * R()), oben - 0.10 - 0.55 * R(), auge.z + Z + a, 3.4, -0.3 - 0.5 * R(), 0, 0.45 + 0.65 * R(), 0.7 + 0.4 * R()); });
      const zug = 1 - Math.exp(-dt * 7);
      for (const b of this.p) { if (b.y === LEER) continue; b.t += dt; if (b.t > b.leben || (b.y > oben && b.r < SCHWADE)) { b.y = LEER; continue; } if (b.y > oben - 0.1) b.y = oben - 0.1; const w = 0.10 * Math.sin(b.w + b.t * 13); b.vx += ((b.r < SCHWADE ? sx + roll : 3.4) + w - b.vx) * zug; b.vy += (ho + b.auf - b.vy) * zug; b.vz += (sz + 0.10 * Math.cos(b.w + b.t * 11) - b.vz) * zug; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; }
    }
    this.p.forEach((b, i) => { const lebt = b.y !== LEER; this.ort[i * 3] = b.x - X; this.ort[i * 3 + 1] = b.y; this.ort[i * 3 + 2] = b.z - Z; this.art[i * 2] = b.r; this.art[i * 2 + 1] = !lebt ? 0 : b.r < SCHWADE ? lerp(0.9, 0, clamp((b.t / b.leben - 0.6) / 0.4)) * clamp(b.t / 0.05) : 0.40 * Math.sin(Math.PI * clamp(b.t / b.leben)); });
    this.geo.attributes.position.needsUpdate = this.geo.attributes.art.needsUpdate = true; this.war = unter; this.mesh.visible = unter > 0.02;
  }
}
