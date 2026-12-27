# Riffplatte, Strand, Palmen, Häuser und Hügel um Lagundri Bay fürs Spiel: SPOT=nias python colab/landschaft_nias.py  ->  public/nias-land.bin
# und daten/nias/licht.npy, daraus macht kueste/nias.py public/nias-boden.webp. Vorher muss kueste/nias.py -- baeume gelaufen sein. Dateiform wie landschaft_pipeline.py (fassung 2).
#
# Gemessen: Höhen und Lage der Riffplatte (Copernicus GLO-30, Radar 2011 bis 2015, 30 m, mit Bäumen und Dächern), Küstenlinie, Strand, Wege, Felder, Umrisse der Häuser
# und die Lage von fünf Losmen (OpenStreetMap, 26.12.2026).
# Gerechnet: Schatten und Licht am Boden für Mitte Juni gegen 16.55 Uhr, was vom Wasser aus zu sehen ist, der Boden unter den Bäumen (Öffnung des Höhenmodells über 150 m).
# Geschätzt: alle Pflanzen, 28 weitere Losmen vor der Welle (in der Karte fehlen sie), Haushöhen, die Höhe des Riffs unter 30 m Auflösung, alle Farben.
import json, math, os, struct, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)
from boden import bilinear
import kronen as K
from kronen import himmel, in_haus, schatten, weich
from raster import geotiff
from spots import DATEN, NAME, WURZEL, nach_grad, nach_utm

MITTE = (2010.0, 1850.0)                                       # Mittelpunkt des Netzes, im tiefen Wasser gleich vor der Riffkante
VON, BIS, SCHRITT = 232.0, 510.0, 0.5                          # Himmelsrichtungen: von der Südküste westlich der Spitze über Nord bis zur Landzunge im Südosten
RINGE = 40 * 1.034 ** np.arange(203)                           # 40 m bis 34 km
SONNE = (22.4, 295.2)
LICHT, HIMMEL = np.array([2.1, 1.75, 1.32]), np.array([0.30, 0.36, 0.46])      # wie licht() in src/land.js
KOKOS_A, KOKOS_B, KOKOS_C, KOKOS_J, KETAPANG, MANGO, BANANE, GESTRUEPP = range(8)      # Spalten der Tafel, siehe PFLANZEN in kueste/nias.py
STUFEN = [[0, [0.10, 0.125, 0.045]], [15, [0.070, 0.105, 0.032]], [120, [0.058, 0.092, 0.029]], [400, [0.050, 0.082, 0.031]], [800, [0.048, 0.076, 0.034]]]
A0, NX, NY = (1250, 1400), 2000, 2000                          # Ausschnitt mit Bild vom Boden, 1 m: Sorake, die Bucht und ihr Ostufer
G0, GN = (-5000, -2500), 3000                                  # weiter Ausschnitt mit Küstenlinie, 4 m
K.ECKE, K.NX, K.NY = A0, NX, NY
LOSMEN = [(1590, 1829), (1657, 1892), (1757, 1939), (1785, 1977), (1917, 2090)]      # laut OpenStreetMap, dort nur Punkte ohne Umriss
AUGEN = ((1925, 1780), (1960, 1838), (2030, 1840), (2045, 1930), (2075, 1990), (2060, 2060))      # von hier schaut man aufs Land
UFER = [(1560, 1705), (1612, 1752), (1650, 1790), (1700, 1868), (1755, 1933), (1845, 1960), (1890, 2005), (1935, 2050), (1948, 2115), (1915, 2185)]      # Küstenlinie vor den Losmen, vereinfacht


def karte():
    """Aus OpenStreetMap: Häuser, Wege, Flächen und die Küstenlinie, alles in Metern."""
    o = dict(haus=[], weg=[], feld=[], strand=[], kueste=[])
    for e in json.load(open(os.path.join(DATEN, 'osm', 'bucht.json'), encoding='utf8'))['elements']:
        t, g = e.get('tags', {}), [p for p in e.get('geometry') or [] if p]
        if len(g) < 3 and not ('highway' in t and len(g) > 1): continue
        p = np.stack(nach_utm(np.array([v['lon'] for v in g]), np.array([v['lat'] for v in g])), 1); k = 'haus' if 'building' in t else 'weg' if 'highway' in t and t['highway'] != 'steps' else 'feld' if t.get('landuse') == 'farmland' else {'coastline': 'kueste', 'beach': 'strand'}.get(t.get('natural'))
        if k: o[k].append(p)
    return o


def rechteck(p):
    """Haus als Rechteck: Ost, Nord, Länge, Breite, Drehung ab Nord. Die längste Wand gibt die Richtung."""
    q = p[:-1]; u = np.roll(q, -1, 0) - q; k = u[np.argmax((u ** 2).sum(1))]; k = k / np.hypot(*k); r = np.array([-k[1], k[0]]); a, b = q @ k, q @ r; l, br = np.ptp(a), np.ptp(b); m = (a.max() + a.min()) / 2 * k + (b.max() + b.min()) / 2 * r
    if br > l: l, br, k = br, l, r
    return m[0], m[1], l, br, math.atan2(k[0], k[1]) % math.pi


def umrisse(formen):
    """Alle Häuser der Karte als Rechtecke. Umrisse über 40 m sind ganze Anlagen, die bekommen mehrere Häuser [geschätzt]."""
    o = []
    for p in formen:
        if len(p) < 4: continue
        e, n, l, b, w = rechteck(p)
        if l < 4 or b < 3: continue
        if l <= 40 and b <= 24: o.append((e, n, l, b, w, 0)); continue
        u, v = np.array([math.sin(w), math.cos(w)]), np.array([-math.cos(w), math.sin(w)])
        for i in np.arange(-(l // 24) / 2 + 0.5, l // 24 / 2): o += [(*(np.array([e, n]) + u * i * 24 + v * j * 17), 17, 9, w, 0) for j in np.arange(-(max(b // 17, 1)) / 2 + 0.5, max(b // 17, 1) / 2)]
    return o


def male(formen, ecke, n, schritt, art='flaeche', breit=1):
    """Vielecke oder Linien als Maske, Zeile 0 im Süden."""
    im = Image.new('L', (n, n)); d = ImageDraw.Draw(im)
    for p in formen: q = [((x - ecke[0]) / schritt, (y - ecke[1]) / schritt) for x, y in p]; d.polygon(q, fill=1) if art == 'flaeche' else d.line(q, fill=1, width=breit)
    return np.asarray(im).astype(bool)


def losmen(rng):
    """Die fünf Losmen aus der Karte und 28 geschätzte dazwischen und dahinter, alle mit der Breitseite zum Meer."""
    p = np.array(UFER, float); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; o = []
    def setz(e, n, l, b, stock):
        i = np.argmin(np.hypot(p[:-1, 0] + np.diff(p[:, 0]) / 2 - e, p[:-1, 1] + np.diff(p[:, 1]) / 2 - n)); u = p[i + 1] - p[i]; o.append((e, n, l, b, (math.atan2(u[0], u[1]) + rng.normal(0, 0.06)) % math.pi, 5.7 if stock == 2 else 3.0))
    for e, n in LOSMEN: setz(e, n, 19, 8.5, 2)
    for reihe, ab, luecke in ((0, 27, 33), (1, 62, 45)):
        t = 12 + 14 * reihe
        while t < s[-1] - 10:
            i = min(np.searchsorted(s, t) - 1, len(p) - 2) if t > 0 else 0; u = (p[i + 1] - p[i]) / (s[i + 1] - s[i]); m = p[i] + u * (t - s[i]) + np.array([-u[1], u[0]]) * (ab + rng.uniform(-4, 7)); l, b = rng.uniform(10, 21), rng.uniform(6.5, 9)
            if all(math.hypot(m[0] - q[0], m[1] - q[1]) > (l + q[2]) / 2 + 3 for q in o): setz(m[0], m[1], l, b, 2 if rng.random() < (0.65 if not reihe else 0.3) else 1)
            t += luecke * rng.uniform(0.7, 1.2)
    return o


def bauen():
    rng = np.random.default_rng(11); az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A); O = karte()
    kachel, lo, la, sx, sy = geotiff(os.path.join(DATEN, 'copernicus', 'N00_E097.tif')); kachel = np.nan_to_num(kachel)
    lies = lambda a, e, n: (lambda g: bilinear(a, (la - g[1]) / sy - 0.5, (g[0] - lo) / sx - 0.5))(nach_grad(e, n)); cop = lambda e, n: lies(kachel, e, n)
    offen = nd.gaussian_filter(nd.grey_opening(kachel, size=(5, 5)), 1.0); boden30 = np.minimum(kachel, offen)      # Boden unter den Bäumen: was über 150 m übersteht, ist Bewuchs
    # Küstenlinie: Land liegt links der Linie. Weit im Osten hört die Karte auf, dort entscheidet das Höhenmodell
    linien = sorted([p for p in O['kueste'] if np.hypot(*(p[0] - p[-1])) > 60], key=lambda p: p[:, 0].mean()); zug = np.concatenate(linien); land4 = male([np.r_[zug, [(zug[-1, 0], 40000), (-20000, 40000), (-20000, zug[0, 1])]]] + [p for p in O['kueste'] if np.hypot(*(p[0] - p[-1])) <= 60], G0, GN, 4)
    e4, n4 = np.meshgrid(G0[0] + 4 * np.arange(GN) + 2, G0[1] + 4 * np.arange(GN) + 2); c4 = cop(e4, n4); land4 = np.where(e4 > zug[-1, 0] - 60, c4 > 0.5, land4); vorz = lambda m, s: s * (nd.distance_transform_edt(m) - nd.distance_transform_edt(~m)); d4 = vorz(land4, 4).astype(np.float32)
    # Riffplatte: Das Radar sah sie über dem Nullpunkt, nur dort liegt sie. Kante geglättet, die Zellen sind 30 m groß
    platte30 = nd.gaussian_filter((kachel > 0.03).astype(np.float32), 0.75); riff4 = (lies(platte30, e4, n4) > 0.5) & ~land4 & (d4 > -330); aussen4 = nd.distance_transform_edt(riff4 | land4).astype(np.float32) * 4; weg4 = nd.distance_transform_edt(~(riff4 | land4)).astype(np.float32) * 4
    grob = nd.gaussian_filter(rng.normal(size=(GN, GN)), 2.6); grob /= grob.std(); fein = nd.gaussian_filter(rng.normal(size=(GN, GN)), 0.8); fein /= fein.std(); in4 = lambda a, e, n: bilinear(a, (n - G0[1]) / 4 - 0.5, (e - G0[0]) / 4 - 0.5); drin4 = lambda e, n: (e > G0[0] + 20) & (e < G0[0] + 4 * GN - 20) & (n > G0[1] + 20) & (n < G0[1] + 4 * GN - 20)
    sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); strand4 = nd.gaussian_filter(nd.binary_dilation(male(O['strand'], G0, GN, 4), iterations=2).astype(np.float32), 2)
    def hoehe(e, n):
        d = in4(d4, e, n); g = np.maximum(lies(boden30, e, n), 1.9); bucht = in4(strand4, e, n); vorn = 0.30 + d * (0.115 - 0.035 * np.clip(bucht * 2, 0, 1)); H = np.where(d < 45, vorn * (1 - sm(12, 45, d)) + np.maximum(g, 2.1) * sm(12, 45, d), g)
        q, w = in4(aussen4, e, n), in4(weg4, e, n); r = -0.66 + 0.66 * sm(5, 95, q) + 0.26 * sm(-45, 0, d) + (0.115 * in4(grob, e, n) + 0.06 * in4(fein, e, n)) * sm(0, 25, q); tief = np.maximum(-0.62 - 0.10 * w, -4)
        see = np.where(w > 0.5, tief, r); H = np.where(d > 0, np.maximum(H, see), np.minimum(see, 0.42)); fern = cop(e, n); return np.where(drin4(e, n), H, np.where(fern > 0.5, fern, -2.0))
    weit = sm(4600, 5400, R); fern = cop(E, N); H = hoehe(E, N) * (1 - weit) + np.where(fern > 0.5, fern, -2.0) * weit
    for f in (0.988, 1.012): v = cop(MITTE[0] + R * f * np.sin(A), MITTE[1] + R * f * np.cos(A)); H = np.where((R > 6000) & (fern > 0.5), np.maximum(H, 0.5 * (H + v)), H)
    H = H - R * R * 0.87 / (2 * 6371000); H = np.where((R > 6000) & (fern <= 0.5), -40.0, H)
    # Ausschnitt in 1 m
    gx, gy = np.meshgrid(np.arange(NX) + A0[0] + 0.5, np.arange(NY) + A0[1] + 0.5); boden = hoehe(gx, gy).astype(np.float32); d1 = in4(d4, gx, gy).astype(np.float32); riff1 = (d1 <= 0) & (in4(weg4, gx, gy) < 1); drin = lambda e, n: (e > A0[0] + 4) & (e < A0[0] + NX - 4) & (n > A0[1] + 4) & (n < A0[1] + NY - 4); ix = lambda e, n: (np.clip(n - A0[1], 0, NY - 1).astype(int), np.clip(e - A0[0], 0, NX - 1).astype(int))
    # Häuser: Umrisse aus der Karte, dazu die Losmen vor der Welle
    los = losmen(rng); haus = np.array(umrisse(O['haus'])); haus[:, 5] = np.where((haus[:, 2] * haus[:, 3] > 130) & (rng.random(len(haus)) < 0.45), 5.6, 2.9) + rng.uniform(-0.2, 0.3, len(haus)); haus = np.r_[np.array(los), haus]; lm = len(los); haus = haus[in4(d4, haus[:, 0], haus[:, 1]) > 4]
    fi = haus[:, 5] + 0.27 * haus[:, 3] * rng.uniform(0.75, 1.2, len(haus)); walm = (rng.random(len(haus)) < 0.25).astype(float); hz = hoehe(haus[:, 0], haus[:, 1]); haus = np.c_[haus, fi, walm]; hier = np.nonzero(drin(haus[:, 0], haus[:, 1]))[0]; weg = in_haus(haus[hier], 1.0); weg = np.where(weg >= 0, hier[weg], -1); in_weg = male(O['weg'], A0, NX, 1, 'linie', 5); feld = male(O['feld'], A0, NX, 1); feld4 = male(O['feld'], G0, GN, 4)
    # Sand: schmaler Saum vor Sorake, breiter hinten in der Bucht
    f2 = weich(rng.normal(size=boden.shape), 9); f2 /= f2.std(); bucht = in4(strand4, gx, gy); breit = 9 + 3.2 * f2 + 17 * np.clip(bucht * 2, 0, 1); sand = (d1 > -3) & (d1 < breit) & (weg < 0)
    # Pflanzen, alle geschätzt. Am Wasser ein Hain aus Kokospalmen, dahinter Gärten und Wald, auf den Feldern nichts. Wie dicht der Wald steht, sagt grob das Höhenmodell
    P = []; nah = []
    def streu(maske, je, arten, anteile, hoch):      # je: so viele m² je Pflanze
        i, j = np.nonzero(maske & (rng.random(maske.shape) < 1 / je)); m = len(i); a = rng.choice(arten, m, p=anteile); h = np.array([hoch[k][0] + (hoch[k][1] - hoch[k][0]) * v for k, v in zip(a, rng.random(m))]).reshape(-1); P.append(np.stack([j + rng.random(m) + A0[0], i + rng.random(m) + A0[1], h, h * np.array([hoch[k][2] for k in a]).reshape(-1) * rng.uniform(0.85, 1.2, m), a], 1))
    MASS = {KOKOS_A: (13, 24, 0.37), KOKOS_B: (8.5, 17, 0.48), KOKOS_C: (7.5, 11.5, 0.70), KOKOS_J: (3.2, 5.4, 1.5), KETAPANG: (6, 11, 1.1), MANGO: (7.5, 13.5, 1.02), BANANE: (3, 5, 1.0), GESTRUEPP: (1.2, 3.4, 1.35)}
    platz = (weg < 0) & ~in_weg & ~feld & (boden > 0.75); am_haus = nd.binary_dilation(weg >= 0, iterations=14) & platz; wuchs = np.clip(lies(kachel - boden30, gx, gy), 0, 12)
    blick = np.zeros(boden.shape, bool)
    for e, n, l, b, w, *_ in haus[:lm]:      # vor den Losmen steht bis zum Wasser nur ab und zu eine Palme
        q = np.array([math.cos(w), -math.sin(w)]); q = q if in4(d4, e + 20 * q[0], n + 20 * q[1]) < in4(d4, e, n) else -q; i, j = gy - n, gx - e; vor, quer = j * q[0] + i * q[1], j * math.sin(w) + i * math.cos(w); blick |= (vor > 0) & (vor < 75) & (np.abs(quer) < 0.42 * l) & (d1 < in4(d4, e, n))
    platz &= ~(blick & (rng.random(boden.shape) < 0.9)); hain = platz & (d1 > 4) & (d1 < 130); vorn = platz & (d1 > 2.5) & (d1 < 16) & (bucht < 0.35); wald = platz & (d1 >= 130)
    streu(hain, 62, [KOKOS_A, KOKOS_B, KOKOS_C], [0.55, 0.36, 0.09], MASS); streu(vorn, 85, [KOKOS_C, KOKOS_B, KETAPANG], [0.42, 0.30, 0.28], MASS); streu(hain & (d1 > 14), 210, [KETAPANG, MANGO, KOKOS_J], [0.34, 0.33, 0.33], MASS); streu(platz & (d1 > 7) & (d1 < 24), 60, [GESTRUEPP, KOKOS_J, BANANE], [0.80, 0.12, 0.08], MASS); streu(hain & (d1 >= 24), 130, [GESTRUEPP], [1.0], MASS); streu(am_haus, 170, [BANANE, KOKOS_J, MANGO], [0.55, 0.2, 0.25], MASS)
    streu(wald & (rng.random(boden.shape) < 0.45 + wuchs / 14), 75, [MANGO, KETAPANG, KOKOS_A, KOKOS_B, BANANE], [0.36, 0.25, 0.22, 0.13, 0.04], MASS); streu(wald, 95, [GESTRUEPP], [1.0], MASS); vorne = sum(map(len, P))
    for r0, r1, ab in ((0, 1700, 10.5), (1700, 3000, 14.0), (3000, 5200, 22.0)):
        e, n = [v.ravel() + rng.uniform(-0.48, 0.48, v.size) * ab for v in np.meshgrid(np.arange(-3400, 7300, ab), np.arange(-900, 7100, ab))]; r = np.hypot(e - MITTE[0], n - MITTE[1]); k = (r >= r0) & (r < r1) & ~drin(e, n) & drin4(e, n); e, n = e[k], n[k]; k = (in4(d4, e, n) > 5) & (in4(feld4.astype(np.float32), e, n) < 0.3) & (rng.random(len(e)) < 0.9); e, n = e[k], n[k]; m = len(e)
        nahe = in4(d4, e, n) < 140; a = np.where(rng.random(m) < np.where(nahe, 0.6, 0.17), rng.choice([KOKOS_A, KOKOS_B], m), rng.choice([MANGO, KETAPANG], m, p=[0.6, 0.4])); hb = np.where(a <= KOKOS_B, rng.uniform(11, 23, m), np.clip(rng.normal(9.5, 2.2, m), 5, 15)); P.append(np.stack([e, n, hb, np.where(a <= KOKOS_B, 0.45 * hb, np.maximum(hb * rng.uniform(1.0, 1.45, m), ab * 1.15)), a], 1))
    p = np.concatenate(P); am_hang = np.arange(len(p)) >= vorne; pz = hoehe(p[:, 0], p[:, 1])
    # Höhe von allem über dem Boden, für Schatten und Verdeckung. Palmen sind dünn und verdecken nichts
    h, dicht = np.zeros_like(boden), np.zeros_like(boden)
    for e, n, hb, br, a in p[~am_hang]:
        r = 1.9 if a <= KOKOS_C else 0.40 * br; i, j = int(n - A0[1]), int(e - A0[0]); q = int(r) + 1; y, x = np.mgrid[max(i - q, 0):min(i + q + 1, NY), max(j - q, 0):min(j + q + 1, NX)]; m = np.hypot(y - i, x - j) <= r; h[y[m], x[m]] = np.maximum(h[y[m], x[m]], 0.92 * hb)
        if a > KOKOS_J: dicht[y[m], x[m]] = np.maximum(dicht[y[m], x[m]], 0.75 * hb)
    m = weg >= 0; h[m] = np.maximum(h[m], haus[weg[m], 6]); dicht[m] = np.maximum(dicht[m], haus[weg[m], 5])
    # Licht am Hang: Neigung zur Sonne und Schatten der Rücken
    e, n = p[am_hang, 0], p[am_hang, 1]; a, r = math.radians(SONNE[0]), math.radians(SONNE[1]); nx, ny = [(hoehe(e + 25 * u, n + 25 * v) - hoehe(e - 25 * u, n - 25 * v)) / 50 for u, v in ((1, 0), (0, 1))]; neigt = (math.sin(a) - (nx * math.sin(r) + ny * math.cos(r)) * math.cos(a)) / np.sqrt(1 + nx ** 2 + ny ** 2) / math.sin(a); zu = np.zeros(len(e)); z0 = pz[am_hang]
    for t in 20 * 1.2 ** np.arange(22): zu = np.maximum(zu, np.clip((hoehe(e + t * math.sin(r), n + t * math.cos(r)) - z0 - 3 - t * math.tan(a)) / 8, 0, 1))
    lage = np.ones(len(p)); lage[am_hang] = np.clip(0.22 + 0.62 * np.clip(neigt, 0, 1.7), 0, 1) * (1 - 0.72 * zu); pz = pz - np.where(am_hang & (p[:, 4] > KOKOS_C), 0.25 * p[:, 2], 0)
    # Nur was man vom Wasser aus sieht
    top = boden + dicht; s = zu_sehen(p[:, 0], p[:, 1], pz + p[:, 2], top, hoehe); alle = len(p); p, pz, lage = p[s], pz[s], lage[s]; s = zu_sehen(haus[:, 0], haus[:, 1], hz + haus[:, 6], boden + 0.6 * dicht, hoehe); hauszahl = len(haus); haus, hz = haus[s], hz[s]
    o = np.argsort(np.hypot(p[:, 0] - MITTE[0], p[:, 1] - MITTE[1])); p, pz, lage = p[o], pz[o], lage[o]; top = boden + h; unten, oben = [lage * sonne_an(p[:, 0], p[:, 1], pz + f * p[:, 2], p[:, 3] * 0.5 + 0.5, top) for f in (0.3, 0.88)]
    wand = [sonne_an(haus[:, 0] + np.sin(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), haus[:, 1] + np.cos(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), hz + 0.55 * haus[:, 5], 1.0, top) for k in range(4)] + [sonne_an(haus[:, 0], haus[:, 1], hz + haus[:, 6] + 0.4, haus[:, 2] * 0.5, top)]
    ort = np.zeros(E.shape); ufer = np.where(drin4(E, N) & (in4(d4, E, N) > -3) & (in4(d4, E, N) < 9 + 17 * np.clip(in4(strand4, E, N) * 2, 0, 1)), 5, 60)
    licht = lichtkarte(boden, h, np.minimum(schatten(boden, dicht / 0.75, SONNE), 0.45 + 0.55 * schatten(boden, h, SONNE)), sand, riff1, d1, feld, in_weg, f2, rng)
    return H, ort, ufer, haus, hz, wand, p, pz, unten, oben, licht, dict(gipfel=round(float(H.max())), pflanzen=f'{len(p)} von {alle}', haeuser=f'{len(haus)} von {hauszahl}', losmen=lm, riff=f'{riff1.sum() / 1e4:.1f} ha', trocken=f'{(boden[riff1] > -0.2).mean():.0%} bei Ebbe, {(boden[riff1] > 0.3).mean():.0%} bei Flut', arten=np.bincount(p[:, 4].astype(int), minlength=8).tolist())


def zu_sehen(e, n, oben, top, hoehe):
    """Was sieht man vom Wasser aus? Blick von Stellen entlang der Fahrt, aus dem Line-up und aus dem Kanal, bis in 8 m Höhe."""
    sehen = np.zeros(len(e), bool); s = np.r_[np.arange(12, 900, 2.0), 900 * 1.012 ** np.arange(170)]; az = np.radians(np.arange(0, 360, 0.4)); S, A = np.meshgrid(s, az, indexing='ij')
    for x, y in AUGEN:
        X, Y = x + S * np.sin(A), y + S * np.cos(A); i, j = (Y - A0[1]).astype(int), (X - A0[0]).astype(int); da = (i >= 0) & (i < NY) & (j >= 0) & (j < NX); T = np.where(da, top[np.clip(i, 0, NY - 1), np.clip(j, 0, NX - 1)], hoehe(X, Y) + 3) - S * S * 0.87 / 12742000; H = np.maximum.accumulate((T - 8) / S, 0)
        d, a = np.hypot(e - x, n - y), np.arctan2(e - x, n - y) % (2 * math.pi); k, l = np.clip(np.searchsorted(s, d - 5) - 1, 0, len(s) - 1), np.round(a / math.radians(0.4)).astype(int) % len(az); sehen |= (oben - d * d * 0.87 / 12742000 - 8) / d > np.minimum(np.minimum(H[k, l], H[k, (l + 1) % len(az)]), H[k, l - 1]) - 0.0005
    return sehen


def sonne_an(e, n, z, rad, top, weit=90):
    """Wie viel Sonne kommt an einer Stelle in der Höhe z an? Ohne die eigene Krone (rad)."""
    a, r = math.radians(SONNE[0]), math.radians(SONNE[1]); zu = np.zeros(len(e))
    for s in np.arange(1.0, weit, 1.0): i, j = (n + s * math.cos(r) - A0[1]).astype(int), (e + s * math.sin(r) - A0[0]).astype(int); da = (i >= 0) & (i < NY) & (j >= 0) & (j < NX) & (s > rad); t = np.where(da, top[np.clip(i, 0, NY - 1), np.clip(j, 0, NX - 1)], -99); zu = np.maximum(zu, np.clip((t - z - s * math.tan(a)) / 2.5, 0, 1))
    return 1 - 0.68 * zu


def lichtkarte(boden, h, s, sand, riff, d, feld, weg, f2, rng):
    """Farbe mal Licht am Boden, 1 m je Punkt, linear. Zeile 0 ist Norden."""
    gy, gx = np.gradient(weich(boden, 0.9)); l = np.sqrt(1 + gx ** 2 + gy ** 2); a, r = math.radians(SONNE[0]), math.radians(SONNE[1]); da = np.clip((-gx * math.sin(r) * math.cos(a) - gy * math.cos(r) * math.cos(a) + math.sin(a)) / l, 0, None); f1, f3 = [(lambda q: q / q.std())(weich(rng.normal(size=boden.shape), k)) for k in (1.5, 4)]; F = lambda *c: np.array(c); mix = lambda c, b, w: c * (1 - np.clip(w, 0, 1)[..., None]) + b * np.clip(w, 0, 1)[..., None]
    c = np.where((h > 1)[..., None], F(0.150, 0.128, 0.072), F(0.165, 0.195, 0.060)) * (1 + 0.15 * f1 + 0.15 * f2)[..., None]; c = mix(c, F(0.155, 0.215, 0.060) * (1 + 0.10 * f3)[..., None], weich(feld.astype(np.float32), 1.5)); c = mix(c, F(0.27, 0.235, 0.18) * (1 + 0.08 * f1)[..., None], weich(weg.astype(np.float32), 0.8))
    w = weich(sand.astype(np.float32), 1.3); c = mix(c, F(0.61, 0.535, 0.405) * (1 + 0.03 * f1 + 0.03 * f2)[..., None], w)      # Sand aus zerriebenen Korallen, hell
    # Riff: braunoliver Fels mit Algen, helle Flecken aus Korallenschutt, dunkle Tümpel
    q = F(0.150, 0.125, 0.074) * (1 + 0.22 * f1 + 0.12 * f3)[..., None]; q = mix(q, F(0.105, 0.135, 0.048), np.clip(0.55 * f3 + 0.4 * f2, 0, 0.85)); q = mix(q, F(0.36, 0.32, 0.235), np.clip(0.8 * f1 - 0.35 * f2 - 0.9, 0, 0.7)); q = mix(q, F(0.045, 0.065, 0.058), np.clip((weich(boden, 6) - boden) / 0.10 - 0.4, 0, 0.8)); c = np.where(riff[..., None], mix(q, F(0.50, 0.44, 0.33), np.clip((d + 14) / 14, 0, 1) * (0.6 + 0.3 * f3)), c); c = np.where(((d <= 0) & ~riff & ~sand)[..., None], F(0.05, 0.085, 0.08), c)
    return (c * ((weich(s, 0.6) * da)[..., None] * LICHT + (himmel(boden, h))[..., None] * (0.55 * HIMMEL + 0.45 * HIMMEL.mean()) * 1.15))[::-1]


if __name__ == '__main__':
    assert NAME == 'nias', 'bitte mit SPOT=nias aufrufen'; sys.stdout.reconfigure(encoding='utf8'); H, ort, ufer, haus, hz, wand, p, pz, unten, oben, licht, info = bauen(); print(info, len(RINGE), 'Ringe x', H.shape[1], 'Richtungen')
    r = lambda a, k=1: np.round(np.asarray(a) * k).astype(np.int16); blob = [np.round(H * 10).astype(np.int16).tobytes()]
    blob += [np.stack([r(haus[:, 0] - MITTE[0], 4), r(haus[:, 1] - MITTE[1], 4), r(hz, 10), r(haus[:, 2], 10), r(haus[:, 3], 10), r(haus[:, 4], 1000), r(haus[:, 5], 10), r(haus[:, 6], 10), r(haus[:, 7] + sum(np.round(w * 7) * 2 ** (1 + 3 * i) for i, w in enumerate(wand[:4]))), r(wand[4], 100)], 1).tobytes()]
    blob += [np.stack([r(p[:, 0] - MITTE[0], 4), r(p[:, 1] - MITTE[1], 4), r(pz, 10), r(p[:, 2], 10), r(p[:, 3], 10), r(p[:, 4] + 8 * np.round(unten * 15) + 128 * np.round(oben * 15))], 1).tobytes()]
    blob += [np.round(ort * 255).astype(np.uint8).tobytes(), np.clip(ufer, 0, 255).astype(np.uint8).tobytes()]
    k = json.dumps(dict(fassung=2, riff=True, mitte=MITTE, von=VON, schritt=SCHRITT, ringe=[round(float(a), 1) for a in RINGE], richtungen=H.shape[1], haeuser=len(haus), baeume=len(p), stufen=STUFEN, sand=5.0, tafel=json.load(open(os.path.join(DATEN, 'zwischen', 'baeume.json'))), boden=dict(ecke=A0, breite=2048),
                        quelle='Gelände und Riffplatte: Copernicus GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, bereitgestellt durch COPERNICUS, EU und ESA). Küstenlinie, Häuser, Wege: © OpenStreetMap-Mitwirkende, ODbL. Oberflächen: Poly Haven, CC0'), ensure_ascii=False).encode(); k += b' ' * (-(len(k) + 4) % 4)
    ziel = os.path.join(WURZEL, 'public', 'nias-land.bin'); open(ziel, 'wb').write(struct.pack('<I', len(k)) + k + b''.join(blob)); print(round(os.path.getsize(ziel) / 1e3), 'kB')
    q = np.zeros((2048, 2048, 3), np.float32); q[48:, :2000] = licht; q[:48, :2000] = licht[:1]; q[:, 2000:] = q[:, 1999:2000]; np.save(os.path.join(DATEN, 'licht.npy'), q.astype(np.float16))
