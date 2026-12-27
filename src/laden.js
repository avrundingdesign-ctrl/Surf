// Holt die großen Dateien und zählt dabei mit, damit die Ladeanzeige stimmt.
// Wie groß sie sind, trägt vite.config.js beim Bauen ein (__GROESSEN__).
const GROSS = typeof __GROESSEN__ === 'undefined' ? {} : __GROESSEN__, stand = new Map();
let melde = () => {};
export const beiFortschritt = (fn) => { melde = fn; };
const sag = () => { let da = 0, alles = 0; for (const [n, x] of stand) { const g = Math.max(GROSS[n] ?? 1e6, x.da); alles += g; da += x.fertig ? g : x.da; } melde(alles ? da / alles : 0); };

// Schon auf der Weltkarte anfordern, was gleich jeder braucht. Abgeholt wird es später mit hole(), genau einmal: Danach hält hier niemand mehr die Bytes fest.
// Klappt es nicht, macht das nichts, dann lädt hole() ganz normal
const vorrat = new Map();
export function vorab(datei) { if (vorrat.has(datei)) return; const p = lade(datei); vorrat.set(datei, p); p.catch(() => { if (vorrat.get(datei) === p) vorrat.delete(datei); }); }
export const wartend = () => [...vorrat.keys()];
export function hole(datei) { const p = vorrat.get(datei); vorrat.delete(datei); return p ?? lade(datei); }

// Gibt die Bytes zurück. null: Die Datei gibt es nicht. Bricht die Verbindung zweimal ab, gibt es einen Fehler
async function lade(datei) {
  const x = { da: 0, fertig: false }; stand.set(datei, x);
  for (let versuch = 0; ; versuch++) {
    try {
      x.da = 0; const r = await fetch(datei);
      if (r.status === 404 || (r.ok && r.headers.get('content-type')?.includes('html'))) { x.fertig = true; sag(); return null; }
      if (!r.ok) throw new Error(`${datei}: ${r.status}`);
      const teile = [], l = r.body.getReader(); for (;;) { const { done, value } = await l.read(); if (done) break; teile.push(value); x.da += value.length; sag(); }
      const b = new Uint8Array(x.da); let o = 0; for (const t of teile) { b.set(t, o); o += t.length; }
      x.fertig = true; sag(); return b.buffer;
    } catch (fehler) { if (versuch) throw Object.assign(new Error('Laden abgebrochen: ' + datei, { cause: fehler }), { netz: true }); await new Promise((r) => setTimeout(r, 800)); }
  }
}
export async function brauche(datei) { const b = await hole(datei); if (!b) throw Object.assign(new Error(datei + ' fehlt'), { netz: true }); return b; }
export const alsText = (b) => new TextDecoder().decode(b);
// Dem Browser Zeit geben, die Anzeige zu malen, bevor es länger rechnet. In einem verdeckten Tab gibt es keine Bilder, dann reicht die Uhr
export const atmen = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(); })); });
