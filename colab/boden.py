# Meeresboden und Küste von Saint-Leu aus den Messdaten zusammensetzen.
#   python colab/boden.py            liest daten/ und schreibt daten/boden.npz
#
# Quellen: Litto3D Réunion 2016 (Shom/IGN, 1 m, Höhen über dem Nullpunkt REUN89) und das Tiefenmodell
# HOMONIM La Réunion (Shom, etwa 100 m, Nullpunkt niedrigster Gezeitenstand). Beide Licence Ouverte 2.0.
# Jeder Punkt bekommt eine Herkunft, damit Geschätztes nie als gemessen durchgeht:
MESS, NAH, GESCHAETZT, GROB = 0, 1, 2, 3
HERKUNFT = ['gemessen', 'zwischen Messpunkten interpoliert', 'Lücke, von uns geschätzt', 'grobes Tiefenmodell']
import glob, math, os, re, struct, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

WURZEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'daten')
E0, N0, NX, NY = 320000, 7655000, 5000, 5000                # Kachel 0320_7660: linke untere Ecke in UTM 40 Süd


def tif8(pfad):
    """Unkomprimiertes 8-Bit-Bild, wie es die beiden Masken sind."""
    d = open(pfad, 'rb').read(); e = '<' if d[:2] == b'II' else '>'; off, = struct.unpack(e + 'I', d[4:8]); n, = struct.unpack(e + 'H', d[off:off + 2]); t = {}
    for i in range(n):
        tag, typ, c = struct.unpack(e + 'HHI', d[off + 2 + i * 12:off + 10 + i * 12]); g = {3: 2, 4: 4}.get(typ)
        if not g: continue
        p = off + 10 + i * 12
        if g * c > 4: p, = struct.unpack(e + 'I', d[p:p + 4])
        t[tag] = struct.unpack(e + {2: 'H', 4: 'I'}[g] * c, d[p:p + g * c])
    if t.get(259, (1,))[0] != 1: raise ValueError('gepacktes TIFF: ' + pfad)
    return np.frombuffer(b''.join(d[a:a + b] for a, b in zip(t[273], t[279])), np.uint8).reshape(t[257][0], t[256][0])


def kachel(ordner):
    e, n = map(int, re.search(r'REU_(\d{4})_(\d{4})_', ordner).groups()); hol = lambda u: glob.glob(os.path.join(ordner, u, '*'))[0]
    with open(hol('MNT1m')) as f: kopf = [f.readline().split() for _ in range(6)]; z = np.array(f.read().split(), np.float32).reshape(1000, 1000)
    k = {a.lower(): float(b) for a, b in kopf}; halb = 0.5 if 'xllcorner' in k else 0          # manche Kacheln nennen die Ecke, manche die Mitte des Punkts
    x, y = [k.get(c + 'llcenter', k.get(c + 'llcorner', 0) + halb) for c in 'xy']; assert k['cellsize'] == 1 and x == e * 1000 and y == n * 1000 - 999, (ordner, k)
    z[z <= -9999] = np.nan
    return e * 1000 - E0, n * 1000 - 999 - N0, z[::-1], tif8(hol('Masque_Distance'))[::-1], tif8(hol('Masque_Source'))[::-1]


def litto():
    """Mosaik [Nord, Ost] in 1 m, Zeile 0 ist Süden. Höhe, Abstand zum nächsten Messpunkt, Quelle."""
    z = np.full((NY + 1, NX + 1), np.nan, np.float32); dst = np.full(z.shape, 255, np.uint8); src = np.zeros(z.shape, np.uint8)
    with ProcessPoolExecutor(6) as ex:
        for x, y, a, b, c in ex.map(kachel, sorted(glob.glob(os.path.join(WURZEL, 'litto3d', 'roh', '0320_7660', 'LITTO3D_*')))):
            z[y:y + 1000, x:x + 1000] = a; dst[y:y + 1000, x:x + 1000] = b; src[y:y + 1000, x:x + 1000] = c
    return z, dst, src


def utm(lon, lat):
    """WGS84/RGR92 nach UTM 40 Süd, als Meter ab der linken unteren Ecke der Kachel (Krüger-Reihe)."""
    a, f = 6378137.0, 1 / 298.257222101; n = f / (2 - f); A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64); e = 2 * math.sqrt(n) / (1 + n)
    al = (n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240); p = np.radians(lat); l = np.radians(np.asarray(lon) - 57)
    t = np.sinh(np.arctanh(np.sin(p)) - e * np.arctanh(e * np.sin(p))); xi = np.arctan2(t, np.cos(l)); eta = np.arctanh(np.sin(l) / np.sqrt(1 + t * t)); E, N = eta, xi
    for j, c in enumerate(al, 1): E = E + c * np.cos(2 * j * xi) * np.sinh(2 * j * eta); N = N + c * np.sin(2 * j * xi) * np.cosh(2 * j * eta)
    return 500000 + 0.9996 * A * E - E0, 10000000 + 0.9996 * A * N - N0


def bilinear(a, y, x):
    y = np.clip(y, 0, a.shape[0] - 1.001); x = np.clip(x, 0, a.shape[1] - 1.001); i, j = y.astype(int), x.astype(int); u, v = y - i, x - j
    return (a[i, j] * (1 - v) + a[i, j + 1] * v) * (1 - u) + (a[i + 1, j] * (1 - v) + a[i + 1, j + 1] * v) * u


def fuellen(z, loch, runden=4000):
    """Löcher glatt schließen: jeder Punkt wird zum Mittel seiner Nachbarn, der gemessene Rand bleibt fest."""
    z = z.copy(); ii, jj = np.nonzero(loch); fest = np.isfinite(z) & ~loch
    if not len(ii): return z
    z[loch] = np.nanmean(z[fest]); i0, i1, j0, j1 = ii.min() - 1, ii.max() + 2, jj.min() - 1, jj.max() + 2; a = z[i0:i1, j0:j1].astype(np.float64); m = loch[i0:i1, j0:j1]
    rot = (np.add.outer(np.arange(a.shape[0]), np.arange(a.shape[1])) % 2).astype(bool)
    for _ in range(runden):                                                               # Überrelaxation, schachbrettweise
        for farbe in (rot, ~rot):
            r = np.zeros_like(a); r[1:-1, 1:-1] = 0.25 * (a[2:, 1:-1] + a[:-2, 1:-1] + a[1:-1, 2:] + a[1:-1, :-2]) - a[1:-1, 1:-1]; q = m & farbe; a[q] += 1.9 * r[q]
        if abs(r[m]).max() < 1e-4: break
    z[i0:i1, j0:j1] = a; return z


def homonim():
    p = glob.glob(os.path.join(WURZEL, 'homonim', 'roh', '**', '*.asc'), recursive=True)[0]
    with open(p) as f: k = {a.lower(): float(b) for a, b in (f.readline().split() for _ in range(6))}; a = np.array(f.read().split(), np.float32).reshape(int(k['nrows']), int(k['ncols']))[::-1].copy()
    a[a <= -9999] = np.nan; return a, k['xllcorner'] + 0.0005, k['yllcorner'] + 0.0005, k['cellsize']


GROSS = dict(x0=-3000, y0=-3000, nx=1500, ny=2375, dx=4)                                  # Rechengebiet um den Spot, 4 m


def bauen():
    z, dst, src = [a[:, :3001] for a in litto()]; nx = 3000                                # weiter östlich ist nur Land
    h = np.where(np.isfinite(z), np.where(dst > 10, NAH, MESS), GESCHAETZT).astype(np.uint8)
    # Löcher im Riff: ohne Höhe und ringsum von Messwerten umgeben (das offene Meer dagegen reicht bis an den Rand)
    loch = ~np.isfinite(z); offen = np.zeros_like(loch); offen[:, 0] = loch[:, 0]; alt = -1
    while offen.sum() != alt:
        alt = offen.sum()
        for ax, r in ((1, 1), (0, 1), (0, -1), (1, -1)):
            b = np.flip(offen, ax) if r < 0 else offen; m = np.flip(loch, ax) if r < 0 else loch; b = np.moveaxis(b, ax, 0).copy(); m = np.moveaxis(m, ax, 0)
            for i in range(1, len(b)): b[i] |= b[i - 1] & m[i]
            b = np.moveaxis(b, 0, ax); offen |= np.flip(b, ax) if r < 0 else b
    loch &= ~offen; loch[-1] = loch[:, -1] = False
    zz = z.copy(); rest = loch.copy(); teile = []
    while rest.any():                                                                      # jedes Loch einzeln
        i, j = np.unravel_index(rest.argmax(), rest.shape); t = np.zeros_like(rest); a0, a1, b0, b1 = max(i - 5, 0), min(i + 400, z.shape[0]), max(j - 300, 0), min(j + 300, z.shape[1]); s = np.zeros((a1 - a0, b1 - b0), bool); s[i - a0, j - b0] = True; r = rest[a0:a1, b0:b1]; alt = 0
        while s.sum() != alt:
            alt = s.sum(); g = s.copy(); g[1:] |= s[:-1]; g[:-1] |= s[1:]; g[:, 1:] |= s[:, :-1]; g[:, :-1] |= s[:, 1:]; s = g & r
        t[a0:a1, b0:b1] = s; rest &= ~t; teile.append((int(s.sum()), a0 + np.nonzero(s)[0].min(), a0 + np.nonzero(s)[0].max(), b0 + np.nonzero(s)[1].min(), b0 + np.nonzero(s)[1].max()))
        if s.sum() < 60000: zz = fuellen(zz, t)
    # Grobes Tiefenmodell auf dieselbe Nullhöhe bringen: Unterschied dort messen, wo es beide gibt
    a, lo, la, c = homonim(); X = GROSS['x0'] + np.arange(GROSS['nx']) * GROSS['dx']; Y = GROSS['y0'] + np.arange(GROSS['ny']) * GROSS['dx']
    LO, LA = np.meshgrid(np.arange(55.18, 55.36, c), np.arange(-21.26, -21.10, c)); xx, yy = utm(LO, LA); A = np.stack([np.ones(LO.size), LO.ravel() - 55.27, LA.ravel() + 21.18], 1)
    # Umkehrung UTM -> Grad reicht hier als quadratische Näherung
    q = lambda x, y: np.stack([np.ones(np.size(x)), np.ravel(x) / 1e4, np.ravel(y) / 1e4, (np.ravel(x) / 1e4) ** 2, np.ravel(x) * np.ravel(y) / 1e8, (np.ravel(y) / 1e4) ** 2], 1)
    kl, *_ = np.linalg.lstsq(q(xx, yy), LO.ravel(), rcond=None); kb, *_ = np.linalg.lstsq(q(xx, yy), LA.ravel(), rcond=None); grad = lambda x, y: ((q(x, y) @ kl).reshape(np.shape(x)), (q(x, y) @ kb).reshape(np.shape(x)))
    fehler = max(abs(q(xx, yy) @ kl - LO.ravel()).max(), abs(q(xx, yy) @ kb - LA.ravel()).max()) * 111000
    hol = lambda x, y: (lambda g: bilinear(a, (g[1] - la) / c, (g[0] - lo) / c))(grad(x, y))
    U, V = np.meshgrid(X, Y); grob = hol(U, V)
    yi, xi = np.meshgrid(np.arange(50, NY, 25), np.arange(50, nx, 25), indexing='ij'); d = hol(xi.astype(float), yi.astype(float)) - z[yi, xi]; m = np.isfinite(d) & (z[yi, xi] < -8) & (z[yi, xi] > -40) & (dst[yi, xi] < 4); versatz = float(np.median(d[m])); streu = float(np.median(abs(d[m] - versatz)))
    # Zusammensetzen in 4 m (Mittel über 4 x 4 Punkte), Übergang zum groben Modell über 60 m
    B = np.full(U.shape, np.nan, np.float32); H = np.full(U.shape, GROB, np.uint8); n = GROSS['dx']; i0, j0 = -GROSS['y0'] // n, -GROSS['x0'] // n; k, l = NY // n, nx // n
    fein = zz[:NY, :nx].reshape(k, n, l, n); teil = np.isfinite(fein).all((1, 3)); B[i0:i0 + k, j0:j0 + l] = np.where(teil, np.where(teil, np.nan_to_num(fein).mean((1, 3)), 0), np.nan); H[i0:i0 + k, j0:j0 + l] = np.where(teil, h[:NY, :nx].reshape(k, n, l, n).max((1, 3)), GROB)
    innen = np.isfinite(B); w = innen.astype(np.float32)
    for _ in range(15):
        g = w.copy(); g[1:] = np.minimum(g[1:], w[:-1] + 1 / 15); g[:-1] = np.minimum(g[:-1], w[1:] + 1 / 15); g[:, 1:] = np.minimum(g[:, 1:], w[:, :-1] + 1 / 15); g[:, :-1] = np.minimum(g[:, :-1], w[:, 1:] + 1 / 15); w = np.minimum(g, innen)
    grob = grob - versatz; land = ~np.isfinite(grob); w = np.where(land & innen, 1, w); boden = np.where(land, np.where(innen, B, 5.0), w * np.nan_to_num(B) + (1 - w) * np.nan_to_num(grob)).astype(np.float32)
    bericht = dict(luecken=[(f, int(s0), int(s1), int(w0), int(w1)) for f, s0, s1, w0, w1 in teile], versatz=versatz, streuung=streu, lagefehler=float(fehler), punkte=int(m.sum()))
    return z, zz, h, boden, H, bericht


if __name__ == '__main__':
    import json; sys.stdout.reconfigure(encoding='utf8'); z, zz, h, boden, H, b = bauen()
    print(f"Grobes Modell liegt {b['versatz']:+.2f} m neben Litto3D (Streuung {b['streuung']:.2f} m, {b['punkte']} Punkte), Umrechnungsfehler {b['lagefehler']:.2f} m")
    for f, s0, s1, w0, w1 in b['luecken']: print(f'  Lücke {f} m²: Nord {s0} bis {s1}, Ost {w0} bis {w1}')
    np.savez_compressed(os.path.join(WURZEL, 'boden.npz'), spot=zz[2400:4600, 1000:2600], spot_h=h[2400:4600, 1000:2600], spot_ecke=(1000, 2400), gross=boden, gross_h=H, gross_lage=[GROSS[k] for k in ('x0', 'y0', 'dx')], bericht=json.dumps(b)); print('geschrieben: daten/boden.npz')
