// Alles, was es nur in Nazaré gibt und was man sieht: Küste, Jetski mit Seil, die Kamera von der Klippe, der Schnitt zurück ans Seil
// und die Hinweise am Seil. main.js ruft nur diese eine Klasse, an den anderen Spots gibt es sie nicht und nichts davon wird geladen.
import { brauche } from './laden.js';
import { ladeKueste, lage, stelleKueste, vonKarte } from './nazare.js';
import { Jetski } from './jetski.js';
import { ZUG } from './schlepp.js';
import { mitKlippe } from './kamera.js';
import { t } from './sprache.js';
import { beschrifte } from './input.js';
import { WAVE, clamp, lerp } from './profile.js';

// Plätze auf dem Rücken der Klippe, auf der Karte: Ost und Nord ab dem Leuchtturm, Höhe über dem Meer in m, Öffnung in Grad. Von dort liegt der Leuchtturm
// vor der Welle, das ist das Bild, das jeder kennt. Die 12-m-Welle bricht zu weit nördlich dafür, da steht man näher am Fort [geschätzt nach Fotos]
export const KLIPPEN = { 12: { ort: [74, -26], hoehe: 63, fov: 32 }, 15: { ort: [250, -38], hoehe: 88, fov: 15 }, 20: { ort: [290, -48], hoehe: 93, fov: 12.5 } }, TURM = [0, 0, 45];
export const KLIPPEN_RECHTS = { 12: { ort: [74, -26], hoehe: 80, fov: 32 }, 15: { ort: [250, -38], hoehe: 88, fov: 15 }, 20: { ort: [290, -48], hoehe: 93, fov: 12.5 } };

export class NazareSpiel {
  static async lade(shared, scene, wave, aniso) {
    const land = await ladeKueste(brauche, shared, aniso), n = new NazareSpiel(shared, scene, wave, land); scene.add(land); n.texte(); return n;
  }
  constructor(shared, scene, wave, land) {
    this.wave = wave; this.land = land; this.ski = new Jetski(shared); scene.add(this.ski.gruppe); this.lage = lage(wave, 0); this.zeit = 0; this.felsfuss = this.fuss(land);
    this.blende = Object.assign(document.createElement('div'), { className: 'layer' }); Object.assign(this.blende.style, { background: '#04090c', opacity: 0 }); document.querySelector('#wipe').after(this.blende);
    // start: hinter dem Menü, Turm und Welle rechts vom Text und unter dem Feld mit den Knöpfen. klippe: Turm und Welle. tele: von derselben Stelle ganz nah heran,
    // so hoch wie die Welle selbst, dann sieht man, wie klein der Surfer ist
    mitKlippe((art, q) => {
      const K = this.klippe, l = this.lage, st = this.wave.swell.stand, ort = vonKarte(l, K.ort, K.hoehe - st), turm = vonKarte(l, TURM, TURM[2] - st), H = this.wave.swell.wand, m = this.wave.ort(this.wave.ende * 0.45), mitte = vonKarte(l, m, H * 0.4);
      const zu = (z) => [Math.atan2(z[0] - ort[0], -(z[2] - ort[2])), Math.atan2(z[1] - ort[1], Math.hypot(z[0] - ort[0], z[2] - ort[2]))], breit = K.fov * Math.min(innerWidth / innerHeight, 1.8), nach = (y, n, fov) => ({ ort, ziel: [ort[0] + Math.sin(y) * Math.cos(n) * 100, ort[1] + Math.sin(n) * 100, ort[2] - Math.cos(y) * Math.cos(n) * 100], fov });
      if (art === 'tele') { const weit = Math.hypot(q[0] - ort[0], q[1] - ort[1], q[2] - ort[2]); return { ort, ziel: [q[0], lerp(q[1], H * 0.45, 0.6), q[2]], fov: clamp(2 * Math.atan(1.15 * H / weit) * 57.3, 3, 20) }; }
      // Beim Abholen: tief über dem Wasser mit den beiden mit, der Leuchtturm steht dahinter
      if (art === 'holen') {
        const a = this.lauf.surfer.p, b = this.lauf.ski.p, m = [0, 1, 2].map((i) => lerp(a[i], b[i], 0.62)), w = Math.atan2(turm[0] - m[0], -(turm[2] - m[2])), d = 27, o = [m[0] - d * Math.sin(w - 0.05), 0, m[2] + d * Math.cos(w - 0.05)], u = this.lauf.uBei(o[0], o[2]); o[1] = Math.max(this.wave.frame(u, o[2]).y, m[1] - 1) + 2.3;
        const e = Math.atan2(turm[1] + 14 - o[1], Math.hypot(turm[0] - o[0], turm[2] - o[2])), fov = clamp(e * 57.3 * 1.5 + 9, 14, 24), n = e - (fov * 0.40) / 57.3; return { ort: o, ziel: [o[0] + 100 * Math.sin(w + 0.02), o[1] + 100 * Math.tan(n), o[2] - 100 * Math.cos(w + 0.02)], fov };
      }
      const [yw, nw] = zu(mitte), [yt, nt] = zu(turm), rad = Math.PI / 180;
      if (art === 'start') return nach((yw + yt) / 2 - 0.23 * breit * rad, (nw + nt) / 2 + 0.10 * K.fov * rad, K.fov);
      const [ys] = zu(q); return nach(lerp((yw + yt) / 2, ys, 0.35), (nw + nt) / 2 + 0.06 * K.fov * rad, K.fov);
    });
  }

  get klippe() { const K = this.wave.seite < 0 ? KLIPPEN_RECHTS : KLIPPEN; return K[this.wave.swell.wand] ?? K[15]; }

  // Nach dem Rig, vor der Figur: Küste und Jetski stehen, die Haltung weiß, wohin das Seil zieht
  stelle(dt, { lauf, rig, wer, oz, film, spray }) {
    this.zeit += dt; this.lage = stelleKueste(this.land, this.wave, wer.z, oz); this.lauf = lauf; const amSeil = !film && lauf.amSeil;
    this.brandung(dt, spray); this.walzen(dt, spray, lauf); this.ski.gruppe.visible = !film; rig.griff = null; rig.amSeil = lauf.modus === 'ziehen' && !film ? lauf.blick : null; if (film) return;
    const zug = this.ski.update(dt, lauf.ski, rig, oz, this.zeit); this.ski.skiV = lauf.ski.v; if (amSeil) rig.griff = zug; if (dt > 0) this.ski.spritzen(dt, spray, lauf.ski);
  }
  // Nach der Figur: Seil und Griff, dort wo die Hände wirklich sind
  leine(dt, { lauf, rig, figur, oz, film, kamera, hoehe }) {
    if (!film) this.ski.leineAn(dt, { rig, zug: rig.griff, haelt: !!rig.griff, faeuste: figur?.visible ? figur.userData.faeuste() : null, v: lauf.surfer.v, oz, t: this.zeit, kamera, hoehe });
  }
  // Brandung am Felsfuß: Wo der Fels das Wasser berührt, steigt mit jeder Welle eine Wolke auf. Die Stellen kommen aus dem Netz der Küste, Takt aus dem Swell, Höhe geschätzt
  fuss(land) {
    const f = land.getObjectByName('fels'), p = f?.geometry.attributes.p, U = f?.material.uniforms; if (!p || !U?.uAb) return []; const ab = U.uAb.value, sk = U.uSk.value, st = this.wave.swell.stand, felder = new Map();
    for (let i = 0; i < p.count; i++) { const h = p.getY(i) * sk.y + ab.y - st; if (h < -0.5 || h > 3) continue; const e = p.getX(i) * sk.x + ab.x, n = -(p.getZ(i) * sk.z + ab.z), k = `${Math.round(e / 14)},${Math.round(n / 14)}`; if (!felder.has(k)) felder.set(k, [e, n]); }
    return [...felder.values()].filter(([e, n]) => Math.hypot(e, n) < 320);
  }
  brandung(dt, spray) {
    const T = this.wave.swell.periode, st = this.wave.time / T; if (!(dt > 0)) return;
    for (const [i, o] of this.felsfuss.entries()) {
      const ph = (((st - o[0] / (WAVE.c * T) + 0.13 * Math.sin(i * 2.4)) % 1) + 1) % 1 * T; if (ph > 1.5) continue; const kraft = 0.6 + 0.5 * Math.abs(Math.sin(i * 1.7 + Math.floor(st) * 2.1));
      spray.rate('fels' + i, 45 * (1.5 - ph), dt, () => { const k = Math.random(), q = Math.random(), p = vonKarte(this.lage, [o[0] + (q - 0.5) * 12, o[1] + (Math.random() - 0.5) * 12], 0.5); spray.add(p[0], p[1], p[2], -WAVE.c - 2 - 3 * q, (6 + 17 * k) * kraft, (q - 0.5) * 7, 1.5 + 2.6 * q, 0.42, 1.6 + 1.9 * k, 1.6, -WAVE.c, 0, 0.62); });
    }
  }
  // Die Wellen davor und dahinter haben nur einfaches Weißwasser ohne Relief. Aufgewirbeltes Wasser an ihrer Front macht daraus eine Walze
  walzen(dt, spray, lauf) {
    if (!(dt > 0)) return; const w = this.wave, { ml, mz } = w, H = w.swell.wand, R = Math.random;
    for (const n of lauf.nachbarn()) if (Math.abs(n.x) < 1.2 * WAVE.c * w.swell.periode) spray.rate('walze' + (n.x > 0), 130, dt, () => {
      const s = R() * R() * 46 * mz, z = w.zAt(s - (n.prog - w.prog)); if (z > w.anfang || z < w.ende - 60) return; const hoch = R() < 0.45 ? 1 : R(), alt = Math.exp(-s / (30 * mz));
      spray.add(n.x + lerp(8, 3.6, hoch) * ml, H * (0.04 + 0.60 * hoch * alt), z, 1 + 3 * R(), (0.8 + (2 + 3.2 * hoch) * R() * alt) * mz, (R() - 0.5) * 3, 1.4 + 2.6 * R(), 0.85, 1.6 + 1.8 * R(), 1.2, 0, 0, 0.45);
    });
  }
  klang(sound, lauf, yaw, an) {
    const k = lauf.ski, p = lauf.surfer.p, dx = k.p[0] - p[0], dz = k.p[2] - p[2], weit = Math.hypot(dx, k.p[1] - p[1], dz), w = Math.atan2(dx, -dz) - yaw; sound.motor(k.gas, an && !lauf.gespuelt && lauf.sicht !== 'tele' ? Math.exp(-Math.max(0, weit - 10) / 28) : 0, Math.sin(w) * 0.7);
  }
  schnitt(an, lauf) { this.blende.style.opacity = an ? lauf.blende : 0; }

  // Hinweis am Seil und in der Szene. hints: die Hinweise sind an
  hinweis(lauf, hints) {
    if (lauf.modus === 'szene') return lauf.felsen && lauf.geholt ? 'Glück gehabt, die Felsen waren ganz nah' : lauf.meldung?.grund ?? ''; if (!hints || lauf.modus !== 'ziehen') return ''; const sn = lauf.sn, [von, bis] = ZUG.gut;
    if (sn < von - 7) return lauf.seite < 0 ? 'Diesmal nach rechts, auf die Klippe zu. Festhalten' : 'Festhalten. Der Jetski bringt dich vor die Welle'; if (sn < von) return 'Gleich ist sie steil genug, noch halten';
    if (sn < bis) return 'Jetzt loslassen: <kbd>Strg</kbd>'; return 'Höchste Zeit: <kbd>Strg</kbd>!';
  }
  // Hinweis auf der Welle, solange die Abfahrt läuft. null: dann gelten die von allen Wellen
  fahrt(lauf, s, nah) {
    if (s.time < 0.7) return ''; if (!lauf.unten) return s.hf > 0.45 && s.climb > -2 ? 'Runter mit <kbd>D</kbd>, weg von der Lippe' : '';
    if (s.time - lauf.unten < 4 && s.hf < 0.3 && s.climb < 1.5 && !s.inTube) return 'Weiter Bogen: <kbd>A</kbd> halten, zurück in die Wand'; return nah < -13 ? 'Du bist raus auf der Schulter. Zurück mit <kbd>D</kbd> + <kbd>S</kbd>' : null;
  }

  // Texte im Menü und in der Tastentafel, die hier anders sind: Seil statt Paddeln, keine Airs, ein Brett
  texte() {
    const setz = (el, text) => { if (el) el.innerHTML = beschrifte(t(text)); }, $ = (q) => document.querySelector(q), dl = (q, paare) => { const el = $(q); if (el) el.innerHTML = paare.map(([a, b, um = '']) => `<dt${um}>${beschrifte(a)}</dt><dd${um}>${beschrifte(b)}</dd>`).join(''); };
    dl('#menu dl', [[t('Am Seil'), t('Der Jetski zieht dich in die Welle. <kbd>Strg</kbd> lässt los, sobald sie steil wird')], [t('Auf der Welle'), t('<kbd>A</kbd> <kbd>D</kbd> die Wand hoch und runter. <kbd>Strg</kbd> ducken, <kbd>Strg</kbd>+<kbd>S</kbd> bremsen'), ' data-seite'], [t('Jederzeit'), t('<kbd>P</kbd> Pause, <kbd>R</kbd> zurück ans Seil, <kbd>V</kbd> von der Klippe')]]);
    const neu = $('#nochmal'); if (neu) neu.style.display = 'none';      // die Einführung erklärt das Pumpen auf kleinen Wellen
    setz($('#go'), 'Ans Seil'); setz($('#lineup'), 'Ans Seil <kbd>R</kbd>'); const T = document.querySelectorAll('#tasten dl'), h = document.querySelectorAll('#tasten h3'); if (T.length < 3) return;
    [...T[0].querySelectorAll('dt')].at(-1)?.nextElementSibling.remove(); [...T[0].querySelectorAll('dt')].at(-1)?.remove(); setz(h[1], 'Am Seil');
    T[1].id = 'tSeil'; dl('#tSeil', [['<kbd>A</kbd> <kbd>D</kbd>', t('hinter dem Jetski auf der Wand hoch und runter'), ' data-seite'], ['<kbd>Strg</kbd>', t('loslassen. Zu früh trägt sie dich nicht, zu spät fällt dir die Lippe auf den Kopf')]]);
    const d = [...T[2].querySelectorAll('dt')]; d.at(-1)?.nextElementSibling.replaceChildren(t('Stufe, in Menü und Pause')); if (d.length) d.at(-1).innerHTML = '<kbd>↑</kbd> <kbd>↓</kbd>';
    for (const x of d) { const k = x.textContent.trim(); if (k === 'R') setz(x.nextElementSibling, 'zurück ans Seil'); if (k === 'V') setz(x.nextElementSibling, 'auf der Welle: Klippe, von außen, deine Augen. Am Seil die letzte Welle ansehen'); }
  }
}
