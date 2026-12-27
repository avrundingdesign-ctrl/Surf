// Kameras von außen, für die Wiederholung und für die Außenansicht beim Fahren (Taste V). Nur Bild, die Fahrt weiß nichts davon.
// Alles im Bezugssystem der Welle: x zum Strand, y nach oben, gefahren wird nach -z. Die Kameras laufen also mit der Welle mit.
import { WAVE, clamp, lerp, smooth } from './profile.js';

// Öffnung der Kameras, die mit der Welle weiter weg gehen. Die erste Hälfte ist der Riesenswell, ab dort (Nazaré) bleibt es bei einem kleinen Tele
const enger = (fov, L) => Math.max(fov - 9 * (L - 1), 24);
const G = Math.PI / 180, plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
// L: Längenmaßstab der Welle, im Riesenswell gehen die Kameras weiter weg, sonst stünden sie im Wasser. q: geglätteter Ort des Surfers, r: geglättete Fahrtrichtung, roh: das Brett, wie es gerade liegt, rohr: 0 bis 1, in der Tube und hinter ihm ist Platz für die Kamera,
// seite: 0 bis 1, die Lippe schlägt gleich zwischen Kamera und Surfer ein
// Rückgabe: ort, ziel, fov in Grad. fest: hängt am Brett und wird kaum geglättet
export const KAMERAS = {
  // Fotograf im Wasser, auf der Schulter vor der Welle
  wasser: { name: 'Aus dem Wasser', bild: ({ q, r, L }) => ({ ort: [Math.max(q[0] + 6.5 * L, 7.5 * L), 1.15 * L + 0.15 * q[1], q[2] - 8 * L - 1.5 * r[2]], ziel: [q[0], q[1] * 0.85 + 0.75, q[2]], fov: enger(40, L) }) },
  // schräg hinter ihm, so sieht man die Welle, die kommt. In einer langen Tube folgt sie hinein. Bricht es dicht hinter ihm, weicht sie zur Seite aus, sonst verdeckt ihn die Lippe
  verfolger: { name: 'Hinterher', bild: ({ q, r, rohr, seite }) => ({ ort: [q[0] - r[0] * 1.6 * (1 - seite) + lerp(lerp(2.1, 6.2, seite), 0.5, rohr), Math.max(q[1] - r[1] * 1.4 * (1 - seite) + lerp(1.95, 1.0, rohr), 0.9), q[2] + lerp(lerp(3.9, -2.2, seite), 2.3, rohr)], ziel: [q[0] + r[0] * 2.2 * (1 - seite), q[1] + r[1] * 1.6 * (1 - seite) + 0.75, q[2] - lerp(2.6, 0.9, seite)], fov: lerp(68, 84, rohr) }) },
  // auf der Nase des Bretts, Blick zurück auf ihn und in die Tube. heb: Beim Bremsen kommt die Nase hoch (rig.js)
  nase: { name: 'Auf der Nase', fest: true, bild: ({ roh: g }) => { const v = g.board.length * 0.60, heb = v * (0.05 + 0.14 * g.weight + 0.11 * g.stall); return { ort: plus(plus(g.p, g.h, v), g.nb, 0.60 + heb), ziel: plus(plus(g.p, g.h, -0.5), g.nb, 0.80), oben: g.nb, fov: 92 }; } },
  // Teleobjektiv vom Strand. hoch: so hoch steht die Kamera, wenn dort schon Sand liegt
  strand: { name: 'Vom Strand', bild: ({ q, L, hoch = 4.2 }) => ({ ort: [58, hoch, q[2] - 16], ziel: [q[0] + 1, q[1] * 0.6 + 0.9, q[2] + 1], fov: 11 * Math.sqrt(L) }) },
  // Drohne vor der Welle, schräg von oben
  drohne: { name: 'Von oben', bild: ({ q, r, L }) => ({ ort: [q[0] + 10.5 * L, 6.2 * L, q[2] - 9 * L - 2 * r[2]], ziel: [q[0] + 0.5, q[1] * 0.7 + 0.4, q[2] + 0.6], fov: enger(44, L) }) },
  // so, wie man selbst gefahren ist (rig.js stellt die Kamera)
  augen: { name: 'Deine Augen' },
};
export const NAH = 0.08;      // so nah wird gezeichnet, m. Von der Klippe aus erst ab 6 m, sonst reicht die Genauigkeit der Tiefe auf 900 m nicht für einen Menschen vor der Wand
export const REIHE = ['regie', ...Object.keys(KAMERAS)];
const SCHNITT = ['strand', 'verfolger', 'wasser', 'drohne'];
// Nazaré: Statt vom Strand schaut man von der Klippe. bild(art, q) sagt, wo sie steht und wohin sie schaut. Sie steht fest an Land und wird darum nicht geglättet
export function mitKlippe(bild) {
  for (const [id, name] of [['start', ''], ['klippe', 'Von der Klippe'], ['tele', 'Tele von der Klippe'], ['holen', '']]) KAMERAS[id] = { name, land: true, bild: ({ q }) => bild(id, q) };
  REIHE.splice(REIHE.indexOf('strand'), 1, 'klippe', 'tele'); SCHNITT.splice(0, 4, 'klippe', 'verfolger', 'tele', 'wasser', 'drohne');
}

// Passt die Kamera 2,3 m hinter ihm noch in die Tube?
function platz(g, W) { const z = g.z + 2.3, s = W.sAt(z), mx = W.mixAt(z), x = g.p[0] + 0.5, d = W.ceiling(x, s, mx); return d < 9 * W.ml && d > g.p[1] + 1.4 && W.whiteAt(s, x, W.P.uFace, mx) < 0.3; }

// Am Beachbreak liegt der Sand gleich hinter der Welle und steigt an: so hoch muss die Strandkamera, damit sie nicht darin steckt. Rund 11 cm je Meter, aus der Karte von Hossegor
function amStrand(W, z) { return Math.max(4.2, 1.7 + 0.11 * (58 - Math.max(5, W.bisSand ? W.bisSand(z) : W.strand(z) - W.sAt(z) * WAVE.c / WAVE.peel))); }

export class Regie {
  constructor() { this.neu('regie'); }
  // Schnitt: die Kamera steht sofort richtig
  neu(id = this.id) { this.id = id; this.q = null; }

  // Wer wann filmt: Tube von der Nase aus, Airs aus dem Wasser und langsam, dazwischen wechselt es ab
  schnittplan(auf) {
    const T = auf.dauer, fest = []; for (const e of auf.ereignisse) {
      if (e.type === 'tube' && e.dur > 0.9) fest.push({ von: e.bei - e.dur - 0.3, bis: e.bei + 0.4, kamera: 'nase' });
      if (e.type === 'air') fest.push({ von: e.bei - e.dur - 1.3, bis: e.bei + 0.9, kamera: 'wasser', langsam: [e.bei - e.dur - 0.05, e.bei + 0.1] });
    }
    const plan = [], reihe = SCHNITT, dazu = (c) => { const v = plan.at(-1); if (v && (c.von - v.von < 1.6 || v.kamera === c.kamera)) { if (v.fest && !c.fest) return; if (c.fest || v.kamera === c.kamera) { Object.assign(v, { ...c, von: v.von }); } return; } plan.push(c); };
    let t = 0, n = 0; const fuelle = (bis) => { while (t < bis - 2.2) { const d = n ? 6 : 4.2; dazu({ von: t, kamera: reihe[n++ % reihe.length] }); t += bis - t < d + 2.2 ? bis - t : d; } };
    for (const f of fest.sort((a, b) => a.von - b.von)) { const von = Math.max(f.von, t); if (f.bis - von < 1.2) continue; fuelle(von); dazu({ von, kamera: f.kamera, langsam: f.langsam, fest: true }); t = f.bis; }
    fuelle(T); if (!plan.length) plan.push({ von: 0, kamera: 'wasser' }); plan[0].von = 0; return (this.plan = plan);
  }
  // Welche Kamera gilt zur Zeit t? Beim freien Wählen immer dieselbe
  wer(t) { return this.id === 'regie' ? (this.plan.findLast((c) => c.von <= t) ?? this.plan[0]) : { kamera: this.id }; }
  tempo(t) { const l = this.id === 'regie' && this.wer(t).langsam; return l ? lerp(1, 0.35, smooth(l[0] - 0.25, l[0], t) * smooth(l[1] + 0.35, l[1], t)) : 1; }

  // Stellt die Kamera. Gibt false zurück, wenn der Blick aus den eigenen Augen gilt
  // Taucht er im Closeout durch, bleibt die Kamera bei der Stelle, an der er verschwunden ist, sonst stünde sie mitten in der Walze
  stelle(cam, g, wave, dt, oz, t = 0) {
    if (g.tief > 0) g = Object.assign(Object.create(g), { p: [Math.max(g.p[0], 0.6 * wave.L), Math.max(g.p[1], 0.5), g.p[2]], v: [0, 0, g.v[2]], h: [0, 0, -1], nb: [0, 1, 0] });
    const id = this.wer(t).kamera === 'nase' && g.tief > 0 ? 'wasser' : this.wer(t).kamera, K = KAMERAS[id]; if (id !== this.jetzt) { this.jetzt = id; this.q = null; } if (!K.bild) { this.q = null; return false; }
    const l = Math.hypot(...g.v) || 1, r = g.v.map((x) => x / l), rohr = (g.inTube || (g.roof < 6 * wave.L && g.f.s > -2 * wave.mz)) && platz(g, wave) ? 1 : 0, seite = rohr || g.air ? 0 : smooth(-8.5 * wave.Z, -4.5 * wave.Z, g.f.s), erst = !this.q;
    if (erst) { this.q = [...g.p]; this.qV = [0, 0, 0]; this.r = r; this.rohr = rohr; this.seite = seite; }
    else { const w = 11; for (let i = 0; i < 3; i++) { this.qV[i] += ((g.p[i] - this.q[i]) * w * w - 2 * w * (this.qV[i] - g.v[i])) * dt; this.q[i] += this.qV[i] * dt; } const k = 1 - Math.exp(-dt / 0.45); this.r = this.r.map((x, i) => x + (r[i] - x) * k); this.rohr += (rohr - this.rohr) * (1 - Math.exp(-dt / 0.35)); this.seite += (seite - this.seite) * (1 - Math.exp(-dt / 0.4)); }
    const b = K.bild({ q: this.q, r: this.r, roh: g, rohr: this.rohr, seite: this.seite, L: wave.L, hoch: wave.rinne ? amStrand(wave, this.q[2] - 16) : undefined }), k = erst || K.land ? 1 : 1 - Math.exp(-dt / (K.fest ? 0.05 : 0.16));
    // geglättet wird der Abstand zum Surfer, nicht der Ort, sonst hinge die Kamera bei Tempo hinterher
    const rel = (a) => a.map((x, i) => x - this.q[i]), o = rel(b.ort), z = rel(b.ziel); if (k === 1) { this.o = o; this.z = z; this.fov = b.fov; } else { this.o = this.o.map((x, i) => x + (o[i] - x) * k); this.z = this.z.map((x, i) => x + (z[i] - x) * k); this.fov += (b.fov - this.fov) * k; }
    const ort = plus(this.q, this.o), ziel = plus(this.q, this.z); ort[1] = Math.max(ort[1], 0.55);
    cam.position.set(ort[0], ort[1], ort[2] - oz); cam.up.set(...(b.oben ? plus([0, 0.35, 0], b.oben, 0.65) : [0, 1, 0])); cam.fov = this.fov; cam.near = K.land && id !== 'holen' ? 6 : NAH; cam.far = cam.near > 1 ? 60000 : 4000; cam.lookAt(ziel[0], ziel[1], ziel[2] - oz); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); return true;
  }
}
