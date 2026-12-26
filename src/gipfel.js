// Beachbreak: jede Welle ist anders. Sie bricht zuerst an ihrem Gipfel und von dort nach beiden Seiten (A-Frame), und auf demselben Kamm brechen weitere Gipfel.
//
// Jede Welle im Plan hat eine eigene Bahn: s, Sektionstyp, Größe und Rinne auf dem ganzen Kamm. Sie steht fest, bevor man die Welle sieht.
//   s = S(z) + prog wie überall, am eigenen Gipfel ist S = 0. Von dort fällt S nach beiden Seiten
//   Q = Größe an dieser Stelle. Punkt der Oberfläche = Q · Tabelle(s / √Q), dasselbe Verhältnis wie bei Froude. So ist jede Höhe möglich, ohne dass die Tabelle wächst
//   W = Rinne: 1 = tiefes Wasser, dort steilt die Welle höchstens bis KANAL auf und bricht nie
// Gerechnet wird immer eine Linke, gefahren wird nach -z. seite = +1: z läuft wie auf der Karte. seite = -1: die Rechte, z ist gespiegelt. Karte y = seite · z.
// Beim Wechsel (wende) werden die Tabellen umgedreht, im Raum ändert sich nichts.
//
// Gerechnet: Größe, Tempo und Arten der Sektionen im Mittel (hossegor.json). Angepasst, von uns gesetzt: wie weit jede Welle davon abweicht, Lage der Gipfel, Höhe am Kamm,
// die Rechte und die Nachbargipfel. Ihr Abstand und dass sie nach beiden Seiten gleich oft vorkommen, ist aus den gerechneten Swells abgelesen
import { Wave, KANAL, rng } from './wave.js';
import { WAVE, clamp, lerp, smooth } from './profile.js';

export const UFER = 0.102, SCHRAEG = 10, FREI = 70;                          // UFER: So viel Meter Ost je Meter Nord läuft die Wasserlinie, über alle Swells gemessen. SCHRAEG: Grad, siehe geradeaus. FREI: So weit vor dem Sand hören die anderen Gipfel spätestens auf zu brechen, m
export const GIPFEL_Z = 600;                                              // Ausschnitt für den Shader: z lokal von +600 bis -600
const Z0 = 900, STEP = 0.5, N = 2 * Z0 / STEP + 1, RAND = 6, OFFEN = 60;   // Tabelle über den ganzen Kamm, symmetrisch, damit Umdrehen genau auf die Stützstellen trifft
const an = (z) => Math.round((Z0 - z) / STEP), halb = (x) => Math.round(x / STEP) * STEP, vier = (x) => Math.round(x * 1e4) / 1e4;
const RAD = Math.PI / 180;

// Gerechnet laufen manche Swells bis zu 33° schräg auf den Strand. Dann läge die eine Seite der Welle auf dem Sand. Bei uns sind es höchstens 10°
export const geradeaus = (lauf) => { const quer = 90 + Math.atan(UFER) / RAD, m = lauf.reduce((a, b) => a + b, 0) / lauf.length, um = clamp(m, quer - SCHRAEG, quer + SCHRAEG) - m; return lauf.map((l) => l + um); };

// Um so viel wird ein Punkt der Tabelle in x gestreckt. Weit weg von der Welle gar nicht, sonst schrumpfte das Meer. Der Shader rechnet dasselbe
export const dehne = (x, q) => x * (1 + (q - 1) * (1 - smooth(16, 60, Math.abs(x))));
// Was schon weit gerollt ist, wird immer niedriger, auch in den Rinnen, wo nichts gebrochen ist. Am Sand kommt nur noch ein Rest an. Der Shader rechnet dasselbe
export const zerfall = (s) => 1 - 0.6 * smooth(28, 100, s) - 0.28 * smooth(100, 165, s);
export const DEHNE_GLSL = 'float zerfall(float s){ return 1. - .6 * smoothstep(28., 100., s) - .28 * smoothstep(100., 165., s); }\nfloat dehne(float x, float q){ return x * (1. + (q - 1.) * (1. - smoothstep(16., 60., abs(x)))); }';

// In eine Tube kommt man erst ab etwa 2,7 m Wand. Tube-Wellen sind darum nie kleiner, soweit 1,15 reicht.
// So verschieden sind die Wellen. laenge: Anteil der Bank, k: Faktor auf das gerechnete Tempo (kleiner = bricht schneller), folge: Gewichte für hohl, steil, weich
export const WESEN = {
  tube:    { laenge: [0.72, 0.95], k: [0.92, 1.06], folge: [0.62, 0.30, 0.08], q: 1.03 },
  wand:    { laenge: [0.80, 1.00], k: [0.90, 1.04], folge: [0.12, 0.70, 0.18], q: 1.00 },
  weich:   { laenge: [0.70, 0.95], k: [1.04, 1.14], folge: [0.04, 0.36, 0.60], q: 0.94 },
  kurz:    { laenge: [0.48, 0.62], k: [0.92, 1.08], folge: [0.50, 0.40, 0.10], q: 1.04 },
  lang:    { laenge: [0.94, 1.08], k: [0.98, 1.12], folge: [0.25, 0.40, 0.35], q: 0.98 },
  schnell: { laenge: [0.66, 0.88], k: [0.82, 0.92], folge: [0.38, 0.54, 0.08], q: 0.97 },
};
const KF = { hohl: 0.90, steil: 1.0, weich: 1.12 }, LANG = { hohl: [15, 32], steil: [14, 27], weich: [14, 25] };
const in2 = (r, [a, b]) => a + (b - a) * r();

export class GipfelWave extends Wave {
  // swell: ein Eintrag aus hossegor.json nach verlege. eigen: Closeout wie bei SpotWave
  constructor(profile, swell, eigen = null) { super(profile, { swell, eigen }); }
  get gipfel() { return true; }

  reset({ swell = this.swell, seed = 1, eigen = this.eigen ?? null } = {}) {
    this.eigen = this.closeout = eigen; this.swell = swell; this.seed = seed; this.seite ??= 1; this.time = 0; this.prog = 0; this.anfang = Infinity; this.only = null; this.bahnen = null; this.netz = 2;
    this.kM = clamp(WAVE.peel * swell.dauer / swell.laenge, 0.8, 1.1); this.sitz = this.sitzung(rng(seed * 977 + 5)); this.lagen();
    this.nimmBahn(this.neueBahn()); this.zBreak = this.zAt(0);
  }

  // --- Lage auf der Karte. Der Strand ist auf dem Stück gerade (dort gemessen), die Bruchlinie knickt zu beiden Seiten nach innen ---
  lagen() {
    const s = this.swell, mittel = (a) => a.reduce((x, y) => x + y, 0) / a.length, l = mittel(s.lauf), l0 = mittel(s.gerechnet ?? s.lauf) * RAD, p = [Math.sin(l * RAD), Math.cos(l * RAD)], ende = s.ort.at(-1), weit = s.strand.at(-1), L = s.laenge;
    this.karte = { l, p, k: [-p[1], p[0]], sand: [ende[0] + Math.sin(l0) * weit, ende[1] + Math.cos(l0) * weit], b: UFER, o: [0, 0] };
    const c = this.karte, d = this.trift(-L); c.o = [ende[0] - p[0] * d - c.k[0] * L, ende[1] - p[1] * d - c.k[1] * L];
    const raus = Math.max(0, (s.frei ?? 0) - Math.min(this.strandFlach(L), this.strandFlach(-L)) + 1.15 * this.kM * L * WAVE.c / WAVE.peel); c.o = [c.o[0] - p[0] * raus, c.o[1] - p[1] * raus];      // beide Seiten enden weit genug vor dem Sand
  }
  // Bruchlinie der Sitzung als s: am Gipfel flach, weil er von Welle zu Welle wandert, dann mit dem mittleren Gefälle nach innen
  linie(z) { const d = Math.abs(z), a = 15, b = 15; return -this.kM * (d < a ? 0 : d < a + b ? (d - a) ** 2 / (2 * b) : d - a - b / 2); }
  trift(z) { return -WAVE.c / WAVE.peel * this.linie(z); }                                         // so viel weiter innen bricht sie dort, m
  ort(z) { const c = this.karte, y = this.seite * z, d = this.trift(z); return [c.o[0] - c.k[0] * y + c.p[0] * d, c.o[1] - c.k[1] * y + c.p[1] * d]; }
  lauf() { return this.karte.l; }
  // Von der Bruchlinie bis zum Sand, m
  strand(z) { return Math.max(15, this.strandFlach(this.seite * z) - this.trift(z)); }
  // Vom Kamm bis zum Sand, für die Kamera
  bisSand(z, off = 0) { return this.strand(z) - WAVE.c / WAVE.peel * (this.sRoh(z) - off); }

  // --- Die Bänke dieser Sitzung: die eigene in der Mitte, zu beiden Seiten weitere, dazwischen Rinnen ---
  sitzung(r) {
    const L = this.swell.laenge, lang = r() < 0.5, a = [L * (0.96 + 0.10 * r()), L * (0.64 + 0.18 * r())], eigen = { l: halb(lang ? a[0] : a[1]), r: halb(lang ? a[1] : a[0]), g: 10 * (2 * r() - 1) }, andere = [], breit = {};
    for (const seite of [-1, 1]) for (let y = seite < 0 ? eigen.l : eigen.r, i = 0; y < Z0 - 90; i++) {
      const rinne = i ? 18 + 24 * r() : 26 + 16 * r(), nah = 12 + 20 * r(), fern = 12 + 20 * r();
      if (!i) breit[seite] = rinne; andere.push({ y: halb(seite * (y + rinne + nah)), seite, nah: halb(nah), fern: halb(fern), innen: -12 + 62 * r() ** 1.5, q: 0.72 + 0.30 * r(), ruht: r() * 0.55, zu: 0.10 + 0.25 * r() }); y += rinne + nah + fern;
    }
    return { eigen, andere, breit };
  }
  get bankEnde() { return -(this.seite > 0 ? this.sitz.eigen.l : this.sitz.eigen.r); }                // hier beginnt die Rinne, für alle Wellen gleich
  // 1 = in der Rinne neben der eigenen Bank, dort zieht die Strömung hinaus
  imRinnenzug(z) { const [l, r] = this.seite > 0 ? [-1, 1] : [1, -1], E = this.bankEnde, A = this.bankAnfang, B = this.sitz.breit; return Math.max(smooth(E - 4, E - 12, z) * smooth(E - B[l] - 2, E - B[l] + 6, z), smooth(A + 4, A + 12, z) * smooth(A + B[r] + 2, A + B[r] - 6, z)); }
  get bankAnfang() { return this.seite > 0 ? this.sitz.eigen.r : this.sitz.eigen.l; }

  // Der Bauplan einer Welle. n: laufende Nummer, set: Nummer des Sets, breit: die größte im Set, zu: Ende der Linken wie in lineup.js (false, true = spät, 2 = früh), nach: die Bahn davor.
  // Ist die neue ihr zu ähnlich, wird neu gewürfelt
  // zwischen: kleine Welle in der Pause zwischen zwei Sets. Am eigenen Gipfel bricht sie nicht, nur ein paar der anderen
  neueBahn({ nach = null, ...opt } = {}) { let b; for (let wurf = 0; wurf < 6; wurf++) { b = this.wurf({ ...opt, nach: nach?.wesen, wurf }); if (!nach || this.fern(b, nach) > 5) break; } return b; }
  // Wie verschieden sind zwei Bahnen? Mittlerer Abstand ihrer Bruchlinien, m
  fern(a, b) { let s = 0; for (let i = an(90); i <= an(-90); i += 10) s += Math.abs(a.S[i] - b.S[i]); return s / 37 * WAVE.c / WAVE.peel; }
  wurf({ n = 0, set = 0, breit = false, zu = false, nach = null, wurf = 0, zwischen = false }) {
    const r = rng(this.seed * 7919 + n * 104729 + wurf * 15485863 + 3), rs = rng(this.seed * 31 + set * 977 + 1), S = this.swell, { eigen, andere } = this.sitz, C = this.closeout, H = Math.max(...S.teile.map((t) => t.H));
    const mitte = eigen.g + 9 * (2 * rs() - 1), gross = 0.95 + 0.05 * rs(), g = halb(clamp(mitte + 11 * (2 * r() - 1), -24, 24)), hohl = S.teile.reduce((a, t) => a + (t.art === 'hohl' ? 1 : 0), 0) / S.teile.length;
    // Welche Art Welle? Nie dieselbe zweimal hintereinander. Ein hohler Swell bringt mehr Tubes, ein weicher mehr weiche Wände
    const gew = { tube: 0.5 + hohl, wand: 1, weich: 1.3 - 0.8 * hohl, kurz: 0.75, lang: 0.9, schnell: 0.7 }; if (nach) gew[nach] = 0; let w = r() * Object.values(gew).reduce((a, b) => a + b); const wesen = Object.keys(gew).find((k) => (w -= gew[k]) < 0) ?? 'wand', X = WESEN[wesen];
    const q = vier(clamp((breit ? 1.07 + 0.08 * r() : 0.82 + 0.18 * r()) * gross * X.q, wesen === 'tube' ? clamp(2.36 / H, 0.8, 1.15) : 0.8, 1.15)), kf = in2(r, X.k), typ = r() < X.folge[0] ? 'hohl' : 'steil';
    const seiten = [1, -1].map((sg) => {
      const D = halb(clamp((sg > 0 ? eigen.l : eigen.r) * in2(r, X.laenge), 46, (sg > 0 ? eigen.l + g : eigen.r - g))), ende = sg > 0 ? zu : C ? (r() < C.anteil * 0.8 ? (r() < (C.frueh?.teil ?? 0) ? 2 : true) : false) : false;
      return this.seitenplan(r, { D, kf: kf * (0.95 + 0.1 * r()), X, q, H, typ, zu: ende, C });
    });
    const peaks = [{ y: g, typ, q, s: 0, l: seiten[0], r: seiten[1], eigen: true }], jeS = WAVE.c / WAVE.peel, X0 = this.strandFlach(0);
    for (const b of andere) {
      const y = b.y + halb(8 * (2 * r() - 1)), z = r() * (zwischen ? 0.75 : 1), qb = vier(clamp(b.q * (0.88 + 0.24 * r()) * (zwischen ? 0.72 : breit ? 1.08 : 1), 0.5, 1.05)), s = vier(clamp(-(this.strandFlach(y) - X0 + b.innen) / jeS + 9 * (2 * r() - 1), -130, 60));
      if (z < b.ruht) { peaks.push({ y, q: vier(qb * 0.92), ruht: true }); r(); continue; }
      const macht = r() < b.zu, seite = (weit) => this.nebenseite(r, halb(Math.max(8, weit * (0.75 + 0.35 * r()))), macht); const [L, R] = b.seite < 0 ? [b.fern, b.nah] : [b.nah, b.fern], p = { y, typ: 'steil', q: qb, s, l: seite(L), r: seite(R) };
      for (const [v, c] of [[-1, p.l], [1, p.r]]) p.s = vier(Math.max(p.s, (FREI - this.strandFlach(y + v * c.D)) / jeS + 1.1 * c.teile.reduce((a, t) => a + t.k * t.l, 0)));                        // nie auf dem Sand
      peaks.push(p);
    }
    for (const p of peaks) if (p.typ) p.typ = this.art(p.typ, p.q * H);
    // Nicht über die Nachbarbank hinaus: zwischen zwei Gipfeln bleiben mindestens 14 m Rinne
    peaks.sort((a, b) => b.y - a.y); for (let i = 1; i < peaks.length; i++) { const a = peaks[i - 1], b = peaks[i], zuviel = 14 + (a.l?.D ?? 0) + (b.r?.D ?? 0) - (a.y - b.y); if (zuviel > 0) for (const p of [b.eigen ? a : b]) kuerze(p.eigen ? null : p === a ? p.l : p.r, zuviel); }
    if (zwischen) { const p = peaks.find((x) => x.eigen); p.q = vier(0.5 + 0.12 * r()); p.taub = true; }
    return this.male({ g, wesen, q: zwischen ? 0.55 : q, breit, peaks });
  }
  // Abstand zum Sand auf der Höhe der Bruchlinie, ohne dass sie nach innen knickt. y auf der Karte
  strandFlach(y) { const c = this.karte, e = c.o[0] - c.k[0] * y, n = c.o[1] - c.k[1] * y; return (c.b * (n - c.sand[1]) - (e - c.sand[0])) / (c.p[0] - c.b * c.p[1]); }
  // In eine Tube unter 2,05 m Wand passt niemand: dort steil statt hohl. H = gerechnete Höhe, die Wand ist 1,15-mal so hoch
  art(id, H) { if (id === 'hohl' && H < 1.8) id = 'steil'; const i = this.typen.findIndex((T) => T.id === id); return i < 0 ? this.typen.findIndex((T) => T.id === 'steil' || T.id === 'hohl') : i; }

  // Eine Seite der eigenen Welle, vom Gipfel nach außen: Sektionen mit Länge D und Gefälle k, dazu wo sie endet und wo sie zumacht
  seitenplan(r, { D, kf, X, q, H, typ, zu, C }) {
    const teile = [], k = (id) => vier(this.kM * kf * KF[id] * (0.95 + 0.1 * r())), hq = q * H; let d = 0, vor = null, tubes = 0;
    // Das Closeout am Ende. Früh heißt: schon ab der Mitte macht alles zu, aber nie gleich nach dem Start
    let zuL = 0; if (zu && C) zuL = halb(zu === 2 ? clamp(D * (0.45 + 0.2 * r()), 16, D - 30) : clamp(C.laenge * (0.5 + 0.5 * r()), 13, D * 0.32));
    const frei = D - zuL, put = (id, l, kk = k(id), extra = {}) => { teile.push({ t: this.art(id, hq), l: halb(l), k: kk, ...extra }); d += halb(l); vor = id; if (id === 'hohl') tubes++; };
    put(typ, Math.min(frei, 13 + 9 * r()), Math.max(0.98, k(typ)));                                  // am Gipfel steil genug zum Aufstehen, aber nie so schnell, dass man nicht wegkommt
    if (X === WESEN.tube && frei - d > 24) { const l = 24 + 9 * r(), rest = frei - d - l; put('hohl', rest < 13 ? frei - d : l); }      // wer Tube verspricht, hält eine bereit, lang genug und nicht direkt am Gipfel
    while (frei - d > 0.01) {
      const rest = frei - d; if (rest < 13) { teile.at(-1).l += rest; d += rest; break; } if (rest < 26) { put(zuL ? vor : 'weich', rest); break; }
      let w = r(); const [a, b] = X.folge, id0 = w < a ? 'hohl' : w < a + b ? 'steil' : 'weich', id = id0 === vor && r() < 0.75 ? (vor === 'steil' ? (r() < a / (a + X.folge[2]) ? 'hohl' : 'weich') : 'steil') : id0; let l = in2(r, LANG[id]); if (rest - l < 13) l = rest > 34 ? rest - 14 : rest;
      put(id, l);
    }
    if (zuL) put('zu', zuL, zu === 2 ? 0.055 : C.k, { zu: true });
    return { D, teile, q: [vier(0.90 + 0.05 * r()), vier(0.76 + 0.08 * r())] };                      // Höhe nach 35 m und am Ende, als Anteil der Höhe am Gipfel
  }
  nebenseite(r, D, zu) { const kurz = D < 28; return { D, teile: zu ? [{ t: this.art('zu', 9), l: D, k: 0.10, zu: true }] : kurz ? [{ t: this.art('steil', 9), l: D, k: vier(0.7 + 0.7 * r()) }] : [{ t: this.art('steil', 9), l: halb(D / 2), k: vier(0.65 + 0.5 * r()) }, { t: this.art('weich', 9), l: D - halb(D / 2), k: vier(0.9 + 0.6 * r()) }], q: [0.92, vier(0.78 + 0.08 * r())] }; }

  // --- Aus dem Bauplan werden die Tabellen. Nur aus ihm, darum reicht er, um dieselbe Welle später wieder aufzubauen (paket.js) ---
  male(plan) {
    const K = new Float64Array(N), S = new Float64Array(N), Q = new Float64Array(N), W = new Float64Array(N).fill(1), M = new Float64Array(N), A = new Uint8Array(N), B = new Uint8Array(N), weich = this.art('weich', 9), P = plan.peaks, brechen = P.filter((p) => p.typ !== undefined);
    A.fill(weich); B.fill(weich);
    // Seite für Seite vom Gipfel nach außen. sg = +1: nach -z, die Linke
    for (const p of brechen) for (const [sg, side] of [[1, p.l], [-1, p.r]]) {
      const i0 = an(p.y), n = side.D / STEP, T = [...side.teile, { t: weich }], g = []; let d = 0; for (const t of side.teile) g.push(d += t.l);
      for (let j = 0, c = 0; j <= n + RAND / STEP; j++) {
        const x = j * STEP, i = i0 + sg * j; if (i < 0 || i >= N) break; while (c < g.length && x > g[c] + RAND) c++; const t = T[c], v = T[c + 1], m = c < g.length ? smooth(-RAND, RAND, x - g[c]) : 0;
        A[i] = t.t; B[i] = m > 0 || (c < g.length && x >= g[c] - RAND) ? v.t : t.t; M[i] = m;
        if (j <= n) {                                                                               // im Closeout nie ganz glatt, sonst leicht wellig, aber immer nach außen
          const kk = (t) => (t.zu ? t.k * (1 + 0.45 * Math.cos(x * 0.23 + p.y) + 0.3 * Math.cos(x * 0.61 + 2)) : t.k + 0.05 * Math.cos(x * 0.21 + p.y) + 0.04 * Math.cos(x * 0.47 + p.y * 0.3)), nach = c + 1 < T.length && T[c + 1].k !== undefined ? kk(T[c + 1]) : kk(t);
          K[i] = sg * lerp(kk(t), nach, m) * Math.min(1, x / 5); W[i] = p.taub ? 1 : 0;
        }
      }
    }
    // S vom eigenen Gipfel nach außen aufsummieren. Die Rinne dazwischen bekommt das Gefälle, mit dem der nächste Gipfel zu seiner Zeit bricht
    const e = brechen.findIndex((p) => p.eigen), i0 = an(brechen[e].y);
    for (const sg of [1, -1]) {
      let i = i0; const lauf = (bis) => { while (sg > 0 ? i < bis : i > bis) { S[i + sg] = S[i] - sg * STEP * 0.5 * (K[i] + K[i + sg]); i += sg; } };
      for (let p = e; ; p += sg) {
        const a = brechen[p], b = brechen[p + sg], seite = sg > 0 ? a.l : a.r; lauf(an(a.y) + sg * seite.D / STEP); if (!b) { const n = sg > 0 ? N - 1 : 0; for (let j = i + sg, x = STEP; sg > 0 ? j <= n : j >= n; j += sg, x += STEP) { K[j] = K[i] * Math.max(0, 1 - x / 20); W[j] = smooth(0, 18, x); } lauf(n); break; }
        const gegen = sg > 0 ? b.r : b.l, ib = an(b.y) - sg * gegen.D / STEP, n = Math.abs(ib - i), w = n * STEP, ka = sg * K[i], kb = sg * K[ib]; let hoch = 0; for (let j = ib; j !== an(b.y); j += sg) hoch -= STEP * 0.5 * sg * (K[j] + K[j + sg]);
        const Sb = b.s - hoch, m = (S[i] - Sb - 3 * (ka + kb)) / (w - 6), breit = Math.min(18, w / 2), j0 = i;
        for (let j = 1; j < n; j++) { const x = j * STEP, o = j0 + sg * j; K[o] = sg * (x < 6 ? lerp(ka, m, x / 6) : x > w - 6 ? lerp(m, kb, (x - w + 6) / 6) : m); W[o] = Math.min(smooth(0, breit, x), smooth(0, breit, w - x)); }
        lauf(ib);
      }
    }
    // Höhe: am Gipfel am höchsten, zu den Seiten niedriger, in den Rinnen am niedrigsten. Zwischen den Stützstellen weich
    const q = []; for (const p of P) { if (p.ruht) { q.push([p.y, p.q]); continue; } const [r1, r2] = [p.r, p.l].map((c, i) => { const v = i ? -1 : 1, o = [[p.y + v * c.D, p.q * c.q[1]]]; if (c.D > 60) o.push([p.y + v * 35, p.q * c.q[0]]); return o; }); q.push(...r1, [p.y, p.q], ...r2.reverse()); }
    for (let k = q.length - 1; k > 0; k--) if (q[k - 1][0] - q[k][0] > 26 && this.rinnig(P, (q[k][0] + q[k - 1][0]) / 2)) q.splice(k, 0, [(q[k][0] + q[k - 1][0]) / 2, 0.84 * Math.min(q[k][1], q[k - 1][1])]);
    q.unshift([Math.max(Z0, q[0][0] + 40), 0.6]); q.push([Math.min(-Z0, q.at(-1)[0] - 40), 0.6]); for (let i = 0, k = 0; i < N; i++) { const z = Z0 - i * STEP; while (k < q.length - 2 && z < q[k + 1][0]) k++; Q[i] = lerp(q[k][1], q[k + 1][1], smooth(q[k][0], q[k + 1][0], z)); }
    return { plan, g: plan.g, wesen: plan.wesen, q: plan.q, S, K, A, B, M, Q, W, links: null, rechts: null };
  }
  rinnig(P, y) { return !P.some((p) => !p.ruht && y > p.y - p.l.D && y < p.y + p.r.D); }

  // Dieselbe Bahn aus Sicht der gefahrenen Seite: Tabellen, Sektionen und Enden
  ansicht(bahn, seite = this.seite) {
    const name = seite > 0 ? 'links' : 'rechts'; if (bahn[name]) return bahn[name];
    const um = (a) => (seite > 0 ? a : a.slice().reverse()), p = bahn.plan.peaks.find((x) => x.eigen), side = seite > 0 ? p.l : p.r, hinten = seite > 0 ? p.r : p.l, g = seite * p.y + 0, ende = g - side.D, sec = []; let d = 0, zuAb = -Infinity;
    for (const t of side.teile) { if (t.zu) zuAb = g - d; sec.push({ type: t.t, z: g - d, end: g - d - t.l, k: t.k, closeout: !!t.zu }); d += t.l; } sec[0].z = 1e3; sec.push({ type: this.art('weich', 9), z: ende, end: -1e6 });
    return (bahn[name] = { S: um(bahn.S), K: seite > 0 ? bahn.K : um(bahn.K).map((k) => -k), A: um(bahn.A), B: um(bahn.B), M: um(bahn.M), Q: um(bahn.Q), W: um(bahn.W), sec, g, ende, zuAb, zu: zuAb > -Infinity, hinten: g + hinten.D });
  }
  nimmBahn(bahn) { this.bahn = bahn; Object.assign(this, this.ansicht(bahn)); }
  // Eine Fahrt aus dem Netz (paket.js): aus dem Bauplan wieder die Welle. Nur was zur Welle gehört, der Rest kommt vom Swell in der Adresse
  ausPlan({ plan, seite, sitz, seed }) { const bahn = this.male(plan); return { bahn, seite, sitz, seed, ...this.ansicht(bahn, seite) }; }
  waehle() {}                                                                                      // jede Welle hat ihre Bahn, siehe nimmBahn
  // Auf die andere Seite wechseln: z wird sein Gegenteil, im Raum bleibt alles, wo es ist. Immer über Ablauf.wende, sonst liegt der Surfer falsch
  wende() { this.seite = -this.seite; this.nimmBahn(this.bahn); this.zBreak = this.zAt(0); }

  // --- Dieselben Fragen wie an Wave ---
  extend() {}
  roh(z, { S, K } = this) { const g = clamp((Z0 - z) / STEP, 0, N - 1), i = Math.min(Math.floor(g), N - 2), t = g - i; return S[i] - STEP * (t * K[i] + 0.5 * t * t * (K[i + 1] - K[i])); }
  kappe(z, W = this.W) { const g = clamp((Z0 - z) / STEP, 0, N - 1), i = Math.min(Math.floor(g), N - 2); return lerp(OFFEN, KANAL, lerp(W[i], W[i + 1], g - i)); }
  sAt(z) { return Math.min(this.roh(z) + this.prog, this.kappe(z)); }
  // s einer anderen Welle des Plans an der Stelle z, prog ist ihr eigener
  sBahn(bahn, z, prog) { const a = this.ansicht(bahn); return Math.min(this.roh(z, a) + prog, this.kappe(z, a.W)); }
  sVon(z) { return this.roh(z) + this.prog; }
  sRoh(z) { return this.linie(z) + this.prog; }
  mixAt(z) {
    const g = clamp((Z0 - z) / STEP, 0, N - 1), i = Math.min(Math.floor(g), N - 2), t = g - i, { A, B, M, Q } = this, same = A[i] === A[i + 1] && B[i] === B[i + 1];
    return { a: A[i], b: B[i], m: same ? lerp(M[i], M[i + 1], t) : t < 1 ? M[i] : M[i + 1], q: lerp(Q[i], Q[i + 1], t) * zerfall(this.sVon(z)) };
  }
  qAt(z) { return this.mixAt(z).q; }
  // Wo die gefahrene Seite gerade s erreicht hat. Nur vom Gipfel bis zu ihrem Ende, dahinter bricht schon der nächste Gipfel
  zAt(s) { return this.front(s, this.S, this.g, this.ende); }
  // Dasselbe auf der anderen Seite des Gipfels
  zHinten(s) { const a = this.ansicht(this.bahn, -this.seite); return -this.front(s, a.S, a.g, a.ende); }
  front(s, S, g, ende) {
    const want = s - this.prog; let lo = an(g), hi = an(ende); if (want >= S[lo]) return g + (want - S[lo]); if (want <= S[hi]) return ende - (S[hi] - want) / 1.9;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; S[m] > want ? (lo = m) : (hi = m); }
    const d = S[lo] - S[hi]; return Z0 - (lo + (d ? (S[lo] - want) / d : 0)) * STEP;
  }
  // Alle Stellen, an denen gerade eine Lippe einschlägt, für Gischt: [z, Richtung nach außen]. Bis weit vom Ort z entfernt
  fronten(z, weit = 220) {
    const o = [], { S, K, W, prog } = this; for (let i = Math.max(1, an(z + weit)), n = Math.min(N - 1, an(z - weit)), vor = S[i - 1] + prog; i < n; i++) { const s = S[i] + prog; if (vor < 0 !== s < 0 && W[i] < 0.3) o.push([Z0 - i * STEP, K[i] > 0 ? -1 : 1]); vor = s; }
    return o;
  }

  tab(s, mx) { return s / Math.sqrt(mx.q); }
  profile(u, s, mx, out) { super.profile(u, s / Math.sqrt(mx.q), mx, out); out[0] = dehne(out[0], mx.q); out[1] *= mx.q; return out; }
  versatz(u, s, mx) { return super.versatz(u, s / Math.sqrt(mx.q), mx) * mx.q; }
  dicke(u, s, mx) { return super.dicke(u, s / Math.sqrt(mx.q), mx) * mx.q; }
  whiteAt(s, x, u, mx) { return super.whiteAt(s / Math.sqrt(mx.q), x / mx.q, u, mx); }
  frame(u, z) { const f = super.frame(u, z); f.lu = Math.max(f.lu, 0.0015); return f; }

  // Platz im Line-up für diese Welle: kurz neben dem Gipfel, je größer sie ist, desto weiter draußen. e0 = Platz für eine Welle in Nenngröße
  // Der Platz liegt genau am Gipfel und etwas weiter draußen als an den Riffen: Von dort kommt man nach beiden Seiten gleich gut weg (gemessen: je 72 von 72 Wellen, 3 m daneben zur anderen Seite nur 65)
  platz(e0, bahn = this.bahn) { return { z: this.gipfelZ(bahn), e: (e0 - 2) * Math.sqrt(bahn.q) }; }
  gipfelZ(bahn) { return this.seite * bahn.g; }

  // Sektionsdaten für den Shader (GIPFEL in water.js): S, Typen und Rinne in einer Zahl, Größe, Mischung
  fill(oz, out, bahn = this.bahn) {
    const { S, A, B, M, Q, W } = this.ansicht(bahn), n = 2 * GIPFEL_Z / STEP;
    for (let i = 0; i < n; i++) { const j = clamp(Math.round((Z0 - (oz + GIPFEL_Z - i * STEP)) / STEP), 0, N - 1), o = i * 4; out[o] = S[j]; out[o + 1] = A[j] + 8 * B[j] + 0.5 * W[j]; out[o + 2] = Q[j]; out[o + 3] = M[j]; }
  }
}

// Eine Nachbarseite kürzen, bis die Rinne Platz hat
function kuerze(side, um) { if (!side) return; const D = halb(Math.max(6, side.D - um)), f = D / side.D; let d = 0; side.teile.forEach((t, i) => { t.l = i === side.teile.length - 1 ? D - d : halb(t.l * f); d += t.l; }); if (side.teile.length > 1 && side.teile.some((t) => t.l < 13)) side.teile = [{ ...side.teile[0], l: D }]; side.D = D; }
