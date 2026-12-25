// Macht Bilder vom laufenden Spiel: node werkzeug/bilder.mjs <art> <ziel ohne Endung> ["query"] [ansichten]
//   welle     feste Kameras an der Bruchstelle: vorn, schraeg, nah, oben, hinten
//   fahrt     aus Sicht des Surfers im Cutback und beim Blick zurück
//   tube      aus der Tube nach vorn und zurück
//   paddel    ein Kreislauf im Wasser: warten, anpaddeln, aufstehen, Rückweg, Duckdive, dazu je ein Bild vor und nach dem Wechsel der Bezugswelle
//   uebergang Stellen, an denen zwei Sektionen ineinander übergehen
//   linse     Wasser auf der Linse: sturz, duck, kabbel und tube (Sturz in der Tube). Je ein Bild unter Wasser, dann so viele Sekunden nach dem Auftauchen, wie im Namen steht.
//             Ansichten wählen aus, dazu "aus" für dieselben Bilder ohne Wasser und "folge" für zwölf Bilder im Abstand von 0,1 s, beginnend beim Auftauchen
// Beispiel: node werkzeug/bilder.mjs welle bild "nur=weich" vorn,nah     (nur=hohl|steil|zu|weich hält eine Sektion fest)
import { chrome, FREI, SPIEL } from './chrome.mjs';
const [, , art = 'welle', ziel = 'bild', q = '', only = ''] = process.argv, AUS = `document.querySelectorAll('#hud,#tip,#end').forEach((e) => (e.style.display = 'none'));`;
const SICHT = { vorn: [[17, 2.2, 6], [4, 1.2, 6]], schraeg: [[13, 2.0, -7], [3.5, 1.2, 6]], nah: [[9.5, 1.5, 1], [4.5, 1.3, 7]], oben: [[16, 9, 10], [3, 0.5, 10]], hinten: [[-7, 5, -4], [4, 1, 8]] };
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
  if (art === 'linse') {
    const an = only ? only.split(',') : ['sturz', 'duck', 'kabbel'], folge = an.includes('folge'), warten = `(p)=>({a:false,d:false,sitz:false,tauch:false,auf:false})`;
    await ev(`document.querySelector('#wipe').style.display='';window.M=S.linse.modell;window.L=S.lauf;window.W0=${warten};{let z=7;M.z=()=>((z=(z*16807)%2147483647)/2147483647);}${an.includes('aus') ? 'S.linse.zeichne=()=>{};' : ''}`);
    const stand = () => ev(`JSON.stringify({film:+M.film.toFixed(2),filmT:+M.filmT.toFixed(2),tropfen:M.tropfen.filter((d)=>!d.wartet).length,tief:+(L.paddler.tief||0).toFixed(2),wipe:+document.querySelector('#wipe').style.opacity,modus:L.modus,art:M.letztes})`);
    const zeiten = async (name, bis) => {      // bis: Bedingung im Browser, ab der die Zeit zählt
      for (let i = 0; i < 900 && !(await ev(bis)); i++) await ev(`S.run(1/60-1e-4,P,null,window.WW)`); let t = 0;
      for (const z of folge ? Array.from({ length: 12 }, (_, i) => 0.05 + i * 0.1) : name === 'kabbel' ? [0.1, 0.5, 1, 2] : name === 'duck' ? [0.2, 0.5, 1, 2, 4] : [0.2, 0.5, 1, 2, 4, 7]) { await ev(`S.run(${(z - t - 1e-4).toFixed(4)},P,null,window.WW)`); t = z; await foto(`${name}_${z.toFixed(folge ? 2 : 1)}s`, +process.env.GROSS || 0.5); console.log('   ', await stand()); }
    };
    const sturz = `S.surfer.fall('Test')`, auf = folge ? `L.paddler.weg&&L.paddler.tief<.8` : `M.letztes!==null&&!M.drunter`;
    if (an.includes('sturz')) { await ev(`window.WW=null;S.restart("ride",3);S.run(4,P);${sturz};S.run(1.2,P,null,WW)`); await foto('sturz_unter'); console.log('   ', await stand()); await zeiten('sturz', auf); }
    if (an.includes('duck')) { await ev(`S.restart('paddeln',2);S.run(1,P,null,W0);L.paddler.setzen(-60,18);window.WW=null`); for (let i = 0; i < 1500 && !(await ev(`M.drunter&&L.paddler.tief>.95`)); i++) await ev(`S.run(1/60-1e-4,P,null,WW)`); await foto('duck_unter'); console.log('   ', await stand()); await zeiten('duck', auf); }
    if (an.includes('kabbel')) { await ev(`S.restart('paddeln',2);window.WW=W0;S.run(3,P,null,W0);L.paddler.nass=1;L.paddler.spritzer=1`); await zeiten('kabbel', 'true'); }
  }
  if (art === 'uebergang') for (let i = 0, n = 0, alt = null; i < 400 && n < 6; i++) {
    const r = JSON.parse(await ev(`(()=>{S.run(.12,P);if(S.surfer.status!=='ride'){S.restart('ride',5+${i});S.run(1,P)}const w=S.wave;for(let d=3;d<9;d+=.4){const m=w.mixAt(w.zBreak+d);if(m.a!==m.b&&m.m>.4&&m.m<.6)return JSON.stringify({d,a:m.a,b:m.b})}return 'null'})()`));
    if (!r || `${r.a}-${r.b}` === alt) continue; alt = `${r.a}-${r.b}`; await ev(`frei([15,3.2,${r.d}],[3,.8,${r.d}],62)`); await foto(n++);
  }
});
