// Der Fächer vom Brett (Wunsch des Nutzers, 28.12.2026: die Gischt im Turn war „ein paar feine Tropfen“). Nur Aussehen, die Fahrphysik kennt ihn nicht.
//
// Gerechnet: Im Turn drückt das Brett Wasser zur Seite, immer vom Mittelpunkt der Kurve weg. Wie viel und wie schnell, kommt aus der Seitenkraft (side) und der Fahrt durchs Wasser (w) in surfer.js.
// Das Wasser startet mit dem Tempo, mit dem es die Wand hinaufströmt, fliegt frei und wird von der Luft gebremst, die der Welle entgegenkommt.
// Geschätzt, nach dem Bild gesetzt: der Winkel, die Höhe bei voller Kraft, wann das Blatt aufreißt und wie viele Tropfen dabei entstehen.
//
// Zwei Teile, beide fliegen auf der Grafikkarte (hier wird nur der Start hineingeschrieben):
//   Blatt    ein zusammenhängendes Wasserblatt. Jede Reihe ist das Wasser eines Augenblicks, die Spalten sind verschieden hoch geworfen. Oben und mit der Zeit reißt es in Fäden auf
//   Tropfen  Schwärme und einzelne Tropfen, mit demselben Schwung daneben und darüber
import * as THREE from 'three';
import { clamp, lerp, smooth } from './profile.js';
import { WAVE } from './wave.js';
import { stelle } from './lage.js';
import { RUHE } from './wind.js';
import { GISCHT_FS } from './spray.js';

export const FAECHER = {
  ab: 3.5, voll: 16,             // Seitenkraft, bei der er beginnt und bei der er voll ist, m/s²
  wurf: [2.0, 9.5],              // so schnell verlässt es das Brett, ohne Kraft und mit voller, m/s
  raus: 0.42, hoch: 0.60,        // Anteil davon nach außen und nach oben
  mit: 0.16,                     // so viel vom Tempo des Bretts nimmt es mit
  tempo: 13,                     // schneller zählt nicht, m/s (Nazaré)
  leben: 1.3,                    // s
};
const REIHEN = 72, SPALTEN = 11, ABSTAND = 0.12, TROPFEN = 3900, R = Math.random, G = WAVE.g * 0.9;

// So kräftig wirft das Brett gerade Wasser, 0 bis 1
export const wurfkraft = (s) => (s.status !== 'ride' || s.air || s.tief ? 0 : clamp(smooth(FAECHER.ab, FAECHER.voll, Math.abs(s.side) + 7 * s.skid) * smooth(3.5, 9.5, s.w)) * (1 - 0.8 * clamp(s.f.white ?? 0)));

// Flug mit Luftwiderstand k, geschlossen gerechnet: Ort nach t Sekunden
const FLUG = /* glsl */`uniform float uZeit, uOz; uniform vec3 uLuft;
  vec3 flug(vec3 p, vec3 v, float t, float k){ float e = (1. - exp(-k * t)) / k; vec3 q = p + v * e + uLuft * (t - e); q.y -= ${G.toFixed(2)} * (t - e) / k; q.z -= uOz; return q; }`;

export class Faecher {
  constructor(uPx) {
    this.zeit = 0; this.kraft = 0; this.weg = 0; this.alt = null; this.rest = 0; this.i = 0;
    const u = this.u = { uZeit: { value: 0 }, uOz: { value: 0 }, uLuft: { value: new THREE.Vector3() }, uPx }, feld = (g, n, zahl, je) => { const a = new Float32Array(zahl * je); g.setAttribute(n, new THREE.BufferAttribute(a, je).setUsage(THREE.DynamicDrawUsage)); return a; };
    const B = this.blattG = new THREE.BufferGeometry(), N = REIHEN * SPALTEN; this.bp = feld(B, 'position', N, 3); this.bv = feld(B, 'tempo', N, 3); this.bw = feld(B, 'wert', N, 4).fill(0);      // wert: Start, Kraft, Spalte 0 bis 1, Weg des Bretts
    const idx = []; for (let r = 0; r < REIHEN - 1; r++) for (let c = 0; c < SPALTEN - 1; c++) { const a = r * SPALTEN + c, b = a + SPALTEN; idx.push(a, a + 1, b, b, a + 1, b + 1); } B.setIndex(idx);
    this.blatt = new THREE.Mesh(B, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u,
      vertexShader: `attribute vec3 tempo; attribute vec4 wert; varying vec4 vW; varying float vT, vF; ${FLUG}
        void main(){ vT = max(0., uZeit - wert.x); vW = wert; vec4 e = viewMatrix * vec4(flug(position, tempo, min(vT, 3.), .55), 1.); vF = smoothstep(1.2, 3.8, -e.z); gl_Position = projectionMatrix * e; }`,
      fragmentShader: `varying vec4 vW; varying float vT, vF;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
        float n(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ float l = vT / ${FAECHER.leben.toFixed(2)}, j = vW.z, d = vW.w; if (l >= 1. || vW.y < .01) discard;
          // Fäden laufen in Wurfrichtung und kleben am Wasser, nicht am Bild. Zwischen ihnen steht nur ein dünner Film, unten franst er aus
          d += .55 * (n(vec2(d * 1.1, j * 2.3 + 4.)) - .5) * (.3 + j) + .10 * (n(vec2(d * 4., j * 7.)) - .5);
          float grob = n(vec2(d * 4.3 + j * .8, j * 1.7)), mittel = n(vec2(d * 13. + j * 2., j * 5.5 + 7.)), fein = n(vec2(d * 37., j * 19. + 3.)), dicht = grob * .42 + mittel * .36 + fein * .22;
          float auf = .12 + .44 * j * j + .62 * l + .22 * (1. - vW.y), faden = smoothstep(auf - .02, auf + .24, dicht), film = smoothstep(auf - .12, auf + .06, dicht) * .30, unten = smoothstep(.0, .16, j - .16 * mittel + .02);
          float a = max(faden, film) * unten * smoothstep(0., .22, vW.y) * smoothstep(1., .45, l) * smoothstep(1., .82, j) * mix(.22, 1., vF);
          vec3 col = mix(vec3(.47,.62,.68), vec3(1.05,1.01,.94), clamp(.28 + .75 * dicht + .25 * j, 0., 1.));
          gl_FragColor = vec4(col, a * .88);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    const T = this.tropfenG = new THREE.BufferGeometry(); this.tp = feld(T, 'position', TROPFEN, 3); this.tv = feld(T, 'tempo', TROPFEN, 3); this.tw = feld(T, 'wert', TROPFEN, 4); this.ta = feld(T, 'art', TROPFEN, 1);      // wert: Start, Leben, Größe, Deckung
    this.tropfen = new THREE.Points(T, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: u,
      vertexShader: `attribute vec3 tempo; attribute vec4 wert; attribute float art; uniform float uPx; varying vec3 vL; varying float vF, vN; ${FLUG}
        void main(){ float t = uZeit - wert.x, l = t / max(wert.y, .01); vL = vec3(0.); vF = vN = 0.; gl_PointSize = 0.; gl_Position = vec4(2., 2., 2., 1.); if (t < 0. || l >= 1. || wert.y <= 0.) return;
          bool einzeln = art > 1.5; vec4 e = viewMatrix * vec4(flug(position, tempo, t, einzeln ? .35 : 1.1), 1.); float g = wert.z * (einzeln ? 1. : 1. + 2.2 * l);
          vL = vec3(g, wert.w * min(1., t * 30.) * pow(1. - l, 1.2), art); vF = smoothstep(.3, 1.2, -e.z); if (einzeln) vL.y *= vF; gl_Position = projectionMatrix * e; gl_PointSize = clamp(g * uPx / max(-e.z, .1), 1.3, 150.);
          vN = einzeln ? 0. : smoothstep(9., 5., -e.z) * smoothstep(7., 18., gl_PointSize) * smoothstep(.5, .28, g); }`,
      fragmentShader: GISCHT_FS,
    }));
    this.mesh = new THREE.Group(); for (const m of [this.blatt, this.tropfen]) { m.frustumCulled = false; m.renderOrder = 5; this.mesh.add(m); }
  }

  // Wo das Wasser unter dem Brett herauskommt und wie schnell es dort ist. Auf der Kante trägt nur noch ein schmaler Streifen, das Wasser verlässt ihn weiter innen
  wurzel(s, k) {
    const dir = Math.sign(s.side) || 1, W = s.board.width / 2, kante = smooth(0.15, 0.8, Math.abs(s.side) / Math.max(s.load, 6)), l = lerp(-0.20, 0.20, k) * s.board.length, { z, f } = stelle(s, l, dir * W * lerp(-0.95, 0.35, kante));
    const flut = [f.up[0] * f.q, f.up[1] * f.q, 0], w = Math.min(s.w, FAECHER.tempo) / Math.max(s.w, 1);
    return { p: [f.x + f.n[0] * 0.015, f.y + f.n[1] * 0.015, z + f.n[2] * 0.015], n: f.n, flut, mit: s.v.map((v, c) => (v - flut[c]) * w * FAECHER.mit), raus: s.right.map((r) => -r * dir), h: s.h, wurf: (FAECHER.wurf[0] + FAECHER.wurf[1] * k) * smooth(2, 7, s.w) };
  }
  // Tempo des Wassers. j: 0 bleibt fast liegen, 1 fliegt am höchsten
  schwung(o, j, stoss, c) { return o.flut[c] + o.mit[c] + o.wurf * stoss * (o.raus[c] * FAECHER.raus * (0.30 + 0.70 * j) + o.n[c] * FAECHER.hoch * j); }

  update(dt, s, oz, wind) {
    const u = this.u, m = wind?.mehr ?? [0, 0]; this.zeit += dt; u.uZeit.value = this.zeit; u.uOz.value = oz; const W = -WAVE.c - RUHE.kmh / 3.6 + m[0]; u.uLuft.value.set(0.45 * W, 0.22 * Math.abs(W), 0.6 * m[1]);      // dicht an der Wand weicht die Luft nach oben aus
    if (!(dt > 0)) return; const ziel = wurfkraft(s), dir = Math.sign(s.side); if (dir !== this.dir) { this.dir = dir; this.kraft = 0; }      // andere Kurve, andere Seite: Das alte Blatt endet, ein neues beginnt
    this.kraft += (ziel - this.kraft) * (1 - Math.exp(-dt / (ziel > this.kraft ? 0.05 : 0.09))); const faehrt = s.status === 'ride' && !s.air && !s.tief, k = faehrt ? this.kraft : 0;
    if (!faehrt) { if (this.alt) { for (let c = 0; c < SPALTEN; c++) this.bw[c * 4 + 1] = 0; this.blattG.attributes.wert.needsUpdate = true; } this.alt = null; return; }
    const o = this.wurzel(s, k), alt = this.alt ?? o; if (Math.hypot(...o.p.map((x, c) => x - alt.p[c])) > 3) { this.leeren(); this.alt = o; return; }
    // Blatt: Die vorderste Reihe hängt am Brett, nach jedem Stück Weg bleibt eine liegen
    const schritt = Math.min(s.w, 40) * dt; this.weg += schritt; if ((this.seit = (this.seit ?? 1) + schritt) > ABSTAND) { this.seit = 0; for (const [a, je] of [[this.bp, 3], [this.bv, 3], [this.bw, 4]]) a.copyWithin(SPALTEN * je, 0, (REIHEN - 1) * SPALTEN * je); }
    const d = this.weg, stoss = 0.88 + 0.20 * Math.sin(d * 1.9 + 1.3 * Math.sin(d * 0.83)) + 0.12 * Math.sin(d * 5.3 + 2);
    for (let c = 0; c < SPALTEN; c++) { const j = c / (SPALTEN - 1); for (let x = 0; x < 3; x++) { this.bp[c * 3 + x] = o.p[x]; this.bv[c * 3 + x] = this.schwung(o, j, stoss, x); } this.bw.set([this.zeit, k, j, d], c * 4); }
    for (const n of ['position', 'tempo', 'wert']) this.blattG.attributes[n].needsUpdate = true;
    // Tropfen: starten zwischen dem letzten und diesem Bild und bis zum Heck, sonst stünden sie in Klumpen
    this.rest += dt * (45 * smooth(4, 10, s.w) + 2700 * k); let neu = false;
    while (this.rest >= 1) {
      this.rest--; neu = true; const i = this.i; this.i = (i + 1) % TROPFEN; const g = R(), nach = R() * R() * 0.42 * s.board.length, j = 0.12 + 1.0 * Math.sqrt(R()), kk = Math.max(k, 0.10), art = R() < 0.42 ? 2 : R(), streu = 0.25 + 0.9 * kk;
      for (let x = 0; x < 3; x++) { this.tp[i * 3 + x] = lerp(alt.p[x], o.p[x], g) - o.h[x] * nach + (R() - 0.5) * 0.05; this.tv[i * 3 + x] = this.schwung(o, j, stoss * (0.85 + 0.35 * R()), x) + (R() - 0.5) * streu; }
      const q = R(); this.tw.set([this.zeit - (1 - g) * dt, 0.45 + 0.75 * R() * (0.4 + 0.6 * kk) + 0.2 * j, art > 1.5 ? 0.008 + 0.022 * q * q : 0.035 + (0.05 + 0.13 * kk) * q, art > 1.5 ? 0.9 : 0.30 + 0.30 * kk], i * 4); this.ta[i] = art;
    }
    if (neu) for (const n of ['position', 'tempo', 'wert', 'art']) this.tropfenG.attributes[n].needsUpdate = true; this.alt = o;
  }

  schieben(dx) { for (const [a, g] of [[this.bp, this.blattG], [this.tp, this.tropfenG]]) { for (let i = 0; i < a.length; i += 3) a[i] += dx; g.attributes.position.needsUpdate = true; } if (this.alt) this.alt.p[0] += dx; }
  klappen() { for (const [a, g, n] of [[this.bp, this.blattG, 'position'], [this.bv, this.blattG, 'tempo'], [this.tp, this.tropfenG, 'position'], [this.tv, this.tropfenG, 'tempo']]) { for (let i = 2; i < a.length; i += 3) a[i] *= -1; g.attributes[n].needsUpdate = true; } this.alt = null; }
  leeren() { this.bw.fill(0); this.tw.fill(0); this.blattG.attributes.wert.needsUpdate = this.tropfenG.attributes.wert.needsUpdate = true; this.alt = null; this.kraft = 0; }
}
