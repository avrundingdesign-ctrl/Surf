// Echte Spots, Saint-Leu und Pipeline: die Sektionen kommen nicht aus dem Zufall, sondern aus dem Swell, der über den
// vermessenen Meeresboden gerechnet wurde (public/saint-leu.json und pipeline.json, gebaut mit colab/sektionen.py).
//
// Gemessen oder daraus gerechnet: wo und wann die Welle bricht, ihre Höhe und die Bodenneigung.
// Die Form von Lippe und Tube rechnete colab/riffwellen.py am echten Querschnitt des Riffs, siehe aber PASSUNG.
// Geschätzt: der Boden in den Lücken der Messung (Anteil steht je Sektion in "geschaetzt") und wie aus Höhe
// und Iribarren-Zahl die Form der Lippe wird (sektionstyp). Das Tempo des Bruchs am Kamm ist das gerechnete.
// Nias ist anders: Einen Tiefenplan der Bucht haben wir nicht. Gemessen ist nur, wo die Kante der Riffplatte liegt, Form, Höhe und Tempo der
// Welle sind geschätzt (public/nias.json, gebaut mit colab/nias.py). Es ist eine Rechte, gerechnet wie überall als Linke, seite: -1.
// Das Wellentempo wächst mit der Größe (wellentempo), liegt aber über dem echten: das Spiel ist auf 8 m/s bei
// 3 m Wandhöhe abgestimmt, gerechnet sind es über dem Riff je nach Swell etwa 4 bis 7 m/s.
import { Wave } from './wave.js';
import { leseLand } from './land.js';
import { alsText, brauche } from './laden.js';
import { t, zahl as komma } from './sprache.js';
import { TYPES, TYPE, WAVE, buildProfile, clamp, fallTime, leseFormen, lerp, massstab, smooth, tempoZu } from './profile.js';
import { grosserTyp, grossesTempo, vorbereiten } from './nazare.js';
import { GipfelWave, geradeaus } from './gipfel.js';

// So weit weicht das Spiel von den gerechneten Wellenformen ab, damit die Tube fahrbar ist. Von uns gesetzt, nicht gemessen:
// die Lippe fliegt 1,8-mal so weit, bleibt beim Einschlag um ein Viertel der Wandhöhe höher, die Tube bleibt 1,9-mal so lange
// offen. Dem Löser fehlt die Luft (ablandiger Wind hält die Lippe oben), und er rechnet eine einzelne Welle, die später
// aufsteilt als langer Swell. Darum gilt seine Form erst ab "ab" Metern vor dem Einschlag, weiter vorn die von Hand gebaute.
export const PASSUNG = { weit: 1.8, heb: 0.25, dehn: 1.9, ab: [-9, -4] }, KLEIN = { weit: 1.4, heb: 0.3, ab: [-3, -0.5] };      // KLEIN: Wellen unter 2,3 m
const VOR = 40, STEP = 0.5;                                  // so weit reicht die Welle hinter den Start, Schritt der Tabelle in wave.js

// datei: Anfang der Dateinamen in public/. vorgabe: Swell ohne Angabe in der Adresse. sonne: Höhe und Himmelsrichtung in Grad,
// ohne Angabe die aus sky.js. In Pipeline steht die Sonne im Winter nie im Norden, also Januarnachmittag aus Südwest
// closeout: { anteil, laenge, k } so viele Wellen machen am Ende auf so vielen Metern auf einmal zu (wave.js). Ohne Angabe keine, so ist es in Saint-Leu und Pipeline
export const SPOTS = {
  // Beachbreak. Der Sand liegt wie im September 2020 (Messflug 8. bis 23.9.2020), Sandbänke wandern. Licht wie Anfang Oktober um 17.30 Uhr.
  // bilder: Pflanzen und Häuser für kueste.js, blocks: Wohnblocks mit mehr als drei Stockwerken und flachem Dach. rinne: hinaus geht es durch die Rinne neben der Bank, einen Kanal gibt es nicht.
  // closeout: Anteile von uns gesetzt, siehe closeoutFuer. bank: weiter hinaus und länger als gemessen, siehe verlege. gipfel: jede Welle ist anders und bricht nach beiden Seiten (gipfel.js)
  hossegor: {
    name: 'Hossegor, Frankreich', datei: 'hossegor', bilder: 'hossegor', blocks: true, rinne: true, passung: PASSUNG, vorgabe: { hoehe: 2.4, periode: 14, richtung: 270, stand: 0.9 }, weg: 'an der Sandbank entlang', sonne: [22.4, 243], closeout: { zu: 0.7, rinne: 0.5, leicht: 0.6, teil: 0.36, frueh: 0.45 }, bank: { frei: 100, lang: 70, tempo: [4.5, 6.5], hoch: 1, gipfel: true },
    wort: { hoehe: { 1: 'klein', 1.6: 'mittel', 2.4: 'groß' }, richtung: { 270: 'West', 285: 'Westnordwest', 300: 'Nordwest' }, stand: { '-0.9': 'Ebbe', 0: 'mittel', 0.9: 'Flut' } },
    fuss: 'Gemessen: Meeresboden und Düne, September 2020. Sandbänke wandern, heute liegen sie anders. Gerechnet: Größe, Tempo und Art der Wellen. Angepasst: Die Bank liegt weiter draußen, jede Welle bricht etwas anders und nach beiden Seiten, daneben brechen weitere. Dazu die Form der Lippe und die Closeouts. Geschätzt: Tiefe und Sandrippeln beim Tauchen, Pflanzen, Fassaden, Farben.',
  },
  'saint-leu': {
    name: 'Saint-Leu, La Réunion', datei: 'saint-leu', passung: PASSUNG, vorgabe: { hoehe: 1.8, periode: 16, richtung: 215, stand: 0.1 }, weg: 'vom Riffknick bis in den Pass',
    wort: { hoehe: { 1: 'klein', 1.8: 'mittel', 2.8: 'groß' }, richtung: { 200: 'Süd', 215: 'Südwest', 235: 'West' }, stand: { '-0.3': 'Ebbe', 0.1: 'mittel', 0.5: 'Flut' } },
    fuss: 'Beim Tauchen: Tiefe aus der Welle gerechnet, Korallen nachgebaut. Lücken im Riff, Bäume, Haushöhen und Farben sind geschätzt.',
  },
  pipeline: {
    name: 'Pipeline, Oʻahu', datei: 'pipeline', passung: PASSUNG, vorgabe: { hoehe: 1.4, periode: 17, richtung: 300, stand: 0 }, weg: 'von der Riffspitze bis in den Kanal', sonne: [22.4, 232.4],
    wort: { hoehe: { 1: 'klein', 1.4: 'mittel', 1.8: 'groß' }, richtung: { 285: 'West', 300: 'Westnordwest', 310: 'Nordwest' }, stand: { '-0.3': 'Ebbe', 0: 'mittel', 0.3: 'Flut' } },
    fuss: 'Die Rechte, Backdoor, fehlt. Höhlen im Riff sieht der Laser nicht. Beim Tauchen: Tiefe gemessen, Platte und Korallen nachgebaut. Bäume, Haushöhen und Farben sind geschätzt.',
  },
  // Die erste Rechte: In nias.json steht seite: -1, Weg und Laufrichtung liegen wie auf der Karte, gerechnet wird sie als Linke. Alles an der Welle ist geschätzt (colab/nias.py). Sonne: Mitte Juni gegen 16.55 Uhr
  nias: {
    name: 'Lagundri Bay, Nias', datei: 'nias', bilder: 'nias', passung: PASSUNG, vorgabe: { hoehe: 1.6, periode: 16, richtung: 210, stand: -0.2 }, weg: 'vom Riffeck bis in den Kanal der Bucht', sonne: [22.4, 295.2],
    wort: { hoehe: { 1: 'klein', 1.6: 'mittel', 2.4: 'groß' }, stand: { '-0.2': 'Ebbe', 0.3: 'Flut' } },
    fuss: 'Gemessen: Lage, Berge und die Kante der Riffplatte. Geschätzt: der Boden unter Wasser mit seinen Korallen und damit die ganze Welle, dazu Palmen, Fassaden und Farben. Einen Tiefenplan der Bucht haben wir nicht, die Welle ist auf gutes Fahren ausgelegt.',
  },
  // Drei Wellen an einem Riff, Größe und Wasserstand entscheiden, welche bricht (name je Swell in uluwatu.json, gebaut mit colab/uluwatu.py). Wo sie bricht, steht in Satellitenbildern, Ablauf und Tempo sind aus Videos abgelesen.
  // closeout: Anteil und Länge stehen je Swell in der Datei (zu, zuLaenge), ebenso, wie viele Wellen eine Tube haben (tube). Sonne: Ende Juni gegen 16.40 Uhr
  uluwatu: {
    name: 'Uluwatu, Bali', datei: 'uluwatu', bilder: 'uluwatu', wasser: 'flasche', passung: PASSUNG, vorgabe: { hoehe: 1.6, periode: 16, richtung: 200, stand: 0.7 }, weg: 'am Riff entlang', sonne: [19.3, 298.6], closeout: { leicht: 0.5 },
    wort: { hoehe: { 1: 'klein', 1.6: 'mittel', 2.4: 'groß' }, richtung: { 200: 'Südsüdwest', 225: 'Südwest' }, stand: { '-0.7': 'Ebbe', 0.7: 'Flut' } },
    fuss: 'Gemessen: wo die Welle bricht (Satellitenbilder), Lage und Höhe der Klippe. Aus Videos abgelesen: Ablauf, Größe und Tempo. Geschätzt: der Boden unter Wasser und damit die Form der Welle, wie oft sie eine Tube hat, dazu Fels, Pflanzen und Farben. Angepasst: Tempo und Closeouts, damit man sie fahren kann.',
  },
  // gross: eigene Küste, Jetski statt Paddeln, Tow-Brett (nazare.js, schlepp.js). Sonne: 15. Februar, gegen 16.30 Uhr
  nazare: {
    name: 'Nazaré, Portugal', datei: 'nazare', gross: true, vorgabe: { wand: 15 }, wort: {}, weg: 'von der Spitze der Sandbank in die Schulter', sonne: [16.4, 236],
    fuss: 'Boden gemessen, Swell und Bruchlinie gerechnet. Angepasst: Tempo der Welle, damit sie fahrbar ist. Geschätzt: Form der Lippe, Fels unter dem Raster von 11 m, Zuschauer.',
  },
};

// Form der Welle an einer Sektion: Grundform nach Art, Größe nach gerechneter Höhe.
// Kleine Wellen brechen auch hohl, aber in die Tube passt niemand hinein: dort gilt die steile Form.
// plus: Riesenswell, so viele Meter kommen auf die gerechnete Höhe obendrauf (RIESIG in profile.js). Wo und wie schnell sie bricht, bleibt gleich
export function sektionstyp(t, plus = 0) {
  if (t.gross) return grosserTyp(t);                          // Nazaré
  const H = clamp(t.H * 1.15, 1.5, 4.6) + plus, art = t.art === 'hohl' && H < 2.3 ? 'steil' : t.art, B = TYPES[TYPE[art]], q = H / B.H, w = Math.sqrt(q);   // Wandhöhe vor der Lippe etwas über der mittleren Wellenhöhe
  const hohl = art === 'hohl' ? clamp(0.75 + (t.iribarren - 1) * 0.8, 0.75, 1.15) : B.hollow;
  return { ...B, H, jetV: B.jetV * w, hollow: hohl, bore: B.bore.map((b) => b * w), boreH: B.boreH * q, ...(plus ? { mal: q } : {}) };
}

// Wert einer Liste entlang der Welle, ein Eintrag je fünf Stützstellen. Ohne Liste: weit weg
const entlang = (l, z, netz) => { if (!l) return 999; const g = clamp(-z / (5 * netz), 0, l.length - 1.001), i = Math.floor(g); return lerp(l[i], l[i + 1], g - i); };

const TAFELN = new WeakMap();                                // fertige Tabellen je Welle, siehe nimm

export class SpotWave extends Wave {
  // swell: ein Eintrag aus saint-leu.json. profile muss mit typenFuer(swell) gebaut sein, siehe baueSpot
  // eigen: der Closeout dieses Spots. Was die Stufe für die Übungswelle vorsieht, gilt hier nicht
  constructor(profile, swell, eigen = null) { super(profile, { swell, eigen }); if (swell.teile[0].gross) { this.wind.grund = 0.55; this.wind.setze(); } }      // Kabbel auf der großen Wand [geschätzt]

  reset({ swell = this.swell, seed = 1, eigen = this.eigen ?? null } = {}) {
    this.bahnen = null; this.zu = false; this.eigen = eigen;
    if (swell.teile[0].gross) this.seite = swell.seite ?? 1;   // Nazaré: +1 die Linke, -1 die Rechte. Gerechnet wird beides als Linke, Welt-z = seite · z. Steht dadurch auch in jeder Aufnahme
    this.swell = swell; this.netz = 2 * (swell.dehn ?? 1); this.ende = -swell.laenge; this.anfang = swell.teile[0].gross ? 22 * this.mz : Infinity;
    this.time = 0; this.prog = 0; this.S = []; this.K = []; this.A = []; this.B = []; this.M = []; this.at = 0; this.only = null; this.seed = seed;
    const n = swell.teile.length;
    // hinter dem Start ist die Welle schon gebrochen, hinter dem Ende liegt der Pass: tiefes Wasser, die Welle läuft als Schulter aus
    this.sec = [{ type: 0, z: 400, end: 0, k: 1 }, ...swell.teile.map((t, i) => ({ type: i, z: -t.von, end: i === n - 1 ? this.ende : -t.bis })), { type: n, z: this.ende, end: -1e6 }];
    this.extend(-200); const i0 = 300 / STEP, off = this.S[i0]; for (let i = 0; i < this.S.length; i++) this.S[i] -= off;
    this.zBreak = 0; this.baueCloseout(eigen);
  }
  addSections() {}
  // Nazaré: dieselbe Größe als Linke oder als Rechte. Form, Tempo und Sektionen wechseln auf einmal, Zeit und Wind laufen weiter. Das Bild zieht main.js nach.
  // Die Tabellen bleiben liegen, neu gerechnet wird nur, wenn der Wind sich geändert hat (rund 0,1 s auf dem M4)
  nimm(swell) {
    const w = this.wind, wert = `${w.ablandig.toFixed(2)} ${w.auflandig.toFixed(2)}`, alle = TAFELN.get(this) ?? TAFELN.set(this, new Map([[this.swell, { wert: '0.00 0.00', c: WAVE.c, P: this.P }]])).get(this); let g = alle.get(swell);
    if (g?.wert !== wert) { const typen = typenFuer(swell, null, null, w); WAVE.c = wellentempo(swell, typen); alle.set(swell, g = { wert, c: WAVE.c, P: buildProfile({ typen, ...masse(swell) }) }); }
    WAVE.c = g.c; this.form(g.P); if (this.swell === swell) return; const { time } = this; this.reset({ swell }); this.time = time;
  }
  // So weit ist es von der Bruchlinie bis zu den Felsen, m. Steht nur bei den Rechten von Nazaré in der Datei
  fels(z) { return entlang(this.swell.fels, z, this.netz); }
  // An der Kante kleiner Wellen liegen die Stützstellen fast aufeinander. Ohne Untergrenze springt das Board dort über viele hinweg
  frame(u, z) { const f = super.frame(u, z); f.lu = Math.max(f.lu, 0.0015); return f; }

  kAt(z) {
    const k = this.swell.k, g = -z / this.netz, m = this.mz; if (g < 0) return lerp(1 / m, k[0], smooth(VOR / 2 * m, 0, z));
    const i = Math.min(Math.floor(g), k.length - 2), innen = lerp(k[i], k[i + 1], clamp(g - i)); return lerp(innen, 1.9 / m, smooth(0, -20 * m, z - this.ende));
  }
  weiter(zTo) {
    const r = 6 * this.mz;
    for (let i = this.S.length; 300 - i * STEP > zTo; i++) {
      const z = 300 - i * STEP; while (this.sec[this.at].end > z && this.at < this.sec.length - 1) this.at++;
      const c = this.sec[this.at], prev = this.sec[this.at - 1], next = this.sec[this.at + 1]; let a = c, b = c, m = 0;
      if (next && z - c.end < r) { b = next; m = smooth(r, -r, z - c.end); } else if (prev && c.z - z < r) { a = prev; m = smooth(-r, r, c.z - z); }
      this.A.push(a.type); this.B.push(b.type); this.M.push(m); const k = this.kAt(z); this.K.push(k); this.S.push(i ? this.S[i - 1] - STEP * 0.5 * (k + this.K[i - 1]) : 0);
    }
  }
  // Stelle auf der Karte: Ost und Nord in Metern ab der Ecke des Spots (Saint-Leu UTM 40 Süd ab 320000/7655000, Pipeline UTM 4 Nord ab 596000/2394000)
  ort(z) { const o = this.swell.ort, g = clamp(-z / (5 * this.netz), 0, o.length - 1.001), i = Math.floor(g); return [lerp(o[i][0], o[i + 1][0], g - i), lerp(o[i][1], o[i + 1][1], g - i)]; }
  // So weit ist es von der Bruchlinie bis zum Sand, m. Gemessen, steht nur bei Spots mit nahem Strand in der Datei
  strand(z) { return entlang(this.swell.strand, z, this.netz); }
  // Laufrichtung der Welle dort, Grad ab Nord, über 60 m gemittelt
  lauf(z) { const l = this.swell.lauf; let s = 0; for (let k = -30; k <= 30; k += 5) { const g = clamp(-(z + k) / (5 * this.netz), 0, l.length - 1.001), i = Math.floor(g); s += lerp(l[i], l[i + 1], g - i); } return s / 13; }
}

// Die am echten Querschnitt gerechnete Form, die zur Sektion passt: möglichst nah am Ort und ähnlich groß.
// Weiche Sektionen behalten die von Hand gebaute Form, dort wirft die Welle keine Lippe
// Hossegor, wo jede Welle ihre eigene Bahn hat: Die am kleinen Swell gerechneten Formen schließen kurz nach dem Einschlag, da kommt kaum jemand hinein. Hohle Stücke nehmen dort die
// Form vom großen Swell, auf ihre Höhe gebracht [angepasst]
function mitForm(T, t, swell, formen, passung, wind) {
  if (!formen?.length || t.art === 'weich' || T.wand) return T; if (swell.gipfel) formen = formen.filter((f) => (t.art === 'hohl' ? !f.name.endsWith('klein') : f.name !== 'anfang_klein'));
  const wo = swell.gemessen ?? swell.ort, o = wo[Math.min(Math.round((t.von + t.bis) / 20 / (swell.dehn ?? 1)), wo.length - 1)], fern = (f) => Math.hypot(f.ort[0] - o[0], f.ort[1] - o[1]) / 100 + 2 * Math.abs(Math.log(T.H / f.H)), f = formen.reduce((a, b) => (fern(b) < fern(a) ? b : a));
  const q = T.H / f.H, mitWind = (p) => (wind ? wind.passen(p) : p), P = mitWind({ ...passung, ...(T.H < 2.3 ? KLEIN : {}) }), e = f.s.at(-1) * Math.sqrt(q) * P.dehn, n = { ...T, sim: f, ...P, hollow: 0, bore: [e - 1.8, e + 4.5] }; n.jetV = Math.max(0.5, (f.wurf * q * mitWind(passung).weit - 0.55 * (T.H / 3)) / fallTime(T)); return n;
}

// Beachbreak (Wunsch des Nutzers): Die Wellen sollen nicht ruhig enden, sondern oft im Closeout. Angepasst, nicht gerechnet: Kommt der Linken in der Rechnung am Ende
// der Bruch der nächsten Bank entgegen (schluss in hossegor.json), macht sie öfter zu, als wenn sie in die Rinne ausläuft. Über alle Swells gut jede zweite Welle, auf „leicht“ etwa jede dritte.
// Der Closeout nimmt das letzte Stück der Linken. Fast jeder zweite kommt früher, dann macht schon ab der Mitte alles auf einmal zu, auf „leicht“ seltener. anteil: feste Vorgabe aus der Adresse
export function closeoutFuer({ closeout: c }, swell, leicht = false, anteil = null) {
  if (c && swell.zuLaenge) return { anteil: anteil ?? swell.zu * (leicht ? c.leicht : 1), laenge: swell.zuLaenge, k: 0.08 };      // Uluwatu: steht je Swell in der Datei
  return c ? { anteil: anteil ?? (swell.schluss === 'rinne' ? c.rinne : c.zu) * (leicht ? c.leicht : 1), laenge: clamp(swell.laenge * c.teil, 12, 40), k: 0.08, frueh: { laenge: clamp(swell.laenge * 0.6, 30, 60), k: 0.05, teil: c.frueh * (leicht ? c.leicht : 1) } } : null;
}

// Uluwatu: Steile Stücke sind dort eine lange, offene Wand, deren Kante bröckelt. Die an Saint-Leu gerechnete Form würfe auch hier eine weite Lippe, dann sähe jede Welle nach Tube aus.
// Wurf und Steilheit sind nach einem Video von einem 3-m-Tag gesetzt [geschätzt]
const WAND = { jetV: 2.1, face: 0.86, bore: [-0.4, 6.2] };
const offeneWand = (T) => { const w = Math.sqrt(T.H / 3); return { ...T, wand: true, jetV: WAND.jetV * w, face: WAND.face, bore: WAND.bore.map((b) => b * w) }; };

// Alle Sektionstypen dieses Swells, dazu die auslaufende Schulter im Pass
// wind: ohne Angabe gilt die Form für schwachen ablandigen Wind
// closeout: macht der Spot manchmal zu, kommt hinten noch eine Sektion dazu, die auf einmal bricht
export const typenFuer = (swell, formen, passung = PASSUNG, wind = null, plus = 0, closeout = null) => {
  const nachTube = (i) => swell.tube !== undefined && swell.teile[i - 1]?.art === 'hohl' && swell.teile[i].art === 'steil', typ = (t, i) => { const G = sektionstyp(t, plus), T = swell.tube !== undefined && G.id === 'steil' && !nachTube(i) ? offeneWand(G) : G, F = mitForm(T, t, swell, formen, passung, wind); return wind && F === T ? wind.formen(T) : F; }, letzte = swell.teile.at(-1);
  const liste = [...swell.teile.map((t, i) => typ(t, i)), { ...sektionstyp({ art: 'weich', H: letzte.H * 0.8, iribarren: 0.5 }, plus), k: 1.9 }, ...(closeout || swell.gipfel ? [typ({ ...letzte, art: 'zu' })] : [])];
  if (swell.gipfel && !swell.teile.some((t) => sektionstyp(t).id === 'steil')) liste.push(typ({ ...letzte, art: 'steil' }));                  // jede Bahn braucht steile Wände (gipfel.js)
  // Uluwatu: Nicht jede Welle hat eine Tube (tube je Swell in der Datei). Jedes hohle Stück bekommt einen offenen Zwilling, gleich groß und gleich schnell. Welche Welle welchen nimmt, steht in lineup.js.
  // Das steile Stück dahinter ebenso: Bräche dort gleich die offene Wand, fiele die Tube beim Herausfahren über einem zusammen
  if (swell.tube !== undefined) swell.teile.forEach((t, i) => { if (t.art === 'hohl' || nachTube(i)) { liste[i] = { ...liste[i], offen: liste.length }; liste.push(typ({ ...t, art: 'steil', iribarren: 0.8 })); } });
  // Linke und Rechte in Nazaré tauschen ihre Tabelle während des Spiels, also brauchen beide gleich viele Zeilen
  for (let n = ((swell.linke ?? swell.rechte)?.teile.length ?? 0) + 1; liste.length < n;) liste.push(liste.at(-1)); return liste;
};

// Kleine Wellen laufen langsamer: gleiches Verhältnis von Tempo zu Wandhöhe wie in der Übungswelle (Froude)
export function wellentempo(swell, typen = typenFuer(swell)) {
  if (swell.teile[0].gross) return grossesTempo(swell, typen);
  const T = swell.teile, H = T.reduce((a, t, i) => a + typen[i].H * (t.bis - t.von), 0) / (T.at(-1).bis - T[0].von); return tempoZu(H);
}
// Längenmaßstab für buildProfile, gilt nach wellentempo
export const masse = (swell, plus) => { const gross = !!swell?.teile[0].gross; return { L: plus || gross ? massstab() : 1, gross: gross ? massstab() : 1 }; };
// Tabelle und Welle für einen Swell. Stellt dabei das Wellentempo des Spiels um
export function baueSpot(swell, opt = {}) { const typen = typenFuer(swell, opt.formen, opt.passung, null, opt.plus, opt.closeout); WAVE.c = wellentempo(swell, typen); return Object.assign(new (swell.gipfel ? GipfelWave : SpotWave)(buildProfile({ ...opt, typen, ...masse(swell, opt.plus) }), swell, opt.closeout), { rinne: !!opt.rinne, tubeAnteil: swell.tube ?? 1 }); }

// Die Bank liegt weiter draußen (Wunsch des Nutzers, 25.12.2026: „Closeouts geschehen meistens auf dem Meer“, man soll nicht am Ende jeder Welle auf dem Strand landen).
// Angepasst: Im September 2020 brachen die meisten Linken 10 bis 60 m vor dem Sand und waren 25 bis 50 m lang. Hier endet jede mindestens `frei` Meter davor, ist lang + die halbe
// gerechnete Länge lang und behält bis zum Ende mindestens den Anteil `hoch` ihrer größten Höhe, weil sie nicht mehr ins Flache läuft. `tempo`: So schnell läuft der Bruch im Mittel, in m/s,
// langsamer wäre es zäh, schneller käme man auf der längeren Strecke nicht mit. Form der Lippe, Richtung und Reihenfolge der Sektionen bleiben gerechnet
export function verlege(daten, { bank } = {}) {
  if (!bank) return daten;
  return { ...daten, swells: daten.swells.map((s) => {
    const laenge = 2 * Math.round((bank.lang + s.laenge / 2) / 2), dehn = laenge / s.laenge, dauer = laenge / clamp(s.laenge / s.dauer, ...bank.tempo), quer = dauer / s.dauer, [e, n] = s.ort.at(-1), sand = s.strand.at(-1), raus = Math.max(0, bank.frei - sand), H = bank.hoch * Math.max(...s.teile.map((t) => t.H));
    return { ...s, gipfel: bank.gipfel, frei: bank.frei, ...(bank.gipfel && { gerechnet: s.lauf, lauf: geradeaus(s.lauf) }), laenge, dehn, gemessen: s.ort, dauer, k: s.k.map((k) => (k * quer) / dehn), ort: s.ort.map(([x, y]) => [e + (x - e) * quer - raus, n + (y - n) * dehn]), strand: s.strand.map((d) => sand + (d - sand) * quer + raus), teile: s.teile.map((t) => ({ ...t, von: t.von * dehn, bis: t.bis * dehn, H: Math.max(t.H, H) })) };
  }) };
}

// Den Swell aus der Liste, der den Wünschen am nächsten kommt
export function waehlen(daten, { hoehe = 1.8, periode = 16, richtung = 215, stand = 0.1 } = {}) {
  const fern = (s) => Math.abs(s.hoehe - hoehe) * 4 + Math.abs(s.periode - periode) * 0.5 + Math.abs(s.richtung - richtung) * 0.2 + Math.abs(s.stand - stand) * 3;
  return daten.swells.reduce((a, b) => (fern(b) < fern(a) - 1e-9 ? b : a));
}

// --- Laden und Menü (nur im Browser) ---
const WAHL = [['hoehe', 'Swell', (v) => komma(v) + ' m'], ['richtung', 'Richtung', (v) => v + '°'], ['periode', 'Periode', (v) => v + ' s'], ['stand', 'Wasserstand', (v) => komma(v) + ' m']];

export async function ladeSpot(opt) {
  const ort = SPOTS[opt.get('spot')]; if (!ort) return null;
  const roh = brauche; if (ort.gross) return ladeGross(ort, opt);
  const [daten, land, formen] = await Promise.all([roh(ort.datei + '.json').then((b) => verlege(JSON.parse(alsText(b)), ort)), roh(ort.datei + '-land.bin').then(leseLand), roh(ort.datei + '-formen.bin').then(leseFormen)]), wunsch = { ...ort.vorgabe };
  for (const [k] of WAHL) if (opt.has(k) && Number.isFinite(+opt.get(k))) wunsch[k] = +opt.get(k);
  const swell = waehlen(daten, wunsch); return { ort, daten, land, swell, typen: (wind, plus) => typenFuer(swell, opt.get('form') === 'hand' ? null : formen, ort.passung, wind, plus, ort.closeout), wave: baueSpot(swell, { formen: opt.get('form') === 'hand' ? null : formen, passung: ort.passung, closeout: closeoutFuer(ort, swell), rinne: ort.rinne }) };
}

// Nazaré: keine Riffform, die Küste lädt main.js selbst (ladeKueste). ?wand=12|15|20 wählt die Welle
async function ladeGross(ort, opt) {
  const daten = vorbereiten(JSON.parse(alsText(await brauche(ort.datei + '.json')))), wunsch = opt.has('wand') && Number.isFinite(+opt.get('wand')) ? +opt.get('wand') : ort.vorgabe.wand, swell = daten.swells.reduce((a, b) => (Math.abs(b.wand - wunsch) < Math.abs(a.wand - wunsch) ? b : a));
  return { ort, daten, swell, gross: true, wave: baueSpot(swell) };
}

// Richtung zur Sonne im Bezugssystem der Welle (x zum Strand, gefahren wird nach -z), aus ihrem Stand am Himmel und der Laufrichtung der Welle
export function sonneZurWelle([hoehe, richtung], swell) {
  const R = Math.PI / 180, l = swell.lauf.reduce((a, b) => a + b, 0) / swell.lauf.length, w = (richtung - l) * R, h = Math.cos(hoehe * R); return [h * Math.cos(w), Math.sin(hoehe * R), h * Math.sin(w)];
}

// So hoch wird die Welle, für die Anzeige. plus: Riesenswell
export const spotHoehe = (swell, plus = 0) => komma(Math.max(...swell.teile.map((t) => t.H)) * (swell.gipfel ? 1.15 : 1) + plus);      // Beachbreak: die größte im Set, siehe gipfel.js
// Zeigt im Menü die Swell-Wahl. Ein Klick lädt die Seite mit dem neuen Swell. Gibt den Satz für unter die Überschrift zurück: wo der Spot liegt und was gerade läuft. id: seine Kennung, hier: sein Name, der steht schon darüber
export function spotMenue({ ort, daten, swell }, vor, id, hier) {
  const box = document.createElement('div'), adresse = () => { const q = new URLSearchParams(location.search); q.delete('fahrt'); q.set('spot', id); return q; }, zu = (k, v) => { const q = adresse(); for (const [n] of WAHL) q.set(n, n === k ? v : swell[n]); return '?' + q; };
  const wo = (satz) => `${t(ort.name).split(', ').filter((x) => x !== hier).join(', ')}. ${satz}`; box.id = 'spot';
  if (ort.gross) {                                                 // Nazaré: drei Wellen statt vier Reglern
    const zuWand = (v) => { const q = adresse(); q.set('wand', v); return '?' + q; };
    box.innerHTML = `<div><span>${t('Welle')}</span>${daten.swells.map((s) => `<a href="${zuWand(s.wand)}"${s === swell ? ' class="an"' : ''}>${Math.round(s.wand)} m</a>`).join('')}</div>`
      + `<small>${t(ort.fuss)} <a href="quellen.html" target="_blank" rel="noopener">${t('Quellen und Lizenzen')}</a></small>`;
    vor.before(box); return wo(t('{0} m {1}, die Wand ist bis {2} m hoch.', swell.laenge, t(ort.weg), `<span class="hoch">${spotHoehe(swell)}</span>`));
  }
  const hoch = `<span class="hoch">${spotHoehe(swell)}</span>`, was = swell.gipfel ? t('Jede Welle ist anders, meist {0} m {1}. Die größeren sind bis {2} m hoch.', 5 * Math.round(0.135 * swell.laenge), t(ort.weg), hoch) : swell.name ? t('{0}, {1} m, Wellen bis {2} m.', t(swell.name), swell.laenge, hoch) : t('{0} m {1}, Wellen bis {2} m.', swell.laenge, t(ort.weg), hoch);
  box.innerHTML = WAHL.filter(([k]) => daten.swells.some((s) => s[k] !== swell[k])).map(([k, name, wort]) => `<div><span>${t(name)}</span>${[...new Set(daten.swells.map((s) => s[k]))].sort((a, b) => a - b).map((v) => `<a href="${zu(k, v)}"${v === swell[k] ? ' class="an"' : ''}>${ort.wort[k]?.[v] ? t(ort.wort[k][v]) : wort(v)}</a>`).join('')}</div>`).join('')
    + `<small>${t(ort.fuss)} <a href="quellen.html" target="_blank" rel="noopener">${t('Quellen und Lizenzen')}</a></small>`;
  vor.before(box); return wo(was);
}
