// Wasser auf der Linse: Nach Sturz und Duckdive läuft erst ein Film ab, dann hängen Tropfen im Bild, die es brechen, nach unten laufen,
// zusammenlaufen und nach ein paar Sekunden weg sind. Nur Aussehen, nach Augenmaß gesetzt und nicht gerechnet.
//
// Naesse ist das Modell ohne Bild (testbar), Linse zeichnet es:
//   1. Film und Tropfen kommen als weiche Hügel in ein kleines Höhenbild. Wo sich Hügel überlappen, wachsen sie von selbst zusammen
//   2. das fertige Bild wird in eine Textur kopiert, samt verkleinerter Stufen für die Unschärfe
//   3. ein bildfüllendes Dreieck legt es dort, wo es nass ist, gebrochen darüber. Trockene Stellen bleiben unberührt und scharf
// Ist alles trocken, passiert nichts davon.
// Maße: x von der Bildmitte aus, y von unten, beides in Bildhöhen. So sieht es bei jeder Auflösung und jedem Fenster gleich aus.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './profile.js';

export const LINSE = {
  // so viele Tropfen: groß, mittel, klein. film: bis er abgelaufen ist, s. leben: danach trocknet ein Tropfen weg, s
  sturz: { gross: 7, mittel: 9, klein: 9, film: 1.15, leben: [2.2, 5.6], schwund: 1.0 },
  duck: { gross: 2, mittel: 6, klein: 6, film: 0.65, leben: [0.9, 2.4], schwund: 0.7 },
  nippen: { gross: 0, mittel: 2, klein: 4, film: 0.35, leben: [0.5, 1.4], schwund: 0.5 },      // nur das Auge war kurz unter Wasser, ohne zu tauchen
  spritzer: { gross: 1, mittel: 4, klein: 6, film: 0, leben: [0.7, 2.0], schwund: 0.6 },       // Kabbelwelle ins Gesicht
  r: { gross: [0.036, 0.062], mittel: [0.015, 0.028], klein: [0.007, 0.012] },                 // Halbmesser
  haftung: 0.034,        // größere Tropfen laufen, kleinere bleiben kleben
  zug: 9, schnell: 0.55, // Tempo je Übergröße, 1/s, und höchstens, Bildhöhen je s
  mitte: [0.27, 0.27],   // Halbachsen der Bildmitte (Anteil der Breite, der Höhe), die weitgehend frei bleibt
};
const PLATZ = 200, WELLE = [[0.13, 4.1], [0.08, 9.7], [0.03, 19.0]];      // Zipfel an der Kante des Films: Höhe und Zahl. Dieselben im Shader

export class Naesse {
  constructor(zufall = Math.random) { this.z = zufall; this.neu(); }
  neu() { Object.assign(this, { tropfen: [], film: 0, filmT: 0, filmD: 1, phase: [0, 0, 0], drunter: false, sturz: false, tiefste: 0, altNass: 0, zeit: 0, a: this.a ?? 1.6, letztes: null }); }
  get nass() { return this.film > 0 || this.tropfen.length > 0; }
  zw([a, b]) { return a + (b - a) * this.z(); }

  // Kante des ablaufenden Films an der Stelle x: darunter ist noch alles voll Wasser
  get basis() { return 1.3 - 1.66 * clamp(this.filmT / this.filmD) ** 1.4; }
  kante(x) { let y = this.basis; WELLE.forEach(([h, n], i) => { y += h * Math.sin(x * n + this.phase[i]); }); return y; }

  // unter: Auge unter Wasser, 0 bis 1. tief: so tief taucht man, unten: gestürzt und durchgewirbelt, nass: Kabbelwelle im Gesicht, a: Breite durch Höhe, g: wohin Wasser auf dem Glas läuft [x, y]
  step(dt, { unter = 0, tief = 0, unten = false, nass = 0, a = this.a, g = [0, -1] } = {}) {
    this.a = a; this.zeit += dt;
    if (unter > 0.5) { if (!this.drunter) Object.assign(this, { drunter: true, sturz: false, tiefste: 0 }); this.sturz ||= unten; this.tiefste = Math.max(this.tiefste, tief); if (unter > 0.9) this.tropfen.length = 0; }
    else if (this.drunter) { this.drunter = false; this.auftauchen(this.sturz ? 'sturz' : this.tiefste > 0.3 ? 'duck' : 'nippen'); }
    if (this.drunter || (unter > 0 && !this.filmT)) { this.film = Math.max(this.film, smooth(0, 0.6, unter)); this.filmT = 0; }
    else if (this.film > 0) { this.filmT += dt; if (this.filmT >= this.filmD) this.film = this.filmT = 0; }
    if (nass > this.altNass + 0.05 && unter < 0.5) this.streuen('spritzer', clamp(nass, 0.4, 1.3)); this.altNass = nass;
    if (this.tropfen.length) this.laufen(dt, g);
  }
  auftauchen(art) { this.letztes = art; this.film = 1; this.filmT = 0; this.filmD = LINSE[art].film; this.phase = [0, 1, 2].map(() => this.z() * 6.283); this.tropfen.length = 0; this.streuen(art); }

  // Tropfen verteilen. Wo noch Film steht, erscheinen sie erst, wenn seine Kante vorbei ist
  streuen(art, menge = 1) {
    const L = LINSE[art]; this.letztes = art;
    for (const [n, frei] of [['gross', 0], ['mittel', 0.22], ['klein', 0.5]]) for (let i = 0; i < Math.round(L[n] * menge); i++) {
      let x = 0, y = 0, drin = true; const hoch = n === 'gross' ? 0.75 : 1;                      // die großen eher oben, sie laufen ja noch
      for (let k = 0; k < 12 && drin; k++) { x = (this.z() - 0.5) * this.a * 1.02; y = this.z() ** hoch; drin = this.inMitte(x, y) && this.z() > frei; }
      if (drin) continue; this.neuer(x, y, this.zw(LINSE.r[n]), this.zw(L.leben) * (this.inMitte(x, y) ? 0.55 : 1), L.schwund, L.film > 0);
    }
  }
  inMitte(x, y) { return (x / (LINSE.mitte[0] * this.a)) ** 2 + ((y - 0.5) / LINSE.mitte[1]) ** 2 < 1; }
  neuer(x, y, r, leben, schwund, wartet = false) {
    if (this.tropfen.length >= 60) return null; const z = this.z, d = { x, y, r, soll: r, v: 0, t: 0, k: 0, leben, schwund, wartet, samen: z() * 100, lang: 1 + 0.15 * z(), weg: 0, naechste: 0.03 + 0.05 * z(), spur: [], beulen: [] };
    if (r > 0.012) for (let i = 0; i < (r > 0.03 ? 3 : 2); i++) { const w = z() * 6.283, e = 0.35 + 0.35 * z(); d.beulen.push([Math.cos(w) * e, Math.sin(w) * e, 0.55 + 0.35 * z()]); }      // unregelmäßiger Umriss
    this.tropfen.push(d); return d;
  }

  laufen(dt, g) {
    const T = this.tropfen, gl = Math.hypot(...g) || 1, unten = [g[0] / gl, g[1] / gl];
    for (let i = T.length - 1; i >= 0; i--) {
      const d = T[i]; if (d.wartet) { if (this.film > 0 && this.kante(d.x) > d.y) continue; d.wartet = false; }
      d.t += dt; d.k = smooth(0, 0.14, d.t) * (1 - smooth(d.leben, d.leben + d.schwund, d.t)); d.r += (d.soll - d.r) * (1 - Math.exp(-dt / 0.10));
      // Frisch nass gleitet es leichter. Danach geht es ruckweise: hängen bleiben, losreißen
      const halt = LINSE.haftung * lerp(0.62, 1, clamp(d.t / 1.4)), ruck = 0.25 + 1.1 * (0.5 + 0.5 * Math.sin(d.t * 2.1 + d.samen) * Math.sin(d.t * 5.3 + d.samen * 3)), ziel = Math.min(LINSE.schnell, LINSE.zug * Math.max(0, d.r - halt) * ruck) * Math.min(1, gl);
      d.v += (ziel - d.v) * (1 - Math.exp(-dt / 0.12)); const s = d.v * dt, q = 0.35 * Math.sin(d.y * 19 + d.samen) + 0.2 * Math.sin(d.y * 47 + d.samen * 2); d.x += (unten[0] - unten[1] * q) * s; d.y += (unten[1] + unten[0] * q) * s;
      // Unterwegs lässt er eine nasse Spur und kleine Perlen zurück und wird dabei kleiner
      if (s > 0) { d.weg += s; const l = d.spur[0]; if (!l || Math.hypot(l[0] - d.x, l[1] - d.y) > 0.4 * d.r) { d.spur.unshift([d.x, d.y, d.r, 0]); if (d.spur.length > 7) d.spur.pop(); }
        if (d.weg > d.naechste) { d.weg = 0; d.naechste = 0.04 + 0.07 * this.z(); const r = d.r * (0.12 + 0.13 * this.z()); if (this.neuer(d.x - unten[0] * d.r * 1.9 + (this.z() - 0.5) * 0.5 * d.r, d.y - unten[1] * d.r * 1.9, r, Math.min(0.5 + 1.1 * this.z(), Math.max(0.15, d.leben + d.schwund - d.t - 0.5)), 0.5)) d.soll = Math.cbrt(Math.max(1e-9, d.soll ** 3 - 6 * r ** 3)); } }
      for (const p of d.spur) p[3] += dt; while (d.spur.length && d.spur.at(-1)[3] > 0.9) d.spur.pop();
      if (d.t > d.leben + d.schwund || d.y < -1.6 * d.r || d.y > 1 + 2 * d.r || Math.abs(d.x) > this.a / 2 + 2 * d.r) T.splice(i, 1);
    }
    // Berühren sich zwei, zieht der größere den kleineren zu sich und nimmt ihn auf
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
      let a = T[i], b = T[j]; if (a.wartet || b.wartet) continue; const w = Math.hypot(a.x - b.x, a.y - b.y), nah = a.r + b.r; if (w > 0.85 * nah) continue; if (b.soll > a.soll) [a, b] = [b, a];
      if (w < 0.55 * a.r || w < 1e-4) { a.soll = Math.min(0.085, Math.cbrt(a.soll ** 3 + b.soll ** 3)); T.splice(T.indexOf(b), 1); this.vereint = (this.vereint ?? 0) + 1; i = -1; break; }
      const zieh = Math.min(1, dt * 7); b.x += (a.x - b.x) * zieh; b.y += (a.y - b.y) * zieh;
    }
  }

  // Alle Hügel in ein Feld schreiben, je acht Zahlen: Ort, Halbmesser, Höhe, dann Längsrichtung, Streckung und wie viel davon nur nasse Spur ist. Gibt die Anzahl zurück
  fuellen(aus) {
    let n = 0; const dazu = (x, y, r, k, rx, ry, lang, spur) => { if (n < PLATZ && k > 0.01) aus.set([x, y, r, k, rx, ry, lang, spur], n++ * 8); };
    for (const d of this.tropfen) {
      if (d.k <= 0) continue; const fein = clamp(d.r / 0.016, 0.5, 1), R = d.r * 1.5, l = d.lang + Math.min(0.35, d.v * 1.3);      // Unscharfes: die ganz kleinen sind blass statt winzig und scharf
      dazu(d.x, d.y, R * (2 - fein) ** 0.6, d.k * fein, 0, 1, l, 0); for (const [x, y, k] of d.beulen) dazu(d.x + x * d.r, d.y + y * d.r, R * k, d.k * 0.7, 0, 1, 1, 0.35);
      d.spur.forEach(([x, y, r, t], i) => { if (i) dazu(x, y, r * 1.5 * lerp(0.8, 0.35, i / 7), d.k * (1 - t / 0.9), 0, 1, 1.3, 1); });
    }
    return n;
  }
}

const DREIECK = () => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const RAUSCHEN = `float h(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
  float n(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }`;

export class Linse {
  constructor(renderer, sonne) {
    this.renderer = renderer; this.sonne = sonne; this.modell = new Naesse(); this.kamera = new THREE.Camera(); this.bild = null; this.masse = new THREE.Vector2(); const a = { value: 1.6 };
    // Höhenbild: r = Höhe, g und b = Gefälle, a = nasse Spur
    this.hoehen = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    const leer = { depthTest: false, depthWrite: false, toneMapped: false };
    this.film = new THREE.Mesh(DREIECK(), new THREE.ShaderMaterial({ ...leer, blending: THREE.NoBlending, uniforms: { uA: a, uBasis: { value: 0 }, uFilm: { value: 0 }, uAlter: { value: 0 }, uT: { value: 0 }, uPh: { value: new THREE.Vector3() } },
      vertexShader: `varying vec2 vP; uniform float uA; void main(){ vP = vec2(position.x * .5 * uA, position.y * .5 + .5); gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: `varying vec2 vP; uniform float uBasis, uFilm, uAlter, uT; uniform vec3 uPh; ${RAUSCHEN}
        // Dicke des Films: senkrechte Schlieren, die nach unten ziehen
        float dick(vec2 p){ p.x += .10 * n(p * vec2(3., 2.) + uPh.xy); return n(vec2(p.x * 3.7 + uPh.x * 7., p.y * 1.3 + uT * 1.6)) * .72 + n(vec2(p.x * 9. + uPh.y * 5., p.y * 2.6 + uT * 2.8)) * .28; }
        void main(){ if (uFilm <= 0.) { gl_FragColor = vec4(0.); return; }
          float y = uBasis${WELLE.map(([hoch, zahl], i) => ` + ${hoch.toFixed(3)} * sin(vP.x * ${zahl.toFixed(2)} + uPh.${'xyz'[i]})`).join('')}, d = y - vP.y + (n(vP * vec2(9., 3.) + uPh.yz) - .5) * .26;
          float voll = smoothstep(0., .30, d), e = .01, m = dick(vP); vec2 g = vec2(dick(vP + vec2(e, 0.)) - m, dick(vP + vec2(0., e)) - m) / e;
          gl_FragColor = vec4(voll * 1.5, (g * vec2(.12, .16) * mix(1., .5, uAlter) * voll), max(voll, .55 * smoothstep(-.30, 0., d))) * uFilm; }` }));
    const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.daten = new Float32Array(PLATZ * 8); this.puffer = new THREE.InstancedInterleavedBuffer(this.daten, 8).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('ort', new THREE.InterleavedBufferAttribute(this.puffer, 4, 0)); geo.setAttribute('form', new THREE.InterleavedBufferAttribute(this.puffer, 4, 4)); geo.instanceCount = 0;
    this.tropfen = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...leer, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uA: a },
      vertexShader: `attribute vec4 ort, form; uniform float uA; varying vec2 vP; varying vec4 vO, vF;
        void main(){ vO = ort; vF = form; vP = ort.xy + position.xy * ort.z * (max(1., form.z * form.z) + .32); gl_Position = vec4(vP.x * 2. / uA, vP.y * 2. - 1., 0., 1.); }`,
      fragmentShader: `varying vec2 vP; varying vec4 vO, vF; ${RAUSCHEN}
        void main(){ // Der Umriss hängt an unsichtbaren Stellen im Glas: Läuft ein Tropfen, verformt er sich daran
          vec2 p = vP + (vec2(n(vP * 21.), n(vP * 21. + 40.)) - .5) * min(.030, vO.z * .42) + (vec2(n(vP * 52. + 9.), n(vP * 52. + 70.)) - .5) * min(.010, vO.z * .2);
          vec2 q = (p - vO.xy) / vO.z; q.y /= q.y > 0. ? vF.z * vF.z : 1.;                        // oben läuft er spitz zu, unten ist er rund
          float d = dot(q, q); if (d > 1.) discard; float f = 1. - d;
          gl_FragColor = vec4(f * f * mix(1., .05, step(.9, vF.w)), -4. * f * q * (1. - .93 * vF.w), f * step(.9, vF.w)) * vO.w; }` }));
    this.film.frustumCulled = this.tropfen.frustumCulled = false; this.tropfen.renderOrder = 1; this.innen = new THREE.Scene().add(this.film, this.tropfen);
    this.glas = new THREE.Mesh(DREIECK(), new THREE.ShaderMaterial({ ...leer, transparent: true, uniforms: { tBild: { value: null }, tNass: { value: this.hoehen.texture }, uA: a, uHoch: { value: 900 }, uLicht: { value: new THREE.Vector2(0, 1) }, uFilm: { value: 0 }, uDick: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tBild, tNass; uniform float uA, uHoch, uFilm, uDick; uniform vec2 uLicht;
        void main(){ vec4 w = texture2D(tNass, vUv); float m = smoothstep(.14, .52, w.r), spur = min(w.a, 1.), deckt = max(m, .75 * smoothstep(.05, .8, spur)); if (deckt < .01) discard;
          // Eine Linse aus Wasser stellt das Bild dahinter auf den Kopf: in der Mitte wenig, am Rand weit versetzt
          vec2 s = w.gb, v = s * .30, uv = vUv + v / vec2(uA, 1.); float steil = length(s);
          // Das Glas ist viel zu nah, um scharf zu sein. Was der Tropfen verkleinert, verschwimmt entsprechend stärker
          vec2 e = vec2(1.5) / vec2(textureSize(tNass, 0)); float eng = clamp(length(vec2(length(texture2D(tNass, vUv + vec2(e.x, 0.)).gb - s), length(texture2D(tNass, vUv + vec2(0., e.y)).gb - s))) * .30 / e.y, 1., 26.), weich = mix(.004, .0075, m) * eng + .011 * uDick * spur, lod = max(0., log2(weich * uHoch) - .7), r = weich * .8;
          vec2 k = vec2(r / uA, r); vec3 c = (textureLod(tBild, uv + k * vec2(.9, .35), lod).rgb + textureLod(tBild, uv + k * vec2(-.35, .9), lod).rgb + textureLod(tBild, uv + k * vec2(-.9, -.35), lod).rgb + textureLod(tBild, uv + k * vec2(.35, -.9), lod).rgb) * .25;
          // Rand: Dem Licht zugewandt dunkel, gegenüber sammelt der Tropfen es ein und leuchtet
          float ring = m * (1. - smoothstep(.30, 1.05, w.r)) * (1. - uFilm * smoothstep(0., .4, spur)); vec2 aussen = -s / max(steil, 1e-3); float zu = dot(aussen, uLicht);
          vec3 hell = textureLod(tBild, vec2(.5, .8), 7.).rgb * 1.15 + .05;
          c *= 1. - .42 * ring * smoothstep(-.1, 1., zu); c = mix(c, max(c, hell), ring * (.16 + .62 * smoothstep(.15, 1., -zu)));
          gl_FragColor = vec4(c, deckt); }` }));
    this.glas.frustumCulled = false; this.aussen = new THREE.Scene().add(this.glas);
    this.modell.film = 1; this.zeichne(); this.modell.neu();      // einmal vorab, sonst hakt es beim ersten Auftauchen
  }
  // klar: Man sieht den Meeresboden. Dann liegt unter Wasser kein Film im Bild, er kommt erst beim Auftauchen
  neu() { this.modell.neu(); }
  get nass() { return this.modell.nass; }

  // p: der Paddler, null auf der Welle. Steht die Zeit still, bleibt auch das Wasser stehen
  update(dt, p, rig, camera) {
    const e = camera.matrixWorld.elements, s = this.sonne, l = this.glas.material.uniforms.uLicht.value, k = camera.projectionMatrix.elements[0] < 0 ? -1 : 1; l.set(k * (s.x * e[0] + s.y * e[1] + s.z * e[2]), s.x * e[4] + s.y * e[5] + s.z * e[6] + 0.6).normalize();
    this.modell.step(dt, { unter: p ? rig.unter * (p.trueb ?? 1) : 0, tief: p?.tief, unten: p?.zustand === 'unten', nass: p?.nass, a: camera.aspect, g: [-e[1] * k, -e[5]] });      // k: auf der Rechten steht das Bild spiegelverkehrt, das Wasser läuft trotzdem nach unten
  }

  // Direkt nach dem Bild aufrufen, solange es noch in der Leinwand steht
  zeichne() {
    const M = this.modell; if (!M.nass || (this.klar && M.drunter)) return; const R = this.renderer, gl = R.getContext(), F = this.film.material.uniforms, G = this.glas.material.uniforms, { x: b, y: h } = R.getDrawingBufferSize(this.masse), auto = R.autoClear; if (!b || !h) return;
    if (this.bild?.image.width !== b || this.bild.image.height !== h) {      // die Auflösung ändert sich im Spiel
      this.bild?.dispose(); const t = this.bild = new THREE.FramebufferTexture(b, h); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; G.tBild.value = t;
      const hoch = Math.min(360, Math.round(h / 2)); this.hoehen.setSize(Math.round(hoch * b / h), hoch);
    }
    F.uA.value = M.a; F.uBasis.value = M.basis; F.uFilm.value = G.uFilm.value = M.film * (1 - smooth(0.82, 1, M.filmT / M.filmD)); F.uAlter.value = clamp(M.filmT / M.filmD); G.uDick.value = G.uFilm.value * (1 - F.uAlter.value) ** 2; F.uT.value = M.zeit % 500; F.uPh.value.fromArray(M.phase); G.uHoch.value = h;
    const n = M.fuellen(this.daten); this.tropfen.geometry.instanceCount = n; this.tropfen.visible = n > 0; this.puffer.clearUpdateRanges(); this.puffer.addUpdateRange(0, n * 8); this.puffer.needsUpdate = n > 0;
    R.copyFramebufferToTexture(this.bild); R.state.bindTexture(gl.TEXTURE_2D, R.properties.get(this.bild).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D);
    R.autoClear = false; R.setRenderTarget(this.hoehen); R.render(this.innen, this.kamera); R.setRenderTarget(null); R.render(this.aussen, this.kamera); R.autoClear = auto;
  }
}
