import * as THREE from 'three';
import { Wave, SEC_N } from './wave.js';
import { RIESIG, buildProfile, hoeher, readSim, tempoZu } from './profile.js';
import { Surfer, TUNE } from './surfer.js';
import { Autopilot, PaddelPilot } from './autopilot.js';
import { Ablauf } from './ablauf.js';
import { Rig } from './rig.js';
import { Input, beschrifte, fuerSeite, HOCKE_NAME } from './input.js';
import { SPRACHE, t, tausend, zahl } from './sprache.js';
import { atmen, hole } from './laden.js';
import { beiVollbild, imVollbild, kannVollbild, vollbildAn, vollbildAus } from './vollbild.js';
import { Online, holeFahrt } from './online.js';
import { auspacken, packen } from './paket.js';
import { Sound } from './audio.js';
import { rippleTexture, foamTexture } from './textures.js';
import { createSky, SUN } from './sky.js'; import { Spiegel } from './spiegel.js';
import { createWater, createNachbarn, auftauchen, WAVE_GLSL } from './water.js';
import { DUENUNG, createDuenung, kammhoehe } from './duenung.js';
import { createBoard } from './board.js';
import { BOARDS } from './boards.js'; import { BoardMenu, HaltungMenu, StufenMenu } from './boardmenu.js';
import { STUFEN, STUFEN_IDS } from './stufen.js';
import { Spray, Trail } from './spray.js';
import { ladeWeisswasser, createWhitewater } from './weisswasser.js';
import { createEinschlag, createFahne } from './lippe.js';
import { clamp, lerp, smooth, TYPES, WAVE } from './profile.js';
import { closeoutFuer as closeoutHier, ladeSpot, masse, sonneZurWelle, spotHoehe, spotMenue, wellentempo } from './spot.js';
import { createLand, stelleLand } from './land.js';
import { windUniforms, fuelleUniforms } from './wind.js';
import { WindMenu, windWunsch } from './windmenu.js'; import { RiesenMenu } from './riesenmenu.js';
import { ladeFigur } from './figur.js'; import { Blasen } from './blasen.js';
import { Eintauchen } from './eintauchen.js';
import { Schlepp } from './schlepp.js'; import { NazareSpiel } from './nazarespiel.js';
import { Linse } from './linse.js';
import { Riff, GRUND } from './riff.js';
import { Wertung, Rekorde, fahrt, liste, punkteVon, wort } from './wertung.js';
import { Lernen } from './lernen.js';
import { Aufnahme, Abspieler } from './aufnahme.js';
import { Regie, KAMERAS, NAH, REIHE } from './kamera.js';

const $ = (q) => document.querySelector(q), opt = new URLSearchParams(location.search);
for (const k of document.querySelectorAll('kbd')) if (k.textContent === 'Strg') k.textContent = HOCKE_NAME;
// Merkt sich Rekorde und Einstellungen. Sperrt der Browser den Speicher, geht es ohne
const lager = { getItem(k) { try { return localStorage.getItem(k); } catch { return null; } }, setItem(k, v) { try { localStorage.setItem(k, v); } catch { /* dann eben nicht */ } } };
const canvas = $('#c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: opt.get('msaa') !== '0', powerPreference: 'high-performance', stencil: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(78, 1, 0.08, 4000);
const aniso = Math.min(+(opt.get('aniso') || 2), renderer.capabilities.getMaxAnisotropy());

// Die beiden großen Dateien und das Logo für die Bretter gleich anfordern, sie laden neben allem anderen her
const pakete = { figur: opt.get('figur') === 'aus' ? null : hole('surfer.glb'), schaum: opt.get('schaum') === 'alt' ? null : hole('weisswasser.bin'), logo: hole('trin-logo.svg').catch(() => null) };
for (const p of Object.values(pakete)) p?.catch(() => {});      // geht etwas schief, meldet es sich unten beim Abholen
// ?fahrt=12 spielt eine Fahrt aus der Bestenliste ab (nur Admin). Spot, Swell, Wind und Stufe stehen in der Aufnahme
const gast = opt.has('fahrt') ? await holeFahrt(opt.get('fahrt')).then(async (r) => ({ ...r, auf: await auspacken(r.aufnahme) })) : null;
if (gast) opt.set('haltung', 'goofy'); if (gast) for (const [k, v] of Object.entries(gast.auf.lage)) opt.set(k, v);
// ?welle=colab nimmt die simulierte Wellenform, ohne Angabe gilt die von Hand geformte
const sim = opt.get('welle') === 'colab' ? await fetch('welle_colab.bin').then((r) => (r.ok && !r.headers.get('content-type')?.includes('html') ? r.arrayBuffer().then(readSim) : null)).catch(() => null) : null;
if (opt.has('welle') && !sim) console.warn('Keine simulierte Welle gefunden: erst node colab/einlesen.mjs szurf_test.szurf ausführen');
// ?spot=saint-leu und ?spot=pipeline fahren einen echten Spot, dort kommen die Sektionen aus dem gerechneten Swell
const spot = await ladeSpot(opt), HIER = spot ? opt.get('spot') : 'uebung', ORTE = { uebung: 'Übungswelle', hossegor: 'Hossegor', 'saint-leu': 'Saint-Leu', pipeline: 'Pipeline', nias: 'Nias', uluwatu: 'Uluwatu', nazare: 'Nazaré' };
$('#menu h1').textContent = t(ORTE[HIER]); $('#wo').innerHTML = spot ? spotMenue(spot, $('#menu .unten'), HIER, t(ORTE[HIER])) : t('Ein erfundenes Riff für den Anfang. Immer eine Linke.'); if (spot?.ort.sonne) SUN.fromArray(sonneZurWelle(spot.ort.sonne, spot.swell));
const wave = spot ? spot.wave : new Wave(buildProfile({ sim })), surfer = new Surfer(wave), pilot = new Autopilot(), pilotW = new PaddelPilot({ weg: opt.get('weg') ?? 'innen' }), input = new Input(), sound = new Sound();
const mitDuenung = opt.get('duenung') !== 'aus';      // Dünung bis zum Horizont, an allen Spots
const shared = {
  uT: { value: 0 }, uXt: { value: 0 }, uOz: { value: 0 }, uProg: { value: 0 }, uSteigt: { value: 1 }, uEnde: { value: -1e6 }, uSee: { value: 0 }, uNah: { value: 0 }, uUnter: { value: 0 }, uSun: { value: SUN }, uCoastZ: { value: 0 },
  tFoam: { value: foamTexture(aniso) }, tRip: { value: rippleTexture(aniso) },
  uBoard: { value: new THREE.Vector3() }, uBoardH: { value: new THREE.Vector3(0, 0, -1) }, uBrett: { value: new THREE.Vector2(1, 1) },      // Länge und Breite des Bretts, gemessen am Shortboard
  uMass: { value: new THREE.Vector4(wave.ml, wave.mz, wave.kanalBreit, spot?.gross ? 1 / 15000 : mitDuenung ? 1 / 2200 : 0.0013) }, uAnfang: { value: 1e6 },      // Maßstab sehr großer Wellen (Nazaré): Längen, Zeiten, Breite des Kanals, dazu die Dichte des Dunstes
  uSpray: { value: 0 }, uKippe: { value: 0 }, uWeiss: { value: 0 }, uHand: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, ...windUniforms(wave.wind),
};
shared.uTief = { value: new THREE.Vector4(0.016, 0.135, 0.150, 0.11) }; shared.uTrueb = { value: 0 };      // Farbe und Trübung des Wassers von innen, siehe riff.js
const spiegel = new Spiegel(renderer, camera, shared, SUN);
const land = spot?.land && createLand(spot.land, shared, { ...spot.ort, swell: spot.swell }); if (land) { await land.userData.bereit; scene.add(land); }      // vor dem Wasser: am Beachbreak braucht das die Wasserlinie
const water = createWater(wave.P, shared, 2, wave.gipfel, spot?.ort.wasser, mitDuenung), nachbarn = createNachbarn(wave.P, water, 5, wave.gipfel), board = createBoard(await pakete.logo), spray = new Spray(wave), trail = new Trail(wave, shared);
const sun = new THREE.DirectionalLight(0xffdfb8, 3.0); sun.position.copy(SUN).multiplyScalar(50); const hemi = new THREE.HemisphereLight(0xbfd8ee, 0x1c5a60, 1.5), LICHT = [[sun, 0xffdfb8, 3.0, 0xd2e6dc, 1.9], [hemi, 0xbfd8ee, 1.5, 0xb4dbe2, 1.6]].map(([l, a, x, b, y]) => ({ l, a: new THREE.Color(a), x, b: new THREE.Color(b), y }));      // Farbe und Stärke über und unter Wasser
const VOM_GRUND = new THREE.Color(0x93aea4);      // unter Wasser wirft der helle Boden Licht nach oben, sonst wäre das Brett bei der Turtle Roll schwarz
const gross = spot?.gross ? await NazareSpiel.lade(shared, scene, wave, Math.max(aniso, 4)) : null;      // sehr große Wellen: Jetski statt Paddeln, eigene Küste, Kamera auf der Klippe
const duenung = mitDuenung ? createDuenung(water, kammhoehe(spot?.swell ?? { hoehe: 1.6 }, !!spot?.gross), { gross: !!spot?.gross, strand: spot?.swell.strand ? Math.min(...spot.swell.strand) : null }) : null; if (duenung) scene.add(duenung);      // Linien links und rechts vom Riff bis zum Horizont, ?duenung=aus lässt sie weg
scene.add(createSky(shared, !!spot), water, nachbarn, board, spray.mesh, trail.mesh, sun, hemi);
const rig = new Rig(camera, board); rig.maus = input.maus;
// Der Körper des Surfers. ?figur=aus lässt ihn weg, ohne die Datei läuft das Spiel wie früher
const figur = await ladeFigur(shared, await pakete.figur); if (figur) {
  scene.add(figur, sun.target); figur.userData.kopf(false); figur.userData.arme = opt.get('arme');
  // Schatten nur für Figur und Brett: ein kleines Bild, das mitfährt
  if (opt.get('schatten') !== 'aus') { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); const c = sun.shadow.camera; c.left = c.bottom = -1.5; c.right = c.top = 1.5; c.near = 0.5; c.far = 9; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.006; sun.shadow.radius = 2.5; }
}
const blasen = new Blasen(shared, spray.mesh.material.uniforms.uPx); scene.add(blasen.mesh);      // Luftblasen beim Tauchen
const nass = new Eintauchen(spray, shared.uHand.value), linse = new Linse(renderer, SUN);
const wwDaten = await ladeWeisswasser(await pakete.schaum), schaum = wwDaten && createWhitewater(wwDaten, wave, shared, water.material.uniforms.tS);
if (schaum) { shared.uWeiss.value = 1; scene.add(schaum); spray.sim = schaum.userData.gischt; }
const einschlag = createEinschlag(water, WAVE_GLSL, spray.mesh.material.uniforms.uPx); scene.add(einschlag);      // Gischt dort, wo die Lippe aufs Wasser trifft
const fahne = gross ? null : createFahne(water, WAVE_GLSL, spray.mesh.material.uniforms.uPx); if (fahne) scene.add(fahne);      // und dort, wo der Wind sie von der Kante reißt
await atmen();
{ const m = water.material, [loch, fleck] = water.userData.stoffe; for (const k of [loch, m]) { water.material = k; fleck.visible = nachbarn.children[0].visible = k === loch; renderer.compile(scene, camera); } }      // alles vorab übersetzen, sonst hakt es beim ersten Paddeln

// Der Meeresboden fürs Tauchen (riff.js) lädt nach, das Spiel wartet nicht darauf. ?grund=aus lässt ihn weg
let riff = null;

// --- Wind und Riesenswell ---
// Wasser, Gischt und Physik lesen wave.wind direkt. Die Form der Welle steckt in der Tabelle, die wird neu gebaut, sobald der Regler zur Ruhe kommt
const wind = wave.wind, formWert = () => `${wind.ablandig.toFixed(2)} ${wind.auflandig.toFixed(2)}${riesig ? ' riesig' : ''}`; let riesig = false, formNun = '0.00 0.00', formT = 0, nachForm = () => {};
// Nazaré: Linke und Rechte haben je eine eigene Welle. Nach jedem Wechsel ziehen Tabelle, Sonne und Küste nach, am Seil ist das Bild dabei schwarz.
// wave.seite ist dann +1 oder -1, das Bild selbst klappt neueSeite um, beim nächsten Bild
let gemalt = wave.P; function zeigeForm(P, typen) { gemalt = P; shared.uMass.value.set(wave.ml, wave.mz, wave.kanalBreit, shared.uMass.value.w); water.userData.tabelle(P); schaum?.userData.formen(typen); }
function neueWelle() {
  if (!gross) return; const L = spot.swell; wave.nimm(wave.seite < 0 && L.rechte ? L.rechte : L); if (wave.P !== gemalt) zeigeForm(wave.P, wave.typen); spiegel.neueSonne(sonneZurWelle(spot.ort.sonne, wave.swell)); windmenu.lauf = wave.lauf(wave.ende / 2); windmenu.zeige();
}
function neueForm() {
  if (formWert() === formNun) return; formNun = formWert(); if (gross) { neueWelle(); return nachForm(); } const plus = riesig ? RIESIG : 0, typen = spot ? spot.typen(wind, plus) : TYPES.map((T) => wind.formen(plus ? hoeher(T) : T));
  WAVE.c = spot ? wellentempo(spot.swell, typen) : plus ? tempoZu(typen.reduce((a, T) => a + T.H, 0) / typen.length) : 8;      // zuerst das Tempo, die Tabelle rechnet damit
  const P = buildProfile({ sim: plus ? null : sim, typen, ...masse(spot?.swell, plus) });
  wave.form(P); zeigeForm(P, typen); nachForm();
}
function windNeu() { fuelleUniforms(shared, wind); clearTimeout(formT); formT = setTimeout(neueForm, 180); }
const windmenu = new WindMenu(wind, { lauf: spot ? wave.lauf(wave.ende / 2) : null, wunsch: windWunsch(opt), onChange: windNeu }), windPlatz = () => ($('#spot') ? $('#spot').append(windmenu.el) : $('#menu .unten').before(windmenu.el));
windPlatz(); fuelleUniforms(shared, wind);
// Riesenswell: die Wahl gilt wie die Stufe ab dem nächsten Start, im Menü sieht man sie sofort
const riesen = new RiesenMenu(windmenu.el, lager, opt.has('riesig') ? opt.get('riesig') !== '0' : null, () => { if (mode === 'menu') restart('menu'); else zeigePause(); zeigeRiesig(); });
const spaeter = gross ? t('Gilt ab dem nächsten Mal am Seil mit R. Dann beginnt auch eine neue Runde.') : t('Gilt ab dem nächsten Start im Line-up. Dann beginnt auch eine neue Runde.');
function zeigeRiesig() {
  const plus = riesen.an ? RIESIG : 0, hoch = spot ? spotHoehe(spot.swell, plus) : zahl(Math.max(...TYPES.map((T) => T.H)) + plus); if (spot) $('#wo .hoch').textContent = hoch;
  riesen.sage(t('bis {0} m', hoch) + (plus && spot ? t(', angepasst') : ''), riesen.an !== riesig ? spaeter : !riesig ? '' : spot ? t('{0} m höher als gerechnet. Wo sie bricht, bleibt wie beim gewählten Swell.', RIESIG) : t('Höher, schneller und länger. Eigene Rekorde.'));
}
if (gross) { riesen.an = false; riesen.el.hidden = true; }      // größer geht es dort nicht mehr. Die gemerkte Wahl für die anderen Wellen bleibt
riesig = riesen.an; neueForm(); zeigeRiesig();

// --- Ablauf ---
// mode: menu, spiel, pause, film (Wiederholung). Was der Surfer gerade tut, steht in lauf.modus (paddeln, ride)
const LAENGE = 260;                                             // Übungswelle, m
let mode = 'menu', oz = 0, acc = 0, last = 0, hints = lager.getItem('szurf.hinweise') !== 'aus', external = null, forced = null, forcedW = null, landE = 0, secAt = null, teppich = 0;
const DT = 1 / 240, lauf = gross ? new Schlepp(wave, surfer) : new Ablauf(wave, surfer), inSee = () => lauf.modus === 'paddeln', wartet0 = () => lauf.modus !== 'ride'; if (duenung) lauf.lineup.vorlauf = DUENUNG.vorlauf;
const wertung = new Wertung(), rekorde = new Rekorde(lager), lernen = new Lernen(lager), ORT = () => HIER + (riesig ? '-riesig' : ''), ZAEHLT = !['nur', 'auto', 'form', 'welle', 'fahrt', 'closeout', 'tube', 'seite'].some((k) => opt.has(k)), online = new Online(lager);
// Rechte in Nazaré: ?seite=rechts oder links erzwingt eine Seite, sonst entscheidet der Zufall, siehe ZUG.rechte in schlepp.js
if (gross) { lauf.neueWelle = neueWelle; if (opt.has('seite')) lauf.rechte = opt.get('seite') === 'rechts' ? 1 : 0; if (!lauf.rechte) { wave.seite = 1; neueWelle(); } }      // die erste Welle ist da schon ausgelost
if (GRUND[HIER] && lauf.lineup && opt.get('grund') !== 'aus') { riff = new Riff(HIER, shared, wave, spot, lauf.lineup); scene.add(riff.gruppe); riff.laden(renderer, camera, scene, Math.max(4, aniso)).catch((e) => { console.warn('Meeresboden:', e.message ?? e); scene.remove(riff.gruppe); riff = null; }); }
const stufeId = () => STUFEN_IDS.find((i) => STUFEN[i] === surfer.stufe);
// Die Schwierigkeit gilt ab dem nächsten Start im Line-up, denn die Welle selbst ändert sich mit. Das Startbild fährt immer leicht
const offen = () => $('#tasten.on, #tabelle.on'), frei = () => (mode === 'menu' || mode === 'pause') && !offen();
const stufen = new StufenMenu($('#stufen'), opt.get('stufe'), frei, () => { zeigeRekord(); zeigePause(); }, !!spot);
// m: menu = Autopilot auf der Welle, paddeln = im Line-up, ride = gleich stehend auf der Welle (für die Werkzeuge)
// ?closeout=0…1: so viele Wellen machen am Ende zu, statt der Vorgabe der Stufe
// ?tube=0…1: so viele Wellen haben eine Tube. Wirkt nur, wo sie wechseln (Uluwatu)
if (opt.has('tube') && Number.isFinite(+opt.get('tube'))) wave.tubeAnteil = +opt.get('tube');
const closeoutFuer = (stufe) => (opt.has('closeout') ? { ...STUFEN.mittel.closeout, anteil: +opt.get('closeout') } : stufe.closeout);
// ?seite=rechts|links: jede Welle andersherum, zum Testen. Sonst sagt der Swell, ob er eine Rechte ist. In Nazaré gibt es beide wirklich, dort lost schlepp.js
const SEITE = { rechts: -1, links: 1 }[opt.get('seite')];
function restart(m, seed = Math.floor(Math.random() * 1e6)) {
  if (film) filmAus(); if (wertung.lauf && mode !== 'menu') welleFertig(t('Abgebrochen'), false);                      // R mitten auf der Welle: was gestanden ist, zählt
  const stufe = m === 'menu' ? STUFEN.leicht : stufen.stufe; if (m === 'menu' || stufe !== surfer.stufe || riesen.an !== riesig) { wertung.neu(); wertung.lauf = null; } surfer.setStufe(stufe);
  if (riesen.an !== riesig) { riesig = riesen.an; clearTimeout(formT); neueForm(); zeigeRiesig(); }
  mode = m === 'menu' ? 'menu' : 'spiel'; if (!gross) wave.seite = SEITE ?? spot?.swell.seite ?? 1; wave.reset({ seed, only: opt.get('nur'), laenge: LAENGE, tempo: stufe.tempo, closeout: m === 'menu' ? null : closeoutFuer(stufe), ...(spot && { eigen: m === 'menu' ? null : closeoutHier(spot.ort, spot.swell, stufe === STUFEN.leicht, opt.has('closeout') ? +opt.get('closeout') : null) }) }); wave.time = Math.random() * 40; secAt = null;
  m === 'paddeln' || (gross && m === 'menu') ? lauf.start({ seed, links: m === 'menu' && !(lauf.rechte >= 1) }) : lauf.stehend({ seed }); pilot.reset(); pilotW.reset(); rig.reset(); trail.reset(); linse.neu(); figur?.userData.neu(); landE = null; live.neu(); auf = null;
  platz(m === 'menu'); $('#menu').classList.toggle('off', m !== 'menu'); $('#hud').classList.toggle('on', m !== 'menu'); $('#end').classList.remove('on'); $('#wipe').style.opacity = 0; zeigeStand(); if (m === 'menu') { zeigeRekord(); zeigeHilfe(); }
}
function stelleBrett(b) { board.set(b); shared.uBrett.value.set(b.length / BOARDS.shortboard.length, b.width / BOARDS.shortboard.width); if (figur) { board.traverse((o) => { o.castShadow = o.receiveShadow = true; }); figur.userData.setBrett(b); figur.userData.unterBrett(board); } }
// Körper ein- und ausblenden: mit dem Knopf oder mit K, die Wahl bleibt gespeichert. Aus kostet er auch keine Rechenzeit
function koerperAn(an) { figur.userData.zeigen(an); sun.shadow.intensity = an ? 1 : 0; renderer.shadowMap.autoUpdate = an; schalter('#koerper', t('Körper'), an); $('#koerper').hidden = false; lager.setItem('szurf.koerper', an ? 'an' : 'aus'); }
if (figur) koerperAn(lager.getItem('szurf.koerper') !== 'aus');
const boards = new BoardMenu($('#boards'), gross ? 'tow' : opt.get('brett'), frei, (b) => { lauf.setBoard(b); stelleBrett(b); zeigePause(); });      // im Menü fährt die Welle dahinter weiter, sonst springt das Bild beim Durchblättern
lauf.setBoard(boards.board); stelleBrett(boards.board);

// --- Links und rechts, Goofy und Regular ---
// Gerechnet wird immer eine Linke (spiegel.js). Hier zieht alles nach, was am Bild, an den Tasten, am Ton und am Körper hängt, im selben Bild, in dem die Welle die Seite wechselt.
// vorn: 1 = Gesicht zur Welle (Goofy auf der Linken, Regular auf der Rechten), -1 = Rücken zur Welle
const haltungen = new HaltungMenu($('#haltung'), opt.get('haltung'), lager, () => { if (mode === 'pause') darstellen(0, echt()); }); let haltungNun = null;
function neueSeite(h) {
  const S = wave.seite, vorn = h === 'regular' ? -S : S; if (haltungNun && h !== haltungNun) figur?.userData.neu(); haltungNun = h; board.seite(S, vorn); rig.vorn = vorn; figur?.userData.seite(S, vorn);
  if (S !== spiegel.seite) { spiegel.stelle(S); fuelleUniforms(shared, wind); windmenu.zeige(); } sound.seite = input.seite = rig.seite = S;
  $('#line').classList.toggle('rechts', S < 0); for (const el of document.querySelectorAll('[data-seite]')) { el.linke ??= el.innerHTML; el.innerHTML = fuerSeite(el.linke, S, true); }
}

// --- Knöpfe und Tasten ---
function schalter(q, name, an) { const k = $(q); k.textContent = `${name}: ${t(an ? 'an' : 'aus')}`; k.setAttribute('aria-pressed', an); }
function hinweise(an) { hints = an; schalter('#hinweise', t('Hinweise'), an); lager.setItem('szurf.hinweise', an ? 'an' : 'aus'); }
function ton(laut) { sound.laut = laut; $('#ton').value = Math.round(laut * 100); $('#ton').setAttribute('aria-valuetext', laut ? Math.round(laut * 100) + ' %' : t('aus')); lager.setItem('szurf.ton', String(laut)); }
hinweise(hints); { const l = lager.getItem('szurf.ton'); ton(l !== null && Number.isFinite(+l) ? clamp(+l) : 0.7); }
let vorStumm = sound.laut || 0.7;
const knopf = (q, fn) => $(q).addEventListener('click', (e) => { e.stopPropagation(); if (e.detail) e.currentTarget.blur(); fn(); });      // mit der Maus geklickt: den Knopf gleich wieder loslassen, sonst nimmt er die Leertaste weg
// Stufe, Wind, Ton und Schalter gibt es nur einmal: Sie ziehen zwischen Menü und Pause um
function platz(menu) { if (menu) { $('#go').after(stufen.el); $('#haus').before($('#ein')); windPlatz(); } else { $('#pStufe').prepend(stufen.el); $('#pEin').append($('#ein')); $('#pWind').append(windmenu.el); } }

// Zuerst das Vollbild, dann rechnen: Browser erlauben es nur kurz nach dem Klick
function go() { if (mode !== 'menu') return; vollbild(); sound.start(); restart('paddeln'); }
// Vollbild ist voreingestellt. Wer es mit F oder dem Knopf verlässt, spielt ab dann im Fenster, das merkt sich der Browser
let vollWunsch = lager.getItem('szurf.vollbild') !== 'aus', vollSelbst = false, vollGesagt = false;
async function vollbild() { if (opt.has('fenster') || !vollWunsch) return; if (!(await vollbildAn()) && !vollGesagt) { vollGesagt = true; melde(t('Vollbild geht hier nicht. Blende die Leisten im Browser von Hand aus.'), 4); } }
async function vollUm() {
  const an = !imVollbild(); vollWunsch = an; lager.setItem('szurf.vollbild', an ? 'an' : 'aus'); if (!an) { vollSelbst = true; await vollbildAus(); return; }
  if (!(await vollbildAn())) { melde(t('Hier ohne Vollbild'), 3); for (const k of vollKnoepfe) { k.disabled = true; k.textContent = t('Hier ohne Vollbild'); } }
}
const vollKnoepfe = [$('#voll'), $('#fVoll')], zeigeVoll = () => { for (const k of vollKnoepfe) { k.hidden = !kannVollbild(); k.setAttribute('aria-pressed', imVollbild()); } }; zeigeVoll();
function pausiere() { if (mode !== 'spiel') return; mode = 'pause'; tipT = meldeT = 0; elT.classList.remove('on'); zeigePause(); pauseBild(true); }
const pauseBild = (an) => { $('#end').classList.toggle('on', an); $('#hud').classList.toggle('on', !an); };
function weiter() { if (mode !== 'pause') return; mode = 'spiel'; pauseBild(false); document.activeElement?.blur?.(); vollbild(); }
function tasten(an) { $('#tasten').classList.toggle('on', an); if (an) $('#tastenZu').focus(); else if ($('#tasten').contains(document.activeElement)) document.activeElement.blur(); }
// Los geht es nur mit dem Knopf oder mit Enter, denn neben einem schmalen Brett klickt man leicht daneben. Enter startet auch, wenn gerade ein Brett, eine Stufe oder ein Regler gewählt ist
knopf('#go', go); $('#menu').addEventListener('keydown', (e) => { if (e.code === 'Enter' && !e.repeat && !e.metaKey && e.target.closest('[role=radio], input')) { e.preventDefault(); go(); } });
// Weltkarte, im Menü und in der Pause. Wer mitten auf einer Welle geht: Was gestanden ist, zählt wie bei „Zum Menü“, und die letzte Welle darf noch hinaus, höchstens 1,5 s
{ const q = new URLSearchParams({ welt: HIER }); for (const k of ['lang', 'fenster', 'skala']) if (opt.has(k)) q.set(k, opt.get(k)); for (const a of document.querySelectorAll('.weltkarte')) { a.href = '?' + q; a.textContent = t('Weltkarte'); }
  $('#end .weltkarte').addEventListener('click', async (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || mode !== 'pause') return; e.preventDefault(); if (wertung.lauf) welleFertig(t('Abgebrochen'), false); await Promise.race([gesendet, new Promise((r) => setTimeout(r, 1500))]); location.href = e.target.href; }); }
{ const q = new URLSearchParams(location.search); q.set('spot', HIER); q.set('lang', SPRACHE === 'de' ? 'en' : 'de'); Object.assign($('#sprache'), { href: '?' + q, textContent: SPRACHE === 'de' ? 'English' : 'Deutsch', lang: SPRACHE === 'de' ? 'en' : 'de' }); $('#marke').href = SPRACHE === 'de' ? '/surf-it' : '/en/surf-it'; }
$('#ein').addEventListener('keydown', (e) => { if (e.code.startsWith('Arrow')) e.stopPropagation(); });      // sonst wechselt das Brett
$('#ton').addEventListener('input', () => ton($('#ton').value / 100)); $('#ton').addEventListener('pointerup', () => $('#ton').blur());
knopf('#koerper', () => koerperAn(!figur.userData.an)); knopf('#hinweise', () => hinweise(!hints)); knopf('#voll', vollUm); knopf('#fVoll', vollUm); knopf('#mehrTasten', () => tasten(true)); knopf('#tastenZu', () => tasten(false)); knopf('#nochmal', () => { lernen.neu(); hinweise(true); tasten(false); zeigeHilfe(); });
$('#tasten').addEventListener('click', (e) => { if (e.target === e.currentTarget) tasten(false); });
knopf('#weiter', weiter); knopf('#lineup', () => { restart('paddeln'); vollbild(); }); knopf('#zumMenue', () => restart('menu')); knopf('#letzte', () => filmAn(wertung.wellen.at(-1))); knopf('#beste', () => filmAn(wertung.beste[0]));

// Esc verlässt das Vollbild, wo der Browser die Taste nicht hergibt. Das heißt auch: kurz anhalten
let vollT = -1e4; beiVollbild((an) => { zeigeVoll(); if (an) return; if (vollSelbst) { vollSelbst = false; return; } vollT = performance.now(); pausiere(); });
// Der Mauszeiger verschwindet beim Spielen, sobald er still liegt
let mausT = 0; const zeiger = () => { document.body.classList.remove('ruhig'); clearTimeout(mausT); mausT = setTimeout(() => { if (mode === 'spiel' || mode === 'film') document.body.classList.add('ruhig'); }, 2200); }; addEventListener('pointermove', zeiger); addEventListener('pointerdown', zeiger);
const melde = (text, sekunden = 1.4) => { if (mode !== 'spiel') return; elT.textContent = text; elT.classList.add('on'); tipT = meldeT = sekunden; };
Object.assign(input.on, {
  Enter: () => (offen() ? 0 : mode === 'menu' ? go() : film && filmAus()),
  Escape: () => { if ($('#tasten.on')) tasten(false); else if ($('#tabelle.on')) tabelle(false); else if (film) filmAus(); else if (mode === 'spiel') pausiere(); else if (mode === 'pause' && performance.now() - vollT > 500) weiter(); },
  KeyR: () => (mode === 'spiel' || mode === 'pause') && !offen() && restart('paddeln'),
  KeyF: () => vollUm(), KeyL: () => (online.kennt(HIER) ? tabelle(!$('#tabelle.on')) : melde(t(OHNE), 4)),
  KeyP: () => offen() ? 0 : (film ? filmAus() : mode === 'spiel' ? pausiere() : weiter()),
  KeyV: () => { if (offen()) return; if (film) return filmKamera(); if (mode === 'pause' || (mode === 'spiel' && wartet0())) return filmAn(wertung.wellen.at(-1)); if (mode === 'spiel') { if (gross && aussen && live.id === 'tele') { live.neu('verfolger'); melde(t('Von außen')); return; } aussen = !aussen; live.neu(gross ? 'tele' : undefined); melde(t(!aussen ? 'Aus deinen Augen' : gross ? 'Von der Klippe' : 'Von außen')); } },
  KeyH: () => { hinweise(!hints); melde(t(hints ? 'Hinweise an' : 'Hinweise aus')); },
  KeyK: () => { if (!figur) return; koerperAn(!figur.userData.an); melde(t(figur.userData.an ? 'Körper an' : 'Körper aus')); },
  KeyM: () => { if (sound.laut) { vorStumm = sound.laut; ton(0); } else ton(vorStumm); melde(t(sound.laut ? 'Ton an' : 'Ton aus')); },
  KeyS: () => film && filmLangsam(), Space: () => film && filmHalt(), ArrowLeft: () => film && filmSprung(-3), ArrowRight: () => film && filmSprung(3),
  blur: () => !opt.has('fenster') && pausiere(),
});

// --- Wertung ---
let auf = null, aufN = 0, eingabe = { steer: 0, back: false, crouch: false }, karteT = 0;
const nimmAuf = () => Object.assign(new Aufnahme(wave, surfer), { haltung: haltungen.id, set: lauf.lineup.merke?.() });
function verfolge() {                                            // nach jedem Rechenschritt im Spiel
  if (lauf.modus === 'ride') { if (!wertung.lauf) { wertung.beginn(surfer); if (ZAEHLT) online.beginn(); auf = nimmAuf(); aufN = 0; live.neu(); } wertung.step(surfer); if (aufN++ % 4 === 0) auf.nimm(surfer, eingabe); }
  else if (wertung.lauf) welleFertig(lauf.meldung.grund, lauf.meldung.sturz);
}
// Andere Wellenform (Wind, Riesenswell): alte Aufnahmen passen nicht mehr zum Wasser. Läuft gerade eine Welle, beginnt ihre Aufnahme neu
nachForm = () => { for (const w of wertung.wellen) w.auf = null; if (auf) auf = nimmAuf(); zeigePause(); };
const REKORD = { welle: 'beste Welle', zwei: 'beste zwei', tube: 'längste Tube' };
function welleFertig(grund, sturz) {
  const w = wertung.ende(surfer, { grund, sturz }); if (!w) return; w.auf = auf; auf = null;
  for (const x of wertung.wellen) if (x !== w && x !== wertung.beste[0]) x.auf = null;                              // nur die letzte und die beste lassen sich ansehen
  const neu = ZAEHLT ? rekorde.melde(ORT(), stufeId(), { welle: w.note, zwei: wertung.wellen.length > 1 ? wertung.zwei : 0, tube: w.tube }) : [];
  $('#karte .note').textContent = zahl(w.note); $('#karte .wort').textContent = wort(w.note); $('#karte .was').textContent = liste(w); $('#karte .rekord').textContent = neu.length ? t('Neuer Rekord: {0}', neu.map((f) => t(REKORD[f])).join(', ')) : ''; gesendet = sende(w); karteT = 9; zeigeStand();
}
function zeigeStand() { const n = wertung.wellen.length; $('#stand').textContent = n > 1 ? t('Beste zwei: {0} von 20', zahl(wertung.zwei)) : n ? t('Erste Welle: {0}', zahl(wertung.zwei)) : ''; }
const satz = (r) => t('beste Welle {0}', zahl(r.welle)) + (r.zwei ? t(', beste zwei {0}', zahl(r.zwei)) : '') + (r.tube ? t(', längste Tube {0} s', zahl(r.tube)) : '');
const rekordSatz = (r, stufe) => t('Dein Rekord hier auf {0}{1}: {2}', t(stufe.name), riesig ? t(', riesig') : '', satz(r));
function zeigeRekord() { const r = rekorde.lies(ORT(), stufen.id); $('#rekord').textContent = r ? rekordSatz(r, stufen.stufe) : ''; }
// Die Tasten stehen im Menü, bis die Einführung geschafft ist. Am Seil in Nazaré gibt es keine, dort stehen sie bis zur ersten gezählten Welle
function zeigeHilfe() { $('#menu dl').hidden = gross ? STUFEN_IDS.some((i) => rekorde.lies(HIER, i)) : lernen.fertig; }
function zeigePause() {
  if (mode !== 'pause') return; const W = wertung.wellen, b = wertung.beste, r = rekorde.lies(ORT(), stufeId());
  $('#runde').innerHTML = W.length ? `<div class="noten">${W.slice(-8).map((w) => `<span${b.includes(w) ? ' class="zaehlt"' : ''}>${zahl(w.note)}</span>`).join('')}</div><p>${W.length > 1 ? t('Die zwei besten: <strong>{0}</strong> von 20', zahl(wertung.zwei)) : t('Es zählen die zwei besten Wellen')}</p>` : `<p>${t('Noch keine Welle gefahren. Es zählen die zwei besten.')}</p>`;
  if (r) $('#runde').insertAdjacentHTML('beforeend', `<p class="leise">${rekordSatz(r, surfer.stufe)}</p>`);
  if (letzteOnline && W.length) $('#runde').insertAdjacentHTML('beforeend', `<p>${letzteOnline}</p>`);
  const l = W.at(-1), B = b[0]; $('#letzte').hidden = !l?.auf?.bilder.length; $('#beste').hidden = !B?.auf || B === l; boards.zeile($('#pBrett'));
  $('#pStufe small').textContent = surfer.stufe === stufen.stufe ? '' : spaeter;
}

// --- Online-Bestenliste ---
// Beim Laden und in der Tabelle holen wir den Stand. Gibt es die Seite nicht (zu Hause), bleibt alles verborgen
const elO = $('#karte .online'), meineLage = () => ({ ...(spot ? { spot: HIER, ...Object.fromEntries(['hoehe', 'richtung', 'periode', 'stand'].map((k) => [k, spot.swell[k]])) } : {}), wind: wind.kmh, weht: wind.grad, riesig: riesig ? 1 : 0, stufe: stufeId(), brett: boards.id, haltung: haltungen.id });
const FEHLER = { gesperrt: 'Dein Konto ist für die Bestenliste gesperrt.', 'name-ungueltig': 'Bitte 3 bis 20 Zeichen: Buchstaben, Zahlen, Leerzeichen, Punkt und Bindestrich.', 'name-vergeben': 'Den Namen hat schon jemand. Nimm einen anderen.', 'zu-oft': 'Zu viele Versuche. Warte kurz.' }, NICHT = 'Das konnte nicht gespeichert werden.', OHNE = 'Für diesen Spot gibt es noch keine Bestenliste. Dein Rekord bleibt in diesem Browser.';
let letzteOnline = '', gesendet = null;
async function onlineAn() {
  await online.lies(HIER); $('#liste').hidden = !online.da; if (!online.da) return;
  const nach = await online.nachtragen(); if (nach[HIER]) { letzteOnline = antwort(nach[HIER]); await online.lies(HIER); tabelle(true); }
}
// Was nach einer Welle auf der Karte und in der Pause steht
function antwort(r) {
  if (r.fehler) return t(FEHLER[r.fehler] ?? NICHT); const p = tausend(r.punkte);
  if (!r.angemeldet) return `${t('{0} Punkte, das wäre Platz {1}.', p, tausend(r.platz))} ${t('Leg ein Konto an, um deinen Highscore online zu speichern: <kbd>L</kbd>')}`;
  const b = r.beste, erst = r.neueBeste ? t('{0} Punkte, deine beste Welle hier.', p) : t('{0} Punkte. Deine beste hier: {1}.', p, tausend(b.punkte));
  return `${erst} ${!r.name ? t('Wähle einen Surfernamen, dann stehst du in der Liste: <kbd>L</kbd>') : r.mailOffen ? t('Bestätige noch deine E-Mail-Adresse, dann stehst du in der Liste.') : t('Platz {0} in der Bestenliste.', tausend(b.platz))}`;
}
async function sende(w) {
  elO.innerHTML = ''; if (ZAEHLT && !online.kennt(HIER)) { letzteOnline = t(OHNE); if (wertung.wellen.length === 1) elO.textContent = letzteOnline; return; } if (!online.da || !ZAEHLT) return; const f = fahrt(w, { spot: HIER, stufe: stufeId(), riesig, brett: boards.id }), lage = meineLage(), auf = w.auf; elO.textContent = t('{0} Punkte', tausend(punkteVon(f)));
  const r = await online.melde(f, () => packen(auf, lage)); if (w !== wertung.wellen.at(-1)) return; elO.innerHTML = letzteOnline = r ? antwort(r) : `${t('{0} Punkte', tausend(punkteVon(f)))}. ${t(NICHT)}`; zeigePause();
}
const zelle = (art, text) => Object.assign(document.createElement(art), { textContent: text });
async function tabelle(an) {
  const T = $('#tabelle'); if (!an) { T.classList.remove('on'); if (T.contains(document.activeElement)) document.activeElement.blur(); return; } if (!online.da) return; if (film) filmAus(); pausiere(); tasten(false);
  zeigeTabelle(); T.classList.add('on'); if (await online.lies(HIER) && T.classList.contains('on')) zeigeTabelle(); if (!T.querySelector('input:not([hidden])')) $('#tabelleZu').focus({ preventScroll: true });
}
function zeigeTabelle() {
  const { liste: L, ich } = online.stand, g = online.gemerkt[HIER], weg = encodeURIComponent(location.pathname + '?' + new URLSearchParams({ spot: HIER, ...(spot && Object.fromEntries(['hoehe', 'richtung', 'periode', 'stand'].map((k) => [k, spot.swell[k]]))), lang: SPRACHE })), q = (s) => $(`#tabelle ${s}`);
  q('.wo').textContent = t(ORTE[HIER]); q('.leer').hidden = L.length > 0;
  q('tbody').replaceChildren(...L.map((e) => { const z = document.createElement('tr'); if (e.ich) z.className = 'ich'; z.append(zelle('td', e.platz), zelle('td', e.name), zelle('td', t(STUFEN[e.stufe]?.name ?? '') + (e.riesig ? t(', riesig') : '')), zelle('td', tausend(e.punkte))); return z; }));
  const da = ich?.beste && !ich.mailOffen && ich.name; q('.eigen').textContent = !ich?.beste ? '' : da ? t('Du: Platz {0} mit {1} Punkten', tausend(ich.beste.platz), tausend(ich.beste.punkte)) : t('Deine beste Welle: {0} Punkte', tausend(ich.beste.punkte));
  q('.gast').hidden = !!ich; q('.gemerkt').textContent = g ? t('Deine Welle mit {0} Punkten ist gemerkt und wird dann eingetragen.', tausend(g.punkte)) : ''; const S = SPRACHE === 'de' ? ['/registrieren', '/anmelden'] : ['/en/register', '/en/login']; q('.neu').href = `${S[0]}?weiter=${weg}`; q('.alt').href = `${S[1]}?weiter=${weg}`;
  q('form').hidden = !ich || !!ich.name; q('.post').hidden = !ich?.name || !ich.mailOffen;
}
$('#tabelle form').addEventListener('submit', async (e) => {
  e.preventDefault(); const feld = $('#surfername'), m = $('#tabelle .fehler'), k = $('#tabelle form button'); m.textContent = ''; k.disabled = true; const r = await online.nenne(feld.value); k.disabled = false;
  if (r.fehler) { m.textContent = t(FEHLER[r.fehler] ?? NICHT); feld.focus(); return; } letzteOnline = ''; await online.lies(HIER); zeigeTabelle(); zeigePause(); $('#tabelleZu').focus();
});
$('#tabelle').addEventListener('click', (e) => { e.stopPropagation(); if (e.target === e.currentTarget) tabelle(false); }); knopf('#liste', () => tabelle(true)); knopf('#tabelleZu', () => tabelle(false));

// --- Von außen: beim Fahren (V) und als Wiederholung ---
const live = new Regie(), regie = new Regie(), abspieler = new Abspieler(wave); let aussen = false, film = null; live.neu('verfolger');
// Alles, was mit der Zeit mitschwingt, neu ansetzen, sonst schmiert es beim Sprung
function bildNeu(see) { rig.reset(); trail.reset(); spray.leeren(); nass.m = null; figur?.userData.neu(); secAt = null; landE = null; shared.uSee.value = see ? 1 : 0; rig.see = shared.uSee.value; water.material.uniforms.uRest.value = 0; }
function filmAn(w) {
  if (!w?.auf?.bilder.length || film) return; film = { w, woher: mode, langsam: false, halt: false }; mode = 'film'; sound.start(); abspieler.start(w.auf); neueWelle(); regie.schnittplan(w.auf); regie.neu('regie'); stelleBrett(w.auf.brett); bildNeu(false);
  $('#menu').classList.add('off'); $('#end').classList.remove('on'); $('#hud').classList.remove('on'); $('#film').classList.add('on'); $('#wipe').style.opacity = 0; $('#film .note').textContent = zahl(w.note); $('#film .was').textContent = liste(w); filmZeile(); filmen(0);
}
function filmAus() {
  if (!film) return; const woher = film.woher; film = null; abspieler.stop(); neueWelle(); stelleBrett(boards.board); bildNeu(inSee()); live.neu(); mode = woher; $('#film').classList.remove('on'); $('#menu').classList.toggle('off', mode !== 'menu'); $('#hud').classList.toggle('on', mode !== 'menu'); document.activeElement?.blur?.(); figur?.userData.kopf(false);
  darstellen(0, echt()); if (mode === 'pause') { zeigePause(); pauseBild(true); }
}
// vor: beim Vorspulen gilt weder Zeitlupe noch die Regie
function filmen(dt, vor = false) {
  const ende = abspieler.amEnde && dt > 0 && !vor, tempo = vor ? 1 : film.halt || ende ? 0 : (film.langsam ? 0.3 : 1) * regie.tempo(abspieler.t), b = abspieler.step(dt, tempo), g = abspieler.geist; if (ende !== film.ende) { film.ende = ende; filmZeile(); }
  darstellen(dt * tempo, { see: false, wer: g, s: g, m: b.muster, eingabe: b.eingabe, kamera: () => regie.stelle(camera, g, wave, dt * tempo, oz, abspieler.t) });
  $('#film i').style.transform = `scaleX(${abspieler.t / Math.max(0.01, w0())})`; const e = film.w.auf.ereignisse.findLast((x) => x.bei <= abspieler.t); $('#film .jetzt').textContent = e && abspieler.t - e.bei < 1.6 ? toast(e) : ''; sound.update(g, blick(), tempo > 0, tempo);
}
const w0 = () => film.w.auf.dauer;
function filmZeile() { const id = regie.id; $('#fKamera').firstChild.textContent = t('Kamera: {0}', t(id === 'regie' ? 'Automatik' : KAMERAS[id].name)) + ' '; $('#fHalt').firstChild.textContent = t(film.ende ? 'Noch einmal' : film.halt ? 'Weiter' : 'Anhalten') + ' '; $('#fLangsam').setAttribute('aria-pressed', film.langsam); }
function filmKamera() { regie.neu(REIHE[(REIHE.indexOf(regie.id) + 1) % REIHE.length]); filmZeile(); }
function filmLangsam() { film.langsam = !film.langsam; filmZeile(); }
function filmHalt() { if (film.ende) return filmZu(0); film.halt = !film.halt; filmZeile(); }
function filmSprung(s) { filmZu(abspieler.t + s); }
// Springen: kurz vorher ansetzen und vorspulen, damit Gischt und Körper schon in Bewegung sind
function filmZu(t) { t = clamp(t, 0, w0()); film.ende = film.halt = false; abspieler.t = Math.max(0, t - 0.7); bildNeu(false); regie.neu(); const n = Math.ceil((t - abspieler.t) * 30); for (let i = 0; i < n; i++) filmen((t - abspieler.t) / (n - i), true); filmZeile(); }
knopf('#fKamera', filmKamera); knopf('#fLangsam', filmLangsam); knopf('#fHalt', filmHalt); knopf('#fZurueck', filmAus);
$('#film .leiste').addEventListener('pointerdown', (e) => { const r = e.currentTarget.getBoundingClientRect(); filmZu((e.clientX - r.left) / r.width * w0()); });
const richtung = new THREE.Vector3(), blick = () => { camera.getWorldDirection(richtung); return Math.atan2(richtung.x, -richtung.z); };

function advance(dt) {
  if (mode === 'pause') return; if (film) return filmen(dt);
  const selbst = mode === 'menu' || opt.has('auto'), taste = input.paddeln(), cmdW = forcedW ?? (selbst || forced ? () => pilotW.read(lauf.paddler, DT) : () => taste);
  const cmd = inSee() ? null : forced ? forced(surfer) : selbst ? (gross && lauf.vorschlag()) ?? pilot.read(surfer, dt) : input.read(), vorher = lauf.modus;
  acc = Math.min(acc + dt, 0.06);
  while (acc >= DT) { acc -= DT; lauf.step(DT, cmdW, () => (eingabe = cmd ?? input.read())); if (mode === 'spiel') verfolge(); }
  const see = inSee(), wer = lauf.wer; if (lauf.modus !== vorher) { pilot.reset(); pilotW.reset(); if (!see) trail.reset(); }
  if (mode === 'menu' && see) { restart('menu'); return; }
  // Schaumteppich: die alte Welle nimmt ihn beim Wechsel nicht mit, er löst sich langsam auf
  const rest = water.material.uniforms.uRest; rest.value *= Math.exp(-dt / 2.5); if (lauf.sprung) rest.value = Math.max(rest.value, teppich); teppich = see ? lauf.paddler.teppich() : 0;
  if (lauf.sprung) { spray.schieben(lauf.sprung); rig.schieben(lauf.sprung); trail.reset(); lauf.sprung = 0; }
  if (lauf.geklappt) { for (const o of [rig, spray, trail, nass, blasen]) o.klappen(); lauf.geklappt = false; }      // Seite gewechselt und z umgedreht (gipfel.js): Bild und Tasten zieht darstellen() nach
  darstellen(dt, echt(cmd, cmdW === forcedW || selbst || forced ? {} : taste));
  linse.update(dt, see ? lauf.paddler : surfer.tief ? surfer : null, rig, camera); hud(cmd, dt);
  sound.update(wer, aussen && !see && mode === 'spiel' ? blick() : rig.yaw, mode === 'spiel'); gross?.klang(sound, lauf, rig.yaw, mode === 'spiel');
}
// Die anderen Wellen des Sets, auch beim Fahren: hinter einem laufen die nächsten Linien heran, vor einem rollt der Schaum der letzten aus. plan: das Line-up, in der Wiederholung der Plan von damals
const andere = (plan, x) => { const o = lauf.lineup.nachbarn(x, 330, plan); for (const w of o) w.auf = auftauchen(w.d); if (wave.gipfel) for (const w of o.slice(0, 5)) w.tafel = water.userData.tafel(wave, w.bahn, oz); return o; };
// Der Stand des echten Spiels für darstellen()
function echt(cmd = null, taste = {}) {
  const see = inSee(), klippe = gross && !external ? (mode === 'menu' ? 'start' : lauf.sicht) : null; if (klippe !== vonKlippe) { vonKlippe = klippe; live.neu(klippe ?? (gross ? 'tele' : undefined)); }
  return { see, wer: lauf.wer, s: surfer, m: lauf.muster, eingabe: see ? taste : cmd ?? input.read(), kamera: klippe || (aussen && !wartet0() && mode !== 'menu' && !external) ? () => live.stelle(camera, surfer, wave, dtBild, oz) : null };
}
let dtBild = 0, vonAussen = false, vonKlippe = null;
// Bringt alles, was man sieht, auf den Stand von Welle und Surfer. Das echte Spiel und die Wiederholung benutzen dieselbe Funktion
//   see: im Wasser, wer: Surfer oder Paddler, s: der Surfer, m: Versatz des Musters [x, z], eingabe: Tasten, kamera: stellt die Kamera von außen, false = doch aus den eigenen Augen
function darstellen(dt, { see, wer, s, m, eingabe, kamera }) {
  dtBild = dt; shared.uSee.value += ((see ? 1 : 0) - shared.uSee.value) * (1 - Math.exp(-dt / 0.4)); rig.see = shared.uSee.value;
  oz = Math.round(wer.z / 64) * 64; const h = film?.w.auf.haltung ?? haltungen.id; if (spiegel.seite !== wave.seite || h !== haltungNun) neueSeite(h);
  // Das Muster von Schaum und Riffeln klebt am Wasser, auch wenn die Bezugswelle wechselt oder der Weg gerafft wird
  // Am Beachbreak steht das Land auch beim Fahren fest an seinem Platz, und der Strand kommt mit dem Tempo der Welle näher
  const plan = film ? film.w.auf.set : lauf.lineup, e = see ? lauf.paddler.e : wave.gipfel ? wer.p[0] + lauf.lineup.jeS * (wave.sRoh(wer.z) - (plan?.bezug.off ?? 0)) : wer.p[0]; landE = landE === null || wave.gipfel ? e : landE + (e - landE) * (1 - Math.exp(-dt / 1.5));
  if (see) rig.paddeln(dt, lauf.paddler, eingabe, oz, wave.time, m); else rig.update(dt, s, eingabe, oz, wave.time, external, m);
  gross?.stelle(dt, { lauf, rig, wer, oz, film, spray });
  const draussen = !!kamera?.(); if (draussen || vonAussen) punkte(draussen ? camera.fov : 78); if (!draussen && camera.near !== NAH) { camera.near = NAH; camera.far = 4000; camera.updateProjectionMatrix(); } vonAussen = draussen;
  if (figur) { figur.userData.kopf(!!external || draussen); figur.userData.update(dt, see, s, lauf.paddler, rig, wave.time); const e = board.matrix.elements; sun.target.position.set(e[12], e[13] + 0.6, e[14]); sun.position.copy(SUN).multiplyScalar(5).add(sun.target.position); }
  gross?.leine(dt, { lauf, rig, figur, oz, film, kamera: camera, hoehe: renderer.domElement.height });
  nass.update(dt, figur && see && figur.visible ? figur.userData.koerper : null, figur?.matrix, rig, m, oz);
  spray.update(dt, wer, oz); trail.update(dt, wer, oz); fahne?.userData.wind(wave.wind);
  shared.uT.value = wave.time; shared.uXt.value = m[0]; shared.uOz.value = oz + m[1]; shared.uProg.value = wave.prog; shared.uEnde.value = Math.max(wave.ende, -1e6) - oz; shared.uAnfang.value = Math.min(wave.anfang, 1e6) - oz; shared.uCoastZ.value = wer.z; if (schaum) schaum.userData.mz = m[1];
  if (land) stelleLand(land, spot.land, wave, wer.z, oz, wer.p[0] - landE);
  if (wave.gipfel) water.userData.welle(wave, oz); else { if (secAt !== oz) { secAt = oz; water.userData.sektionen(wave, oz); } water.userData.welle(wave.zu, !!wave.tausch); }
  shared.uBoard.value.set(wer.p[0], wer.p[1], wer.p[2] - oz); shared.uBoardH.value.fromArray(wer.h);
  const mx = wave.mixAt(wer.z); water.userData.see(see || shared.uSee.value > 0.02, wer.p[0], wave.tab(wave.sAt(wer.z), mx), wave.typeAt(wer.z), mx.q);
  shared.uSteigt.value = gross ? 1 : auftauchen(wer.p[0]);
  shared.uUnter.value = see || !(draussen || external) ? rig.unter : 0;
  shared.uSpray.value = wer.air ? 0 : clamp(Math.abs(wer.side) / 16); shared.uKippe.value = see || rig.amSeil ? 0 : rig.lage.kipp;      // auf welcher Kante das Brett liegt
  // Das Netz ist dort am feinsten, wo die Kamera steht. Von der Klippe aus sind das 900 m daneben, die Lippe hätte dann Ecken: dort liegt die Mitte beim Surfer
  const fern = gross ? wer.p[2] - oz - camera.position.z : 0; water.material.uniforms.uGridZ.value = camera.position.z + fern * smooth(30, 90, Math.abs(fern)); schaum?.userData.update(oz); nachbarn.userData.update(gross && !see ? lauf.nachbarn(oz) : plan ? andere(plan, wer.p[0]) : []); duenung?.userData.update(plan, lauf.lineup, camera.position, wave.time, shared, oz, wer.p[0] - landE); gross?.schnitt(!film && mode !== 'pause', lauf);
  const unten = !see && !draussen && !external && s.tief ? (0.45 + 0.41 * (s.trueb ?? 0)) * clamp((s.tief - 0.35) * 2.2) : 0;      // im Closeout durchgetaucht
  // Mit Meeresboden wird das Wasser selbst trüb, wenn Weißwasser über einen läuft. Ohne ihn (noch nicht geladen) deckt wie früher eine Farbfläche alles zu
  riff?.update(dt, { unter: shared.uUnter.value, weiss: see ? (lauf.paddler.zustand === 'unten' ? 1 : 0.6 * clamp(lauf.paddler.teppich() * 1.2) + 0.3 * clamp(lauf.paddler.gang.walze)) : 0.8 * (s.trueb ?? 0), camera, m, oz, sonne: SUN, seite: wave.seite }); linse.klar = !!riff?.da; blasen.update(dt, see && riff?.da ? lauf.paddler : null, rig, m, oz);
  // Unter Wasser: Brett und Körper im blaueren Licht. Küste, Gischt und die anderen Wellen sieht man von dort nicht
  { const u = riff?.da ? shared.uUnter.value : 0, weg = u > 0.6; for (const { l, a, x, b, y } of LICHT) { l.color.lerpColors(a, b, u); l.intensity = lerp(x, y, u); } hemi.groundColor.setHex(0x1c5a60).lerp(VOM_GRUND, u); if (land) land.visible = !weg; spray.mesh.visible = einschlag.visible = nachbarn.visible = !weg; if (fahne) fahne.visible = !weg; if (duenung) duenung.visible = !weg; }
  $('#wipe').style.opacity = riff?.da && shared.uUnter.value > 0.01 ? 0 : see ? Math.max(0.86 * clamp((lauf.paddler.tief - 0.35) * 2.2), 0.42 * clamp(lauf.paddler.nass) ** 2) : unten || (gross && !film ? lauf.gespuelt : 0);
}

const sec = (x) => zahl(x) + ' s';
function toast(e) { return e.type === 'abfahrt' ? e.dur > 5 ? t('Abfahrt: {0} m, {1} km/h', Math.round(e.hoch), Math.round(e.kmh)) : t('Abfahrt: {0} m in {1}, {2} km/h', Math.round(e.hoch), sec(e.dur), Math.round(e.kmh)) : e.type === 'slide' ? t('Tailslide') : e.type === 'tube' ? t('Tube, {0}', sec(e.dur)) : e.type === 'air' ? (e.deg >= 180 ? t('Air {0}', e.deg) : t('Air, {0}', sec(e.dur))) : e.type === 'closeout' ? t('Letzter Turn') : t('Cutback'); }
const elN = $('#next'), elS = $('#speed span'), elG = $('#gain'), elI = $('#line i'), elT = $('#tip');
let shown = 0, tipT = 0, meldeT = 0;                             // meldeT: so lange hat eine Meldung (Ton aus, kein Vollbild) Vorrang vor den Hinweisen
// fertig: der Text ist schon übersetzt
function zeige(tip, dt, fertig = false) { if ((meldeT -= dt) > 0) return; tip = fuerSeite(beschrifte(fertig ? tip : t(tip)), wave.seite); tipT = tip ? 0.5 : tipT - dt; if (tip && elT.innerHTML !== tip) elT.innerHTML = tip; elT.classList.toggle('on', tipT > 0); }
function hud(cmd, dt) {
  if (mode !== 'spiel') return;
  $('#hud').classList.toggle('see', inSee()); karteT -= dt; $('#karte').classList.toggle('on', karteT > 0 && wartet0()); $('#stand').classList.toggle('on', karteT <= 0 && wartet0()); if (inSee()) return hudSee(dt);
  // Tempo im Wasser, nicht über Grund: allein die Welle trägt einen mit 29 km/h, da sähe man vom Bremsen kaum etwas
  const s = surfer; shown += ((gross ? s.kmh : s.w * 3.6) - shown) * (1 - Math.exp(-dt * 8)); elS.textContent = Math.round(shown);
  elG.style.opacity = clamp(1.3 - s.pumpAge); if (s.pumpAge < 0.05) elG.textContent = `+${(s.lastPump * 3.6).toFixed(1)}`;
  const nah = s.f.s / wave.Z; const auf = clamp((3 - nah) / 36) * 100; elI.style.left = (wave.seite < 0 ? 100 - auf : auf) + '%';
  let tip = '', fertig = false; if (gross && wartet0()) { elN.textContent = ''; return zeige(gross.hinweis(lauf, hints), dt); }
  const next = wave.ahead(s.z), hier = wave.idAt(s.z), schluss = wave.machtZu(s.z), drin = schluss || hier === 'hohl' || hier === 'zu', id = schluss || (!drin && next?.closeout) ? 'closeout' : drin ? hier : next?.id, dist = drin ? 0 : next?.dist ?? 99;
  const what = id === 'hohl' ? 'Tube' : id === 'zu' ? 'Rampe' : id === 'closeout' ? 'Closeout' : '';
  elN.textContent = what && dist < (what === 'Closeout' ? 60 : 40) ? (dist < 1 ? t(what) : t('{0} in {1} m', t(what), Math.round(dist))) : ''; elN.classList.toggle('hot', !!what && dist < (what === 'Closeout' ? 20 : 9));
  const eigen = gross && hints ? gross.fahrt(lauf, s, nah) : null;
  if (gross && s.time < 0.15) tipT = 0;      // „Jetzt loslassen“ geht mit dem Loslassen weg
  if (s.event && s.time - s.event.t < (s.event.type === 'abfahrt' ? 2.6 : 1.7)) { tip = toast(s.event); fertig = true; }
  else if (eigen !== null) tip = eigen;
  else if (hints) {
    if (s.air && s.popped) tip = s.v[1] < 1 ? '<kbd>Strg</kbd> zum Landen' : '';
    else if (s.inTube) tip = s.f.s + (s.stufe.bremse && s.stall > 0.5 ? 0.4 * Math.max(0, s.naeher) : 0) > 1.5 ? '<kbd>S</kbd> loslassen, raus aus der Tube' : '';      // wer noch bremst, braucht den Hinweis früher
    else if (!lernen.fertig && !gross && s.time > 0.6 && !(what === 'Closeout' && dist < 20)) tip = lernen.step(dt, s, cmd ?? eingabe);
    else if (what === 'Closeout' && dist < 20) tip = s.nachT > 0 || s.h[0] > 0.6 || s.tief ? '' : dist > 0 || nah < TUNE.tauchS[0] ? 'Gleich macht alles zu: raus, letzter Turn oder durchtauchen' : s.hf > 0.6 ? 'Jetzt herum mit <kbd>D</kbd> + <kbd>S</kbd>' : 'Raus mit <kbd>D</kbd>, an die Lippe mit <kbd>A</kbd>, durchtauchen mit <kbd>Strg</kbd> allein';
    else if (s.dir > 0 && what === 'Rampe' && dist < 9) tip = s.commit > 0.5 && s.hf > 0.6 ? '<kbd>Strg</kbd> an der Kante loslassen' : s.hf > 0.4 && s.climb < 1 ? 'Rampe: tief anfahren mit <kbd>D</kbd> + <kbd>Strg</kbd>' : 'Hoch mit <kbd>A</kbd>, <kbd>Strg</kbd> halten';
    else if (s.dir > 0 && what === 'Tube' && dist < 6) tip = nah < -2 ? 'Tube: geduckt bremsen mit <kbd>Strg</kbd> + <kbd>S</kbd>' : '<kbd>Strg</kbd> ducken';
    else if (s.dir < 0) tip = nah > -11 && !lauf.popT ? 'Jetzt <kbd>S</kbd> + <kbd>A</kbd>' : '';
    else if (nah < -17) tip = 'Zu weit draußen: <kbd>D</kbd> + <kbd>S</kbd> für den Cutback';
    else if (nah > -3.5 && s.time > 3) tip = 'Der Schaum holt dich ein: Tempo machen';
    else if (s.stufe.echt && s.stufe.linie && s.dir > 0 && s.hf < 0.25 && s.time > 1.5 && s.idle > 0.8) tip = 'Zurück in die Wand mit <kbd>A</kbd>, bevor du stehst';
    else if (s.schwer > 0.4) tip = 'Du verlierst Schwung: runter mit <kbd>Strg</kbd>, unten loslassen';
    else if (!gross && s.time < 22 && s.pumpAge > 6) tip = s.v[1] < -0.8 && s.hf > 0.45 ? '<kbd>Strg</kbd> halten' : s.hf < 0.35 && s.crouch > 0.5 ? '<kbd>Strg</kbd> loslassen und <kbd>A</kbd>' : '';
  }
  zeige(tip, dt, fertig);
}

// Im Wasser: wo geht es zum Line-up, was kommt, was ist jetzt zu tun?
const elW = $('#weg span'), elP = $('#weg i'), dreh = (a) => Math.atan2(Math.sin(a), Math.cos(a)), TEXT = { duck: 'Sauberer Duckdive', turtle: 'Turtle Roll', kabbel: 'Drunter durch', klatsch: 'Kabbelwelle ins Gesicht' };
function hudSee(dt) {
  const p = lauf.paddler, L = lauf.lineup, e = p.e, platz = lauf.platz, ziel = platz.e, steig = (wave.sRoh(p.z + 1) - wave.sRoh(p.z - 1)) / 2 * L.jeS, dz = platz.z - p.z, de = platz.e - e, da = Math.abs(dz) < 14 && Math.abs(de) < 7;
  // Pfeil: in welche Richtung paddeln? Am Riff entlang zählt jeder Meter mehrfach
  const vz = dz / 5, w = Math.atan2(vz, de - steig * vz), n = L.kommt(p.x), zeit = n ? Math.max(0, (n.dist - 6) / WAVE.c) : 99, set = n?.welle, strand = Math.cos(p.psi) > 0.3;
  elP.style.transform = `rotate(${(wave.seite * dreh(w - (rig.yaw - Math.PI / 2)) * 57.3).toFixed(0)}deg)`; elP.style.opacity = da ? 0 : 1;
  elW.textContent = da ? t('Im Line-up') : t('Line-up {0} m, {1}', Math.round(Math.hypot(dz, de)), t(p.z < wave.bankEnde - 10 ? (spot?.ort.rinne ? 'du bist in der Rinne' : 'du bist im Kanal') : e > 3 ? 'du bist in der Bruchzone' : e > ziel - 6 * wave.L ? 'du bist an der Bruchlinie' : 'du bist draußen'));
  elN.textContent = zeit < 12 && set ? t('Welle {0} von {1}', set.nr, set.von) + (zeit > 0.5 ? t(' in {0} s', Math.round(zeit)) : '') : ''; elN.classList.toggle('hot', zeit < 4);
  const neu = lauf.meldung, ev = p.event, jetzt = p.time; let tip = '';
  if (neu && wave.time - neu.t < 4) tip = neu.grund;
  else if (ev && jetzt - ev.t < 2.2) tip = ev.text ?? TEXT[ev.type];
  else if (hints && p.zustand !== 'unten') {
    const sDa = n ? L.sVon(n.welle, p.z) + zeit * WAVE.peel : -99, bricht = sDa > -6 * wave.Z;
    if (p.gleitet) tip = wave.wende ? '<kbd>Leertaste</kbd> aufstehen, <kbd>A</kbd> oder <kbd>D</kbd> halten: links oder rechts' : '<kbd>Leertaste</kbd> aufstehen!';
    else if (p.zustand === 'tauchen') tip = p.weg ? '' : p.rolle ? 'Unten bleiben, bis es über dir durch ist' : 'Unten bleiben, bis es über dir durch ist. <kbd>A</kbd> oder <kbd>D</kbd> lenkt';
    else if (zeit < 2.6 && bricht && !strand) tip = zeit < 1.0 ? '<kbd>Strg</kbd> halten: tauchen!' : 'Gleich mit <kbd>Strg</kbd> untertauchen';
    else if (!p.sperre && [0.4, 0.65, 0.9].some((x) => p.kabbel(x))) tip = 'Kabbelwelle: kurz mit <kbd>Strg</kbd> drunter durch';
    else if (da && zeit < 14 && !strand) tip = 'Umdrehen: <kbd>S</kbd> halten und <kbd>A</kbd> oder <kbd>D</kbd>';
    else if (da && strand && zeit < 3.6) tip = '<kbd>A</kbd> <kbd>D</kbd> im Wechsel: anpaddeln!';
    else if (da && strand && wave.wende) tip = 'Links oder rechts? Dreh das Brett dorthin und halte beim Aufstehen <kbd>A</kbd> oder <kbd>D</kbd>';
    else if (da && strand) tip = 'Etwas schräg stellen und warten. <kbd>W</kbd> schaut nach hinten';
    else if (da) tip = 'Warte auf das nächste Set'; else if (wave.gipfel && zeit < 40 && Math.abs(dz) < 45 && Math.abs(de) < 20) tip = 'Die nächste bricht ein Stück daneben, paddel dem Pfeil nach'; else if (wave.rinne && p.z < wave.bankEnde - 8 && e > -20) tip = 'Hier in der Rinne zieht dich die Strömung hinaus'; else if (Math.abs(dz) > 14 && p.w < 0.8) tip = '<kbd>A</kbd> <kbd>D</kbd> im Wechsel paddeln, dem Pfeil nach';
  }
  zeige(tip, dt);
}

// --- Bild, Auflösung passt sich der Grafikleistung an ---
let scale = +(opt.get('skala') || 0.75), frames = 0, fpsT = 0;
const load = { t: 0, n: 0, before: 0, tried: 0, fixed: false, good: 0, max: 1, schlecht: false, ruhig: 0 };
const auto = !opt.has('skala');
function resize() {
  const w = innerWidth, h = innerHeight; if (!w || !h) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * scale); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix(); punkte(camera.fov);
}
function punkte(fov) { spray.mesh.material.uniforms.uPx.value = (renderer.domElement.height / 2) / Math.tan((fov * Math.PI) / 360); }      // Größe der Tropfen im Bild
addEventListener('resize', resize); resize();
addEventListener('beforeunload', (e) => { if (mode === 'spiel' && !opt.has('fenster')) e.preventDefault(); });   // Strg+W aus Versehen: erst nachfragen
// Senkt die Auflösung nur, wenn das wirklich hilft. Ist die Bildrate von außen gedeckelt
// (Energiesparmodus, 30-Hz-Anzeige), bleibt das Bild scharf.
// Die Grafikkarte misst selbst, wie lange sie an einem Bild arbeitet (load.gpu). Nur wo der Browser das nicht kann, wird geraten.
const gl = renderer.getContext(), uhr = gl.getExtension('EXT_disjoint_timer_query_webgl2'); let frage = null;
// Wasser auf der Linse gibt es nur aus den eigenen Augen, nicht von außen, in der Wiederholung oder im Menü
const linseDrauf = () => { if (!film && mode !== 'menu' && !external && !vonAussen) linse.zeichne(); };
function zeichne() {
  const neu = uhr && !frage; if (neu) { frage = gl.createQuery(); gl.beginQuery(uhr.TIME_ELAPSED_EXT, frage); }
  renderer.render(scene, camera); linseDrauf();
  if (neu) gl.endQuery(uhr.TIME_ELAPSED_EXT);
  else if (frage && gl.getQueryParameter(frage, gl.QUERY_RESULT_AVAILABLE)) { const t = gl.getQueryParameter(frage, gl.QUERY_RESULT) / 1e6; if (t > 0 && !gl.getParameter(uhr.GPU_DISJOINT_EXT)) load.roh = t, load.gpu = load.gpu ? load.gpu + (t - load.gpu) * 0.15 : t; gl.deleteQuery(frage); frage = null; }
}
function adapt(ms) {
  if (!auto || document.hidden || load.fixed || linse.nass) return;      // die paar Sekunden mit nasser Linse sollen die Auflösung nicht dauerhaft drücken
  load.t += ms; if (++load.n < 45) return;
  const avg = load.t / load.n; load.t = load.n = 0;
  if (load.gpu) {
    if (avg > 17.6 && load.gpu > 10 && scale > 0.5) { load.max = scale - 0.03; scale = Math.max(0.5, scale * 0.9); load.good = 0; resize(); }
    else if ((mode === 'menu' || inSee()) && avg < 17.5 && load.gpu < 9 && ++load.good > 3 && scale + 0.05 <= load.max) { scale += 0.05; load.good = 0; resize(); }
    return;
  }
  if (load.before) {                                    // hat die letzte Senkung etwas gebracht?
    const helped = avg < load.before * 0.94; load.before = 0;
    if (!helped && ++load.tried >= 2) { scale = load.start; load.fixed = true; resize(); return; }
    if (helped) load.tried = 0;
  }
  if (avg > 19 && !load.schlecht) { load.schlecht = true; return; } if (avg <= 19) load.schlecht = false;      // ein einzelner Ruckler zählt nicht
  if (avg < 17.5 && load.max < 1 && ++load.ruhig >= 12) { load.ruhig = 0; load.max = Math.min(1, load.max + 0.05); } else if (avg >= 17.5) load.ruhig = 0;      // nach etwa 9 s ohne Ruckler darf es wieder schärfer werden
  if (avg > 19 && scale > 0.5) { if (!load.tried) load.start = scale; load.before = avg; load.max = scale - 0.03; scale = Math.max(0.5, scale * 0.88); load.good = 0; resize(); }
  else if ((mode === 'menu' || inSee()) && avg < 17.5 && ++load.good > 3 && scale + 0.05 <= load.max) { scale += 0.05; load.good = 0; resize(); }
}
if (opt.has('fps')) $('#fps').style.display = 'block';
let wartet = 0; const naechstes = () => { wartet ||= requestAnimationFrame(frame); };
function frame(now) {
  wartet = 0; const ms = Math.max(0, now - last);      // der Zeitstempel des Browsers kann vor der eigenen Uhr liegen
  last = now;
  if (ms < 200) { advance(Math.min(ms / 1000, 0.05)); adapt(ms); }
  zeichne();
  frames++; if (now - fpsT > 500) { $('#fps').textContent = `${Math.round((frames * 1000) / (now - fpsT))} fps  ${renderer.domElement.width}x${renderer.domElement.height}`; window.__fps = (frames * 1000) / (now - fpsT); frames = 0; fpsT = now; }
  if (!window.__szurf.manual) naechstes();
}
// Zugriff für Tests: Zeit von Hand weiterdrehen und Einzelbilder ansehen
window.__szurf = {
  manual: false, gross, shared, spiegel, haltungen, board, figur, wertung, rekorde, online, regie, abspieler, sound, filmAn, filmAus, filmZu, wind: windmenu, riesen, get riesig() { return riesig; }, neueForm, pilot, pilotW, lauf, linse, spray, nachbarn, get riff() { return riff; }, wave, surfer, rig, renderer, camera, scene, restart, resize, load, get scale() { return scale; }, get mode() { return mode === 'spiel' ? lauf.modus : mode; }, get film() { return film; }, set aussen(an) { aussen = an; live.neu(); }, input,
  // cmdW: Eingabe im Wasser, ohne Angabe paddelt der Autopilot
  run(sec, cmd, ext, cmdW) { this.manual = true; forcedW = cmdW || null; forced = typeof cmd === 'function' ? cmd : cmd ? () => ({ steer: 0, back: false, crouch: false, ...cmd }) : null; external = ext || null; for (let t = 0; t < sec; t += 1 / 60) advance(1 / 60); renderer.render(scene, camera); linseDrauf(); const s = surfer; return { status: s.status, reason: s.reason, s: +s.f.s.toFixed(1), y: +s.p[1].toFixed(2), w: +s.w.toFixed(1), kmh: +s.kmh.toFixed(0), cut: s.cutbacks }; },
  play() { this.manual = false; forced = forcedW = null; external = null; last = performance.now(); naechstes(); },
};
restart('menu'); last = performance.now(); naechstes(); onlineAn(); if (gast) filmAn({ ...gast.fahrt, note: gast.note, tube: Math.max(0, ...gast.fahrt.manoever.map((m) => (m.art === 'tube' ? m.dur : 0))), auf: Object.assign(gast.auf, { haltung: haltungen.id, wave, brett: boards.board }) });
