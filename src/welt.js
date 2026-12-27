// Die Wellen auf der Erde: wo sie liegen, woher ihr Swell kommt, und die Mathematik für Drehung und Flug.
// Ohne Bild und ohne spot.js (dort hängt die ganze Physik dran), damit die Karte sofort da ist. tests/welt.mjs vergleicht beide.
//
// Gemessen: Breite und Länge der Orte. Aus den Daten des Spiels: die Swellrichtung (vorgabe in spot.js), sie sagt wie beim Wetterbericht, woher der Swell kommt.
// Schematisch: wie weit weg er entsteht (weite), wie breit er läuft und wie schnell. Die Linien laufen auf dem Großkreis, wie echte Dünung über den offenen Ozean.
const R = Math.PI / 180;
export const klemm = (x, a, b) => Math.min(b, Math.max(a, x)), weich = (a, b, x) => { const u = klemm((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

// richtung: Vorgabe des Spots, Grad. ueber: Richtung auf dem offenen Meer, wo sie abweicht. Bei 270 Grad liefe der Weg nach Hossegor über Galicien, 285 kennt das Spiel dort auch.
// weite: Länge des Wegs in Grad (1 Grad sind 111 km). dateien: was main.js an diesem Spot lädt, das kommt schon während des Flugs
export const ORTE = {
  hossegor: { name: 'Hossegor', land: 'Frankreich', breite: 43.66, laenge: -1.44, richtung: 270, ueber: 285, weite: 34, satz: 'Sandbank vor dem Strand. Jede Welle bricht anders, nach links und nach rechts.', dateien: ['.json', '-land.bin', '-formen.bin', '-boden.webp', '-baeume.webp', '-haeuser.webp'] },
  nazare: { name: 'Nazaré', land: 'Portugal', breite: 39.605, laenge: -9.085, richtung: 285, weite: 34, satz: 'Wände bis 20 Meter. Der Jetski zieht dich hinein.', dateien: ['.json', '-land.bin'] },
  pipeline: { name: 'Pipeline', land: 'Oʻahu, Hawaii', breite: 21.665, laenge: -158.05, richtung: 300, weite: 42, satz: 'Kurze, hohle Linke über flachem Riff.', dateien: ['.json', '-land.bin', '-formen.bin', '-boden.webp'] },
  'saint-leu': { name: 'Saint-Leu', land: 'La Réunion', breite: -21.17, laenge: 55.28, richtung: 215, weite: 42, satz: 'Lange Linke am Riff, gut 300 Meter bis in den Pass.', dateien: ['.json', '-land.bin', '-formen.bin'] },
  nias: { name: 'Nias', land: 'Indonesien', breite: 0.57, laenge: 97.73, richtung: 210, weite: 46, satz: 'Rechte vom Riffeck bis in den Kanal der Bucht.', dateien: ['.json', '-land.bin', '-formen.bin', '-boden.webp', '-baeume.webp', '-haeuser.webp'] },
  uluwatu: { name: 'Uluwatu', land: 'Bali, Indonesien', breite: -8.815, laenge: 115.09, richtung: 200, weite: 44, satz: 'Lange, offene Linke unter der Klippe, bis 320 Meter.', dateien: ['.json', '-land.bin', '-formen.bin', '-boden.webp', '-baeume.webp', '-haeuser.webp', '-fels.bin', '-fels.webp', '-flach.webp'] },
};
// Die Übungswelle liegt nirgends, sie steht einzeln unter der Liste
export const UEBUNG = { name: 'Übungswelle', land: 'für den Anfang', satz: 'Ein erfundenes Riff. Gut, um die Tasten zu lernen.', dateien: [] };
export const IDS = Object.keys(ORTE), ALLE = [...IDS, 'uebung'], ort = (id) => ORTE[id] ?? UEBUNG;

// --- Welche Seite kommt: Karte oder Spiel ---
// Karte ohne Zusatz oder mit ?welt=…, sonst geht es direkt ins Spiel. Zusätze aus Anzeigen und geteilten Links zählen nicht
const NEBENBEI = /^(lang|utm_\w+|fbclid|gclid|ref)$/;
export const zurKarte = (suche) => { const q = new URLSearchParams(suche); return q.has('welt') || ![...q.keys()].some((k) => !NEBENBEI.test(k)); };
// Zuerst gewählt: was die Adresse sagt, sonst der letzte Spot, beim ersten Besuch die Übungswelle. nah: Die Erde beginnt nah am Spot und zieht auf
export function ersteWahl(suche, lager) {
  const w = new URLSearchParams(suche).get('welt'), alt = lager.getItem('szurf.ort'); return ALLE.includes(w) ? { id: w, nah: !!ORTE[w] } : { id: ALLE.includes(alt) ? alt : 'uebung', nah: false };
}
// Die Adresse des Spots. Sprache, Fenster und Auflösung bleiben, wenn sie dastanden (so macht es auch „Weltkarte" im Menü am Spot), alles andere fällt weg
const BLEIBT = ['lang', 'fenster', 'skala'];
export function adresse(id, suche, neu = {}) { const alt = new URLSearchParams(suche), q = new URLSearchParams(neu.welt ? { welt: id } : { spot: id }); for (const k of BLEIBT) { const v = neu[k] ?? alt.get(k); if (v !== null) q.set(k, v); } return '?' + q; }
// Beste Welle auf der gewählten Stufe, wie Rekorde.lies in wertung.js (das würde hier die halbe Physik mitbringen)
export function besteWelle(id, lager) { try { const x = JSON.parse(lager.getItem('szurf.rekorde'))[`${id}|${lager.getItem('szurf.stufe') || 'mittel'}`].welle; return Number.isFinite(x) && x > 0 ? x : null; } catch { return null; } }

// --- Kugel ---
// Einheitskugel: y zeigt zum Nordpol, x nach 0 Grad Länge, 90 Grad Ost liegt bei -z
export const punkt = (breite, laenge) => { const c = Math.cos(breite * R); return [c * Math.cos(laenge * R), Math.sin(breite * R), -c * Math.sin(laenge * R)]; };
export const grad = ([x, y, z]) => [Math.asin(klemm(y / Math.hypot(x, y, z), -1, 1)) / R, Math.atan2(-z, x) / R];
export const mal = (a, k) => a.map((x) => x * k), plus = (a, b, k = 1) => a.map((x, i) => x + b[i] * k), skalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => mal(a, 1 / Math.hypot(...a));
export const abstand = (a, b) => Math.atan2(Math.hypot(...kreuz(a, b)), skalar(a, b)) / R;      // in Grad
export const runde = (x) => ((x + 180) % 360 + 360) % 360 - 180;                               // Winkel zwischen -180 und 180
const osten = (p) => { const e = [p[2], 0, -p[0]]; return Math.hypot(...e) < 1e-6 ? [0, 0, -1] : norm(e); };      // Richtung Osten an einem Punkt, am Pol irgendeine
// Richtung (Grad, 0 = Norden, 90 = Osten) als Vektor auf dem Boden
export const kurs = (p, w) => { const o = osten(p), n = kreuz(p, o); return plus(mal(n, Math.cos(w * R)), o, Math.sin(w * R)); };
// Punkt auf dem Großkreis: von p aus w Grad weit in die Richtung
export const weiter = (p, richtung, w) => norm(plus(mal(p, Math.cos(w * R)), kurs(p, richtung), Math.sin(w * R)));
export const zwischen = (a, b, u) => { const w = abstand(a, b) * R; return w < 1e-6 ? b : norm(plus(mal(a, Math.sin((1 - u) * w)), b, Math.sin(u * w))); };

// Der Weg des Swells: von hier läuft er auf dem Großkreis zum Spot
export function swell(id) { const o = ORTE[id]; if (!o) return null; const nach = punkt(o.breite, o.laenge); return { von: weiter(nach, o.ueber ?? o.richtung, o.weite), nach, weite: o.weite }; }
// Wohin man schaut, wenn der Spot gewählt ist: ein Stück hinaus aufs Meer, damit Spot und Swell im Bild sind
export function blick(id) { const o = ORTE[id], [b, l] = grad(weiter(punkt(o.breite, o.laenge), o.ueber ?? o.richtung, 13)); return [klemm(b, -42, 42), l]; }

// --- Drehung ---
export const NEIGUNG = 70, RUHIG = 1.6;                          // so weit lässt sich die Erde kippen, und so schnell dreht sie sich von allein, Grad und Grad/s
export class Dreher {
  constructor(breite = 0, laenge = 0) { this.b = breite; this.l = laenge; this.vb = 0; this.vl = 0; this.ziel = null; this.von = null; this.haelt = false; this.treibt = false; }
  // Zum Punkt drehen, auf dem kurzen Weg. Kommt ein neues Ziel dazwischen, geht es aus der Bewegung weiter
  zu([b, l]) { this.ziel = [b, this.l + runde(l - this.l)]; }
  setze([b, l]) { this.b = b; this.l = l; this.vb = this.vl = 0; this.ziel = null; }
  greif() { this.haelt = true; this.ziel = null; this.vb = this.vl = 0; }
  // db, dl: gezogene Grad seit dem letzten Mal, dt: Sekunden dazwischen
  zieh(db, dl, dt) { this.b = klemm(this.b + db, -NEIGUNG, NEIGUNG); this.l += dl; const k = 1 - Math.exp(-dt / 0.05), d = Math.max(dt, 1 / 240); this.vb += (klemm(db / d, -400, 400) - this.vb) * k; this.vl += (klemm(dl / d, -400, 400) - this.vl) * k; }
  // ruhe: Sekunden seit der letzten Bewegung. Wer erst anhält und dann loslässt, will keinen Schwung
  los(ruhe = 0) { this.haelt = false; if (ruhe > 0.08) this.vb = this.vl = 0; }
  step(dt) {
    if (this.haelt) return true;
    if (this.ziel) {                                             // Feder ohne Überschwingen, exakt gelöst
      const w = 3.4, e = Math.exp(-w * dt), feder = (x, v, z) => { const y = x - z, a = v + w * y; return [z + (y + a * dt) * e, (v - w * a * dt) * e]; };
      [this.b, this.vb] = feder(this.b, this.vb, this.ziel[0]); [this.l, this.vl] = feder(this.l, this.vl, this.ziel[1]);
      if (Math.hypot(this.b - this.ziel[0], this.l - this.ziel[1]) < 0.01 && Math.hypot(this.vb, this.vl) < 0.02) this.setze(this.ziel);
    } else {
      const v0 = this.treibt ? -RUHIG : 0, e = Math.exp(-dt / 0.55); this.vb *= e; this.vl = v0 + (this.vl - v0) * e; if (!this.treibt && Math.hypot(this.vb, this.vl) < 0.05) this.vb = this.vl = 0;
      this.b = klemm(this.b + this.vb * dt, -NEIGUNG, NEIGUNG); this.l += this.vl * dt;
    }
    if (Math.abs(this.l) > 360 && !this.ziel) this.l = runde(this.l); return this.bewegt;
  }
  get bewegt() { return this.haelt || !!this.ziel || this.vb !== 0 || this.vl !== 0; }
}

// --- Kamera ---
// Ein Bild ist: Auge, Richtungen (rechts, oben, vorn), alles auf der Einheitskugel. auf: Punkt am Boden, auf den man schaut, weg: Abstand dorthin,
// kipp: wie weit die Kamera zum Horizont hochschaut, dreh: Kurs nach oben im Bild, 0 = Norden
export function kamera(auf, weg, kipp = 0, dreh = 0) {
  const oben = kurs(auf, dreh), k = kipp * R, vorn = norm(plus(mal(auf, -Math.cos(k)), oben, Math.sin(k))), auge = plus(auf, vorn, -weg), hoch = norm(plus(mal(auf, Math.sin(k)), oben, Math.cos(k))); return { auge, vorn, oben: hoch, rechts: kreuz(vorn, hoch) };
}
export const FERN = 2.95, FLUG = 3.1;                            // Abstand zum Boden auf der Karte in Erdradien, Dauer des Flugs in s
// Der Flug, u von 0 bis 1. Er folgt dem Swell: erst dreht die Erde den Spot heran, dann geht es hinter den Linien hinunter zur Küste.
// dunst: 0 klar, 1 mitten in den Wolken. Dort steht das Bild still, bis das Spiel geladen ist
export function flug(id, von, u) {
  const o = ORTE[id], p = punkt(o.breite, o.laenge), a = punkt(...von), s = u * u * (1.6 - 0.6 * u), zug = weich(0, 0.72, u), l = runde((o.ueber ?? o.richtung) + 180);
  const weg = FERN * (0.035 / FERN) ** s; return { ...kamera(zwischen(a, p, zug), weg, 58 * weich(0.25, 1, u), klemm(l, -55, 55) * weich(0.05, 0.9, u)), weg, dunst: weich(0.46, 0.97, u) };
}
