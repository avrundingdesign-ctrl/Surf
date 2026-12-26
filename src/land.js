// Küste und Berge hinter dem Spot, gebaut mit colab/landschaft.py (public/saint-leu-land.bin).
//
// Gemessen: die Form des Geländes und die Lage der Häuser. Geschätzt: Bäume, Haushöhen und alle Farben.
// Das Spiel zieht den Weg um die Riffecke gerade, in echt dreht die Welle dabei um etwa 60 Grad.
// Darum dreht sich hier die Landschaft mit der gerechneten Laufrichtung der Welle.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { clamp, lerp, smooth } from './profile.js';
import { createKueste } from './kueste.js';

const RAD = Math.PI / 180, SONNE = [Math.sin(-38 * RAD) * 0.914, 0.40, -Math.cos(-38 * RAD) * 0.914];   // Saint-Leu: Nachmittag im Südwinter: Sonne im Nordwesten. Achsen: Ost, oben, Süd
export const zufall = (i) => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

export function leseLand(buf) {
  const n = new DataView(buf).getUint32(0, true), k = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n; const m = k.ringe.length * k.richtungen;
  const nimm = (T, len) => { const a = new T(buf.slice(o, o + len * T.BYTES_PER_ELEMENT)); o += a.byteLength; return a; };
  const [h, b] = k.fassung === 2 ? [10, 6] : [7, 4];                       // Fassung 2 (Pipeline): Häuser und Pflanzen aus dem Laser, siehe kueste.js
  return { kopf: k, H: nimm(Int16Array, m), haus: nimm(Int16Array, k.haeuser * h), baum: nimm(Int16Array, k.baeume * b), ort: nimm(Uint8Array, m), ufer: nimm(Uint8Array, m) };
}

// Farbe nach Höhenlage: trockene Savanne unten, dann Felder, Wald und oben Heide und Fels. Geschätzt, nicht gemessen
const STUFEN = [[0, [0.26, 0.235, 0.12]], [160, [0.235, 0.22, 0.10]], [420, [0.13, 0.19, 0.065]], [1100, [0.085, 0.15, 0.05]], [1500, [0.045, 0.095, 0.04]], [2000, [0.07, 0.10, 0.05]], [2500, [0.20, 0.17, 0.13]]];
function farbe(h, steil, ort, ufer, r, STUFEN, sand) {
  let i = 0; while (i < STUFEN.length - 2 && h > STUFEN[i + 1][0]) i++; const t = clamp((h - STUFEN[i][0]) / (STUFEN[i + 1][0] - STUFEN[i][0])); let c = STUFEN[i][1].map((a, j) => lerp(a, STUFEN[i + 1][1][j], t));
  const mix = (b, w) => { c = c.map((a, j) => lerp(a, b[j], w)); };
  mix([0.06, 0.085, 0.04], smooth(0.35, 0.8, steil) * 0.8); mix([0.30, 0.27, 0.21], ort * 0.55); mix([0.58, 0.50, 0.37], smooth(20, 8, ufer) * smooth(2 * sand, sand, h)); return c.map((a) => a * (0.86 + 0.28 * r));
}
const licht = (n, S) => { const d = Math.max(n[0] * S[0] + n[1] * S[1] + n[2] * S[2], 0); return [0.30 + 2.1 * d, 0.36 + 1.75 * d, 0.46 + 1.32 * d].map((a) => a * (0.75 + 0.25 * n[1])); };

// Was sieht man vom Wasser aus? Je Himmelsrichtung der höchste Blickwinkel bis zu jeder Entfernung. Der Fahrer ist bis zu
// 230 m vom Mittelpunkt weg und höchstens 6 m hoch, dafür bleibt ein Rand stehen. Alles darunter ist immer verdeckt.
export function sichtbar({ kopf, H }) {
  const R = kopf.ringe, m = kopf.richtungen, n = R.length, hori = new Float32Array(n * m), winkel = (h, r) => (h / 10 - 6) / (h > 60 ? r + 230 : Math.max(r - 230, 50));      // immer die vorsichtige Seite
  for (let j = 0; j < m; j++) { let w = -1; for (let i = 0; i < n; i++) { hori[i * m + j] = w; w = Math.max(w, winkel(H[i * m + j], R[i])); } }
  return (e, s, h) => {                                                    // Ost und Süd ab Mittelpunkt, Höhe der Oberkante
    const r = Math.hypot(e, s); if (r < 700) return true; let a = Math.atan2(e, -s) / RAD; if (a < kopf.von - 1) a += 360;
    const dreh = Math.ceil(Math.asin(Math.min(1, 230 / r)) / RAD / kopf.schritt) + 1, j = Math.round((a - kopf.von) / kopf.schritt); let i = 0; while (i < n - 1 && R[i + 1] < r - 240) i++;
    let tief = 9; for (let k = -dreh; k <= dreh; k++) { const q = j + k; tief = q >= 0 && q < m ? Math.min(tief, hori[i * m + q]) : -1; if (tief < -0.5) return true; } return h / Math.max(r - 230, 50) > tief - 0.002;
  };
}

// ab: so tief wird der Boden noch gezeichnet, m über Mittelwasser. Am Beachbreak liegt bei Ebbe trocken, was sonst unter Wasser ist
export function gelaende({ kopf, H, ort, ufer }, sicht, sonne, stufen, ab = 0) {
  const R = kopf.ringe, m = kopf.richtungen, n = R.length, pos = new Float32Array(n * m * 3), col = new Float32Array(n * m * 3), idx = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = (kopf.von + j * kopf.schritt) * RAD, o = (i * m + j) * 3; pos[o] = R[i] * Math.sin(a); pos[o + 1] = H[i * m + j] / 10; pos[o + 2] = -R[i] * Math.cos(a); }
  const P = (i, j) => { const o = (clamp(i, 0, n - 1) * m + clamp(j, 0, m - 1)) * 3; return [pos[o], pos[o + 1], pos[o + 2]]; }, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const da = new Uint8Array(n * m); for (let o = 0; o < n * m; o++) da[o] = sicht(pos[o * 3], pos[o * 3 + 2], pos[o * 3 + 1]) ? 1 : 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const u = sub(P(i + 1, j), P(i - 1, j)), v = sub(P(i, j + 1), P(i, j - 1)); let N = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]]; const l = Math.hypot(...N) || 1; N = N.map((a) => a / l); if (N[1] < 0) N = N.map((a) => -a);
    const o = i * m + j, h = pos[o * 3 + 1] + (R[i] ** 2 * 0.87) / 12742000, c = farbe(h, Math.sqrt(1 - N[1] * N[1]) / Math.max(N[1], 0.1), ort[o] / 255, ufer[o], zufall(o), stufen, kopf.sand ?? 2.5), L = licht(N, sonne); for (let d = 0; d < 3; d++) col[o * 3 + d] = c[d] * L[d];
    if (i < n - 1 && j < m - 1 && Math.max(H[o], H[o + 1], H[o + m], H[o + m + 1]) > ab * 10 && da[o] + da[o + 1] + da[o + m] + da[o + m + 1]) idx.push(o, o + 1, o + m, o + m, o + 1, o + m + 1);
  }
  return { pos, col, idx };
}

// Kasten mit Walmdach, alle Häuser in einem Netz. Lage, Länge und Breite aus den Lücken der Laserpunkte
const WAND = [[0.78, 0.74, 0.66], [0.80, 0.79, 0.76], [0.72, 0.62, 0.46], [0.62, 0.68, 0.68], [0.76, 0.60, 0.50]], DACH = [[0.62, 0.62, 0.60], [0.40, 0.15, 0.10], [0.36, 0.39, 0.42], [0.72, 0.70, 0.66], [0.30, 0.18, 0.13]];
function haeuser(a, sonne) {
  const n = a.length / 7, pos = new Float32Array(n * 42 * 3), col = new Float32Array(n * 42 * 3); let o = 0;
  const drei = (A, B, C, f) => { const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; let N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...N) || 1, L = licht(N.map((q) => q / l), sonne); for (const p of [A, B, C]) { pos.set(p, o); col.set(f.map((q, d) => q * L[d] * 0.62), o); o += 3; } };
  for (let i = 0; i < n; i++) {
    const [e, nn, z, l, b, w, h] = a.subarray(i * 7, i * 7 + 7), x0 = e / 4, z0 = -nn / 4, y0 = z / 10 - 1, y1 = z / 10 + h / 10, L = l / 20, B = b / 20, s = Math.sin(w / 1000), c = Math.cos(w / 1000);
    const p = (u, v, y) => [x0 + u * L * s + v * B * c, y, z0 - u * L * c + v * B * s], f = WAND[Math.floor(zufall(i) * 5)], d = DACH[Math.floor(zufall(i + 0.5) * 5)], E = [[-1, -1], [1, -1], [1, 1], [-1, 1]], first = Math.max(0, 1 - B / L), y2 = y1 + B * 0.42;
    for (let k = 0; k < 4; k++) { const [q, r] = [E[k], E[(k + 1) % 4]], A = p(...q, y0), Q = p(...r, y0), C = p(...r, y1), D = p(...q, y1); drei(A, D, Q, f); drei(Q, D, C, f); }
    const F = p(-first, 0, y2), G = p(first, 0, y2), [q, r, t, v] = E.map((k) => p(k[0] * 1.06, k[1] * 1.06, y1)); drei(q, F, r, d); drei(r, F, G, d); drei(r, G, t, d); drei(t, G, v, d); drei(v, G, F, d); drei(v, F, q, d);
  }
  return { pos, col };
}

// Die Berge stehen bis 27 km weit weg. Ihre Tiefe liegt logarithmisch gestaffelt hinter allem Wasser in der Nähe. Ein Strand gleich
// hinter der Welle (Pipeline, ab 40 m) behält seine echte Tiefe, sonst läge das Wasser über dem Sand
export const TIEFE = 'vec4 staffeln(vec4 q){ q.z = min(q.z, q.w * (.9996 + .00039 * clamp((log2(max(q.w, 64.)) - 6.) / 9., 0., 1.))); return q; }';
const ENDE = `c = mix(c, haze(D / dist), 1. - exp(-dist / 15000.)); gl_FragColor = vec4(c, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

export function createLand(land, shared, ortSpot = {}, alles = false) {
  if (land.kopf.fassung === 2) return createKueste(land, shared, ortSpot);
  const sonne = ortSpot.sonne ? [Math.sin(ortSpot.sonne[1] * RAD) * Math.cos(ortSpot.sonne[0] * RAD), Math.sin(ortSpot.sonne[0] * RAD), -Math.cos(ortSpot.sonne[1] * RAD) * Math.cos(ortSpot.sonne[0] * RAD)] : SONNE;
  const sicht = alles ? () => true : sichtbar(land), nur = (a, k, hoch) => { const o = []; for (let i = 0; i < a.length; i += k) if (sicht(a[i] / 4, -a[i + 1] / 4, a[i + 2] / 10 + hoch(i))) for (let d = 0; d < k; d++) o.push(a[i + d]); return Int16Array.from(o); };
  const baum = nur(land.baum, 4, (i) => land.baum[i + 3] / 10), g = gelaende(land, sicht, sonne, land.kopf.stufen ?? STUFEN), h = haeuser(nur(land.haus, 7, (i) => land.haus[i + 6] / 10 + 5), sonne), gruppe = new THREE.Group(), netz = (pos, col, idx) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(pos, 3)); q.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (idx) q.setIndex(idx); return q; };
  const boden = new THREE.ShaderMaterial({ uniforms: shared, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 color; varying vec3 vC, vW, vL; ${TIEFE} void main(){ vec4 w = modelMatrix * vec4(position, 1.); vC = color; vL = position; vW = w.xyz; gl_Position = staffeln(projectionMatrix * viewMatrix * w); }`,
    fragmentShader: `varying vec3 vC, vW, vL; ${SKY_GLSL} void main(){ vec3 D = vW - cameraPosition; float dist = length(D), alpha = 1.;
      float a = texture2D(tFoam, vL.xz / 37. + vL.y / 23.).a, b = texture2D(tFoam, vL.xz / 410.).b, e = texture2D(tFoam, vL.xz / 2900. + .3).b;
      vec3 c = vC * (1. + (a - .5) * .9 * exp(-dist / 2500.) + (b - .5) * .7 * exp(-dist / 9000.) + (e - .5) * .5);
      float busch = smoothstep(.53, .60, texture2D(tFoam, vL.xz / 95. + .2).b * .6 + a * .4) * smoothstep(3., 9., vL.y) * exp(-dist / 6000.); c = mix(c, c * vec3(.42,.52,.36), busch * .8); ${ENDE} }` });
  const haus = new THREE.ShaderMaterial({ uniforms: shared, side: THREE.DoubleSide, vertexShader: boden.vertexShader, fragmentShader: `varying vec3 vC, vW, vL; ${SKY_GLSL} void main(){ vec3 D = vW - cameraPosition, c = vC; float dist = length(D), alpha = 1.; ${ENDE} }` });
  const mB = new THREE.Mesh(netz(g.pos, g.col, g.idx), boden), mH = new THREE.Mesh(netz(h.pos, h.col), haus);

  // Bäume: aufrechte Flächen, die sich zur Kamera drehen. Am Strand hohe Kronen und ein paar Palmen
  const n = baum.length / 4, fuss = new Float32Array(n * 12), eck = new Float32Array(n * 16), ix = []; for (let i = 0; i < n; i++) {
    const [e, no, z, hh] = baum.subarray(i * 4, i * 4 + 4), hoch = hh / 10, palme = hoch > 9 && zufall(i) < 0.28 ? 1 : 0, breit = palme ? hoch * 0.42 : hoch * (0.42 + 0.3 * zufall(i + 0.3));
    [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(([u, v], k) => { fuss.set([e / 4, z / 10 - 0.4, -no / 4], (i * 4 + k) * 3); eck.set([u * breit, v * hoch, zufall(i + 0.7), palme], (i * 4 + k) * 4); }); ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(fuss, 3)); bg.setAttribute('eck', new THREE.BufferAttribute(eck, 4)); bg.setIndex(ix);
  const mT = new THREE.Mesh(bg, new THREE.ShaderMaterial({ uniforms: shared, side: THREE.DoubleSide, alphaToCoverage: true,
    vertexShader: `attribute vec4 eck; varying vec3 vW; varying vec2 vU; varying vec2 vS; ${TIEFE} void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec2 r = normalize((w.xyz - cameraPosition).xz); w.xz += vec2(-r.y, r.x) * eck.x; w.y += eck.y; vU = vec2(sign(eck.x), step(.01, eck.y)); vS = eck.zw; vW = w.xyz; gl_Position = staffeln(projectionMatrix * viewMatrix * w); }`,
    fragmentShader: `varying vec3 vW; varying vec2 vU, vS; ${SKY_GLSL} void main(){ vec3 D = vW - cameraPosition; float dist = length(D), alpha;
      vec2 p = vU * vec2(.055,.10); float n1 = texture2D(tFoam, p + vS.x * 7.).b, n2 = texture2D(tFoam, p * 3.3 + vS.x * 3.).a, n3 = texture2D(tFoam, p * 9. + vS.x).a, licht;
      if (vS.y > .5) { vec2 r2 = vU - vec2(.12, .80); float w = atan(r2.y * 1.7, r2.x), r = length(r2 * vec2(1., 2.1)), wedel = .30 + .62 * pow(abs(cos(w * 4.5 + vS.x * 6. + r * 1.5)), 2.2); alpha = max(smoothstep(wedel, wedel - .25, r + (n3 - .5) * .3), smoothstep(.07, .02, abs(vU.x - .12 * vU.y * vU.y)) * step(vU.y, .82)); licht = .40 + .55 * vU.y + (n3 - .5) * .5; }
      else {                                                                  // drei Kronen ineinander, der Rand vom Rauschen zerfranst
        vec2 k = vec2(fract(vS.x * 13.7), fract(vS.x * 41.3)) - .5; float d = min(length((vU - vec2(k.x * .3, .66)) / vec2(.60, .32)), min(length((vU - vec2(-.42 + k.y * .3, .42)) / vec2(.54, .30)), length((vU - vec2(.42 + k.x * .3, .38 + k.y * .15)) / vec2(.55, .30))));
        d = min(d, max(abs(vU.x) / .62, abs(vU.y - .2) / .2)) + (n1 - .5) * 1.1 + (n2 - .5) * .9 + (n3 - .5) * .5; alpha = smoothstep(1.0, .82, d) * smoothstep(1., .93, abs(vU.x)) * smoothstep(1., .96, vU.y);
        licht = .34 + .52 * smoothstep(.12, .95, vU.y - vU.x * .18) + (n2 - .5) * 1.1 + (n3 - .5) * .8; }
      licht = max(licht, .16);
      if (alpha < .06) discard; vec3 c = mix(vec3(.036,.066,.024), vec3(.088,.122,.042), vS.x) * licht * vec3(1.65,1.5,1.2); ${ENDE} }` }));
  for (const [m, r] of [[mB, 0.3], [mH, 0.4], [mT, 0.5]]) { m.frustumCulled = false; m.renderOrder = r; gruppe.add(m); }
  gruppe.userData.dreiecke = g.idx.length / 3 + h.pos.length / 9 + n * 2; return gruppe;
}

// Stellt die Landschaft so hin, dass der Fahrer an seiner Stelle auf der Karte steht und die Welle in ihre echte Richtung läuft
// vor: so weit steht er neben der Bruchlinie des Riffs, im Bezugssystem der Welle
export function stelleLand(gruppe, land, wave, z, oz, vor = 0) {
  const w = (wave.lauf(z) - 90) * RAD, [e, n] = wave.ort(z), x = e - land.kopf.mitte[0], s = -(n - land.kopf.mitte[1]), c = Math.cos(w), q = Math.sin(w), r = wave.swell.seite ?? 1;      // r = -1: Rechte, gerechnet als Linke, darum liegt das Land hier gespiegelt
  gruppe.rotation.y = r * w; gruppe.scale.z = r; gruppe.position.set(vor - (x * c + s * q), -wave.swell.stand, z - oz - r * (-x * q + s * c));
  if (gruppe.userData.ufer) { gruppe.updateMatrixWorld(); gruppe.userData.ufer.copy(gruppe.matrixWorld).invert(); }
}
