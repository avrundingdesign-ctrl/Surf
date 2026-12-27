// node tests/welt.mjs     Die Wellenauswahl auf der Erde (welt.js), ohne Bild
// Geprüft wird: Karte und Spiel kennen dieselben Spots, Swellrichtung und Angaben passen zu den Daten, jede Marke liegt an einer Küste, der Weg der Swell-Linien kreuzt kein Land,
// Drehung und Flug laufen ohne Ruck, und welche Adresse wohin führt. Die Küste kommt aus tests/erde-land.bin (0,1 Grad, gebaut mit colab/erde.py)
import { existsSync, readFileSync } from 'node:fs'; import { inflateSync } from 'node:zlib';
import { ALLE, Dreher, FERN, FLUG, IDS, NEIGUNG, ORTE, UEBUNG, abstand, adresse, besteWelle, blick, ersteWahl, flug, grad, kamera, kurs, norm, ort, plus, punkt, runde, skalar, swell, weiter, zurKarte, zwischen } from '../src/welt.js';
import { SPOTS, verlege, waehlen } from '../src/spot.js'; import { Rekorde } from '../src/wertung.js';
let bad = 0; const check = (n, ok, info = '') => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${n}${info === '' ? '' : `  (${info})`}`); if (!ok) bad++; };
const wurzel = new URL('../', import.meta.url), lies = (f) => readFileSync(new URL(f, wurzel)), daten = (id) => JSON.parse(lies(`public/${SPOTS[id].datei}.json`)), km = 111.2;

// --- Tabelle ---
check('Jeder Spot des Spiels steht auf der Karte und umgekehrt', IDS.slice().sort().join() === Object.keys(SPOTS).sort().join() && ALLE.at(-1) === 'uebung' && ort('uebung') === UEBUNG, ALLE.join(' '));
for (const id of IDS) {
  const O = ORTE[id], S = SPOTS[id], D = daten(id), s = S.gross ? D.swells.find((x) => x.wand === S.vorgabe.wand) : waehlen(verlege(D, S), S.vorgabe), alle = [...new Set(D.swells.map((x) => x.richtung))];
  check(`${O.name}: Name und Swellrichtung wie im Spiel`, S.name.includes(O.name) && s.richtung === O.richtung && (O.ueber === undefined || alle.includes(O.ueber)), `${O.richtung} Grad, möglich ${alle.join(', ')}${O.ueber ? `, auf dem offenen Meer ${O.ueber}` : ''}`);
  const fehlt = O.dateien.filter((d) => !existsSync(new URL(`public/${id}${d}`, wurzel))); check(`${O.name}: Es gibt alles, was vorab geladen wird`, !fehlt.length, fehlt.join(' ') || O.dateien.length + ' Dateien');
}
// Was in den kurzen Sätzen steht, muss in den Daten stehen
const laenge = (id) => waehlen(verlege(daten(id), SPOTS[id]), SPOTS[id].vorgabe).laenge, seiten = (id) => new Set(daten(id).swells.map((s) => s.seite ?? 1));
check('Uluwatu: bis 320 m', /320/.test(ORTE.uluwatu.satz) && Math.max(...daten('uluwatu').swells.map((s) => s.laenge)) === 320); check('Saint-Leu: gut 300 m', laenge('saint-leu') > 300 && laenge('saint-leu') < 340, laenge('saint-leu')); check('Nazaré: Wände bis 20 m', Math.max(...daten('nazare').swells.map((s) => s.wand)) === 20);
check('Nias ist eine Rechte, Pipeline, Saint-Leu und Uluwatu sind Linke', [...seiten('nias')].join() === '-1' && ['pipeline', 'saint-leu', 'uluwatu'].every((i) => [...seiten(i)].join() === '1') && /^Rechte/.test(ORTE.nias.satz) && ['pipeline', 'saint-leu', 'uluwatu'].every((i) => /Linke/.test(ORTE[i].satz))); check('Hossegor bricht nach beiden Seiten', SPOTS.hossegor.bank.gipfel === true);

// --- Kugel ---
const wert = (a, b, e = 1e-6) => Math.abs(a - b) < e; let schief = 0; for (let b = -85; b <= 85; b += 17) for (let l = -179; l < 180; l += 23) { const [x, y] = grad(punkt(b, l)); if (!wert(x, b) || !wert(y, l)) schief++; } check('Hin und zurück: Grad, Punkt, Grad', !schief);
check('Himmelsrichtungen stimmen', wert(grad(weiter(punkt(0, 0), 90, 10))[1], 10) && wert(grad(weiter(punkt(0, 0), 0, 10))[0], 10) && wert(grad(weiter(punkt(20, 30), 180, 5))[0], 15) && wert(abstand(punkt(0, 0), punkt(0, 90)), 90)); check('Winkel laufen über die Datumsgrenze', runde(190) === -170 && runde(-190) === 170 && runde(720) === 0);

// --- Küste und Swell ---
const LB = 3600, LH = 1800, bits = inflateSync(lies('tests/erde-land.bin')), land = (b, l) => { const x = ((Math.floor((l + 180) * 10) % LB) + LB) % LB, y = Math.min(LH - 1, Math.max(0, Math.floor((90 - b) * 10))), i = y * LB + x; return (bits[i >> 3] >> (7 - (i & 7))) & 1; };
check('Die Landkarte stimmt', land(48, 10) && land(-25, 135) && land(40, -100) && !land(0, -30) && !land(-40, 80), `${bits.length} Bytes`);
for (const id of IDS) {
  const O = ORTE[id]; let nah = 999, meer = 999; for (let r = 0; r <= 60; r += 2.5) for (let w = 0; w < 360; w += 6) { const [b, l] = grad(weiter(punkt(O.breite, O.laenge), w, r / km)); if (land(b, l)) nah = Math.min(nah, r); else meer = Math.min(meer, r); } check(`${O.name}: liegt an einer Küste`, nah <= 12.5 && meer <= 12.5, `Land in ${nah} km, Meer in ${meer} km`);
  // Auf den letzten 15 km darf es Land sein, dort liegt der Spot. Sonst muss der ganze Großkreis frei sein
  const s = swell(id), treffer = []; for (let w = 15 / km; w <= O.weite; w += 0.05) { const [b, l] = grad(zwischen(s.nach, s.von, w / O.weite)); if (land(b, l)) treffer.push(`${b.toFixed(1)}/${l.toFixed(1)}`); }
  check(`${O.name}: Der Weg des Swells kreuzt kein Land`, !treffer.length && wert(abstand(s.von, s.nach), O.weite, 1e-3), treffer.slice(0, 4).join(' ') || `${Math.round(O.weite * km)} km, ab ${grad(s.von).map((x) => x.toFixed(0)).join('/')}`);
  const [vb, vl] = blick(id), v = punkt(vb, vl); check(`${O.name}: gewählt sind Spot und halber Swell im Bild`, abstand(v, s.nach) < 22 && abstand(v, zwischen(s.nach, s.von, 0.5)) < 22 && Math.abs(vb) <= NEIGUNG, `${abstand(v, s.nach).toFixed(0)} Grad neben der Mitte`);
}

// --- Drehung ---
{ const d = new Dreher(...blick('hossegor')), dt = 1 / 60; d.zu(blick('pipeline')); let vor = [d.b, d.l], weg = 0, ruck = 0, v0 = 0, t = 0; while (d.step(dt) && t < 10) { const v = Math.hypot(d.b - vor[0], d.l - vor[1]) / dt; weg += v * dt; ruck = Math.max(ruck, Math.abs(v - v0)); v0 = v; vor = [d.b, d.l]; t += dt; }
  const [b, l] = blick('pipeline'); check('Dreht auf dem kurzen Weg zum Ziel und steht dann', wert(d.b, b, 0.02) && wert(runde(d.l - l), 0, 0.02) && weg < 185 && t < 4 && !d.bewegt, `${weg.toFixed(0)} Grad in ${t.toFixed(1)} s`); check('ohne Ruck', ruck < 40, `größter Sprung ${ruck.toFixed(0)} Grad/s je Bild`);
  d.zu(blick('uluwatu')); for (let i = 0; i < 20; i++) d.step(dt); const a = d.vl; d.zu(blick('nazare')); d.step(dt); check('Ein neues Ziel mitten in der Bewegung reißt nicht', Math.abs(d.vl - a) < 60, `${a.toFixed(0)} auf ${d.vl.toFixed(0)} Grad/s`); for (let i = 0; i < 600; i++) d.step(dt);
  d.greif(); for (let i = 0; i < 12; i++) { d.zieh(0.1, 2, dt); d.step(dt); } d.los(); const l0 = d.l; d.step(dt); const lauf = d.l - l0; for (let i = 0; i < 600; i++) d.step(dt); check('Nach dem Loslassen läuft sie aus und bleibt stehen', lauf > 1 && d.l - l0 > 20 && d.l - l0 < 120 && !d.bewegt, `noch ${(d.l - l0).toFixed(0)} Grad`);
  d.greif(); d.zieh(500, 0, dt); check('Über den Pol kippt sie nicht', d.b === NEIGUNG); d.los(0.3); check('Wer vor dem Loslassen anhält, bekommt keinen Schwung', !d.step(dt)); d.treibt = true; for (let i = 0; i < 300; i++) d.step(dt); check('Von allein dreht sie sich langsam', d.vl < -1 && d.vl > -3, `${d.vl.toFixed(1)} Grad/s`); }

// --- Flug ---
for (const id of IDS) {
  const von = blick(id), p = punkt(ORTE[id].breite, ORTE[id].laenge); let vor = null, tief = 9, sprung = 0, dreh = 0, steigt = 0, schraeg = 0; const n = Math.round(FLUG * 60);
  for (let i = 0; i <= n; i++) { const k = flug(id, von, i / n), h = Math.hypot(...k.auge) - 1; tief = Math.min(tief, h); schraeg = Math.max(schraeg, Math.abs(skalar(k.vorn, k.oben)), Math.abs(skalar(k.vorn, k.rechts)), Math.abs(Math.hypot(...k.oben) - 1)); if (vor) { if (h > vor.h + 1e-6) steigt++; sprung = Math.max(sprung, Math.hypot(...plus(k.auge, vor.k.auge, -1)) / Math.max(0.05, vor.h)); dreh = Math.max(dreh, abstand(k.vorn, vor.k.vorn), abstand(k.oben, vor.k.oben)); } vor = { k, h }; }
  const E = flug(id, von, 1), A = flug(id, von, 0), K = kamera(punkt(...von), FERN), t = skalar(plus(p, E.auge, -1), E.vorn), neben = Math.hypot(skalar(plus(p, E.auge, -1), E.rechts), skalar(plus(p, E.auge, -1), E.oben)) / t;
  check(`${ORTE[id].name}: Der Flug beginnt am Bild der Karte und endet über dem Spot`, A.auge.every((x, i) => wert(x, K.auge[i], 1e-9)) && neben < 0.01 && tief > 0.01 && tief < 0.05 && A.dunst === 0 && E.dunst === 1, `${Math.round(tief * 6371)} km hoch`); check(`${ORTE[id].name}: gleichmäßig hinunter, ohne Sprung`, !steigt && sprung < 0.09 && dreh < 1.6 && schraeg < 1e-9, `je Bild höchstens ${(100 * sprung).toFixed(1)} % der Höhe und ${dreh.toFixed(2)} Grad`);
}

// --- Adressen und Speicher ---
const speicher = (o = {}) => ({ getItem: (k) => o[k] ?? null, setItem: (k, v) => { o[k] = v; } }), zu = { getItem: () => null, setItem() {} };
check('Karte: ohne Zusatz, mit lang, mit welt, aus Anzeigen', ['', '?', '?lang=en', '?welt=uluwatu', '?welt=uebung&lang=de', '?welt=nias&fenster=1', '?utm_source=x&utm_medium=y', '?fbclid=1'].every(zurKarte)); check('Direkt ins Spiel: mit spot und jedem anderen Zusatz', ['?spot=uluwatu', '?spot=uebung', '?spot=uebung&lang=de', '?lang=de&fenster=1', '?fahrt=12', '?skala=0.5', '?nur=hohl', '?auto', '?riesig'].every((q) => !zurKarte(q)));
check('Erster Besuch: Übungswelle, danach der letzte Spot', ersteWahl('', speicher()).id === 'uebung' && ersteWahl('?lang=de', speicher({ 'szurf.ort': 'nias' })).id === 'nias' && !ersteWahl('', speicher({ 'szurf.ort': 'nias' })).nah && ersteWahl('', speicher({ 'szurf.ort': 'quatsch' })).id === 'uebung' && ersteWahl('', zu).id === 'uebung');
check('?welt= geht vor und beginnt nah', ersteWahl('?welt=pipeline', speicher({ 'szurf.ort': 'nias' })).id === 'pipeline' && ersteWahl('?welt=pipeline', zu).nah && ersteWahl('?welt=uebung', zu).id === 'uebung' && !ersteWahl('?welt=uebung', zu).nah && ersteWahl('?welt=quatsch', speicher({ 'szurf.ort': 'nias' })).id === 'nias'); check('Die Adresse des Spots behält Sprache, Fenster und Auflösung, sonst nichts', adresse('nias', '?welt=nias&lang=en&fenster=1&utm_source=x') === '?spot=nias&lang=en&fenster=1' && adresse('nias', '?lang=de&skala=0.5', { welt: true, lang: 'en' }) === '?welt=nias&lang=en&skala=0.5' && adresse('uebung', '') === '?spot=uebung' && !zurKarte(adresse('uebung', '?lang=de')));
{ const o = {}, R = new Rekorde(speicher(o)); R.melde('nias', 'mittel', { welle: 7.4, zwei: 9, tube: 0 }); R.melde('nias', 'schwer', { welle: 5.1, zwei: 9, tube: 0 }); check('Beste Welle steht so da, wie wertung.js sie speichert', besteWelle('nias', speicher(o)) === 7.4 && besteWelle('nias', speicher({ ...o, 'szurf.stufe': 'schwer' })) === 5.1 && besteWelle('uluwatu', speicher(o)) === null && besteWelle('nias', zu) === null && besteWelle('nias', speicher({ 'szurf.rekorde': '{kaputt' })) === null); }
console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
