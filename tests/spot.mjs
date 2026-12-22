// Prüft den echten Spot: stimmen die Tabellen, ändern sich die Sektionen mit dem Swell, kommt man bis in den Pass?
import { readFileSync } from 'node:fs'; import { execFile } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { availableParallelism } from 'node:os';
import { TYPES, WAVE } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot } from '../src/autopilot.js';
import { baueSpot, sektionstyp, typenFuer, waehlen, wellentempo } from '../src/spot.js';

const D = JSON.parse(readFileSync(new URL('../public/saint-leu.json', import.meta.url), 'utf8')), DT = 1 / 240, LINIE = { tube: false, air: false, cutback: false };
const name = (s) => `${s.hoehe} m ${s.periode} s ${s.richtung}° ${s.stand > 0 ? '+' : ''}${s.stand}`;

function fahrt(w, pilot) {
  const s = new Surfer(w), a = new Autopilot(pilot); w.reset(); s.reset(); let i, n = 0, sprung = 0, heil = true, p = null, v = 0;
  while (s.time < 90 && s.status === 'ride' && s.z > w.ende) {
    if (n++ % 4 === 0) i = a.read(s, 1 / 60); w.step(DT); s.step(DT, i); const q = Math.hypot(...s.v);
    if (p) sprung = Math.max(sprung, Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) - Math.max(q, v) * DT); p = [...s.p]; v = q;
    heil &&= [...s.p, ...s.v, s.load].every(Number.isFinite) && s.p[1] > -2 && s.p[1] < 9;
  }
  return { weit: Math.min(1, s.z / w.ende), t: s.time, tube: s.tubeBest, airs: s.airs, cut: s.cutbacks, grund: s.reason, sprung, heil };
}

if (process.argv[2]) {                                                     // Kindprozess: ein Swell
  const sw = D.swells[+process.argv[2]], w = baueSpot(sw);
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
check('Je mehr West im Swell, desto schneller bricht sie', mittel(r[2]) > mittel(r[1]) + 0.5 && mittel(r[2]) > mittel(r[0]) + 0.5, r.map((s) => mittel(s).toFixed(1)).join(' / ') + ' m/s aus Süd, Südwest, West');
const plan = (s) => s.teile.map((t) => t.art + t.bis).join(' '); check('Jeder Swell hat eigene Sektionen', new Set(D.swells.map(plan)).size === D.swells.length, plan(g[1]));
check('In kleinen Wellen keine Tube', typenFuer(g[0]).every((t) => t.id !== 'hohl') && sektionstyp({ art: 'hohl', H: 2.5, iribarren: 1.2 }).id === 'hohl', typenFuer(g[0]).map((t) => t.H.toFixed(1)).join(' ') + ' m');
check('Übungswelle bleibt, wie sie war', TYPES.length === 4 && TYPES.map((t) => t.H).join() === '2.45,3,3.4,2.9' && WAVE.peel === 5.2, 'Sektionstypen unverändert');

// Gefahren wird eine Auswahl: alle Größen und Richtungen bei mittlerem Wasser, dazu Ebbe, Flut und die kurze Periode
const wahl = [...new Set([...[1, 1.8, 2.8].flatMap((hoehe) => [200, 215, 235].map((richtung) => ({ hoehe, richtung }))), { stand: -0.3 }, { stand: 0.5 }, { periode: 12 }].map((o) => D.swells.indexOf(hole(o))))], erg = [], offen = [...wahl];
const eins = (i) => new Promise((ok, no) => execFile(process.execPath, [fileURLToPath(import.meta.url), String(i)], (e, out) => (e ? no(e) : ok(JSON.parse(out)))));
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() >> 1)) }, async () => { while (offen.length) { const i = offen.shift(); erg.push({ i, s: D.swells[i], ...(await eins(i)) }); } })); erg.sort((a, b) => a.i - b.i);
for (const e of erg) console.log(`       ${name(e.s).padEnd(20)} ${['linie', 'hoch', 'tube', 'alles'].map((k) => `${k} ${Math.round(e[k].weit * 100)} %`).join(', ')}, Tube ${Math.max(e.tube.tube, e.alles.tube).toFixed(1)} s, Cutbacks ${e.alles.cut}`);
const alle = erg.flatMap((e) => [e.linie, e.hoch, e.tube, e.alles]), schwer = (s) => s.hoehe === 1 && s.richtung === 235;
check('Der Bruch läuft so schnell wie gerechnet', erg.every((e) => Math.abs(e.dauer / e.soll - 1) < 0.05), `größte Abweichung ${(100 * Math.max(...erg.map((e) => Math.abs(e.dauer / e.soll - 1)))).toFixed(1)} %`);
check('Bis in den Pass fahrbar', erg.filter((e) => !schwer(e.s)).every((e) => Math.max(e.linie.weit, e.hoch.weit) >= 1), `${erg.filter((e) => Math.max(e.linie.weit, e.hoch.weit) >= 1).length} von ${erg.length} Swells, klein aus West macht zu`);
check('Tube klappt am mittleren Swell', erg.find((e) => e.s === g[1])?.tube.tube > 2, `${erg.find((e) => e.s === g[1])?.tube.tube.toFixed(1)} s`);
check('Keine Sprünge und keine unmöglichen Werte', alle.every((f) => f.heil && f.sprung < 0.25), `höchstens ${Math.max(...alle.map((f) => f.sprung)).toFixed(2)} m`);
process.exit(bad ? 1 : 0);
