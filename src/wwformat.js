// Packt die beiden großen Felder der Weißwasser-Datei (D = Oberfläche, N = Richtung) auf rund ein Drittel und liest sie wieder.
// Je Kanal eine Ebene, darin nur der Unterschied zur Vorhersage aus den Nachbarn (wie bei PNG). Der Abstand der Oberfläche behält 8 Bit,
// Schaum, Licht und Richtung kommen mit 5 bis 6 Bit aus. Wo nichts zu sehen ist, wird der Nachbarwert gehalten.
const BITS = [8, 5, 5, 5, 6, 6, 6, 5];                  // D: Abstand, Schaum, Sonne, Himmel; N: x, y, z, Deckung
const vorher = (X, i, v, z, nv) => { const l = v ? X[i - 1] : 0, u = z ? X[i - nv] : 0, e = v && z ? X[i - nv - 1] : 0, p = l + u - e, a = Math.abs(p - l), b = Math.abs(p - u), c = Math.abs(p - e); return a <= b && a <= c ? l : b <= c ? u : e; };

export function packeFelder(D, N, nv, nz, nt) {
  const n = nv * nz * nt, sicht = new Uint8Array(n), aus = new Uint8Array(n * 8);
  for (let t = 0, i = 0; t < nt; t++) for (let z = 0; z < nz; z++) for (let v = 0; v < nv; v++, i++) if (N[i * 4 + 3] > 6) for (let a = Math.max(0, t - 1); a <= Math.min(nt - 1, t + 1); a++) for (let b = z - 2; b <= z + 2; b++) for (let c = Math.max(0, v - 2); c <= Math.min(nv - 1, v + 2); c++) sicht[(a * nz + ((b + nz) % nz)) * nv + c] = 1;
  for (let k = 0; k < 8; k++) {
    const F = k < 4 ? D : N, max = 2 ** BITS[k] - 1, X = new Uint8Array(n); for (let i = 0; i < n; i++) X[i] = k === 0 || k === 7 || sicht[i] ? Math.round((F[i * 4 + (k & 3)] / 255) * max) : i % nv ? X[i - 1] : 0;
    for (let t = 0, i = 0; t < nt; t++) for (let z = 0; z < nz; z++) for (let v = 0; v < nv; v++, i++) aus[k * n + i] = X[i] - vorher(X, i, v, z, nv);
  }
  return aus;
}

export function leseFelder(ein, nv, nz, nt) {
  const n = nv * nz * nt, D = new Uint8Array(n * 4), N = new Uint8Array(n * 4), X = new Uint8Array(n);
  for (let k = 0; k < 8; k++) {
    const F = k < 4 ? D : N, c = k & 3, w = Uint8Array.from({ length: 256 }, (_, i) => Math.round((i * 255) / (2 ** BITS[k] - 1))), o = k * n;
    for (let t = 0, i = 0; t < nt; t++) for (let z = 0; z < nz; z++) for (let v = 0; v < nv; v++, i++) { X[i] = ein[o + i] + vorher(X, i, v, z, nv); F[i * 4 + c] = w[X[i]]; }
  }
  return { D, N };
}
