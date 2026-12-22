// Der echte Spot Saint-Leu: die Sektionen kommen nicht aus dem Zufall, sondern aus dem Swell, der über den
// vermessenen Meeresboden gerechnet wurde (public/saint-leu.json, gebaut mit colab/sektionen.py).
//
// Gemessen oder daraus gerechnet: wo und wann die Welle bricht, ihre Höhe und die Bodenneigung.
// Geschätzt: der Boden in den Lücken der Messung (Anteil steht je Sektion in "geschaetzt") und wie aus Höhe
// und Iribarren-Zahl die Form der Lippe wird (sektionstyp). Das Tempo des Bruchs am Kamm ist das gerechnete.
// Das Wellentempo wächst mit der Größe (wellentempo), liegt aber über dem echten: das Spiel ist auf 8 m/s bei
// 3 m Wandhöhe abgestimmt, gerechnet sind es über dem Riff je nach Swell etwa 4 bis 7 m/s.
import { Wave } from './wave.js';
import { TYPES, TYPE, WAVE, buildProfile, clamp, lerp, smooth } from './profile.js';

const VOR = 40, STEP = 0.5;                                  // so weit reicht die Welle hinter den Start, Schritt der Tabelle in wave.js
export const RICHTUNG = { 200: 'Süd', 215: 'Südwest', 235: 'West' };

// Form der Welle an einer Sektion: Grundform nach Art, Größe nach gerechneter Höhe.
// Kleine Wellen brechen auch hohl, aber in die Tube passt niemand hinein: dort gilt die steile Form.
export function sektionstyp(t) {
  const H = clamp(t.H * 1.15, 1.5, 4.6), art = t.art === 'hohl' && H < 2.3 ? 'steil' : t.art, B = TYPES[TYPE[art]], q = H / B.H, w = Math.sqrt(q);   // Wandhöhe vor der Lippe etwas über der mittleren Wellenhöhe
  const hohl = art === 'hohl' ? clamp(0.75 + (t.iribarren - 1) * 0.8, 0.75, 1.15) : B.hollow;
  return { ...B, H, jetV: B.jetV * w, hollow: hohl, bore: B.bore.map((b) => b * w), boreH: B.boreH * q };
}

export class SpotWave extends Wave {
  // swell: ein Eintrag aus saint-leu.json. profile muss mit typenFuer(swell) gebaut sein, siehe baueSpot
  constructor(profile, swell) { super(profile, { swell }); }

  reset({ swell = this.swell, seed = 1 } = {}) {
    this.swell = swell; this.netz = 2; this.ende = -swell.laenge;
    this.time = 0; this.prog = 0; this.S = []; this.K = []; this.A = []; this.B = []; this.M = []; this.at = 0; this.only = null; this.seed = seed;
    const n = swell.teile.length;
    // hinter dem Start ist die Welle schon gebrochen, hinter dem Ende liegt der Pass: tiefes Wasser, die Welle läuft als Schulter aus
    this.sec = [{ type: 0, z: 400, end: 0, k: 1 }, ...swell.teile.map((t, i) => ({ type: i, z: -t.von, end: i === n - 1 ? this.ende : -t.bis })), { type: n, z: this.ende, end: -1e6 }];
    this.extend(-200); const i0 = 300 / STEP, off = this.S[i0]; for (let i = 0; i < this.S.length; i++) this.S[i] -= off;
    this.zBreak = 0;
  }
  addSections() {}
  // An der Kante kleiner Wellen liegen die Stützstellen fast aufeinander. Ohne Untergrenze springt das Board dort über viele hinweg
  frame(u, z) { const f = super.frame(u, z); f.lu = Math.max(f.lu, 0.0015); return f; }

  kAt(z) {
    const k = this.swell.k, g = -z / this.netz; if (g < 0) return lerp(1, k[0], smooth(VOR / 2, 0, z));
    const i = Math.min(Math.floor(g), k.length - 2), innen = lerp(k[i], k[i + 1], clamp(g - i)); return lerp(innen, 1.9, smooth(0, -20, z - this.ende));
  }
  extend(zTo) {
    for (let i = this.S.length; 300 - i * STEP > zTo; i++) {
      const z = 300 - i * STEP; while (this.sec[this.at].end > z && this.at < this.sec.length - 1) this.at++;
      const c = this.sec[this.at], prev = this.sec[this.at - 1], next = this.sec[this.at + 1]; let a = c, b = c, m = 0;
      if (next && z - c.end < 6) { b = next; m = smooth(6, -6, z - c.end); } else if (prev && c.z - z < 6) { a = prev; m = smooth(-6, 6, c.z - z); }
      this.A.push(a.type); this.B.push(b.type); this.M.push(m); const k = this.kAt(z); this.K.push(k); this.S.push(i ? this.S[i - 1] - STEP * 0.5 * (k + this.K[i - 1]) : 0);
    }
  }
  // Stelle auf der Karte (Ost und Nord in Metern, UTM 40 Süd ab 320000/7655000)
  ort(z) { const o = this.swell.ort, g = clamp(-z / (5 * this.netz), 0, o.length - 1.001), i = Math.floor(g); return [lerp(o[i][0], o[i + 1][0], g - i), lerp(o[i][1], o[i + 1][1], g - i)]; }
}

// Alle Sektionstypen dieses Swells, dazu die auslaufende Schulter im Pass
export const typenFuer = (swell) => [...swell.teile.map(sektionstyp), { ...sektionstyp({ art: 'weich', H: swell.teile.at(-1).H * 0.8, iribarren: 0.5 }), k: 1.9 }];

// Kleine Wellen laufen langsamer: gleiches Verhältnis von Tempo zu Wandhöhe wie in der Übungswelle (Froude)
export function wellentempo(swell, typen = typenFuer(swell)) {
  const T = swell.teile, H = T.reduce((a, t, i) => a + typen[i].H * (t.bis - t.von), 0) / (T.at(-1).bis - T[0].von); return 8 * Math.sqrt(H / 3);
}
// Tabelle und Welle für einen Swell. Stellt dabei das Wellentempo des Spiels um
export function baueSpot(swell, opt = {}) { const typen = typenFuer(swell); WAVE.c = wellentempo(swell, typen); return new SpotWave(buildProfile({ ...opt, typen }), swell); }

// Den Swell aus der Liste, der den Wünschen am nächsten kommt
export function waehlen(daten, { hoehe = 1.8, periode = 16, richtung = 215, stand = 0.1 } = {}) {
  const fern = (s) => Math.abs(s.hoehe - hoehe) * 4 + Math.abs(s.periode - periode) * 0.5 + Math.abs(s.richtung - richtung) * 0.2 + Math.abs(s.stand - stand) * 3;
  return daten.swells.reduce((a, b) => (fern(b) < fern(a) - 1e-9 ? b : a));
}

// --- Laden und Menü (nur im Browser) ---
const WORT = { hoehe: { 1: 'klein', 1.8: 'mittel', 2.8: 'groß' }, stand: { '-0.3': 'Ebbe', 0.1: 'mittel', 0.5: 'Flut' } }, komma = (x) => x.toFixed(1).replace('.', ',');
const WAHL = [['hoehe', 'Swell', (v) => WORT.hoehe[v] ?? komma(v) + ' m'], ['richtung', 'Richtung', (v) => RICHTUNG[v] ?? v + '°'], ['periode', 'Periode', (v) => v + ' s'], ['stand', 'Wasserstand', (v) => WORT.stand[v] ?? komma(v) + ' m']];

export async function ladeSpot(opt) {
  const daten = await fetch('saint-leu.json').then((r) => r.json()), wunsch = {};
  for (const [k] of WAHL) if (opt.has(k) && Number.isFinite(+opt.get(k))) wunsch[k] = +opt.get(k);
  const swell = waehlen(daten, wunsch); return { daten, swell, wave: baueSpot(swell) };
}

// Zeigt im Menü die Swell-Wahl. Ein Klick lädt die Seite mit dem neuen Swell
export function spotMenue({ daten, swell }, vor) {
  const box = document.createElement('div'), zu = (k, v) => { const q = new URLSearchParams(location.search); for (const [n] of WAHL) q.set(n, n === k ? v : swell[n]); return '?' + q; };
  box.id = 'spot'; box.addEventListener('click', (e) => e.stopPropagation());
  box.innerHTML = `<p><b>Saint-Leu, La Réunion.</b> ${swell.laenge} m vom Riffknick bis in den Pass, Wellen bis ${komma(Math.max(...swell.teile.map((t) => t.H)))} m.</p>`
    + WAHL.map(([k, name, wort]) => `<div><span>${name}</span>${[...new Set(daten.swells.map((s) => s[k]))].sort((a, b) => a - b).map((v) => `<a href="${zu(k, v)}"${v === swell[k] ? ' class="an"' : ''}>${wort(v)}</a>`).join('')}</div>`).join('')
    + `<small>${daten.quelle}. Lücken im Riff geschätzt.</small>`;
  vor.before(box);
}
