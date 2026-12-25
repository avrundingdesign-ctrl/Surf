// Macht Bilder vom laufenden Spiel: node werkzeug/bilder.mjs <art> <ziel ohne Endung> ["query"] [ansichten]
//   welle     feste Kameras an der Bruchstelle: vorn, schraeg, nah, oben, hinten
//   fahrt     aus Sicht des Surfers im Cutback und beim Blick zurück
//   tube      aus der Tube nach vorn und zurück
//   paddel    ein Kreislauf im Wasser: warten, anpaddeln, aufstehen, Rückweg, Duckdive, dazu je ein Bild vor und nach dem Wechsel der Bezugswelle
//   uebergang Stellen, an denen zwei Sektionen ineinander übergehen
//   kueste    Blick zum Land am echten Spot, z. B. bilder.mjs kueste bild "spot=pipeline": strand, entlang, nah, totale, augen, lineup. Mit "folge" als Ansicht sechs Bilder kurz nacheinander beim Vorbeifahren
// Beispiel: node werkzeug/bilder.mjs welle bild "nur=weich" vorn,nah     (nur=hohl|steil|zu|weich hält eine Sektion fest)
import { chrome, FREI, SPIEL } from './chrome.mjs';
const [, , art = 'welle', ziel = 'bild', q = '', only = ''] = process.argv, AUS = `document.querySelectorAll('#hud,#tip,#end').forEach((e) => (e.style.display = 'none'));`;
const SICHT = { vorn: [[17, 2.2, 6], [4, 1.2, 6]], schraeg: [[13, 2.0, -7], [3.5, 1.2, 6]], nah: [[9.5, 1.5, 1], [4.5, 1.3, 7]], oben: [[16, 9, 10], [3, 0.5, 10]], hinten: [[-7, 5, -4], [4, 1, 8]] };
const KUESTE = { strand: [[10, 3, -10], [90, 9, 60], 35], entlang: [[12, 6, -10], [120, 8, -40], 50], nah: [[30, 2, -20], [130, 6, -60], 28], totale: [[-14, 9, 25], [120, 14, -50], 72] };
const TUBE = [[[2.2, 1.3, 3], [2.4, 1.2, -8]], [[2.2, 1.3, -1], [2.6, 1.2, 9]], [[9, 1.6, -2], [3.5, 1.2, 12]], [[16, 5, 26], [2, 1, 10]]];
await chrome(async ({ ev, bild, seite }) => {
  await seite(`${SPIEL}?fenster=1&skala=1&${q}`); await ev(FREI + AUS + `window.S=__szurf;window.P=(s)=>S.pilot.read(s,1/60);S.restart('ride',3);S.run(${art === 'fahrt' ? 3 : 6},P)`);
  const foto = async (n, gr = 0.5) => { await bild(`${ziel}_${n}.jpg`, gr); console.log(`${ziel}_${n}.jpg`); }, los = (n) => ev(`S.restart('ride',${n});S.run(2,P)`);
  if (art === 'welle') for (const [n, [a, b]] of Object.entries(SICHT)) { if (only && !only.split(',').includes(n)) continue; await ev(`frei(${JSON.stringify(a)},${JSON.stringify(b)})`); await foto(n); }
  if (art === 'tube') for (const [i, [a, b]] of TUBE.entries()) { await ev(`frei(${JSON.stringify(a)},${JSON.stringify(b)},75)`); await foto(i); }
  if (art === 'fahrt') for (let i = 0, n = 0; i < 260 && n < 4; i++) {
    const s = JSON.parse(await ev(`(()=>{const r=S.run(.1,P),s=S.surfer;return JSON.stringify({s:r.s,st:r.status,h:s.h[2]})})()`)); if (s.st !== 'ride') { await los(4 + i); continue; }
    if (s.h > 0.55 && s.s > -13) { await foto(n++); await ev('S.run(.35,P)'); }
    else if (n === 2 && s.s > -7 && s.h < -0.7) { await ev('S.run(.7,()=>({steer:0,back:true,crouch:false}))'); await foto(n++); await ev('S.run(1,P)'); }
  }
  if (art === 'paddel') {
    await ev(`document.querySelector('#hud').style.display='';document.querySelector('#hud').classList.add('on');document.querySelector('#tip').style.display='';document.querySelector('#wipe').style.display='';window.L=S.lauf;window.WW=(p)=>S.pilotW.read(p,1/240);S.restart('paddeln',2)`);
    const lauf = (sek, w = 'null') => ev(`(()=>{const a=L.lineup.bezug;S.run(${sek},P,null,${w});const p=L.paddler;return JSON.stringify({modus:L.modus,z:p.zustand,x:+p.x.toFixed(1),e:+p.e.toFixed(1),riff:Math.round(p.z),g:p.gleitet,tief:p.tief,neu:a!==L.lineup.bezug,h:p.h[0],stand:S.surfer.time})})()`).then(JSON.parse), da = new Set(), einmal = async (n, wenn, s) => { if (!wenn || da.has(n)) return; da.add(n); if (only && !only.split(',').includes(n)) return; await foto('paddel_' + n); console.log('   ', JSON.stringify(s)); };
    await lauf(0.1); await einmal('1start', true, {}); let vor = null;
    for (let i = 0; i < 2400 && da.size < 13; i++) {
      const s = await lauf(1 / 15), see = s.modus === 'paddeln', raus = da.has('6ende');
      await einmal('2welle_kommt', see && s.x < 34 && s.x > 0 && s.h < 0, s); await einmal('3anpaddeln', see && s.h > 0.5 && s.x < 12, s); await einmal('4gleiten', see && s.g, s); await einmal('5pop', !see && s.stand > 0.15, s); await einmal('5stehen', !see && s.stand > 0.7, s);
      if (da.has('5stehen')) await einmal('6ende', see, s); if (raus) { await einmal('7rueckweg', s.x > 60 && s.riff > -225, s); await einmal('8schaum_kommt', s.x < 24 && s.x > 13 && s.e > 0 && s.h < 0, s); await einmal('9tauchen', s.z === 'tauchen' && s.tief > 0.5 && s.x > 0, s); await einmal('9unter', s.z === 'tauchen' && s.tief > 0.9 && s.x < 3, s); }
      if (raus && see && s.x < -21 && !da.has('a_vor_wechsel')) { let q = s; while (!q.neu && q.modus === 'paddeln') { if (q.x < -24.8) await einmal('a_vor_wechsel', true, q); q = await lauf(1 / 60); } await einmal('b_nach_wechsel', true, q); }
    }
    const w = `(p)=>({a:false,d:false,sitz:false,tauch:false,auf:false})`; await ev(`S.restart('paddeln',2)`); await lauf(1, w); await ev(`S.input.keys.add('KeyW')`); await lauf(0.2, w);
  }
  if (art === 'kueste') {
    const will = (n) => !only || only.split(',').includes(n); await ev(`S.restart('ride',3);S.run(3,P)`); if (will('augen')) await foto('augen', 0.75);
    for (const [n, [a, b, f]] of Object.entries(KUESTE)) if (will(n)) { await ev(`frei(${JSON.stringify(a)},${JSON.stringify(b)},${f})`); await foto(n, 0.75); }
    if (only === 'folge') for (let i = 0; i < 6; i++) { await ev(`S.run(.1,P);frei([12,2,-10],[120,8,-20],40)`); await foto('folge' + i, 0.5); }
    if (will('lineup')) { await ev(`S.restart('paddeln',2);S.run(1.5,P,null,(p)=>({a:false,d:false,sitz:false,tauch:false,auf:false}));(()=>{const c=S.camera,p=c.position.clone();c.position.y=Math.max(p.y,1.2);c.up.set(0,1,0);c.fov=60;c.lookAt(p.x+100,8,p.z-10);c.updateProjectionMatrix();c.updateMatrixWorld();S.renderer.render(S.scene,c)})()`); await foto('lineup', 0.75); }
  }
  if (art === 'uebergang') for (let i = 0, n = 0, alt = null; i < 400 && n < 6; i++) {
    const r = JSON.parse(await ev(`(()=>{S.run(.12,P);if(S.surfer.status!=='ride'){S.restart('ride',5+${i});S.run(1,P)}const w=S.wave;for(let d=3;d<9;d+=.4){const m=w.mixAt(w.zBreak+d);if(m.a!==m.b&&m.m>.4&&m.m<.6)return JSON.stringify({d,a:m.a,b:m.b})}return 'null'})()`));
    if (!r || `${r.a}-${r.b}` === alt) continue; alt = `${r.a}-${r.b}`; await ev(`frei([15,3.2,${r.d}],[3,.8,${r.d}],62)`); await foto(n++);
  }
});
