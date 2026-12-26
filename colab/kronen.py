# Bäume, Hecken, Dächer und Schatten an der Küste von Pipeline aus den Laserpunkten. Aufgerufen von landschaft_pipeline.py.
#
# Gemessen (USACE/NOAA, September 2013, Klasse 1 = alles über dem Boden): wo etwas wächst oder steht, wie hoch und wie breit es ist,
# Traufe und First der Häuser. Daraus gerechnet: einzelne Kronen, Dächer, die in der Karte fehlen, Schatten der Januarsonne.
# Geschätzt: die Pflanzenart (aus Höhe und Form der Krone) und aller Wald am Hang, denn dort endet der Laser nach etwa 600 m.
import glob, math, os
import numpy as np
from spots import DATEN

ECKE, NX, NY = (1000, 1000), 2000, 2000                         # Ausschnitt mit Laserpunkten, 1-m-Raster, Ost und Nord ab der Ecke des Spots
PALME_A, PALME_B, KASUARINE, LAUB_A, LAUB_B, LAUB_C, NAUPAKA, GESTRUEPP, PALME_C, PALME_D, HELIOTROP, REGENBAUM, LAUB_D, HALA, BANANE, KASUARINE_B = range(16)      # Spalten der Tafel, siehe PFLANZEN in kueste/bauen.py


def schieb(a, y, x, leer=0):
    r = np.full_like(a, leer); h, b = a.shape; r[max(y, 0):h + min(y, 0), max(x, 0):b + min(x, 0)] = a[max(-y, 0):h + min(-y, 0), max(-x, 0):b + min(-x, 0)]; return r


def weich(a, r):
    """Gauß mit Streuung r, getrennt nach Zeilen und Spalten."""
    k = np.exp(-0.5 * (np.arange(-int(3 * r) - 1, int(3 * r) + 2) / r) ** 2); k /= k.sum(); n = len(k) // 2; q = np.pad(a.astype(np.float32), n, 'edge')
    q = sum(w * q[:, i:i + a.shape[1]] for i, w in enumerate(k)); return sum(w * q[i:i + a.shape[0]] for i, w in enumerate(k))


def oberflaeche(boden):
    """Höchster Punkt je Quadratmeter über dem Boden. boden: Raster ab ECKE."""
    zw = os.path.join(DATEN, 'oberflaeche.npz')
    if os.path.exists(zw): return np.load(zw)['h']
    import laspy
    top = np.full((NY, NX), -99, np.float32)
    for p in sorted(glob.glob(os.path.join(DATEN, 'punkte', '*.laz'))):
        l = laspy.read(p); m = np.asarray(l.classification) == 1
        if not m.any(): continue
        x, y, z = np.asarray(l.x)[m] - 596000 - ECKE[0], np.asarray(l.y)[m] - 2394000 - ECKE[1], np.asarray(l.z)[m].astype(np.float32); i, j = np.floor(y).astype(int), np.floor(x).astype(int); ok = (i >= 0) & (i < NY) & (j >= 0) & (j < NX) & (z < 400); np.maximum.at(top, (i[ok], j[ok]), z[ok])
    h = np.where(top > -90, top - boden, 0); h = np.where((h > 0.3) & (h < 45) & (boden > 0.6), h, 0)
    nb = np.stack([schieb(h, y, x) for y in (-1, 0, 1) for x in (-1, 0, 1) if y or x]); zweite = np.sort(nb, 0)[-2]; h = np.where(h > zweite + 6, zweite, h)      # Stromleitungen und Vögel: einzelne Punkte weit über ihren Nachbarn
    loch = (h == 0) & ((nb > 2).sum(0) >= 6); h = np.where(loch, np.median(nb, 0), h); np.savez_compressed(zw, h=h.astype(np.float32)); return h.astype(np.float32)


def leitungen(h):
    """Die Straße begleitet eine Freileitung, der Laser sieht sie als dünne Linie. Weg damit: schmaler als 3 m in jeder Richtung."""
    da = h > 2; e = da.copy()
    for y, x in ((0, 1), (1, 0), (0, -1), (-1, 0)): e &= schieb(da, y, x)
    d = e.copy()
    for _ in range(2):
        q = d.copy()
        for y in (-1, 0, 1):
            for x in (-1, 0, 1): q |= schieb(d, y, x)
        d = q
    return np.where(da & ~d, 0, h)


def rechteck(i, j):
    """Kleinstes Rechteck um Punkte: Mitte, Länge, Breite, Richtung (Winkel ab Nord), Füllung."""
    best = None; p = np.stack([i, j], 1).astype(float)
    for w in np.radians(np.arange(0, 90, 3)):
        u, v = np.array([math.cos(w), math.sin(w)]), np.array([-math.sin(w), math.cos(w)]); a, b = p @ u, p @ v; lo, hi = np.percentile(a, [2, 98]), np.percentile(b, [2, 98]); l, br = lo[1] - lo[0] + 1, hi[1] - hi[0] + 1
        if best is None or l * br < best[0]: best = (l * br, (lo.sum() / 2) * u + (hi.sum() / 2) * v, l, br, w)
    f, m, l, br, w = best
    if br > l: l, br, w = br, l, w + math.pi / 2
    return m[0], m[1], l, br, w % math.pi, len(i) / f


def in_haus(haus, rand=0.0):
    """Nummer des Hauses je Quadratmeter, sonst -1. haus: Ost, Nord, Länge, Breite, Drehung ab Nord, …"""
    k = np.full((NY, NX), -1, np.int32)
    for n, (e, no, l, b, w) in enumerate(haus[:, :5]):
        r = int(math.hypot(l, b) / 2 + rand + 2); i0, j0 = int(no - ECKE[1]), int(e - ECKE[0]); i, j = np.mgrid[max(i0 - r, 0):min(i0 + r, NY), max(j0 - r, 0):min(j0 + r, NX)]
        if not i.size: continue
        y, x = i + 0.5 + ECKE[1] - no, j + 0.5 + ECKE[0] - e; a, q = y * math.cos(w) + x * math.sin(w), -y * math.sin(w) + x * math.cos(w); m = (abs(a) < l / 2 + rand) & (abs(q) < b / 2 + rand); k[i[m], j[m]] = n
    return k


def flecken(m, mindest=1):
    """Zusammenhängende Gebiete als Nummern, über wiederholtes Weitergeben der kleinsten Nummer."""
    n = np.where(m, np.arange(m.size).reshape(m.shape) + 1, 0)
    while True:
        q = n.copy()
        for ax in (0, 1):
            for r in (1, -1):
                a = q if r == 1 else np.flip(q, ax); a = np.moveaxis(a, ax, 0)
                for i in range(1, a.shape[0]): v = np.maximum(a[i], np.where(a[i] > 0, a[i - 1], 0)); a[i] = v
        if (q == n).all(): break
        n = q
    u, c = np.unique(n[n > 0], return_counts=True); return n, u[c >= mindest]


def daecher(h, belegt):
    """Dächer, die in der Karte fehlen: glatte Flächen in Haushöhe. Kronen sind rau, Dächer eben oder gleichmäßig geneigt."""
    # Ebene durch 5 x 5 m legen, der Rest ist die Rauheit
    y, x = np.mgrid[-2:3, -2:3]; S = lambda f: sum(schieb(h, -a, -b) * f(a, b) for a in range(-2, 3) for b in range(-2, 3)); m = S(lambda a, b: 1 / 25); gy, gx = S(lambda a, b: a / 50), S(lambda a, b: b / 50); rest = np.zeros_like(h)
    for a in range(-2, 3):
        for b in range(-2, 3): rest += (schieb(h, -a, -b) - m - gy * a - gx * b) ** 2
    rau = np.sqrt(rest / 25); glatt = (rau < 0.28) & (h > 2.2) & (h < 9.5) & (np.hypot(gy, gx) < 0.75) & (belegt < 0)
    n, gross = flecken(glatt, 22); o = []
    for k in gross:
        i, j = np.nonzero(n == k) if len(gross) < 50 else _stellen(n, k)
        a, b, l, br, w, voll = rechteck(i, j); l, br = l + 3.4, br + 3.4      # die Ebene passt erst 2 m innerhalb der Kante
        if br < 5 or l > 45 or voll < 0.45: continue
        o.append((b + 0.5 + ECKE[0], a + 0.5 + ECKE[1], l, br, w, 0))
    return np.array(o).reshape(-1, 6)


_ord = {}
def _stellen(n, k):
    if _ord.get('n') is not n: f = n.ravel(); s = np.argsort(f, kind='stable'); _ord.update(n=n, s=s, f=f[s])
    a, b = np.searchsorted(_ord['f'], [k, k + 1]); return np.unravel_index(_ord['s'][a:b], n.shape)


def dachform(haus, h):
    """Traufe, First und Form aus den Laserpunkten im Umriss. Rückgabe je Haus: Traufe, First, Walm (0 Sattel, 1 Walm), gemessen."""
    k = in_haus(haus); f = k.ravel(); s = np.argsort(f, kind='stable'); g = f[s]; aus = np.zeros((len(haus), 4))
    for n, (e, no, l, b, w) in enumerate(haus[:, :5]):
        a, z = np.searchsorted(g, [n, n + 1]); q = s[a:z]; v = h.ravel()[q]; da = v > 1.8
        if da.sum() < 12 or da.mean() < 0.4: aus[n] = (-1, -1, 1, 0); continue
        i, j = np.unravel_index(q[da], h.shape); v = v[da]; y, x = i + 0.5 + ECKE[1] - no, j + 0.5 + ECKE[0] - e; u, t = (y * math.cos(w) + x * math.sin(w)) / (l / 2), (-y * math.sin(w) + x * math.cos(w)) / (b / 2)
        v = np.minimum(v, np.percentile(v, 50) + 3.2)                  # Äste über dem Dach
        rand, mitte = v[abs(t) > 0.7], v[abs(t) < 0.35]; tr = np.percentile(rand, 35) if len(rand) > 3 else np.percentile(v, 20); fi = np.percentile(mitte, 65) if len(mitte) > 3 else np.percentile(v, 85); tr = min(max(tr, 2.3), 8.0); fi = min(max(fi, tr + 0.25), tr + b * 0.32)
        ende = v[(abs(u) > 0.8) & (abs(t) < 0.35)]; aus[n] = (tr, fi, 0 if len(ende) > 2 and np.median(ende) > tr + 0.6 * (fi - tr) else 1, 1)
    return aus


def kronen(h, boden, ufer, rng):
    """Zerlegt den Bewuchs in Pflanzen: Ost, Nord, Höhe, Breite, Art. h ohne Häuser."""
    o = []; offen = np.zeros_like(h, bool); g = weich(h, 0.9)
    # Hohe Kronen: örtliche Maxima, je höher desto weiter auseinander
    hoch = [(9.0, 60, 3), (5.0, 9.0, 2), (2.6, 5.0, 2)]; gipfel = np.zeros_like(h, bool)
    for lo, hi, r in hoch:
        m = (g >= lo) & (g < hi)
        for y in range(-r, r + 1):
            for x in range(-r, r + 1):
                if (y or x) and y * y + x * x <= r * r + 1: m &= g >= schieb(g, y, x) - (1e-6 if (y, x) > (0, 0) else 0)
        gipfel |= m
    i, j = np.nonzero(gipfel); z = np.array([h[max(a - 1, 0):a + 2, max(b - 1, 0):b + 2].max() for a, b in zip(i, j)])
    # Breite: wie weit bleibt es in acht Richtungen über der halben Höhe, höchstens bis zur Senke
    R = np.zeros((8, len(i))); wege = [(math.cos(w), math.sin(w)) for w in np.arange(8) * math.pi / 4]
    for d, (y, x) in enumerate(wege):
        lebt = np.ones(len(i), bool); vor = g[i, j]
        for s in np.arange(1, 9, 1.0):
            a, b = np.clip((i + y * s).round().astype(int), 0, NY - 1), np.clip((j + x * s).round().astype(int), 0, NX - 1); v = g[a, b]; lebt &= (v > 0.5 * z) & (v < vor + 0.35); R[d][lebt] = s; vor = np.where(lebt, v, vor)
    br = np.clip(2 * np.mean(R, 0) + 1.4, 1.8, 15); schlank = z / br; u = ufer[i, j]
    for k in range(len(i)):
        x, y = j[k] + 0.5 + ECKE[0], i[k] + 0.5 + ECKE[1]
        # Palmen: Aus der Höhenkarte allein sind sie von Laubbäumen nicht sicher zu trennen, ihr Anteil ist geschätzt. In den Gärten am Strand stehen viele.
        # Unter einer breiten Krone stehen dann zwei oder drei beisammen, die höchste in der gemessenen Höhe
        if 4.2 < z[k] < 17 and rng.random() < (0.62 if schlank[k] > 1.3 else 0.46) * (1 if u[k] < 175 else 0.35):
            m = 1 if br[k] < 6.5 else 2 if br[k] < 9 else 3; w0 = rng.random() * 6.3
            for q in range(m):
                hh = z[k] * (1 if q == 0 else rng.uniform(0.62, 0.95)); r = 0 if m == 1 else br[k] * rng.uniform(0.2, 0.36); w = w0 + q * 6.3 / m; o.append((min(max(x + r * math.cos(w), ECKE[0]), ECKE[0] + NX - 1), min(max(y + r * math.sin(w), ECKE[1]), ECKE[1] + NY - 1), hh, rng.uniform(5.4, 7.4), PALME_D if hh < 6 else rng.choice([PALME_A, PALME_B, PALME_C], p=[0.4, 0.35, 0.25] if hh < 10.5 else [0.35, 0.1, 0.55])))
            continue
        breit = br[k] / z[k]
        if z[k] < 3.4: a = BANANE if z[k] > 2.5 and u[k] > 95 and rng.random() < 0.16 else GESTRUEPP
        elif u[k] < 105 and z[k] < 7.5 and rng.random() < 0.5: a = HELIOTROP      # wächst direkt am Sand
        elif z[k] < 5.6: a = rng.choice([LAUB_C, LAUB_D, HELIOTROP, BANANE, HALA], p=[0.34, 0.26, 0.16, 0.12, 0.12])
        elif z[k] > 13: a = rng.choice([KASUARINE, KASUARINE_B, REGENBAUM, LAUB_D], p=[0.30, 0.34, 0.24, 0.12] if z[k] < 17 else [0.45, 0.35, 0.20, 0])      # so hohe Laubbäume mit Handtuchblättern gibt es dort nicht
        elif breit > 1.0: a = rng.choice([REGENBAUM, LAUB_B, LAUB_D, LAUB_A], p=[0.42, 0.24, 0.18, 0.16])
        else: a = rng.choice([LAUB_A, LAUB_B, LAUB_C, LAUB_D, KASUARINE_B, HALA], p=[0.22, 0.20, 0.16, 0.27, 0.11, 0.04])
        if u[k] < 45 and z[k] < 2.6: a = NAUPAKA
        o.append((x, y, z[k], br[k], a))
    # Niedriger Bewuchs: Polster in lockerem Raster, wo etwas zwischen 0,5 und 2,6 m steht und kein Gipfel daneben ist
    nah = weich(gipfel.astype(np.float32), 1.2) > 0.02; m = (h > np.where(ufer < 110, 1.0, 0.6)) & (h < 3.2) & ~nah      # am Strand rauscht der Laser bis 0,8 m über dem Bodenraster, das ist kein Bewuchs
    for a in range(1, NY - 1, 3):
        for b in range(1, NX - 1, 3):
            if m[a - 1:a + 2, b - 1:b + 2].sum() > 3 and rng.random() < 0.8: v = float(np.percentile(h[a - 1:a + 2, b - 1:b + 2], 80)); o.append((b + rng.random() + ECKE[0], a + rng.random() + ECKE[1], min(v, 3.2) + 0.2, 3.6 + 1.8 * rng.random(), NAUPAKA if ufer[a, b] < 70 and boden[a, b] < 9 else GESTRUEPP))
    return np.array(o).reshape(-1, 5)


def duenenhecke(sand, boden, belegt, rng):
    """Naupaka am Fuß der Bäume, dort wo der Sand aufhört. Geschätzt: Der Laser trennt so niedrige Polster nicht vom Boden."""
    rand = weich(sand.astype(np.float32), 2.2); m = (rand > 0.12) & (rand < 0.55) & ~sand & (boden > 2) & (belegt < 0); luecke = weich(rng.normal(size=sand.shape), 7); luecke /= luecke.std(); i, j = np.nonzero(m & (luecke > -0.75) & (rng.random(sand.shape) < 0.16)); n = len(i)
    return np.stack([j + rng.random(n) + ECKE[0], i + rng.random(n) + ECKE[1], rng.uniform(0.9, 2.0, n), rng.uniform(3.2, 5.6, n), np.full(n, NAUPAKA)], 1)


def schatten(boden, h, sonne, weit=70):
    """Anteil der Sonne je Quadratmeter Boden. sonne: Höhe und Himmelsrichtung in Grad. Kronen lassen etwas durch."""
    a, r = math.radians(sonne[0]), math.radians(sonne[1]); dx, dy = math.sin(r), math.cos(r); top = boden + h; dunkel = np.zeros_like(boden)
    for s in np.arange(1.0, weit, 1.0): t = schieb(top, -int(round(dy * s)), -int(round(dx * s)), -99); f = schieb(np.maximum(h, 0), -int(round(dy * s)), -int(round(dx * s))); ueber = t - (boden + s * math.tan(a)); dunkel = np.maximum(dunkel, np.where(f > 0.4, np.clip(ueber / 1.2, 0, 1), np.clip(ueber / 0.4, 0, 1)))
    return 1 - 0.82 * dunkel


def himmel(boden, h):
    """Wie viel Himmel sieht der Boden? Grob aus der mittleren Höhe des Bewuchses ringsum."""
    n = weich(h, 2.0) * 0.5 + weich(h, 6.0) * 0.5; return 1 / (1 + 0.16 * n) * np.where(h > 1, 0.75, 1)
