// Räumliches Weißwasser aus der 3D-Simulation (public/weisswasser.bin, gebaut von colab/weisswasser.mjs).
//
// Die Simulation zeigt ein gerades Stück Welle über die Zeit. Im Spiel bricht die Welle seitlich weiter, deshalb
// liegt dieselbe Abfolge räumlich hintereinander: Die Stelle z zeigt das Bild zur Zeit t = s / perT.
// Alle Rechnungen laufen im Shader, hier wird nur geladen und das Netz an die Bruchstelle geschoben.
import * as THREE from 'three';
import { TYPES, TYPE, lipX, clamp } from './profile.js';
import { WAVE_GLSL } from './water.js';
import { SKY_GLSL } from './sky.js';

const DZ = 0.22, VOR = 1.6;                           // Netz: Meter je Reihe, Beginn vor dem Einschlag
// Reihen entlang der Welle in Vielfachen von DZ: nah jede, weiter hinten jede zweite, dann jede vierte. Spart fast die Hälfte der Dreiecke
const REIHE = []; for (let j = 0; j < 300; j += j < 92 ? 1 : j < 172 ? 2 : 4) REIHE.push(j);
const ROWS = REIHE.length;

export async function ladeWeisswasser(url = 'weisswasser.bin') {
  const r = await fetch(url).catch(() => null); if (!r?.ok || r.headers.get('content-type')?.includes('html')) return null;
  let b = await r.arrayBuffer(); if (new Uint8Array(b, 0, 2)[0] === 0x1f) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(b).getUint32(0, true), k = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), a = k.nv * k.nt * 4, c = k.nv * k.nz * k.nt * 4; let o = 4 + n;
  const C = new Float32Array(b, o, a); o += a * 4; const G = new Int16Array(b, o, k.nt * k.ng * 6); o += G.byteLength; const D = new Uint8Array(b, o, c); o += c; return { ...k, C, G, D, N: new Uint8Array(b, o, c) };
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

export function createWhitewater(d, wave, shared, tS) {
  const vol = (data) => { const t = new THREE.Data3DTexture(data, d.nv, d.nz, d.nt); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapT = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  const half = new Uint16Array(d.C.length); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(d.C[i]);
  const tC = new THREE.DataTexture(half, d.nv, d.nt, THREE.RGBAFormat, THREE.HalfFloatType); tC.minFilter = tC.magFilter = THREE.LinearFilter; tC.needsUpdate = true;
  const T0 = TYPES[TYPE[d.typ]], g = new THREE.BufferGeometry(), pos = new Float32Array(d.nv * ROWS * 3), idx = [];
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < d.nv; i++) { const o = (j * d.nv + i) * 3; pos[o] = (i + 0.5) / d.nv; pos[o + 2] = REIHE[j]; }
  for (let j = 0; j < ROWS - 1; j++) for (let i = 0; i < d.nv - 1; i++) { const a = j * d.nv + i, b = a + d.nv; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  const ende = d.t0 + d.dt * (d.nt - 1);
  const uniforms = {
    ...shared, tS, tC: { value: tC }, tD: { value: vol(d.D) }, tN: { value: vol(d.N) }, tFein: { value: relief() }, uStart: { value: 0 },
    uZeit: { value: new THREE.Vector4(d.t0, d.dt * d.nt, d.perT, d.breite) },
    uKreis: { value: new THREE.Vector3(ende - 1.05, 0.7, 0.35) },                 // ab hier läuft das Weißwasser im Kreis: Beginn, Länge, Überblendung
    uD: { value: new THREE.Vector2(d.AUS + d.INNEN, d.INNEN) },
    uTyp: { value: TYPES.map((T) => new THREE.Vector4(lipX(T) - lipX(T0), T.H / T0.H, T.id === 'weich' ? 0.78 : 1, T.id === 'weich' ? -1.4 : 0)) },     // Versatz, Höhe, Kraft, Beginn
    uLippe: { value: TYPES.map((T) => new THREE.Vector3(0.55 * T.H / 3, T.jetV, T.H)) },                       // Flugbahn der Lippe
    uZu: { value: TYPES.map((T) => new THREE.Vector2(T.bore[0] + 0.45 * (T.bore[1] - T.bore[0]), T.bore[0] + 0.85 * (T.bore[1] - T.bore[0]))) },   // hier fällt die Tube zusammen
  };
  const GEMEINSAM = /* glsl */`
    precision highp sampler3D;
    uniform sampler2D tC; uniform sampler3D tD, tN; uniform vec4 uZeit; uniform vec3 uKreis; uniform vec2 uD;
    // Zeit -> zwei Bilder und ihr Mischverhältnis. Am Ende der Aufnahme läuft das letzte Stück überblendet weiter
    vec3 zeit(float t){
      float a = t - uKreis.x; if (a < uKreis.y) return vec3(t, t, 0.);
      float n = floor(a / uKreis.y), l = a - n * uKreis.y; return vec3(uKreis.x + l, uKreis.x + uKreis.y + l, 1. - smoothstep(0., uKreis.z, l));
    }
    float tw(float t){ return (t - uZeit.x) / uZeit.y; }`;
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.FrontSide,
    vertexShader: /* glsl */`
      uniform float uStart; uniform vec4 uTyp[4]; uniform vec3 uLippe[4]; uniform vec2 uZu[4]; varying float vI; uniform sampler2D tFoam;
      varying vec3 vP; varying vec4 vQ; varying highp float vZ; varying float vY;
      ${WAVE_GLSL} ${GEMEINSAM}
      void main(){
        float z = uStart + position.z * ${DZ.toFixed(3)}, s; ivec2 ty; float m; sec(z, s, ty, m);
        vec4 T = mix(uTyp[ty.x], uTyp[ty.y], m); float za = z + mod(uOz, 4096.);
        float t = (s - T.w) / uZeit.z, auf = smoothstep(.05, .7, t);
        t += auf * (.11 * sin(za * .43) + .08 * sin(za * 1.07 + 1.3));                                // nicht überall gleich weit
        float w = za / uZeit.w + .16 * sin(za * .27) + .09 * sin(za * .71 + 2.);                       // Wiederholung brechen
        vec3 q = zeit(max(t, uZeit.x + .02)); float v = position.x;
        vec4 c = texture(tC, vec2(v, tw(q.x))); float d = texture(tD, vec3(v, w, tw(q.x))).r;
        if (q.z > 0.){ c = mix(c, texture(tC, vec2(v, tw(q.y))), q.z); d = mix(d, texture(tD, vec3(v, w, tw(q.y))).r, q.z); }
        float D = d * uD.x - uD.y + .04;
        // Blumenkohl: rollende Knubbel, feiner als die Simulation sie kennt
        vec2 k = vec2(uT * 1.5 - c.w, za); float b1 = textureLod(tFoam, k / 6.1, 1.).a, b2 = textureLod(tFoam, k.yx / 2.7 + .3, 1.).a;
        D += (abs(b1 - .5) * -1.3 + .16 + (b2 - .5) * .42) * smoothstep(.1, .8, t) * smoothstep(0., .08, v) * smoothstep(1., .9, v);
        vec3 p = vec3(c.xy + vec2(cos(c.z), sin(c.z)) * D, z);
        p.x += T.x; vY = p.y; p.y *= T.y * mix(1., .72, smoothstep(12., 40., s)) * T.z;
        // Solange die Tube offen ist, bleibt sie frei: alles hinter dem Vorhang der Lippe fällt weg
        vec3 L = mix(uLippe[ty.x], uLippe[ty.y], m); vec2 Z = mix(uZu[ty.x], uZu[ty.y], m);
        float innen = max(p.x - L.x - L.y * sqrt(max(0., L.z - p.y) * .2039), (p.y - L.z) * 3.); vI = mix(innen, 1., smoothstep(Z.x, Z.y, s));
        vP = p; vQ = vec4(v, w, t, s); vZ = za;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vP; varying vec4 vQ; varying highp float vZ; varying float vY, vI; uniform sampler2D tFein;
      ${SKY_GLSL} ${GEMEINSAM}
      void main(){
        vec3 q = zeit(max(vQ.z, uZeit.x + .02)); vec4 D = texture(tD, vec3(vQ.xy, tw(q.x))), N = texture(tN, vec3(vQ.xy, tw(q.x)));
        if (q.z > 0.){ D = mix(D, texture(tD, vec3(vQ.xy, tw(q.y))), q.z); N = mix(N, texture(tN, vec3(vQ.xy, tw(q.y))), q.z); }
        vec3 V = vP - cameraPosition; float dist = length(V); V /= dist;
        // Knubbel aus drei Richtungen aufgetragen, damit sich nichts in die Länge zieht. Sie wandern langsam nach hinten
        vec3 n0 = normalize(N.rgb * 2. - 1.), ng = cross(dFdx(vP), dFdy(vP)), g = abs(ng / max(length(ng), 1e-9)) + abs(n0) * .35; g *= g; g *= g; g /= g.x + g.y + g.z;     // nach der wirklichen Neigung der Fläche
        vec3 m = vec3(vP.x + uT * 1.5, vP.y + uT * .5, vZ), G = vec3(0.); float hoehe = 0., luecke = 0.;
        for (int i = 0; i < 2; i++){
          float k = i == 0 ? .36 : 1.03, w = i == 0 ? .62 : .38; vec3 q = m * k + float(i) * .37;
          if (i == 1) q = vec3(.8 * q.x + .6 * q.z, q.y, .8 * q.z - .6 * q.x); vec4 a = texture2D(tFein, q.zy), b = texture2D(tFein, q.xz), c = texture2D(tFein, q.xy); vec2 A = a.rg - .5, B = b.rg - .5, C = c.rg - .5;
          hoehe += w * dot(g, vec3(a.b, b.b, c.b)); luecke += w * dot(g, vec3(a.a, b.a, c.a));
          G += (vec3(0., A.y, A.x) * g.x + vec3(B.x, 0., B.y) * g.y + vec3(C.x, C.y, 0.) * g.z) * (i == 0 ? 1.1 : .9);
        }
        vec3 n = normalize(n0 + (G - n0 * dot(G, n0)) * 1.7 / (1. + dist * .02)); float lace = 1.15 - luecke * 1.1;
        float deck = N.a * (1. - smoothstep(26., 44., vQ.w)) * smoothstep(-.12, .12, dot(n0, -V) + (hoehe - .45) * .6) * mix(.42, 1., smoothstep(.10, .50, vY));     // Rand und flacher Schaum fransig
        deck *= smoothstep(-.12, .10, vI);
        if (deck < .06 || deck * 1.5 + lace * .8 < .86) discard;
        float ao = D.a * D.a * mix(.35, 1.1, smoothstep(.15, .75, hoehe)), sonne = D.b, hell = smoothstep(.10, .50, D.g + (hoehe - .5) * .5);
        float dif = clamp(dot(n, uSun) * .72 + .28, 0., 1.), durch = pow(max(dot(V, uSun), 0.), 4.);
        vec3 weiss = vec3(.31,.42,.53) * (.60 + .40 * n.y) * mix(.28, 1.2, ao) + SUNCOL * sonne * (dif * 1.1 + durch * .5) * mix(.6, 1., ao);
        float F = .03 + .75 * pow(1. - max(dot(n, -V), 0.), 5.);
        vec3 R = reflect(V, n); R.y = abs(R.y) + .02; vec3 nass = mix(vec3(.012,.125,.135) * (.5 + .8 * ao) + SUNCOL * vec3(.10,.42,.34) * sonne * .5, skyBase(normalize(R)), F);
        vec3 col = mix(nass, weiss, hell);
        col = mix(col, haze(V), 1. - exp(-dist * .0013));
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = -1;      // vor dem Wasser: verdecktes Wasser kostet nichts
  mesh.userData.update = (oz) => { const z = wave.zAt(-VOR); uniforms.uStart.value = Math.floor(z / DZ / 4) * DZ * 4 - oz; };
  // Gischt: lose Tropfen der Simulation, an derselben Stelle und mit derselben Geschwindigkeit wie dort
  const R = Math.random, leer = (q, i) => d.G[(q * d.ng + i) * 6 + 1] === 0;
  mesh.userData.gischt = (spray, along) => along('gischt', 135, (z, s) => {
    let t = s / d.perT; if (t < d.t0 + 0.03 || t > 9) return; t += stufe(t) * (0.11 * Math.sin(z * 0.43) + 0.08 * Math.sin(z * 1.07 + 1.3));
    if (t > ende - 0.05) { if (R() > Math.exp((ende - t) * 0.5)) return; t = ende - 1.05 + R(); }
    const q = clamp(Math.round((t - d.t0) / d.dt), 0, d.nt - 1), w = z / d.breite + 0.16 * Math.sin(z * 0.27) + 0.09 * Math.sin(z * 0.71 + 2), zt = (w - Math.floor(w)) * d.breite;
    let best = -1, bd = 9; for (let n = 0; n < 9; n++) { const i = Math.floor(R() * d.ng); if (leer(q, i)) continue; const e = Math.abs(d.G[(q * d.ng + i) * 6 + 2] / 1000 - zt), f = Math.min(e, d.breite - e); if (f < bd) { bd = f; best = i; } }
    if (best < 0) return;
    const o = (q * d.ng + best) * 6, T = TYPES[wave.typeAt(z)], g = (i) => d.G[o + i] / (i < 3 ? 1000 : 500), frisch = Math.exp(-Math.max(0, t) * 0.7), k = R(), dunst = R() < 0.15 + 0.22 * frisch;
    // Tropfen folgen der Simulation, der feine Dunst bleibt in der Luft hängen
    if (dunst) spray.add(g(0) + lipX(T) - lipX(T0), g(1) * (T.H / T0.H) + 0.1 + R() * 0.5, z, g(3) * 0.45 - 0.6, 0.8 + g(4) * 0.4 + R() * 1.8, g(5) * 0.4 + (R() - 0.5), 0.40 + k * 0.62, 0.26 + 0.24 * frisch, 0.6 + k * 0.7, 1.5);
    else spray.add(g(0) + lipX(T) - lipX(T0), g(1) * (T.H / T0.H) + 0.05, z, g(3) + (R() - 0.5), g(4) + R() * 0.9, g(5) + (R() - 0.5), 0.03 + k * k * 0.12, 0.8, 0.4 + k * 0.5, 0.6);
  });
  return mesh;
}
const stufe = (t) => { const x = clamp((t - 0.05) / 0.65); return x * x * (3 - 2 * x); };
