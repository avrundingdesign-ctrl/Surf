// Brettmodell, als Fläche aus Umriss, Rocker und Wölbung gebaut. Die Form kommt aus boards.js,
// Bild und Physik benutzen also dieselben Maße.
import * as THREE from 'three';
import { farbrand, shape } from './boards.js';
import { alsText } from './laden.js';

// Gruppe, in der immer nur das gewählte Brett steckt. Modelle werden beim ersten Gebrauch gebaut.
// datei: Inhalt von trin-logo.svg, ohne sie bleiben die Bretter unbedruckt
export function createBoard(datei) {
  const grp = new THREE.Group(), made = new Map(), logo = datei && leseLogo(alsText(datei)); let seite = 1, vorn = 1;
  const stelle = () => grp.traverse((o) => { if (o.name === 'schlaufen') o.scale.x = vorn; const t = o.material?.map; if (t) { t.repeat.x = seite; t.offset.x = seite < 0 ? 0.5 : 0; } });
  grp.set = (b) => { if (!made.has(b)) made.set(b, build(b, logo)); grp.clear(); grp.add(...made.get(b)); stelle(); };
  // Auf der Rechten steht das Bild spiegelverkehrt (spiegel.js): Der Aufdruck wird darum andersherum aufgelegt, oben und unten getrennt. Umriss und Finnen sind links und rechts gleich.
  // v: -1, wenn die Füße andersherum stehen als in pose.js gerechnet. Dann drehen sich die Schlaufen mit
  grp.seite = (s, v) => { seite = s; vorn = v; stelle(); };
  return grp;
}

function build(b, logo) {
  const f = shape(b), L = b.length, W = b.width / 2, nl = 72, nw = 22, pos = [], uv = [], idx = [];
  const reihe = (k) => 0.15 * k + 0.425 * (1 - Math.cos(Math.PI * k));      // an Nase und Heck enger, sonst sind die Rundungen eckig
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= nl; i++) for (let j = 0; j <= nw; j++) {
      const a = (j / nw) * 2 - 1, t = lerp(f.start(a), 1, reihe(i / nl)), w = f.width(t) / 2, th = b.thick / 2 * Math.pow(Math.min(1, w / W + 0.12), 0.8);
      const dome = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), 3.2)), 0.55), u = (a * w / W + 1) / 4;
      pos.push(a * w, f.rocker(t) + (side > 0 ? th * dome : -th * 0.72 * dome), -(t - 0.46) * L);
      uv.push(side > 0 ? u : 1 - u, t);                                       // links im Bild die Oberseite, rechts die Unterseite von unten gesehen. An beiden Kanten passen sie aneinander
    }
    for (let i = 0; i < nl; i++) for (let j = 0; j < nw; j++) {
      const a = base + i * (nw + 1) + j, b = a + nw + 1;
      side > 0 ? idx.push(a, a + 1, b, b, a + 1, b + 1) : idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  // Heck zumachen, mit eigenen Punkten, damit die Kante scharf bleibt
  if (f.width(0) > 0) for (let j = 0, o = (nl + 1) * (nw + 1), n = pos.length / 3; j <= nw; j++) {
    pos.push(...pos.slice(j * 3, j * 3 + 3), ...pos.slice((o + j) * 3, (o + j) * 3 + 3)); uv.push(...uv.slice(j * 2, j * 2 + 2), ...uv.slice(j * 2, j * 2 + 2));
    if (j < nw) idx.push(n + 2 * j, n + 2 * j + 1, n + 2 * j + 2, n + 2 * j + 2, n + 2 * j + 1, n + 2 * j + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.MeshPhysicalMaterial({ map: graphic(b, f, logo), roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
  return b.straps ? [m, fins(b, f), schlaufen(b, f)] : [m, fins(b, f)];
}

// Schlaufen über beiden Füßen, dort wo pose.js sie hinstellt. Gepolstertes Band, quer zum Fuß, mit runden Kanten
function schlaufen(b, f) {
  const pos = [], idx = [], hinten = Math.min(0.325 * b.length, 0.60);
  for (const [z0, grad] of [[hinten, 6], [hinten - 0.80, 34]]) {
    const w = grad * Math.PI / 180, c = Math.cos(w), s = Math.sin(w), y0 = f.rocker(0.46 - z0 / b.length) + b.thick / 2 - 0.006;
    // Bogen in der Ebene quer zum Fuß: a läuft von einer Schraube zur anderen, das Band ist rundherum ein flaches Oval
    const n = 18, m = 10, base = pos.length / 3; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n, l = -Math.cos(a) * 0.088, h = Math.sin(a) ** 0.62 * 0.094, nl = -Math.cos(a), nh = Math.sin(a); for (let j = 0; j < m; j++) { const q = 2 * Math.PI * j / m, quer = Math.cos(q) * 0.032, dick = Math.sin(q) * 0.007, x = quer - 0.015, z = l + nl * dick; pos.push(x * c + z * s, y0 + h + nh * dick, z0 - x * -s + z * c); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const A = base + i * m + j, B = base + i * m + (j + 1) % m; idx.push(A, A + m, B, B, A + m, B + m); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#1d2226', roughness: 0.85, side: THREE.DoubleSide })); o.frustumCulled = false; o.name = 'schlaufen'; return o;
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

// Das Logo als Linien, nicht als Bild: So bleibt es in jeder Größe scharf und nimmt jede Farbe an
function leseLogo(svg) {
  const d = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement, [x, y, w, h] = (d.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  const teile = [...d.querySelectorAll('path')].map((p) => ({ weg: new Path2D(p.getAttribute('d')), strich: p.getAttribute('fill') === 'none' ? +p.getAttribute('stroke-width') : 0 }));
  return w > 0 && teile.length ? { mitte: [x + w / 2, y + h / 2], w, h, teile } : null;
}

// Gezeichnet wird in Metern: x nach rechts, y zum Heck, y = 0 ist die Mitte des Bretts im Spiel (z in pose.js), die Nase liegt oben.
// So ist nichts verzerrt, egal wie lang und breit das Brett ist
function graphic(b, f, logo) {
  const { look, length: L, width: B } = b, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1024; c.height = 2048;
  const nase = -0.54 * L, heck = 0.46 * L, breit = (y) => f.width(0.46 - y / L), R = Math.random;
  const seite = (n) => { x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect(n * 512, 0, 512, 2048); x.restore(); x.save(); x.clip(); x.setTransform(512 / B, 0, 0, 2048 / L, n * 512 + 256, 0.54 * 2048); };
  const druck = (y, w, farbe) => {
    if (!logo) return; const k = w / logo.w; x.save(); x.translate(0, y); x.scale(k, k); x.translate(-logo.mitte[0], -logo.mitte[1]); x.fillStyle = x.strokeStyle = farbe; x.lineCap = x.lineJoin = 'round';
    for (const { weg, strich } of logo.teile) if (strich) { x.lineWidth = strich; x.stroke(weg); } else x.fill(weg); x.restore();
  };
  // schräger Streifen über das ganze Brett: y Oberkante in der Mitte, h Höhe
  const band = (y, h, farbe) => { const e = 0.21 * B; x.fillStyle = farbe; x.beginPath(); x.moveTo(-B / 2, y + e); x.lineTo(B / 2, y - e); x.lineTo(B / 2, y - e + h); x.lineTo(-B / 2, y + e + h); x.fill(); };
  // Logo oben: vor dem vorderen Fuß, im Liegen zwischen den Händen. Unten: so groß, wie es passt
  const oben = Math.min(0.36, 0.60 * B), r = 0.41 * oben, rand = farbrand(b), mitte = rand - (r + 0.035) / 0.92;
  x.save(); seite(0); x.fillStyle = look.base; x.fillRect(-B, -L, 2 * B, 2 * L);
  x.fillStyle = '#7a5a3a'; x.fillRect(-0.003, nase, 0.006, L);
  band(rand - 3, 3, look.nose); band(rand + 0.027, 0.029, look.band);      // Farbfeld an der Nase und Streifen
  // Wachs, nach vorn dünner
  const ende = 0.21 * L, menge = (ende - rand) * B / 0.394, punkt = () => { const y = lerp(rand - 0.05 + 0.20 * R(), ende, R()); return [(R() - 0.5) * 0.84 * breit(y), y]; };
  for (let i = 0; i < 5200 * menge; i++) { const p = punkt(); x.fillStyle = `rgba(255,255,255,${0.08 + R() * 0.25})`; x.beginPath(); x.arc(...p, 0.001 + R() * 0.0033, 0, 7); x.fill(); }
  for (let i = 0; i < 900 * menge; i++) { const p = punkt(); x.fillStyle = `rgba(120,110,90,${R() * 0.10})`; x.fillRect(...p, 0.003 + R() * 0.013, 0.002); }
  // Pad am Heck
  if (look.pad) for (const s of [-1, 1]) {
    const von = 0.26 * L, bis = 0.393 * L, rein = (y) => 0.332 * breit(y); x.save(); x.beginPath(); x.moveTo(s * 0.01, von); x.lineTo(s * rein(von), von); x.lineTo(s * rein(bis), bis); x.lineTo(s * 0.01, bis); x.fillStyle = '#23272b'; x.fill(); x.clip();
    x.fillStyle = '#343a40'; for (let y = von + 0.008; y < bis; y += 0.0145) for (let q = 0.017; q < 0.17; q += 0.0155) x.fillRect(s > 0 ? q : -q - 0.0088, y, 0.0088, 0.0082); x.restore();
  }
  druck(mitte, oben, look.base);
  // Unten ist es ganz in der Farbe der Nase, sonst geht das Logo in der Luft und von außen unter
  seite(1); x.fillStyle = look.nose; x.fillRect(-B, -L, 2 * B, 2 * L); druck(-0.04 * L, 0.88 * breit(-0.04 * L), look.base); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping; return t;
}
