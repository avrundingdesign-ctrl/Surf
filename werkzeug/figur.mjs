// Zeigt den Surfer allein, mit Licht und Grafik des Spiels: node werkzeug/figur.mjs <ziel ohne Endung> [ansichten]
//   vorn, hinten, seite, hand, fuss, ich (Blick aus dem Kopf nach unten)
import { chrome, SPIEL } from './chrome.mjs';
const [, , ziel = 'figur', only = ''] = process.argv;
const SICHT = { vorn: [[0.9, 1.25, 3.4], [0, 0.9, 0], 32], hinten: [[-1.0, 1.35, -3.4], [0, 0.9, 0], 32], seite: [[3.5, 1.2, 0.4], [0, 0.9, 0], 32], hand: [[0.75, 1.32, 0.75], [0.53, 1.0, 0.24], 30], fuss: [[0.45, 0.55, 0.75], [0.15, 0.05, 0.1], 34], rumpf: [[0.35, 1.45, 1.25], [0, 1.15, 0], 40], saum: [[-0.7, 0.75, -1.3], [0, 0.62, 0], 34], kopf: [[0.35, 1.68, 0.75], [0, 1.62, 0], 30] };
await chrome(async ({ ev, bild, seite }) => {
  await seite(`${SPIEL}?fenster=1&skala=1`);
  await ev(`(async()=>{const S=__szurf;S.manual=true;document.querySelectorAll('.layer').forEach(e=>e.style.display='none');const F=await import('/src/figur.js'),f=await F.ladeFigur(S.shared);if(!f)throw new Error('keine Figur');
    const sc=new S.scene.constructor(),l=S.scene.children.find(o=>o.isDirectionalLight).clone(),k=(await import('/src/sky.js')).createSky(S.shared);sc.add(f,l,k,S.scene.children.find(o=>o.isHemisphereLight).clone());f.rotation.y=${process.env.DREH ?? 3.6};f.position.y=0;f.updateMatrixWorld(true);S.shared.uUnter.value=1;
    window.zeig=(p,z,fov)=>{const c=S.camera,A=f.rotation.y,D=([x,y,z])=>[x*Math.cos(A)+z*Math.sin(A),y,z*Math.cos(A)-x*Math.sin(A)];p=D(p);z=D(z);c.fov=fov;c.up.set(0,1,0);c.position.set(...p);c.lookAt(...z);c.updateProjectionMatrix();c.updateMatrixWorld();S.renderer.render(sc,c)}})()`);
  for (const [n, a] of Object.entries(SICHT)) { if (only && !only.split(',').includes(n)) continue; await ev(`zeig(${a.map((x) => JSON.stringify(x)).join(',')})`); await bild(`${ziel}_${n}.jpg`, 0.6); console.log(`${ziel}_${n}.jpg`); }
}, { w: 1200, h: 1400 });
