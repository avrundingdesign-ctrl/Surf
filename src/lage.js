// Lage des Bretts auf der Welle: wie weit es auf der Kante liegt, wie tief es im Wasser steckt und wie weit die Nase hochkommt. Nur Aussehen, die Fahrphysik kennt sie nicht (rig.js).
//
// Gerechnet: Beim Hochfahren und Höhehalten drückt die Wand das Brett zur Seite. Damit der Fahrer nicht umfällt, muss die Last genau durch das Brett gehen. Es kippt also zur Wand hin,
// die Kante auf der Wandseite greift, und das Brett steht etwas waagrechter als das Wasser (Wort des Nutzers, 28.12.2026). Beide Kräfte kommen aus surfer.js (side und load).
// Geschätzt, nach dem Bild gesetzt: wie viel davon beim Brett ankommt und wie tief es sinkt. Die Grenze der Schräglage hängt an Breite und Dicke des Bretts (neigung in boards.js).
// Die Taste legt das Brett sofort auf die Kante, so schnell wie immer. Was die Kräfte dazu tun, Tiefe und Nase hängen an gedämpften Federn: Das Ziel darf springen, das Brett hat Masse.
import { clamp, lerp, smooth } from './profile.js';
import { neigung, volumen } from './boards.js';

export const LAGE = {
  taste: 0.35, kraft: 0.95,      // Anteil der Taste und der Kräfte an der Schräglage. Im ersten Moment wirkt die Taste voll, dann übernehmen die Kräfte
  weg: 12,                       // so schnell geht der Rest der Taste wieder weg, 1/s
  grenze: 1.25,                  // so viel mal die Neigung aus boards.js ist das Äußerste, beim Shortboard 47 Grad
  feder: 24,                     // 1/s
  boden: 0.008,                  // flach und in Fahrt liegt der Boden so tief im Wasser, m
  langsam: 0.02,                 // ohne Fahrt sinkt es um so viel mehr
  kante: [0.035, 0.09],          // so tief steckt die Kante ohne und mit vollem Druck, m
  druck: [10, 30],               // von dieser bis zu dieser Last, m/s²
  dreh: 0.2,                     // kommt die Nase hoch, dreht das Brett um einen Punkt so weit hinter der Mitte, m
  nase: 0.05,                    // so viel Luft bleibt unter der Nase, m
};
// Im Liegen trägt nur der Auftrieb: Das Shortboard mit seinen 30 Litern sinkt ein, bis das Wasser an den Kanten steht, Longboard und „Fish 3× dick“ schauen weiter heraus. So hoch liegt die Mitte des Bretts über dem Wasser, m. Geschätzt
export const liegend = (b) => 0.02 + 0.00065 * clamp(volumen(b) * 1000 - 30, 0, 70) - b.thick / 2;
export const ALT = 0.05;         // so hoch liegt das Brett in der Luft und am Seil über dem Punkt, an dem die Physik es hat. Daran hängt auch das Auge

// So hoch steht das Wasser d Meter vor dem Brett (negativ: dahinter) und q Meter rechts daneben über der Ebene, auf der es liegt
export const woelbung = (s, d, q = 0) => { const g = stelle(s, d, q).f; return (g.x - s.p[0]) * s.nb[0] + (g.y - s.p[1]) * s.nb[1] + (g.z - s.z) * s.nb[2]; };
// Dieselbe Stelle in der Wellentabelle
export function stelle(s, d, q = 0) {
  const w = s.wave, f = s.f, v = s.h.map((x, i) => x * d + s.right[i] * q), z = s.z + v[2], halt = (u) => clamp(u, 2, w.P.nu - 3), X = s.p[0] + v[0], Y = s.p[1] + v[1];
  let u = halt(s.u + (v[0] * f.up[0] + v[1] * f.up[1]) / Math.max(f.lu, 0.003)), g; for (let k = 0; k < 3; k++) { g = w.frame(u, z); if (k < 2) u = halt(u + (((X - g.x) * g.up[0] + (Y - g.y) * g.up[1]) / Math.max(g.lu, 0.003)) * 0.8); }
  return { u, z, f: { ...g, z } };
}

const nach = (o, k, ziel, w, dt) => { const x = o[k] - ziel, u = o[k + 'V'] + w * x, z = Math.exp(-w * dt); o[k] = ziel + (x + u * dt) * z; o[k + 'V'] = (o[k + 'V'] - w * u * dt) * z; };

const grundNick = (s) => 0.05 + 0.14 * s.weight + 0.11 * s.stall, taste = (s) => s.lean * lerp(0.42, 0.66, s.weight), last = (s) => LAGE.kraft * Math.atan2(s.side, Math.max(s.load, 6));

export class Lage {
  constructor() { this.neu(); }
  neu() { this.an = false; this.kipp = this.nick = 0; this.hoch = ALT; for (const k of ['last', 'rest', 'tief', 'heb', 'nass']) this[k] = this[k + 'V'] = 0; }
  klappen() { for (const k of ['kipp', 'last', 'lastV', 'rest', 'restV']) this[k] *= -1; }      // die Welle hat die Seite gewechselt

  // Schräglage auf dem Wasser, rad. Positiv: rechte Kante im Wasser
  schraeg(s) { const G = LAGE.grenze * neigung(s.board); return G * Math.tanh((taste(s) - this.rest + this.last) / G); }
  // Mitte des Bretts über dem Wasser, m. Flach liegt der Boden im Wasser. Auf der Kante trägt sie, und das Brett kommt in der Mitte wieder heraus
  hoehe(s, kipp) {
    const B = s.board, L = LAGE, flach = 0.36 * B.thick - L.boden - L.langsam * smooth(7, 3, s.w / s.wave.mz), kante = 0.5 * B.width * Math.sin(Math.abs(kipp)) - this.tief, d = flach - kante;
    return (flach + kante + Math.sqrt(d * d + 4e-4)) / 2 + L.dreh * Math.sin(grundNick(s) - 0.05);
  }
  // So tief soll die Kante stecken. Gemessen wird dort, wo sie greift: am hinteren Fuß, wo das Wasser neben dem Brett wirklich steht
  tiefe(s, kipp) { return lerp(...LAGE.kante, smooth(...LAGE.druck, Math.hypot(s.side, s.load))) - clamp(woelbung(s, -0.2, Math.sign(kipp) * 0.5 * s.board.width), -0.08, 0.08) * smooth(0.04, 0.2, Math.abs(kipp)); }
  // Krümmt sich die Wand vor dem Brett nach oben, geht die Nase mit, statt einzutauchen. So weit muss sie dafür zusätzlich hoch, rad
  ausweichen(s) {
    const g = grundNick(s), vorn = 0.52 * s.board.length, R = 0.95 * s.board.noseRocker, c = Math.cos(this.kipp), q = Math.sin(this.kipp) * (R + vorn * (g + this.heb));      // auf der Kante sitzt die Nase seitlich versetzt
    return clamp(((woelbung(s, vorn, q) + LAGE.nase - this.hoch) / c - R) / vorn - g, 0, 0.45);
  }

  // fest: am Seil in Nazaré bleibt alles, wie es dort abgenommen ist
  step(dt, s, { fest = false, frisch = false } = {}) {
    const neu = fest || frisch || !this.an, geh = (k, ziel, w = LAGE.feder) => { if (neu) { this[k] = ziel; this[k + 'V'] = 0; } else nach(this, k, ziel, w, dt); }; this.an = true;
    geh('nass', s.air || fest ? 0 : 1); geh('rest', (1 - LAGE.taste) * taste(s), LAGE.weg); if (!s.air) { geh('last', last(s)); geh('tief', this.tiefe(s, this.schraeg(s))); }
    const k = this.nass; this.kipp = lerp(taste(s), this.schraeg(s), k); this.hoch = lerp(ALT, this.hoehe(s, this.kipp), k);
    // Nach oben drückt das Wasser die Nase sofort, zurück fällt sie weich
    const heb = s.air ? 0.1 : fest ? 0 : this.ausweichen(s); geh('heb', heb); if (this.heb < heb && !s.air) { this.heb = heb; this.hebV = 0; }
    this.nick = grundNick(s) + this.heb; return this;
  }
}
