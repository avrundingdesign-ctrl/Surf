// Schreibt Querschnitte aller Sektionstypen als JSON (zum Ansehen)
import { buildProfile, TYPES } from '../src/profile.js';
import { writeFileSync } from 'node:fs';
const t0 = performance.now(), P = buildProfile(), ms = performance.now() - t0, rows = [];
TYPES.forEach((T, k) => [-25, -12, -8, -5, -3, -1, 0.5, 4, 8, 14].forEach((s) => {
  const j = k * P.ns + Math.round((s - P.sMin) / P.ds), pts = [];
  for (let i = 0; i < P.nu; i++) { const o = (j * P.nu + i) * 4; pts.push([P.A[o], P.A[o + 1], P.A[o + 3]]); }
  rows.push({ s, pts });
}));
let nan = 0; for (const a of [P.A, P.B]) for (const v of a) if (!Number.isFinite(v)) nan++;
writeFileSync(process.argv[2], JSON.stringify({ rows }));
console.log({ ms: Math.round(ms), nan });
