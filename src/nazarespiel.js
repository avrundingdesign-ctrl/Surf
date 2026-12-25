// Alles, was es nur in Nazaré gibt und was man sieht: Küste, Jetski mit Seil, die Kamera von der Klippe, der Schnitt zurück ans Seil
// und die Hinweise am Seil. main.js ruft nur diese eine Klasse, an den anderen Spots gibt es sie nicht und nichts davon wird geladen.
import { brauche } from './laden.js';
import { ladeKueste, lage, stelleKueste, vonKarte } from './nazare.js';
import { Jetski } from './jetski.js';
import { ZUG } from './schlepp.js';
import { mitKlippe } from './kamera.js';
import { t } from './sprache.js';
import { clamp, lerp } from './profile.js';

// Kameras auf der Klippe, auf der Karte: Ost und Nord ab dem Leuchtturm, Höhe über dem Meer, m. Von oben auf den Hang hinter dem Fort, dort
// stehen am großen Tag die Leute. "ruhe" ist der Punkt, auf den sie ohne Surfer schaut [geschätzt nach Fotos]
const KLIPPE = { ort: [74, -26], hoehe: 63, ruhe: [-420, 175, 14] };

export class NazareSpiel {
  static async lade(shared, scene, wave, aniso) {
    const land = await ladeKueste(brauche, shared, aniso); scene.add(land); return new NazareSpiel(shared, scene, wave, land);
  }
  constructor(shared, scene, wave, land) {
    this.wave = wave; this.land = land; this.ski = new Jetski(shared); scene.add(this.ski.gruppe); this.lage = lage(wave, 0); this.zeit = 0;
    this.blende = Object.assign(document.createElement('div'), { className: 'layer' }); Object.assign(this.blende.style, { background: '#04090c', opacity: 0 }); document.querySelector('#wipe').after(this.blende);
    // klippe: weit, mit Leuchtturm im Bild. tele: von derselben Stelle ganz nah heran, dann sieht man, wie klein der Surfer ist
    mitKlippe((art, q) => {
      const l = this.lage, ort = vonKarte(l, KLIPPE.ort, KLIPPE.hoehe - this.wave.swell.stand), ruhe = vonKarte(l, KLIPPE.ruhe, KLIPPE.ruhe[2]), H = this.wave.swell.wand, weit = Math.hypot(q[0] - ort[0], q[1] - ort[1], q[2] - ort[2]);
      if (art === 'klippe') return { ort, ziel: [lerp(ruhe[0], q[0], 0.55), lerp(ruhe[1], q[1], 0.4), lerp(ruhe[2], q[2], 0.55)], fov: 34 };
      return { ort, ziel: [q[0], lerp(q[1], H * 0.45, 0.6), q[2]], fov: clamp(2 * Math.atan(1.15 * H / weit) * 57.3, 3, 20) };
    });
  }

  // Nach dem Rig, vor der Figur: Küste und Jetski stehen, die Hände bekommen den Griff
  stelle(dt, { lauf, rig, wer, oz, film, spray }) {
    this.zeit += dt; this.lage = stelleKueste(this.land, this.wave, wer.z, oz); const amSeil = !film && lauf.modus === 'ziehen';
    this.ski.gruppe.visible = !film; rig.griff = null; if (film) return; if (amSeil) rig.griff = this.ski.griffAn(rig, lauf.ski, oz);
    this.ski.update(dt, lauf.ski, rig, amSeil, oz, this.zeit); if (dt > 0) this.ski.spritzen(dt, spray, lauf.ski);
  }
  schnitt(an, lauf) { this.blende.style.opacity = an ? lauf.blende : 0; }

  // Hinweis am Seil und in der Szene. hints: die Hinweise sind an
  hinweis(lauf, hints) {
    if (lauf.modus === 'szene') return lauf.meldung?.grund ?? ''; if (!hints || lauf.modus !== 'ziehen') return ''; const sn = lauf.sn, [von, bis] = ZUG.gut;
    if (sn < von - 7) return 'Festhalten. Der Jetski bringt dich vor die Welle'; if (sn < von) return 'Gleich ist sie steil genug, noch halten';
    if (sn < bis) return '<kbd>Strg</kbd> Loslassen!'; return 'Höchste Zeit: <kbd>Strg</kbd>!';
  }
  text(k) { return t(k); }
}
