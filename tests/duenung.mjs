// node tests/duenung.mjs     Dünung bis zum Horizont an jedem Spot (duenung.js)
// Geprüft wird: Die großen Linien sind die Wellen, die später ankommen. Keine taucht mitten auf dem Meer auf. Und dass der Fahrplan dafür weiter im Voraus feststeht, ändert an den Wellen nichts
import { readFileSync } from 'node:fs'; import { Surfer } from '../src/surfer.js'; import { Lineup } from '../src/lineup.js'; import { Schlepp } from '../src/schlepp.js'; import { WAVE, Wave } from '../src/wave.js'; import { buildProfile, leseFormen } from '../src/profile.js';
import { DUENUNG, kammhoehe, linien } from '../src/duenung.js'; import { vorbereiten } from '../src/nazare.js'; import { SPOTS, baueSpot, closeoutFuer, verlege, waehlen } from '../src/spot.js';

let bad = 0; const check = (n, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${n}  (${info})`); if (!ok) bad++; };
const lies = (n) => readFileSync(new URL('../public/' + n, import.meta.url)), puffer = (n) => { const b = lies(n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
// Welle eines Spots wie im Spiel (ladeSpot in spot.js), ohne Angabe die Übungswelle
const bauer = (name) => { if (!name) { const P = buildProfile(); return () => new Wave(P, { seed: 5, laenge: 260 }); } const S = SPOTS[name], D = verlege(JSON.parse(lies(S.datei + '.json')), S), formen = leseFormen(puffer(S.datei + '-formen.bin')), sw = waehlen(D, S.vorgabe); return () => baueSpot(sw, { formen, passung: S.passung, closeout: closeoutFuer(S, sw), rinne: S.rinne }); };
const plan = (bau, vorlauf, bei) => { const w = bau(), L = new Lineup(w); if (vorlauf) L.vorlauf = vorlauf; w.reset({ seed: 5 }); L.reset({ seed: 5 }); for (let t = 0; t < 300; t += 0.5) { w.time += 0.5; L.planen(); bei(L, w); } };

for (const [name, titel] of [[null, 'Übungswelle'], ...Object.entries(SPOTS).filter(([, s]) => !s.gross).map(([n, s]) => [n, s.name.split(',')[0]])]) {
  const bau = bauer(name); let falsch = 0, luecke = 0, sprung = 0, vor = null, n = 1e9, hoch = 0;
  plan(bau, DUENUNG.vorlauf, (L) => {
    const set = L.merke(), o = linien(set, L.periode), x = o.map((l) => l.x).sort((a, b) => a - b), wellen = [...set.davor, ...set.wellen].map((k) => -WAVE.c * (k.t0 - set.bezug.t0)); n = Math.min(n, o.length); hoch = Math.max(hoch, ...o.map((l) => l.hoch));
    falsch += o.filter((l) => !l.klein && !wellen.some((p) => Math.abs(p - l.x) < 0.01)).length; for (let i = 1; i < x.length; i++) if (x[i] < 0) luecke = Math.max(luecke, (x[i] - x[i - 1]) / WAVE.c / L.periode);
    if (vor) for (const l of o) if (l.x > -DUENUNG.weit * 0.66 && !vor.some((k) => k.saat === l.saat && Math.abs(k.x - l.x) < 0.01)) sprung++; vor = o;
  });
  check(`${titel}: Am Horizont laufen die Wellen, die später ankommen`, falsch === 0 && luecke < 2 && n >= 6 && hoch <= 1, `mindestens ${n} Linien, größte Lücke ${luecke.toFixed(1)} Perioden`); check(`${titel}: Keine Linie taucht mitten auf dem Meer auf`, sprung === 0, `${sprung} Sprünge`);
  // t0 und alles, was je Welle ausgelost wird, muss gleich sein, egal wie weit der Plan reicht
  const liste = (vorlauf) => { const o = new Map(); plan(bau, vorlauf, (L) => { for (const k of L.wellen) if (k.t0 < 300) o.set(k.t0, [k.off, k.nr, k.von, k.zu, k.offen, k.zwischen, k.bahn?.plan]); }); return JSON.stringify([...o]); }, a = liste(0), b = liste(DUENUNG.vorlauf);
  check(`${titel}: Es kommen dieselben Wellen wie ohne Dünung`, a === b, `${JSON.parse(a).length} Wellen in 300 s`);
}

// Nazaré hat keinen Fahrplan. Dort laufen die Linien hinter den zwei Nachbarwellen, im Abstand der Periode
for (const sw of vorbereiten(JSON.parse(lies('nazare.json'))).swells) {
  const w = baueSpot(sw), A = new Schlepp(w, new Surfer(w)), o = A.lineup.linien(), d = WAVE.c * sw.periode, nah = Math.min(...A.nachbarn().map((k) => k.x));
  check(`Nazaré ${sw.wand} m: Die Linien schließen an die Nachbarwellen an`, o.length >= 6 && o.length <= 20 && Math.abs(o[0].x - nah + d) < 0.01 && o.every((l, i) => l.hoch > 0.5 && l.hoch <= 1 && (!i || Math.abs(o[i - 1].x - l.x - d) < 0.01)), `${o.length} Linien alle ${Math.round(d)} m, bis ${kammhoehe(sw, true).toFixed(1)} m hoch`);
}
process.exit(bad ? 1 : 0);
