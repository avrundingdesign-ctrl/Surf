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
