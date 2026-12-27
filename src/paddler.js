// Der Surfer im Liegen: paddeln, aufsitzen, tauchen, eine Welle erwischen.
//
// Bezugssystem wie beim Fahren: x relativ zum Kamm der Bezugswelle, z am Riff entlang. In ruhigem Wasser strömt darin
// alles mit c nach hinten. Auf der Wand zieht derselbe Hangabtrieb wie später im Stehen: Ob man die Welle bekommt,
// entscheidet die Rechnung und keine Zufallszahl. Paddelkraft, Tauchen und Mitreißen sind geschätzt und angepasst.
import { WAVE, dot, cross, add, len, norm } from './wave.js';
import { clamp, lerp, smooth } from './profile.js';
import { BOARDS, rideValues, dragRatio } from './boards.js';
import { Tauchgang } from './tauchgang.js';

export const PADDEL = {
  zug: 0.42,             // Tempo je Armzug, m/s
  takt: [0.15, 0.33],    // schneller als so greift der Arm nicht mehr, s
  dreh: 0.13,            // Drehung je Armzug, rad
  halten: 0.75,          // Arm im Wasser stehen lassen: Drehung, rad/s
  sitzdreh: 2.5,         // im Sitzen, rad/s
  tauchzeit: 0.42,       // bis man unten ist, s
  luft: 2.6,             // so lange bleibt man höchstens unten, s
  mitreissen: 0.85,      // Anteil des Wellentempos, mit dem der Schaum einen nimmt
  los: 2.3,              // so schnell lässt er wieder los, s
  rinne: 1.0,            // so schnell zieht am Beachbreak die Strömung in der Rinne neben der Bank hinaus, m/s. Geschätzt
  drift: 0.015,          // Anteil des Windes, mit dem man abtreibt
  kabbel: 0.30,          // Anteil ihres Tempos, mit dem eine brechende Kabbelwelle einen zurückwirft
};
const G = WAVE.g, tangent = (a, n) => norm(add(a, n, -dot(a, n))), VOL = rideValues(BOARDS.shortboard).measured.vol;

export class Paddler {
  constructor(wave, lineup, board = BOARDS.shortboard) { this.wave = wave; this.lineup = lineup; this.gang = new Tauchgang(); this.setBoard(board); }

  setBoard(b) {
    this.board = b; const T = this.T = rideValues(b), v = T.measured.vol / VOL;
    this.traege = T.leanT / 0.15;                                            // Longboard: 1 dreht normal, mehr = träger
    this.wasser = 0.155 * (1.83 / b.length) ** 0.35 / v ** 0.2;              // lange, volle Bretter gleiten beim Paddeln besser
    this.rolle = v > 1.6;                                                    // so viel Auftrieb drückt niemand unter Wasser: Turtle Roll
    this.schutz = this.rolle ? 0.72 : 0.97 - 0.25 * Math.max(0, v - 1);      // so viel vom Schaum geht über einen hinweg
    this.gang.brett(b.length, v);
  }

  neu() {
    Object.assign(this, { zustand: 'liegen', status: 'paddeln', zug: 0, armT: [9, 9], armZ: 0, letzter: 0, seit: 9, halt: [0, 0], tief: 0, tauchT: 0, sperre: 0, sitz: 0, griff: 1, untenT: 0, gleitT: 0, gleitet: false, kopf: 0, wunsch: 0, fertig: false,
      event: null, time: this.time ?? 0, air: false, side: 0, skid: 0, load: G, lean: 0, w: 0, roll: 0, imSchaum: false, getaucht: false, alt: {}, u: null, weich: 0, p: null, imKamm: false, nass: 0, spritzer: 0, treffer: 0, getragen: 0, fest: [false, false], festT: 0 }); this.gang.neu();
  }

  // An eine Stelle am Riff legen. blick: 0 = zum Strand, PI = aufs Meer
  setzen(z, e, blick = Math.PI) {
    this.neu(); this.z = z; this.x = this.lineup.xAt(e, z); this.psi = blick; this.v = [-WAVE.c, 0, 0]; this.muster = [this.x, z]; this.flaeche(true); this.lage();
  }

  // Vom Stehen ins Wasser: hinten raus, im Kanal hingelegt, gestürzt oder durch die Welle getaucht
  vonSurfer(s, sturz) {
    this.neu(); this.z = s.z; this.x = s.p[0]; this.u = s.u; this.v = [...s.v]; this.psi = Math.atan2(s.h[2], s.h[0]); this.muster = [this.x, this.z];
    // Durchgetaucht: Er ist noch unter Wasser, die Welle ist schon über ihn weg, und an der Leash kommt das Brett. Jetzt nur noch hoch
    if (s.tief > 0 && !sturz) { Object.assign(this, { zustand: 'tauchen', tief: s.tief, tauchT: 9, weg: true, armZ: 0.8, psi: Math.atan2(s.nb[2], s.nb[0]), v: [s.v[0], 0, s.v[2]], alt: { tauch: true } }); this.gang.drunter(); this.flaeche(true); this.p = [...s.p]; this.weich = 0.6; this.lage(); return; }
    if (!sturz && this.wave.zu && s.z < this.wave.zuAb + 3) this.getragen = 3.3 * this.wave.Z;                 // vor dem Closeout raus: Er legt sich hin und lässt sich vom Schaum tragen
    this.flaeche(true); this.p = [...s.p]; if (sturz) this.reissen(2.0); this.weich = 0.6; this.lage();
  }

  // Die Welle hat die Seite gewechselt (Ablauf.wende): derselbe Platz, dieselbe Bewegung, nur gespiegelt gerechnet
  wende() {
    const um = (a) => a && [a[0], a[1], -a[2]], { a, d } = this.alt; this.z = -this.z; this.psi = -this.psi; this.v = um(this.v); this.p = um(this.p); this.muster = [this.muster[0], -this.muster[1]]; this.dreh = -(this.dreh || 0); this.roll = -this.roll; this.letzter = -this.letzter;
    this.armT.reverse(); this.halt.reverse(); this.fest.reverse(); this.gang.wende(); this.alt = { ...this.alt, a: d, d: a }; this.flaeche(false); this.lage();
  }

  get e() { return this.lineup.eAt(this.x, this.z); }
  get vg() { return [this.v[0] + WAVE.c, this.v[2]]; }                       // Tempo über Grund
  get kmh() { return Math.hypot(...this.vg) * 3.6; }
  get dir() { return this.h[2] < 0 ? 1 : -1; }

  // Wasseroberfläche an der Stelle x. Nah am Kamm wird u mitgeführt, weil es unter der Lippe zwei Flächen gibt
  flaeche(neu) {
    const W = this.wave, P = W.P, L = W.L, x = this.x, z = this.z, s = W.sAt(z), mx = W.mixAt(z);
    if (x > 27 * L || x < -58 * L) { this.u = null; this.f = { x, y: 0, z, s, u: 0, n: [0, 1, 0], up: [-1, 0, 0], pt: [0, 0, 0], pz: [0, 0, 1], lu: 1, q: WAVE.c, white: 0, mx }; return; }
    if (neu || this.u === null || x > 13 * L || x < -11 * L) this.u = x > 13 * L ? this.suche(x, s, mx, 3, P.uFace) : x < -11 * L ? this.suche(x, s, mx, P.uTip, P.nu - 4) : this.oben(x, s, mx);
    this.f = W.frame(this.u, z);
  }
  // so viel Schaum liegt hier auf dem Wasser, 0 bis 1 (Tabelle A, wie im Shader)
  teppich() { if (this.u === null) return 0; const P = this.wave.P, f = this.f, j = clamp(Math.round((this.wave.tab(f.s, f.mx) - P.sMin) / P.ds), 0, P.ns - 1), t = this.wave.typeAt(this.z); return P.A[((t * P.ns + j) * P.nu + Math.round(clamp(this.u, 0, P.nu - 1))) * 4 + 3]; }
  suche(x, s, mx, lo, hi) { const W = this.wave, o = [0, 0]; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; W.profile(m, s, mx, o); o[0] > x ? (lo = m) : (hi = m); } return (lo + hi) / 2; }
  // oberste Fläche über x
  oben(x, s, mx) {
    const W = this.wave, P = W.P, o = [0, 0]; let best = P.uTrough, by = -9, pu = 3, px; W.profile(3, s, mx, o); px = o[0];
    for (let u = 6; u < P.nu - 4; u += 3) { W.profile(u, s, mx, o); if ((px - x) * (o[0] - x) <= 0 && o[1] > by) { by = o[1]; best = pu + (u - pu) * clamp((px - x) / (px - o[0] || 1)); } pu = u; px = o[0]; }
    return best;
  }

  lage(dt = 0) {
    const f = this.f; const k = Math.cos(this.psi); this.h = tangent([-f.up[0] * k, -f.up[1] * k, Math.sin(this.psi)], f.n);      // dem Hang nach, auch an der Senkrechten
    this.right = cross(this.h, f.n); this.nb = f.n;
    this.weich = this.zustand === 'unten' || this.zustand === 'tauchen' ? 0.6 : Math.max(0, (this.weich || 0) - dt);
    // Beim Untertauchen und Auftauchen wechselt die Fläche über einem, etwa von der Wand unter die Lippe. Die Höhe folgt dann nur so schnell, wie man sinkt, und holt weich auf
    const ziel = this.gang.hoehe(f.y), y = this.p?.[1] ?? ziel, nach = this.weich > 0 && this.p; this.p = [this.x, nach ? y + clamp((ziel - y) * (1 - Math.exp(-dt * 26 * (0.6 / this.weich) ** 2)), -10 * dt, 6.5 * dt) : ziel, this.z];
  }

  // Fürs Bild: Das Brett liegt auf seiner ganzen Länge auf und nicht nur auf einem Punkt. So kippt es weich über die Kante statt in einem Bild von senkrecht auf flach
  auflage() {
    const f = this.f, W = this.wave, frei = { n: f.n, h: this.h, heb: 0 }, k = this.u === null ? 0 : smooth(10 * W.L, 7 * W.L, Math.abs(f.x)) * (1 - smooth(0, 0.7, this.gang.unten)); if (k <= 0) return frei;
    const weit = this.board.length * 0.42, ende = (d) => { let u = this.u, l = 0, p = [f.x, f.y]; const o = [0, 0]; for (let i = 0; i < 90 && l < weit; i++) { u += d; if (u < 3 || u > W.P.nu - 5) break; W.profile(u, f.s, f.mx, o); const e = Math.hypot(o[0] - p[0], o[1] - p[1]), t = Math.min(1, (weit - l) / (e || 1)); p = [lerp(p[0], o[0], t), lerp(p[1], o[1], t)]; l += e; } return p; };
    const a = ende(-1), b = ende(1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, q = k * Math.abs(Math.cos(this.psi)), up = norm([lerp(f.up[0], (b[0] - a[0]) / l, q), lerp(f.up[1], (b[1] - a[1]) / l, q), 0]), n = norm(cross(up, f.pz)), c = Math.cos(this.psi);
    return { n, h: tangent([-up[0] * c, -up[1] * c, Math.sin(this.psi)], n), heb: q * Math.max(0, ((a[0] + b[0]) / 2 - f.x) * n[0] + ((a[1] + b[1]) / 2 - f.y) * n[1]) };       // heb: in einer Mulde liegt es nur vorn und hinten auf
  }

  // inp: a, d = Arme, sitz = S, tauch = Strg, auf = Leertaste
  step(dt, inp) {
    this.time += dt; if (this.imSchaum) this.getragen = Math.max(0, this.getragen - dt); this.seit += dt; this.armT[0] += dt; this.armT[1] += dt; this.sperre = Math.max(0, this.sperre - dt); this.armZ = Math.max(0, this.armZ - dt);
    const kante = (k) => { const an = inp[k] && !this.alt[k]; this.alt[k] = !!inp[k]; return an; }, zug = [kante('a'), kante('d')], auf = kante('auf'), ab = kante('tauch');
    if (this.zustand === 'unten') this.wirbel(dt);
    else if (this.zustand === 'tauchen') this.tauchen(dt, inp);
    else {
      if (ab && !this.sperre && !this.gleitet) { this.zustand = 'tauchen'; this.tauchT = 0; this.weg = false; this.tauchen(dt, inp); }
      else this.liegen(dt, inp, zug, auf);
    }
    this.bewegen(dt);
    const d = this.lineup.wechsel(this.x, this.f?.y); if (d) { this.x += d; this.versatz = (this.versatz || 0) + d; this.imSchaum = this.getaucht = false; this.getragen = 0; this.flaeche(true); }     // die nächste Welle übernimmt
    const G = this.gang; if (this.zustand === 'tauchen' || this.zustand === 'unten' || !G.ruht) G.step(dt, this.zustand === 'unten' ? 'wirbel' : this.zustand !== 'tauchen' ? null : this.weg ? 'hoch' : 'ab', { rolle: this.rolle, tief: this.tief, ...this.wucht() });
    this.lage(dt); if (this.zustand !== 'unten') { this.schaum(dt); this.kabbeln(dt); }
  }

  // Was die Welle unter Wasser tut, fürs Bild: Vor ihr zieht es zu ihr hin, unter ihrer Vorderseite hinauf, unter dem Kamm zurück zum Strand, dahinter hinunter. Wo sie gebrochen ist, wirbelt der Schaum. Die Fahrphysik kennt das nicht (schieben() rechnet für sich).
  // Der Ablauf folgt der Bahn des Wassers in einer Welle, Breite und Stärke sind geschätzt. gross: 1 bei 1,8 m, die Kraft wächst mit der Höhe
  wucht() {
    const W = this.wave, L = W.L, f = this.f, c = Math.cos(this.psi), q = Math.sin(this.psi); if (Math.abs(f.x) > 16 * L) return {};
    const bricht = smooth(-2, 3, f.s / W.Z), mitte = lerp(0.6, 3.4, bricht); return { gross: clamp(W.crestY(f.s, f.mx) / 1.8, 0.1, 1.6), wasser: (d) => {
      const x = (f.x + c * d) / L, r = (x - mitte) / (x > mitte ? 2.8 : 4.2), g = Math.exp(-r * r), u = g - 0.35 * Math.exp(-(((x - mitte - 5.8) / 2.2) ** 2)); return { schaum: bricht * smooth(9, 6.5, x) * smooth(-9, -3, x), schub: c * u, quer: -q * u, hub: 2.33 * r * g, walze: bricht * Math.exp(-(((x - 3.5) / 3.2) ** 2)) }; } };
  }

  liegen(dt, inp, zug, auf) {
    // Wer A oder D vom Lenken unter Wasser noch hält, paddelt damit nicht gleich los. Hält er sie länger, will er sich weiter drehen
    this.festT += dt; ['a', 'd'].forEach((k, i) => { if (!inp[k] || this.festT > 0.8) this.fest[i] = false; }); if (this.fest[0] || this.fest[1]) inp = { ...inp, a: inp.a && !this.fest[0], d: inp.d && !this.fest[1] };
    const f = this.f, T = this.T; this.sitz = clamp(this.sitz + (inp.sitz && !this.gleitet ? dt : -dt) / 0.35); this.zustand = this.sitz > 0.5 ? 'sitzen' : 'liegen';
    // Arme: abwechselnd gibt Tempo, einseitig dreht
    let dreh = 0; const arm = this.sitz < 0.2 && !this.armZ;
    for (const i of [0, 1]) {
      const seite = i ? 1 : -1; this.halt[i] = inp[i ? 'd' : 'a'] ? this.halt[i] + dt : 0;
      if (zug[i] && arm) {
        const q = smooth(PADDEL.takt[0], PADDEL.takt[1], this.seit) * (this.letzter === -seite || !this.letzter || this.seit > 1.2 ? 1 : 0.7);
        this.zug += PADDEL.zug * q; this.dreh = (this.dreh || 0) + seite * PADDEL.dreh / this.traege * (this.letzter === seite && this.seit < 1.2 ? 1.6 : 1); this.letzter = seite; this.seit = 0; this.armT[i] = 0;
      }
      if (this.halt[i] > 0.28) dreh += seite * PADDEL.halten / this.traege;
    }
    if (this.sitz > 0.5) dreh = ((inp.d ? 1 : 0) - (inp.a ? 1 : 0)) * PADDEL.sitzdreh / Math.sqrt(this.traege);
    const rest = (this.dreh || 0) * (1 - Math.exp(-dt / 0.16)); this.dreh = (this.dreh || 0) - rest;
    this.psi += dreh * dt + rest; this.roll += (clamp(dreh * 0.12 + rest / dt * 0.2, -0.3, 0.3) - this.roll) * (1 - Math.exp(-dt / 0.15));
    // Wer mit der Nase zum Meer über eine Welle paddelt, hält dagegen und wird weniger zurückgetragen (angepasst, sonst 10 m je Welle)
    const h = this.h, r = this.right, gegen = 0.75 * smooth(0.2, 0.6, -h[0]); let rel = add(this.v, f.up, -lerp(f.q, WAVE.c, gegen)); const wi = this.wave.wind; if (wi.stark) rel = add(rel, [wi.richtung[0], 0, wi.richtung[1]], -PADDEL.drift * wi.U * wi.stark); rel = add(rel, f.n, -dot(rel, f.n)); const w = Math.max(len(rel), 0.02), wf = dot(rel, h); this.w = w;
    // Erst verdrängt das Brett Wasser, ab dem Gleittempo läuft es obenauf
    // Kleine Wellen laufen langsamer, dort muss auch das Brett früher gleiten (angepasst, gleiches Verhältnis wie wellentempo in spot.js)
    const k = Math.min(1, WAVE.c / 8), gleit = T.slowV * k, D = lerp(this.wasser * w * w, T.drag * dragRatio(T, w) * w * w + 0.35 * k, smooth(0.62 * gleit, 1.05 * gleit, w)) + 1.6 * this.sitz * w;
    const a1 = this.zug * (1 - Math.exp(-dt / 0.18)); this.zug -= a1;
    let a = add([0, -G * (1 - gegen), 0], rel, -(D + (wi.form ? 0.25 * wi.sigma * w * w : 0)) / w);                       // kurze Wellen bremsen das Brett
    if (wi.stark && f.y > 0.2) { const [x, z] = wi.druck(...this.vg, 0.0018); a = add(a, [x, 0, z], smooth(0.2, 0.8, f.y)); }        // ablandiger Wind greift unter das Brett und hält einen oben fest
    a = add(a, r, -dot(rel, r) * 3); this.v = add(add(this.v, a, dt), h, a1 * clamp(1 - Math.max(0, wf) / 4.2));

    // Gleiten: die Welle hat das Brett
    // Entweder läuft es schnell genug durchs Wasser, oder es ist oben auf der Wand so schnell wie die Welle selbst
    const wand = f.y > 0.3 && f.x > -1.8 * this.wave.L && h[0] > 0.15 && f.up[1] > 0.22; this.gleitet = wand && this.sitz < 0.2 && (w > Math.max(3.2 * k, 0.97 * gleit) || this.v[0] > -0.5);
    this.gleitT = this.gleitet ? this.gleitT + dt : 0;
    // Je steiler die Wand und je gerader hinunter, desto schneller taucht die Nase ein
    const steil = Math.max(0, f.up[1]), gerade = Math.max(0, -dot(h, f.up));
    this.kopf = this.gleitet ? this.kopf + dt * (0.5 + 1.7 * smooth(0.66, 0.97, steil)) * smooth(0.55, 0.98, gerade) : Math.max(0, this.kopf - dt);
    if (this.kopf > 0.8) { this.melde('Nosedive: zu lange liegen geblieben', true); return this.reissen(2.2); }
    if (auf) this.wunsch = 0.14; else this.wunsch = Math.max(0, this.wunsch - dt);
    if (this.wunsch > 0 && this.gleitet) { this.fertig = true; return; }
    if (this.wunsch > 0 && this.wunsch <= dt) { this.wunsch = 0; this.armZ = 0.9; this.v[0] = lerp(this.v[0], -WAVE.c, 0.55); this.v[2] *= 0.45; this.melde('Zu früh aufgestanden: das Brett gleitet noch nicht'); }

    // Oben auf der Kante, während die Lippe fällt: es geht mit ihr hinunter
    const hf = this.hf = (f.y + 0.3) / (this.wave.crestY(f.s, f.mx) + 0.3);
    if (!this.getragen && f.y > 0.5 && f.s > -6 && hf > 0.8 && f.n[1] < 0.32 && this.v[0] < 0.3) { this.melde('Mit der Lippe über die Kante', true); return this.reissen(2.4); }
    if (this.sitz > 0.5 && f.y > 0.5 && steil > 0.8 && f.x > -1) { this.melde('Im Sitzen erwischt', true); return this.reissen(1.8); }
  }

  // Nase runter, unter dem Schaum durch. Mit viel Volumen stattdessen umdrehen und festhalten
  tauchen(dt, inp) {
    this.tauchT += dt; if (!inp.tauch || this.tauchT > PADDEL.luft * (this.rolle ? 1.3 : 1)) this.weg = true;
    this.tief = clamp(this.tief + (this.weg ? -dt / 0.5 : dt / (PADDEL.tauchzeit * (this.rolle ? 1.45 : 1)))); this.sitz = Math.max(0, this.sitz - dt / 0.18); this.gleitet = false; this.kopf = 0; this.roll *= Math.exp(-dt / 0.15);
    // A und D lenken, solange er unten ist. Was er an Fahrt hat, nimmt er in die neue Richtung mit
    const lenkt = !this.rolle && !this.weg, h0 = [Math.cos(this.psi), Math.sin(this.psi)], um = this.gang.lenken(dt, lenkt && this.tief > 0.35 ? (inp.d ? 1 : 0) - (inp.a ? 1 : 0) : 0); this.fest = [inp.a, inp.d].map((x, i) => !!x && (lenkt || this.fest[i])); this.festT = 0;
    if (um) { this.psi += um; const g = this.vg, vor = Math.max(0, g[0] * h0[0] + g[1] * h0[1]); this.v[0] += vor * (Math.cos(this.psi) - h0[0]); this.v[2] += vor * (Math.sin(this.psi) - h0[1]); }
    const b = Math.exp(-dt * (this.rolle ? 1.6 : 0.45)), [gx, gz] = this.vg; this.v = [gx * b - WAVE.c, 0, gz * b]; this.w = Math.hypot(gx, gz);
    if (this.weg && this.tief <= 0) { this.zustand = 'liegen'; this.sperre = 0.45; this.flaeche(true); }
    else if (!this.getragen && this.tief < 0.4 && this.f.s > -4.5 && this.f.y > 0.8 && this.x > -1.2 * this.wave.L && this.x < 1.6 * this.wave.L) { this.melde('Mit der Lippe über die Kante', true); this.reissen(2.4); }
  }

  // Trifft einen der Schaum, zählt nur, wie tief man gerade ist
  schaum(dt) {
    const f = this.f, s = f.s, L = this.wave.L, drin = this.x > -4 * L && this.x < 12 * L && this.wave.whiteAt(s, this.x, this.wave.P.uFace, f.mx) > 0.25;
    if (!drin) { if (this.imSchaum && this.x < 0) { this.imSchaum = false; if (this.getaucht) this.event = { type: this.rolle ? 'turtle' : 'duck', t: this.time }; } if (this.x < -4 * L) this.getragen = 0; this.griff = Math.min(1, this.griff + dt / 3); return; }
    if (this.getragen > 0) {                                                                   // erst schiebt ihn die Walze vor sich her, dann läuft sie unter ihm durch
      this.imSchaum = true; this.getaucht = false; this.getragen = Math.max(this.getragen, 0.3); if (this.getragen < 2 * this.wave.Z) return this.schieben(dt, 0.55);
      this.v[0] += ((this.x < 8.5 * L ? 1.8 : 0) - this.v[0]) * (1 - Math.exp(-dt * 3)); this.v[2] *= Math.exp(-dt * 2); return;
    }
    const halt = this.schutz * smooth(0.3, 0.8, this.tief);
    if (!this.imSchaum) { this.imSchaum = true; this.getaucht = halt > 0.5; }
    if (halt < 0.5) { this.melde(this.tauchT && this.zustand === 'tauchen' ? (this.weg ? 'Zu früh aufgetaucht' : 'Zu spät getaucht') : 'Vom Weißwasser mitgerissen', true); return this.reissen(1.6 + 1.6 * (1 - halt / 0.5)); }
    this.schieben(dt, 1 - halt);
  }
  schieben(dt, k) { this.griff *= Math.exp(-dt / PADDEL.los); const ziel = PADDEL.mitreissen * WAVE.c * k * this.griff - WAVE.c; this.v[0] += (ziel - this.v[0]) * (1 - Math.exp(-dt * 6)); this.v[2] *= Math.exp(-dt * 2); }

  // Bricht ein Kamm der Windsee über einem, schiebt er zurück und spritzt ins Gesicht. Wer rechtzeitig taucht, lässt ihn über sich weg
  kabbeln(dt) {
    this.nass = Math.max(0, this.nass - dt / 0.8); const w = this.wave.wind; if (!(w.form > 0.5)) return;
    const k = this.frei ? w.kamm(...this.muster) : -9; if (k < -0.3) this.imKamm = false; if (k < 0 || this.imKamm) return; this.imKamm = true;
    const halt = smooth(0.2, 0.6, this.tief), wucht = clamp(w.H / 0.6, 0.4, 1.3), [dx, dz] = w.richtung, vorn = this.vonVorn; if (halt > 0.5) { if (vorn) this.sagt('kabbel'); this.gang.stoss(0.28 * wucht); return; }
    const v = PADDEL.kabbel * w.tempo * wucht * (1 - halt), b = vorn ? 0.45 : 1, [gx, gz] = this.vg; this.v[0] = gx * b + dx * v - WAVE.c; this.v[2] = gz * b + dz * v;
    this.treffer++; if (vorn) { this.armZ = Math.max(this.armZ, 0.55); this.zug = 0; this.nass = Math.max(this.nass, wucht); this.spritzer = wucht; this.sagt('klatsch'); }
  }
  // Hier zählt die Windsee, weiter vorn an der Wand und im Weißwasser zählt die große Welle
  get frei() { return !this.gleitet && this.zustand !== 'unten' && this.f.y < 0.5 && (this.x > 14 * this.wave.L || this.x < -9 * this.wave.L); }
  // Laufen die Kabbelwellen gegen einen oder von der Seite? Von hinten schieben sie nur an
  get vonVorn() { const [dx, dz] = this.wave.wind.richtung; return Math.cos(this.psi) * dx + Math.sin(this.psi) * dz < 0.35; }
  // Kommt in so vielen Sekunden ein brechender Kamm?
  kabbel(t) { const w = this.wave.wind; return this.frei && w.form > 0.5 && this.vonVorn && w.kamm(this.muster[0] + this.vg[0] * t, this.muster[1] + this.vg[1] * t, t) > 0; }
  sagt(type) { if (!this.event || this.time - this.event.t > 1.6) this.event = { type, t: this.time }; }

  reissen(t) { Object.assign(this, { zustand: 'unten', untenT: t * this.wave.Z, sitz: 0, gleitet: false, gleitT: 0, kopf: 0, wunsch: 0, zug: 0, dreh: 0, imSchaum: false, getaucht: false }); }
  wirbel(dt) {
    this.untenT -= dt; this.tief = Math.min(1, this.tief + dt / 0.3); this.w = 0; const L = this.wave.L, nah = Math.abs(this.x) < 9 * L;
    if (nah) this.schieben(dt, 1); else { this.v[0] += (-WAVE.c - this.v[0]) * (1 - Math.exp(-dt * 3)); this.v[2] *= Math.exp(-dt * 3); this.griff = Math.min(1, this.griff + dt / 3); }
    this.v[1] = 0; if (this.untenT < 0 && this.x < -5 * L) { this.tauchT = 9; this.weg = true; this.zustand = 'tauchen'; this.armZ = 1.6; }        // auftauchen und erst einmal Luft holen
  }

  bewegen(dt) {
    const L = this.lineup, W = this.wave, f = this.f, unter = this.zustand === 'unten' || this.zustand === 'tauchen';
    if (this.fertig) return;
    // am Rand des Reviers geht es nicht weiter
    const e = this.e, g = this.vg, innen = Math.min(75, (W.strand?.(this.z) ?? 999) - 12); if ((e < -130 && g[0] < 0) || (e > innen && g[0] > 0)) this.v[0] = -WAVE.c; if (e > innen + 2 && innen < 75) this.v[0] = Math.min(this.v[0], -WAVE.c - 0.8);      // vor dem Strand zieht einen der Rücklauf wieder hinaus
    const ende = W.bankEnde, oben = W.gipfel ? W.bankAnfang + 34 : 28; if ((this.z > oben && g[1] > 0) || (this.z < ende - 70 && g[1] < 0)) this.v[2] = 0;
    const sog = W.rinne ? PADDEL.rinne * (W.gipfel ? W.imRinnenzug(this.z) : smooth(ende - 4, ende - 12, this.z)) * smooth(-45, -32, e) : 0, dx = (this.v[0] - sog) * dt, dz = this.v[2] * dt; this.muster[0] += dx + WAVE.c * dt; this.muster[1] += dz;
    if (!unter && this.u !== null) { const vx = this.v[0] - f.pt[0] - f.pz[0] * this.v[2], vy = this.v[1] - f.pt[1] - f.pz[1] * this.v[2]; this.u = clamp(this.u + (vx * f.up[0] + vy * f.up[1]) / Math.max(f.lu, 0.0015) * dt, 3, W.P.nu - 5); }
    this.x += dx; this.z += dz;
    // Gerafftes Vorankommen am Riff. Der Abstand zur Bruchlinie ändert sich dabei nicht
    const mehr = (L.vorankommen(this.x, this.z, e) - 1) * dz; if (mehr && !unter) { const s0 = W.sRoh(this.z); this.z = clamp(this.z + mehr, ende - 72, oben + 2); this.x -= L.jeS * (W.sRoh(this.z) - s0); }
    if (unter) { this.u = null; this.flaeche(true); return; }
    this.flaeche(false); const q = this.f; if (this.u !== null && Math.abs(this.x) < 13 * W.L) this.x = q.x;                          // nah am Kamm gibt die Fläche den Ort vor
    const vn = dot(this.v, q.n) - dot(q.pt, q.n); this.v = add(this.v, q.n, -vn);
  }

  melde(text, sturz = false) { this.event = { type: 'text', text, sturz, t: this.time }; }
}
