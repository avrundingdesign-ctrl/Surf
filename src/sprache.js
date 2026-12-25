// Deutsch und Englisch. Im Code steht der deutsche Text, t() macht daraus den englischen (Tabelle: englisch.js).
// {0}, {1} sind Platzhalter. Gewählt wird mit ?lang=de oder ?lang=en, das merkt sich der Browser, sonst gilt seine Sprache.
// Ohne Browserfenster (Tests) ist es immer Deutsch.
import { EN } from './englisch.js';

function waehlen() {
  if (typeof document === 'undefined') return 'de';
  const w = new URLSearchParams(location.search).get('lang'), gut = (s) => s === 'de' || s === 'en'; let alt = null;
  try { if (gut(w)) localStorage.setItem('szurf.sprache', w); alt = localStorage.getItem('szurf.sprache'); } catch { /* gesperrter Speicher: dann eben ohne */ }
  return gut(w) ? w : gut(alt) ? alt : navigator.language?.toLowerCase().startsWith('de') ? 'de' : 'en';
}
export const SPRACHE = waehlen(), NAME = 'Surf It';
export const fehlt = new Set();                                  // Texte ohne Übersetzung, für die Prüfung
const nachschlagen = (text) => { if (SPRACHE === 'de' || !text) return text; if (Object.hasOwn(EN, text)) return EN[text]; fehlt.add(text); return text; };
export const t = (text, ...werte) => { const s = nachschlagen(text); return werte.length ? s.replace(/\{(\d)\}/g, (_, i) => werte[i]) : s; };
export const zahl = (x, stellen = 1) => (SPRACHE === 'de' ? x.toFixed(stellen).replace('.', ',') : x.toFixed(stellen));
export const tausend = (n) => n.toLocaleString(SPRACHE === 'de' ? 'de-DE' : 'en-GB');

// Feste Texte aus index.html. Übersetzt wird je Element am Stück, denn mitten im Satz stehen Tasten
export const schluessel = (el) => el.innerHTML.replace(/\s+/g, ' ').trim();
export const FEST = 'dt, dd, h2, h3, p, button, a, small, form label, #ein label > span, .t > span, .reihe > span';
export function uebersetzeSeite(wurzel = document) {
  document.documentElement.lang = SPRACHE; if (SPRACHE === 'de') return;
  for (const el of wurzel.querySelectorAll(FEST)) { const nurTasten = !el.innerHTML.replace(/<kbd>(?!Leertaste).*?<\/kbd>/g, '').replace(/[^\p{L}]/gu, ''); if (nurTasten || el.hasAttribute('data-fest') || el.querySelector('p, button, a, strong') || !/\p{L}{2}/u.test(el.textContent)) continue; el.innerHTML = nachschlagen(schluessel(el)); }
  for (const el of wurzel.querySelectorAll('[aria-label]')) el.setAttribute('aria-label', nachschlagen(el.getAttribute('aria-label')));
}
