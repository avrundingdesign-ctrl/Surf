// Alle Tests, höchstens vier gleichzeitig: npm test
import { spawn } from 'node:child_process';
const LISTE = ['ride.mjs', 'stufen.mjs', 'spot.mjs', 'boards.mjs', 'paddel.mjs grund', 'paddel.mjs runde', 'paddel.mjs spot1', 'paddel.mjs spot2', 'paddel.mjs spot3', 'wind.mjs modell', 'wind.mjs fahrt', 'wind.mjs welle', 'wind.mjs spot', 'figur.mjs shortboard', 'figur.mjs fish', 'figur.mjs longboard', 'figur.mjs fishdick', 'spot.mjs pipeline', 'paddel.mjs pipeline weg', 'paddel.mjs pipeline spot1', 'paddel.mjs pipeline spot2', 'paddel.mjs pipeline spot3'], dir = new URL('.', import.meta.url); let bad = 0;
const lauf = (t) => new Promise((fertig) => { const [datei, ...rest] = t.split(' '), p = spawn(process.execPath, [new URL(datei, dir).pathname, ...rest]); let o = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (o += d)); p.on('close', (code) => { if (code) bad++; console.log(`=== ${t}${code ? '  FEHLER' : ''}\n${o}`); fertig(); }); });
await Promise.all([0, 1, 2, 3].map(async () => { while (LISTE.length) await lauf(LISTE.shift()); }));
console.log(bad ? `${bad} Teile mit Fehlern` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
