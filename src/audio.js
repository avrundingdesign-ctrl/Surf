// Klang, komplett im Browser erzeugt, keine Aufnahmen: Rauschen in verschiedenen Farben, gefiltert und gemischt.
//   Dauernd: Donner der Welle, Weißwasser, Brett im Wasser, Wind, Grollen und Nachhall in der Tube
//   Einzeln: Lippe schlägt ein, Aufsetzen nach dem Air, Armzüge, Untertauchen, Auftauchen, Blasen, Kabbelwelle ins Gesicht
// Alle Lautstärken und Klangfarben sind nach Gehör und Messung angepasst (werkzeug/ton.mjs), nicht aufgenommen.
import { clamp, lerp, smooth, WAVE } from './profile.js';

const R = Math.random;
export class Sound {
  laut = 0.7;
  seite = 1;      // -1 auf der Rechten: gerechnet wird eine Linke, links und rechts tauschen erst hier
  // ctx: zum Messen ein OfflineAudioContext
  start(ctx) {
    if (this.ctx) return this.ctx.resume();
    const c = this.ctx = ctx ?? new (window.AudioContext ?? window.webkitAudioContext)(), rate = c.sampleRate, n = Math.floor(rate * 5); if (!ctx) c.resume();                  // Safari fängt sonst manchmal stumm an
    // Drei Farben Rauschen, je 5 s und nahtlos: weiß, rosa (Schaum), braun (Donner)
    const farbe = (mach) => { const b = c.createBuffer(2, n, rate), k = 6000; for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch), f = mach(); for (let i = 0; i < n; i++) d[i] = f(); for (let i = 0; i < k; i++) { const t = i / k; d[i] = d[i] * Math.sqrt(t) + d[n - k + i] * Math.sqrt(1 - t); } } return b; };
    this.weiss = farbe(() => () => (R() * 2 - 1) * 0.5);
    this.rosa = farbe(() => { let a = 0, b = 0, e = 0; return () => { const w = R() * 2 - 1; a = 0.99765 * a + w * 0.0990460; b = 0.96300 * b + w * 0.2965164; e = 0.57000 * e + w * 1.0526913; return (a + b + e + w * 0.1848) * 0.14; }; });
    this.braun = farbe(() => { let b = 0; return () => { b = 0.985 * b + 0.015 * (R() * 2 - 1); return b * 5; }; });
    // Weg des Klangs: alles -> dumpf (unter Wasser) -> Verdichter -> Lautstärke -> weiche Grenze, damit auch bei 100 % nichts verzerrt. Daneben der Nachhall der Tube
    const g = (v) => { const x = c.createGain(); x.gain.value = v; return x; }, filter = (type, f, q) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    this.master = g(0); this.dumpf = filter('lowpass', 18000, 0.4); this.ein = g(0.62); const druck = c.createDynamicsCompressor(); druck.threshold.value = -14; druck.ratio.value = 6; druck.attack.value = 0.004; druck.release.value = 0.22;
    const hall = c.createConvolver(); hall.buffer = this.raum(c); this.hall = g(0); this.ein.connect(this.dumpf); this.ein.connect(this.hall); this.hall.connect(hall).connect(this.dumpf); const grenze = c.createWaveShaper(), halb = g(0.5); grenze.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2)); this.dumpf.connect(druck).connect(this.master).connect(halb).connect(grenze).connect(c.destination);
    const schicht = (buffer, type, freq, q, tempo) => { const s = c.createBufferSource(); s.buffer = buffer; s.loop = true; s.loopEnd = (n - 6000) / rate; s.playbackRate.value = tempo; const f = filter(type, freq, q), v = g(0), p = c.createStereoPanner(); s.connect(f).connect(v).connect(p).connect(this.ein); s.start(0, R() * 4); return { s, f, v, p, tempo }; };
    this.schichten = { donner: schicht(this.braun, 'lowpass', 240, 0.5, 1), schaum: schicht(this.rosa, 'bandpass', 900, 0.4, 0.9), brett: schicht(this.weiss, 'bandpass', 2600, 0.7, 1), wind: schicht(this.rosa, 'bandpass', 520, 1.2, 1.1), grollen: schicht(this.braun, 'bandpass', 105, 1.6, 0.8), perlen: schicht(this.weiss, 'highpass', 5200, 0.3, 1), tiefe: schicht(this.braun, 'bandpass', 95, 0.8, 1) };
    this.wer = null; this.tAlt = c.currentTime; this.lippeT = 0.4; this.blasen = 0;
  }
  // Nachhall einer kurzen Röhre aus Wasser: ein paar frühe Echos, danach dicht und schnell dumpfer
  raum(c) {
    const n = Math.floor(c.sampleRate * 0.75), b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let l = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate, k = Math.exp(-t * 2600 / 340); l += (R() * 2 - 1 - l) * lerp(0.10, 0.65, k); d[i] = l * Math.exp(-t * 7.5) * 0.9; } for (const [ms, v] of [[6 + ch * 2, 0.8], [13 - ch, 0.6], [21 + ch * 3, 0.45], [34, 0.3]]) d[Math.floor(ms / 1000 * c.sampleRate)] += v; } return b;
  }

  // Einzelner Laut. rausch: [Farbe, Filter, von Hz, bis Hz, Güte, Lautstärke, Anstieg s, Abklingen auf ein Zehntel s], ton: [von Hz, bis Hz, Lautstärke, Abklingen s]
  laute(pan, spaeter, { rausch, ton }) {
    const c = this.ctx, t = c.currentTime + spaeter, p = c.createStereoPanner(); p.pan.value = clamp(pan * this.seite, -1, 1); p.connect(this.ein); const huelle = (v, an, ab) => { const x = c.createGain(), h = x.gain; h.setValueAtTime(0, t); h.linearRampToValueAtTime(v, t + an); h.setTargetAtTime(0, t + an, ab / 2.3); x.connect(p); return x; };
    if (rausch) { const [f, type, a, b, q, v, an, ab] = rausch, s = c.createBufferSource(), k = c.createBiquadFilter(); s.buffer = this[f]; k.type = type; k.Q.value = q; k.frequency.setValueAtTime(a, t); k.frequency.exponentialRampToValueAtTime(b, t + an + ab); s.connect(k).connect(huelle(v, an, ab)); s.start(t, R() * 2, an + ab * 3); }
    if (ton) { const [a, b, v, ab] = ton, o = c.createOscillator(); o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + ab * 0.8); o.connect(huelle(v, 0.006, ab)); o.start(t); o.stop(t + ab * 3); }
  }
  // gross: Zeitmaßstab der Welle. Im Riesenswell fällt mehr Wasser und fällt länger: lauter, tiefer, länger
  lippe(k, pan, gross = 1) { const tief = (0.85 + R() * 0.35) / gross; k *= gross; this.laute(pan, 0, { rausch: ['rosa', 'lowpass', 2600 * tief, 420, 0.3, 2.6 * k, 0.014, 0.40 + 0.35 * k], ton: [92 * tief, 38, 0.55 * k, 0.30 + 0.25 * k] }); this.laute(pan, 0.05, { rausch: ['weiss', 'highpass', 2400, 4200, 0.3, 0.30 * k, 0.03, 0.5] }); }
  aufsetzen(k) { this.laute(0, 0, { rausch: ['weiss', 'bandpass', 1900, 700, 0.5, 1.3 * k, 0.004, 0.20], ton: [150, 62, 0.75 * k, 0.16] }); this.laute(0, 0.04, { rausch: ['rosa', 'highpass', 1300, 2600, 0.3, 1.0 * k, 0.03, 0.45] }); }
  armzug(pan) { this.laute(pan, 0.05, { rausch: ['rosa', 'bandpass', 1500, 480, 0.7, 1.0, 0.06, 0.30] }); for (let i = 0; i < 3; i++) this.laute(pan, 0.35 + R() * 0.3, { ton: [900 + R() * 900, 1500 + R() * 1200, 0.012 + R() * 0.012, 0.05] }); }
  tauchen(k) { this.laute(0, 0, { rausch: ['rosa', 'lowpass', 4200, 240, 0.4, 2.2 * k, 0.02, 0.55], ton: [120, 48, 0.40 * k, 0.35] }); }
  auftauchen() { this.laute(0, 0, { rausch: ['rosa', 'bandpass', 500, 3400, 0.6, 1.7, 0.12, 0.38] }); for (let i = 0; i < 7; i++) this.laute(R() * 1.4 - 0.7, 0.2 + R() * 0.7, { ton: [1100 + R() * 1400, 1900 + R() * 1500, 0.010 + R() * 0.014, 0.045] }); }
  blase() { const f = 160 + R() * R() * 900; this.laute(R() * 1.6 - 0.8, R() * 0.1, { ton: [f, f * (1.3 + R() * 0.6), 0.05 + R() * 0.10, 0.05 + 18 / f] }); }

  // Sehr große Wellen: ein tiefes Grollen, das auch auf der Schulter nicht aufhört und langsam an- und abschwillt. Knapp über 60 Hz, damit kleine Lautsprecher noch etwas davon haben
  riesig(t, near, wogt, pan) { this.set('tiefe', (0.42 + 0.40 * near) * wogt * (1 + 0.25 * Math.sin(t * 0.7)), 84 + 26 * near, pan * 0.4); }
  // Jetski: Dreizylinder, als kurze Schleife gerechnet. gas 0 bis 1, nah 0 bis 1, pan links -1 bis rechts 1
  motor(gas, nah, pan) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    if (!this.mot) {
      const rate = c.sampleRate, n = rate, b = c.createBuffer(1, n, rate), d = b.getChannelData(0); let r = 0; for (let i = 0; i < n; i++) { const p = 2 * Math.PI * i / n; r = 0.9 * r + 0.1 * (R() * 2 - 1); let x = 0; for (const [h, a] of [[28, 0.25], [56, 0.3], [84, 1], [168, 0.6], [252, 0.42], [336, 0.2], [420, 0.16], [588, 0.08]]) x += a * Math.sin(p * h + h * h * 0.37 + 0.3 * Math.sin(p * 7)); d[i] = Math.tanh(x * 0.9) * 0.4 + r * (0.5 + 0.5 * Math.sin(p * 84)); }
      const s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.loop = true; f.type = 'lowpass'; f.frequency.value = 700; v.gain.value = 0; s.connect(f).connect(v).connect(p).connect(this.ein); s.start(); this.mot = { s, f, v, p };
    }
    const m = this.mot; m.s.playbackRate.setTargetAtTime(0.75 + 0.75 * gas, t, 0.15); m.f.frequency.setTargetAtTime(350 + 1500 * nah * (0.4 + 0.6 * gas), t, 0.1); m.v.gain.setTargetAtTime(0.16 * nah * (0.5 + 0.5 * gas), t, 0.12); m.p.pan.setTargetAtTime(clamp(pan * this.seite, -1, 1), t, 0.1);
  }

  set(name, v, f, pan = 0) { const l = this.schichten[name], t = this.ctx.currentTime; l.v.gain.setTargetAtTime(v, t, 0.08); l.f.frequency.setTargetAtTime(f, t, 0.08); l.p.pan.setTargetAtTime(clamp(pan * this.seite, -1, 1), t, 0.1); }
  // s: Surfer oder Paddler, yaw: Blickrichtung, an: hört man etwas, tempo: Zeitlupe klingt tiefer
  update(s, yaw, an, tempo = 1) {
    if (!this.ctx) return; const t = this.ctx.currentTime, dt = clamp(t - this.tAlt, 0, 0.1) * tempo; this.tAlt = t;
    this.master.gain.setTargetAtTime(an ? this.laut ** 1.5 * 0.95 : 0, t, 0.12); if (!an) return;
    const wasser = s.armT !== undefined, tief = s.status === 'wipeout' ? 1 : s.tief || 0, W = s.wave, frisch = this.wer !== s; if (frisch) { this.wer = s; this.alt = { air: s.air, tief, arm: wasser ? [...s.armT] : null, treffer: s.treffer, platsch: s.gang?.platsch }; } const A = this.alt;
    // Wie nah bricht es? Im Wasser zählt auch, wie weit die Welle weg ist
    const fern = wasser ? Math.exp(-Math.max(0, Math.abs(s.x) - 6) / 30) : 1, mz = W.mz ?? 1, Z = W.Z * mz ** 0.7, near = Math.exp(-Math.max(0, -s.f.s) / (13 * W.Z * mz)) * fern, pan = Math.sin(Math.PI - yaw) * 0.8, rohr = !wasser && (s.inTube || s.roof < 5) ? 1 : 0, wogt = 1 + 0.18 * Math.sin(t * 1.9) + 0.12 * Math.sin(t * 4.7 + 1), art = { hohl: 1.15, zu: 1.3, steil: 0.9, weich: 0.45 }[W.idAt(s.z)] ?? 0.9;
    this.set('donner', (0.20 + near * 0.42 * wogt) * (1 + 0.35 * rohr) * W.Z / mz ** 0.5, (170 + near * 300) / Z, pan); if (mz > 1) this.riesig(t, near, wogt, pan);
    this.set('schaum', 0.05 + near * 1.25 * wogt + (s.f.white || 0) * 1.4 + 0.55 * rohr, 750 + near * 700, pan * (1 - 0.6 * rohr));
    this.set('grollen', rohr * 0.8 + 0.8 * tief * near, 105, 0); this.set('perlen', near * 0.045 + (s.f.white || 0) * 0.09 + (wasser ? 0.010 * smooth(-30, 0, s.e ?? -99) : 0), 5200, pan);
    this.hall.gain.setTargetAtTime(0.55 * rohr, t, 0.12); this.dumpf.frequency.setTargetAtTime(18000 * (300 / 18000) ** smooth(0.1, 0.6, tief), t, 0.05);
    const side = Math.abs(s.side), nass = s.air || tief > 0.3 ? 0 : 1; this.set('brett', nass * (0.04 + clamp((s.w - 4) / 10) * 0.24 + clamp((side - 5) / 14) * 0.70 + s.skid * 0.6), (1700 + s.w * 130 + side * 40) * (1 - 0.35 * s.skid));      // rutscht das Heck, rauscht es tiefer und lauter
    // Wind: im Sitzen wie im Fahren hört man die Luft, die am Ohr vorbeizieht. Böen heulen etwas höher, in der Tube ist es windstill
    const wi = W.wind, luft = wi.stark * Math.hypot(wi.U * wi.boe * wi.richtung[0] - s.v[0] - WAVE.c, wi.U * wi.boe * wi.richtung[1] - s.v[2]); this.set('wind', (clamp((s.w - 5) / 10) * 0.30 + clamp(luft / 20) ** 1.5 * 0.85) * (1 - 0.7 * rohr) * (s.air ? 1.5 : 1), 380 + s.w * 32 + luft * 16 * wi.boe);
    for (const l of Object.values(this.schichten)) l.s.playbackRate.setTargetAtTime(l.tempo * (0.55 + 0.45 * tempo), t, 0.1);

    // Die Lippe schlägt nicht gleichmäßig ein, sondern in Schüben
    if ((this.lippeT -= dt) <= 0) { this.lippeT = lerp(0.95, 0.50, near) * (0.5 + 1.1 * R()); const k = near * art * (0.35 + 0.65 * R() ** 1.5) * (1 + 0.25 * rohr); if (k > 0.04) this.lippe(Math.min(k, 1.2) * 1.15 / mz ** 0.75, pan * (1 - 0.5 * rohr) + (R() - 0.5) * 0.3, Z); }
    if (A.air && !s.air && !wasser) this.aufsetzen(clamp(0.25 + (s.impact || 0) / 9, 0.25, 1)); A.air = s.air;
    if (wasser) { [0, 1].forEach((i) => { if (s.armT[i] < A.arm[i]) this.armzug(i ? 0.5 : -0.5); A.arm[i] = s.armT[i]; }); if (s.treffer !== A.treffer) { A.treffer = s.treffer; this.aufsetzen(0.45); } if (s.gang.platsch !== A.platsch) { A.platsch = s.gang.platsch; if (s.gang.klatsch > 0.1) this.aufsetzen(0.12 + 0.28 * s.gang.klatsch); } }      // nach dem Duckdive klatscht das Brett flach aufs Wasser
    if (tief > 0.15 && A.tief <= 0.15) this.tauchen(s.zustand === 'unten' ? 1 : 0.6); if (tief < 0.35 && A.tief >= 0.35) this.auftauchen(); A.tief = tief;
    if (tief > 0.4) { this.blasen += dt * (s.zustand === 'unten' ? 26 : 9); while (this.blasen > 1) { this.blasen--; this.blase(); } }
  }
}
