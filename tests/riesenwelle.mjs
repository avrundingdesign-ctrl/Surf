// Nazaré: Kommt man auf allen drei Wellen und Stufen hinein, durch und wieder ans Seil? Ohne Sprünge, und die Wiederholung zeigt dieselbe Fahrt?
//   node tests/riesenwelle.mjs [fahrt|kreislauf]      Die Daten der Küste prüft nazare.mjs
import { readFileSync } from 'node:fs'; import * as THREE from 'three';
import { baueSpot, waehlen, SPOTS } from '../src/spot.js'; import { vorbereiten, WAENDE } from '../src/nazare.js'; import { Schlepp, ZUG } from '../src/schlepp.js'; import { Surfer } from '../src/surfer.js'; import { Autopilot } from '../src/autopilot.js'; import { TOW } from '../src/boards.js'; import { STUFEN, STUFEN_IDS } from '../src/stufen.js';
import { Wertung, Rekorde, WERT } from '../src/wertung.js'; import { Aufnahme, Abspieler, TAKT } from '../src/aufnahme.js'; import { Regie } from '../src/kamera.js'; import { Rig } from '../src/rig.js'; import { Wave } from '../src/wave.js'; import { buildProfile, leseFormen } from '../src/profile.js';
let bad = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}${info === '' ? '' : `  (${info})`}`); if (!ok) bad++; };
const teil = process.argv[2], an = (t) => !teil || teil === t, lies = (n) => { const b = readFileSync(new URL('../public/' + n, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const DT = 1 / 240, daten = vorbereiten(JSON.parse(Buffer.from(lies('nazare.json')))), welle = (wand) => baueSpot(daten.swells.find((s) => s.wand === wand)), LINIE = { air: false, cutback: false, tube: false }, TUBE = { ...LINIE, tube: true };
const weg = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Fährt vom Seil bis zum Ende der Szene. bei: Moment zum Loslassen, je: wird nach jedem Schritt gerufen. sprung: so viel weiter als das eigene Tempo rückt der Surfer in einem Schritt, m
function fahrt(w, stufe, bei = -9.5, pilot = LINIE, { je, lauf, runden = 1 } = {}) {
  const s = lauf?.surfer ?? new Surfer(w, TOW, STUFEN[stufe]), L = lauf ?? new Schlepp(w, s), p = new Autopilot(pilot), o = { L, s, sprung: 0, kmh: 0, kmhSeil: [999, 0], seil: [99, 0], heil: true, seilT: 0, fahrtT: 0, sicht: [], wellen: 0 }; let alt = null, m = L.modus, cmd = null;
  for (let i = 0; i < 240 * 90 * runden; i++) {
    if (i % 4 === 0 && L.modus === 'ride') cmd = p.read(s, 1 / 60); L.step(DT, null, () => L.vorschlag(bei) ?? cmd ?? { steer: 0, back: false, crouch: false }); je?.(L, s, i, cmd);
    const v = Math.hypot(...s.v), geschnitten = L.sicht !== o.sicht.at(-1); if (geschnitten) o.sicht.push(L.sicht); if (alt && !geschnitten && L.modus === m && L.modus !== 'szene') o.sprung = Math.max(o.sprung, weg(s.p, alt) - v * DT * 1.05); alt = [...s.p];
    o.heil &&= s.p.every(Number.isFinite) && L.ski.p.every(Number.isFinite) && s.p[1] > -3 && s.p[1] < 26;
    if (L.modus === 'ziehen') { o.seilT = Math.max(o.seilT, L.t); if (L.t > 0.5) { const d = weg(s.p, L.ski.p); o.seil = [Math.min(o.seil[0], d), Math.max(o.seil[1], d)]; o.kmhSeil = [Math.min(o.kmhSeil[0], s.kmh), Math.max(o.kmhSeil[1], s.kmh)]; } } else if (L.modus === 'ride') { o.kmh = Math.max(o.kmh, s.kmh); o.fahrtT = s.time; o.los = L.los; o.moment = L.moment; o.event = s.event ?? o.event; o.tube = Math.max(s.tube, s.tubeBest); }
    if (m === 'ride' && L.modus === 'szene') { p.reset(); cmd = null; o.meldung = L.meldung; } if (m === 'szene' && L.modus === 'ziehen' && ++o.wellen === runden) break; m = L.modus;
  }
  return o;
}

if (an('fahrt')) {
  check('Drei Wände im Menü', daten.swells.map((s) => s.wand).join() === WAENDE.join() && SPOTS.nazare.gross === true && WAENDE.includes(SPOTS.nazare.vorgabe.wand));
  { const alte = [new Wave(buildProfile())]; for (const S of Object.values(SPOTS)) if (!S.gross) alte.push(baueSpot(waehlen(JSON.parse(Buffer.from(lies(S.datei + '.json'))), S.vorgabe), { formen: leseFormen(lies(S.datei + '-formen.bin')), passung: S.passung })); check('Die anderen Wellen haben weiter den Maßstab 1', alte.every((w) => w.ml === 1 && w.mz === 1 && !w.wind.grund), `${alte.length} Wellen`); }
  for (const wand of WAENDE) {
    const w = welle(wand); let hoch = 0; for (let z = 0; z > w.ende; z -= 4) { hoch = Math.max(hoch, w.crestY(w.sAt(z), w.mixAt(z))); } w.reset({}); let tief = 0; { const o = [0, 0]; for (let u = 0; u < w.P.uCrest; u++) tief = Math.min(tief, w.profile(u, -4 * w.mz, w.mixAt(-20), o)[1]); }
    check(`${wand} m: so hoch ist die Wand wirklich`, Math.abs(hoch - tief - wand) < 0.12 * wand, `Kamm ${hoch.toFixed(1)}, Tal ${tief.toFixed(1)} m`);
    for (const stufe of STUFEN_IDS) {
      const alle = [-11, -9.5, -8].map((bei) => fahrt(w, stufe, bei)).concat([-11, -9.5].map((bei) => fahrt(w, stufe, bei, TUBE))), gut = alle.filter((o) => /^Geschafft/.test(o.meldung?.grund)).length, soll = stufe === 'leicht' ? 3 : 1, f = (k) => Math.max(...alle.map(k));
      check(`${wand} m, ${stufe}: Der Autopilot kommt durch`, gut >= soll || (stufe === 'schwer' && Math.max(...alle.map((o) => o.fahrtT)) > 12), `${gut} von ${alle.length}, längste ${f((o) => o.fahrtT).toFixed(0)} s, Tube bis ${f((o) => o.tube).toFixed(1)} s`);
      check(`${wand} m, ${stufe}: ohne Sprünge, keine unmöglichen Werte`, alle.every((o) => o.heil) && f((o) => o.sprung) < 0.35, `höchstens ${f((o) => o.sprung).toFixed(2)} m je Schritt daneben`);
      check(`${wand} m, ${stufe}: Tempo wie in echt`, alle.every((o) => o.kmh > 70 && o.kmh < 125), `${Math.min(...alle.map((o) => o.kmh)).toFixed(0)} bis ${f((o) => o.kmh).toFixed(0)} km/h`);
    }
  }
}

if (an('kreislauf')) {
  for (const wand of WAENDE) {
    const w = welle(wand); w.reset({}); const o = fahrt(w, 'mittel'), frueh = [-24, -20].map((b) => fahrt(w, 'mittel', b)), nie = fahrt(w, 'mittel', 99);
    check(`${wand} m: Am Seil geht es ruhig vor die Welle`, o.seilT > 8 && o.seilT < 16 && o.kmhSeil[0] > 45 && o.kmhSeil[1] < 90 && o.seil[0] > 8 && o.seil[1] < 15, `${o.seilT.toFixed(1)} s, ${o.kmhSeil.map((x) => x.toFixed(0)).join(' bis ')} km/h, Seil ${o.seil.map((x) => x.toFixed(1)).join(' bis ')} m`);
    check(`${wand} m: Wer zu früh loslässt, kommt nicht hinein`, frueh.every((f) => f.moment === 'frueh' && /^Zu früh/.test(f.meldung.grund)), frueh.map((f) => `${f.fahrtT.toFixed(1)} s`).join(', '));
    check(`${wand} m: Wer nie loslässt, wird losgelassen`, nie.moment === 'spaet' && nie.los > ZUG.gut[1] && nie.los < ZUG.ab + 0.3, `bei ${nie.los.toFixed(1)}`);
    let ab = null; fahrt(w, 'leicht', -9.5, LINIE, { je: (L, s) => { if (s.event?.type === 'abfahrt') ab = s.event; } });
    check(`${wand} m: Die Abfahrt zählt`, ab && ab.hoch > 0.4 * wand && ab.hoch <= wand && ab.dur > 0.5 && ab.dur < 6 && ab.kmh > 70, ab && `${ab.hoch.toFixed(1)} m in ${ab.dur.toFixed(1)} s, ${ab.kmh.toFixed(0)} km/h`);
    // Drei Wellen nacheinander: Szene mit allen Einstellungen, danach steht alles wieder auf Anfang
    const start = new Schlepp(w, new Surfer(w, TOW, STUFEN.leicht)), p0 = [...start.surfer.p], prog0 = w.prog; const r = fahrt(w, 'leicht', -9.5, LINIE, { lauf: start, runden: 3 });
    check(`${wand} m: Drei Wellen nacheinander, dazwischen Szene und Seil`, r.wellen === 3 && r.L.wellen === 3 && r.heil && r.sicht.filter((x) => x === 'holen').length === 3 && r.sicht.filter((x) => x === 'tele').length === 3, r.sicht.map((x) => x ?? 'Augen').join(' '));
    check(`${wand} m: Danach hängt man wieder an derselben Stelle`, weg(r.s.p, p0) < 1.5 && Math.abs(w.prog - prog0) < 0.5, `${weg(r.s.p, p0).toFixed(2)} m`);
  }
  // Der Sturz: erst unter Wasser, dann die Klippe, dann holt einen der Jetski
  { const w = welle(15); w.reset({}); const L = new Schlepp(w, new Surfer(w, TOW)); L.stehend(); for (let i = 0; i < 240; i++) L.step(DT, null, () => ({ steer: 0, back: false, crouch: false })); L.fertig('Probe', true); let nass = 0, t = 0, dunkel = 0; const S = []; while (L.modus === 'szene' && t < 20) { L.step(DT, null, () => ({ steer: 0, back: false, crouch: false })); t += DT; nass = Math.max(nass, L.gespuelt); dunkel = Math.max(dunkel, L.blende); if (S.at(-1) !== L.sicht) S.push(L.sicht); }
    check('Nach dem Sturz: unter Wasser, Klippe, Abholen, Schnitt', S.filter((x, i) => i < 3).join() === ',tele,holen' && nass > 0.8 && dunkel > 0.9 && t > 5 && t < 8, `${t.toFixed(1)} s`); check('Beim Schnitt ist das Bild am Seil noch dunkel', L.modus === 'ziehen' && L.blende > 0.9); }

  // Wertung und Rekord
  { const w = welle(20); w.reset({}); const W = new Wertung(), s = new Surfer(w, TOW, STUFEN.leicht), L = new Schlepp(w, s); fahrt(w, 'leicht', -9.5, TUBE, { lauf: L, je: (l) => { if (l.modus === 'ride') { if (!W.lauf) W.beginn(s); W.step(s); } else if (W.lauf) W.ende(s, l.meldung); } }); const n = W.wellen[0];
    check('Die Fahrt bekommt eine Note, die Abfahrt ist dabei', n && n.note >= 4 && n.note <= 10 && n.manoever.some((m) => m.art === 'abfahrt'), n && `${n.note}, ${n.manoever.map((m) => m.art).join(' ')}`);
    check('Mehr Höhe und spätes Loslassen zählen mehr', WERT.abfahrt({ wand: 20, tief: 1 }) > WERT.abfahrt({ wand: 12, tief: 1 }) + 1 && WERT.abfahrt({ wand: 20, tief: 1 }) > WERT.abfahrt({ wand: 20, tief: 0 }) + 1);
    { const sturz = (nach) => { const W = new Wertung(), s = { event: null, time: 0, w: 20, side: 0, hf: 0.1, dir: 1, climb: 0, nachT: 0 }; W.beginn(s); s.time = 2; s.event = { type: 'abfahrt', t: 2, hoch: 12, wand: 20, tief: 1 }; W.step(s); s.time = 2 + nach; return W.ende(s, { sturz: true }).manoever.length; };
      check('Wer gleich nach der Abfahrt stürzt, hat sie nicht geschafft', sturz(2) === 0 && sturz(3) === 1); }
    const lager = new Map(), R = new Rekorde({ getItem: (k) => lager.get(k) ?? null, setItem: (k, v) => lager.set(k, v) }); R.melde('nazare', 'leicht', { welle: n.note, zwei: 0, tube: n.tube }); check('Eigener Rekord, die anderen Spots bleiben leer', R.lies('nazare', 'leicht')?.welle === n.note && !R.lies('pipeline', 'leicht') && !R.lies('nazare', 'schwer')); }

  // Wiederholung: dieselbe Fahrt, und danach geht das Spiel genau gleich weiter
  { const runde = (film) => { const w = welle(15); w.reset({}); const s = new Surfer(w, TOW, STUFEN.leicht), L = new Schlepp(w, s), echt = [], spur = []; let auf = null, n = 0, Z = null; const b = { board: new THREE.Object3D(), cam: new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000) };
      const spiele = () => { const A = new Abspieler(w), o = []; A.start(auf); let x = A.step(0); for (let k = 0; k < auf.bilder.length; k++) { o.push([...A.geist.p]); x = A.step(TAKT); } void x; const eng = {}, R = new Regie(); for (const id of ['verfolger', 'wasser', 'drohne', 'nase']) { A.t = 0; R.neu(id); let tief = 9, ruck = 0, alt = null; for (let k = 0; k < auf.bilder.length; k++) { A.step(TAKT); if (!R.stelle(b.cam, A.geist, w, TAKT, 0, A.t)) continue; const c = b.cam.position.toArray(), rel = c.map((q, i) => q - A.geist.p[i]); tief = Math.min(tief, c[1]); if (alt) ruck = Math.max(ruck, weg(rel, alt)); alt = rel; } eng[id] = [tief, ruck]; } A.stop(); return { o, eng }; };
      fahrt(w, 'leicht', -9.5, LINIE, { lauf: L, runden: 2, je: (l, S, i, cmd) => { if (l.modus === 'ride' && l.wellen === 1) { auf ??= new Aufnahme(w, S); if (n++ % 4 === 0) { auf.nimm(S, cmd ?? {}); echt.push([...S.p]); } } else if (auf && !Z && film && l.modus === 'ziehen') Z = spiele(); else if (l.wellen === 2 && l.modus === 'ride') spur.push(...S.p, w.time); } }); return { auf, echt, spur, Z }; };
    const a = runde(true), b = runde(false), ab = Math.max(...a.echt.map((p, i) => weg(p, a.Z.o[i]))); check('Die Wiederholung zeigt dieselbe Fahrt', a.auf.dauer > 10 && ab < 1e-9, `${a.auf.dauer.toFixed(0)} s, Abweichung ${ab.toExponential(1)} m`);
    check('Danach geht das Spiel genau gleich weiter', a.spur.length > 4000 && a.spur.length === b.spur.length && a.spur.every((x, i) => x === b.spur[i]));
    for (const [id, [tief, ruck]] of Object.entries(a.Z.eng)) check(`Kamera ${id}: über Wasser und ohne Rucke`, tief > 0.4 && ruck < 1.2, `tiefste ${tief.toFixed(1)} m, größter Schritt ${ruck.toFixed(2)} m`); }
  // Der Rig bleibt am Seil und auf der Welle ruhig
  { const w = welle(20); w.reset({}); const cam = new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), rig = new Rig(cam, new THREE.Object3D()); let alt = null, blick = null, ruck = 0, dreh = 0; fahrt(w, 'leicht', -9.5, LINIE, { je: (L, s, i, cmd) => { if (i % 4 || L.modus === 'szene') return; rig.amSeil = L.modus === 'ziehen' ? L.blick : null; rig.update(1 / 60, s, cmd ?? { steer: 0 }, 0, w.time, null, L.muster); const p = cam.position.toArray().map((q, k) => q - s.p[k]), d = cam.getWorldDirection(new THREE.Vector3()); if (alt && L.t > 0.1) { ruck = Math.max(ruck, weg(p, alt)); dreh = Math.max(dreh, d.angleTo(blick) * 57.3); } alt = p; blick = d; } }); check('Der Blick springt nicht, auch nicht beim Loslassen', ruck < 0.25 && dreh < 5, `Kopf ${(ruck * 100).toFixed(0)} cm, Blick ${dreh.toFixed(1)}° je Bild`); }
}
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
