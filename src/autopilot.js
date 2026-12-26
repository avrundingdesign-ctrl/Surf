// Fährt die Welle selbst: für den Startbildschirm und für die Tests.
import { clamp, WAVE } from './profile.js';

// ab: s, bei dem er dafür Strg drückt, m. schluss: was er im Closeout macht: 'turn' ein letzter an der Lippe, 'raus' vorn heraus, 'durch' unter ihr durchtauchen, null fährt weiter, als wäre nichts
export class Autopilot {
  constructor({ pump = 'gut', lo = 0.36, hi = 0.72, cutback = true, air = true, tube = true, schluss = 'turn', ab = -4.5 } = {}) { Object.assign(this, { pump, lo, hi, cutback, wantAir: air, wantTube: tube, schluss, ab }); this.reset(); }
  reset() { this.up = false; this.phase = 0; this.t = 0; this.ramp = 0; this.zu = 0; this.hock = false; }

  // Kurz vor dem Closeout heißt ein neuer Druck auf Strg ohne A durchtauchen. Wer das nicht will, geht dort nicht mehr neu in die Knie
  read(s, dt = 1 / 240) { const o = this.denkt(s, dt), W = s.wave; if (W.zu) { if (o.crouch && !this.hock && this.schluss !== 'durch' && o.steer > -0.3 && !o.back && W.machtZu(s.z) && s.f.s > -8 * W.Z) o.crouch = false; this.hock = o.crouch; } return o; }
  denkt(s, dt) {
    this.t += dt;
    const W = s.wave, sp = s.f.s / W.Z, next = W.ahead(s.z), id = W.idAt(s.z);
    if (s.air) { this.ramp = 0; this.up = false; this.phase = 0; return { steer: 0, crouch: s.v[1] < 1.5 && !(this.schluss === 'durch' && W.machtZu(s.z) && sp <= this.ab), back: false }; }      // im Closeout wäre das schon der Druck zum Durchtauchen

    // Closeout: warten, bis die Lippe nah ist, dann hoch und oben herum, oder zum Strand
    if (W.machtZu(s.z) && this.schluss === 'durch' && (this.zu || sp > -10)) { this.zu = 1; return sp > this.ab ? { steer: 0, back: false, crouch: true } : { steer: clamp((s.hf - 0.4) * 3 + s.climb * 0.22, -1, 1), back: false, crouch: false }; }
    if (W.machtZu(s.z) && this.schluss && (this.zu || sp > (this.schluss === 'raus' ? -9 : -7))) {
      if (this.schluss === 'raus') return { steer: 1, back: false, crouch: false };
      if (!this.zu) this.zu = 1; if (s.hf > 0.72) this.zu = 2;
      return this.zu === 2 ? { steer: 1, back: true, crouch: false } : { steer: -1, back: false, crouch: s.hf < 0.3 };
    }
    // Zumachende Sektion: tief anfahren, geduckt hoch, an der Kante loslassen
    const rampNear = (id === 'zu' && !W.machtZu(s.z)) || (next?.id === 'zu' && !next.closeout && next.dist < 7);
    if (this.wantAir && !this.phase && s.dir > 0 && (this.ramp || (rampNear && sp > -13))) {
      if (!this.ramp) this.ramp = 1;
      if (this.ramp === 1 && s.hf < 0.34) this.ramp = 2;
      if (this.ramp === 2 && s.hf > 0.90) { this.ramp = 3; this.t = 0; }
      if (this.ramp === 3 && this.t > 0.3) this.ramp = 0;
      return this.ramp === 1 ? { steer: 0.8, crouch: true, back: false } : { steer: -1, crouch: this.ramp === 2, back: false };
    }
    // Hohle Sektion: Linie halten, abbremsen bis die Lippe überholt, geduckt bleiben
    if (this.wantTube && !this.phase && s.dir > 0 && id === 'hohl' && next && next.dist > 2) {
      const steer = clamp((s.hf - 0.33) * 3 + s.climb * 0.22, -1, 1);
      return { steer: Math.abs(steer) < 0.06 ? 0.06 * Math.sign(steer || 1) : steer, crouch: true, back: sp < -1.2 };
    }

    const lead = s.T.lead, ease = s.skid > 0.3 ? 0.4 : 1;       // träges Brett früher lenken, rutscht das Heck, nachgeben
    const roomAhead = (next && next.id === 'zu' ? next.dist > 22 : true) && W.sAt(s.z) - W.sAt(s.z - 40 * W.Z) > 24 * W.Z;      // auch schnelle Strecken voraus lassen keine Zeit
    if (this.phase === 0 && this.cutback && roomAhead && sp < -15 && s.hf > 0.5) { this.phase = 1; this.t = 0; }
    if (this.phase === 1) {                                   // D + S: herumziehen
      if (s.h[2] > 0.55 || this.t > 2.5) { this.phase = 2; this.t = 0; }
      return { steer: ease, back: true, crouch: false };
    }
    if (this.phase === 2) {                                   // zurück zum Weißwasser
      if (sp > -8.5 - 20 * lead || this.t > 1.4 * W.Z) { this.phase = 3; this.t = 0; }
      return { steer: 0, back: false, crouch: true };
    }
    if (this.phase === 3) {                                   // S + A: wieder in Fahrtrichtung
      if (s.h[2] < -0.72 || this.t > 2.5) { this.phase = 0; this.t = 0; this.up = true; }
      return { steer: -ease, back: true, crouch: false };
    }
    if (s.hfSoon > this.hi) this.up = false;
    if (s.hf < this.lo + lead) this.up = true;
    const crouch = this.pump === 'gut' ? !this.up : this.pump === 'falsch' ? this.up : false;
    return { steer: this.up ? -0.8 : 0.8, crouch, back: false };
  }
}

// Paddelt von selbst zurück und nimmt die nächste Welle: für die Tests und zum Zuschauen.
//   weg: 'aussen' um die Sets herum, 'innen' durch die Bruchzone; tauchen: false lässt sich jedes Mal überrollen
export class PaddelPilot {
  constructor({ weg = 'aussen', tauchen = true, auf = 0.12, winkel = 0.45, takt = 0.42, vorlauf = 0.62 } = {}) { Object.assign(this, { weg, tauchen, auf, winkel, takt, vorlauf }); this.reset(); }
  reset() { this.kabbel = 0; this.t = 0; this.arm = 1; this.taste = 0; this.unten = false; this.startet = false; this.fehl = 0; }

  read(p, dt = 1 / 240) {
    const o = { a: false, d: false, sitz: false, tauch: false, auf: false }, L = p.lineup, W = p.wave, e = p.e, c = WAVE.c; this.t += dt; this.taste = Math.max(0, this.taste - dt);
    if (p.zustand === 'unten') { if (this.startet) { this.startet = false; this.fehl++; } return o; }             // beim nächsten Mal weiter draußen warten
    // Kommt Schaum oder eine steile Wand? Kurz vorher runter, dahinter wieder hoch
    const g = W.L, n = L.kommt(p.x), x = p.x > -9 * g ? p.x : 99, s = p.f.s, da = (x - (s > 1 ? 8.5 : 2.2) * g) / (c + 1), dann = W.gipfel ? Math.min(s + da * WAVE.peel, W.kappe(p.z)) : p.z < W.ende - 15 ? -99 : s + da * WAVE.peel, gefahr = dann > -7 && x < 40;
    if (this.unten) { if (p.x < -3.5 * g || p.x > 40) this.unten = false; }
    else if (this.tauchen && gefahr && da < this.vorlauf * (p.rolle ? 1.35 : 1) && x > -2 && !p.gleitet && !p.sperre && !this.startet) this.unten = true;
    if (this.unten) { o.tauch = true; return o; }
    // Bricht gleich eine Kabbelwelle über einem? Kurz drunter durch
    if (this.kabbel > 0) { this.kabbel -= dt; o.tauch = true; return o; } if (this.tauchen && !p.sperre && !this.startet && p.tief === 0 && p.wave.wind.H > 0.3 && p.kabbel(0.35)) { this.kabbel = 0.75; o.tauch = true; return o; }
    const T = p.T, platz = L.platz(T, p.x, p.z), eStart = platz.e - Math.min(this.fehl, 4) * 3 * W.Z, oben = p.z > platz.z - 11, bereit = oben && Math.abs(e - eStart) < 7 && (!W.gipfel || Math.abs(p.z - platz.z) < 9);
    // Die Welle passt: umdrehen, anpaddeln, aufstehen
    if (this.startet && (p.x < -4 * g || (p.x > 40 && this.t > 25))) this.startet = false;
    if (!this.startet && bereit && n && n.dist > 14 && n.dist < 60 * W.Z) { const sDa = L.sVon(n.welle, p.z) + (n.dist - 5) / (c - 1.5) * WAVE.peel; if (sDa < -5 * W.Z && sDa > (-T.start - 7) * W.Z) { this.startet = true; this.t = 0; } }
    let ziel;                                                                 // Blickrichtung, 0 = zum Strand
    if (this.startet) { ziel = -this.winkel; if (p.gleitT > this.auf) { o.auf = true; return o; } if (p.x > 32 * W.Z && Math.abs(dreh(ziel - p.psi)) < 0.12) return o; }
    else {
      const eZiel = oben ? eStart : (this.weg === 'aussen' ? -33 : 16) * g, k = (W.sRoh(p.z + 1) - W.sRoh(p.z - 1)) / 2 * L.jeS, dz = oben ? clamp(platz.z - p.z, -4, 4) * 0.12 : 1, de = clamp((eZiel - e) * 0.12, -2.2, 2.2);
      if (oben && Math.abs(e - eStart) < 3 && (!W.gipfel || Math.abs(p.z - platz.z) < 6)) { ziel = Math.PI; if (Math.abs(dreh(ziel - p.psi)) < 0.3) return o; } else ziel = Math.atan2(dz, de - k * dz);
    }
    const f = dreh(ziel - p.psi);                                             // positiv: nach rechts
    if (Math.abs(f) > 0.9 || (p.sitz > 0.1 && Math.abs(f) > 0.2)) { o.sitz = true; o.a = f < 0; o.d = f > 0; return o; }
    if (p.seit > this.takt && !this.taste) { this.arm = Math.abs(f) > 0.16 ? Math.sign(f) : -this.arm; this.taste = 0.1; }
    if (this.taste) o[this.arm > 0 ? 'd' : 'a'] = true;
    return o;
  }
}
const dreh = (a) => Math.atan2(Math.sin(a), Math.cos(a));
