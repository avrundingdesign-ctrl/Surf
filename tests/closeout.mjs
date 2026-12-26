// Closeouts: Bricht das Ende wirklich auf einmal, passt alles zusammen, und hat der Fahrer seine vier Wege?
//   node tests/closeout.mjs [form|fahrt|kreislauf|tauchen|hossegor]     ohne Angabe alles
import { readFileSync } from 'node:fs';
import { Wave, WAVE, SEC_N, SEC_Z } from '../src/wave.js';
import { buildProfile, leseFormen } from '../src/profile.js';
import { Surfer } from '../src/surfer.js';
import { Autopilot, PaddelPilot } from '../src/autopilot.js';
import { Ablauf } from '../src/ablauf.js';
import { Aufnahme, Abspieler, TAKT } from '../src/aufnahme.js';
import { auspacken, packen } from '../src/paket.js';
import { Wertung, WERT } from '../src/wertung.js';
import { STUFEN } from '../src/stufen.js';
import { SPOTS, baueSpot, closeoutFuer, verlege, waehlen } from '../src/spot.js';
import * as THREE from 'three'; import { Rig } from '../src/rig.js'; import { Koerper, andersherum, eingabe } from '../src/pose.js'; import { BOARDS } from '../src/boards.js'; import { skelett } from './skelett.mjs';

const teil = process.argv[2], an = (t) => !teil || teil === t, P = buildProfile(), DT = 1 / 240, NICHTS = { a: false, d: false, sitz: false, tauch: false, auf: false }, RUHIG = { cutback: false, air: false, tube: false };
let bad = 0; const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
// Die echten Spots stellen ihr eigenes Wellentempo ein. Lief einer davor, führe die Übungswelle sonst damit weiter
const welle = (seed, st = 'mittel', anteil = 1) => { WAVE.c = 8; return new Wave(P, { seed, laenge: 260, tempo: STUFEN[st].tempo, closeout: STUFEN[st].closeout && { ...STUFEN[st].closeout, anteil } }); };
const kreis = (w, st = 'mittel', seed = 1) => { const s = new Surfer(w, undefined, STUFEN[st]), A = new Ablauf(w, s); A.stehend({ seed }); return A; };
const mittel = (a) => a.reduce((x, y) => x + y, 0) / a.length, SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const leseSpot = (ort) => { const lies = (n) => { const b = readFileSync(new URL(`../public/${n}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, S = SPOTS[ort]; return { S, spot: verlege(JSON.parse(readFileSync(new URL(`../public/${ort}.json`, import.meta.url))), S), formen: leseFormen(lies(`${ort}-formen.bin`)) }; };

if (an('form')) {
  // --- Wie oft, und immer gleich? ---
  const plan = (st, seed, anteil) => { const w = anteil === undefined ? new Wave(P, { seed, laenge: 260, tempo: STUFEN[st].tempo, closeout: STUFEN[st].closeout }) : welle(seed, st, anteil), A = new Ablauf(w, new Surfer(w)); A.start({ seed }); const o = []; for (let i = 0; i < 40; i++) { o.push(...A.lineup.wellen.filter((x) => !o.includes(x))); w.time += 90; A.lineup.planen(); } return o; };
  const teile = Object.fromEntries(['leicht', 'mittel', 'schwer'].map((st) => { const a = SEEDS.slice(0, 6).flatMap((s) => plan(st, s)); return [st, a.filter((x) => x.zu).length / a.length]; }));
  check('Auf „leicht" nie, ab „mittel" gut die Hälfte der Wellen', teile.leicht === 0 && Math.abs(teile.mittel - 0.55) < 0.06 && Math.abs(teile.schwer - 0.65) < 0.06, Object.entries(teile).map(([k, v]) => `${k} ${(v * 100).toFixed(0)} %`).join(', '));
  const flach = (a) => a.map((x) => [x.t0, x.off, x.nr, x.von, x.zu].join()).join(' '); check('Gleicher Startwert, gleiche Wellen', flach(plan('mittel', 5)) === flach(plan('mittel', 5)) && flach(plan('mittel', 5)) !== flach(plan('mittel', 6)), 'zweimal gerechnet');
  const ohneZu = (a) => a.map((x) => [x.t0, x.off, x.nr].join()).join(' '); check('Der Fahrplan der Sets ist derselbe wie ohne Closeouts', ohneZu(plan('mittel', 5, 0)) === ohneZu(plan('mittel', 5, 1)), 'Zeiten und Reihenfolge gleich');

  // --- Bricht das letzte Stück auf einmal, und ist davor und im Kanal alles wie gewohnt? ---
  const dauer = [], lang = [], normal = []; let glatt = true, davor = 0, kanal = -99, tex = 0, zAt = 0;
  for (const st of ['mittel', 'schwer']) for (const seed of SEEDS) {
    const w = welle(seed, st); w.waehle(true); const { zuAb: ab, ende } = w; lang.push(ab - ende); dauer.push((w.sAt(ab) - w.sAt(ende)) / WAVE.peel); normal.push((w.sRoh(ab) - w.sRoh(ende)) / WAVE.peel);
    for (let z = 20, alt = Infinity; z > ende - 60; z -= 0.25) { const s = w.sVon(z, true); if (!(s < alt)) glatt = false; alt = s; if (z > ab + 7) davor = Math.max(davor, Math.abs(s - w.sRoh(z))); }
    for (const p of [0, 60, 200, 400]) { w.prog = p; kanal = Math.max(kanal, w.sAt(ende - 21)); } w.prog = 30; const zb = w.zAt(0); zAt = Math.max(zAt, Math.abs(w.sAt(zb))); w.prog = 0;
    const oz = Math.round((ab - 10) / 64) * 64, a = [new Float32Array(SEC_N * 4), new Float32Array(SEC_N * 4)]; w.fill(oz, a[0], false); w.fill(oz, a[1], true);
    for (let i = 0; i < SEC_N; i += 7) { const z = oz + SEC_Z - i * 0.5; if (z > 20 || z < ende - 60) continue; tex = Math.max(tex, Math.abs(a[1][i * 4] - w.sVon(z, true)), Math.abs(a[0][i * 4] - w.sRoh(z))); }
  }
  check('Das letzte Stück bricht auf 40 bis 65 m in höchstens 1,5 s', Math.min(...lang) >= 40 && Math.max(...lang) <= 65 && Math.max(...dauer) < 1.5, `${Math.min(...lang).toFixed(0)} bis ${Math.max(...lang).toFixed(0)} m in ${Math.min(...dauer).toFixed(1)} bis ${Math.max(...dauer).toFixed(1)} s, sonst ${mittel(normal).toFixed(0)} s`);
  check('Die Lippe läuft dabei immer noch nach vorn', glatt && zAt < 0.02, 'nirgends rückwärts, Bruchstelle eindeutig'); check('Vor dem Closeout ist es dieselbe Welle', davor === 0, `${davor.toFixed(3)} m`); check('Im Kanal bricht auch der Closeout nicht weiter', kanal < -10, `s höchstens ${kanal.toFixed(0)}`);
  check('Physik und Shader bekommen dieselben Werte', tex < 0.01, `höchstens ${(tex * 100).toFixed(2)} cm auseinander`);
  { const w = welle(3); w.waehle(true); const vor = w.sVon(-150, true), n = w.S.length; w.sAt(-900); check('Weiter hinten angebaut wird an beide Fassungen', w.zu && w.bahnen[0].S.length === w.bahnen[1].S.length && w.S === w.bahnen[1].S && w.S.length > n && w.sVon(-150, true) === vor, `${n} -> ${w.S.length} Stützstellen`); }

  // --- Was man von weitem sieht, ist das, was man dann fährt ---
  let ds = 0, de = 0, paare = 0, gemischt = 0;
  for (const seed of SEEDS) { const w = welle(seed, 'mittel', 0.5), A = new Ablauf(w, new Surfer(w)); A.start({ seed }); const L = A.lineup; w.time += 25; w.step(0); L.nimm(L.wellen[0]);
    for (let k = 1; k < 4; k++) { const n = L.wellen[k], d = L.hinter(n), bild = L.nachbarn(0).find((q) => Math.abs(q.x + d) < 1e-9); if (!bild) continue; gemischt += L.bezug.zu !== n.zu; const zs = [-20, -120, w.zuAb + 10, w.zuAb - 12, w.ende + 4], sv = zs.map((z) => w.sVon(z, bild.zu) - w.prog + bild.prog), von = zs.map((z) => L.sVon(n, z)), e0 = zs.map((z) => L.eAt(-d + 40, z));
      const alt = L.bezug; L.nimm(n); zs.forEach((z, i) => { ds = Math.max(ds, Math.abs(w.sAt(z) - sv[i]), von[i] < 99 ? Math.abs(w.sAt(z) - von[i]) : 0); de = Math.max(de, Math.abs(L.eAt(40, z) - e0[i])); }); L.nimm(alt); paare++; } }
  check('Die Welle von weitem und die, die man dann fährt, brechen gleich', ds < 1e-6 && gemischt > 10, `${paare} Wechsel der Bezugswelle, ${gemischt} davon zwischen Closeout und Kanal, ${ds.toExponential(0)} m`); check('Der Ort am Riff springt beim Wechsel nicht', de < 1e-6, `${de.toExponential(0)} m`);

  // --- Echte Spots: nur, wenn sie es wollen ---
  for (const ort of ['saint-leu', 'pipeline']) { const { S, spot, formen } = leseSpot(ort), swell = waehlen(spot, S.wahl?.() ?? {}), opt = { formen, passung: S.passung }, a = baueSpot(swell, opt), b = baueSpot(swell, { ...opt, closeout: { anteil: 1, laenge: 40 } }), A = new Ablauf(a, new Surfer(a)), B = new Ablauf(b, new Surfer(b));
    check(`${S.name}: ohne Angabe kein Closeout`, !S.closeout && a.bahnen === null && !A.lineup.wellen.some((x) => x.zu) && a.typen.length === b.typen.length - 1, `${a.typen.length} Sektionstypen`);
    let gl = 0; for (let z = 0; z > b.zuAb + 6; z -= 2) gl = Math.max(gl, Math.abs(b.sVon(z, true) - (a.sRoh(z) - a.prog + b.prog))); check(`${S.name}: mit Angabe macht das Ende zu, davor bleibt es dieselbe Welle`, B.lineup.wellen.every((x) => x.zu) && (b.sVon(b.zuAb, true) - b.sVon(b.ende, true)) / WAVE.peel < 1.5 && gl < 1e-9, `${(b.zuAb - b.ende).toFixed(0)} m in ${((b.sVon(b.zuAb, true) - b.sVon(b.ende, true)) / WAVE.peel).toFixed(1)} s`); }
}

// Fährt bis ans Ende. eingabe(s, t): was der Fahrer ab dem Closeout tut, sonst der Autopilot
function fahre(seed, st, schluss, eingabe) {
  const w = welle(seed, st); w.waehle(true); const s = new Surfer(w, undefined, STUFEN[st]), a = new Autopilot({ ...RUHIG, schluss }), W = new Wertung(); W.beginn(s); let i, n = 0, da = null; const lippe = { zeit: 0, tief: 0, hoch: 0 };
  while (s.time < 90 && s.status === 'ride' && s.z > w.ende - 17) { if (n++ % 4 === 0) { if (da === null && w.machtZu(s.z)) da = s.time; i = da !== null && eingabe ? { steer: 0, back: false, crouch: false, ...eingabe(s) } : a.read(s, 1 / 60); } w.step(DT); s.step(DT, i); W.step(s);
    if (s.auf && s.auf.t > s.auf.dauer + 0.02 && !s.auf.T) { const q = w.ueberall(...s.p); lippe.zeit += DT; lippe[q.nass ? 'tief' : 'hoch'] = Math.max(lippe[q.nass ? 'tief' : 'hoch'], q.weit); if (s.u < P.uTip) lippe.tief = 9; } }
  const grund = s.status === 'ride' ? 'Kanal' : s.reason; return { da, lippe, grund, sturz: s.status !== 'ride' && !s.sanft, seit: s.time - da, note: W.ende(s, { grund, sturz: s.status !== 'ride' && !s.sanft }) };
}
if (an('fahrt')) for (const st of ['mittel', 'schwer']) {
  const viele = Array.from({ length: 30 }, (_, i) => i + 1), F = { raus: viele.map((n) => fahre(n, st, 'raus')), turn: viele.map((n) => fahre(n, st, 'turn')), treiben: viele.map((n) => fahre(n, st, null, () => ({}))) }, da = Object.fromEntries(Object.entries(F).map(([k, a]) => [k, a.filter((f) => f.da !== null)]));
  const teil = (k, f) => da[k].filter(f).length / da[k].length, pro = (x) => `${(x * 100).toFixed(0)} %`, gr = (k) => { const g = {}; for (const f of da[k]) g[f.grund] = (g[f.grund] ?? 0) + 1; return Object.entries(g).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${n}x ${t}`).join(', '); };
  check(`${st}: rechtzeitig zum Strand gedreht kommt man meist ohne Sturz heraus`, teil('raus', (f) => !f.sturz) > 0.55 && teil('raus', (f) => f.grund.includes('vorn raus')) > 0.4, `${pro(teil('raus', (f) => !f.sturz))}: ${gr('raus')}`);
  const mit = da.turn.filter((f) => f.grund === 'Letzter Turn auf dem Closeout'); check(`${st}: ein letzter Turn an der fallenden Lippe ist zu schaffen`, mit.length / da.turn.length > 0.3, `${mit.length} von ${da.turn.length}: ${gr('turn')}`);
  const auf = mit.map((f) => f.lippe).filter((l) => l.zeit > 0.05); check(`${st}: Dabei liegt das Brett auf der Lippe und hängt nicht darunter`, auf.length > 0.5 * mit.length && auf.every((l) => l.tief < 0.12 && l.hoch < 0.2), `im Mittel ${mittel(auf.map((l) => l.zeit)).toFixed(1)} s, höchstens ${(100 * Math.max(...auf.map((l) => l.tief))).toFixed(0)} cm eingetaucht und ${(100 * Math.max(...auf.map((l) => l.hoch))).toFixed(0)} cm darüber`);
  check(`${st}: er zählt genau einmal, und zwar als Closeout`, mit.every((f) => f.note.manoever.filter((m) => m.art === 'closeout').length === 1 && !f.note.manoever.some((m) => m.art === 'turn' && Math.abs(m.t - f.note.manoever.find((x) => x.art === 'closeout').t) < 0.6)), `${mit[0].note.manoever.find((m) => m.art === 'closeout').wert.toFixed(1)} Punkte wert`);
  check(`${st}: wer nichts tut, wird oft erwischt und bekommt keinen Turn geschenkt`, teil('treiben', (f) => f.sturz) > (st === 'mittel' ? 0.6 : 0.35) && !gr('treiben').includes('Letzter Turn'), `${pro(teil('treiben', (f) => f.sturz))}: ${gr('treiben')}`);
  check(`${st}: Man hat Zeit, es kommen zu sehen`, mittel(da.treiben.map((f) => f.seit)) > 3, `im Mittel ${mittel(da.treiben.map((f) => f.seit)).toFixed(1)} s zwischen dem Anfang des Stücks und dem Ende der Fahrt`);
}
if (an('fahrt')) check('Je später der Turn, desto mehr zählt er, und mehr als ein gewöhnlicher', WERT.closeout({ druck: 10, spaet: 1 }) > WERT.closeout({ druck: 10, spaet: 0 }) && WERT.closeout({ druck: 8, spaet: 0 }) > WERT.turn({ druck: 16 }), `${WERT.closeout({ druck: 8, spaet: 0 }).toFixed(1)} bis ${WERT.closeout({ druck: 16, spaet: 1 }).toFixed(1)}, Turn höchstens ${WERT.turn({ druck: 16 }).toFixed(1)}`);

if (an('kreislauf')) {
  // --- Bis ans Ende fahren, hinlegen, zurückpaddeln ---
  const lauf = (seed, anteil, weg, schluss) => { const w = welle(seed, 'mittel', anteil), A = kreis(w, 'mittel', seed), pi = new PaddelPilot({ weg }), au = new Autopilot({ ...RUHIG, schluss }), p = A.paddler; let ab = null, alt = null, ev = null, schritt = 0, mit = false, t = 0;
    for (; t < 300; t += DT) { A.step(DT, () => pi.read(p, DT), () => au.read(A.surfer, DT)); const q = A.wer, o = [q.p[0] + A.muster[0], q.p[1], q.p[2] + A.muster[1]]; if (alt && (ab === null || t - ab < 8) && !(A.modus === 'paddeln' && p.zustand === 'unten')) schritt = Math.max(schritt, Math.hypot(...o.map((x, k) => x - alt[k]))); alt = o;
      if (A.modus === 'ride') continue; if (ab === null) { if (A.surfer.z > w.zuAb + 3) return null; ab = t; } if (p.event !== ev) { ev = p.event; if (ev?.sturz && t - ab < 6 && !A.meldung.sturz) mit = true; } if (p.z > -14) return { t: t - ab, schritt, mit, sauber: !A.meldung.sturz }; }
    return { t: 300, schritt, mit, sauber: !A.meldung?.sturz }; };
  const reihe = (...a) => SEEDS.slice(0, 10).map((n) => lauf(n, ...a)).filter(Boolean), K = reihe(0, 'aussen', 'turn'), aussen = reihe(1, 'aussen', 'turn'), innen = reihe(1, 'innen', 'raus'), alle = [...aussen, ...innen], T = (a) => a.map((r) => r.t.toFixed(0)).sort((x, y) => x - y).join(' ');
  check('Rückweg nach einem Closeout klappt außen und innen', alle.length > 14 && alle.every((r) => r.t < 150) && mittel(alle.map((r) => r.t)) < 105, `außen ${T(aussen)}, innen ${T(innen)} s, aus dem Kanal ${T(K)} s`);
  check('Wer sauber herauskommt, wird nicht gleich danach mitgerissen', !alle.some((r) => r.mit) && alle.some((r) => r.sauber), `${alle.filter((r) => r.sauber).length} von ${alle.length} sauber`); check('Kein Sprung beim Hinlegen im Closeout', alle.every((r) => r.schritt < 0.4), `größter Schritt ${Math.max(...alle.map((r) => r.schritt)).toFixed(2)} m`);

  // --- Aufnahme und Wiederholung ---
  const w = welle(5), A = kreis(w, 'mittel', 5), au = new Autopilot({ ...RUHIG, schluss: 'turn' }), auf = new Aufnahme(w, A.surfer), orte = []; let c; for (let i = 0; A.modus === 'ride'; i++) { A.step(DT, () => NICHTS, () => (c = au.read(A.surfer, DT))); if (i % 4 === 0 && A.modus === 'ride') { auf.nimm(A.surfer, c); orte.push([A.surfer.f.s, ...A.surfer.p]); } }
  A.lineup.wellen[1].zu = false; A.lineup.nimm(A.lineup.wellen[1]); const stand = () => JSON.stringify([w.zu, w.prog, w.zBreak, w.sAt(w.zuAb - 20), w.sec.length]), vor = stand(), sp = new Abspieler(w); sp.start(auf); let weit = 0; for (let i = 0; i < orte.length - 1; i++) { const g = sp.geist, o = orte[i]; auf.stelle(i * TAKT, g); weit = Math.max(weit, Math.abs(g.f.s - o[0]), Math.hypot(g.p[0] - o[1], g.p[1] - o[2], g.p[2] - o[3])); }
  const imFilm = w.zu; sp.stop(); check('Die Wiederholung zeigt den Closeout genauso', imFilm && weit < 1e-6 && auf.dauer > 20, `${auf.dauer.toFixed(0)} s, höchstens ${weit.toExponential(0)} m daneben`); check('Danach geht es auf der nächsten Welle weiter, die nicht zumacht', stand() === vor && !w.zu, 'Zustand unverändert');
  const text = await packen(auf), b = await auspacken(text), v = welle(99, 'mittel', 0.5), sp2 = new Abspieler(v); kreis(v); sp2.start(Object.assign(b, { wave: v, brett: auf.brett })); weit = 0; for (let i = 0; i < orte.length - 1; i += 3) { b.stelle(i * TAKT, sp2.geist); weit = Math.max(weit, Math.abs(sp2.geist.f.s - orte[i][0])); } sp2.stop();
  check('Auch verkleinert und auf einer fremden Welle abgespielt', text.length < 120e3 && weit < 0.05, `${(text.length / 1024).toFixed(0)} KB, s höchstens ${(weit * 100).toFixed(1)} cm daneben`);
  // Fahrten aus der Zeit vor den Closeouts haben die neuen Angaben nicht
  const alt = new Wave(P, { seed: 8, laenge: 260 }), wie = alt.sAt(-120), lage = Object.fromEntries(Object.entries(alt).filter(([k]) => !['P', 'typen', 'wind', 'muster', 'time', 'prog', 'zBreak', 'bahnen', 'zu', 'closeout', 'zuAb', 'zuMass'].includes(k))); v.waehle(true); const sp3 = new Abspieler(v); sp3.start({ welle: lage, brett: auf.brett, dauer: 1 }); const pr = v.prog; v.prog = alt.prog; const s8 = v.sAt(-120); v.prog = pr; sp3.stop();
  check('Alte Aufnahmen ohne Closeout laufen weiter', Math.abs(s8 - wie) < 1e-9 && v.zu && v.bahnen, 'gleiche Welle wie damals');
}
// --- Durchtauchen: Strg neu gedrückt, kopfüber in die Wand und hinter der Welle wieder hoch ---
if (an('tauchen')) {
  const DURCH = 'Unter der Welle durchgetaucht', H = leseSpot('hossegor'), hoss = (sw, anteil = 1) => (seed) => { const w = baueSpot(sw, { formen: H.formen, passung: H.S.passung, rinne: H.S.rinne, closeout: closeoutFuer(H.S, sw, false, anteil) }); w.reset({ seed }); return w; }, start = waehlen(H.spot, H.S.vorgabe), viele = Array.from({ length: 24 }, (_, i) => i + 1), pz = (x) => `${(100 * x).toFixed(0)} %`;
  // Welle und Ablauf sind viele MB groß. Nur mit ganz bleiben sie am Ergebnis hängen, sonst laufen bei einigen Hundert Fahrten 8 GB voll
  // Fährt mit dem Autopiloten in den Closeout und dann mit tu(s, weiter, da) weiter. da: Sekunden seit dem Anfang des Stücks. Danach noch nach Sekunden im Wasser
  const los = (bau, seed, { st = 'mittel', ab = -4.5, schluss = 'durch', tu = null, nach = 0, je = null, brett = BOARDS.shortboard, paddeln = () => NICHTS, zu = true, ganz = false } = {}) => {
    const w = bau(seed), A = kreis(w, st, seed), s = A.surfer, a = new Autopilot({ ...RUHIG, schluss, ab }), o = { A, w, druck: null, sprung: null, da: null, aus: null, mit: '', luft: 0, flach: 9 }; A.setBoard(brett); if (w.zu !== zu) w.waehle(zu); let c = { steer: 0, back: false, crouch: false }, ev = null;
    for (let n = 0, t = 0; t < 260; n++, t += DT) { if (n % 4 === 0 && A.modus === 'ride') { if (o.da === null && w.machtZu(s.z)) o.da = t; const alt = c.crouch; c = a.read(s, 1 / 60); if (tu && (o.da !== null || !zu)) c = tu(s, c, t - (o.da ?? 0)); if (c.crouch && !alt && o.druck === null && w.machtZu(s.z) && s.f.s > -7.8 * w.Z && !s.air) { o.druck = s.f.s / w.Z; o.frei = s.p[0] / w.L; o.fertig = s.nachT > 0; } }
      A.step(DT, () => paddeln(A.paddler), () => c); if (s.tief > 0 && o.sprung === null) { o.sprung = t; o.zeit = s.time; } if (s.durch?.nass > 0.12 && A.modus === 'ride') { const q = w.ueberall(...s.durch.kopf); if (!q.nass) o.luft = Math.max(o.luft, q.weit); else if (s.durch.nass > 0.4) o.flach = Math.min(o.flach, q.weit); }
      if (n % 4 === 3) je?.(o, t, c); if (A.modus === 'ride') continue; if (o.aus === null) { o.aus = t; ev = A.paddler.event; } if (A.paddler.event !== ev) { ev = A.paddler.event; if (ev?.sturz) o.mit = ev.text; } if (t - o.aus >= (typeof nach === 'function' ? (nach(A) ? 0 : 1e9) : nach)) { o.rueck = t - o.aus; break; } }
    o.grund = A.meldung?.grund; o.sturz = A.meldung?.sturz; o.liegt = A.paddler.zustand === 'liegen'; if (!ganz) o.A = o.w = null; return o; };
  const orte = [['Übungswelle mittel', (n) => welle(n), 'mittel'], ['Übungswelle schwer', (n) => welle(n, 'schwer'), 'schwer'], ['Hossegor', hoss(start), 'mittel']];
  for (const [name, bau, st] of orte) {
    // Im Fenster heißt: Wer weiter vor dem Kamm steht, muss früher drücken (tauchX und tauchJe in surfer.js), 0,7 m vor der Grenze. Wessen letzter Turn schon zählt, der ist fertig
    const alle = [-7.4, -5.5, -3.5, -1.8].flatMap((ab) => viele.map((n) => los(bau, n, { st, ab, nach: 4 }))).filter((o) => o.druck !== null && !o.fertig && o.druck < -1.5 - 0.8 * Math.max(0, o.frei - 1.2)), d = alle.filter((o) => o.grund === DURCH);
    check(`${name}: im Fenster gedrückt taucht man durch und wird danach nicht mitgerissen`, alle.length > 60 && d.length > 0.95 * alle.length && d.every((o) => !o.sturz && !o.mit && o.liegt), `${d.length} von ${alle.length}, gedrückt ${Math.min(...alle.map((o) => o.druck)).toFixed(1)} bis ${Math.max(...alle.map((o) => o.druck)).toFixed(1)} m vor dem Einschlag, unten ${Math.min(...d.map((o) => o.aus - o.sprung)).toFixed(1)} bis ${Math.max(...d.map((o) => o.aus - o.sprung)).toFixed(1)} s`);
    check(`${name}: dabei ist der Kopf wirklich im Wasser`, d.every((o) => o.luft < 0.1 && o.flach > 0.4), `höchstens ${(100 * Math.max(...d.map((o) => o.luft))).toFixed(0)} cm heraus, mindestens ${Math.min(...d.map((o) => o.flach)).toFixed(1)} m darunter`);
    const spaet = viele.map((n) => los(bau, n, { st, ab: -0.6 })).filter((o) => o.druck !== null); check(`${name}: zu spät gedrückt taucht niemand mehr durch`, spaet.length > 5 && spaet.every((o) => o.grund !== DURCH && o.sprung === null), `${spaet.filter((o) => o.sturz).length} von ${spaet.length} erwischt`);
    // Nur ein neuer Druck zählt, und die anderen Griffe bleiben, was sie sind
    const nie = (tu, opt, b = bau) => viele.map((n) => los(b, n, { st, tu, ...opt })), kein = (l) => l.every((o) => o.sprung === null && o.grund !== DURCH), puls = (s, t) => t % 0.5 < 0.25;
    // Gehalten heißt: vor dem Fenster gedrückt. Wer erst mitten darin am Closeout ankommt, drückt wirklich neu
    const halten = nie((s) => ({ steer: 0, back: false, crouch: true })).filter((o) => o.druck === null), stall = nie((s, c, t) => ({ steer: 0, back: true, crouch: puls(s, t) })), hoch = nie((s, c, t) => ({ steer: -1, back: false, crouch: puls(s, t) })), frueh = nie((s, c, t) => ({ ...c, crouch: s.f.s < -8.2 * s.wave.Z && puls(s, t) })), ohne = nie((s, c, t) => ({ ...c, crouch: puls(s, t) }), { zu: false }, name === 'Hossegor' ? hoss(start, 0) : bau);      // dort hat jede Welle ihre eigene Bahn, ohne Closeout heißt: keine im Plan
    check(`${name}: gehaltenes Strg, Strg + S, Strg + A, zu früh oder ohne Closeout löst nichts aus`, [halten, stall, hoch, frueh, ohne].every(kein) && halten.length > 12 && halten.some((o) => o.sturz), `je ${halten.length} bis ${viele.length} Fahrten, gehalten: ${halten.filter((o) => o.sturz).length}x erwischt`);
  }

  // Auge, Blick, Brett und Gelenke von Bild zu Bild. Schon beim Fahren sind es bis zu 0,2 m
  // vorn: 1 = Gesicht zur Welle, -1 = Rücken zur Welle, siehe figur.js
  const bild = (vorn) => { const { wurzel, auge } = skelett(), rig = new Rig(new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), new THREE.Group()), k = new Koerper(wurzel, auge); k.setBrett(BOARDS.shortboard); rig.reset(); rig.vorn = vorn; return { rig, k, stelle(see, s, p, c, w, m, z) { const oz = Math.round(z / 64) * 64; if (see) rig.paddeln(1 / 60, p, {}, oz, w.time, m); else rig.update(1 / 60, s, c, oz, w.time, null, m); const e = eingabe(rig, see, s, p, w.time); k.update(1 / 60, vorn < 0 ? andersherum(e) : e); const d = new THREE.Vector3(), o = { Auge: rig.cam.position.clone(), Brett: new THREE.Vector3().setFromMatrixPosition(rig.board.matrix) }; rig.cam.getWorldDirection(d); for (const b of ['pelvis', 'spine_03', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'calf_l', 'calf_r', 'lowerarm_l', 'lowerarm_r']) { o[b] = k.b[b].p.clone(); o[b].x *= vorn; o[b].applyMatrix4(rig.leib); } if (s.tief > 0.3 && !see) o.bauch = new THREE.Vector3(0, 0, 1).applyQuaternion(k.b.spine_03.d).setX(new THREE.Vector3(0, 0, 1).applyQuaternion(k.b.spine_03.d).x * vorn).transformDirection(rig.leib).y; for (const x of Object.values(o)) if (x.isVector3) { x.x += m[0]; x.z += oz + m[1]; } o.Blick = d; return o; } }; };
  for (const vorn of [1, -1]) { const max = {}, wie = vorn > 0 ? 'Gesicht zur Welle' : 'Rücken zur Welle'; let bauch = -9, bilder = 0, daneben = 0, laenge = 0, streck = 9; for (const [, bau, st] of orte) for (const n of [2, 6, 8, 11, 12]) { let alt = null, B = null, vor = null, auf = null, soll = []; const o = los(bau, n, { st, ab: [-6, -4.5, -3, -2][n % 4], nach: 1.5, ganz: true, je: (o, t, c) => {
      const { A, w } = o, s = A.surfer; auf ??= new Aufnahme(w, s); B ??= bild(vorn); if (A.sprung) { B.rig.schieben(A.sprung); A.sprung = 0; alt = null; } const see = A.modus === 'paddeln', q = B.stelle(see, s, A.paddler, c, w, A.muster, A.wer.z); if (!see) { auf.nimm(s, c); soll.push(q); }
      if (q.bauch !== undefined) { bauch = Math.max(bauch, q.bauch); delete q.bauch; } if (o.sprung !== null && alt) { bilder++; for (const [b, x] of Object.entries(q)) { const e = x.distanceTo(alt[b]); if (!(e <= (max[b] ?? 0))) max[b] = e; } if (!see && s.tief > 0.11) streck = Math.min(streck, B.k.b.foot_l.p.distanceTo(B.k.b.hand_l.p)); } alt = q; } });
    // Dieselbe Fahrt aus der Aufnahme: Körper, Brett und Kamera an derselben Stelle
    const sp = new Abspieler(o.w), F = bild(vorn); sp.start(auf); soll.forEach((x, i) => { const b = auf.stelle(i * TAKT, sp.geist), q = F.stelle(false, sp.geist, null, b.eingabe, o.w, b.muster, sp.geist.z); delete q.bauch; if (sp.geist.tief > 0) { laenge++; for (const [k, y] of Object.entries(q)) { const e = y.distanceTo(x[k]); if (!(e <= daneben)) daneben = e; } } }); sp.stop(); }
  const { Brett, Blick, ...rest } = max, gr = Object.entries(rest).sort((a, b) => b[1] - a[1])[0]; check(`${wie}: Kein Sprung von Körper und Kamera, vom Absprung bis zum Auftauchen`, bilder > 1500 && gr[1] < 0.34 && rest.Auge < 0.27 && Blick < 0.25 && Brett < 0.6, `je Bild höchstens Auge ${(100 * rest.Auge).toFixed(0)} cm, ${gr[0]} ${(100 * gr[1]).toFixed(0)} cm, Blick ${(57.3 * Blick).toFixed(0)} Grad, Brett an der Leash ${(100 * Brett).toFixed(0)} cm`);
  check(`${wie}: Er taucht gestreckt ein, die Arme voraus, den Bauch nach unten`, streck > 1.6 && bauch < -0.5, `Hand bis Fuß mindestens ${streck.toFixed(2)} m, Bauch ${bauch.toFixed(2)} (-1 = ganz unten)`); check(`${wie}: Die Wiederholung zeigt denselben Sprung`, laenge > 800 && daneben < 1e-3, `${laenge} Bilder, höchstens ${daneben.toExponential(0)} m daneben`); }

  // Wertung: kein Sturz, und nach dem Absprung kommt nichts mehr dazu
  let gleich = 0; for (const n of viele.slice(0, 10)) { const W = new Wertung(), V = new Wertung(); let v = null; const o = los((k) => welle(k), n, { ganz: true, je: (o) => { const s = o.A.surfer; if (!W.lauf && !v) { W.beginn(s); V.beginn(s); } if (o.A.modus !== 'ride') return; W.step(s); if (o.sprung === null) V.step(s); else v ??= V.ende(s, {}); } }), w = W.ende(o.A.surfer, { grund: o.grund, sturz: o.sturz }); gleich += o.grund !== DURCH || (w.note === v.note && w.zeit === v.zeit && !w.sturz && w.manoever.length === v.manoever.length && w.note > 0); } check('Die Punkte der Welle bleiben, dazu kommt nichts', gleich === 10, `${gleich} von 10 Wellen`);

  // Zurück ins Line-up: durchgetaucht gegen erwischt
  for (const [name, bau] of [orte[0], orte[2]]) { const pi = new PaddelPilot({}), rueck = (opt) => viele.slice(0, 8).map((n) => { pi.reset(); return los(bau, n, { ...opt, paddeln: (p) => pi.read(p, DT), nach: (A) => A.paddler.z > -14 && Math.abs(A.paddler.e - A.eStart) < 7 }); }), a = rueck({}).filter((o) => o.grund === DURCH), b = rueck({ schluss: null, tu: () => ({ steer: 0, back: false, crouch: true }) }).filter((o) => o.sturz), T = (l) => mittel(l.map((o) => o.rueck));
    check(`${name}: der Rückweg ist kürzer als nach einem Sturz`, a.length > 4 && b.length > 2 && T(a) < T(b) - 3, `durchgetaucht ${T(a).toFixed(0)} s, erwischt ${T(b).toFixed(0)} s`); }
}
// Beachbreak: Hier gehört der Closeout zum Spot, auf jeder Stufe. Wie oft, haben wir gesetzt
if (an('hossegor')) {
  const { S, spot, formen } = leseSpot('hossegor'), bau = (sw, leicht = false, anteil = null) => baueSpot(sw, { formen, passung: S.passung, rinne: S.rinne, closeout: closeoutFuer(S, sw, leicht, anteil) }), pz = (x) => `${(100 * x).toFixed(0)} %`;
  const plan = (sw, leicht) => { let zu = 0, n = 0; const w = bau(sw, leicht); for (const k of SEEDS.slice(0, 4)) { const seed = 100 * spot.swells.indexOf(sw) + k, A = new Ablauf(w, new Surfer(w)), da = new Set(); w.reset({ seed }); A.start({ seed }); for (let i = 0; i < 12; i++) { for (const x of A.lineup.wellen) if (!x.zwischen && !da.has(x)) { da.add(x); n++; zu += !!x.zu; } w.time += 90; A.lineup.planen(); } } return [zu, n]; };
  const teil = (l, leicht) => { const [a, b] = l.map((s) => plan(s, leicht)).reduce((x, y) => [x[0] + y[0], x[1] + y[1]]); return a / b; }, D = spot.swells, start = waehlen(spot, S.vorgabe), alle = teil(D), leicht = teil(D, true);
  check('Hossegor: gut jede zweite Welle macht zu, auf „leicht“ jede dritte', Math.abs(alle - 0.6) < 0.05 && Math.abs(leicht - 0.36) < 0.05, `${pz(alle)}, leicht ${pz(leicht)}, am Startswell ${pz(teil([start]))}`);
  // Jede Welle hat ihre eigene Bahn (gipfel.js): je Swell acht Stück, spät und früh, auf beiden Seiten nachgemessen
  const messe = (zu) => D.flatMap((sw, k) => { const w = bau(sw, false, 1); w.reset({ seed: k + 1 }); return Array.from({ length: 8 }, (_, n) => { const a = w.ansicht(w.neueBahn({ n, set: n >> 2, zu }), 1), t = (w.roh(a.zuAb, a) - w.roh(a.ende, a)) / WAVE.peel, lang = a.zuAb - a.ende; return { lang, t, sonst: lang * w.kM / WAVE.peel, frei: a.g - a.zuAb, ab: (a.g - a.zuAb) / (a.g - a.ende) }; }); });
  const spaet = messe(true), frueh = messe(2), von = (l, k, n = 0) => `${Math.min(...l.map((m) => m[k])).toFixed(n)} bis ${Math.max(...l.map((m) => m[k])).toFixed(n)}`;
  check('Das letzte Stück bricht auf einmal, davor bleibt Welle zum Fahren', spaet.every((m) => m.t < 1.6 && m.t < 0.55 * m.sonst && m.ab > 0.5 && m.lang >= 10), `${von(spaet, 'lang')} m in ${von(spaet, 't', 1)} s, sonst ${von(spaet, 'sonst', 1)} s`);
  // Closeouts gibt es an zwei Stellen: am Ende und schon mitten in der Welle. Wie weit vor dem Sand, prüft gipfel.mjs sand
  const arten = { false: 0, true: 0, 2: 0 }; for (const sw of D) { const w = bau(sw), A = new Ablauf(w, new Surfer(w)); for (const k of SEEDS.slice(0, 6)) { A.start({ seed: 100 * D.indexOf(sw) + k }); for (const x of A.lineup.wellen) if (!x.zwischen) arten[x.zu]++; } }
  const alleW = arten.false + arten.true + arten[2]; check('Manche Wellen machen schon mitten auf der Strecke zu, nicht erst am Ende', frueh.every((m) => m.ab > 0.25 && m.ab < 0.8 && m.t < 2 && m.frei >= 28) && mittel(frueh.map((m) => m.ab)) < mittel(spaet.map((m) => m.ab)) - 0.12 && arten[2] / alleW > 0.18 && arten[2] / alleW < 0.36, `früh ab ${pz(mittel(frueh.map((m) => m.ab)))} der Strecke in ${von(frueh, 't', 1)} s, spät ab ${pz(mittel(spaet.map((m) => m.ab)))}. Von ${alleW} Wellen ${pz(arten[2] / alleW)} früh, ${pz(arten.true / alleW)} spät`);
  // fahren, hinlegen, durch die Rinne zurück
  const lauf = (sw, seed, schluss) => { const w = bau(sw, false, 1); w.reset({ seed }); const A = new Ablauf(w, new Surfer(w, undefined, STUFEN.mittel)), pi = new PaddelPilot({}), au = new Autopilot({ ...RUHIG, schluss }), p = A.paddler; A.stehend({ seed }); let alt = null, m = 0, ab = null, grund = '', gut = true, t = 0;
    for (; t < 260; t += DT) { A.step(DT, () => pi.read(p, DT), () => au.read(A.surfer, DT)); const q = A.wer, o = [q.p[0] + A.muster[0], q.p[1], q.p[2] + A.muster[1]]; if (alt && !(A.modus === 'paddeln' && p.zustand === 'unten')) m = Math.max(m, Math.hypot(...o.map((x, k) => x - alt[k]))); alt = o; gut &&= o.every(Number.isFinite); if (A.modus === 'ride') continue; if (ab === null) { ab = t; grund = A.meldung.grund; } if (Math.abs(p.z - A.platz.z) < 14 && Math.abs(p.e - A.platz.e) < 8) break; }
    return { t: t - ab, m, gut, grund, sturz: A.meldung.sturz }; };
  const F = D.flatMap((sw, i) => [lauf(sw, i + 1, 'turn'), lauf(sw, i + 1, 'raus')]), sauber = F.filter((f) => !f.sturz).length, g = {}; for (const f of F) g[f.grund] = (g[f.grund] ?? 0) + 1;
  check('Auf jedem Swell gefahren, hingelegt und wieder draußen, ohne Sprung', F.every((f) => f.gut && f.m < 0.4 && f.t < 200), `zurück in ${Math.min(...F.map((f) => f.t)).toFixed(0)} bis ${Math.max(...F.map((f) => f.t)).toFixed(0)} s, größter Schritt ${Math.max(...F.map((f) => f.m)).toFixed(2)} m`);
  check('Man kommt auch hier heil heraus', sauber / F.length > 0.4, `${sauber} von ${F.length}: ${Object.entries(g).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}x ${k}`).join(', ')}`);
}
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
