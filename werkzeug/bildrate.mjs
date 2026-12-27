// Bildrate in Echtzeit: fährt mit echten Tastendrücken und schaltet alle 1,5 s Teile des Weißwassers ab.
//   node werkzeug/bildrate.mjs [Sekunden] ["&skala=0.75"] [wasser]      wasser: Rückweg vom Wellenende statt Fahrt, land oder wasserland: nur mit und ohne Küste vergleichen
// Nur Werte aus derselben Fahrt vergleichen, getrennte Läufe streuen viel zu stark. Kein anderer Spiel-Tab darf offen sein.
// Die leere Seite zeigt den Takt des Bildschirms (60 Hz = 16,7 ms) und ob gerade etwas anderes bremst.
import { chrome, warte, SPIEL } from './chrome.mjs';
const [, , dauer = 32, q = '&skala=0.75', wo = ''] = process.argv, wasser = wo.startsWith('wasser'), NUR_LAND = wo.endsWith('land'), los = wasser ? `__szurf.restart('paddeln',3);__szurf.lauf.paddler.setzen(__szurf.wave.ende+4,4);__szurf.pilotW.reset()` : `__szurf.restart('ride',3);__szurf.pilot.reset?.()`, K = { leer: ['Space', 32], a: ['KeyA', 65], d: ['KeyD', 68], s: ['KeyS', 83], ctrl: ['ControlLeft', 17], r: ['KeyR', 82] }, held = new Set();
const WECHSEL = `(()=>{const sc=__szurf.scene.children,H=sc.filter(m=>m.userData.gischt),G=sc.filter(m=>m.isPoints),W=sc.map(m=>m.material?.uniforms?.uWeiss).find(Boolean),B=__szurf.nachbarn,F=__szurf.figur,Y=__szurf.renderer,A=sc.find(m=>m.userData.dreiecke);
  const V=A&&${NUR_LAND}?{'alles':[1,1,1,1,1,1],'ohne Land':[1,1,1,1,1,0]}:{'alles':[1,1,1,1,1,1],'ohne Figur':[1,1,1,1,0,1],'ohne 3D-Weißwasser':[0,1,1,1,1,1],'ohne Gischt':[1,0,1,1,1,1],'altes Wasser':[0,0,0,1,1,1],'ohne Nachbarwellen':[1,1,1,0,1,1]},N=Object.keys(V);window.__st=Object.fromEntries(N.map(n=>[n,[]]));window.__gpu=Object.fromEntries(N.map(n=>[n,[]]));let l=performance.now(),t0=l,cur=-1,skip=0;
  const f=n=>{const i=Math.max(0,Math.floor((n-t0)/1500))%N.length;if(i!==cur){cur=i;skip=12;const [h,g,w,b,k,d]=V[N[i]];B.visible=!!b;if(A)A.visible=!!d;if(F){for(const n of ['haut','lycra','hose'])F.userData.netze[n].visible=!!k;Y.shadowMap.autoUpdate=!!k}H.forEach(m=>m.visible=!!h);G.forEach(m=>m.visible=!!g);if(W)W.value=w}else if(skip>0)skip--;else{__st[N[i]].push(n-l);const g=__szurf.load.roh;if(g&&g!==window.__gl){window.__gl=g;__gpu[N[i]].push(g)}}l=n;requestAnimationFrame(f)};requestAnimationFrame(f)})()`;
await chrome(async ({ ev, seite, cmd }) => {
  const takt = await ev('new Promise(r=>{let l=performance.now(),a=[];const f=n=>{a.push(n-l);l=n;a.length<240?requestAnimationFrame(f):r(a.slice(5).sort((x,y)=>x-y)[117])};requestAnimationFrame(f)})'); console.log('leere Seite:', takt.toFixed(1), 'ms je Bild');
  const taste = (k, an) => { if (an === held.has(k)) return; an ? held.add(k) : held.delete(k); return cmd('Input.dispatchKeyEvent', { type: an ? 'rawKeyDown' : 'keyUp', code: K[k][0], key: k === 'ctrl' ? 'Control' : k === 'leer' ? ' ' : k, windowsVirtualKeyCode: K[k][1], modifiers: held.has('ctrl') ? 2 : 0 }); };
  await seite(`${SPIEL}?fenster=1${q}`); await warte(2500); console.log('Grafik:', await ev('(()=>{const g=__szurf.renderer.getContext(),e=g.getExtension("WEBGL_debug_renderer_info");return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):"unbekannt"})()'));
  await ev(`document.querySelector('#stufen button').click();${los};${WECHSEL}`); const T = Date.now();
  while (Date.now() - T < dauer * 1000) {
    const modus = await ev('__szurf.mode'); if (!wasser && modus !== 'ride') { for (const k of [...held]) await taste(k, false); await warte(400); await ev(los); await warte(100); continue; }
    const will = JSON.parse(await ev(modus === 'ride' ? '(()=>{const i=__szurf.pilot.read(__szurf.surfer,.045);return JSON.stringify([i.steer<-.3?"a":i.steer>.3?"d":"",i.back?"s":"",i.crouch?"ctrl":""])})()'
      : '(()=>{const i=__szurf.pilotW.read(__szurf.lauf.paddler,.03);return JSON.stringify([i.a?"a":"",i.d?"d":"",i.sitz?"s":"",i.tauch?"ctrl":"",i.auf?"leer":""])})()'));
    for (const k of ['a', 'd', 's', 'ctrl', 'leer']) await taste(k, will.includes(k)); await warte(12);
  }
  const GPU = JSON.parse(await ev('JSON.stringify(__gpu)'));
  for (const [n, a] of Object.entries(JSON.parse(await ev('JSON.stringify(__st)')))) if (a.length) console.log('  ' + n.padEnd(20), 'fps', (1000 * a.length / a.reduce((x, y) => x + y, 0)).toFixed(1), ' verpasste Bilder', (100 * a.filter((x) => x > takt * 1.5).length / a.length).toFixed(1) + ' %', GPU[n]?.length > 5 ? ` Grafikkarte ${GPU[n].sort((x, y) => x - y)[GPU[n].length >> 1].toFixed(2)} ms je Bild (${GPU[n].length} Messungen)` : '');
  console.log('  zuletzt:', await ev('(()=>{const p=__szurf.lauf.paddler;return __szurf.mode+", Riff "+p.z.toFixed(0)+" m, Auflösung "+__szurf.renderer.domElement.width+"x"+__szurf.renderer.domElement.height})()'));
}, { port: +(process.env.PORT || 9361) });
