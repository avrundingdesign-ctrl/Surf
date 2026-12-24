// Räumliches Weißwasser aus der 3D-Simulation (public/weisswasser.bin, gebaut von colab/weisswasser.mjs).
//
// Die Simulation zeigt ein gerades Stück Welle über die Zeit. Im Spiel bricht die Welle seitlich weiter, deshalb
// liegt dieselbe Abfolge räumlich hintereinander: Die Stelle z zeigt das Bild zur Zeit t = s / perT.
// Alle Rechnungen laufen im Shader, hier wird nur geladen und das Netz an die Bruchstelle geschoben.
import * as THREE from 'three';
import { TYPES, TYPE, lipX, clamp } from './profile.js';
import { WAVE_GLSL } from './water.js';
import { SKY_GLSL } from './sky.js';
import { leseFelder } from './wwformat.js';

// Nur das Nachschlagen der Sektion aus der Wasseroberfläche, für die Bildpunkte
const SEC_GLSL = `uniform highp sampler2D tS; uniform highp float uProg, uEnde;\n${WAVE_GLSL.match(/#define SECN.*\n#define SECZ.*\n/)[0]}${WAVE_GLSL.match(/void sec\([\s\S]*?\n\}/)[0]}`;

const DZ = 0.22, VOR = 1.6;                           // Netz: Meter je Reihe, Beginn vor dem Einschlag
// Reihen entlang der Welle in Vielfachen von DZ: nah jede, weiter hinten jede zweite, dann jede vierte. Spart fast die Hälfte der Dreiecke
const REIHE = []; for (let j = 0; j < 300; j += j < 92 ? 1 : j < 172 ? 2 : 4) REIHE.push(j);
const ROWS = REIHE.length;

export async function ladeWeisswasser(url = 'weisswasser.bin') {
  const r = await fetch(url).catch(() => null); if (!r?.ok || r.headers.get('content-type')?.includes('html')) return null;
  let b = await r.arrayBuffer(); if (new Uint8Array(b, 0, 2)[0] === 0x1f) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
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

export function createWhitewater(d, wave, shared, tS) {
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
    ...shared, uVor: { value: 0 }, tS, tC: { value: tC }, tD: { value: vol(d.D) }, tN: { value: vol(d.N) }, tFein: { value: relief() }, uStart: { value: 0 },
    uAuf: v4(({ A }) => [A.t0, A.dt, A.nt, A.ab]),                                  // Beginn, Schritt, Zahl der Bilder, erstes Bild im Stapel
    uKreis: v4(({ A, ende }) => [ende - 1.05, 0.7, 0.35, A.breite]),                // ab hier läuft das Weißwasser im Kreis: Beginn, Länge, Überblendung; dazu die Breite
    uTyp: v4(({ x, x0, q, beginn }) => [x, x0, q, beginn]),                         // Einschlag im Spiel, in der Aufnahme, Vergrößerung, Beginn
    uPer: { value: typen.map((t) => t.perT) }, uD: { value: new THREE.Vector2(d.AUS + d.INNEN, d.INNEN) },
    uLippe: { value: typen.map(({ T }) => new THREE.Vector3(0.55 * T.H / 3, T.jetV, T.H)) },                       // Flugbahn der Lippe
    uZu: { value: typen.map(({ T }) => new THREE.Vector2(T.bore[0] + 0.45 * (T.bore[1] - T.bore[0]), T.bore[0] + 0.85 * (T.bore[1] - T.bore[0]))) },   // hier fällt die Tube zusammen
  };
  const GEMEINSAM = /* glsl */`
    #define ARTEN ${typen.length}
    precision highp sampler3D;
    uniform sampler2D tC; uniform sampler3D tD, tN; uniform vec4 uAuf[ARTEN], uKreis[ARTEN], uTyp[ARTEN]; uniform float uPer[ARTEN]; uniform vec2 uD;
    // Zeit und Platz entlang der Aufnahme von Typ k. Leicht verbogen, damit sich nichts sichtbar wiederholt
    vec2 ort(int k, float s, float za){
      float t = (s - uTyp[k].w) / uPer[k]; t += smoothstep(.05, .7, t) * (.11 * sin(za * .43) + .08 * sin(za * 1.07 + 1.3));
      return vec2(t, za / (uKreis[k].w * uTyp[k].z) + .16 * sin(za * .27) + .09 * sin(za * .71 + 2.));
    }
    // Zeit -> zwei Bilder und ihr Mischverhältnis. Am Ende der Aufnahme läuft das letzte Stück überblendet weiter
    vec3 zeit(int k, float t){
      vec4 K = uKreis[k]; t = max(t, uAuf[k].x); float a = t - K.x; if (a < K.y) return vec3(t, t, 0.);
      float n = floor(a / K.y), l = a - n * K.y; return vec3(K.x + l, K.x + K.y + l, 1. - smoothstep(0., K.z, l));
    }
    float tw(int k, float t){ vec4 a = uAuf[k]; return (a.w + clamp((t - a.x) / a.y, 0., a.z - 1.) + .5) / ${d.nt}.; }`;
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.FrontSide,
    vertexShader: /* glsl */`
      ${GEMEINSAM}
      uniform float uStart; uniform vec3 uLippe[ARTEN]; uniform vec2 uZu[ARTEN]; uniform sampler2D tFoam;
      varying vec3 vP; varying highp float vZ; varying float vV, vY, vI;
      ${WAVE_GLSL}
      // Punkt der Hülle für Typ k: x, y und die Höhe ohne Vergrößerung
      vec3 huelle(int k, float v, float s, float za){
        vec2 o = ort(k, s, za); vec3 q = zeit(k, o.x); vec4 T = uTyp[k];
        vec4 c = texture(tC, vec2(v, tw(k, q.x))); float d = texture(tD, vec3(v, o.y, tw(k, q.x))).r;
        if (q.z > 0.){ c = mix(c, texture(tC, vec2(v, tw(k, q.y))), q.z); d = mix(d, texture(tD, vec3(v, o.y, tw(k, q.y))).r, q.z); }
        float D = d * uD.x - uD.y + .04;
        // Blumenkohl: rollende Knubbel, feiner als die Simulation sie kennt
        vec2 b = vec2(uT * 1.5 - c.w, za); float b1 = textureLod(tFoam, b / 6.1, 1.).a, b2 = textureLod(tFoam, b.yx / 2.7 + .3, 1.).a;
        D += (abs(b1 - .5) * -1.3 + .16 + (b2 - .5) * .42) * smoothstep(.1, .8, o.x) * smoothstep(0., .08, v) * smoothstep(1., .9, v);
        vec2 p = c.xy + vec2(cos(c.z), sin(c.z)) * D; return vec3(T.x + (p.x - T.y) * T.z, p.y * T.z, p.y);
      }
      void main(){
        float z = uStart + position.z * ${DZ.toFixed(3)}, s; ivec2 ty; float m; sec(z, s, ty, m); float za = z + uOz;
        vec3 h = huelle(ty.x, position.x, s, za); if (m > .001 && ty.x != ty.y) h = mix(h, huelle(ty.y, position.x, s, za), m);       // zwischen zwei Sektionen überblenden
        vec3 p = vec3(h.x, h.y * mix(1., .72, smoothstep(12., 40., s)), z);
        // Solange die Tube offen ist, bleibt sie frei: alles hinter dem Vorhang der Lippe fällt weg
        vec3 L = mix(uLippe[ty.x], uLippe[ty.y], m); vec2 Z = mix(uZu[ty.x], uZu[ty.y], m);
        float innen = max(p.x - L.x - L.y * sqrt(max(0., L.z - p.y) * .2039), (p.y - L.z) * 3.); vI = mix(innen, 1., smoothstep(Z.x, Z.y, s));
        vP = p; vV = position.x; vY = h.z; vZ = za;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vP; varying highp float vZ; varying float vV, vY, vI; uniform sampler2D tFein;
      ${SKY_GLSL} ${GEMEINSAM} ${SEC_GLSL}
      void lies(int k, float s, out vec4 D, out vec4 N){
        vec2 o = ort(k, s, vZ); vec3 q = zeit(k, o.x), a = vec3(vV, o.y, tw(k, q.x)); D = texture(tD, a); N = texture(tN, a);
        if (q.z > 0.){ a.z = tw(k, q.y); D = mix(D, texture(tD, a), q.z); N = mix(N, texture(tN, a), q.z); }
      }
      void main(){
        float s, m; ivec2 ty; sec(vP.z, s, ty, m); if (s < -2.) discard; vec4 D, N; lies(ty.x, s, D, N);
        if (m > .001 && ty.x != ty.y){ vec4 D2, N2; lies(ty.y, s, D2, N2); D = mix(D, D2, m); N = mix(N, N2, m); }
        vec3 V = vP - cameraPosition; float dist = length(V); V /= dist;
        // Knubbel aus drei Richtungen aufgetragen, damit sich nichts in die Länge zieht. Sie wandern langsam nach hinten
        vec3 n0 = normalize(N.rgb * 2. - 1.), ng = cross(dFdx(vP), dFdy(vP)), g = abs(ng / max(length(ng), 1e-9)) + abs(n0) * .35; g *= g; g *= g; g /= g.x + g.y + g.z;     // nach der wirklichen Neigung der Fläche
        vec3 M = vec3(vP.x + uT * 1.5, vP.y + uT * .5, vZ), G = vec3(0.); float hoehe = 0., luecke = 0.;
        for (int i = 0; i < 2; i++){
          float k = i == 0 ? .36 : 1.03, w = i == 0 ? .62 : .38; vec3 q = M * k + float(i) * .37;
          if (i == 1) q = vec3(.8 * q.x + .6 * q.z, q.y, .8 * q.z - .6 * q.x); vec4 a = texture2D(tFein, q.zy), b = texture2D(tFein, q.xz), c = texture2D(tFein, q.xy); vec2 A = a.rg - .5, B = b.rg - .5, C = c.rg - .5;
          hoehe += w * dot(g, vec3(a.b, b.b, c.b)); luecke += w * dot(g, vec3(a.a, b.a, c.a));
          G += (vec3(0., A.y, A.x) * g.x + vec3(B.x, 0., B.y) * g.y + vec3(C.x, C.y, 0.) * g.z) * (i == 0 ? 1.1 : .9);
        }
        vec3 n = normalize(n0 + (G - n0 * dot(G, n0)) * 1.7 / (1. + dist * .02)); float lace = 1.15 - luecke * 1.1;
        float deck = N.a * (1. - smoothstep(26., 44., s)) * smoothstep(-.12, .12, dot(n0, -V) + (hoehe - .45) * .6) * mix(.42, 1., smoothstep(.10, .50, vY));     // Rand und flacher Schaum fransig
        deck *= smoothstep(-.12, .10, vI);
        if (deck < .06 || deck * 1.5 + lace * .8 < .86) discard;
        float ao = D.a * D.a * mix(.35, 1.1, smoothstep(.15, .75, hoehe)), sonne = D.b, hell = smoothstep(.10, .50, D.g + (hoehe - .5) * .5);
        float dif = clamp(dot(n, uSun) * .72 + .28, 0., 1.), durch = pow(max(dot(V, uSun), 0.), 4.);
        // Schaum streut das Licht in sich weiter, auch in Höhlen wird er nie richtig dunkel
        vec3 weiss = vec3(.31,.42,.53) * (.60 + .40 * n.y) * mix(.56, 1.2, ao) + SUNCOL * sonne * (dif * 1.1 + durch * .5) * mix(.6, 1., ao);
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
  // Wind oder Riesenswell haben die Wellenform geändert: Einschlag, Flugbahn der Lippe und Ende der Tube wandern mit. Wird aus steil hohl, wechselt auch die Aufnahme
  mesh.userData.formen = (liste) => {
    typen = artenAus(liste); typen.forEach(({ T, A, x, x0, q, beginn, perT, ende }, i) => { uniforms.uAuf.value[i].set(A.t0, A.dt, A.nt, A.ab); uniforms.uKreis.value[i].set(ende - 1.05, 0.7, 0.35, A.breite); uniforms.uTyp.value[i].set(x, x0, q, beginn); uniforms.uPer.value[i] = perT; uniforms.uLippe.value[i].set(0.55 * T.H / 3, T.jetV, T.H); uniforms.uZu.value[i].set(T.bore[0] + 0.45 * (T.bore[1] - T.bore[0]), T.bore[0] + 0.85 * (T.bore[1] - T.bore[0])); });
  };
  mesh.userData.update = (oz) => { const z = wave.zAt(-VOR); uniforms.uStart.value = Math.floor(z / DZ / 4) * DZ * 4 - oz; };
  // Gischt: lose Tropfen der Simulation, an derselben Stelle und mit derselben Geschwindigkeit wie dort
  const R = Math.random;
  mesh.userData.mz = 0;                                                                          // Versatz des Musters am Riff, wie uOz im Shader
  mesh.userData.gischt = (spray, along) => along('gischt', 135, (z, s) => { const za = z + mesh.userData.mz;
    const { A, q: gr, x, x0, perT, beginn, ende } = typen[wave.typeAt(z)], breit = A.breite * gr;
    let t = (s - beginn) / perT; if (t < A.t0 + 0.03 || t > 9) return; t += stufe(t) * (0.11 * Math.sin(za * 0.43) + 0.08 * Math.sin(za * 1.07 + 1.3));
    if (t > ende - 0.05) { if (R() > Math.exp((ende - t) * 0.5)) return; t = ende - 1.05 + R(); }
    const q = A.ab + clamp(Math.round((t - A.t0) / A.dt), 0, A.nt - 1), w = za / breit + 0.16 * Math.sin(za * 0.27) + 0.09 * Math.sin(za * 0.71 + 2), zt = (w - Math.floor(w)) * A.breite;
    let best = -1, bd = 9; for (let n = 0; n < 9; n++) { const i = Math.floor(R() * d.ng), o = (q * d.ng + i) * 6; if (d.G[o + 1] === 0) continue; const e = Math.abs(d.G[o + 2] / 1000 - zt), f = Math.min(e, A.breite - e); if (f < bd) { bd = f; best = o; } }
    if (best < 0) return;
    const g = (i) => d.G[best + i] / (i < 3 ? 1000 : 500), X = x + (g(0) - x0) * gr, Y = g(1) * gr, frisch = Math.exp(-Math.max(0, t) * 0.7), k = R(), dunst = R() < 0.15 + 0.22 * frisch;
    // Tropfen folgen der Simulation, der feine Dunst bleibt in der Luft hängen
    if (dunst) spray.add(X, Y + 0.1 + R() * 0.5, z, g(3) * 0.45 - 0.6, 0.8 + g(4) * 0.4 + R() * 1.8, g(5) * 0.4 + (R() - 0.5), 0.40 + k * 0.62, 0.26 + 0.24 * frisch, 0.6 + k * 0.7, 1.5);
    else spray.add(X, Y + 0.05, z, g(3) + (R() - 0.5), g(4) + R() * 0.9, g(5) + (R() - 0.5), 0.03 + k * k * 0.12, 0.8, 0.4 + k * 0.5, 0.6);
  });
  return mesh;
}
const stufe = (t) => { const x = clamp((t - 0.05) / 0.65); return x * x * (3 - 2 * x); };
