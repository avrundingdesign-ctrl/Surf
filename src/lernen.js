// Einführung auf den ersten Wellen: immer nur ein Schritt, und erst wenn er geklappt hat, kommt der nächste.
// Was im Wasser zu tun ist, sagen schon die Hinweise in main.js. Hier geht es um das, was auf der Welle neu ist.
const K = (x) => `<kbd>${x}</kbd>`;
export const SCHRITTE = [
  { id: 'hoch', text: `${K('A')} halten: die Wand hoch`, gut: (s, i) => i.steer < 0 && s.hf > 0.6 && s.climb > 0.8 },
  { id: 'runter', text: `Oben ${K('D')}: wieder hinunter`, gut: (s, i) => i.steer > 0 && s.climb < -1 },
  { id: 'hocke', text: `Beim Runterfahren ${K('Strg')} halten`, gut: (s) => s.crouch > 0.6 && s.climb < -0.8 },
  { id: 'tempo', text: `Unten ${K('Strg')} loslassen und ${K('A')}: das gibt Tempo`, gut: (s) => s.pumpAge < 0.05, lob: 'Genau so holst du dir Tempo' },
];
const SCHLUESSEL = 'szurf.gelernt';
export class Lernen {
  constructor(lager) { this.lager = lager; let n = 0; try { n = +lager.getItem(SCHLUESSEL) || 0; } catch { /* gesperrter Speicher */ } this.nr = Math.min(Math.max(0, Math.floor(n)), SCHRITTE.length); this.lobT = 0; this.lob = ''; }
  merken() { try { this.lager.setItem(SCHLUESSEL, String(this.nr)); } catch { /* siehe oben */ } }
  neu() { this.nr = 0; this.lobT = 0; this.merken(); }
  get fertig() { return this.nr >= SCHRITTE.length; }
  // i: Eingabe. Gibt den Text zurück, der jetzt dran ist, übersetzt wird er erst bei der Anzeige
  step(dt, s, i) {
    this.lobT -= dt; if (this.lobT > 0) return this.lob; const S = SCHRITTE[this.nr]; if (!S) return '';
    if (S.gut(s, i)) { this.nr++; this.merken(); if (S.lob) { this.lob = S.lob; this.lobT = 1.8; return S.lob; } return SCHRITTE[this.nr]?.text ?? ''; }
    return S.text;
  }
}
