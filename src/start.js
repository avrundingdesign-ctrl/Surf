// Einstieg: übersetzt die Seite, prüft, ob das Spiel hier laufen kann, zeigt die Weltkarte oder gleich das Laden und holt dann main.js.
// main.js kommt erst danach, damit ein Handy nicht 17 MB lädt, nur um einen Hinweis zu sehen. Es liest die Adresse beim Laden, darum steht der Spot vorher darin.
import { SPRACHE, t, uebersetzeSeite } from './sprache.js';
import { beiFortschritt, vorab } from './laden.js';
import { ALLE, adresse, ort, zurKarte } from './welt.js';
import { WeltMenu } from './weltmenu.js';

const $ = (q) => document.querySelector(q), feld = $('#laden'), lauf = $('#laden .lauf'), halt = $('#laden .halt'), seite = SPRACHE === 'de' ? '/surf-it' : '/en/surf-it';
uebersetzeSeite();

function zeigeHalt(titel, text, knoepfe) {
  lauf.hidden = true; halt.hidden = false; halt.querySelector('h2').textContent = t(titel); halt.querySelector('p').textContent = t(text);
  halt.querySelector('.reihe').replaceChildren(...knoepfe.map(([name, tun], i) => { const k = document.createElement(typeof tun === 'string' ? 'a' : 'button'); k.className = i ? 'knopf' : 'knopf voll'; k.textContent = t(name); if (typeof tun === 'string') k.href = tun; else { k.type = 'button'; k.addEventListener('click', () => tun(k)); } return k; }));
}
const neu = ['Neu laden', () => location.reload()], zurueck = ['Zurück zu TRIN', seite];
async function verschicken(k) {
  const url = location.origin + seite;
  try { if (navigator.share) return void (await navigator.share({ title: 'Surf It', url })); await navigator.clipboard.writeText(url); k.textContent = t('Link kopiert'); }
  catch (e) { if (e.name !== 'AbortError') halt.querySelector('p').textContent = t('Das hat nicht geklappt. Die Adresse steht oben im Browser.'); }
}

const lager = { getItem(k) { try { return localStorage.getItem(k); } catch { return null; } }, setItem(k, v) { try { localStorage.setItem(k, v); } catch { /* gesperrter Speicher: dann eben ohne */ } } };
// Kommen noch Dateien dazu, soll der Balken trotzdem nie zurücklaufen
function zeigeStand(male) { let hoch = 0; male(0); beiFortschritt((x) => male((hoch = Math.max(hoch, x)))); }
async function spiel() {
  const id = new URLSearchParams(location.search).get('spot'); if (ALLE.includes(id)) lager.setItem('szurf.ort', id);      // die Weltkarte beginnt beim nächsten Mal dort
  try { await import('./main.js'); return true; }
  catch (e) { console.error(e); feld.hidden = false; if (e.netz || /import|module/i.test(e.message)) zeigeHalt('Das Laden ist abgebrochen', 'Prüf deine Verbindung und versuch es noch einmal.', [neu, zurueck]); else zeigeHalt('Das Spiel ist nicht gestartet', 'Lade die Seite neu. Hilft das nicht, probier einen anderen Browser.', [neu, zurueck]); }
}
async function direkt() {
  halt.hidden = true; lauf.hidden = false; const stand = $('#laden .stand'), balken = $('#laden .balken i');
  zeigeStand((x) => { balken.style.transform = `scaleX(${x})`; stand.textContent = x > 0.995 ? t('Gleich fertig') : `${t('Lädt')} ${Math.floor(x * 100)} %`; }); if (await spiel()) feld.classList.add('weg');
}
const JEDER = 'surfer.glb weisswasser.bin'.split(' ');
// Die Weltkarte. Figur und Weißwasser braucht jede Welle, sie laden schon beim Aussuchen, die Dateien des Spots während des Flugs.
// main.js kommt erst danach: Es rechnet beim Start am Stück, der Flug würde ruckeln
async function karte() {
  feld.hidden = true; const menu = new WeltMenu({ lager, hin: async (id) => {
    zeigeStand((x) => menu.stand(x)); for (const d of ort(id).dateien) vorab(id + d); await menu.flieg(); history.replaceState(null, '', adresse(id, location.search)); if (await spiel()) menu.weg();
  } }); window.__welt = menu; await menu.erde(); if (!menu.unterwegs) for (const d of JEDER) vorab(d);
}
const los = () => (zurKarte(location.search) ? karte() : direkt());
const nurFinger = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches, webgl = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };
if (nurFinger && !new URLSearchParams(location.search).has('auto')) zeigeHalt('Surf It braucht eine Tastatur', 'Am Handy lässt es sich noch nicht steuern. Schick dir den Link und spiel am Computer weiter.', [['Link verschicken', verschicken], ['Trotzdem starten', los], zurueck]);
else if (!webgl()) zeigeHalt('Dein Browser zeigt kein 3D', 'Surf It braucht WebGL 2. Nimm einen aktuellen Browser oder schalte in den Einstellungen die Grafikbeschleunigung ein.', [neu, zurueck]);
else los();
