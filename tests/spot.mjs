// Prüft den echten Spot: stimmen die Tabellen, ändern sich die Sektionen mit dem Swell, kommt man bis in den Pass?
import { readFileSync } from 'node:fs'; import { execFile } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { availableParallelism } from 'node:os';
import { TYPES, WAVE, leseFormen } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot } from '../src/autopilot.js';
import { Group, Vector3 } from 'three'; import { leseLand, stelleLand } from '../src/land.js';
import { baueSpot, sektionstyp, typenFuer, waehlen, wellentempo } from '../src/spot.js';

const D = JSON.parse(readFileSync(new URL('../public/saint-leu.json', import.meta.url), 'utf8')), DT = 1 / 240, datei = (n) => { const b = readFileSync(new URL('../public/' + n, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, formen = leseFormen(datei('saint-leu-formen.bin')), LINIE = { tube: false, air: false, cutback: false };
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

if (process.argv[2]) {                                                     // Kindprozess: ein Swell
  const sw = D.swells[+process.argv[2]], w = baueSpot(sw, { formen: process.env.FORM === 'hand' ? null : formen });
  // Läuft der Bruch im Spiel so schnell durch wie gerechnet?
  const z0 = -20, z1 = w.ende + 5; let t0 = 0; while (w.zBreak > z0) w.step(DT); t0 = w.time; while (w.zBreak > z1 && w.time < 200) w.step(DT); const dauer = w.time - t0;
  let soll = 0; for (let z = z0; z > z1; z -= 0.5) { const g = -z / w.netz, i = Math.min(Math.floor(g), sw.k.length - 2); soll += 0.5 * (sw.k[i] + (sw.k[i + 1] - sw.k[i]) * (g - i)) / WAVE.peel; }
  console.log(JSON.stringify({ dauer, soll, linie: fahrt(w, LINIE), hoch: fahrt(w, { ...LINIE, lo: 0.45 }), tube: fahrt(w, { air: false, cutback: false, lo: 0.45 }), alles: fahrt(w, {}) })); process.exit();
}

let bad = 0; const check = (n, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${n}  (${info})`); if (!ok) bad++; };
const hole = (o) => waehlen(D, o), max = (s) => Math.max(...s.teile.map((t) => t.H)), mittel = (s) => s.laenge / s.dauer;
check('Sektionen lückenlos und in sinnvollen Grenzen', D.swells.every((s) => s.teile[0].von === 0 && s.teile.every((t, i) => (!i || t.von === s.teile[i - 1].bis) && t.bis > t.von && t.H > 0.5 && t.H < 6) && s.k.every((k) => k > 0.2 && k < 1.8)), `${D.swells.length} Swells`);
check('Herkunft des Bodens steht an jeder Sektion', D.swells.every((s) => s.teile.every((t) => t.gemessen + t.interpoliert + t.geschaetzt > 0.97 && t.gemessen + t.interpoliert + t.geschaetzt < 1.03)) && !!D.quelle, 'gemessen + interpoliert + geschätzt = 1');
const g = [1, 1.8, 2.8].map((hoehe) => hole({ hoehe })), r = [200, 215, 235].map((richtung) => hole({ richtung }));
check('Größerer Swell, höhere Wellen', max(g[0]) < max(g[1]) - 0.3 && max(g[1]) < max(g[2]) - 0.3, g.map((s) => max(s).toFixed(1)).join(' / ') + ' m');
check('Größere Wellen laufen schneller', wellentempo(g[0]) < wellentempo(g[1]) && wellentempo(g[1]) < wellentempo(g[2]), g.map((s) => wellentempo(s).toFixed(1)).join(' / ') + ' m/s');
const west = D.swells.filter((s) => s.richtung === 235).map((s) => mittel(s) - mittel(hole({ ...s, richtung: 200 }))), schnitt = (q) => { const v = D.swells.filter((s) => s.richtung === q).map(mittel); return v.reduce((a, b) => a + b) / v.length; };
check('Aus West bricht sie schneller als aus Süd', west.length >= 9 && west.every((d) => d > 0), `in ${west.filter((d) => d > 0).length} von ${west.length} Vergleichen, im Mittel ${[200, 215, 235].map((q) => schnitt(q).toFixed(1)).join(' / ')} m/s aus Süd, Südwest, West`);
const plan = (s) => s.teile.map((t) => t.art + t.bis).join(' '); check('Jeder Swell hat eigene Sektionen', new Set(D.swells.map(plan)).size === D.swells.length, plan(g[1]));
check('In kleinen Wellen keine Tube', typenFuer(g[0]).every((t) => t.id !== 'hohl') && sektionstyp({ art: 'hohl', H: 2.5, iribarren: 1.2 }).id === 'hohl', typenFuer(g[0]).map((t) => t.H.toFixed(1)).join(' ') + ' m');
check('Übungswelle bleibt, wie sie war', TYPES.length === 4 && TYPES.map((t) => t.H).join() === '2.45,3,3.4,2.9' && WAVE.peel === 5.2, 'Sektionstypen unverändert');

// Wellenformen vom echten Riff: wie viel Platz ist unter der Lippe, von 2 m vor bis 3 m nach dem Einschlag?
const platz = (w, k) => { const o = [0, 0], mx = { a: k, b: k, m: 0 }, P = w.P; let eng = 9; for (let s = -2; s <= 3; s += 0.5) { let best = 0; for (let u = P.uTrough - 20; u < P.uCrest; u += 2) { w.profile(u, s, mx, o); const [x, y] = o; w.profile(u + 1, s, mx, o); if (o[0] >= x) continue; const r = w.ceiling(x, s, mx); if (r < 9) best = Math.max(best, r - y); } eng = Math.min(eng, best); } return eng; };
const hohl = r.concat(g).flatMap((s) => { const w = baueSpot(s, { formen }); return w.P.typen.map((t, k) => (t.id === 'hohl' ? [t.sim?.name, platz(w, k)] : null)).filter(Boolean); });
check('Jede hohle Sektion hat eine am Riff gerechnete Form', hohl.length > 3 && hohl.every(([n]) => n), [...new Set(hohl.map(([n]) => n))].join(', '));
check('Unter der Lippe ist Platz für den geduckten Fahrer', hohl.every(([, p]) => p > 1.0), `mindestens ${Math.min(...hohl.map(([, p]) => p)).toFixed(2)} m, gebraucht 0,89 m`);

// Landschaft: steht sie richtig herum und an der richtigen Stelle?
const L = leseLand(datei('saint-leu-land.bin')), K = L.kopf, welt = (e, n, h = 0) => new Vector3(e - K.mitte[0], h, -(n - K.mitte[1])), hoehe = (e, n) => { const x = e - K.mitte[0], y = n - K.mitte[1], q = Math.hypot(x, y); let a = (Math.atan2(x, y) * 180) / Math.PI; if (a < K.von) a += 360; const j = Math.round((a - K.von) / K.schritt), i = K.ringe.findIndex((v) => v >= q); return j < K.richtungen ? L.H[Math.max(i, 0) * K.richtungen + j] / 10 : -1; };
const w0 = baueSpot(g[1], { formen }), G = new Group(), punkt = (z, e, n) => { stelleLand(G, { kopf: K }, w0, z, 0); G.updateMatrixWorld(true); return welt(e, n).applyMatrix4(G.matrixWorld); };
const wo = [-10, -120, -250].map((z) => { const [e, n] = w0.ort(z), p = punkt(z, e, n), a = (w0.lauf(z) * Math.PI) / 180, v = punkt(z, e + 100 * Math.sin(a), n + 100 * Math.cos(a)); return Math.hypot(p.x, p.z - z) + Math.hypot(v.x - 100, v.z - z); });
check('Der Fahrer steht an seiner Stelle auf der Karte', Math.max(...wo) < 0.01, `Abweichung ${Math.max(...wo).toFixed(3)} m, Welle läuft zum Strand hin`);
check('Die Fahrt bleibt auf dem Wasser', D.swells.every((s) => s.ort.every(([e, n]) => hoehe(e, n) <= 0)), 'alle Wege über dem Riff'); const top = Math.max(...L.H) / 10;
check('Berge und Ort stimmen', top > 2700 && top < 3075 && Array.from({ length: K.haeuser }, (_, i) => L.haus[i * 7 + 2] / 10).every((h) => h > 0.5) && /Copernicus/.test(K.quelle), `höchster Punkt ${Math.round(top)} m, ${K.haeuser} Häuser, alle an Land`);

// Gefahren wird jeder Swell, vier Fahrten je Swell
const erg = [], offen = D.swells.map((_, i) => i);
const eins = (i) => new Promise((ok, no) => execFile(process.execPath, [fileURLToPath(import.meta.url), String(i)], (e, out) => (e ? no(e) : ok(JSON.parse(out)))));
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() >> 1)) }, async () => { while (offen.length) { const i = offen.shift(); erg.push({ i, s: D.swells[i], ...(await eins(i)) }); } })); erg.sort((a, b) => a.i - b.i);
for (const e of erg) console.log(`       ${name(e.s).padEnd(20)} ${['linie', 'hoch', 'tube', 'alles'].map((k) => `${k} ${Math.round(e[k].weit * 100)} %`).join(', ')}, Tube ${Math.max(e.tube.tube, e.alles.tube).toFixed(1)} s, Cutbacks ${e.alles.cut}`);
const alle = erg.flatMap((e) => [e.linie, e.hoch, e.tube, e.alles]), durch = (e) => Math.max(e.linie.weit, e.hoch.weit) >= 1;
check('Der Bruch läuft so schnell wie gerechnet', erg.every((e) => Math.abs(e.dauer / e.soll - 1) < 0.05), `größte Abweichung ${(100 * Math.max(...erg.map((e) => Math.abs(e.dauer / e.soll - 1)))).toFixed(1)} %`);
// Wo eine Fahrt ab 1,8 m vorher endet, muss die Rechnung dort eine Sektion haben, die zumacht. Kleine Wellen sind an der schnellen Nordecke (160 bis 210 m) oft zu langsam
const zuDa = (e) => { const z = Math.max(e.linie.weit, e.hoch.weit) * e.s.laenge; return e.s.teile.some((t) => t.art === 'zu' && z > t.von && z < t.bis + 30); }, gross = erg.filter((e) => e.s.hoehe > 1), klein = erg.filter((e) => e.s.hoehe === 1);
check('Mittlere und große Swells gehen bis in den Pass', gross.every((e) => durch(e) || zuDa(e)) && gross.filter(durch).length >= 34, `${gross.filter(durch).length} von ${gross.length}, sonst macht dort eine Sektion zu`);
check('Kleine Swells kommen mindestens bis zur Nordecke', klein.every((e) => Math.max(e.linie.weit, e.hoch.weit) * e.s.laenge > 150), `${klein.filter(durch).length} von ${klein.length} bis in den Pass`);
check('Tube klappt am mittleren Swell', erg.find((e) => e.s === g[1])?.tube.tube > 2, `${erg.find((e) => e.s === g[1])?.tube.tube.toFixed(1)} s`);
check('Keine Sprünge und keine unmöglichen Werte', alle.every((f) => f.heil && f.sprung < 0.25 && f.satz < 0.5), `höchstens ${Math.max(...alle.map((f) => f.sprung)).toFixed(2)} m, beim Aufsetzen ${Math.max(...alle.map((f) => f.satz)).toFixed(2)} m`);
process.exit(bad ? 1 : 0);
