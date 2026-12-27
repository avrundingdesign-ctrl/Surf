// Die Erde auf der Startseite: eigene Zeichenfläche, eigener Renderer, nach dem Flug ganz abgebaut (weg()), damit das Spiel danach genauso schnell ist wie sonst.
// Gezeichnet wird ein einziges Dreieck über das ganze Bild. Der Shader schießt je Pixel einen Strahl auf die Kugel, so ist der Rand immer glatt und die Küste auch beim Anflug scharf.
//
// Aus Messdaten: Land, Relief des Meeresbodens und Küstenlinie (colab/erde.py). Frei gestaltet: Licht, Dunst, Wolken und die Swell-Linien.
// Die Linien sind Wellenkämme: Kreise um den Ort, an dem der Swell entsteht, wie echte Dünung. Sie laufen in Gruppen, jeder Kamm hat eigene Länge und Stärke, vor der Küste laufen sie aus.
import * as THREE from 'three';
import { hole } from './laden.js';
import { ALLE, Dreher, FERN, FLUG, IDS, ORTE, blick, flug, grad, kamera, klemm, norm, plus, punkt, skalar, swell, weich } from './welt.js';

const KAMM = 1.9, TEMPO = 1.15;                                  // Abstand der Kämme in Grad und wie schnell sie laufen, Grad/s
const SONNE = [0.50, 0.42, 0.66];                                // im Bild: rechts, oben, zum Betrachter. Links unten wird es Abend, dort steht die Liste
const VERT = 'void main(){ gl_Position = vec4(position, 1.); }';
const FRAG = /* glsl */`
precision highp float;
uniform vec3 uAuge, uRechts, uOben, uVorn, uSonne, uOrt; uniform vec2 uMitte, uGross; uniform float uBrenn, uT, uDunst, uDa, uStufe;
uniform vec3 uVon[2], uNach[2]; uniform vec4 uSwell[2];          // Stärke, Weite und wie weit er schon ist (beides rad), Phase in Kämmen
uniform sampler2D tErde, tKueste, tRausch;
const float PI = 3.14159265;
const vec3 TIEFE = vec3(.0018,.0160,.0242), WASSER = vec3(.212,.763,.630), WARM = vec3(1.,.694,.352);

vec4 karte(sampler2D t, vec2 u, vec2 dx, vec2 dy){ return textureGrad(t, u, dx, dy); }

// Die Kämme selbst. d: Weg seit der Entstehung, y: seitlich davon (beides rad), viel: wie viele Kämme je Abstand. Beim Anflug werden es immer mehr und feinere, wie wenn man echtem Swell näher kommt
vec2 kaemme(float d, float y, float quer, float phase, float viel){
  float biege = .17 * sin(y * 13. + d * 5.) + .08 * sin(y * 31. - d * 11. + 2.), ph = (d / ${(KAMM * Math.PI / 180).toFixed(5)} + biege) * viel, breit = fwidth(ph); ph -= phase * viel;
  float n = floor(ph), f = ph - n, m = quer + .5 * sin(n * 2.4);
  float z = texture(tRausch, vec2(y * .8 * sqrt(viel) + n * .377, (n + .5) * .0371)).r, satz = .5 + .5 * sin(n * .8 + 1.2 * sin(n * .31));      // z: Zufall je Kamm, wandert mit ihm. satz: Swell kommt in Gruppen
  float kraft = smoothstep(1.15, .25, abs(m) * .55 + abs(quer) * .5) * (.38 + .62 * satz) * (.45 + .75 * smoothstep(.25, .7, z)) * smoothstep(.60, .25, breit);
  // Von hinten steigt das Wasser langsam an, vorn fällt es steil ab: So sieht man, wohin es läuft
  float vor = max(breit * 1.1, .07), ab = 1. - smoothstep(.86 - vor, .86, f), auf = smoothstep(.0, .84, f); return vec2(ab * (.72 * pow(auf, 7.) + .28 * pow(auf, 2.)), ab * pow(auf, 3.) - .9 * smoothstep(.86 - vor, .9, f) * (1. - smoothstep(.9, 1., f))) * kraft;
}

// Wellenkämme eines Swells an der Stelle p. x: wie hell der Kamm, y: Neigung in Laufrichtung. lauf: Laufrichtung am Boden
vec2 duenung(int i, vec3 p, out vec3 lauf){
  vec3 S = i == 0 ? uVon[0] : uVon[1], Z = i == 0 ? uNach[0] : uNach[1]; vec4 w = i == 0 ? uSwell[0] : uSwell[1]; lauf = vec3(0.);
  if (w.x <= .001) return vec2(0.);
  float d = atan(length(cross(p, S)), dot(p, S)); if (d > w.y * 1.02 || d < .02) return vec2(0.);
  lauf = normalize(p * dot(p, S) - S);
  vec3 e = normalize(Z - S * dot(Z, S)), q = cross(S, e); float a = atan(dot(p, q), dot(p, e)), quer = sin(d) * a / .19;      // quer: seitlich vom Weg, 1 = Rand
  if (abs(quer) > 1.5) return vec2(0.);
  float y = sin(d) * a, umriss = smoothstep(.12, .46, d / w.y) * smoothstep(1., .94, d / w.y) * smoothstep(w.z, w.z - .10, d) * w.x, h = fract(uStufe);
  vec2 k = kaemme(d, y, quer, w.w, exp2(floor(uStufe))); if (h > .01) k = mix(k, kaemme(d, y, quer, w.w, exp2(floor(uStufe) + 1.)), h); return k * umriss;
}

// Wolken beim Anflug: drei Schichten, durch die man hindurchfällt. x: wie dicht, y: wie hell
float bausch(vec2 u, float g){ return textureGrad(tRausch, u, vec2(g, 0.), vec2(0., g)).r * .58 + textureGrad(tRausch, u * 4.3 + .2, vec2(g * 4.3, 0.), vec2(0., g * 4.3)).g * .28 + textureGrad(tRausch, u * 17., vec2(g * 17., 0.), vec2(0., g * 17.)).g * .14; }
vec2 wolken(vec3 dir, float unten){
  vec3 o = normalize(vec3(uOrt.z, 0., -uOrt.x)), n = cross(uOrt, o); float dicht = 0., hell = 0.; vec2 zurSonne = normalize(vec2(dot(uSonne, o), dot(uSonne, n)) + 1e-4);
  for (int i = 0; i < 3; i++){
    float k = float(i), r = 1.018 + .026 * k, b = dot(uAuge, dir), c = dot(uAuge, uAuge) - r * r, D = b * b - c; if (D < 0.) continue;
    float t = c < 0. ? -b + sqrt(D) : -b - sqrt(D); if (t < 0. || t > unten) continue;
    vec3 p = uAuge + dir * t; vec2 u = vec2(dot(p, o), dot(p, n)) * (2.7 - .5 * k) + k * .37 + vec2(.11, .23); float g = t / uBrenn * 3.4, x = bausch(u, g), l = clamp(.55 + 3.2 * (x - bausch(u + zurSonne * .022, g)), 0., 1.);
    float w = smoothstep(.70 - .50 * uDunst + .05 * k, .92 - .42 * uDunst + .05 * k, x) * smoothstep(0., .05, t) * smoothstep(.0, .12, uDunst) * .92; hell = mix(l, hell, dicht / max(dicht + (1. - dicht) * w, 1e-3)); dicht += (1. - dicht) * w;
  }
  return vec2(dicht, hell);
}

void main(){
  vec2 s = gl_FragCoord.xy - uMitte, bild = gl_FragCoord.xy / uGross; vec3 dir = normalize(uRechts * s.x + uOben * s.y + uVorn * uBrenn);
  float b = dot(uAuge, dir); vec3 nah = uAuge - dir * b; float h = length(nah), rand = max(-b, 1e-4) / uBrenn, deck = b < 0. ? clamp((1. - h) / rand + .5, 0., 1.) : 0.;
  // Hintergrund: dieselbe Tiefe wie im Menü, zur Sonne hin eine Spur heller. Darüber der dünne Dunstrand
  vec3 L = nah / max(h, 1e-4); float tag = smoothstep(-.45, .75, dot(L, uSonne)), zur = pow(clamp(dot(L, uSonne), 0., 1.), 3.), ueber = max(h - 1., 0.);
  vec3 grund = TIEFE * (.55 + .75 * bild.y) + vec3(.004,.030,.036) * exp(-ueber * 2.6) * tag;
  vec3 luft = mix(WASSER * vec3(.75,.80,1.05), WARM, zur * .60); vec3 farbe = grund + luft * tag * (exp(-ueber / .0085) * .46 + exp(-ueber / .040) * .075);
  float boden = 1e3;
  if (deck > 0. || b < 0.) {
    float t = -b - sqrt(max(b * b - dot(uAuge, uAuge) + 1., 0.)); boden = h < 1. ? t : 1e3;
    vec3 p = normalize(uAuge + dir * t); vec2 u = vec2(atan(-p.z, p.x) / (2. * PI) + .5, .5 - asin(clamp(p.y, -1., 1.)) / PI), dx = dFdx(u), dy = dFdy(u); dx.x -= round(dx.x); dy.x -= round(dy.x);
    vec2 T = vec2(4096., 2048.); float fein = max(max(length(dx * T), length(dy * T)), 1e-4);
    float k = karte(tKueste, u, dx, dy).r - .5, landig = clamp(k / max(fein * .5 / 6. * .75, .012) + .5, 0., 1.);
    // Beiderseits der Küste ein Stück weiter innen ablesen, sonst mischt das Bild dort Land und Meer
    vec2 e = 1.5 / T, g = vec2(texture(tKueste, u + vec2(e.x, 0.)).r - texture(tKueste, u - vec2(e.x, 0.)).r, texture(tKueste, u + vec2(0., e.y)).r - texture(tKueste, u - vec2(0., e.y)).r); g = length(g) > .02 ? normalize(g) / T : vec2(0.);
    float nahK = smoothstep(.30, .0, abs(k)), schub = max(1.7 - abs(k) * 12., 0.) * nahK; vec3 meer = karte(tErde, u - g * schub, dx, dy).rgb, land = karte(tErde, u + g * schub, dx, dy).rgb;
    float mu = max(dot(p, -dir), 0.), sonne = dot(p, uSonne), licht = smoothstep(-.18, .95, sonne);

    // Meer: Kabbel aus Rauschen, darauf die Kämme der Dünung. Beides neigt die Fläche, daraus kommt das Glitzern
    vec3 o = normalize(vec3(p.z, 0., -p.x) + vec3(0., 0., 1e-5)), no = cross(p, o); vec2 uv = vec2(u.x * 2., u.y);
    vec2 r1 = texture(tRausch, uv * 40. + uT * vec2(.0016, .0010)).bg - .5, r2 = texture(tRausch, uv * 93. - uT * vec2(.0031, .0019)).gb - .5; float glatt = 1. - smoothstep(.0, .75, uDunst);
    vec3 l0, l1; vec2 d0 = duenung(0, p, l0), d1 = duenung(1, p, l1); float frei = smoothstep(-.02, -.30, k); d0 *= frei; d1 *= frei;
    vec3 schraeg = (l0 * d0.y + l1 * d1.y) * .20, N = normalize(p - schraeg), Nk = normalize(p + (o * (r1.x + r2.x) + no * (r1.y + r2.y)) * .045 * glatt - schraeg);
    vec3 H = normalize(uSonne - dir); float nh = max(dot(N, H), 0.), nk = max(dot(Nk, H), 0.), hof = smoothstep(-.05, .35, sonne);
    vec3 cm = meer * (.12 + 1.30 * licht) + meer * (dot(N, uSonne) - sonne) * 2.4 * licht;      // Seite des Kamms zur Sonne hell, die andere dunkel
    vec4 korn = texture(tRausch, uv * 5.); float funkel = pow(korn.a, 14.) * (.35 + .65 * sin(uT * 1.7 + korn.b * 40.)) * pow(nh, 34.) * smoothstep(.12, .0, uDunst + .25 * uStufe);      // einzelne Blitze, nur auf der Karte
    cm += hof * (vec3(.42,.72,.70) * pow(nh, 8.) * .030 + vec3(.14,.60,.58) * pow(nk, 60.) * .11 + vec3(.32,.86,.76) * pow(nk, 320.) * .08 + vec3(.66,.88,.70) * max(funkel, 0.) * .9);      // Nur die Blitze sind fast weiß: Rot auf dunklem Wasser gibt graue Flecken
    cm += mix(WASSER, vec3(.86,.95,.86), .45) * (d0.x + d1.x) * (.050 + .52 * licht);
    vec3 cl = land * (.035 + 1.25 * pow(licht, 1.15)) * mix(vec3(.80,.92,1.05), vec3(1.10,1.0,.86), licht);
    vec3 c = mix(cm, cl, landig);

    // Luft über dem Boden, zum Rand hin immer mehr
    float weg = 1. - exp(-.070 / (mu + .050)), tagP = smoothstep(-.30, .70, sonne), zurP = pow(clamp(sonne, 0., 1.), 3.) * (1. - mu);
    c = mix(c, mix(WASSER * vec3(.42,.52,.72), WARM * .62, zurP * .32) * tagP, weg * .72); c = mix(c, TIEFE * .8, (1. - tagP) * .55);
    farbe = mix(farbe, c, deck);
  }
  if (uDunst > 0.) {
    vec3 SCHATTEN = vec3(.13,.29,.33), LICHT = vec3(.96,.90,.76); vec2 w = wolken(dir, boden); farbe = mix(farbe, mix(SCHATTEN, LICHT, w.y * .8 + .2 * bild.y), w.x);
    // Mitten in der Wolke: Schwaden, die auf einen zukommen. So bleibt das Bild stehen, bis das Spiel da ist
    float zu = smoothstep(.55, 1., uDunst); if (zu > 0.) {
      vec2 v = s / uGross.y; float q = uDunst * 1.6, x = 0.; for (int i = 0; i < 2; i++) { float f = fract(q * .5 + .5 * float(i)), g = mix(1.15, .42, f); x += bausch(v * g + float(i) * .37 + .1, g / uGross.y) * (1. - abs(2. * f - 1.)); }
      float l = clamp(.16 + .42 * bild.y + .22 * bild.x + 1.7 * (x - .50), 0., 1.); farbe = mix(farbe, mix(SCHATTEN, LICHT * vec3(.84,.88,.90), l * l * (3. - 2. * l)), zu);
    }
  }
  farbe = farbe / (1. + max(max(farbe.r, max(farbe.g, farbe.b)) - .55, 0.) * .55);      // helle Stellen weich auslaufen lassen
  farbe = mix(farbe * 12.92, 1.055 * pow(max(farbe, 0.), vec3(1. / 2.4)) - .055, step(.0031308, farbe));
  farbe += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;      // gegen Streifen im Verlauf
  gl_FragColor = vec4(mix(vec3(.0235,.1333,.1686), farbe, uDa), 1.);
}`;

// Rauschen, das sich nahtlos wiederholt: r und g weich in mehreren Lagen, b fein, a jeder Punkt für sich
function rauschen(n = 256) {
  const d = new Uint8Array(n * n * 4); let s = 7; const wurf = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const lage = (f) => { const g = Float32Array.from({ length: f * f }, wurf), o = new Float32Array(n * n), w = (x) => x * x * (3 - 2 * x); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x / n * f, Y = y / n * f, i = Math.floor(X), j = Math.floor(Y), u = w(X - i), v = w(Y - j), a = (p, q) => g[(q % f) * f + (p % f)]; o[y * n + x] = (a(i, j) * (1 - u) + a(i + 1, j) * u) * (1 - v) + (a(i, j + 1) * (1 - u) + a(i + 1, j + 1) * u) * v; } return o; };
  const kanal = (k, lagen) => { const o = new Float32Array(n * n); let sum = 0; lagen.forEach((f, i) => { const g = 0.55 ** i, L = lage(f); sum += g; for (let j = 0; j < o.length; j++) o[j] += L[j] * g; }); let lo = 1e9, hi = -1e9; for (const x of o) { lo = Math.min(lo, x); hi = Math.max(hi, x); } for (let j = 0; j < o.length; j++) d[j * 4 + k] = 255 * (o[j] - lo) / (hi - lo); };
  kanal(0, [4, 8, 16, 32, 64]); kanal(1, [4, 8, 16, 32, 64]); kanal(2, [32, 64, 128]); kanal(3, [256]);
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
async function bild(datei, farbig, renderer) {
  const b = await hole(datei); if (!b) throw new Error(datei + ' fehlt'); const a = URL.createObjectURL(new Blob([b], { type: 'image/webp' })), i = new Image(); i.src = a;
  try { await i.decode(); } finally { URL.revokeObjectURL(a); }
  const t = new THREE.Texture(i); t.flipY = false; t.colorSpace = farbig ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; renderer.initTexture(t); i.src = ''; return t;
}

export class Globus {
  // el: hier hinein kommt die Zeichenfläche. wahl: { id, nah } wie ersteWahl in welt.js. still: „weniger Bewegung" im System
  constructor(el, { wahl, still = false, beiMarke = () => {}, beiZeig = () => {}, beiGriff = () => {}, name = (id) => ORTE[id].name }) {
    this.el = el; this.still = still; this.T = 0; this.letztes = 0; this.bilder = 0; this.lauf = 0; this.fl = null; this.da = 0; this.faul = 0; this.tun = { beiMarke, beiZeig, beiGriff };
    this.canvas = document.createElement('canvas'); this.canvas.className = 'erde'; this.canvas.setAttribute('aria-hidden', 'true'); this.grob = 1; this.uhr = { n: 0, s: 0, vor: 0 }; el.prepend(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance' }); this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    const v = () => ({ value: new THREE.Vector3() }), paar = (f) => ({ value: [f(), f()] });
    this.u = { uAuge: v(), uRechts: v(), uOben: v(), uVorn: v(), uSonne: v(), uOrt: v(), uMitte: { value: new THREE.Vector2() }, uGross: { value: new THREE.Vector2() }, uBrenn: { value: 1 }, uT: { value: 0 }, uDunst: { value: 0 }, uStufe: { value: 0 }, uDa: { value: 0 }, uVon: paar(() => new THREE.Vector3(1, 0, 0)), uNach: paar(() => new THREE.Vector3(0, 0, 1)), uSwell: paar(() => new THREE.Vector4(0, 1, 0, 0)), tErde: { value: null }, tKueste: { value: null }, tRausch: { value: rauschen() } };
    this.stoff = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
    this.form = new THREE.BufferGeometry(); this.form.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const m = new THREE.Mesh(this.form, this.stoff); m.frustumCulled = false; this.szene = new THREE.Scene(); this.szene.add(m); this.kam = new THREE.Camera();
    // Marken: Punkt und Name als Schrift über dem Bild. Die Liste daneben tut dasselbe, darum hier ohne Tastatur
    this.marken = document.createElement('div'); this.marken.className = 'marken'; this.marken.setAttribute('aria-hidden', 'true'); el.append(this.marken);
    this.orte = IDS.map((id) => { const k = document.createElement('button'); k.type = 'button'; k.tabIndex = -1; k.innerHTML = '<i></i><span></span>'; k.lastChild.textContent = name(id); k.addEventListener('click', () => this.tun.beiMarke(id)); this.marken.append(k); return { id, k, p: punkt(ORTE[id].breite, ORTE[id].laenge), x: null }; });
    this.swells = [{ id: null, an: 0, soll: 0, front: 0, ph: 0 }, { id: null, an: 0, soll: 0, front: 0, ph: 0 }];
    const start = wahl.id === 'uebung' ? [24, -6] : blick(wahl.id); this.dreher = new Dreher(...start); this.nah = wahl.nah && !still ? 1 : 0; if (this.nah) this.dreher.setze([ORTE[wahl.id].breite, ORTE[wahl.id].laenge]);
    this.gewaehlt = null; this.sucht = 0; this.waehle(wahl.id); if (wahl.id === 'uebung') this.dreher.treibt = !still;
    this.horche(); this.passe(); this.schritt = this.schritt.bind(this);
  }
  // Holt die Bilder und beginnt zu zeichnen
  async lade() { const [a, b] = await Promise.all([bild('erde.webp', true, this.renderer), bild('erde-kueste.webp', false, this.renderer)]); if (this.ab) { a.dispose(); b.dispose(); return; } this.u.tErde.value = a; this.u.tKueste.value = b; this.fertig = true; this.wach(); }

  horche() {
    const c = this.canvas; let x = 0, y = 0, t = 0, weit = 0; this.ab1 = new AbortController(); const o = { signal: this.ab1.signal };
    c.addEventListener('pointerdown', (e) => { if (e.button || this.fl) return; try { c.setPointerCapture(e.pointerId); } catch { /* schon wieder losgelassen */ } this.dreher.greif(); this.nah = 0; this.dreher.treibt = false; x = e.clientX; y = e.clientY; t = e.timeStamp; weit = 0; c.classList.add('greift'); this.tun.beiGriff(); this.wach(); }, o);
    c.addEventListener('pointermove', (e) => { if (!this.dreher.haelt) return; const k = 57.3 / this.radius, dt = (e.timeStamp - t) / 1000, dx = e.clientX - x, dy = e.clientY - y; if (!dx && !dy) return; weit += Math.abs(dx) + Math.abs(dy); this.dreher.zieh(dy * k, -dx * k / Math.max(0.35, Math.cos(this.dreher.b / 57.3)), dt); x = e.clientX; y = e.clientY; t = e.timeStamp; this.wach(); }, o);
    const los = (e) => { if (!this.dreher.haelt) return; this.dreher.los(this.still ? 1 : (e.timeStamp - t) / 1000); c.classList.remove('greift'); this.wach(); }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(n, los, o);
    this.beob = new ResizeObserver(() => { this.passe(); this.wach(); this.schritt(performance.now(), true); }); this.beob.observe(this.el);
    c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); }, o); c.addEventListener('webglcontextrestored', () => { this.fertig = false; this.lade().catch(() => {}); }, o);      // die Bilder liegen nur auf der Grafikkarte
  }
  passe() {
    const w = this.el.clientWidth || innerWidth, h = this.el.clientHeight || innerHeight, schmal = w < 760, dicht = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (w * h))) * this.grob; this.w = w; this.h = h; this.dicht = dicht;
    this.renderer.setPixelRatio(dicht); this.renderer.setSize(w, h, false); this.radius = schmal ? 0.62 * w : Math.min(0.57 * h, 0.40 * w); this.mitte = schmal ? [0.62 * w, 0.30 * h] : [Math.max(0.685 * w, w - 1.06 * this.radius), 0.585 * h]; this.brenn = this.radius * Math.sqrt((1 + FERN) ** 2 - 1);
  }

  // Schafft die Grafikkarte beim Drehen keine 50 Bilder, wird gröber gezeichnet. Bringt das nichts (der Browser zeigt selbst nur 30), geht es zurück zur vollen Feinheit
  pruefe(dt, regt) {
    const u = this.uhr; if (!regt || u.fest || dt > 0.09) { u.n = u.s = 0; return; } u.s += dt; if (++u.n < 40) return; const m = u.s / u.n; u.n = u.s = 0; if (m < 0.02) return;
    if (u.vor && m > u.vor * 0.88) { this.grob = Math.min(1, this.grob / 0.72); u.fest = true; } else { u.vor = m; if (this.grob * 0.72 < 0.5) u.fest = true; else this.grob *= 0.72; } this.passe();
  }

  // Dreht zum Spot und schickt seinen Swell los. ohne Ort (Übungswelle) bleibt die Erde, wo sie ist
  waehle(id) { this.gewaehlt = id; for (const o of this.orte) o.k.classList.toggle('an', o.id === id); this.zeige(id); }
  zeige(id) { for (const o of this.orte) o.k.classList.toggle('vor', o.id === id); if (ORTE[id]) { this.dreher.treibt = false; if (this.nah || !this.dreher.haelt) this.dreher.zu(blick(id)); if (this.still) this.dreher.setze(this.dreher.ziel); this.laufe(id); } this.wach(); }
  laufe(id) {
    if (this.swells[0].id === id && this.swells[0].soll) return; const alt = this.swells[1].id === id ? this.swells[1] : null; this.swells.reverse(); const s = this.swells[0]; this.swells[1].soll = 0;
    if (!alt) Object.assign(s, { id, an: 0, front: this.still ? 9 : 0, ph: 0, ...swell(id) }); s.soll = 1;
  }

  wach() { this.faul = 0; if (!this.lauf && this.fertig && !this.ab) { this.letztes = 0; this.lauf = requestAnimationFrame(this.schritt); } }
  // Ein Bild. Dreht sich nichts, reichen den Swell-Linien 30 Bilder je Sekunde, und bei „weniger Bewegung" steht das Bild ganz
  schritt(jetzt, sofort) {
    if (!this.fertig || this.ab) return; if (!sofort) this.lauf = requestAnimationFrame(this.schritt); const dt = this.letztes ? klemm((jetzt - this.letztes) / 1000, 0, 0.1) : 1 / 60, regt = this.fl || this.dreher.bewegt || this.da < 1 || this.nah > 0;
    if (!regt && !sofort && this.letztes && jetzt - this.letztes < 31) return; if (!sofort) this.pruefe(dt, regt); this.letztes = jetzt;
    this.T += dt; this.da = this.still ? 1 : Math.min(1, this.da + dt / 0.9); this.dreher.step(dt); if (this.nah > 0) this.nah = this.nah < 0.002 ? 0 : this.nah * Math.exp(-dt / 0.42);
    // Bei der Übungswelle läuft der Swell zu dem Spot, der gerade vorn liegt
    if (this.gewaehlt === 'uebung' && !this.fl && (this.T > this.sucht || !this.sucht)) { this.sucht = this.T + 0.5; const v = punkt(this.dreher.b, this.dreher.l), n = this.orte.map((o) => { const [b, l] = blick(o.id); return { id: o.id, x: skalar(v, punkt(b, l)) }; }).sort((a, b) => b.x - a.x)[0]; if (n.x > 0.55) this.laufe(n.id); else this.swells[0].soll = 0; }
    for (const [i, s] of this.swells.entries()) {
      s.an += (s.soll - s.an) * (this.still ? 1 : 1 - Math.exp(-dt / (s.soll ? 0.5 : 0.35))); if (!s.id) continue; const D = s.weite * Math.PI / 180; if (!this.still) { s.ph += dt * TEMPO / KAMM; s.front += dt * (0.16 + 0.5 * Math.max(0, 1 - s.front / D)); }
      this.u.uVon.value[i].fromArray(s.von); this.u.uNach.value[i].fromArray(s.nach); this.u.uSwell.value[i].set(s.an < 0.004 ? 0 : s.an * (this.gewaehlt === 'uebung' ? 0.75 : 1), D, s.front, s.ph);
    }
    let K, brenn = this.brenn, [mx, my] = this.mitte, dunst = 0;
    if (this.fl) {
      const f = this.fl; f.u = Math.min(1, f.u + dt / FLUG); K = flug(f.id, f.von, f.u); dunst = K.dunst; const z = weich(0, 0.8, f.u); mx += (0.60 * this.w - mx) * z; my += (0.52 * this.h - my) * z; brenn *= 1 + (Math.min(1, 1.15 * this.h / brenn) - 1) * weich(0.1, 1, f.u);
      if (f.u >= 1 && !f.fertig) { f.fertig = true; f.ok(); }
    } else K = kamera(punkt(this.dreher.b, this.dreher.l), FERN * (1 - 0.62 * weich(0, 1, this.nah)));
    const u = this.u; for (const [n, k] of [['uAuge', 'auge'], ['uRechts', 'rechts'], ['uOben', 'oben'], ['uVorn', 'vorn']]) u[n].value.fromArray(K[k]);
    if (!this.fl) this.sonne = norm(plus(plus(plus([0, 0, 0], K.rechts, SONNE[0]), K.oben, SONNE[1]), K.vorn, -SONNE[2])); u.uSonne.value.fromArray(this.sonne);      // die Sonne steht zum Betrachter fest, im Flug zur Erde
    u.uBrenn.value = brenn * this.dicht; u.uMitte.value.set(mx * this.dicht, (this.h - my) * this.dicht); u.uGross.value.set(this.canvas.width, this.canvas.height); u.uT.value = this.T; u.uDunst.value = dunst; u.uStufe.value = this.fl ? klemm(Math.log2(FERN / K.weg) * 0.9 - 0.5, 0, 6) : 0; u.uDa.value = weich(0, 1, this.da); if (this.fl) u.uOrt.value.fromArray(this.swells[0].nach);
    this.setzeMarken(K, brenn, mx, my, dunst, regt); this.renderer.render(this.szene, this.kam); this.bilder++;
    if (this.still && !regt && this.faul++ > 2) { cancelAnimationFrame(this.lauf); this.lauf = 0; }
  }
  setzeMarken(K, brenn, mx, my, dunst, regt) {
    for (const o of this.orte) {
      const v = plus(o.p, K.auge, -1), t = skalar(v, K.vorn), x = mx + brenn * skalar(v, K.rechts) / t, y = my - brenn * skalar(v, K.oben) / t, vorn = -skalar(norm(v), o.p), an = t > 0 ? weich(0.06, 0.30, vorn) * (1 - weich(0.1, 0.5, dunst)) * weich(0.3, 1, this.da) * (this.fl ? (o.id === this.fl.id ? 1 : 1 - weich(0, 0.2, this.fl.u)) : 1) : 0;
      const st = o.k.style; st.opacity = an.toFixed(3); st.visibility = an < 0.02 ? 'hidden' : 'visible'; if (an >= 0.02) st.transform = regt ? `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)` : `translate(${Math.round(x)}px,${Math.round(y)}px)`; o.x = an < 0.5 ? null : [x, y];
    }
  }

  // Fliegt zum Spot, fertig ist es mitten in den Wolken
  flieg(id) { this.waehle(id); const v = grad(punkt(this.dreher.b, this.dreher.l)); this.dreher.setze(v); this.nah = 0; return new Promise((ok) => { this.fl = { id, von: v, u: 0, ok }; this.wach(); }); }
  // Das letzte Bild als Adresse, zum Weiterzeigen ohne Grafikkarte
  async standbild(breite = 960) {
    const a = document.createElement('canvas'), g = a.getContext('2d'); a.width = breite; a.height = Math.round(breite * this.h / this.w); this.renderer.render(this.szene, this.kam); g.drawImage(this.canvas, 0, 0, a.width, a.height); const b = await new Promise((r) => a.toBlob(r, 'image/jpeg', 0.9)); return b && URL.createObjectURL(b);
  }
  weg() {
    if (this.ab) return; this.ab = true; cancelAnimationFrame(this.lauf); this.ab1.abort(); this.beob.disconnect(); for (const k of ['tErde', 'tKueste', 'tRausch']) this.u[k].value?.dispose();
    this.form.dispose(); this.stoff.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.canvas.remove(); this.marken.remove(); this.canvas.width = this.canvas.height = 0;
  }
}
