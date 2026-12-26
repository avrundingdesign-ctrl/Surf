// Beachbreak mit Gipfeln: Jede Welle ist anders, bricht nach beiden Seiten und bleibt fahrbar.
//   node tests/gipfel.mjs [plan|form|sand|fahrt|weg|wende|wahl|taste]     ohne Angabe alles
import { readFileSync } from 'node:fs';
import { WAVE, leseFormen } from '../src/profile.js';
import { SPOTS, baueSpot, closeoutFuer, verlege, waehlen } from '../src/spot.js';
import { zerfall } from '../src/gipfel.js';
import { Surfer } from '../src/surfer.js';
import { Ablauf } from '../src/ablauf.js';
import { Autopilot, PaddelPilot } from '../src/autopilot.js';
import { BOARDS } from '../src/boards.js';
import { STUFEN } from '../src/stufen.js';

const DT = 1 / 240, teil = process.argv[2], an = (t) => !teil || teil === t, S = SPOTS.hossegor, lies = (n) => readFileSync(new URL('../public/' + n, import.meta.url)), fb = lies('hossegor-formen.bin'), formen = leseFormen(fb.buffer.slice(fb.byteOffset, fb.byteOffset + fb.length));
const daten = verlege(JSON.parse(lies('hossegor.json')), S), start = waehlen(daten, S.vorgabe), welle = (sw, seed = 1, leicht = false) => { const w = baueSpot(sw, { formen, passung: S.passung, rinne: true, closeout: closeoutFuer(S, sw, leicht) }); w.reset({ seed }); return w; };
let bad = 0; const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
const sage = (l, n = 0) => { const a = [...l].sort((x, y) => x - y), g = (q) => a[Math.round(q * (a.length - 1))].toFixed(n); return `${g(0)} bis ${g(1)}, Mitte ${g(0.5)}`; }, spanne = (l) => Math.max(...l) - Math.min(...l), max = (l) => l.reduce((a, b) => Math.max(a, b), -Infinity);
// Der Plan einer Sitzung, so weit wie nötig
const plan = (w, n, seed = 1) => { const A = new Ablauf(w, new Surfer(w)); A.start({ seed }); const o = []; for (let i = 0; o.length < n && i < 400; i++) { for (const x of A.lineup.wellen) if (!o.includes(x) && !x.zwischen) o.push(x); w.time += 60; A.lineup.planen(); } return o.slice(0, n); };

if (an('plan')) {
  const w = welle(start), P = plan(w, 240), B = P.map((x) => x.bahn), H = (b) => w.typen.find((T) => T.id === 'steil').H * b.q, V = B.map((b) => w.ansicht(b, 1)), dauer = V.map((a) => (w.roh(a.g, a) - w.roh(a.zu ? a.zuAb : a.ende, a)) / WAVE.peel), laenge = V.map((a) => a.g - a.ende);
  check('Der Gipfel liegt jedes Mal woanders, höchstens 25 m daneben', max(B.map((b) => Math.abs(b.g))) <= 25 && spanne(B.map((b) => b.g)) > 25, `${P.length} Wellen, ${sage(B.map((b) => b.g))} m`);
  const springt = P.slice(1).map((x, i) => (x.nr > 1 ? Math.abs(x.bahn.g - B[i].g) : 0)); check('Im Set wandert er höchstens 22 m von Welle zu Welle', max(springt) <= 22, `im Mittel ${(springt.reduce((a, b) => a + b) / springt.filter((x) => x).length).toFixed(0)} m, höchstens ${max(springt).toFixed(0)}`);
  check('Länge und Dauer sind verschieden', spanne(laenge) > 40 && Math.min(...laenge) >= 46 && spanne(dauer) > 8 && Math.min(...dauer) > 3, `${sage(laenge)} m lang, bis zum Ende oder Closeout ${sage(dauer, 1)} s`);
  check('Höhe 0,8 bis 1,15 der gewählten, die größten sind die breiten im Set', B.every((b) => b.q >= 0.8 && b.q <= 1.15) && spanne(B.map((b) => b.q)) > 0.3, `Wand ${sage(B.map(H), 1)} m, breite im Mittel ${(P.filter((x) => x.off > 4).reduce((a, x) => a + x.bahn.q, 0) / P.filter((x) => x.off > 4).length).toFixed(2)}, andere ${(P.filter((x) => x.off < 4).reduce((a, x) => a + x.bahn.q, 0) / P.filter((x) => x.off < 4).length).toFixed(2)}`);
  const enden = { aus: 0, spät: 0, früh: 0 }; for (const x of P) enden[!x.zu ? 'aus' : x.zu === 2 ? 'früh' : 'spät']++; check('Manche laufen aus, manche machen spät oder früh zu, wie es im Plan steht', Object.values(enden).every((n) => n > 0.12 * P.length) && P.every((x, i) => V[i].zu === !!x.zu), Object.entries(enden).map(([k, n]) => `${k} ${(100 * n / P.length).toFixed(0)} %`).join(', '));
  const arten = {}; for (const b of B) arten[b.wesen] = (arten[b.wesen] || 0) + 1; check('Nie zweimal hintereinander dieselbe Art Welle', B.every((b, i) => !i || b.wesen !== B[i - 1].wesen), Object.entries(arten).map(([k, n]) => `${k} ${n}`).join(', '));
  const F = B.slice(1).map((b, i) => w.fern(b, B[i])), D = B.slice(1).map((b, i) => Math.abs(b.q - B[i].q)); check('Zwei Wellen hintereinander sind nie gleich', Math.min(...F) > 5, `die Bruchlinien liegen ${sage(F)} m auseinander, die Höhe am Gipfel ${sage(D.map((d) => d * 100))} %`);
  // Nachbargipfel
  const ab = [], bricht = [0, 0], li = [0, 0]; for (const b of B) { const p = b.plan.peaks, e = p.findIndex((x) => x.eigen); for (let i = 1; i < p.length; i++) if (i !== e && i - 1 !== e) ab.push(p[i - 1].y - p[i].y); for (const x of p) if (!x.eigen) bricht[x.ruht ? 1 : 0]++; li[0] += p.length - 1 - e; li[1] += e; }
  const rand = B.flatMap((b) => { const p = b.plan.peaks, e = p.findIndex((x) => x.eigen); return [p[e - 1].y - p[e].y, p[e].y - p[e + 1].y]; });
  check('Auf dem Kamm brechen weitere Gipfel, unregelmäßig, auf beiden Seiten', Math.min(...ab) > 25 && max(ab) < 125 && Math.abs(li[0] / li[1] - 1) < 0.35, `alle ${sage(ab)} m, vom eigenen Gipfel ${sage(rand)} m, ${(100 * bricht[1] / (bricht[0] + bricht[1])).toFixed(0)} % brechen nicht`);
  const g1 = plan(welle(start, 5), 12, 5).map((x) => [x.t0, x.bahn.g, x.bahn.q].join()), g2 = plan(welle(start, 5), 12, 5).map((x) => [x.t0, x.bahn.g, x.bahn.q].join()), g3 = plan(welle(start, 6), 12, 6).map((x) => [x.t0, x.bahn.g, x.bahn.q].join()); check('Gleicher Startwert, gleiche Wellen, sonst andere', g1.join() === g2.join() && g1.join() !== g3.join(), 'zweimal gerechnet');
  const t0 = performance.now(); for (let i = 0; i < 50; i++) w.ansicht(w.neueBahn({ n: i }), 1); const ms = (performance.now() - t0) / 50; check('Eine Bahn ist schnell gerechnet', ms < 5, `${ms.toFixed(1)} ms, ${(Object.values(B[0]).reduce((a, v) => a + (v?.byteLength ?? 0), 0) / 1024).toFixed(0)} KB, Tabelle ${((w.P.A.byteLength + w.P.B.byteLength) / 1048576).toFixed(0)} MB für ${w.typen.length} Formen`);
}

if (an('form')) {
  // Alles stetig? Und bricht es wirklich am Gipfel zuerst, und ist der Kamm dort am höchsten?
  let ds = 0, dq = 0, dx = 0, wo = '', erst = 0, hoch = 0, n = 0, gleich = 0, tex = 0; const gut = [];
  for (const [k, sw] of daten.swells.entries()) { if (k % 3) continue; const w = welle(sw, k + 1); let nach = null;
    for (let i = 0; i < 6; i++) {
      const b = w.neueBahn({ n: i, set: i >> 2, breit: i === 2, zu: [false, true, 2][i % 3], nach }); nach = b; n++;
      for (const seite of [1, -1]) {
        w.seite = seite; w.nimmBahn(b); w.prog = 0; const o = [0, 0], a = [0, 0];
        for (let z = w.ende - 40; z < w.hinten + 40; z += 0.5) { const s = w.sAt(z); ds = Math.max(ds, Math.abs(w.sAt(z + 0.5) - s) * 2); dq = Math.max(dq, Math.abs(w.qAt(z + 0.5) - w.qAt(z)) * 2); }
        if (!w.zu) { erst += w.sAt(w.g) >= w.sAt(w.g - 12) && w.sAt(w.g) >= w.sAt(w.g + 12) ? 0 : 1; hoch += w.crestY(w.sAt(w.g), w.mixAt(w.g)) > w.crestY(w.sAt(w.g - 30), w.mixAt(w.g - 30)) + 0.1 ? 0 : 1; }
        // Physik und Shader lesen dieselben Zahlen: fill ausgepackt wie sec() in water.js
        const buf = new Float32Array(2400 * 4), oz = 64 * Math.round(w.g / 64 + (i % 3) - 1); w.prog = 7 * i; w.fill(oz, buf); for (let z = -250; z < 250; z += 3.7) { const g = (600 - (z - oz)) * 2, j = Math.floor(g), t = g - j, p = buf.subarray(j * 4, j * 4 + 4), q = buf.subarray(j * 4 + 4, j * 4 + 8), W = (v) => (v - Math.floor(v)) * 2, mi = (x, y) => x + (y - x) * t, roh = mi(p[0], q[0]) + w.prog, s = Math.min(roh, 60 - 73 * mi(W(p[1]), W(q[1]))), m = w.mixAt(z), pt = Math.floor(p[1]); tex = Math.max(tex, Math.abs(s - w.sAt(z)), Math.abs(mi(p[2], q[2]) * zerfall(roh) - m.q), pt % 8 === m.a && pt >> 3 === m.b ? Math.abs((pt === Math.floor(q[1]) ? mi(p[3], q[3]) : p[3]) - m.m) : 9); }
      }
      // Beide Ansichten sind dieselbe Welle
      for (let z = -300; z < 300; z += 7.3) { w.seite = 1; w.nimmBahn(b); const s = w.sAt(z), q = w.mixAt(z), t = w.versatz(150, s, q), x = w.profile(200, s, q, [0, 0]); w.seite = -1; w.nimmBahn(b); const m = w.mixAt(-z), y = w.profile(200, w.sAt(-z), m, [0, 0]); gleich = Math.max(gleich, Math.abs(w.sAt(-z) - s), Math.abs(m.q - q.q), Math.hypot(x[0] - y[0], x[1] - y[1]), Math.abs(w.versatz(150, w.sAt(-z), m) - t)); } w.seite = 1;
    } }
  check('Am Kamm springt nichts', ds < 12 && dq < 0.05, `s höchstens ${ds.toFixed(1)} je m, Höhe ${(dq * 100).toFixed(1)} % je m, ${n} Wellen auf 9 Swells`);
  check('Jede bricht zuerst am Gipfel, und dort ist der Kamm am höchsten', erst === 0 && hoch < 0.05 * n, `${erst} und ${hoch} Ausnahmen`);
  check('Linke und Rechte sind dieselbe Welle, nur gespiegelt gerechnet', gleich < 1e-9, `höchstens ${gleich.toExponential(1)} m`);
  check('Physik und Shader lesen dieselben Zahlen', tex < 0.06, `s höchstens ${tex.toFixed(3)} daneben`);
}

if (an('sand')) {
  // Keiner der Gipfel bricht auf dem Sand. Abstand von der Lippe bis zur Wasserlinie, dort wo sie bricht, am Gipfel und an beiden Enden
  const o = { eigen: [], ende: [], andere: [], rand: [] }; for (const [k, sw] of daten.swells.entries()) { const w = welle(sw, k + 1); for (let seed = 1; seed < 6; seed++) { w.reset({ seed: seed * 50 + k });
    for (let i = 0; i < 8; i++) { const b = w.neueBahn({ n: i, set: i >> 2, breit: i % 4 === 2, zu: [false, true, 2][i % 3] }), d = (y) => w.strandFlach(y) + w.roh(y, w.ansicht(b, 1)) * WAVE.c / WAVE.peel; for (const p of b.plan.peaks) if (!p.ruht && Math.abs(p.y) < 600) { o[p.eigen ? 'eigen' : 'andere'].push(d(p.y)); o[p.eigen ? 'ende' : 'rand'].push(d(p.y - p.l.D), d(p.y + p.r.D)); } } } }
  check('Die eigene Welle bricht weit vor dem Sand, bis zum Ende', Math.min(...o.eigen) > 150 && Math.min(...o.ende) > 45, `Gipfel ${sage(o.eigen)} m davor, Enden ${sage(o.ende)} m`); check('Auch die anderen Gipfel brechen nie auf dem Sand', Math.min(...o.andere) > 80 && Math.min(...o.rand) > 50, `Gipfel ${sage(o.andere)} m davor, Enden ${sage(o.rand)} m`);
}

if (an('fahrt')) for (const st of ['leicht', 'mittel', 'schwer']) {
  const zeiten = [], G = {}; let n = 0, gut = 0, sprung = 0, rechts = [0, 0], schlecht = 1, wo = '', kurz = 99;
  for (const [k, sw] of daten.swells.entries()) { const w = welle(sw, k + 1, st === 'leicht'); let nach = null, hier = 0, da = 0; if (st !== 'mittel' && k % 2) continue;
    for (let i = 0; i < 6; i++) { const q = (i * 0.37 + k * 0.11) % 1, b = w.neueBahn({ n: i, set: i >> 2, breit: i % 4 === 2, zu: q < 0.45 ? false : q < 0.8 ? true : 2, nach }); nach = b;
      for (const seite of [1, -1]) {
        w.seite = seite; w.nimmBahn(b); w.time = w.prog = 0; w.zBreak = w.zAt(0); const s = new Surfer(w, BOARDS.shortboard, STUFEN[st]), p = new Autopilot({ cutback: i % 2 === 0 }); let e, m = 0, v = 0, a = null, zu = false;
        while (s.time < 45 && s.status === 'ride' && s.z > w.ende - 17) { if (m++ % 4 === 0) e = p.read(s, 1 / 60); w.step(DT); s.step(DT, e); zu ||= w.machtZu(s.z); const vv = Math.hypot(...s.v); if (a) sprung = Math.max(sprung, Math.hypot(...s.p.map((c, j) => c - a[j])) - Math.max(v, vv) * DT); a = [...s.p]; v = vv; }
        const ok = zu || s.z <= w.ende - 17 || (w.g - s.z) / (w.g - (w.zu ? w.zuAb : w.ende)) > 0.9; n++; da++; gut += ok; hier += ok; if (seite < 0) { rechts[0]++; rechts[1] += ok; } zeiten.push(s.time); const g = s.reason || 'Rinne'; G[g] = (G[g] || 0) + 1;
      } }
    if (hier / da < schlecht) { schlecht = hier / da; wo = `${sw.hoehe} m ${sw.periode} s ${sw.richtung}° ${sw.stand}`; } }
  check(`Auf „${st}“ kommt der Autopilot auf beiden Seiten durch`, gut / n > 0.88 && schlecht >= 0.5, `${gut} von ${n} bis zum Ende oder in den Closeout, Rechte ${rechts[1]} von ${rechts[0]}, am schlechtesten ${(schlecht * 100).toFixed(0)} % bei ${wo}, ${sage(zeiten, 1)} s`);
  check(`Auf „${st}“ springt das Brett nicht`, sprung < 0.3, `höchstens ${sprung.toFixed(2)} m`);
}

if (an('weg')) {
  // Von der Rinne zurück an den Platz, auf beiden Seiten, und dort bekommt man eine Welle
  const zurueck = [], bis = []; for (const [k, sw] of daten.swells.entries()) for (const seite of [1, -1]) {
    const w = welle(sw, k + 1), A = new Ablauf(w, new Surfer(w, BOARDS.shortboard, STUFEN.mittel)), p = A.paddler, pi = new PaddelPilot({ weg: 'aussen' }); A.start({ seed: k + 1 }); if (seite < 0) A.wende(); p.setzen(w.bankEnde - 14, 4); let t = 0, da = null;
    for (; t < 300 && A.modus === 'paddeln'; t += DT) { A.step(DT, () => pi.read(p, DT), () => ({ steer: 0 })); const z = A.platz; if (da === null && Math.abs(p.z - z.z) < 14 && Math.abs(p.e - z.e) < 8) da = t; } zurueck.push(da ?? 999); bis.push(t); }
  check('Aus der Rinne ist man in höchstens 90 s wieder am Platz, von beiden Seiten', max(zurueck) <= 90 && Math.min(...zurueck) > 18, `${sage(zurueck)} s`); check('Und bekommt dort eine Welle', bis.filter((t) => t < 180).length > 0.9 * bis.length, `nach ${sage(bis)} s`);
}

if (an('wende')) {
  // Mitten im Spiel umrechnen: Im Raum darf sich nichts bewegen, auch danach nicht. Dieselbe Runde einmal als Linke und einmal als Rechte gerechnet, mit getauschten Tasten
  const runde = (tausch) => { const w = welle(start, 3), s = new Surfer(w, BOARDS.shortboard, STUFEN.mittel), A = new Ablauf(w, s), pp = new PaddelPilot({}); A.start({ seed: 3 }); const spur = []; let q = 5, seite = 1, ruck = 0;
    const zufall = () => (q = (q * 16807) % 2147483647) / 2147483647; let tasten = { a: false, d: false, sitz: false, tauch: false, auf: false }, faehrt = { steer: 0, back: false, crouch: false };
    for (let i = 0; i < 240 * 50; i++) {
      if (tausch && tausch.includes(i)) { const p0 = [...A.wer.p], h0 = [...A.wer.h], f0 = [A.wer.f.s, A.wer.f.n[1]], b0 = A.lineup.nachbarn(A.wer.p[0]).map((n) => w.sBahn(n.bahn, 10, n.prog)); A.wende(); seite = -seite; const p1 = A.wer.p, h1 = A.wer.h; ruck = Math.max(ruck, Math.abs(p0[0] - p1[0]), Math.abs(p0[1] - p1[1]), Math.abs(p0[2] + p1[2]), Math.abs(h0[0] - h1[0]), Math.abs(h0[2] + h1[2]), Math.abs(f0[0] - A.wer.f.s), Math.abs(f0[1] - A.wer.f.n[1]), ...A.lineup.nachbarn(A.wer.p[0]).map((n, k) => Math.abs(b0[k] - w.sBahn(n.bahn, -10, n.prog)))); }
      if (i % 40 === 0) { const x = zufall(); tasten = { a: x < 0.5, d: x > 0.5, sitz: false, tauch: x > 0.97, auf: false }; faehrt = { steer: zufall() * 2 - 1, back: zufall() < 0.2, crouch: zufall() < 0.4 }; }
      A.step(DT, () => (seite > 0 ? tasten : { ...tasten, a: tasten.d, d: tasten.a }), () => ({ ...faehrt, steer: seite * faehrt.steer })); spur.push(A.wer.p[0], A.wer.p[1], seite * A.wer.p[2]); }
    return { spur, ruck, w, A }; };
  const a = runde(null), b = runde([600, 2400, 5000]), weit = max(a.spur.map((x, i) => Math.abs(x - b.spur[i])));
  check('Beim Wechsel der Seite bewegt sich im Raum nichts', b.ruck < 1e-9, `höchstens ${b.ruck.toExponential(1)} m`);
  check('Auch 50 s später liegt der Surfer noch an derselben Stelle', weit < 1e-6, `höchstens ${weit.toExponential(1)} m, drei Wechsel`);
}
if (an('wahl') || an('taste')) {
  // Beim Aufstehen die Seite wählen: mit der Taste oder mit der Richtung des Bretts. winkel: wohin er anpaddelt, + = zur bisherigen Seite. taste: a bleibt, d wechselt, halt: so lange gehalten
  const auf = (k, sw, { winkel = 0.45, taste = null, halt = 0.4, von = 1 } = {}) => {
    const w = welle(sw, k + 1), s = new Surfer(w, BOARDS.shortboard, STUFEN.mittel), A = new Ablauf(w, s), pi = new PaddelPilot({ winkel, auf: taste ? 0.12 + halt : 0.12 }), au = new Autopilot({}); A.start({ seed: 7 * k }); if (von < 0) A.wende(); const p = A.paddler, seite = w.seite; let c = { steer: 0, back: false, crouch: false }, ort = null, ruck = 0;
    for (let t = 0; t < 160 && A.modus === 'paddeln'; t += DT) { const P = pi.read(p, DT); if (taste && p.gleitT > 0.12 && pi.startet) P[taste] = true; ort = [p.p[0] + A.muster[0], p.p[1], w.seite * (p.p[2] + A.muster[1])]; A.step(DT, () => P, () => c); }
    if (A.modus !== 'ride') return null; ruck = Math.hypot(...[s.p[0] + A.muster[0], s.p[1], w.seite * (s.p[2] + A.muster[1])].map((x, i) => x - ort[i])); const neu = w.seite;
    for (let m = 0; A.modus === 'ride' && s.time < 5;) { if (A.popT <= 0 && m++ % 4 === 0) c = au.read(s, 1 / 60); A.step(DT, null, () => c); } return { bleibt: neu === seite, geklappt: !!A.geklappt, ruck, steht: A.modus === 'ride' }; };
  const S = daten.swells.map((sw, k) => [k, sw]), alle = (o) => S.map(([k, sw]) => auf(k, sw, o)).filter(Boolean), pz = (l, f) => l.filter(f).length, viel = (l) => l.length > 0.9 * S.length;
  if (an('wahl')) {
    const links = alle({}), rechts = alle({ winkel: -0.45 }), zurueck = alle({ winkel: -0.45, von: -1 }), oben = (l) => pz(l, (o) => o.steht) / l.length;
    check('Ohne Taste zählt, wohin das Brett zeigt, von beiden Seiten aus', [links, rechts, zurueck].every(viel) && links.every((o) => o.bleibt) && [...rechts, ...zurueck].every((o) => !o.bleibt), `${links.length}x geblieben, ${rechts.length + zurueck.length}x gewechselt`);
    check('Nach beiden Seiten kommt man gleich gut weg', oben(links) > 0.93 && oben(rechts) > 0.93 && oben(zurueck) > 0.93, `nach 5 s stehen noch ${pz(links, (o) => o.steht)}, ${pz(rechts, (o) => o.steht)} und ${pz(zurueck, (o) => o.steht)} von ${links.length}`);
    check('Beim Aufstehen springt nichts', max([...links, ...rechts, ...zurueck].map((o) => o.ruck)) < 0.05, `höchstens ${(100 * max([...links, ...rechts, ...zurueck].map((o) => o.ruck))).toFixed(1)} cm in einem Schritt`);
  }
  if (an('taste')) {
    // Gerade hinunter ist der schwerste Start. Wer dabei eine Taste hält, dreht das Brett beim Aufstehen herum. Wer erst auf die eine Seite paddelt und dann auf die andere will, muss unter dem Gipfel durch, das geht meist schief wie in echt
    const d = alle({ winkel: 0, taste: 'd' }), a = alle({ winkel: 0, taste: 'a' }), gegen = alle({ winkel: 0.3, taste: 'd' }), kurz = alle({ winkel: 0.3, taste: 'd', halt: 0.1 }), da = (l) => pz(l, (o) => o.steht);
    check('Die gehaltene Taste entscheidet, auch gegen die Richtung des Bretts', [d, a, gegen].every((l) => l.length > 0.8 * S.length) && [...d, ...gegen].every((o) => !o.bleibt) && a.every((o) => o.bleibt), `${d.length + gegen.length}x zur anderen Seite, ${a.length}x geblieben`);
    check('Gerade angepaddelt kommt man mit der Taste nach beiden Seiten weg', da(d) + da(a) > 0.65 * (d.length + a.length) && Math.min(da(d), da(a)) > 14, `nach 5 s stehen noch ${da(d)} von ${d.length} und ${da(a)} von ${a.length}, gegen die Richtung des Bretts ${da(gegen)} von ${gegen.length}`);
    check('Nur kurz angetippt, wie beim Paddeln, zählt nicht', viel(kurz) && kurz.every((o) => o.bleibt), `${pz(kurz, (o) => o.bleibt)} von ${kurz.length} geblieben`);
  }
}
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
