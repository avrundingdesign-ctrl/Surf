// Einstieg: übersetzt die Seite, prüft, ob das Spiel hier laufen kann, zeigt das Laden und holt dann main.js.
// main.js kommt erst danach, damit ein Handy nicht 17 MB lädt, nur um einen Hinweis zu sehen.
import { SPRACHE, t, uebersetzeSeite } from './sprache.js';
import { beiFortschritt } from './laden.js';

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

async function los() {
  halt.hidden = true; lauf.hidden = false; const stand = $('#laden .stand'), balken = $('#laden .balken i'); let hoch = 0; stand.textContent = `${t('Lädt')} 0 %`;
  // Kommen noch Dateien dazu, soll der Balken trotzdem nie zurücklaufen
  beiFortschritt((x) => { hoch = Math.max(hoch, x); balken.style.transform = `scaleX(${hoch})`; stand.textContent = hoch > 0.995 ? t('Gleich fertig') : `${t('Lädt')} ${Math.floor(hoch * 100)} %`; });
  try { await import('./main.js'); feld.classList.add('weg'); }
  catch (e) { console.error(e); if (e.netz || /import|module/i.test(e.message)) zeigeHalt('Das Laden ist abgebrochen', 'Prüf deine Verbindung und versuch es noch einmal.', [neu, zurueck]); else zeigeHalt('Das Spiel ist nicht gestartet', 'Lade die Seite neu. Hilft das nicht, probier einen anderen Browser.', [neu, zurueck]); }
}
const nurFinger = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches, webgl = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };
if (nurFinger && !new URLSearchParams(location.search).has('auto')) zeigeHalt('Surf It braucht eine Tastatur', 'Am Handy lässt es sich noch nicht steuern. Schick dir den Link und spiel am Computer weiter.', [['Link verschicken', verschicken], ['Trotzdem starten', los], zurueck]);
else if (!webgl()) zeigeHalt('Dein Browser zeigt kein 3D', 'Surf It braucht WebGL 2. Nimm einen aktuellen Browser oder schalte in den Einstellungen die Grafikbeschleunigung ein.', [neu, zurueck]);
else los();
