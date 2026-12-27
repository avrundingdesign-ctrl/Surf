# Klippe, Riffplatte, Strände, Häuser und Hinterland von Uluwatu fürs Spiel: SPOT=uluwatu python colab/landschaft_uluwatu.py  ->  public/uluwatu-land.bin
# und daten/uluwatu/licht.npy, daraus macht kueste/uluwatu.py public/uluwatu-boden.webp. Dateiform wie landschaft_nias.py (fassung 2), von dort kommen auch die Werkzeuge.
#
# Gemessen: Höhe der Klippe und des Hinterlands bis zu Agung und Batukaru (Copernicus GLO-30, Radar 2011 bis 2015, 30 m, mit Bäumen und Dächern), Küstenlinie, Strände, Wege, 2.545 Umrisse von Häusern
# (OpenStreetMap, 26.12.2026), Breite der Riffplatte (Weißwasser in Sentinel-2-Bildern, bruchlinie.py).
# Gerechnet: Schatten und Licht am Boden für Ende Juni um 16.40 Uhr, was vom Wasser aus zu sehen ist.
# Nach Fotos und Video: der Querschnitt der Klippe (Felsblöcke, bewachsener Hang, darüber die senkrechte Wand). Das Radar sieht mit 30 m nur, wie hoch und wo etwa.
# Geschätzt: alle Pflanzen, Haushöhen, die Höhe des Riffs, alle Farben. Die Mauer am Tempel ist jünger als die Höhendaten und fehlt mit Absicht (Wunsch des Nutzers).
import json, math, os, struct, sys
import numpy as np
from scipy import ndimage as nd
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)
from boden import bilinear
import kronen as K
import landschaft_nias as L
from bruchlinie import grundlinie, kueste
from kronen import himmel, in_haus, schatten, weich
from landschaft_nias import male, sonne_an, umrisse, zu_sehen
from raster import geotiff
from spots import DATEN, NAME, WURZEL, nach_grad, nach_utm

MITTE = (1560.0, 1600.0)                                       # Mittelpunkt des Netzes, im Wasser vor The Peak
VON, BIS, SCHRITT = 325.0, 570.0, 0.5                          # Himmelsrichtungen: von den Vulkanen im Norden über Osten bis zur Klippe am Tempel im Süden
RINGE = 40 * 1.034 ** np.arange(230)                           # 40 m bis 85 km
SONNE = (19.3, 298.6)
LICHT, HIMMEL = L.LICHT, L.HIMMEL
STUFEN = [[0, [0.16, 0.155, 0.075]], [30, [0.115, 0.125, 0.050]], [120, [0.085, 0.105, 0.045]], [500, [0.050, 0.080, 0.034]], [1500, [0.048, 0.070, 0.036]]]
A0, NX, NY = (1250, 250), 2000, 2000                           # Ausschnitt mit Bild vom Boden, 1 m
G0, GN = (700, -1400), 2100                                    # weiter Ausschnitt mit Küstenlinie, 2 m
AUGEN = ((1390, 1230), (1480, 1330), (1530, 1440), (1600, 1530), (1700, 1600), (1810, 1660), (1890, 1680), (1500, 1560))
L.A0, L.NX, L.NY, L.SONNE, L.AUGEN = A0, NX, NY, SONNE, AUGEN; K.ECKE, K.NX, K.NY = A0, NX, NY
KOKOS_A, KOKOS_B, PANDANUS, TROCKENBAUM, AKAZIE, BAUM, TROCKENBUSCH, GESTRUEPP = range(8)      # Spalten der Tafel, siehe PFLANZEN in kueste/uluwatu.py
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def karte():
    o = dict(haus=[], weg=[], strand=[])
    for e in json.load(open(os.path.join(DATEN, 'osm', 'uluwatu.json'), encoding='utf8'))['elements']:
        t, g = e.get('tags', {}), [p for p in e.get('geometry') or [] if p]
        if len(g) < 3 and not ('highway' in t and len(g) > 1): continue
        k = 'haus' if 'building' in t else 'weg' if 'highway' in t and t['highway'] != 'steps' else 'strand' if t.get('natural') == 'beach' else None
        if k: o[k].append(np.stack(nach_utm(np.array([v['lon'] for v in g]), np.array([v['lat'] for v in g])), 1))
    return o


class Gelaende:
    """Höhe an jeder Stelle, Ost und Nord ab der Ecke des Spots."""
    def __init__(s, rng, fels=True):
        s.kachel, s.lo, s.la, s.sx, s.sy = geotiff(os.path.join(DATEN, 'copernicus', 'S09_E115.tif')); s.kachel = np.nan_to_num(s.kachel); s.O = karte(); s.zug = kueste()
        k = s.kachel; i0, j0 = int((s.la - (-8.78)) / s.sy), int((115.05 - s.lo) / s.sx); teil = k[i0:i0 + 340, j0:j0 + 340]; frei = nd.gaussian_filter(nd.grey_opening(teil, size=(3, 3)), 0.6); s.frei = k.copy(); s.frei[i0:i0 + 340, j0:j0 + 340] = np.minimum(teil, frei + 1.5)      # ohne einzelne Bäume und Dächer
        # Land liegt rechts der Küste, wenn man sie von Süden nach Nordosten geht
        z = s.zug; s.land = male([np.r_[z, [(z[-1, 0], 9e4), (9e4, 9e4), (9e4, -9e4), (z[0, 0], -9e4)]]], G0, GN, 2); e, n = np.meshgrid(G0[0] + 2 * np.arange(GN) + 1, G0[1] + 2 * np.arange(GN) + 1)
        s.d = (2 * (nd.distance_transform_edt(s.land) - nd.distance_transform_edt(~s.land))).astype(np.float32)
        # Querschnitt je Stelle der Küste: Höhe der Oberkante und wo die Wand steht
        q, nn, t = grundlinie(z, glatt=1.5); drin = (q[:, 0] > G0[0]) & (q[:, 0] < G0[0] + 2 * GN) & (q[:, 1] > G0[1] - 300) & (q[:, 1] < G0[1] + 2 * GN); q, nn = q[drin], nn[drin]; w = np.arange(0, 200, 4.0)
        P = s.cop(q[:, 0, None] - nn[:, 0, None] * w, q[:, 1, None] - nn[:, 1, None] * w); top = np.maximum.accumulate(P, 1)[:, 26]; top = nd.gaussian_filter1d(nd.median_filter(top, 5), 2) - 1.5; halb = np.argmax(P > 0.5 * top[:, None], 1) * 4.0; halb = nd.gaussian_filter1d(nd.median_filter(halb, 3), 1.6)
        s.q, s.nn, s.oben, s.wand = q, nn, top, np.clip(halb - 4, 9, 95)
        idx = nd.distance_transform_edt(~s._punkte(q), return_distances=False, return_indices=True); nr = s._nummer(q)[idx[0], idx[1]]; gl = lambda a: nd.gaussian_filter(a.astype(np.float32), 4)
        s.top2, s.wand2 = gl(s.oben[nr]), gl(s.wand[nr]); s.strand2 = nd.gaussian_filter(nd.binary_dilation(male(s.O['strand'], G0, GN, 2), iterations=3).astype(np.float32), 3)
        r = lambda k: (lambda a: a / a.std())(nd.gaussian_filter(rng.normal(size=(GN, GN)).astype(np.float32), k)); s.r1, s.r3, s.r10 = r(1.0), r(3), r(10)

        # Der Fels als eigenes Netz (fels_uluwatu.py): Oben auf ihm stehen Pflanzen und Häuser, das Gelände weicht darunter aus, sonst sticht es durch
        s.fels = None; w = os.path.join(DATEN, 'zwischen', 'fels.npz')
        if fels: F = np.load(w); s.fels, s.ecke, s.kand = F['oben'], F['ecke'], F['kandidaten']; da = nd.binary_closing(s.fels > 0.3, iterations=2); tief = nd.grey_erosion(np.where(da, np.maximum(s.fels, -2), 99), size=(25, 25)) - 1.5; s.tief = np.where(nd.binary_dilation(da, iterations=2), np.minimum(tief, 60), 99).astype(np.float32); s.da = da

    def _im_fels(s, a, e, n, sonst): i, j = np.floor(n - s.ecke[1]).astype(int), np.floor(e - s.ecke[0]).astype(int); m = (i >= 0) & (i < a.shape[0]) & (j >= 0) & (j < a.shape[1]); return np.where(m, a[np.clip(i, 0, a.shape[0] - 1), np.clip(j, 0, a.shape[1] - 1)], sonst)
    def oberflaeche(s, e, n):
        """Was man sieht: Fels, wo welcher ist, sonst das Gelände."""
        H = s.hoehe(e, n); f = s._im_fels(s.fels, e, n, -99.0); return np.where(f > 0.3, np.where(s.in2(s.d, e, n) > s.in2(s.wand2, e, n) + 14, np.maximum(f, H), f), H)
    def darunter(s, e, n):
        """Das gezeichnete Gelände: unter dem Fels abgesenkt, dahinter wieder auf voller Höhe."""
        H = s.hoehe(e, n); return np.where(s.in2(s.d, e, n) > s.in2(s.wand2, e, n) + 14, H, np.minimum(H, s._im_fels(s.tief, e, n, 99.0)))
    def ist_fels(s, e, n): return s._im_fels(s.da, e, n, False).astype(bool)

    def _punkte(s, q): m = np.zeros((GN, GN), bool); i, j = s._ij(q); m[i, j] = True; return m
    def _nummer(s, q): m = np.zeros((GN, GN), int); i, j = s._ij(q); m[i, j] = np.arange(len(q)); return m
    def _ij(s, q): return np.clip(((q[:, 1] - G0[1]) / 2).astype(int), 0, GN - 1), np.clip(((q[:, 0] - G0[0]) / 2).astype(int), 0, GN - 1)
    def lies(s, a, e, n): g = nach_grad(e, n); return bilinear(a, np.clip((s.la - g[1]) / s.sy - 0.5, 0, a.shape[0] - 1.01), np.clip((g[0] - s.lo) / s.sx - 0.5, 0, a.shape[1] - 1.01))
    def cop(s, e, n): return s.lies(s.kachel, e, n)
    def in2(s, a, e, n): return bilinear(a, np.clip((n - G0[1]) / 2 - 0.5, 0, GN - 1.01), np.clip((e - G0[0]) / 2 - 0.5, 0, GN - 1.01))
    def drin(s, e, n): return (e > G0[0] + 10) & (e < G0[0] + 2 * GN - 10) & (n > G0[1] + 10) & (n < G0[1] + 2 * GN - 10)

    def hoehe(s, e, n):
        """Von der Wasserkante landein: Blöcke, bewachsener Hang bis knapp zur halben Höhe, senkrechte Wand, Hochfläche. Am Strand liegt davor Sand. Im Wasser die Riffplatte."""
        f = lambda a: s.in2(a, e, n); d, top, wand, st, r1, r3, r10 = map(f, (s.d, s.top2, s.wand2, s.strand2, s.r1, s.r3, s.r10)); w = wand + 3.5 * r3 + 5 * r10; st = np.clip(1.6 * st, 0, 1)
        fuss = np.where(d > 0, 0.4 + 0.10 * np.minimum(d, 30) + (1 - st) * np.clip(1.3 * r1 + 0.7, 0, 3.5) * sm(0, 4, d) * sm(22, 9, d), 0); anteil = np.clip(0.42 + 0.12 * r10, 0.15, 0.7); hang = anteil * top * sm(0.25, 1.0, d / np.maximum(w, 6)) ** 1.3
        steil = sm(-1.5, 2.5, d - w); berg = s.lies(s.frei, e, n); oben = np.maximum(top + 0.6 * r3, 0) * (1 - sm(45, 110, d - w)) + berg * sm(45, 110, d - w); H = np.maximum(fuss, hang * (1 - steil) + oben * steil)
        riff = -0.45 - 0.0042 * np.clip(-d - 20, 0, 200) + 0.55 * sm(-26, 0, d) + (0.16 * r3 + 0.10 * r1) * (1 - 0.6 * st) + 0.10 * r10; aussen = sm(-95, -175, d); see = riff * (1 - aussen) - 4 * aussen; H = np.where(d > 0, np.maximum(H, 0.15), np.minimum(see, 0.75))
        fern = s.cop(e, n); return np.where(s.drin(e, n), H, np.where(fern > 0.5, fern, -4.0))


def netz(G):
    az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A); H = G.darunter(E, N); fern = G.cop(E, N)
    for f in (0.988, 1.012): v = G.cop(MITTE[0] + R * f * np.sin(A), MITTE[1] + R * f * np.cos(A)); H = np.where((R > 6000) & (fern > 0.5), np.maximum(H, 0.5 * (H + v)), H)
    H = H - R * R * 0.87 / (2 * 6371000); return E, N, R, np.where((R > 4000) & (fern <= 0.5), -60.0, H)


def im_ort(x, y): return (np.abs(y - 1436) < 47) & (x > 1752) & (x < 1812)      # zwischen den Warungs über Suluban wächst nur wenig


def warungs(G):
    """Suluban: Warungs auf Stützen, vom Hang die Wand hinauf gestapelt, davor Terrassen mit Schirmen. Lage und Ausdehnung nach der Karte, Zahl, Größe und Höhe nach den Fotos geschätzt. Dazu der Tempel im Süden als dreistufiger Meru.
    Spalten wie haus: Ost, Nord, Länge, Breite, Drehung ab Nord, Traufe, First, Walmdach. Dazu Höhe des Bodens und Art: 1 auf Stützen, 3 Terrasse auf Stützen."""
    r = np.random.default_rng(12); o = []; e = np.arange(1735, 1830, 0.5); kante = lambda n: e[np.argmax(G.oberflaeche(e, np.full(len(e), n)) > 27)]; N_ = np.arange(1384, 1492, 2.0); K_ = weich1(np.array([kante(n) for n in N_]), 5)
    wand = lambda n: np.interp(n, N_, K_); dreh = lambda n: math.atan2(wand(n + 6) - wand(n - 6), 12)
    for ab, z, luecke in ((-15.5, 14.6, 4.5), (-9.5, 18.8, 1.8), (-5.5, 23.6, 3.6), (-2.5, 28.3, 11.0)):      # vier Reihen den Hang hinauf, nach oben lückiger, keine steht genau über der anderen
        n = 1391 + r.uniform(0, 7)
        while n < 1482:
            l, b = r.choice([5.6, 7.8, 10.4, 12.6], p=[.27, .33, .27, .13]) * r.uniform(0.9, 1.1), r.uniform(4.6, 6.6); n += l / 2; w = dreh(n); q = np.array([math.cos(w), -math.sin(w)]); hier = n; n += l / 2 + r.exponential(luecke) + 0.5
            if hier > 1482: break
            m = np.array([wand(hier), hier]) + q * (ab + r.normal(0, 0.9)); w += r.normal(0, 0.07); h = r.uniform(2.6, 2.9); z_ = z + r.normal(0, 0.9); u, v = np.meshgrid([-0.5, 0, 0.5], [-0.5, 0, 0.5]); boden = lambda c, l, b: G.oberflaeche(c[0] + u * l * math.sin(w) + v * b * math.cos(w), c[1] + u * l * math.cos(w) - v * b * math.sin(w)); z_ = max(z_, float(np.median(boden(m, l, b))) + 0.4)      # Stützen höchstens 7 m, nichts steht über dem Strand
            if z_ - boden(m, l, b).min() > 7: continue
            o.append((*m, l, b, w, h, h + r.uniform(1.0, 2.2), float(r.random() < 0.6), z_, 1))
            if ab < -9 and r.random() < 0.85 and z_ - boden(m - q * (b / 2 + 2.6), l, 4.6).min() < 7.5: o.append((*(m - q * (b / 2 + 2.6)), l * r.uniform(0.8, 1.05), 4.6, w, 1.0, 1.0, 0, z_ - r.uniform(0.2, 1.4), 3))
    x = np.arange(1380, 1640, 1.0); h = G.oberflaeche(x, np.full(len(x), -141.0)); m = x[np.argmax(h > 0.93 * h.max())] + 13; z = float(G.oberflaeche(np.array([m]), np.array([-141.0]))[0])
    for l, hoch, dach, ab in ((6.0, 2.7, 2.4, 0.0), (4.1, 1.0, 1.9, 4.2), (2.7, 0.9, 1.9, 6.7)): o.append((m, -141.0, l, l, 0.4, hoch, hoch + dach, 1, z + ab, 0))
    for a, c, l, b in ((15, 7, 9, 5), (12, -13, 7, 5), (26, -2, 11, 7), (22, 16, 6, 5)): o.append((m + a, -141.0 + c, l, b, 0.4, 2.8, 5.0, 1, float(G.oberflaeche(np.array([m + a]), np.array([-141.0 + c]))[0]), 0))
    return np.array(o, float)


def weich1(a, n): return np.convolve(np.pad(a, n // 2, mode='edge'), np.ones(n) / n, 'valid')


def pflanzen(G, rng, gx, gy, boden, d1, platz, st):
    """Alle geschätzt: Gestrüpp und kleine Bäume am Hang und an der Kante, oben lockerer trockener Busch, Palmen nur bei den Häusern."""
    MASS = {KOKOS_A: (9, 14, 0.42), KOKOS_B: (7.5, 12, 0.5), PANDANUS: (2.4, 4.6, 1.0), TROCKENBAUM: (3, 6, 0.95), AKAZIE: (3.5, 7, 1.35), BAUM: (3.5, 7.5, 1.0), TROCKENBUSCH: (1.0, 2.4, 1.6), GESTRUEPP: (1.4, 3.4, 1.4)}; P = []; w = G.in2(G.wand2, gx, gy)
    def streu(maske, je, arten, anteile):
        i, j = np.nonzero(maske & (rng.random(maske.shape) < 1 / je)); m = len(i); a = rng.choice(arten, m, p=anteile); M = np.array([MASS[k] for k in a]).reshape(-1, 3); h = M[:, 0] + (M[:, 1] - M[:, 0]) * rng.random(m); P.append(np.stack([j + rng.random(m) + A0[0], i + rng.random(m) + A0[1], h, h * M[:, 2] * rng.uniform(0.85, 1.2, m), a], 1))
    gy_, gx_ = np.gradient(weich(boden, 1.5)); neig = np.hypot(gx_, gy_); f = weich(rng.normal(size=boden.shape), 14); f /= f.std()
    am_fels = G.ist_fels(gx, gy); hang = platz & ~am_fels & (d1 > 8) & (d1 < w - 1) & (boden > 3.2) & (neig < 1.7); kante = platz & ~am_fels & (d1 >= w + 1.5) & (d1 < w + 16) & (neig < 1.3); oben = platz & ~am_fels & (d1 >= w + 16)
    streu(hang, 11, [GESTRUEPP, TROCKENBUSCH, TROCKENBAUM, BAUM, PANDANUS], [0.56, 0.22, 0.08, 0.08, 0.06]); streu(kante, 16, [GESTRUEPP, TROCKENBUSCH, AKAZIE, BAUM, PANDANUS], [0.44, 0.22, 0.12, 0.14, 0.08]); streu(oben & (f > -0.4), 85, [GESTRUEPP, AKAZIE, BAUM, TROCKENBAUM], [0.28, 0.27, 0.27, 0.18]); streu(oben & (d1 < w + 90), 420, [KOKOS_A, KOKOS_B], [0.5, 0.5]); streu(platz & (st > 0.2) & (boden > 1.6) & (d1 < w), 60, [GESTRUEPP, PANDANUS], [0.6, 0.4]); vorne = sum(map(len, P))
    # Auf dem Fels: dort, wo fels_uluwatu.py Bewuchs gefärbt hat, dicht am Hang, einzeln auf Absätzen und an der Kante
    x, y, z, auf, gr, hg, ob, wd, tt, S, hin = G.kand.T; nah = np.min([np.hypot(x - a, y - b) for a, b in AUGEN], 0); flaeche = np.where((S > -800) & (S < 800), 1.2, 4.0); je = np.where(hg > 0.5, np.where(nah < 420, 5.5, 13.0), np.where(ob > 0.4, 8.0, np.where(wd > 0.4, 7.0, 9.0))); k = (rng.random(len(x)) < gr * flaeche / je) & (z > 4.5) & (auf > np.where(wd > 0.4, -0.1, 0.25)) & (tt < 0.955) & ~(im_ort(x, y) & (rng.random(len(x)) < 0.72)); x, y, z, wd, hg, ob, hin = (v[k] for v in (x, y, z, wd, hg, ob, hin)); m = len(x)
    a = rng.choice([GESTRUEPP, TROCKENBUSCH, PANDANUS, TROCKENBAUM, AKAZIE, BAUM], m, p=[0.56, 0.19, 0.06, 0.06, 0.04, 0.09]); a = np.where(wd > 0.4, rng.choice([GESTRUEPP, TROCKENBUSCH], m, p=[0.55, 0.45]), a); M = np.array([MASS[q] for q in a]).reshape(-1, 3); h = (M[:, 0] + (M[:, 1] - M[:, 0]) * rng.random(m) ** 1.4) * np.where(wd > 0.4, 0.62, 1); P.append(np.stack([x, y, h, h * M[:, 2] * rng.uniform(0.85, 1.25, m), a], 1)); vom_fels = np.full((sum(map(len, P)), 2), np.nan); vom_fels[-m:] = np.c_[z, hin]; vorne = len(vom_fels)
    for r0, r1, ab in ((0, 1700, 13.0), (1700, 3200, 18.0)):
        e, n = [v.ravel() + rng.uniform(-0.48, 0.48, v.size) * ab for v in np.meshgrid(np.arange(G0[0], G0[0] + 2 * GN, ab), np.arange(G0[1], G0[1] + 2 * GN, ab))]; r = np.hypot(e - MITTE[0], n - MITTE[1]); k = (r >= r0) & (r < r1) & ~((e > A0[0] + 4) & (e < A0[0] + NX - 4) & (n > A0[1] + 4) & (n < A0[1] + NY - 4)) & G.drin(e, n); e, n = e[k], n[k]; k = (G.in2(G.d, e, n) > 14) & (rng.random(len(e)) < 0.75); e, n = e[k], n[k]; m = len(e); hb = np.clip(rng.normal(6.5, 1.6, m), 3, 11); P.append(np.stack([e, n, hb, np.maximum(hb * rng.uniform(1.0, 1.4, m), ab * 0.9), rng.choice([BAUM, AKAZIE, TROCKENBAUM], m, p=[0.45, 0.35, 0.20])], 1))
    return np.concatenate(P), vorne, vom_fels


def bauen():
    rng = np.random.default_rng(17); G = Gelaende(rng); O = G.O; E, N, R, H = netz(G)
    gx, gy = np.meshgrid(np.arange(NX) + A0[0] + 0.5, np.arange(NY) + A0[1] + 0.5); boden = G.oberflaeche(gx, gy).astype(np.float32); d1 = G.in2(G.d, gx, gy).astype(np.float32); st = np.clip(1.6 * G.in2(G.strand2, gx, gy), 0, 1); wand = G.in2(G.wand2, gx, gy); innen = lambda e, n: (e > A0[0] + 4) & (e < A0[0] + NX - 4) & (n > A0[1] + 4) & (n < A0[1] + NY - 4)
    haus = np.array(umrisse(O['haus'])); an = G.in2(G.d, haus[:, 0], haus[:, 1]) - G.in2(G.wand2, haus[:, 0], haus[:, 1]); haus = haus[G.drin(haus[:, 0], haus[:, 1]) & (an > 3)]; haus[:, 5] = np.where((haus[:, 2] * haus[:, 3] > 120) & (rng.random(len(haus)) < 0.5), 5.8, 3.0) + rng.uniform(-0.2, 0.3, len(haus))
    fi = haus[:, 5] + 0.30 * haus[:, 3] * rng.uniform(0.75, 1.15, len(haus)); walm = (rng.random(len(haus)) < 0.55).astype(float); hz = G.oberflaeche(haus[:, 0], haus[:, 1]); haus = np.c_[haus, fi, walm]; hier = np.nonzero(innen(haus[:, 0], haus[:, 1]))[0]; weg = in_haus(haus[hier], 1.0); weg = np.where(weg >= 0, hier[weg], -1); in_weg = male(O['weg'], A0, NX, 1, 'linie', 5)
    platz = (weg < 0) & ~in_weg & (boden > 0.9); p, vorne, vom_fels = pflanzen(G, rng, gx, gy, boden, d1, platz, st); am_hang = np.arange(len(p)) >= vorne; pz = G.oberflaeche(p[:, 0], p[:, 1]); pz[:vorne] = np.where(np.isnan(vom_fels[:, 0]), pz[:vorne], vom_fels[:, 0] - 0.25)
    h, dicht = np.zeros_like(boden), np.zeros_like(boden)
    for e, n, hb, br, a in p[~am_hang]:
        if not innen(e, n): continue
        r = 1.6 if a <= KOKOS_B else 0.40 * br; i, j = int(n - A0[1]), int(e - A0[0]); q = int(r) + 1; y, x = np.mgrid[max(i - q, 0):min(i + q + 1, NY), max(j - q, 0):min(j + q + 1, NX)]; m = np.hypot(y - i, x - j) <= r; h[y[m], x[m]] = np.maximum(h[y[m], x[m]], 0.92 * hb)
        if a > KOKOS_B: dicht[y[m], x[m]] = np.maximum(dicht[y[m], x[m]], 0.7 * hb)
    m = weg >= 0; h[m] = np.maximum(h[m], haus[weg[m], 6]); dicht[m] = np.maximum(dicht[m], haus[weg[m], 5]); pz = pz - np.where(am_hang, 0.25 * p[:, 2], 0)
    hin = np.full(len(p), np.nan); hin[:vorne] = vom_fels[:, 1]; top = boden + dicht; s = zu_sehen(p[:, 0], p[:, 1], pz + p[:, 2], top, G.oberflaeche); alle = len(p); p, pz, am_hang, hin = p[s], pz[s], am_hang[s], hin[s]; s = zu_sehen(haus[:, 0], haus[:, 1], hz + haus[:, 6], boden + 0.6 * dicht, G.oberflaeche); hauszahl = len(haus); haus, hz = haus[s], hz[s]; ort = warungs(G); weg_da = np.min(np.hypot(haus[:, None, 0] - ort[None, :, 0], haus[:, None, 1] - ort[None, :, 1]) - 0.55 * ort[None, :, 2], 1) > 0.35 * haus[:, 2]; haus, hz = haus[weg_da], hz[weg_da]; art = np.r_[np.zeros(len(haus)), ort[:, 9]]; haus, hz = np.r_[haus, ort[:, :8]], np.r_[hz, ort[:, 8]]
    k = G.ist_fels(p[:, 0], p[:, 1]); np.savez(os.path.join(DATEN, 'zwischen', 'orte.npz'), pflanzen=np.c_[p[k, :2], pz[k], p[k, 2], p[k, 3]])      # werfen in kueste/uluwatu.py ihren Schatten auf den Fels
    o = np.argsort(np.hypot(p[:, 0] - MITTE[0], p[:, 1] - MITTE[1])); p, pz, am_hang = p[o], pz[o], am_hang[o]; top = boden + h; hin = hin[o]      # am Fels zählt, wohin die Fläche zeigt, denn top kennt je Quadratmeter nur die höchste Stelle, in der Wand also die Oberkante
    unten, oben = [np.where(am_hang, 0.85, 1) * np.where(np.isnan(hin), sonne_an(p[:, 0], p[:, 1], pz + f * p[:, 2], p[:, 3] * 0.5 + 0.5, top), np.clip((hin + 0.45) / 0.6, 0, 1) * (0.62 if f < 0.5 else 1.0)) for f in (0.3, 0.88)]
    w4 = [sonne_an(haus[:, 0] + np.sin(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), haus[:, 1] + np.cos(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), hz + 0.55 * haus[:, 5], 1.0, top) for k in range(4)] + [sonne_an(haus[:, 0], haus[:, 1], hz + haus[:, 6] + 0.4, haus[:, 2] * 0.5, top)]
    dE = G.in2(G.d, E, N); ufer = np.where(G.drin(E, N) & (dE > -3) & (dE < G.in2(G.wand2, E, N)) & (G.in2(G.strand2, E, N) > 0.25), 5, 60)
    s = np.minimum(schatten(boden, dicht / 0.75, SONNE), 0.45 + 0.55 * schatten(boden, h, SONNE)); licht = lichtkarte(boden, h, s, d1, wand, st, in_weg, rng)
    haus = np.c_[haus, art]; return G, H, np.zeros(E.shape), ufer, haus, hz, w4, p, pz, unten, oben, licht, dict(gipfel=round(float(H.max())), kante=[round(float(v)) for v in np.percentile(G.oben, (5, 50, 95))], pflanzen=f'{len(p)} von {alle}', haeuser=f'{len(haus)} von {hauszahl}', arten=np.bincount(p[:, 4].astype(int), minlength=8).tolist())


def lichtkarte(boden, h, s, d, wand, strand, weg, rng):
    """Farbe mal Licht am Boden, 1 m je Punkt, linear. Zeile 0 ist Norden. Fels, wo es steil ist, trockenes Gras oben, Sand an den Stränden, Riff im Wasser."""
    gy, gx = np.gradient(weich(boden, 0.9)); l = np.sqrt(1 + gx ** 2 + gy ** 2); steil = np.hypot(gx, gy); a, r = math.radians(SONNE[0]), math.radians(SONNE[1]); da = np.clip((-gx * math.sin(r) * math.cos(a) - gy * math.cos(r) * math.cos(a) + math.sin(a)) / l, 0, None); f1, f2, f3 = [(lambda q: q / q.std())(weich(rng.normal(size=boden.shape), k)) for k in (1.5, 9, 4)]; F = lambda *c: np.array(c); mix = lambda c, b, w: c * (1 - np.clip(w, 0, 1)[..., None]) + b * np.clip(w, 0, 1)[..., None]
    c = np.where((h > 1)[..., None], F(0.140, 0.120, 0.070), F(0.235, 0.205, 0.105)) * (1 + 0.15 * f1 + 0.12 * f2)[..., None]; c = mix(c, F(0.110, 0.130, 0.045), 0.45 + 0.35 * f2); c = mix(c, F(0.40, 0.36, 0.29) * (1 + 0.08 * f1)[..., None], weich(weg.astype(np.float32), 0.8))
    schicht = np.sin(boden * 2.1 + 1.3 * f3) * 0.5 + np.sin(boden * 0.77 + 0.8 * f2) * 0.5; kalk = F(0.50, 0.455, 0.375) * (1 + 0.14 * schicht + 0.12 * f1)[..., None]; kalk = mix(kalk, F(0.30, 0.215, 0.135), np.clip(0.5 * f3 - 0.35, 0, 0.7)); kalk = mix(kalk, F(0.13, 0.125, 0.115), np.clip((5.5 - boden) / 4, 0, 0.75)); c = mix(c, kalk, np.clip((steil - 0.9) / 0.6, 0, 1))
    sand = np.clip((wand - 2 - d) / 4, 0, 1) * np.clip((d + 4) / 4, 0, 1) * np.clip(2.2 * strand - 0.4, 0, 1) * (boden < 4.5); fels = (d > -2) & (d < 20) & (boden < 4) ; c = mix(c, F(0.20, 0.180, 0.150) * (1 + 0.25 * f1)[..., None], fels * (1 - sand) * 0.9); c = mix(c, F(0.66, 0.57, 0.43) * (1 + 0.03 * f1 + 0.03 * f2)[..., None], sand)
    q = F(0.150, 0.125, 0.074) * (1 + 0.22 * f1 + 0.12 * f3)[..., None]; q = mix(q, F(0.120, 0.150, 0.045), np.clip(0.55 * f3 + 0.4 * f2, 0, 0.85)); q = mix(q, F(0.36, 0.32, 0.235), np.clip(0.8 * f1 - 0.35 * f2 - 0.9, 0, 0.7)); q = mix(q, F(0.045, 0.065, 0.058), np.clip((weich(boden, 6) - boden) / 0.10 - 0.4, 0, 0.8)); c = np.where((d <= -2)[..., None], q, c)
    return (c * ((weich(s, 0.6) * da)[..., None] * LICHT + (himmel(boden, h))[..., None] * (0.55 * HIMMEL + 0.45 * HIMMEL.mean()) * 1.15))[::-1]


if __name__ == '__main__':
    assert NAME == 'uluwatu', 'bitte mit SPOT=uluwatu aufrufen'; sys.stdout.reconfigure(encoding='utf8'); G, H, ort, ufer, haus, hz, wand, p, pz, unten, oben, licht, info = bauen(); print(info, len(RINGE), 'Ringe x', H.shape[1], 'Richtungen')
    r = lambda a, k=1: np.round(np.asarray(a) * k).astype(np.int16); blob = [np.round(H * 10).astype(np.int16).tobytes()]
    blob += [np.stack([r(haus[:, 0] - MITTE[0], 4), r(haus[:, 1] - MITTE[1], 4), r(hz, 10), r(haus[:, 2], 10), r(haus[:, 3], 10), r(haus[:, 4], 1000), r(haus[:, 5], 10), r(haus[:, 6], 10), r(haus[:, 7] + sum(np.round(w * 7) * 2 ** (1 + 3 * i) for i, w in enumerate(wand[:4])) + 8192 * haus[:, 8]), r(wand[4], 100)], 1).tobytes()]
    blob += [np.stack([r(p[:, 0] - MITTE[0], 4), r(p[:, 1] - MITTE[1], 4), r(pz, 10), r(p[:, 2], 10), r(p[:, 3], 10), r(p[:, 4] + 8 * np.round(unten * 15) + 128 * np.round(oben * 15))], 1).tobytes()]
    blob += [np.round(ort * 255).astype(np.uint8).tobytes(), np.clip(ufer, 0, 255).astype(np.uint8).tobytes()]
    t = os.path.join(DATEN, 'zwischen', 'baeume.json'); tafel = json.load(open(t if os.path.exists(t) else os.path.join(WURZEL, 'daten', 'nias', 'zwischen', 'baeume.json')))
    # Karte der Riffplatte für das Wasser: rot = wie flach, grün = heller Sand oder dunkles Riff [Lage der Kante aus Satellitenbildern, Flecken geschätzt]
    from PIL import Image
    x, y = np.meshgrid(np.arange(512) * 4 + A0[0] + 2, np.arange(512)[::-1] * 4 + A0[1] + 2); d = G.in2(G.d, x, y); z = 0.6 * G.in2(G.r10, x, y) + 0.7 * G.in2(G.r3, x, y); innen = sm(-150, -55, d); hell = np.clip(0.50 - 0.75 * z + 0.45 * sm(-45, -5, d) * (G.in2(G.strand2, x, y) > 0.2), 0, 1); w = os.path.join(WURZEL, 'public', 'uluwatu-flach.webp')
    Image.fromarray((np.dstack([innen, hell, 0 * innen]) * 255).astype(np.uint8)).save(w, quality=80); print(round(os.path.getsize(w) / 1e3), 'kB Riffkarte')
    k = json.dumps(dict(fassung=2, riff=True, klippe=True, flach=dict(ecke=[A0[0] - MITTE[0], A0[1] - MITTE[1]], breite=2048), dunst=40000, mitte=MITTE, von=VON, schritt=SCHRITT, ringe=[round(float(a), 1) for a in RINGE], richtungen=H.shape[1], haeuser=len(haus), baeume=len(p), stufen=STUFEN, sand=5.0, tafel=tafel, boden=dict(ecke=A0, breite=2048),
                        quelle='Gelände: Copernicus GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, bereitgestellt durch COPERNICUS, EU und ESA). Bruchlinie: enthält veränderte Copernicus-Sentinel-Daten 2019 bis 2026. Küstenlinie, Häuser, Wege: © OpenStreetMap-Mitwirkende, ODbL. Oberflächen: Poly Haven, CC0'), ensure_ascii=False).encode(); k += b' ' * (-(len(k) + 4) % 4)
    ziel = os.path.join(WURZEL, 'public', 'uluwatu-land.bin'); open(ziel, 'wb').write(struct.pack('<I', len(k)) + k + b''.join(blob)); print(round(os.path.getsize(ziel) / 1e3), 'kB')
    q = np.zeros((2048, 2048, 3), np.float32); q[48:, :2000] = licht; q[:48, :2000] = licht[:1]; q[:, 2000:] = q[:, 1999:2000]; np.save(os.path.join(DATEN, 'licht.npy'), q.astype(np.float16))
    from PIL import Image; Image.fromarray((np.clip(q[::2, ::2], 0, 1) ** 0.45 * 255).astype(np.uint8)).save(os.path.join(DATEN, 'zwischen', 'boden.png'))
