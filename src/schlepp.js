// Der Kreislauf in Nazaré: am Seil hinter dem Jetski -> loslassen -> Welle -> raus oder Sturz -> kurze Szene -> wieder ans Seil.
// Gegenstück zu ablauf.js, mit denselben Namen nach außen, damit Spiel und Tests beides gleich benutzen. Ohne Bild.
//
// Wellen dieser Größe laufen mit 55 bis 70 km/h, die paddelt niemand an. Der Jetski fährt mit der Welle mit, während sie sich
// aufstellt, zu entscheiden ist nur der Moment zum Loslassen. Ab dann gilt die normale Fahrphysik: Wer zu früh loslässt, dem fehlt
// der Hang und die Welle läuft unter ihm durch. Wer zu lange hält, steht oben, wenn die Lippe fällt.
// Geschätzt: Seillänge, Weg und Verhalten des Jetskis. Die Fahrt am Seil ist eine geführte Bahn, keine Kräfte.
import { WAVE, add, cross, dot, len, norm } from './wave.js';
import { clamp, lerp, smooth } from './profile.js';
import { DUENUNG } from './duenung.js';

export const ANTEIL = 0.3;       // mit serie und zwei wird daraus gut jede dritte Welle
export const ZUG = {
  dauer: 10,            // so lange hängt man am Seil, bis der beste Moment kommt, s
  gut: [-13, -7],       // hier trägt die Welle und bricht noch nicht. s im Maß der Übungswelle, wie überall unten
  frueh: [6.5, -19],    // Wer vor „gut“ loslässt, kommt nicht ins Gleiten: so stark bremst das Wasser dann höchstens (m/s²) und ab hier ganz [angepasst]
  ab: -3.0,             // spätestens hier muss der Jetski selbst weg, das Seil ist dann lose
  seil: 11,             // m
  winkel: [0.10, 0.75], // so weit fährt der Jetski erst geradeaus zum Strand und am Ende schräg die Welle entlang, rad
  quer: 3.7,            // so schnell geht es am Ende die Welle entlang, m/s im Maß der Übungswelle
  hoch: 0.80, schwung: 0.30, halt: [0.42, 1.06],   // Platz auf der Wand: ohne Taste, mit A oder D, Grenzen (0 unten, 1 Kamm)
  auslauf: [24, 3],     // so weit hinter dem Ende der Bruchlinie ist es geschafft, m im Maß der Zeiten. Links in die Schulter, rechts vor den Felsen schneller hinten raus
  rechte: ANTEIL,       // so viele Wellen sind Rechte, 0 bis 1. Das Bild dazu dreht spiegel.js
  serie: 4, zwei: 2,    // höchstens so viele Linke und so viele Rechte hintereinander
  fels: 120, zwei_mal: 1.3,   // Sturz so nah an den Felsen, m: Es drückt einen ein zweites Mal unter Wasser, so viele Sekunden länger
  augen: [0.9, 1.5], tele: [1.9, 2.3], holen: 3.0, ende: 0.45,   // Szene ohne und mit Sturz: eigene Augen, Tele von der Klippe, der Jetski holt einen ab. ende: Blende am Schluss, s
};
const tangent = (a, n) => norm(add(a, n, -dot(a, n)));

export class Schlepp {
  constructor(wave, surfer) {
    this.wave = wave; this.surfer = surfer; this.ski = { p: [0, 0, 0], v: [0, 0, 0], h: [1, 0, 0], n: [0, 1, 0], gas: 1, da: true };
    this.rechte = ZUG.rechte; this.zufall = Math.random; this.folge = [0, 0]; this.neueWelle = null; this.paddler = null; this.lineup = { nachbarn: (x) => this.nachbarn(x), linien: () => this.linien() }; this.start();
  }
  setBoard(b) { this.surfer.setBoard(b); }
  get wer() { return this.surfer; }
  get eStart() { return 0; }
  // s am Surfer im Maß der Übungswelle
  get sn() { return this.wave.sAt(this.surfer.z) / this.wave.mz; }

  // links: Das Startbild bleibt bei der Linken, die Kamera auf der Klippe steht dafür richtig
  start({ links = false } = {}) { this.nurLinks = links; this.wellen = 0; this.meldung = null; this.muster = [0, 0]; this.sprung = 0; this.ansSeil(); }
  // gleich auf der Welle, für Werkzeuge und Tests
  stehend(opt) { this.start(opt); const w = this.wave; w.prog = 0; w.zBreak = w.zAt(0); this.surfer.reset(); this.ab = null; this.unten = 0.1; this.los = this.surfer.f.s / w.mz; this.wellen = 1; this.modus = 'ride'; this.skiWeg(true); }

  // +1 Linke, -1 Rechte. Ausgelost beim Schnitt zurück ans Seil, da ist das Bild schwarz. Beide sind als Linke gerechnet, hier unten ist also immer links vorn
  get seite() { return this.wave.seite ?? 1; }
  waehleSeite() {
    const S = this.wave.swell, L = S.linke ?? S, [links, rechts] = this.folge; if (!L.rechte || !(this.rechte > 0)) return;
    const r = !this.nurLinks && (this.rechte >= 1 || links >= ZUG.serie || (rechts < ZUG.zwei && this.zufall() < this.rechte)); this.folge = r ? [0, rechts + 1] : [links + 1, 0];
    if ((r ? L.rechte : L) !== S) { this.wave.nimm(r ? L.rechte : L); this.neueWelle?.(); }
  }

  ansSeil() {
    this.waehleSeite();
    const w = this.wave, m = w.mz, S = ZUG; this.modus = 'ziehen'; this.t = 0; this.los = null; this.hoch = S.hoch; this.hochV = 0; this.schw = 0;
    w.prog = S.gut[1] * m - 2 * m - WAVE.peel * S.dauer - (w.sVon(6 * m, false) - w.prog); w.zBreak = w.zAt(0); this.z = 6 * m + 0.42 * S.quer * m * S.dauer * 0.55;
    const s = this.surfer; s.reset(); this.seilStelle(0); s.v = [0, 0, 0]; this.alt = [...s.p]; this.v = null; this.leg = 1.28; this.gebeugt = 0;
  }

  // u an der Stelle x der Oberfläche: vor dem Kamm auf der Wand, dahinter auf dem Rücken
  uBei(x, z) {
    const w = this.wave, P = w.P, s = w.sAt(z), mx = w.mixAt(z), o = [0, 0], X = (u) => w.profile(u, s, mx, o)[0]; let a, b;
    if (x > X(P.uCrest)) { a = 2; b = P.uCrest; } else { a = P.uCrest; b = P.nu - 4; }
    for (let i = 0; i < 26; i++) { const m = (a + b) / 2; X(m) > x ? (a = m) : (b = m); } return (a + b) / 2;
  }

  seilStelle(steer) {
    const w = this.wave, P = w.P, s = this.surfer, sn = w.sAt(this.z) / w.mz, oben = lerp(ZUG.halt[1], 0.95, smooth(-13, -8, sn)), h = clamp(this.hoch, ZUG.halt[0], oben);
    s.u = P.uFace + (P.uCrest - P.uFace) * h; s.z = this.z; s.f = w.frame(s.u, s.z); s.p = [s.f.x, s.f.y, s.z]; return sn;
  }

  // Der Jetski: am Seil genau davor, danach fährt er selbst
  skiSeil(dt, sn) {
    const s = this.surfer, k = this.ski, a = lerp(...ZUG.winkel, smooth(-24, -11, sn)) + 0.22 * this.schw, x = s.p[0] + ZUG.seil * Math.cos(a), z = s.p[2] - ZUG.seil * Math.sin(a); this.skiStelle(dt, x, z); k.gas = 1;
  }
  skiStelle(dt, x, z) {
    const k = this.ski, w = this.wave, u = this.uBei(x, z), f = w.frame(u, z), p = [f.x, f.y, z], c = WAVE.c; if (dt > 0) { const v = add(p, k.p, -1).map((q) => q / dt), l = 1 - Math.exp(-dt / 0.25); k.v = len(v) > 60 ? k.v : k.v.map((q, i) => q + (v[i] - q) * l); }
    k.p = p; k.f = f; const n = 1 - Math.exp(-dt / 0.22); k.n = dt ? norm(add(k.n.map((q) => q * (1 - n)), f.n, n)) : [...f.n];
    // er schaut dahin, wohin er durchs Wasser fährt. Das Wasser läuft ihm mit dem Tempo der Welle entgegen
    const fahrt = tangent([k.v[0] + c, k.v[1], k.v[2]], k.n), h = dt ? 1 - Math.exp(-dt / 0.25) : 1; k.h = tangent(add(k.h.map((q) => q * (1 - h)), fahrt, h), k.n);
  }
  // Nach dem Loslassen: nach links die Schulter entlang und über den Kamm nach hinten. Danach bleibt er auf Höhe des Surfers hinter der Welle
  skiWeg(gleich = false) {
    const k = this.ski, m = this.wave.mz; if (gleich) { this.skiStelle(0, -12 * m, this.surfer.z - 60); k.v = [0, 0, -5]; } this.weg = { x: k.p[0], z: k.p[2], vx: k.v[0], vz: k.v[2] };
  }
  skiFrei(dt, zx, zz, hart = 0.9) {
    const g = this.weg, feder = (p, v, ziel, w, max) => { const a = clamp((ziel - p) * w * w - 2 * w * v, -max, max); return v + a * dt; };
    g.vx = feder(g.x, g.vx, zx, hart, 14); g.vz = feder(g.z, g.vz, zz, hart, 14); g.vx = clamp(g.vx, -WAVE.c * 0.9, 16); g.vz = clamp(g.vz, -26, 26); g.x += g.vx * dt; g.z += g.vz * dt; this.skiStelle(dt, g.x, g.z); this.ski.gas = clamp(0.4 + Math.hypot(this.ski.v[0] + WAVE.c, this.ski.v[2]) / 28);
  }

  // Eingaben wie bei ablauf.js: die erste wird nie gebraucht, hier paddelt niemand
  step(dt, _paddeln, fahren) {
    const w = this.wave, s = this.surfer, m = w.mz; w.step(dt); w.muster = this.muster; this.muster[0] += WAVE.c * dt; this.t += dt;
    if (this.modus === 'ziehen') return this.ziehen(dt, fahren());
    if (this.modus === 'szene') return this.szene(dt);
    // Zu früh losgelassen: Die Wand ist noch zu flach für dieses Tempo, das Brett säuft ab, bis sie unter einem steil wird. Meist ist sie vorher durch
    s.traege = this.moment === 'frueh' ? ZUG.frueh[0] * smooth(ZUG.gut[0], ZUG.frueh[1], this.los) * smooth(-10.5, -14, this.sn) : 0;
    this.popT = Math.max(0, this.popT - dt); s.step(dt, fahren());
    // Die Abfahrt zählt, sobald man unten ist: Höhe, Dauer, größtes Tempo über Grund und wie nah man an der Lippe losgelassen hat
    const ab = this.ab; if (ab && s.status === 'ride') { ab.oben = Math.max(ab.oben, s.p[1]); ab.kmh = Math.max(ab.kmh, s.kmh); if (s.p[1] > ab.oben - 0.6) ab.t = s.time; if (s.hf < 0.22 && ab.oben - s.p[1] > 0.4 * w.swell.wand) { this.ab = null; this.unten = s.time; s.event = { t: s.time, type: 'abfahrt', hoch: ab.oben - s.p[1], dur: s.time - ab.t, kmh: ab.kmh, wand: w.swell.wand, tief: smooth(-15, -5, this.los) }; } }
    this.skiFrei(dt, this.t < 1.1 ? this.ski.p[0] : -13 * m, Math.min(s.z - 30 * m, this.weg.z), 0.8);
    // Hinter dem Ende der Bruchlinie ist jeder Weg hinten hinaus geschafft
    if (s.status !== 'ride' && !(s.sanft && s.z < w.ende)) this.fertig(s.reason, !s.sanft);
    else if (s.status !== 'ride' || (s.z < w.ende - ZUG.auslauf[+(this.seite < 0)] * m && !s.air)) this.fertig(this.seite < 0 ? 'Geschafft: vor den Felsen raus' : 'Geschafft: raus über die Schulter', false);
  }

  ziehen(dt, e) {
    const w = this.wave, s = this.surfer, m = w.mz, T = ZUG, sn0 = w.sAt(this.z) / m;
    // A schwingt nach hinten oben, D nach vorn unten, wie am Seil: träge und mit Gegenschwung
    this.schw += (e.steer - this.schw) * (1 - Math.exp(-dt / 0.35)); const ziel = T.hoch + 0.20 * smooth(-7, -4.6, sn0) - (e.steer > 0 ? T.schwung * 1.1 : T.schwung * 0.85) * e.steer, om = 1.7; this.hochV += ((ziel - this.hoch) * om * om - 1.5 * om * this.hochV) * dt; this.hoch += this.hochV * dt;
    // Der Jetski fährt nie schneller zur Seite, als die Welle bricht, sonst käme der Moment nie. Wird die Wand steil, hebt sie einen am Seil bis an den Kamm (hoch)
    const jeM = Math.max(0.05, w.sAt(this.z) - w.sAt(this.z - 1)); this.z -= Math.min(T.quer * m * smooth(-26, -11, sn0) + 1.2 * this.schw, 0.55 * WAVE.peel / jeM) * dt; const sn = this.seilStelle(e.steer);
    const v = add(s.p, this.alt, -1).map((q) => q / dt); this.alt = [...s.p]; this.v = this.v ? this.v.map((q, i) => q + (v[i] - q) * (1 - Math.exp(-dt / 0.06))) : v; s.v = [...this.v];
    const f = s.f, rel = add(s.v, f.up, -f.q * 0.82), h = tangent(rel, f.n), k = 1 - Math.exp(-dt / 0.15); s.h = this.t < 0.02 ? h : tangent(add(s.h.map((q) => q * (1 - k)), h, k), f.n); s.nb = [...f.n]; s.right = cross(s.h, f.n); s.w = Math.max(1, len(rel)); s.slip = 0; s.dir = 1;
    // Haltung: leicht nach hinten gelehnt gegen den Zug, bei Kabbel federn die Knie
    const zittern = Math.sin(w.time * 7.3) * 0.03 + Math.sin(w.time * 11.9 + 1) * 0.02; this.leg = 1.26 + zittern; s.leg = this.leg; s.legV = 0; s.crouch = clamp((1.42 - this.leg) / 0.58); s.lean = 0.42 * this.schw; s.steer = e.steer; s.weight = 0.45; s.idle = 1; s.load = 9.81; s.side = -3 - 4 * Math.abs(this.schw); s.climb = dot(s.v, f.up); s.hf = (f.y + 0.3) / (w.crestY(f.s, f.mx) + 0.3); s.time = 0; s.status = 'ride'; s.air = false; s.stall = 0; s.pumpAge = 9;
    this.skiSeil(dt, sn);
    // Losgelassen wird beim Drücken. Wer die Taste vom letzten Mal noch hält, muss sie erst loslassen
    if (!e.crouch) this.bereit = true; if ((e.crouch && this.bereit && this.t > 0.8) || sn > T.ab) this.loslassen(sn, sn > T.ab);
  }
  loslassen(sn, selbst = false) {
    const s = this.surfer, { leg, lean, w, hf } = s; s.startFrom({ u: s.u, z: s.z, v: [...s.v], h: [...s.h] }); Object.assign(s, { leg, lean, w, hf, weight: 0.2 }); s.crouch = clamp((1.42 - leg) / 0.58);
    this.ab = { oben: s.p[1], t: 0, kmh: 0 }; this.unten = 0; this.los = sn; this.selbst = selbst; this.modus = 'ride'; this.t = 0; this.popT = 0; this.bereit = false; this.wellen++; this.meldung = null; this.skiWeg();
    this.moment = selbst ? 'spaet' : sn < ZUG.gut[0] ? 'frueh' : sn > ZUG.gut[1] ? 'spaet' : 'gut';
  }

  fertig(grund, sturz) {
    const s = this.surfer; if (this.moment === 'frueh' && s.time < (this.los < -15 ? 14 : 6) && /^(Hinten|Zu langsam|Zu weit vor|Die Welle ist|Vom Weiß)/.test(grund)) grund = 'Zu früh losgelassen, die Welle war noch nicht steil genug'; else if (this.moment === 'spaet' && sturz && s.time < 5) grund = 'Zu spät losgelassen, die Lippe war schon da';
    this.meldung = { grund, sturz, t: this.wave.time }; this.sturz = sturz; this.modus = 'szene'; this.t = 0; this.felsen = !!sturz && (this.wave.fels?.(s.z) ?? 999) < ZUG.fels; this.augen = ZUG.augen[+!!sturz] + (this.felsen ? ZUG.zwei_mal : 0); this.dauer = this.augen + ZUG.tele[+!!sturz] + ZUG.holen; this.geholt = false; const g = this.gleit = { x: s.p[0], z: s.p[2], y: s.p[1], vx: s.v[0], vz: s.v[2] }; s.status = sturz ? 'wipeout' : 'ride'; s.air = false; this.alt = [...s.p]; if (g.x < -4) g.hinten = true;
  }
  // Szene: Nach dem Sturz drückt es einen unter Wasser und der Jetski kommt über die Schulter. Sonst gleitet man aus, er legt sich daneben und beide fahren hinaus
  szene(dt) {
    const w = this.wave, s = this.surfer, g = this.gleit, m = w.mz, T = this.t, k = 1 - Math.exp(-dt / 0.9); if (T > this.dauer) return this.ansSeil(); if (T > this.dauer - ZUG.holen) return this.abholen(dt);
    // Rechts stehen vorn die Felsen: Man bleibt hinter der Welle zurück, statt mit ihr weiter zum Ufer zu treiben
    if (this.sturz) { g.vx += ((this.seite < 0 ? -0.85 * WAVE.c : -6) - g.vx) * k; g.vz += (0 - g.vz) * k; } else if (this.seite < 0) { g.vx += (-0.95 * WAVE.c - g.vx) * (1 - Math.exp(-dt / 0.6)); g.vz += (-9 - g.vz) * k; } else { const mit = smooth(1.6, 3.0, T); g.vx += (lerp(-2, 1.5, mit) - g.vx) * k; g.vz += (lerp(-7, -15, mit) - g.vz) * k; }
    g.x += g.vx * dt; g.z += g.vz * dt; const u = this.uBei(g.x, g.z), f = w.frame(u, g.z); s.u = u; s.z = g.z; s.f = f; g.y += (f.y - (this.sturz ? 0.9 - 1.6 * this.luft : 0) - g.y) * (1 - Math.exp(-dt / 0.18)); s.p = [f.x, g.y, g.z]; s.v = [g.vx, 0, g.vz]; s.nb = s.nb.map((q, i) => q + (f.n[i] - q) * (1 - Math.exp(-dt / 0.2))); s.nb = norm(s.nb);
    if (!this.sturz) { const h = tangent([g.vx + WAVE.c, 0, g.vz], s.nb), q = 1 - Math.exp(-dt / 0.3); s.h = tangent(add(s.h.map((a) => a * (1 - q)), h, q), s.nb); } else s.h = tangent(s.h, s.nb);
    s.right = cross(s.h, s.nb); s.w = Math.max(2, Math.hypot(g.vx + WAVE.c, g.vz) * 0.8); s.side *= 1 - k; s.lean *= 1 - k; s.skid = s.stall = 0; s.leg += (1.3 - s.leg) * k; s.crouch = clamp((1.42 - s.leg) / 0.58);
    this.skiFrei(dt, this.sturz ? g.x + (T < 3 ? -8 : 1.5) : g.x + 1.9 - (this.seite < 0 ? 26 * smooth(2.8, 0.8, T) : 0), this.sturz ? g.z - 14 * smooth(3.5, 1, T) : g.z - 1.2, this.sturz ? 1.2 : 1.7);
  }
  // Letzte Einstellung der Szene, ein Filmschnitt: Man hängt wieder am Seil, vor der nächsten Welle, quer zur Klippe. Weit genug vor der Wand, damit nichts davor liegt
  abholen(dt) {
    const w = this.wave, s = this.surfer, neu = !this.geholt, g = this.gleit; this.geholt = true; if (neu) { g.x = 62 * w.ml ** 0.4; g.z = 0; this.skiAlt = null; }
    const v = [2 - WAVE.c * 0.75, 0, -10.5]; g.x += v[0] * dt; g.z += v[2] * dt; const u = this.uBei(g.x, g.z), f = w.frame(u, g.z); s.u = u; s.z = g.z; s.f = f; s.p = [f.x, f.y, g.z]; s.v = v; s.nb = neu ? [...f.n] : norm(s.nb.map((q, i) => q + (f.n[i] - q) * (1 - Math.exp(-dt / 0.2))));
    s.status = 'ride'; s.h = tangent([0.42, 0, -1], s.nb); s.right = cross(s.h, s.nb); s.w = 11; s.side = -3; s.lean = 0; s.steer = 0; s.weight = 0.45; s.skid = s.stall = s.load = 0; s.load = 9.81; s.idle = 1; s.climb = 0; s.hf = 0; s.leg = 1.26 + 0.03 * Math.sin(this.t * 7.3); s.crouch = 0.27; s.air = false; s.inTube = false; s.roof = 99;
    const z = g.z - ZUG.seil * 0.94, x = g.x + ZUG.seil * 0.34; if (neu) { this.ski.p = [x, 0, z]; this.skiStelle(0, x, z); this.ski.v = [...v]; } else this.skiStelle(dt, x, z); this.ski.gas = 0.8;
  }
  // 0 bis 1: so schwarz ist das Bild beim Schnitt zurück ans Seil
  get blende() { return this.modus === 'szene' ? smooth(this.dauer - ZUG.ende, this.dauer - 0.05, this.t) : this.modus === 'ziehen' ? smooth(ZUG.ende, 0, this.t) : 0; }
  // Kamera der Szene: erst aus den eigenen Augen, dann von der Klippe, dann beim Abholen. null: eigene Augen
  get sicht() { return this.modus !== 'szene' ? null : this.geholt ? 'holen' : this.t > this.augen ? 'tele' : null; }
  // Richtung vom Surfer zum Jetski, für den Blick am Seil
  get blick() { const a = this.surfer.p, b = this.ski.p; return { yaw: Math.atan2(b[0] - a[0], -(b[2] - a[2])) }; }
  get amSeil() { return this.modus === 'ziehen' || (this.modus === 'szene' && this.geholt); }
  // 0 bis 1: so viel Weißwasser hat man nach dem Sturz vor den Augen
  // Dicht vor den Felsen kommt man kurz hoch und bekommt gleich die nächste Ladung ab
  get gespuelt() { return this.modus === 'szene' && this.sturz && !this.sicht ? smooth(0, 0.14, this.t) * (0.95 + 0.04 * Math.sin(this.t * 9)) - 0.75 * this.luft : 0; }
  get luft() { return this.felsen ? smooth(1.15, 1.45, this.t) * smooth(2.05, 1.8, this.t) : 0; }
  // Vorschlag des Autopiloten am Seil. Auf der Welle fährt der normale (autopilot.js)
  vorschlag(bei = -9.5) { return this.modus === 'ride' ? null : { steer: 0, back: false, crouch: this.modus === 'ziehen' && this.sn > bei }; }

  // Weiter draußen, hinter den zwei Nachbarn, laufen die nächsten als flache Rücken heran (duenung.js), im selben Abstand
  linien() { const d = WAVE.c * this.wave.swell.periode, o = []; for (let k = 3; k * d < DUENUNG.weit * DUENUNG.riese; k++) { const q = Math.sin(k * 12.9898) * 43758.5453, r = q - Math.floor(q); o.push({ x: -k * d, hoch: 0.75 + 0.25 * r, klein: false, saat: r }); } return o; }
  // Die Dünung davor und dahinter, im gerechneten Abstand
  // mitte: Dort bricht sie gerade, da ist ihr Netz am feinsten
  nachbarn(oz = 0) { const w = this.wave, T = w.swell.periode, d = WAVE.c * T; return [-1, -2, 1].map((k) => ({ x: k * d, prog: w.prog + k * WAVE.peel * T, zu: false, mitte: clamp(w.zAt(-k * WAVE.peel * T), w.ende, w.anfang) - oz })); }
}
