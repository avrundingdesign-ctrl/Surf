// Einfacher, komplett erzeugter Klang: Wellendonner, Wasser am Board, Fahrtwind
import { clamp, WAVE } from './profile.js';
export class Sound {
  start() {
    if (this.ctx) return this.ctx.resume();
    const c = this.ctx = new AudioContext(), n = c.sampleRate * 3, buf = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let b = 0; for (let i = 0; i < n; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = (Math.random() * 2 - 1) * 0.35 + b * 4; } for (let i = 0; i < 4000; i++) { const t = i / 4000; d[i] = d[i] * t + d[n - 4000 + i] * (1 - t); } }
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    const layer = (type, freq, q, rate) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = 3 - 4000 / c.sampleRate; s.playbackRate.value = rate; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; const p = c.createStereoPanner(); s.connect(f).connect(g).connect(p).connect(this.master); s.start(0, Math.random() * 2); return { f, g, p }; };
    this.roar = layer('lowpass', 240, 0.5, 0.7); this.wash = layer('bandpass', 900, 0.5, 0.9); this.hiss = layer('bandpass', 2600, 0.7, 1); this.wind = layer('bandpass', 520, 1.2, 1.1);
  }
  set(l, g, f, pan = 0) { const t = this.ctx.currentTime; l.g.gain.setTargetAtTime(g, t, 0.08); l.f.frequency.setTargetAtTime(f, t, 0.08); l.p.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.1); }
  update(s, yaw, on) {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(on && !this.mute ? 0.55 : 0, this.ctx.currentTime, 0.15);
    const near = Math.exp(-Math.max(0, -s.f.s) / 13), pan = Math.sin(Math.PI - yaw) * 0.8, under = s.status === 'wipeout' || s.tief > 0.5;
    this.set(this.roar, 0.55 + near * 1.1, under ? 120 : 170 + near * 260, pan);
    this.set(this.wash, under ? 0 : near * 0.34 + s.f.white * 0.5, 700 + near * 700, pan);
    const side = Math.abs(s.side), wet = s.air || under ? 0 : 1;
    this.set(this.hiss, wet * (0.02 + clamp((s.w - 4) / 10) * 0.10 + clamp((side - 5) / 14) * 0.34 + s.skid * 0.30), (1700 + s.w * 130 + side * 40) * (1 - 0.35 * s.skid));   // rutscht das Heck, rauscht es tiefer und lauter
    // Wind: im Sitzen wie im Fahren hört man die Luft, die am Ohr vorbeizieht. Böen heulen etwas höher
    const wi = s.wave.wind, luft = wi.stark * Math.hypot(wi.U * wi.boe * wi.richtung[0] - s.v[0] - WAVE.c, wi.U * wi.boe * wi.richtung[1] - s.v[2]);
    this.set(this.wind, under ? 0 : clamp((s.w - 5) / 10) * 0.20 + clamp(luft / 20) ** 1.5 * 0.55, 380 + s.w * 32 + luft * 16 * wi.boe);
  }
}
