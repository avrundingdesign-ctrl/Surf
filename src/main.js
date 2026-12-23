import * as THREE from 'three';
import { Wave, SEC_N } from './wave.js';
import { buildProfile, readSim } from './profile.js';
import { Surfer } from './surfer.js';
import { Autopilot, PaddelPilot } from './autopilot.js';
import { Ablauf } from './ablauf.js';
import { Rig } from './rig.js';
import { Input, lockKeys } from './input.js';
import { Sound } from './audio.js';
import { rippleTexture, foamTexture } from './textures.js';
import { createSky, SUN } from './sky.js';
import { createWater, createNachbarn } from './water.js';
import { createBoard } from './board.js';
import { BoardMenu, StufenMenu } from './boardmenu.js';
import { STUFEN } from './stufen.js';
import { Spray, Trail } from './spray.js';
import { ladeWeisswasser, createWhitewater } from './weisswasser.js';
import { clamp, TYPES, WAVE } from './profile.js';
import { ladeSpot, sonneZurWelle, spotMenue } from './spot.js';
import { createLand, stelleLand } from './land.js';
import { windUniforms, fuelleUniforms } from './wind.js';
import { WindMenu, windWunsch } from './windmenu.js';
import { ladeFigur } from './figur.js'; import { Eintauchen } from './eintauchen.js';

const $ = (q) => document.querySelector(q), opt = new URLSearchParams(location.search);
const canvas = $('#c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: opt.get('msaa') !== '0', powerPreference: 'high-performance', stencil: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(78, 1, 0.08, 4000);
const aniso = Math.min(+(opt.get('aniso') || 2), renderer.capabilities.getMaxAnisotropy());

// ?welle=colab nimmt die simulierte Wellenform, ohne Angabe gilt die von Hand geformte
const sim = opt.get('welle') === 'colab' ? await fetch('welle_colab.bin').then((r) => (r.ok && !r.headers.get('content-type')?.includes('html') ? r.arrayBuffer().then(readSim) : null)).catch(() => null) : null;
if (opt.has('welle') && !sim) console.warn('Keine simulierte Welle gefunden: erst node colab/einlesen.mjs szurf_test.szurf ausführen');
// ?spot=saint-leu und ?spot=pipeline fahren einen echten Spot, dort kommen die Sektionen aus dem gerechneten Swell
const spot = await ladeSpot(opt); if (spot) spotMenue(spot, $('#go')); if (spot?.ort.sonne) SUN.fromArray(sonneZurWelle(spot.ort.sonne, spot.swell));
const wave = spot ? spot.wave : new Wave(buildProfile({ sim })), surfer = new Surfer(wave), pilot = new Autopilot(), pilotW = new PaddelPilot({ weg: opt.get('weg') ?? 'innen' }), input = new Input(), sound = new Sound();
const shared = {
  uT: { value: 0 }, uXt: { value: 0 }, uOz: { value: 0 }, uProg: { value: 0 }, uEnde: { value: -1e6 }, uSee: { value: 0 }, uNah: { value: 0 }, uUnter: { value: 0 }, uSun: { value: SUN }, uCoastZ: { value: 0 },
  tFoam: { value: foamTexture(aniso) }, tRip: { value: rippleTexture(aniso) },
  uBoard: { value: new THREE.Vector3() }, uBoardH: { value: new THREE.Vector3(0, 0, -1) }, uSpray: { value: 0 }, uWeiss: { value: 0 }, uHand: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, ...windUniforms(wave.wind),
};
const water = createWater(wave.P, shared), nachbarn = createNachbarn(wave.P, water), board = createBoard(), spray = new Spray(wave), trail = new Trail(wave, shared);
const sun = new THREE.DirectionalLight(0xffdfb8, 3.0); sun.position.copy(SUN).multiplyScalar(50);
const land = spot && createLand(spot.land, shared, spot.ort); if (land) scene.add(land);
scene.add(createSky(shared, !!spot), water, nachbarn, board, spray.mesh, trail.mesh, sun, new THREE.HemisphereLight(0xbfd8ee, 0x1c5a60, 1.5));
const rig = new Rig(camera, board); rig.maus = input.maus;
// Der Körper des Surfers. ?figur=aus lässt ihn weg, ohne die Datei läuft das Spiel wie früher
const figur = opt.get('figur') === 'aus' ? null : await ladeFigur(shared); if (figur) {
  scene.add(figur, sun.target); figur.userData.kopf(false);
  // Schatten nur für Figur und Brett: ein kleines Bild, das mitfährt
  if (opt.get('schatten') !== 'aus') { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); const c = sun.shadow.camera; c.left = c.bottom = -1.5; c.right = c.top = 1.5; c.near = 0.5; c.far = 9; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.006; sun.shadow.radius = 2.5; }
}
const nass = new Eintauchen(spray, shared.uHand.value);
const wwDaten = opt.get('schaum') === 'alt' ? null : await ladeWeisswasser(), schaum = wwDaten && createWhitewater(wwDaten, wave, shared, water.material.uniforms.tS);
if (schaum) { shared.uWeiss.value = 1; scene.add(schaum); spray.sim = schaum.userData.gischt; }
{ const m = water.material, [loch, fleck] = water.userData.stoffe; for (const k of [loch, m]) { water.material = k; fleck.visible = nachbarn.children[0].visible = k === loch; renderer.compile(scene, camera); } }      // alles vorab übersetzen, sonst hakt es beim ersten Paddeln

// --- Wind ---
// Wasser, Gischt und Physik lesen wave.wind direkt. Die Form der Welle steckt in der Tabelle, die wird neu gebaut, sobald der Regler zur Ruhe kommt
const wind = wave.wind, formWert = () => `${wind.ablandig.toFixed(2)} ${wind.auflandig.toFixed(2)}`; let formNun = '0.00 0.00', formT = 0;
function neueForm() {
  if (formWert() === formNun) return; formNun = formWert(); const typen = spot ? spot.typen(wind) : TYPES.map((T) => wind.formen(T)), P = buildProfile({ sim, typen });
  wave.form(P); water.userData.tabelle(P); schaum?.userData.formen(typen);
}
function windNeu() { fuelleUniforms(shared, wind); clearTimeout(formT); formT = setTimeout(neueForm, 180); }
const windmenu = new WindMenu(wind, { lauf: spot ? wave.lauf(wave.ende / 2) : null, wunsch: windWunsch(opt), onChange: windNeu }), windPlatz = () => ($('#spot') ? $('#spot').append(windmenu.el) : $('#boards').before(windmenu.el));
windPlatz(); fuelleUniforms(shared, wind); neueForm();

// --- Ablauf ---
// mode: menu, spiel, pause. Was der Surfer gerade tut, steht in lauf.modus (paddeln, ride)
const LAENGE = 260;                                             // Übungswelle, m
let mode = 'menu', oz = 0, acc = 0, last = 0, hints = true, external = null, forced = null, forcedW = null, landE = 0, secAt = null, teppich = 0;
const DT = 1 / 240, lauf = new Ablauf(wave, surfer), inSee = () => lauf.modus === 'paddeln';
// Die Schwierigkeit gilt ab dem nächsten Start im Line-up, denn die Welle selbst ändert sich mit. Das Startbild fährt immer leicht
const stufen = new StufenMenu($('#stufen'), opt.get('stufe'), () => mode === 'menu' || mode === 'pause', () => mode === 'pause' && pause(), !!spot);
// m: menu = Autopilot auf der Welle, paddeln = im Line-up, ride = gleich stehend auf der Welle (für die Werkzeuge)
function restart(m, seed = Math.floor(Math.random() * 1e6)) {
  const stufe = m === 'menu' ? STUFEN.leicht : stufen.stufe; surfer.setStufe(stufe);
  mode = m === 'menu' ? 'menu' : 'spiel'; wave.reset({ seed, only: opt.get('nur'), laenge: LAENGE, tempo: stufe.tempo }); wave.time = Math.random() * 40; secAt = null;
  m === 'paddeln' ? lauf.start({ seed }) : lauf.stehend({ seed }); pilot.reset(); pilotW.reset(); rig.reset(); trail.reset(); figur?.userData.neu(); landE = null;
  if (m === 'menu') windPlatz(); $('#menu').classList.toggle('off', m !== 'menu'); $('#hud').classList.toggle('on', m !== 'menu'); $('#end').classList.remove('on'); $('#wipe').style.opacity = 0;
}
function stelleBrett(b) { board.set(b); if (figur) { board.traverse((o) => { o.castShadow = o.receiveShadow = true; }); figur.userData.setBrett(b); figur.userData.unterBrett(board); } }
// Körper ein- und ausblenden: im Menü oder mit K, die Wahl bleibt gespeichert. Aus kostet er auch keine Rechenzeit
function koerperAn(an) { figur.userData.zeigen(an); sun.shadow.intensity = an ? 1 : 0; renderer.shadowMap.autoUpdate = an; const k = $('#koerper'); k.hidden = false; k.textContent = `Körper: ${an ? 'an' : 'aus'}`; k.setAttribute('aria-pressed', an); try { localStorage.setItem('szurf.koerper', an ? 'an' : 'aus'); } catch { /* gesperrter Speicher */ } }
if (figur) { let an = true; try { an = localStorage.getItem('szurf.koerper') !== 'aus'; } catch { /* siehe oben */ } koerperAn(an); $('#koerper').addEventListener('click', (e) => { e.stopPropagation(); koerperAn(!figur.userData.an); e.currentTarget.blur(); }); }
const boards = new BoardMenu($('#boards'), opt.get('brett'), () => mode === 'menu' || mode === 'pause', (b) => { lauf.setBoard(b); stelleBrett(b); if (mode === 'menu') restart('menu'); else pause(); });
lauf.setBoard(boards.board); stelleBrett(boards.board);
async function go() { if (mode !== 'menu') return; sound.start(); restart('paddeln'); if (!opt.has('fenster')) lockKeys(); }
$('#menu').addEventListener('click', go); $('#andere').addEventListener('click', (e) => e.stopPropagation()); $(`#andere a[href="${spot ? '?spot=' + opt.get('spot') : '?'}"]`).className = 'an';
input.on.Enter = () => mode === 'menu' && go();
input.on.KeyR = () => mode !== 'menu' && restart('paddeln');
input.on.KeyH = () => { hints = !hints; };
input.on.KeyK = () => { if (!figur) return; koerperAn(!figur.userData.an); if (mode === 'spiel') { elT.textContent = figur.userData.an ? 'Körper an' : 'Körper aus'; elT.classList.add('on'); tipT = 1.4; } };
input.on.KeyM = () => { sound.mute = !sound.mute; };
input.on.KeyP = () => { if (mode === 'spiel') { mode = 'pause'; pause(); } else if (mode === 'pause') { mode = 'spiel'; $('#end').classList.remove('on'); } };
input.on.blur = () => mode === 'spiel' && !opt.has('fenster') && input.on.KeyP();
function pause() { tipT = 0; elT.classList.remove('on'); end('Pause', `<kbd>P</kbd> weiter &nbsp; <kbd>R</kbd> zurück ins Line-up<br><br>${boards.hint()}<br><br>${stufen.hint()}${surfer.stufe === stufen.stufe ? '' : '<br><small>gilt ab dem Line-up, <kbd>R</kbd></small>'}`); $('#end').append(windmenu.el); }
function end(title, text) { $('#end b').textContent = title; $('#end span').innerHTML = text; $('#end').classList.add('on'); }

function advance(dt) {
  if (mode === 'pause') return;
  const selbst = mode === 'menu' || opt.has('auto'), taste = input.paddeln(), cmdW = forcedW ?? (selbst || forced ? () => pilotW.read(lauf.paddler, DT) : () => taste);
  const cmd = inSee() ? null : forced ? forced(surfer) : selbst ? pilot.read(surfer, dt) : input.read(), vorher = lauf.modus;
  acc = Math.min(acc + dt, 0.06);
  while (acc >= DT) { acc -= DT; lauf.step(DT, cmdW, () => cmd ?? input.read()); }
  const see = inSee(), wer = lauf.wer; if (lauf.modus !== vorher) { pilot.reset(); pilotW.reset(); if (!see) trail.reset(); }
  if (mode === 'menu' && see) { restart('menu'); return; }
  // Schaumteppich: die alte Welle nimmt ihn beim Wechsel nicht mit, er löst sich langsam auf
  const rest = water.material.uniforms.uRest; rest.value *= Math.exp(-dt / 2.5); if (lauf.sprung) rest.value = Math.max(rest.value, teppich); teppich = see ? lauf.paddler.teppich() : 0;
  shared.uSee.value += ((see ? 1 : 0) - shared.uSee.value) * (1 - Math.exp(-dt / 0.4)); rig.see = shared.uSee.value;
  if (lauf.sprung) { spray.schieben(lauf.sprung); rig.schieben(lauf.sprung); trail.reset(); lauf.sprung = 0; }
  oz = Math.round(wer.z / 64) * 64;
  // Das Muster von Schaum und Riffeln klebt am Wasser, auch wenn die Bezugswelle wechselt oder der Weg gerafft wird
  const m = lauf.muster, e = see ? lauf.paddler.e : wer.p[0]; landE = landE === null ? e : landE + (e - landE) * (1 - Math.exp(-dt / 1.5));
  if (see) rig.paddeln(dt, lauf.paddler, cmdW === forcedW || selbst || forced ? {} : taste, oz, wave.time, m); else rig.update(dt, surfer, cmd ?? input.read(), oz, wave.time, external, m);
  if (figur) { figur.userData.kopf(!!external); figur.userData.update(dt, see, surfer, lauf.paddler, rig, wave.time); const e = board.matrix.elements; sun.target.position.set(e[12], e[13] + 0.6, e[14]); sun.position.copy(SUN).multiplyScalar(5).add(sun.target.position); }
  nass.update(dt, figur && see && figur.visible ? figur.userData.koerper : null, rig, m, oz);
  spray.update(dt, wer, oz); trail.update(dt, wer, oz);
  shared.uT.value = wave.time; shared.uXt.value = m[0]; shared.uOz.value = oz + m[1]; shared.uProg.value = wave.prog; shared.uEnde.value = Math.max(wave.ende, -1e6) - oz; shared.uCoastZ.value = wer.z; if (schaum) schaum.userData.mz = m[1];
  if (land) stelleLand(land, spot.land, wave, wer.z, oz, wer.p[0] - landE);
  if (secAt !== oz) { secAt = oz; const t = water.material.uniforms.tS.value; wave.fill(oz, t.image.data); t.needsUpdate = true; }
  shared.uBoard.value.set(wer.p[0], wer.p[1], wer.p[2] - oz); shared.uBoardH.value.fromArray(wer.h);
  water.userData.see(see || shared.uSee.value > 0.02, wer.p[0], wave.sAt(wer.z), wave.typeAt(wer.z));
  shared.uUnter.value = see ? rig.unter : 0;
  shared.uSpray.value = wer.air ? 0 : clamp(Math.abs(wer.side) / 16);
  water.material.uniforms.uGridZ.value = camera.position.z; schaum?.userData.update(oz); nachbarn.userData.update(see ? lauf.lineup.nachbarn(wer.x) : []);
  $('#wipe').style.opacity = see ? Math.max(0.86 * clamp((lauf.paddler.tief - 0.35) * 2.2), 0.42 * clamp(lauf.paddler.nass) ** 2) : 0;
  hud(cmd, dt);
  sound.update(wer, rig.yaw, mode === 'spiel');
}

const sec = (t) => t.toFixed(1).replace('.', ',') + ' s', many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function summary() {
  const s = surfer, a = [Math.round(s.time) + ' Sekunden'];
  if (s.cutbacks) a.push(many(s.cutbacks, 'Cutback')); if (s.airs) a.push(many(s.airs, 'Air')); if (s.tubeBest) a.push('Tube ' + sec(s.tubeBest));
  return a.join(', ');
}
function toast(e) { return e.type === 'slide' ? 'Tailslide' : e.type === 'tube' ? `Tube, ${sec(e.dur)}` : e.type === 'air' ? (e.deg >= 180 ? `Air ${e.deg}` : `Air, ${sec(e.dur)}`) : 'Cutback'; }
const elN = $('#next'), elS = $('#speed span'), elG = $('#gain'), elI = $('#line i'), elT = $('#tip');
let shown = 0, tipT = 0;
function zeige(tip, dt) { tipT = tip ? 0.5 : tipT - dt; if (tip && elT.innerHTML !== tip) elT.innerHTML = tip; elT.classList.toggle('on', tipT > 0); }
function hud(cmd, dt) {
  if (mode !== 'spiel') return;
  $('#hud').classList.toggle('see', inSee()); if (inSee()) return hudSee(dt);
  // Tempo im Wasser, nicht über Grund: allein die Welle trägt einen mit 29 km/h, da sähe man vom Bremsen kaum etwas
  const s = surfer; shown += (s.w * 3.6 - shown) * (1 - Math.exp(-dt * 8)); elS.textContent = Math.round(shown);
  elG.style.opacity = clamp(1.3 - s.pumpAge); if (s.pumpAge < 0.05) elG.textContent = `+${(s.lastPump * 3.6).toFixed(1)}`;
  elI.style.left = clamp((3 - s.f.s) / 36) * 100 + '%';
  let tip = '';
  const next = wave.ahead(s.z), hier = wave.idAt(s.z), drin = hier === 'hohl' || hier === 'zu', id = drin ? hier : next?.id, dist = drin ? 0 : next?.dist ?? 99;
  const what = id === 'hohl' ? 'Tube' : id === 'zu' ? 'Rampe' : '';
  elN.textContent = what && dist < 40 ? (dist < 1 ? what : `${what} in ${Math.round(dist)} m`) : ''; elN.classList.toggle('hot', !!what && dist < 9);
  if (s.event && s.time - s.event.t < 1.7) tip = toast(s.event);
  else if (hints) {
    if (s.air && s.popped) tip = s.v[1] < 1 ? '<kbd>Strg</kbd> zum Landen' : '';
    else if (s.inTube) tip = s.f.s > 1.5 ? '<kbd>S</kbd> loslassen, raus aus der Tube' : '';
    else if (s.dir > 0 && what === 'Rampe' && dist < 9) tip = s.commit > 0.5 && s.hf > 0.6 ? '<kbd>Strg</kbd> an der Kante loslassen' : s.hf > 0.4 && s.climb < 1 ? 'Rampe: tief anfahren mit <kbd>D</kbd> + <kbd>Strg</kbd>' : 'Hoch mit <kbd>A</kbd>, <kbd>Strg</kbd> halten';
    else if (s.dir > 0 && what === 'Tube' && dist < 6) tip = s.f.s < -2 ? 'Tube: geduckt bremsen mit <kbd>Strg</kbd> + <kbd>S</kbd>' : '<kbd>Strg</kbd> ducken';
    else if (s.dir < 0) tip = s.f.s > -11 ? 'Jetzt <kbd>S</kbd> + <kbd>A</kbd>' : '';
    else if (s.f.s < -17) tip = 'Zu weit draußen: <kbd>D</kbd> + <kbd>S</kbd> für den Cutback';
    else if (s.f.s > -3.5 && s.time > 3) tip = 'Der Schaum holt dich ein: Tempo machen';
    else if (s.stufe.echt && s.stufe.linie && s.dir > 0 && s.hf < 0.25 && s.time > 1.5 && s.idle > 0.8) tip = 'Zurück in die Wand mit <kbd>A</kbd>, bevor du stehst';
    else if (s.schwer > 0.4) tip = 'Du verlierst Schwung: runter mit <kbd>Strg</kbd>, unten loslassen';
    else if (s.time < 22 && s.pumpAge > 6) tip = s.v[1] < -0.8 && s.hf > 0.45 ? '<kbd>Strg</kbd> halten' : s.hf < 0.35 && s.crouch > 0.5 ? '<kbd>Strg</kbd> loslassen und <kbd>A</kbd>' : '';
  }
  zeige(tip, dt);
}

// Im Wasser: wo geht es zum Line-up, was kommt, was ist jetzt zu tun?
const elW = $('#weg span'), elP = $('#weg i'), dreh = (a) => Math.atan2(Math.sin(a), Math.cos(a)), TEXT = { duck: 'Sauberer Duckdive', turtle: 'Turtle Roll', kabbel: 'Drunter durch', klatsch: 'Kabbelwelle ins Gesicht' };
function hudSee(dt) {
  const p = lauf.paddler, L = lauf.lineup, e = p.e, ziel = lauf.eStart, steig = (wave.sRoh(p.z + 1) - wave.sRoh(p.z - 1)) / 2 * L.jeS, dz = -3 - p.z, de = ziel - e, da = Math.abs(dz) < 14 && Math.abs(de) < 7;
  // Pfeil: in welche Richtung paddeln? Am Riff entlang zählt jeder Meter mehrfach
  const vz = dz / 5, w = Math.atan2(vz, de - steig * vz), n = L.kommt(p.x), zeit = n ? Math.max(0, (n.dist - 6) / WAVE.c) : 99, set = n?.welle, strand = Math.cos(p.psi) > 0.3;
  elP.style.transform = `rotate(${(dreh(w - (rig.yaw - Math.PI / 2)) * 57.3).toFixed(0)}deg)`; elP.style.opacity = da ? 0 : 1;
  elW.textContent = da ? 'Im Line-up' : `Line-up ${Math.round(Math.hypot(dz, de))} m, ${p.z < wave.ende - 10 ? 'du bist im Kanal' : e > 3 ? 'du bist in der Bruchzone' : e > ziel - 6 ? 'du bist an der Bruchlinie' : 'du bist draußen'}`;
  elN.textContent = zeit < 12 && set ? `Welle ${set.nr} von ${set.von}${zeit > 0.5 ? ` in ${Math.round(zeit)} s` : ''}` : ''; elN.classList.toggle('hot', zeit < 4);
  const neu = lauf.meldung, ev = p.event, jetzt = p.time; let tip = '';
  if (neu && wave.time - neu.t < 4) tip = `${neu.grund}<br><small>${summary()}</small>`;
  else if (ev && jetzt - ev.t < 2.2) tip = ev.text ?? TEXT[ev.type];
  else if (hints && p.zustand !== 'unten') {
    const sDa = n ? L.sVon(n.welle, p.z) + zeit * WAVE.peel : -99, bricht = sDa > -6;
    if (p.gleitet) tip = '<kbd>Leertaste</kbd> aufstehen!';
    else if (p.zustand === 'tauchen') tip = p.weg ? '' : 'Unten bleiben, bis es über dir durch ist';
    else if (zeit < 2.6 && bricht && !strand) tip = zeit < 1.0 ? '<kbd>Strg</kbd> halten: tauchen!' : 'Gleich mit <kbd>Strg</kbd> untertauchen';
    else if (!p.sperre && [0.4, 0.65, 0.9].some((t) => p.kabbel(t))) tip = 'Kabbelwelle: kurz mit <kbd>Strg</kbd> drunter durch';
    else if (da && zeit < 14 && !strand) tip = 'Umdrehen: <kbd>S</kbd> halten und <kbd>A</kbd> oder <kbd>D</kbd>';
    else if (da && strand && zeit < 3.6) tip = '<kbd>A</kbd> <kbd>D</kbd> im Wechsel: anpaddeln!';
    else if (da && strand) tip = 'Etwas schräg stellen und warten. <kbd>W</kbd> schaut nach hinten';
    else if (da) tip = 'Warte auf das nächste Set'; else if (Math.abs(dz) > 14 && p.w < 0.8) tip = '<kbd>A</kbd> <kbd>D</kbd> im Wechsel paddeln, dem Pfeil nach';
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
  camera.aspect = w / h; camera.updateProjectionMatrix();
  spray.mesh.material.uniforms.uPx.value = (renderer.domElement.height / 2) / Math.tan((camera.fov * Math.PI) / 360);
}
addEventListener('resize', resize); resize();
addEventListener('beforeunload', (e) => { if (mode === 'spiel' && !opt.has('fenster')) e.preventDefault(); });   // Strg+W aus Versehen: erst nachfragen
// Senkt die Auflösung nur, wenn das wirklich hilft. Ist die Bildrate von außen gedeckelt
// (Energiesparmodus, 30-Hz-Anzeige), bleibt das Bild scharf.
// Die Grafikkarte misst selbst, wie lange sie an einem Bild arbeitet (load.gpu). Nur wo der Browser das nicht kann, wird geraten.
const gl = renderer.getContext(), uhr = gl.getExtension('EXT_disjoint_timer_query_webgl2'); let frage = null;
function zeichne() {
  const neu = uhr && !frage; if (neu) { frage = gl.createQuery(); gl.beginQuery(uhr.TIME_ELAPSED_EXT, frage); }
  renderer.render(scene, camera);
  if (neu) gl.endQuery(uhr.TIME_ELAPSED_EXT);
  else if (frage && gl.getQueryParameter(frage, gl.QUERY_RESULT_AVAILABLE)) { const t = gl.getQueryParameter(frage, gl.QUERY_RESULT) / 1e6; if (t > 0 && !gl.getParameter(uhr.GPU_DISJOINT_EXT)) load.gpu = load.gpu ? load.gpu + (t - load.gpu) * 0.15 : t; gl.deleteQuery(frage); frage = null; }
}
function adapt(ms) {
  if (!auto || document.hidden || load.fixed) return;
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
function frame(now) {
  const ms = now - last; last = now;
  if (ms < 200) { advance(Math.min(ms / 1000, 0.05)); adapt(ms); }
  zeichne();
  frames++; if (now - fpsT > 500) { $('#fps').textContent = `${Math.round((frames * 1000) / (now - fpsT))} fps  ${renderer.domElement.width}x${renderer.domElement.height}`; window.__fps = (frames * 1000) / (now - fpsT); frames = 0; fpsT = now; }
  if (!window.__szurf.manual) requestAnimationFrame(frame);
}
// Zugriff für Tests: Zeit von Hand weiterdrehen und Einzelbilder ansehen
window.__szurf = {
  manual: false, shared, figur, wind: windmenu, neueForm, pilot, pilotW, lauf, spray, nachbarn, wave, surfer, rig, renderer, camera, scene, restart, resize, load, get scale() { return scale; }, get mode() { return mode === 'spiel' ? lauf.modus : mode; }, input,
  // cmdW: Eingabe im Wasser, ohne Angabe paddelt der Autopilot
  run(sec, cmd, ext, cmdW) { this.manual = true; forcedW = cmdW || null; forced = typeof cmd === 'function' ? cmd : cmd ? () => ({ steer: 0, back: false, crouch: false, ...cmd }) : null; external = ext || null; for (let t = 0; t < sec; t += 1 / 60) advance(1 / 60); renderer.render(scene, camera); const s = surfer; return { status: s.status, reason: s.reason, s: +s.f.s.toFixed(1), y: +s.p[1].toFixed(2), w: +s.w.toFixed(1), kmh: +s.kmh.toFixed(0), cut: s.cutbacks }; },
  play() { this.manual = false; forced = forcedW = null; external = null; last = performance.now(); requestAnimationFrame(frame); },
};
restart('menu'); requestAnimationFrame((t) => { last = t; frame(t); });
