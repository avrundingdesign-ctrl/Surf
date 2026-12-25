// Zeigt das gebaute Spiel und die TRIN-Seite unter einer Adresse, so wie später auf dem Server (dort macht das nginx):
//   TRIN_URL=http://localhost:3300 node werkzeug/vorschau.mjs 5178      dann http://localhost:5178/surf-it
import { createReadStream, statSync } from 'node:fs'; import { createServer, request } from 'node:http'; import { extname, join, normalize } from 'node:path';
const DIST = decodeURI(new URL('../dist/', import.meta.url).pathname), ZIEL = new URL(process.env.TRIN_URL || 'http://localhost:3300'), PORT = +(process.argv[2] || 5178), SPIEL = '/surf-it/play/';
const ART = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };
createServer((q, a) => {
  const pfad = new URL(q.url, 'http://x').pathname;
  if (pfad === SPIEL.slice(0, -1)) { a.writeHead(301, { Location: SPIEL + (new URL(q.url, 'http://x').search) }); return a.end(); }
  if (pfad.startsWith(SPIEL)) {
    const rest = normalize(decodeURIComponent(pfad.slice(SPIEL.length)) || 'index.html'), datei = join(DIST, rest); let s; try { s = statSync(datei); } catch { /* fehlt */ }
    if (!datei.startsWith(DIST) || !s?.isFile()) { a.writeHead(404); return a.end('fehlt'); }
    a.writeHead(200, { 'Content-Type': ART[extname(datei)] ?? 'application/octet-stream', 'Content-Length': s.size, 'Cache-Control': 'no-cache' }); return createReadStream(datei).pipe(a);
  }
  const w = request({ host: ZIEL.hostname, port: ZIEL.port, path: q.url, method: q.method, headers: { ...q.headers, 'x-forwarded-host': q.headers.host, 'x-forwarded-proto': 'http' } }, (r) => { a.writeHead(r.statusCode, r.headers); r.pipe(a); });
  w.on('error', () => { a.writeHead(502); a.end('Die TRIN-Seite läuft nicht: ' + ZIEL.href); }); q.pipe(w);
}).listen(PORT, () => console.log(`http://localhost:${PORT}/surf-it  und  http://localhost:${PORT}${SPIEL}`));
