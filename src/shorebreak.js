// Shorebreak: die kleine Welle, die am Beachbreak direkt am Sand zusammenfällt. Nur Aussehen, Fahrt und Paddler wissen nichts davon.
// Ein Band folgt der Wasserlinie aus der Karte. Darin läuft im Takt des Swells ein Kamm die letzten 13 m heran, steilt auf und bricht.
// Weiter hinaus reicht es nicht, dort hält der Rücklauf den Paddler (paddler.js, 12 m vor dem Sand).
// Gemessen: die Wasserlinie. Geschätzt: Höhe, Tempo und Form.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { TIEFE } from './land.js';
import { clamp, lerp } from './profile.js';

const VON = -700, BIS = 1300, SCHRITT = 4, QUER = 26;                          // m nach Norden ab der Mitte der Karte
// Wo im Takt ist die Welle an dieser Stelle, 0 bis 1? Sie bricht nicht überall gleichzeitig. n: Meter nach Norden. Der Sand in kueste.js rechnet dasselbe
export const taktGlsl = (periode) => `float takt(float n){ return fract(uT / ${periode.toFixed(1)} + .25 * sin(n * .011 + 1.) + .10 * sin(n * .037) + .03 * sin(n * .083 + 2.)); }`;

// Wasserlinie: von der Düne aus das erste Wasser mit Verbindung zum Meer. Achsen wie in land.js: x nach Osten, z nach Süden
function linie({ kopf, H, offen }, stand) {
  const m = kopf.richtungen, R = kopf.ringe, n = Math.floor((BIS - VON) / SCHRITT) + 1;
  const lies = (x, no) => {
    const q = clamp(Math.hypot(x, no), R[0], R.at(-1)), w = ((Math.atan2(x, no) * 180) / Math.PI - kopf.von) / kopf.schritt, j = clamp(Math.floor(w), 0, m - 2), u = clamp(w - j); let a = 0, b = R.length - 1; while (b - a > 1) { const c = (a + b) >> 1; if (R[c] > q) b = c; else a = c; }
    const v = (q - R[a]) / (R[b] - R[a]), misch = (F) => lerp(lerp(F[a * m + j], F[a * m + j + 1], u), lerp(F[b * m + j], F[b * m + j + 1], u), v); return misch(H) / 10 < stand && misch(offen) > 0.5;
  };
  const roh = Array.from({ length: n }, (_, i) => { for (let x = 330; x > 0; x -= 1) if (lies(x, VON + i * SCHRITT)) return x; return null; }), da = roh.map((x, i) => x ?? roh.slice(0, i).findLast((y) => y !== null) ?? roh.find((y) => y !== null) ?? 100);
  return da.map((_, i) => { let s = 0, g = 0; for (let k = -8; k <= 8; k++) { const f = Math.exp(-k * k / 18); s += f * da[clamp(i + k, 0, n - 1)]; g += f; } return s / g; });
}

// Das 3D-Weißwasser der großen Welle läuft an derselben Linie aus: Es wird flach, und der Sand verdeckt den Rest (weisswasser.js).
// Gibt an, wie weit ein Punkt der Szene hinter der Wasserlinie auf dem Sand liegt, in Metern
export const UFER = `uniform sampler2D tUfer; uniform mat4 uUfer;
  float ufer(vec3 p){ vec3 q = (uUfer * vec4(p, 1.)).xyz; return q.x - textureLod(tUfer, vec2((-q.z - (${(VON - SCHRITT / 2).toFixed(1)})) / ${(BIS - VON + SCHRITT).toFixed(1)}, .5), 0.).r; }`;

export function createShorebreak(land, shared, { stand, swell }) {
  const l = linie(land, stand), n = l.length, t = new THREE.DataTexture(Uint16Array.from(l, (x) => THREE.DataUtils.toHalfFloat(x)), n, 1, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 2; t.needsUpdate = true;
  shared.tUfer = { value: t }; shared.uUfer = { value: new THREE.Matrix4() };
  const pos = new Float32Array(n * QUER * 3), quer = new Float32Array(n * QUER * 3), idx = [];
  for (let i = 0; i < n; i++) {
    const a = l[Math.max(0, i - 1)], b = l[Math.min(n - 1, i + 1)], f = (Math.min(n - 1, i + 1) - Math.max(0, i - 1)) * SCHRITT, g = Math.hypot(b - a, f), rand = clamp(Math.min(i, n - 1 - i) / 20);
    for (let k = 0; k < QUER; k++) { const o = (i * QUER + k) * 3; pos.set([l[i], stand, -(VON + i * SCHRITT)], o); quer.set([-f / g, -(b - a) / g, (k / (QUER - 1) * 2 - 1) + 2 * Math.floor(rand * 9)], o); if (i && k) idx.push(o / 3 - QUER - 1, o / 3 - QUER, o / 3 - 1, o / 3 - 1, o / 3 - QUER, o / 3); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('quer', new THREE.BufferAttribute(quer, 3)); geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...shared, uHoch: { value: 0.34 + 0.13 * swell.hoehe } },
    // quer: xy zum Meer hin, z: Stelle im Querschnitt, -1 hinten bis 1 vorn, dazu 2 je Neuntel, um das es an den Enden des Bands ausläuft
    vertexShader: `attribute vec3 quer; varying vec3 vW, vN; varying vec4 vS; varying vec2 vM; uniform float uT, uHoch; uniform sampler2D tFoam; ${TIEFE} ${taktGlsl(swell.periode)}
      float form(float w, float vorn){ return w < 0. ? exp(-w * w / 7.) : exp(-w * w / (vorn * vorn)); }
      void main(){ float voll = floor((quer.z + 1.) / 2.), k = quer.z - 2. * min(voll, 9.); if (k < -1.) { k += 2.; voll -= 1.; }
        float n = -position.z, p = takt(n), steil = smoothstep(.12, .25, p), bricht = smoothstep(.215, .275, p), aus = smoothstep(.34, .42, p);
        float weit = 13. - 11.5 * min(p / .27, 1.) - 2.5 * smoothstep(.27, .42, p), vorn = mix(mix(2.4, .55, steil), 1.1, bricht);
        float h = uHoch * (.8 + .4 * sin(n * .021 + 3.) * sin(n * .0071)) * smoothstep(.01, .16, p) * (1. - .5 * smoothstep(.25, .33, p)) * (1. - aus) * clamp(voll / 9., 0., 1.);
        float x = (modelMatrix * vec4(position, 1.)).x; h *= smoothstep(12., 26., x) + smoothstep(-22., -45., x);      // wo die große Welle ankommt, geht er in ihrem Weißwasser unter
        float w = k < 0. ? k * 5. : k * k * 2.2 * vorn, y = form(w, vorn), e = .05, hang = (form(w + e, vorn) - form(w - e, vorn)) * h / (2. * e); w += .55 * h * steil * (1. - bricht) * smoothstep(.55, 1., y);      // die Lippe neigt sich vor
        float rau = texture2D(tFoam, vec2(n, weit - w) / 11.).b * .6 + texture2D(tFoam, vec2(n, w) / 4.3).a * .4 - .48; h *= 1. + bricht * 2.6 * rau; w += bricht * 2.2 * rau * step(0., k);
      vec4 q = modelMatrix * vec4(position + vec3(quer.x, 0., quer.y) * (weit - w) + vec3(0., h * y + .03, 0.), 1.);
        vN = normalize(mat3(modelMatrix) * vec3(quer.x * hang, 1., quer.y * hang)); vW = q.xyz; vS = vec4(w, y, bricht, h); vM = vec2(n, weit - w); gl_Position = staffeln(projectionMatrix * viewMatrix * q); }`,
    fragmentShader: `varying vec3 vW, vN; varying vec4 vS; varying vec2 vM; ${SKY_GLSL}
      void main(){ if (vS.w < .02) discard; vec3 D = vW - cameraPosition; float dist = length(D); vec3 V = D / dist, N = normalize(vN); if (dot(N, V) > 0.) N = -N;
      float fein = texture2D(tFoam, vM / 3.7).r, blas = texture2D(tFoam, vM / 1.7).g, grob = texture2D(tFoam, vM / 23.).b;
      // Wasser: über dem Sand trüb, im dünnen Kamm scheint die Sonne durch
      vec3 c = mix(vec3(.012,.080,.092), vec3(.050,.215,.185), smoothstep(.35, 1., vS.y) * smoothstep(.2, .7, vS.w)), R = reflect(V, N); R.y = abs(R.y); c = mix(c, haze(R), .02 + .8 * pow(1. - max(dot(N, -V), 0.), 5.));
      // Schaum: erst ein Strich auf dem Kamm, nach dem Brechen alles vom Kamm nach vorn, dahinter Reste
      float kamm = smoothstep(.80, 1., vS.y + (grob - .5) * .5) * smoothstep(.25, .6, vS.w) * .7, walze = vS.z * smoothstep(-1.9, -.2, vS.x + (grob - .5) * 3.), rest = vS.z * .50 * smoothstep(-5., -1.5, vS.x), cov = max(max(kamm, walze), rest);
      float schaum = smoothstep(1. - cov, 1.28 - cov * .9, fein + cov * .34); schaum = mix(schaum, 1., smoothstep(.8, 1., walze) * smoothstep(.10, .34, vS.y + (fein - .5) * .5));
      vec3 weiss = (vec3(.40,.50,.60) + SUNCOL * 1.02 * clamp(dot(N, uSun) * .62 + .38, 0., 1.)) * mix(.50, 1.05, blas) * mix(.72, 1.06, smoothstep(.0, .9, vS.y + (fein - .5) * .6)) * .84; c = mix(c, weiss, schaum * .95);
      float alpha = max(smoothstep(.06, .4, vS.y) * smoothstep(.04, .2, vS.w) * .9, schaum * smoothstep(.05, .16, vS.y + (fein - .6) * .22)); c = mix(c, haze(V), 1. - exp(-dist / 5000.)); gl_FragColor = vec4(c, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 0.6; return m;
}
