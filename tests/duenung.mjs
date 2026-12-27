// node tests/duenung.mjs     Dünung bis zum Horizont an jedem Spot (duenung.js)
// Geprüft wird: Vor dem Riff, wo man paddelt und fährt, liegt keine einzige Linie, und ihre Höhe hängt nie am Platz des Surfers. Die echten nächsten Wellen steigen weich aus dem Wasser.
// Die großen Linien sind die Wellen aus dem Fahrplan. Keine taucht mitten auf dem Meer auf. Und dass der Fahrplan dafür weiter im Voraus feststeht, ändert an den Wellen nichts
import { readFileSync } from 'node:fs'; import { Surfer } from '../src/surfer.js'; import { Lineup } from '../src/lineup.js'; import { Schlepp } from '../src/schlepp.js'; import { WAVE, Wave } from '../src/wave.js'; import { buildProfile, leseFormen } from '../src/profile.js';
import { DUENUNG, createDuenung, kammhoehe, linien, raender, seiten } from '../src/duenung.js'; import { auftauchen } from '../src/water.js'; import { Ablauf } from '../src/ablauf.js'; import { Autopilot, PaddelPilot } from '../src/autopilot.js'; import { BOARDS } from '../src/boards.js'; import { vorbereiten } from '../src/nazare.js'; import { SPOTS, baueSpot, closeoutFuer, verlege, waehlen } from '../src/spot.js';
// Ohne Bild: vom Wasser braucht die Dünung hier nur den Text ihres Shaders
const WASSER = { material: { uniforms: {}, defines: {}, vertexShader: 'varying float x;\n#ifdef FLECK', fragmentShader: '' } };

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

// Fünf Minuten Kreislauf an jedem Spot: paddeln, fahren, zurück. Wer dabei wo ist, bestimmt, was man von Dünung und Nachbarwellen sieht
for (const [name, titel] of [[null, 'Übungswelle'], ...Object.entries(SPOTS).filter(([, s]) => !s.gross).map(([n, s]) => [n, s.name.split(',')[0]])]) {
  const w = bauer(name)(), s = new Surfer(w, BOARDS.shortboard), A = new Ablauf(w, s); A.lineup.vorlauf = DUENUNG.vorlauf; A.start({ seed: 5 }); const L = A.lineup, pw = new PaddelPilot(), pf = new Autopilot(), D = createDuenung(WASSER, 2), U = { uXt: { value: 0 }, uOz: { value: 0 } }, H = D.geometry.getAttribute('art');
  let vorn = 0, nah = 1e9, ruck = 0, viele = 0, anders = 0, alt = new Map(), zn = 0, zf = 0; const DT = 1 / 240;
  for (let i = 0; i < 240 * 300; i++) {
    A.step(DT, () => pw.read(A.paddler, DT), () => pf.read(s, DT)); if (i % 4) continue; const p = A.wer, R = raender(w), z = p.z; zn = Math.min(zn, z); zf = Math.max(zf, z);
    vorn = Math.max(vorn, seiten(z, R)); nah = Math.min(nah, z - R[0], R[1] - z);
    const da = new Map(L.nachbarn(p.p[0]).map((n, k) => [Math.round(n.x * 1e3), [auftauchen(n.d), k]]));
    // Am schnellsten geht es auf dem gerafften Rückweg, dort läuft alles schneller
    // je Welle (t0) der Anteil ihrer Höhe, für die Bezugswelle wie in main.js
    const nun = new Map(); for (const k of [...L.davor, ...L.wellen]) { const e = da.get(Math.round(-WAVE.c * (k.t0 - L.bezug.t0) * 1e3)); nun.set(k.t0, k === L.bezug ? auftauchen(p.p[0]) : e && e[1] < 5 ? e[0] : 0); if (e && e[0] > 0.01) viele = Math.max(viele, e[1] + 1); }
    for (const [t0, h] of nun) if (alt.has(t0)) ruck = Math.max(ruck, Math.abs(h - alt.get(t0))); alt = nun;
    if (i % 960 === 0) { const bei = (x, z) => { D.userData.update(L.merke(), L, { x, z }, w.time, U, 0, 0); return [...H.array.slice(0, 4 * 8)].join(); }; if (bei(0, 0) !== bei(-60, 90)) anders++; }
  }
  check(`${titel}: Wo man paddelt und fährt, liegt keine Dünung`, vorn === 0 && nah >= 35 && [w.bankEnde - 70, w.bankEnde / 2, (w.bankAnfang ?? 0) + 34 * !!w.gipfel].every((z) => seiten(z, raender(w)) === 0) && seiten(w.bankEnde - 300, raender(w)) > 0.99, `z ${zn.toFixed(0)} bis ${zf.toFixed(0)}, bis zu ihr mindestens ${nah.toFixed(0)} m`);
  check(`${titel}: Bewegt man sich, bleibt jede Linie gleich hoch`, anders === 0, `${anders} anders`);
  check(`${titel}: Die echten nächsten Wellen steigen weich aus dem Wasser`, ruck < 0.04 && viele <= 5, `höchstens ${(ruck * 100).toFixed(1)} % ihrer Höhe je Bild, ${viele} zugleich`);
}

// Nazaré hat keinen Fahrplan. Dort laufen die Linien hinter den zwei Nachbarwellen, im Abstand der Periode
for (const sw of vorbereiten(JSON.parse(lies('nazare.json'))).swells) {
  const w = baueSpot(sw), A = new Schlepp(w, new Surfer(w)), o = A.lineup.linien(), d = WAVE.c * sw.periode, nah = Math.min(...A.nachbarn().map((k) => k.x));
  check(`Nazaré ${sw.wand} m: Die Linien schließen an die Nachbarwellen an`, o.length >= 6 && o.length <= 20 && Math.abs(o[0].x - nah + d) < 0.01 && o.every((l, i) => l.hoch > 0.5 && l.hoch <= 1 && (!i || Math.abs(o[i - 1].x - l.x - d) < 0.01)), `${o.length} Linien alle ${Math.round(d)} m, bis ${kammhoehe(sw, true).toFixed(1)} m hoch`);
}
process.exit(bad ? 1 : 0);
