// node tests/nias.mjs     Lagundri Bay auf Nias: die erste Rechte, gerechnet als Linke
// Anders als bei den anderen Spots gibt es keinen vermessenen Meeresboden. Geprüft wird: Steht dran, was geschätzt ist? Liegt das Land auf der richtigen Seite? Fährt es sich gut?
import { readFileSync, statSync } from 'node:fs'; import { execFile } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { availableParallelism } from 'node:os';
import { WAVE, leseFormen } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot } from '../src/autopilot.js'; import { BOARDS } from '../src/boards.js'; import { STUFEN } from '../src/stufen.js';
import { Group, Vector3 } from 'three'; import { leseLand, stelleLand } from '../src/land.js'; import { SPOTS, baueSpot, typenFuer, waehlen, wellentempo } from '../src/spot.js';

const S = SPOTS.nias, DT = 1 / 240, NR = process.argv[2], pfad = (n) => new URL('../public/' + n, import.meta.url), datei = (n) => { const b = readFileSync(pfad(n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const D = JSON.parse(readFileSync(pfad('nias.json'), 'utf8')), formen = leseFormen(datei('nias-formen.bin')), LINIE = { tube: false, air: false, cutback: false }, BRETTER = Object.keys(BOARDS), welle = (sw) => baueSpot(sw, { formen, passung: S.passung });
const name = (s) => `${S.wort?.hoehe?.[s.hoehe] ?? s.hoehe + ' m'}, ${s.stand > 0 ? 'Flut' : 'Ebbe'}`;

function fahrt(w, brett, stufe, pilot) {
  const s = new Surfer(w, BOARDS[brett]), a = new Autopilot(pilot); s.setStufe(STUFEN[stufe]); w.reset(); s.reset(); let i, n = 0, sprung = 0, satz = 0, luft = false, heil = true, p = null, v = 0;
  while (s.time < 90 && s.status === 'ride' && s.z > w.ende) {
    if (n++ % 4 === 0) i = a.read(s, 1 / 60); w.step(DT); s.step(DT, i); const q = Math.hypot(...s.v);
    if (p) { const d = Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) - Math.max(q, v) * DT; if (luft && !s.air) satz = Math.max(satz, d); else sprung = Math.max(sprung, d); } p = [...s.p]; v = q; luft = s.air;      // satz: beim Aufsetzen
    heil &&= [...s.p, ...s.v, s.load].every(Number.isFinite) && s.p[1] > -2 && s.p[1] < 9;
  }
  return { brett, stufe, weit: Math.min(1, s.z / w.ende), t: s.time, tube: s.tubeBest, sprung, satz, heil };
}
if (NR) {      // Kindprozess: ein Swell
  const w = welle(D.swells[+NR]), linie = [], tube = [];
  for (const st of Object.keys(STUFEN)) { for (const b of BRETTER) linie.push([LINIE, { ...LINIE, lo: 0.45 }].map((o) => fahrt(w, b, st, o)).sort((a, b) => b.weit - a.weit)[0]); tube.push(fahrt(w, 'shortboard', st, { air: false, cutback: false, lo: 0.45 })); }
  console.log(JSON.stringify({ linie, tube })); process.exit();
}

let bad = 0; const check = (n, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${n}  (${info})`); if (!ok) bad++; };
check('Sechs Swells, lückenlos und in sinnvollen Grenzen', D.swells.length === 6 && D.swells.every((s) => s.teile[0].von === 0 && s.teile.every((t, i) => (!i || t.von === s.teile[i - 1].bis) && t.bis > t.von && t.H > 0.5 && t.H < 6) && s.k.every((k) => k > 0.2 && k < 1.8)), 'drei Größen, je Ebbe und Flut');
check('Alles am Boden steht als geschätzt da', D.swells.every((s) => s.teile.every((t) => t.geschaetzt === 1 && !t.gemessen && !t.interpoliert)) && /geschätzt/i.test(D.quelle) && /Geschätzt: der Boden/.test(S.fuss), 'in der Datei und im Fußtext');
check('Es ist eine Rechte', D.swells.every((s) => s.seite === -1), 'seite -1 an jedem Swell');
const g = S.wort?.hoehe ? Object.keys(S.wort.hoehe).map(Number).sort((a, b) => a - b) : [1, 1.6, 2.4], je = g.map((hoehe) => waehlen(D, { ...S.vorgabe, hoehe })), H = je.map((s) => Math.max(...s.teile.map((t) => t.H))), tempo = je.map((s) => wellentempo(s));
check('Drei klar verschiedene Größen', H[0] < H[1] - 0.4 && H[1] < H[2] - 0.4 && tempo[0] < tempo[1] && tempo[1] < tempo[2], `${H.map((h) => h.toFixed(1)).join(' / ')} m, ${tempo.map((v) => v.toFixed(1)).join(' / ')} m/s`);
check('100 bis 130 m lang', D.swells.every((s) => s.laenge >= 100 && s.laenge <= 130), je.map((s) => s.laenge).join(' / ') + ' m');
check('Sie bricht immer an derselben Stelle', new Set(D.swells.map((s) => s.ort[0].map((v) => v.toFixed(0)).join())).size === 1, `Start bei ${D.swells[0].ort[0].map((v) => v.toFixed(0)).join(', ')} auf der Karte`);
const steil = Math.max(...D.swells.flatMap((s) => s.k.slice(1).map((k, i) => Math.abs(k - s.k[i])))); check('Das Tempo ändert sich weich', steil < 0.08, `je Stützstelle höchstens ${steil.toFixed(3)}`);
check('Klein bricht sie ohne Tube, sonst mit', typenFuer(je[0]).every((t) => t.id !== 'hohl') && je.slice(1).every((s) => typenFuer(s, formen, S.passung).some((t) => t.id === 'hohl' && t.sim?.name)), 'die Form der Lippe ist von Saint-Leu');

// Landschaft: Auf der Karte paddelt man nach Westen zurück an den Start, das Land von Sorake liegt rechts voraus. Im Spiel muss es genauso liegen
const L = leseLand(datei('nias-land.bin')), K = L.kopf, punkt = (e, n) => new Vector3(e - K.mitte[0], 0, -(n - K.mitte[1])), hoehe = (e, n) => { const x = e - K.mitte[0], y = n - K.mitte[1], q = Math.hypot(x, y); let a = (Math.atan2(x, y) * 180) / Math.PI; while (a < K.von) a += 360; const j = Math.round((a - K.von) / K.schritt), i = K.ringe.findIndex((v) => v >= q); return j < K.richtungen ? L.H[Math.max(i, 0) * K.richtungen + j] / 10 : -1; };
const w = welle(je[1]); w.seite = -1; const G = new Group(), lege = (z, e, n) => { stelleLand(G, { kopf: K }, w, z, 0); G.updateMatrixWorld(true); return punkt(e, n).applyMatrix4(G.matrixWorld); };
const wo = [-10, -60, -110].map((z) => { const [e, n] = w.ort(z), p = lege(z, e, n), a = (w.lauf(z) * Math.PI) / 180, v = lege(z, e + 100 * Math.sin(a), n + 100 * Math.cos(a)); return Math.hypot(p.x, p.z - z) + Math.hypot(v.x - 100, v.z - z); });
check('Der Fahrer steht an seiner Stelle auf der Karte', Math.max(...wo) < 0.01, `Abweichung ${Math.max(...wo).toFixed(3)} m, Welle läuft auf die Bucht zu`);
const A = w.ort(w.ende), B = w.ort(0), SORAKE = [1690, 1900], kurs = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI, um = (x) => ((x + 540) % 360) - 180, rechts = um(kurs(A, SORAKE) - kurs(A, B)), spiel = (o) => { const p = lege(w.ende, ...o); return [p.x, p.z]; }, a0 = spiel(A), imSpiel = um(kurs(a0, spiel(SORAKE)) - kurs(a0, spiel(B)));      // das Bild steht gespiegelt: Beim Blick nach +z ist +x dann rechts, wie Ost beim Blick nach Nord
check('Zurück an den Start liegt Sorake rechts voraus', rechts > 5 && rechts < 90 && Math.abs(um(rechts - imSpiel)) < 0.1 && hoehe(...SORAKE) > 0.5, `Karte ${rechts.toFixed(1)}° rechts, im Spiel ${imSpiel.toFixed(1)}°`);
check('Die Fahrt bleibt auf dem Wasser', D.swells.every((q) => q.ort.every(([e, n]) => hoehe(e, n) <= 0)), 'kein Weg über Land'); const top = Math.max(...L.H) / 10, gross = ['nias-land.bin', 'nias-baeume.webp', 'nias-haeuser.webp', 'nias-boden.webp', 'nias-formen.bin', 'nias.json'].reduce((a, n) => a + statSync(pfad(n)).size, 0);
check('Hügel und Häuser stimmen', top > 500 && top < 800 && Array.from({ length: K.haeuser }, (_, i) => L.haus[(i * L.haus.length) / K.haeuser + 2] / 10).every((h) => h > 0.5) && /Copernicus/.test(K.quelle), `höchster Punkt ${Math.round(top)} m, ${K.haeuser} Häuser, alle an Land`);
check('Klein genug zum Laden', gross < 3e6, `${(gross / 1e6).toFixed(1)} MB für alles`);

// Gefahren wird jeder Swell mit jedem Brett auf jeder Stufe
const erg = [], offen = D.swells.map((_, i) => i), eins = (i) => new Promise((ok, no) => execFile(process.execPath, [fileURLToPath(import.meta.url), String(i)], { maxBuffer: 1e7 }, (e, out) => (e ? no(e) : ok(JSON.parse(out)))));
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() >> 1)) }, async () => { while (offen.length) { const i = offen.shift(); erg.push({ i, s: D.swells[i], ...(await eins(i)) }); } })); erg.sort((a, b) => a.i - b.i);
for (const e of erg) console.log(`       ${name(e.s).padEnd(13)} ${e.s.laenge} m, Tube ${e.tube.map((t) => t.tube.toFixed(1)).join(' / ')} s auf ${Object.keys(STUFEN).join(', ')}, zu früh Schluss: ${e.linie.filter((f) => f.weit < 1).map((f) => `${f.brett} ${f.stufe} ${Math.round(f.weit * 100)} %`).join(', ') || 'nie'}`);
const alle = erg.flatMap((e) => [...e.linie, ...e.tube]), echt = erg.flatMap((e) => e.linie);
check('Mit jedem Brett auf jeder Stufe bis in den Kanal', echt.every((f) => f.weit >= 1), `${echt.filter((f) => f.weit >= 1).length} von ${echt.length} Fahrten`);
const hohl = erg.filter((e) => e.s.hoehe > g[0]); check('Tube klappt auf mittel und groß, auf jeder Stufe', hohl.every((e) => e.tube.every((t) => t.tube > 3 && t.weit >= 1)), `mindestens ${Math.min(...hohl.flatMap((e) => e.tube.map((t) => t.tube))).toFixed(1)} s, danach geht es weiter`);
check('Keine Sprünge und keine unmöglichen Werte', alle.every((f) => f.heil && f.sprung < 0.25 && f.satz < 0.5), `höchstens ${Math.max(...alle.map((f) => f.sprung)).toFixed(2)} m, beim Aufsetzen ${Math.max(...alle.map((f) => f.satz)).toFixed(2)} m`);
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
