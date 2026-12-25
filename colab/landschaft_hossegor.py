# Strand, Düne, Kiefern, Häuser und Berge von Hossegor fürs Spiel: SPOT=hossegor python colab/landschaft_hossegor.py  ->  public/hossegor-land.bin
# und daten/hossegor/licht.npy, daraus macht kueste/hossegor.py public/hossegor-boden.webp. Vorher muss kueste/hossegor.py -- baeume gelaufen sein.
# Verfahren und Dateiform wie landschaft_pipeline.py (fassung 2). Solange kronen.py noch nicht im selben Ordner liegt: KUESTE_COLAB=/Pfad davor.
#
# Gemessen: Strand, Düne und Gelände (Litto3D, 1 m, Meer und Strand September 2020, Land LiDAR HD 2023), Orte, Höhen und Breiten der Bäume und Dächer (IGN LiDAR HD,
# September 2023, Höhe über Grund in 0,5 m), Umrisse der Häuser (IGN BD TOPO). Fern: Copernicus GLO-30 (30 m, mit Bäumen und Häusern).
# Gerechnet: Schatten und Licht am Boden für Anfang Oktober gegen 17.30 Uhr, was vom Wasser aus zu sehen ist.
# Geschätzt: Pflanzenarten, Strandhafer auf der Düne (zu niedrig für den Laser), Fassaden, alle Farben, der Kiefernwald östlich von 343 km und der Strand südlich von 6295 km.
import glob, json, math, os, struct, sys
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)
if os.environ.get('KUESTE_COLAB'): sys.path.append(os.environ['KUESTE_COLAB'])
import kronen as K
from boden import bilinear
from boden_hossegor import E0, MN, MX, MY, N0, NULL, litto
from boden_pipeline import aus
from kronen import himmel, in_haus, schatten, schieb, weich
from raster import geotiff, streifen
from spots import DATEN, NAME, SPOT, WURZEL

MITTE = (10700.0, 5950.0)                                      # Mittelpunkt des Netzes, im Wasser vor La Gravière
VON, BIS, SCHRITT = -2.0, 236.0, 0.5                           # Himmelsrichtungen im Gitter: vom Strand im Norden bis zur baskischen Küste
RINGE = np.r_[40 * 1.034 ** np.arange(212)]                    # 40 m bis gut 45 km, die Berge der Basken liegen 25 bis 45 km weg
SONNE = (22.4, 239.8 + SPOT['nordung'])                        # Anfang Oktober gegen 17.30 Uhr Sommerzeit. Himmelsrichtung im Gitter
LICHT, HIMMEL = np.array([2.1, 1.75, 1.32]), np.array([0.30, 0.36, 0.46])      # wie licht() in src/land.js
KIEFER_A, KIEFER_B, KIEFER_C, EICHE, LAUB, TAMARISKE, HAFER, GESTRUEPP = range(8)      # Spalten der Tafel, siehe PFLANZEN in kueste/hossegor.py
STUFEN = [[0, [0.17, 0.18, 0.09]], [8, [0.085, 0.105, 0.045]], [40, [0.060, 0.085, 0.035]], [150, [0.10, 0.13, 0.055]], [450, [0.12, 0.13, 0.07]], [900, [0.13, 0.12, 0.085]]]
A0, ANX, ANY = (10000, 4000), 2000, 5000                       # Ausschnitt mit Höhe des Bewuchses, 1 m
BILD = (10600, 5000)                                           # linke untere Ecke der Lichtkarte, 2000 x 2000 m
K.ECKE, K.NX, K.NY = A0, ANX, ANY


def bewuchs():
    """Höhe über Grund, höchster Wert je Quadratmeter."""
    h = np.zeros((ANY, ANX), np.float32)
    for p in glob.glob(os.path.join(DATEN, 'mnh', '*.tif')): a, x, y, s = streifen(p); a = a.reshape(1000, 2, 1000, 2).max((1, 3))[::-1]; i, j = round(y - 1000 - N0) - A0[1], round(x - E0) - A0[0]; h[i:i + 1000, j:j + 1000] = np.nan_to_num(a)
    return h


def umrisse():
    """Häuser aus der BD TOPO als Rechtecke: Ost, Nord, Länge, Breite, Drehung ab Nord, Höhe der Traufe. Die längste Wand gibt die Richtung."""
    o = []
    for f in json.load(open(os.path.join(DATEN, 'bdtopo', 'batiment.json'), encoding='utf8'))['features']:
        for ring in f['geometry']['coordinates']:
            q = np.array([p[:2] for p in ring[0][:-1]], float) - (E0, N0); q = q[:, ::-1]; u = np.roll(q, -1, 0) - q; k = u[np.argmax((u ** 2).sum(1))]; k = k / np.hypot(*k); r = np.array([-k[1], k[0]]); a, b = q @ k, q @ r; l, br = np.ptp(a), np.ptp(b); m = (a.max() + a.min()) / 2 * k + (b.max() + b.min()) / 2 * r
            if br > l: l, br, k = br, l, r
            if l >= 4 and br >= 3: o.append((m[1], m[0], l, br, math.atan2(k[1], k[0]) % math.pi, f['properties']['hauteur'] or 4.0))
    return np.array(o)


def kronen(h, boden, belegt, rng):
    """Einzelne Bäume aus der Höhenkarte: örtliche Maxima, Breite bis zur halben Höhe. Rückgabe Ost, Nord, Höhe, Breite, Art."""
    g = weich(h, 1.1); gipfel = np.zeros_like(h, bool)
    for lo, hi, r in ((11.0, 60, 4), (6.0, 11.0, 3), (2.4, 6.0, 2)):
        m = (g >= lo) & (g < hi)
        for y in range(-r, r + 1):
            for x in range(-r, r + 1):
                if (y or x) and y * y + x * x <= r * r + 1: m &= g >= schieb(g, y, x) - (1e-6 if (y, x) > (0, 0) else 0)
        gipfel |= m
    i, j = np.nonzero(gipfel & (belegt < 0)); z = np.array([h[max(a - 1, 0):a + 2, max(b - 1, 0):b + 2].max() for a, b in zip(i, j)]); R = np.zeros((8, len(i)))
    for d, w in enumerate(np.arange(8) * math.pi / 4):
        lebt = np.ones(len(i), bool); vor = g[i, j]
        for s in np.arange(1, 9, 1.0): a, b = np.clip((i + math.sin(w) * s).round().astype(int), 0, ANY - 1), np.clip((j + math.cos(w) * s).round().astype(int), 0, ANX - 1); v = g[a, b]; lebt &= (v > 0.5 * z) & (v < vor + 0.35); R[d][lebt] = s; vor = np.where(lebt, v, vor)
    br = np.clip(2 * R.mean(0) + 1.4, 1.8, 14); q = rng.random(len(i)); r2 = rng.random(len(i)); art = np.where(z > 12, np.where(q < 0.9, np.where(r2 < 0.6, KIEFER_A, KIEFER_B), EICHE), np.where(z > 7.5, np.where(q < 0.45, KIEFER_B, np.where(q < 0.65, KIEFER_C, np.where(q < 0.9, EICHE, LAUB))), np.where(z > 4, np.where(q < 0.3, KIEFER_C, np.where(q < 0.6, EICHE, np.where(q < 0.82, LAUB, TAMARISKE))), np.where(q < 0.4, TAMARISKE, GESTRUEPP))))
    br = np.where(art <= KIEFER_B, np.maximum(br, 0.32 * z), br); p = np.stack([j + 0.5 + A0[0], i + 0.5 + A0[1], z, br, art], 1); nah = weich(gipfel.astype(np.float32), 1.2) > 0.02; m = (h > 0.7) & (h < 2.8) & ~nah & (belegt < 0); n = []
    for a in range(1, ANY - 1, 3):
        for b in range(1, ANX - 1, 3):
            if m[a - 1:a + 2, b - 1:b + 2].sum() > 4 and rng.random() < 0.7: n.append((b + rng.random() + A0[0], a + rng.random() + A0[1], float(np.percentile(h[a - 1:a + 2, b - 1:b + 2], 80)) + 0.2, 2.6 + 1.6 * rng.random(), GESTRUEPP))
    return np.r_[p, np.array(n).reshape(-1, 5)]


def zu_sehen(e, n, oben, top, hoehe, fern_top):
    """Was sieht man vom Wasser aus? Blick von Stellen entlang der Fahrt und beim Rauspaddeln in 6 m Höhe, so hoch steigt etwa die Drohne."""
    sehen = np.zeros(len(e), bool); s = np.r_[np.arange(12, 900, 2.0), 900 * 1.012 ** np.arange(170)]; az = np.radians(np.arange(0, 360, 0.4)); S, A = np.meshgrid(s, az, indexing='ij')
    for x, y in [(MITTE[0] + a, MITTE[1] + b) for b in (-650, -400, -150, 100, 350, 650) for a in (-250, -30, 60)]:
        X, Y = x + S * np.sin(A), y + S * np.cos(A); i, j = (Y - A0[1]).astype(int), (X - A0[0]).astype(int); da = (i >= 0) & (i < ANY) & (j >= 0) & (j < ANX); T = np.where(da, top[np.clip(i, 0, ANY - 1), np.clip(j, 0, ANX - 1)], fern_top(X, Y)) - S * S * 0.87 / 12742000; H = np.maximum.accumulate((T - 6) / S, 0)
        d, a = np.hypot(e - x, n - y), np.arctan2(e - x, n - y) % (2 * math.pi); k, l = np.clip(np.searchsorted(s, d - 5) - 1, 0, len(s) - 1), np.round(a / math.radians(0.4)).astype(int) % len(az); sehen |= (oben - d * d * 0.87 / 12742000 - 6) / d > np.minimum(np.minimum(H[k, l], H[k, (l + 1) % len(az)]), H[k, l - 1]) - 0.0005
    return sehen


def sonne_an(e, n, z, rad, top, weit=90):
    """Wie viel Sonne kommt an einer Stelle in der Höhe z an? Ohne die eigene Krone (rad)."""
    a, r = math.radians(SONNE[0]), math.radians(SONNE[1]); zu = np.zeros(len(e))
    for s in np.arange(1.0, weit, 1.0): i, j = (n + s * math.cos(r) - A0[1]).astype(int), (e + s * math.sin(r) - A0[0]).astype(int); da = (i >= 0) & (i < ANY) & (j >= 0) & (j < ANX) & (s > rad); t = np.where(da, top[np.clip(i, 0, ANY - 1), np.clip(j, 0, ANX - 1)], -99); zu = np.maximum(zu, np.clip((t - z - s * math.tan(a)) / 2.5, 0, 1))
    return 1 - 0.72 * zu


def lichtkarte(boden, h, s, sand, gras, rng):
    """Farbe mal Licht am Boden, 1 m je Punkt, linear. Zeile 0 ist Norden."""
    gy, gx = np.gradient(weich(boden, 0.7)); l = np.sqrt(1 + gx ** 2 + gy ** 2); a, r = math.radians(SONNE[0]), math.radians(SONNE[1]); d = np.clip((-gx * math.sin(r) * math.cos(a) - gy * math.cos(r) * math.cos(a) + math.sin(a)) / l, 0, None)
    f1, f2 = [(lambda q: q / q.std())(weich(rng.normal(size=boden.shape), k)) for k in (1.6, 9)]; streu = np.array([0.115, 0.085, 0.052]); wiese = np.array([0.12, 0.125, 0.055]); c = np.where((h > 1.5)[..., None], streu, wiese) * (1 + 0.16 * f1 + 0.16 * f2)[..., None]
    halm = np.array([0.33, 0.30, 0.17]); sandig = np.array([0.60, 0.49, 0.33]) * (1 + 0.02 * f1 + 0.03 * f2)[..., None]; sandig = sandig * (1 - 0.75 * gras[..., None]) + halm * (0.75 * gras)[..., None]      # Quarzsand, hellgelb; zwischen den Horsten scheint er durch
    w = weich(sand.astype(np.float32), 1.1)[..., None]; c = c * (1 - w) + sandig * w; return (c * ((weich(s, 0.6) * d)[..., None] * LICHT + (himmel(boden, h))[..., None] * (0.55 * HIMMEL + 0.45 * HIMMEL.mean()) * 1.15))[::-1]


def bauen():
    rng = np.random.default_rng(7); az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A); kachel = geotiff(glob.glob(os.path.join(DATEN, 'copernicus', '*.tif'))[0]); mosaik = litto()[0] - NULL
    cop = lambda e, n: np.nan_to_num(aus(kachel, e, n), nan=0.0); bw = bewuchs(); bg = weich(bw[::4, ::4], 5)      # Bewuchs in 4 m, auf etwa 20 m gemittelt: zieht man ihn von Copernicus ab, bleibt grob der Boden
    fern = cop(E, N)
    for f in (0.99, 1.01): v = cop(MITTE[0] + R * f * np.sin(A), MITTE[1] + R * f * np.cos(A)); fern = np.where(R > 3000, np.maximum(fern, 0.5 * (fern + v)), fern)
    def ohne(e, n, c):
        i, j = (n - A0[1]) / 4, (e - A0[0]) / 4; da = (i > 0) & (i < bg.shape[0] - 1) & (j > 0) & (j < bg.shape[1] - 1); return np.where(c > 0.5, np.maximum(c - np.where(da, bilinear(bg, np.clip(i, 0, bg.shape[0] - 2), np.clip(j, 0, bg.shape[1] - 2)), np.where(np.hypot(e - MITTE[0], n - MITTE[1]) < 9000, np.minimum(6.0, 0.6 * c), 0)), 0.6), c)
    def hoehe(e, n, weit=None):
        c = ohne(e, n, cop(e, n) if weit is None else weit); i, j = n - MY, e - MX; r = np.clip(np.minimum.reduce([i - 1, MN - 1 - i, MN - 1 - j]) / 40, 0, 1); m = bilinear(mosaik, np.clip(i, 1, MN - 1), np.clip(j, 0, MN - 1)); return np.where(np.isfinite(m) & (r > 0) & (j > 0), np.nan_to_num(m) * r + c * (1 - r), c)
    H = hoehe(E, N, fern); see = (R > 1500) & (fern < 0.6) & ((N < MY) | (N > MY + MN) | (R > 6000)); H = np.where(see, -2.0, H); H = np.where((E > 11250) & (H < 0.3) & (R < 6000), 0.3, H); H = np.clip(H, -4, None) - R * R * 0.87 / (2 * 6371000)      # Hafen und See hinter der Düne sind kein Meer
    # Abstand zum Meer in 4 m, dazu Sand und Düne im Ausschnitt
    gx, gy = np.meshgrid(np.arange(ANX) + A0[0] + 0.5, np.arange(ANY) + A0[1] + 0.5); boden = hoehe(gx, gy).astype(np.float32); g = boden[::4, ::4]; d = np.where((g < 0.0) & (gx[::4, ::4] < 11250), 0, 250).astype(np.int32)
    for _ in range(250): q = d.copy(); q[1:] = np.minimum(q[1:], d[:-1] + 1); q[:-1] = np.minimum(q[:-1], d[1:] + 1); q[:, 1:] = np.minimum(q[:, 1:], d[:, :-1] + 1); q[:, :-1] = np.minimum(q[:, :-1], d[:, 1:] + 1); d = q
    drin = lambda e, n: (e > A0[0] + 8) & (e < A0[0] + ANX - 8) & (n > A0[1] + 8) & (n < A0[1] + ANY - 8); ix = lambda e, n: (np.clip(n - A0[1], 0, ANY - 1).astype(int), np.clip(e - A0[0], 0, ANX - 1).astype(int)); uf = lambda e, n: np.where(drin(e, n), d[ix(e, n)[0] // 4, ix(e, n)[1] // 4] * 3.6, 900.0); ufer = uf(gx, gy)
    # Häuser
    haus = umrisse(); haus = haus[drin(haus[:, 0], haus[:, 1]) & (uf(haus[:, 0], haus[:, 1]) > 20)]; form = K.dachform(haus, bw); hoch = haus[:, 5] > 9; tr, fi, walm = np.where(form[:, 3] > 0, form[:, 0], haus[:, 5]), np.where(form[:, 3] > 0, form[:, 1], haus[:, 5] + 1.2), np.where(form[:, 3] > 0, form[:, 2], 1)
    weg = in_haus(haus, 0.8)
    for k in np.nonzero(hoch)[0]:      # Wohnblocks mit flachem Dach: Höhe aus der Mitte des Umrisses
        v = bw[weg == k]; o = float(np.percentile(v, 60)) if len(v) else haus[k, 5]; o = o if o > 6 else haus[k, 5]; tr[k], fi[k], walm[k] = o, o + 0.4, 2
    belegt = weg; hz = hoehe(haus[:, 0], haus[:, 1]); haus = np.c_[haus[:, :5], tr, fi, walm]
    # Sand: vom Wasser über die ganze Düne, bis der Bewuchs oder die Straße dahinter anfängt
    h = np.where((ufer < 60) & (bw < 3.0), 0, bw); h = np.where((boden < 0.3) & (gx < 11250), 0, h)      # am nassen Strand zeigt die Höhenkarte Wellen und Wasserstand, keinen Bewuchs
    kamm = np.maximum.accumulate(np.where((gx < 11260), weich(boden, 3), -9), 1); offen = (weich(np.where(h > 1.0, h, 0), 1.0) < 0.35) & (belegt < 0) & (ufer < 330) & ((boden > 0.45 * kamm) | (kamm < 7)); sand = (boden < 0.3) & (gx < 11250)
    for _ in range(330): n = sand.copy(); n[1:] |= sand[:-1]; n[:-1] |= sand[1:]; n[:, 1:] |= sand[:, :-1]; n[:, :-1] |= sand[:, 1:]; sand = sand | n & offen
    sandig = lambda e, n, hh: np.where(drin(e, n), sand[ix(e, n)], (hh < 12) & (hoehe(e - 170, n) < 0.3) & (e < 11250 + 0.14 * np.maximum(n - 9000, 0)))
    # Strandhafer: geschätzt. Auf der Krone und dahinter dicht, vorn am steilen Hang nur Flecken, auf den Wegen keiner
    steil = np.hypot(*np.gradient(weich(boden, 1.5))); fleck = weich(rng.normal(size=boden.shape), 6); fleck /= fleck.std(); dichte = np.clip((boden - 7.0) / 4.0, 0, 1) * np.clip(1.15 - 1.3 * np.clip(steil - 0.22, 0, 1) / 0.4, 0.12, 1) * np.clip(0.75 + 0.42 * fleck, 0, 1) + 0.35 * np.clip((boden - 4.6) / 1.2, 0, 1) * np.clip(fleck - 0.7, 0, 1); gras = np.where(sand, np.clip(dichte, 0, 1), 0).astype(np.float32)
    i, j = np.nonzero((rng.random(sand.shape) < 0.17 * gras) & (gx > 10700) & (gy > 4300)); m = len(i); hafer = np.stack([j + rng.random(m) + A0[0], i + rng.random(m) + A0[1], (hh := rng.uniform(0.5, 1.15, m)), hh * rng.uniform(1.5, 2.6, m), np.full(m, HAFER)], 1)
    # Bäume: gemessen im Ausschnitt, dahinter Kiefernwald
    p = kronen(np.where(boden > 0.8, h, 0), boden, belegt, rng); s0 = weich(sand.astype(np.float32), 4)[ix(p[:, 0], p[:, 1])] > 0.55; p = p[~(s0 & (p[:, 2] < 4))]; gemessen = len(p); w = []
    for r0, r1, ab in ((0, 2600, 8.0), (2600, 5200, 14.0)):
        e, n = [v.ravel() + rng.uniform(-0.45, 0.45, v.size) * ab for v in np.meshgrid(np.arange(10700, 16000, ab), np.arange(0, 11500, ab))]; r = np.hypot(e - MITTE[0], n - MITTE[1]); hh = hoehe(e, n); k = (r >= r0) & (r < r1) & ~drin(e, n) & (e > 11250) & (hh > 2.0) & (rng.random(len(e)) < np.clip((cop(e, n) - 6) / 10, 0.05, 0.9)); e, n = e[k], n[k]; m = len(e); hb = np.clip(rng.normal(15, 3.2, m), 6, 24); w.append(np.stack([e, n, hb, np.maximum(0.42 * hb, ab * 0.9), rng.choice([KIEFER_A, KIEFER_B, KIEFER_C, EICHE], m, p=[0.5, 0.3, 0.1, 0.1])], 1))
    p = np.r_[p, hafer, np.concatenate(w)]; pz = hoehe(p[:, 0], p[:, 1]); kern = h.copy()
    for y, x in ((0, 1), (0, -1), (1, 0), (-1, 0)): kern = np.minimum(kern, np.roll(h, (y, x), (0, 1)))
    ft = lambda e, n: np.where(np.hypot(e - MITTE[0], n - MITTE[1]) < 9000, hoehe(e, n) + 0.6 * (cop(e, n) - hoehe(e, n)).clip(0), cop(e, n)); s = zu_sehen(p[:, 0], p[:, 1], pz + p[:, 2], boden + 0.7 * kern, hoehe, ft); alle = len(p); p, pz = p[s], pz[s]; s = zu_sehen(haus[:, 0], haus[:, 1], hz + haus[:, 6], boden + 0.6 * kern, hoehe, ft); hauszahl = len(haus); haus, hz = haus[s], hz[s]
    o = np.argsort(np.hypot(p[:, 0] - MITTE[0], p[:, 1] - MITTE[1])); p, pz = p[o], pz[o]; top = boden + h; unten, oben = [sonne_an(p[:, 0], p[:, 1], pz + f * p[:, 2], p[:, 3] * 0.5 + 0.5, top) for f in (0.3, 0.85)]
    wand = [sonne_an(haus[:, 0] + np.sin(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), haus[:, 1] + np.cos(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), hz + 0.55 * haus[:, 5], 1.0, top) for k in range(4)] + [sonne_an(haus[:, 0], haus[:, 1], hz + haus[:, 6] + 0.4, haus[:, 2] * 0.5, top)]
    ort = np.zeros(E.shape)
    for a in range(len(R)):
        if RINGE[a] < 3600 and len(haus): ort[a] = np.minimum((np.hypot(E[a][:, None] - haus[None, :, 0], N[a][:, None] - haus[None, :, 1]) < 45).sum(1) / 12, 1)
    b = (slice(BILD[1] - A0[1], BILD[1] - A0[1] + 2000), slice(BILD[0] - A0[0], None)); rechts = 2000 - (ANX - (BILD[0] - A0[0])); f = lambda a: np.pad(a[b], ((0, 0), (0, rechts)), mode='edge'); licht = lichtkarte(f(boden), f(h), f(schatten(boden, h, SONNE)), f(sand), f(gras), rng)
    info = dict(gipfel=float(H.max()), baeume_gemessen=gemessen, hafer=len(hafer), pflanzen=f'{len(p)} von {alle}', haeuser=f'{len(haus)} von {hauszahl}', arten=np.bincount(p[:, 4].astype(int), minlength=8).tolist()); np.savez_compressed(os.path.join(DATEN, 'land_zwischen.npz'), sand=sand, gras=gras, boden=boden.astype(np.float16), haus=haus, p=p, pz=pz)
    return H, ort, np.where(sandig(E, N, H), 5, 60), haus, hz, wand, p, pz, unten, oben, licht, info


if __name__ == '__main__':
    assert NAME == 'hossegor', 'bitte mit SPOT=hossegor aufrufen'; sys.stdout.reconfigure(encoding='utf8'); H, ort, ufer, haus, hz, wand, p, pz, unten, oben, licht, info = bauen(); print(info, len(RINGE), 'Ringe x', H.shape[1], 'Richtungen')
    r = lambda a, k=1: np.round(np.asarray(a) * k).astype(np.int16); blob = [np.round(H * 10).astype(np.int16).tobytes()]
    blob += [np.stack([r(haus[:, 0] - MITTE[0], 4), r(haus[:, 1] - MITTE[1], 4), r(hz, 10), r(haus[:, 2], 10), r(haus[:, 3], 10), r(haus[:, 4], 1000), r(haus[:, 5], 10), r(haus[:, 6], 10), r((haus[:, 7] > 0) + sum(np.round(w * 7) * 2 ** (1 + 3 * i) for i, w in enumerate(wand[:4]))), r(wand[4], 100)], 1).tobytes()]
    blob += [np.stack([r(p[:, 0] - MITTE[0], 4), r(p[:, 1] - MITTE[1], 4), r(pz, 10), r(p[:, 2], 10), r(p[:, 3], 10), r(p[:, 4] + 8 * np.round(unten * 15) + 128 * np.round(oben * 15))], 1).tobytes()]
    blob += [np.round(ort * 255).astype(np.uint8).tobytes(), np.clip(ufer, 0, 255).astype(np.uint8).tobytes()]
    k = json.dumps(dict(fassung=2, mitte=MITTE, von=VON, schritt=SCHRITT, ringe=[round(float(a), 1) for a in RINGE], richtungen=H.shape[1], haeuser=len(haus), baeume=len(p), stufen=STUFEN, sand=5.0, tafel=json.load(open(os.path.join(DATEN, 'zwischen', 'baeume.json'))), boden=dict(ecke=BILD, breite=2048),
                        quelle='Gelände: Litto3D Nouvelle-Aquitaine 2020-2022 (Shom/IGN 2025), Bäume und Dächer: LiDAR HD 2023 (IGN), Häuser: BD TOPO (IGN), alle Licence Ouverte 2.0. Fern: Copernicus GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, bereitgestellt durch COPERNICUS, EU und ESA)'), ensure_ascii=False).encode(); k += b' ' * (-(len(k) + 4) % 4)
    ziel = os.path.join(WURZEL, 'public', 'hossegor-land.bin'); open(ziel, 'wb').write(struct.pack('<I', len(k)) + k + b''.join(blob)); print(round(os.path.getsize(ziel) / 1e3), 'kB')
    q = np.zeros((2048, 2048, 3), np.float32); q[2048 - 2000:, :2000] = licht; q[:48, :2000] = licht[:1]; q[:, 2000:] = q[:, 1999:2000]; np.save(os.path.join(DATEN, 'licht.npy'), q.astype(np.float16))
