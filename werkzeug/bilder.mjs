// Macht Bilder vom laufenden Spiel: node werkzeug/bilder.mjs <art> <ziel ohne Endung> ["query"] [ansichten]
//   welle     feste Kameras an der Bruchstelle: vorn, schraeg, nah, oben, hinten
//   fahrt     aus Sicht des Surfers im Cutback und beim Blick zurück
//   tube      aus der Tube nach vorn und zurück
//   uebergang Stellen, an denen zwei Sektionen ineinander übergehen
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
  if (art === 'uebergang') for (let i = 0, n = 0, alt = null; i < 400 && n < 6; i++) {
    const r = JSON.parse(await ev(`(()=>{S.run(.12,P);if(S.surfer.status!=='ride'){S.restart('ride',5+${i});S.run(1,P)}const w=S.wave;for(let d=3;d<9;d+=.4){const m=w.mixAt(w.zBreak+d);if(m.a!==m.b&&m.m>.4&&m.m<.6)return JSON.stringify({d,a:m.a,b:m.b})}return 'null'})()`));
    if (!r || `${r.a}-${r.b}` === alt) continue; alt = `${r.a}-${r.b}`; await ev(`frei([15,3.2,${r.d}],[3,.8,${r.d}],62)`); await foto(n++);
  }
});
