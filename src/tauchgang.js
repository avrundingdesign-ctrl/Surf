// Der Duckdive als Bewegung: wie Brett und Körper durchs Wasser gehen, ohne Bild und testbar. Ob er gelingt, entscheidet allein paddler.js (tief und Zeit).
//
// Hier wird keine Kurve abgespielt. Jeder Schritt gibt nur ein Ziel vor, und alles hängt mit eigener Masse an Federn. Das Ziel darf springen, die Feder nicht:
// Darum geht es weich weiter, egal wann man loslässt. Gerechnet wird im festen Takt der Physik, also bei jeder Bildrate gleich.
//   1 Hände an die Kanten   2 Arme strecken, die Nase zuerst hinein, der Kopf folgt ihr   3 Fuß drückt das Heck nach, das freie Bein schwingt hoch
//   4 flach über dem Brett, die Welle geht drüber: Sie hebt und zieht zurück, erst die Nase, dann das Heck, und der Schaum wirbelt   5 Nase hoch, das Brett kommt an die Brust   6 es klatscht flach und schaukelt aus
// Reihenfolge, Griff, Heck, freies Bein und das Zurückziehen stehen in Anleitungen von Surfschulen (OMBE, Boardcave). Alle Sekunden, Winkel und Kräfte sind geschätzt und nach dem Bild gesetzt.
import { clamp, lerp, smooth } from './profile.js';

export const TAUCH = {
  tief: 0.85, rolle: 0.12,      // so tief liegt das Brett unten, m. Bei der Turtle Roll schwimmt es kopfüber fast oben, und er hängt darunter
  tiefst: 0.97,                 // tiefer kommt keine Spitze, sonst stieße sie ans Riff, m
  spanne: 0.42,                 // Bug und Heck: zwei Massen, so weit vor und hinter der Mitte, Anteil der Brettlänge
  druck: [0.30, 0.56],          // so lange drückt er die Nase hinunter, s
  heck: 0.15, hoch: 0.17,       // so viel später geht das Heck hinunter und wieder hinauf, s
  arm: [0.40, 0.80, 0.36, 0.31], vor: [0.22, 0.36, 0.11, 0.24],      // Auge über und vor der Mitte des Bretts, m: liegen, drücken, unten, auftauchen
  haelt: [-0.02, 0.07],         // weiter zurück zieht ihn die Welle nicht: Die Hände greifen um die Kanten, und dann sind die Arme lang. Auge vor der Mitte des Bretts, m, das zweite für die Turtle Roll
  grenze: [0.25, 0.77],         // näher kommt der Kopf dem Brett nicht, und länger ist kein Arm, m
  lenk: 0.61, kurve: 0.58, kante: 0.42,      // höchstens so weit dreht er je Tauchgang (35 Grad), so schnell am Anfang, rad/s, und so weit legt er das Brett dabei auf die Kante, rad
};
const HOLD = 6.5, feder = (o, k, ziel, w, z, dt, kraft = 0, max = 1e9) => { const V = k + 'V'; o[V] += (clamp(w * w * (ziel - o[k]) - 2 * z * w * o[V], -max, max) + kraft) * dt; o[k] += o[V] * dt; };
// bug, heck: wie tief sie sind, 0 = Oberfläche, 1 = unten, negativ = in der Luft. roll: nach rechts, um: Turtle Roll, gier: dreht sich unter ihm, laengs, quer: Versatz, m. leib…: der Körper, er kommt träge nach
const LAGE = ['bug', 'heck', 'roll', 'um', 'gier', 'laengs', 'quer', 'leibN', 'leibR', 'leibL', 'leibQ', 'blick', 'dreh', 'huefte', 'fuss', 'bein', 'griff', 'unten', 'kante', 'halt'], SEITEN = ['roll', 'gier', 'quer', 'leibR', 'leibQ', 'dreh', 'kante'];

export class Tauchgang {
  constructor() { this.saat = 0; this.s = 1; this.brett(1.83, 1); this.neu(); }
  // Mehr Volumen heißt mehr Auftrieb: Es geht langsamer hinunter
  brett(laenge, volumen) { this.lang = laenge; this.zaeh = Math.max(1, volumen) ** -0.3; }
  neu() {
    for (const k of LAGE) this[k] = this[k + 'V'] = 0; Object.assign(this, { arm: TAUCH.arm[0], armV: 0, vor: TAUCH.vor[0], vorV: 0, T: TAUCH.tief, TV: 0, art: null, t: 0, uhr: 9, seit: 9, tiefste: 0, gedreht: 0, lenk: 0, raus: true, wild: [0, 0], puls: 0, strom: [0, 0, 0], walze: 0, klatsch: 0, platsch: 0, ruht: true });
  }
  // Schon unter Wasser: nach dem Durchtauchen im Closeout
  drunter() { this.neu(); Object.assign(this, { bug: 1, heck: 1, unten: 1, griff: 1, arm: TAUCH.arm[2], vor: TAUCH.vor[2], tiefste: 1, ruht: false }); }
  wende() { for (const k of SEITEN) { this[k] *= -1; this[k + 'V'] *= -1; } this.s *= -1; this.gedreht *= -1; this.lenk *= -1; this.strom[2] *= -1; }
  get mitte() { return (this.bug + this.heck) / 2; }
  get nick() { return Math.asin(clamp((this.heck - this.bug) * TAUCH.tief / (2 * TAUCH.spanne * this.lang), -0.9, 0.9)); }      // Nase hoch ist positiv
  // Höhe der Mitte, wenn die Oberfläche bei y liegt
  // halt: Solange er unten bleibt, zählt kaum noch, wie hoch die Welle über ihm steht. Sonst höbe ihn eine große Walze bis an die Luft, sobald sie das Brett ein wenig anhebt
  hoehe(y) { const m = this.mitte; return m > 0 ? lerp(y, Math.min(y, -this.T), m) - 0.85 * this.halt * Math.max(0, y) * (1 - m) : y - m * TAUCH.tief; }
  // Eine Kabbelwelle rollt darüber
  stoss(k) { this.puls = Math.max(this.puls, k); }

  // Lenken unter Wasser: l = -1 links, 1 rechts. Das Brett legt sich auf die Kante und zieht eine Kurve, erst schnell, dann immer weniger. Zurück kommt, um wie viel er sich dreht
  lenken(dt, l) { this.lenk = l; const k = clamp(this.kante, -1, 1), w = k * TAUCH.kurve * (1 - clamp(this.gedreht * Math.sign(k) / TAUCH.lenk)) * dt; this.gedreht += w; return w; }

  // Glatte, zusammenhängende Unruhe zwischen etwa -1 und 1, für jeden Tauchgang anders
  welle(i, t, a, b) { const p = (n) => { const x = Math.sin((this.saat * 7 + i * 13 + n * 5 + 1) * 12.9898) * 43758.5453; return (x - Math.floor(x)) * 6.283; }; return 0.68 * Math.sin(t * a + p(0)) + 0.42 * Math.sin(t * b + p(1)); }

  // art: 'ab' hinunter und unten, 'hoch' auftauchen, 'wirbel' gestürzt, null = liegt oben. wasser(d): was das Wasser d Meter vor der Mitte tut (paddler.js): schaum 0 bis 1, schub zum Bug hin, quer, hub nach oben
  step(dt, art, { rolle = false, tief = 1, gross = 1, wasser = null } = {}) {
    if (!art && this.ruht) return; const A = TAUCH;
    if (art !== this.art) { if (art === 'ab') { this.uhr = 0; this.gedreht = this.tiefste = 0; if (this.ruht) this.saat++; } if (art === 'hoch' || !art) this.seit = 0; if (art) this.raus = false; this.art = art; }
    this.ruht = false; this.t += dt; this.uhr += dt; this.seit += dt; const u = this.uhr, ab = art === 'ab', hoch = art === 'hoch', p = ab ? 1 - smooth(...A.druck, u) : 0, { zaeh, t } = this; this.tiefste = Math.max(this.tiefste, this.bug); if (this.bug < -0.06) this.raus = true;

    // Das Wasser: am Bug zuerst, am Heck einen Moment später
    const l = A.spanne * this.lang * 1.8, W = [l, -l].map((d) => wasser?.(d) ?? { schaum: 0, schub: 0, quer: 0, hub: 0, walze: 0 }), drin = smooth(0.1, 0.6, this.mitte), g = gross * drin, hub = (i) => W[i].hub * (W[i].hub > 0 ? 1 : 0.35);      // hinauf reißt es ihn, hinunter kaum, dort hält der Auftrieb dagegen
    this.puls *= Math.exp(-dt / 0.4);
    W.forEach((w, i) => { const z = Math.max(w.schaum * gross, art === 'wirbel' ? 0.9 : 0, this.puls); this.wild[i] += (z - this.wild[i]) * (1 - Math.exp(-dt / (z > this.wild[i] ? 0.08 : 0.45))); }); const [wb, wh] = this.wild.map((x) => x * drin), wm = (wb + wh) / 2, ruhig = drin * (1 - 0.6 * clamp(wm)), S = this.s, H = HOLD * HOLD;
    // Unten hält er nur mit den Armen dagegen, darum ist dort alles weicher als beim Drücken
    const fest = ab ? 1 - smooth(0.42, 0.75, u) : hoch ? 0.45 : 0, traegt = (x) => !ab && art !== 'wirbel' && (this.raus || !art) && x > 0, weich = art ? lerp(HOLD, 12, fest) * zaeh : 9, daempf = art ? lerp(0.5, 0.95, fest) : 0.26, wie = (x) => (traegt(x) ? [15, 0.6] : [weich, daempf]);      // an der Oberfläche trägt das Wasser: Unter sie drückt es ihn kaum noch
    const spitze = (a, b) => { const x = a + (a - b) * 0.14 - A.tiefst / A.tief + 0.05; return x > 0 ? -700 * x : 0; };      // kurz vor der größten Tiefe geht es nicht weiter
    const bleibt = ab && !rolle ? 200 * smooth(0.8, 1.1, u) * Math.max(0, 0.62 - this.mitte) : 0;      // je höher es ihn reißt, desto fester drückt er dagegen: Der Kopf bleibt auch unter einer großen Walze unter Wasser
    const zBug = ab ? 1 + (rolle ? 0.2 : 0.24) * p : hoch ? (this.raus ? 0 : -0.32 * smooth(0.15, 0.7, this.tiefste)) : art ? 1 : 0, zHeck = ab ? (u < A.heck && !rolle ? -0.12 : 1) : hoch ? +(this.seit < A.hoch && this.tiefste > 0.5) * this.heck : art ? 1 : 0, kippt = 0.26 * Math.abs(Math.sin(this.roll)), vB = this.bugV, vH = this.heckV;      // auf der Kante liegt eine Seite tiefer, dafür bleibt die Mitte etwas höher
    feder(this, 'bug', zBug - kippt * drin, ...wie(this.bug), dt, H * (-0.27 * g * hub(0) + 0.20 * wb * this.welle(0, t, 5.1, 8.7) + 0.030 * ruhig * this.welle(4, t, 1.9, 3.1)) + spitze(this.bug, this.heck) + bleibt, 46);
    feder(this, 'heck', zHeck - kippt * drin, ...wie(this.heck), dt, H * (-0.24 * g * hub(1) + wh * (0.07 * this.welle(0, t - 0.25, 5.1, 8.7) + 0.15 * this.welle(10, t, 4.6, 7.7)) + 0.030 * ruhig * this.welle(4, t - 0.7, 1.9, 3.1)) + spitze(this.heck, this.bug) + bleibt, 46);
    if (!ab && vB > 0.4 && this.bug >= 0 && this.bug - vB * dt < 0) { this.klatsch = clamp(vB * A.tief / 1.6, 0, 1); this.platsch++; } feder(this, 'T', rolle && art !== 'wirbel' ? A.rolle : A.tief, 7, 1, dt);

    feder(this, 'kante', this.lenk, 7, 0.9, dt); feder(this, 'um', rolle && ab && u > 0.10 ? Math.PI : 0, 7.5, 0.85, dt);
    feder(this, 'roll', A.kante * this.kante, 7, 0.55, dt, 49 * S * (0.31 * wm * this.welle(1, t, 4.7, 7.9) + 0.045 * ruhig * this.welle(5, t, 1.5, 2.6)) + 49 * 0.16 * g * W[0].quer);
    feder(this, 'gier', 0, 5.5, 0.55, dt, 30 * S * (0.13 * wb * this.welle(2, t, 4.1, 6.7) + 0.022 * ruhig * this.welle(6, t, 1.2, 2.3)));
    feder(this, 'laengs', 0, 4.6, 0.65, dt, 21 * (0.24 * g * W[0].schub + 0.05 * wm * this.welle(3, t, 5.1, 8.3))); feder(this, 'quer', 0, 4.6, 0.65, dt, 21 * (0.18 * g * W[0].quer + S * (0.08 * wm * this.welle(7, t, 4.4, 7.1) + 0.02 * ruhig * this.welle(8, t, 1.1, 2.1))));

    // Der Körper hängt mit den Armen am Brett: Schießt es weg, bleibt er zurück, und die Arme strecken sich. Zieht die Welle, reißt sie an ihm mehr als am flachen Brett
    const ruck = ((this.bugV - vB) + (this.heckV - vH)) / 2 / dt * A.tief, i = ab ? null : hoch ? 3 : art ? 2 : 0, soll = (a) => (i === null ? (u < 0.05 ? a[0] : lerp(a[2], a[1], p)) : a[hoch && this.raus ? 0 : i]), [nah, weit] = A.grenze, armlang = Math.min(soll(A.arm), rolle ? 0.42 : 1);      // unter dem umgedrehten Brett hängt er mit gebeugten Armen
   
    feder(this, 'arm', armlang, ab ? 10 : 8.5, 0.8, dt, 0.30 * ruck + 700 * (Math.max(0, nah + 0.04 - this.arm) - Math.max(0, this.arm - weit + 0.03)), 32); feder(this, 'vor', soll(A.vor), 8, 0.9, dt, 0, 24);
    const folgt = lerp(5.5, 11, Math.max(p, hoch ? 0.6 : art ? 0 : 0.4)); feder(this, 'leibN', this.nick, folgt, 0.85, dt); feder(this, 'leibR', 0.75 * this.roll, 5.5, 0.8, dt); feder(this, 'leibL', 1.5 * this.laengs, 6.5, 0.8, dt, art ? 900 * Math.max(0, A.haelt[+rolle] - this.vor - this.leibL + this.laengs) : 0); feder(this, 'leibQ', this.quer, 5.5, 0.8, dt);
    // Der Kopf: Er folgt der Nase hinunter, schaut unten nach vorn und beim Auftauchen hinauf ins Licht
    const blick = ab ? (u < 0.04 ? 0 : lerp(-0.02, -0.40, p) * (rolle ? 0.5 : 1)) : hoch && this.mitte * this.T > this.arm - 0.06 ? 0.42 * smooth(0.3, 0.9, this.tiefste) : 0; feder(this, 'blick', blick, ab ? 9 : 7.5, 0.9, dt, 0, 40); feder(this, 'dreh', 0.20 * this.kante + 0.5 * this.gier, 6, 0.9, dt);
    feder(this, 'huefte', ab && u > 0.03 ? p : 0, 10, 0.85, dt); feder(this, 'fuss', ab && u > 0.07 && u < 0.72 ? 1 : 0, 12, 1, dt); feder(this, 'bein', ab ? (u > 0.09 ? lerp(0.45, 1.25, p) : 0.5) + 0.40 * wh * this.welle(9, t, 4.3, 7.1) + 0.08 * ruhig * this.welle(9, t, 1.4, 2.5) : hoch ? 0.25 : art ? 0.5 : 0, 9, 0.75, dt);
    feder(this, 'halt', ab ? smooth(0.5, 0.85, u) : 0, 12, 1, dt); feder(this, 'griff', art || this.seit < 0.16 ? 1 : 0, art ? 15 : 8, 1, dt); feder(this, 'unten', hoch ? smooth(0.05, 0.55, tief) : art ? 1 : 0, 13, 1, dt);

    // So zieht das Wasser am Kopf vorbei, für die Luftblasen: nach vorn, nach oben, nach rechts, m/s
    const m = (k) => (W[0][k] + W[1][k]) / 2; this.strom = [1.5 * g * m('schub') + 0.45 * wm * this.welle(3, t, 5.1, 8.3), 1.2 * g * m('hub') - 0.55 * wm * this.welle(0, t, 5.6, 9.1), 1.0 * g * m('quer') + S * (0.6 * wm * this.welle(7, t, 4.4, 7.1) + 0.05 * this.welle(8, t, 1.1, 2.1))];
    this.walze = clamp(Math.max(...W.map((w) => w.walze ?? 0)) * gross * smooth(0, 0.4, this.mitte), 0, 1.4);      // so nah ist die Schaumwalze über einem
    if (!art && this.seit > 0.5 && LAGE.every((k) => Math.abs(this[k]) < 4e-4 && Math.abs(this[k + 'V']) < 4e-3) && Math.abs(this.arm - A.arm[0]) + Math.abs(this.vor - A.vor[0]) < 6e-4) { const { saat, s, t, platsch } = this; this.neu(); Object.assign(this, { saat, s, t, platsch }); }      // ausgeschaukelt: Ab jetzt ist beim Paddeln alles genau wie ohne Tauchgang
  }
}
export const RUHIG = new Tauchgang();
