// Räumliches Weißwasser aus der 3D-Simulation (public/weisswasser.bin, gebaut von colab/weisswasser.mjs).
//
// Die Simulation zeigt ein gerades Stück Welle über die Zeit. Im Spiel bricht die Welle seitlich weiter, deshalb
// liegt dieselbe Abfolge räumlich hintereinander: Die Stelle z zeigt das Bild zur Zeit t = s / perT.
// Alle Rechnungen laufen im Shader, hier wird nur geladen und das Netz an die Bruchstelle geschoben.
import * as THREE from 'three';
import { TYPES, TYPE, lipX, clamp } from './profile.js';
import { WAVE_GLSL } from './water.js';
import { SKY_GLSL } from './sky.js';
import { UFER } from './shorebreak.js';
import { leseFelder } from './wwformat.js';
import { dehne } from './gipfel.js';

// Nur das Nachschlagen der Sektion aus der Wasseroberfläche, für die Bildpunkte
const SEC_GLSL = `uniform highp sampler2D tS; uniform highp float uProg, uEnde, uAnfang;\n${WAVE_GLSL.match(/#define SECN[\s\S]*?#endif\n/)[0]}${WAVE_GLSL.match(/#ifdef GIPFEL\n\/\/ Beachbreak[\s\S]*?\n#endif/)[0]}`;

const DZ = 0.22, VOR = 1.6;                           // Netz: Meter je Reihe, Beginn vor dem Einschlag
// Reihen entlang der Welle in Vielfachen von DZ: nah jede, weiter hinten jede zweite, dann jede vierte. Spart fast die Hälfte der Dreiecke
const REIHE = []; for (let j = 0; j < 300; j += j < 92 ? 1 : j < 172 ? 2 : 4) REIHE.push(j);
const ROWS = REIHE.length;

// b: der Inhalt von weisswasser.bin, null wenn es die Datei nicht gibt
export async function ladeWeisswasser(b) {
  if (!b) return null; if (new Uint8Array(b, 0, 2)[0] === 0x1f) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(b).getUint32(0, true), k = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), a = k.nv * k.nt * 4, c = k.nv * k.nz * k.nt * 4; let o = 4 + n;                      // nt zählt alle Aufnahmen zusammen, sie liegen in der Zeit hintereinander
  const C = new Float32Array(b, o, a); o += a * 4; const G = new Int16Array(b, o, k.nt * k.ng * 6); o += G.byteLength; return { ...k, C, G, ...leseFelder(new Uint8Array(b, o, c * 2), k.nv, k.nz, k.nt) };
}

// Kachelbares Feinrelief: Knubbel in fünf Größen. rg = Steigung, b = Höhe, a = Lücken zwischen den Knubbeln
function relief(n = 384) {
  let q = 77; const r = () => { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; }, h = new Float32Array(n * n), d = new Uint8Array(n * n * 4);
  const netz = (c) => { const p = Float32Array.from({ length: c * c }, r); return (u, v) => {             // glattes Rauschen, u und v laufen rundherum
    u = (u - Math.floor(u)) * c; v = (v - Math.floor(v)) * c; const i = Math.floor(u) % c, j = Math.floor(v) % c, f = u - Math.floor(u), g = v - Math.floor(v), fx = f * f * f * (f * (f * 6 - 15) + 10), fy = g * g * g * (g * (g * 6 - 15) + 10), i1 = (i + 1) % c, o0 = j * c, o1 = ((j + 1) % c) * c;
    return (p[o0 + i] * (1 - fx) + p[o0 + i1] * fx) * (1 - fy) + (p[o1 + i] * (1 - fx) + p[o1 + i1] * fx) * fy; }; };
  const bx = netz(6), by = netz(6), cx = netz(17), cy = netz(17);                                       // verbiegt das Muster, sonst sieht man das Gitter
  for (const [c, a, b] of [[5, 0.38, 1], [11, 0.26, 1], [23, 0.18, 1], [49, 0.11, 0.8], [101, 0.07, 0.6]]) { const f = netz(c);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, U = u + b * ((bx(u, v) - 0.5) * 0.13 + (cx(u, v) - 0.5) * 0.035), W = v + b * ((by(u, v) - 0.5) * 0.13 + (cy(u, v) - 0.5) * 0.035);
      h[y * n + x] += a * (1 - Math.min(1, Math.abs(f(U + c * 0.013, W) - 0.5) * 3.2)) ** 0.6; } }
  let lo = 9, hi = 0; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = y * n + x, g = (i, j) => h[((y + j + n) % n) * n + ((x + i + n) % n)], z = (h[o] - lo) / (hi - lo);
    d[o * 4] = clamp(0.5 - (g(1, 0) - g(-1, 0)) * 2.6) * 255; d[o * 4 + 1] = clamp(0.5 - (g(0, 1) - g(0, -1)) * 2.6) * 255; d[o * 4 + 2] = z * 255; d[o * 4 + 3] = clamp(1.5 - z * 2) * 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
}

// Kachelbarer Schaum aus der Nähe: Blasen in allen Größen und das Netz, zu dem Schaum zerreißt. rg = Steigung der Blasen, b = ihre Höhe,
// a = Netz: hell auf den Fäden, dunkel in den Löchern. a ist gleichmäßig verteilt, eine Schwelle bei 0.3 lässt also genau 30 % der Fläche offen
function blasen(n = 512) {
  let q = 41; const r = () => { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; }, w = (i) => i & (n - 1), h = new Float32Array(n * n), d = new Uint8Array(n * n * 4);
  const netz = (c) => { const p = Float32Array.from({ length: c * c }, r); return (x, y) => { x = (x / n) * c; y = (y / n) * c; const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const P = (a, b) => p[(((j + b) % c + c) % c) * c + (((i + a) % c + c) % c)]; return (P(0, 0) * (1 - f) + P(1, 0) * f) * (1 - g) + (P(0, 1) * (1 - f) + P(1, 1) * f) * g; }; };
  // Blasen: viele kleine, wenige große, in Haufen statt gleichmäßig verstreut
  const haufen = netz(9); for (const [zahl, a, b] of [[15000, 1.6, 3.2], [2600, 3, 6], [420, 6, 11], [60, 11, 17]]) for (let k = 0; k < zahl; k++) {
    const x = r() * n, y = r() * n; if (haufen(x, y) < 0.18 + 0.5 * r()) continue; const R = a + (b - a) * r() * r(), H = 0.35 + 0.65 * Math.min(1, R / 9), e = Math.ceil(R);
    for (let j = -e; j <= e; j++) for (let i = -e; i <= e; i++) { const X = Math.floor(x) + i, Y = Math.floor(y) + j, m = ((X + 0.5 - x) ** 2 + (Y + 0.5 - y) ** 2) / (R * R); if (m < 1) { const o = w(Y) * n + w(X), v = H * Math.sqrt(1 - m); if (v > h[o]) h[o] = v; } } }
  // Netz: Fäden zwischen den Löchern, grob bis fein
  const bx = netz(5), by = netz(5), cx = netz(21), cy = netz(21), Z = [6, 15, 37].map((c) => [c, Float32Array.from({ length: c * c * 2 }, r)]), L = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const U = x / n + (bx(x, y) - 0.5) * 0.09 + (cx(x, y) - 0.5) * 0.03 + 1, V = y / n + (by(x, y) - 0.5) * 0.09 + (cy(x, y) - 0.5) * 0.03 + 1; let s = 0;
    for (const [k, [c, p]] of Z.entries()) { const u = U * c, v = V * c, gx = Math.floor(u), gy = Math.floor(v); let a = 9, b = 9;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const o = (((gy + j) % c) * c + ((gx + i) % c)) * 2, e = (gx + i + p[o] - u) ** 2 + (gy + j + p[o + 1] - v) ** 2; if (e < a) { b = a; a = e; } else if (e < b) b = e; }
      s += [0.46, 0.34, 0.26][k] * Math.max(0, 1 - (Math.sqrt(b) - Math.sqrt(a)) / 0.7); }
    L[y * n + x] = s + 0.22 * h[y * n + x];
  }
  const zahl = new Uint32Array(1025), stelle = (v) => Math.min(1023, Math.floor(v * 900)); for (const v of L) zahl[stelle(v) + 1]++; for (let i = 0; i < 1024; i++) zahl[i + 1] += zahl[i];      // gleichmäßig verteilen
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = y * n + x, g = (i, j) => h[w(y + j) * n + w(x + i)];
    d[o * 4] = clamp(0.5 - (g(1, 0) - g(-1, 0)) * 0.55) * 255; d[o * 4 + 1] = clamp(0.5 - (g(0, 1) - g(0, -1)) * 0.55) * 255; d[o * 4 + 2] = h[o] * 255; d[o * 4 + 3] = (zahl[stelle(L[o])] / (n * n)) * 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export function createWhitewater(d, wave, shared, tS) {
  // Beachbreak: Die Welle ist an jeder Stelle anders hoch (gQ, siehe sec in water.js) und bricht vom Gipfel nach beiden Seiten. Beide Netze enden am Gipfel (uMitte)
  const gipfel = !!wave.gipfel, NORM = gipfel ? ' float gq = gQ; s /= sqrt(gq);' : '';
  const dz = DZ * wave.mz ** 1.2;                      // auf der großen Welle ist auch das Weißwasser länger, dort liegen die Reihen weiter auseinander
  const vol = (data) => { const t = new THREE.Data3DTexture(data, d.nv, d.nz, d.nt); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapT = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  const half = new Uint16Array(d.C.length); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(d.C[i]);
  const tC = new THREE.DataTexture(half, d.nv, d.nt, THREE.RGBAFormat, THREE.HalfFloatType); tC.minFilter = tC.magFilter = THREE.LinearFilter; tC.needsUpdate = true;
  // Jeder Sektionstyp bekommt seine eigene Aufnahme, passend zu seiner Wandhöhe vergrößert (q). Fehlt sie, springt „hohl" ein
  const artenAus = (liste) => liste.map((T) => {
    const eigen = d.aufnahmen.find((a) => a.typ === T.id), A = eigen ?? d.aufnahmen.find((a) => a.typ === 'hohl') ?? d.aufnahmen[0], weich = !eigen && T.id === 'weich', q = (T.H / A.kamm) * (weich ? 0.78 : 1);
    return { T, A, q, x: lipX(T), x0: lipX(TYPES[TYPE[A.typ]]), perT: A.perT * Math.sqrt(T.H / A.kamm), beginn: weich ? -1.4 : 0, ende: A.t0 + A.dt * (A.nt - 1) };
  });
  let typen = artenAus(wave.P.typen ?? TYPES);
  const g = new THREE.BufferGeometry(), pos = new Float32Array(d.nv * ROWS * 3), idx = [], v4 = (f) => ({ value: typen.map((t) => new THREE.Vector4(...f(t))) });
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < d.nv; i++) { const o = (j * d.nv + i) * 3; pos[o] = (i + 0.5) / d.nv; pos[o + 2] = REIHE[j]; }
  for (let j = 0; j < ROWS - 1; j++) for (let i = 0; i < d.nv - 1; i++) { const a = j * d.nv + i, b = a + d.nv; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  const uniforms = {
    ...shared, uVor: { value: 0 }, tS, tC: { value: tC }, tD: { value: vol(d.D) }, tN: { value: vol(d.N) }, tFein: { value: relief() }, uKante: { value: 0.02 }, tNah: { value: blasen() }, uStart: { value: 0 }, ...(gipfel ? { uMitte: { value: 1e4 } } : {}),
    uAuf: v4(({ A }) => [A.t0, A.dt, A.nt, A.ab]),                                  // Beginn, Schritt, Zahl der Bilder, erstes Bild im Stapel
    uKreis: v4(({ A, ende }) => [ende - 1.05, 0.7, 0.35, A.breite]),                // ab hier läuft das Weißwasser im Kreis: Beginn, Länge, Überblendung; dazu die Breite
    uTyp: v4(({ x, x0, q, beginn }) => [x, x0, q, beginn]),                         // Einschlag im Spiel, in der Aufnahme, Vergrößerung, Beginn
    uPer: { value: typen.map((t) => t.perT) }, uD: { value: new THREE.Vector2(d.AUS + d.INNEN, d.INNEN) },
    uLippe: { value: typen.map(({ T }) => new THREE.Vector3(0.55 * T.H / 3, T.jetV, T.H)) },                       // Flugbahn der Lippe
    uZu: { value: typen.map(({ T }) => new THREE.Vector2(T.bore[0] + 0.45 * (T.bore[1] - T.bore[0]), T.bore[0] + 0.85 * (T.bore[1] - T.bore[0]))) },   // hier fällt die Tube zusammen
  };
  const GEMEINSAM = /* glsl */`
    #define ARTEN ${typen.length}
    #ifndef MASSDA
    #define MASSDA
    uniform highp vec4 uMass;
    #endif
    precision highp sampler3D;
    uniform sampler2D tC; uniform sampler3D tD, tN; uniform vec4 uAuf[ARTEN], uKreis[ARTEN], uTyp[ARTEN]; uniform float uPer[ARTEN]; uniform vec2 uD;
    // Zeit und Platz entlang der Aufnahme von Typ k. Leicht verbogen, damit sich nichts sichtbar wiederholt
    vec2 ort(int k, float s, float za){
      float t = (s - uTyp[k].w) / uPer[k], zb = za / uMass.y; t += smoothstep(.05, .7, t) * (.11 * sin(zb * .43) + .08 * sin(zb * 1.07 + 1.3));
      return vec2(t, za / (uKreis[k].w * uTyp[k].z) + .16 * sin(zb * .27) + .09 * sin(zb * .71 + 2.));
    }
    // Zeit -> zwei Bilder und ihr Mischverhältnis. Am Ende der Aufnahme läuft das letzte Stück überblendet weiter
    vec3 zeit(int k, float t){
      vec4 K = uKreis[k]; t = max(t, uAuf[k].x); float a = t - K.x; if (a < K.y) return vec3(t, t, 0.);
      float n = floor(a / K.y), l = a - n * K.y; return vec3(K.x + l, K.x + K.y + l, 1. - smoothstep(0., K.z, l));
    }
    // Unter 9 m kommt der nahe Schaum dazu, ab 4,5 m gilt nur noch er. Weiter weg bleibt alles, wie es war
    float naehe(float weit){ return 1. - smoothstep(4.5, 9., weit); }
    float tw(int k, float t){ vec4 a = uAuf[k]; return (a.w + clamp((t - a.x) / a.y, 0., a.z - 1.) + .5) / ${d.nt}.; }`;
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.FrontSide, defines: gipfel ? { GIPFEL: 1 } : {}, alphaToCoverage: true,      // weiche Ränder aus der Nähe. Fern ist die Deckung immer 1
    vertexShader: /* glsl */`
      ${GEMEINSAM}
      uniform vec3 uBoardH;
      #define DV ${(1 / d.nv).toFixed(6)}
      uniform float uStart; ${gipfel ? 'uniform float uMitte;' : ''} uniform vec3 uLippe[ARTEN]; uniform vec2 uZu[ARTEN]; uniform sampler2D tFoam;
      varying vec3 vP, vNn; varying highp float vZ; varying float vV, vY, vI, vBr; float nv = 0.;
      ${WAVE_GLSL}${shared.tUfer ? ' ' + UFER : ''}
      // Punkt der Hülle für Typ k: x, y und die Höhe ohne Vergrößerung
      vec3 huelle(int k, float v, float s, float za){
        vec2 o = ort(k, s, za); vec3 q = zeit(k, o.x); vec4 T = uTyp[k];
        vec4 c = texture(tC, vec2(v, tw(k, q.x))); float d = texture(tD, vec3(v, o.y, tw(k, q.x))).r;
        if (q.z > 0.){ c = mix(c, texture(tC, vec2(v, tw(k, q.y))), q.z); d = mix(d, texture(tD, vec3(v, o.y, tw(k, q.y))).r, q.z); }
        float D = d * uD.x - uD.y + .04;
        // Blumenkohl: rollende Knubbel, feiner als die Simulation sie kennt
        vec2 b = vec2(uT * 1.5 / uMass.y - c.w, za / uMass.x); float b1 = textureLod(tFoam, b / 6.1, 1.).a, b2 = textureLod(tFoam, b.yx / 2.7 + .3, 1.).a;
        float knub = abs(b1 - .5) * -1.3 + .16 + (b2 - .5) * .42;
        if (uMass.x > 1.) knub = knub * .8 + (abs(textureLod(tFoam, b * 1.13 + .6, 1.).a - .5) * -.9 + .10) * .5;      // große Walze: auf den großen Ballen sitzen kleinere
        if (nv > 0.){      // nah: runde Ballen mit Furchen dazwischen statt spitzer Grate, und nichts, was feiner ist als das Netz
          float e = .22 / (uKreis[k].w * T.z), w = tw(k, q.x), dn = d * .34 + .33 * (texture(tD, vec3(v, o.y + e, w)).r + texture(tD, vec3(v, o.y - e, w)).r);
          float n1 = textureLod(tFoam, b / 6.1, 4.).a - .49, n2 = textureLod(tFoam, b.yx / 2.7 + .3, 4.5).a - .49;
          D = mix(D, dn * uD.x - uD.y + .04, nv); knub = mix(knub, (sqrt(n1 * n1 + .0012) * 1.9 - .16 + n2 * .9) * smoothstep(.15, .7, c.y + sin(c.z) * D), nv);      // nur in der Walze: im flachen Schaum heben und senken sie ihn sichtbar
        }
        D += knub * smoothstep(.1, .8, o.x) * smoothstep(0., .08, v) * smoothstep(1., .9, v);
        vec2 p = c.xy + vec2(cos(c.z), sin(c.z)) * D; return vec3(T.x + (p.x - T.y) * T.z, p.y * T.z, p.y);
      }
      // Dasselbe an der Stelle z des Netzes, zwischen zwei Sektionen überblendet
      vec3 stelle(float v, float z){ float s, m; ivec2 ty; sec(z, s, ty, m);${NORM} float za = uSeite * (z + uOz); vec3 h = huelle(ty.x, v, s, za); ${gipfel ? 'if (m > .001 && ty.x != ty.y) h = mix(h, huelle(ty.y, v, s, za), m); return vec3(dehne(h.x, gq), h.y * gq, h.z);' : 'return m > .001 && ty.x != ty.y ? mix(h, huelle(ty.y, v, s, za), m) : h;'} }
      void main(){
        float z = ${gipfel ? `SEITE(uStart + RICHTUNG position.z * ${dz.toFixed(3)}, uMitte)` : `uStart + position.z * ${dz.toFixed(3)}`}, s; ivec2 ty; float m; sec(z, s, ty, m);${NORM} float za = uSeite * (z + uOz);      // die Aufnahme liegt über Grund fest, auch auf der Rechten
        vec3 h = huelle(ty.x, position.x, s, za); nv = naehe(distance(vec3(h.xy, z), cameraPosition)); if (nv > 0.) h = huelle(ty.x, position.x, s, za); if (m > .001 && ty.x != ty.y) h = mix(h, huelle(ty.y, position.x, s, za), m);       // zwischen zwei Sektionen überblenden
        vec3 p = vec3(h.x, h.y * mix(1., .72, smoothstep(12., 40., s / uMass.y)), z);
        // Solange die Tube offen ist, bleibt sie frei: alles hinter dem Vorhang der Lippe fällt weg
        vec3 L = mix(uLippe[ty.x], uLippe[ty.y], m); vec2 Z = mix(uZu[ty.x], uZu[ty.y], m);
        float innen = max(p.x - landet(L.x + L.y * sqrt(max(0., L.z - p.y) * .2039), za / uMass.x, abs(z - cameraPosition.z) / uMass.x), (p.y - L.z) * 3.); vI = mix(innen, 1., smoothstep(Z.x, Z.y, s));${gipfel ? ' p.x = dehne(p.x, gq); p.y *= gq;' : ''}
        vP = p; vV = position.x; vY = h.z; vZ = za; vNn = vec3(0.); vBr = 1.;
        if (nv > 0.){
          vec3 a = stelle(position.x + DV, z) - stelle(position.x - DV, z), b = stelle(position.x, z + .16) - stelle(position.x, z - .16); vNn = normalize(cross(vec3(a.xy, 0.), vec3(b.xy, .32)) + 1e-6);
          // Der flache Schaum liegt als Teppich auf dem Wasser und schwappt mit ihm, statt zu knittern: dick genug für das Brodeln darunter, am Brett dünn
          vec2 X = vec2(p.x + uXt, za); float fl = nv * smoothstep(.5, .2, h.z); vNn = normalize(mix(vNn, vec3(0., 1., 0.), fl)); p.y = mix(p.y, p.y * .15 + .04 + .10 * smoothstep(.7, 2.2, distance(p.xz, uBoard.xz)), fl); vP.y = p.y += nv * smoothstep(1.1, .2, h.z) * (chop(X) + (uWb.x > 0. ? windhoehe(vec2(X.x, z + uOz)) * uWb.x * .5 : 0.));
          vec2 Y = uBoard.xz + vec2(uXt, uOz); vBr = p.y - uBoard.y - uBoardH.y * dot(p - uBoard, uBoardH) - chop(Y * vec2(1., uSeite)) - (uWb.x > 0. ? windhoehe(Y) * uWb.x : 0.);      // Höhe über dem Brett, das auf demselben Seegang liegt
        }
        ${shared.tUfer ? 'float land = ufer(p), flach = mix(1., .06, smoothstep(-11., 1.5, land)); vP.y = p.y = p.y * flach - .4 * smoothstep(-1., 5., land); vY *= flach;' : ''}vP.y = p.y *= uSteigt; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vP, vNn; varying highp float vZ; varying float vV, vY, vI, vBr; uniform sampler2D tFein, tNah; uniform float uKante, uUnter; uniform highp float uXt; uniform vec3 uBoard, uBoardH; uniform vec2 uBrett;
      ${SKY_GLSL} ${GEMEINSAM} ${SEC_GLSL}
      void lies(int k, float s, out vec4 D, out vec4 N){
        vec2 o = ort(k, s, vZ); vec3 q = zeit(k, o.x), a = vec3(vV, o.y, tw(k, q.x)); D = texture(tD, a); N = texture(tN, a);
        if (q.z > 0.){ a.z = tw(k, q.y); D = mix(D, texture(tD, a), q.z); N = mix(N, texture(tN, a), q.z); }
      }
      // So sieht das Weißwasser von weitem aus. a = 0: hier ist keines
      vec4 fern(vec3 V, float dist, float s, vec4 D, vec4 N, vec3 n0, vec3 ng){
        s /= uMass.y;
        // Knubbel aus drei Richtungen aufgetragen, damit sich nichts in die Länge zieht. Sie wandern langsam nach hinten
        vec3 g = abs(ng / max(length(ng), 1e-9)) + abs(n0) * .35; g *= g; g *= g; g /= g.x + g.y + g.z;     // nach der wirklichen Neigung der Fläche
        vec3 M = vec3(vP.x + uT * 1.5, vP.y + uT * .5, vZ), G = vec3(0.); float hoehe = 0., luecke = 0.;
        for (int i = 0; i < 2; i++){
          float k = i == 0 ? .36 : 1.03, w = i == 0 ? .62 : .38; vec3 q = M * k + float(i) * .37;
          if (i == 1) q = vec3(.8 * q.x + .6 * q.z, q.y, .8 * q.z - .6 * q.x); vec4 a = texture2D(tFein, q.zy), b = texture2D(tFein, q.xz), c = texture2D(tFein, q.xy); vec2 A = a.rg - .5, B = b.rg - .5, C = c.rg - .5;
          hoehe += w * dot(g, vec3(a.b, b.b, c.b)); luecke += w * dot(g, vec3(a.a, b.a, c.a));
          G += (vec3(0., A.y, A.x) * g.x + vec3(B.x, 0., B.y) * g.y + vec3(C.x, C.y, 0.) * g.z) * (i == 0 ? 1.1 : .9);
        }
        G.z *= uSeite;
        vec3 n = normalize(n0 + (G - n0 * dot(G, n0)) * 1.7 / (1. + dist * .02)); float lace = 1.15 - luecke * 1.1;
        float deck = N.a * (1. - smoothstep(26., 44., s)) * smoothstep(-.12, .12, dot(n0, -V) + (hoehe - .45) * .6) * mix(.42, 1., smoothstep(.10, .50, vY));     // Rand und flacher Schaum fransig
        deck *= smoothstep(-.12, .10, vI);
        if (deck < .06 || deck * 1.5 + lace * .8 < .86) return vec4(0.);
        float ao = D.a * D.a * mix(.35, 1.1, smoothstep(.15, .75, hoehe)), sonne = D.b, hell = smoothstep(.10, .50, D.g + (hoehe - .5) * .5);
        float dif = clamp(dot(n, uSun) * .72 + .28, 0., 1.), durch = pow(max(dot(V, uSun), 0.), 4.);
        // Schaum streut das Licht in sich weiter, auch in Höhlen wird er nie richtig dunkel
        vec3 weiss = vec3(.31,.42,.53) * (.60 + .40 * n.y) * mix(.56, 1.2, ao) + SUNCOL * sonne * (dif * 1.1 + durch * .5) * mix(.6, 1., ao);
        float F = .03 + .75 * pow(1. - max(dot(n, -V), 0.), 5.);
        vec3 R = reflect(V, n); R.y = abs(R.y) + .02; vec3 nass = mix(vec3(.012,.125,.135) * (.5 + .8 * ao) + SUNCOL * vec3(.10,.42,.34) * sonne * .5, skyBase(normalize(R)), F);
        return vec4(mix(nass, weiss, hell), 1.);
      }
      // Aus der Nähe: nasser Schaum, der zerreißt und mitgezogen wird. Die Farbe kommt aus seiner Dicke (Wasser, milchig, weiß), kaum aus Schatten
      // Eine der drei Richtungen: b = Platz im Muster, U und V = wohin seine Achsen im Raum zeigen. G sammelt die Steigung der Blasen
      void muster(float w, vec2 b, vec2 o0, vec2 o1, float w0, float w1, float fein, vec2 dx, vec2 dy, vec3 U, vec3 V, inout vec2 netz, inout vec2 blase, inout vec3 G){
        vec4 a = textureGrad(tNah, (b + o0) * .58, dx * .58, dy * .58) * w0 + textureGrad(tNah, (b + o1) * .58, dx * .58, dy * .58) * w1; netz.x += w * a.a; blase.x += w * a.b; a.rg -= .5; G += w * .9 * (U * a.r + V * a.g); if (fein <= 0.) return;
        a = textureGrad(tNah, (b + o0).yx * 1.9 + .3, dx.yx * 1.9, dy.yx * 1.9) * w0 + textureGrad(tNah, (b + o1).yx * 1.9 + .3, dx.yx * 1.9, dy.yx * 1.9) * w1; netz.y += w * a.a; blase.y += w * a.b; a.rg -= .5; G += w * fein * 1.1 * (V * a.r + U * a.g);
      }
      vec4 nahe(vec3 V, float dist, float s, vec4 D, vec4 N, vec3 n0, vec3 dPx, vec3 dPy){
        s /= uMass.y;
        float berg = 1. - (1. - smoothstep(.2, .45, vY)) * smoothstep(.45, .8, vNn.y), gross = 0.; vec2 ruhe = vec2(0.);      // 0: flacher Schaum auf dem Wasser, 1: Walze
        // Wirbel ab etwa 1 m (kleinere würden den Schaum zu Fell auskämmen) und große Flecken: auf dem Wasser wandern sie mit ihm, in der Walze mit ihr
        for (int i = 0; i < 2; i++){ float w = i == 0 ? 1. - berg : berg; if (w <= 0.) continue; vec2 B = i == 0 ? vec2(-vP.x - uXt, vZ) : vec2(vP.y - vP.x - uT * 1.2, vZ); ruhe += w * (textureLod(tFoam, B / 15. + uT * .025, 5.).ab - vec2(.49, .48)); gross += w * (textureLod(tFoam, B / 4.1 - uT * .05, 2.).a - .49); }
        vec2 v = ruhe * vec2(7., 6.);                                                             // Strömung in m/s
        // Zwei Muster im Wechsel: Jedes wird eine Zeit lang mitgezogen und ist unsichtbar, wenn es neu ansetzt
        float ph = uT / 1.1 + .25 * sin(vZ * .7) + .2 * sin(vP.x * .9), p0 = fract(ph), p1 = fract(ph + .5), w1 = abs(2. * p0 - 1.), w0 = 1. - w1, voll = 1. / sqrt(w0 * w0 + w1 * w1); vec2 o0 = floor(ph) * vec2(.37, .61) - v * (p0 - .5) * 1.1, o1 = floor(ph + .5) * vec2(.37, .61) + .5 - v * (p1 - .5) * 1.1;
        // Aus drei Richtungen, meistens zählt nur eine: Vorderseite (der Schaum fällt herunter), oben (er zieht nach hinten), Flanken.
        // Der flache Schaum davor liegt auf dem Wasser und läuft mit ihm unter die Walze, sonst rutscht er sichtbar darüber
        vec3 g = mix(vec3(0., 1., 0.), abs(vNn), berg); g *= g * g; g *= g; g = max(g / (g.x + g.y + g.z) - .05, 0.); g /= g.x + g.y + g.z + 1e-6;
        float fein = 1. - smoothstep(2.5, 6., dist); vec2 nz = vec2(0.), bl = nz; vec3 G = vec3(0.);
        if (g.x > 0.) muster(g.x, vec2(vP.y + uT * .9, vZ), o0, o1, w0, w1, fein, vec2(dPx.y, dPx.z), vec2(dPy.y, dPy.z), vec3(0., 1., 0.), vec3(0., 0., uSeite), nz, bl, G);
        float flach = g.y * (1. - berg), oben = g.y - flach; vec2 yx = vec2(-dPx.x, dPx.z), yy = vec2(-dPy.x, dPy.z); vec3 zu = vec3(-1., 0., 0.), lang = vec3(0., 0., uSeite);
        if (oben > 0.) muster(oben, vec2(-vP.x - uT * 1.5, vZ), o0, o1, w0, w1, fein, yx, yy, zu, lang, nz, bl, G);
        if (flach > 0.) muster(flach, vec2(-vP.x - uXt, vZ), o0, o1, w0, w1, fein, yx, yy, zu, lang, nz, bl, G);
        if (g.z > 0.) muster(g.z, vec2(vP.y + uT * .9, vP.x + uT * .4), o0, o1, w0, w1, fein, vec2(dPx.y, dPx.x), vec2(dPy.y, dPy.x), vec3(0., 1., 0.), vec3(1., 0., 0.), nz, bl, G);
        nz = (nz - .5) * voll + .5; nz.y = mix(.5, nz.y, fein); bl.y = mix(.3, bl.y, fein);
        float netz = clamp((nz.x * .68 + nz.y * .32 - .5) * 1.25 + .5, 0., 1.), blase = max(bl.x * .8, bl.y), hoch = smoothstep(.05, .9, vY);
        float dicht = mix(.75, smoothstep(.06, .5, D.g), berg), menge = mix(.50, .95, hoch) * mix(.62, 1., dicht) + gross * 1.5, quer = 1. - abs(dot(n0, V)), dick = netz - 1. + menge + .5 * quer * quer * berg;      // schräg angesehen verdecken sich die Löcher
        float milch = smoothstep(-.42, .12, dick + .35 * hoch * dicht), weissheit = max(smoothstep(-.10, .34, dick + (blase - .35) * .45), .8 - .8 * smoothstep(.15, .6, vY));      // flach: durch die Löcher sieht man das Wasser selbst
        vec3 n = normalize(n0 + (G - n0 * dot(G, n0)) * .8);
        float sonne = D.b, dick2 = hoch * dicht, ao = mix(.56, 1.12, D.a) * mix(.84, 1.06, netz) * (1. + gross * 1.2), dif = clamp(dot(n, uSun) * .5 + .5, 0., 1.), durch = pow(max(dot(V, uSun), 0.), 3.);
        vec3 licht = vec3(.36,.47,.55) * (.70 + .36 * n.y) * ao + SUNCOL * sonne * (dif * 1.05 + durch * .7);
        float F = .03 + .25 * pow(1. - max(dot(n, -V), 0.), 5.); vec3 R = reflect(V, n); R.y = abs(R.y) + .02;
        vec3 wasser = mix(vec3(.012,.125,.135) * (.6 + .7 * ao) + SUNCOL * vec3(.10,.42,.34) * sonne * .5, skyBase(normalize(R)), F);
        vec3 col = mix(mix(wasser, licht * mix(vec3(.50,.83,.81), vec3(.72,.93,.94), dick2), mix(milch * .75, 1., dick2 * .8)), licht * mix(.80, 1.10, smoothstep(.0, .75, blase)), weissheit);
        col += SUNCOL * pow(max(dot(n, normalize(uSun - V)), 0.), 90.) * sonne * 1.2;               // nass: kleine Glanzlichter auf den Blasen
        float rand = N.a * (1. - smoothstep(26., 44., s)) * mix(.62, 1., hoch), al = smoothstep(.28, .62, rand + (netz - .5) * .6) * smoothstep(-.02, .34, dot(n0, -V) + (netz - .5) * .4) * smoothstep(-.12, .10, vI) * mix(milch, 1., smoothstep(.15, .7, vY));
        // Übers Brett spült erst dickerer Schaum, dünner läuft an seinem Rand weich aus
        vec3 rb = vP - uBoard; float lb = dot(rb, uBoardH) / uBrett.x, wb = abs(dot(rb, normalize(vec3(-uBoardH.z, 0., uBoardH.x)))); al *= 1. - smoothstep(.03, -.02, wb - .27 * uBrett.y * sqrt(max(0., 1. - pow(abs(lb) / 1.05, 2.6))) + 2. * max(0., abs(lb) - 1.03)) * smoothstep(.20, .06, vBr);
        al *= smoothstep(.45, .65, dist + (netz - .5) * .7);      // direkt vor dem Auge kein Lappen, der von Bild zu Bild aufblitzt: er reißt entlang des Musters auf
        return vec4(col, al);
      }
      void main(){
        float s, m; ivec2 ty; sec(vP.z, s, ty, m);${NORM} if (s < -2.) discard; vec4 D, N; lies(ty.x, s, D, N);
        if (m > .001 && ty.x != ty.y){ vec4 D2, N2; lies(ty.y, s, D2, N2); D = mix(D, D2, m); N = mix(N, N2, m); }
        vec3 V = vP - cameraPosition; float dist = length(V); V /= dist;
        vec3 n0 = normalize(N.rgb * 2. - 1.) * vec3(1., 1., uSeite), dPx = dFdx(vP), dPy = dFdy(vP), ng = cross(dPx, dPy); 
        float nah = naehe(dist); vec4 c = vec4(0.); if (nah < 1.) c = fern(V, dist, s, D, N, n0, ng);
        if (nah > 0.){ vec4 e = nahe(V, dist, s, D, N, normalize(mix(n0, vNn, .65)), dPx * vec3(1., 1., uSeite), dPy * vec3(1., 1., uSeite)); c = vec4(c.a > 0. ? mix(c.rgb, e.rgb, nah) : e.rgb, mix(c.a, e.a, nah)); }
        if (c.a < uKante) discard;
        vec3 col = mix(c.rgb, haze(V), 1. - exp(-dist * uMass.w)); if (uUnter > 0.) col = mix(col, mix(col * vec3(.55,.86,.92), wassertiefe(V), 1. - exp(-uTief.w * 1.6 * dist)), uUnter);      // durchs Wasser gesehen
        gl_FragColor = vec4(col, c.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = -1;      // vor dem Wasser: verdecktes Wasser kostet nichts
  // Dasselbe Netz andersherum für die andere Seite des Gipfels: Die Reihen laufen nach -z, darum zeigen die Dreiecke nach hinten
  let hinten = null; if (gipfel) {
    Object.assign(mat.defines, { 'SEITE(a, b)': 'min(a, b)', RICHTUNG: '' }); const u2 = { ...uniforms, uStart: { value: 0 } };
    hinten = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u2, side: THREE.BackSide, defines: { GIPFEL: 1, 'SEITE(a, b)': 'max(a, b)', RICHTUNG: '-' }, alphaToCoverage: true, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader })); hinten.frustumCulled = false; hinten.renderOrder = -1; mesh.add(hinten); mesh.userData.hinten = hinten;
  }
  // Wind oder Riesenswell haben die Wellenform geändert: Einschlag, Flugbahn der Lippe und Ende der Tube wandern mit. Wird aus steil hohl, wechselt auch die Aufnahme
  mesh.userData.formen = (liste) => {
    typen = artenAus(liste); typen.forEach(({ T, A, x, x0, q, beginn, perT, ende }, i) => { uniforms.uAuf.value[i].set(A.t0, A.dt, A.nt, A.ab); uniforms.uKreis.value[i].set(ende - 1.05, 0.7, 0.35, A.breite); uniforms.uTyp.value[i].set(x, x0, q, beginn); uniforms.uPer.value[i] = perT; uniforms.uLippe.value[i].set(0.55 * T.H / 3, T.jetV, T.H); uniforms.uZu.value[i].set(T.bore[0] + 0.45 * (T.bore[1] - T.bore[0]), T.bore[0] + 0.85 * (T.bore[1] - T.bore[0])); });
  };
  mesh.userData.update = (oz) => { const z = wave.zAt(-VOR * wave.mz); uniforms.uStart.value = Math.floor(z / dz / 4) * dz * 4 - oz; if (!hinten) return;
    uniforms.uMitte.value = wave.g - oz; hinten.visible = wave.sAt(wave.g) > -3; hinten.material.uniforms.uStart.value = Math.ceil(wave.zHinten(-VOR) / dz / 4) * dz * 4 - oz; };
  // Gischt: lose Tropfen der Simulation, an derselben Stelle und mit derselben Geschwindigkeit wie dort
  let q0 = 5; const wurf = () => { q0 = (q0 * 1664525 + 1013904223) >>> 0; return q0 / 4294967296; };      // eigener Zufall für den Nebel, damit die übrige Gischt fällt wie bisher
  mesh.onBeforeRender = (r) => { if (!r.getContext().getContextAttributes().antialias) uniforms.uKante.value = 0.5; mesh.onBeforeRender = () => {}; };      // ohne Kantenglättung gibt es keine halbe Deckung
  mesh.userData.mz = 0;                                                                          // Versatz des Musters am Riff, wie uOz im Shader
  // fein: Sprühnebel dicht über der Fläche, nur in der Nähe des Surfers
  mesh.userData.gischt = (spray, along, nah) => { along('gischt', 135, (z, s) => tropfen(spray, z, s, false)); nah?.((z, s) => tropfen(spray, z, s, true)); };
  function tropfen(spray, z, s, fein) { const R = fein ? wurf : Math.random, za = wave.seite * (z + mesh.userData.mz);
    const { A, q: gr, x, x0, perT, beginn, ende } = typen[wave.typeAt(z)], breit = A.breite * gr, hoch = gipfel ? wave.qAt(z) : 1; if (gipfel) s /= Math.sqrt(hoch);
    const zb = za / wave.mz; let t = (s - beginn) / perT; if (t < A.t0 + 0.03 || t > 9) return; t += stufe(t) * (0.11 * Math.sin(zb * 0.43) + 0.08 * Math.sin(zb * 1.07 + 1.3));
    if (t > ende - 0.05) { if (R() > Math.exp((ende - t) * 0.5)) return; t = ende - 1.05 + R(); }
    const q = A.ab + clamp(Math.round((t - A.t0) / A.dt), 0, A.nt - 1), w = za / breit + 0.16 * Math.sin(zb * 0.27) + 0.09 * Math.sin(zb * 0.71 + 2), zt = (w - Math.floor(w)) * A.breite;
    let best = -1, bd = 9; for (let n = 0; n < 9; n++) { const i = Math.floor(R() * d.ng), o = (q * d.ng + i) * 6; if (d.G[o + 1] === 0) continue; const e = Math.abs(d.G[o + 2] / 1000 - zt), f = Math.min(e, A.breite - e); if (f < bd) { bd = f; best = o; } }
    if (best < 0) return;
    const vq = wave.ml > 1 ? Math.sqrt(gr) : 1, wolke = spray.wolke, { mz } = wave, g = (i) => (i < 3 ? d.G[best + i] / 1000 : d.G[best + i] / 500 * vq * (i > 4 ? wave.seite : 1)), X = gipfel ? dehne(x + (g(0) - x0) * gr, hoch) : x + (g(0) - x0) * gr, Y = gipfel ? g(1) * gr * hoch : g(1) * gr, frisch = Math.exp(-Math.max(0, t) * 0.7), k = R(), dunst = R() < 0.15 + 0.22 * frisch;
    if (fein) { spray.add(X + (R() - 0.5) * 0.5, Y * 0.85 + R() * 0.15, z, g(3) * 0.35 - 0.4, 0.4 + R() * 1.1, g(5) * 0.35 + (R() - 0.5) * 0.8, 0.10 + k * 0.16, 0.75, 0.25 + R() * 0.35, 1.6, 0, 3 + k); return; }
    // Tropfen folgen der Simulation, der feine Dunst bleibt in der Luft hängen
    if (dunst) spray.add(X, Y + 0.1 + R() * 0.5, z, g(3) * 0.45 - 0.6, (0.8 + R() * 1.8) * mz + g(4) * 0.4, g(5) * 0.4 + (R() - 0.5), (0.40 + k * 0.62) * wolke, 0.26 + 0.24 * frisch, (0.6 + k * 0.7) * mz, 1.5);
    else spray.add(X, Y + 0.05, z, g(3) + (R() - 0.5), g(4) + R() * 0.9 * mz, g(5) + (R() - 0.5), (0.03 + k * k * 0.12) * wolke, 0.8, (0.4 + k * 0.5) * mz, 0.6);
  }
  return mesh;
}
const stufe = (t) => { const x = clamp((t - 0.05) / 0.65); return x * x * (3 - 2 * x); };
