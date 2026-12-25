// Bilder der Küste von Nazaré aus den Blicken beim Fahren, im Wasser und in der Wiederholung: node werkzeug/nazare.mjs <ziel ohne Endung> [blicke mit Komma]
// SPIEL und PORT wie in chrome.mjs. Die Seite dazu ist werkzeug/nazare.html
import { chrome, SPIEL } from './chrome.mjs';
const [, , ziel = 'nazare', nur = ''] = process.argv;
await chrome(async ({ ev, bild, seite }) => { await seite(`${SPIEL}werkzeug/nazare.html`); for (const n of JSON.parse(await ev('JSON.stringify(Object.keys(__szurf.BLICKE))'))) { if (nur && !nur.split(',').includes(n)) continue; const d = await ev(`__szurf.blick('${n}')`); await bild(`${ziel}_${n}.jpg`, 0.7); console.log(n, d, 'Dreiecke'); } }, { w: 1920, h: 1080 });
