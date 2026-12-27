// Wertung, Rekorde und Einführung: Zählt besseres Fahren mehr, und bleibt alles in den Grenzen?
import { Wave } from '../src/wave.js';
import { buildProfile } from '../src/profile.js';
import { Surfer } from '../src/surfer.js';
import { Autopilot } from '../src/autopilot.js';
import { STUFEN } from '../src/stufen.js';
import { readFileSync } from 'node:fs';
import { Wertung, Rekorde, note, noteVon, punkteVon, liste, wort, WERT, REGEL } from '../src/wertung.js';
import { Lernen, SCHRITTE } from '../src/lernen.js';
import { Online } from '../src/online.js';

const P = buildProfile(), DT = 1 / 240, NICHTS = { steer: 0, back: false, crouch: false }, SEEDS = [1, 2, 3, 4, 5, 6];
let bad = 0; const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
function fahrt(seed, o, { stufe = STUFEN.mittel, zuschauen = true, lernen = null } = {}) {
  const w = new Wave(P, { seed, laenge: 260, tempo: stufe.tempo }), s = new Surfer(w, undefined, stufe), W = new Wertung(), a = o && new Autopilot(o); let i = NICHTS, n = 0; W.beginn(s);
  for (let t = 0; t < 90 && s.status === 'ride' && s.z > w.ende - 17; t += DT) { if (n++ % 4 === 0) { if (a) i = a.read(s, 1 / 60); lernen?.step(1 / 60, s, i); } w.step(DT); s.step(DT, i); if (zuschauen) W.step(s); }
  return { s, welle: W.ende(s, { grund: s.reason, sturz: s.status !== 'ride' && !s.sanft }), W };
}
const mitte = (a) => [...a].sort((x, y) => x - y)[a.length >> 1], RUHIG = { cutback: false, air: false, tube: false };
const arten = { nichts: null, pumpen: RUHIG, cutbacks: { ...RUHIG, cutback: true }, alles: {} }, N = Object.fromEntries(Object.entries(arten).map(([k, o]) => [k, SEEDS.map((n) => fahrt(n, o).welle)])), M = Object.fromEntries(Object.entries(N).map(([k, a]) => [k, mitte(a.map((w) => w.note))]));
check('Besser fahren gibt mehr Punkte', M.nichts < M.pumpen && M.pumpen < M.cutbacks && M.cutbacks < M.alles, Object.entries(M).map(([k, v]) => `${k} ${v}`).join(', '));
check('Nur mitfahren bleibt schwach, alles zusammen ist mindestens sehr gut', M.nichts < 2 && M.alles >= 6, `${wort(M.nichts)}, ${wort(M.alles)}`);
const alle = Object.values(N).flat(); check('Immer zwischen 0 und 10', alle.every((w) => w.note >= 0 && w.note <= 10), `${Math.min(...alle.map((w) => w.note))} bis ${Math.max(...alle.map((w) => w.note))}`);
console.log('       ' + liste(N.alles[0]) + ' -> ' + N.alles[0].note);

const T = { art: 'tube', wert: WERT.tube({ dur: 3 }) }, C = { art: 'cutback', wert: WERT.cutback({ w: 9 }) }, A = { art: 'air', wert: WERT.air({ dur: 0.9, deg: 180, height: 1 }) };
check('Abwechslung schlägt Wiederholung', note([C, A], 25, 8.5) > note([C, C, C], 25, 8.5), `${note([C, A], 25, 8.5)} gegen ${note([C, C, C], 25, 8.5)}`);
check('Reihenfolge ist egal', note([T, C, A], 25, 8.5) === note([A, T, C], 25, 8.5), note([T, C, A], 25, 8.5));
check('Eine lange Tube allein reicht für eine sehr gute Welle, zehn Punkte sind damit nicht drin', note([{ art: 'tube', wert: WERT.tube({ dur: 6 }) }], 12, 8.5) >= 6 && note([{ art: 'tube', wert: WERT.tube({ dur: 6 }) }], 12, 8.5) < 10, note([{ art: 'tube', wert: WERT.tube({ dur: 6 }) }], 12, 8.5));

// Sturz direkt nach dem Manöver
const probe = (nach, sturz) => { const W = new Wertung(), s = { event: null, time: 5, w: 8, air: false, dir: 1, hf: 0.3, side: 0, climb: 0 }; W.beginn(s); s.event = { type: 'cutback', t: 5 }; W.step(s); s.time = 5 + nach; W.step(s); return W.ende(s, { sturz }).manoever.length; };
check('Wer beim Manöver stürzt, bekommt es nicht', probe(0.5, true) === 0 && probe(REGEL.halt + 0.1, true) === 1 && probe(0.5, false) === 1, '0,5 s danach gestürzt: 0, nach 1,1 s: 1, ohne Sturz: 1');
check('Jedes Manöver zählt genau einmal', N.alles.every((w) => new Set(w.manoever.map((m) => m.art + m.t)).size === w.manoever.length) && probe(3, false) === 1, `${N.alles.map((w) => w.manoever.length).join(', ')} Manöver je Welle`);

// Die zwei besten
{ const W = new Wertung(); W.wellen = [3.1, 7.4, 5.2, 6.6].map((n) => ({ note: n })); check('Es zählen die zwei besten', W.zwei === 14 && W.beste.map((w) => w.note).join() === '7.4,6.6', W.zwei); }
// Die Wertung verändert die Fahrt nicht
{ const a = fahrt(2, {}, { zuschauen: true }).s, b = fahrt(2, {}, { zuschauen: false }).s; check('Zuschauen ändert nichts an der Fahrt', a.p.join() === b.p.join() && a.time === b.time, `${a.time.toFixed(1)} s, gleicher Ort`); }

// Rekorde
const lager = (d = {}) => ({ d, getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; } }), L = lager(), R = new Rekorde(L);
const erste = R.melde('uebung', 'mittel', { welle: 5, zwei: 5, tube: 0 }), schlechter = R.melde('uebung', 'mittel', { welle: 4, zwei: 9, tube: 0 }), tube = R.melde('uebung', 'mittel', { welle: 6, zwei: 9, tube: 2 });
check('Rekorde: der erste Eintrag ist noch keiner, danach nur, was besser ist', !erste.length && schlechter.join() === 'zwei' && tube.join() === 'welle', JSON.stringify(new Rekorde(L).lies('uebung', 'mittel')));
check('Rekorde getrennt je Spot und Stufe', !R.lies('uebung', 'schwer') && !R.lies('pipeline', 'mittel'), 'schwer und Pipeline leer');
check('Kaputter oder gesperrter Speicher stört nicht', [lager({ 'szurf.rekorde': '{kaputt' }), lager({ 'szurf.rekorde': '[1]' }), lager({ 'szurf.rekorde': '{"a|b":{"welle":"x"}}' }), { getItem() { throw 1; }, setItem() { throw 1; } }].every((l) => { const r = new Rekorde(l); r.melde('x', 'y', { welle: 1, zwei: 1, tube: 0 }); return !r.lies('a', 'b') && r.lies('x', 'y').welle === 1; }), '4 Fälle');

// Einführung: ein guter Fahrer hat sie auf der ersten Welle durch, sie merkt sich den Stand, und wer nichts tut, bleibt beim ersten Schritt
const E = lager(), einf = new Lernen(E); fahrt(1, RUHIG, { lernen: einf }); check('Einführung ist auf einer guten Welle zu schaffen', einf.fertig && new Lernen(E).fertig, `${einf.nr} von ${SCHRITTE.length}`);
const faul = new Lernen(lager()); fahrt(1, null, { lernen: faul }); check('Wer nichts tut, bleibt beim ersten Schritt', faul.nr === 0, faul.nr);
// Dieselben Beispiele rechnet auch der Server der Bestenliste nach (TRIN-Repo). Neu schreiben: node werkzeug/beispiele.mjs schreiben
const B = JSON.parse(readFileSync(new URL('./surf-it-beispiele.json', import.meta.url), 'utf8')); check('Punkte für die Online-Liste stimmen mit den gemeinsamen Beispielen überein', B.length >= 12 && B.every((b) => punkteVon(b.fahrt) === b.punkte && noteVon(b.fahrt) === b.note), B.length);
check('Höhere Stufe, mehr Punkte für dieselbe Fahrt', punkteVon({ ...B[0].fahrt, stufe: 'schwer' }) > punkteVon({ ...B[0].fahrt, stufe: 'mittel' }) && punkteVon({ ...B[0].fahrt, stufe: 'mittel' }) > punkteVon({ ...B[0].fahrt, stufe: 'leicht' }));
// Spiel und Shop gehen nie im selben Moment live. Nachgestellt: ein Shop, der manche Wellen noch nicht kennt
{ const tag = 864e5, beleg = (alt) => `beleg~abc~${Date.now() - alt * tag}~hash~unterschrift`, merk = (o) => lager({ 'szurf.beleg': JSON.stringify(o) }), welle = (spot, alt = 1) => ({ [spot]: { fahrt: { ...B[0].fahrt, spot }, aufnahme: 'AAAA', beleg: beleg(alt), punkte: 500 } }); let kennt = [], post = [];
  globalThis.fetch = async (pfad, { body }) => { const spot = body ? JSON.parse(body).fahrt.spot : new URL(pfad, 'http://x').searchParams.get('spot'), da = kennt.includes(spot); if (body) post.push(spot); return { headers: new Headers({ 'content-type': 'application/json' }), json: async () => (!da ? { fehler: 'ungueltig' } : body ? { punkte: 500, angemeldet: true } : { spot, liste: [], surfer: 0, ich: { name: 'Lena' } }) }; };
  const alt = new Online(lager()); kennt = ['uebung']; const s = await alt.lies('uluwatu'); alt.beginn(); check('Uluwatu fragt nach der Liste, ein älterer Shop lässt das Spiel still weiterlaufen', alt.kennt('uluwatu') && !alt.kennt('teahupoo') && s === null && !alt.da && (await alt.melde({}, async () => '')) === null, 'keine Meldung, keine Marke');
  const L2 = merk({ ...welle('uebung'), ...welle('uluwatu'), ...welle('nias', 15) }), o = new Online(L2); await o.lies('uebung'); const eins = await o.nachtragen(), rest = Object.keys(o.gemerkt); kennt.push('uluwatu'); const zwei = await o.nachtragen();
  check('Eine gemerkte Welle geht dabei nicht verloren, sie wird später nachgetragen', Object.keys(eins).join() === 'uebung' && rest.join() === 'uluwatu' && Object.keys(zwei).join() === 'uluwatu' && !Object.keys(o.gemerkt).length && post.length === 4, `liegen geblieben: ${rest}, mit abgelaufenem Beleg weg: nias`); }
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
