import * as THREE from 'three';
import { Wave, SEC_N } from './wave.js';
import { buildProfile, readSim } from './profile.js';
import { Surfer } from './surfer.js';
import { Autopilot } from './autopilot.js';
import { Rig } from './rig.js';
import { Input, lockKeys } from './input.js';
import { Sound } from './audio.js';
import { rippleTexture, foamTexture } from './textures.js';
import { createSky, SUN } from './sky.js';
import { createWater } from './water.js';
import { createBoard } from './board.js';
import { BoardMenu } from './boardmenu.js';
import { Spray, Trail } from './spray.js';
import { ladeWeisswasser, createWhitewater } from './weisswasser.js';
import { clamp, WAVE } from './profile.js';
import { ladeSpot, spotMenue } from './spot.js';
import { createLand, stelleLand } from './land.js';

const $ = (q) => document.querySelector(q), opt = new URLSearchParams(location.search);
const canvas = $('#c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: opt.get('msaa') !== '0', powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(78, 1, 0.08, 4000);
const aniso = Math.min(+(opt.get('aniso') || 2), renderer.capabilities.getMaxAnisotropy());

// ?welle=colab nimmt die simulierte Wellenform, ohne Angabe gilt die von Hand geformte
const sim = opt.get('welle') === 'colab' ? await fetch('welle_colab.bin').then((r) => (r.ok && !r.headers.get('content-type')?.includes('html') ? r.arrayBuffer().then(readSim) : null)).catch(() => null) : null;
if (opt.has('welle') && !sim) console.warn('Keine simulierte Welle gefunden: erst node colab/einlesen.mjs szurf_test.szurf ausführen');
// ?spot=saint-leu fährt den echten Spot, dort kommen die Sektionen aus dem gerechneten Swell
const spot = opt.get('spot') === 'saint-leu' ? await ladeSpot(opt) : null; if (spot) spotMenue(spot, $('#go'));
const wave = spot ? spot.wave : new Wave(buildProfile({ sim })), surfer = new Surfer(wave), pilot = new Autopilot(), input = new Input(), sound = new Sound();
const shared = {
  uT: { value: 0 }, uXt: { value: 0 }, uOz: { value: 0 }, uProg: { value: 0 }, uSun: { value: SUN }, uCoastZ: { value: 0 },
  tFoam: { value: foamTexture(aniso) }, tRip: { value: rippleTexture(aniso) },
  uBoard: { value: new THREE.Vector3() }, uBoardH: { value: new THREE.Vector3(0, 0, -1) }, uSpray: { value: 0 }, uWeiss: { value: 0 },
};
const water = createWater(wave.P, shared), board = createBoard(), spray = new Spray(wave), trail = new Trail(wave, shared);
const sun = new THREE.DirectionalLight(0xffdfb8, 3.0); sun.position.copy(SUN).multiplyScalar(50);
const land = spot && createLand(spot.land, shared); if (land) scene.add(land);
scene.add(createSky(shared, !!spot), water, board, spray.mesh, trail.mesh, sun, new THREE.HemisphereLight(0xbfd8ee, 0x1c5a60, 1.5));
const rig = new Rig(camera, board);
const wwDaten = opt.get('schaum') === 'alt' ? null : await ladeWeisswasser(), schaum = wwDaten && createWhitewater(wwDaten, wave, shared, water.material.uniforms.tS);
if (schaum) { shared.uWeiss.value = 1; scene.add(schaum); spray.sim = schaum.userData.gischt; }

// --- Ablauf ---
let mode = 'menu', oz = 0, acc = 0, last = 0, endT = 0, hints = true, external = null, forced = null;
const DT = 1 / 240;
let secAt = null;
function restart(m, seed) {
  mode = m; wave.reset({ seed: seed ?? Math.floor(Math.random() * 1e6), only: opt.get('nur') }); wave.time = Math.random() * 40; secAt = null; surfer.reset(); pilot.reset(); rig.reset(); trail.reset();
  $('#menu').classList.toggle('off', m !== 'menu'); $('#hud').classList.toggle('on', m === 'ride'); $('#end').classList.remove('on'); $('#wipe').style.opacity = 0;
}
const boards = new BoardMenu($('#boards'), opt.get('brett'), () => mode === 'menu' || mode === 'end', (b) => { surfer.setBoard(b); board.set(b); if (mode === 'menu') restart('menu'); else endText(); });
surfer.setBoard(boards.board); board.set(boards.board);
async function go() { if (mode !== 'menu') return; sound.start(); restart('ride'); if (!opt.has('fenster')) lockKeys(); }
$('#menu').addEventListener('click', go); $('#andere').addEventListener('click', (e) => e.stopPropagation()); if (spot) { $('#andere').href = '?'; $('#andere').textContent = 'Zurück zur Übungswelle'; }
input.on.Enter = () => (mode === 'menu' ? go() : mode === 'end' && restart('ride'));
input.on.KeyR = () => mode !== 'menu' && restart('ride');
input.on.Space = () => mode === 'end' && endT > 1.2 && restart('ride');
input.on.KeyH = () => { hints = !hints; };
input.on.KeyM = () => { sound.mute = !sound.mute; };
input.on.KeyP = () => { if (mode === 'ride') { mode = 'pause'; end('Pause', '<kbd>P</kbd> weiter'); } else if (mode === 'pause') { mode = 'ride'; $('#end').classList.remove('on'); } };
input.on.blur = () => mode === 'ride' && !opt.has('fenster') && input.on.KeyP();
function endText() { end(surfer.reason, `${summary()}<br><br><kbd>R</kbd> nächste Welle<br><br>${boards.hint()}`); }
function end(title, text) { $('#end b').textContent = title; $('#end span').innerHTML = text; $('#end').classList.add('on'); }

function advance(dt) {
  if (mode === 'pause') return;
  const cmd = forced ? forced(surfer) : mode === 'menu' || opt.has('auto') ? pilot.read(surfer, dt) : input.read();
  acc = Math.min(acc + dt, 0.06);
  while (acc >= DT) { acc -= DT; wave.step(DT); surfer.step(DT, cmd); }
  if (surfer.status === 'wipeout') {
    if (mode === 'menu') { restart('menu'); return; }
    if (mode === 'ride') { mode = 'end'; endT = 0; }
    endT += dt; $('#wipe').style.opacity = clamp((endT - 0.25) * 2.2);
    if (endT > 0.9 && !$('#end').classList.contains('on')) endText();
  }
  if (spot && surfer.z < wave.ende && surfer.status === 'ride') {
    if (mode === 'menu') { restart('menu'); return; }
    if (mode === 'ride') { mode = 'end'; endT = 0; end('Im Pass angekommen', `${summary()}<br><br><kbd>R</kbd> nächste Welle`); }
    endT += dt;
  }
  oz = Math.round(surfer.z / 64) * 64;
  rig.update(dt, surfer, cmd, oz, wave.time, external);
  spray.update(dt, surfer, oz); trail.update(dt, surfer, oz);
  shared.uT.value = wave.time; shared.uXt.value = WAVE.c * wave.time; shared.uOz.value = oz; shared.uProg.value = wave.prog; shared.uCoastZ.value = surfer.z;
  if (land) stelleLand(land, spot.land, wave, surfer.z, oz);
  if (secAt !== oz) { secAt = oz; const t = water.material.uniforms.tS.value; wave.fill(oz, t.image.data); t.needsUpdate = true; }
  shared.uBoard.value.set(surfer.p[0], surfer.p[1], surfer.p[2] - oz); shared.uBoardH.value.fromArray(surfer.h);
  shared.uSpray.value = surfer.air ? 0 : clamp(Math.abs(surfer.side) / 16);
  water.material.uniforms.uGridZ.value = camera.position.z; schaum?.userData.update(oz);
  hud(cmd, dt);
  sound.update(surfer, rig.yaw, mode === 'ride' || mode === 'end');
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
function hud(cmd, dt) {
  if (mode !== 'ride') return;
  const s = surfer; shown += (s.kmh - shown) * (1 - Math.exp(-dt * 8)); elS.textContent = Math.round(shown);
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
    else if (s.time < 22 && s.pumpAge > 6) tip = s.v[1] < -0.8 && s.hf > 0.45 ? '<kbd>Strg</kbd> halten' : s.hf < 0.35 && s.crouch > 0.5 ? '<kbd>Strg</kbd> loslassen und <kbd>A</kbd>' : '';
  }
  tipT = tip ? 0.5 : tipT - dt;
  if (tip && elT.innerHTML !== tip) elT.innerHTML = tip;
  elT.classList.toggle('on', tipT > 0);
}

// --- Bild, Auflösung passt sich der Grafikleistung an ---
let scale = +(opt.get('skala') || 0.75), frames = 0, fpsT = 0;
const load = { t: 0, n: 0, before: 0, tried: 0, fixed: false, good: 0, max: 1 };
const auto = !opt.has('skala');
function resize() {
  const w = innerWidth, h = innerHeight; if (!w || !h) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * scale); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  spray.mesh.material.uniforms.uPx.value = (renderer.domElement.height / 2) / Math.tan((camera.fov * Math.PI) / 360);
}
addEventListener('resize', resize); resize();
addEventListener('beforeunload', (e) => { if (mode === 'ride' && !opt.has('fenster')) e.preventDefault(); });   // Strg+W aus Versehen: erst nachfragen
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
    else if (mode !== 'ride' && avg < 17.5 && load.gpu < 9 && ++load.good > 3 && scale + 0.05 <= load.max) { scale += 0.05; load.good = 0; resize(); }
    return;
  }
  if (load.before) {                                    // hat die letzte Senkung etwas gebracht?
    const helped = avg < load.before * 0.94; load.before = 0;
    if (!helped && ++load.tried >= 2) { scale = load.start; load.fixed = true; resize(); return; }
    if (helped) load.tried = 0;
  }
  if (avg > 19 && scale > 0.5) { if (!load.tried) load.start = scale; load.before = avg; load.max = scale - 0.03; scale = Math.max(0.5, scale * 0.88); load.good = 0; resize(); }
  else if (mode !== 'ride' && avg < 17.5 && ++load.good > 3 && scale + 0.05 <= load.max) { scale += 0.05; load.good = 0; resize(); }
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
  manual: false, pilot, wave, surfer, rig, renderer, camera, scene, restart, resize, load, get scale() { return scale; }, get mode() { return mode; }, input,
  run(sec, cmd, ext) { this.manual = true; forced = typeof cmd === 'function' ? cmd : cmd ? () => ({ steer: 0, back: false, crouch: false, ...cmd }) : null; external = ext || null; for (let t = 0; t < sec; t += 1 / 60) advance(1 / 60); renderer.render(scene, camera); const s = surfer; return { status: s.status, reason: s.reason, s: +s.f.s.toFixed(1), y: +s.p[1].toFixed(2), w: +s.w.toFixed(1), kmh: +s.kmh.toFixed(0), cut: s.cutbacks }; },
  play() { this.manual = false; forced = null; external = null; last = performance.now(); requestAnimationFrame(frame); },
};
restart('menu'); requestAnimationFrame((t) => { last = t; frame(t); });
