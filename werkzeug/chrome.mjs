// Eigenes Chrome ohne Fenster, mit echter Grafikkarte. Läuft unter Windows, macOS und Linux.
// Umgebungsvariablen: CHROME = Pfad zum Browser, PORT = Steuerport (je gleichzeitigem Lauf ein eigener), SPIEL = Adresse des Spiels
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
export const SPIEL = process.env.SPIEL || 'http://localhost:5173/';
const PFAD = process.env.CHROME || { win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe', darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[process.platform] || 'google-chrome', ANGLE = { win32: ['--use-angle=d3d11'], darwin: ['--use-angle=metal'] }[process.platform] ?? [];
export const warte = (ms) => new Promise((r) => setTimeout(r, ms));
export async function chrome(fn, { port = +(process.env.PORT || 9340), w = 1920, h = 1200 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'szurf-'));
  const ch = spawn(PFAD, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, `--window-size=${w},${h}`, ...ANGLE, '--enable-gpu', '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 100 && !t; i++) { await warte(200); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch {} }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const wait = new Map(), errs = [];
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d.result ?? d.error); wait.delete(d.id); } else if (d.method === 'Page.javascriptDialogOpening') cmd('Page.handleJavaScriptDialog', { accept: true }); else if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) errs.push(d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 1800)); };
    const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (e) => { const r = await cmd('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) errs.push(r.exceptionDetails.exception?.description); return r.result?.value; };
    const bild = async (f, scale = 0.6) => writeFileSync(f, Buffer.from((await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 88, clip: { x: 0, y: 0, width: w, height: h, scale } })).data, 'base64'));
    await cmd('Runtime.enable'); await cmd('Page.enable'); await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    const seite = async (url) => { await cmd('Page.navigate', { url }); for (let i = 0; i < 100; i++) { await warte(250); if (await ev('!!window.__szurf')) break; } await warte(600); };
    await fn({ ev, bild, seite, cmd, errs }); if (errs.length) console.log('FEHLER:', [...new Set(errs)].slice(0, 4).join('\n')); ws.close();
  } finally { ch.kill(); await warte(600); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
}
// Welle auf Sekunde sek stellen, HUD aus, Kamera frei: pos relativ zur Bruchstelle [x, y, dz], blick ebenso
export const FREI = `window.frei=(pos,ziel,fov=60)=>{const S=__szurf,w=S.wave,oz=Math.round(S.surfer.z/64)*64,c=S.camera,zb=w.zBreak-oz;c.position.set(pos[0],pos[1],zb+pos[2]);c.up.set(0,1,0);c.fov=fov;c.lookAt(ziel[0],ziel[1],zb+ziel[2]);c.updateProjectionMatrix();c.updateMatrixWorld();const W=S.scene.children.find(o=>o.material?.uniforms?.uGridZ);W.material.uniforms.uGridZ.value=c.position.z;S.renderer.render(S.scene,c);};document.querySelectorAll('#menu,#hud,#end,#tip,#wipe').forEach(e=>e.style.display='none');`;
