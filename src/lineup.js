// Das Line-up: welche Wellen kommen wann, und wo ist man am Riff?
//
// Alle Wellen eines Sets laufen über dasselbe Riff, sie sind also dieselbe Wave, nur zu verschiedenen Zeiten:
//   s = S(z) + peel * (t - t0) + off        off > 0: diese Welle bricht weiter draußen
// Gerechnet wird immer im Bezugssystem einer Welle, der Bezugswelle. Ist sie durch, übernimmt die nächste.
// e ist der Abstand zur Bruchlinie des Riffs: negativ draußen, positiv in der Bruchzone.
//
// Gerechnet: die Biegung der Riffkante aus dem Weg auf der Karte (swell.ort). Angepasst: Fahrplan der Sets und die
// Raffung, also dass am Riff jeder Meter mehrfach zählt, solange keine Welle nah ist. Für die Übungswelle ist die Biegung erfunden.
import { WAVE, rng } from './wave.js';
import { clamp, lerp, smooth } from './profile.js';

export const PLAN = {
  raffung: 7.5,          // so viel weiter kommt man am Riff, wenn keine Welle nah ist. Unter 180 m Riff weniger, dort dauert der Rückweg auch in echt nicht lange
  strom: 0.75,           // in der Bruchzone läuft die Strömung zum Kanal, dagegen kommt man langsamer an
  pause: 25,             // zwischen zwei Sets, s
  periode: 12,           // Übungswelle, s
  biegung: 60,           // Übungswelle, Grad auf ganzer Länge
};

export class Lineup {
  // vorlauf: so viele Sekunden steht der Fahrplan im Voraus fest. Mit Dünung länger, damit die Linien am Horizont schon die richtigen sind (duenung.js)
  constructor(wave) { this.wave = wave; this.vorlauf = 100; }

  get jeS() { return WAVE.c / WAVE.peel; }                                   // Meter zum Strand je Meter s

  // warte: Sekunden, bis die erste Welle am Anfang des Riffs bricht
  reset({ seed = 1, warte = 14 } = {}) {
    let a = (seed * 48271 + 11) % 2147483647; this.rand = () => (a = (a * 16807) % 2147483647) / 2147483647; this.rand();
    const w = this.wave, sw = w.swell; this.periode = sw?.periode ?? PLAN.periode * w.Z; this.laenge = -w.bankEnde; this.raffung = clamp((this.laenge / 60) ** 2, 2, PLAN.raffung) * (sw?.dehn ?? 1) * w.L;
    // Die große Welle bricht weiter draußen und kommt schneller, ohne mehr Raffung käme man kaum zurück. Und was wir an einer Welle strecken (verlege in spot.js), muss man nicht länger zurückpaddeln
    this.zufall = rng(seed * 31 + 7); this.rohr = rng(seed * 31 + 19);
    this.krumm = w.gipfel ? 0 : (sw ? biegung(sw.ort) * (sw.seite ?? 1) : PLAN.biegung * Math.PI / 180) / this.laenge;                                     // rad je Meter Riff
    this.nr = this.set = 0; this.wellen = []; this.naechste = w.time + warte; this.bezug = null; this.planen(); this.nimm(this.wellen[0]);
    // Zwei Wellen sind schon durch. Man sieht nur noch ihren Schaum vor sich ausrollen, für den Paddler gibt es sie nicht
    const z = rng(seed * 13 + 3); this.davor = [1, 2].map((i) => ({ t0: this.bezug.t0 - i * this.periode * (0.94 + 0.12 * z()), off: 0, nr: 0, von: 0, zu: false, offen: w.wechselt, ...(w.gipfel ? { bahn: w.neueBahn({ n: 900 + i, set: 0 }) } : {}) }));
  }

  // Was schon durch ist, muss am Paddler auch wirklich vorbei sein. Bei kurzer Periode stand der Kamm sonst genau über ihm, und man sah zu Beginn Wasser statt Himmel. Ab 45 m ist jeder Rücken flach (siehe wechsel), vorher deckt er das feine Wasser um das Brett zu
  raeume(x) { const fehlt = 45 * this.wave.L + x + Math.max(...this.davor.map((w) => this.hinter(w))); if (fehlt > 0) for (const w of this.davor) w.t0 -= fehlt / WAVE.c; }

  // Sets von 3 bis 5 Wellen. In jedem bricht eine weiter draußen. zu: Diese Welle endet im Closeout. Das steht fest, sobald sie im Plan ist, also bevor man sie sieht.
  // offen: Diese Welle hat keine Tube (Uluwatu). Eigener Zufall, damit der Fahrplan derselbe bleibt wie ohne Closeouts. bahn: Am Beachbreak ist jede Welle anders (gipfel.js), auch das steht hier schon fest
  planen() {
    const r = this.rand, t = this.wave.time;
    while (this.naechste < t + this.vorlauf || this.wellen.length < 3) {
      const n = 3 + Math.floor(r() * 3), breit = Math.floor(r() * n);
      for (let i = 0; i < n; i++) { const w = { t0: this.naechste, off: i === breit ? 5 + 4 * r() : 2 * r() - 1, nr: i + 1, von: n, zu: this.machtZu(this.zufall(), this.wave.closeout), offen: this.wave.wechselt && this.rohr() >= this.wave.tubeAnteil }; if (this.wave.gipfel) w.bahn = this.wave.neueBahn({ n: ++this.nr, set: this.set, breit: i === breit, zu: w.zu, nach: this.wellen.findLast((x) => !x.zwischen)?.bahn }); this.wellen.push(w); this.naechste += this.periode * (0.92 + 0.16 * r()); }
      this.set++; const letzte = this.naechste - this.periode; this.naechste += PLAN.pause * (0.8 + 0.4 * r());
      // Am Beachbreak ist das Meer auch in der Pause nie leer: Kleine Wellen laufen durch, die nur an ein paar anderen Gipfeln brechen. Man kann sie nicht nehmen, und sie halten einen nicht auf
      if (this.wave.gipfel) { const n = Math.round((this.naechste - letzte) / this.periode) - 1; for (let i = 1; i <= n; i++) this.wellen.push({ t0: lerp(letzte, this.naechste, (i + 0.3 * (this.zufall() - 0.5)) / (n + 1)), off: 0, nr: 0, von: 0, zu: false, zwischen: true, bahn: this.wave.neueBahn({ n: ++this.nr, set: this.set, zwischen: true }) }); }
    }
    while (this.wellen.length > 1 && this.wellen[0] !== this.bezug && this.wellen[0].t0 < t - 120) this.wellen.shift();
  }

  // q: eine Zufallszahl. false: läuft aus, true: macht am Ende zu, 2: schon mitten in der Welle (nur Spots mit closeout.frueh)
  machtZu(q, c) { return q < (c?.anteil ?? 0) && (!c.frueh || q >= c.anteil * c.frueh.teil || 2); }
  nimm(welle) { const w = this.wave; this.bezug = welle; welle.bahn ? w.nimmBahn(welle.bahn) : w.waehle(welle.zu); w.oeffne(welle.offen); w.prog = WAVE.peel * (w.time - welle.t0) + welle.off; w.zBreak = w.zAt(0); }

  // So weit liegt der Kamm einer Welle hinter dem der Bezugswelle, m (positiv: noch weiter draußen)
  hinter(welle) { return WAVE.c * (welle.t0 - this.bezug.t0); }
  prog(welle, bezug = this.bezug) { return this.wave.prog - WAVE.peel * (welle.t0 - bezug.t0) + welle.off - bezug.off; }
  // s dieser Welle an der Stelle z
  sVon(welle, z) { const w = this.wave; if (welle.bahn) return w.sBahn(welle.bahn, z, this.prog(welle)); return Math.min(w.sVon(z, welle.zu) - WAVE.peel * (welle.t0 - this.bezug.t0) + welle.off - this.bezug.off, z < w.ende - 15 ? -10 : 99); }

  // Ist die Bezugswelle durch und ihr Rücken unter dem Brett flach (y, m), übernimmt die nächste. Gibt zurück, um wie viel sich x dabei verschiebt
  wechsel(x, y = 0) {
    const L = this.wave.L; this.planen(); if (x > -25 * L || (x > -45 * L && y > 0.12)) return 0;
    const n = this.wellen[this.wellen.indexOf(this.bezug) + 1], d = this.hinter(n); this.nimm(n); return d;
  }

  // Hier wartet man am besten: von dort erreicht einen die Welle kurz vor dem Brechen. Kleine Wellen steilen später auf, dafür schneller
  eStart(T) { return -this.jeS * (T.start + 1.5) * this.wave.Z - 4 * Math.max(0, 8 - WAVE.c); }

  // Der Platz dazu, z am Riff entlang und Abstand e. Am Beachbreak wandert er mit: Er liegt am Gipfel der nächsten Welle, die man von (x, z) aus noch erreicht
  platz(T, x = 1e9, z = null) { const e = this.eStart(T); return this.wave.gipfel ? this.wave.platz(e, this.erreichbar(x, z).bahn) : { z: -3, e }; }
  erreichbar(x, z) {
    let letzte = this.bezug; for (const w of this.wellen) { const d = x + this.hinter(w); if (d < 12 || w.zwischen) continue; letzte = w; if (z === null || d > 5 * WAVE.c || Math.abs(z - this.wave.gipfelZ(w.bahn)) < 18) return w; } return letzte;
  }

  eAt(x, z) { return x + this.jeS * (this.wave.sRoh(z) - this.bezug.off); }
  xAt(e, z) { return e - this.jeS * (this.wave.sRoh(z) - this.bezug.off); }

  // 1 = keine Welle in der Nähe, 0 = gleich da
  ruhe(x) { const { L, Z } = this.wave; let r = 1; for (const w of this.wellen) { if (w.zwischen) continue; const d = x + this.hinter(w); r = Math.min(r, d > 0 ? smooth(24 * Z, 50 * Z, d) : smooth(-7 * L, -17 * L, d)); } return r; }

  // So viele Meter am Riff zählt ein gepaddelter Meter. Außen herum ist der Bogen länger, innen kürzer
  vorankommen(x, z, e) {
    if (this.wave.gipfel) z -= this.wave.gipfelZ(this.erreichbar(x, z).bahn);
    const L = this.wave.L, bogen = clamp(1 - this.krumm * clamp(e, -110, 70), 0.6, 1.6), F = lerp(2, this.raffung, smooth(4, 28, Math.abs(z))) * lerp(1, PLAN.strom, smooth(2 * L, 14 * L, e));
    return lerp(1, F / bogen, Math.max(this.ruhe(x), 0.6 * smooth(-22 * L, -30 * L, e)));       // draußen heben einen die Wellen nur an
  }

  // Die Welle, die als nächste bei x ankommt
  kommt(x) { for (const w of this.wellen) { const d = x + this.hinter(w); if (d > 0 && !w.zwischen) return { welle: w, dist: d }; } return null; }

  // Die anderen Wellen im Bild, für die Anzeige: Kamm im Bezugssystem und ihr prog
  // set: der Plan von damals, für die Wiederholung
  merke() { return { bezug: this.bezug, wellen: this.wellen.slice(), davor: this.davor }; }
  nachbarn(x, weit = 330, set = this) {
    const o = []; for (const w of [...set.davor, ...set.wellen]) { if (w === set.bezug) continue; const h = WAVE.c * (w.t0 - set.bezug.t0); if (h + x > weit || h + x < -140) continue; o.push({ x: -h, d: h + x, prog: this.prog(w, set.bezug), zu: w.zu, offen: w.offen, bahn: w.bahn }); }
    return o.sort((a, b) => Math.abs(a.x + x) - Math.abs(b.x + x));
  }
}

// Um so viel dreht die Riffkante vom ersten zum letzten Viertel des Wegs, rad
function biegung(ort) {
  const n = ort.length - 1, k = Math.max(1, Math.floor(n / 4)), r = (i, j) => Math.atan2(ort[j][0] - ort[i][0], ort[j][1] - ort[i][1]); let d = r(n - k, n) - r(0, k);
  while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d;
}
