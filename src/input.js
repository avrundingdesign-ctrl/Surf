import { SPRACHE } from './sprache.js';

// In die Knie und duckdiven: Option auf dem Mac (Alt am PC), Strg geht genauso. In den Texten steht, was auf der Tastatur steht
const HOCKE = ['AltLeft', 'AltRight', 'ControlLeft', 'ControlRight'];
export const HOCKE_NAME = /Mac/.test(globalThis.navigator?.platform ?? '') ? 'Option' : SPRACHE === 'de' ? 'Strg' : 'Ctrl';
export const beschrifte = (html) => html?.replaceAll('<kbd>Strg</kbd>', `<kbd>${HOCKE_NAME}</kbd>`);
// A lenkt immer nach links, D immer nach rechts (Wunsch des Nutzers). Die Texte sind für eine Linke geschrieben, auf der Rechten geht es mit D die Wand hoch.
// „A D im Wechsel“ und „A oder D“ bleiben, wie sie sind, außer mit alles: dort sagt die Reihenfolge etwas aus
export function fuerSeite(html, seite, alles = false) {
  if (seite > 0 || !html) return html; const paar = /<kbd>A<\/kbd>(?: | oder | or )<kbd>D<\/kbd>/g, um = (s) => s.replace(/<kbd>([AD])<\/kbd>/g, (_, k) => `<kbd>${k === 'A' ? 'D' : 'A'}</kbd>`); if (alles) return um(html);
  const paare = html.match(paar) ?? [], teile = html.split(paar).map(um); return teile.map((s, i) => s + (paare[i] ?? '')).join('');
}
export class Input {
  seite = 1;      // -1 auf der Rechten. Gerechnet wird dort eine Linke, also zählt A als D
  constructor() {
    this.keys = new Set(); this.on = {};
    const used = ['KeyA', 'KeyD', 'KeyS', 'KeyW', 'KeyR', 'KeyH', 'KeyK', 'KeyM', 'KeyP', 'KeyV', 'KeyF', 'KeyL', 'Escape', ...HOCKE, 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Enter'];
    addEventListener('keydown', (e) => {
      if (e.metaKey) { this.keys.clear(); return; }          // Cmd+R, Cmd+W und so weiter gehören dem Browser
      if (e.target.closest?.('input[type=text]') && e.code !== 'Escape') return;      // hier wird ein Name geschrieben
      if (!used.includes(e.code) || (['Enter', 'Space'].includes(e.code) && e.target.closest?.('button, a, input'))) return;      // ein Knopf, der mit Tab gewählt ist
      e.preventDefault();                                    // sonst: Strg+S speichert, Strg+D setzt ein Lesezeichen, Alt+Pfeil blättert zurück
      if (!e.repeat) { this.keys.add(e.code); this.on[e.code]?.(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Maustaste halten und ziehen: umsehen. Losgelassen kehrt der Blick von selbst zurück (rig.js)
    this.maus = { an: false, x: 0, y: 0 }; const m = this.maus, los = () => { m.an = false; document.body.style.cursor = ''; };
    addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('#menu:not(.off), #end.on, #tasten.on, #tabelle.on, a, button, input')) return; m.an = true; m.x = m.y = 0; document.body.style.cursor = 'grabbing'; });
    addEventListener('pointermove', (e) => { if (!m.an) return; m.x = Math.max(-2.75, Math.min(2.75, m.x + e.movementX * 0.0048)); m.y = Math.max(-1.4, Math.min(1.3, m.y - e.movementY * 0.0048)); });
    addEventListener('pointerup', los); addEventListener('pointercancel', los);
    addEventListener('blur', () => { los(); this.keys.clear(); this.on.blur?.(); });
  }
  has(...c) { return c.some((k) => this.keys.has(k)); }
  // im Wasser: jede Taste einzeln, dazu W zum Umschauen
  paddeln() { const l = this.has('KeyA', 'ArrowLeft'), r = this.has('KeyD', 'ArrowRight'), um = this.seite < 0; return { a: um ? r : l, d: um ? l : r, sitz: this.has('KeyS', 'ArrowDown'), tauch: this.has(...HOCKE), auf: this.has('Space'), um: this.has('KeyW', 'ArrowUp') }; }
  read() {
    return { steer: this.seite * ((this.has('KeyD', 'ArrowRight') ? 1 : 0) - (this.has('KeyA', 'ArrowLeft') ? 1 : 0)) || 0, back: this.has('KeyS', 'ArrowDown'), crouch: this.has(...HOCKE, 'Space') };
  }
}
