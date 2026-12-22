# Küste und Berge von Saint-Leu fürs Spiel: python colab/landschaft.py  ->  public/saint-leu-land.bin
#
# Gemessen: Geländehöhe, nah aus Litto3D (1 m, Boden ohne Häuser und Bäume), fern aus Copernicus GLO-30
# (30 m, mit Bäumen und Häusern). Aus der Messung abgeleitet: Lage der Häuser. Wo Häuser stehen, fehlen dem
# Laser die Bodenpunkte, Litto3D nennt je Punkt den Abstand zum nächsten Messpunkt.
# Geschätzt: Höhe und Farbe der Häuser, alle Bäume, die Färbung nach Höhenlage und Hangneigung.
import json, math, os, struct, sys, zlib
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boden import WURZEL, NX, NY, bilinear, litto, utm

MITTE = (1960.0, 3640.0)                                       # Mittelpunkt des Netzes: auf dem flachen Riff neben der Fahrt
VON, BIS, SCHRITT = -45.0, 208.0, 0.5                          # Himmelsrichtungen in Grad, im Uhrzeigersinn ab Nord
RINGE = np.r_[40 * 1.034 ** np.arange(196)]                    # Abstände 40 m bis gut 27 km


def copernicus():
    """Ein Kachel-GeoTIFF mit 32-Bit-Kommazahlen, gepackt mit Deflate und Predictor 3."""
    p = [f for f in os.listdir(os.path.join(WURZEL, 'copernicus')) if f.endswith('.tif')][0]; d = open(os.path.join(WURZEL, 'copernicus', p), 'rb').read(); off, = struct.unpack('<I', d[4:8]); n, = struct.unpack('<H', d[off:off + 2]); t = {}
    for i in range(n):
        tag, typ, c = struct.unpack('<HHI', d[off + 2 + i * 12:off + 10 + i * 12]); g, z = {3: (2, 'H'), 4: (4, 'I'), 12: (8, 'd')}.get(typ, (0, ''))
        if g: o = off + 10 + i * 12; o = struct.unpack('<I', d[o:o + 4])[0] if g * c > 4 else o; t[tag] = struct.unpack('<' + z * c, d[o:o + g * c])
    b, h, k = t[256][0], t[257][0], t[322][0]; assert t[317][0] == 3 and t[258][0] == 32; a = np.zeros((h, b), np.float32)
    for i, (o, l) in enumerate(zip(t[324], t[325])):
        q = np.frombuffer(zlib.decompress(d[o:o + l]), np.uint8).reshape(k, k * 4); q = np.cumsum(q, 1, dtype=np.uint8).reshape(k, 4, k)                       # Bytes erst aufsummieren, dann die vier Ebenen verzahnen
        v = np.ascontiguousarray(q.transpose(0, 2, 1)).view('>f4')[..., 0]; y, x = (i // math.ceil(b / k)) * k, (i % math.ceil(b / k)) * k; a[y:y + k, x:x + k] = v[:h - y, :b - x]
    return a, t[33922][3], t[33922][4], t[33550][0]


def grad(E, N):
    """UTM (Meter ab Kachelecke) nach Länge und Breite: Anpassung dritten Grades über das ganze Gebiet."""
    lo, la = np.meshgrid(np.linspace(55.05, 55.65, 25), np.linspace(-21.45, -21.0, 25)); x, y = utm(lo, la)
    q = lambda x, y: np.stack([(np.ravel(x) / 3e4) ** i * (np.ravel(y) / 3e4) ** j for i in range(5) for j in range(5 - i)], 1); A = q(x, y); a, b = [np.linalg.lstsq(A, v.ravel(), rcond=None)[0] for v in (lo, la)]
    fehler = max(abs(A @ a - lo.ravel()).max(), abs(A @ b - la.ravel()).max()) * 111000; Q = q(E, N); return (Q @ a).reshape(np.shape(E)), (Q @ b).reshape(np.shape(E)), fehler


def flecken(m):
    """Zusammenhängende Gebiete einer Maske als Listen von Punkten."""
    m = m.copy(); teile = []
    for i, j in zip(*np.nonzero(m)):
        if not m[i, j]: continue
        m[i, j] = False; s = [(i, j)]; p = []
        while s:
            a, b = s.pop(); p.append((a, b))
            for u, v in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                if 0 <= u < m.shape[0] and 0 <= v < m.shape[1] and m[u, v]: m[u, v] = False; s.append((u, v))
        teile.append(np.array(p, float))
    return teile


def bauen():
    z, dst, _ = litto(); rng = np.random.default_rng(5); az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A)
    dem, lo0, la0, st = copernicus(); lo, la, fehler = grad(E, N); fern = bilinear(dem, (la0 - la) / st - 0.5, (lo - lo0) / st - 0.5)
    # Gipfel und Grate nicht zwischen den Ringen verlieren: je Ring das Mittel aus drei Tiefen, zum höheren hin
    for f in (0.99, 1.01): lo2, la2, _ = grad(MITTE[0] + R * f * np.sin(A), MITTE[1] + R * f * np.cos(A)); v = bilinear(dem, (la0 - la2) / st - 0.5, (lo2 - lo0) / st - 0.5); fern = np.where(R > 3000, np.maximum(fern, 0.5 * (fern + v)), fern)
    innen = (E > 2) & (E < NX - 2) & (N > 2) & (N < NY - 2); nah = np.where(innen, bilinear(np.where(np.isfinite(z), z, -9999), np.clip(N, 0, NY - 2), np.clip(E, 0, NX - 2)), -9999); gut = nah > -900
    rand = np.clip(np.minimum.reduce([E, NX - E, N, NY - N]) / 150, 0, 1); w = np.where(gut, rand, 0); H = np.where(gut, nah * w + fern * (1 - w), fern)
    see = ~gut & (fern < 0.6) | gut & (nah < 0); loch = ~np.isfinite(z[np.clip(N, 0, NY - 1).astype(int), np.clip(E, 0, NX - 1).astype(int)]) & innen & (fern < 2); see |= loch; H = np.where(see, np.minimum(H, -0.5), H); H = np.clip(H, -3, None) - R * R * 0.87 / (2 * 6371000)      # Erdkrümmung mit Lichtbrechung
    # Abstand zum Wasser an Land, für Strand und Baumgürtel
    land = np.nan_to_num(z, nan=-1) > 0.4; ufer = np.full(z.shape, 255, np.uint8); ufer[~land] = 0; meer = np.zeros_like(land); meer[:, :1500] = True; alt = -1; g0 = ~land[::4, ::4]; m = meer[::4, ::4] & g0
    while m.sum() != alt:
        alt = m.sum(); q = m.copy(); q[1:] |= m[:-1]; q[:-1] |= m[1:]; q[:, 1:] |= m[:, :-1]; q[:, :-1] |= m[:, 1:]; m = q & g0
    d4 = np.where(m, 0, 99).astype(np.int32)
    for _ in range(60): q = d4.copy(); q[1:] = np.minimum(q[1:], d4[:-1] + 1); q[:-1] = np.minimum(q[:-1], d4[1:] + 1); q[:, 1:] = np.minimum(q[:, 1:], d4[:, :-1] + 1); q[:, :-1] = np.minimum(q[:, :-1], d4[:, 1:] + 1); d4 = q
    uf = lambda e, n: d4[np.clip(n / 4, 0, d4.shape[0] - 1).astype(int), np.clip(e / 4, 0, d4.shape[1] - 1).astype(int)] * 4.0
    # Häuser: Lücken in den Bodenpunkten, kompakt und groß genug. Schmale lange Lücken sind Schluchten mit Bäumen
    y0, y1, x0, x1 = 1700, 4990, 1990, 3500; maske = (dst[y0:y1, x0:x1] >= 3) & (dst[y0:y1, x0:x1] < 40) & (np.nan_to_num(z[y0:y1, x0:x1], nan=-1) > 1.2); haus, gruen = [], []
    for p in flecken(maske):
        if len(p) < 12: continue
        c = p.mean(0); q = p - c; ev, ew = np.linalg.eigh(q.T @ q / len(p) + 1e-6 * np.eye(2)); b, l = np.sqrt(12 * np.maximum(ev, 0.2)); fuell = len(p) / max(l * b, 1); n, e = c[0] + y0, c[1] + x0; u = float(uf(np.array([e]), np.array([n]))[0])
        if fuell > 0.72 and l < 45 and l / b < 4.5 and u > 14: haus.append((e, n, l + 5, min(b, 22) + 5, math.atan2(ew[1, 1], ew[0, 1]), (3.4 if l * b < 90 else 6.2) + rng.uniform(0, 1.2)))
        else: gruen += [(p[i][1] + x0, p[i][0] + y0) for i in rng.choice(len(p), max(1, len(p) // 90), replace=False)]
    haus = np.array(haus); hz = z[haus[:, 1].astype(int), haus[:, 0].astype(int)]
    # Bäume: dichter Gürtel hinter dem Strand, lockere Gärten im Ort, dazu die Schluchten
    e, n = rng.uniform(2000, 3300, 60000), rng.uniform(1700, 4950, 60000); u, h = uf(e, n), z[n.astype(int), e.astype(int)]; frei = np.ones(len(e), bool)
    for a in range(0, len(e), 4000): frei[a:a + 4000] = (np.hypot(e[a:a + 4000, None] - haus[None, :, 0], n[a:a + 4000, None] - haus[None, :, 1]) > haus[None, :, 2] * 0.5 + 2).all(1)
    dichte = np.where((u > 12) & (u < 55), 0.55, np.where(u < 12, 0, np.where(e < 2700, 0.07, 0.045))); ok = frei & (np.nan_to_num(h, nan=-1) > 1.3) & (rng.uniform(size=len(e)) < dichte); baum = np.stack([e, n], 1)[ok]; g = np.array(gruen); g = g[np.nan_to_num(z[g[:, 1].astype(int), g[:, 0].astype(int)], nan=-1) > 1.0]; baum = np.r_[baum, g]
    bz = z[baum[:, 1].astype(int), baum[:, 0].astype(int)]; bu = uf(baum[:, 0], baum[:, 1]); bh = np.where(bu < 60, rng.uniform(8, 16, len(baum)), rng.uniform(4, 10, len(baum)))
    # Bebauung je Netzpunkt, damit der Ort auch zwischen den Häusern heller wirkt
    ort = np.zeros(E.shape)
    for a in range(len(R)):
        if RINGE[a] < 2200: ort[a] = np.minimum((np.hypot(E[a][:, None] - haus[None, :, 0], N[a][:, None] - haus[None, :, 1]) < 45).sum(1) / 7, 1)
    ufer_n = np.where(innen, uf(np.clip(E, 0, NX - 1), np.clip(N, 0, NY - 1)), 240); info = dict(fehler=fehler, gipfel=float(H.max()), abweichung=float(np.median(abs((nah - fern)[gut & (nah > 5)]))))
    return H, ort, ufer_n, haus, hz, baum, bz, bh, info


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf8'); H, ort, ufer, haus, hz, baum, bz, bh, info = bauen(); print(info); print(len(RINGE), 'Ringe x', H.shape[1], 'Richtungen,', len(haus), 'Häuser,', len(baum), 'Bäume')
    r = lambda a, k=1: np.round(np.asarray(a) * k).astype(np.int16); blob = [np.where(H < 3000, np.round(H * 10), 0).astype(np.int16).tobytes()]
    blob += [np.stack([r(haus[:, 0] - MITTE[0], 4), r(haus[:, 1] - MITTE[1], 4), r(hz, 10), r(haus[:, 2], 10), r(haus[:, 3], 10), r(haus[:, 4], 1000), r(haus[:, 5], 10)], 1).tobytes(), np.stack([r(baum[:, 0] - MITTE[0], 4), r(baum[:, 1] - MITTE[1], 4), r(bz, 10), r(bh, 10)], 1).tobytes()]
    blob += [np.round(ort * 255).astype(np.uint8).tobytes(), np.clip(ufer, 0, 255).astype(np.uint8).tobytes()]
    k = json.dumps(dict(mitte=MITTE, von=VON, schritt=SCHRITT, ringe=[round(float(a), 1) for a in RINGE], richtungen=H.shape[1], haeuser=len(haus), baeume=len(baum), quelle='Gelände: Litto3D Réunion 2016 (Shom/IGN, Licence Ouverte 2.0) und Copernicus GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, bereitgestellt durch COPERNICUS, EU und ESA)'), ensure_ascii=False).encode(); k += b' ' * (-(len(k) + 4) % 4)
    p = os.path.join(WURZEL, '..', 'public', 'saint-leu-land.bin'); open(p, 'wb').write(struct.pack('<I', len(k)) + k + b''.join(blob)); print(round(os.path.getsize(p) / 1e3), 'kB'); np.savez(os.path.join(WURZEL, 'land.npz'), H=H, ort=ort, ufer=ufer, haus=haus, baum=baum)
