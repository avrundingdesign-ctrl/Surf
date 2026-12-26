// Nimmt eine Welle auf und spielt sie wieder ab: 60-mal je Sekunde alles, was das Bild von der Fahrt wissen muss.
// Gespeichert wird der Zustand und kein Film, darum lässt sich die Welle von überall und in Zeitlupe ansehen.
// Ohne Bild, damit die Tests prüfen können, dass die Wiederholung genau dieselbe Fahrt zeigt.
import { Surfer } from './surfer.js';

const ZAHL = ['u', 'z', 'w', 'lean', 'steer', 'weight', 'stall', 'idle', 'crouch', 'leg', 'legV', 'load', 'side', 'slip', 'dir', 'skid', 'climb', 'hf', 'airTime', 'tube', 'roof', 'spin', 'yawV', 'time', 'pumpAge', 'impact', 'tief'],
  JA = ['air', 'popped', 'inTube'], VEKTOR = ['p', 'v', 'h', 'nb', 'right'], WELLE = ['time', 'prog', 'zBreak'], TASTE = ['back', 'crouch'];
export const BREIT = ZAHL.length + JA.length + VEKTOR.length * 3 + WELLE.length + 2 + 1 + TASTE.length, VON_JA = ZAHL.length, VON_V = VON_JA + JA.length, VON_W = VON_V + VEKTOR.length * 3, VON_M = VON_W + WELLE.length, VON_T = VON_M + 2;
// Spalten, zwischen denen nicht überblendet wird: Schalter, Fahrtrichtung und Tasten
export const HART = new Set([ZAHL.indexOf('dir'), ...JA.map((_, i) => VON_JA + i), VON_T, ...TASTE.map((_, i) => VON_T + 1 + i)]);
// Gehört zur Form der Welle und nicht zur einzelnen Fahrt: bleibt, wie es gerade ist
const FORM = new Set(['P', 'typen', 'wind', 'muster', ...WELLE]);
const lage = (wave) => ({ ...Object.fromEntries(Object.entries(wave).filter(([k]) => !FORM.has(k))), seite: wave.seite });      // Linke oder Rechte steckt im Wind, also von Hand dazu

export const TAKT = 1 / 60, LAENGSTENS = 180;                                // s
export class Aufnahme {
  constructor(wave, surfer) { this.wave = wave; this.welle = lage(wave); this.brett = surfer.board; this.stufe = surfer.stufe; this.bilder = []; this.ereignisse = []; this.letztes = surfer.event; }
  get dauer() { return Math.max(0, this.bilder.length - 1) * TAKT; }

  nimm(s, eingabe = {}) {
    if (this.bilder.length > LAENGSTENS / TAKT) return; const b = new Float64Array(BREIT), W = this.wave;
    ZAHL.forEach((k, i) => { b[i] = s[k] ?? 0; }); JA.forEach((k, i) => { b[VON_JA + i] = s[k] ? 1 : 0; }); VEKTOR.forEach((k, i) => b.set(s[k], VON_V + i * 3)); WELLE.forEach((k, i) => { b[VON_W + i] = W[k]; });
    b[VON_M] = W.muster[0]; b[VON_M + 1] = W.muster[1]; b[VON_T] = eingabe.steer ?? 0; TASTE.forEach((k, i) => { b[VON_T + 1 + i] = eingabe[k] ? 1 : 0; });
    if (s.event !== this.letztes) { this.letztes = s.event; if (s.event) this.ereignisse.push({ ...s.event, bei: this.bilder.length * TAKT }); }
    this.bilder.push(b);
  }

  // Stellt Welle und Fahrer auf die Zeit t (Sekunden seit dem Aufstehen). Dazwischen wird überblendet
  stelle(t, geist) {
    const g = Math.min(Math.max(t / TAKT, 0), this.bilder.length - 1), i = Math.min(Math.floor(g + 1e-6), this.bilder.length - 1), k = Math.max(0, g - i), a = this.bilder[i], b = this.bilder[Math.min(i + 1, this.bilder.length - 1)], W = this.wave, x = (o) => (k && Number.isFinite(b[o]) && Number.isFinite(a[o]) ? a[o] + (b[o] - a[o]) * k : a[o]);
    ZAHL.forEach((n, o) => { geist[n] = x(o); }); geist.dir = a[ZAHL.indexOf('dir')]; JA.forEach((n, o) => { geist[n] = a[VON_JA + o] > 0; }); VEKTOR.forEach((n, o) => { const v = VON_V + o * 3; geist[n] = [x(v), x(v + 1), x(v + 2)]; }); WELLE.forEach((n, o) => { W[n] = x(VON_W + o); });
    W.muster = [x(VON_M), x(VON_M + 1)]; geist.f = W.frame(geist.u, geist.z); geist.status = 'ride'; W.wind.step(0, W.time);
    return { muster: W.muster, eingabe: { steer: a[VON_T], back: a[VON_T + 1] > 0, crouch: a[VON_T + 2] > 0 } };
  }
}

// Spielt eine Aufnahme ab. Solange das läuft, steht das echte Spiel still, danach geht es an derselben Stelle weiter
export class Abspieler {
  constructor(wave) { this.wave = wave; this.auf = null; this.geist = new Surfer(wave); }
  start(auf) {
    const W = this.wave; this.echt ??= { ...lage(W), ...Object.fromEntries(WELLE.map((k) => [k, W[k]])), muster: W.muster, weg: [...W.wind.weg] };
    this.auf = auf; this.geist.setBoard(auf.brett); Object.assign(W, { bahnen: null, zu: false, closeout: null, seite: 1, tausch: null }, auf.welle.plan ? W.ausPlan(auf.welle) : auf.welle); this.t = 0;      // Fahrten von früher kennen noch keinen Closeout und nur Linke
  }
  // tempo: 1 = wie gefahren. Gibt zurück, was das Bild braucht
  step(dt, tempo = 1) { this.t = Math.min(Math.max(0, this.t + dt * tempo), this.auf.dauer); return this.auf.stelle(this.t, this.geist); }
  get amEnde() { return this.t >= this.auf.dauer; }
  stop() { if (!this.echt) return; const { weg, ...welle } = this.echt, W = this.wave; Object.assign(W, welle); W.wind.weg.splice(0, 2, ...weg); W.wind.step(0, W.time); this.echt = this.auf = null; }
}
