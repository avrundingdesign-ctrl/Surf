// Nazaré am Seil: Sitzt der Griff in jedem Bild in beiden Fäusten, mit Kabbel, beim Umsehen und beim Abholen? Gehen die Hände beim Loslassen auf?
// Goofy und Regular, auf der Linken und auf der Rechten. vorn: 1 = Gesicht zur Welle, -1 = Rücken zur Welle, siehe figur.js
//   node tests/seil.mjs
import { readFileSync } from 'node:fs'; import * as THREE from 'three';
import { baueSpot } from '../src/spot.js'; import { vorbereiten } from '../src/nazare.js'; import { Schlepp, ZUG } from '../src/schlepp.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot } from '../src/autopilot.js'; import { TOW } from '../src/boards.js'; import { Rig } from '../src/rig.js'; import { Koerper, andersherum, eingabe, GRIFF } from '../src/pose.js'; import { Jetski, LEINE } from '../src/jetski.js'; import { skelett } from './skelett.mjs';
let bad = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}${info === '' ? '' : `  (${info})`}`); if (!ok) bad++; }, V = (x, y, z) => new THREE.Vector3(x, y, z), cm = (x) => (x * 100).toFixed(1);
const daten = vorbereiten(JSON.parse(readFileSync(new URL('../public/nazare.json', import.meta.url)))), DT = 1 / 60;
const zurAchse = (p, m, a) => p.clone().sub(m).addScaledVector(a, -p.clone().sub(m).dot(a)).length();      // Abstand eines Punkts zur Mittellinie des Griffs
ZUG.rechte = 0; const FAELLE = daten.swells.flatMap((S) => [[S, 0, 1], [S, 45, 1], [S, 45, -1], [S.rechte, 0, 1], [S.rechte, 45, -1]]);
for (const [swell, kmh, vorn] of FAELLE) { if (process.argv[2] && swell.wand !== +process.argv[2]) continue;      // node tests/seil.mjs [12|15|20]
  const w = baueSpot(swell); w.wind.setze({ kmh }); const s = new Surfer(w, TOW), L = new Schlepp(w, s), kamera = new THREE.PerspectiveCamera(65, 1.6, 0.08, 4000), rig = new Rig(kamera, new THREE.Group()), ski = new Jetski({}), { wurzel, auge } = skelett(), k = new Koerper(wurzel, auge), p = new Autopilot({ air: false, cutback: false }); k.setBrett(TOW); w.reset({}); L.start();
  const z = { bilder: 0, flaeche: 0, mitte: 0, finger: [9, 0], ellbogen: [180, 0], schief: 0, ecke: 0, sprung: 0, auf: 0, weg: [], ski: 99, fuss: 0, wo2: '', schritt: 0, heil: true, holen: 0, je: [0, 0], jeN: [0, 0], zwei: 0 }; let alt = null, los = null, cmd = null, zeit = 0, runde = 0;
  for (let i = 0; i < 60 * 70 && runde < 2; i++) {
    const vor = L.modus, geholt = L.geholt; if (L.modus === 'ride') cmd = p.read(s, DT); for (let j = 0; j < 4; j++) L.step(DT / 4, null, () => L.vorschlag() ?? cmd ?? { steer: 0, back: false, crouch: false }); if (vor === 'szene' && L.modus === 'ziehen') runde++; if (vor === 'ride' && s.time > 3 && L.modus === 'ride') L.fertig('Probe', true); zeit += DT;
    rig.maus = L.modus === 'ziehen' && L.t > 3 && L.t < 6 ? { an: true, x: 1.4 * Math.sin(L.t * 2.1), y: -0.6 + 0.5 * Math.sin(L.t * 3.3) } : null; const oz = Math.round(s.z / 64) * 64; rig.griff = null; rig.amSeil = L.modus === 'ziehen' ? L.blick : null; rig.update(DT, s, cmd ?? { steer: 0, back: false, crouch: false }, oz, w.time, null, L.muster);
    const zug = ski.update(DT, L.ski, rig, oz, zeit); ski.skiV = L.ski.v; if (L.amSeil) rig.griff = zug; { const e = eingabe(rig, false, s, null, w.time); k.update(DT, vorn < 0 ? andersherum(e) : e); } wurzel.updateMatrixWorld(true);
    const m = rig.board.matrix.clone().scale(V(vorn, 1, 1)), f = k.faeuste().map((q) => ({ p: q.p.applyMatrix4(m), achse: q.achse.transformDirection(m), flaeche: q.flaeche.applyMatrix4(m) })); ski.leineAn(DT, { rig, zug, haelt: !!rig.griff, faeuste: f, v: s.v, oz, t: zeit, kamera, hoehe: 900 }); z.bilder++; z.heil &&= [...ski.sp].every(Number.isFinite);
    const g = ski.griff, a = V(0, 1, 0).applyQuaternion(g.quaternion), knochen = (n) => V(0, 0, 0).setFromMatrixPosition(k.b[n].o.matrixWorld).applyMatrix4(m);
    if (rig.griff) {
      const schnitt = !alt || vor !== L.modus || geholt !== L.geholt; if (L.geholt && L.modus === 'szene') z.holen++; los = null;
      for (const [q, n] of [[0, 'l'], [1, 'r']]) {
        // Handfläche aus den Knochen, die Three.js zeichnet, gegen den Griff, den Three.js zeichnet
        const d = V(0, 0, 0).copy(k.faust[q].flaeche).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(k.b['hand_' + n].o.matrixWorld).multiply(k.b['hand_' + n].q0.clone().invert())).add(V(0, 0, 0).setFromMatrixPosition(k.b['hand_' + n].o.matrixWorld)).applyMatrix4(m);
        z.flaeche = Math.max(z.flaeche, Math.abs(zurAchse(d, g.position, a) - GRIFF.dick)); z.schief = Math.max(z.schief, Math.acos(Math.min(1, Math.abs(f[q].achse.dot(a)))) * 57.3); const seit = f[q].p.clone().sub(g.position).dot(a); z.zwei = Math.max(z.zwei, Math.abs(Math.abs(seit) - GRIFF.weite));
        for (const x of ['index', 'middle', 'ring', 'pinky']) for (const y of [2, 3]) { const e = zurAchse(knochen(`${x}_0${y}_${n}`), g.position, a); z.finger = [Math.min(z.finger[0], e), Math.max(z.finger[1], e)]; }
        const sch = knochen('upperarm_' + n), el = knochen('lowerarm_' + n), hd = knochen('hand_' + n), w1 = sch.sub(el).angleTo(hd.sub(el)) * 57.3; z.je[q] += w1; z.jeN[q]++; z.ellbogen = [Math.min(z.ellbogen[0], w1), Math.max(z.ellbogen[1], w1)];
      }
      const e = [0, 1].map((q) => { const o = (26 + 1 + q * 2) * 6 * 3, p = V(0, 0, 0); for (let c = 0; c < 6; c++) p.add(V(ski.sp[o + c * 3], ski.sp[o + c * 3 + 1], ski.sp[o + c * 3 + 2])); return p.multiplyScalar(1 / 6); }); z.ecke = Math.max(z.ecke, Math.abs(e[0].distanceTo(e[1]) - GRIFF.lang + 0.026), ...e.map((x) => zurAchse(x, g.position, a)));
      const imBrett = g.position.clone().sub(rig.kopf); if (!schnitt && imBrett.distanceTo(alt) > z.sprung) { z.sprung = imBrett.distanceTo(alt); z.wo = `${L.modus} ${L.t.toFixed(2)} s`; } alt = imBrett;
    } else if (L.modus === 'ride' && s.time < 0.6) {
      los ??= { t: 0, p: null }; los.t += DT; const abst = g.position.clone().sub(f[0].p.clone().add(f[1].p).multiplyScalar(0.5)).length(); z.weg.push([los.t, abst]); z.ski = Math.min(z.ski, g.position.distanceTo(ski.oese));
      const roh = (n) => V(0, 0, 0).setFromMatrixPosition(k.b[n].o.matrixWorld), jetzt = Object.fromEntries(['hand_l', 'hand_r', 'foot_l', 'foot_r', 'pelvis', 'calf_l', 'calf_r'].map((n) => [n, roh(n)])); for (const [q, n] of [[0, 'foot_l'], [1, 'foot_r']]) { const w = jetzt[n].distanceTo(k.jetzt.bein[q].p); if (w > z.fuss) { z.fuss = w; z.wo2 = `${n} nach ${los.t.toFixed(2)} s`; } }
      // Setzt das Brett nach einem Hüpfer auf, stellt es sich in einem Bild auf die Fläche. Das gehört zur Fahrt und zählt hier nicht
      const hoch = new THREE.Vector3().setFromMatrixColumn(rig.board.matrix, 1), setzt = los.hoch && los.hoch.angleTo(hoch) > 0.15; los.hoch = hoch;
      if (los.p && !setzt) for (const n in jetzt) { const w = jetzt[n].distanceTo(los.p[n]); if (w > z.schritt) { z.schritt = w; z.wo3 = `${n} nach ${los.t.toFixed(2)} s`; } } los.p = jetzt; if (los.t > 0.11 && los.t < 0.14) z.auf = Math.max(z.auf, k.zu); alt = null;
    } else alt = null;
  }
  const n = `${swell.wand} m ${w.seite < 0 ? 'rechts' : 'links'}, ${vorn * w.seite > 0 ? 'Goofy' : 'Regular'}, Wind ${kmh}`, bei = (t) => z.weg.find((x) => x[0] >= t)?.[1] ?? 0;
  check(`${n}: Der Griff sitzt in beiden Fäusten`, z.flaeche < 0.02 && z.schief < 4 && z.zwei < 0.01 && z.bilder > 600, `Handfläche höchstens ${cm(z.flaeche)} cm, schief ${z.schief.toFixed(1)}°, ${z.bilder} Bilder, davon ${z.holen} beim Abholen`);
  check(`${n}: Finger geschlossen, Arme leicht gebeugt`, z.finger[0] > GRIFF.dick + 0.006 && z.finger[1] < 0.05 && z.ellbogen[0] > 95 && z.ellbogen[1] < 172, `Fingerglieder ${cm(z.finger[0])} bis ${cm(z.finger[1])} cm um die Mitte, Ellbogen ${z.ellbogen.map((x) => x.toFixed(0)).join(' bis ')}°, im Mittel links ${(z.je[0] / z.jeN[0]).toFixed(0)}°, rechts ${(z.je[1] / z.jeN[1]).toFixed(0)}°`);
  check(`${n}: Das Dreieck hängt an beiden Enden, nichts springt`, z.ecke < 0.005 && z.sprung < 0.025 && z.heil, `${cm(z.ecke)} cm, größter Schritt vor dem Auge ${cm(z.sprung)} cm: ${z.wo}`);
  check(`${n}: Loslassen: Hände auf, Griff fliegt nach vorn weg`, z.auf < 0.01 && bei(0.03) < 0.05 && bei(0.3) > 1, `nach 0,03 s ${cm(bei(0.03))} cm, nach 0,3 s ${bei(0.3).toFixed(1)} m, dem Schlitten bis auf ${z.ski.toFixed(1)} m nah`);
  check(`${n}: Danach stehen die Füße weiter auf dem Brett, nichts springt`, z.fuss < 0.03 && z.schritt < 0.18, `${cm(z.fuss)} cm daneben: ${z.wo2}, größter Schritt ${cm(z.schritt)} cm: ${z.wo3}`);
}
void LEINE; console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
