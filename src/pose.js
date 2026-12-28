// Wie steht, liegt, sitzt und paddelt der Körper? Reine Rechnung, ohne Bild und ohne Einfluss auf die Fahrt.
//
// Gerechnet wird im Raum des Bretts: x nach rechts, y nach oben, -z zur Nase. Das Auge ist vorgegeben (rig.js), Füße und Hände
// haben Ziele, der Rest des Körpers richtet sich danach. Goofy: rechter Fuß vorn, der Bauch zeigt nach links (-x).
// Rumpf und Arme beim Fahren kommen aus Videos echter Surfer (stil.js), Liegen, Sitzen und Beine sind geschätzt und nach Augenmaß angepasst.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './profile.js';
import { shape } from './boards.js';
import { stil } from './stil.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, v = (x, y, z) => new V3(x, y, z), RAD = Math.PI / 180, M = new THREE.Matrix4();
// Drehung, die "vorn" (z der Figur) und "oben" (y der Figur) in diese Richtungen legt
const lage = (vorn, oben) => { const z = vorn.clone().normalize(), x = oben.clone().cross(z).normalize(), y = z.clone().cross(x); return new Q4().setFromRotationMatrix(M.makeBasis(x, y, z)); };
// dasselbe für ein Paar: erst a, dann b so gut es geht
const paar = (a, b) => { const x = a.clone().normalize(), z = x.clone().cross(b).normalize(), y = z.clone().cross(x); return new Q4().setFromRotationMatrix(M.makeBasis(x, y, z)); };
const von = (a0, b0, a1, b1) => paar(a1, b1).multiply(paar(a0, b0).invert());
// Alles, was die Haltung wissen muss, aus dem Zustand des Spiels. Das Brett steht genau so, wie rig.js es gelegt hat (leib = Brett, nur beim Durchtauchen der Körper selbst)
export function eingabe(rig, see, s, p, t) {
  const inv = rig.leib.clone().invert(), auge = rig.kopf.clone().applyMatrix4(inv), oben = rig.body.clone().transformDirection(inv);
  if (see) return { art: 'wasser', auge, oben, welt: new V3(0, 1, 0).transformDirection(inv), t, raum: rig.leib, lean: 0, sitz: p.sitz, tief: p.tief, armT: p.armT, halt: p.halt, zustand: p.zustand, gleitet: p.gleitet, psi: p.psi, dreh: rig.schau[0], gang: p.gang, blick: rig.neigung ?? 0 };
  const g = rig.griff && { zug: rig.griff.zug.clone().transformDirection(inv), hoch: rig.griff.hoch.clone().transformDirection(inv) };      // Nazaré: Zug des Seils
  return { art: g ? 'seil' : 'stehen', auge, oben, welt: new V3(0, 1, 0).transformDirection(inv), t, raum: rig.leib, lean: s.lean, crouch: s.crouch, weight: s.weight, stall: s.stall ?? 0, runter: smooth(0.35, 0.95, -rig.schau[1]), air: s.air && s.popped, inTube: s.inTube, sprung: s.tief > 0 ? smooth(0.005, 0.085, s.tief) : 0, griff: g, hoch: s.climb ?? 0 };
}
// Steht einer andersherum auf dem Brett, als hier gerechnet wird (Bauch nach +x), wird alles, was hineingeht, links und rechts vertauscht. figur.js klappt dafür die fertige Figur um.
// ruecken: Er hat dabei die Welle im Rücken, denn die liegt in der Rechnung immer links
export function andersherum(e) {
  const um = (o) => { for (const x of Object.values(o)) if (x?.isVector3) x.x *= -1; else if (x && x === e.griff) um(x); }; um(e);
  if (e.raum) e.raum = e.raum.clone().scale(new V3(-1, 1, 1));
  e.lean *= -1; e.ruecken = true; if (e.armT) { e.armT = [e.armT[1], e.armT[0]]; e.halt = [e.halt[1], e.halt[0]]; e.dreh *= -1; e.psi *= -1; } return e;
}
// Mit dem Rücken zur Welle säße das Becken in der Hocke genau unter der Kamera, die Hose füllte ein Fünftel des Bildes. Für die eigenen Augen rückt es zu den Fersen und nach hinten, angepasst
export const ZURUECK = v(-0.45, 0, 0.45);
// Wie fest hat er im Wasser die Kanten des Bretts im Griff? 0 = Hände frei, 1 = beide halten
const fasst = (e) => clamp(e.gang ? e.gang.griff : smooth(0, 0.5, e.tief));
// Überblenden zwischen zwei Drehungen auf dem einmal gewählten Weg. slerp nimmt immer den kürzeren, bei fast 180° wechselt der von Bild zu Bild
const weg = (a, b, k) => { const d = clamp(a.dot(b), -0.9999, 0.9999), t = Math.acos(d), s = Math.sin(t), p = s < 1e-3 ? 1 - k : Math.sin((1 - k) * t) / s, q = s < 1e-3 ? k : Math.sin(k * t) / s; return new Q4(a.x * p + b.x * q, a.y * p + b.y * q, a.z * p + b.z * q, a.w * p + b.w * q).normalize(); };
const gleich = (h, ref) => { for (const n of Object.keys(h)) { const x = h[n], y = ref?.[n]; if (!x || !y || typeof x !== 'object') continue; if (x.isQuaternion) { if (x.dot(y) < 0) x.set(-x.x, -x.y, -x.z, -x.w); } else if (!x.isVector3) gleich(x, y); } };
// Gedämpfte Feder ohne Überschwingen, genau gerechnet und darum für jede Bilddauer gleich: o[k] läuft zum Ziel, o[k + 'V'] ist sein Tempo
const nach = (o, k, ziel, w, dt) => { const x = o[k] - ziel, u = o[k + 'V'] + w * x, z = Math.exp(-w * dt); o[k] = ziel + (x + u * dt) * z; o[k + 'V'] = (o[k + 'V'] - w * u * dt) * z; };
// Arme beim Fahren: Masse an einer Feder in der Welt, nicht am Brett. w = wie straff (1/s), d = Dämpfung, kraft = mehr schafft kein Arm (m/s²), mit = so weit weiß die Hand, wohin die Schulter will, masse = Anteil, den ein Stoß der Schulter durchreißt
const ARM = { w: [8, 9], d: 0.85, kraft: 45, mit: 0.55, masse: 0.30, takt: 1 / 240, knick: 48 * RAD, streck: 168 * RAD };
// Der Arm ist l lang gestreckt: So lang wird er wirklich, kurz vor dem Ende immer zäher
const nachgeben = (l, [a, b]) => { const L = (a + b) * 0.985 + 0.02, ab = L * 0.88, r = L - ab; return l <= ab ? l : ab + r * (1 - Math.exp(-(l - ab) / r)); };
// Prüfpunkte der Hand: so weit entlang der Finger, so weit quer, Halbmesser
const TASTER = [[0, 0, 0.034], [0.075, 0.034, 0.022], [0.075, -0.034, 0.022], [0.07, 0.065, 0.012], [0.07, -0.065, 0.012], [0.085, 0.088, 0.012], [0.085, -0.088, 0.012], [0.15, 0, 0.018]];
const FINGER = ['index', 'middle', 'ring', 'pinky'], S = ['l', 'r'];
// Griff am Seil. Maße der Hand an der Figur gemessen (Ruhelage, Handgelenk = 0): vor = zu den Fingern, daumen = zum Zeigefinger hin, innen = aus der Handfläche heraus
export const GRIFF = {
  dick: 0.013, lang: 0.34,                       // Halbmesser und Länge des Griffs, m
  sitz: [0.100, 0.018, 0.037], flaeche: 0.024,   // hier liegt seine Mitte in der Faust, so weit steht die Handfläche vor
  weite: 0.074,                                  // Abstand der Fäuste von der Mitte
  streck: 1.11,                                  // so weit darf der Griff von der Schulter weg sein, in Armlängen. Die Schulter geht noch rund 8 cm mit
  vor: 0.53, tief: 0.28,                         // Mitte des Griffs vom Auge aus, zum Jetski hin und am Körper hinunter [Augenmaß]
};

// Griff an der Brettkante im Duckdive (Wunsch des Nutzers, 28.12.2026: „die Hände müssen die Rails greifen“): Der Handballen liegt auf dem Rand des Decks, die Finger gehen außen herum
// und unten wieder hinein, der Daumen liegt oben. Richtungen gegenüber der Kante, geschätzt nach dem Bild. spreiz: so weit drehen die Finger zur Kante hin, rad. ort: so weit greift er vor der Stelle, an der er früher auflag. dick: so weit liegt jedes Fingergelenk vom Brett weg, m
export const KANTE = { ort: 0.07, aussen: 0.66, vorn: 0.70, spreiz: 0.24, runter: 0.28, innen: 0.30, drauf: 0.017, daneben: 0.006, dick: [0.0125, 0.0105, 0.0095], hoechstens: [1.45, 1.7, 1.2], ellbogen: [0.45, 0.70, 0.70] };

export class Koerper {
  // wurzel: Object3D mit dem Skelett darin, auge: Ort der Augen in der Ruhelage
  constructor(wurzel, auge) {
    this.b = {}; this.folge = []; wurzel.updateMatrixWorld(true); const inv = wurzel.matrixWorld.clone().invert();
    wurzel.traverse((o) => { if (!o.isBone) return; const m = inv.clone().multiply(o.matrixWorld), k = { o, p0: v(), q0: new Q4(), p: v(), q: new Q4(), d: new Q4(), eltern: null }; m.decompose(k.p0, k.q0, v()); k.eltern = this.b[o.parent?.name] ?? null; this.b[o.name] = k; this.folge.push(k); });
    const w = this.folge[0].o.parent, m = inv.clone().multiply(w.matrixWorld); this.basis = { p: v(), q: new Q4() }; m.decompose(this.basis.p, this.basis.q, v());
    const B = this.b, P = (n) => B[n].p0; this.auge0 = auge.clone().sub(P('head'));
    this.mass = S.map((s) => {
      const f = P('middle_01_' + s).clone().sub(P('hand_' + s)).normalize(), t = P('index_01_' + s).clone().sub(P('pinky_01_' + s)), m = s === 'r' ? t.clone().cross(f) : f.clone().cross(t); m.normalize();
      const sch = P('upperarm_' + s), eb = P('lowerarm_' + s), hd = P('hand_' + s), li = hd.clone().sub(sch).normalize(), ell = eb.clone().sub(sch); ell.addScaledVector(li, -ell.dot(li)).normalize();
      return { f, m, ell, arm: [sch.distanceTo(eb), eb.distanceTo(hd)], bein: [P('thigh_' + s).distanceTo(P('calf_' + s)), P('calf_' + s).distanceTo(P('foot_' + s))], kr: f.clone().cross(m).normalize() };
    });
    this.faust = S.map((s, i) => this.umfassen(s, this.mass[i]));
    this.knoechel = P('foot_l').y; this.haende = null; this.neu();
  }
  // Wie liegen die Finger um den Griff? Jeder Finger krümmt sich Gelenk für Gelenk, bis er anliegt, der Daumen kommt von unten dagegen. Das hängt nur
  // von der Hand ab und wird einmal gerechnet. dreh: Drehung jedes Fingerglieds gegenüber der Hand
  umfassen(s, m) {
    const B = this.b, P = (n) => B[n].p0, h = P('hand_' + s), quer = P('index_01_' + s).clone().sub(P('pinky_01_' + s)); quer.addScaledVector(m.m, -quer.dot(m.m)).normalize(); const vorn = quer.clone().cross(m.m); if (vorn.dot(m.f) < 0) vorn.negate();
    const [a, b, c] = GRIFF.sitz, mitte = v().addScaledVector(vorn, a).addScaledVector(quer, b).addScaledVector(m.m, c), beuge = vorn.clone().cross(m.m).normalize(), dreh = {}, eben = (p) => [p.clone().sub(h).dot(vorn), p.clone().sub(h).dot(m.m)];
    const weit = ([x, y]) => Math.hypot(x - a, y - c);
    for (const n of FINGER) {
      const J = [1, 2, 3].map((g) => eben(P(`${n}_0${g}_${s}`))); J.push([J[2][0] + (J[2][0] - J[1][0]) * 0.8, J[2][1] + (J[2][1] - J[1][1]) * 0.8]); let summe = 0;
      for (let g = 0; g < 3; g++) {
        const um = ([x, y], w) => { const dx = x - J[g][0], dy = y - J[g][1]; return [J[g][0] + dx * Math.cos(w) - dy * Math.sin(w), J[g][1] + dx * Math.sin(w) + dy * Math.cos(w)]; }, R = GRIFF.dick + [0.0195, 0.0165, 0.013][g]; let w = g ? 0 : -0.2;
        while (w < [1.35, 1.7, 1.1][g] && weit(um(J[g + 1], w)) > R) w += 0.01; for (let q = g + 1; q < 4; q++) J[q] = um(J[q], w); summe += w; dreh[`${n}_0${g + 1}_${s}`] = new Q4().setFromAxisAngle(beuge, summe);
      }
    }
    // Daumen: unter dem Griff durch, die Spitze liegt auf den Fingern
    const ziel = h.clone().addScaledVector(vorn, a + 0.004).addScaledVector(quer, 0.050).addScaledVector(m.m, c + GRIFF.dick + 0.027), T = [1, 2, 3].map((g) => P(`thumb_0${g}_${s}`).clone()), D = T.map(() => new Q4()); T.push(T[2].clone().addScaledVector(T[2].clone().sub(T[1]), 0.62));
    for (let mal = 0; mal < 40; mal++) for (const g of [2, 1, 0]) { const q = new Q4().setFromUnitVectors(T[3].clone().sub(T[g]).normalize(), ziel.clone().sub(T[g]).normalize()); q.slerp(new Q4(), g ? 0.75 : 0.45); for (let k = g; k < 3; k++) D[k].premultiply(q); for (let k = g + 1; k < 4; k++) T[k].sub(T[g]).applyQuaternion(q).add(T[g]); }
    D.forEach((q, g) => { dreh[`thumb_0${g + 1}_${s}`] = q; });
    return { vorn, quer, innen: m.m.clone(), mitte, dreh, weit: Math.hypot(a, c), flaeche: v().addScaledVector(vorn, a).addScaledVector(quer, b).addScaledVector(m.m, GRIFF.flaeche) };
  }
  // Die Hand an der Kante des Bretts, einmal je Brett gerechnet: Ort und Drehung im Raum des Bretts, dazu jedes Fingerglied gegenüber der Hand.
  // Ein Finger krümmt sich Gelenk für Gelenk, bis er am Brett anliegt. Ist die Kante zu dick (Fish 3× dick), liegen sie nur außen an
  umKante(s, i) {
    const F = this.brett, B = this.b, m = this.mass[i], P = (n) => B[n].p0, h = P('hand_' + s), sgn = i ? 1 : -1, z = F.griff - KANTE.ort, n = v(sgn, 0, -(F.breit(z + 0.04) - F.breit(z - 0.04)) / 0.08).normalize(), dreh = {};
    const f = n.clone().multiplyScalar(KANTE.aussen).add(v(0, -KANTE.runter, -KANTE.vorn)).normalize(), in_ = v(0, -1, 0).addScaledVector(n, -KANTE.innen); in_.addScaledVector(f, -in_.dot(f)).normalize(); const d = von(m.f, m.m, f, in_), seit = f.clone().cross(n).dot(in_) > 0 ? 1 : -1, spreiz = new Q4().setFromAxisAngle(m.m, seit * KANTE.spreiz), fg = (w) => spreiz.clone().multiply(new Q4().setFromAxisAngle(m.kr, w)), q = (w) => d.clone().multiply(fg(w)), vorher = [0, 0, 0];
    const w = F.breit(z), oben = F.hoch(w * 0.75, z), p = v(sgn * w, oben, z).addScaledVector(n, KANTE.daneben).add(v(0, KANTE.drauf, 0)).sub(P('middle_01_' + s).clone().sub(h).applyQuaternion(d));
    // Handballen und Handfläche liegen auf dem Deck, nicht darin
    for (let mal = 0; mal < 12; mal++) { let hoch = 0; for (const [x, y, r] of [[0, 0, 0.026], [0.045, 0.022, 0.021], [0.045, -0.022, 0.021], [0.075, 0.03, 0.015], [0.075, -0.03, 0.015]]) { const o = p.clone().addScaledVector(f, x).addScaledVector(f.clone().cross(in_), y), c = this.frei(o, r); if (c) hoch = Math.max(hoch, c.y); } if (hoch < 5e-4) break; p.y += hoch; }
    for (const [j, n1] of FINGER.entries()) {
      const R = [1, 2, 3].map((g) => P(`${n1}_0${g}_${s}`)); let ort = R[0].clone().sub(h).applyQuaternion(d).add(p), summe = 0;
      for (let g = 0; g < 3; g++) {
        const glied = g < 2 ? R[g + 1].clone().sub(R[g]) : R[2].clone().sub(R[1]).multiplyScalar(0.8), r = KANTE.dick[g] * (j === 3 ? 0.88 : 1), ende = (w) => glied.clone().applyQuaternion(q(summe + w)).add(ort), liegt = (w) => { const b = ende(w); return this.frei(b, r) || this.frei(b.clone().lerp(ort, 0.45), r * 0.9); };
        let w = g ? -0.1 : -0.45; while (w < KANTE.hoechstens[g] && !liegt(w + 0.02)) w += 0.02; if (w >= KANTE.hoechstens[g] && j) w = vorher[g];      // nichts berührt: krumm wie der Nachbar
        vorher[g] = w; summe += w; ort = ende(0); dreh[`${n1}_0${g + 1}_${s}`] = fg(summe);
      }
    }
    // Daumen: flach auf dem Deck, nach vorn und etwas nach innen
    const T = [1, 2, 3].map((g) => P(`thumb_0${g}_${s}`).clone().sub(h).applyQuaternion(d).add(p)), D = T.map(() => new Q4()); T.push(T[2].clone().addScaledVector(T[2].clone().sub(T[1]), 0.85)); const lang = T[0].distanceTo(T[1]) + T[1].distanceTo(T[2]) + T[2].distanceTo(T[3]);
    const hin = T[0].clone().add(v(0, 0, -1).addScaledVector(n, -0.55).normalize().multiplyScalar(lang * 0.93)); hin.y = F.hoch(Math.abs(hin.x), hin.z) + 0.011;
    for (let mal = 0; mal < 40; mal++) for (const g of [2, 1, 0]) { const c = new Q4().setFromUnitVectors(T[3].clone().sub(T[g]).normalize(), hin.clone().sub(T[g]).normalize()); c.slerp(new Q4(), g ? 0.8 : 0.4); for (let k = g; k < 3; k++) D[k].premultiply(c); for (let k = g + 1; k < 4; k++) T[k].sub(T[g]).applyQuaternion(c).add(T[g]); }
    const zur = d.clone().invert(); D.forEach((c, g) => { dreh[`thumb_0${g + 1}_${s}`] = zur.clone().multiply(c).multiply(d); });
    return { p, d, f, m: in_, dreh };
  }
  // Mitte und Richtung der beiden Fäuste aus den fertigen Knochen, im Raum des Bretts. Genau dort sitzt der Griff
  faeuste() { return S.map((s, i) => { const h = this.b['hand_' + s], f = this.faust[i]; return { p: f.mitte.clone().applyQuaternion(h.d).add(h.p), achse: f.quer.clone().applyQuaternion(h.d).multiplyScalar(i ? -1 : 1), flaeche: f.flaeche.clone().applyQuaternion(h.d).add(h.p) }; }); }

  neu() { this.zu = 0; this.offen = 0; this.dauer = 0.55; this.nass = true; this.art = null; this.alt = null; this.jetzt = null; this.mix = 1; this.haende = null; this.lokal = null; this.takt = [0.66, 0.66]; this.armT = [9, 9]; this.sitz = 0; this.ell = [null, null]; this.ruh = [0, 0]; this.luft = this.roehre = this.lean = this.leanV = this.huefte = this.huefteV = this.hoch = this.hochV = this.wirr = this.luftV = this.roehreV = this.tief = this.tiefV = 0; this.arme = null; this.masse = null; this.hand = this.pol = null; this.raum = null; this.tempo = [v(), v()]; this.ueber = [true, true]; this.schwung = [0, 1].map(() => ({ a: 0.4, va: 0, b: 0, vb: 0 })); this.lageAlt = null; this.t = 0; }

  setBrett(b) {
    const f = shape(b), L = b.length, W = b.width / 2, hoch = (x, z) => { const t = clamp(0.46 - z / L), w = f.width(t) / 2, th = b.thick / 2 * Math.min(1, w / W + 0.12) ** 0.8; return f.rocker(t) + th * Math.max(0, 1 - Math.min(1, Math.abs(x) / w) ** 3.2) ** 0.55; };
    const hinten = Math.min(0.325 * L, 0.60); this.brett = { hoch, L, W, griff: -clamp(0.54 * L - 0.62, 0.30, 0.37), fuss: [hinten, hinten - 0.80], breit: (z) => f.width(clamp(0.46 - z / L)) / 2, unten: (z) => { const t = clamp(0.46 - z / L), w = f.width(t) / 2; return f.rocker(t) - 0.36 * b.thick * Math.min(1, w / W + 0.12) ** 0.8; } };
    this.kante = S.map((s, i) => this.umKante(s, i));
  }

  // --- Haltungen ---
  stehen(e) {
    const { crouch: c, weight: g } = e, B = this.brett, l = this.lean, auf = this.luft, mitte = (B.fuss[0] + B.fuss[1]) / 2, rw = e.ruecken ? 1 : 0;
    // Das Becken bleibt über den Füßen, der Rücken neigt sich zum Kopf hin. Im harten Turn liegt der Kopf weit neben dem Brett
    const soll = v(0.10 + 0.17 * c, lerp(0.80, 0.43, c), mitte + 0.02 + 0.08 * g), strecke = e.auge.clone().sub(v(0, 0.07, mitte)), D = strecke.length(); soll.lerp(v(0.05, 0.07, mitte).addScaledVector(strecke, 1 - 0.73 / Math.max(D, 0.9)), smooth(1.0, 1.32, D));      // fast gestreckt: Füße, Becken und Kopf in einer Linie
    const U = e.auge.clone().sub(soll); const weit = U.length(); U.normalize(); const kipp = new Q4().setFromUnitVectors(v(0, 1, 0), U);
    const lehne = (grad, vor) => { const a = grad * RAD, d = v(-Math.cos(a), 0, -Math.sin(a)), n = vor * RAD, z = d.clone().multiplyScalar(Math.cos(n)).setY(-Math.sin(n)), y = d.clone().multiplyScalar(Math.sin(n)).setY(Math.cos(n)); return kipp.clone().multiply(lage(z, y)); };
    const rund = lerp(6, 26, c) + 14 * smooth(0.72, 0.5, weit), oben = e.welt.clone().lerp(e.oben, 0.4).normalize();      // je näher der Kopf am Becken, desto runder der Rücken
    this.achse = U.clone().add(e.welt).normalize();
    // Im Turn dreht erst der Kopf, dann die Brust, dann das Becken: huefte läuft lean nach
    // Mit dem Rücken zur Welle liegen die Haltungen weiter auseinander. Dort folgen die Arme Hocke und Turn langsamer, sonst schlagen sie bei jedem Tastendruck aus
    const T = stil({ ruecken: rw, hocke: rw ? this.tief : c, zurWelle: rw ? this.huefte : -l, hoch: this.hoch, luft: auf, tube: this.roehre });
    const h = { becken: lehne((rw ? 0.8 * T.brust : 24) + 8 * this.huefte, -rund * 0.7), brust: lehne(T.brust - 6 * g, rund), kopf: lage(v(0, -0.25, -1), oben), bein: [], arm: [] };
    for (const i of [0, 1]) {                                                     // 0 = links = hinten, 1 = rechts = vorn
      const z = B.fuss[i], gr = i ? 34 : 6, a = gr * RAD, vorn = v(-Math.cos(a), 0, -Math.sin(a)), kn = (i ? 32 : 26 + 26 * c) * RAD, steig = (B.hoch(0, z - 0.06) - B.hoch(0, z + 0.06)) / 0.12, up = v(0, 1, steig).normalize(); vorn.addScaledVector(up, -vorn.dot(up));
      h.bein.push({ p: v(0.055, B.hoch(0, z) - 0.002, z).addScaledVector(up, this.knoechel), q: lage(vorn, up), knie: v(-Math.cos(kn), 0.25, -Math.sin(kn)) });
    }
    // Arme aus der Tabelle: Richtungen im Raum des Rumpfs, dafür wird er einmal gelegt. Hand und Ellbogen gelten von der Mitte der Schultern aus
    { const X = this.b, zur = new Q4().setFromUnitVectors(v(0, 1, 0), this.achse).invert(); this.rumpf(h, v()); for (const s of S) { const k = X['clavicle_' + s]; k.d.copy(X.spine_03.d); this.ort(k); this.ort(X['upperarm_' + s]); }
      const sch = S.map((s) => X['upperarm_' + s].p), zw = sch[0].clone().add(sch[1]).multiplyScalar(0.5), hoch = X.neck_01.p.clone().sub(X.pelvis.p).normalize(), nase = sch[1].clone().sub(sch[0]); nase.addScaledVector(hoch, -nase.dot(hoch)).normalize(); const vor = hoch.clone().cross(nase).negate(); if (vor.dot(v(0, 0, 1).applyQuaternion(X.spine_03.d)) < 0) vor.negate();
      const ri = ([a, b, c]) => vor.clone().multiplyScalar(a).addScaledVector(nase, b).addScaledVector(hoch, c).normalize(), [l1, l2] = this.mass[0].arm;
      for (const i of [0, 1]) { const A = i ? T.vorn : T.hinten, ober = ri(A.ober), unter = ri(A.unter), innen = nase.clone().multiplyScalar(i ? -1 : 1), m = e.welt.clone().multiplyScalar(-1).addScaledVector(innen, 0.55).addScaledVector(vor, -0.15), zu = (x) => x.applyQuaternion(zur);
        h.arm[i] = { w: 1, p: v(), o: zu(sch[i].clone().addScaledVector(ober, l1).addScaledVector(unter, l2).sub(zw)), f: zu(unter.clone().addScaledVector(m, 0.18)), m: zu(m), ell: zu(ober), faust: T.finger }; } }
    // Am Seil (Nazaré): Becken halb, Brust fast ganz zum Jetski gedreht, der Rücken lehnt sich gegen den Zug, beide Fäuste am Griff
    if (e.griff) {
      const G = e.griff, w = Math.atan2(G.zug.x, -G.zug.z) / RAD, quer = G.zug.clone().cross(G.hoch).normalize(), m = e.auge.clone().addScaledVector(G.hoch, -GRIFF.tief).addScaledVector(G.zug, GRIFF.vor + 0.006 * Math.sin(e.t * 11.3) + 0.005 * Math.sin(e.t * 17.9 + 1));
      h.becken = lehne(clamp(52 + 0.5 * w, 40, 62), -2); h.brust = lehne(clamp(84 + 0.8 * w, 66, 98), 3);
      for (const i of [0, 1]) { const s = i ? 1 : -1; Object.assign(h.arm[i], { stange: m.clone().addScaledVector(quer, s * GRIFF.weite), quer, w: 0, ell: v(s * 0.55, -1, 0.15) }); }
    }
    return h;
  }

  // Kopfüber ins Wasser (Closeout): lang gestreckt, Arme voraus, Beine zusammen. y läuft von den Füßen zum Kopf, der Bauch zeigt nach -x, links ist +z
  strecken(e) {
    // Mit dem Rücken zur Welle dreht er sich beim Absprung um die eigene Achse, der Bauch kommt auch dort nach unten
    const A = e.auge, w = e.ruecken ? -1 : 1, r = (x, y, z) => v(w * x, y, w * z), an = (x, y, z) => r(x, y, z).add(A), h = { becken: lage(r(-1, 0.06, 0), r(0.06, 1, 0)), brust: lage(r(-1, 0.02, 0), r(0.02, 1, 0)), kopf: lage(r(-1, 0.45, 0), r(0.45, 1, 0)), bein: [], arm: [] };
    for (const s of [1, -1]) {
      h.bein.push({ p: an(0.05, -1.47, s * 0.06), q: lage(r(-0.35, -1, 0), r(-1, 0.35, 0)), knie: r(-1, -0.1, s * 0.1) });
      h.arm.push({ w: 0, p: an(-0.20, 0.34, s * 0.09), o: v(), f: r(0.08, 1, -s * 0.12), m: r(-1, 0, 0), ell: r(-0.5, 0, s), faust: -0.10 });
    }
    return h;
  }

  // Armzug, Bahn des Handgelenks: [Zeit, Abstand zur Brettkante, y, z]. Vorn eintauchen, unter Wasser durchziehen, an der Hüfte heraus, mit hohem Ellbogen zurück
  static ZUG = [[0, 0.095, 0.06, -0.53], [0.08, 0.110, -0.07, -0.53], [0.20, 0.135, -0.25, -0.38], [0.33, 0.140, -0.30, -0.06], [0.43, 0.130, -0.15, 0.19], [0.53, 0.170, 0.10, 0.20], [0.66, 0.190, 0.28, -0.14], [0.82, 0.150, 0.24, -0.46], [1.0, 0.095, 0.06, -0.53]];
  zug(u, aus) {
    const Z = Koerper.ZUG; if (u >= 1) return aus.set(Z[0][1], Z[0][2], Z[0][3]); let k = 0; while (u > Z[k + 1][0]) k++;
    const p = (i) => Z[(i + 8) % 8], a = p(k - 1), b = p(k), c = Z[k + 1], d = p(k + 2), t = (u - b[0]) / (c[0] - b[0]), s = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); return aus.set(s(1), s(2), s(3));
  }

  liegen(e) {
    // Beim Duckdive (tauchgang.js): tief = so fest hat er die Kanten im Griff. Beim Drücken kommt die Hüfte hoch, und der Kopf geht mit dem Blick mit
    const B = this.brett, tief = fasst(e), G = e.gang, h = { bein: [], arm: [], kopf: lage(v(0, -0.12 + clamp(e.blick ?? 0, -0.7, 0.7), -1), v(0, 1, clamp(e.blick ?? 0, -0.7, 0.7))), flach: B.hoch(0, 0.4) + 0.105 + 0.24 * (G?.huefte ?? 0) }, aktiv = Math.max(0, 1 - Math.min(...e.armT) / 1.6) * (1 - tief), wirr = this.wirr;
    const wieg = (Math.exp(-((e.armT[1] - 0.25) ** 2) / 0.03) - Math.exp(-((e.armT[0] - 0.25) ** 2) / 0.03)) * 0.14 * (1 - tief) + 0.38 * Math.sign(e.dreh ?? 0) * smooth(1.0, 2.2, Math.abs(e.dreh ?? 0)), seit = v(Math.sin(wieg), -Math.cos(wieg), 0);
    h.becken = lage(seit.clone().lerp(v(0, -1, 0), 0.5), v(0, 0.02, -1)); h.brust = (beta) => lage(v(seit.x, seit.y * Math.cos(beta), -Math.sin(beta)), v(0, Math.sin(beta), -Math.cos(beta)));
    for (const i of [0, 1]) {
      const s = i ? 1 : -1; h.bein.push({ p: v(), q: new Q4(), knie: v() });
      // zuletzt gezogen, gehalten oder Pause: dann liegt die Hand vorn auf dem Brett
      const u = e.armT[i] / this.takt[i], p = this.zug(u, v()), ruhe = smooth(0, 1, this.ruh[i] += clamp(smooth(1.35, 2.2, e.armT[i]) - this.ruh[i], -e.dt / 0.17, e.dt / 0.5)), halt = smooth(0.28, 0.45 + 0.25 * ruhe, e.halt[i]), n = smooth(0.46, 0.56, u) * (1 - smooth(0.66, 0.86, u));
      p.x += B.breit(p.z); p.lerp(v(0.155, B.hoch(0.155, -0.44) + 0.052, -0.44), ruhe).y += 0.28 * ruhe * (1 - ruhe); p.lerp(v(0.40, -0.24, -0.12), halt).y += 0.22 * halt * (1 - halt) * ruhe; const ein = smooth(0.80, 0.98, u) * (1 - ruhe) * (1 - halt), imZug = smooth(0.03, 0.20, u) * (1 - smooth(0.44, 0.56, u)) * (1 - ruhe) * (1 - halt) + smooth(0.5, 1, halt);
      const K = this.kante[i], an = (x) => v(x.x * s, x.y, x.z); p.lerp(an(K.p), tief); if (wirr) p.add(v(Math.sin(e.t * 4.3 + i * 2) * 0.16 + 0.1, Math.sin(e.t * 3.7 + i) * 0.2 + 0.1, Math.sin(e.t * 5.3 + i * 3) * 0.2));
      // In Ruhe liegt die Hand flach auf dem Deck, das zur Nase hin ansteigt
      const deck = (Math.max(B.hoch(0.13, -0.62), B.hoch(0.08, -0.62)) + 0.022 - B.hoch(0.155, -0.44) - 0.052) / 0.18, f = v(-0.10, lerp(-0.12, deck, ruhe), -1).lerp(v(0.02, -0.62, -1), u < 0.5 ? (1 - ruhe) * (1 - halt) : ein).lerp(v(0.04, -1, -0.05), imZug).lerp(v(0.22, -0.95, -0.30), n).lerp(an(K.f), tief), m = v(0, -1, 0.15).lerp(v(-0.15, -0.1, 1), imZug).lerp(an(K.m), tief);
      h.arm[i] = { w: 0, p: p.setX(p.x * s), o: v(), f: f.setX(f.x * s), m: m.setX(m.x * s), ell: v(s * lerp(0.8, 0.9, imZug), lerp(0.55, 0.85, n) - 0.3 * ruhe, 0.45 - 0.25 * imZug).lerp(v(s * KANTE.ellbogen[0], KANTE.ellbogen[1], KANTE.ellbogen[2]), tief), faust: lerp(lerp(lerp(-0.20, 0.03, ruhe), -0.06, imZug), 0.62, tief) };
    }
    return h;
  }

  // Beine im Liegen: Der Oberschenkel liegt auf dem Brett, der Unterschenkel schwingt wie ein Pendel mit Trägheit. a = hoch, b = zur Seite.
  // Beim Paddeln schlägt das Bein gegenüber dem ziehenden Arm nach unten, in der Pause pendeln beide lose. Dreht oder nickt das Brett, hinken sie nach
  beine(h, e, dt, huefte) {
    const B = this.brett, tief = fasst(e), G = e.gang, aktiv = Math.max(0, 1 - smooth(0.9, 2.4, Math.min(...e.armT))) * (1 - tief), gleit = e.gleitet ? 1 : 0, wirr = this.wirr, L = this.lageAlt ?? { psi: e.psi, w: e.welt.z }, puls = (t, m, b) => Math.exp(-(((t - m) / b) ** 2));
    const dg = clamp(Math.atan2(Math.sin(e.psi - L.psi), Math.cos(e.psi - L.psi)), -0.12, 0.12), dn = clamp(L.w - e.welt.z, -0.12, 0.12); this.lageAlt = { psi: e.psi, w: e.welt.z }; this.gleit = (this.gleit ?? 0) + (gleit - (this.gleit ?? 0)) * (1 - Math.exp(-dt / 0.25));
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, q = this.schwung[i], T = this.b[`thigh_${S[i]}`], [l1, l2] = this.mass[i].bein, t = e.t; this.ort(T); const hp = T.p.clone().add(huefte);
      const lose = 0.62 + 0.30 * Math.sin(t * 0.62 + i * 2.1) + 0.13 * Math.sin(t * 1.43 + i * 0.7), zug = 0.30 - 0.52 * puls(e.armT[1 - i], 0.15, 0.10) + 0.30 * puls(e.armT[1 - i], 0.36, 0.12) + 0.20 * puls(e.armT[i], 0.17, 0.12);
      const aT = lerp(lerp(lerp(lose, zug, aktiv), 0.12 + 0.04 * Math.sin(t * 9 + i * 3), this.gleit), i ? (G?.bein ?? 0.75) : 0.10 + 0.25 * (G?.bein ?? 0.4), tief) + wirr * 0.6 * Math.sin(t * 5.1 + i * 2), bT = (1 - tief) * (0.13 * Math.sin(t * 0.47 + 0.6 + i * 0.35) * (1 - aktiv) + 0.10 * (puls(e.armT[1], 0.2, 0.15) - puls(e.armT[0], 0.2, 0.15))) - s * 0.05 + wirr * 0.4 * Math.sin(t * 4.1 + i);
      const om = lerp(6.5, 13, Math.max(aktiv, this.gleit)), n = Math.max(1, Math.ceil(dt * 120)), d = dt / n; q.a += dn * 0.8; q.b += dg * 0.9; for (let k = 0; k < n; k++) { q.va += (om * om * (aT - q.a) - 1.05 * om * q.va) * d; q.a += q.va * d; q.vb += (om * om * 0.6 * (bT - q.b) - 0.9 * om * q.vb) * d; q.b += q.vb * d; }
      // Knie auf dem Deck, hinter dem Heck hängt es ein wenig tiefer. Die Füße bleiben über dem Brett, solange eines darunter ist
      const ab = s * (0.07 + 0.05 * Math.sin(t * 0.38 + i) * (1 - aktiv) + 0.12 * wirr), zk = hp.z + l1 * 0.99, heck = 0.46 * B.L, ky = zk < heck ? B.hoch(0.12, zk) + 0.055 : lerp(B.hoch(0.1, heck) + 0.055, 0.03, smooth(heck, heck + 0.25, zk)), el = Math.asin(clamp((ky + 0.02 * Math.max(0, q.a - 0.5) - hp.y) / l1, -0.7, 0.3));
      const kn = v(Math.sin(ab) * Math.cos(el), Math.sin(el), Math.cos(ab) * Math.cos(el)).multiplyScalar(l1).add(hp), min = kn.z + l2 < heck + 0.1 ? Math.asin(clamp((B.hoch(0.05, Math.min(heck, kn.z + l2)) + 0.07 - kn.y) / l2, -0.3, 0.6)) : -0.30, w = min + Math.log(1 + Math.exp((clamp(q.a, -0.6, 1.5) - min) * 14)) / 14, be = clamp(q.b, -0.5, 0.5);
      const d1 = v(Math.sin(be) * Math.cos(w), Math.sin(w), Math.cos(be) * Math.cos(w)), ab1 = v(Math.sin(be) * Math.sin(w), -Math.cos(w), Math.cos(be) * Math.sin(w)), k = h.bein[i]; k.p.copy(kn).addScaledVector(d1, l2);
      // Der Fuß hängt locker gestreckt am Schienbein und schlackert der Bewegung nach
      const fl = clamp(0.52 + 0.045 * q.va, 0.15, 1.0); k.q.copy(lage(d1.clone().multiplyScalar(Math.cos(fl)).addScaledVector(ab1, Math.sin(fl)), ab1.clone().multiplyScalar(Math.cos(fl)).addScaledVector(d1, -Math.sin(fl)))); k.knie.copy(kn).addScaledVector(hp, -0.5).addScaledVector(k.p, -0.5).add(v(0, -0.02, 0));
      // Duckdive: Der hintere Fuß steht mit dem Ballen auf dem Heck und drückt es hinunter, das Knie geht dabei nach außen
      const f = i ? 0 : clamp(G?.fuss ?? 0); if (f > 0) { const z = Math.min(0.37 * B.L, hp.z + 0.62), y = B.hoch(0, z); k.p.lerp(v(0.02, y + 0.10, z - 0.02), f); k.q.copy(weg(k.q, lage(v(-0.25, -0.75, 0.55), v(0, 0.5, 0.8)), f)); k.knie.normalize().lerp(v(s * 1.0, -0.12, -0.35), f); }
    }
  }

  sitzen(e) {
    const B = this.brett, h = { bein: [], arm: [], becken: lage(v(0, 0.10, -1), v(0, 1, 0.10)), brust: lage(v(0, -0.13, -1), v(0, 1, -0.13)), kopf: lage(v(0, -0.12, -1), v(0, 1, 0)) };
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, w = Math.sin(e.t * 1.9 + i * 2.4);
      h.bein.push({ p: v(s * (0.37 + 0.035 * w), -0.42 + 0.02 * Math.sin(e.t * 1.3 + i), -0.10 + 0.09 * Math.sin(e.t * 1.45 + i * 2.7)), q: lage(v(s * 0.25, -0.55, -1), v(0, 1, -0.5)), knie: v(s * 0.75, 0.45, -1) });
      h.arm.push({ w: 0, p: v(s * 0.20, 0.235, -0.06), o: v(), f: v(s * 0.05, -0.30, -1), m: v(s * 0.05, -1, 0.25), ell: v(s, -0.35, 0.5), faust: 0.12 });
    }
    return h;
  }

  // --- Mischen und Setzen ---
  static mische(a, b, k) {
    if (k <= 0) return a; if (k >= 1) return b; const m = (x, y) => (x.isQuaternion ? weg(x, y, k) : x.isVector3 ? x.clone().lerp(y, k) : typeof x === 'number' ? lerp(x, y, k) : Array.isArray(x) ? x.map((q, i) => m(q, y[i])) : Object.fromEntries(Object.keys(x).map((n) => [n, m(x[n], y[n])]))); return m(a, b);
  }
  // Rumpf vom Becken zum Kopf legen. Zurück kommt der Ort der Augen
  rumpf(h, ort) {
    const B = this.b, setz = (n, d) => { const k = B[n]; k.d.copy(d); k.q.copy(d).multiply(k.q0); if (k.eltern && n !== 'pelvis') this.ort(k); }; B.pelvis.p.copy(ort); setz('pelvis', h.becken);
    for (const [n, k] of [['spine_01', 0.30], ['spine_02', 0.68], ['spine_03', 1]]) setz(n, h.becken.clone().slerp(h.brust, k));
    setz('neck_01', h.brust.clone().slerp(h.kopf, 0.45)); setz('head', h.kopf); return B.head.p.clone().add(this.auge0.clone().applyQuaternion(h.kopf));
  }
  ort(k) { const e = k.eltern; k.p.copy(k.p0).sub(e.p0).applyQuaternion(e.d).add(e.p); }
  // Steckt eine Kugel im Brett? Zurück kommt der kürzeste Weg heraus, zur Seite oder nach oben. Querschnitt = Rechteck mit runden Kanten
  // seitlich: nur zur Seite, für den Unterarm, dessen Hand schon neben dem Brett im Wasser ist
  frei(p, r, seitlich) {
    const B = this.brett, t = 0.46 - p.z / B.L; if (t < -0.01 || t > 1.01) return null; const hw = B.breit(p.z), s = p.x < 0 ? -1 : 1, x = Math.abs(p.x), o = B.hoch(Math.min(x, hw * 0.75), p.z), u = B.unten(p.z), h = Math.max(0.004, (o - u) / 2), k = Math.min(h, 0.02, hw), dx = x - (hw - k), dy = p.y - (o + u) / 2, ay = Math.abs(dy) - (h - k);
    if (dx <= 0 && ay <= 0) { const seite = hw + r - x, hoch = o + r - p.y; return seitlich || seite < hoch ? v(s * seite, 0, 0) : v(0, hoch, 0); }
    const a = Math.max(dx, 0), b = Math.max(ay, 0), d = Math.hypot(a, b); if (d >= k + r) return null; if (seitlich) return v(s * Math.max(0, hw + r * Math.sqrt(Math.max(0, 1 - (b / (k + r)) ** 2)) - x), 0, 0); const g = (k + r - d) / Math.max(d, 1e-4); return v(a * g * s, b * g * Math.sign(dy), 0);
  }
  // Weicher Übergang zwischen „nur zur Seite“ (k = 0) und „kürzester Weg“ (k = 1). Hart umgeschaltet springt die Hand an der Kante hin und her
  freiW(p, r, k) {
    if (k <= 0 || k >= 1) return this.frei(p, r, k <= 0); const a = this.frei(p, r, true), b = this.frei(p, r); return a || b ? (a ?? v()).lerp(b ?? v(), k) : null;
  }
  // Dasselbe für die Hand: Sie merkt sich, ob sie über oder unter dem Brett ist, und geht an der Kante immer außen vorbei. Ohne Gedächtnis springt sie zwischen oben und unten hin und her
  handFrei(p, r, ueber) {
    const B = this.brett; if (!this.frei(p, r)) return null; const hw = B.breit(p.z), x = Math.abs(p.x), o = B.hoch(Math.min(x, hw * 0.75), p.z), u = B.unten(p.z), h = Math.max(0.004, (o - u) / 2), k = Math.min(h, 0.02, hw), a = Math.max(0, x - (hw - k)), s = ueber ? 1 : -1;
    const senk = (o + u) / 2 + s * (h - k + Math.sqrt(Math.max(0, (k + r) ** 2 - a * a))) - p.y; return v(0, s * Math.max(0, s * senk), 0).lerp(this.frei(p, r) ?? v(), smooth(hw - k, hw - k + (k + r) * 0.7, x));
  }
  // Faust um den Griff: Ellbogen, Handgelenk und Griff liegen im Zug auf einer Linie, die Faust steht quer zum Griff. Zurück kommen Ort und Drehung der Hand
  halten(schulter, a, f, m) {
    const u = a.stange.clone().sub(this.gelenk(schulter, a.stange, [m.arm[0], m.arm[1] + f.weit], a.ell).mitte); u.addScaledVector(a.quer, -u.dot(a.quer)).normalize();
    const kn = Math.atan2(GRIFF.sitz[2], GRIFF.sitz[0]), quer = a.quer.clone().multiplyScalar(f === this.faust[1] ? -1 : 1), q0 = new Q4().setFromRotationMatrix(M.makeBasis(f.vorn, f.quer, f.vorn.clone().cross(f.quer))), s = Math.sign(f.vorn.clone().cross(f.quer).dot(f.innen)), vorn = u.clone(), innen = u.clone().cross(quer).multiplyScalar(s);
    vorn.multiplyScalar(Math.cos(kn)).addScaledVector(innen, -Math.sin(kn)); const d = new Q4().setFromRotationMatrix(M.makeBasis(vorn, quer, vorn.clone().cross(quer))).multiply(q0.invert()); return { d, p: a.stange.clone().sub(f.mitte.clone().applyQuaternion(d)) };
  }
  // Hände beim Fahren: Jede hängt an einer Feder dort, wo sie gegenüber ihrer Schulter hingehört, und hat Masse. Gerechnet wird in den Achsen der Welt, sonst risse jedes Kippen des Bretts sie mit
  schwingen(dt, e, neu) {
    const R = new THREE.Matrix3().setFromMatrix4(e.raum ?? new THREE.Matrix4()), Z = R.clone().transpose(), B = this.b, L = this.mass[0].arm, weit = (w) => Math.sqrt(L[0] ** 2 + L[1] ** 2 - 2 * L[0] * L[1] * Math.cos(w)), kurz = weit(ARM.knick), lang = weit(ARM.streck), erst = !this.arme; this.arme ??= [0, 1].map(() => ({ x: v(), v: v(), z: v(), zv: v(), s: null, sv: null, pol: null, dreh: 0 })); 
    for (const i of [0, 1]) {
      const a = this.arme[i], sch = B['upperarm_' + S[i]].p, hin = neu[i].clone(); for (let k = 0; k < 4; k++) { const r = this.vorbei(sch, hin); if (!r) break; hin.add(r); }      // das Ziel selbst liegt nie im Körper, der Weg dorthin auch nicht
      const ziel = hin.sub(sch).applyMatrix3(R), ort = sch.clone().applyMatrix4(e.raum ?? new THREE.Matrix4()); let stoss = v();
      if (erst) { a.x.copy(this.haende[i]).sub(sch).applyMatrix3(R); a.z.copy(ziel); }
      if (this.fertig && this.hand?.[i]) { a.x.copy(this.hand[i].r); a.v.copy(this.hand[i].rv); a.pol = this.pol[i].pol.clone(); a.dreh = this.pol[i].dreh; }      // Ende des Aufstehens: Ort und Tempo übernehmen
      if (dt > 0) {
        if (a.s && ort.distanceTo(a.s) < 1.2) { const sv = ort.clone().sub(a.s).divideScalar(dt); if (a.sv) stoss = sv.clone().sub(a.sv).divideScalar(dt).clampLength(0, 60).multiplyScalar(-ARM.masse); a.sv = sv; } else a.sv = null; a.s = ort;
        // Der eigene Körper ist weich: Kommt die Hand ihm nahe, drückt er sie weg
        const druck = this.vorbei(sch, a.x.clone().applyMatrix3(Z).add(sch))?.applyMatrix3(R).multiplyScalar(500).clampLength(0, 45), raus = druck?.clone().normalize();
        const n = Math.max(1, Math.ceil(dt / ARM.takt - 1e-6)), d = dt / n, zv = ziel.clone().sub(a.z).divideScalar(dt).clampLength(0, 5), w = ARM.w[i] * (e.ruecken ? 1 + 0.5 * clamp(e.sprung ?? 0) : 1), z0 = a.z.clone();      // beim Kopfsprung wirft er die Arme nach vorn, mit dem Rücken zur Welle haben sie den weiteren Weg
        for (let k = 1; k <= n; k++) { const t = z0.clone().lerp(ziel, k / n), vt = a.zv.clone().lerp(zv, k / n), f = t.sub(a.x).multiplyScalar(w * w).addScaledVector(a.v, -2 * ARM.d * w).addScaledVector(vt, 2 * ARM.d * w * ARM.mit).clampLength(0, ARM.kraft).add(stoss); if (druck) { const q = f.dot(raus); if (q < 0) f.addScaledVector(raus, -q); f.add(druck); } { const l = a.x.length(), s = smooth(lang * 0.84, lang, l), r = a.x.clone().divideScalar(l); if (s > 0) f.addScaledVector(r, -s * (Math.max(0, f.dot(r)) + 28 * Math.max(0, a.v.dot(r)))); }      // kurz vor der vollen Streckung bremst der Arm
          a.v.addScaledVector(f.clampLength(0, 58), d); a.x.addScaledVector(a.v, d);
          const l = a.x.length(), g = clamp(l, kurz, lang); if (g !== l) { a.x.multiplyScalar(g / l); const r = a.x.clone().normalize(), q = a.v.dot(r); if ((g < l) === (q > 0)) a.v.addScaledVector(r, -q); } }
        a.z.copy(ziel); a.zv.copy(zv);
      }
      this.haende[i].copy(a.x).applyMatrix3(Z).add(sch);
    }
  }
  // Wohin zeigt der Ellbogen? Er dreht um die Linie Schulter-Hand, mit eigenem Schwung und in der Welt, und sucht sich einen Weg am Rumpf vorbei
  ellbogen(i, soll, schulter, ziel, arm, a = this.arme[i]) {
    const dt = this.dauerBild, zu = ziel.clone().sub(schulter).normalize(), t = soll.clone(), sicher = smooth(0.05, 0.25, t.clone().addScaledVector(zu, -t.dot(zu)).length());
    // Läge er dort im Körper, nimmt er die nächste freie Stelle auf dem Kreis um diese Linie, bei zwei gleich nahen die äußere
    t.addScaledVector(zu, -t.dot(zu)); if (t.lengthSq() < 1e-6) t.set(zu.y, -zu.x, 0.01).addScaledVector(zu, -0.01 * zu.z); t.normalize(); const steckt = (pol) => this.ausKoerper(this.gelenk(schulter, ziel, arm, pol).mitte, 0.055)?.length() ?? 0;
    { let best = steckt(t); if (best > 0) { const s = Math.sign(t.clone().cross(this.b['upperarm_' + S[i]].p.clone().sub(this.b['upperarm_' + S[1 - i]].p)).dot(zu)) || 1, t0 = t.clone(); for (let k = 2; k < 24 && best > 0; k++) { const p = t0.clone().applyAxisAngle(zu, s * (k & 1 ? -1 : 1) * (k >> 1) * 0.24), q = steckt(p); if (q < best - 1e-4) { best = q; t.copy(p); } } } }
    if (!a.pol) { a.pol = t.clone().applyMatrix3(this.zurWelt); a.dreh = 0; return t; }
    const n = a.pol.clone().applyMatrix3(this.zumBrett); n.addScaledVector(zu, -n.dot(zu)); if (n.lengthSq() < 1e-4) n.copy(t); n.normalize();
    // Gezählt wird der Winkel von außen (0) nach beiden Seiten. So schwenkt der Ellbogen immer außen herum und nie durch den Bauch
    const aussen = this.b['upperarm_' + S[i]].p.clone().sub(this.b['upperarm_' + S[1 - i]].p).normalize(), wi = (x, y) => Math.atan2(x.clone().cross(y).dot(zu), x.dot(y)); aussen.addScaledVector(zu, -aussen.dot(zu)); const klar = aussen.length() > 0.3; aussen.normalize();
    if (dt > 0) { const fehl = (klar ? wi(aussen, t) - wi(aussen, n) : wi(n, t)) * sicher, eng = steckt(n) > 0, w = eng ? 16 : 11, max = eng ? 15 : 9, o = { w: -fehl, wV: a.dreh }; nach(o, 'w', 0, w, dt); a.dreh = clamp(o.wV, -max, max); n.applyAxisAngle(zu, clamp(o.w + fehl, -max * dt, max * dt)); }
    a.pol.copy(n).applyMatrix3(this.zurWelt); return n;
  }
  // Drehung eines Rumpfteils mit Masse: gedämpfte Feder in den Achsen der Welt, höchstens 230 rad/s². q wird überschrieben
  traege(i, q, raum, dt) {
    const R = raum.clone(); if (R.determinant() < 0) R.premultiply(new THREE.Matrix4().makeScale(-1, 1, 1)); const W = new Q4().setFromRotationMatrix(R), ziel = W.clone().multiply(q), a = (this.masse ??= [])[i];
    const zu = (von0, nach0) => { const d = nach0.clone().multiply(von0.clone().invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); const s = Math.hypot(d.x, d.y, d.z); return s < 1e-7 ? v() : v(d.x, d.y, d.z).multiplyScalar(2 * Math.atan2(s, d.w) / s); };
    if (!a) { this.masse[i] = { q: ziel.clone(), w: v(), z: ziel.clone() }; return; }
    if (dt > 0) { const n = Math.max(1, Math.ceil(dt / ARM.takt - 1e-6)), d = dt / n, w = 24, soll = zu(a.z, ziel), zv = soll.clone().divideScalar(dt).clampLength(0, 9); for (let k = 1; k <= n; k++) { const t = a.z.clone().slerp(ziel, k / n); a.w.addScaledVector(zu(a.q, t).multiplyScalar(w * w).addScaledVector(a.w, -2 * w).addScaledVector(zv, 2 * w * 0.75).clampLength(0, 230), d); const l = a.w.length(); if (l > 1e-6) a.q.premultiply(new Q4().setFromAxisAngle(a.w.clone().divideScalar(l), l * d)); } a.q.normalize(); a.z.copy(ziel); }
    q.copy(W.invert().multiply(a.q));
  }
  // Geht der Arm von der Schulter zur Hand am Körper vorbei? Zurück kommt, wohin die Hand ausweichen muss
  vorbei(schulter, hand) {
    const weg = this.ausKoerper(hand, 0.075) ?? v(); for (const t of [0.45, 0.72]) { const r = this.ausKoerper(schulter.clone().lerp(hand, t), 0.015); if (r) { r.multiplyScalar(0.8 / t); if (r.lengthSq() > weg.lengthSq()) weg.copy(r); } } return weg.lengthSq() > 1e-8 ? weg : null;
  }
  // Steckt ein Punkt (mit Halbmesser r) im Rumpf oder in einem Oberschenkel? Zurück kommt der Weg hinaus. Der Rumpf ist breiter als tief
  ausKoerper(p, r) {
    const B = this.b, u = B.pelvis.p, d = B.neck_01.p.clone().sub(u), l = d.length(); d.normalize(); const x = p.clone().sub(u), t = x.dot(d), weg = v();
    if (t > -0.05 && t < l * 0.93) { const quer = B.upperarm_r.p.clone().sub(B.upperarm_l.p); quer.addScaledVector(d, -quer.dot(d)).normalize(); const tief = d.clone().cross(quer), a = x.dot(quer), b = x.dot(tief), A = 0.160 + r, C = 0.105 + r, f = Math.hypot(a / A, b / C);
      if (f < 1) { const g = 1 / Math.max(f, 0.15) - 1; weg.addScaledVector(quer, a * g).addScaledVector(tief, b * g); } }
    for (const s of S) { const a = B['thigh_' + s].p, k = B['calf_' + s].p, q = k.clone().sub(a), m = clamp(p.clone().sub(a).dot(q) / q.lengthSq(), 0.15, 1), n = p.clone().add(weg).sub(a).addScaledVector(q, -m), e = n.length(), R = lerp(0.085, 0.060, m) + r; if (e < R && e > 1e-4) weg.addScaledVector(n, R / e - 1); }
    return weg.lengthSq() > 1e-8 ? weg : null;
  }
  // Zwei Knochen von a nach ziel, das Gelenk zeigt nach pol
  gelenk(a, ziel, [l1, l2], pol) {
    const d = ziel.clone().sub(a), L = clamp(d.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.998); d.normalize(); const n = pol.clone().addScaledVector(d, -pol.dot(d)); if (n.lengthSq() < 1e-6) n.set(d.y, -d.x, 0.01); n.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)); return { mitte: a.clone().addScaledVector(d, x).addScaledVector(n, y), ende: a.clone().addScaledVector(d, L), n };
  }

  // Mit dem Rücken zur Welle liegt der Kopf im Turn über den Fersen, und tief in der Hocke säße das Becken genau auf dem hinteren Fuß.
  // Dann wüsste das Knie nicht mehr, wohin: Das Becken weicht zur Ferse und nach oben aus. true = es hat sich bewegt
  platz(b, becken) {
    const t = this.b.thigh_l; this.ort(t); const d = t.p.clone().sub(b.p), w = v(0.83, 0.56, 0), l = d.length(), nah = 0.34; if (l >= nah - 1e-3) return false;
    const a = d.dot(w); becken.addScaledVector(w, -a + Math.sqrt(a * a + nah * nah - l * l)); return true;
  }
  knieZu(b, huefte) { const hin = b.p.clone().sub(huefte).normalize(), knie = b.knie.clone().normalize(), seit = Math.hypot(knie.x, knie.y); knie.applyQuaternion(new Q4().setFromUnitVectors(v(0, -1, 0), hin)).y += seit * smooth(0.2, 0.95, Math.hypot(hin.x, hin.z)); return knie; }
  // Bein vom Hüftgelenk zum Fuß auf dem Brett. knie: dahin zeigt die Kniescheibe
  beinAuf(i, b, knie) {
    const B = this.b, s = S[i], t = B['thigh_' + s], c = B['calf_' + s], f = B['foot_' + s], ba = B['ball_' + s]; const g = this.gelenk(t.p, b.p, this.mass[i].bein, knie), zv = v(0, 0, 1);
    const r1 = c.p0.clone().sub(t.p0), r2 = f.p0.clone().sub(c.p0); t.d.copy(von(r1, zv, g.mitte.clone().sub(t.p), g.n)); t.q.copy(t.d).multiply(t.q0); this.ort(c); c.d.copy(von(r2, zv, g.ende.clone().sub(g.mitte), g.n)); c.q.copy(c.d).multiply(c.q0); this.ort(f);
    f.d.copy(b.q); f.q.copy(f.d).multiply(f.q0); this.ort(ba); ba.d.copy(f.d); ba.q.copy(ba.d).multiply(ba.q0);
  }

  update(dt, e) {
    const B = this.b; this.t += dt; nach(this, 'lean', clamp(e.lean ?? 0, -1, 1), 17, dt); nach(this, 'huefte', clamp(e.lean ?? 0, -1, 1), 9, dt); nach(this, 'tief', clamp(e.crouch ?? 0), 6, dt); nach(this, 'hoch', clamp(e.hoch ?? 0, -6, 6), 12, dt); if (e.lage) this.setBrett(e.lage);
    this.zurWelt = new THREE.Matrix3().setFromMatrix4(e.raum ?? new THREE.Matrix4()); this.zumBrett = this.zurWelt.clone().transpose(); this.dauerBild = dt;
    const see = e.art === 'wasser', w1 = 1 - Math.exp(-dt / 0.13); nach(this, 'luft', e.air ? 1 : 0, 11, dt); nach(this, 'roehre', e.inTube ? 1 : 0, 8, dt); this.wirr += ((e.zustand === 'unten' ? 1 : 0) - this.wirr) * w1;
    let h;
    if (see) {
      this.achse = null;
      // Der Zug dauert so lange wie der Abstand zwischen zwei Tastendrücken derselben Seite, dann ist die Hand rechtzeitig wieder vorn
      for (const i of [0, 1]) { if (e.armT[i] < this.armT[i]) this.takt[i] = clamp(this.armT[i] * 0.98, 0.58, 1.0); this.armT[i] = e.armT[i]; }
      e.dt = dt; h = this.liegen(e);
      // Der Rücken biegt sich so weit durch, dass das Becken auf dem Brett liegt
      let lo = -0.2, hi = 1.0; const beta = h.brust; for (let i = 0; i < 9; i++) { const b = (lo + hi) / 2; h.brust = beta(b); const y = e.auge.y - this.rumpf(h, v(0, 0, 0)).y; y > h.flach ? (lo = b) : (hi = b); } this.bogen = lo;
      const huefte = e.auge.clone().sub(this.rumpf(h, v(0, 0, 0))); this.beine(h, e, dt, huefte); delete h.flach;
      this.sitz += clamp(e.sitz - this.sitz, -dt / 0.42, dt / 0.42); if (this.sitz > 0) { const sitz = this.sitzen(e); gleich(sitz, h); const q = smooth(0.05, 0.95, this.sitz); h = Koerper.mische(h, sitz, q);
        // Die Füße gehen im Bogen außen um die Hüfte herum nach vorn, auf der geraden Linie liefen sie durch sie hindurch
        if (q < 1) { const bo = Math.sin(Math.PI * q); h.bein.forEach((k, i) => k.p.add(v((i ? 1 : -1) * 0.34 * bo, -0.22 * bo, 0))); } }
    } else { h = this.stehen(e); if (e.sprung > 0) { const s = this.strecken(e); gleich(s, h); h = Koerper.mische(h, s, e.sprung); } }

    // Aufstehen, Hinlegen: Die letzte Haltung wird festgehalten und am Ende Gelenk für Gelenk in die neue überblendet
    if (this.art !== e.art) {
      if (this.art && this.lokal && !e.griff) { this.alt = this.lokal; this.lokal = null; this.mix = 0; this.nass = this.art === 'wasser' || see; this.dauer = this.art === 'seil' ? (e.ruecken ? 0.55 : 0.42) : see ? 0.50 : e.ruecken ? 0.68 : 0.62;
        // Beim Aufstehen und Hinlegen liegt das Brett plötzlich anders, nach dem Durchtauchen gilt wieder sein Raum. Haltung und Hände bleiben dabei, wo sie sind
        if (this.raum && e.raum) { const um = e.raum.clone().invert().multiply(this.raum), q = new Q4().setFromRotationMatrix(um); this.alt.pelvis.premultiply(q); this.haende?.forEach((p) => (this.sprung ? p.applyMatrix4(um) : p)); }
      } else this.mix = 1;
      this.art = e.art; }
    this.sprung = e.sprung > 0; if (e.raum) (this.raum ??= new THREE.Matrix4()).copy(e.raum);
    { const war = this.mix < 1; if (war) this.mix = Math.min(1, this.mix + dt / this.dauer); this.fertig = war && this.mix >= 1; }
    this.jetzt = h; if (e.griff) { this.zu = 1; this.offen = 1; } else { this.zu = Math.max(0, this.zu - dt / 0.09); this.offen = Math.max(0, this.offen - dt / 0.8); }      // losgelassen: Die Finger springen auf und bleiben einen Moment gespreizt

    // Rumpf ans Auge hängen, dann so weit absenken, dass beide Füße erreichbar sind. Im Wasser stehen sie nirgends, da bleibt der Kopf am Auge
    const becken = e.auge.clone().sub(this.rumpf(h, v(0, 0, 0))), nachgedreht = new Q4(); this.zieh = 0;
    const mal = see ? 0 : e.ruecken ? 14 : 6; for (let k = 0; k < mal; k++) { this.rumpf(h, becken); let gut = true; for (const i of [0, 1]) { const t = B[`thigh_${S[i]}`]; this.ort(t); const d = h.bein[i].p.clone().sub(t.p), l = d.length(), max = (this.mass[i].bein[0] + this.mass[i].bein[1]) * 0.985; if (l > max) { becken.addScaledVector(d, (l - max) / l * 0.75); this.zieh += l - max; gut = false; } } if (e.ruecken && !see) { this.rumpf(h, becken); if (this.platz(h.bein[0], becken)) gut = false; } if (gut) break; }
    // Auch der Oberkörper hat Masse: Tief in der Hocke und bei harten Landungen spränge er sonst in einem Bild um bis zu 35 Grad. Danach passt sich das Becken noch einmal an Auge und Füße an
    if (!see && !e.griff && e.raum) {
      const soll = h.brust.clone(); [h.becken, h.brust].forEach((q, i) => this.traege(i, q, e.raum, dt)); nachgedreht.premultiply(h.brust.clone().multiply(soll.invert())); becken.copy(e.auge).sub(this.rumpf(h, v(0, 0, 0))); this.zieh = 0;
      for (let k = 0; k < 8; k++) { this.rumpf(h, becken); let gut = true; for (const i of [0, 1]) { const t = B[`thigh_${S[i]}`]; this.ort(t); const d = h.bein[i].p.clone().sub(t.p), l = d.length(), max = (this.mass[i].bein[0] + this.mass[i].bein[1]) * 0.985; if (l > max) { becken.addScaledVector(d, (l - max) / l * 0.75); this.zieh += l - max; gut = false; } } if (e.ruecken) { this.rumpf(h, becken); if (this.platz(h.bein[0], becken)) gut = false; } if (gut) break; }
    } else this.masse = null;
    this.rumpf(h, becken); const k0 = B.pelvis;

    for (const i of [0, 1]) {
      const b = h.bein[i], t = B['thigh_' + S[i]]; this.ort(t);
      // Die Kniescheibe dreht mit dem Bein mit. Liegt es fast waagrecht (harter Turn, der Körper neben dem Brett), fallen die Knie zur Nase statt nach unten
      const knie = see ? b.knie.clone().normalize() : this.knieZu(b, t.p);
      this.beinAuf(i, b, knie);
    }
    // Arme: Die Hand läuft ihrem Ziel mit etwas Trägheit nach, sonst springt sie bei schnellen Armzügen
    const mitte = B.upperarm_l, kl = [B.clavicle_l, B.clavicle_r]; for (const i of [0, 1]) { kl[i].d.copy(B.spine_03.d); this.ort(kl[i]); const o = B['upperarm_' + S[i]]; this.ort(o); }
    const zw = mitte.p.clone().add(B.upperarm_r.p).multiplyScalar(0.5), A = e.oben.clone().normalize(), dreh = nachgedreht.slerp(new Q4(), clamp(e.sprung ?? 0)).multiply(new Q4().setFromUnitVectors(v(0, 1, 0), this.achse ?? A)), neu = h.arm.map((a) => a.p.clone().lerp(a.o.clone().applyQuaternion(dreh).add(zw), a.w));
    if (this.fertig && see && this.hand && e.raum) { const Z = new THREE.Matrix3().setFromMatrix4(e.raum).transpose(); [mitte, B.upperarm_r].forEach((o, i) => { this.haende[i].copy(this.hand[i].r).applyMatrix3(Z).add(o.p); this.tempo[i].copy(this.hand[i].rv).applyMatrix3(Z); this.ell[i] = this.pol[i].pol.clone().applyMatrix3(Z); }); }
    if (!this.haende) this.haende = neu.map((p) => p.clone()); if (!see && !e.griff) this.schwingen(dt, e, neu); else this.arme = null; if (see || e.griff) { this.haende.forEach((p, i) => { const V = this.tempo[i], n = Math.max(1, Math.ceil(dt / ARM.takt - 1e-6)), d = dt / n, nah = see && fasst(e) < 0.3 && this.sitz < 0.5, vf = h.arm[i].f.clone().normalize(), vq = vf.clone().cross(h.arm[i].m).normalize();
        // Die Seite wechselt erst, wenn kein Finger mehr am Brett liegt
        if (!TASTER.some(([x, y, r]) => this.frei(p.clone().addScaledVector(vf, x).addScaledVector(vq, y), r))) { const F = this.brett, w = F.breit(p.z); if (p.y > F.hoch(Math.min(Math.abs(p.x), w * 0.75), p.z) + 0.025) this.ueber[i] = true; else if (p.y < F.unten(p.z) - 0.02) this.ueber[i] = false; }
        // Liegt das Ziel auf der anderen Seite des Bretts, geht die Hand erst zur Kante, dann hinauf oder hinunter
        // Das Ziel liegt nie weiter weg, als der Arm reicht, und kurz vor der vollen Streckung gibt er weich nach
        // An der Kante im Duckdive geht die ganze Schulter mit, so weit reicht er dann weiter
        const sch = B['upperarm_' + S[i]].p, hin = neu[i].clone().sub(sch), fern = hin.length(), mit = see ? 0.17 * fasst(e) : 0; if (see) hin.multiplyScalar((nachgeben(fern - mit, this.mass[i].arm) + mit) / fern); hin.add(sch); if (nah && p.z > -this.brett.L * 0.54 && p.z < this.brett.L * 0.46) { const F = this.brett, w = F.breit(p.z), o = F.hoch(Math.min(Math.abs(p.x), w * 0.75), p.z), u = F.unten(p.z), auf = this.ueber[i]; if (auf ? hin.y < o : hin.y > u) { const s = i ? 1 : -1, k = smooth(w + 0.01, w + 0.07, p.x * s), hoehe = auf ? Math.max(hin.y, o + 0.05) : Math.min(hin.y, u - 0.06); hin.x = s * Math.max(hin.x * s, w + 0.09); hin.y = lerp(hoehe, hin.y, k); } }
        for (let k = 0; k < n; k++) { V.addScaledVector(hin.clone().sub(p).multiplyScalar(33 * 33).addScaledVector(V, -66).clampLength(0, 110), d).clampLength(0, 7.5);
        // Kurz vor dem Brett bremst die Hand ab, statt aufzuschlagen
        const f = nah && this.handFrei(p, 0.034 + 0.06, this.ueber[i]); if (f) { const l = f.length(), r = f.divideScalar(Math.max(l, 1e-5)), q = -V.dot(r), max = Math.sqrt(2 * 90 * Math.max(0, 0.06 - l)) + 5 * smooth(0.05, 0.5, this.sitz); if (q > max) V.addScaledVector(r, q - max); }
        p.addScaledVector(V, d); }
      // Die Hand gleitet übers Deck zur Kante und erst dort hinunter
      if (see && fasst(e) < 0.3 && this.sitz < 0.5) { const f = h.arm[i].f.clone().normalize(), q = f.clone().cross(h.arm[i].m).normalize(); for (let k = 0; k < 4; k++) { let w = null; for (const [x, y, r] of TASTER) { const g = this.handFrei(p.clone().addScaledVector(f, x).addScaledVector(q, y), r, this.ueber[i]); if (g && (!w || g.length() > w.length())) w = g; } if (!w) break; p.addScaledVector(w, 1 - smooth(0.15, 0.5, this.sitz)); w.normalize(); const rein = V.dot(w); if (rein < 0) V.addScaledVector(w, -rein); } } }); }      // schneller als 7,5 m/s und 11 g ist keine Hand
    // Der Griff bleibt so nah am Körper, dass kein Arm ganz durchgestreckt ist
    if (e.griff) for (let k = 0; k < 2; k++) { const zuWeit = Math.max(...[0, 1].map((i) => h.arm[i].stange.distanceTo(B['upperarm_' + S[i]].p) - GRIFF.streck * (this.mass[i].arm[0] + this.mass[i].arm[1] + this.faust[i].weit))); if (zuWeit > 0) for (const a of h.arm) a.stange.addScaledVector(e.griff.zug, -zuWeit * 1.1); }
    for (const i of [0, 1]) {
      const s = S[i], m = this.mass[i], a = h.arm[i], c = kl[i], u = B['upperarm_' + s], l = B['lowerarm_' + s], hd = B['hand_' + s]; let ziel = this.haende[i];
      const fa0 = this.faust[i], halt = a.stange && this.halten(u.p, a, fa0, m); if (halt) { ziel = halt.p; this.haende[i].copy(ziel); }

      // Das Schlüsselbein geht mit, wenn die Hand weit weg ist
      const ri = ziel.clone().sub(u.p), weit = smooth(0.30, 0.52, ri.length()) * (see ? 0.55 : 0.30), ruh = u.p.clone().sub(c.p).normalize(); ri.normalize(); c.d.premultiply(new Q4().setFromUnitVectors(ruh, ruh.clone().lerp(ri, weit).normalize())); c.q.copy(c.d).multiply(c.q0); this.ort(u);
      const kipp = new Q4().slerp(dreh, a.w), ell = a.ell.clone().normalize().applyQuaternion(kipp), zu = ziel.clone().sub(u.p).normalize(); ell.addScaledVector(zu, -ell.dot(zu)).normalize(); 
      // Der Ellbogen dreht um die Linie Schulter-Hand, höchstens 9 rad/s. Sonst klappt er um, wenn die Hand genau in seine Richtung zeigt
      if (this.arme) ell.copy(this.ellbogen(i, ell, u.p, ziel, m.arm)); else if (this.ell[i]) { const al = this.ell[i].addScaledVector(zu, -this.ell[i].dot(zu)); if (al.lengthSq() > 1e-4) { al.normalize(); const wi = Math.atan2(al.clone().cross(ell).dot(zu), al.dot(ell)); ell.copy(al).applyAxisAngle(zu, clamp(wi * (1 - Math.exp(-dt / 0.08)), -9 * dt, 9 * dt)); } } this.ell[i] = ell.clone();
      // Hand, Finger, Unterarm und Ellbogen schieben sich an der Brettkante vorbei statt hindurch
      if (see && fasst(e) < 0.3 && this.sitz < 0.5) { ziel = ziel.clone(); const kraft = (1 - smooth(0, 0.3, fasst(e))) * (1 - smooth(0.15, 0.5, this.sitz)); const quer = a.f.clone().cross(a.m).normalize(); for (let k = 0; k < 14; k++) {
        const g0 = this.gelenk(u.p, ziel, m.arm, ell), hand = v(), arm = v(), pol = v(), un = g0.ende.clone().sub(g0.mitte).normalize(), hf = a.f.clone().normalize(), knick = hf.angleTo(un); if (knick > 0.95) hf.applyAxisAngle(hf.clone().cross(un).normalize(), knick - 0.95);      // so weit knickt das Handgelenk wirklich
        const drauf = (p, r, wer, w) => { const f = this.handFrei(p, r, this.ueber[i]); if (f && f.length() * w > wer.length()) wer.copy(f).multiplyScalar(w); }, nebenan = smooth(-0.01, 0.07, g0.ende.y), an = (x, y) => g0.ende.clone().addScaledVector(hf, x).addScaledVector(quer, y);
        drauf(an(0, 0), 0.032, hand, 1); for (const y of [-0.034, 0.034]) { drauf(an(0.075, y), 0.020, hand, 1); drauf(an(0.14, y), 0.014, hand, 1); drauf(an(0.07, y * 1.9), 0.010, hand, 1); drauf(an(0.085, y * 2.6), 0.012, hand, 1); } drauf(an(0.18, 0), 0.012, hand, 1);
        for (const x of [0.8, 0.55, 0.3]) { const f = this.freiW(g0.mitte.clone().lerp(g0.ende, x), 0.046 - 0.012 * x, nebenan); if (f) { if (f.length() * x > arm.length()) arm.copy(f).multiplyScalar(x); pol.addScaledVector(f, 1.4 * (1.1 - x)); } } { const f = this.freiW(g0.mitte, 0.052, nebenan); if (f) pol.addScaledVector(f, 1.5); }
        if (hand.lengthSq() + arm.lengthSq() + pol.lengthSq() < 1e-8) break; ziel.addScaledVector(hand.length() > arm.length() ? hand : arm, kraft); if (pol.lengthSq() > 1e-8) ell.copy(g0.mitte).add(pol.multiplyScalar(kraft)).sub(u.p.clone().add(ziel).multiplyScalar(0.5)); } 
        }
      const g = this.gelenk(u.p, ziel, m.arm, ell), r1 = l.p0.clone().sub(u.p0), r2 = hd.p0.clone().sub(l.p0), li = hd.p0.clone().sub(u.p0).normalize();
      u.d.copy(von(r1, m.ell, g.mitte.clone().sub(u.p), g.n)); u.q.copy(u.d).multiply(u.q0); this.ort(l); const unter = g.ende.clone().sub(g.mitte).normalize(); l.d.copy(von(r2, m.ell, unter, g.n)); void li;
      { const f = a.f.clone().applyQuaternion(kipp).normalize(); if (a.w > 0) f.lerp(unter, 0.62 * a.w); hd.d.copy(halt ? halt.d : von(m.f, m.m, f, a.m.clone().applyQuaternion(kipp))); }
      // Das Handgelenk knickt höchstens so weit, wie es ein echtes kann. Drehen tut sich der ganze Unterarm
      const fd = m.f.clone().applyQuaternion(hd.d), w = fd.angleTo(unter), fest = see ? smooth(0.45, 0.95, fasst(e)) * (1 - clamp(this.wirr)) : 0, max = 0.95;
      if (w > max && !halt) hd.d.premultiply(new Q4().setFromAxisAngle(fd.clone().cross(unter).normalize(), (w - max) * (1 - fest)));      // an der Kante bleibt die Hand liegen, der Arm richtet sich nach ihr
      const rel = hd.d.clone().multiply(l.d.clone().invert()), tw = new Q4(unter.x * (rel.x * unter.x + rel.y * unter.y + rel.z * unter.z), unter.y * (rel.x * unter.x + rel.y * unter.y + rel.z * unter.z), unter.z * (rel.x * unter.x + rel.y * unter.y + rel.z * unter.z), rel.w); if (tw.lengthSq() > 1e-6) { tw.normalize(); l.d.premultiply(new Q4().slerp(tw, 0.6)); }
      l.q.copy(l.d).multiply(l.q0); this.ort(hd); hd.q.copy(hd.d).multiply(hd.q0);
      // Finger krümmen. Läge eine Spitze im Brett, streckt sich der Finger so weit, bis sie aufliegt
      const heikel = see && fasst(e) < 0.3 && this.sitz < 0.5; [...FINGER, 'thumb'].forEach((n, j) => { const daumen = j === 4; let fa = lerp(a.faust, -0.24, smooth(0, 0.6, this.offen)) * (daumen ? 0.35 : 0.85 + 0.12 * j); for (let mal = 0; mal < 7; mal++) {
        let d = hd.d; for (let g2 = 1; g2 <= 3; g2++) { const k = B[`${n}_0${g2}_${s}`]; this.ort(k); k.d.copy(d).multiply(new Q4().setFromAxisAngle(m.kr, fa * (daumen ? 1 : g2 === 1 ? 0.55 : 1.0))); if (this.zu > 0) k.d.slerp(hd.d.clone().multiply(fa0.dreh[`${n}_0${g2}_${s}`]), smooth(0, 1, this.zu)); if (fest > 0) k.d.slerp(hd.d.clone().multiply(this.kante[i].dreh[`${n}_0${g2}_${s}`]), fest); k.q.copy(k.d).multiply(k.q0); d = k.d; }
        if (!heikel) break; const k3 = B[`${n}_03_${s}`], k2 = B[`${n}_02_${s}`], sp = k3.p.clone().add(k3.p0.clone().sub(k2.p0).applyQuaternion(k3.d)); if (!this.frei(sp, 0.007) && !this.frei(k3.p, 0.008)) break; fa -= 0.13; }
        // Strecken reicht beim Daumen nicht immer, wenn die Hand über eine dicke Kante ins Wasser gleitet: um den fehlenden Weg herausdrehen
        const k1 = daumen && B[`thumb_01_${s}`], k3 = daumen && B[`thumb_03_${s}`], w = heikel && daumen && this.frei(k3.p, 0.008); if (w) { const raus = new Q4().setFromUnitVectors(k3.p.clone().sub(k1.p).normalize(), k3.p.clone().add(w).sub(k1.p).normalize()); for (let g2 = 1; g2 <= 3; g2++) { const k = B[`thumb_0${g2}_${s}`]; this.ort(k); k.d.premultiply(raus); k.q.copy(k.d).multiply(k.q0); } } });
    }
    void k0; this.blenden(e, see, dt); this.merke(e, dt); this.ruhig = B.pelvis.p.clone(); this.schreiben();
  }
  // Nur fürs Bild, nach update(): rückt das Becken um weg zur Seite, die Füße bleiben genau, wo sie sind. Die Rechnung kennt das nicht, der nächste Schritt fängt wieder beim echten Becken an. weg = 0 stellt es zurück
  becken(weg) {
    if (!this.ruhig || this.mix < 1 || this.art !== 'stehen') return; const B = this.b, P = B.pelvis.p, alle = () => { for (const k of this.folge) if (k.o.name !== 'Root' && k.o.name !== 'pelvis') this.ort(k); }; P.copy(this.ruhig).add(weg); alle();
    for (let n = 0; n < 10; n++) { let gut = true; for (const i of [0, 1]) { const m = this.mass[i].bein, d = this.jetzt.bein[i].p.clone().sub(B['thigh_' + S[i]].p), l = d.length(), max = (m[0] + m[1]) * 0.985; if (l > max + 1e-4) { P.addScaledVector(d, (l - max) / l); alle(); gut = false; } } if (gut) break; }
    for (const i of [0, 1]) { const b = this.jetzt.bein[i]; this.beinAuf(i, b, this.knieZu(b, B['thigh_' + S[i]].p)); } this.schreiben();
  }
  // Wo sind die fertigen Hände gegenüber ihrer Schulter, und wie schnell? In den Achsen der Welt, damit der nächste Übergang ohne Sprung daran anschließt
  merke(e, dt) {
    if (!(dt > 0) || !e.raum) return; const R = new THREE.Matrix3().setFromMatrix4(e.raum); this.hand ??= [null, null];
    // x von der Schulter aus, r von dort, wo sie ohne das Mitgehen des Schlüsselbeins säße
    for (const i of [0, 1]) { const B = this.b, u = B['upperarm_' + S[i]], c = B['clavicle_' + S[i]], h = B['hand_' + S[i]].p, a = this.hand[i], x = h.clone().sub(u.p).applyMatrix3(R), r = h.clone().sub(u.p0.clone().sub(c.p0).applyQuaternion(B.spine_03.d).add(c.p)).applyMatrix3(R), tempo = (n, w) => (a ? w.clone().sub(a[n]).divideScalar(dt).clampLength(0, 8) : v()); this.hand[i] = { x, v: tempo('x', x), r, rv: tempo('r', r) };
      const zu = h.clone().sub(u.p).normalize(), l = B['lowerarm_' + S[i]].p.clone().sub(u.p), P = (this.pol ??= [null, null])[i] ??= { pol: v(), dreh: 0 }; l.addScaledVector(zu, -l.dot(zu)); if (l.lengthSq() > 1e-5) { l.normalize(); if (this.mix >= 1) P.dreh = 0; P.pol.copy(l).applyMatrix3(R); } }
  }
  // Im Übergang (Aufstehen, Hinlegen) folgen die Hände der überblendeten Haltung mit Masse und begrenzter Kraft. Zurück kommt der Ort gegenüber der Schulter
  fuehren(i, soll, e, dt) {
    const a = this.hand?.[i]; if (!a || !(dt > 0) || !e.raum) return soll; const R = new THREE.Matrix3().setFromMatrix4(e.raum), z = soll.clone().applyMatrix3(R), x = a.x.clone(), V = a.v.clone(), n = Math.max(1, Math.ceil(dt / ARM.takt - 1e-6)), d = dt / n, w = 26;
    if (x.distanceTo(z) > 1.5) return soll; for (let k = 0; k < n; k++) { V.addScaledVector(z.clone().sub(x).multiplyScalar(w * w).addScaledVector(V, -2 * w).clampLength(0, 85), d); x.addScaledVector(V, d); }
    return x.applyMatrix3(R.transpose());
  }
  blenden(e, see, dt) {
    const lok = {}; for (const k of this.folge) lok[k.o.name] = k.eltern ? k.eltern.d.clone().invert().multiply(k.d) : k.d.clone(); if (this.lokal) gleich(lok, this.lokal); this.lokal = lok; if (this.mix >= 1) return;
    const rest = e.auge.clone().sub(this.b.head.p).sub(this.auge0.clone().applyQuaternion(this.b.head.d));      // so weit hängt der Kopf in der fertigen Haltung unter dem Auge
    const q = smooth(0, 1, this.mix), B = this.b, neu = {}, seil = !this.nass, schnell = seil ? smooth(0, 0.25, this.mix) : q; if (this.mix < 0.12) gleich(lok, this.alt);
    for (const k of this.folge) { const n = k.o.name; neu[n] = weg(this.alt[n], lok[n], seil && /_0[123]_[lr]$/.test(n) && !/spine|neck/.test(n) ? schnell : q); if (n === 'Root') continue; k.d.copy(k.eltern ? k.eltern.d.clone().multiply(neu[n]) : neu[n]); if (n !== 'pelvis') this.ort(k); }
    // Becken so, dass der Kopf wieder am Auge sitzt, in der Mitte des Sprungs etwas höher: die Beine schwingen darunter durch
    const ziel = e.auge.clone().sub(this.auge0.clone().applyQuaternion(B.head.d)), weg0 = ziel.sub(B.head.p).addScaledVector(rest, -q); if (!see && !seil) weg0.y += 0.05 * Math.sin(Math.PI * q); B.pelvis.p.add(weg0); for (const k of this.folge) if (k.o.name !== 'Root' && k.o.name !== 'pelvis') this.ort(k);
    // Vom Seil aufs freie Fahren drehen sich nur Hüfte und Oberkörper, die Füße bleiben auf dem Brett
    if (seil) for (let n = 0; n < 6; n++) { let gut = true; for (const i of [0, 1]) { const t = B['thigh_' + S[i]], m = this.mass[i].bein, d = this.jetzt.bein[i].p.clone().sub(t.p), l = d.length(), max = (m[0] + m[1]) * 0.985; if (l <= max) continue; gut = false; B.pelvis.p.addScaledVector(d, (l - max) / l * 0.8); for (const k of this.folge) if (k.o.name !== 'Root' && k.o.name !== 'pelvis') this.ort(k); } if (e.ruecken && this.platz(this.jetzt.bein[0], B.pelvis.p)) { gut = false; for (const k of this.folge) if (k.o.name !== 'Root' && k.o.name !== 'pelvis') this.ort(k); } if (gut) break; }
    if (seil) for (const i of [0, 1]) { const b = this.jetzt.bein[i]; this.beinAuf(i, b, this.knieZu(b, B['thigh_' + S[i]].p)); }
    // Pop-up: Die Hände drücken neben der Brust vom Brett ab
    const st = see || seil ? 0 : smooth(0, 0.28, this.mix) * (1 - smooth(0.34, 0.90, this.mix)); if (st > 0) for (const i of [0, 1]) {
      const s = S[i], m = this.mass[i], u = B['upperarm_' + s], l = B['lowerarm_' + s], hd = B['hand_' + s], x = (i ? 1 : -1) * 0.19, z = hd.p.clone().lerp(v(x, this.brett.hoch(x, -0.2) + 0.05, -0.2), st), li = hd.p.clone().sub(u.p).normalize(), pol = l.p.clone().sub(u.p); pol.addScaledVector(li, -pol.dot(li)).lerp(v(x, 0.1, 0.2), st * 0.5);
      const g = this.gelenk(u.p, z, m.arm, pol), handD = hd.d.clone(), flach = von(m.f, m.m, v(-x * 0.6, 0, -1), v(0, -1, 0)); u.d.copy(von(l.p0.clone().sub(u.p0), m.ell, g.mitte.clone().sub(u.p), g.n)); this.ort(l); l.d.copy(von(hd.p0.clone().sub(l.p0), m.ell, g.ende.clone().sub(g.mitte), g.n)); this.ort(hd); if (handD.dot(flach) < 0) flach.set(-flach.x, -flach.y, -flach.z, -flach.w); const dh = weg(handD, flach, st), dr = dh.clone().multiply(handD.clone().invert()); hd.d.copy(dh);
      for (const k of this.folge) if (new RegExp(`^(index|middle|ring|pinky|thumb)_.*_${s}$`).test(k.o.name)) { k.d.premultiply(dr); this.ort(k); }
    }
    for (const i of [0, 1]) {
      const s = S[i], m = this.mass[i], u = B['upperarm_' + s], l = B['lowerarm_' + s], hd = B['hand_' + s], ziel = this.fuehren(i, hd.p.clone().sub(u.p), e, dt).add(u.p);
      const st = this.pol?.[i], pol = st ? this.ellbogen(i, l.p.clone().sub(u.p), u.p, ziel, m.arm, st) : l.p.clone().sub(u.p), g = this.gelenk(u.p, ziel, m.arm, pol), stell = (k, von0, nach0) => k.d.premultiply(new Q4().setFromUnitVectors(von0.normalize(), nach0.normalize())); stell(u, l.p.clone().sub(u.p), g.mitte.clone().sub(u.p)); const alt = hd.p.clone().sub(l.p); this.ort(l); stell(l, alt, g.ende.clone().sub(g.mitte)); this.ort(hd);
      for (const k of this.folge) if (new RegExp(`^(index|middle|ring|pinky|thumb)_.*_${s}$`).test(k.o.name)) this.ort(k);
    }
    for (const k of this.folge) if (k.o.name !== 'Root') k.q.copy(k.d).multiply(k.q0);
  }
  // in die Knochen von Three.js eintragen: Drehung gegenüber dem Elternknochen, dazu der Ort des Beckens
  schreiben() {
    for (const k of this.folge) { const e = k.eltern ?? this.basis; if (k.o.name === 'Root') { k.p.copy(k.p0); k.q.copy(k.q0); k.d.identity(); continue; } const i = e.q.clone().invert(); k.o.quaternion.copy(i).multiply(k.q); if (k.o.name === 'pelvis') k.o.position.copy(k.p).sub(e.p).applyQuaternion(i); }
  }
}
