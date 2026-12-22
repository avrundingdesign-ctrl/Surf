// Fährt die Welle selbst: für den Startbildschirm und für die Tests.
import { clamp } from './profile.js';

export class Autopilot {
  constructor({ pump = 'gut', lo = 0.36, hi = 0.72, cutback = true, air = true, tube = true } = {}) { Object.assign(this, { pump, lo, hi, cutback, wantAir: air, wantTube: tube }); this.reset(); }
  reset() { this.up = false; this.phase = 0; this.t = 0; this.ramp = 0; }

  read(s, dt = 1 / 240) {
    this.t += dt;
    const sp = s.f.s, W = s.wave, next = W.ahead(s.z), id = W.idAt(s.z);
    if (s.air) { this.ramp = 0; this.up = false; this.phase = 0; return { steer: 0, crouch: s.v[1] < 1.5, back: false }; }

    // Zumachende Sektion: tief anfahren, geduckt hoch, an der Kante loslassen
    const rampNear = id === 'zu' || (next?.id === 'zu' && next.dist < 7);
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
    const roomAhead = (next && next.id === 'zu' ? next.dist > 22 : true) && W.sAt(s.z) - W.sAt(s.z - 40) > 24;      // auch schnelle Strecken voraus lassen keine Zeit
    if (this.phase === 0 && this.cutback && roomAhead && sp < -15 && s.hf > 0.5) { this.phase = 1; this.t = 0; }
    if (this.phase === 1) {                                   // D + S: herumziehen
      if (s.h[2] > 0.55 || this.t > 2.5) { this.phase = 2; this.t = 0; }
      return { steer: ease, back: true, crouch: false };
    }
    if (this.phase === 2) {                                   // zurück zum Weißwasser
      if (sp > -8.5 - 20 * lead || this.t > 1.4) { this.phase = 3; this.t = 0; }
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
