// Der Meeresboden beim Tauchen: Korallenriff, Kalkplatte oder Sand, je nach Spot. Gezeichnet wird er nur, solange das Auge unter Wasser ist, sonst kostet er nichts.
//
// Eine Kachel von 9 m wiederholt sich (kueste/riff.py, Blender). Ihr Licht ist fertig gerechnet, im Spiel kommen nur das flackernde Lichtnetz der Wellen und das Wasser dazwischen dazu.
// Wie tief der Boden liegt, sagt src/tiefe.js. Gemessen oder gerechnet ist nur das, die Kacheln selbst sind nach Fotos geschätzt.
//
//   Boden     ein Netz aus drei Ringen, innen 6 cm fein, außen 54 cm. Es springt in ganzen Schritten mit dem Auge mit und liegt dabei fest über Grund
//   Korallen  jede Kachel hat 16 Stücke in zwei Feinheiten. Gezeichnet wird, was im Bild liegt: nah fein, weiter weg grob, dahinter schluckt sie das Wasser
// Die Sonne steht in der Kachel immer bei +u. Darum liegt die Kachel gedreht über Grund, so stimmen die Schatten an jedem Spot. Auf der Rechten ist sie gespiegelt wie alles, was über Grund festliegt.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { hole } from './laden.js';
import { clamp, lerp } from './profile.js';
import { Tiefe, leseGrund } from './tiefe.js';

// fern: Farbe des Wassers, wenn man waagrecht hindurchsieht. dicht: so schnell verschwindet alles darin, je m. schluckt: Rot, Grün, Blau, je m. milch: aufgewirbelt, wenn das Weißwasser über einen läuft. Alles geschätzt
const KLAR = { fern: [0.030, 0.235, 0.330], dicht: 0.095, schluckt: [0.13, 0.030, 0.024], milch: [0.27, 0.50, 0.55] };
export const GRUND = {
  uebung: { art: 'korallen', ...KLAR },
  'saint-leu': { art: 'korallen', ...KLAR },
  pipeline: { art: 'platte', ...KLAR, fern: [0.026, 0.205, 0.330], grund: 'pipeline-grund.bin' },
  nias: { art: 'algen', ...KLAR, fern: [0.028, 0.225, 0.275], dicht: 0.115 },
  uluwatu: { art: 'korallen', ...KLAR, fern: [0.026, 0.215, 0.255], dicht: 0.105 },
  hossegor: { art: 'sand', fern: [0.060, 0.185, 0.165], dicht: 0.24, schluckt: [0.22, 0.07, 0.12], milch: [0.38, 0.42, 0.33] },      // Atlantik über Sand: grünlich und trüb
};
const LUFT = { fern: [0.016, 0.135, 0.150], dicht: 0.11 };                 // so sah das Wasser von unten bisher aus, gilt weiter für alles, was man von oben sieht
const RASTER = 1.62, KNOTEN = 37, SCHRITT = [0.06, 0.18, 0.54], ZELLEN = 96, FEIN = 3.6, GROB = 13, PLATZ = 12;

const WASSER = /* glsl */`
  uniform sampler2D tNetz; uniform vec3 uSchluck;
  // Licht am Boden: c = Farbe mal gerechnetes Licht, sonne = Anteil der Sonne daran. K: Platz in der Kachel, tief: Wasser darüber
  vec3 unterWasser(vec3 c, float sonne, vec3 P, vec2 K, float tief){
    vec3 V = P - cameraPosition; float dist = length(V); V /= dist;
    vec2 q = vec2(K.x - P.y * .966, K.y);                                    // schräg entlang der Sonne nach oben, so läuft das Netz auch über Korallen richtig
    float weich = uTief.w * 6., a = texture2D(tNetz, q / 3. + uT * vec2(.030, .019), weich).r, b = texture2D(tNetz, q.yx / 2.25 + uT * vec2(-.026, .033), weich).r, n = a * b * (a + b) * 3.;      // zwei Netze, die gegeneinander laufen: hell, wo sich ihre Linien treffen
    c *= mix(1., mix(1., .50 + 1.25 * n, .9 - .55 * uTrueb), sonne) * (1. - .45 * uTrueb * sonne);
    c *= exp(-uSchluck * tief * 1.2);
    return c * exp(-(uSchluck + uTief.w) * dist) + wassertiefe(V) * (1. - exp(-uTief.w * dist));
  }`;
const ORT = /* glsl */`
  uniform sampler2D tHoehe, tTiefe; uniform vec4 uAchsen; uniform vec2 uMitte, uKachel, uH;
  float tiefeAn(vec2 p){ return textureLod(tTiefe, (p / ${RASTER} + ${(KNOTEN / 2).toFixed(1)}) / ${KNOTEN}., 0.).r; }
  float flach(float t){ return clamp((t - .75) / 1.3, .38, 1.); }          // im ganz flachen Wasser wächst alles niedriger, sonst stieße man an
  vec2 kachel(vec2 p){ return uKachel + vec2(dot(p, uAchsen.xy), dot(p, uAchsen.zw)); }`;

function bodennetz() {
  const n = ZELLEN + 1, pos = [], naht = [], idx = [], lod = [1, 3, 4.5];
  SCHRITT.forEach((s, r) => {
    const o = pos.length / 3, rand = (i) => r < 2 && (i === 0 || i === ZELLEN);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      pos.push((i - ZELLEN / 2) * s, rand(i) || rand(j) ? lod[r + 1] : lod[r], (j - ZELLEN / 2) * s);
      // Am Rand passt nur jeder dritte Punkt zum gröberen Ring. Die anderen legen sich auf die Linie dazwischen, sonst klaffen Ritzen
      const a = rand(j) && !rand(i) ? i % 3 : 0, b = rand(i) && !rand(j) ? j % 3 : 0; naht.push(-a * s, -b * s, (a || b) / 3);
    }
    for (let j = 0; j < ZELLEN; j++) for (let i = 0; i < ZELLEN; i++) { if (r && i >= 32 && i < 64 && j >= 32 && j < 64) continue; const a = o + j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('naht', new THREE.BufferAttribute(new Float32Array(naht), 3)); g.setIndex(idx); return g;
}

const entpacke = async (b) => (new Uint8Array(b, 0, 2)[0] === 0x1f ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b);
// Aufbau: 4 Byte Länge, Kopf als JSON, Höhe des Bodens (Bytes), dann je Feinheit: Lage (3 x Uint16), Licht und Sonnenanteil (4 x Uint8), Ecken der Dreiecke (Uint16, je Stück ab 0), Art der Oberfläche (Uint8). Alles auf 4 Byte aufgefüllt
export async function leseRiff(roh) {
  const b = await entpacke(roh), n = new DataView(b).getUint32(0, true), k = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); let o = 4 + n; const nimm = (T, zahl) => { const a = new T(b, o, zahl); o += Math.ceil(a.byteLength / 4) * 4; return a; };
  k.boden = nimm(Uint8Array, k.hoehe[0] ** 2); for (const s of k.stufen) { s.lage = nimm(Uint16Array, s.punkte * 3); s.licht = nimm(Uint8Array, s.punkte * 4); s.dreiecke = nimm(Uint16Array, s.ecken); s.art = nimm(Uint8Array, s.punkte); } return k;
}

export class Riff {
  // ort: Name des Spots in GRUND
  constructor(ort, shared, wave, spot, lineup) {
    this.was = GRUND[ort]; this.shared = shared; this.wave = wave; this.spot = spot; this.lineup = lineup; this.gruppe = new THREE.Group(); this.gruppe.visible = false; this.da = false; this.trueb = this.alt = 0; this.stand = null; this.sicht = new THREE.Frustum(); this.pv = new THREE.Matrix4(); this.kugel = new THREE.Sphere(new THREE.Vector3(), 2.1);
  }

  // Lädt im Hintergrund, das Spiel wartet nicht darauf. Solange es fehlt, ist das Wasser beim Tauchen undurchsichtig wie früher
  async laden(renderer, camera, scene, aniso = 4) {
    const { art, grund } = this.was, farbe = (n, f) => hole(n).then(async (b) => { if (!b) throw new Error(n + ' fehlt'); const t = new THREE.Texture(), a = URL.createObjectURL(new Blob([b], { type: 'image/webp' })); t.image = await new THREE.ImageLoader().loadAsync(a); URL.revokeObjectURL(a); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = f ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = f ? aniso : 1; t.needsUpdate = true; return t; });
    const [k, tFarbe, tSonne, tNetz, g] = await Promise.all([hole(`riff-${art}.bin`).then((b) => { if (!b) throw new Error(`riff-${art}.bin fehlt`); return leseRiff(b); }), farbe(`riff-${art}.webp`, true), farbe(`riff-${art}-sonne.webp`), farbe('riff-netz.webp'), grund ? hole(grund).then((b) => b && leseGrund(b)) : null]);
    this.tiefe = new Tiefe(this.wave, this.spot, g); this.k = k; const [nh, lo, hi] = k.hoehe, mittel = lo + (hi - lo) * k.boden.reduce((a, b) => a + b, 0) / k.boden.length / 255;
    const tHoehe = new THREE.DataTexture(k.boden, nh, nh, THREE.RedFormat); tHoehe.wrapS = tHoehe.wrapT = THREE.RepeatWrapping; tHoehe.minFilter = THREE.LinearMipmapLinearFilter; tHoehe.magFilter = THREE.LinearFilter; tHoehe.generateMipmaps = true; tHoehe.unpackAlignment = 1; tHoehe.needsUpdate = true;
    this.feld = new Uint16Array(KNOTEN * KNOTEN); const tTiefe = this.tTiefe = new THREE.DataTexture(this.feld, KNOTEN, KNOTEN, THREE.RedFormat, THREE.HalfFloatType); tTiefe.minFilter = tTiefe.magFilter = THREE.LinearFilter; tTiefe.unpackAlignment = 2; tTiefe.needsUpdate = true;
    const u = this.u = { ...this.shared, tFarbe: { value: tFarbe }, tSonne: { value: tSonne }, tNetz: { value: tNetz }, tHoehe: { value: tHoehe }, tTiefe: { value: tTiefe }, uAchsen: { value: new THREE.Vector4(1, 0, 0, 1) }, uMitte: { value: new THREE.Vector2() }, uKachel: { value: new THREE.Vector2() }, uH: { value: new THREE.Vector2(lo - mittel, hi - lo) }, uSchluck: { value: new THREE.Vector3(...this.was.schluckt) } }, T = k.kachel.toFixed(2), HELL = k.hell.toFixed(4);
    const boden = new THREE.Mesh(bodennetz(), new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide,
      vertexShader: /* glsl */`attribute vec3 naht; ${ORT} varying vec3 vP; varying vec2 vK; varying float vT;
        float hoch(vec2 p, float lod){ float t = tiefeAn(p); return (uH.x + uH.y * textureLod(tHoehe, kachel(p) / ${T}, lod).r) * flach(t) - t; }
        void main(){ vec2 p = position.xz; float y; if (naht.z > 0.) { vec2 a = p + naht.xy, b = p + naht.xy * (1. - 1. / naht.z); y = mix(hoch(a, position.y), hoch(b, position.y), naht.z); } else y = hoch(p, position.y);
          vK = kachel(p); vT = tiefeAn(p); vP = vec3(uMitte.x + p.x, y, uMitte.y + p.y); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
      fragmentShader: /* glsl */`varying vec3 vP; varying vec2 vK; varying float vT; uniform sampler2D tFarbe, tSonne; ${SKY_GLSL} ${WASSER}
        void main(){ vec3 c = texture2D(tFarbe, vK / ${T}).rgb / ${HELL}; float sonne = texture2D(tSonne, vK / ${T}).r, dist = distance(vP, cameraPosition), nah = exp(-dist * .55);
          // Aus der Nähe reicht das Bild nicht: feine Körnung dazu, an steilen Stellen läuft sie mit der Höhe
          vec2 q = vK + vP.y * vec2(.61, .47); c *= 1. + nah * ((texture2D(tFoam, q / .47).a - .49) * 1.5 + (texture2D(tFoam, q.yx / .19).g - .42) * .75);
          gl_FragColor = vec4(mix(wassertiefe(normalize(vP - cameraPosition)), unterWasser(max(c, 0.), sonne, vP, vK, vT), smoothstep(26., 19., dist)), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    boden.frustumCulled = false; this.gruppe.add(boden); this.stuecke = [];
    if (k.stufen.length) {
      const stoff = new THREE.ShaderMaterial({ uniforms: u, side: this.wave.seite < 0 ? THREE.BackSide : THREE.FrontSide,
        vertexShader: /* glsl */`attribute vec4 lage, licht; attribute vec2 platz; ${ORT} varying vec3 vP, vF; varying vec2 vK; varying float vT, vS, vArt; varying vec3 vL;
          void main(){ vec2 k = (lage.xy * 1.5 - .25 + platz) * ${T}, r = k - uKachel, p = uAchsen.xy * r.x + uAchsen.zw * r.y; vT = tiefeAn(p); float h = lage.z * 3. - 1., f = flach(vT);
            vP = vec3(uMitte.x + p.x, (h + uH.x - ${lo.toFixed(4)}) * f - vT, uMitte.y + p.y); vK = k; vF = licht.rgb; vS = licht.a; vArt = floor(lage.w * 65535. + .5); vL = vec3(k, h); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
        fragmentShader: /* glsl */`varying vec3 vP, vF, vL; varying vec2 vK; varying float vT, vS, vArt; ${SKY_GLSL} ${WASSER}
          void main(){ vec3 c = mix(vF / 12.92, pow((vF + .055) / 1.055, vec3(2.4)), step(.04045, vF)) / ${HELL}; float dist = distance(vP, cameraPosition), nah = exp(-dist * .5);
            // Feines Muster je Art: Polypen, raue Spitzen, Streifen, Kalk. Aus drei Ebenen gemischt, damit sich nirgends etwas in die Länge zieht
            if (vArt > .5 && nah > .05) { float g = vArt < 1.5 ? .16 : vArt < 2.5 ? .085 : vArt < 3.5 ? .21 : .33; vec3 q = vL / g; float m = texture2D(tFoam, q.xy + q.z * .37).g + texture2D(tFoam, q.xz + q.y * .29).g + texture2D(tFoam, q.yz + q.x * .41).a; c *= 1. + nah * (m - 1.33) * (vArt > 3.5 ? .8 : 1.15); }
            gl_FragColor = vec4(unterWasser(max(c, 0.), vS, vP, vK, vT), 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }` });
      k.stufen.forEach((s, stufe) => s.teile.forEach(([v0, nv, i0, ni], nr) => {
        if (!ni) return; const gg = new THREE.InstancedBufferGeometry(), lage = new Uint16Array(nv * 4); for (let i = 0; i < nv; i++) { lage.set(s.lage.subarray((v0 + i) * 3, (v0 + i) * 3 + 3), i * 4); lage[i * 4 + 3] = s.art[v0 + i]; }
        gg.setAttribute('lage', new THREE.BufferAttribute(lage, 4, true)); gg.setAttribute('licht', new THREE.BufferAttribute(s.licht.slice(v0 * 4, (v0 + nv) * 4), 4, true)); gg.setIndex(new THREE.BufferAttribute(s.dreiecke.slice(i0, i0 + ni), 1)); const platz = new THREE.InstancedBufferAttribute(new Float32Array(PLATZ * 2), 2).setUsage(THREE.DynamicDrawUsage); gg.setAttribute('platz', platz); gg.instanceCount = 0;
        const m = new THREE.Mesh(gg, stoff); m.frustumCulled = false; this.gruppe.add(m); (this.stuecke[nr] ??= [])[stufe] = { m, platz, n: 0 };
      })); this.stoff = stoff;
    }
    this.gruppe.traverse((m) => { m.renderOrder = -2; }); this.gruppe.visible = true; for (const t of [tFarbe, tSonne, tNetz, tHoehe]) renderer.initTexture(t); await renderer.compileAsync(this.gruppe, camera, scene); this.gruppe.visible = false; this.da = true;      // alles vorab, sonst hakt der erste Duckdive
  }

  // unter: Auge unter Wasser, 0 bis 1. weiss: Weißwasser über dem Kopf, 0 bis 1. m: Versatz des Musters [x, z], oz: Nullpunkt des Bildes
  update(dt, { unter, weiss, camera, m, oz, sonne, seite }) {
    const S = this.shared, W = this.was, an = this.da && unter > 0.01; this.gruppe.visible = an;
    // Die Wolke zieht mit der Walze über einen weg, danach klart es auf, auch wenn oben noch Schaum liegt
    if (an) { this.alt += (weiss - this.alt) * (1 - Math.exp(-dt / 0.7)); const ziel = 0.28 * weiss + 0.85 * Math.max(0, weiss - this.alt); this.trueb += (ziel - this.trueb) * (1 - Math.exp(-dt / (ziel > this.trueb ? 0.12 : 0.45))); } else this.trueb = this.alt = 0;
    const t = this.trueb, k = this.da ? clamp(unter * 2.5) : 0; S.uTrueb.value = t; S.uTief.value.set(...[0, 1, 2].map((i) => lerp(LUFT.fern[i], lerp(W.fern[i], W.milch[i], t ** 1.5), k)), lerp(LUFT.dicht, lerp(W.dicht, 1.3, t * t), k)); if (!an) return;
    const U = this.u, l = Math.hypot(sonne.x, sonne.z), ux = sonne.x / l, uz = sonne.z / l, vx = seite * uz, vz = -seite * ux, T = this.k.kachel, c = camera.position, gx = Math.round((c.x + m[0]) / RASTER) * RASTER, gz = Math.round((c.z + oz + m[1]) / RASTER) * RASTER, K = [gx * ux + gz * uz, gx * vx + gz * vz], mx = gx - m[0], mz = gz - m[1] - oz;
    const rest = (a) => a - Math.floor(a / T) * T; U.uAchsen.value.set(ux, uz, vx, vz); U.uMitte.value.set(mx, mz); U.uKachel.value.set(rest(K[0]), rest(K[1])); if (this.stoff) this.stoff.side = seite < 0 ? THREE.BackSide : THREE.FrontSide;
    const wo = `${gx.toFixed(1)} ${gz.toFixed(1)}`; if (wo !== this.stand) { this.stand = wo; this.messen(mx, mz + oz); }
    if (!this.stuecke.length) return;
    camera.updateMatrixWorld(); this.sicht.setFromProjectionMatrix(this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const kx = U.uKachel.value.x + (c.x - mx) * ux + (c.z - mz) * uz, ky = U.uKachel.value.y + (c.x - mx) * vx + (c.z - mz) * vz, q = T / 4, y = -this.mitte; for (const s of this.stuecke) if (s) for (const f of s) if (f) f.n = 0;
    for (let j = Math.floor((ky - GROB) / q); j <= Math.floor((ky + GROB) / q); j++) for (let i = Math.floor((kx - GROB) / q); i <= Math.floor((kx + GROB) / q); i++) {
      const a = ((i % 4) + 4) % 4, b = ((j % 4) + 4) % 4, s = this.stuecke[b * 4 + a]; if (!s) continue; const dx = (i + 0.5) * q - kx, dy = (j + 0.5) * q - ky, w = Math.hypot(Math.max(0, Math.abs(dx) - q / 2), Math.max(0, Math.abs(dy) - q / 2)); if (w > GROB) continue;
      this.kugel.center.set(c.x + dx * ux + dy * vx, y, c.z + dx * uz + dy * vz); if (!this.sicht.intersectsSphere(this.kugel)) continue; const f = s[w < FEIN ? 0 : 1]; if (f && f.n < PLATZ) { f.platz.array[f.n * 2] = (i - a) / 4; f.platz.array[f.n * 2 + 1] = (j - b) / 4; f.n++; }
    }
    for (const s of this.stuecke) if (s) for (const f of s) if (f) { f.m.visible = f.n > 0; f.m.geometry.instanceCount = f.n; f.platz.needsUpdate = f.n > 0; }
  }

  // Tiefe rund um das Auge in die kleine Tabelle für den Shader
  messen(x, z) {
    const L = this.lineup, W = this.wave, h = (KNOTEN - 1) / 2; for (let j = 0; j < KNOTEN; j++) { const zj = z + (j - h) * RASTER, an = this.tiefe.reihe(zj), e0 = L.eAt(x, zj); for (let i = 0; i < KNOTEN; i++) { const t = an(e0 + (i - h) * RASTER); if (i === h && j === h) this.mitte = t; this.feld[j * KNOTEN + i] = THREE.DataUtils.toHalfFloat(t); } }
    this.tTiefe.needsUpdate = true;
  }
}
