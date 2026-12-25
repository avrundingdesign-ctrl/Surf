// Alles, was es nur in Nazaré gibt und was man sieht: Küste, Jetski mit Seil, die Kamera von der Klippe, der Schnitt zurück ans Seil
// und die Hinweise am Seil. main.js ruft nur diese eine Klasse, an den anderen Spots gibt es sie nicht und nichts davon wird geladen.
import { brauche } from './laden.js';
import { ladeKueste, lage, stelleKueste, vonKarte } from './nazare.js';
import { Jetski } from './jetski.js';
import { ZUG } from './schlepp.js';
import { mitKlippe } from './kamera.js';
import { t } from './sprache.js';
import { clamp, lerp } from './profile.js';

// Plätze auf dem Rücken der Klippe, auf der Karte: Ost und Nord ab dem Leuchtturm, Höhe über dem Meer in m, Öffnung in Grad. Von dort liegt der Leuchtturm
// vor der Welle, das ist das Bild, das jeder kennt. Die 12-m-Welle bricht zu weit nördlich dafür, da steht man näher am Fort [geschätzt nach Fotos]
export const KLIPPEN = { 12: { ort: [74, -26], hoehe: 63, fov: 32 }, 15: { ort: [250, -38], hoehe: 88, fov: 15 }, 20: { ort: [290, -48], hoehe: 93, fov: 12.5 } }, TURM = [0, 0, 45];

export class NazareSpiel {
  static async lade(shared, scene, wave, aniso) {
    const land = await ladeKueste(brauche, shared, aniso); scene.add(land); return new NazareSpiel(shared, scene, wave, land);
  }
  constructor(shared, scene, wave, land) {
    this.wave = wave; this.land = land; this.ski = new Jetski(shared); scene.add(this.ski.gruppe); this.lage = lage(wave, 0); this.zeit = 0;
    this.blende = Object.assign(document.createElement('div'), { className: 'layer' }); Object.assign(this.blende.style, { background: '#04090c', opacity: 0 }); document.querySelector('#wipe').after(this.blende);
    // start: hinter dem Menü, Turm und Welle rechts vom Text und unter dem Feld mit den Knöpfen. klippe: Turm und Welle. tele: von derselben Stelle ganz nah heran,
    // so hoch wie die Welle selbst, dann sieht man, wie klein der Surfer ist
    const K = this.klippe = KLIPPEN[wave.swell.wand] ?? KLIPPEN[15];
    mitKlippe((art, q) => {
      const l = this.lage, st = this.wave.swell.stand, ort = vonKarte(l, K.ort, K.hoehe - st), turm = vonKarte(l, TURM, TURM[2] - st), H = this.wave.swell.wand, m = this.wave.ort(this.wave.ende * 0.45), mitte = vonKarte(l, m, H * 0.4);
      const zu = (z) => [Math.atan2(z[0] - ort[0], -(z[2] - ort[2])), Math.atan2(z[1] - ort[1], Math.hypot(z[0] - ort[0], z[2] - ort[2]))], breit = K.fov * Math.min(innerWidth / innerHeight, 1.8), nach = (y, n, fov) => ({ ort, ziel: [ort[0] + Math.sin(y) * Math.cos(n) * 100, ort[1] + Math.sin(n) * 100, ort[2] - Math.cos(y) * Math.cos(n) * 100], fov });
      if (art === 'tele') { const weit = Math.hypot(q[0] - ort[0], q[1] - ort[1], q[2] - ort[2]); return { ort, ziel: [q[0], lerp(q[1], H * 0.45, 0.6), q[2]], fov: clamp(2 * Math.atan(1.15 * H / weit) * 57.3, 3, 20) }; }
      const [yw, nw] = zu(mitte), [yt, nt] = zu(turm), rad = Math.PI / 180;
      if (art === 'start') return nach((yw + yt) / 2 - 0.23 * breit * rad, (nw + nt) / 2 + 0.10 * K.fov * rad, K.fov);
      const [ys] = zu(q); return nach(lerp((yw + yt) / 2, ys, 0.35), (nw + nt) / 2 + 0.06 * K.fov * rad, K.fov);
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
