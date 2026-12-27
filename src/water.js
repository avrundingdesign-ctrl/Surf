// Die Welle als Netz. Der Vertex-Shader liest dieselbe Tabelle wie die Physik.
import * as THREE from 'three';
import { WAVE, SEC_N, SEC_Z, KANAL, KANAL_BREIT } from './wave.js';
import { SKY_GLSL } from './sky.js';
import { smooth } from './profile.js';
import { WIND_GLSL } from './wind.js';
import { UFER } from './shorebreak.js';
import { DEHNE_GLSL, GIPFEL_Z, dehne } from './gipfel.js';
import { LIPPE_GLSL, PUNKT_GLSL } from './lippe.js';

// Kleine Wellen auf dem Wasser, identisch in JS und GLSL: Höhe, Wellenzahl in x und z, Phase. Sie laufen mit dem Tempo echter Wasserwellen zum Strand.
// CH liegt überall, DU ist die längere Dünung und kommt nur dazu, solange man im Wasser liegt (see = 0..1)
const CH = [[0.022, 0.9, 0.55, 0], [0.018, -0.6, 1.3, 1.3], [0.012, 1.9, -1.1, 4], [0.009, 1.2, 2.6, 2]], DU = [[0.085, 0.30, 0.07, 0], [0.055, 0.43, -0.19, 2], [0.035, 0.60, 0.36, 4.1]];
const omega = (kx, kz) => Math.sign(kx) * Math.sqrt(9.81 * Math.hypot(kx, kz)), summe = (L, X, z, t) => L.reduce((s, [a, kx, kz, p]) => s + a * Math.sin(X * kx + z * kz + p - omega(kx, kz) * t), 0);
// Dünung, die gerade unter dem Paddler durchläuft (duenung.js): bis zu zwei Linien mit Platz über Grund, Höhe, fester Zahl und halber Breite. Nur im Wasser, beim Fahren kennt das Brett sie nicht
export const SCHWELL = [[0, 0, 0, 0], [0, 0, 0, 0]];
export const schwell = (X, z, t) => SCHWELL.reduce((s, [x, h, a, b]) => { if (!h) return s; a *= 6.2832; const e = 1 / Math.cosh(Math.max(-9, Math.min(9, ((X - x - 8 * Math.sin(z / 137 + a) - 3 * Math.sin(z / 53 - a * 2)) / b) * 0.88))); return s + h * e * e * (0.84 + 0.2 * Math.sin(z / 118 + a + t * 0.1) + 0.12 * Math.sin(z / 43 - a * 3 - t * 0.21)); }, 0);
const SCHWELL_GLSL = `uniform highp vec4 uDu[2];
float schwell(vec2 m){ float s = 0.; for (int i = 0; i < 2; i++) { vec4 d = uDu[i]; if (d.y <= 0.) continue; float a = d.z * 6.2832, e = 1. / cosh(clamp((m.x - d.x - 8. * sin(m.y / 137. + a) - 3. * sin(m.y / 53. - a * 2.)) / d.w * .88, -9., 9.)); s += d.y * e * e * (.84 + .20 * sin(m.y / 118. + a + uT * .10) + .12 * sin(m.y / 43. - a * 3. - uT * .21)); } return s; }`;
// basis: bei Flaute wird auch CH glatt. Die Windsee kommt aus wind.js dazu
export const chop = (X, z, t, see = 0, basis = 1) => basis * summe(CH, X, z, t) + (see ? see * (summe(DU, X, z, t) + schwell(X, z, t)) : 0);
const NAH = 97, NAH_R = 22, NAH_WIND = 24;               // feines Netz rund ums Brett: Punkte je Seite, halbe Breite in m, und so viel mehr, wenn der Wind das Meer aufwühlt
const f = (x) => (Number.isInteger(x) ? x + '.' : String(x));
const G = ([, kx, kz, p]) => `m.x*(${f(kx)})+m.y*(${f(kz)})+${f(p)}-uT*(${f(+omega(kx, kz).toFixed(5))})`, hoehe = (L) => L.map((c) => `${f(c[0])}*sin(${G(c)})`).join('+'), steil = (L) => L.map((c) => `vec2(${f(+(c[0] * c[1]).toFixed(6))},${f(+(c[0] * c[2]).toFixed(6))})*cos(${G(c)})`).join('+');
const DUNKEL = '.045,.175,.20';      // Farbe der fernen Dünungslinien
const CHOP_GLSL = `${SCHWELL_GLSL}
float chop(vec2 m){ return uWb.w * (${hoehe(CH)}) + (uSee > 0. ? uSee * (${hoehe(DU)} + schwell(m)) : 0.); }`;
const STEIL_GLSL = `vec2 neigung(vec2 m){ return uWb.w * (${steil(CH)})+${steil(DU)}; }`;
// Auf der Wand klebt das Muster am Wasser, das hinaufströmt. Dadurch ist es hinter der Welle um 4 bis 30 m versetzt, je nach Stelle verschieden. Beim Paddeln
// gilt dort das feste Muster von vor der Welle (0 = Wand, 1 = fest). Dazwischen wird überblendet und nie geschoben, sonst verschmiert das Wasser zu Strudeln
export const ruecken = (x, ny, see) => see * (1 - smooth(-3.5, -0.5, x)) * smooth(0.1, 0.5, ny);
const RUECKEN_GLSL = `float ruecken(float x, float ny){ return uSee * (1. - smoothstep(-3.5, -.5, x)) * smoothstep(.1, .5, ny); }`;
// Wie viel vom Seegang als Form im Netz steckt: nah am Brett (feines Netz) und nah an der Welle alles, sonst nichts, dafür sind die Punkte zu weit auseinander. Den Rest zeigt die Beleuchtung
const FORM_GLSL = `float form(float x, float z){ float r = length(vec2(x, z) - uBoard.xz); return mix(1., max(uNah > 0. ? 1. - smoothstep(.55, .86, r / uNah) : 0., 1. - smoothstep(10., 22., abs(x))), uSee); }`;

// Dasselbe für die Windsee. Ihre Wellen sind höher, darum endet ihre Form dort, wo die Punkte zu weit auseinander liegen. Dämpfung wie windform in wind.js
const WINDFORM_GLSL = `float windform(vec4 a, vec4 b, float z, float s){
  float r = length(vec2(a.x + uVor, z) - uBoard.xz), w = max(uNah > 0. ? 1. - smoothstep(.55, .86, r / uNah) : 0., (1. - smoothstep(13., 24., abs(a.x) / uMass.y)) * (1. - smoothstep(60., 130., abs(z - cameraPosition.z) / uMass.y)));
  float xn = a.x / uMass.x; s /= uMass.y;
  w *= mix(1., .5, smoothstep(.2, 1.4, a.y / uMass.x)) * smoothstep(.15, 1.2, b.z) * (1. - .85 * smoothstep(-2., 1., s) * (1. - smoothstep(26., 44., s)) * smoothstep(-7., -3., xn) * (1. - smoothstep(12., 18., xn)));
  #ifdef NACHBAR
  w *= smoothstep(.1, .9, a.y);
  #endif
  return w * uWb.x; }`;

// Das 3D-Weißwasser liegt nur am eigenen Gipfel. An den anderen auf demselben Kamm bleibt die einfache Walze stehen (uZone: Anfang und Ende in z)
const ZONE_GLSL = `#ifdef GIPFEL
uniform highp vec2 uZone;
#define WEISS(z) (uWeiss * smoothstep(uZone.x - 8., uZone.x, z) * smoothstep(uZone.y + 8., uZone.y, z))
#else
#define WEISS(z) uWeiss
#endif
`;
export const WAVE_GLSL = /* glsl */`
#define SECN ${SEC_N}.
#ifdef GIPFEL
#define SECZ ${GIPFEL_Z}.
#else
#define SECZ ${SEC_Z}.
#endif
uniform highp sampler2D tA; uniform highp sampler2D tB; uniform highp sampler2D tS; uniform highp vec4 uTab;
uniform highp float uOz, uProg, uXt, uVor, uEnde, uAnfang; uniform float uSeite, uT, uWeiss, uSee, uNah; uniform vec3 uBoard;      // uVor: um so viel liegt diese Welle neben der Bezugswelle
#ifndef MASSDA
#define MASSDA
uniform highp vec4 uMass;      // Maßstab der Welle: Längen, Zeiten, Breite des Kanals, Dichte des Dunstes
#endif
uniform vec3 uCrest;           // Spalten der Tabelle: Kamm, Spitze der Lippe, Rücken
${LIPPE_GLSL}
${WIND_GLSL}
${CHOP_GLSL}
${FORM_GLSL}
${WINDFORM_GLSL}
${RUECKEN_GLSL}
${ZONE_GLSL}float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
// Sektion an der Stelle z: s, die beiden Wellentypen und ihr Mischverhältnis
#ifdef GIPFEL
// Beachbreak (gipfel.js): In jedem Punkt stehen S, beide Typen mit der Rinne, die Größe und die Mischung. Die Größe steht danach in gQ, gezeichnet wird gQ · Tabelle(s / wurzel gQ)
float gQ = 1.;
${DEHNE_GLSL}
void sec(float z, out float s, out ivec2 ty, out float m){
  float g = clamp((SECZ - z) / .5, 0., SECN - 2.); int i = int(g); float t = g - float(i);
  vec4 p = texelFetch(tS, ivec2(i,0), 0), q = texelFetch(tS, ivec2(i+1,0), 0); int a = int(p.y), b = int(q.y);
  s = mix(p.x, q.x, t) + uProg; gQ = mix(p.z, q.z, t) * zerfall(s); s = min(s, mix(60., ${KANAL}., mix(fract(p.y), fract(q.y), t) * 2.)); ty = ivec2(a & 7, a >> 3); m = a == b ? mix(p.w, q.w, t) : p.w;
}
#else
void sec(float z, out float s, out ivec2 ty, out float m){
  float g = clamp((SECZ - z) / .5, 0., SECN - 2.); int i = int(g); float t = g - float(i);
  vec4 p = texelFetch(tS, ivec2(i,0), 0), q = texelFetch(tS, ivec2(i+1,0), 0);
  s = mix(p.x, q.x, t) + uProg; if (z > uAnfang) s = min(s, mix(60., ${KANAL}., smoothstep(0., uMass.z, z - uAnfang)) * uMass.y - max(0., z - uAnfang - .6 * uMass.z) * .9 / uMass.y); else if (z < uEnde) s = min(s, mix(60., ${KANAL}., smoothstep(0., uMass.z, uEnde - z)) * uMass.y); ty = ivec2(p.yz + .5); m = p.y == q.y && p.z == q.z ? mix(p.w, q.w, t) : p.w;
}
#endif
void tab(int i, float s, int ty, out vec4 a, out vec4 b){
  float g = clamp((s - uTab.z) / uTab.w, 0., uTab.y - 1.001); int j = int(g); float t = g - float(j); j += ty * int(uTab.y);
  a = mix(texelFetch(tA, ivec2(i,j), 0), texelFetch(tA, ivec2(i,j+1), 0), t);
  b = mix(texelFetch(tB, ivec2(i,j), 0), texelFetch(tB, ivec2(i,j+1), 0), t);
}
void reihe(int i, float s, ivec2 ty, float m, out vec4 a, out vec4 b){
  tab(i, s, m > .999 ? ty.y : ty.x, a, b);
  if (m > .001 && m < .999){ vec4 a2, b2; tab(i, s, ty.y, a2, b2); a = mix(a, a2, m); b = mix(b, b2, m); }
}
void zwischen(float u, float s, ivec2 ty, float m, out vec4 a, out vec4 b){ int i = int(u); vec4 a2, b2; reihe(i, s, ty, m, a, b); reihe(i + 1, s, ty, m, a2, b2); a = mix(a, a2, u - float(i)); b = mix(b, b2, u - float(i)); }
float gRand = 0.;              // Höhe des Schaumwulstes am Einschlag, siehe lippe.js
void punkt(int i, float z, out vec4 a, out vec4 b, out float s){
  ivec2 ty; float m; sec(z, s, ty, m);
  #ifdef GIPFEL
  float s0 = s, gq = gQ; s /= sqrt(gq);
  #endif
  reihe(i, s, ty, m, a, b);${PUNKT_GLSL}
  #ifdef GIPFEL
  gRand *= gq; s = s0; float x = dehne(a.x, gq); a = vec4(x, a.y * gq, x + (a.z - a.x) * gq, a.w); b.z *= gq;
  #endif
}
// Übernimmt die nächste Welle, liegt der Rücken der letzten noch bis zu 12 cm hoch über dem Paddler (wechsel in lineup.js), dazu kommt der Seegang: Er deckte Brett und Augen zu. Um ihn herum sinkt er darum weich unter das Wasser
#if defined(NACHBAR) && !defined(GROSS)
float senke(float x, float z){ return .42 * uSee * (1. - smoothstep(8., 32., distance(vec2(x + uVor, z), uBoard.xz))); }
#else
#define senke(x, z) 0.
#endif
// Aus dem Punkt der Tabelle wird die Wasseroberfläche: Seegang und Brodeln dazu
vec3 heben(vec4 a, vec4 b, float z, float s){
  vec3 p = vec3(a.xy, z); vec2 n = normalize(b.xy + 1e-5); float w = ruecken(a.x, b.y), d = 0.;
  if (w < 1.) d = chop(vec2(a.z + uVor + uXt, uSeite * (z + uOz))) * (1. - w);      // uSeite: Muster stehen über Grund, auch auf der Rechten. Die Windsee klappt schon in wind.js
  if (w > 0.) d += chop(vec2(a.x + uVor + uXt, uSeite * (z + uOz))) * w;
  d *= form(a.x + uVor, z);
  float ws = uWb.x > 0. ? windform(a, b, z, s) : 0.;
  if (ws > 0.) d += ws * ((w < 1. ? windhoehe(vec2(a.z + uVor + uXt, z + uOz)) * (1. - w) : 0.) + (w > 0. ? windhoehe(vec2(a.x + uVor + uXt, z + uOz)) * w : 0.));
  float sn = s / uMass.y, xn = a.x / uMass.x, tief = WEISS(z) * b.w * smoothstep(-.5, 2., sn) * (1. - smoothstep(26., 44., sn)) * smoothstep(-5., -1., xn); p.y *= 1. - mix(.74, .97, smoothstep(.5, 2.5, xn)) * tief;      // liegt das 3D-Weißwasser darüber, macht die alte Walze Platz, vorn ganz: dort ist die Simulation flacher
  if (b.w > .02){
    vec3 q = vec3(a.x * .9, a.y * .9 + uT * 1.9 * uMass.y, uSeite * (z + uOz) * .75) / uMass.x; float r = distance(vec2(a.x + uVor, z), uBoard.xz);
    d += b.w * uMass.x * ((noise3(q) - .35) * .95 + (noise3(q * 2.7 + 5.) - .5) * .42 + (uMass.x > 1. ? (noise3(q * 7.1 + 2.) - .5) * .20 : 0.)) * (1. - .8 * tief) * (1. - uSee * max(1. - smoothstep(1., 3.5, r), smoothstep(8., 18., -a.x)));      // direkt am Brett ruhig: die Physik kennt das Brodeln nicht, es schwappte sonst darüber. Hinter der Welle beruhigt es sich
  }
  p.xy += n * d; p.y += gRand - senke(p.x, z); p.x += uVor; return p;
}
vec3 surf(int i, float z, out vec4 a, out vec4 b, out float s){ punkt(i, z, a, b, s); return heben(a, b, z, s); }`;

// Wo Wasser zu sehen ist, steht danach eine 1 im Schablonenbild. Damit zeichnet figur.js Brett und Beine, die darunter liegen, durchscheinend nach
const MARKE = { stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp };
// Farben des Wassers. Ohne Angabe die tropischen von immer. flasche: Uluwatu, die Wand flaschengrün im Gegenlicht, die dünne Lippe hell und milchig grün [abgelesen aus Videos, 3-m-Tag und 15.10.2025]
const FARBEN = {
  gross: 'SCHLUCKT = vec3(.95,.27,.46), GLUT = vec3(.40,.78,.52), TIEF = vec3(.003,.021,.027), HELL = vec3(.010,.056,.062), WAND = vec3(.016,.060,.050), BLASEN = vec3(.17,.31,.28)',      // Atlantik im Winter: dunkler und grüner, der aufgewirbelte Sand macht das Wasser über der Bank trüb [geschätzt nach Fotos]
  klar: 'SCHLUCKT = vec3(.92,.20,.27), GLUT = vec3(.50,1.0,.82), TIEF = vec3(.003,.030,.040), HELL = vec3(.010,.092,.105), WAND = vec3(.010,.105,.100), BLASEN = vec3(.12,.36,.35)',
  flasche: 'SCHLUCKT = vec3(.98,.24,.42), GLUT = vec3(.42,.92,.62), TIEF = vec3(.003,.027,.032), HELL = vec3(.011,.070,.072), WAND = vec3(.010,.078,.058), BLASEN = vec3(.15,.36,.32)',
};
// weitab: das Wasser reicht bis zum Horizont statt 290 m aufs Meer hinaus. Braucht, wer Dünung zeigt (duenung.js), in Nazaré ist es immer so
export function createWater(profile, shared, step = 2, gipfel = false, farbe = 'klar', weitab = false) {
  const { nu, ns, nt, sMin, ds, B } = profile; let A = profile.A, L = profile.L;
  const mk = (d, w = nu, h = ns * nt) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
  const us = []; for (let i = 0; i < nu; i += step) us.push(i); if (us.at(-1) !== nu - 1) us.push(nu - 1);
  const fwd = [], back = [];
  const [weit, hinten] = profile.gross > 1 ? [2600, 1500] : gipfel ? [900, 900] : [900, 220];                 // von einer 20 m hohen Welle sieht man weiter
  for (let z = 0, d = 0.13; z < weit; z += d, d *= 1.0235) fwd.push(-z);
  for (let z = 0.13, d = 0.13; z < hinten; z += d, d *= 1.0235) back.push(z);
  const riese = profile.gross > 1 ? { GROSS: 1 } : gipfel ? { GIPFEL: 1 } : {}; if (riese.GROSS || weitab) riese.WEITAB = 1; if (riese.WEITAB) { for (let z = weit * 1.3; z < 5e4; z *= 1.6) fwd.push(-z); for (let z = hinten * 1.3; z < 5e4; z *= 1.6) back.push(z); }      // von der Klippe sieht man bis zum Horizont, 30 km
  const zs = [...fwd.reverse(), ...back], pos = new Float32Array(us.length * zs.length * 3), idx = [];
  zs.forEach((z, j) => us.forEach((u, i) => { const o = (j * us.length + i) * 3; pos[o] = u; pos[o + 2] = z; }));
  // Vorn beginnend zeichnen: verdecktes Wasser wird dann gar nicht erst gefärbt. Spart ein Drittel der Zeit, am Bild ändert es nichts
  const v0 = fwd.length, reihen = [...fwd.map((_, k) => v0 - 1 - k), ...back.slice(1).map((_, k) => v0 + k)];
  for (const j of reihen) for (let i = 0; i < us.length - 1; i++) { const a = j * us.length + i, b = a + us.length; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);

  const uniforms = {
    ...shared, tA: { value: mk(A) }, tB: { value: mk(B) }, uTab: { value: new THREE.Vector4(nu, ns, sMin, ds) },
    uGridZ: { value: 0 }, uVor: { value: 0 }, uRand: { value: 0 }, uRest: { value: 0 }, uLoch: { value: new THREE.Vector3() }, tS: { value: null }, uCrest: { value: new THREE.Vector3(profile.uCrest, profile.uTip, profile.uBack) }, ...(gipfel ? { uZone: { value: new THREE.Vector2(-1e4, 1e4) } } : {}),
  };
  // Beachbreak: Hinter der Wasserlinie steht kein Wasser mehr über dem Sand, die Welle läuft dort aus. Nur Aussehen, so nah kommt keiner heran
  const am = shared.tUfer ? 'vP.y = p.y -= max(p.y, 0.) * smoothstep(-2., 4., ufer(p)); ' : '';
  const mat = new THREE.ShaderMaterial({ ...MARKE,
    uniforms, side: THREE.DoubleSide, defines: { ...riese },
    vertexShader: /* glsl */`
      uniform float uGridZ; varying float vK;
      varying vec3 vP, vN, vTu; varying vec4 vA; varying highp vec3 vM; varying float vH, vF, vW, vWs; varying highp float vU;      // vM: Muster auf der Wand (x), festes Muster (z), Platz am Riff (y). vW mischt
      ${WAVE_GLSL}${am ? ' ' + UFER : ''}
      #ifdef FLECK
      // Feines Netz rund ums Brett: Spalten liegen zwischen den Punkten der Tabelle
      uniform highp float uSp[${NAH}];
      vec3 fein(float u, float z, out vec4 a, out vec4 b, out float s){ vec4 a2, b2; int i = int(u); float t = fract(u); punkt(i, z, a, b, s); float r = gRand; punkt(i + 1, z, a2, b2, s); gRand = mix(r, gRand, t); a = mix(a, a2, t); b = mix(b, b2, t); return heben(a, b, z, s); }
      void main(){
        int k = int(position.x + .5); float u = uSp[k], z = uBoard.z + position.z * uNah, e = .16; vec4 a, b, t1, t2; float s, s2;
        vec3 p = fein(u, z, a, b, s), u0 = fein(uSp[min(k + 1, ${NAH - 1})], z, t1, t2, s2), u1 = fein(uSp[max(k - 1, 0)], z, t1, t2, s2), z0 = fein(u, z - e, t1, t2, s2), z1 = fein(u, z + e, t1, t2, s2);      // die Spalten laufen zum Strand, u läuft zum Meer: u1 ist die Spalte davor
        vTu = normalize(u1 - u0); vN = normalize(cross(u1 - u0, z1 - z0)); vP = p; vA = vec4(a.w, b.z, b.w, s); vM = vec3(a.z + uXt, uSeite * (z + uOz), a.x + uXt); vW = ruecken(a.x, b.y); vH = a.y; vF = form(a.x, z); vWs = windform(a, b, z, s); vK = 0.; vU = u;
        ${am}gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }
      #else
      void main(){
        int i = int(position.x + .5), n = int(uTab.x);
        float z = position.z + uGridZ, e = .14 + abs(position.z) * .012;
        vec4 a, b, t1, t2; float s, s2;
        vec3 p = surf(i, z, a, b, s);
        vec3 u0 = surf(max(i-1,0), z, t1, t2, s2), u1 = surf(min(i+1,n-1), z, t1, t2, s2);
        vec3 z0 = surf(i, z-e, t1, t2, s2), z1 = surf(i, z+e, t1, t2, s2);
        vTu = normalize(u1 - u0); vN = normalize(cross(u1 - u0, z1 - z0));
        vP = p; vA = vec4(a.w, b.z, b.w, s); vM = vec3(a.z + uVor + uXt, uSeite * (z + uOz), a.x + uVor + uXt); vW = ruecken(a.x, b.y); vH = a.y - senke(a.x, z); vF = form(a.x + uVor, z); vWs = windform(a, b, z, s); vU = position.x;
        vK = smoothstep(uCrest.x - 34., uCrest.x + 4., position.x) * (1. - smoothstep(uCrest.z, uCrest.z + 26., position.x));      // nur die Kante
        #ifdef WEITAB
        if (i == n - 1) { p.x -= 40000.; vP.x -= 40000.; vM.xz -= 40000.; }                     // die letzte Spalte liegt hinter dem Horizont
        #endif
        ${am}gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        #ifdef WEITAB
        gl_Position.z = min(gl_Position.z, gl_Position.w * (.9996 + .00039 * clamp((log2(max(gl_Position.w, 64.)) - 6.) / 9., 0., 1.)));      // gestaffelt wie die Berge in land.js
        #endif
      }
      #endif`,
    fragmentShader: /* glsl */`
      varying vec3 vP, vN, vTu; varying vec4 vA; varying highp vec3 vM; varying float vH, vK, vF, vW, vWs; varying highp float vU; uniform highp vec3 uLoch;
      uniform sampler2D tRip; uniform vec3 uBoard; uniform vec3 uBoardH; uniform float uSpray, uSee, uNah; uniform highp vec4 uMass;
      ${SKY_GLSL}
      uniform float uWeiss, uRand, uRest;
      ${ZONE_GLSL} uniform vec4 uHand[8];                                 // Wo eine Hand durchs Wasser ging: x, z, Alter in s, Stärke
      uniform float uUnter;${shared.tFlach ? ' uniform sampler2D tFlach; uniform highp mat4 uFlachM; uniform vec3 uFlach;' : ''}
      #ifdef GIPFEL
      #define TRUEB uUnter      // von vorn schaut man auch über Wasser unter die Lippe der anderen Gipfel
      #else
      #define TRUEB 1.
      #endif
      vec2 rip(vec2 m){ return texture2D(tRip, m).rg * 2. - 1.; }
      ${WIND_GLSL}
      ${STEIL_GLSL}
      void main(){
        #ifdef NACHBAR
        if (vH < uRand) discard;                                                               // Nachbarwelle: nur, was aus dem flachen Wasser ragt
        #endif
        #ifdef LOCH
        if (vU > uLoch.x && vU < uLoch.y && abs(vP.z - uBoard.z) < uLoch.z) discard;            // hier liegt das feine Netz. Gleiche Spalten u und Reihen z, ein Kreis in x und z ließe hinter der Welle Lücken
        #endif
        vec3 V = vP - cameraPosition; float dist = length(V); V /= dist;
        vec3 N = normalize(vN), Tu = normalize(vTu), Tz = normalize(cross(Tu, N)), klapp = vec3(1., 1., uSeite); if (Tz.z * uSeite < 0.) Tz = -Tz;      // Muster und Tz zählen z über Grund, auf der Rechten ist das andersherum als im Netz
        if (dot(N, V) > 0. && !gl_FrontFacing) N = -N;
        float s = vA.w / uMass.y, hoch = vH / uMass.x, face = smoothstep(.15, 1.1, hoch) * smoothstep(-40., -8., s);      // s und Höhe im Maß der Übungswelle

        // Kleine Wellen, auf der Wand in Strömungsrichtung gestreckt
        // Am Kamm wechselt das Muster (siehe ruecken). Genau dort ist es ganz ausgeblendet, das Wasser zieht glatt über die Kante
        vec2 m = vW < .5 ? vM.xy : vM.zy; float da = smoothstep(.0, .5, abs(1. - 2. * vW));
        // Die Riffel laufen mit dem Wind (mw: x = Windrichtung). Je stärker er weht, desto rauer das Wasser, und Böen wandern als dunkle Flecken darüber
        vec2 wd = uWa.zw * klapp.xz, mw = vec2(dot(m, wd), dot(m, vec2(-wd.y, wd.x))), kurz = vec2(0.); float stark = uWb.z, quer = 1. - .55 * stark, see = max(uSee, .8 * stark), riff = uWb.y;
        float boe = stark > 0. ? texture2D(tFoam, (m - uWeg * klapp.xz) / 160.).b - .48 : 0.; riff *= clamp(1. + stark * boe * 4.5, .4, 1.9);
        vec2 g = (rip(mw / 7.1 - uT * vec2(.085,.030)) * .55 + rip(mw.yx / 2.63 + uT * vec2(.11,-.20)) * .42 * quer + rip(mw / 31. + .2 - uT * vec2(.03,-.012)) * .5) * riff;
        vec3 kabbel = vec3(0.), ws = vec3(0.); float wirbel = 0.;
        if (uSee > 0. && distance(vP, uBoard) < 3.5) for (int i = 0; i < 8; i++) { vec4 h = uHand[i]; if (h.w <= 0.) continue; vec2 d = vP.xz - h.xy; float r = length(d) + 1e-4, a = h.z, k = h.w * exp(-a * 1.3), R = .075 + .24 * (1. - exp(-a * 1.7)), q = (r - .70 * a - .05) / (.09 + .10 * a);
          wirbel = max(wirbel, k * 1.05 * smoothstep(R, R * .30, r)); kabbel.xz -= d / r * sin(q * 4.2) * exp(-q * q) * k * .42; }
        if (see > 0.){                                                                          // ganz nah am Wasser braucht es feinere Riffel, und was das Netz nicht als Form zeigt, zeigt das Licht
          float nahe = see * (1. - face * (1. - .6 * stark));
          g = g * (1. + .5 * nahe) + (rip(mw / 1.43 - uT * vec2(.27,.13)) * .62 * exp(-dist * .035) + rip(mw.yx / .57 + uT * vec2(.31,-.42)) * .55 * quer * exp(-dist * .10) + rip(mw / .21 - uT * vec2(.55,.8)) * .50 * exp(-dist * .28)) * nahe * riff;
          vec2 q = neigung(m) * (1. - vF) * uSee * (1. - face) * 1.6 / (1. + dist * .012); kabbel -= vec3(q.x, 0., q.y) * klapp;
        }
        g = wd * g.x + vec2(-wd.y, wd.x) * g.y; g.y = -g.y;                                       // zurück ins Wasser gedreht: Tu zeigt aufs Meer, Tz zur Seite
        g += rip(m * vec2(.10,.62) + .37) * .50 * face;
        // Windsee: was das Netz nicht als Form zeigt, zeigt das Licht
        if (uWa.x > 0.){
          ws = windneigung(m * klapp.xz, kurz) * klapp; kurz *= klapp.xz; vec2 q = (ws.yz * (1. - vWs) / (1. + dist * .004) + kurz / (1. + dist * .02)) * mix(1., .5, face) * da; kabbel += Tu * q.x - Tz * q.y;
        }
        g *= da * mix(.17, .11, face) * (1. / (1. + dist * .006));
        vec3 n = normalize(N + Tu * g.x + Tz * g.y + kabbel);
        // Flach übers Wasser geschaut sieht man nur Riffel, die einem zugewandt sind, die anderen verdecken sich. Ohne das bricht die Spiegelung hart ab
        if (see > 0.){ float c = dot(n, -V), w = .5 * (c + .10 + sqrt((c - .10) * (c - .10) + .004)); n = normalize(n - V * (w - c) * see * (1. - face)); }

        // Schaum. Im Wasser schwappt er mit der Dünung hin und her und verändert sich langsam
        m += uSee * (.22 * vec2(sin(m.x * .30 + m.y * .07 - uT * 1.74), sin(m.y * .41 - m.x * .2 + uT * 1.9)) + .05 * vec2(sin(m.y * 2.1 + uT * 1.3), sin(m.x * 2.4 - uT * 1.6)));
        float big = mix(.48, texture2D(tFoam, m / 47.).b, da), mid = mix(.49, texture2D(tFoam, m / 11.3 + .4).a, da);      // die festen Zahlen sind die Mittelwerte der Textur
        float fine = texture2D(tFoam, m / 19.7 + .7 + uT * vec2(.0016,-.0011)).b;
        float patches = (smoothstep(.50, .72, big * .55 + fine * .45) * .40 + smoothstep(.58, .74, fine) * .12) * da;
        float streak = smoothstep(.50, .78, texture2D(tFoam, m * vec2(.022,.17) + .13).b * .65 + texture2D(tFoam, m * vec2(.05,.47)).b * .35) * face * .46 * da;
        float weiss = vA.x * (1. - .46 * WEISS(vP.z) * smoothstep(-2.5, .5, s) * smoothstep(1., .35, hoch) * smoothstep(0., 1.2, vP.x));      // vor dem 3D-Weißwasser nur noch Schaumspitze statt glatter Decke
        #if defined(NACHBAR) && !defined(GROSS)
        weiss *= smoothstep(uRand, uRand + .24, vH);                                             // ihr Schaumteppich endet, wo sie flach wird. Dort soll er zerreißen und nicht wie abgeschnitten aussehen
        #endif
        weiss = max(weiss, uRest * exp(-dist * .03));                                              // Schaumteppich der Welle, die gerade durch ist
        float cov = max(weiss, max(patches * (1. - face * .45), streak));
        if (uWa.x > 0. && uWa.y < 8.){
          // Schaumkronen: Wo ein Kamm zu hoch wird, bricht er. Der Schaum bleibt hinter ihm liegen und zerfällt
          float kp = length(uWi[1].yz), kamm = ws.x / uWa.x, hang = dot(ws.yz, wd) / (kp * uWa.x), k = kamm + .45 * clamp(hang, -1.2, 1.) + (mid - .5) * 2.6 + (fine - .5) * 2.2;
          float krone = smoothstep(uWa.y + .55, uWa.y + 1.45, k), rest = smoothstep(uWa.y - .2, uWa.y + 1.7, kamm * .5 + 1.1 * clamp(hang, 0., 1.6) + (big - .48) * 6. + (fine - .5) * 3.);
          cov = max(cov, max(krone * mix(.52, .88, smoothstep(.2, -.5, hang)), rest * .42) * da * mix(1., .35, face));
          // Ab Windstärke 6 zieht der Wind den Schaum zu langen Streifen aus
          vec2 mz = mw + vec2(0., (big - .48) * 9. + (mid - .5) * 1.5); float zeile = texture2D(tFoam, mz * vec2(.011,.083) + .47).b * .55 + texture2D(tFoam, mz * vec2(.041,.29) + .2).a * .45; cov = max(cov, smoothstep(.55, .74, zeile) * .44 * smoothstep(1.85, 1.6, uWa.y) * (1. - face) * da);
        }
        #ifdef GROSS
        float strip = texture2D(tFoam, m * vec2(.011,.13) + .31).b * .5 + texture2D(tFoam, m * vec2(.029,.41)).a * .3 + texture2D(tFoam, m * vec2(.09,1.1)).a * .2;      // sonst sieht man von der Klippe ein Gitter
        #else
        float strip = texture2D(tFoam, m * vec2(.045,.62) + .31).b * .6 + texture2D(tFoam, m * vec2(.11,1.7)).a * .4;
        #endif
        cov = max(cov, smoothstep(-13., -2., s) * vK * smoothstep(.40, .66, mix(.48, strip, da)) * .62);          // Schaumstreifen auf Kante und Lippe
        // Kielwasser direkt am Board
        vec3 rb = vP - uBoard; vec3 rh = normalize(cross(uBoardH, N)); float lb = dot(rb, uBoardH), wb = abs(dot(rb, rh));
        float near = smoothstep(.75, .1, abs(dot(rb, N))) * smoothstep(1.0, .55, lb) * smoothstep(-3.2, -.4, lb);
        cov = max(cov, near * smoothstep(.20, .03, abs(wb - .22 - .16 * (.8 - lb) )) * (.45 + .6 * uSpray));
        cov = max(cov, wirbel);
        float lace = texture2D(tFoam, m / 3.7).r * .72 + texture2D(tFoam, m / 1.31 + .5).r * .42;
        lace += uSee * ((texture2D(tFoam, m / .43 + .2).r - .5) * .34 * exp(-dist * .22) + (texture2D(tFoam, m.yx / .17).r - .5) * .22 * exp(-dist * .6));      // feine Ränder, wenn das Auge knapp über dem Wasser ist
        lace = mix(.71, lace, da);
        float bub = texture2D(tFoam, m / 1.7 + vP.y * .13).g * .6 + texture2D(tFoam, m / .61).g * .4; bub = mix(.59, bub, da);
        float foam = smoothstep(1.0 - cov, 1.28 - cov * .9, lace + cov * .34);
        foam = mix(foam, 1., smoothstep(.72, .98, weiss));

        // Wasser: Spiegelung + durchscheinendes Licht
        float nv = max(dot(n, -V), 0.), F = .02 + .98 * pow(1. - nv, 5.);
        F = min(F, .86);
        vec3 R = reflect(V, n); float under = smoothstep(.12, -.10, R.y); R.y = abs(R.y) + .015; R = normalize(R);
        vec3 refl = cloudsLite(R, skyBase(R)); refl = mix(refl, vec3(.15,.21,.21), .5 * smoothstep(.11, .0, R.y) * smoothstep(.0, .35, R.x)); refl = mix(refl, vec3(.02,.11,.13), under * .85);
        vec3 rd = refract(V, n, .752);
        float ph = pow(max(dot(rd, normalize(uSun * vec3(1.,.55,1.))), 0.), 3.);
        float th = vA.y;
        const vec3 ${FARBEN[riese.GROSS ? 'gross' : farbe]};
        vec3 tr = exp(-SCHLUCKT * th * .78);
        vec3 glow = SUNCOL * tr * (.16 + 1.25 * ph) * GLUT;
        float up = clamp(N.y * .5 + .5, 0., 1.);
        vec3 body = mix(TIEF, HELL, up * .75 + .25 * big);
        float str = mix(.49, texture2D(tFoam, m * vec2(.035,.33) + .6).a, da);                              // Schlieren im hochgezogenen Wasser
        body += WAND * face * (.25 + .5 * mid + .75 * str) * mix(.45, 1.25, smoothstep(.2, 2.9, hoch)) + glow * .62;
        ${shared.tFlach ? `{ vec3 q = (uFlachM * vec4(vP, 1.)).xyz; vec2 f = texture2D(tFlach, (vec2(q.x, -q.z) - uFlach.xy) / uFlach.z).rg; body = mix(body, mix(vec3(.014,.066,.056), vec3(.034,.215,.180), smoothstep(.2, .8, f.g)) * (.55 + .45 * up), f.r * (1. - .8 * face) * .9); }` : ''}      // über der Riffplatte türkis, dunkle Flecken sind Riff [geschätzt nach Video und Fotos]
        body = mix(body, BLASEN, clamp(cov * .55, 0., .5) * (1. - vA.x));             // Luftblasen unter der Oberfläche
        vec3 col = mix(body, refl, F);
        vec3 H = normalize(uSun - V); float nh = max(dot(n, H), 0.);
        float gl = pow(nh, 380.) * 9. + pow(nh, 60.) * .16;
        col += SUNCOL * gl * (.25 + .75 * F) * smoothstep(-.05, .1, dot(N, uSun) + .12);

        // Schaum beleuchten
        vec3 fn = normalize(N + Tu * (bub - .5) * .9 + Tz * (mid - .5) * .9);
        float dif = clamp(dot(fn, uSun) * .62 + .38, 0., 1.), ao = mix(.52, 1.05, bub) * mix(1., .70 + .5 * mid, vA.z);
        float thin = exp(-th * 1.1);                                                       // Licht von hinten durch die dünne Lippe
        vec3 fc = (vec3(.40,.50,.60) * (.72 + .28 * fn.y) + SUNCOL * 1.02 * max(dif, .55 * thin)) * ao * .84;
        fc = mix(fc, fc * vec3(.74,1.0,.97), (1. - vA.z) * smoothstep(.2, -.4, N.y));
        #ifdef GROSS
        // Aus der Ferne wäre das Weißwasser eine glatte weiße Decke: große Ballen und Schatten dazwischen, so groß wie an einer 15-m-Walze
        float ball = texture2D(tFoam, m / 71. + .2).b * .42 + texture2D(tFoam, m / 27. + vec2(.0, uT * .010)).b * .34 + texture2D(tFoam, m / 11. - uT * .013).b * .24;
        fc *= mix(vec3(1.), mix(vec3(.44,.52,.58), vec3(1.10), smoothstep(.36, .60, ball)), smoothstep(.45, .95, weiss) * smoothstep(8., 60., dist));
        #endif
        col = mix(col, fc, foam * .94);

        // Das Auge ist unter Wasser: Steil nach oben sieht man durch die Oberfläche den Himmel, flacher als 49 Grad ist sie ein Spiegel für Wasser und Riff
        if (uUnter > 0. && !gl_FrontFacing) {
          vec3 nn = normalize(mix(N, n, .8)); if (dot(nn, V) > 0.) nn = -nn; vec3 T = refract(V, nn, 1.33), S = reflect(V, nn), von = mix(wassertiefe(S), uTief.rgb * vec3(1.1,.80,.70), .55 * smoothstep(0., .5, -S.y));
          if (dot(T, T) > 0.) { T.y = max(T.y, .02); T = normalize(T); vec3 himmel = cloudsLite(T, skyBase(T)) + SUNCOL * (pow(max(dot(T, uSun), 0.), 220.) * 6.); von = mix(himmel * vec3(.72,.95,1.), von, .02 + .98 * pow(1. - max(dot(T, -nn), 0.), 5.)); }
          von = mix(von, vec3(.40,.62,.68) * (.55 + .75 * bub) * (1. - .45 * cov), clamp(foam, 0., 1.) * .85); col = mix(col, von, uUnter);      // Schaum lässt von oben Licht durch
        }
        // Von unten gesehen verliert sich die Oberfläche nach ein paar Metern im trüben Wasser
        float innen = max(gl_FrontFacing ? 0. : uSee * TRUEB, uUnter); col = innen > 0. ? mix(col, wassertiefe(V), innen * (1. - exp(-dist * uTief.w))) : mix(col, haze(V), 1. - exp(-dist * uMass.w));
        #ifdef DUENUNG
        { float hin = -dot(N.xz, normalize(V.xz)), weit = smoothstep(24., 110., dist); col = mix(col, vec3(${DUNKEL}), clamp(hin * 1.5, 0., 1.) * weit * .8 * exp(-dist / 1300.) * (1. - foam)); }      // Linien in der Ferne: Die zugewandte Seite spiegelt kaum Himmel und steht dunkel davor [angepasst]
        #endif
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  // Drei Sektionstabellen: eine für Wellen, die im Kanal auslaufen, zwei für den Closeout am Ende und mitten in der Welle (wave.js). Jede Welle liest ihre eigene, die Formeln sind dieselben.
  // Feines Netz und 3D-Weißwasser gehören immer zur Bezugswelle und lesen denselben Verweis uniforms.tS
  const sek = [0, 1, 2].map(() => mk(new Float32Array(SEC_N * 4), SEC_N, 1)); uniforms.tS.value = sek[0];
  // Hat der Spot Wellen mit und ohne Tube, kommen dieselben drei noch einmal ohne
  if (profile.typen.some((T) => T.offen !== undefined)) for (let i = 0; i < 3; i++) sek.push(mk(new Float32Array(SEC_N * 4), SEC_N, 1));
  const mesh = new THREE.Mesh(g, mat);
  mesh.userData.sektionen = (wave, oz) => sek.forEach((t, i) => { const zu = i % 3; if (zu && !wave.bahnen?.[zu]) return; wave.fill(oz, t.image.data, zu, i > 2); t.needsUpdate = true; });
  mesh.userData.sek = sek; mesh.userData.von = (zu, offen) => sek[(+zu || 0) + (offen ? 3 : 0)]; mesh.userData.welle = (zu, offen) => { uniforms.tS.value = mesh.userData.von(zu, offen); };
  // Beachbreak: Jede Welle hat ihre eigene Tafel. So viele, wie zugleich zu sehen sind, die am längsten nicht gebrauchte wird überschrieben
  if (gipfel) { let uhr = 0; for (let i = 3; i < 7; i++) sek.push(mk(new Float32Array(SEC_N * 4), SEC_N, 1));
    mesh.userData.tafel = (wave, bahn, oz) => { let t = sek.find((x) => x.userData.bahn === bahn); if (!t) { t = sek.reduce((a, b) => ((b.userData.uhr ?? 0) < (a.userData.uhr ?? 0) ? b : a)); t.userData.oz = null; } const u = t.userData; u.uhr = ++uhr; if (u.oz !== oz || u.seite !== wave.seite) { Object.assign(u, { bahn, oz, seite: wave.seite }); wave.fill(oz, t.image.data, bahn); t.needsUpdate = true; } return t; };
    mesh.userData.welle = (wave, oz) => { uniforms.tS.value = mesh.userData.tafel(wave, wave.bahn, oz); uniforms.uZone.value.set(wave.ende - 10 - oz, wave.hinten + 10 - oz); }; }
  mesh.frustumCulled = false;
  mesh.userData.tris = idx.length / 3;
  // Solange man im Wasser liegt, bekommt das große Netz ein Loch und darin liegt ein feines, das mit dem Brett mitgeht
  const loch = new THREE.ShaderMaterial({ ...MARKE, uniforms, side: THREE.DoubleSide, defines: { ...riese, LOCH: 1 }, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader });
  const fp = new Float32Array(NAH * NAH * 3), fi = [], teil = (i) => { const x = (2 * i) / (NAH - 1) - 1; return Math.sinh(2.2 * x) / Math.sinh(2.2); };       // in der Mitte eng, außen weit
  for (let j = 0; j < NAH; j++) for (let i = 0; i < NAH; i++) { fp[(j * NAH + i) * 3] = i; fp[(j * NAH + i) * 3 + 2] = teil(j); }
  for (let j = 0; j < NAH - 1; j++) for (let i = 0; i < NAH - 1; i++) { const a = j * NAH + i, b = a + NAH; fi.push(a, b, a + 1, b, b + 1, a + 1); }      // andersherum als im großen Netz, weil die Spalten andersherum laufen
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)); fg.setIndex(fi);
  const uSp = { value: new Float32Array(NAH) }, fleck = new THREE.Mesh(fg, new THREE.ShaderMaterial({ ...MARKE, uniforms: { ...uniforms, uSp }, side: THREE.DoubleSide, defines: { ...riese, FLECK: 1 }, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader }));
  fleck.frustumCulled = false; fleck.visible = false; mesh.add(fleck);
  // x = Platz des Bretts vor der Welle, s und typ wie in der Tabelle. Direkt an der Welle ist das große Netz fein genug, dort schrumpft das kleine weg
  mesh.userData.see = (an, x, s, typ, hoch = 1) => {
    let R = an ? Math.min(NAH_R + NAH_WIND * (shared.uWa ? Math.min(1, shared.uWa.value[0] * shared.uWb.value[0] / 0.12) : 0), x > 0 ? x - 9 * L : -8 * L - x) : 0; if (R < 4) R = 0; shared.uNah.value = R; mesh.material = an ? loch : mat; fleck.visible = R > 0; if (!R) { uniforms.uLoch.value.set(0, 0, 0); return; }      // ohne feines Netz auch kein Loch, sonst schaut man beim Aufstehen durchs Wasser
    const j = Math.max(0, Math.min(ns - 1, Math.round((s - sMin) / ds))), o = (typ * ns + j) * nu, X = hoch === 1 ? (u) => A[(o + u) * 4] : (u) => dehne(A[(o + u) * 4], hoch), fall = X(0) > X(nu - 1), vorn = x > 0;       // vorn = Strandseite
    let u = fall === vorn ? 0 : nu - 1; const dir = u ? -1 : 1, aussen = (v) => (vorn ? X(v) : -X(v));                                                                  // vom Rand zur Welle hin suchen, dort läuft x gleichmäßig
    for (let k = 0; k < NAH; k++) { const i = vorn ? NAH - 1 - k : k, ziel = (x + teil(i) * R) * (vorn ? 1 : -1); while (u + dir > 0 && u + dir < nu - 1 && aussen(u + dir) > ziel) u += dir; const a = aussen(u), b = aussen(u + dir), t = a === b ? 0 : (a - ziel) / (a - b); uSp.value[i] = Math.max(0, Math.min(nu - 1.001, u + dir * Math.max(0, Math.min(1, t)))); }
    const r = 3, p = uSp.value[r], q = uSp.value[NAH - 1 - r]; uniforms.uLoch.value.set(Math.min(p, q), Math.max(p, q), teil(NAH - 1 - r) * R);      // drei Spalten Überlappung am Rand
  };
  mesh.userData.stoffe = [loch, fleck];
  // Wind oder Riesenswell haben die Form der Welle geändert: neue Tabelle, gleich viele Punkte
  mesh.userData.tabelle = (P) => { A = P.A; L = P.L; uniforms.tA.value.image.data = P.A; uniforms.tB.value.image.data = P.B; uniforms.tA.value.needsUpdate = uniforms.tB.value.needsUpdate = true; };
  return mesh;
}

// Die anderen Wellen des Sets. Das große Netz ist fern vom Kamm viel zu grob für sie, darum bekommt jede ein eigenes kleines
// mit demselben Shader. Weißwasser nur in der einfachen Form (uWeiss = 0)
export function createNachbarn(profile, water, anzahl = 4, gipfel = false) {
  const us = []; for (let i = profile.uTrough - 12; i < profile.nu - 8; i += i > profile.uFace - 10 && i < profile.uBack ? 5 : 8) us.push(i);
  const riese = profile.gross > 1, zs = [0]; for (let z = 0, d = 0.9; z < (riese ? 1800 : 640); d *= 1.035) { z += d; zs.push(z); if (z < (riese ? 1500 : gipfel ? 640 : 330)) zs.unshift(-z); }
  const pos = new Float32Array(us.length * zs.length * 3), idx = []; zs.reverse().forEach((z, j) => us.forEach((u, i) => { const o = (j * us.length + i) * 3; pos[o] = u; pos[o + 2] = -z; }));
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) { const a = j * us.length + i, b = a + us.length; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); const gruppe = new THREE.Group(), m0 = water.material;
  for (let k = 0; k < anzahl; k++) {
    const uniforms = { ...m0.uniforms, uProg: { value: 0 }, uVor: { value: 0 }, uWeiss: { value: 0 }, uRand: { value: riese ? 0.5 : 0.06 }, ...(riese ? { uGridZ: { value: 0 } } : {}), tS: { value: water.userData.sek[0] } }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...MARKE, uniforms, side: THREE.DoubleSide, defines: { ...(riese ? { GROSS: 1 } : gipfel ? { GIPFEL: 1 } : {}), ...(m0.defines.WEITAB ? { WEITAB: 1 } : {}), NACHBAR: 1 }, vertexShader: m0.vertexShader, fragmentShader: m0.fragmentShader }));
    m.frustumCulled = false; m.visible = false; gruppe.add(m);
  }
  gruppe.userData.update = (liste) => gruppe.children.forEach((m, k) => { const w = liste[k]; m.visible = !!w; if (w) { m.material.uniforms.uProg.value = w.prog; m.material.uniforms.uVor.value = w.x; if (riese) m.material.uniforms.uGridZ.value = w.mitte; m.material.uniforms.tS.value = w.tafel ?? water.userData.von(w.zu, w.offen); } });
  return gruppe;
}
