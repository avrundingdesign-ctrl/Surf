// Bildrate in Echtzeit: fährt mit echten Tastendrücken und schaltet alle 1,5 s Teile des Weißwassers ab.
//   node werkzeug/bildrate.mjs [Sekunden] ["&skala=0.75"]
// Nur Werte aus derselben Fahrt vergleichen, getrennte Läufe streuen viel zu stark. Kein anderer Spiel-Tab darf offen sein.
// Die leere Seite zeigt den Takt des Bildschirms (60 Hz = 16,7 ms) und ob gerade etwas anderes bremst.
import { chrome, warte, SPIEL } from './chrome.mjs';
const [, , dauer = 32, q = '&skala=0.75'] = process.argv, K = { a: ['KeyA', 65], d: ['KeyD', 68], s: ['KeyS', 83], ctrl: ['ControlLeft', 17], r: ['KeyR', 82] }, held = new Set();
const WECHSEL = `(()=>{const sc=__szurf.scene.children,H=sc.filter(m=>m.userData.gischt),G=sc.filter(m=>m.isPoints),W=sc.map(m=>m.material?.uniforms?.uWeiss).find(Boolean);
  const V={'alles':[1,1,1],'ohne 3D-Weißwasser':[0,1,1],'ohne Gischt':[1,0,1],'altes Wasser':[0,0,0]},N=Object.keys(V);window.__st=Object.fromEntries(N.map(n=>[n,[]]));let l=performance.now(),t0=l,cur=-1,skip=0;
  const f=n=>{const i=Math.max(0,Math.floor((n-t0)/1500))%N.length;if(i!==cur){cur=i;skip=12;const [h,g,w]=V[N[i]];H.forEach(m=>m.visible=!!h);G.forEach(m=>m.visible=!!g);if(W)W.value=w}else if(skip>0)skip--;else __st[N[i]].push(n-l);l=n;requestAnimationFrame(f)};requestAnimationFrame(f)})()`;
await chrome(async ({ ev, seite, cmd }) => {
  const takt = await ev('new Promise(r=>{let l=performance.now(),a=[];const f=n=>{a.push(n-l);l=n;a.length<240?requestAnimationFrame(f):r(a.slice(5).sort((x,y)=>x-y)[117])};requestAnimationFrame(f)})'); console.log('leere Seite:', takt.toFixed(1), 'ms je Bild');
  const taste = (k, an) => { if (an === held.has(k)) return; an ? held.add(k) : held.delete(k); return cmd('Input.dispatchKeyEvent', { type: an ? 'rawKeyDown' : 'keyUp', code: K[k][0], key: k === 'ctrl' ? 'Control' : k, windowsVirtualKeyCode: K[k][1], modifiers: held.has('ctrl') ? 2 : 0 }); };
  await seite(`${SPIEL}?fenster=1${q}`); await warte(2500); console.log('Grafik:', await ev('(()=>{const g=__szurf.renderer.getContext(),e=g.getExtension("WEBGL_debug_renderer_info");return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):"unbekannt"})()'));
  await ev(`document.querySelector('#menu button').click();__szurf.restart('ride',3);__szurf.pilot.reset?.();${WECHSEL}`); const T = Date.now();
  while (Date.now() - T < dauer * 1000) {
    if ((await ev('__szurf.mode')) !== 'ride') { for (const k of [...held]) await taste(k, false); await warte(400); await taste('r', true); await taste('r', false); await ev('__szurf.pilot.reset?.()'); await warte(100); continue; }
    const will = JSON.parse(await ev('(()=>{const i=__szurf.pilot.read(__szurf.surfer,.045);return JSON.stringify([i.steer<-.3?"a":i.steer>.3?"d":"",i.back?"s":"",i.crouch?"ctrl":""])})()')); for (const k of ['a', 'd', 's', 'ctrl']) await taste(k, will.includes(k)); await warte(12);
  }
  for (const [n, a] of Object.entries(JSON.parse(await ev('JSON.stringify(__st)')))) if (a.length) console.log('  ' + n.padEnd(20), 'fps', (1000 * a.length / a.reduce((x, y) => x + y, 0)).toFixed(1), ' verpasste Bilder', (100 * a.filter((x) => x > takt * 1.5).length / a.length).toFixed(1) + ' %');
}, { port: +(process.env.PORT || 9361) });
