// Wie tief ist es hier? Der Meeresboden unter Paddler und Surfer, nur fürs Auge (src/riff.js). Die Welle und die Fahrphysik kennen ihn nicht.
//
// Tiefe unter dem ruhigen Wasser, m. e: Abstand zur Bruchlinie wie in lineup.js, negativ draußen, positiv innen.
//   Pipeline     gemessen: Lasergitter des Riffs (public/pipeline-grund.bin, colab/grund.py)
//   sonst        gerechnet aus dem Swell: Eine Welle der Höhe H bricht, wo es etwa H / 1,15 tief ist, und wie steil der Boden dort ist, steckt in der Iribarren-Zahl.
//                In Saint-Leu und Hossegor kommen beide aus dem gemessenen Boden, in Nias und auf der Übungswelle sind sie geschätzt. Was weiter weg liegt, ist überall geschätzt
// Angepasst: Bei Ebbe bricht dieselbe Welle in echt weiter draußen, über der Bruchlinie bleibt es darum fast gleich tief. Hier liegt der Boden fest, wo er bei mittlerem Stand liegt,
// und das Wasser steigt und fällt um den echten Tidenstand. So sieht man bei Ebbe das Riff dicht unter sich. Flacher als FLACH wird es nie, sonst stieße man beim Tauchen an.
import { clamp, lerp, smooth } from './profile.js';
import { landLage } from './spiegel.js';

export const FLACH = 1.35, BRICHT = 1.15; const TIEFST = 14, G = 9.81;

// b: Inhalt von <spot>-grund.bin
export function leseGrund(b) {
  const n = new DataView(b).getUint32(0, true), k = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), h = new Int16Array(b, 4 + n, k.nx * k.ny);
  return (e, no) => {                                                    // Höhe über Mittelwasser an der Stelle Ost, Nord
    const x = clamp((e - k.ecke[0]) / k.netz, 0, k.nx - 1.001), y = clamp((no - k.ecke[1]) / k.netz, 0, k.ny - 1.001), i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, o = j * k.nx + i;
    return lerp(lerp(h[o], h[o + 1], u), lerp(h[o + k.nx], h[o + k.nx + 1], u), v) / 100;
  };
}

// Derselbe Swell bei mittlerem Wasserstand
export function mittlerer(swells, swell) {
  const st = [...new Set(swells.map((s) => s.stand))].sort((a, b) => a - b), m = st.length > 2 ? st[1] : (st[0] + st.at(-1)) / 2, gleich = swells.filter((s) => s.hoehe === swell.hoehe && s.periode === swell.periode && s.richtung === swell.richtung);
  return { stand: m, swell: gleich.reduce((a, b) => (Math.abs(b.stand - m) < Math.abs(a.stand - m) - 1e-6 ? b : a), swell) };
}

export class Tiefe {
  // spot: null auf der Übungswelle. grund: aus leseGrund
  constructor(wave, spot = null, grund = null) {
    this.wave = wave; this.grund = grund; const S = spot?.swell, m = S && mittlerer(spot.daten.swells, S); this.stand = S ? S.stand - (grund ? 0 : m.stand) : 0;
    this.karte = S && Object.create(wave, { swell: { value: m.swell } });      // der Weg auf der Karte wie bei mittlerem Stand
    // Tiefe und Gefälle an der Bruchlinie, je Sektion eine Stütze, dazwischen gerade
    const teile = m?.swell.teile ?? [{ von: 0, bis: 1, H: wave.typen.reduce((a, T) => a + T.H, 0) / wave.typen.length, iribarren: 0.6 }], T = S?.periode ?? 12;
    this.stuetzen = teile.map((t) => ({ z: -(t.von + t.bis) / 2, d: clamp(t.H / BRICHT, 1.5, 4.2), m: clamp(t.iribarren * Math.sqrt(t.H / (G * T * T / (2 * Math.PI))), 0.018, 0.075) }));
    if (wave.gipfel) { const n = teile.length, mittel = (k) => this.stuetzen.reduce((a, s) => a + s[k], 0) / n; this.stuetzen = [{ z: 0, d: mittel('d'), m: mittel('m') }]; }      // jede Welle bricht anders, die Bank bleibt dieselbe
  }

  an(z) {
    const S = this.stuetzen; let i = S.findIndex((s) => s.z < z); if (i === 0 || S.length === 1) return S[0]; if (i < 0) return S.at(-1);
    const a = S[i - 1], b = S[i], k = (z - a.z) / (b.z - a.z); return { d: lerp(a.d, b.d, k), m: lerp(a.m, b.m, k) };
  }

  // Alles, was nur von z abhängt, für eine Reihe von Punkten
  reihe(z) {
    const W = this.wave; if (this.grund) { const l = landLage(this.karte, z); return (e) => this.fertig(this.stand - this.grund(l.e + l.c * e, l.n - l.q * e)); }
    const { d, m } = this.an(z), kanal = W.gipfel ? 1.3 * W.imRinnenzug(z) : 5 * smooth(8, 55, (W.bankEnde ?? -1e6) - z);
    return (e) => this.fertig(this.stand + kanal + (e < 0 ? d - m * e : d * (0.70 + 0.30 * Math.exp(-e / 28)) - 0.006 * Math.max(0, e - 40)));
  }
  fertig(t) { return clamp(t < FLACH + 0.4 ? FLACH + 0.4 * Math.exp((t - FLACH - 0.4) / 0.4) : t, FLACH, TIEFST); }      // weich an der Grenze, kein Knick
}
