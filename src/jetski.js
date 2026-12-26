// Jetski mit Fahrer, Rettungsschlitten und Seil, nur für Nazaré. Alles aus einfachen Körpern gebaut und zu einem Netz mit Farben je Punkt
// verschmolzen (rund 3.000 Dreiecke, ein Aufruf). Maße und Form sind geschätzt, kein bestimmtes Modell. Wo er fährt, sagt schlepp.js.
import * as THREE from 'three';
import { clamp, lerp, WAVE } from './profile.js';
import { GRIFF } from './pose.js';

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
  S.glied(V(0, 0.18, 2.74), V(0, 0.27, 2.80), 0.016, F.metall); S.dazu(new THREE.TorusGeometry(0.028, 0.007, 6, 14).translate(0, 0.27, 2.82), F.metall);      // Öse fürs Seil
  // Fahrer: sitzt, leicht nach vorn, Blick voraus
  for (const s of [-1, 1]) { S.glied(V(s * 0.12, 0.98, 0.38), V(s * 0.30, 0.86, -0.02), 0.095, F.anzug, 0.07); S.glied(V(s * 0.30, 0.86, -0.02), V(s * 0.32, 0.50, 0.16), 0.068, F.anzug, 0.05); S.glied(V(s * 0.32, 0.47, 0.20), V(s * 0.32, 0.46, 0.0), 0.05, F.bauch); S.glied(V(s * 0.21, 1.44, 0.16), V(s * 0.33, 1.22, -0.06), 0.055, F.anzug, 0.045); S.glied(V(s * 0.33, 1.22, -0.06), V(s * 0.30, 1.13, -0.39), 0.043, F.anzug, 0.035); S.glied(V(s * 0.30, 1.13, -0.39), V(s * 0.27, 1.13, -0.43), 0.042, F.haut); }
  S.glied(V(0, 1.02, 0.38), V(0, 1.38, 0.20), 0.155, F.weste, 0.175); S.glied(V(-0.13, 1.42, 0.17), V(0.13, 1.42, 0.17), 0.085, F.weste); S.glied(V(0, 1.46, 0.15), V(0, 1.58, 0.11), 0.055, F.haut); S.dazu(new THREE.SphereGeometry(0.135, 14, 10).scale(1, 1.05, 1.12).translate(0, 1.69, 0.08), F.helm); S.dazu(new THREE.SphereGeometry(0.105, 12, 8).translate(0, 1.655, 0.02), F.haut);
  return S.fertig();
}

const SEIL = 26, SEITEN = 6;                          // Stücke im Seil, Kanten rundum
export const LEINE = {
  oese: [0, 0.27, 2.80],     // hinten am Schlitten, im Raum des Jetskis
  dreieck: 0.42,             // so weit vor dem Griff laufen die beiden Enden zusammen, m
  dick: 0.0042,              // Halbmesser, m. Weit weg nie schmaler als gut ein Bildpunkt
  halt: 0.05, ruck: 6.5,     // so lange gehen die Finger auf, bevor der Griff davonfliegt, s, und so schnell zieht ihn das gespannte Seil weg, m/s [geschätzt]
};
// Griff mit dem Dreieck davor: Rohr mit Schaumstoff, an jedem Ende eine Kappe
function griffNetz() {
  const S = sammler(), l = GRIFF.lang / 2, r = GRIFF.dick, zyl = (r, von, bis, farbe, n = 26) => S.dazu(new THREE.CylinderGeometry(r, r, bis - von, n).translate(0, (von + bis) / 2, 0), farbe);
  zyl(r, -l + 0.018, l - 0.018, '#1d2225'); for (const s of [-1, 1]) { zyl(r + 0.0025, s > 0 ? l - 0.026 : -l, s > 0 ? l : -l + 0.026, '#a83a26'); } return S.fertig();
}
export class Jetski {
  constructor(shared) {
    const lager = this.gruppe = new THREE.Group(); this.mesh = new THREE.Mesh(modell(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; lager.add(this.mesh);
    // Drei Schnüre in einem Netz: das Seil und die zwei kurzen Seiten des Dreiecks
    const g = this.seil = new THREE.BufferGeometry(), idx = [], n = (SEIL + 1 + 4) * SEITEN; for (const [k, name] of [['sp', 'position'], ['sn', 'normal']]) { this[k] = new Float32Array(n * 3); g.setAttribute(name, new THREE.BufferAttribute(this[k], 3).setUsage(THREE.DynamicDrawUsage)); }
    const rohr = (von, st) => { for (let i = 0; i < st; i++) for (let k = 0; k < SEITEN; k++) { const a = (von + i) * SEITEN + k, b = (von + i) * SEITEN + (k + 1) % SEITEN; idx.push(a, b, a + SEITEN, b, b + SEITEN, a + SEITEN); } }; rohr(0, SEIL); rohr(SEIL + 1, 1); rohr(SEIL + 3, 1); g.setIndex(idx);
    this.leine = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#d0622f', roughness: 0.8, side: THREE.DoubleSide })); this.leine.frustumCulled = false; lager.add(this.leine);
    this.griff = new THREE.Mesh(griffNetz(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })); this.griff.frustumCulled = false; this.griff.castShadow = true; lager.add(this.griff);
    this.lose = null; this.hand = V(0, 0, 0); this.achse = V(1, 0, 0); this.oese = V(0, 0, 0); void shared;
  }

  // Der Jetski steht. Zurück kommt, was die Haltung wissen muss: wohin das Seil zieht und wo am Körper oben ist (im Raum des Bildes, z minus oz)
  update(dt, k, rig, oz, t) {
    const n = V(...k.n), h = V(...k.h), kipp = Math.sin(t * 6.1) * 0.02 + Math.sin(t * 9.7 + 1) * 0.015, r = h.clone().cross(n).normalize(); h.addScaledVector(n, 0.06 + kipp).normalize(); const o = r.clone().cross(h).normalize(), p = V(k.p[0], k.p[1], k.p[2] - oz).addScaledVector(n, 0.02 + 0.05 * Math.sin(t * 5.3));
    this.mesh.matrix.makeBasis(r, o, h.clone().negate()).setPosition(p); this.mesh.matrixWorldNeedsUpdate = true; this.unten = p.y; this.oese.set(...LEINE.oese).applyMatrix4(this.mesh.matrix);
    const hoch = rig.body.clone().lerp(V(0, 1, 0), 0.6).normalize(); return { hoch,      // Der Körper liegt schräg an der Wand, den Griff hält man fast waagrecht
       zug: this.oese.clone().sub(rig.kopf).addScaledVector(hoch, GRIFF.tief).normalize() };
  }

  // Seil und Griff, erst wenn der Körper steht: Der Griff sitzt immer dort, wo die Fäuste wirklich sind. faeuste: von figur.js, null ohne Körper.
  // haelt: der Surfer hängt am Seil. v: sein Tempo, damit der losgelassene Griff von dort weiterfliegt
  leineAn(dt, { rig, zug, haelt, faeuste, v, oz, t, kamera, hoehe }) {
    const a = this.oese, g = this.griff, up = V(0, 1, 0);
    if (haelt) {
      if (faeuste) { const [l, r] = faeuste; this.hand.copy(l.p).add(r.p).multiplyScalar(0.5); this.achse.copy(r.p).sub(l.p).normalize(); }
      else { this.hand.copy(rig.kopf).addScaledVector(zug.hoch, -GRIFF.tief).addScaledVector(zug.zug, GRIFF.vor); this.achse.copy(zug.zug).cross(zug.hoch).normalize(); }
      this.lose = null; this.war = { oz, lang: a.distanceTo(this.hand) }; g.position.copy(this.hand); g.quaternion.setFromUnitVectors(up, this.achse);
    } else {
      if (!this.war) { this.leine.visible = g.visible = false; return; }
      const L = this.lose ??= { p: this.hand.clone(), v: V(...v), q: g.quaternion.clone(), oz: this.war.oz, t: 0, um: V(0.3, 0.4, -1).normalize() }, d = a.clone().sub(L.p); L.t += dt; L.p.z += L.oz - oz; L.oz = oz; d.copy(a).sub(L.p); const l = d.length();
      // Erst gehen die Finger auf, dann zieht das gespannte Seil den Griff mit einem Ruck nach vorn weg. Danach schleift er hinterher
      if (faeuste && L.t < LEINE.halt) { L.p.copy(faeuste[0].p).add(faeuste[1].p).multiplyScalar(0.5); if (dt > 0) L.v.fromArray(v).addScaledVector(d, LEINE.ruck / l).y += 1.1; }
      else { L.v.y -= 9.81 * dt; if (this.skiV) { const b = 1 - Math.exp(-dt / 0.55); L.v.x += (this.skiV[0] - L.v.x) * b; L.v.z += (this.skiV[2] - L.v.z) * b; } if (l > this.war.lang) { L.p.addScaledVector(d, (l - this.war.lang) / l); L.v.lerp(V(...(this.skiV ?? [0, 0, 0])), 1 - Math.exp(-dt / 0.12)); } L.p.addScaledVector(L.v, dt); L.q.premultiply(new THREE.Quaternion().setFromAxisAngle(L.um, dt * 7 * Math.exp(-L.t / 0.8))); }
      L.p.y = Math.max(L.p.y, this.unten - 0.5 - 0.35 * L.t); g.position.copy(L.p); g.quaternion.copy(L.q);
    }
    this.leine.visible = g.visible = haelt || this.lose.t < 2.6; if (!this.leine.visible) { this.war = null; return; }
    // Knoten, an dem das Dreieck zusammenläuft, dann straff zum Schlitten. Hat das Seil Luft, hängt es durch
    const m = g.position, z = a.clone().sub(m), weit = z.length(); z.normalize(); const kn = m.clone().addScaledVector(z, LEINE.dreieck), quer = up.clone().applyQuaternion(g.quaternion), ende = [-1, 1].map((s) => m.clone().addScaledVector(quer, s * (GRIFF.lang / 2 - 0.013))), d = a.clone().sub(kn), luft = Math.max(0, this.war.lang - weit), hang = haelt ? 0.012 + 0.006 * Math.sin(t * 31) : Math.min(1.2, 0.02 + Math.sqrt(0.375 * weit * luft), 0.02 + 4.9 * this.lose.t ** 2), fein = 0.9 * Math.tan(kamera.fov / 114.6) / hoehe;
    let i = 0; const ring = (p, r) => { const dick = Math.max(LEINE.dick, fein * p.distanceTo(kamera.position)); for (let k = 0; k < SEITEN; k++) { const w = k / SEITEN * 6.2832, c = Math.cos(w), s = Math.sin(w); for (const [q, x, y] of [[0, r.a.x, r.b.x], [1, r.a.y, r.b.y], [2, r.a.z, r.b.z]]) { const e = x * c + y * s; this.sn[i * 3 + q] = e; this.sp[i * 3 + q] = (q ? q > 1 ? p.z : p.y : p.x) + e * dick; } i++; } }, rahmen = (d) => { const a = V(d.z, 0, -d.x).normalize(); return { a, b: d.clone().cross(a).normalize() }; };
    { const R = rahmen(d); for (let k = 0; k <= SEIL; k++) { const f = (k / SEIL) ** 1.5, p = kn.clone().addScaledVector(d, f); p.y -= hang * 4 * f * (1 - f); ring(p, R); } } for (const e of ende) { const R = rahmen(kn.clone().sub(e)); ring(e, R); ring(kn, R); }
    this.seil.attributes.position.needsUpdate = this.seil.attributes.normal.needsUpdate = true;
  }

  // Bugwelle, Schraubenwasser und der Strahl nach hinten oben
  spritzen(dt, spray, k) {
    const c = WAVE.c, w = Math.hypot(k.v[0] + c, k.v[2]), kraft = clamp((w - 5) / 14) * k.gas; if (kraft <= 0) return; const h = k.h, r = [h[2], 0, -h[0]];
    spray.rate('ski', 420 * kraft, dt, () => { const s = R() < 0.5 ? -1 : 1, l = -1.3 + R() * 2.2, x = 0.55 * s, q = R(); spray.add(k.p[0] + h[0] * l + r[0] * x, k.p[1] + h[1] * l + 0.06, k.p[2] + h[2] * l + r[2] * x, k.v[0] * 0.6 + r[0] * s * (1.5 + 3.5 * q), 0.8 + 2.4 * R(), k.v[2] * 0.6 + r[2] * s * (1.5 + 3.5 * q), 0.05 + 0.16 * R(), 0.5, 0.35 + 0.5 * R(), 2.6, -c * 0.6); });
    spray.rate('strahl', 520 * kraft, dt, () => { const q = R(), l = 2.8; spray.add(k.p[0] - h[0] * l, k.p[1] - h[1] * l + 0.1, k.p[2] - h[2] * l, k.v[0] - h[0] * (4 + 5 * q) + (R() - 0.5) * 1.6, 2.2 + 3.6 * R(), k.v[2] - h[2] * (4 + 5 * q) + (R() - 0.5) * 1.6, 0.08 + 0.22 * R(), 0.42, 0.5 + 0.6 * R(), 2.4, -c); });
  }
}

