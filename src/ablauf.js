// Der Kreislauf: Line-up -> anpaddeln -> Pop-up -> Welle -> raus -> zurückpaddeln. Spiel und Tests benutzen denselben.
import { WAVE } from './wave.js';
import { Lineup } from './lineup.js';
import { Paddler } from './paddler.js';

export class Ablauf {
  constructor(wave, surfer) { this.wave = wave; this.surfer = surfer; this.lineup = new Lineup(wave); this.lineup.reset(); this.paddler = new Paddler(wave, this.lineup, surfer.board); this.start(); }

  setBoard(b) { this.surfer.setBoard(b); this.paddler.setBoard(b); }

  // Ins Line-up legen, die erste Welle ist unterwegs
  start({ seed = 1, warte = 14 } = {}) {
    this.lineup.reset({ seed, warte }); this.modus = 'paddeln'; this.popT = 0; this.wellen = 0; this.meldung = null; this.muster = [0, 0]; this.sprung = 0;
    const { z, e } = this.lineup.platz(this.surfer.T); this.paddler.setzen(z, e, Math.PI); this.paddler.versatz = 0; this.lineup.raeume(this.paddler.x);
  }
  // Gleich stehend auf der Welle, wie früher
  stehend({ seed = 1 } = {}) { this.start({ seed, warte: 0 }); this.surfer.reset(); this.modus = 'ride'; this.wellen = 1; this.herum = false; }
  get eStart() { return this.lineup.eStart(this.surfer.T); }
  // Wo man gerade am besten wartet: { z, e }
  get platz() { const p = this.paddler; return this.lineup.platz(this.surfer.T, p.x, p.z); }
  get wer() { return this.modus === 'ride' ? this.surfer : this.paddler; }

  // Aus der Linken wird die Rechte und zurück, zum Beispiel beim Aufstehen (nur Wellen mit Gipfel, gipfel.js). Gerechnet wird danach wieder eine Linke: z ist überall sein Gegenteil,
  // Welt-z = seite · z, und im Raum bewegt sich nichts. Auch das Muster steht dann gespiegelt da: Platz im Muster = seite · (z + muster[1]). Links und rechts der Tasten tauschen, das macht die Eingabe. geklappt: Kamera, Gischt und Spur müssen im selben Bild mit (main.js)
  get seite() { return this.wave.seite ?? 1; }
  wende() { if (!this.wave.wende) return false; this.muster = [this.muster[0], -this.muster[1]]; this.wave.muster = this.muster; this.wave.wende(); this.paddler.wende(); this.surfer.wende(); return (this.geklappt = true); }

  // Beim Aufstehen wählt man die Seite. Wer A oder D hält, entscheidet damit, sonst zählt, wohin das Brett zeigt. Zeigt es gerade hinunter, bleibt die Seite der letzten Welle.
  // a heißt hier immer: dahin, wo gefahren wird. Zeigt das Brett noch nicht dorthin, dreht er es beim Aufstehen herum
  waehleSeite({ a, d }) {
    const p = this.paddler; if (!this.wave.wende) return false; const taste = !a !== !d && p.halt[a ? 0 : 1] > 0.25;
    if (taste ? d : p.h[2] > 0.2) this.wende(); return taste;
  }

  // paddeln: Eingabe im Wasser, fahren: Eingabe im Stehen (beides Funktionen, gefragt wird nur die passende)
  step(dt, paddeln, fahren) {
    const w = this.wave, s = this.surfer, p = this.paddler; w.step(dt); w.muster = this.muster;
    if (this.modus === 'paddeln') {
      p.muster = [p.x + this.muster[0], p.z + this.muster[1]]; const c = paddeln(); p.step(dt, c); this.muster = [p.muster[0] - p.x, p.muster[1] - p.z];
      if (p.versatz) { this.sprung += p.versatz; p.versatz = 0; }
      if (p.fertig) { this.herum = this.waehleSeite(c); s.startFrom(p); this.modus = 'ride'; this.popT = 0.45 * Math.sqrt(p.traege); this.wellen++; }
      return;
    }
    this.muster[0] += WAVE.c * dt; this.popT = Math.max(0, this.popT - dt);
    if (this.popT && this.herum) s.herum(dt);
    s.step(dt, this.popT ? { steer: 0, back: false, crouch: true } : fahren());
    if (s.status !== 'ride') this.insWasser(s.reason, !s.sanft);
    // Wer hinter dem Riff geradeaus zum Strand fährt, kommt nie bis zur Grenze. Die Schulter trägt ihn dort endlos, nach 6 s ist die Welle für ihn trotzdem vorbei
    else { this.auslauf = s.z < w.ende - 5 ? (this.auslauf ?? 0) + dt : 0; if ((s.z < w.ende - 17 || this.auslauf > 6 * w.Z) && !s.air && !s.tief) this.insWasser(w.rinne ? 'In der Rinne angekommen' : 'Im Kanal angekommen', false); }
  }
  insWasser(grund, sturz) { this.auslauf = 0; this.paddler.vonSurfer(this.surfer, sturz); this.modus = 'paddeln'; this.meldung = { grund, sturz, t: this.wave.time }; }
}
