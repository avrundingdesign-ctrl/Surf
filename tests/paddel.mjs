// Paddeln, Tauchen, Aufstehen und der ganze Kreislauf auf der Übungswelle und an den echten Spots.
//   node tests/paddel.mjs              alles nacheinander
//   node tests/paddel.mjs grund|runde|wild|spot1|spot2|spot3   nur ein Teil, npm test rechnet sie gleichzeitig. Zusatz "alle" listet jeden Swell
//   node tests/paddel.mjs pipeline|hossegor [wild|spot1|spot2|spot3|weg]   dasselbe in Pipeline oder Hossegor, ohne Angabe Saint-Leu
import { readFileSync } from 'node:fs';
import { Wave, WAVE } from '../src/wave.js';
import { buildProfile, leseFormen } from '../src/profile.js';
import { Surfer } from '../src/surfer.js';
import { Ablauf } from '../src/ablauf.js';
import { Autopilot, PaddelPilot } from '../src/autopilot.js';
import { BOARDS } from '../src/boards.js';
import { STUFEN } from '../src/stufen.js';
import { SPOTS, baueSpot, verlege, waehlen } from '../src/spot.js';

const ARG = process.argv.slice(2), ORT = ARG.find((a) => a in SPOTS) ?? 'saint-leu', S = SPOTS[ORT], leu = ORT === 'saint-leu', teil = ARG.find((a) => a !== 'alle' && !(a in SPOTS)), an = (t) => (!teil || teil === t) && (leu || !['grund', 'runde'].includes(t)), liste = ARG.includes('alle');
const DT = 1 / 240, P = buildProfile(), NICHTS = { a: false, d: false, sitz: false, tauch: false, auf: false };
let bad = 0; const check = (name, ok, info) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}  (${info})`); if (!ok) bad++; };
const neu = (brett = 'shortboard', { seed = 1, wave = new Wave(P, { seed, laenge: 260 }), warte } = {}) => { const s = new Surfer(wave, BOARDS[brett]), A = new Ablauf(wave, s); A.start({ seed, warte }); return A; };
const laenge = (a) => Math.hypot(...a), zeig = (a, n = 1) => a.map((x) => x.toFixed(n)).join(' ');

const IDS = Object.keys(BOARDS), LONG = IDS.indexOf('longboard');
// --- Tempo: im Takt abwechselnd, mit einem Arm, zu hastig ---
function tempo(brett, takt, beide = true) {
  const A = neu(brett, { warte: 200 }), p = A.paddler; p.setzen(-100, -60); let i = 0, next = 0, v = 0;
  for (let t = 0; t < 14; t += DT) { if (t >= next) { next += takt; i++; } const an = next - t > takt / 2, o = { ...NICHTS }; if (an) o[beide && i % 2 ? 'd' : 'a'] = true; A.step(DT, () => o); if (t > 10) v = Math.max(v, laenge(p.vg)); }
  return { v, dreh: p.psi - Math.PI };
}
if (an('grund')) {
  { const nah = [1, 2, 3, 4, 5, 6].flatMap((seed) => { const A = neu('shortboard', { seed }); return A.lineup.nachbarn(A.paddler.x).map((n) => Math.abs(n.x - A.paddler.x)); }); check('Zu Beginn steht keine fremde Welle über einem', Math.min(...nah) > 44, `nächster Kamm ${Math.min(...nah).toFixed(0)} m weg`); }
const v = IDS.map((b) => tempo(b, 0.42).v), hastig = tempo('shortboard', 0.14).v, einarm = tempo('shortboard', 0.42, false);
check('Im Takt gepaddelt: so schnell wie in echt', v.every((x) => x > 1.5 && x < 2.6), zeig(v, 2) + ' m/s'); check('Das Longboard paddelt am schnellsten von den echten Brettern', IDS.every((b, i) => i === LONG || BOARDS[b].trial || v[LONG] > v[i]), zeig(v, 2));
check('Hektisches Paddeln bringt weniger', hastig < v[0] - 0.3, hastig.toFixed(2) + ' m/s'); check('Nur A dreht nach links', einarm.dreh < -1, (einarm.dreh * 57.3).toFixed(0) + ' Grad');

}

// --- Duckdive: Strg so viele Sekunden, bevor der Schaum da ist, und so lange gehalten ---
function tauchen(brett, vor, dauer) {
  const A = neu(brett, { warte: 8 }), p = A.paddler, L = A.lineup, z = -60; p.setzen(z, 22); let ab = 0, e0 = null, e1 = null, r = null;
  for (let t = 0; t < 60; t += DT) {
    const da = (p.x - 9.3) / WAVE.c; if (!ab && da < vor && p.x > 0 && p.x < 60) ab = t; if (e0 === null && p.x < 14 && p.x > 0) e0 = p.e;
    A.step(DT, () => ({ ...NICHTS, tauch: ab > 0 && t - ab < dauer })); if (p.event) r = p.event; if (e0 !== null && p.zustand === 'liegen' && (p.x < -5 || p.x > 20)) { e1 = p.e; break; }
  }
  return { gut: r?.type === 'duck' || r?.type === 'turtle', verlust: e1 - e0, text: r?.text ?? r?.type };
}
if (an('grund')) {
const gut = tauchen('shortboard', 0.6, 2.4), knapp = tauchen('shortboard', 0.4, 2.2), spaet = tauchen('shortboard', 0.1, 2.4), frueh = tauchen('shortboard', 2.4, 1.5), ohne = tauchen('shortboard', -9, 0), rolle = tauchen('longboard', 0.8, 2.6), mittel = tauchen('midlength', 0.6, 2.4);
check('Duckdive zur rechten Zeit', gut.gut && knapp.gut && gut.verlust < 3, `${gut.verlust.toFixed(1)} und ${knapp.verlust.toFixed(1)} m verloren`);
check('Zu spät, zu früh oder gar nicht: es reißt einen mit', [spaet, frueh, ohne].every((x) => !x.gut && x.verlust > 6), [spaet, frueh, ohne].map((x) => `${x.verlust.toFixed(1)} m ${x.text}`).join(', '));
check('Turtle Roll mit dem Longboard hält schlechter als ein Duckdive', rolle.gut && rolle.verlust > gut.verlust + 0.5 && rolle.verlust < ohne.verlust, rolle.verlust.toFixed(1) + ' m');
check('Mit dem Midlength geht der Duckdive noch', mittel.gut && mittel.verlust < rolle.verlust, mittel.verlust.toFixed(1) + ' m');

}

// --- Anpaddeln und Pop-up ---
function takeoff(brett, seed, { auf = 0.12, winkel = 0.45, steh = 6, e = 0 } = {}) {
  const A = neu(brett, { seed, warte: 12 }), p = A.paddler, pi = new PaddelPilot({ auf, winkel }), au = new Autopilot(); A.paddler.setzen(-3, A.eStart + e); let r = { ok: false, s: null, text: '' }, stand = 0;
  for (let t = 0; t < 24; t += DT) {
    A.step(DT, () => pi.read(p, DT), () => (A.popT || stand < 1.1 && winkel < 0.2 ? { steer: -0.8, back: false, crouch: false } : au.read(A.surfer, DT)));
    if (A.modus === 'ride') { if (!stand) r.s = A.surfer.f.s; stand += DT; if (stand > steh) return { ...r, ok: true }; } else if (stand) return { ...r, text: A.meldung.grund }; else if (p.event?.sturz) return { ...r, text: p.event.text };
  }
  return { ...r, text: 'keine Welle' };
}
if (an('grund')) {
const paare = [2, 3, 4, 5], rechtzeitig = Object.keys(BOARDS).map((b) => paare.map((s) => takeoff(b, s)));
check('Rechtzeitig aufgestanden klappt mit jedem Brett', rechtzeitig.every((r) => r.filter((x) => x.ok).length >= 3), rechtzeitig.map((r) => r.map((x) => (x.ok ? 'ja' : x.text)).join(' ')).join(' / '));
const wo = (i) => rechtzeitig[i].reduce((a, x) => a + (x.s ?? 0), 0) / paare.length; check('Das Longboard bekommt die Welle früher', wo(LONG) < wo(0) - 2, `${(-wo(LONG)).toFixed(0)} statt ${(-wo(0)).toFixed(0)} m vor dem Bruch`);
const zuspaet = paare.map((s) => takeoff('shortboard', s, { auf: 1.4 })), gerade = paare.map((s) => takeoff('shortboard', s, { auf: 1.4, winkel: 0 }));
check('Zu lange liegen geblieben: vorbei', zuspaet.every((x) => !x.ok), zuspaet.map((x) => x.text).join(', ')); check('Gerade hinunter und zu lange gewartet: Nosedive', gerade.filter((x) => x.text.startsWith('Nosedive')).length >= 3, gerade.map((x) => x.text.slice(0, 22)).join(', '));
{ const A = neu('shortboard', { warte: 12 }), p = A.paddler; p.setzen(-3, A.eStart, 0); let hoch = false; for (let t = 0; t < 10; t += DT) { A.step(DT, () => ({ ...NICHTS, auf: t > 9 }), () => ({ steer: 0 })); hoch ||= A.modus === 'ride'; } check('Aufstehen, bevor das Brett gleitet, geht nicht', !hoch && p.event?.text?.startsWith('Zu früh'), p.event?.text); }

}

// --- Rückweg vom Wellenende ---
function rueckweg(weg, tauchen, seed, wave) { const A = neu('shortboard', { seed, wave }), p = A.paddler, pi = new PaddelPilot({ weg, tauchen }); p.setzen(A.wave.ende + 3, -3); let t = 0; for (; t < 240 && p.z < -14; t += DT) A.step(DT, () => pi.read(p, DT), () => ({ steer: 0 })); return t; }
const mittel = (a) => a.reduce((x, y) => x + y, 0) / a.length;
if (an('runde')) {
const aussen = [1, 2, 3, 4, 5].map((s) => rueckweg('aussen', true, s)), innen = [1, 2, 3, 4, 5].map((s) => rueckweg('innen', true, s)), roh = [1, 2, 3, 4, 5].map((s) => rueckweg('innen', false, s));
check('Rückweg außen herum: 45 bis 90 s', aussen.every((t) => t > 45 && t < 92), zeig(aussen, 0) + ' s'); check('Abkürzung mit Duckdives: 45 bis 90 s und schneller', innen.every((t) => t > 45 && t < 90) && mittel(innen) < mittel(aussen) - 8, zeig(innen, 0) + ' s');
check('Abkürzung ohne Duckdives lohnt sich nicht', mittel(roh) > mittel(innen) + 12, zeig(roh, 0) + ' s');

}

// --- Ganzer Kreislauf mit Autopilot: zwei Wellen samt Rückweg, keine Sprünge, keine ungültigen Werte ---
function kreislauf(A, seed, weg, dauer = 420) {
  const pi = new PaddelPilot({ weg }), au = new Autopilot(); let alt = null, luft = false, satz = 0, sprung = 0, gueltig = true, modus = null, wo = '', vmax = 0, y = [9, -9], zurueck = 0;
  for (let t = 0; t < dauer; t += DT) {
    const vor = A.modus; A.step(DT, () => pi.read(A.paddler, DT), () => au.read(A.surfer, DT)); const s = A.wer; if (A.modus !== vor) { au.reset(); pi.reset(); if (A.modus === 'paddeln' && A.wellen >= 2) break; }
    const ort = [s.p[0] + A.muster[0], s.p[1], s.p[2] + A.muster[1]]; if (alt) { const d = laenge(ort.map((c, i) => c - alt[i])); if (luft && !s.air) satz = Math.max(satz, d); else if (d > sprung) { sprung = d; wo = `${A.modus} ${A.paddler.zustand} t${t.toFixed(1)} x${s.p[0].toFixed(1)} s${s.f.s.toFixed(1)}`; } } alt = ort; luft = s.air;      // satz: Aufsetzen nach einem Air
    if (![...s.p, ...s.v, ...s.h, s.f.s, ...A.muster].every(Number.isFinite)) { gueltig = false; break; } vmax = Math.max(vmax, laenge(s.v)); y = [Math.min(y[0], s.p[1]), Math.max(y[1], s.p[1])];
  }
  return { wellen: A.wellen, satz, sprung, gueltig, wo, vmax, y };
}
const max = (l) => l.reduce((a, b) => (b.sprung > a.sprung ? b : a));
if (an('runde')) {
const ueb = [1, 2, 3, 4].flatMap((s) => ['shortboard', 'longboard'].map((b) => kreislauf(neu(b, { seed: s }), s, s % 2 ? 'aussen' : 'innen')));
check('Übungswelle: zwei Wellen mit Rückweg dazwischen', ueb.every((r) => r.wellen >= 2), ueb.map((r) => r.wellen).join(' '));
check('Übungswelle: keine Sprünge, keine ungültigen Werte', ueb.every((r) => r.gueltig && r.sprung < 0.3 && r.satz < 0.4), `höchstens ${max(ueb).sprung.toFixed(2)} m, ${max(ueb).wo}, beim Aufsetzen ${Math.max(...ueb.map((r) => r.satz)).toFixed(2)} m`);
}

const daten = verlege(JSON.parse(readFileSync(new URL(`../public/${S.datei}.json`, import.meta.url))), S), fb = readFileSync(new URL(`../public/${S.datei}-formen.bin`, import.meta.url)), formen = leseFormen(fb.buffer.slice(fb.byteOffset, fb.byteOffset + fb.length));

// --- Wer wild auf den Tasten herumdrückt, hebt an Stellen ab, die der Autopilot nie erreicht: unter der Lippe, auf der Rückseite, oben im Schaum.
// Früher sprang das Brett von dort bis zu 8,6 m weit ins Wellental oder auf die Wand. Es muss dort aufkommen, wo es ist ---
function wild(w, stufe, seed) {
  let r = (seed * 7919 + 13) % 2147483647; const zufall = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 5; i++) zufall();
  const s = new Surfer(w, BOARDS.shortboard, stufe), au = new Autopilot({ cutback: zufall() < 0.5, tube: zufall() < 0.5 }); let i, n = 0, unfug = 0, taste, p = null, v = 0, sprung = 0, weg = 0, landungen = 0;
  const land = s.land.bind(s); s.land = (f) => { landungen++; weg = Math.max(weg, Math.hypot(s.p[0] - f.x, s.p[1] - f.y)); land(f); };
  while (s.time < 60 && s.status === 'ride' && s.z > w.ende - 17) {
    if (n++ % 4 === 0) { i = au.read(s, 1 / 60); unfug -= 1 / 60; if (unfug < -1.5 * zufall()) { unfug = 0.25 + 1.1 * zufall(); taste = { steer: [-1, -1, 0, 1][Math.floor(zufall() * 4)], crouch: zufall() < 0.5, back: zufall() < 0.25 }; } if (unfug > 0) i = taste; }
    w.step(DT); s.step(DT, i); const q = laenge(s.v); if (p) sprung = Math.max(sprung, laenge(s.p.map((c, k) => c - p[k])) - Math.max(q, v) * DT); p = [...s.p]; v = q;
  }
  return { sprung, weg, landungen, grund: s.reason, zeit: s.time };
}
if (an('wild')) {
  const fahrten = [];
  if (leu) for (const st of ['leicht', 'mittel', 'schwer']) for (let seed = 1; seed <= 200; seed++) fahrten.push(wild(new Wave(P, { seed, laenge: 260, tempo: STUFEN[st].tempo }), STUFEN[st], seed));
  const ueb = fahrten.splice(0), hoch = (l, k) => Math.max(...l.map((r) => r[k])), sage = (l) => `${l.length} Fahrten, ${l.reduce((a, r) => a + r.landungen, 0)}-mal aufgesetzt, höchstens ${hoch(l, 'weg').toFixed(2)} m daneben, größter Schritt ${hoch(l, 'sprung').toFixed(2)} m`, gut = (l) => l.every((r) => r.sprung < 0.4 && r.weg < 0.6);
  if (leu) { check('Übungswelle: auch bei wilden Fahrten kein Sprung ins Wellental', gut(ueb), sage(ueb)); check('Ihre Fahrten enden dadurch nicht früher', ueb.reduce((a, r) => a + r.zeit, 0) / ueb.length > 9, `im Mittel ${(ueb.reduce((a, r) => a + r.zeit, 0) / ueb.length).toFixed(1)} s, davon im Flug das Board verloren ${ueb.filter((r) => r.grund.startsWith('Im Flug')).length}`); }
  daten.swells.forEach((sw, k) => { const w = baueSpot(sw, { formen, passung: S.passung, rinne: S.rinne }); for (const st of ['leicht', 'mittel']) for (let j = 0; j < 4; j++) { w.reset(); fahrten.push(wild(w, STUFEN[st], k * 100 + j)); } });
  check(`${S.name.split(',')[0]}: auch bei wilden Fahrten kein Sprung ins Wellental`, gut(fahrten), sage(fahrten) + `, im Flug das Board verloren ${fahrten.filter((r) => r.grund.startsWith('Im Flug')).length}`);
}

for (const n of [1, 2, 3]) if (an('spot' + n)) {                        // die 54 Swells in drei Teilen
  const spots = daten.swells.map((sw, i) => [sw, i]).filter(([, i]) => i % 3 === n - 1).map(([sw, i]) => { const wave = baueSpot(sw, { formen, passung: S.passung, rinne: S.rinne }); return { name: `${sw.hoehe} m ${sw.periode} s ${sw.richtung}° ${sw.stand}`, ...kreislauf(neu('shortboard', { seed: i + 1, wave }), i + 1, (i / 3 | 0) % 2 ? 'aussen' : 'innen') }; });
  if (liste) for (const r of spots) console.log('      ', r.name.padEnd(24), r.wellen, 'Wellen, Sprung', r.sprung.toFixed(2), r.wo);
  check(`${S.name.split(',')[0]} ${n}/3: auf jedem Swell zwei Wellen mit Rückweg`, spots.every((r) => r.wellen >= 2), `${spots.filter((r) => r.wellen >= 2).length} von ${spots.length}${spots.filter((r) => r.wellen < 2).map((r) => ', nicht ' + r.name).join('')}`);
  check(`${S.name.split(',')[0]} ${n}/3: keine Sprünge, keine ungültigen Werte`, spots.every((r) => r.gueltig && r.sprung < 0.3 && r.satz < 0.4), `höchstens ${max(spots).sprung.toFixed(2)} m, ${max(spots).name} ${max(spots).wo}, beim Aufsetzen ${Math.max(...spots.map((r) => r.satz)).toFixed(2)} m`);
}
if (an('runde')) for (const richtung of [200, 235]) { const w = () => baueSpot(waehlen(daten, { richtung }), { formen }), a = [1, 2, 3].map((s) => rueckweg('aussen', true, s, w())), i = [1, 2, 3].map((s) => rueckweg('innen', true, s, w())); check(`Saint-Leu ${richtung}°: Rückweg 45 bis 90 s, innen schneller`, [...a, ...i].every((t) => t > 45 && t < 92) && mittel(i) < mittel(a), `außen ${zeig(a, 0)}, innen ${zeig(i, 0)} s`); }
// Erwischt einen die Welle im Set, die weiter draußen bricht, dauert ein Rückweg länger, darum das Mittel
if (!leu && !S.rinne && an('weg')) for (const richtung of new Set(daten.swells.map((s) => s.richtung))) { const w = () => baueSpot(waehlen(daten, { ...S.vorgabe, richtung }), { formen, passung: S.passung }), a = [1, 2, 3].map((s) => rueckweg('aussen', true, s, w())), i = [1, 2, 3].map((s) => rueckweg('innen', true, s, w())); check(`${S.name.split(',')[0]} ${richtung}°: Rückweg im Mittel 25 bis 90 s`, [a, i].every((l) => mittel(l) > 25 && mittel(l) < 90 && Math.max(...l) < 120), `${-w().ende} m, außen ${zeig(a, 0)}, innen ${zeig(i, 0)} s`); }
// Am Beachbreak gibt es keinen Kanal. Die Strömung in der Rinne hilft hinaus, und die Wellen sind kurz. Gemessen wird, bis man wieder an seinem Platz im Line-up liegt
if (S.rinne && an('weg')) {
  const w = (sw, rinne = true) => baueSpot(sw, { formen, passung: S.passung, rinne }), bis = (weg, seed, wave) => { const A = neu('shortboard', { seed, wave }), p = A.paddler, pi = new PaddelPilot({ weg }); p.setzen(wave.bankEnde - 14, 4); let t = 0; for (; t < 240 && !(Math.abs(p.z - A.platz.z) < 14 && Math.abs(p.e - A.platz.e) < 8); t += DT) A.step(DT, () => pi.read(p, DT), () => ({ steer: 0 })); return t; };
  const raus = (wave) => { const A = neu('shortboard', { wave, warte: 200 }), p = A.paddler; p.setzen(wave.bankEnde - 20, 0); for (let t = 0; t < 30; t += DT) A.step(DT, () => NICHTS); return -p.e; }, sw = waehlen(daten, S.vorgabe), mit = raus(w(sw)), ohne = raus(w(sw, false));
  check('Hossegor: Die Rinne zieht hinaus, ohne dass man paddelt', mit > ohne + 12 && mit < 45, `in 30 s ${mit.toFixed(0)} m, sonst ${ohne.toFixed(0)} m`);
  const alle = daten.swells.map((s) => ({ s, a: bis('aussen', 1, w(s)), i: bis('innen', 2, w(s)) })), v = alle.find((r) => r.s === sw);
  if (liste) for (const r of alle) console.log('      ', `${r.s.hoehe} m ${r.s.periode} s ${r.s.richtung}° ${r.s.stand}`.padEnd(24), `${r.s.laenge} m, außen ${r.a.toFixed(0)}, innen ${r.i.toFixed(0)} s`);
  const zeit = (k) => alle.map((r) => r[k]).sort((x, y) => x - y), sage = (k) => `am Startswell ${v[k].toFixed(0)} s, sonst ${zeit(k)[0].toFixed(0)} bis ${zeit(k).at(-1).toFixed(0)} s`; check('Hossegor: Durch die Rinne ist man in 30 bis 90 s zurück, auf jedem Swell', zeit('a')[0] > 30 && zeit('a').at(-1) < 90, sage('a'));
  check('Hossegor: Durch die Brandung geht es auch, dauert aber länger', mittel(zeit('i')) > mittel(zeit('a')) + 5 && zeit('i').at(-1) < 180, sage('i'));
}
process.exit(bad ? 1 : 0);
