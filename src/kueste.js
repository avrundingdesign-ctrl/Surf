// Küste aus Laserdaten und vorgerechneten Bildern (Pipeline, "fassung": 2 in der Landschaftsdatei, gebaut mit colab/landschaft_pipeline.py).
//
// Sonne und Land stehen fest, das Auge bleibt im Wasser. Darum ist das teure Licht schon gerechnet (kueste/bauen.py, Blender) und liegt als Bild vor:
// Wie die Bilder heißen, steht je Spot in SPOTS (bilder), ohne Angabe wie hier:
//   kueste-baeume.webp   8 Pflanzen, je 5 Winkel zwischen Blick und Sonne
//   kueste-haeuser.webp  8 Wandstücke und 4 Dächer, in der Deckung steht der Schatten von Dachüberstand und Pfosten
//   pipeline-boden.webp  Farbe und Licht am Boden, 1 m je Punkt, mit den Schatten von Bäumen und Häusern
//   kueste-sand.webp     Körnung des Sands
// Gemessen: Orte, Höhen und Breiten von Pflanzen und Häusern bis etwa 600 m vom Strand. Geschätzt: Arten, Fassaden, Farben, der Wald am Hang.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { clamp } from './profile.js';
import { hole } from './laden.js';
import { TIEFE, gelaende, zufall } from './land.js';
import { createShorebreak, taktGlsl } from './shorebreak.js';

const RAD = Math.PI / 180, SPALTEN = 8, WINKEL = 5;
// Dunst: in der Ferne wie bisher, dazu Salz in der Luft dicht über dem Strand
const ENDE = `float dunst = 1. - exp(-dist / 15000.) * (1. - .16 * exp(-max(vW.y, 0.) / 16.) * smoothstep(40., 900., dist)); c = mix(c, haze(D / dist), dunst); gl_FragColor = vec4(c, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

function bild(name, farbe, aniso = 4) {
  // über laden.js, damit die Ladeanzeige mitzählt. Fehlt eins, geht es ohne weiter
  const t = new THREE.Texture(), bereit = hole(name).then(async (b) => { if (!b) throw 0; const a = URL.createObjectURL(new Blob([b], { type: 'image/webp' })); t.image = await new THREE.ImageLoader().loadAsync(a); URL.revokeObjectURL(a); t.needsUpdate = true; }).catch(() => console.warn('Bild fehlt:', name));
  t.colorSpace = farbe ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; return [t, bereit];
}
const netz = (felder, idx) => { const g = new THREE.BufferGeometry(); for (const [n, [a, k, norm]] of Object.entries(felder)) g.setAttribute(n, new THREE.BufferAttribute(a, k, !!norm)); if (idx) g.setIndex(idx); return g; };

// Weiche Flecken über etwa 60 m, damit der Wald nicht überall gleich grün ist
const fleck = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), z = (p, q) => zufall(p * 57 + q * 131); return (z(i, j) * (1 - a) + z(i + 1, j) * a) * (1 - b) + (z(i, j + 1) * (1 - a) + z(i + 1, j + 1) * a) * b; };

// Pflanzen: aufrechte Bilder, die sich zur Kamera drehen. Welche Seite in der Sonne liegt, steht je Pflanze fest, sonst spränge sie im Vorbeifahren um
function pflanzen({ baum, kopf }, sonne) {
  const n = baum.length / 6, pos = new Float32Array(n * 12), eck = new Float32Array(n * 16), art = new Uint8Array(n * 16), ix = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const [e, no, z, h, b, q] = baum.subarray(i * 6, i * 6 + 6), T = kopf.tafel[q & 7], x = e / 4, s = -no / 4, r = Math.hypot(x, s) || 1, ky = h / 10 / T.hoehe, kx = clamp(b / 10 / T.breite, ky * 0.62, ky * 1.9), rechts = (-s / r) * sonne[0] + (x / r) * sonne[2] > 0 ? 1 : -1;
    for (let k = 0; k < 4; k++) {
      const u = k === 1 || k === 2 ? 1 : -1, v = k > 1 ? 1 : 0, o = i * 4 + k;
      pos.set([x, z / 10 - 0.15, s], o * 3); eck.set([u * T.kante * 0.5 * kx, v * T.kante * ky, u * rechts * 0.5 + 0.5, v], o * 4); art.set([(q & 7) * 32, ((q >> 3) & 15) * 17, ((q >> 7) & 15) * 17, clamp(0.5 * zufall(i + 0.7) + 0.9 * fleck(x / 60, s / 60) - 0.2) * 255], o * 4);
    }
    ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  return netz({ position: [pos, 3], eck: [eck, 4], art: [art, 4, true] }, new THREE.BufferAttribute(ix, 1));
}

// Häuser: Wände aus Stücken von 12 x 3 m, je Stockwerk eine Reihe. Zum Meer hin Veranda oder Glas, sonst Fenster. Dach mit Überstand
const DACHTEIL = [[0.5, 0.75], [0.75, 0.75], [0.5, 0.5], [0.75, 0.5]];                      // linke untere Ecke in der Tafel: Schindeln braun, grau, Blech hell, grün
function haeuser({ haus }, sonne, blocks) {
  const P = [], U = [], K = [], F = [], N = [], ix = [];
  // Viereck a b c d: unten links, unten rechts, oben rechts, oben links. uv in Kacheln, kachel: Ecke und Größe in der Tafel, w: Kachel wiederholen
  const vier = (p, uv, kachel, f, sicht, w = 0) => {
    const o = P.length / 3, u = [0, 1, 2].map((d) => p[1][d] - p[0][d]), v = [0, 1, 2].map((d) => p[3][d] - p[0][d]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    p.forEach((q, i) => { P.push(...q); U.push(uv[i][0], uv[i][1], w); K.push(...kachel); F.push(...f, sicht); N.push(n[0] / l, n[1] / l, n[2] / l); }); ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const reihe = (r) => [0, 1 - (r + 1) / 8, 0.5, 1 / 8], glatt = [0.02, 1 - 7.45 / 8, 0.01, 0.01];
  for (let i = 0; i < haus.length / 10; i++) {
    const [e, no, z, l, b, w, tr, fi, q, so] = haus.subarray(i * 10, i * 10 + 10), x0 = e / 4, z0 = -no / 4, y0 = z / 10, L = l / 20, B = b / 20, s = Math.sin(w / 1000), c = Math.cos(w / 1000), walm = q & 1, r = (k) => zufall(i * 1.7 + k);
    const ort = (u, v, y) => [x0 + u * s + v * c, y, z0 - u * c + v * s], H = tr / 10, y1 = y0 + H, y2 = y0 + Math.max(fi / 10, H + 0.2), stock = blocks && H > 10.4 ? Math.round(H / 2.9) : H > 7.9 ? 3 : H > 4.4 ? 2 : 1, stil = [0, 1, 2, 3, 0, 2][Math.floor(r(1) * 6)], ton = [0.86, 0.92, 0.98].map((g, d) => g * (0.86 + 0.26 * r(2)) * (1 + (r(3) - 0.5) * [0.14, 0, -0.16][d])), staender = stock > 1 && r(4) < 0.45;
    const ecken = [[L, -B], [L, B], [-L, B], [-L, -B]], innen = [[1, 0], [0, 1], [-1, 0], [0, -1]];      // die vier Wände: Norden zuerst (bei Drehung 0), dann Osten, Süden, Westen
    const vorn = innen.map(([u, v]) => { const n = [u * s + v * c, -u * c + v * s]; return -(n[0] * x0 + n[1] * z0); }), meer = vorn.indexOf(Math.max(...vorn));
    for (let k = 0; k < 4; k++) {
      const [A, C] = [ecken[k], ecken[(k + 1) % 4]], lang = Math.hypot(C[0] - A[0], C[1] - A[1]), teile = Math.max(1, Math.round(lang / 11)), anteil = clamp(lang / teile / 12, 0, 1) < 0.62 ? 0.5 : 1, licht = ((q >> (1 + 3 * k)) & 7) / 7, h0 = y0 - 1.2;
      for (let g = 0; g < stock; g++) {
        const R = k === meer ? (staender && !g ? 6 : g === stock - 1 || r(5) < 0.5 ? (stil === 2 ? 5 : 4) : stil === 2 ? 2 : 1) : staender && !g ? 6 : (k + meer) % 2 && r(6 + k) < 0.5 ? 7 : stil, u0 = anteil < 1 && r(7 + k + g) < 0.5 ? 0.5 : 0, ya = y0 + (H * g) / stock, yb = y0 + (H * (g + 1)) / stock;
        for (let t = 0; t < teile; t++) { const m = (f) => [A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f], a = m(t / teile), d = m((t + 1) / teile); vier([ort(...d, ya), ort(...a, ya), ort(...a, yb), ort(...d, yb)], [[u0, 0], [u0 + anteil, 0], [u0 + anteil, 1], [u0, 1]], reihe(R), ton, licht); }
      }
      vier([ort(...C, h0), ort(...A, h0), ort(...A, y0), ort(...C, y0)], [[0, 0], [1, 0], [1, 1], [0, 1]], glatt, [0.9, 0.86, 0.8], licht);      // Sockel bis in den Boden
    }
    // Dach: Überstand 0,7 m, darunter eine Blende
    const ue = 0.7, l1 = L + ue, b1 = B + ue, fall = ((y2 - y1) / B) * ue, ya = y1 - fall, f = walm ? Math.max(0, L - B * 0.95) : l1, D = DACHTEIL[!blocks ? Math.floor(r(8) * 4) : fi - tr < 6 ? 3 : Math.floor(r(8) * 3)], kachel = [...D, 0.25, 0.25], g = (so / 100), hell = [1, 1, 1].map((v) => v * (0.8 + 0.4 * r(9))), schraeg = Math.hypot(b1, y2 - ya) / 4;
    for (const v of [1, -1]) vier([ort(v * l1, v * b1, ya), ort(-v * l1, v * b1, ya), ort(-v * f, 0, y2), ort(v * f, 0, y2)], [[l1 / 2, 0], [0, 0], [(l1 - f) / 4, schraeg], [(l1 + f) / 4, schraeg]], kachel, hell, g, 1);
    for (const u of [1, -1]) {
      if (walm) vier([ort(u * l1, -u * b1, ya), ort(u * l1, u * b1, ya), ort(u * f, 0, y2), ort(u * f, 0, y2)], [[0, 0], [b1 / 2, 0], [b1 / 4, schraeg], [b1 / 4, schraeg]], kachel, hell, g, 1);
      else vier([ort(u * L, u * B, y1), ort(u * L, -u * B, y1), ort(u * L, 0, y2 - 0.05), ort(u * L, 0, y2 - 0.05)], [[0, 0.3], [0.2, 0.3], [0.1, 0.9], [0.1, 0.9]], [0, 1 - 7.9 / 8, 0.5, 0.06], ton, ((q >> (u > 0 ? 1 : 7)) & 7) / 7);
    }
    const blende = stil === 2 ? [0.34, 0.27, 0.22] : [1.5, 1.48, 1.42];
    for (let k = 0; k < 4; k++) { if (!walm && !(k % 2)) continue; const [A, C] = [ecken[k], ecken[(k + 1) % 4]].map(([u, v]) => [Math.sign(u) * l1, Math.sign(v) * b1]); vier([ort(...C, ya - 0.2), ort(...A, ya - 0.2), ort(...A, ya + 0.02), ort(...C, ya + 0.02)], [[0, 0], [1, 0], [1, 1], [0, 1]], glatt, blende, ((q >> (1 + 3 * k)) & 7) / 7); }
  }
  // Licht je Eckpunkt: Sonne und Himmel getrennt, der Schattenanteil kommt im Shader aus der Tafel
  const n = P.length / 3, sonnig = new Float32Array(n), himmel = new Float32Array(n);
  for (let i = 0; i < n; i++) { let [a, y, d] = N.slice(i * 3, i * 3 + 3); if (U[i * 3 + 2] && y < 0) { a = -a; y = -y; d = -d; } sonnig[i] = Math.max(0, a * sonne[0] + y * sonne[1] + d * sonne[2]) * F[i * 4 + 3]; himmel[i] = 0.78 + 0.22 * y; F[i * 4 + 3] = himmel[i]; }
  return netz({ position: [new Float32Array(P), 3], uvw: [new Float32Array(U), 3], kachel: [new Float32Array(K), 4], ton: [new Float32Array(F), 4], sonnig: [sonnig, 1] }, ix);
}

// Beachbreak: Bei Ebbe reicht der Sand weiter hinaus. Bis zur letzten Flut ist er noch feucht (geschätzt), h ist die Höhe über dem Wasser
const FEUCHT = 'c *= mix(vec3(1.), vec3(.74, .71, .68), smoothstep(uFlut + .35, uFlut - .25, h + n1 * .7));';

// Der Schaum auf dem Sand kommt im Takt des Shorebreaks: Ist der gebrochen, läuft er hinauf und zieht sich langsam zurück
const AUFLAUF = 'float zeit = takt(-vL.z); lauf = .06 + n1 * .26 + (texture2D(tFoam, q / 19.).a - .49) * .34 + (texture2D(tFoam, q / 5.3).b - .48) * .16 + .42 * smoothstep(.31, .50, zeit) * (1. - smoothstep(.55, 1., zeit)); ';

// Trockene Riffplatte (Nias): rauer Fels statt Sand. In den Tümpeln spiegelt sich der Himmel, Schaum liegt nur in Schlieren. fels: 1 auf dem Riff, 0 auf Sand
const RIFF = 'float fels = 1. - sandig, grub = texture2D(tFoam, q / 13.).a * .5 + texture2D(tFoam, q / 4.3).b * .5; grub = smoothstep(.36, .62, grub + (texture2D(tFoam, q / 1.7).a - .5) * .35 + n1 * .5); c *= mix(1., .45 + .95 * grub, fels * exp(-dist / 260.)); lauf = mix(lauf, -.02 + n1 * .5, fels); ';

// Was hängt bei diesem Wasserstand zusammen? Kuppen, die nicht am Strand hängen, bleiben knapp unter Wasser, sonst stünden sie wie Boote darin.
// offen: 1, wo Wasser oder flacher Sand Verbindung zum Meer hat. Nur dort läuft Schaum auf, eine Senke auf dem Strand spiegelt bloß
function ebbe({ kopf, H: roh }, stand) {
  const m = kopf.richtungen, n = kopf.ringe.length, H = Int16Array.from(roh), offen = new Float32Array(n * m), s = stand * 10;
  const flute = (anfang, darf) => { const da = new Uint8Array(n * m), l = []; for (let o = 0; o < n * m; o++) if (anfang(o)) { da[o] = 1; l.push(o); }
    while (l.length) { const o = l.pop(), i = Math.floor(o / m), j = o % m; for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) { const q = a * m + b; if (a >= 0 && a < n && b >= 0 && b < m && !da[q] && darf(q)) { da[q] = 1; l.push(q); } } } return da; };
  const strand = flute((o) => H[o] > s + 25, (o) => H[o] > s); for (let o = 0; o < n * m; o++) if (H[o] > s - 2 && !strand[o]) H[o] = s - 4;
  const meer = flute((o) => H[o] < s - 15, (o) => H[o] < s + 5); for (let o = 0; o < n * m; o++) offen[o] = meer[o];
  return { H, offen };
}

export function createKueste(land, shared, ortSpot) {
  const stand = ortSpot.swell?.stand, see = ortSpot.rinne && ebbe(land, stand); if (see) land = { ...land, H: see.H };
  const B = ortSpot.bilder ?? 'kueste', [hoch, richtung] = ortSpot.sonne, sonne = [Math.sin(richtung * RAD) * Math.cos(hoch * RAD), Math.sin(hoch * RAD), -Math.cos(richtung * RAD) * Math.cos(hoch * RAD)], K = land.kopf, gruppe = new THREE.Group();      // Achsen: Ost, oben, Süd
  const [tBaum, b1] = bild(`${B}-baeume.webp`, true), [tHaus, b2] = bild(`${B}-haeuser.webp`, true), [tBoden, b3] = bild(`${ortSpot.datei}-boden.webp`, true, 8), [tSand, b4] = bild('kueste-sand.webp', false, 8); tSand.wrapS = tSand.wrapT = THREE.RepeatWrapping; gruppe.userData.bereit = Promise.all([b1, b2, b3, b4]);
  const mit = (u) => ({ ...shared, ...u }), flut = see ? 1.1 - stand : 0, g = gelaende(land, () => true, sonne, K.stufen, see ? Math.min(0, stand - 1) : K.riff ? -0.6 : 0);
  const boden = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: mit({ tBoden: { value: tBoden }, tSand: { value: tSand }, uEcke: { value: new THREE.Vector3(K.boden.ecke[0] - K.mitte[0], K.boden.ecke[1] - K.mitte[1], K.boden.breite) }, ...(see && { uFlut: { value: flut } }) }),
    vertexShader: `attribute vec3 color; varying vec3 vC, vW, vL; ${see ? 'attribute float offen; varying float vO;' : ''} ${TIEFE} void main(){ ${see ? 'vO = offen;' : ''} vec4 w = modelMatrix * vec4(position, 1.); vC = color; vL = position; vW = w.xyz; gl_Position = staffeln(projectionMatrix * viewMatrix * w); }`,
    fragmentShader: `varying vec3 vC, vW, vL; uniform sampler2D tBoden, tSand; uniform vec3 uEcke; ${see ? 'uniform float uFlut; varying float vO; ' : ''}${SKY_GLSL}${see ? ' ' + taktGlsl(ortSpot.swell.periode) : ''}
      void main(){ vec3 D = vW - cameraPosition; float dist = length(D), alpha = 1.; vec3 V = D / dist;
      // Weit weg: Farbe nach Höhenlage, der Boden im Wald ist dunkel, die Bäume stehen davor
      float b = texture2D(tFoam, vL.xz / 410.).b, a = texture2D(tFoam, vL.xz / 37. + vL.y / 23.).a, e = texture2D(tFoam, vL.xz / 2900. + .3).b;
      vec3 c = vC * (1. + (a - .5) * .9 * exp(-dist / 2500.) + (b - .5) * .7 * exp(-dist / 9000.) + (e - .5) * .5) * mix(1., .22, smoothstep(4., 14., vL.y) * smoothstep(5200., 3400., dist));
      vec2 q = vec2(vL.x, -vL.z) - uEcke.xy; float innen = smoothstep(0., 60., min(min(q.x, q.y), min(2000. - q.x, 2000. - q.y)));
      vec3 karte = texture2D(tBoden, q / uEcke.z).rgb; float sandig = smoothstep(.62, .74, karte.b / max(karte.g, .001)) * innen;
      vec2 korn = texture2D(tSand, q / 9.).rg; float grob = texture2D(tSand, q / 47.).r; karte *= 1. + ((korn.r - .5) * 1.1 * exp(-dist / 220.) + (grob - .5) * .55) * mix(.5, 1., sandig);
      c = mix(c, karte, innen);
      // Wasserkante: nasser Sand, der den Himmel spiegelt, und der Schaum der auslaufenden Welle. Höhe über dem Wasser macht den Streifen
      float n1 = texture2D(tFoam, q / 63.).b - .5, lauf = .34 + n1 * .5 + .24 * sin(uT * .47 + n1 * 9. + q.x * .021) + .10 * sin(uT * .93 + q.x * .083), h = vW.y;
      ${see ? AUFLAUF + FEUCHT : ''}${K.riff ? RIFF : ''}float nass = smoothstep(1.35, .8, h + n1 * .9); c *= mix(vec3(1.), vec3(.50, .47, .46), nass); vec3 R = reflect(V, normalize(vec3((korn - .5) * .10, 1.).xzy)); R.y = abs(R.y); float fr = .02 + .98 * pow(1. - clamp(-V.y, 0., 1.), 5.);
      c = mix(c, haze(R), fr * smoothstep(1.0, .35, h + n1 * .6) * ${K.riff ? 'mix(.55, .75 * smoothstep(.6, .1, grub), fels)' : '.55'});
      float spitze = texture2D(tFoam, q / 7. + vec2(0., uT * .01)).r, saum = smoothstep(lauf + .05, lauf - .02, h) * (smoothstep(lauf - .16, lauf - .03, h) + .75 * smoothstep(.30, .72, spitze + n1 * .5));
      ${see ? 'saum *= smoothstep(.35, .75, vO);' : K.riff ? 'saum = mix(saum, max(saum * .55 * smoothstep(.1, .7, grub), .85 * smoothstep(.09, .02, h + n1 * .12 + (grub - .5) * .05) * smoothstep(.34, .60, texture2D(tFoam, q / 5.3 + vec2(uT * .012, 0.)).r + (texture2D(tFoam, q / 1.9).a - .5) * .5)), fels);' : ''}c = mix(c, vec3(.86, .88, .88) * (.55 + .35 * uSun.y / .4), clamp(saum, 0., 1.) * innen); ${ENDE} }` });
  const haus = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: mit({ tHaus: { value: tHaus } }),
    vertexShader: `attribute vec3 uvw; attribute vec4 kachel, ton; attribute float sonnig; varying vec3 vW, vU; varying vec4 vK, vT; varying float vS; ${TIEFE} void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vU = uvw; vK = kachel; vT = ton; vS = sonnig; gl_Position = staffeln(projectionMatrix * viewMatrix * w); }`,
    fragmentShader: `varying vec3 vW, vU; varying vec4 vK, vT; varying float vS; uniform sampler2D tHaus; ${SKY_GLSL} void main(){ vec3 D = vW - cameraPosition; float dist = length(D), alpha = 1.;
      vec2 uv = vU.xy, k = vK.zw; vec4 t = textureGrad(tHaus, vK.xy + mix(clamp(uv, .004, .996), fract(uv), vU.z) * k, dFdx(uv) * k, dFdy(uv) * k); float frei = mix(clamp((t.a - .25) / .75, 0., 1.), 1., vU.z);
      vec3 c = t.rgb * vT.rgb * (vec3(.36, .39, .44) * vT.a + vec3(2.1, 1.75, 1.32) * vS * frei); ${ENDE} }` });
  const baum = new THREE.ShaderMaterial({ side: THREE.DoubleSide, alphaToCoverage: true, uniforms: mit({ tBaum: { value: tBaum } }),
    vertexShader: `attribute vec4 eck, art; varying vec3 vW; varying vec4 vA; varying vec3 vU; uniform vec3 uSun; uniform float uT; ${TIEFE}
      void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec2 d = normalize((w.xyz - cameraPosition).xz); w.xz += vec2(-d.y, d.x) * (determinant(mat3(modelMatrix)) < 0. ? -1. : 1.) * (eck.x + sin(uT * 1.3 + art.a * 40. + position.x * .05) * .010 * eck.y); w.y += eck.y;
      vU = vec3(eck.zw, acos(clamp(-dot(d, normalize(uSun.xz)), -1., 1.)) / ${(Math.PI / 4).toFixed(6)}); vA = vec4(floor(art.x * 255. / 32. + .5), art.yzw); vW = w.xyz; gl_Position = staffeln(projectionMatrix * viewMatrix * w); }`,
    fragmentShader: `varying vec3 vW, vU; varying vec4 vA; uniform sampler2D tBaum; ${SKY_GLSL} void main(){
      // Am Rand des Bildes bleiben, sonst mischt sich in der Ferne das Nachbarbild hinein
      vec2 r = min(fwidth(vU.xy) * .8, .2) + .002, v = clamp(vU.xy, r, 1. - r), gx = dFdx(vU.xy) / vec2(${SPALTEN}., ${WINKEL}.), gy = dFdy(vU.xy) / vec2(${SPALTEN}., ${WINKEL}.); float f = min(floor(vU.z), ${WINKEL - 2}.), x = (v.x + floor(vA.x + .5)) / ${SPALTEN}.;
      vec4 t = mix(textureGrad(tBaum, vec2(x, 1. - (f + 1. - v.y) / ${WINKEL}.), gx, gy), textureGrad(tBaum, vec2(x, 1. - (f + 2. - v.y) / ${WINKEL}.), gx, gy), clamp(vU.z - f, 0., 1.));
      float alpha = clamp((t.a - .36) / max(fwidth(t.a), .12) + .5, 0., 1.); if (alpha < .06) discard; vec3 D = vW - cameraPosition; float dist = length(D);
      float s = mix(vA.y, vA.z, smoothstep(.1, .8, vU.y)); vec3 c = t.rgb * mix(vec3(.95, 1.05, 1.02), vec3(1.75, 1.55, 1.15), vA.a) * mix(vec3(.30, .36, .44), vec3(1.), s) * (.7 + .3 * smoothstep(0., .4, vU.y)); ${ENDE} }` });
  const mB = new THREE.Mesh(netz({ position: [g.pos, 3], color: [g.col, 3], ...(see && { offen: [see.offen, 1] }) }, g.idx), boden), mH = new THREE.Mesh(haeuser(land, sonne, ortSpot.blocks), haus), mT = new THREE.Mesh(pflanzen(land, sonne), baum);
  if (see) gruppe.add(createShorebreak({ ...land, offen: see.offen }, shared, { stand, swell: ortSpot.swell })), gruppe.userData.ufer = shared.uUfer.value;
  for (const [m, r] of [[mT, 0.3], [mH, 0.4], [mB, 0.5]]) { m.frustumCulled = false; m.renderOrder = r; gruppe.add(m); }                                  // Bäume zuerst, dann ist der Boden dahinter schon verdeckt
  gruppe.userData.dreiecke = gruppe.children.reduce((s, m) => s + m.geometry.index.count / 3, 0); return gruppe;
}
