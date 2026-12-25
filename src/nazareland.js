// Die Küste von Nazaré: Fels mit Fort und Leuchtturm, Strand, Häuser, Pflanzen, Zuschauer. Licht und Farbe sind fertig gerechnet, hier kommt nur der
// Dunst dazu. Achsen der Gruppe wie in land.js: Ost, hoch, Süd, Ursprung am Leuchtturm.
//
//   nazare-fels.webp, nazare-fort.webp   Fels und Fort mit den Schatten von Zuschauern, Pflanzen und Geländern (kueste/nazare.py)
//   nazare-boden.webp                    Strand, Dünen und Hinterland von oben, 3 m je Punkt (colab/kueste_nazare.py)
//   nazare-pflanzen.webp                 8 Pflanzen, je 5 Winkel zwischen Blick und Sonne            \
//   nazare-leute.webp                    16 Zuschauer, je aus 8 Himmelsrichtungen                      |  kueste/nazare_tafeln.py
//   nazare-haeuser.webp                  8 Wandstücke, 4 Dächer, 3 Stücke Kirche                       |
//   nazare-erde, -stein, -sand.webp      Körnung aus der Nähe, 1 = unverändert steht als 0,5 im Bild  /
// Gemessen: Höhen. Kartiert: Hausumrisse, Fort, Klippenkanten, Straße und Wege. Alles andere ist geschätzt, siehe die Dateien oben.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';

const FELD = { uint8: Uint8Array, uint16: Uint16Array, uint32: Uint32Array }, RAD = Math.PI / 180;
export function leseNazare(buf) {
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'NAZ1') throw new Error('nazare-land.bin ist unbekannt');
  const n = new DataView(buf).getUint32(4, true), kopf = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), teile = {};
  for (const [name, felder] of Object.entries(kopf.teile)) { teile[name] = {}; for (const [k, e] of Object.entries(felder)) teile[name][k] = { ...e, a: new FELD[e.typ](buf, 8 + n + e.off, e.n) }; }
  return { ...kopf, teile };
}

// Ferne Berge und das Wasser davor vertragen sich nur gestaffelt, siehe land.js
const TIEFE = 'vec4 staffeln(vec4 q){ q.z = min(q.z, q.w * (.9996 + .00039 * clamp((log2(max(q.w, 64.)) - 6.) / 9., 0., 1.))); return q; }';
const ENDE = `c = mix(c, haze(D / dist), 1. - exp(-dist / 15000.)); gl_FragColor = vec4(c, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
const KOPF = `attribute vec3 p; uniform vec3 uAb, uSk; varying vec3 vW, vL; ${TIEFE}`, WO = 'vec3 o = p * uSk + uAb; vL = o; vec4 w = modelMatrix * vec4(o, 1.); vW = w.xyz; gl_Position = staffeln(projectionMatrix * viewMatrix * w);';
const LOS = `varying vec3 vW, vL; ${SKY_GLSL}`, BLICK = 'vec3 D = vW - cameraPosition; float dist = length(D), alpha = 1.;';
// Aufrechte Karten drehen sich in den Achsen des Landes: Dort stehen Sonne und Himmelsrichtungen fest, egal wie das Spiel die Küste zur Welle dreht
const KARTE = `attribute vec3 p; attribute vec4 b1, b2; uniform vec3 uAb, uSk; uniform vec2 uSonne; varying vec3 vW; ${TIEFE}
  vec3 fuss, kam; vec2 zu, quer; void karte(){ fuss = p * uSk + uAb; kam = transpose(mat3(modelMatrix)) * (cameraPosition - modelMatrix[3].xyz); zu = normalize(fuss.xz - kam.xz); quer = vec2(-zu.y, zu.x); }
  void fertig(vec2 e){ vec3 o = fuss; o.xz += quer * e.x; o.y += e.y; vec4 w = modelMatrix * vec4(o, 1.); vW = w.xyz; gl_Position = staffeln(projectionMatrix * viewMatrix * w); }`;
// Deckung schärfen: weicher Rand von einem Bildpunkt. Ohne Kantenglättung gibt es keine halbe Deckung, dann schneidet uKante hart ab
const RAND = 'float alpha = clamp((t.a - .38) / max(fwidth(t.a), .14) + .5, 0., 1.); if (alpha < uKante) discard;';

// ---- Häuser: aus der Liste der Umrisse, jede Wand aus Stücken der Tafel, je Stockwerk eine Reihe ----
// Schnitte: zwischen diesen Stellen (m) darf ein Wandstück geteilt werden, ohne ein Fenster zu zerschneiden
const SCHNITT = [[0, 2.5, 5.2, 8.2, 12], [0, 3.9, 6.3, 8.9, 12], [0, 2.9, 5.9, 8.9, 12], [0, 3.9, 7.9, 12], [0, 6, 12], [0, 3.8, 7.9, 12], [0, 5.8, 7.9, 12], [0, 3.5, 8, 12]];
const TAFEL = [...Array.from({ length: 8 }, (_, i) => [0, 1 - (i + 1) / 8, 0.5, 1 / 8]), [0.5, 0.75, 0.25, 0.25], [0.75, 0.75, 0.25, 0.25], [0.5, 0.5, 0.25, 0.25], [0.75, 0.5, 0.25, 0.25], [0.5, 0, 0.25, 0.5], [0.75, 0, 0.125, 0.5], [0.875, 0.25, 0.125, 0.25], [0.9, 0.05, 0.07, 0.15]];
const [EG, EG2, OG, BALKON, WOHN, KACHEL, LADEN, GIEBEL, ZIEGEL, , , FLACH, FRONT, TURM, SCHIFF, DUNKEL] = TAFEL.keys();
const wuerfel = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

function haeuser({ p, mass, bytes }, S) {
  const P = [], U = [], K = [], F = [], L = [], ix = [], hol = (t, i, k) => t.a[i * t.k + k] * t.skala[k] + t.ab[k];
  // Viereck unten links, unten rechts, oben rechts, oben links. uv in Kacheln, w = 1: wiederholen. sonne: Anteil, den Nachbarn und Gelände übrig lassen
  const vier = (q, uv, tafel, ton, sonne, w = 0) => {
    const o = P.length / 3, a = q[0], b = q[1], c = q[3], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, sonnig = Math.max(0, (n[0] * S[0] + n[1] * S[1] + n[2] * S[2]) / l) * sonne;
    for (let i = 0; i < 4; i++) { P.push(...q[i]); U.push(uv[i][0], uv[i][1], w); K.push(...TAFEL[tafel]); F.push(...ton, 0.72 + 0.28 * (n[1] / l)); L.push(sonnig); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const ganz = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (let i = 0; i < p.a.length / 3; i++) {
    const x = hol(p, i, 0), y0 = hol(p, i, 1), z = hol(p, i, 2), l = hol(mass, i, 0) / 2, b = hol(mass, i, 1) / 2, w = hol(mass, i, 2), h = hol(mass, i, 3), B = bytes.a.subarray(i * 8, i * 8 + 8), typ = B[5], r = (k) => wuerfel(i * 1.37 + k + B[6]), c = Math.cos(w), s = Math.sin(w);
    const ort = (u, v, y) => [x + u * c - v * s, y, z - u * s - v * c], ecke = [[l, -b], [l, b], [-l, b], [-l, -b]], sonne = (k) => B[k] / 255, y1 = y0 + h;      // Wände: +u, +v, -u, -v, von außen gesehen von links nach rechts
    if (typ & 4) { kirche(ort, l, b, y0, sonne); continue; }
    const flach = typ & 2, stock = Math.max(1, Math.round(h / 3)), wohnt = h > 8.7 || l * b > 160, farbe = r(1), gelb = (r(2) - 0.5) * 0.10, hell = 0.90 + 0.14 * r(3), ton = farbe < 0.80 ? [hell * (1 + gelb), hell, hell * (1 - 1.6 * gelb)] : farbe < 0.88 ? [0.95, 0.80, 0.55] : farbe < 0.94 ? [0.92, 0.72, 0.62] : [0.74, 0.80, 0.84], unten = wohnt ? (r(4) < 0.5 ? LADEN : EG2) : [EG, EG, EG2, EG2, LADEN][Math.floor(r(4) * 5)], oben = wohnt ? WOHN : r(5) < 0.07 ? KACHEL : r(5) < 0.5 ? BALKON : OG;
    for (let k = 0; k < 4; k++) {
      const A = ecke[k], C = ecke[(k + 1) % 4], breit = Math.hypot(C[0] - A[0], C[1] - A[1]); if (typ & 1) { const n = Math.max(1, Math.round(breit / 6)); for (let t = 0; t < n; t++) { const m = (f) => [A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f]; vier([ort(...m(t / n), y0 - 2.6), ort(...m((t + 1) / n), y0 - 2.6), ort(...m((t + 1) / n), y1), ort(...m(t / n), y1)], ganz, SCHIFF, [1, 0.99, 0.96], sonne(k)); } continue; }      // kleine Kirchen und Kapellen
      const seite = k % 2 === 0 && r(6 + k) < 0.6 && !wohnt, n = Math.max(1, Math.ceil(breit / 12.5)), je = breit / n;
      for (let g = 0; g < stock; g++) for (let t = 0; t < n; t++) {
        const R = seite ? GIEBEL : g ? oben : unten, cut = SCHNITT[R]; let best = null, wert = 1e9; for (let a = 0; a < cut.length; a++) for (let e = a + 1; e < cut.length; e++) { const d = Math.abs(cut[e] - cut[a] - je) + 0.8 * r(a * 3 + e + t + g * 5 + k * 7); if (d < wert) { wert = d; best = [cut[a] / 12, cut[e] / 12]; } }
        const m = (f) => [A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f], a = m(t / n), e = m((t + 1) / n), ya = y0 + (h * g) / stock, yb = y0 + (h * (g + 1)) / stock; vier([ort(...a, ya), ort(...e, ya), ort(...e, yb), ort(...a, yb)], [[best[0], 0], [best[1], 0], [best[1], 1], [best[0], 1]], R, ton, sonne(k));
      }
      vier([ort(...A, y0 - 2.6), ort(...C, y0 - 2.6), ort(...C, y0), ort(...A, y0)], [[0, 0.1], [0.25, 0.1], [0.25, 0.5], [0, 0.5]], GIEBEL, [0.62, 0.58, 0.52], sonne(k));      // Sockel bis in den Hang
      if (flach) vier([ort(...A, y1), ort(...C, y1), ort(...C, y1 + 0.6), ort(...A, y1 + 0.6)], [[0, 0.5], [0.3, 0.5], [0.3, 0.7], [0, 0.7]], GIEBEL, ton, sonne(k));
    }
    if (flach) { vier(ecke.map((e) => ort(...e, y1 + 0.1)), [[0, 0], [b / 2, 0], [b / 2, l / 2], [0, l / 2]], FLACH, [1, 1, 1], sonne(4), 1); continue; }
    // Ziegeldach mit kleinem Überstand: große Häuser mit Walm, kleine mit Giebel
    const walm = l * b * 4 > 90 && !(typ & 1), ue = 0.38, l1 = l + ue, b1 = b + ue, neig = 0.40, ya = y1 - ue * neig + 0.06, y2 = ya + b1 * neig, f = walm ? Math.max(0, l - b) : l1, D = ZIEGEL + Math.floor(r(9) * 3), dt = 0.82 + 0.34 * r(10), dach = [dt, dt * (0.97 + 0.06 * r(11)), dt], schraeg = Math.hypot(b1, y2 - ya) / 4;
    for (const v of [-1, 1]) vier([ort(v * l1, v * b1, ya), ort(-v * l1, v * b1, ya), ort(-v * f, 0, y2), ort(v * f, 0, y2)], [[0, 0], [l1 / 2, 0], [(l1 + f) / 4, schraeg], [(l1 - f) / 4, schraeg]], D, dach, sonne(4), 1);
    for (const u of [-1, 1]) {
      if (walm) vier([ort(u * l1, -u * b1, ya), ort(u * l1, u * b1, ya), ort(u * f, 0, y2), ort(u * f, 0, y2)], [[0, 0], [b1 / 2, 0], [b1 / 4, schraeg], [b1 / 4, schraeg]], D, dach, sonne(4), 1);
      else vier([ort(u * l, -u * b, y1), ort(u * l, u * b, y1), ort(u * l, 0, y2 - 0.08), ort(u * l, 0, y2 - 0.08)], [[0, 0.3], [0.2, 0.3], [0.1, 0.7], [0.1, 0.7]], GIEBEL, ton, sonne(u > 0 ? 0 : 2));
    }
    if (r(12) < 0.7 && !(typ & 1)) { const u = (r(13) - 0.5) * l, v = (r(14) < 0.5 ? -1 : 1) * b * 0.35, e = [[0.35, -0.25], [0.35, 0.25], [-0.35, 0.25], [-0.35, -0.25]].map(([a, d]) => [u + a, v + d]); for (let k = 0; k < 4; k++) { const A = e[k], C = e[(k + 1) % 4]; vier([ort(...A, y1), ort(...C, y1), ort(...C, y2 + 0.7), ort(...A, y2 + 0.7)], [[0, 0.3], [0.05, 0.3], [0.05, 0.7], [0, 0.7]], GIEBEL, [0.9, 0.88, 0.84], sonne(4)); } }      // Kamin
  }
  // Wallfahrtskirche: Schiff mit Ziegeldach, im Westen die Front zwischen zwei Glockentürmen. Umriss kartiert, Höhen und Gliederung geschätzt
  function kirche(ort, l, b, y0, sonne) {
    const west = ort(1, 0, 0)[0] < ort(-1, 0, 0)[0] ? 1 : -1, weiss = [1, 0.99, 0.96], T = 2.9, vT = Math.min(8.4, b - T), H = 12.5, br = Math.min(b, vT + T), wand = (A, C, ya, yb, uv, R, k, ton = weiss) => vier([ort(...A, ya), ort(...C, ya), ort(...C, yb), ort(...A, yb)], uv, R, ton, sonne(k)), E = [[l, -br], [l, br], [-l, br], [-l, -br]];
    for (let k = 0; k < 4; k++) { const A = E[k], C = E[(k + 1) % 4], n = Math.max(1, Math.round(Math.hypot(C[0] - A[0], C[1] - A[1]) / 6)); for (let t = 0; t < n; t++) { const m = (f) => [A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f]; wand(m(t / n), m((t + 1) / n), y0 - 1, y0 + H, ganz, SCHIFF, k); } }
    const y2 = y0 + H + br * 0.42; for (const v of [-1, 1]) vier([ort(v * l, v * (br + 0.4), y0 + H), ort(-v * l, v * (br + 0.4), y0 + H), ort(-v * l, 0, y2), ort(v * l, 0, y2)], [[0, 0], [l / 2, 0], [l / 2, br / 3.6], [0, br / 3.6]], ZIEGEL, [0.95, 0.93, 0.92], sonne(4), 1); vier([ort(-west * l, west * br, y0 + H), ort(-west * l, -west * br, y0 + H), ort(-west * l, 0, y2), ort(-west * l, 0, y2)], [[0, .6], [1, .6], [.5, .9], [.5, .9]], SCHIFF, weiss, sonne(west > 0 ? 2 : 0));
    const vorn = l + 0.6, kw = west > 0 ? 0 : 2, F1 = [west * vorn, -west * (vT - T)], F2 = [west * vorn, west * (vT - T)]; vier([ort(...F1, y0 - 1), ort(...F2, y0 - 1), ort(...F2, y0 + 17.9), ort(...F1, y0 + 17.9)], [[0, 0], [1, 0], [1, 0.745], [0, 0.745]], FRONT, weiss, sonne(kw)); vier([ort(...F1, y0 + 17.9), ort(...F2, y0 + 17.9), ort(west * vorn, 0, y0 + 21.5), ort(west * vorn, 0, y0 + 21.5)], [[0, .76], [1, .76], [.5, .98], [.5, .98]], FRONT, weiss, sonne(kw));
    for (const v of [-vT, vT]) {
      const m = [west * (l - T + 0.8), v], e = [[T, -T], [T, T], [-T, T], [-T, -T]], ring = (g, y) => e.map(([a, d]) => ort(m[0] + a * g, m[1] + d * g, y)), stufe = (g0, ya, g1, yb, R = DUNKEL, ton = weiss, uv = ganz) => { const A = ring(g0, ya), C = ring(g1, yb); for (let k = 0; k < 4; k++) vier([A[k], A[(k + 1) % 4], C[(k + 1) % 4], C[k]], uv, R, ton, sonne(R === DUNKEL ? 4 : k)); };
      stufe(1, y0 - 1, 1, y0 + 23.6, TURM); stufe(1.12, y0 + 23.6, 0.92, y0 + 24.6); stufe(0.92, y0 + 24.6, 0.80, y0 + 26.6); stufe(0.80, y0 + 26.6, 0.40, y0 + 28.4); stufe(0.40, y0 + 28.4, 0.26, y0 + 29.4); stufe(0.26, y0 + 29.4, 0.03, y0 + 32.4);
    }
  }
  const q = new THREE.BufferGeometry(); for (const [n, a, k] of [['position', P, 3], ['uvw', U, 3], ['kachel', K, 4], ['ton', F, 4], ['sonnig', L, 1]]) q.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k)); q.setIndex(ix); return q;
}

// Wie stark eine Fläche nach oben und nach Osten zeigt: danach richtet sich, ob aus der Nähe Erde oder Fels zu sehen ist. Gerundet auf Bytes
function richtungen({ p, t }) {
  const n = p.a.length / 3, N = new Float32Array(n * 3), [a, b, c] = p.skala, q = p.a, gleich = new Map(), wer = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const k = q[i * 3] + q[i * 3 + 1] * 65536 + q[i * 3 + 2] * 4294967296; if (!gleich.has(k)) gleich.set(k, i); wer[i] = gleich.get(k); }      // an den Nähten des Bildes liegen Punkte doppelt
  for (let i = 0; i < t.a.length; i += 3) { const [A, B, C] = [t.a[i] * 3, t.a[i + 1] * 3, t.a[i + 2] * 3], u = [(q[B] - q[A]) * a, (q[B + 1] - q[A + 1]) * b, (q[B + 2] - q[A + 2]) * c], v = [(q[C] - q[A]) * a, (q[C + 1] - q[A + 1]) * b, (q[C + 2] - q[A + 2]) * c], m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const e of [A, B, C]) for (let k = 0; k < 3; k++) N[wer[e / 3] * 3 + k] += m[k]; }
  const o = new Int8Array(n * 4); for (let i = 0; i < n; i++) { const e = wer[i] * 3, l = Math.hypot(N[e], N[e + 1], N[e + 2]) || 1; for (let k = 0; k < 3; k++) o[i * 4 + k] = Math.round(N[e + k] / l * 127); } return new THREE.BufferAttribute(o, 4, true);
}

// bilder: die Bilder oben als THREE.Texture (sRGB, flipY schon im Bild), Schlüssel wie in BILDER. Fehlt eines, bleibt sein Teil weg. shared: dieselben Uniforms wie Himmel und Wasser.
// Wichtig beim Laden: premultiplyAlpha 'none', bei Häusern, Pflanzen und Zuschauern steht in der Deckung mehr als nur der Umriss
export const BILDER = { fels: 'nazare-fels.webp', fort: 'nazare-fort.webp', boden: 'nazare-boden.webp', pflanzen: 'nazare-pflanzen.webp', leute: 'nazare-leute.webp', haeuser: 'nazare-haeuser.webp', erde: 'nazare-erde.webp', stein: 'nazare-stein.webp', sand: 'nazare-sand.webp' };
export function createNazareLand(daten, bilder, shared) {
  const g = new THREE.Group(), v3 = (a) => new THREE.Vector3(...a), T = daten.teile, sh = Math.sin(daten.sonne[0] * RAD), sc = Math.cos(daten.sonne[0] * RAD), sonne = [Math.sin(daten.sonne[1] * RAD) * sc, sh, -Math.cos(daten.sonne[1] * RAD) * sc], uSonne = { value: new THREE.Vector2(sonne[0], sonne[2]).normalize() }, uKante = { value: 0.06 };
  const grau = (() => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return t; })(), korn = {}; for (const n of ['erde', 'stein', 'sand']) { const t = bilder[n] ?? grau; if (bilder[n]) { t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; } korn['t' + n[0].toUpperCase() + n.slice(1)] = { value: t }; }
  const uKarte = { value: new THREE.Vector4(...daten.karte) };      // Ausschnitt des Bilds nazare-boden: Ost, Nord der Ecken
  const form = (t) => { const q = new THREE.BufferGeometry(); for (const [k, e] of Object.entries(t)) if (k !== 't') q.setAttribute(k, new THREE.BufferAttribute(e.a, e.k, k === 'farbe')); if (t.t) q.setIndex(new THREE.BufferAttribute(t.t.a, 1)); return q; };
  const stoff = (t, vert, frag, mehr = {}, art = {}) => new THREE.ShaderMaterial({ uniforms: { ...shared, ...(t ? { uAb: { value: v3(t.p.ab) }, uSk: { value: v3(t.p.skala) } } : {}), ...mehr }, vertexShader: vert, fragmentShader: frag, ...art });
  const dazu = (name, geo, m, folge = 0) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = name; o.renderOrder = folge; g.add(o); return o; };
  const uv = (t) => ({ uU: { value: new THREE.Vector4(...t.uv.skala, ...t.uv.ab) } }), { fels, fort, land, leute, haus, beiwerk } = T;
  const NAH = `uniform sampler2D tErde, tStein; vec3 fels(vec3 n, float dist){ vec3 a = abs(n); float oben = smoothstep(.55, .80, n.y), s = a.x / (a.x + a.z + .001); vec2 h = vec2(0., vL.y); vec3 e = 2. * texture2D(tErde, vec2(vL.x, -vL.z) / 5.).rgb;
      float k = 2. * mix(texture2D(tStein, vec2(vL.x, vL.y) / 4.).g, texture2D(tStein, vec2(vL.z, vL.y) / 4.).g, smoothstep(.35, .65, s)), gr = 2. * mix(texture2D(tStein, vec2(vL.x, vL.y) / 17.).g, texture2D(tStein, vec2(vL.z, vL.y) / 17.).g, smoothstep(.35, .65, s));
      float weit = exp(-dist / 260.); return mix(mix(vec3(1.), vec3(k), .55) * mix(1., gr, .22), mix(vec3(1.), e, .35 + .55 * weit), oben); }`;

  // Strand aus der Nähe, für das Gelände und für den Sand vor dem Fels gleich, sonst sieht man die Naht
  const STRAND = `uniform sampler2D tSand; vec3 strand(vec3 c, vec2 q, float h, float dist, vec3 V, float sandig, float n1, float n2){
      // Sand: Körner und Fußspuren, dazu Mulden in zwei Größen und Reifenspuren entlang des Strands. Zum Wasser hin glatt gespült
      float trocken = smoothstep(2.2, 3.6, h + 1.4 * n1), fein = 2. * texture2D(tSand, q / 6.).g, mittel = 2. * texture2D(tSand, q / 24.).r, grob = 2. * texture2D(tSand, q / 97. + vec2(.2, .7)).r, reifen = 2. * texture2D(tSand, vec2(q.x + 26. * texture2D(tFoam, vec2(.31, q.y / 1900.)).b - q.y * .09, q.y) / 24.).b;
      c *= mix(1., mix(1. + .18 * (fein - 1.), fein, trocken) * (1. + (.75 * (mittel - 1.) + .40 * (grob - 1.)) * mix(.12, 1., trocken)) * mix(1., reifen, .75 * smoothstep(3.0, 3.9, h) * smoothstep(5.6, 4.8, h)), sandig * exp(-dist / 1500.));
      // Spülsaum: Wellen laufen langsam die Schräge hinauf und wieder ab, der Sand darunter ist dunkel und spiegelt den Himmel
      float m1 = texture2D(tFoam, vec2(.21, q.y / 173.)).b - .5, m2 = texture2D(tFoam, vec2(.63, q.y / 47.)).b - .5, takt = uT * .34 + 5. * m1 + q.y * .0035, lauf = 1.05 + 1.3 * m1 + .5 * m2 + .12 * n2 + .75 * sin(takt) + .22 * sin(uT * .81 + q.y * .021), rueck = max(cos(takt), 0.), kante = lauf - h;
      float nass = smoothstep(2.6, 1.7, h + 1.5 * n1 + .5 * n2) * sandig; c *= mix(vec3(1.), vec3(.46, .43, .42), nass); vec3 R = reflect(V, vec3((fein - 1.) * .05, 1., (mittel - 1.) * .05)); R.y = abs(R.y); float fr = .03 + .97 * pow(1. - clamp(-V.y, 0., 1.), 5.); c = mix(c, haze(normalize(R)), fr * smoothstep(2.1, .9, h + 1.3 * n1) * .75 * sandig);
      float netz = texture2D(tFoam, q / 9. + vec2(uT * .012, 0.)).r, blasen = texture2D(tFoam, q / 2.3).r, saum = smoothstep(0., .03, kante) * (smoothstep(.16, .02, kante) * (.75 + .5 * blasen) + smoothstep(.38, .75, netz + .16 * smoothstep(.7, .0, kante) + .10 * n2) * (.45 + .6 * blasen)), alt = smoothstep(.035, 0., abs(h - 2.15 - 1.1 * m1 - .2 * m2 - .12 * n2)) * .22 * smoothstep(.4, .7, blasen);
      c = mix(c, vec3(.80, .83, .84) * (.62 + .5 * uSun.y), clamp(max(saum, alt), 0., 1.) * smoothstep(5., 3.5, h) * smoothstep(-900., -700., q.x)); return c; }`;

  // Fels: ein Bild mit fertigem Licht, darüber die Körnung. Das Bild hat nah am Fort alle 10 bis 15 cm einen Punkt, die Körnung alle 5 mm
  const gF = form(fels); gF.setAttribute('richtung', richtungen(fels));
  dazu('fels', gF, stoff(fels, `${KOPF} uniform vec4 uU; attribute vec4 richtung; varying vec2 vU; varying vec3 vN; void main(){ vU = uv * uU.xy + uU.zw; vN = richtung.xyz; ${WO} }`,
    `varying vec2 vU; varying vec3 vN; uniform sampler2D tBild, tKarte; uniform vec4 uKarte; ${LOS} ${NAH} ${STRAND} void main(){ ${BLICK} vec3 c = texture2D(tBild, vU).rgb * 1.5, n = normalize(vN); vec2 q = vec2(vL.x, -vL.z);
      float sandig = max(smoothstep(60., 110., q.x) * smoothstep(95., 150., q.y), smoothstep(150., 190., q.y)) * smoothstep(8., 6.6, vL.y) * smoothstep(.72, .9, n.y); if (dist < 900.) c *= mix(vec3(1.), fels(n, dist), exp(-dist / 420.) * (1. - sandig));
      if (sandig > .01) { c = mix(c, texture2D(tKarte, (q - uKarte.xy) / (uKarte.zw - uKarte.xy)).rgb * 1.5, sandig * smoothstep(290., 380., q.y)); c = strand(c, q, vW.y, dist, D / dist, sandig, texture2D(tFoam, q / 97.).b - .5, texture2D(tFoam, q / 31. + .4).b - .5); } ${ENDE} }`, { ...uv(fels), ...korn, tBild: { value: bilder.fels }, tKarte: { value: bilder.boden }, uKarte }));
  dazu('fort', form(fort), stoff(fort, `${KOPF} uniform vec4 uU; varying vec2 vU; void main(){ vU = uv * uU.xy + uU.zw; ${WO} }`,
    `varying vec2 vU; uniform sampler2D tBild, tStein; ${LOS} void main(){ ${BLICK} vec3 c = texture2D(tBild, vU).rgb * 1.5; c *= mix(1., 2. * texture2D(tStein, vec2(vL.x + vL.z * .7, vL.y + .5 * vL.z) / 2.6).g, .28 * exp(-dist / 60.) * step(c.r, c.g * 2.5) * step(vL.x, 43.)); ${ENDE} }`, { ...uv(fort), ...korn, tBild: { value: bilder.fort } }));
  if (beiwerk) dazu('beiwerk', form(beiwerk), stoff(beiwerk, `${KOPF} attribute vec4 farbe; varying vec3 vC; void main(){ vC = pow(farbe.rgb, vec3(2.2)) * 1.5; ${WO} }`,
    `varying vec3 vC; uniform sampler2D tStein; ${LOS} void main(){ ${BLICK} vec3 c = vC * mix(1., 2. * texture2D(tStein, vec2(vL.x + .6 * vL.z, vL.y + .4 * vL.z) / 2.2).g, .5); ${ENDE} }`, korn));

  // Strand, Dünen und Hinterland: nah die Karte von oben, außerhalb die Farbe der Punkte. Dazu Körnung, Fußspuren, nasser Sand und der Schaum der auslaufenden Wellen
  dazu('land', form(land), stoff(land, `${KOPF} attribute vec4 farbe; varying vec3 vC; void main(){ vC = pow(farbe.rgb, vec3(2.2)) * 1.5; ${WO} }`,
    `varying vec3 vC; uniform sampler2D tBild, tErde; uniform vec4 uKarte; ${LOS} ${STRAND} void main(){ ${BLICK} vec2 q = vec2(vL.x, -vL.z), e = (q - uKarte.xy) / (uKarte.zw - uKarte.xy), r = min(e, 1. - e) * (uKarte.zw - uKarte.xy); vec3 V = D / dist;
      float in_ = smoothstep(0., 90., min(r.x, r.y)); vec3 c = mix(vC, texture2D(tBild, clamp(e, 0., 1.)).rgb * 1.5, in_); float h = vW.y, sandig = smoothstep(1.16, 1.25, c.r / max(c.g, .001)) * smoothstep(12., 8.5, vL.y), n1 = texture2D(tFoam, q / 97.).b - .5, n2 = texture2D(tFoam, q / 31. + .4).b - .5;
      float a = texture2D(tFoam, vL.xz * .031).a, b = texture2D(tFoam, vL.xz * .23).a; c *= mix(1. + (a - .5) * .9 * exp(-dist / 2500.) + (b - .5) * .55 * exp(-dist / 700.), 1., sandig);
      if (sandig < .99 && dist < 300.) c *= mix(vec3(1.), 2. * texture2D(tErde, q / 5.).rgb, (1. - sandig) * .8 * exp(-dist / 90.)); c = strand(c, q, h, dist, V, sandig, n1, n2); ${ENDE} }`,
    { ...korn, tBild: { value: bilder.boden }, uKarte }), 0.3);

  if (bilder.haeuser && haus.mass) dazu('haus', haeuser(haus, sonne), stoff(null, `attribute vec3 uvw; attribute vec4 kachel, ton; attribute float sonnig; varying vec3 vW, vU; varying vec4 vK, vT; varying float vS; ${TIEFE} void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vU = uvw; vK = kachel; vT = ton; vS = sonnig; gl_Position = staffeln(projectionMatrix * viewMatrix * w); }`,
    `varying vec3 vW, vU; varying vec4 vK, vT; varying float vS; uniform sampler2D tHaus; ${SKY_GLSL} void main(){ ${BLICK} vec2 k = vK.zw, r = min(fwidth(vU.xy) * .6, .2) + .002; vec4 t = textureGrad(tHaus, vK.xy + mix(clamp(vU.xy, r, 1. - r), fract(vU.xy), vU.z) * k, dFdx(vU.xy) * k, dFdy(vU.xy) * k); float frei = mix(clamp((t.a - .25) / .75, 0., 1.), 1., vU.z);
      vec3 c = t.rgb * vT.rgb * (vec3(.36, .42, .52) * vT.a + vec3(2.1, 1.75, 1.32) * vS * frei); ${ENDE} }`, { tHaus: { value: bilder.haeuser } }, { side: THREE.DoubleSide }), 0.1);

  // Pflanzen und Zuschauer: aufrechte Karten, die sich zur Kamera drehen
  const karten = (t) => { const m = new THREE.InstancedBufferGeometry(), b = new THREE.InstancedInterleavedBuffer(t.bytes.a, t.bytes.k); m.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); m.setIndex([0, 1, 2, 0, 2, 3]); m.setAttribute('p', new THREE.InstancedBufferAttribute(t.p.a, 3)); m.setAttribute('b1', new THREE.InterleavedBufferAttribute(b, 4, 0)); if (t.bytes.k > 4) m.setAttribute('b2', new THREE.InterleavedBufferAttribute(b, 4, 4)); m.instanceCount = t.p.a.length / 3; return m; };
  const weich = { side: THREE.DoubleSide, alphaToCoverage: true }, hart = (o) => { o.onBeforeRender = (r) => { if (!r.getContext().getContextAttributes().antialias) uKante.value = 0.5; o.onBeforeRender = () => {}; }; };
  if (bilder.pflanzen && T.pflanzen) {
    const M = daten.tafeln.pflanzen, n = M.length, uM = { value: M.map((m) => new THREE.Vector2(m.kante, m.fuss)) };
    hart(dazu('pflanzen', karten(T.pflanzen), stoff(T.pflanzen, `${KARTE} uniform vec2 uM[${n}]; uniform float uT; varying vec4 vA; varying vec3 vU; void main(){ karte(); int a = int(b1.x * .5 + .01); vec2 m = uM[a]; vec2 e = vec2(position.x * m.x * b1.z * .01, (position.y - m.y) * m.x * b1.y * .01);
        // Auf welcher Seite die Sonne steht, gilt für ferne Pflanzen fest vom Line-up aus, sonst klappten sie beim Fahren um
        vec2 von = length(fuss.xz - vec2(60., -40.)) < 260. ? quer : normalize(vec2(-(fuss.z + 300.), fuss.x + 420.)); float s = dot(uSonne, von) > 0. ? 1. : -1.; e.x += sin(uT * 1.7 + fuss.x * .3 + fuss.z * .21) * .012 * e.y; vU = vec3(position.x * s + .5, position.y, acos(clamp(-dot(zu, uSonne), -1., 1.)) / ${(Math.PI / 4).toFixed(6)}); vA = vec4(float(a), b1.w / 255., b2.xy / 255.); fertig(e); }`,
      `varying vec3 vW, vU; varying vec4 vA; uniform sampler2D tTafel; uniform float uKante; ${SKY_GLSL} void main(){ const vec2 N = vec2(${n}., 5.); vec2 gx = dFdx(vU.xy) / N, gy = dFdy(vU.xy) / N, r = min(fwidth(vU.xy) * .8, .2) + .002, v = clamp(vU.xy, r, 1. - r); float f = min(floor(vU.z), 3.), x = (v.x + floor(vA.x + .5)) / N.x;
        vec4 t = mix(textureGrad(tTafel, vec2(x, 1. - (f + 1. - v.y) / N.y), gx, gy), textureGrad(tTafel, vec2(x, 1. - (f + 2. - v.y) / N.y), gx, gy), clamp(vU.z - f, 0., 1.)); ${RAND} vec3 D = vW - cameraPosition; float dist = length(D);
        float s = mix(vA.z, vA.w, smoothstep(.05, .6, vU.y)); vec3 c = t.rgb * mix(vec3(.86, .98, .92), vec3(1.55, 1.32, .95), vA.y) * mix(vec3(.34, .42, .52), vec3(1.), s) * (.72 + .28 * smoothstep(0., .3, vU.y)); ${ENDE} }`, { uM, uSonne, uKante, tTafel: { value: bilder.pflanzen } }, weich), 0.2));
  }
  if (bilder.leute && leute.bytes) {
    const M = daten.tafeln.leute;
    hart(dazu('leute', karten(leute), stoff(leute, `${KARTE} varying vec3 vU; varying vec2 vA; void main(){ karte(); float g = b1.y / 128. * ${M.kachel_m.toFixed(3)}, reihe = mod(floor(atan(-zu.x, zu.y) / ${(Math.PI / 4).toFixed(6)} + .5), ${M.blicke}.); vU = vec3(position.xy + vec2(.5, 0.), reihe * 100. + b1.x); vA = b1.zw / 255.; fertig(vec2(position.x * .5, position.y - ${M.fuss}) * g); }`,
      `varying vec3 vW, vU; varying vec2 vA; uniform sampler2D tTafel; uniform float uKante; ${SKY_GLSL} void main(){ const vec2 N = vec2(${M.spalten}., ${M.blicke}.); vec2 r = min(fwidth(vU.xy) * .8, .2) + .002, v = clamp(vU.xy, r, 1. - r); float n = floor(vU.z + .5), zeile = floor(n / 100.), spalte = n - zeile * 100.; vec4 t = textureGrad(tTafel, vec2((spalte + v.x) / N.x, 1. - (zeile + 1. - v.y) / N.y), dFdx(vU.xy) / N, dFdy(vU.xy) / N); ${RAND}
        if (spalte == 2. || spalte == 7. || spalte == 15.) { float k = floor(vA.x * 5.99), blau = smoothstep(.25, .50, (t.b - t.r) / max(t.b, .01)); vec3 f = k < 1. ? vec3(1.25, .20, .16) : k < 2. ? vec3(1.25, .88, .20) : k < 3. ? vec3(.62, .62, .64) : k < 4. ? vec3(.34, .52, .26) : k < 5. ? vec3(.17, .17, .18) : t.rgb / max(t.b, .01); t.rgb = mix(t.rgb, t.b * f, blau); }      // dieselben drei mit Jacken in anderen Farben
        vec3 D = vW - cameraPosition; float dist = length(D); vec3 c = t.rgb * (.82 + .36 * vA.x) * mix(vec3(.30, .38, .48), vec3(1.), vA.y); ${ENDE} }`, { uKante, tTafel: { value: bilder.leute } }, weich), 0.2));
  }
  return g;
}

// Lädt alles. hole: Funktion (Dateiname) -> Promise<ArrayBuffer>, wie in laden.js
export async function ladeNazareLand(hole, shared, aniso = 4) {
  const namen = Object.keys(BILDER), [bin, ...roh] = await Promise.all([hole('nazare-land.bin'), ...Object.values(BILDER).map((d) => hole(d))]);
  const bilder = Object.fromEntries(await Promise.all(roh.map(async (b, i) => { if (!b) return [namen[i], null]; const q = await createImageBitmap(new Blob([b], { type: 'image/webp' }), { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), t = new THREE.Texture(q); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return [namen[i], t]; })));
  return createNazareLand(leseNazare(bin), bilder, shared);
}
