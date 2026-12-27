// Links und rechts: Fährt die Rechte mit gespiegelten Tasten genau wie die Linke, und liegt alles, was in echt nicht gespiegelt ist, auf beiden Seiten am selben Ort?
//   node tests/seite.mjs
import { readFileSync } from 'node:fs'; import * as THREE from 'three';
const auf = {}; globalThis.addEventListener = (n, f) => { auf[n] = f; };      // input.js hört auf die Tasten des Browsers
const { Input, fuerSeite } = await import('../src/input.js'), { Wave } = await import('../src/wave.js'), { buildProfile } = await import('../src/profile.js'), { Surfer } = await import('../src/surfer.js'), { Ablauf } = await import('../src/ablauf.js'), { Autopilot, PaddelPilot } = await import('../src/autopilot.js'), { STUFEN } = await import('../src/stufen.js');
const { Aufnahme, Abspieler, TAKT } = await import('../src/aufnahme.js'), { packen, auspacken } = await import('../src/paket.js'), { landLage, stelleKarte } = await import('../src/spiegel.js'), { lage, vonKarte, aufKarte, vorbereiten } = await import('../src/nazare.js'), { Rig } = await import('../src/rig.js'), { baueSpot } = await import('../src/spot.js'), { BOARDS } = await import('../src/boards.js'), { Koerper, andersherum, eingabe } = await import('../src/pose.js'), { Spray, Trail } = await import('../src/spray.js'), { Eintauchen } = await import('../src/eintauchen.js'), { skelett } = await import('./skelett.mjs');
let bad = 0; const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
const DT = 1 / 240, P = buildProfile({}), TASTEN = ['KeyA', 'KeyD', 'KeyS', 'KeyW', 'Space', 'ControlLeft'], ev = (code) => ({ code, target: {}, preventDefault() {} });
// Drückt genau diese Tasten. Links und rechts vertauscht es die Finger, den Rest macht das Spiel
const druecke = (inp, soll) => { for (const c of TASTEN) { const an = soll.includes(c); if (an && !inp.keys.has(c)) inp.unten(ev(c)); if (!an && inp.keys.has(c)) inp.oben(ev(c)); } };
const eingang = (seite) => { const i = new Input(); i.unten = auf.keydown; i.oben = auf.keyup; i.seite = seite; return i; }, um = (l) => l.map((c) => ({ KeyA: 'KeyD', KeyD: 'KeyA' })[c] ?? c);

// --- Fahren und Paddeln: Ein Autopilot drückt auf der Linken Tasten, auf der Rechten drücken wir A statt D und D statt A ---
{
  let ab = 0, bilder = 0, wasser = 0, dreh = 0; const gruende = new Set();
  for (const [stufe, seed] of [['leicht', 3], ['mittel', 8], ['schwer', 5]]) {
    const seiten = [1, -1].map((seite) => { const w = new Wave(P), s = new Surfer(w), l = new Ablauf(w, s), S = STUFEN[stufe]; w.seite = seite; s.setStufe(S); w.reset({ seed, laenge: 170, tempo: S.tempo, closeout: S.closeout }); l.start({ seed }); return { w, s, l, inp: eingang(seite) }; }), [L, R] = seiten, pilot = new Autopilot(), pw = new PaddelPilot({ weg: 'innen' }); let alt = L.l.modus;
    for (let i = 0; i < 240 * 90; i++) {
      if (L.l.modus !== alt) { alt = L.l.modus; pilot.reset(); pw.reset(); if (L.l.meldung) gruende.add(L.l.meldung.grund); }
      const p = L.l.modus === 'paddeln' && pw.read(L.l.paddler, DT), c = !p && pilot.read(L.s, DT), soll = p ? [p.a && 'KeyA', p.d && 'KeyD', p.sitz && 'KeyS', p.tauch && 'ControlLeft', p.auf && 'Space'].filter(Boolean) : [c.steer < -0.33 && 'KeyA', c.steer > 0.33 && 'KeyD', c.back && 'KeyS', c.crouch && 'ControlLeft'].filter(Boolean);
      druecke(L.inp, soll); druecke(R.inp, um(soll)); for (const { l, inp } of seiten) l.step(DT, () => inp.paddeln(), () => inp.read());
      const a = L.l.wer, b = R.l.wer; for (let k = 0; k < 3; k++) ab = Math.max(ab, Math.abs(a.p[k] - b.p[k]), Math.abs(a.v[k] - b.v[k])); if (L.l.modus !== R.l.modus) ab = Infinity; bilder++; if (p && a === L.l.paddler) { wasser++; dreh = Math.max(dreh, Math.abs(a.psi - b.psi)); }
    }
  }
  check('Die Rechte fährt mit A und D vertauscht genau wie die Linke', ab < 1e-9 && dreh < 1e-9 && wasser > 5000 && bilder - wasser > 5000, `höchstens ${ab.toExponential(0)} m daneben, ${(bilder / 240).toFixed(0)} s, davon ${(wasser / 240).toFixed(0)} s im Wasser. ${[...gruende].join(', ')}`);
  // A lenkt immer nach links: Auf der Linken geht es damit die Wand hoch, auf der Rechten hinunter
  const hoch = (seite, taste) => { const w = new Wave(P), s = new Surfer(w), l = new Ablauf(w, s), i = eingang(seite); w.seite = seite; w.reset({ seed: 4, laenge: 170 }); l.stehend({ seed: 4 }); druecke(i, [taste]); const h = s.h[0]; for (let k = 0; k < 120; k++) l.step(DT, null, () => i.read()); return Math.sign(Math.round((h - s.h[0]) * 50)); };      // 1 = zur Wand gedreht
  const h = [hoch(1, 'KeyA'), hoch(1, 'KeyD'), hoch(-1, 'KeyA'), hoch(-1, 'KeyD')]; check('A dreht nach links, D nach rechts, auf jeder Seite', h.join() === '1,-1,-1,1', `zur Wand: Linke A ${h[0]}, D ${h[1]}, Rechte A ${h[2]}, D ${h[3]}`);
}

// --- Was in echt feststeht ---
{
  // Wind und Windsee über Grund: die Rechte bei z sieht dasselbe wie die Linke bei -z, auch mitten im Umschalten
  const w = (seite) => { const x = new Wave(P); x.wind.setze({ kmh: 35, grad: 70 }); x.seite = seite; return x; }, L = w(1), R = w(-1); let ab = 0, hoch = 0;
  for (let t = 0; t < 40; t += 0.25) { if (Math.abs(t - 20) < 0.01) for (const x of [L, R]) x.seite *= -1; for (const x of [L, R]) x.wind.step(0.25, t); for (let i = 0; i < 20; i++) { const x = i * 7.3 - 60, z = i * 11.9 - 90, a = L.wind.hoehe(x, L.seite * z), b = R.wind.hoehe(x, R.seite * z); ab = Math.max(ab, Math.abs(a - b)); hoch = Math.max(hoch, Math.abs(a)); } }
  check('Wind und Windsee bleiben über Grund, wo sie sind, auch beim Umschalten', ab < 1e-9 && hoch > 0.1, `höchstens ${ab.toExponential(0)} m daneben bei ${hoch.toFixed(2)} m Höhe`);
  // Küste aus der Karte: derselbe Punkt an Land steht in der Welt am selben Fleck, wenn der Fahrer am selben Ort ist
  const spot = JSON.parse(readFileSync(new URL('../public/nazare.json', import.meta.url))), N = vorbereiten(spot); let weit = 0, um2 = 0;
  for (const S of N.swells.flatMap((x) => [x, x.rechte])) { const x = baueSpot(S); x.reset({}); const l = lage(x, -40), ecke = [820, 310], p = vonKarte(l, ecke, 12), z = aufKarte(l, p[0], p[2]); weit = Math.max(weit, Math.hypot(z[0] - ecke[0], z[1] - ecke[1])); const g = new THREE.Group(); stelleKarte(g, l, l.x, 0, l.z); g.updateMatrixWorld(true); const q = new THREE.Vector3(ecke[0], 12, -ecke[1]).applyMatrix4(g.matrixWorld); weit = Math.max(weit, Math.hypot(q.x - p[0], q.z - p[2])); um2 += g.matrixWorld.determinant() < 0 ? 1 : 0; }
  check('Nazaré: Karte und Modell der Küste passen auf Linken und Rechten zusammen', weit < 1e-6 && um2 === N.swells.length, `höchstens ${weit.toExponential(0)} m daneben, ${um2} von ${2 * N.swells.length} zurückgespiegelt`);
  const W = { swell: {}, seite: 1, lauf: () => 20, ort: (z) => [z * 0.3, z * 0.9] }, a = landLage(W, -50), b = landLage({ ...W, seite: -1 }, 50); check('Saint-Leu und die anderen: derselbe Ort auf der Karte', ['e', 'n', 'w'].every((k) => Math.abs(a[k] - b[k]) < 1e-9) && a.seite === 1 && b.seite === -1, `${a.e.toFixed(1)} m Ost, ${a.n.toFixed(1)} m Nord`);
}

// --- Texte ---
{
  const k = (x) => `<kbd>${x}</kbd>`, t = (s, alles) => fuerSeite(s, -1, alles); const faelle = [[`Hoch mit ${k('A')}, runter mit ${k('D')}`, `Hoch mit ${k('D')}, runter mit ${k('A')}`], [`${k('A')} ${k('D')} im Wechsel`, `${k('A')} ${k('D')} im Wechsel`], [`Mit ${k('A')} oder ${k('D')}`, `Mit ${k('A')} oder ${k('D')}`], [`${k('D')} + ${k('S')}, dann ${k('S')} + ${k('A')}`, `${k('A')} + ${k('S')}, dann ${k('S')} + ${k('D')}`], [`Raus mit ${k('D')}, an die Lippe mit ${k('A')}, durchtauchen mit ${k('Strg')} allein`, `Raus mit ${k('A')}, an die Lippe mit ${k('D')}, durchtauchen mit ${k('Strg')} allein`]];
  const falsch = faelle.filter(([a, b]) => t(a) !== b || fuerSeite(a, 1) !== a); check('Hinweise nennen auf der Rechten die richtige Taste', !falsch.length && t(faelle[1][0], true) === `${k('D')} ${k('A')} im Wechsel` && t('') === '', falsch.length ? t(falsch[0][0]) : `${faelle.length} Hinweise`);
}

// --- Wiederholung ---
{
  const neu = (seite) => { const w = new Wave(P), s = new Surfer(w), l = new Ablauf(w, s); w.seite = seite; w.reset({ seed: 11, laenge: 200 }); l.stehend({ seed: 11 }); return { w, s, l }; }, { w, s, l } = neu(-1), p = new Autopilot(), a = new Aufnahme(w, s); for (let i = 0; i < 240 * 20 && l.modus === 'ride'; i++) { const c = p.read(s, DT); l.step(DT, null, () => c); if (i % 4 === 3 && l.modus === 'ride') a.nimm(s, c); }
  const zwei = await auspacken(await packen(a, { spot: 'uebung', haltung: 'regular' })), N = neu(1), B = new Abspieler(N.w), spiele = (x) => { B.start(Object.assign(x, { wave: N.w, brett: a.brett })); for (let i = 0; i < 30; i++) B.step(TAKT); const o = N.w.seite; B.stop(); return o; };
  const roh = spiele(a), fern = spiele(zwei); delete zwei.welle.seite; const alt = spiele(zwei); check('Die Wiederholung zeigt die Seite, auf der gefahren wurde, danach geht es auf der eigenen weiter', roh === -1 && fern === -1 && alt === 1 && N.w.seite === 1 && zwei.lage.haltung === 'regular', `Aufnahme ${roh}, aus dem Netz ${fern}, von früher ${alt}, danach ${N.w.seite}, Haltung ${zwei.lage.haltung}`);
}

// --- Körper ---
{
  // Zweimal umgeklappt ist nichts passiert: Auge und Raum des Körpers sind gespiegelt, der linke Arm ist der rechte
  const w = new Wave(P), s = new Surfer(w), l = new Ablauf(w, s), rig = new Rig(new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), new THREE.Group()); w.reset({ seed: 2, laenge: 170 }); l.start({ seed: 2 }); for (let i = 0; i < 60; i++) { l.step(DT * 4, () => ({ a: i % 20 < 10, d: i % 20 >= 10, sitz: false, tauch: false, auf: false }), () => null); rig.paddeln(1 / 60, l.paddler, {}, 0, w.time, l.muster); }
  const e = eingabe(rig, true, s, l.paddler, 1), r = andersherum(eingabe(rig, true, s, l.paddler, 1)); check('Umgeklappt: Auge auf der anderen Seite, Arme getauscht', e.auge.x === -r.auge.x && e.auge.y === r.auge.y && e.armT[0] === r.armT[1] && e.halt[1] === r.halt[0] && e.psi === -r.psi && r.raum.determinant() < 0, `Arme ${e.armT.map((x) => x.toFixed(2)).join('/')} und ${r.armT.map((x) => x.toFixed(2)).join('/')}`);
}
// --- Mitten im Spiel die Seite wechseln ---
{
  // Dieselbe Bewegung im Wasser zweimal: einmal durchgehend auf der Linken, einmal wird nach einer halben Sekunde geklappt (Seite gewechselt, z ist sein Gegenteil). Im Bild darf man davon nichts sehen
  const seh = () => { const { wurzel, auge } = skelett(), rig = new Rig(new THREE.PerspectiveCamera(78, 1.6, 0.08, 4000), new THREE.Group()), wave = { seite: 1, wind: { basis: 1, kmh: 0 }, windsee: () => null, ml: 1, versatz: () => 0 }, spray = new Spray({ ml: 1, mz: 1 }); return { rig, k: new Koerper(wurzel, auge), wave, spray, nass: new Eintauchen(spray, Array.from({ length: 8 }, () => new THREE.Vector4())), trail: new Trail(wave, {}) }; };
  const bild = (o, t, dt) => {
    const S = o.wave.seite, z = -20 - 2.2 * t, X = S < 0 ? [1, 0] : [0, 1], dreh = 0.25 * Math.sin(t * 2), arm = [t % 1.1, (t + 0.5) % 1.1], h = [Math.cos(dreh) * 0.97, 0.05, Math.sin(dreh) * S], n = [0.04, 0.99, 0.05 * S], m = [3.1 + 5.2 * t, -7.4 * S], oz = Math.round(S * z / 64) * 64 || 0;
    const p = { board: BOARDS.shortboard, p: [-30 + t, 0.1, S * z], v: [1, 0, 0], h, f: { x: -30 + t, y: 0.1, s: -80, mx: [], n: [0, 1, 0] }, u: null, wave: o.wave, z: S * z, w: 2, tief: 0, sitz: 0, zustand: 'liegen', roll: 0.06 * Math.sin(t * 3) * S, psi: dreh * S, untenT: 0, armT: X.map((i) => arm[1 - i]), halt: [0, 0], nass: 0, auflage: () => ({ n, h, heb: 0.02 }) };
    o.rig.maus = { an: t > 0.2, x: 0.6, y: -0.3 }; o.rig.paddeln(dt, p, {}, oz, 4 + t, m); const e = eingabe(o.rig, true, null, p, t); o.k.update(dt, S < 0 ? andersherum(e) : e); const M = o.rig.leib.clone(); if (S < 0) M.scale(new THREE.Vector3(-1, 1, 1)); o.nass.update(dt, o.k, M, o.rig, m, oz);
    const c = o.rig.cam, d = new THREE.Vector3(); c.getWorldDirection(d); const hoch = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1), welt = (v, ab = 0) => [v.x, v.y, S * (v.z + ab)];
    return { Auge: welt(c.position, oz), Blick: welt(d), oben: welt(hoch), Marken: o.nass.platz.flatMap((q) => (q.w > 0 ? [q.x, S * (q.y + oz), q.z] : [0, 0, 0])), ...Object.fromEntries(['hand_l', 'hand_r', 'middle_03_l', 'foot_r', 'spine_03'].map((b) => [b, welt(o.k.b[b].p.clone().applyMatrix4(M), oz)])) }; };
  const A = seh(), B = seh(), DT6 = 1 / 60; A.k.setBrett(BOARDS.shortboard); B.k.setBrett(BOARDS.shortboard); A.rig.first = B.rig.first = true; let ab = 0, wo = '', schritt = 0, alt = null, n = 0;
  for (let i = 0; i < 90; i++) {
    if (i === 30) { B.wave.seite = B.rig.seite = B.rig.vorn = -1; for (const o of [B.rig, B.spray, B.trail, B.nass]) o.klappen(); }
    const a = bild(A, i / 60, DT6), b = bild(B, i / 60, DT6); for (const q in a) { const e = Math.hypot(...a[q].map((x, j) => x - b[q][j])); n++; if (!(e <= ab)) { ab = e; wo = `${q} in Bild ${i}`; } } if (alt && i === 30) schritt = Math.hypot(...b.Auge.map((x, j) => x - alt.Auge[j])); alt = b;
  }
  check('Wechsel mitten im Paddeln: Blick, Körper und Spuren der Hände bleiben, wo sie sind', ab < 1e-6 && n > 500, `höchstens ${ab.toExponential(0)} m daneben (${wo}), Auge im Bild des Wechsels ${(100 * schritt).toFixed(1)} cm weiter`);
  const s = new Spray({ ml: 1, mz: 1 }); s.add(1, 2, 3, 4, 5, 6, 0.1, 1, 1); const z0 = [...s.p].filter(Boolean), v0 = [...s.v].filter(Boolean); s.klappen(); check('Gischt klappt mit', [...s.p].filter(Boolean)[2] === -z0[2] && [...s.v].filter(Boolean)[2] === -v0[2] && [...s.p].filter(Boolean)[0] === z0[0], `z ${z0[2].toFixed(1)} und ${(-z0[2]).toFixed(1)}`);
}
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
