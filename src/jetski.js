// Jetski mit Fahrer, Rettungsschlitten und Seil, nur für Nazaré. Alles aus einfachen Körpern gebaut und zu einem Netz mit Farben je Punkt
// verschmolzen (rund 3.000 Dreiecke, ein Aufruf). Maße und Form sind geschätzt, kein bestimmtes Modell. Wo er fährt, sagt schlepp.js.
import * as THREE from 'three';
import { clamp, lerp, WAVE } from './profile.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), R = Math.random;
const FARBE = { rumpf: '#f1eee6', bauch: '#1b2126', streif: '#d8432b', sitz: '#22272b', anzug: '#14181c', weste: '#e2622a', helm: '#d9b52a', haut: '#b98563', matte: '#2c4f8f', metall: '#8b9298' };

function sammler() {
  const pos = [], nor = [], far = [];
  const dazu = (g, farbe) => { const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); const c = new THREE.Color(farbe); pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); for (let i = 0; i < q.attributes.position.count; i++) far.push(c.r, c.g, c.b); };
  return {
    dazu,
    // Kapsel von a nach b
    glied(a, b, r, farbe, r2 = r) { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r2, r, d.length(), 9, 1), k = new THREE.SphereGeometry(r, 9, 6), k2 = new THREE.SphereGeometry(r2, 9, 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())).translate(...a.clone().add(b).multiplyScalar(0.5).toArray()); dazu(g.toNonIndexed(), farbe); dazu(k.translate(...a.toArray()).toNonIndexed(), farbe); dazu(k2.translate(...b.toArray()).toNonIndexed(), farbe); },
    // Haut über Querschnitte: ringe [z, [[x, y], ...]] von vorn nach hinten, links gespiegelt. farben je Streifen
    haut(ringe, farben) {
      const n = ringe[0][1].length, P = (i, j, s) => { const [z, r] = ringe[i], [x, y] = r[j]; return [s * x, y, z]; };
      for (let j = 0; j < n - 1; j++) { const p = []; for (let i = 0; i < ringe.length - 1; i++) for (const s of [1, -1]) { const a = P(i, j, s), b = P(i, j + 1, s), c = P(i + 1, j, s), d = P(i + 1, j + 1, s); s > 0 ? p.push(...a, ...b, ...c, ...c, ...b, ...d) : p.push(...a, ...c, ...b, ...b, ...c, ...d); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); dazu(g, farben[j]); }
    },
    fertig() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(far, 3)); return g; },
  };
}

function modell() {
  const S = sammler(), F = FARBE;
  // Rumpf, 3,3 m lang: Kiel, Kimm, Scheuerleiste, Deckkante, Mitte
  const rumpf = [[-1.72, 0.03, 0.40, 0.50], [-1.55, 0.20, 0.22, 0.56], [-1.2, 0.40, 0.06, 0.60], [-0.7, 0.54, -0.04, 0.62], [0, 0.60, -0.08, 0.56], [0.8, 0.60, -0.08, 0.46], [1.45, 0.56, -0.06, 0.42]].map(([z, b, k, d]) => [z, [[0, k], [b * 0.72, k + 0.13], [b, k + 0.30 > d ? d - 0.04 : lerp(k + 0.28, d, 0.45)], [b * 0.92, d], [b * 0.55, d + 0.05], [0, d + 0.07]]]);
  S.haut(rumpf, [F.bauch, F.bauch, F.streif, F.rumpf, F.rumpf]); { const [, r] = rumpf.at(-1), g = new THREE.Shape(); g.moveTo(0, r[0][1]); for (const [x, y] of r.slice(1)) g.lineTo(x, y); for (const [x, y] of r.slice(0, -1).reverse()) g.lineTo(-x, y); S.dazu(new THREE.ShapeGeometry(g).translate(0, 0, 1.45), F.bauch); }
  // Haube und Sitz
  S.haut([[-1.25, 0.10, 0.66], [-0.95, 0.27, 0.84], [-0.6, 0.31, 1.02], [-0.35, 0.24, 1.08], [-0.2, 0.19, 0.90]].map(([z, b, h]) => [z, [[b, 0.55], [b * 0.92, h - 0.12], [b * 0.5, h], [0, h + 0.02]]]), [F.rumpf, F.streif, F.bauch]);
  S.haut([[-0.28, 0.17, 0.86], [0.1, 0.19, 0.84], [0.6, 0.21, 0.88], [1.05, 0.20, 0.90], [1.2, 0.17, 0.78]].map(([z, b, h]) => [z, [[b + 0.05, 0.5], [b, h - 0.08], [b * 0.6, h], [0, h + 0.01]]]), [F.rumpf, F.sitz, F.sitz]);
  S.glied(V(-0.36, 1.12, -0.42), V(0.36, 1.12, -0.42), 0.022, F.metall); S.glied(V(0, 0.95, -0.5), V(0, 1.12, -0.42), 0.04, F.bauch);
  // Schlitten hinten: flache Matte mit Griffen
  S.haut([[1.42, 0.36, 0.10], [1.6, 0.46, 0.08], [2.6, 0.48, 0.05], [2.85, 0.40, 0.08]].map(([z, b, y]) => [z, [[0, y - 0.05], [b, y - 0.03], [b, y + 0.10], [b * 0.9, y + 0.15], [0, y + 0.15]]]), [F.bauch, F.matte, F.matte, F.matte]); for (const x of [-0.36, 0.36]) S.glied(V(x, 0.26, 1.75), V(x, 0.26, 2.55), 0.018, F.streif);
  // Fahrer: sitzt, leicht nach vorn, Blick voraus
  for (const s of [-1, 1]) { S.glied(V(s * 0.12, 0.98, 0.38), V(s * 0.30, 0.86, -0.02), 0.095, F.anzug, 0.07); S.glied(V(s * 0.30, 0.86, -0.02), V(s * 0.32, 0.50, 0.16), 0.068, F.anzug, 0.05); S.glied(V(s * 0.32, 0.47, 0.20), V(s * 0.32, 0.46, 0.0), 0.05, F.bauch); S.glied(V(s * 0.21, 1.44, 0.16), V(s * 0.33, 1.22, -0.06), 0.055, F.anzug, 0.045); S.glied(V(s * 0.33, 1.22, -0.06), V(s * 0.30, 1.13, -0.39), 0.043, F.anzug, 0.035); S.glied(V(s * 0.30, 1.13, -0.39), V(s * 0.27, 1.13, -0.43), 0.042, F.haut); }
  S.glied(V(0, 1.02, 0.38), V(0, 1.38, 0.20), 0.155, F.weste, 0.175); S.glied(V(-0.13, 1.42, 0.17), V(0.13, 1.42, 0.17), 0.085, F.weste); S.glied(V(0, 1.46, 0.15), V(0, 1.58, 0.11), 0.055, F.haut); S.dazu(new THREE.SphereGeometry(0.135, 14, 10).scale(1, 1.05, 1.12).translate(0, 1.69, 0.08), F.helm); S.dazu(new THREE.SphereGeometry(0.105, 12, 8).translate(0, 1.655, 0.02), F.haut);
  return S.fertig();
}

const SEIL = 22;                                      // Stücke im Seil
export class Jetski {
  constructor(shared) {
    const lager = this.gruppe = new THREE.Group(); this.mesh = new THREE.Mesh(modell(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; lager.add(this.mesh);
    const g = this.seil = new THREE.BufferGeometry(), idx = []; this.sp = new Float32Array((SEIL + 1) * 4 * 3); g.setAttribute('position', new THREE.BufferAttribute(this.sp, 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < SEIL; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); } g.setIndex(idx);
    this.leine = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#c9572c', side: THREE.DoubleSide })); this.leine.frustumCulled = false; lager.add(this.leine);
    this.griff = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.32, 8), new THREE.MeshStandardMaterial({ color: '#23282c', roughness: 0.7 })); this.griff.frustumCulled = false; this.griff.castShadow = true; lager.add(this.griff);
    this.lose = null; this.hand = V(0, 0, 0); void shared; this.gischt = 0;
  }

  // Wo die Hände das Seil halten: vor der Brust, zum Jetski hin. rig.js hat den Kopf schon gesetzt. Im Raum des Bildes (z minus oz)
  griffAn(rig, ski, oz) {
    const zug = V(ski.p[0], ski.p[1] + 0.5, ski.p[2] - oz).sub(rig.kopf).normalize(), hoch = rig.body.clone(), achse = zug.clone().cross(hoch).normalize(); this.hand.copy(rig.kopf).addScaledVector(hoch, -0.34).addScaledVector(zug, 0.50); this.achse = achse;
    return { p: this.hand, achse, zug };
  }

  // k: Zustand des Jetskis aus schlepp.js, amSeil: der Surfer hält den Griff
  update(dt, k, rig, amSeil, oz, t) {
    const n = V(...k.n), h = V(...k.h), kipp = Math.sin(t * 6.1) * 0.02 + Math.sin(t * 9.7 + 1) * 0.015, r = h.clone().cross(n).normalize(); h.addScaledVector(n, 0.06 + kipp).normalize(); const o = r.clone().cross(h).normalize(), p = V(k.p[0], k.p[1], k.p[2] - oz).addScaledVector(n, 0.02 + 0.05 * Math.sin(t * 5.3));
    this.mesh.matrix.makeBasis(r, o, h.clone().negate()).setPosition(p); this.mesh.matrixWorldNeedsUpdate = true;
    // Seil vom Heck des Jetskis zum Griff, am Schluss fällt es lose ins Wasser und schleift hinterher
    const a = p.clone().addScaledVector(o, 0.52).addScaledVector(h, -1.5); let b; if (amSeil) { b = this.hand.clone(); this.lose = { p: b.clone(), v: V(0, 1.5, 0), oz, t: 0 }; } else if (this.lose) { const L = this.lose; L.t += dt; L.p.z += L.oz - oz; L.oz = oz; const d = a.clone().sub(L.p), l = d.length(); L.v.y -= 9.81 * dt; if (l > 11) { L.p.addScaledVector(d, (l - 11) / l); L.v.multiplyScalar(0.9); } L.p.addScaledVector(L.v, dt); L.p.y = Math.max(L.p.y, p.y - 0.5 - 0.35 * L.t); b = L.p; } 
    this.leine.visible = this.griff.visible = !!b && (amSeil || this.lose.t < 2.6); if (!this.leine.visible) return;
    const d = b.clone().sub(a), hang = amSeil ? 0.10 + 0.05 * Math.sin(t * 13) : 0.5, q = V(d.z, 0, -d.x).normalize(), u = V(0, 1, 0), dick = amSeil && rig.amSeil ? 0.005 : 0.011;
    for (let i = 0; i <= SEIL; i++) { const f = i / SEIL, m = a.clone().addScaledVector(d, f); m.y -= hang * 4 * f * (1 - f); for (const [c, x, y] of [[0, 1, 0], [1, 0, 1], [2, -1, 0], [3, 0, -1]]) { const j = (i * 4 + c) * 3; this.sp[j] = m.x + (q.x * x + u.x * y) * dick; this.sp[j + 1] = m.y + (q.y * x + u.y * y) * dick; this.sp[j + 2] = m.z + (q.z * x + u.z * y) * dick; } }
    this.seil.attributes.position.needsUpdate = true; this.griff.position.copy(b); this.griff.quaternion.setFromUnitVectors(V(0, 1, 0), amSeil ? this.achse : q);
  }

  // Bugwelle, Schraubenwasser und der Strahl nach hinten oben
  spritzen(dt, spray, k) {
    const c = WAVE.c, w = Math.hypot(k.v[0] + c, k.v[2]), kraft = clamp((w - 5) / 14) * k.gas; if (kraft <= 0) return; const h = k.h, r = [h[2], 0, -h[0]];
    spray.rate('ski', 420 * kraft, dt, () => { const s = R() < 0.5 ? -1 : 1, l = -1.3 + R() * 2.2, x = 0.55 * s, q = R(); spray.add(k.p[0] + h[0] * l + r[0] * x, k.p[1] + h[1] * l + 0.06, k.p[2] + h[2] * l + r[2] * x, k.v[0] * 0.6 + r[0] * s * (1.5 + 3.5 * q), 0.8 + 2.4 * R(), k.v[2] * 0.6 + r[2] * s * (1.5 + 3.5 * q), 0.05 + 0.16 * R(), 0.5, 0.35 + 0.5 * R(), 2.6, -c * 0.6); });
    spray.rate('strahl', 520 * kraft, dt, () => { const q = R(), l = 2.8; spray.add(k.p[0] - h[0] * l, k.p[1] - h[1] * l + 0.1, k.p[2] - h[2] * l, k.v[0] - h[0] * (4 + 5 * q) + (R() - 0.5) * 1.6, 2.2 + 3.6 * R(), k.v[2] - h[2] * (4 + 5 * q) + (R() - 0.5) * 1.6, 0.08 + 0.22 * R(), 0.42, 0.5 + 0.6 * R(), 2.4, -c); });
  }
}

