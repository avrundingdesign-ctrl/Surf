// Wasseroberfläche für die Physik. Der Shader in water.js rechnet dieselben Formeln.
//
// Entlang der Welle (z, gefahren wird nach -z) liegen Sektionen. S(z) sagt, wann eine Stelle
// bricht: s = S(z) + prog. Wo S flach ist, bricht die Welle auf ganzer Länge fast gleichzeitig.
import { WAVE, TYPES, TYPE, RIESIG_K, lipX, buildProfile, clamp, lerp, smooth } from './profile.js';

import { Wind, windform } from './wind.js';

export { WAVE, TYPES, TYPE };

const Z0 = 300, STEP = 0.5;                    // Tabelle beginnt bei z = +300 und wächst nach -z
export const KANAL = -13, KANAL_BREIT = 20;
export const SEC_N = 2400, SEC_Z = 260;        // Ausschnitt für den Shader: z lokal von +260 abwärts

export class Wave {
  constructor(profile = buildProfile(), opt = {}) { this.P = profile; this.typen = profile.typen; this.wind = new Wind(); this.muster = [0, 0]; this.reset(opt); }

  // 1 = Linke, -1 = Rechte. Gerechnet wird immer eine Linke, auf der Rechten ist Welt-z = -z: spiegel.js dreht das Bild um, input.js die Tasten
  get seite() { return this.wind.seite; }
  set seite(s) { this.wind.aufSeite(s < 0 ? -1 : 1); }

  // neue Wellenform, etwa weil der Wind gedreht hat. Lage und Reihenfolge der Sektionen bleiben
  form(profile) { this.P = profile; this.typen = profile.typen; }
  // Maßstab für alles, was in Metern oder Sekunden an der Größe der Welle hängt: Längen L, Zeiten und s mit der Wurzel. Beides 1 außer im Riesenswell
  get L() { return this.P.L; }
  get Z() { return Math.sqrt(this.P.L); }
  // Dasselbe für alles, was erst bei sehr großen Wellen mitwächst (Nazaré): Fahrhilfen, Kanal, Aussehen. Überall sonst 1, auch im Riesenswell
  get ml() { return this.P.gross; }
  get mz() { return Math.sqrt(this.P.gross); }
  get kanalBreit() { return KANAL_BREIT * this.P.gross ** 0.75; }

  // only: nur ein Typ (für Tests), seed: andere Reihenfolge, laenge: danach läuft die Welle im Kanal als Schulter aus (ohne Angabe endlos)
  // tempo: Faktor auf k je Typ, z. B. { steil: 0.8 } bricht schneller (stufen.js). WAVE.peel bleibt, daran hängen Lippenform, Weißwasser und Saint-Leu
  // closeout: { laenge, anteil, k } so lang bricht das letzte Stück auf einmal, so viele der Wellen tun das (lineup.js), und so wenig läuft der Bruch dabei. Ohne Angabe endet jede im Kanal
  reset({ only = null, seed = 1, laenge = 0, tempo = {}, closeout = null } = {}) {
    this.bahnen = null; this.zu = false;
    const riese = this.L > 1 ? RIESIG_K : 1; laenge *= this.Z; tempo = Object.fromEntries(TYPES.map((T) => [T.id, (tempo[T.id] ?? 1) * riese]));
    this.tempo = tempo; this.only = only; this.laenge = laenge; this.ende = -Infinity; this.rand = rng(seed); this.time = 0; this.prog = 0; this.round = 0;
    this.sec = [{ type: only ? TYPE[only] : TYPE.steil, z: Z0 + 50, end: only ? -34 : -30, k: tempo[only ?? 'steil'] }];
    this.S = []; this.K = []; this.A = []; this.B = []; this.M = [];
    this.at = 0; this.extend(Math.min(-200, -laenge - 80));
    const i0 = Z0 / STEP, off = this.S[i0]; for (let i = 0; i < this.S.length; i++) this.S[i] -= off;
    this.zBreak = 0; this.baueCloseout(only ? null : closeout);
  }

  // --- Closeout: dieselbe Welle, nur bricht ihr letztes Stück vor dem Kanal auf ganzer Länge fast gleichzeitig ---
  // Alle Wellen eines Sets sind diese eine Wave. Darum liegen beide Fassungen fertig da, und jede Welle nimmt die eine oder die andere.
  // Gilt auch für echte Spots: Gebraucht wird nur die fertige Tabelle und eine Sektion vom Typ „zu" (sonst die letzte)
  // frueh: { laenge, k, teil } eine zweite Fassung, die schon mitten in der Welle zumacht (Beachbreak)
  baueCloseout(wahl) {
    this.closeout = wahl; this.zuAb = -Infinity; if (!wahl || !Number.isFinite(this.ende)) return;
    const basis = { S: this.S, K: this.K, A: this.A, B: this.B, M: this.M, sec: this.sec }, ende = this.ende, rand = 12, art = this.typen.findIndex((T) => T.id === 'zu');
    const bahn = ({ laenge = 45, k = 0.08 }, spaet = null) => {
    let ab = ende + laenge * this.Z; const drin = basis.sec.find((c) => c.z >= ab && c.end < ab), typ = art < 0 ? drin.type : art; if (spaet !== null && drin.z - drin.end > 2 * rand && (drin.z - ab < rand || drin.end - rand < spaet)) ab = clamp(ab, drin.end + rand, drin.z - rand);      // die frühe Fassung: nicht gleich nach dem Start und nie an derselben Grenze wie die späte
    else if (drin.z - ab < rand) ab = drin.z; else if (ab - drin.end < rand && drin.end > ende) ab = drin.end;      // nie zwei Übergänge ineinander
    const davor = basis.sec.filter((c) => c.z > ab), kanal = basis.sec.find((c) => c.z <= ende), sec = [...davor.slice(0, -1), { ...davor.at(-1), end: ab }, { type: typ, z: ab, end: ende, k, closeout: true }, kanal];
    return { S: [], K: [], A: [], B: [], M: [], sec, zuAb: ab, zuMass: { k, vor: davor.at(-1).type, typ, danach: kanal.type } }; };
    const zu = [bahn(wahl)]; if (wahl.frueh) zu.push(bahn(wahl.frueh, zu[0].zuAb)); this.zuAb = basis.zuAb = zu[0].zuAb; this.zuMass = basis.zuMass = zu[0].zuMass; this.bahnen = [basis, ...zu]; this.schliesse();
  }
  // führt die Tabelle mit dem Closeout so weit fort, wie die andere reicht
  schliesse() {
    const [a, ...zu] = this.bahnen, ende = this.ende;
    for (const b of zu) for (let { k, vor, typ, danach } = b.zuMass, ab = b.zuAb, i = b.S.length; i < a.S.length; i++) {
      const z = Z0 - i * STEP, rein = smooth(6, -6, z - ab), raus = smooth(6, -6, z - ende);
      if (z > ab + 6 || z < ende - 6) { b.A.push(a.A[i]); b.B.push(a.B[i]); b.M.push(a.M[i]); } else if (z > ende + 6) { b.A.push(vor); b.B.push(typ); b.M.push(rein); } else { b.A.push(typ); b.B.push(danach); b.M.push(raus); }
      b.K.push(lerp(a.K[i], k * (1 + 0.45 * Math.cos(z * 0.23) + 0.3 * Math.cos(z * 0.61 + 2)), rein * (1 - raus)));      // nie ganz glatt, aber immer nach vorn
      b.S.push(z > ab + 6 ? a.S[i] : b.S[i - 1] - STEP * 0.5 * (b.K[i] + b.K[i - 1]));
    }
  }
  // zu: macht diese Welle zu? Danach meinen S, sec und alles, was darauf rechnet, ihre Fassung
  // zu: false, true für die späte oder 2 für die frühe Fassung
  waehle(zu) { this.zu = !!zu && !!this.bahnen && (zu > 1 && this.bahnen.length > 2 ? 2 : true); if (this.bahnen) Object.assign(this, this.bahnen[+this.zu]); }
  // --- Tube nur auf manchen Wellen: Ein hohles Stück kann in der Formentabelle einen offenen Zwilling haben (offen, typenFuer in spot.js) ---
  // tausch: Welle ohne Tube, sie nimmt statt jeder hohlen Form deren Zwilling. Bruchlinie und Tempo sind dieselben. tubeAnteil: so viele Wellen sind hohl (lineup.js)
  tausch = null;
  tubeAnteil = 1;
  get wechselt() { return this.typen.some((T) => T.offen !== undefined); }
  zwillinge() { return this.typen.map((T, i) => T.offen ?? i); }
  oeffne(offen) { this.tausch = offen && this.wechselt ? this.zwillinge() : null; }
  // Steht man vor oder in dem Stück, das auf einmal bricht?
  machtZu(z) { return this.zu && z < this.zuAb + 3 && z > this.ende - 12; }

  step(dt) { this.time += dt; this.prog += WAVE.peel * dt; this.zBreak = this.zAt(0, this.zBreak); this.wind.step(dt, this.time); }

  addSections() {
    const r = this.rand, put = (id, L, k) => { const z = this.sec.at(-1).end; this.sec.push({ type: TYPE[id], z, end: z - L * this.Z * (0.88 + 0.24 * r()), k: k ?? TYPES[TYPE[id]].k * this.tempo[id] }); };
    if (this.laenge && this.sec.at(-1).end < 60 - this.laenge) {                // letzte Sektion, dann der Kanal: k = 1,9 wie im Pass von Saint-Leu
      put(this.only ?? 'weich', 30); const z = this.ende = this.sec.at(-1).end; this.sec.push({ type: TYPE.weich, z, end: -1e6, k: 1.9 }); return;
    }
    if (this.only) { put(this.only, 80); return; }
    // Jede Runde: Platz zum Pumpen, dann Tube oder Rampe, danach Schulter für den Cutback
    const first = this.round++ % 2 === 0;
    put('weich', 24); put('steil', 20);
    if (first === (r() < 0.8)) { put('hohl', 36); put('steil', 16); } else { put('zu', 17); put('weich', 17, 1.75); put('steil', 18); }
  }

  extend(zTo) { const zu = this.zu; this.waehle(false); this.weiter(zTo); if (this.bahnen) this.schliesse(); this.waehle(zu); }
  weiter(zTo) {
    for (let i = this.S.length; Z0 - i * STEP > zTo; i++) {
      const z = Z0 - i * STEP;
      while (this.sec.at(-1).end > z - 30) this.addSections();
      while (this.sec[this.at].end > z && this.at < this.sec.length - 1) this.at++;
      const c = this.sec[this.at], prev = this.sec[this.at - 1], next = this.sec[this.at + 1];
      // weicher Übergang, je 6 m vor und nach der Grenze
      let a = c, b = c, m = 0;
      if (next && z - c.end < 6) { b = next; m = smooth(6, -6, z - c.end); } else if (prev && c.z - z < 6) { a = prev; m = smooth(-6, 6, c.z - z); }
      this.A.push(a.type); this.B.push(b.type); this.M.push(m);
      const k = lerp(a.k, b.k, m) + 0.07 * Math.cos(z * 0.13 + 1) + 0.06 * Math.cos(z * 0.29);
      this.K.push(k); this.S.push(i ? this.S[i - 1] - STEP * 0.5 * (k + this.K[i - 1]) : 0);
    }
  }

  // Im Kanal ist das Wasser tief: dort steilt die Welle höchstens bis KANAL auf und bricht nie. Der Shader rechnet dasselbe (sec in water.js)
  sAt(z) { const s = this.sVon(z, this.zu); const m = this.mz, r = z - this.anfang; if (r > 0) return Math.min(s, lerp(60 * m, KANAL * m, smooth(0, this.kanalBreit, r)) - Math.max(0, r - 0.6 * this.kanalBreit) * 0.9 / m); return z < this.ende ? Math.min(s, lerp(60 * m, KANAL * m, smooth(0, this.kanalBreit, this.ende - z))) : s; }
  // Hier hört das Riff auf und der Kanal beginnt. Am Beachbreak ist das der Rand der Bank, einzelne Wellen enden dort früher (gipfel.js)
  get bankEnde() { return this.ende; }
  // anfang: Eine einzelne Spitze bricht nach beiden Seiten. Ab hier läuft sie auch auf der Seite hinter dem Start als Schulter aus. Ohne Angabe ist dort alles schon gebrochen
  anfang = Infinity;
  // Die Bruchlinie des Riffs. Sie ist für alle Wellen gleich, auch wenn die gerade zumacht: daran misst der Paddler, wo er ist
  sRoh(z) { return this.sVon(z, false); }
  // Dasselbe für eine Welle, die zumacht oder nicht, ohne den Kanal
  sVon(z, zu) {
    if (Z0 - (this.S.length - 4) * STEP > z) this.extend(z - 200);
    const { S, K } = this.bahnen ? this.bahnen[+zu || 0] : this, g = clamp((Z0 - z) / STEP, 0, S.length - 2), i = Math.floor(g), t = g - i;
    return S[i] - STEP * (t * K[i] + 0.5 * t * t * (K[i + 1] - K[i])) + this.prog;
  }
  mixAt(z) {
    const g = clamp((Z0 - z) / STEP, 0, this.S.length - 2), i = Math.floor(g), t = g - i, { A, B, M } = this;
    const same = A[i] === A[i + 1] && B[i] === B[i + 1];
    const T = this.tausch; return { a: T ? T[A[i]] : A[i], b: T ? T[B[i]] : B[i], m: same ? lerp(M[i], M[i + 1], t) : M[i] };
  }
  // Stelle, an der gerade s herrscht (S fällt monoton nach -z)
  zAt(s) {
    let lo = 0, hi = this.S.length - 1; const want = s - this.prog;
    while (this.S[hi] > want) { this.extend(Z0 - (hi + 400) * STEP); hi = this.S.length - 1; }
    while (hi - lo > 1) { const m = (lo + hi) >> 1; this.S[m] > want ? (lo = m) : (hi = m); }
    const d = this.S[lo] - this.S[hi]; return Z0 - (lo + (d ? (this.S[lo] - want) / d : 0)) * STEP;
  }
  typeAt(z) { const m = this.mixAt(z); return m.m > 0.5 ? m.b : m.a; }
  idAt(z) { return this.typen[this.typeAt(z)].id; }
  // nächste Sektion voraus mit Abstand
  ahead(z) { for (const c of this.sec) if (c.z < z) { const type = this.tausch ? this.tausch[c.type] : c.type; return { type, id: this.typen[type].id, dist: z - c.z, len: c.z - c.end, closeout: !!c.closeout }; } return null; }
  param(z, key, i) { const m = this.mixAt(z), f = (t) => (i === undefined ? this.typen[t][key] : this.typen[t][key][i]); return lerp(f(m.a), f(m.b), m.m); }

  // bikubisch aus Tabelle A: [x, y]
  profile(u, s, mx, out) {
    out[0] = out[1] = 0;
    if (mx.m < 0.999) this.sample(u, s, mx.a, 1 - (mx.m > 0.001 ? mx.m : 0), out);
    if (mx.m > 0.001) this.sample(u, s, mx.b, mx.m < 0.999 ? mx.m : 1, out);
    return out;
  }
  sample(u, s, type, k, out) {
    const { nu, ns, sMin, ds, A } = this.P;
    const fu = clamp(u, 1, nu - 3), fs = clamp((s - sMin) / ds, 1, ns - 3);
    const iu = Math.floor(fu), is = Math.floor(fs), wa = cr(fu - iu), wb = cr(fs - is), base = type * ns + is - 1;
    let x = 0, y = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const o = ((base + j) * nu + iu - 1 + i) * 4, w = wa[i] * wb[j];
      x += w * A[o]; y += w * A[o + 1];
    }
    out[0] += x * k; out[1] += y * k;
  }

  // So weit ist das Muster hier gegen seinen festen Platz versetzt, m (Tabelle A, linear wie im Shader)
  versatz(u, s, mx) {
    const { nu, ns, sMin, ds, A } = this.P, fu = clamp(u, 0, nu - 1.001), fs = clamp((s - sMin) / ds, 0, ns - 1.001), i = Math.floor(fu), j = Math.floor(fs), a = fu - i, b = fs - j;
    const an = (t, k, l) => { const o = ((t * ns + j + l) * nu + i + k) * 4; return A[o + 2] - A[o]; }, typ = (t) => lerp(lerp(an(t, 0, 0), an(t, 1, 0), a), lerp(an(t, 0, 1), an(t, 1, 1), a), b);
    return mx.m < 0.001 ? typ(mx.a) : mx.m > 0.999 ? typ(mx.b) : lerp(typ(mx.a), typ(mx.b), mx.m);
  }

  // s, mit dem man an dieser Stelle in der Tabelle nachschlägt
  tab(s) { return s; }

  // Dicke des Wassers senkrecht zur Oberfläche, m (Tabelle B)
  dicke(u, s, mx) {
    const { nu, ns, sMin, ds, B } = this.P, i = Math.round(clamp(u, 0, nu - 1)), j = Math.round(clamp((s - sMin) / ds, 0, ns - 1)), an = (t) => B[((t * ns + j) * nu + i) * 4 + 2]; return lerp(an(mx.a), an(mx.b), mx.m);
  }
  // Windsee unter einem Punkt der Oberfläche (u = null: weit weg von der Welle). fest: Anteil des festen Musters, siehe ruecken in water.js. Gibt eine Funktion
  // (a, b) -> Höhe zurück, a und b sind Schritte im Muster
  windsee(f, u, fest = 0) {
    const w = this.wind; if (!w.form) return null;
    const k = windform(f.x, f.y, f.s, u === null ? 12 : this.dicke(u, f.s, f.mx), this.ml, this.mz), X = f.x + this.muster[0], Z = f.z + this.muster[1], D = u === null ? 0 : this.versatz(u, f.s, f.mx);
    return (a = 0, b = 0) => k * ((fest < 1 ? (1 - fest) * w.hoehe(X + D + a, Z + b) : 0) + (fest > 0 ? fest * w.hoehe(X + a, Z + b) : 0));
  }

  // Lage der Oberfläche mit Tangenten, Normale und Wasserströmung
  frame(u, z) {
    const e = 0.75, h = 0.12, s = this.sAt(z), mx = this.mixAt(z);
    const p = this.profile(u, s, mx, [0, 0]);
    const a = this.profile(u - e, s, mx, [0, 0]), b = this.profile(u + e, s, mx, [0, 0]);
    const c = this.profile(u, this.sAt(z - h), this.mixAt(z - h), [0, 0]), d = this.profile(u, this.sAt(z + h), this.mixAt(z + h), [0, 0]);
    const q0 = this.profile(u, s - 0.1, mx, [0, 0]), q1 = this.profile(u, s + 0.1, mx, [0, 0]);
    const pu = [(b[0] - a[0]) / (2 * e), (b[1] - a[1]) / (2 * e), 0];
    const pz = [(d[0] - c[0]) / (2 * h), (d[1] - c[1]) / (2 * h), 1];
    const pt = [(q1[0] - q0[0]) * 5 * WAVE.peel, (q1[1] - q0[1]) * 5 * WAVE.peel, 0];     // die Welle bricht weiter
    const n = norm(cross(pu, pz)), l = Math.hypot(pu[0], pu[1]) || 1e-6, up = [pu[0] / l, pu[1] / l, 0], lu = Math.max(l, 0.0006);      // wo die Stützstellen fast aufeinander liegen, spränge das Board sonst über viele hinweg
    // Bernoulli: das Wasser strömt die Wand hinauf und wird oben langsamer.
    // Im Weißwasser läuft es mit der Welle mit.
    const white = this.whiteAt(s, p[0], u, mx), { c: cel, g } = WAVE;
    const q = Math.sqrt(Math.max(cel * cel - 2 * g * p[1], 6)) * (1 - white);
    return { x: p[0], y: p[1], z, s, u, n, up, pu, pz, pt, lu, q, white, mx };
  }

  whiteAt(s, x, u, mx) {
    const T = this.typen[mx.a], V = this.typen[mx.b], b0 = lerp(T.bore[0], V.bore[0], mx.m), hit = lerp(lipX(T), lipX(V), mx.m);
    const L = this.L, front = smooth(-0.3, 1.4, s) * Math.exp(-(((x - hit - 0.7 * L) / (1.5 * L)) ** 2)) * (u < this.P.uTip ? 1 : 0);
    return clamp(Math.max(front, smooth(b0 + 2.3, b0 + 5.8, s) * smooth(9.5 * L, 6.5 * L, x) * smooth(-14 * L, -6 * L, x)));
  }

  crestY(s, mx) { return this.profile(this.P.uCrest, s, mx, [0, 0])[1]; }

  // Unterkante der Lippe über der Stelle x: so hoch darf der Kopf sein. Infinity = freier Himmel
  ceiling(x, s, mx) {
    const o = [0, 0]; let px = -9, py = 0;
    for (let u = this.P.uCrest - 14; u <= this.P.uTip; u += 3) {
      this.profile(u, s, mx, o);
      if (px > -9 && px <= x && o[0] > x) return lerp(py, o[1], (x - px) / (o[0] - px));
      px = o[0]; py = o[1];
    }
    return Infinity;
  }

  // Stelle oben auf der Lippe, e Meter von ihrer Spitze entfernt, dazu die Spitze selbst
  lippe(z, e) {
    const s = this.sAt(z), mx = this.mixAt(z), { uTip, uBack } = this.P, spitze = this.profile(uTip, s, mx, [0, 0]); let a = spitze, weg = 0;
    for (let u = uTip + 1.5; u < uBack; u += 1.5) { const b = this.profile(u, s, mx, [0, 0]), d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (weg + d >= e) return { u: u - 1.5 + 1.5 * (e - weg) / d, spitze }; weg += d; a = b; }
    return { u: uBack, spitze };
  }

  // Stelle unten vor der Welle, x Meter vor dem Kamm
  davor(z, x) {
    const s = this.sAt(z), mx = this.mixAt(z), { uTrough, uFace } = this.P, o = [0, 0]; let alt = null;
    for (let u = uFace + 20; u > uTrough - 40; u -= 2) { this.profile(u, s, mx, o); if (o[0] >= x) return alt === null ? u : u + 2 * (o[0] - x) / (o[0] - alt); alt = o[0]; }
    return uTrough - 40;
  }

  // nächster Punkt der Oberfläche, ausgehend von einem Startwert
  nearest(x, y, z, u) {
    const s = this.sAt(z), mx = this.mixAt(z), o = [0, 0];
    // Die Lippe zählt nur, wenn man über ihr ist, sonst bleibt man an der Wand
    const wand = this.P.uCrest, suche = (max) => {
      let best = Math.min(u, max), bd = Infinity;
      for (let r = 24; r >= 0.2; r *= 0.5) for (let k = -2; k <= 2; k++) {
        const q = clamp(best + k * r, 40, max); this.profile(q, s, mx, o);
        const d = (o[0] - x) ** 2 + (o[1] - y) ** 2;
        if (d < bd) { bd = d; best = q; }
      }
      return best;
    };
    if (s > -6 && y < this.crestY(s, mx) + 0.1) return suche(wand);
    const best = suche(this.P.nu - 12); this.profile(best, s, mx, o);
    return this.netz && s > -6 && best > wand && x - o[0] > Math.abs(y - o[1]) ? suche(wand) : best;      // nur am Riff mit seinen kurzen Lippen: weiter vor der Lippe als über ihr
  }

  // Die wirklich nächste Stelle auf der ganzen Welle, ohne Startwert. Überhängendes zählt nicht: flach = so weit muss die Fläche nach oben zeigen
  // nass: liegt der Punkt im Wasser? Zählt, wie oft das Wasser über ihm beginnt und endet. Die Normale taugt dafür nicht, wo die Stützstellen der Lippe fast aufeinander liegen
  ueberall(x, y, z, flach = -0.2) {
    const s = this.sAt(z), mx = this.mixAt(z), o = [0, 0], { nu } = this.P; let u = 5, weit = Infinity, nass = false; this.profile(u, s, mx, o); let [px, py] = o;
    for (let i = 8; i < nu - 4; i += 3) {
      this.profile(i, s, mx, o); const dx = o[0] - px, dy = o[1] - py, l2 = dx * dx + dy * dy || 1e-9, t = clamp(((x - px) * dx + (y - py) * dy) / l2), d = Math.hypot(px + dx * t - x, py + dy * t - y);
      if (px > x !== o[0] > x && py + dy * (x - px) / dx > y) nass = !nass;
      if (d < weit && -dx > flach * Math.sqrt(l2)) { weit = d; u = i - 3 + 3 * t; }
      px = o[0]; py = o[1];
    }
    return { u, weit, nass };
  }

  // Sektionsdaten für den Shader, relativ zum Ursprung oz
  fill(oz, out, zu = this.zu, offen = !!this.tausch) {
    const T = offen ? this.zwillinge() : null; this.sAt(oz - SEC_N * STEP); const { S, A, B, M } = this.bahnen ? this.bahnen[+zu || 0] : this;
    for (let i = 0; i < SEC_N; i++) {
      const j = clamp((Z0 - (oz + SEC_Z - i * STEP)) / STEP, 0, S.length - 1), n = Math.round(j), o = i * 4;
      out[o] = S[n] + (j < 0 ? -j * STEP : 0); out[o + 1] = T ? T[A[n]] : A[n]; out[o + 2] = T ? T[B[n]] : B[n]; out[o + 3] = M[n];
    }
  }
}

export function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cr = (t) => {
  const t2 = t * t, t3 = t2 * t;
  return [-0.5 * t + t2 - 0.5 * t3, 1 - 2.5 * t2 + 1.5 * t3, 0.5 * t + 2 * t2 - 1.5 * t3, -0.5 * t2 + 0.5 * t3];
};
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
