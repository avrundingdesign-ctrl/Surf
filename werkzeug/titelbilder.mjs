// Bilder für die TRIN-Seite aus dem Spiel: Titelbild, Blick aus der Tube, Vorschaubild beim Teilen (1200 x 630, mit Schriftzug)
//   SPIEL=http://localhost:5178/surf-it/play/ node werkzeug/titelbilder.mjs "/Pfad/zu/trin/public/surf-it"      danach verkleinern, siehe README dort
import { chrome, SPIEL } from './chrome.mjs';
const ziel = process.argv[2];
await chrome(async ({ ev, seite, bild, cmd, errs }) => {
  await seite(`${SPIEL}?lang=de&fenster=1&skala=1&stufe=leicht`); await ev(`window.S=__szurf;window.P=(s)=>S.pilot.read(s,1/60);document.querySelectorAll('.layer').forEach(e=>e.style.display='none');S.restart('ride',5);S.run(.2,P)`);
  for (let i = 0; i < 40; i++) { if (await ev(`(()=>{const n=S.wertung.wellen.length;S.run(2,P);return S.wertung.wellen.length>n})()`)) break; }
  const [bei, dauer] = JSON.parse(await ev(`JSON.stringify(S.wertung.wellen.at(-1).auf.ereignisse.filter(e=>e.type==='tube').map(e=>[e.bei,e.dur]))`)).sort((a, b) => b[1] - a[1])[0]; await ev(`S.filmAn(S.wertung.wellen.at(-1))`);
  const stell = (kamera, anteil) => ev(`S.filmZu(${bei - dauer * (1 - anteil)});S.regie.neu('${kamera}');S.run(.3)`);
  await stell('wasser', 0.45); await bild(`${ziel}/tube-2400.jpg`, 1); await stell('augen', 0.85); await bild(`${ziel}/augen-2400.jpg`, 1);
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 2, mobile: false }); await ev(`S.resize()`); await stell('wasser', 0.45);
  await ev(`document.body.insertAdjacentHTML('beforeend','<div style="position:fixed;inset:0;background:linear-gradient(0deg,rgba(4,26,34,.82),rgba(4,26,34,.25) 45%,transparent 65%)"></div><div style="position:fixed;left:56px;bottom:44px;display:flex;align-items:flex-end;gap:24px;color:#f4efe4;font:600 30px/1 system-ui"><span style="font:italic 700 150px/.8 Georgia,serif;letter-spacing:-.045em">Surf It</span><span style="display:flex;align-items:center;gap:12px;margin-bottom:-6px">by <i class="logo" style="height:92px"></i></span></div>')`); await new Promise((r) => setTimeout(r, 600));
  const r = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 86, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 0.5 } }); (await import('node:fs')).writeFileSync(`${ziel}/vorschau.jpg`, Buffer.from(r.data, 'base64')); console.log(errs.length ? errs[0] : 'ohne Fehler');
}, { w: 2400, h: 1200, port: +(process.env.PORT || 9340) });
