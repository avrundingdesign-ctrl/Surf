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
KOKOS_A, KOKOS_B, KOKOS_C, KOKOS_J, KETAPANG, MANGO, BANANE, GESTRUEPP = range(8)      # vorerst die Pflanzen von Nias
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
    def __init__(s, rng):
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
    az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A); H = G.hoehe(E, N); fern = G.cop(E, N)
    for f in (0.988, 1.012): v = G.cop(MITTE[0] + R * f * np.sin(A), MITTE[1] + R * f * np.cos(A)); H = np.where((R > 6000) & (fern > 0.5), np.maximum(H, 0.5 * (H + v)), H)
    H = H - R * R * 0.87 / (2 * 6371000); return E, N, R, np.where((R > 4000) & (fern <= 0.5), -60.0, H)


def pflanzen(G, rng, gx, gy, boden, d1, platz, st):
    """Alle geschätzt: Gestrüpp und kleine Bäume am Hang und an der Kante, oben lockerer trockener Busch, Palmen nur bei den Häusern."""
    MASS = {KOKOS_A: (9, 14, 0.42), KOKOS_B: (7.5, 12, 0.5), KETAPANG: (3.5, 7.5, 1.15), MANGO: (4, 8, 1.1), GESTRUEPP: (1.4, 3.6, 1.35)}; P = []; w = G.in2(G.wand2, gx, gy)
    def streu(maske, je, arten, anteile):
        i, j = np.nonzero(maske & (rng.random(maske.shape) < 1 / je)); m = len(i); a = rng.choice(arten, m, p=anteile); M = np.array([MASS[k] for k in a]).reshape(-1, 3); h = M[:, 0] + (M[:, 1] - M[:, 0]) * rng.random(m); P.append(np.stack([j + rng.random(m) + A0[0], i + rng.random(m) + A0[1], h, h * M[:, 2] * rng.uniform(0.85, 1.2, m), a], 1))
    gy_, gx_ = np.gradient(weich(boden, 1.5)); neig = np.hypot(gx_, gy_); f = weich(rng.normal(size=boden.shape), 14); f /= f.std()
    hang = platz & (d1 > 8) & (d1 < w - 1) & (boden > 3.2) & (neig < 1.7); kante = platz & (d1 >= w + 1.5) & (d1 < w + 16) & (neig < 1.3); oben = platz & (d1 >= w + 16)
    streu(hang, 11, [GESTRUEPP, KETAPANG, MANGO], [0.80, 0.12, 0.08]); streu(kante, 16, [GESTRUEPP, KETAPANG, MANGO], [0.62, 0.22, 0.16]); streu(oben & (f > -0.4), 85, [GESTRUEPP, KETAPANG, MANGO], [0.35, 0.35, 0.30]); streu(oben & (d1 < w + 90), 420, [KOKOS_A, KOKOS_B], [0.5, 0.5]); streu(platz & (st > 0.2) & (boden > 1.6) & (d1 < w), 60, [GESTRUEPP, KETAPANG], [0.6, 0.4]); vorne = sum(map(len, P))
    for r0, r1, ab in ((0, 1700, 13.0), (1700, 3200, 18.0)):
        e, n = [v.ravel() + rng.uniform(-0.48, 0.48, v.size) * ab for v in np.meshgrid(np.arange(G0[0], G0[0] + 2 * GN, ab), np.arange(G0[1], G0[1] + 2 * GN, ab))]; r = np.hypot(e - MITTE[0], n - MITTE[1]); k = (r >= r0) & (r < r1) & ~((e > A0[0] + 4) & (e < A0[0] + NX - 4) & (n > A0[1] + 4) & (n < A0[1] + NY - 4)) & G.drin(e, n); e, n = e[k], n[k]; k = (G.in2(G.d, e, n) > 14) & (rng.random(len(e)) < 0.75); e, n = e[k], n[k]; m = len(e); hb = np.clip(rng.normal(6.5, 1.6, m), 3, 11); P.append(np.stack([e, n, hb, np.maximum(hb * rng.uniform(1.0, 1.4, m), ab * 0.9), rng.choice([MANGO, KETAPANG], m)], 1))
    return np.concatenate(P), vorne


def bauen():
    rng = np.random.default_rng(17); G = Gelaende(rng); O = G.O; E, N, R, H = netz(G)
    gx, gy = np.meshgrid(np.arange(NX) + A0[0] + 0.5, np.arange(NY) + A0[1] + 0.5); boden = G.hoehe(gx, gy).astype(np.float32); d1 = G.in2(G.d, gx, gy).astype(np.float32); st = np.clip(1.6 * G.in2(G.strand2, gx, gy), 0, 1); wand = G.in2(G.wand2, gx, gy); innen = lambda e, n: (e > A0[0] + 4) & (e < A0[0] + NX - 4) & (n > A0[1] + 4) & (n < A0[1] + NY - 4)
    haus = np.array(umrisse(O['haus'])); an = G.in2(G.d, haus[:, 0], haus[:, 1]) - G.in2(G.wand2, haus[:, 0], haus[:, 1]); haus = haus[G.drin(haus[:, 0], haus[:, 1]) & (an > 3)]; haus[:, 5] = np.where((haus[:, 2] * haus[:, 3] > 120) & (rng.random(len(haus)) < 0.5), 5.8, 3.0) + rng.uniform(-0.2, 0.3, len(haus))
    fi = haus[:, 5] + 0.30 * haus[:, 3] * rng.uniform(0.75, 1.15, len(haus)); walm = (rng.random(len(haus)) < 0.55).astype(float); hz = G.hoehe(haus[:, 0], haus[:, 1]); haus = np.c_[haus, fi, walm]; hier = np.nonzero(innen(haus[:, 0], haus[:, 1]))[0]; weg = in_haus(haus[hier], 1.0); weg = np.where(weg >= 0, hier[weg], -1); in_weg = male(O['weg'], A0, NX, 1, 'linie', 5)
    platz = (weg < 0) & ~in_weg & (boden > 0.9); p, vorne = pflanzen(G, rng, gx, gy, boden, d1, platz, st); am_hang = np.arange(len(p)) >= vorne; pz = G.hoehe(p[:, 0], p[:, 1])
    h, dicht = np.zeros_like(boden), np.zeros_like(boden)
    for e, n, hb, br, a in p[~am_hang]:
        r = 1.6 if a <= KOKOS_C else 0.40 * br; i, j = int(n - A0[1]), int(e - A0[0]); q = int(r) + 1; y, x = np.mgrid[max(i - q, 0):min(i + q + 1, NY), max(j - q, 0):min(j + q + 1, NX)]; m = np.hypot(y - i, x - j) <= r; h[y[m], x[m]] = np.maximum(h[y[m], x[m]], 0.92 * hb)
        if a > KOKOS_J: dicht[y[m], x[m]] = np.maximum(dicht[y[m], x[m]], 0.7 * hb)
    m = weg >= 0; h[m] = np.maximum(h[m], haus[weg[m], 6]); dicht[m] = np.maximum(dicht[m], haus[weg[m], 5]); pz = pz - np.where(am_hang, 0.25 * p[:, 2], 0)
    top = boden + dicht; s = zu_sehen(p[:, 0], p[:, 1], pz + p[:, 2], top, G.hoehe); alle = len(p); p, pz, am_hang = p[s], pz[s], am_hang[s]; s = zu_sehen(haus[:, 0], haus[:, 1], hz + haus[:, 6], boden + 0.6 * dicht, G.hoehe); hauszahl = len(haus); haus, hz = haus[s], hz[s]
    o = np.argsort(np.hypot(p[:, 0] - MITTE[0], p[:, 1] - MITTE[1])); p, pz, am_hang = p[o], pz[o], am_hang[o]; top = boden + h; unten, oben = [np.where(am_hang, 0.85, 1) * sonne_an(p[:, 0], p[:, 1], pz + f * p[:, 2], p[:, 3] * 0.5 + 0.5, top) for f in (0.3, 0.88)]
    w4 = [sonne_an(haus[:, 0] + np.sin(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), haus[:, 1] + np.cos(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), hz + 0.55 * haus[:, 5], 1.0, top) for k in range(4)] + [sonne_an(haus[:, 0], haus[:, 1], hz + haus[:, 6] + 0.4, haus[:, 2] * 0.5, top)]
    dE = G.in2(G.d, E, N); ufer = np.where(G.drin(E, N) & (dE > -3) & (dE < G.in2(G.wand2, E, N)) & (G.in2(G.strand2, E, N) > 0.25), 5, 60)
    s = np.minimum(schatten(boden, dicht / 0.75, SONNE), 0.45 + 0.55 * schatten(boden, h, SONNE)); licht = lichtkarte(boden, h, s, d1, wand, st, in_weg, rng)
    return G, H, np.zeros(E.shape), ufer, haus, hz, w4, p, pz, unten, oben, licht, dict(gipfel=round(float(H.max())), kante=[round(float(v)) for v in np.percentile(G.oben, (5, 50, 95))], pflanzen=f'{len(p)} von {alle}', haeuser=f'{len(haus)} von {hauszahl}', arten=np.bincount(p[:, 4].astype(int), minlength=8).tolist())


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
    blob += [np.stack([r(haus[:, 0] - MITTE[0], 4), r(haus[:, 1] - MITTE[1], 4), r(hz, 10), r(haus[:, 2], 10), r(haus[:, 3], 10), r(haus[:, 4], 1000), r(haus[:, 5], 10), r(haus[:, 6], 10), r(haus[:, 7] + sum(np.round(w * 7) * 2 ** (1 + 3 * i) for i, w in enumerate(wand[:4]))), r(wand[4], 100)], 1).tobytes()]
    blob += [np.stack([r(p[:, 0] - MITTE[0], 4), r(p[:, 1] - MITTE[1], 4), r(pz, 10), r(p[:, 2], 10), r(p[:, 3], 10), r(p[:, 4] + 8 * np.round(unten * 15) + 128 * np.round(oben * 15))], 1).tobytes()]
    blob += [np.round(ort * 255).astype(np.uint8).tobytes(), np.clip(ufer, 0, 255).astype(np.uint8).tobytes()]
    t = os.path.join(DATEN, 'zwischen', 'baeume.json'); tafel = json.load(open(t if os.path.exists(t) else os.path.join(WURZEL, 'daten', 'nias', 'zwischen', 'baeume.json')))
    k = json.dumps(dict(fassung=2, riff=True, dunst=40000, mitte=MITTE, von=VON, schritt=SCHRITT, ringe=[round(float(a), 1) for a in RINGE], richtungen=H.shape[1], haeuser=len(haus), baeume=len(p), stufen=STUFEN, sand=5.0, tafel=tafel, boden=dict(ecke=A0, breite=2048),
                        quelle='Gelände: Copernicus GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, bereitgestellt durch COPERNICUS, EU und ESA). Bruchlinie: enthält veränderte Copernicus-Sentinel-Daten 2019 bis 2026. Küstenlinie, Häuser, Wege: © OpenStreetMap-Mitwirkende, ODbL. Oberflächen: Poly Haven, CC0'), ensure_ascii=False).encode(); k += b' ' * (-(len(k) + 4) % 4)
    ziel = os.path.join(WURZEL, 'public', 'uluwatu-land.bin'); open(ziel, 'wb').write(struct.pack('<I', len(k)) + k + b''.join(blob)); print(round(os.path.getsize(ziel) / 1e3), 'kB')
    q = np.zeros((2048, 2048, 3), np.float32); q[48:, :2000] = licht; q[:48, :2000] = licht[:1]; q[:, 2000:] = q[:, 1999:2000]; np.save(os.path.join(DATEN, 'licht.npy'), q.astype(np.float16))
    from PIL import Image; Image.fromarray((np.clip(q[::2, ::2], 0, 1) ** 0.45 * 255).astype(np.uint8)).save(os.path.join(DATEN, 'zwischen', 'boden.png'))
