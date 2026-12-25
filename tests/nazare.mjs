// node tests/nazare.mjs     Prüft die Daten zu Nazaré: drei Linke von zusammen passender Größe, Küste vollständig und klein genug zum Laden
import { readFileSync, statSync } from 'node:fs'; import { leseNazare } from '../src/nazareland.js';
const pub = new URL('../public/', import.meta.url); let fehler = 0; const pruefe = (gut, was) => { console.log(`${gut ? 'ok    ' : 'FEHLER'} ${was}`); if (!gut) fehler++; };
const { swells, netz } = JSON.parse(readFileSync(new URL('nazare.json', pub), 'utf8'));
pruefe(swells.map((s) => s.wand).join() === '12,15,20', 'Wände 12, 15 und 20 m');
for (const s of swells) {
  const v = s.k.map((k) => 5.2 / k), zeit = v.reduce((t, a) => t + netz / a, 0), kmh = Math.max(...v.map((a) => Math.hypot(a, s.c))) * 3.6, [a, b] = [s.ort[0], s.ort.at(-1)];
  pruefe(b[1] > a[1] + 80, `${s.wand} m: Die Linke läuft nach Norden, vom Leuchtturm weg (${a} bis ${b})`);
  pruefe(Math.abs(zeit - s.dauer) < 1.5 && s.dauer > 10, `${s.wand} m: ${s.dauer} s ab dem Einschlag, aus den Tabellen ${zeit.toFixed(1)} s`);
  pruefe(kmh < 95, `${s.wand} m: über Grund höchstens ${kmh.toFixed(0)} km/h`); pruefe(Math.abs(s.passung - 1) < 0.05, `${s.wand} m: Höhe um ${((s.passung - 1) * 100).toFixed(1)} % angepasst`);
  pruefe(Math.max(...s.hoehe_wand) <= s.wand + 0.1 && s.ort.length === s.lauf.length && s.ort.length === s.tiefe.length, `${s.wand} m: Tabellen passen zusammen`);
}
const roh = readFileSync(new URL('nazare-land.bin', pub)), land = leseNazare(roh.buffer.slice(roh.byteOffset, roh.byteOffset + roh.length)), T = land.teile;
const punkte = (t) => { const { a, ab, skala } = t.p, o = []; for (let i = 0; i < a.length; i += 3) o.push([0, 1, 2].map((k) => a[i + k] * skala[k] + ab[k])); return o; };
const fort = punkte(T.fort), turm = fort.filter(([x, , z]) => Math.hypot(x, z) < 1.3), spitze = Math.max(...turm.map((p) => p[1])); pruefe(spitze > 51 && spitze < 56, `Der Leuchtturm steht am Nullpunkt, Spitze der Wetterfahne ${spitze.toFixed(1)} m hoch`);
const fels = punkte(T.fels), sued = fels.filter(([x]) => x < 60 && x > -30).map((p) => p[1]); pruefe(Math.max(...sued) > 38 && Math.max(...sued) < 48, `Fels unter dem Fort bis ${Math.max(...sued).toFixed(0)} m`);
const meer = punkte(T.land).filter(([x, y, z]) => x < -150 && z < 300 && z > -2500 && y > 1); pruefe(!meer.length, 'Vor dem Strand liegt kein Land im Wasser');
for (const [n, t] of Object.entries(T)) if (t.t) { let m = 0; for (const i of t.t.a) if (i > m) m = i; pruefe(m < t.p.n / 3 && t.t.n % 3 === 0, `${n}: ${t.t.n / 3} Dreiecke`); }
const mb = ['nazare.json', 'nazare-land.bin', 'nazare-fels.webp', 'nazare-fort.webp', 'nazare-boden.webp'].reduce((s, n) => s + statSync(new URL(n, pub)).size, 0) / 1e6; pruefe(mb < 8, `${mb.toFixed(2)} MB zu laden, erlaubt sind 8`);
console.log(fehler ? `${fehler} Fehler` : 'Nazaré in Ordnung'); process.exit(fehler ? 1 : 0);
