// Die Küste von Nazaré: Fels mit Fort und Leuchtturm, Strand, Häuser, Zuschauer. Licht und Farbe sind fertig gerechnet (kueste/nazare.py,
// colab/kueste_nazare.py), hier kommt nur der Dunst dazu. Achsen der Gruppe wie in land.js: Ost, hoch, Süd, Ursprung am Leuchtturm.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';

const FELD = { uint8: Uint8Array, uint16: Uint16Array, uint32: Uint32Array };
export function leseNazare(buf) {
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'NAZ1') throw new Error('nazare-land.bin ist unbekannt');
  const n = new DataView(buf).getUint32(4, true), kopf = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), teile = {};
  for (const [name, felder] of Object.entries(kopf.teile)) { teile[name] = {}; for (const [k, e] of Object.entries(felder)) teile[name][k] = { ...e, a: new FELD[e.typ](buf, 8 + n + e.off, e.n) }; }
  return { ...kopf, teile };
}

// Ferne Berge und das Wasser davor vertragen sich nur gestaffelt, siehe land.js
const TIEFE = 'vec4 staffeln(vec4 q){ q.z = min(q.z, q.w * (.9996 + .00039 * clamp((log2(max(q.w, 64.)) - 6.) / 9., 0., 1.))); return q; }';
const ENDE = `c = mix(c, haze(D / dist), 1. - exp(-dist / 15000.)); gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
const KOPF = `attribute vec3 p; uniform vec3 uAb, uSk; varying vec3 vW, vL; ${TIEFE}`, WO = 'vec3 o = p * uSk + uAb; vL = o; vec4 w = modelMatrix * vec4(o, 1.); vW = w.xyz; gl_Position = staffeln(projectionMatrix * viewMatrix * w);';
const LOS = `varying vec3 vW, vL; ${SKY_GLSL}`, BLICK = 'vec3 D = vW - cameraPosition; float dist = length(D);';

// bilder: { fels, fort, boden } als THREE.Texture (sRGB, ohne Spiegelung in der Höhe), shared: dieselben Uniforms wie Himmel und Wasser
export function createNazareLand(daten, bilder, shared) {
  const g = new THREE.Group(), v3 = (a) => new THREE.Vector3(...a);
  const form = (t) => { const q = new THREE.BufferGeometry(); for (const [k, e] of Object.entries(t)) if (k !== 't') q.setAttribute(k, new THREE.BufferAttribute(e.a, e.k, k === 'farbe')); if (t.t) q.setIndex(new THREE.BufferAttribute(t.t.a, 1)); return q; };
  const stoff = (t, vert, frag, mehr = {}) => new THREE.ShaderMaterial({ uniforms: { ...shared, uAb: { value: v3(t.p.ab) }, uSk: { value: v3(t.p.skala) }, ...mehr }, vertexShader: vert, fragmentShader: frag });
  const dazu = (name, m) => { const o = new THREE.Mesh(form(daten.teile[name]), m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = name; g.add(o); return o; };
  const { fels, fort, haus, land, leute } = daten.teile, uv = (t) => ({ uU: { value: new THREE.Vector4(...t.uv.skala, ...t.uv.ab) } });

  // Fels und Fort: ein Bild mit fertigem Licht. Ganz nah kommt am Fels etwas Korn dazu, das Bild hat dort nur alle 15 bis 20 cm einen Punkt
  for (const [n, t, b, korn] of [['fels', fels, bilder.fels, 1], ['fort', fort, bilder.fort, 0]]) dazu(n, stoff(t, `${KOPF} uniform vec4 uU; varying vec2 vU; void main(){ vU = uv * uU.xy + uU.zw; ${WO} }`,
    `varying vec2 vU; uniform sampler2D tBild; ${LOS} void main(){ ${BLICK} vec3 c = texture2D(tBild, vU).rgb * 1.5;
      ${korn ? 'float nah = exp(-dist / 90.); if (nah > .03) { float k = texture2D(tFoam, vL.xy * .23 + vL.z * .11).a + texture2D(tFoam, vL.zy * .61).a - 1.; c *= 1. + .55 * nah * k; }' : ''} ${ENDE} }`, { ...uv(t), tBild: { value: bilder[n] } }));

  // Strand, Dünen und Hinterland: nah die Karte von oben, außerhalb die Farbe der Punkte
  const [x0, y0, x1, y1] = daten.karte;
  dazu('land', stoff(land, `${KOPF} attribute vec4 farbe; varying vec3 vC; void main(){ vC = pow(farbe.rgb, vec3(2.2)) * 1.5; ${WO} }`,
    `varying vec3 vC; uniform sampler2D tBild; uniform vec4 uKarte; ${LOS} void main(){ ${BLICK} vec2 e = (vec2(vL.x, -vL.z) - uKarte.xy) / (uKarte.zw - uKarte.xy); vec2 r = min(e, 1. - e) * (uKarte.zw - uKarte.xy);
      float in_ = smoothstep(0., 90., min(r.x, r.y)); vec3 c = mix(vC, texture2D(tBild, clamp(e, 0., 1.)).rgb * 1.5, in_);
      float a = texture2D(tFoam, vL.xz * .031).a, b = texture2D(tFoam, vL.xz * .23).a, f = exp(-dist / 700.), gruen = smoothstep(7., 11., vL.y); c *= 1. + (a - .5) * (.35 + .55 * gruen) * exp(-dist / 2500.) + (b - .5) * .55 * f * (.4 + .6 * gruen) + (texture2D(tFoam, vL.zx * .9).a - .5) * .3 * exp(-dist / 60.); ${ENDE} }`,
    { tBild: { value: bilder.boden }, uKarte: { value: new THREE.Vector4(x0, y0, x1, y1) } }));

  // Häuser: Fenster als Muster, in der Ferne gehen sie in ihren Mittelwert über
  dazu('haus', stoff(haus, `${KOPF} attribute vec4 farbe; uniform vec4 uU; varying vec2 vU; varying vec4 vC; void main(){ vU = uv * uU.xy + uU.zw; vC = vec4(pow(farbe.rgb, vec3(2.2)) * 1.5, farbe.a); ${WO} }`,
    `varying vec2 vU; varying vec4 vC; ${LOS} void main(){ ${BLICK} vec3 c = vC.rgb; vec2 k = vec2(2.9, 3.), q = abs(fract(vU / k) - .5) * k, w = fwidth(vU) + .02; float fern = clamp(max(w.x, w.y) / 1.6, 0., 1.);
      vec2 f = smoothstep(vec2(.52, .68) + w, vec2(.52, .68) - w, q); c *= 1. - .78 * vC.a * step(0., vU.y) * mix(f.x * f.y, .16, fern); c *= .72 + .28 * smoothstep(-.5, 2.5, vU.y); ${ENDE} }`, uv(haus)));

  // Zuschauer: Beine, Jacke mit Armen, Kopf, rundlich aus Ringen mit sechs Ecken, immer zum Wasser gedreht. Ringe: Teil, Mitte (x, z), Höhe, halbe Breite und Tiefe
  const P = [], K = [], I = [], rohr = (teil, ringe) => { const i = P.length / 3; for (const [x, y, z, a, b] of ringe) for (let e = 0; e < 6; e++) { P.push(x + a * Math.cos(e * Math.PI / 3), y, z + b * Math.sin(e * Math.PI / 3)); K.push(teil); } for (let r = 0; r + 1 < ringe.length; r++) for (let e = 0; e < 6; e++) { const A = i + r * 6 + e, B = i + r * 6 + (e + 1) % 6; I.push(A, A + 6, B, B, A + 6, B + 6); } const o = i + (ringe.length - 1) * 6; I.push(o, o + 2, o + 1, o, o + 3, o + 2, o, o + 4, o + 3, o, o + 5, o + 4); };
  for (const x of [-.055, .055]) rohr(0, [[x, 0, 0, .038, .055], [x * .9, .47, 0, .055, .062]]);
  rohr(1, [[0, .44, 0, .105, .075], [0, .62, 0, .105, .075], [0, .78, 0, .13, .075], [0, .835, 0, .06, .05]]); for (const x of [-1, 1]) rohr(1, [[x * .15, .47, -.02, .025, .03], [x * .165, .64, .0, .034, .038], [x * .125, .79, 0, .035, .04]]);
  rohr(2, [[0, .82, 0, .03, .03], [0, .87, 0, .048, .055], [0, .95, 0, .05, .058], [0, .995, 0, .025, .03]]);
  const m = new THREE.InstancedBufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); m.setAttribute('teil', new THREE.Float32BufferAttribute(K, 1)); m.setIndex(I); m.instanceCount = leute.farbe.n / 4;
  for (const [n, e] of [['p', leute.p], ['farbe', leute.farbe], ['mass', leute.mass]]) m.setAttribute(n, new THREE.InstancedBufferAttribute(e.a, e.k, n === 'farbe'));
  const sh = Math.sin(daten.sonne[0] * Math.PI / 180), sr = daten.sonne[1] * Math.PI / 180, sc = Math.sqrt(1 - sh * sh), menge = new THREE.Mesh(m, stoff(leute, `attribute vec4 farbe; attribute vec2 mass; attribute float teil; uniform vec3 uS; uniform vec4 uM; varying vec3 vC; ${KOPF}
    void main(){ vec2 e = mass * uM.xy + uM.zw; float a = (e.y - .5) * 1.6 + 1.9, c = cos(a), s = sin(a); vec3 q = position * e.x; q.xz = mat2(c, s, -s, c) * q.xz; vec3 n = normalize(vec3(q.x, .05, q.z));
      vec3 b = pow(farbe.rgb, vec3(2.2)); b = teil < .5 ? vec3(.035,.04,.055) * (.6 + farbe.a) : teil < 1.5 ? b : mix(vec3(.05,.035,.025), vec3(.36,.22,.15), step(position.y, .93) * step(-.005, position.z) * .8); vC = b * (vec3(2.1,1.75,1.32) * max(dot(n, uS), 0.) + vec3(.34,.38,.44));
      vec3 o = p * uSk + uAb + q; vL = o; vec4 w = modelMatrix * vec4(o, 1.); vW = w.xyz; gl_Position = staffeln(projectionMatrix * viewMatrix * w); }`,
    `varying vec3 vC; ${LOS} void main(){ ${BLICK} vec3 c = vC; ${ENDE} }`, { uS: { value: new THREE.Vector3(Math.sin(sr) * sc, sh, -Math.cos(sr) * sc) }, uM: { value: new THREE.Vector4(...leute.mass.skala, ...leute.mass.ab) } }));
  menge.material.side = THREE.DoubleSide; menge.frustumCulled = false; menge.name = 'leute'; g.add(menge); return g;
}

// Lädt alles. hole: Funktion (Dateiname) -> Promise<ArrayBuffer>, wie in laden.js
export async function ladeNazareLand(hole, shared, aniso = 4) {
  const [bin, ...roh] = await Promise.all(['nazare-land.bin', 'nazare-fels.webp', 'nazare-fort.webp', 'nazare-boden.webp'].map(hole));
  const bilder = await Promise.all(roh.map(async (b) => { const i = await createImageBitmap(new Blob([b], { type: 'image/webp' }), { imageOrientation: 'flipY', colorSpaceConversion: 'none' }), t = new THREE.Texture(i); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; }));
  return createNazareLand(leseNazare(bin), { fels: bilder[0], fort: bilder[1], boden: bilder[2] }, shared);
}
