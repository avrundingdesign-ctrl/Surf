// Lässt den Autopiloten auf allen Wellen, Stufen und Höhen fahren und vergleicht die Punkte für die Bestenliste:
//   node werkzeug/beispiele.mjs             zeigt, was je Einstellung herauskommt (für BONUS in wertung.js), dazu die Höchstwerte
//   node werkzeug/beispiele.mjs schreiben   schreibt tests/surf-it-beispiele.json, dieselbe Datei gehört auch ins TRIN-Repo
import { spawn } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs';
import { Wave } from '../src/wave.js'; import { buildProfile, hoeher, leseFormen, massstab, RIESIG, tempoZu, TYPES, WAVE } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Ablauf } from '../src/ablauf.js'; import { Autopilot } from '../src/autopilot.js';
import { STUFEN, STUFEN_IDS } from '../src/stufen.js'; import { BOARDS } from '../src/boards.js'; import { SPOTS, baueSpot, verlege } from '../src/spot.js'; import { vorbereiten } from '../src/nazare.js'; import { Schlepp, ZUG } from '../src/schlepp.js'; import { TOW } from '../src/boards.js'; import { BONUS, Wertung, fahrt, noteVon, punkteVon } from '../src/wertung.js';
const DT = 1 / 240, ICH = new URL(import.meta.url).pathname, lies = (n) => readFileSync(new URL('../public/' + n, import.meta.url)), puffer = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const FAHRER = [{}, { air: false }, { cutback: false }, { tube: false }, { lo: 0.3, hi: 0.82 }], BRETTER = Object.keys(BOARDS);

function eine(w, stufe, seed, ort) {
  const brett = seed % 4 === 3 ? BRETTER[(seed >> 2) % BRETTER.length] : 'shortboard', s = new Surfer(w, BOARDS[brett], STUFEN[stufe]), A = new Ablauf(w, s), p = new Autopilot(FAHRER[seed % FAHRER.length]), W = new Wertung(); if (ort.spot === 'uebung') w.reset({ seed, laenge: 260, tempo: STUFEN[stufe].tempo }); else w.reset({ seed });
  A.stehend({ seed }); p.reset(); W.beginn(s); let i, n = 0; while (A.modus === 'ride' && s.time < 170) { if (n++ % 4 === 0) i = p.read(s, 1 / 60); A.step(DT, null, () => i); if (A.modus === 'ride') W.step(s); }
  const m = A.meldung ?? { grund: '', sturz: false }, e = W.ende(s, m); return e && fahrt(e, { ...ort, stufe, brett });
}
// Nazaré: vom Seil in die Wand, bei = Moment zum Loslassen
function amSeil(w, stufe, seed, ort, bei) {
  const s = new Surfer(w, TOW, STUFEN[stufe]), L = new Schlepp(w, s), p = new Autopilot({ air: false, cutback: false, tube: seed % 2 === 0 }), W = new Wertung(); let i = null, e = null;
  for (let n = 0; n < 240 * 90 && !e; n++) { if (n % 4 === 0 && L.modus === 'ride') i = p.read(s, 1 / 60); L.step(DT, null, () => L.vorschlag(bei) ?? i ?? { steer: 0, back: false, crouch: false }); if (L.modus === 'ride') { if (!W.lauf) W.beginn(s); W.step(s); } else if (W.lauf) { e = W.ende(s, L.meldung); break; } }
  return e && fahrt(e, { ...ort, stufe, brett: 'tow' });
}
if (process.argv[2] === 'teil') {
  const [spot, riesig] = [process.argv[3], process.argv[4] === '1'], raus = [];
  for (const stufe of STUFEN_IDS) {
    if (spot === 'uebung') { const T = riesig ? TYPES.map((T) => hoeher(T)) : TYPES; WAVE.c = riesig ? tempoZu(T.reduce((a, t) => a + t.H, 0) / T.length) : 8; const w = new Wave(buildProfile({ typen: T, L: riesig ? massstab() : 1 })); for (let seed = 1; seed <= 30; seed++) raus.push(eine(w, stufe, seed, { spot, riesig })); }
    else if (SPOTS[spot].gross) { ZUG.rechte = 0; const D = vorbereiten(JSON.parse(lies(SPOTS[spot].datei + '.json'))); for (const [k, sw] of D.swells.entries()) for (const [q, bei] of [-11, -9.5, -8].entries()) for (const t of [0, 1]) { const w = baueSpot(sw); w.reset({}); raus.push(amSeil(w, stufe, k * 6 + q * 2 + t, { spot, riesig }, bei)); } }
    else { const D = verlege(JSON.parse(lies(SPOTS[spot].datei + '.json')), SPOTS[spot]), formen = leseFormen(puffer(lies(SPOTS[spot].datei + '-formen.bin'))); for (let k = 0; k < 15; k++) { const w = baueSpot(D.swells[(k * 7) % D.swells.length], { formen, passung: SPOTS[spot].passung, plus: riesig ? RIESIG : 0 }); for (const q of [0, 1]) raus.push(eine(w, stufe, k * 2 + q + 1, { spot, riesig })); } }
  }
  process.stdout.write(JSON.stringify(raus.filter(Boolean))); process.exit(0);
}
const geht = (s, riesig) => !(riesig && SPOTS[s]?.gross), teile = ['uebung', ...Object.keys(SPOTS)].flatMap((s) => ['0', '1'].filter((r) => geht(s, r === '1')).map((r) => [s, r])), alle = [];
await Promise.all([0, 1, 2, 3].map(async () => { while (teile.length) { const t = teile.shift(); alle.push(...await new Promise((f, x) => { const p = spawn(process.execPath, [ICH, 'teil', ...t], { stdio: ['ignore', 'pipe', 'inherit'] }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', () => { try { f(JSON.parse(o)); } catch (e) { x(e); } }); })); } }));
const ohne = (f) => punkteVon(f) / BONUS.stufe[f.stufe] / (f.riesig ? BONUS.riesig : 1), q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
console.log('Punkte ohne Bonus: Mitte, beste 10 %, höchste. Dahinter die besten 10 % mit Bonus');
for (const spot of ['uebung', ...Object.keys(SPOTS)]) for (const riesig of [false, true].filter((r) => geht(spot, r))) for (const stufe of STUFEN_IDS) { const F = alle.filter((f) => f.spot === spot && f.riesig === riesig && f.stufe === stufe).sort((a, b) => ohne(a) - ohne(b)), P = F.map(ohne), m = F.map(punkteVon).sort((a, b) => a - b); console.log(`${spot.padEnd(10)} ${riesig ? 'riesig' : 'normal'} ${stufe.padEnd(6)} ${String(F.length).padStart(3)} Fahrten  ${[0.5, 0.9, 1].map((p) => Math.round(q(P, p)).toString().padStart(5)).join(' ')}   ${Math.round(q(m, 0.9)).toString().padStart(5)}`); }
const hoch = (art, feld) => Math.max(0, ...alle.flatMap((f) => f.manoever.filter((m) => m.art === art).map((m) => m[feld]))); console.log('Höchstwerte:', { zeit: Math.max(...alle.map((f) => f.zeit)), tempo: Math.max(...alle.map((f) => f.tempo)), manoever: Math.max(...alle.map((f) => f.manoever.length)), jeS: Math.max(...alle.map((f) => f.manoever.length / f.zeit)).toFixed(2), tube: hoch('tube', 'dur'), airDur: hoch('air', 'dur'), airDeg: hoch('air', 'deg'), airHoehe: hoch('air', 'height'), cutback: hoch('cutback', 'w'), slide: hoch('slide', 'deg'), turn: hoch('turn', 'druck'), closeout: [hoch('closeout', 'druck'), hoch('closeout', 'spaet')], abfahrt: [hoch('abfahrt', 'wand'), hoch('abfahrt', 'tief')] });
if (process.argv[2] === 'schreiben') {
  // Je Einstellung eine gute und eine mittlere Fahrt, zusammen alles, was vorkommen kann
  const wahl = []; for (const spot of ['uebung', ...Object.keys(SPOTS)]) for (const riesig of [false, true].filter((r) => geht(spot, r))) for (const stufe of STUFEN_IDS) { const F = alle.filter((f) => f.spot === spot && f.riesig === riesig && f.stufe === stufe).sort((a, b) => punkteVon(b) - punkteVon(a)); wahl.push(F[0], F[F.length >> 1]); }
  // Den letzten Turn auf dem Closeout macht der Autopilot nie. Eine gesetzte Fahrt, damit beide Seiten auch diese Formel prüfen
  wahl.push({ ...wahl[0], stufe: 'mittel', manoever: [...wahl[0].manoever, { art: 'closeout', t: wahl[0].zeit, druck: 13.4, spaet: 0.83 }] });
  const reihe = (o) => JSON.stringify(o); writeFileSync(new URL('../tests/surf-it-beispiele.json', import.meta.url), '[\n' + wahl.map((f) => reihe({ fahrt: f, note: noteVon(f), punkte: punkteVon(f) })).join(',\n') + '\n]\n'); console.log(wahl.length, 'Beispiele geschrieben');
}
