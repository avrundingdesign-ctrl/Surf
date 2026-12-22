export class Input {
  constructor() {
    this.keys = new Set(); this.on = {};
    const used = ['KeyA', 'KeyD', 'KeyS', 'KeyW', 'KeyR', 'KeyH', 'KeyM', 'KeyP', 'ControlLeft', 'ControlRight', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Enter'];
    addEventListener('keydown', (e) => {
      if (!used.includes(e.code)) return;
      e.preventDefault();                                    // sonst: Strg+S speichert, Strg+D setzt ein Lesezeichen
      if (!e.repeat) { this.keys.add(e.code); this.on[e.code]?.(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.on.blur?.(); });
  }
  has(...c) { return c.some((k) => this.keys.has(k)); }
  // im Wasser: jede Taste einzeln, dazu W zum Umschauen
  paddeln() { return { a: this.has('KeyA', 'ArrowLeft'), d: this.has('KeyD', 'ArrowRight'), sitz: this.has('KeyS', 'ArrowDown'), tauch: this.has('ControlLeft', 'ControlRight'), auf: this.has('Space'), um: this.has('KeyW', 'ArrowUp') }; }
  read() {
    return { steer: (this.has('KeyD', 'ArrowRight') ? 1 : 0) - (this.has('KeyA', 'ArrowLeft') ? 1 : 0), back: this.has('KeyS', 'ArrowDown'), crouch: this.has('ControlLeft', 'ControlRight', 'Space') };
  }
}
// Vollbild mit Tastatursperre, damit Strg+W nicht den Tab schließt
export async function lockKeys() {
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await navigator.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ControlLeft', 'ControlRight']); } catch { /* ohne Vollbild geht es auch, dann mit Leertaste ducken */ }
}
