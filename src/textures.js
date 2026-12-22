// Kachelbare Texturen, beim Start berechnet (keine externen Dateien)
import * as THREE from 'three';

function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

function tex(data, n, aniso) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

// Kleine Windwellen: rg = Steigung, b = Höhe
export function rippleTexture(aniso, n = 256) {
  const r = rng(7), waves = [], sin = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) sin[i] = Math.sin((i / 4096) * Math.PI * 2);
  for (let i = 0; i < 46; i++) {
    const k = 2 + Math.pow(r(), 1.6) * 26, a = (r() - 0.5) * 2.6 + (r() < 0.25 ? 1.4 : 0);
    const kx = Math.round(Math.cos(a) * k), ky = Math.round(Math.sin(a) * k), l = Math.hypot(kx, ky);
    if (l > 0) waves.push([kx, ky, r(), Math.pow(l, -1.35)]);
  }
  const h = new Float32Array(n * n), d = new Uint8Array(n * n * 4);
  for (const [kx, ky, p, a] of waves) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = sin[(((x * kx + y * ky) / n + p + 64) * 4096) & 4095];
    h[y * n + x] += a * (v - 0.35 * v * v);
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4, gx = h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n], gy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
    d[o] = 128 + Math.max(-127, Math.min(127, gx * 420)); d[o + 1] = 128 + Math.max(-127, Math.min(127, gy * 420));
    d[o + 2] = 128 + h[y * n + x] * 60; d[o + 3] = 255;
  }
  return tex(d, n, aniso);
}

// r = Schaumnetz, g = feine Blasen, b = große weiche Flecken, a = mittleres Rauschen
export function foamTexture(aniso, n = 512) {
  const r = rng(21), d = new Uint8Array(n * n * 4);
  const cells = [7, 15, 34, 70].map((c) => ({ c, p: Float32Array.from({ length: c * c * 2 }, r) }));
  const worley = ({ c, p }, u, v) => {
    const gx = Math.floor(u * c), gy = Math.floor(v * c); let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = (gx + i + c) % c, cy = (gy + j + c) % c, o = (cy * c + cx) * 2;
      const e = (gx + i + p[o] - u * c) ** 2 + (gy + j + p[o + 1] - v * c) ** 2;
      if (e < a) { b = a; a = e; } else if (e < b) b = e;
    }
    return [Math.sqrt(a), Math.sqrt(b)];
  };
  const grids = [4, 8, 16, 32, 64].map((c) => ({ c, p: Float32Array.from({ length: c * c }, r) }));
  const noise = ({ c, p }, u, v) => {
    const x = u * c, y = v * c, ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const g = (i, j) => p[((iy + j) % c) * c + (ix + i) % c];
    return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy;
  };
  const wrap = (x) => x - Math.floor(x);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, o = (y * n + x) * 4;
    const n1 = noise(grids[1], u, v), n2 = noise(grids[2], u, v), n3 = noise(grids[3], u, v), n0 = noise(grids[0], u, v), n4 = noise(grids[4], u, v);
    const wu = wrap(u + (n2 - 0.5) * 0.05 + (n3 - 0.5) * 0.018), wv = wrap(v + (n1 - 0.5) * 0.05 + (n4 - 0.5) * 0.01);
    const A = worley(cells[0], wu, wv), B = worley(cells[1], wu, wv), C = worley(cells[2], wu, wv), D = worley(cells[3], u, v);
    const line = (w, k) => Math.max(0, 1 - (w[1] - w[0]) / k);
    const lace = Math.min(1, line(A, 0.42) * 0.75 + line(B, 0.5) * 0.45 + line(C, 0.7) * 0.3) * (0.55 + 0.75 * n2);
    d[o] = 255 * Math.min(1, lace);
    d[o + 1] = 255 * Math.min(1, (1 - D[0]) * 0.55 + (1 - C[0]) * 0.35 + n4 * 0.15);
    d[o + 2] = 255 * (n0 * 0.5 + n1 * 0.3 + n2 * 0.2);
    d[o + 3] = 255 * (n1 * 0.35 + n2 * 0.3 + n3 * 0.2 + n4 * 0.15);
  }
  return tex(d, n, aniso);
}
