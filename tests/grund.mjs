// node tests/grund.mjs [saint-leu|pipeline|rest]     Der Meeresboden fürs Tauchen: Tiefe an jedem Spot, bei jedem Swell und Wasserstand, dazu die Dateien aus kueste/riff.py
import { readFileSync, existsSync } from 'node:fs';
import { WAVE, buildProfile } from '../src/profile.js'; import { Wave } from '../src/wave.js'; import { Lineup } from '../src/lineup.js'; import { SPOTS, baueSpot, closeoutFuer, verlege, wellentempo } from '../src/spot.js';
import { FLACH, Tiefe, leseGrund, mittlerer } from '../src/tiefe.js'; import { GRUND, leseRiff } from '../src/riff.js';
const pfad = (n) => new URL('../public/' + n, import.meta.url), datei = (n) => { const b = readFileSync(pfad(n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
let bad = 0; const check = (n, ok, info = '') => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${n}  (${info})`); if (!ok) bad++; }, m1 = (x) => x.toFixed(1).replace('.', ',');
const Z = [-8, -25, -45, -70], E = [-60, -30, -12, 0, 12, 30, 60], AUGE = 0.64, BRETT = 1.0;      // tiefer kommen Auge und Brettspitze beim Duckdive nie (tauchgang.js, geprüft in tauchgang.mjs)

// Ist die Tiefe überall sinnvoll und ohne Sprung? Gibt die Tiefe an der Bruchlinie zurück
function pruefe(T) {
  let heil = true, min = 99, max = 0, sprung = 0, mitte = 0; for (const z of Z) { const a = T.reihe(z), b = T.reihe(z - 0.5); for (const e of E) { const t = a(e); heil &&= Number.isFinite(t); min = Math.min(min, t); max = Math.max(max, t); sprung = Math.max(sprung, Math.abs(a(e + 0.5) - t), Math.abs(b(e) - t)); } mitte += a(6) / Z.length; }
  return { heil: heil && min >= FLACH - 1e-9 && max < 15, min, max, sprung, mitte };
}
const NUR = process.argv[2], will = (id) => !NUR || (NUR === 'rest' ? !['saint-leu', 'pipeline'].includes(id) : NUR === id);      // in Teilen, damit sie nebeneinander laufen können
if (will('uebung')) { const w = new Wave(buildProfile({})), L = new Lineup(w); L.reset({ seed: 1 }); const r = pruefe(new Tiefe(w)); check('Übungswelle', r.heil && r.sprung < 0.3, `${m1(r.mitte)} m tief, wo sie bricht`);
  const f = L.eAt(3, -20), t0 = w.time; w.step(0.5); check('Ein Punkt am Grund bleibt an seinem Platz, während die Welle weiterläuft', Math.abs(L.eAt(3 - WAVE.c * 0.5, -20) - f) < 0.05, `${(L.eAt(3 - WAVE.c * 0.5, -20) - f).toFixed(3)} m nach ${w.time - t0} s`); }

for (const id of Object.keys(SPOTS)) {
  const ort = SPOTS[id]; if (!will(id)) continue; if (ort.gross) { check('Nazaré hat keinen Meeresboden, dort taucht man nicht', !GRUND[id]); continue; }
  const daten = verlege(JSON.parse(readFileSync(pfad(ort.datei + '.json'), 'utf8')), ort), g = GRUND[id].grund ? leseGrund(datei(GRUND[id].grund)) : null, je = new Map(); let schlecht = [], sprung = 0;
  for (const swell of daten.swells) {
    WAVE.c = wellentempo(swell); const wave = baueSpot(swell, { passung: ort.passung, closeout: closeoutFuer(ort, swell), rinne: ort.rinne }), T = new Tiefe(wave, { ort, daten, swell }, g), r = pruefe(T); if (!r.heil) schlecht.push(swell); sprung = Math.max(sprung, r.sprung);
    const k = [swell.hoehe, swell.periode, swell.richtung].join(); je.set(k, [...(je.get(k) ?? []), [swell.stand, r.mitte]]);
  }
  check(`${ort.name}: ${daten.swells.length} Swells`, !schlecht.length && sprung < 1.2, `überall mindestens ${m1(FLACH)} m, größte Stufe auf 0,5 m: ${m1(sprung)} m`);
  // Ebbe: das Riff ist näher. Der Unterschied ist der echte Tidenhub, außer wo die Grenze FLACH greift
  let hub = 0, n = 0, richtig = true; for (const a of je.values()) { a.sort((x, y) => x[0] - y[0]); for (let i = 1; i < a.length; i++) richtig &&= a[i][1] > a[i - 1][1] - 1e-6; if (a.length > 1) { hub += a.at(-1)[1] - a[0][1]; n++; } }
  const st = daten.swells.map((s) => s.stand), voll = Math.max(...st) - Math.min(...st), v = mittlerer(daten.swells, daten.swells.find((s) => Object.entries(ort.vorgabe).every(([k, x]) => s[k] === x)) ?? daten.swells[0]).swell, w = je.get([v.hoehe, v.periode, v.richtung].join());
  check(`  bei Ebbe liegt der Boden näher`, richtig && hub / n > 0.35 * voll, `${w.map(([s, t]) => `${s < 0 ? '−' : ''}${m1(Math.abs(s))}: ${m1(t)} m`).join(', ')}, im Mittel ${m1(hub / n)} von ${m1(voll)} m`);
}
if (will('pipeline')) { const g = leseGrund(datei('pipeline-grund.bin')); check('Pipeline ist gemessen', existsSync(new URL('../colab/grund.py', import.meta.url)) && [[0, 0]].every(([a, b]) => Number.isFinite(g(a, b)))); }

if (will('kacheln')) for (const art of new Set(Object.values(GRUND).map((x) => x.art))) {
  const k = await leseRiff(datei(`riff-${art}.bin`)), s = k.stufen, hoch = Math.max(0, ...s.flatMap((x) => x.teile.map((t) => t[4]))) - k.hoehe[1] - (k.hoehe[2] - k.hoehe[1]) * k.boden.reduce((a, b) => a + b, 0) / k.boden.length / 255, flach = Math.min(1, Math.max(0.38, (FLACH - 0.75) / 1.3));
  check(`Kachel ${art}`, k.art === art && ['.webp', '-sonne.webp'].every((e) => existsSync(pfad(`riff-${art}${e}`))) && s.every((x) => x.teile.length === 16 && x.teile.every(([v0, n, i0, ni]) => ni % 3 === 0 && v0 + n <= x.punkte && x.dreiecke.subarray(i0, i0 + ni).every((i) => i < n))), s.map((x) => `${Math.round(x.ecken / 3000)} Tsd.`).join(' und ') + ' Dreiecke');
  if (s.length) check('  auch im flachsten Wasser stößt man nirgends an', FLACH - hoch * flach > BRETT && FLACH - hoch * flach > AUGE, `höchste Koralle ${m1(hoch)} m, bei ${m1(FLACH)} m Wasser reicht sie bis ${(FLACH - hoch * flach).toFixed(2).replace('.', ',')} m unter die Oberfläche`);
}
check('Lichtnetz', existsSync(pfad('riff-netz.webp')));
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
