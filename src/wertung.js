// Wertung wie im Wettkampf: Jede Welle bekommt 0 bis 10 Punkte, von einer Runde zählen die zwei besten (höchstens 20).
// Schaut nur zu und ändert nichts an der Fahrt. Ohne Bild, damit die Tests dieselbe Rechnung benutzen.
//
// Aus echten Regeln: die zwei besten Wellen, schwierige Manöver zählen mehr, Abwechslung auch, und wer dabei stürzt,
// bekommt das letzte Manöver nicht. Angepasst nach Augenmaß: alle Punktwerte unten.
import { clamp, smooth } from './profile.js';
import { t, zahl } from './sprache.js'; export { zahl };

export const WERT = {
  tube: (e) => 1.0 + 1.15 * Math.min(e.dur, 6),
  air: (e) => 2.4 + 0.9 * Math.min(e.deg / 180, 3) + clamp((e.height ?? 0) / 1.5) + 0.6 * clamp(e.dur - 0.5),
  cutback: (e) => 1.9 + 0.7 * smooth(6.5, 10, e.w),
  slide: (e) => 1.1 + 0.9 * clamp((e.deg - 20) / 60),
  turn: (e) => 0.5 + 0.8 * smooth(8, 16, e.druck),
  closeout: (e) => 1.4 + 0.9 * smooth(8, 16, e.druck) + 0.8 * e.spaet,      // letzter Turn auf die fallende Lippe. spaet: 0 = lange vor dem Einschlag, 1 = mit ihm
  abfahrt: (e) => 1.0 + 1.8 * smooth(9, 20, e.wand) + 1.4 * e.tief,         // nur Nazaré: Dort zählen vor allem Größe und wie nah an der Lippe man hineinfährt. tief: 0 = früh losgelassen, 1 = im letzten Moment
};
export const REGEL = {
  rang: 0.7,             // das zweitbeste Manöver zählt so viel, das drittbeste davon wieder so viel, ...
  gleich: 0.7,           // und noch einmal so viel weniger, wenn es dasselbe schon gab
  kurz: 1.5,             // wer früher wieder im Wasser liegt, hatte keine Welle, s
  halt: 1.0,             // so lange muss man nach einem Manöver noch stehen, s
  unten: 2.5,            // nach der Abfahrt in Nazaré länger: Erst mit dem Bottom Turn hat man sie geschafft, s
  oben: 0.6, turnMin: 8, // ein Turn zählt ab dieser Höhe auf der Wand und diesem Druck, m/s²
};
const STUFE = [[8, 'überragend'], [6, 'sehr gut'], [4, 'gut'], [2, 'ordentlich'], [0, 'schwach']];
export const wort = (note) => t(STUFE.find(([ab]) => note >= ab)[1]);

// manoever: [{ art, wert }], zeit in s, tempo im Mittel in m/s
export function summe(manoever, zeit, tempo) {
  const da = {}; let summe = 1.2 * Math.min(1, zeit / 10) * smooth(5, 8.5, tempo);
  [...manoever].sort((a, b) => b.wert - a.wert).forEach((m, i) => { summe += m.wert * REGEL.rang ** i * REGEL.gleich ** (da[m.art] ?? 0); da[m.art] = (da[m.art] ?? 0) + 1; });
  return summe;
}
export const note = (...a) => Math.round(Math.min(10, 10.6 * (1 - Math.exp(-((summe(...a) / 7) ** 1.25)))) * 10) / 10;

// --- Punkte für die Online-Bestenliste ---
// Die Note endet bei 10, die Punkte nicht. Eine Liste je Welle, darum gibt es für schwerere Stufen einen Bonus (Augenmaß, mit dem Autopiloten abgestimmt).
// Der Server (TRIN-Repo, src/lib/surf-game-score.ts) rechnet genau dasselbe. Beide prüfen sich an derselben Datei surf-it-beispiele.json.
export const FASSUNG = '2', BONUS = { stufe: { leicht: 1, mittel: 1.15, schwer: 1.3 }, riesig: 1 };
const FELDER_JE = { tube: { dur: 2 }, air: { dur: 2, deg: 0, height: 2 }, cutback: { w: 2 }, slide: { deg: 0 }, turn: { druck: 2 }, closeout: { druck: 2, spaet: 2 }, abfahrt: { wand: 0, tief: 2 } }, rund = (x, n) => Math.round((x ?? 0) * 10 ** n) / 10 ** n + 0;
// Was von einer Welle übertragen wird. Gerundet, damit beide Seiten mit denselben Zahlen rechnen
export function fahrt(w, { spot, stufe, riesig, brett }) {
  return { spot, stufe, riesig, brett, zeit: rund(w.zeit, 2), tempo: rund(w.tempo, 2), manoever: w.manoever.map((m) => ({ art: m.art, t: rund(m.t, 2), ...Object.fromEntries(Object.entries(FELDER_JE[m.art]).map(([k, n]) => [k, rund(m[k], n)])) })), version: FASSUNG };
}
const roh = (f) => summe(f.manoever.map((m) => ({ art: m.art, wert: WERT[m.art](m) })), f.zeit, f.tempo);
export const punkteVon = (f) => Math.round(100 * roh(f) * BONUS.stufe[f.stufe] * (f.riesig ? BONUS.riesig : 1));
export const noteVon = (f) => note(f.manoever.map((m) => ({ art: m.art, wert: WERT[m.art](m) })), f.zeit, f.tempo);

export class Wertung {
  constructor() { this.neu(); }
  // neue Runde: andere Stufe oder zurück im Menü
  neu() { this.wellen = []; this.lauf = null; }

  beginn(s) { this.lauf = { manoever: [], ereignis: s.event, weg: 0, tempo: 0, n: 0, oben: null }; }
  // nach jedem Schritt der Fahrt. Gibt das Manöver zurück, wenn gerade eins fertig geworden ist
  step(s) {
    const L = this.lauf, mz = s.wave?.mz ?? 1; if (!L || s.tief) return null;      // tief: schon durch die Welle getaucht, dafür gibt es nichts
    let neu = null; L.tempo += s.w / mz; L.n++;      // mz: Tempo und Druck im Maß der Übungswelle, in Nazaré ist alles schneller
    const dazu = (art, e) => { neu = { ...e, art, t: s.time, wert: WERT[art](e) }; L.manoever.push(neu); };
    if (s.event && s.event !== L.ereignis) {
      L.ereignis = s.event; const v = L.manoever.at(-1); if (s.event.type === 'closeout' && v?.art === 'turn' && s.time - v.t < 0.5) L.manoever.pop();      // derselbe Turn, nur eben auf dem Closeout
      dazu(s.event.type, { ...s.event, w: s.w / mz });
    }
    // Turn oben an der Wand: hoch, mit Druck herum, wieder runter
    if (s.air || s.dir < 0 || s.nachT > 0) L.oben = null;          // der letzte Turn auf dem Closeout zählt schon als solcher
    else if (s.hf > REGEL.oben) L.oben = Math.max(L.oben ?? 0, Math.abs(s.side));
    else if (L.oben !== null) { if (L.oben >= REGEL.turnMin && s.climb < -0.5) dazu('turn', { druck: L.oben }); L.oben = null; }
    return neu;
  }
  // sturz: Was in der letzten Sekunde kam, ist nicht gestanden und zählt nicht
  ende(s, { grund = '', sturz = false } = {}) {
    const L = this.lauf; this.lauf = null; if (!L || s.time < REGEL.kurz) return null;
    const m = sturz ? L.manoever.filter((e) => e.t <= s.time - (e.art === 'abfahrt' ? REGEL.unten : REGEL.halt)) : L.manoever, w = { nr: this.wellen.length + 1, note: note(m, s.time, L.tempo / Math.max(1, L.n)), zeit: s.time, tempo: L.tempo / Math.max(1, L.n), grund, sturz, manoever: m, tube: Math.max(0, ...m.filter((e) => e.art === 'tube').map((e) => e.dur)) };
    this.wellen.push(w); return w;
  }
  get beste() { return [...this.wellen].sort((a, b) => b.note - a.note).slice(0, 2); }
  get zwei() { return Math.round(this.beste.reduce((a, w) => a + w.note, 0) * 10) / 10; }
}

// „Tube 6,0 s, 2 Cutbacks, 5 Turns, 49 Sekunden"
const NAMEN = { cutback: ['Cutback', 'Cutbacks'], air: ['Air', 'Airs'], slide: ['Tailslide', 'Tailslides'], turn: ['Turn', 'Turns'], closeout: ['Closeout-Turn', 'Closeout-Turn'] };
export function liste(w) {
  const o = w.tube ? [t('Tube {0} s', zahl(w.tube))] : [], ab = w.manoever.find((m) => m.art === 'abfahrt'); if (ab) o.unshift(t('Abfahrt {0} m', Math.round(ab.hoch ?? ab.wand)));
  for (const [art, [eins, viele]] of Object.entries(NAMEN)) { const n = w.manoever.filter((m) => m.art === art).length; if (n) o.push(`${n} ${t(n === 1 ? eins : viele)}`); }
  return [...o, t('{0} Sekunden', Math.round(w.zeit))].join(', ');
}

// Rekorde je Spot und Stufe. lager: etwas mit getItem und setItem, im Browser localStorage
const FELDER = ['welle', 'zwei', 'tube'], SCHLUESSEL = 'szurf.rekorde';
export class Rekorde {
  constructor(lager) { this.lager = lager; let d; try { d = JSON.parse(lager.getItem(SCHLUESSEL)); } catch { /* gesperrter Speicher oder kaputter Eintrag: von vorn */ } this.alle = d && typeof d === 'object' && !Array.isArray(d) ? d : {}; }
  lies(ort, stufe) { const r = this.alle[`${ort}|${stufe}`]; return r && FELDER.every((f) => Number.isFinite(r[f])) ? r : null; }
  // Gibt zurück, welche Werte einen alten Rekord geschlagen haben. Der allererste Eintrag ist noch keiner
  melde(ort, stufe, neu) {
    const alt = this.lies(ort, stufe), besser = alt ? FELDER.filter((f) => neu[f] > alt[f]) : [];
    if (!alt || besser.length) { this.alle[`${ort}|${stufe}`] = Object.fromEntries(FELDER.map((f) => [f, Math.max(neu[f], alt?.[f] ?? 0)])); try { this.lager.setItem(SCHLUESSEL, JSON.stringify(this.alle)); } catch { /* siehe oben */ } }
    return besser.filter((f) => alt[f] > 0);
  }
}
