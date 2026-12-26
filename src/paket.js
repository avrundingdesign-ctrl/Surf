// Verkleinert eine Aufnahme fürs Netz und macht sie wieder auf: 20 statt 60 Bilder je Sekunde, jeder Wert mit 16 Bit,
// gespeichert als Unterschied zum Bild davor und mit gzip gepackt. Eine Welle von 50 s braucht so rund 80 KB.
// Dazwischen wird beim Auspacken überblendet, auf dem Bildschirm sieht man davon nichts.
import { Aufnahme, BREIT, HART } from './aufnahme.js';

const JEDES = 3, LEER = 65535;                                   // LEER steht für „unendlich" (kein Dach über dem Kopf)
// Beachbreak (gipfel.js): Die Tabellen einer Welle wären ein Vielfaches der Fahrt. Gepackt wird nur ihr Bauplan, der Abspieler rechnet sie daraus wieder aus
const NICHT = new Set(['swell', 'rand', 'only', 'laenge', 'tempo']);      // steht schon in der Adresse oder wird zum Ansehen nicht gebraucht
const runden = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);

async function strom(bytes, art) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(art)).arrayBuffer()); }
const alsText64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const ausText64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// lage: was man zum Nachstellen der Welle wissen muss (Swell, Wind, Riesenswell), steht unverändert mit drin
export async function packen(auf, lage = {}) {
  const wahl = []; for (let i = 0; i < auf.bilder.length; i += JEDES) wahl.push(auf.bilder[i]); const letztes = auf.bilder.at(-1); if (wahl.at(-1) !== letztes) wahl.push(letztes);
  const n = wahl.length, werte = new Uint16Array(n * BREIT), spalten = [];
  for (let k = 0; k < BREIT; k++) {
    let a = Infinity, b = -Infinity; for (const z of wahl) if (Number.isFinite(z[k])) { a = Math.min(a, z[k]); b = Math.max(b, z[k]); }
    if (a > b) a = b = 0; const weit = b - a || 1; spalten.push([a, weit]); let vor = 0;
    for (let i = 0; i < n; i++) { const x = wahl[i][k], q = Number.isFinite(x) ? Math.round((x - a) / weit * (LEER - 1)) : LEER; werte[k * n + i] = q - vor; vor = q; }
  }
  const { bahn, seite, sitz, seed } = auf.welle, welle = bahn ? { plan: bahn.plan, seite, sitz, seed } : Object.fromEntries(Object.entries(auf.welle).filter(([k, v]) => !NICHT.has(k) && typeof v !== 'function'));
  const kopf = new TextEncoder().encode(JSON.stringify({ v: 1, n, bilder: auf.bilder.length, spalten, lage, ereignisse: auf.ereignisse, welle }, (k, v) => (k === 'spalten' ? v : runden(k, v)))), alles = new Uint8Array(4 + kopf.length + werte.byteLength);
  // Erst alle hohen, dann alle niedrigen Bytes: gleiches steht beisammen und packt sich besser
  new DataView(alles.buffer).setUint32(0, kopf.length, true); alles.set(kopf, 4); const o = 4 + kopf.length, m = werte.length; for (let i = 0; i < m; i++) { alles[o + i] = werte[i] >> 8; alles[o + m + i] = werte[i] & 255; }
  return alsText64(await strom(alles, new CompressionStream('gzip')));
}

// Gibt etwas zurück, das der Abspieler wie eine eigene Aufnahme behandelt. Es fehlen nur wave und brett, die setzt main.js
export async function auspacken(text) {
  const b = await strom(ausText64(text), new DecompressionStream('gzip')), laenge = new DataView(b.buffer).getUint32(0, true), kopf = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + laenge)));
  if (kopf.v !== 1 || kopf.spalten.length !== BREIT) throw new Error('Aufnahme aus einer anderen Fassung des Spiels');
  const { n } = kopf, o = 4 + laenge, m = n * BREIT, zeilen = Array.from({ length: n }, () => new Float64Array(BREIT));
  for (let k = 0; k < BREIT; k++) { const [a, weit] = kopf.spalten[k]; let vor = 0; for (let i = 0; i < n; i++) { const j = k * n + i; vor = (vor + (b[o + j] << 8) + b[o + m + j]) & 65535; zeilen[i][k] = vor === LEER ? Infinity : a + vor / (LEER - 1) * weit; } }
  const bilder = []; for (let i = 0; i < kopf.bilder; i++) {
    const letzte = kopf.bilder - 1, j = Math.min(Math.floor(i / JEDES), n - 1), von = j * JEDES, bis = Math.min(von + JEDES, letzte), g = bis > von ? (i - von) / (bis - von) : 0, A = zeilen[j], B = zeilen[Math.min(j + 1, n - 1)], z = new Float64Array(BREIT);
    for (let k = 0; k < BREIT; k++) z[k] = !g || HART.has(k) || !Number.isFinite(A[k]) || !Number.isFinite(B[k]) ? A[k] : A[k] + (B[k] - A[k]) * g; bilder.push(z);
  }
  return Object.assign(Object.create(Aufnahme.prototype), { bilder, ereignisse: kopf.ereignisse, welle: kopf.welle, lage: kopf.lage });
}
