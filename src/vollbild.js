// Vollbild mit Tastatursperre: Strg+W schließt dann nicht den Tab, und Esc kommt beim Spiel an (Pause), ohne das Vollbild zu verlassen.
// Zwei Wege: navigator.keyboard.lock (Chrome, Edge) und die Option keyboardLock beim Vollbild (neuere Browser).
// Wer sie nicht kennt, übergeht sie, dann verlässt Esc das Vollbild wie überall. Lange Esc drücken geht immer.
const KEYS = ['Escape', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyP', 'AltLeft', 'AltRight', 'ControlLeft', 'ControlRight'], el = () => document.documentElement;
export const kannVollbild = () => !!((document.fullscreenEnabled && el().requestFullscreen) || el().webkitRequestFullscreen);
export const imVollbild = () => !!(document.fullscreenElement ?? document.webkitFullscreenElement);

// Muss gleich nach einem Klick oder Tastendruck kommen, sonst lehnt der Browser ab. Gibt zurück, ob es geklappt hat
export async function vollbildAn() {
  if (!imVollbild()) {
    if (!kannVollbild()) return false;
    try { if (el().requestFullscreen) await frage(); else el().webkitRequestFullscreen(); } catch { return false; }
  }
  try { await navigator.keyboard?.lock?.(KEYS); } catch { /* dann ohne Sperre */ }
  return true;
}
async function frage() {
  try { await el().requestFullscreen({ navigationUI: 'hide', keyboardLock: 'browser' }); }
  catch (fehler) { if (fehler?.name !== 'NotSupportedError') throw fehler; await el().requestFullscreen({ navigationUI: 'hide' }); }
}
export async function vollbildAus() { try { navigator.keyboard?.unlock?.(); await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document); } catch { /* war schon aus */ } }
export function beiVollbild(fn) { for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, () => fn(imVollbild())); }
