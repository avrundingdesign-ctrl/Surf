# Gelände, Fort, Häuser und Bodenkarte der Küste von Nazaré für Blender und fürs Spiel vorbereiten.
#   SPOT=nazare python colab/kueste_nazare.py       liest daten/nazare/, schreibt daten/nazare/kueste/vorlage.npz und karte.png
# Danach kueste/nazare.py in Blender, dann
#   SPOT=nazare python colab/kueste_nazare.py packen     schreibt public/nazare-land.bin, nazare-fels.webp, nazare-fort.webp, nazare-boden.webp
#
# Gemessen: Höhen an Land aus dem Laserscan 2011 (rund 11 x 14 m), dahinter Copernicus GLO-30. Von Hand kartiert: Kanten der Klippen, Umrisse
# von Fort und Häusern, Wege (OpenStreetMap). Geschätzt: wie steil die Wand zwischen zwei Messpunkten steht. Der Laser sieht die Klippe
# nur als Rampe über ein bis zwei Punkte, hier steht sie senkrecht auf der kartierten Kante. Auch die Gestalt des Felsens Guilhim und
# alle Farben sind geschätzt.
# Achsen: Ost, Nord ab Leuchtturm, Höhe über Mittelwasser.
import json, math, os, sys
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.interpolate import RectBivariateSpline
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boden_nazare import NULL, emo
from raster import geotiff
from spots import DATEN, NAME, nach_grad, nach_utm
from PIL import Image, ImageDraw

ZIEL = os.path.join(DATEN, 'kueste'); SONNE = (16.4, 236.0)                      # 15. Februar, gegen 16.30 Uhr UTC: Höhe und Richtung in Grad, gerechnet
KOPF = dict(x0=-160, y0=-190, x1=640, y1=480, d=1.0)                              # die Landspitze, fein
KARTE = dict(x0=-300, y0=-900, x1=2100, y1=5100, d=3.0)                          # Bodenkarte von oben
RINGE = np.r_[np.arange(0, 1400, 22), np.geomspace(1400, 24000, 60)]             # grobes Gelände, Kreise um MITTE
MITTE, VON, BIS, SCHRITT = (-500.0, 350.0), -14.0, 196.0, 0.7
lin = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1); glatt = lambda a, b, x: lin(a, b, x) ** 2 * (3 - 2 * lin(a, b, x))


def osm():
    o = json.load(open(os.path.join(DATEN, 'osm', 'nazare.json')))['elements']; r = []
    for e in o:
        g = e.get('geometry') or next((m['geometry'] for m in e.get('members', []) if m.get('role') == 'outer' and m.get('geometry')), None)
        if not g or len(g) < 2: continue
        E, N = nach_utm(np.array([q['lon'] for q in g]), np.array([q['lat'] for q in g])); r.append((e.get('tags', {}), np.stack([E, N], 1)))
    return r


class Gelaende:
    def __init__(s):
        a, w, su, d = emo(os.path.join(DATEN, 'lidar', '590_HR_Lidar_Centro.emo'), 7680, (-9.13, 39.53, -9.03, 39.69)); leer = ~np.isfinite(a); weg, (i, j) = distance_transform_edt(leer, return_indices=True); s.innen = distance_transform_edt(np.pad(weg <= 1.5, 1))[1:-1, 1:-1]; s.laser = a[i, j] - NULL; s.lage = (w, su, d)
        s.cop, s.lo, s.la, s.sx, s.sy = geotiff(os.path.join(DATEN, 'glo30.tif'), (-9.3, 39.4, -8.75, 39.85)); s.cop = np.nan_to_num(s.cop); s.kanten = []
    def roh(s, x, y):
        lo, la = nach_grad(x, y); p = [(la - s.lage[1]) / s.lage[2], (lo - s.lage[0]) / s.lage[2]]; z = map_coordinates(s.laser, p, order=1, mode='nearest'); w = np.clip((map_coordinates(s.innen, p, order=1, cval=0.0) - 1) / 5, 0, 1)
        c = map_coordinates(s.cop, [(s.la - la) / s.sy - 0.5, (lo - s.lo) / s.sx - 0.5], order=1, mode='nearest'); return z * w + c * (1 - w)
    def hoehe(s, x, y):
        """Mit senkrecht gestellten Kanten: Nahe einer kartierten Kante gilt auf jeder Seite die Höhe, die der Laser ein Stück weiter weg gemessen hat."""
        X, Y = np.asarray(x, float).copy(), np.asarray(y, float).copy(); xx, yy = X.ravel().copy(), Y.ravel().copy()
        for A, B, R in s.kanten:                                          # Kante als Strecken A -> B, R = so breit verwischt der Laser sie
            nah = np.nonzero((xx > A[:, 0].min() - R - 1) & (xx < A[:, 0].max() + R + 1) & (yy > A[:, 1].min() - R - 1) & (yy < A[:, 1].max() + R + 1))[0]
            for t in range(0, len(nah), 20000):
                k = nah[t:t + 20000]; p = np.stack([xx[k], yy[k]], 1)[:, None]; u = B - A; f = np.clip(((p - A) * u).sum(2) / np.maximum((u ** 2).sum(1), 1e-9), 0, 1); q = A + f[..., None] * u; v = p - q; w = np.hypot(v[..., 0], v[..., 1]); i = w.argmin(1); r = np.arange(len(k)); d = w[r, i]
                m = d < R; n = v[r, i] / np.maximum(d, 1e-6)[:, None]; seite = np.sign(u[i, 0] * v[r, i, 1] - u[i, 1] * v[r, i, 0]); quer = np.stack([-u[i, 1], u[i, 0]], 1) / np.hypot(*u[i].T)[:, None] * np.where(seite == 0, 1, seite)[:, None]; n = np.where(d[:, None] < 0.3, quer, n)
                neu = R * (0.72 + 0.28 * d / R); xx[k] = np.where(m, q[r, i, 0] + n[:, 0] * neu, xx[k]); yy[k] = np.where(m, q[r, i, 1] + n[:, 1] * neu, yy[k])
        return s.roh(xx, yy).reshape(X.shape)


def im_vieleck(x, y, p):
    r = np.zeros(np.shape(x), bool); q = np.roll(p, -1, 0)
    for (a, b), (c, d) in zip(p, q): t = (b > y) != (d > y); r ^= t & (x < (c - a) * (y - b) / np.where(d == b, 1e-9, d - b) + a)
    return r


def zu_strecke(x, y, p):
    """Abstand zu einem Linienzug."""
    d = np.full(np.shape(x), 1e9)
    for a, b in zip(p[:-1], p[1:]): u = b - a; f = np.clip(((x - a[0]) * u[0] + (y - a[1]) * u[1]) / max(u @ u, 1e-9), 0, 1); d = np.minimum(d, np.hypot(x - a[0] - f * u[0], y - a[1] - f * u[1]))
    return d


def hausliste(alle, g):
    o = []; rng = np.random.default_rng(4)
    for t, p in alle:
        if 'building' not in t or t.get('historic') == 'fort' or t['building'] in ('roof', 'ruins'): continue
        q = p[:-1] if np.allclose(p[0], p[-1]) else p
        if len(q) < 3: continue
        u = np.roll(q, -1, 0) - q; k = u[np.argmax((u ** 2).sum(1))]; k = k / np.hypot(*k); m = np.array([-k[1], k[0]]); a, b = q @ k, q @ m; l, br = np.ptp(a), np.ptp(b); c = (a.max() + a.min()) / 2 * k + (b.max() + b.min()) / 2 * m
        if br > l: l, br, k = br, l, m
        voll = abs(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])) / 2 / (l * br); br *= max(voll, 0.35) if l * br > 150 else 1         # L-förmige und zerklüftete Umrisse: Kasten auf die echte Grundfläche schrumpfen
        if l < 4 or br < 3 or l > 90: continue
        zahl = lambda s: float(s.split()[0]) if s and s.split()[0].replace('.', '', 1).isdigit() else None; h, st = zahl(t.get('height')), zahl(t.get('building:levels')); kirche = t['building'] in ('church', 'chapel')
        o.append((c[0], c[1], l, br, math.atan2(k[1], k[0]), h or (3.0 * st + 0.4 if st else 9.0 if kirche else (3.3 if l * br < 60 else 6.2 if l * br < 260 else 7.0) + rng.uniform(-0.3, 1.6)), 1.0 if kirche else 0.0))
    o = np.array(o); z = g.roh(o[:, 0], o[:, 1]); return np.c_[o, z]


def himmel_und_schatten(z, d, sonne, weit=700):
    """Sonne mit Schlagschatten und freier Himmel für ein Höhenfeld (Zeilen nach Norden)."""
    a, r = math.radians(sonne[0]), math.radians(sonne[1]); s = np.array([math.sin(r) * math.cos(a), math.cos(r) * math.cos(a), math.sin(a)]); gy, gx = np.gradient(z, d); n = np.stack([-gx, -gy, np.ones_like(z)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); licht = np.maximum(n @ s, 0)
    hori = np.full(z.shape, -9.0); i, j = np.indices(z.shape); t = d
    while t < weit: h = map_coordinates(z, [i + math.cos(r) * t / d, j + math.sin(r) * t / d], order=1, mode='nearest'); hori = np.maximum(hori, (h - z) / t); t *= 1.12 if t > 12 * d else 1.0; t += d if t <= 12 * d else 0
    frei = np.zeros(z.shape)
    for w in np.arange(12) * math.pi / 6:
        m = np.zeros(z.shape); t = 2 * d
        while t < 260: m = np.maximum(m, (map_coordinates(z, [i + math.cos(w) * t / d, j + math.sin(w) * t / d], order=1, mode='nearest') - z) / t); t *= 1.7
        frei += (1 - m / np.hypot(1, m)) / 12
    return licht * glatt(-0.012, 0.012, math.tan(a) - hori), frei, n


def rauschen(x, y, groesse, seed):
    """Glattes Rauschen zwischen -1 und 1, Knubbel in Metern."""
    r = np.random.default_rng(seed).uniform(-1, 1, (256, 256)); return map_coordinates(r, [(y / groesse) % 255, (x / groesse) % 255], order=1, mode='wrap')


def wolke(x, y, groesse, seed, stufen=4): return sum(rauschen(x + 17 * k, y - 31 * k, groesse / 2 ** k, seed + k) * 0.55 ** k for k in range(stufen)) / 1.8


def bodenkarte(g, alle, haus):
    """Farbe mal Licht von oben. Farben sind geschätzt nach Ansicht freier Fotos: heller Sand, graugrünes Gestrüpp auf der Düne, ockerfarbene Erde an der Landspitze, Kiefern auf dem Rücken."""
    K = KARTE; X, Y = np.meshgrid(np.arange(K['x0'], K['x1'], K['d']) + K['d'] / 2, np.arange(K['y0'], K['y1'], K['d']) + K['d'] / 2); z = np.concatenate([g.hoehe(X[k:k + 200], Y[k:k + 200]) for k in range(0, len(X), 200)]); gy, gx = np.gradient(gaussian_filter(z, 1), K['d']); steil = np.hypot(gx, gy)
    n1, n2, n3 = wolke(X, Y, 160, 1), wolke(X, Y, 38, 5), wolke(X, Y, 9, 9); f = np.zeros(z.shape + (3,)); mix = lambda w, c: f.__setitem__(Ellipsis, f * (1 - w[..., None]) + np.array(c) * w[..., None])
    f[:] = (0.140, 0.134, 0.074); mix(glatt(-0.1, 0.5, n1 + 0.6 * n2), (0.088, 0.096, 0.050)); mix(glatt(0.1, 0.7, n2 + 0.7 * n3 - 0.3 * n1), (0.215, 0.185, 0.105))         # Gestrüpp, dunklere Büsche, trockenes Gras
    wald = np.zeros(z.shape); sand = np.zeros(z.shape); stadt = np.zeros(z.shape)
    for t, p in alle:
        if t.get('natural') == 'wood' or t.get('landuse') == 'forest': wald = np.maximum(wald, im_vieleck(X, Y, p))
        if t.get('natural') in ('beach', 'sand'): sand = np.maximum(sand, im_vieleck(X, Y, p))
        if t.get('landuse') in ('residential', 'retail', 'construction'): stadt = np.maximum(stadt, im_vieleck(X, Y, p))
    mix(gaussian_filter(wald, 1.2) * 0.9, (0.040, 0.062, 0.026)); mix(gaussian_filter(stadt, 1.5) * 0.6, (0.24, 0.215, 0.175))
    strand = glatt(8.6, 6.4, z + 1.2 * n2 + 0.5 * n3) * glatt(0.42, 0.24, steil); strand = np.maximum(strand, gaussian_filter(sand, 1.5) * glatt(12, 8, z)); mix(strand, (0.52, 0.405, 0.265)); f *= (1 + 0.10 * n2 + 0.10 * n3)[..., None]; mix(strand * glatt(2.6, 1.0, z + 0.5 * n1), (0.27, 0.205, 0.135))
    spitze = glatt(430, 230, X) * glatt(330, 230, Y) * glatt(-160, -120, Y) * (z > 12); mix(spitze * glatt(-0.35, 0.35, n2 + 0.5 * n3 + glatt(160, 40, X) - 0.35), (0.36, 0.255, 0.155))                  # nackte Erde um das Fort
    mix(glatt(0.55, 1.1, steil) * (z > 3), (0.33, 0.265, 0.185))
    breite = dict(secondary=7, tertiary=6, unclassified=6, residential=5, service=4, pedestrian=6, track=3.4, footway=2, path=1.6, steps=2)
    for t, p in alle:
        b = breite.get(t.get('highway'))
        if not b: continue
        q = (X > p[:, 0].min() - 9) & (X < p[:, 0].max() + 9) & (Y > p[:, 1].min() - 9) & (Y < p[:, 1].max() + 9)
        if q.any(): w = np.zeros(z.shape); w[q] = glatt(b / 2 + 1.6, b / 2 - 0.8, zu_strecke(X[q], Y[q], p)); erde = b < 4; mix(w * (0.7 if erde else 0.9), (0.38, 0.29, 0.19) if erde else (0.150, 0.145, 0.140))
    zz = z.copy()
    for h in haus: q = (abs(X - h[0]) < 60) & (abs(Y - h[1]) < 60); u, v = X[q] - h[0], Y[q] - h[1]; c, s = math.cos(h[4]), math.sin(h[4]); m = (abs(u * c + v * s) < h[2] / 2) & (abs(-u * s + v * c) < h[3] / 2); k = zz[q]; k[m] = np.maximum(k[m], h[7] + h[5]); zz[q] = k          # Häuser werfen Schatten
    wh = wald * glatt(-0.2, 0.3, n3 + 0.4 * n2) * 7.0; licht, frei, _ = himmel_und_schatten(zz + wh, K['d'], SONNE); licht = gaussian_filter(licht, 0.6)
    # Farbe mal (Sonne + Himmel), wie licht() in src/land.js, dazu etwas Rücklicht vom Sand
    return f, f * (licht[..., None] * np.array((2.1, 1.75, 1.32)) + frei[..., None] * np.array((0.34, 0.41, 0.52)) + 0.05), z, strand


# ---- Packen fürs Spiel. Achsen dort: Ost, hoch, Süd ----
FELD = (-108, -128, 632, 402)                                                   # Ausschnitt des Fels, wie in kueste/nazare.py
AUGEN = [(-420, 100, 6), (-420, 320, 6), (-650, 250, 14), (-850, 300, 20), (-560, 480, 10), (-1000, 100, 30), (-700, 700, 25), (-350, 700, 8), (-60, 600, 4), (-500, -250, 25), (-900, 500, 70), (60, 60, 60)]     # von dort muss ein Haus zu sehen sein
srgb = lambda a: np.where(a <= 0.0031308, a * 12.92, 1.055 * np.clip(a, 1e-6, None) ** (1 / 2.4) - 0.055)
def sonnenrichtung(): h, a = np.radians(SONNE); return np.array([math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h)])
def beleuchte(farbe, n, frei=1.0, schatten=1.0): return farbe * (np.maximum(n @ sonnenrichtung(), 0)[:, None] * schatten * np.array((2.1, 1.75, 1.32)) + (0.5 + 0.5 * n[:, 2:3]) * frei * np.array((0.34, 0.41, 0.52)) + 0.08)


def haeuser(g, haus, zk):
    """Weiße Häuser mit Ziegeldach aus den kartierten Umrissen. Kartiert: Lage, Größe, bei wenigen die Stockwerke. Geschätzt: Höhe der übrigen, Dachform, Farben."""
    k = KARTE; z_an = lambda x, y: map_coordinates(zk, [(y - k['y0']) / k['d'] - .5, (x - k['x0']) / k['d'] - .5], order=1, mode='nearest'); zu_sehen = np.zeros(len(haus), bool)
    for a in AUGEN:
        d = np.hypot(haus[:, 0] - a[0], haus[:, 1] - a[1]); f = np.linspace(0.02, 0.985, 160)[:, None]; b = a[2] + (haus[:, 7] + haus[:, 5] + 2 - a[2]) * f - np.maximum(z_an(a[0] + (haus[:, 0] - a[0]) * f, a[1] + (haus[:, 1] - a[1]) * f), 0); zu_sehen |= (b.min(0) > 0) & (d < 2600)
    rng = np.random.default_rng(8); P, U, C, T = [], [], [], []; sued = lambda q: (q[0], q[2], -q[1])
    def flaeche(e, uv, farbe, art):
        n = np.cross(np.subtract(e[1], e[0]), np.subtract(e[2], e[0])); n = n / (np.linalg.norm(n) + 1e-9); licht = beleuchte(np.array([farbe]), n[None])[0]; i = len(P)
        for q, w in zip(e, uv): P.append(sued(q)); U.append((w[0], w[1])); C.append((*np.clip(srgb(licht / 1.5), 0, 1), art))
        T.append((i, i + 1, i + 2)); T.extend([(i, i + 2, i + 3)] if len(e) == 4 else [])
    for x, y, l, b, w, h, kirche, z in haus[zu_sehen]:
        c, s = math.cos(w), math.sin(w); q = lambda u, v, zz: (x + u * l / 2 * c - v * b / 2 * s, y + u * l / 2 * s + v * b / 2 * c, zz); tuer = 0.0 if h < 3 else 1.0; flach = (l * b > 900 or rng.random() < 0.08) and not kirche
        wand = np.array([(.74, .72, .67), (.78, .76, .72), (.70, .66, .58), (.60, .50, .36), (.52, .53, .53)][int(rng.choice(5, p=[.38, .37, .15, .05, .05]))]) * rng.uniform(.9, 1.03); dach = np.array((.40, .165, .085)) * rng.uniform(.75, 1.2) if not flach else np.array((.40, .37, .33)); unten, oben = z - 2.5, z + h; ecken = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for i in range(4): (a, d), (e, f), L = ecken[i], ecken[(i + 1) % 4], (l if i % 2 == 0 else b); flaeche([q(a, d, unten), q(e, f, unten), q(e, f, oben), q(a, d, oben)], [(0, -2.5), (L, -2.5), (L, h), (0, h)], wand, tuer)
        if flach: flaeche([q(*e, oben) for e in ecken], [(0, 0)] * 4, dach, 0); continue
        first, hoch, r = max(0.0, 1 - b / l) if l * b > 90 else 1.0, oben + b * 0.21, 1.05; F, G = q(-first, 0, hoch), q(first, 0, hoch); A, B, D, E = [q(u * r, v * r, oben - .1) for u, v in ecken]; flaeche([A, B, G, F], [(0, 0)] * 4, dach, 0); flaeche([D, E, F, G], [(0, 0)] * 4, dach, 0); flaeche([B, D, G], [(0, 0)] * 3, dach if first < 1 else wand, 0); flaeche([E, A, F], [(0, 0)] * 3, dach if first < 1 else wand, 0)
        if kirche and l > 40:                                          # Santuário: zwei Glockentürme an der Westseite, Höhe und Form geschätzt
            west = -1 if q(-1, 0, 0)[0] < q(1, 0, 0)[0] else 1
            for v in (-0.72, 0.72):
                m = q(west * 0.92, v, 0); e = [(m[0] + 2.7 * (u * c - o * s), m[1] + 2.7 * (u * s + o * c)) for u, o in ecken]; ho = z + 24
                for i in range(4): a, d = e[i], e[(i + 1) % 4]; flaeche([(*a, unten), (*d, unten), (*d, ho), (*a, ho)], [(0, 0), (5, 0), (5, 24), (0, 24)], np.array((.76, .74, .69)), 0); flaeche([(*a, ho), (*d, ho), (m[0] + (d[0] - m[0]) * .55, m[1] + (d[1] - m[1]) * .55, ho + 3.4), (m[0] + (a[0] - m[0]) * .55, m[1] + (a[1] - m[1]) * .55, ho + 3.4)], [(0, 0)] * 4, np.array((.16, .15, .14)), 0); flaeche([(m[0] + (a[0] - m[0]) * .55, m[1] + (a[1] - m[1]) * .55, ho + 3.4), (m[0] + (d[0] - m[0]) * .55, m[1] + (d[1] - m[1]) * .55, ho + 3.4), (*m[:2], ho + 7.5)], [(0, 0)] * 3, np.array((.16, .15, .14)), 0)
    print(int(zu_sehen.sum()), 'von', len(haus), 'Häusern sind vom Wasser aus zu sehen'); return dict(p=np.array(P), uv=np.array(U), farbe=np.array(C), t=np.array(T))


def leute(fort):
    """Zuschauer auf dem Dach des Forts und auf den Hängen daneben. Zahl und Verteilung geschätzt nach Fotos von großen Tagen."""
    d = np.load(os.path.join(ZIEL, 'oben.npz')); z, x0, y0, s = d['z'], float(d['x0']), float(d['y0']), float(d['d']); an = lambda x, y: float(z[int((y - y0) / s), int((x - x0) / s)]); gy, gx = np.gradient(gaussian_filter(z, 2), s); steil = np.hypot(gx, gy); rng = np.random.default_rng(3); o = []
    drin = lambda x, y, p: bool(im_vieleck(np.array([x]), np.array([y]), np.array(p))[0]); P = fort[:-1] if np.allclose(fort[0], fort[-1]) else fort; dach = np.array([P[0], P[1], P[2], P[3], P[4], P[5], (10.5, -4.8), (23.5, 0.8), P[15], P[16]])
    while len(o) < 75:                                                     # am Dachrand zum Meer hin dicht, sonst locker
        x, y = rng.uniform(-6, 31), rng.uniform(-5, 21)
        if drin(x, y, dach) and math.hypot(x, y) > 2.6 and zu_strecke(np.array([x]), np.array([y]), np.r_[dach, dach[:1]])[0] > 0.9 and 0.9 < zu_strecke(np.array([x]), np.array([y]), np.array([P[0], P[1], P[2], P[3], P[4], P[5]]))[0] < 1.0 + rng.exponential(1.1): o.append((x, y, 46.8))
    while len(o) < 520:
        x, y = (rng.normal(48, 26), rng.normal(27, 13)) if rng.random() < .62 else (rng.normal(135, 40), rng.normal(62, 22))
        if not (0 < x < 255 and -18 < y < 125) or im_vieleck(np.array([x]), np.array([y]), fort)[0] or zu_strecke(np.array([x]), np.array([y]), fort)[0] < 1.5: continue
        i = (int((y - y0) / s), int((x - x0) / s)); h = z[i]
        if steil[i] < 0.62 and h > 14 and rng.random() < 0.25 + 0.75 * glatt(-0.1, 0.4, wolke(np.array([x]), np.array([y]), 14, 77)[0]): o.append((x, y, h - 0.05))
    o = np.array(o); n = len(o); f = np.array([(.03, .035, .05), (.05, .05, .055), (.05, .075, .14), (.36, .36, .34), (.28, .045, .04), (.38, .28, .06), (.07, .12, .08), (.19, .14, .10), (.45, .18, .05)])[rng.choice(9, n, p=[.28, .22, .18, .09, .06, .02, .05, .08, .02])] * rng.uniform(.8, 1.2, (n, 1))
    return dict(p=np.c_[o[:, 0], o[:, 2], -o[:, 1]], farbe=np.c_[np.clip(srgb(f), 0, 1), rng.uniform(0, 1, n)], mass=np.c_[rng.uniform(1.55, 1.88, n), rng.uniform(0, 1, n)])


def gelaende_grob(d):
    """Dünen, Strand, Hinterland bis 24 km. Unter dem genauen Fels liegt es tiefer."""
    H = d['polar'].astype(float); mx, my, von, sch = d['polar_lage']; a = np.radians(von + sch * np.arange(H.shape[1])); R, A = np.meshgrid(d['ringe'], a, indexing='ij'); E, N = mx + R * np.sin(A), my + R * np.cos(A); innen = np.minimum.reduce([E - FELD[0], FELD[2] - E, N - FELD[1], FELD[3] - N])
    er, na = np.gradient(E, axis=0), np.gradient(N, axis=0); et, nt = np.gradient(E, axis=1), np.gradient(N, axis=1); hr, ht = np.gradient(H, axis=0), np.gradient(H, axis=1); det = er * nt - na * et; det = np.where(abs(det) < 1e-6, 1e-6, det); gx, gy = (hr * nt - ht * na) / det, (ht * er - hr * et) / det; n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    w = lambda g, k: wolke(E, N, g, k); f = np.array((.128, .124, .070)) * (1 + .35 * w(420, 30))[..., None]; k = glatt(-.1, .35, w(900, 34) + .4 * w(210, 38))[..., None]; f = f * (1 - k) + np.array((.040, .060, .027)) * k; k = .6 * glatt(.25, .6, w(700, 44))[..., None]; f = f * (1 - k) + np.array((.23, .195, .12)) * k          # Felder und Kiefernwald der Ferne sind erfunden, nur ihre Höhe ist gemessen
    strand = (1 - .75 * glatt(1800, 3000, R)[..., None]) * glatt(8, 6, H)[..., None] * glatt(.4, .2, np.hypot(gx, gy))[..., None]; f = f * (1 - strand) + np.array((.52, .405, .265)) * strand; farbe = beleuchte(f.reshape(-1, 3), n.reshape(-1, 3)).reshape(f.shape); m = np.load(os.path.join(DATEN, 'boden.npz')); w = map_coordinates(m['gross'], [(N + 9000) / 10, (E + 15000) / 10], order=1, mode='constant', cval=99.0); H = np.where(w < 0.4, np.minimum(H, w - 0.5), np.where((w == 99) & (H < 1.5), -5, H))          # Meer
    H = np.where((E < -40) & (N < 200), -15, H)                                # rund um den Guilhim ist nur der genaue Fels zu sehen
    # Unter dem genauen Fels bleibt das grobe Netz weg
    i = np.arange(H.size).reshape(H.shape); q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4); q = q[(H.ravel()[q].max(1) > -1.2) & (innen.ravel()[q].min(1) < 6)]; t = np.concatenate([q[:, [0, 2, 1]], q[:, [0, 3, 2]]]); p = np.stack([E.ravel(), H.ravel(), -N.ravel()], 1); be, t = np.unique(t, return_inverse=True)
    return dict(p=p[be], farbe=np.c_[np.clip(srgb(farbe.reshape(-1, 3)[be] / 1.5), 0, 1), np.ones(len(be))], t=t.reshape(-1, 3))


def schreibe(pfad, teile, **mehr):
    """Kopf als JSON, dahinter die Felder als ganze Zahlen. p = Punkte in 16 Bit je Achse, farbe in 8 Bit (sRGB, durch 1,5), uv in 16 Bit."""
    kopf, roh, off = dict(mehr, teile={}), [], 0
    for name, felder in teile.items():
        kopf['teile'][name] = {}
        for k, a in felder.items():
            a = np.asarray(a, float); e = dict(k=1 if a.ndim == 1 or k == 't' else a.shape[1])
            if k == 't': b = a.ravel().astype(np.uint16 if a.max() < 65536 else np.uint32)
            elif k == 'farbe': b = np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
            else: ab, sk = a.min(0), np.maximum(np.ptp(a, 0), 1e-6) / 65535; b = np.round((a - ab) / sk).astype(np.uint16); e.update(ab=[round(float(v), 5) for v in ab], skala=[float(v) for v in sk])
            e.update(typ=str(b.dtype), n=int(b.size), off=off); b = b.tobytes(); b += bytes(-len(b) % 4); roh.append(b); off += len(b); kopf['teile'][name][k] = e
    j = json.dumps(kopf, ensure_ascii=False, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(pfad, 'wb').write(b'NAZ1' + np.uint32(len(j)).tobytes() + j + b''.join(roh))


def packen():
    d = np.load(os.path.join(ZIEL, 'vorlage.npz')); g = Gelaende(); oeff = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public'); T = {}
    for n, guete in (('fels', 84), ('fort', 88)):
        q = np.load(os.path.join(ZIEL, n + '.npz')); T[n] = dict(p=np.c_[q['p'][:, 0], q['p'][:, 2], -q['p'][:, 1]], uv=q['uv'], t=q['t']); b = np.load(os.path.join(ZIEL, n + '.npy')).astype(float); Image.fromarray((np.clip(srgb(b / 1.5), 0, 1) * 255 + .5).astype(np.uint8)[::-1]).save(os.path.join(oeff, f'nazare-{n}.webp'), quality=guete, method=6)
    T['haus'] = haeuser(g, d['haus'], d['karte_z']); T['land'] = gelaende_grob(d); T['leute'] = leute(d['fort']); k = Image.open(os.path.join(ZIEL, 'karte.png')); k.save(os.path.join(oeff, 'nazare-boden.webp'), quality=80, method=6)
    schreibe(os.path.join(oeff, 'nazare-land.bin'), T, karte=[KARTE[k] for k in ('x0', 'y0', 'x1', 'y1')], sonne=SONNE, feld=FELD); summe = 0
    for n in ('land.bin', 'fels.webp', 'fort.webp', 'boden.webp'): b = os.path.getsize(os.path.join(oeff, 'nazare-' + n)); summe += b; print(f'nazare-{n}: {b / 1e6:.2f} MB')
    print(f'zusammen {summe / 1e6:.2f} MB;', ', '.join(f"{n} {len(np.asarray(v['t']).reshape(-1, 3))} Dreiecke" for n, v in T.items() if 't' in v))


if __name__ == '__main__':
    if sys.argv[1:] == ['packen']: packen(); sys.exit()
    assert NAME == 'nazare', 'bitte mit SPOT=nazare aufrufen'; sys.stdout.reconfigure(encoding='utf8'); os.makedirs(ZIEL, exist_ok=True); alle = osm(); g = Gelaende()
    guil = next(p for t, p in alle if t.get('name') == 'Pedra do Guilhim')
    for t, p in alle:                                                     # nur die Kanten an der Landspitze und am Steilufer des Sítio
        if t.get('natural') == 'cliff' and p[:, 0].max() < 850: g.kanten.append((p[:-1], p[1:], 13.0))
    print(len(g.kanten), 'Klippenkanten'); fort = next(p for t, p in alle if t.get('historic') == 'fort'); haus = hausliste(alle, g)
    K = KOPF; X, Y = np.meshgrid(np.arange(K['x0'], K['x1'] + 0.1, K['d']), np.arange(K['y0'], K['y1'] + 0.1, K['d'])); z = np.concatenate([g.hoehe(X[k:k + 60], Y[k:k + 60]) for k in range(0, len(X), 60)])
    # Guilhim: Umriss kartiert, vom Laser nur wenige Punkte. Höchster gemessener Punkt als Kuppe
    q = im_vieleck(X, Y, guil); rand = zu_strecke(X, Y, guil); m = g.roh(X, Y); kuppe = float(m[q].max()); zg = np.where(q, kuppe + 3.0 - 6.0 * np.exp(-rand / 3.0), z); z = np.where(q, np.maximum(zg, 2), np.where((rand < 14) & ~q & (X < -40), np.minimum(z, -1.5), z)); print(f'Guilhim: höchster Messpunkt {kuppe:.1f} m, gebaut {z[q].max():.1f} m')
    f, bild, zk, strand = bodenkarte(g, alle, haus); srgb = lambda a: np.where(a <= 0.0031308, a * 12.92, 1.055 * np.clip(a, 1e-6, None) ** (1 / 2.4) - 0.055); Image.fromarray((np.clip(srgb(bild / 1.5), 0, 1) * 255).astype(np.uint8)[::-1]).save(os.path.join(ZIEL, 'karte.png'))
    az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A); H = g.hoehe(E, N)
    np.savez_compressed(os.path.join(ZIEL, 'vorlage.npz'), kopf=z.astype(np.float32), kopf_lage=[K[k] for k in ('x0', 'y0', 'd')], fort=fort, guilhim=guil, haus=haus, ringe=RINGE, polar=H.astype(np.float32), polar_lage=[*MITTE, VON, SCHRITT], sonne=SONNE, karte_lage=[KARTE[k] for k in ('x0', 'y0', 'd')], karte_farbe=f.astype(np.float16), karte_z=zk.astype(np.float32), boden_fort=float(g.roh(np.array([15.]), np.array([2.]))[0]))
    print('Landspitze', z.shape, f'{z.min():.0f} bis {z.max():.0f} m, Boden am Fort {float(g.roh(np.array([15.]), np.array([2.]))[0]):.1f} m,', len(haus), 'Häuser')
