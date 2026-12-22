// Shortboard 6'0", als Fläche aus Umriss, Rocker und Wölbung gebaut
import * as THREE from 'three';

const L = 1.83, W = 0.245;
const outline = (t) => { // t: 0 Heck .. 1 Nase
  const nose = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.42) / 0.58), 2.35)), 0.72);
  const tail = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (0.46 - t) / 0.60), 2.2)), 0.9);
  return W * nose * tail;
};
const rocker = (t) => 0.135 * Math.pow(Math.max(0, (t - 0.45) / 0.55), 2.3) + 0.055 * Math.pow(Math.max(0, (0.40 - t) / 0.40), 2);

export function createBoard() {
  const nl = 72, nw = 22, pos = [], uv = [], idx = [];
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= nl; i++) for (let j = 0; j <= nw; j++) {
      const t = i / nl, a = (j / nw) * 2 - 1, w = outline(t), th = 0.030 * Math.pow(Math.min(1, w / W + 0.12), 0.8);
      const dome = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), 3.2)), 0.55);
      pos.push(a * w, rocker(t) + (side > 0 ? th * dome : -th * 0.72 * dome), -(t - 0.46) * L);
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
  const mat = new THREE.MeshPhysicalMaterial({ map: graphic(), roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
  const grp = new THREE.Group(); grp.add(m);
  return grp;
}

function graphic() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 2048; const x = c.getContext('2d');
  x.fillStyle = '#efece2'; x.fillRect(0, 0, 512, 2048);
  // Farbfeld an der Nase und Streifen
  x.fillStyle = '#c8452c'; x.beginPath(); x.moveTo(0, 0); x.lineTo(512, 0); x.lineTo(512, 330); x.lineTo(0, 560); x.fill();
  x.fillStyle = '#1d4a57'; x.beginPath(); x.moveTo(0, 590); x.lineTo(512, 360); x.lineTo(512, 392); x.lineTo(0, 622); x.fill();
  x.fillStyle = '#7a5a3a'; x.fillRect(253, 0, 6, 2048);
  // Wachs
  for (let i = 0; i < 5200; i++) { const px = 40 + Math.random() * 432, py = 640 + Math.random() * 900; x.fillStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.25})`; x.beginPath(); x.arc(px, py, 1 + Math.random() * 3.4, 0, 7); x.fill(); }
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(120,110,90,${Math.random() * 0.10})`; x.fillRect(40 + Math.random() * 432, 640 + Math.random() * 900, 3 + Math.random() * 14, 2); }
  // Pad am Heck
  x.fillStyle = '#23272b'; x.fillRect(86, 1640, 160, 270); x.fillRect(266, 1640, 160, 270);
  x.fillStyle = '#343a40'; for (let py = 1650; py < 1900; py += 16) for (let px = 94; px < 420; px += 16) if (px < 238 || px > 270) x.fillRect(px, py, 9, 9);
  x.save(); x.translate(400, 1180); x.rotate(-Math.PI / 2); x.fillStyle = 'rgba(29,74,87,.9)'; x.font = '700 92px Georgia, serif'; x.fillText('szurf', 0, 0); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
