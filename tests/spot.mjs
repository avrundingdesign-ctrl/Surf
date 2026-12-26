// node tests/spot.mjs [pipeline|hossegor]     ohne Angabe Saint-Leu
// Prüft einen echten Spot: stimmen die Tabellen, ändern sich die Sektionen mit dem Swell, kommt man bis in den Pass?
import { readFileSync } from 'node:fs'; import { execFile } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { availableParallelism } from 'node:os';
import { TYPES, WAVE, leseFormen } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot } from '../src/autopilot.js';
import { Group, Vector3 } from 'three'; import { leseLand, stelleLand } from '../src/land.js';
import { SPOTS, baueSpot, closeoutFuer, sektionstyp, typenFuer, verlege, waehlen, wellentempo } from '../src/spot.js';

// Was je Spot zu erwarten ist. stellen: Orte auf der Fahrt für die Karte, klein: so weit muss man auf kleinen Swells kommen, in m oder als Anteil der Strecke
const ERWARTET = {
  'saint-leu': { hoehen: [1, 1.8, 2.8], richtungen: [200, 215, 235], stellen: [-10, -120, -250], berge: [2700, 3075], ziel: 'in den Pass', klein: (s) => 150, bis: 'zur Nordecke' },
  pipeline: { hoehen: [1, 1.4, 1.8], richtungen: [285, 300, 310], stellen: [-10, -35, -60], berge: [1100, 1230], ziel: 'in den Kanal', klein: (s) => 0.9 * s.laenge, bis: 'kurz vor den Kanal' },
  // Beachbreak: 36 der 54 gerechneten Swells haben eine Linke, die man fahren kann. Sie sind kurz, und die Bruchstelle wechselt mit dem Swell die Sandbank
  hossegor: { hoehen: [1, 1.6, 2.4], richtungen: [270, 285, 300], stellen: [-10, -35, -60], berge: [700, 900], gipfel: true, ziel: 'in die Rinne', klein: (s) => 0.9 * s.laenge, bis: 'kurz vor die Rinne', strand: true },
};
const ARG = process.argv.slice(2), ORT = ARG.find((a) => a in SPOTS) ?? 'saint-leu', NR = ARG.find((a) => /^\d+$/.test(a)), S = SPOTS[ORT], W = ERWARTET[ORT];

const D = verlege(JSON.parse(readFileSync(new URL(`../public/${S.datei}.json`, import.meta.url), 'utf8')), S), DT = 1 / 240, datei = (n) => { const b = readFileSync(new URL('../public/' + n, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, formen = leseFormen(datei(S.datei + '-formen.bin')), LINIE = { tube: false, air: false, cutback: false };
const name = (s) => `${s.hoehe} m ${s.periode} s ${s.richtung}° ${s.stand > 0 ? '+' : ''}${s.stand}`;

function fahrt(w, pilot) {
  const s = new Surfer(w), a = new Autopilot(pilot); w.reset(); s.reset(); let i, n = 0, sprung = 0, satz = 0, luft = false, heil = true, p = null, v = 0;
  while (s.time < 90 && s.status === 'ride' && s.z > w.ende) {
    if (n++ % 4 === 0) i = a.read(s, 1 / 60); w.step(DT); s.step(DT, i); const q = Math.hypot(...s.v);
    if (p) { const d = Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) - Math.max(q, v) * DT; if (luft && !s.air) satz = Math.max(satz, d); else sprung = Math.max(sprung, d); } p = [...s.p]; v = q; luft = s.air;      // satz: beim Aufsetzen
    heil &&= [...s.p, ...s.v, s.load].every(Number.isFinite) && s.p[1] > -2 && s.p[1] < 9;
  }
  return { weit: Math.min(1, s.z / w.ende), t: s.time, tube: s.tubeBest, airs: s.airs, cut: s.cutbacks, grund: s.reason, sprung, satz, heil };
}

if (NR) {                                                     // Kindprozess: ein Swell
  const sw = D.swells[+NR], w = baueSpot(sw, { formen: process.env.FORM === 'hand' ? null : formen, passung: S.passung });
  // Läuft der Bruch im Spiel so schnell durch wie gerechnet?
  const z0 = W.strand ? -8 : -20, z1 = w.ende + 5; let t0 = 0; while (w.zBreak > z0) w.step(DT); t0 = w.time; while (w.zBreak > z1 && w.time < 200) w.step(DT); let dauer = w.time - t0;
  let soll = 0; for (let z = z0; z > z1; z -= 0.5) { const g = -z / w.netz, i = Math.min(Math.floor(g), sw.k.length - 2); soll += 0.5 * (sw.k[i] + (sw.k[i + 1] - sw.k[i]) * (g - i)) / WAVE.peel; }
  if (W.gipfel) { soll = w.kM; dauer = 0; for (let n = 0; n < 40; n++) { const b = w.ansicht(w.neueBahn({ n, set: n >> 2 }), 1); dauer += (w.roh(b.g, b) - w.roh(b.ende, b)) / (b.g - b.ende) / 40; } }      // jede Welle hat ihr eigenes Tempo, das Mittel über 40 muss stimmen
  console.log(JSON.stringify({ dauer, soll, linie: fahrt(w, LINIE), hoch: fahrt(w, { ...LINIE, lo: 0.45 }), tube: fahrt(w, { air: false, cutback: false, lo: 0.45 }), alles: fahrt(w, {}) })); process.exit();
}

let bad = 0; const check = (n, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${n}  (${info})`); if (!ok) bad++; };
const hole = (o) => waehlen(D, { ...S.vorgabe, ...o }), max = (s) => Math.max(...s.teile.map((t) => t.H)), mittel = (s) => s.laenge / s.dauer;
check('Sektionen lückenlos und in sinnvollen Grenzen', D.swells.every((s) => s.teile[0].von === 0 && s.teile.every((t, i) => (!i || t.von === s.teile[i - 1].bis) && t.bis > t.von && t.H > 0.5 && t.H < 6) && s.k.every((k) => k > 0.2 && k < 1.8)), `${D.swells.length} Swells`);
check('Herkunft des Bodens steht an jeder Sektion', D.swells.every((s) => s.teile.every((t) => t.gemessen + t.interpoliert + t.geschaetzt > 0.97 && t.gemessen + t.interpoliert + t.geschaetzt < 1.03)) && !!D.quelle, 'gemessen + interpoliert + geschätzt = 1');
const g = W.hoehen.map((hoehe) => hole({ hoehe })), hoch = W.hoehen.map((h) => (ORT === 'saint-leu' ? max(hole({ hoehe: h })) : D.swells.filter((s) => s.hoehe === h).reduce((a, s, i, l) => a + max(s) / l.length, 0))), r = W.richtungen.map((richtung) => hole({ richtung }));
check('Größerer Swell, höhere Wellen', hoch[0] < hoch[1] - 0.3 && hoch[1] < hoch[2] - 0.3, hoch.map((h) => h.toFixed(1)).join(' / ') + (ORT === 'saint-leu' ? ' m' : ' m im Mittel, die Bruchstelle wandert mit der Größe'));
const tempo = W.strand ? W.hoehen.map((h) => D.swells.filter((s) => s.hoehe === h).reduce((a, s, i, l) => a + wellentempo(s) / l.length, 0)) : g.map((s) => wellentempo(s));      // am Strand im Mittel, die Bank wechselt
check('Größere Wellen laufen schneller', tempo[0] < tempo[1] && tempo[1] < tempo[2], tempo.map((v) => v.toFixed(1)).join(' / ') + ' m/s');
const schnitt = (q, f = mittel) => { const v = D.swells.filter((s) => s.richtung === q).map(f); return v.reduce((a, b) => a + b) / v.length; };
if (ORT === 'saint-leu') { const west = D.swells.filter((s) => s.richtung === 235).map((s) => mittel(s) - mittel(hole({ ...s, richtung: 200 })));
check('Aus West bricht sie schneller als aus Süd', west.length >= 9 && west.every((d) => d > 0), `in ${west.filter((d) => d > 0).length} von ${west.length} Vergleichen, im Mittel ${[200, 215, 235].map((q) => schnitt(q).toFixed(1)).join(' / ')} m/s aus Süd, Südwest, West`); }
if (W.strand) {      // Wie oft es zumacht, haben wir gesetzt (closeoutFuer). Dass es dabei bleibt, prüft closeout.mjs
  const auf = (l) => l.reduce((a, s) => a + closeoutFuer(S, s).anteil / l.length, 0), gegen = D.swells.filter((s) => s.schluss === 'gegen'), rinne = D.swells.filter((s) => s.schluss === 'rinne');
  check('Kommt der nächste Bruch entgegen, macht sie öfter zu', gegen.length + rinne.length === D.swells.length && auf(gegen) > auf(rinne) + 0.15 && Math.abs(auf(D.swells) - 0.6) < 0.05, `${(100 * auf(gegen)).toFixed(0)} % auf ${gegen.length} Swells, sonst ${(100 * auf(rinne)).toFixed(0)} %, im Mittel ${(100 * auf(D.swells)).toFixed(0)} %`);
  check('Alles passiert auf dem Meer, auch das Ende', D.swells.every((s) => s.strand.every((d) => d >= 99 && d < 420)), `${Math.min(...D.swells.flatMap((s) => s.strand))} bis ${Math.max(...D.swells.map((s) => Math.min(...s.strand)))} m`);
}
if (ORT === 'pipeline') { const d = W.richtungen.map((q) => schnitt(q, (s) => s.dauer)); check('Aus Nordwest ist die Linke kürzer als aus West', d[0] > d[1] + 1 && d[1] > d[2] + 1, `im Mittel ${d.map((x) => x.toFixed(1)).join(' / ')} s aus West, Westnordwest, Nordwest. In echt läuft dann die Rechte`); }
const plan = (s) => s.teile.map((t) => t.art + t.bis + (ORT === 'saint-leu' ? '' : ` ${t.H} m`)).join(ORT === 'saint-leu' ? ' ' : ', '); check('Jeder Swell hat eigene Sektionen', new Set(D.swells.map(plan)).size === D.swells.length, plan(g[1]));
check('In kleinen Wellen keine Tube', (ORT === 'saint-leu' ? [g[0]] : D.swells).every((s) => typenFuer(s).every((t) => t.id !== 'hohl' || (ORT !== 'saint-leu' && t.H >= 2.3))) && sektionstyp({ art: 'hohl', H: 2.5, iribarren: 1.2 }).id === 'hohl', typenFuer(g[0]).map((t) => t.H.toFixed(1)).join(' ') + ' m');
check('Übungswelle bleibt, wie sie war', TYPES.length === 4 && TYPES.map((t) => t.H).join() === '2.45,3,3.4,2.9' && WAVE.peel === 5.2, 'Sektionstypen unverändert');

// Wellenformen vom echten Riff: wie viel Platz ist unter der Lippe, von 2 m vor bis 3 m nach dem Einschlag?
const platz = (w, k) => { const o = [0, 0], mx = { a: k, b: k, m: 0, q: 1 }, P = w.P; let eng = 9; for (let s = -2; s <= 3; s += 0.5) { let best = 0; for (let u = P.uTrough - 20; u < P.uCrest; u += 2) { w.profile(u, s, mx, o); const [x, y] = o; w.profile(u + 1, s, mx, o); if (o[0] >= x) continue; const r = w.ceiling(x, s, mx); if (r < 9) best = Math.max(best, r - y); } eng = Math.min(eng, best); } return eng; };
const hohl = (W.strand ? D.swells : r.concat(g)).flatMap((s) => { const w = baueSpot(s, { formen, passung: S.passung }); return w.P.typen.map((t, k) => (t.id === 'hohl' ? [t.sim?.name, platz(w, k)] : null)).filter(Boolean); });
check('Jede hohle Sektion hat eine am Riff gerechnete Form', hohl.length > 3 && hohl.every(([n]) => n), [...new Set(hohl.map(([n]) => n))].join(', '));
// Hossegor: Vorn auf der Bank wirft die kleine Welle eine Lippe, die in der Rechnung gleich nach dem Einschlag schließt. Da passt niemand hinein, und das bleibt so
const eng = hohl.filter(([n]) => W.strand && n === 'anfang_klein'), weit = hohl.filter((h) => !eng.includes(h));
check('Unter der Lippe ist Platz für den geduckten Fahrer', weit.length > 3 && weit.every(([, p]) => p > 1.0), `mindestens ${Math.min(...weit.map(([, p]) => p)).toFixed(2)} m, gebraucht 0,89 m${eng.length ? `. ${eng.length} kleine Sektionen schließen gleich nach dem Einschlag` : ''}`);

// Landschaft: steht sie richtig herum und an der richtigen Stelle?
const L = leseLand(datei(S.datei + '-land.bin')), K = L.kopf, welt = (e, n, h = 0) => new Vector3(e - K.mitte[0], h, -(n - K.mitte[1])), hoehe = (e, n) => { const x = e - K.mitte[0], y = n - K.mitte[1], q = Math.hypot(x, y); let a = (Math.atan2(x, y) * 180) / Math.PI; if (a < K.von) a += 360; const j = Math.round((a - K.von) / K.schritt), i = K.ringe.findIndex((v) => v >= q); return j < K.richtungen ? L.H[Math.max(i, 0) * K.richtungen + j] / 10 : -1; };
const w0 = baueSpot(g[1], { formen, passung: S.passung }), G = new Group(), punkt = (z, e, n) => { stelleLand(G, { kopf: K }, w0, z, 0); G.updateMatrixWorld(true); return welt(e, n).applyMatrix4(G.matrixWorld); };
const wo = W.stellen.map((z) => { const [e, n] = w0.ort(z), p = punkt(z, e, n), a = (w0.lauf(z) * Math.PI) / 180, v = punkt(z, e + 100 * Math.sin(a), n + 100 * Math.cos(a)); return Math.hypot(p.x, p.z - z) + Math.hypot(v.x - 100, v.z - z); });
check('Der Fahrer steht an seiner Stelle auf der Karte', Math.max(...wo) < 0.01, `Abweichung ${Math.max(...wo).toFixed(3)} m, Welle läuft zum Strand hin`);
check('Die Fahrt bleibt auf dem Wasser', D.swells.every((s) => s.ort.every(([e, n]) => hoehe(e, n) <= (W.strand ? Math.max(0, s.stand) : 0))), W.strand ? 'auch am Ende reicht die Flut darüber' : 'alle Wege über dem Riff'); const top = Math.max(...L.H) / 10;
check('Berge und Ort stimmen', top > W.berge[0] && top < W.berge[1] && Array.from({ length: K.haeuser }, (_, i) => L.haus[(i * L.haus.length) / K.haeuser + 2] / 10).every((h) => h > 0.5) && /Copernicus/.test(K.quelle), `höchster Punkt ${Math.round(top)} m, ${K.haeuser} Häuser, alle an Land`);
if (K.strand) {      // Leute, Schirme und Rettungsturm: alle auf dem Trockenen, keiner im anderen, jede Spalte gibt es auf der Tafel
  const S = K.strand, L2 = S.orte.map(([e, n]) => hoehe(e + K.mitte[0], n + K.mitte[1])), eng = Math.min(...S.orte.flatMap((a, i) => S.orte.slice(i + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
  check('Am Strand stehen alle trocken und einzeln', S.orte.length > 40 && L2.every((h) => h > 0.6 && h < 8) && hoehe(S.turm[0] + K.mitte[0], S.turm[1] + K.mitte[1]) > 1.2 && eng > 0.8 && S.orte.every((q) => q[2] >= 0 && q[2] < S.spalten), `${S.orte.length} Leute und Dinge, tiefster Platz ${Math.min(...L2).toFixed(1)} m, engster Abstand ${eng.toFixed(1)} m`);
}

// Gefahren wird jeder Swell, vier Fahrten je Swell
const erg = [], offen = D.swells.map((_, i) => i);
const eins = (i) => new Promise((ok, no) => execFile(process.execPath, [fileURLToPath(import.meta.url), ORT, String(i)], (e, out) => (e ? no(e) : ok(JSON.parse(out)))));
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() >> 1)) }, async () => { while (offen.length) { const i = offen.shift(); erg.push({ i, s: D.swells[i], ...(await eins(i)) }); } })); erg.sort((a, b) => a.i - b.i);
for (const e of erg) console.log(`       ${name(e.s).padEnd(20)} ${['linie', 'hoch', 'tube', 'alles'].map((k) => `${k} ${Math.round(e[k].weit * 100)} %`).join(', ')}, Tube ${Math.max(e.tube.tube, e.alles.tube).toFixed(1)} s, Cutbacks ${e.alles.cut}`);
const alle = erg.flatMap((e) => [e.linie, e.hoch, e.tube, e.alles]), durch = (e) => Math.max(e.linie.weit, e.hoch.weit) >= 1;
const lauf = erg.reduce((a, e) => a + e.dauer / e.soll, 0) / erg.length; check(W.gipfel ? 'Der Bruch läuft im Mittel so schnell wie gerechnet, jede Welle etwas anders' : 'Der Bruch läuft so schnell wie gerechnet', erg.every((e) => Math.abs(e.dauer / e.soll - 1) < (W.gipfel ? 0.3 : 0.05)) && Math.abs(lauf - 1) < 0.08, `im Mittel ${(100 * (lauf - 1)).toFixed(1)} %, größte Abweichung ${(100 * Math.max(...erg.map((e) => Math.abs(e.dauer / e.soll - 1)))).toFixed(1)} %`);
// Wo eine Fahrt ab 1,8 m vorher endet, muss die Rechnung dort eine Sektion haben, die zumacht. Kleine Wellen sind an der schnellen Nordecke (160 bis 210 m) oft zu langsam
const zuDa = (e) => { const z = Math.max(e.linie.weit, e.hoch.weit) * e.s.laenge; return e.s.teile.some((t) => t.art === 'zu' && z > t.von && z < t.bis + 30); }, gross = erg.filter((e) => e.s.hoehe > 1), klein = erg.filter((e) => e.s.hoehe === 1);
check(`Mittlere und große Swells gehen bis ${W.ziel}`, gross.every((e) => durch(e) || zuDa(e)) && gross.filter(durch).length >= (W.strand ? gross.length : 34), `${gross.filter(durch).length} von ${gross.length}, sonst macht dort eine Sektion zu`);
check(`Kleine Swells kommen mindestens bis ${W.bis}`, klein.every((e) => Math.max(e.linie.weit, e.hoch.weit) * e.s.laenge > W.klein(e.s) || (ORT !== 'saint-leu' && zuDa(e))), `${klein.filter(durch).length} von ${klein.length} bis ${W.ziel}`);
if (W.strand) { const t = erg.map((e) => Math.max(e.tube.tube, e.alles.tube)); check('Tube klappt auf den hohlsten Swells', t.filter((x) => x >= 1).length >= 3, `auf ${t.filter((x) => x >= 1).length} von ${t.length}, bis ${Math.max(...t).toFixed(1)} s`); }
else check('Tube klappt am mittleren Swell', erg.find((e) => e.s === g[1])?.tube.tube > 2, `${erg.find((e) => e.s === g[1])?.tube.tube.toFixed(1)} s`);
check('Keine Sprünge und keine unmöglichen Werte', alle.every((f) => f.heil && f.sprung < 0.25 && f.satz < 0.5), `höchstens ${Math.max(...alle.map((f) => f.sprung)).toFixed(2)} m, beim Aufsetzen ${Math.max(...alle.map((f) => f.satz)).toFixed(2)} m`);
process.exit(bad ? 1 : 0);
