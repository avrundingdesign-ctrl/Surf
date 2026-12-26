// node tests/uluwatu.mjs     Uluwatu auf Bali: drei Wellen an einem Riff, zwölf Swells
// Einen vermessenen Boden gibt es nicht. Gemessen ist, wo die Welle bricht, Ablauf und Tempo sind aus Videos abgelesen, Closeouts und Tempo angepasst. Geprüft wird: Steht das dran? Kommt der Ablauf heraus, den die Videos zeigen?
// Liegt die Klippe auf der richtigen Seite und nie in der Welle? Fährt es sich gut?
import { readFileSync, statSync } from 'node:fs'; import { execFile } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { availableParallelism } from 'node:os';
import { leseFormen } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot } from '../src/autopilot.js'; import { BOARDS } from '../src/boards.js'; import { STUFEN } from '../src/stufen.js';
import { Group, Vector3 } from 'three'; import { leseLand, stelleLand } from '../src/land.js'; import { SPOTS, baueSpot, closeoutFuer, typenFuer, waehlen, wellentempo } from '../src/spot.js';

const S = SPOTS.uluwatu, DT = 1 / 240, NR = process.argv[2], pfad = (n) => new URL('../public/' + n, import.meta.url), datei = (n) => { const b = readFileSync(pfad(n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const D = JSON.parse(readFileSync(pfad('uluwatu.json'), 'utf8')), formen = leseFormen(datei('uluwatu-formen.bin')), LINIE = { tube: false, air: false, cutback: false }, BRETTER = Object.keys(BOARDS), welle = (sw) => baueSpot(sw, { formen, passung: S.passung });
const name = (s) => `${S.wort.hoehe[s.hoehe]}, ${s.stand > 0 ? 'Flut' : 'Ebbe'}, ${S.wort.richtung[s.richtung]}`;

function fahrt(w, brett, stufe, pilot) {
  const s = new Surfer(w, BOARDS[brett]), a = new Autopilot(pilot); s.setStufe(STUFEN[stufe]); w.reset(); s.reset(); let i, n = 0, sprung = 0, satz = 0, luft = false, heil = true, p = null, v = 0;
  while (s.time < 90 && s.status === 'ride' && s.z > w.ende) {
    if (n++ % 4 === 0) i = a.read(s, 1 / 60); w.step(DT); s.step(DT, i); const q = Math.hypot(...s.v);
    if (p) { const d = Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) - Math.max(q, v) * DT; if (luft && !s.air) satz = Math.max(satz, d); else sprung = Math.max(sprung, d); } p = [...s.p]; v = q; luft = s.air;
    heil &&= [...s.p, ...s.v, s.load].every(Number.isFinite) && s.p[1] > -2 && s.p[1] < 9;
  }
  return { brett, stufe, weit: Math.min(1, s.z / w.ende), t: s.time, tube: s.tubeBest, sprung, satz, heil };
}
if (NR) {      // Kindprozess: ein Swell
  const w = welle(D.swells[+NR]), linie = [], tube = [];
  for (const st of Object.keys(STUFEN)) { for (const b of BRETTER) linie.push([LINIE, { ...LINIE, lo: 0.45 }].map((o) => fahrt(w, b, st, o)).sort((a, b) => b.weit - a.weit)[0]); tube.push([{ lo: 0.45 }, {}].map((o) => fahrt(w, 'shortboard', st, { air: false, cutback: false, ...o })).sort((a, b) => b.weit - a.weit || b.tube - a.tube)[0]); }
  console.log(JSON.stringify({ linie, tube })); process.exit();
}

let bad = 0; const check = (n, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${n}  (${info})`); if (!ok) bad++; };
const nimm = (hoehe, stand, richtung = 200) => D.swells.find((s) => s.hoehe === hoehe && s.stand === stand && s.richtung === richtung), peel = (s) => s.laenge / s.dauer, schnellste = (s) => Math.max(...s.teile.map((t) => t.tempo));
check('Zwölf Swells, lückenlos und in sinnvollen Grenzen', D.swells.length === 12 && D.swells.every((s) => s.teile[0].von === 0 && s.teile.at(-1).bis === s.laenge && s.teile.every((t, i) => (!i || t.von === s.teile[i - 1].bis) && t.bis > t.von && t.H > 0.5 && t.H < 4.1) && s.k.every((k) => k > 0.2 && k < 1.8)), 'drei Größen, Ebbe und Flut, zwei Richtungen');
check('Es steht dran, was gemessen, abgelesen, geschätzt und angepasst ist', D.swells.every((s) => s.teile.every((t) => t.geschaetzt === 1 && !t.gemessen)) && /geschätzt/i.test(D.quelle) && /Videos/.test(D.quelle) && ['Gemessen', 'Aus Videos abgelesen', 'Geschätzt', 'Angepasst'].every((w) => S.fuss.includes(w + ':')), 'in der Datei und im Fußtext');
check('Es ist eine Linke', D.swells.every((s) => (s.seite ?? 1) === 1), 'gefahren wird nach Norden, dann nach Ostnordost');
const V = waehlen(D, S.vorgabe), folge = V.teile.map((t) => t.art).join(' '); check('Vorgabe ist die Welle aus dem Video', V.name === 'The Peak bis in den Racetrack' && /^steil steil hohl steil weich steil weich$/.test(folge) && V.laenge >= 300, `${V.laenge} m: ${folge}`);
check('Größe und Wasserstand entscheiden, welche Welle bricht', nimm(1, 0.7).name === 'The Peak' && nimm(1, -0.7).name === 'Racetrack' && nimm(1.6, -0.7).name === 'Racetrack' && nimm(2.4, 0.7).name === 'The Peak' && /^Outside Corner/.test(nimm(2.4, -0.7).name), 'The Peak bei Flut, Racetrack bei Ebbe, Outside Corner groß bei Ebbe');
check('Der Racetrack ist je Größe die schnellste', schnellste(nimm(1, -0.7)) > schnellste(nimm(1, 0.7)) + 1 && schnellste(nimm(1.6, -0.7)) > schnellste(nimm(1.6, 0.7)) + 1 && schnellste(nimm(1.6, -0.7)) >= Math.max(...D.swells.filter((s) => s.richtung === 200).map(schnellste)), `bis ${schnellste(nimm(1.6, -0.7))} m/s, im Video 8 bis 11`);
check('Südwest bricht schneller als Südsüdwest', D.swells.filter((s) => s.richtung === 225).every((s) => peel(s) > 1.05 * peel(nimm(s.hoehe, s.stand))), `${peel(nimm(1.6, 0.7)).toFixed(1)} gegen ${peel(nimm(1.6, 0.7, 225)).toFixed(1)} m/s im Mittel`);
const zu = (s, leicht) => closeoutFuer(S, s, leicht).anteil; check('Zu macht sie am Racetrack bei Ebbe und groß, sonst nicht', nimm(1, 0.7).zu === 0 && V.zu === 0 && nimm(1.6, -0.7).zu > 0.2 && nimm(2.4, 0.7).zu >= 0.4 && D.swells.every((s) => zu(s, true) <= zu(s) * 0.6 + 1e-9 && closeoutFuer(S, s).laenge < 0.4 * s.laenge), D.swells.filter((s) => s.richtung === 200).map((s) => `${name(s).split(', S')[0]} ${Math.round(100 * zu(s))} %`).join(', '));
const je = [1, 1.6, 2.4].map((h) => nimm(h, 0.7)), H = je.map((s) => Math.max(...s.teile.map((t) => t.H))), c = je.map((s) => wellentempo(s)); check('Drei klar verschiedene Größen', H[0] < H[1] - 0.5 && H[1] < H[2] - 0.5 && c[0] < c[1] && c[1] < c[2] && H[2] * 1.15 < 4.7, `Wand ${H.map((h) => (1.15 * h).toFixed(1)).join(' / ')} m`);
const steil = Math.max(...D.swells.flatMap((s) => s.k.slice(1).map((k, i) => Math.abs(k - s.k[i])))); check('Das Tempo ändert sich weich', steil < 0.08, `je Stützstelle höchstens ${steil.toFixed(3)}`);
check('Klein bricht sie ohne Tube, sonst mit', D.swells.every((s) => typenFuer(s, formen, S.passung).some((t) => t.id === 'hohl' && t.sim?.name) === s.hoehe > 1), 'die Form der Lippe ist von Saint-Leu');

// Landschaft: Beim Fahren liegt die Klippe rechts, zum Strand hin (+x). Karte und Spiel müssen übereinstimmen
const L = leseLand(datei('uluwatu-land.bin')), K = L.kopf, punkt = (e, n) => new Vector3(e - K.mitte[0], 0, -(n - K.mitte[1])), hoehe = (e, n) => { const x = e - K.mitte[0], y = n - K.mitte[1], q = Math.hypot(x, y); let a = (Math.atan2(x, y) * 180) / Math.PI; while (a < K.von) a += 360; const j = Math.round((a - K.von) / K.schritt), i = K.ringe.findIndex((v) => v >= q); return j < K.richtungen ? L.H[Math.max(i, 0) * K.richtungen + j] / 10 : -1; };
const w = welle(V), G = new Group(), lege = (z, e, n) => { stelleLand(G, { kopf: K }, w, z, 0); G.updateMatrixWorld(true); return punkt(e, n).applyMatrix4(G.matrixWorld); };
const wo = [-10, -160, -300].map((z) => { const [e, n] = w.ort(z), p = lege(z, e, n), a = (w.lauf(z) * Math.PI) / 180, v = lege(z, e + 100 * Math.sin(a), n + 100 * Math.cos(a)); return Math.hypot(p.x, p.z - z) + Math.hypot(v.x - 100, v.z - z); }); check('Der Fahrer steht an seiner Stelle auf der Karte', Math.max(...wo) < 0.01, `Abweichung ${Math.max(...wo).toFixed(3)} m`);
const HOEHLE = [1746, 1430], h0 = lege(-1, ...HOEHLE); check('Die Höhle von Suluban liegt beim Aufstehen hinter der Welle am Ufer', h0.x > 120 && h0.x < 320 && hoehe(1800, 1420) > 15, `${Math.round(h0.x)} m zum Land, ${Math.round(h0.z)} m längs`);
let naechste = 1e9; for (const s of D.swells) { const v = welle(s); for (let z = 0; z > -s.laenge; z -= 20) { const [e, n] = v.ort(z), a = (v.lauf(z) * Math.PI) / 180; for (let d = 0; d < 260; d += 5) if (hoehe(e + d * Math.sin(a), n + d * Math.cos(a)) > 3) { naechste = Math.min(naechste, d); break; } } } check('Die Klippe steht nie in der Welle', naechste > 60 && D.swells.every((s) => s.ort.every(([e, n]) => hoehe(e, n) < 0)), `überall mindestens ${naechste} m Wasser zum Land hin`);
const top = Math.max(...L.H) / 10; check('Klippe, Vulkane und Häuser stimmen', top > 2300 && top < 3000 && hoehe(1850, 1400) > 30 && hoehe(1850, 1400) < 60 && Array.from({ length: K.haeuser }, (_, i) => L.haus[(i * L.haus.length) / K.haeuser + 2] / 10).every((h) => h > 0.4) && /Copernicus/.test(K.quelle) && /OpenStreetMap/.test(K.quelle), `Klippe ${Math.round(hoehe(1850, 1400))} m, Agung ragt ${Math.round(top)} m über den Horizont, ${K.haeuser} Häuser`);
const teile = ['uluwatu.json', 'uluwatu-formen.bin', 'uluwatu-land.bin', 'uluwatu-boden.webp', `${S.bilder}-baeume.webp`, `${S.bilder}-haeuser.webp`], gross = teile.reduce((a, n) => a + statSync(pfad(n)).size, 0); check('Klein genug zum Laden', gross < 4.5e6, `${(gross / 1e6).toFixed(1)} MB für alles`);

// Gefahren wird jeder Swell mit jedem Brett auf jeder Stufe
const erg = [], offen = D.swells.map((_, i) => i), eins = (i) => new Promise((ok, no) => execFile(process.execPath, [fileURLToPath(import.meta.url), String(i)], { maxBuffer: 1e7 }, (e, out) => (e ? no(e) : ok(JSON.parse(out)))));
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() >> 1)) }, async () => { while (offen.length) { const i = offen.shift(); erg.push({ i, s: D.swells[i], ...(await eins(i)) }); } })); erg.sort((a, b) => a.i - b.i);
for (const e of erg) console.log(`       ${name(e.s).padEnd(26)} ${e.s.laenge} m, ${Math.round(e.linie[0].t)} s, Tube ${e.tube.map((t) => `${t.tube.toFixed(1)}${t.weit < 1 ? ` (bis ${Math.round(100 * t.weit)} %)` : ''}`).join(' / ')} s auf ${Object.keys(STUFEN).join(', ')}, zu früh Schluss: ${e.linie.filter((f) => f.weit < 1).map((f) => `${f.brett} ${f.stufe} ${Math.round(f.weit * 100)} %`).join(', ') || 'nie'}`);
const alle = erg.flatMap((e) => [...e.linie, ...e.tube]), echt = erg.flatMap((e) => e.linie), vor = erg.find((e) => e.s === V), hohl = erg.filter((e) => e.s.hoehe > 1);
check('Mit jedem Brett auf jeder Stufe bis ans Ende', echt.every((f) => f.weit >= 1), `${echt.filter((f) => f.weit >= 1).length} von ${echt.length} Fahrten`);
check('Die Vorgabe dauert so lange wie im Video', [...vor.linie, ...vor.tube].every((f) => f.t > 35 && f.t < 50), `${Math.min(...vor.linie.map((f) => f.t)).toFixed(0)} bis ${Math.max(...vor.linie.map((f) => f.t)).toFixed(0)} s, im Video rund 47`);
check('Tube klappt auf mittel und groß, auf jeder Stufe', hohl.every((e) => e.tube.every((t) => t.tube > 3 && t.weit > 0.9)), `mindestens ${Math.min(...hohl.flatMap((e) => e.tube.map((t) => t.tube))).toFixed(1)} s`);
check('Keine Sprünge und keine unmöglichen Werte', alle.every((f) => f.heil && f.sprung < 0.25 && f.satz < 0.5), `höchstens ${Math.max(...alle.map((f) => f.sprung)).toFixed(2)} m, beim Aufsetzen ${Math.max(...alle.map((f) => f.satz)).toFixed(2)} m`);
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
