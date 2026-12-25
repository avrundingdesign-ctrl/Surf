// Wasser auf der Linse: Ablauf von Film und Tropfen nach Sturz, Duckdive und Kabbelwelle, dazu der ganze Kreislauf mit dem Autopiloten
//   node tests/linse.mjs
import * as THREE from 'three';
import { Wave } from '../src/wave.js'; import { buildProfile } from '../src/profile.js'; import { Surfer } from '../src/surfer.js'; import { Ablauf } from '../src/ablauf.js'; import { Autopilot, PaddelPilot } from '../src/autopilot.js'; import { Rig } from '../src/rig.js';
import { LINSE, Naesse } from '../src/linse.js';

let bad = 0; const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
const DT = 1 / 60, wuerfel = (z) => { z = (z * 7919 + 1) % 2147483647; return () => (z = (z * 16807) % 2147483647) / 2147483647; }, spanne = (a, n = 1) => `${Math.min(...a).toFixed(n)} bis ${Math.max(...a).toFixed(n)}`, heil = (M) => M.tropfen.every((d) => [d.x, d.y, d.r, d.v, d.k].every(Number.isFinite));

// Anteil der Bildmitte, der gerade von Tropfen verdeckt ist
function mitte(M) { let n = 0, zu = 0; for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) { const x = i / 12 * LINSE.mitte[0] * M.a, y = 0.5 + j / 12 * LINSE.mitte[1]; if (!M.inMitte(x, y)) continue; n++; if (M.tropfen.some((d) => !d.wartet && d.k > 0.4 && Math.hypot(d.x - x, d.y - y) < d.r)) zu++; } return zu / n; }
// Einmal unter Wasser und wieder hoch, danach an der Luft, bis alles trocken ist
function einmal(seed, art) {
  const M = new Naesse(wuerfel(seed)), r = { film: 0, trocken: 0, tropfen: 0, mitte: 0, heil: true, voll: 0 }, feld = new Float32Array(200 * 8);
  if (art === 'spritzer') M.step(DT, { nass: 0.9 }); else for (let t = 0; t < 1.2; t += DT) M.step(DT, { unter: 1, tief: art === 'nippen' ? 0 : 1, unten: art === 'sturz' }); r.vorher = M.film === 1 && !M.tropfen.length;
  let nass = 0.9; for (let t = 0; t < 14; t += DT) { nass = Math.max(0, nass - DT / 0.8); M.step(DT, { unter: 0, nass: art === 'spritzer' ? nass : 0 }); if (!t) r.art = M.letztes; if (M.film > 0) r.film = t; if (M.nass) r.trocken = t; r.heil &&= heil(M); r.voll = Math.max(r.voll, M.fuellen(feld)); if (Math.abs(t - 1.5) < DT / 2) r.tropfen = M.tropfen.length; if (t > 1.4) r.mitte = Math.max(r.mitte, mitte(M)); }
  r.vereint = M.vereint ?? 0; return r;
}
const viele = (art) => Array.from({ length: 24 }, (_, i) => einmal(i + 1, art)), S = viele('sturz'), D = viele('duck'), N = viele('nippen'), K = viele('spritzer'), von = (R, k) => R.map((r) => r[k]), schnitt = (a) => a.reduce((x, y) => x + y, 0) / a.length;

check('Unter Wasser steht der Film und kein Tropfen', [...S, ...D].every((r) => r.vorher), '48 Fälle');
check('Sturz, Duckdive und kurzes Eintauchen werden unterschieden', S.every((r) => r.art === 'sturz') && D.every((r) => r.art === 'duck') && N.every((r) => r.art === 'nippen') && K.every((r) => r.art === 'spritzer'), [S[0], D[0], N[0], K[0]].map((r) => r.art).join(', '));
check('Nach dem Sturz läuft der Film in gut einer Sekunde ab', von(S, 'film').every((t) => t > 0.8 && t < 1.4), spanne(von(S, 'film'), 2) + ' s');
check('Nach dem Sturz ist die Linse nach 5 bis 8 s trocken', von(S, 'trocken').every((t) => t > 4.5 && t < 8.2), spanne(von(S, 'trocken')) + ' s');
check('Nach dem Duckdive weniger und kürzer', schnitt(von(D, 'tropfen')) < 0.6 * schnitt(von(S, 'tropfen')) && von(D, 'trocken').every((t) => t < 4.2) && von(D, 'film').every((t) => t < 0.8), `${schnitt(von(D, 'tropfen')).toFixed(0)} statt ${schnitt(von(S, 'tropfen')).toFixed(0)} Tropfen, trocken nach ${spanne(von(D, 'trocken'))} s`);
check('Kabbelwelle: ein paar Spritzer ohne Film', K.every((r) => !r.film && r.trocken < 3.5 && r.trocken > 0.8 && r.tropfen < 20), `trocken nach ${spanne(von(K, 'trocken'))} s`);
check('Die Bildmitte bleibt spielbar', schnitt(von(S, 'mitte')) < 0.10 && Math.max(...von(S, 'mitte')) < 0.22, `nach 1,4 s höchstens ${(100 * Math.max(...von(S, 'mitte'))).toFixed(0)} % verdeckt, im Mittel der Fahrten ${(100 * schnitt(von(S, 'mitte'))).toFixed(0)} %`);
check('Tropfen laufen zusammen', schnitt(von(S, 'vereint')) > 1, schnitt(von(S, 'vereint')).toFixed(1) + '-mal je Sturz'); check('Alle Werte gültig, das Feld reicht', [...S, ...D, ...N, ...K].every((r) => r.heil && r.voll < 200), `höchstens ${Math.max(...von(S, 'voll'))} von 200 Hügeln`);
{ const M = new Naesse(wuerfel(5)); for (let i = 0; i < 60; i++) M.step(DT, { unter: 1, unten: true, tief: 1 }); for (let i = 0; i < 90; i++) M.step(DT, {}); const f = new Float32Array(1600), vor = [M.fuellen(f), ...f].join(); for (let i = 0; i < 50; i++) M.step(0, {}); check('In der Pause steht das Wasser still', vor === [M.fuellen(f), ...f].join() && M.nass, `${M.tropfen.length} Tropfen`); M.neu(); check('Nach dem Neustart ist alles trocken', !M.nass, 'neu()'); }
{ const M = new Naesse(wuerfel(6)); for (let i = 0; i < 60; i++) M.step(DT, { unter: 1, unten: true, tief: 1 }); let x = 0, n = 0; for (let i = 0; i < 150; i++) { const vor = new Map(M.tropfen.map((d) => [d, d.x])); M.step(DT, { g: [1, 0] }); for (const d of M.tropfen) if (vor.has(d) && d.v > 0.02) { x += d.x - vor.get(d); n++; } } check('Liegt der Kopf auf der Seite, läuft das Wasser zur Seite', n > 0 && x > 0, `${(x / n * 60).toFixed(2)} Bildhöhen je s`); }

// Der ganze Kreislauf: Jedes Untertauchen macht die Linse nass, sanftes Hinlegen und Fahren nicht
{
  const z = { sturz: 0, duck: 0, nippen: 0, sanft: 0, sanftNass: 0, ab: 0, bilder: 0, nass: 0, fahrtNass: 0 }; let ok = true;
  for (const seed of [3, 8]) {
    const wave = new Wave(buildProfile({}), { seed, laenge: 170 }), s = new Surfer(wave), A = new Ablauf(wave, s), pi = new Autopilot(), pw = new PaddelPilot({ weg: 'innen' }), cam = new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), rig = new Rig(cam, new THREE.Group()), M = new Naesse(wuerfel(seed)); wave.reset({ seed, laenge: 170 }); A.start({ seed }); let meld = null, hinT = 9, stand = 0;
    for (let i = 0; i < 60 * 150; i++) {
      const vor = A.modus, cmd = vor === 'ride' ? pi.read(s, DT) : null, alt = A.paddler.zustand; for (let j = 0; j < 4; j++) A.step(DT / 4, () => pw.read(A.paddler, DT / 4), () => cmd ?? { steer: 0, back: false, crouch: false }); if (A.modus !== vor) { pi.reset(); pw.reset(); }
      stand = A.modus === 'ride' ? stand + DT : 0; if (seed === 8 && stand > 6) s.fall('Test');                                    // beim zweiten Durchgang stürzt er jedes Mal
      const see = A.modus === 'paddeln', p = A.paddler, oz = Math.round(A.wer.z / 64) * 64; if (A.sprung) { rig.schieben(A.sprung); A.sprung = 0; } rig.see += ((see ? 1 : 0) - rig.see) * (1 - Math.exp(-DT / 0.4)); if (see) rig.paddeln(DT, p, {}, oz, wave.time, A.muster); else rig.update(DT, s, cmd ?? { steer: 0, back: false, crouch: false }, oz, wave.time, null, A.muster);
      if (A.meldung !== meld) { meld = A.meldung; if (meld && !meld.sturz) { z.sanft++; hinT = 0; } } hinT += DT; if (alt !== p.zustand && ['tauchen', 'unten'].includes(p.zustand) && !['tauchen', 'unten'].includes(alt)) z.ab++;
      const drunter = M.drunter; M.step(DT, { unter: see ? rig.unter : 0, tief: p.tief, unten: see && p.zustand === 'unten', nass: see ? p.nass : 0 }); if (drunter && !M.drunter) z[M.letztes]++; if (hinT < 0.5 && M.nass && !['tauchen', 'unten'].includes(p.zustand)) z.sanftNass++; ok &&= heil(M); z.bilder++; if (M.nass) z.nass++;
    }
  }
  check('Kreislauf: Sturz und Duckdive machen die Linse nass', z.sturz > 0 && z.duck > 2 && ok, `${z.sturz} Stürze, ${z.duck} Duckdives, ${z.nippen}-mal nur kurz eingetaucht, ${z.ab}-mal abgetaucht, nass in ${(100 * z.nass / z.bilder).toFixed(0)} % der Bilder`);
  check('Sanft ins Wasser gelegt bleibt sie trocken', z.sanft > 0 && !z.sanftNass, `${z.sanft}-mal`);
}
process.exit(bad ? 1 : 0);
