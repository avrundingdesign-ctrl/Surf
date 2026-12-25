// Wiederholung: Zeigt sie genau die gefahrene Welle, und geht es danach im echten Spiel weiter, als wäre nichts gewesen?
//   node tests/aufnahme.mjs [pipeline|hossegor]     am Beachbreak macht jede Welle zu
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Wave } from '../src/wave.js';
import { buildProfile, leseFormen } from '../src/profile.js';
import { Surfer } from '../src/surfer.js';
import { Ablauf } from '../src/ablauf.js';
import { Autopilot, PaddelPilot } from '../src/autopilot.js';
import { STUFEN } from '../src/stufen.js';
import { baueSpot, closeoutFuer, verlege, waehlen, SPOTS } from '../src/spot.js';
import { Rig } from '../src/rig.js';
import { Aufnahme, Abspieler, TAKT } from '../src/aufnahme.js';
import { Regie, KAMERAS } from '../src/kamera.js';

const NICHTS = { a: false, d: false, sitz: false, tauch: false, auf: false }, DT = 1 / 240, spot = process.argv[2] && SPOTS[process.argv[2]], lies = (n) => readFileSync(new URL('../public/' + n, import.meta.url));
let bad = 0; const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
const P = spot ? null : buildProfile(), welt = (seed) => {
  if (!spot) return new Wave(P, { seed, laenge: 260, tempo: STUFEN.mittel.tempo });
  const daten = verlege(JSON.parse(lies(spot.datei + '.json')), spot), roh = lies(spot.datei + '-formen.bin'); const swell = waehlen(daten, spot.vorgabe); return baueSpot(swell, { rinne: spot.rinne, closeout: closeoutFuer(spot, swell, false, 1), formen: leseFormen(roh.buffer.slice(roh.byteOffset, roh.byteOffset + roh.byteLength)), passung: spot.passung });
};
const brett = () => new THREE.Object3D(), rigNeu = () => new Rig(new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), brett());

// Eine ganze Runde: paddeln, Welle, zurück ins Wasser. film: dazwischen eine Wiederholung ansehen
function runde({ seed = 3, film = false, wind = null }) {
  const w = welt(seed); if (wind) w.wind.setze(wind); const s = new Surfer(w, undefined, STUFEN.mittel), A = new Ablauf(w, s), pp = new PaddelPilot({}), ap = new Autopilot({}), rig = rigNeu(); A.start({ seed, warte: 12 });
  let auf = null, vorher = A.modus, i = { steer: 0, back: false, crouch: false }, n = 0, echt = [], nachher = 0, gezeigt = null; const spur = [];
  for (let t = 0; t < 240; t += DT) {
    A.step(DT, () => (auf && nachher < 720 ? NICHTS : pp.read(A.paddler, DT)), () => i);      // nach der Welle erst einmal treiben, sonst springt der Autopilot im Kanal gleich wieder auf
    if (A.modus !== vorher) { vorher = A.modus; if (A.modus === 'ride') { if (auf) break; auf = new Aufnahme(w, s); ap.reset(); n = 0; } }
    if (A.modus === 'ride') { if (n++ % 4 === 0) { i = ap.read(s, 1 / 60); auf.nimm(s, i); rig.update(TAKT, s, i, 0, w.time, null, A.muster); echt.push({ m: rig.board.matrix.elements.slice(), cam: rig.cam.position.toArray(), p: [...s.p], t: w.time }); } }
    else if (auf && ++nachher === 480 && film) gezeigt = ansehen(w, auf);
    if (auf && A.modus === 'paddeln') spur.push(A.paddler.x, A.paddler.z, w.time, w.prog);
    if (nachher > 480 * 6) break;
  }
  return { w, s, auf, echt, spur, gezeigt };
}
// Spielt ab wie das Spiel: 60 Bilder je Sekunde, eigener Rig
function ansehen(w, auf) {
  const ab = new Abspieler(w), rig = rigNeu(), o = []; ab.start(auf); let b = ab.step(0);
  for (let k = 0; k < auf.bilder.length; k++) { rig.update(TAKT, ab.geist, b.eingabe, 0, w.time, null, b.muster); o.push({ m: rig.board.matrix.elements.slice(), cam: rig.cam.position.toArray(), p: [...ab.geist.p], t: w.time }); b = ab.step(TAKT); }
  // springen und Zeitlupe
  let sprung = 0, alt = null; ab.t = 2; for (let k = 0; k < 400; k++) { ab.step(TAKT, 0.25); const p = ab.geist.p, v = Math.hypot(...ab.geist.v); if (alt) sprung = Math.max(sprung, Math.hypot(p[0] - alt[0], p[1] - alt[1], p[2] - alt[2]) - v * TAKT * 0.25); alt = [...p]; }
  ab.t = 1e9; ab.step(0); const ende = ab.amEnde; ab.stop(); return { o, sprung, ende };
}

const faelle = spot ? [{ seed: 3 }] : [{ seed: 3 }, { seed: 4, wind: { kmh: 35, grad: -90 } }];
for (const f of faelle) {
  const name = f.wind ? 'Bei Wind: ' : '', mit = runde({ ...f, film: true }), ohne = runde(f), Z = mit.gezeigt;
  check(name + 'Es wurde eine Welle gefahren und aufgenommen', mit.auf?.dauer > 4 && !!Z, `${mit.auf?.dauer.toFixed(1)} s, ${mit.auf?.ereignisse.length} Manöver, ${(mit.auf.bilder.length * mit.auf.bilder[0].byteLength / 1024).toFixed(0)} KB`);
  const weit = (k) => Math.max(...mit.echt.map((e, i) => Math.max(...e[k].map((x, j) => Math.abs(x - Z.o[i][k][j])))));
  check(name + 'Die Wiederholung zeigt dieselbe Fahrt', weit('p') < 1e-9 && Math.max(...mit.echt.map((e, i) => Math.abs(e.t - Z.o[i].t))) < 1e-9, `größte Abweichung ${weit('p').toExponential(1)} m`);
  check(name + 'Brett und Kopf liegen genauso', weit('m') < 1e-6 && weit('cam') < 1e-6, `Brett ${weit('m').toExponential(1)}, Kopf ${weit('cam').toExponential(1)}`);
  check(name + 'Zeitlupe ohne Sprünge, am Ende bleibt sie stehen', Z.sprung < 0.02 && Z.ende, `höchstens ${Z.sprung.toFixed(3)} m`);
  check(name + 'Danach geht das echte Spiel genau gleich weiter', mit.spur.length === ohne.spur.length && mit.spur.length > 4000 && mit.spur.every((x, i) => x === ohne.spur[i]), `${mit.spur.length / 4} Schritte verglichen`);

  // Kameras: nie unter Wasser, nie im Surfer, ohne Rucke, solange nicht geschnitten wird
  const ab = new Abspieler(mit.w), R = new Regie(), kam = new THREE.PerspectiveCamera(60, 1.6, 0.08, 4000), eng = {}; ab.start(mit.auf);
  for (const id of Object.keys(KAMERAS)) {
    if (id === 'augen') continue; ab.t = 0; R.neu(id); let tief = 9, nah = 99, ruck = 0, alt = null, bild = 0;
    for (let b = ab.step(0); !ab.amEnde; b = ab.step(TAKT)) { R.stelle(kam, ab.geist, mit.w, TAKT, 0, ab.t); const p = kam.position, q = ab.geist.p; tief = Math.min(tief, p.y); nah = Math.min(nah, Math.hypot(p.x - q[0], p.y - q[1], p.z - q[2])); const v = alt ? [p.x - alt[0], p.y - alt[1], p.z - alt[2]] : null; if (v) ruck = Math.max(ruck, Math.hypot(...v)); alt = p.toArray();
      const s = new THREE.Vector3(q[0], q[1] + 0.7, q[2]).project(kam); if (Math.abs(s.x) > 0.95 || Math.abs(s.y) > 0.95 || s.z > 1) bild++; }
    eng[id] = { tief, nah, ruck, weg: bild / mit.auf.bilder.length };
  }
  ab.stop(); const e = Object.entries(eng);
  check(name + 'Kameras bleiben über Wasser und stoßen nicht an den Surfer', e.every(([, v]) => v.tief > 0.25 && v.nah > 0.6), e.map(([k, v]) => `${k} ${v.tief.toFixed(1)}/${v.nah.toFixed(1)} m`).join(', '));
  check(name + 'Kameras fahren ohne Rucke mit', e.every(([, v]) => v.ruck < 0.7), e.map(([k, v]) => `${k} ${v.ruck.toFixed(2)}`).join(', ') + ' m je Bild');
  check(name + 'Der Surfer ist im Bild', e.every(([, v]) => v.weg < 0.02), e.map(([k, v]) => `${k} ${(v.weg * 100).toFixed(1)}`).join(', ') + ' % daneben');
  const S = R.schnittplan(mit.auf); check(name + 'Regie: lückenlos und kein Schnipsel', S[0].von === 0 && S.every((c, i) => KAMERAS[c.kamera] && (!i || c.von - S[i - 1].von >= 1.2)), S.map((c) => `${c.von.toFixed(0)} s ${c.kamera}`).join(', '));
}
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
