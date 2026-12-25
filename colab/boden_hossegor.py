# Meeresboden, Strand und Düne von Hossegor aus den Messdaten zusammensetzen.
#   SPOT=hossegor python colab/boden_hossegor.py        liest daten/hossegor/ und schreibt daten/hossegor/boden.npz
#
# Quellen: Litto3D Nouvelle-Aquitaine 2020-2022 (Shom/IGN, 1 m, Höhen über IGN69) und das Fächerlot vom Canyon vor Capbreton
# (EMODnet/Shom, etwa 25 m, 6. bis 8.9.2013, Tiefen unter dem niedrigsten Gezeitenstand). Im Spiel zählt alles ab dem mittleren Meeresspiegel.
# Umrechnung nach den Höhenbezügen des Shom für Capbreton: Kartennull liegt 2,094 m unter IGN69, Mittelwasser 2,41 m und der niedrigste Stand 0,03 m darüber.
#
# Herkunft je Punkt wie in boden.py: gemessen = ein Laserpunkt liegt höchstens NAHE m entfernt, interpoliert = das Raster hat einen Wert, aber der nächste
# Punkt ist weiter weg, geschätzt = Lücke, von uns glatt geschlossen, grob = Fächerlot. Wo es gar nichts gibt (nördlich von 43,69 Grad weiter draußen und
# vor Capbreton), gilt das mittlere Tiefenprofil des Schelfs weiter. Auch das heißt geschätzt.
import glob, json, os, re, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boden import MESS, NAH, GESCHAETZT, GROB, bilinear
from boden_pipeline import schliessen
from spots import DATEN, NAME, SPOT, nach_grad

E0, N0, NULL = SPOT['e0'], SPOT['n0'], SPOT['null']
MX, MY, MN = 9000, 5000, 5000                                          # Mosaik der Laserkacheln: linke untere Ecke ab der Ecke des Spots, Kantenlänge
SPOT_X, SPOT_Y = (9000, 13000), (5000, 9000)                           # feines Raster um den Spot, 1 m
GROSS = dict(x0=600, y0=200, nx=3260, ny=3860, dx=4)                   # Rechengebiet, 4 m
LAT = -2.094 + 0.03                                                    # niedrigster Gezeitenstand über IGN69
NAHE = 2.0


def asc(pfad):
    """Eine Kachel aus Litto3D. Der Name nennt die Nordwestecke in km, Höhen über IGN69."""
    with open(pfad) as f: k = {a.lower(): float(b) for a, b in (f.readline().split() for _ in range(6))}; z = np.array(f.read().split(), np.float32).reshape(int(k['nrows']), int(k['ncols']))[::-1].copy()
    z[z <= -9999] = np.nan; halb = 0.5 if 'xllcorner' in k else 0; x, y = [k.get(c + 'llcenter', k.get(c + 'llcorner', 0) + halb) for c in 'xy']; assert k['cellsize'] == 1, k
    return round(x) - E0 - MX, round(y) - N0 - MY, z


def litto():
    z = np.full((MN + 1, MN + 1), np.nan, np.float32); n = 0
    for p in sorted(glob.glob(os.path.join(DATEN, 'litto3d', '**', 'MNT1m', '*.asc'), recursive=True)):
        x, y, a = asc(p); q = a[max(0, -y):, max(0, -x):]; x, y = max(x, 0), max(y, 0); q = q[:MN + 1 - y, :MN + 1 - x]; z[y:y + q.shape[0], x:x + q.shape[1]] = np.where(np.isfinite(q), q, z[y:y + q.shape[0], x:x + q.shape[1]]); n += 1
    return z, n


def canyon():
    """Fächerlot als Raster in Grad: Höhe über IGN69, Länge und Breite der Südwestzelle, Schritt."""
    r = [l.split(';') for l in open(glob.glob(os.path.join(DATEN, 'canyon_archiv', '*.emo'))[0])]; a = np.array([[float(v[0]), float(v[1]), float(v[4])] for v in r]); c = 1 / 3840; lo, la = a[:, :2].min(0)
    j, i = np.round((a[:, 0] - lo) / c).astype(int), np.round((a[:, 1] - la) / c).astype(int); z = np.full((i.max() + 1, j.max() + 1), np.nan, np.float32); z[i, j] = LAT - a[:, 2]; return z, lo, la, c


def aus_canyon(k, E, N):
    z, lo, la, c = k; x, y = nach_grad(E, N); i, j = (y - la) / c, (x - lo) / c; ok = (i >= 0) & (i < z.shape[0] - 1) & (j >= 0) & (j < z.shape[1] - 1); r = np.full(np.shape(E), np.nan, np.float32); r[ok] = bilinear(z, i[ok], j[ok]); return r


def abstand(maske, weit):
    """Abstand zum nächsten wahren Punkt in Rasterschritten, bis weit. Je Achse ein Durchgang mit Parabeln wäre genauer, hier reicht Zählen in acht Richtungen."""
    d = np.where(maske, 0, weit).astype(np.float32)
    for _ in range(int(weit)):
        q = d.copy()
        for y, x, w in ((0, 1, 1), (1, 0, 1), (0, -1, 1), (-1, 0, 1), (1, 1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (-1, -1, 1.414)):
            a = (slice(max(y, 0), d.shape[0] + min(y, 0)), slice(max(x, 0), d.shape[1] + min(x, 0))); b = (slice(max(-y, 0), d.shape[0] + min(-y, 0)), slice(max(-x, 0), d.shape[1] + min(-x, 0))); q[a] = np.minimum(q[a], d[b] + w)
        if (q == d).all(): break
        d = q
    return d


def weg_vom_rand(z, m):
    """Gewicht 0 am Rand gemessener Gebiete bis 1 nach m Schritten."""
    return np.clip(abstand(~np.isfinite(z), m) / m, 0, 1)


def punkte():
    """Mittlere Höhe der Laserpunkte je Quadratmeter, getrennt nach Jahr des Fluges (2020, 2021, 2023), im Mosaik. Wird aufgehoben."""
    zw = os.path.join(DATEN, 'punkte.npz')
    if os.path.exists(zw): d = np.load(zw); return {int(k[1:]): d[k] for k in d.files}
    import laspy
    s = {j: [np.zeros((MN + 1) * (MN + 1), np.float32), np.zeros((MN + 1) * (MN + 1), np.float32)] for j in (2020, 2021, 2023)}
    for p in sorted(glob.glob(os.path.join(DATEN, 'litto3d', '**', '*.laz'), recursive=True)):
        l = laspy.read(p); c = np.asarray(l.classification); x, y = np.round(np.asarray(l.x) - E0 - MX).astype(int), np.round(np.asarray(l.y) - N0 - MY).astype(int); z = np.asarray(l.z).astype(np.float32); t = np.asarray(l.gps_time)      # Sekunden seit 1980, minus eine Milliarde
        ok = (x >= 0) & (x <= MN) & (y >= 0) & (y <= MN) & ((c == 2) | (c == 40)); jahr = np.where(t < 293e6, 2020, np.where(t < 325e6, 2021, 2023))
        for j in s: m = ok & (jahr == j); k = y[m] * (MN + 1) + x[m]; s[j][0] += np.bincount(k, z[m], (MN + 1) ** 2).astype(np.float32); s[j][1] += np.bincount(k, None, (MN + 1) ** 2).astype(np.float32)
    r = {j: np.where(n > 0, a / np.maximum(n, 1), np.nan).reshape(MN + 1, MN + 1).astype(np.float32) for j, (a, n) in s.items()}; np.savez_compressed(zw, **{f'j{j}': a for j, a in r.items()}); return r


def grobgitter(): return np.meshgrid(GROSS['x0'] + np.arange(GROSS['nx']) * GROSS['dx'], GROSS['y0'] + np.arange(GROSS['ny']) * GROSS['dx'])


def schelf(z4, U, V, ufer):
    """Mittlere Tiefe je Abstand vom Ufer nördlich des Canyons, monoton nach draußen: füllt, wo nichts gemessen ist."""
    d = ufer(V) - U; m = np.isfinite(z4) & (V > 7000) & (d > -300); k = np.arange(-300, 12001, 100); w = np.array([np.median(z4[m & (abs(d - a) < 60)]) if (m & (abs(d - a) < 60)).sum() > 20 else np.nan for a in k]); g = np.isfinite(w)
    s = np.interp(k, k[g], w[g]); letzte = k[g][-1]; steil = (np.interp(letzte, k, s) - np.interp(letzte - 3000, k, s)) / 3000; s = np.where(k > letzte, np.interp(letzte, k, s) + steil * (k - letzte), s); return np.interp(d, k, np.minimum.accumulate(s))


def bauen():
    z, n = litto(); z = z - NULL; p = punkte(); fluege = {j: float(np.nanmedian(abs(z - (a - NULL))[(z < -1) & (z > -12)])) for j, a in p.items() if j < 2023}; da = np.isfinite(p[2020]) | np.isfinite(p[2023])      # so weit weicht das Raster von den Punkten des Fluges ab
    k = canyon(); U, V = grobgitter(); c = aus_canyon(k, U, V) - NULL
    # Mosaik auf 4 m: Mittel über 4 x 4, wo alle da sind
    m = GROSS['dx']; i0, j0 = (MY - GROSS['y0']) // m, (MX - GROSS['x0']) // m; ny, nx = min(MN // m, GROSS['ny'] - i0), min(MN // m, GROSS['nx'] - j0); f = z[:ny * m, :nx * m].reshape(ny, m, nx, m); L = np.full(U.shape, np.nan, np.float32); L[i0:i0 + ny, j0:j0 + nx] = f.mean((1, 3))
    d = (L - c)[np.isfinite(L) & np.isfinite(c) & (L < -6)]; versatz, streu = float(np.median(d)), float(np.median(abs(d - np.median(d))))
    # Uferlinie je Zeile, außerhalb der Kacheln geradlinig weiter
    y = np.arange(10, MN, 10); x = np.array([np.nonzero(np.nan_to_num(z[i], nan=-99) > 0)[0][0] for i in y]) + MX; g = y > 100; a = np.polyfit(y[g] + MY, x[g], 1); ufer = lambda v: np.where((v > MY + 100) & (v < MY + MN - 10), np.interp(v, y + MY, x), np.polyval(a, v))
    # Lücken des Lasers im feinen Raster. Klein ist, was vom nächsten Wert höchstens 40 m weg ist: glatt schließen
    q = z[SPOT_Y[0] - MY:SPOT_Y[1] - MY, SPOT_X[0] - MX:SPOT_X[1] - MX].copy(); nah = da[SPOT_Y[0] - MY:SPOT_Y[1] - MY, SPOT_X[0] - MX:SPOT_X[1] - MX]; loch = ~np.isfinite(q)
    w4 = weg_vom_rand(np.where(np.isfinite(c), c, np.nan), 25); grund = np.where(np.isfinite(L), L, np.nan); S = schelf(np.where(np.isfinite(L), L, c + versatz), U, V, ufer); G = np.where(np.isfinite(c), np.nan_to_num(c + versatz) * w4 + S * (1 - w4), S)      # Fächerlot, am Rand über 100 m in das mittlere Schelfprofil
    X, Y = np.meshgrid(np.arange(*SPOT_X), np.arange(*SPOT_Y)); fein = bilinear(G, (Y - GROSS['y0']) / m - 0.375, (X - GROSS['x0']) / m - 0.375).astype(np.float32)
    weit = abstand(~loch, 41) > 40; weit[0] |= loch[0]; weit[-1] |= loch[-1]; weit[:, 0] |= loch[:, 0]; klein = loch & ~weit; zz = np.where(weit, fein, q); zz = schliessen(zz, klein, fein, 600); aussen = np.where(weit, GROB, 0)
    gemessen = np.where(abstand(nah, 4) <= NAHE, MESS, NAH); gemessen[(X >= 11000) & ((Y < 6000) | (Y >= 7000)) | (X >= 12000)] = MESS; h = np.where(weit, GROB, np.where(klein, GESCHAETZT, gemessen)).astype(np.uint8)      # diese Punktdateien sind nicht ausgepackt, dort liegen Strand und Düne, die der Laser lückenlos sieht
    # Alles zusammen auf 4 m, Übergang vom Laser zum Fächerlot über 80 m
    B = G.copy(); H = np.where(w4 > 0.5, GROB, GESCHAETZT).astype(np.uint8); w = weg_vom_rand(L, 20); land = U > ufer(V) - 60; w = np.where(land & np.isfinite(L), 1, w); B = np.where(np.isfinite(L), np.nan_to_num(L) * w + G * (1 - w), G); H = np.where(np.isfinite(L), MESS, H)
    ii, jj = (SPOT_Y[0] - GROSS['y0']) // m, (SPOT_X[0] - GROSS['x0']) // m; kk, ll = min(zz.shape[0] // m, GROSS['ny'] - ii), min(zz.shape[1] // m, GROSS['nx'] - jj); s = (slice(ii, ii + kk), slice(jj, jj + ll)); fz = zz[:kk * m, :ll * m].reshape(kk, m, ll, m).mean((1, 3)); fh = h[:kk * m, :ll * m].reshape(kk, m, ll, m).max((1, 3)); innen = fh < GROB; B[s] = np.where(innen, fz, B[s]); H[s] = np.where(innen, fh, H[s])
    B = np.where(U > ufer(V) + 400, np.maximum(B, 3.0), B)      # Seen und Kanäle hinter der Düne sind hier kein Wasser
    return zz, h, B.astype(np.float32), H, dict(kacheln=n, versatz=versatz, streuung=streu, fluege=fluege, ufer=[float(v) for v in a], leer=int((~np.isfinite(B)).sum()))


if __name__ == '__main__':
    assert NAME == 'hossegor', 'bitte mit SPOT=hossegor aufrufen'; sys.stdout.reconfigure(encoding='utf8'); zz, h, B, H, b = bauen()
    print(f"{b['kacheln']} Laserkacheln. Das Raster weicht im Median {b['fluege'][2020]:.2f} m von den Punkten von 2020 ab, {b['fluege'][2021]:.2f} m von denen von 2021: Es zeigt den September 2020"); print(f"Laser (2020) und Fächerlot (2013) unterscheiden sich um {b['versatz']:+.2f} m (Streuung {b['streuung']:.2f} m), {b['leer']} leere Punkte im Rechengebiet, tiefste Stelle {B.min():.0f} m")
    for name, y0, y1 in (('La Nord', 5000, 5700), ('La Gravière', 5700, 6400), ('Les Culs Nuls', 6400, 7100), ('Estagnots', 7100, 8000)):
        q = zz[y0 - SPOT_Y[0]:y1 - SPOT_Y[0]]; g = h[y0 - SPOT_Y[0]:y1 - SPOT_Y[0]]; m = (q < 0) & (q > -8); print(f'  {name}: Wasser bis 8 m zu {100 * (g[m] == MESS).mean():.0f} % gemessen, {100 * (g[m] == NAH).mean():.0f} % interpoliert, {100 * (g[m] == GESCHAETZT).mean():.0f} % Lücke geschätzt, {100 * (g[m] == GROB).mean():.0f} % grob')
    np.savez_compressed(os.path.join(DATEN, 'boden.npz'), spot=zz.astype(np.float32), spot_h=h, spot_ecke=(SPOT_X[0], SPOT_Y[0]), gross=B, gross_h=H, gross_lage=[GROSS[k] for k in ('x0', 'y0', 'dx')], bericht=json.dumps(b)); print('geschrieben: boden.npz')
