// Dünung bis zum Horizont: Linien, die von weit draußen heranlaufen. Nur Aussehen, die Physik kennt sie nicht. Beim Fahren laufen sie darum rund ums Brett und an der eigenen Welle aus.
//
// Große Linien sind die Wellen aus dem Fahrplan (lineup.js): Was man am Horizont sieht, kommt später auch an. In den Pausen zwischen den Sets laufen kleinere durch.
// Die kleineren laufen unter dem Paddler durch und heben ihn an (schwell in water.js). Über dem Riff werden sie flach, zum Fahren taugen sie nicht.
// Dazu zwei kürzere Dünungen schräg von beiden Seiten, auch vor der Welle. Sie haben ihr eigenes Tempo, sonst stünde beim Fahren alles still: Der Surfer ist genauso schnell wie seine Wellen.
// Gerechnet: Abstand und Tempo der großen (aus dem Fahrplan), Tempo der kurzen (tiefes Wasser). Geschätzt: Höhen, Breite der Kämme, wie stark sie sich um die Landspitze biegen, Richtung und Höhe der kurzen.
//
// Jede Linie ist ein langer Rücken, der aus dem flachen Wasser ragt (wie die Nachbarwellen in water.js), mit demselben Stoff wie das Wasser.
import * as THREE from 'three';
import { WAVE } from './wave.js';
import { SCHWELL } from './water.js';
import { smooth } from './profile.js';

export const DUENUNG = { weit: 1500, riese: 2.6, vorlauf: 290, breit: 17, klein: 0.55, licht: 2.6, kurz: [{ L: 58, hoch: 0.17, breit: 8.5, winkel: 27 }, { L: 34, hoch: 0.09, breit: 5, winkel: -38 }] };      // weit: so weit reichen die Linien, m. riese: so viel weiter in Nazaré, dort liegen die Wellen rund 190 m auseinander. vorlauf: so viele Sekunden plant das Line-up dafür voraus. klein: Höhe der Linien in der Pause. licht: So viel steiler sieht das Licht sie, als sie sind, sonst heben sie sich kaum ab [angepasst]. kurz: Abstand in m, Höhe (Anteil der großen), halbe Breite in m, Winkel zur großen in Grad
const GROSSE = 20, KURZE = 14, VOR = 420, NAH = 0.58, streu = (x) => { const s = Math.sin(x * 12.9898) * 43758.5453; return s - Math.floor(s); };

// Höhe einer Linie weit draußen über dem Meeresspiegel, m. Angepasst: rund 1,6-mal so hoch wie in echt. Das Bild ist mit 78 Grad sehr weit, darin schrumpft alles Ferne, und ohne das bliebe der Horizont ein Strich
// Nazaré: Dort schaut man auch von der Klippe darauf und die Wellen sind ohnehin riesig, darum nicht überhöht
export const kammhoehe = (swell, gross = false) => gross ? 0.5 * swell.hoehe : 1.0 + 1.5 * swell.hoehe;

// Die großen Linien: Platz vor der Bezugswelle (x, negativ = weiter draußen), Höhe von 0 bis 1 und eine feste Zahl je Linie. set: der Fahrplan, in der Wiederholung der von damals
export function linien(set, periode, c = WAVE.c) {
  const alle = [...set.davor, ...set.wellen].sort((a, b) => a.t0 - b.t0), o = [], dazu = (t0, hoch, klein = false) => { const x = -c * (t0 - set.bezug.t0); if (x > -DUENUNG.weit && x < VOR) o.push({ x, hoch, klein, saat: streu(t0) }); };
  alle.forEach((w, i) => {
    if (w !== set.bezug) dazu(w.t0, (0.82 + 0.18 * streu(w.t0 + 3)) * (w.zwischen ? DUENUNG.klein : 1)); const n = alle[i + 1]; if (!n) return;
    const viele = Math.round((n.t0 - w.t0) / periode) - 1; for (let k = 1; k <= viele; k++) { const t = w.t0 + ((n.t0 - w.t0) * k) / (viele + 1); dazu(t + periode * 0.22 * (streu(t) - 0.5), DUENUNG.klein * (0.75 + 0.5 * streu(t + 1)), true); }
  });
  return o.sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).slice(0, GROSSE);
}

// Eine kurze Dünung: alle L Meter eine Linie, über Grund gezählt. X, Z: Platz der Kamera über Grund. Gibt den Abstand jeder Linie zur Kamera entlang ihrer Laufrichtung zurück
export function kurze({ L, winkel }, X, Z, t) {
  const a = (winkel * Math.PI) / 180, c = Math.sqrt((9.81 * L) / (2 * Math.PI)), q = X * Math.cos(a) - Z * Math.sin(a) - c * t, n = Math.floor(q / L);
  return Array.from({ length: KURZE }, (_, j) => { const k = n + (j >> 1) * (j & 1 ? 1 : -1) + (j & 1 ? 1 : 0); return { d: k * L - q + L * 0.3 * (streu(k) - 0.5), saat: streu(k + 0.5) }; });
}

// sand: Dort laufen sie zum Strand hin aus, m hinter der Bezugswelle
const FORM = (weit, sand, aus) => /* glsl */`
  #if defined(GIPFEL) || defined(GROSS)
  #define BIEGT 0.
  #else
  #define BIEGT 1.
  #endif
  attribute vec4 ort, art;      // ort: Fußpunkt x und z, Laufrichtung x und z. art: Höhe, halbe Breite, feste Zahl, Sorte: 0 große, .3 kleine in der Pause, 1 kurze Dünung
  float ruecken_(vec2 p){
    float laengs = dot(p - ort.xy, vec2(-ort.w, ort.z)), quer = dot(p - ort.xy, ort.zw), z = uSeite * (p.y + uOz), r = distance(p, uBoard.xz), sa = art.z * 6.2832, vorn = uEnde - p.y;
    // Die großen biegen sich vor dem Riff um die Landspitze, dazu ist keine ganz gerade. Am Beachbreak gibt es keine Landspitze
    if (art.w < .5) { float v = BIEGT * max(0., uEnde + 110. - p.y), h = BIEGT * max(0., p.y - uEnde - 400.); quer -= v * v / 2600. / (1. + v / 1400.) + h * h / 9000. / (1. + h / 1400.) + 8. * sin(z / 137. + sa) + 3. * sin(z / 53. - sa * 2.); }
    else quer -= 4. * sin((laengs + uOz) / 61. + sa);
    float k = quer / art.y, e = 1. / cosh(clamp(k * .88, -9., 9.));
    // Kämme sind nie überall gleich hoch, die Gipfel wandern an ihnen entlang
    float lang = art.w < .5 ? .84 + .20 * sin(z / 118. + sa + uT * .10) + .12 * sin(z / 43. - sa * 3. - uT * .21) : max(0., .5 + .6 * sin((laengs + uOz) / 47. + sa * 5. + uT * .13));
    // Rund ums Brett und an der eigenen Welle ist Schluss, die Physik kennt sie nicht. Die kurzen dürfen näher heran und auch vor die Welle
    float frei = (art.w > .1 && art.w < .5 ? mix(smoothstep(26., 95., r), 1., uSee) * mix(${f(NAH)}, 1.3, smoothstep(70., 260., r)) * max(uSee, smoothstep(38., 105., -p.x)) : art.w < .5 ? smoothstep(26., 95., r) * mix(${f(NAH)}, 1.3, smoothstep(70., 260., r)) * max(smoothstep(38., 105., -p.x), smoothstep(30., 220., vorn)) : smoothstep(14., 48., r) * mix(1., 1.9, smoothstep(70., 240., r)) * max(smoothstep(16., 46., abs(p.x)), smoothstep(30., 120., vorn))) * (1. - smoothstep(${f(sand[0])}, ${f(sand[1])}, p.x)) * (1. - smoothstep(${f(weit * aus)}, ${f(weit)}, r));
    if (art.w < .5) lang *= 1. + (.26 * sin(z / 67. + sa * 2.3 + uT * .07) + .14 * sin(z / 29. - sa * 4. + uT * .16)) * smoothstep(90., 210., r);      // weit draußen unruhiger, sonst ist der Horizont ein Strich
    return art.x * e * e * lang * frei;
  }`;
function f(x) { return Number.isInteger(x) ? x + '.' : String(x); }

export function createDuenung(water, hoehe, { gross = false, strand = false } = {}) {
  const breit = DUENUNG.breit * (gross ? 1.5 : 1), weit = DUENUNG.weit * (gross ? DUENUNG.riese : 1), licht = DUENUNG.licht * (gross ? 0.8 : 1);
  const quer = [-2.9, -2, -1.35, -0.85, -0.42, 0, 0.36, 0.72, 1.15, 1.75, 2.6], laengs = [0]; for (let z = 0, d = 5; z < weit; d *= 1.05) { z += d; laengs.push(z); laengs.unshift(-z); }
  const nq = quer.length, nl = laengs.length, pos = new Float32Array(nq * nl * 3), ix = []; laengs.forEach((l, j) => quer.forEach((q, i) => { const o = (j * nq + i) * 3; pos[o] = q; pos[o + 2] = l; }));
  for (let j = 0; j < nl - 1; j++) for (let i = 0; i < nq - 1; i++) { const a = j * nq + i, b = a + nq; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const n = GROSSE + KURZE * DUENUNG.kurz.length, g = new THREE.InstancedBufferGeometry(), ort = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), art = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(ix); g.setAttribute('ort', ort); g.setAttribute('art', art); ort.setUsage(THREE.DynamicDrawUsage); art.setUsage(THREE.DynamicDrawUsage);
  const m0 = water.material, kopf = m0.vertexShader.slice(m0.vertexShader.indexOf('varying'), m0.vertexShader.indexOf('#ifdef FLECK'));
  const uniforms = { ...m0.uniforms, uRand: { value: 0.05 }, uWeiss: { value: 0 }, uVor: { value: 0 } }, mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp, uniforms, side: THREE.DoubleSide, defines: { ...m0.defines, NACHBAR: 1, DUENUNG: 1 },
    vertexShader: `${kopf} ${FORM(weit, strand ? [40, 120] : [90, 300], gross ? 0.2 : 0.68)}
      void main(){
        vec2 l = vec2(-ort.w, ort.z), p = ort.xy + l * position.z; float v = BIEGT * max(0., uEnde + 110. - p.y), h = BIEGT * max(0., p.y - uEnde - 400.);
        p += ort.zw * position.x * art.y * 1.5; if (art.w < .5) p.x += v * v / 2600. / (1. + v / 1400.) + h * h / 9000. / (1. + h / 1400.);      // das Netz folgt der gebogenen Linie
        float y = ruecken_(p), e = 1.5, hx = (ruecken_(p + vec2(e, 0.)) - y) / e, hz = (ruecken_(p + vec2(0., e)) - y) / e;
        vP = vec3(p.x, y, p.y); float rb = distance(p, uBoard.xz), li = mix(1., ${f(licht)}, smoothstep(16., 130., rb)); vN = normalize(vec3(-hx * li, 1., -hz * li)); vTu = normalize(vec3(-1., -hx, 0.)); vA = vec4(0., 12., 0., -110.); vM = vec3(p.x - 5. * smoothstep(0., -40., p.x) + uXt,      // Dicke und Versatz des Musters wie im flachen Wasser der Tabelle, sonst sieht man den Rand der Rücken
          uSeite * (p.y + uOz), p.x + uXt); vH = art.w < .5 && rb < uNah * .5 ? 0. : y; vF = 0.;      // ganz nah zeigt das feine Netz ums Brett die Dünung selbst (schwell in water.js)
        vW = 0.; vWs = 0.; vK = 0.; vU = 0.;
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
        gl_Position.z = min(gl_Position.z, gl_Position.w * (.9996 + .00039 * clamp((log2(max(gl_Position.w, 64.)) - 6.) / 9., 0., 1.)));
      }`, fragmentShader: m0.fragmentShader }));
  mesh.frustumCulled = false;
  // plan: Fahrplan. lineup: für die Lage am Riff. kamera: im Bild. paddler: nur, solange man im Wasser ist, er bekommt die Linien, die gerade unter ihm durchlaufen
  mesh.userData.update = (plan, lineup, kamera, t, shared, oz, paddler) => {
    const xt = shared.uXt.value, zt = shared.uOz.value, L = lineup.linien ? lineup.linien() : plan ? linien(plan, lineup.periode) : [], unter = [], mass = lineup.wave?.L ?? 1; let i = 0;      // mass: im Riesenswell ist auch die Dünung höher
    for (const { x, hoch, klein, saat } of L) {
      const h = hoehe * mass * hoch * (klein && paddler ? 1 - smooth(-14, 34, lineup.eAt(x, paddler.z)) : 1); ort.setXYZW(i, x, kamera.z, 1, 0); art.setXYZW(i++, h, breit, saat, klein ? 0.3 : 0);
      if (klein && paddler) { const v = Math.max(0, lineup.wave.ende + 110 - paddler.z); unter.push([x + xt + (v * v) / 2600 / (1 + v / 1400), h * NAH, saat, breit, Math.abs(x - paddler.p[0])]); }
    }
    unter.sort((a, b) => a[4] - b[4]); for (let k = 0; k < 2; k++) { const u = unter[k]?.[4] < 90 ? unter[k] : [0, 0, 0, 1]; for (let j = 0; j < 4; j++) SCHWELL[k][j] = u[j]; shared.uDu.value[k].fromArray(SCHWELL[k]); }
    if (!gross) for (const k of DUENUNG.kurz) { const c = Math.cos((k.winkel * Math.PI) / 180), s = -Math.sin((k.winkel * Math.PI) / 180); for (const { d, saat } of kurze(k, kamera.x + xt, kamera.z + zt, t)) { ort.setXYZW(i, kamera.x + d * c, kamera.z + d * s, c, s); art.setXYZW(i++, hoehe * mass * k.hoch, k.breit, saat, 1); } }
    g.instanceCount = i; ort.needsUpdate = art.needsUpdate = true;
  };
  return mesh;
}
