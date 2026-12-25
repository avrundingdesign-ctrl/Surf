// Brettmodell, als Fläche aus Umriss, Rocker und Wölbung gebaut. Die Form kommt aus boards.js,
// Bild und Physik benutzen also dieselben Maße.
import * as THREE from 'three';
import { shape } from './boards.js';
import { NAME } from './sprache.js';

// Gruppe, in der immer nur das gewählte Brett steckt. Modelle werden beim ersten Gebrauch gebaut.
export function createBoard() {
  const grp = new THREE.Group(), made = new Map();
  grp.set = (b) => { if (!made.has(b)) made.set(b, build(b)); grp.clear(); grp.add(...made.get(b)); };
  return grp;
}

function build(b) {
  const f = shape(b), L = b.length, W = b.width / 2, nl = 72, nw = 22, pos = [], uv = [], idx = [];
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= nl; i++) for (let j = 0; j <= nw; j++) {
      const a = (j / nw) * 2 - 1, t = lerp(f.start(a), 1, i / nl), w = f.width(t) / 2, th = b.thick / 2 * Math.pow(Math.min(1, w / W + 0.12), 0.8);
      const dome = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), 3.2)), 0.55);
      pos.push(a * w, f.rocker(t) + (side > 0 ? th * dome : -th * 0.72 * dome), -(t - 0.46) * L);
      uv.push(a * 0.5 + 0.5, t);
    }
    for (let i = 0; i < nl; i++) for (let j = 0; j < nw; j++) {
      const a = base + i * (nw + 1) + j, b = a + nw + 1;
      side > 0 ? idx.push(a, a + 1, b, b, a + 1, b + 1) : idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.MeshPhysicalMaterial({ map: graphic(b.look), roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
  return [m, fins(b, f)];
}

// Finnen: man sieht sie in der Luft und von außen
function fins(b, f) {
  const pos = [];
  for (const { x, y, depth: d, area } of b.fins) {
    const c = area / d * 0.72, z = (u) => -(x / b.length - 0.46) * b.length - u, y0 = f.rocker(x / b.length) - b.thick * 0.3;   // c: halbe Länge am Ansatz
    const lead = (k) => c - 1.5 * c * k ** 1.7, trail = (k) => -c - 0.75 * c * Math.sin(k * 1.5);
    for (let i = 0; i < 8; i++) {
      const k = i / 8, q = (i + 1) / 8, cant = y * 0.35, p = (u, h) => [y + cant * h, y0 - d * h, z(u)];
      const A = p(lead(k), k), B = p(trail(k), k), C = p(lead(q), q), D = p(i === 7 ? lead(1) : trail(q), q);
      pos.push(...A, ...B, ...C, ...C, ...B, ...D);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: b.look.band, roughness: 0.4, side: THREE.DoubleSide })); m.frustumCulled = false; return m;
}
const lerp = (a, b, t) => a + (b - a) * t;

function graphic(look) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 2048; const x = c.getContext('2d');
  x.fillStyle = look.base; x.fillRect(0, 0, 512, 2048);
  // Farbfeld an der Nase und Streifen
  x.fillStyle = look.nose; x.beginPath(); x.moveTo(0, 0); x.lineTo(512, 0); x.lineTo(512, 330); x.lineTo(0, 560); x.fill();
  x.fillStyle = look.band; x.beginPath(); x.moveTo(0, 590); x.lineTo(512, 360); x.lineTo(512, 392); x.lineTo(0, 622); x.fill();
  x.fillStyle = '#7a5a3a'; x.fillRect(253, 0, 6, 2048);
  // Wachs
  for (let i = 0; i < 5200; i++) { const px = 40 + Math.random() * 432, py = 640 + Math.random() * 900; x.fillStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.25})`; x.beginPath(); x.arc(px, py, 1 + Math.random() * 3.4, 0, 7); x.fill(); }
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(120,110,90,${Math.random() * 0.10})`; x.fillRect(40 + Math.random() * 432, 640 + Math.random() * 900, 3 + Math.random() * 14, 2); }
  // Pad am Heck
  if (look.pad) { x.fillStyle = '#23272b'; x.fillRect(86, 1640, 160, 270); x.fillRect(266, 1640, 160, 270); x.fillStyle = '#343a40'; }
  if (look.pad) for (let py = 1650; py < 1900; py += 16) for (let px = 94; px < 420; px += 16) if (px < 238 || px > 270) x.fillRect(px, py, 9, 9);
  x.save(); x.translate(400, 1180); x.rotate(-Math.PI / 2); x.fillStyle = 'rgba(29,74,87,.9)'; x.font = '700 92px Georgia, serif'; x.fillText(NAME, 0, 0); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
