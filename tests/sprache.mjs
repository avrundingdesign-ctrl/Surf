// Ist alles übersetzt? Sucht die deutschen Texte in Code und Startseite und vergleicht sie mit englisch.js: node tests/sprache.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { EN } from '../src/englisch.js';
import { SPRACHE, t, zahl } from '../src/sprache.js';
import { BOARDS, TOW, rideValues, traits } from '../src/boards.js'; import { STUFEN } from '../src/stufen.js'; import { KAMERAS } from '../src/kamera.js'; import { SPOTS } from '../src/spot.js'; import { SCHRITTE } from '../src/lernen.js'; import { VORGABEN } from '../src/windmenu.js'; import { HALTUNGEN } from '../src/boardmenu.js'; import { ORTE, UEBUNG } from '../src/welt.js';
let bad = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}${info === '' ? '' : `  (${info})`}`); if (!ok) bad++; };
const lies = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), gebraucht = new Map(), will = (text, wo) => text && gebraucht.set(text, wo);
check('Ohne Browser immer Deutsch', SPRACHE === 'de' && t('Pause') === 'Pause' && zahl(1.25) === '1,3' && t('{0} Punkte', 5) === '5 Punkte');

// t('…') im Code, dazu Texte, die erst bei der Anzeige durch t() laufen: alles in Anführungszeichen, was nach einem Satz aussieht
for (const f of readdirSync(new URL('../src/', import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'englisch.js')) {
  const s = lies('src/' + f).replace(/^\s*\/\/.*$/gm, '');
  for (const m of s.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) will(m[1], f);
  for (const m of s.matchAll(/\bt\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) for (const k of m[1].matchAll(/[?:]\s*'((?:[^'\\]|\\.)*)'/g)) will(k[1], f);
}
const main = lies('src/main.js'); for (const m of main.matchAll(/tip = [^;]*?;/g)) for (const k of m[0].matchAll(/'((?:[^'\\]|\\.)*)'/g)) if (/\p{L}{3}/u.test(k[1])) will(k[1], 'main.js Hinweis');
for (const m of main.matchAll(/(?:TEXT|REKORD|FEHLER|ORTE) = \{([^}]*)\}/g)) for (const k of m[1].matchAll(/:\s*'((?:[^'\\]|\\.)*)'/g)) will(k[1], 'main.js Tabelle');
for (const m of main.matchAll(/(?:NICHT|OHNE) = '([^']*)'/g)) will(m[1], 'main.js');
for (const m of lies('src/start.js').matchAll(/zeigeHalt\('([^']*)', '([^']*)'/g)) { will(m[1], 'start.js'); will(m[2], 'start.js'); } for (const m of lies('src/start.js').matchAll(/\['([^']*)', /g)) will(m[1], 'start.js');
for (const f of ['surfer', 'ablauf', 'paddler', 'schlepp']) for (const m of lies(`src/${f}.js`).matchAll(/'([A-ZÄÖÜ][a-zäöüß][^'<>{}]*\s[^'<>{}]*)'/g)) will(m[1], f);
will(TOW.name, 'boards'); will(TOW.text, 'boards'); for (const m of lies('src/kamera.js').matchAll(/\['(?:klippe|tele)', '([^']*)'\]/g)) will(m[1], 'kamera');
{ const s = lies('src/nazarespiel.js'); for (const m of s.matchAll(/setz\([^;]*?, '([^']*)'\)/g)) will(m[1], 'nazarespiel'); for (const m of s.matchAll(/return [^;`]*;/g)) for (const k of m[0].matchAll(/'((?=[^']*\p{L}{4}[^']* )[^']*)'/gu)) will(k[1], 'nazarespiel Hinweis'); }
for (const b of Object.values(BOARDS)) { will(b.name, 'boards'); will(b.text, 'boards'); } Object.keys(traits(rideValues(BOARDS.shortboard))).forEach((k) => will(k, 'boards')); for (const s of Object.values(STUFEN)) { will(s.name, 'stufen'); will(s.text, 'stufen'); will(s.welle, 'stufen'); }
for (const k of Object.values(KAMERAS)) will(k.name, 'kamera'); for (const s of SCHRITTE) { will(s.text, 'lernen'); will(s.lob, 'lernen'); } for (const [n] of VORGABEN) will(n, 'windmenu'); for (const x of Object.values(HALTUNGEN).flat()) will(x, 'boardmenu');
for (const o of Object.values(SPOTS)) { will(o.name, 'spot'); will(o.weg, 'spot'); will(o.fuss, 'spot'); for (const w of Object.values(o.wort)) Object.values(w).forEach((x) => will(x, 'spot')); } for (const m of /WAHL = (\[\[.*?\]\]);/s.exec(lies('src/spot.js'))[1].matchAll(/\['\w+', '([^']*)'/g)) will(m[1], 'spot');
for (const m of /HIMMEL = \[([^\]]*)\]/.exec(lies('src/windmenu.js'))[1].matchAll(/'([^']*)'/g)) will(m[1], 'windmenu'); for (const m of /get name\(\).*$/m.exec(lies('src/wind.js'))[0].matchAll(/'([^']*)'/g)) will(m[1], 'wind');
for (const m of /STUFE = (\[\[.*?\]\]);/.exec(lies('src/wertung.js'))[1].matchAll(/'([^']*)'/g)) will(m[1], 'wertung'); for (const m of /NAMEN = \{(.*?)\};/.exec(lies('src/wertung.js'))[1].matchAll(/'([^']*)'/g)) will(m[1], 'wertung');
for (const s of JSON.parse(lies('public/uluwatu.json')).swells) will(s.name, 'uluwatu.json');
for (const o of [...Object.values(ORTE), UEBUNG]) { will(o.name, 'welt'); will(o.land, 'welt'); will(o.satz, 'welt'); }
// Startseite
const html = lies('index.html').replace(/<style>[\s\S]*?<\/style>/, ''); for (const [, tag, attr, innen] of html.matchAll(/<(dt|dd|h2|h3|p|button|small)\b([^>]*)>([\s\S]*?)<\/\1>/g)) if (!attr.includes('data-fest') && !/<(p|button|a|strong)\b/.test(innen) && /\p{L}{2}/u.test(innen.replace(/<kbd>(?!Leertaste).*?<\/kbd>/g, '').replace(/<[^>]*>/g, ''))) will(innen.replace(/\s+/g, ' ').trim(), 'index.html'); for (const m of html.matchAll(/aria-label="([^"]*)"/g)) will(m[1], 'index.html');
for (const x of ['Tube', 'Rampe', 'Closeout', 'Ton', 'Wähle deinen Surfernamen', 'Weißwasser', 'Pocket', 'Schulter', '<kbd>←</kbd> <kbd>→</kbd> 3 Sekunden springen', 'Konto anlegen', 'Anmelden', 'Leg ein Konto an, um deinen Highscore online zu speichern.']) will(x, 'index.html');

const fehlt = [...gebraucht].filter(([k]) => !Object.hasOwn(EN, k)), zuviel = Object.keys(EN).filter((k) => !gebraucht.has(k));
check(`${gebraucht.size} Texte gefunden, alle übersetzt`, gebraucht.size > 200 && !fehlt.length, fehlt.map(([k, wo]) => `${wo}: „${k}"`).join(' | '));
check('Keine Übersetzung übrig', !zuviel.length, zuviel.join(' | '));
const kbd = (s) => [...s.matchAll(/<kbd>(.*?)<\/kbd>/g)].map((m) => (m[1] === 'Leertaste' ? 'Space' : m[1])).sort().join(), platz = (s) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join();
const schief = Object.entries(EN).filter(([a, b]) => platz(a) !== platz(b) || kbd(a) !== kbd(b)).map(([a]) => a); check('Tasten und Platzhalter sind in beiden Sprachen gleich', !schief.length, schief.join(' | '));
check('Kein deutscher Rest im Englischen', !Object.values(EN).some((s) => /[äöüß]|\b(und|oder|nicht|die|der|das|dein|mit)\b/i.test(s.replace(/\bdie\b/g, ''))), Object.values(EN).filter((s) => /[äöüß]|\b(und|oder|nicht|der|das|dein|mit)\b/i.test(s)).join(' | '));
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
