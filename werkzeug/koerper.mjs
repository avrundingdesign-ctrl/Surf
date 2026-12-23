// Bilder vom Körper im laufenden Spiel: node werkzeug/koerper.mjs <ziel ohne Endung> [art,art] ["query"]
//   vorn     normaler Blick beim Fahren, unten Blick auf Füße und Brett, hocke, turn, zug Armzüge als Folge, liegen Blick nach unten im Liegen,
//   sitzen, tauchen, pop Aufstehen als Folge, aussen dieselbe Fahrt von der Seite
import { chrome, SPIEL } from './chrome.mjs';
const [, , ziel = 'koerper', only = 'vorn,unten', q = ''] = process.argv, will = new Set(only.split(','));
await chrome(async ({ ev, bild, seite }) => {
  await seite(`${SPIEL}?fenster=1&skala=1&${q}`); await ev(`document.querySelectorAll('.layer').forEach((e)=>(e.style.display='none'));window.S=__szurf;window.P=(s)=>S.pilot.read(s,1/60);window.L=S.lauf;window.maus=(x,y)=>Object.assign(S.input.maus,{an:!!(x||y),x,y})`);
  const foto = async (n) => { await bild(`${ziel}_${n}.jpg`, 0.5); console.log(`${ziel}_${n}.jpg`); }, fahr = (s, c = 'P') => ev(`S.run(${s},${c})`), N = (o) => `()=>(${JSON.stringify({ steer: 0, back: false, crouch: false, ...o })})`, los = async (s = 3) => { await ev(`maus(0,0);S.restart('ride',3)`); await fahr(s); };
  if (will.has('vorn')) { await los(); await foto('vorn'); }
  if (will.has('unten')) { await los(); await ev('maus(0,-1.15)'); await fahr(0.4); await foto('unten1'); await fahr(0.6); await foto('unten2'); await ev('maus(-0.7,-0.8)'); await fahr(0.5); await foto('unten3'); }
  if (will.has('hocke')) { await los(2.2); await ev('maus(0,-0.9)'); await fahr(0.6, N({ crouch: true })); await foto('hocke'); }
  if (will.has('turn')) { await los(2.5); await ev('maus(0,-0.7)'); await fahr(0.35, N({ steer: 1 })); await foto('turn1'); await fahr(0.45, N({ steer: -1 })); await foto('turn2'); }
  if (will.has('aussen')) { await los(2.6); const A = [[2.6, 1.1, -1.2], [-0.6, 1.6, -3.2]]; for (let i = 0; i < 6; i++) { await ev(`S.run(0.22,P,${JSON.stringify(i % 2 ? A[1] : A[0])})`); await foto('aussen' + i); } }
  const nass = `(p)=>S.pilotW.read(p,1/240)`, w = (s, f) => ev(`S.run(${s},P,null,${f ?? 'null'})`), T = (o) => `()=>(${JSON.stringify({ a: false, d: false, sitz: false, tauch: false, auf: false, ...o })})`;
  const Z = (t0) => `(()=>{let t=${t0};return()=>{t+=1/240;const k=Math.floor(t/.33)%2,an=(t%.33)<.1;return{a:an&&!k,d:an&&!!k,sitz:false,tauch:false,auf:false}}})()`;      // Armzüge im Takt, ab dem Zeitpunkt t0
  if (will.has('zug')) { await ev(`maus(0,0);S.restart('paddeln',2)`); await w(3); await w(1.98, Z(0)); for (let i = 0; i < 8; i++) { await w(0.083, Z(1.98 + i * 0.083)); await foto('zug' + i); } }
  // von außen, auch im Wasser: Kamera neben das Brett stellen
  if (will.has('zugaussen')) { await ev(`maus(0,0);S.restart('paddeln',2)`); await w(3); for (let i = 0; i < 6; i++) { await w(0.14, `(()=>{let t=${i * 0.14};return()=>{t+=1/240;const k=Math.floor(t/.42)%2,an=(t%.42)<.12;return{a:an&&!k,d:an&&!!k,sitz:false,tauch:false,auf:false}}})()`); await ev(`(()=>{const e=S.rig.board.matrix.elements,c=S.camera,p=c.position;S.figur.userData.kopf(true);p.set(e[12]+e[0]*2.0-e[8]*1.6,e[13]+.75,e[14]+e[2]*2.0-e[10]*1.6);c.up.set(0,1,0);c.fov=46;c.lookAt(e[12]+e[8]*.25,e[13]+.1,e[14]+e[10]*.25);c.updateProjectionMatrix();c.updateMatrixWorld();S.renderer.render(S.scene,c)})()`); await foto('zugaussen' + i); } }
  if (will.has('liegen')) { await ev(`S.restart('paddeln',2)`); await w(2); await ev('maus(0,-0.9)'); await w(0.5, T({})); await foto('liegen1'); await ev('maus(2.0,-0.5)'); await w(0.7, T({})); await foto('liegen2'); }
  // Blick zurück auf Rücken und Beine, beim Paddeln und beim Treiben. seite: Blick auf die Hand, die neben dem Brett eintaucht
  if (will.has('zurueck')) { await ev(`S.restart('paddeln',2)`); await w(3); await ev('maus(2.7,-0.42)'); for (let i = 0; i < 6; i++) { await w(i ? 0.15 : 0.6, Z(i ? 0.45 + i * 0.15 : 0)); await foto('zurueck' + i); } await w(3, T({})); for (let i = 6; i < 10; i++) { await w(0.8, T({})); await foto('zurueck' + i); } }
  if (will.has('seite')) { await ev(`S.restart('paddeln',2)`); await w(3); await ev('maus(0.55,-0.55)'); await w(1.98, Z(0)); for (let i = 0; i < 8; i++) { await w(0.083, Z(1.98 + i * 0.083)); await foto('seite' + i); } }
  if (will.has('sitzen')) { await ev(`maus(0,0);S.restart('paddeln',2)`); await w(1.5, T({ sitz: true })); await foto('sitzen1'); await ev('maus(0,-0.9)'); await w(0.5, T({ sitz: true })); await foto('sitzen2'); }
  if (will.has('tauchen')) { await ev(`maus(0,0);S.restart('paddeln',2)`); await w(2); for (let i = 0; i < 3; i++) { await w(0.12, T({ tauch: true })); await foto('tauchen' + i); } }
  if (will.has('pop')) { await ev(`maus(0,0);S.restart('paddeln',2)`); let i = 0; for (; i < 1800; i++) { if ((await ev(`(()=>{S.run(1/30,P);return L.modus})()`)) === 'ride') break; } await ev('maus(0,-0.5)'); for (let k = 0; k < 6; k++) { await foto('pop' + k); await fahr(0.09); } }
}, { w: 1600, h: 1000 });
