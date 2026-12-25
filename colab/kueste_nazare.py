# Gelände, Fort, Häuser und Bodenkarte der Küste von Nazaré für Blender und fürs Spiel vorbereiten.
# Reihenfolge, jeweils mit SPOT=nazare davor (Blender-Aufruf siehe kueste/nazare.py):
#   python colab/kueste_nazare.py            liest daten/nazare/, schreibt daten/nazare/kueste/vorlage.npz (Gelände, Straße, Wege, Bewuchs)
#   blender kueste/nazare.py hoehen          formt den Fels und misst seine Oberfläche: oben.npz
#   python colab/kueste_nazare.py orte       stellt Zuschauer, Pflanzen, Steine und Geländer darauf: orte.npz, dazu die Bodenkarte karte.png
#   blender kueste/nazare.py backen          rechnet Fels und Fort mit den Schatten von allem, was darauf steht
#   python colab/kueste_nazare.py packen     schreibt public/nazare-land.bin, nazare-fels.webp, nazare-fort.webp, nazare-boden.webp
# Die Tafeln (Pflanzen, Zuschauer, Hauswände, Körnung) macht kueste/nazare_tafeln.py.
#
# Gemessen: Höhen an Land aus dem Laserscan 2011 (rund 11 x 14 m), dahinter Copernicus GLO-30. Von Hand kartiert: Kanten der Klippen, Umrisse
# von Fort und Häusern, Wege (OpenStreetMap). Geschätzt: wie steil die Wand zwischen zwei Messpunkten steht. Der Laser sieht die Klippe
# nur als Rampe über ein bis zwei Punkte, hier steht sie senkrecht auf der kartierten Kante. Auch die Gestalt des Felsens Guilhim,
# alle Farben, jede einzelne Pflanze, die Zuschauer, Steine und Geländer sind geschätzt.
# Der Kiefernwald hinter der Düne: Dass dort eine Pflanzung steht, zeigen das Schneisenraster in OpenStreetMap und die rechteckigen, 5 bis 15 m
# hohen Stufen im Oberflächenmodell von Copernicus. Welche Felder gerade gefällt sind, ist aus diesen Stufen abgelesen, der einzelne Baum ist erfunden.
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
    r = np.random.default_rng(seed).uniform(-1, 1, (256, 256)); i, j = np.floor(y / groesse), np.floor(x / groesse); u, v = y / groesse - i, x / groesse - j; i, j = i.astype(int), j.astype(int); q = lambda a, b: r[(i + a) & 255, (j + b) & 255]; return (q(0, 0) * (1 - v) + q(0, 1) * v) * (1 - u) + (q(1, 0) * (1 - v) + q(1, 1) * v) * u


def wolke(x, y, groesse, seed, stufen=4): return sum(rauschen(x + 17 * k, y - 31 * k, groesse / 2 ** k, seed + k) * 0.55 ** k for k in range(stufen)) / 1.8

# ---- Was auf der Klippe liegt und wächst ----
FELD = (-108, -128, 632, 402)                                                   # Ausschnitt des Fels, wie in kueste/nazare.py
FELDNETZ = 0.25                                                                 # m je Bildpunkt der Masken für Straße, Wege und Bewuchs
BREITE = dict(secondary=7, tertiary=6, unclassified=6, residential=5, service=4, pedestrian=6, track=3.0, footway=1.8, path=1.3, steps=2)


def strasse_glaetten(z, X, Y, alle):
    """Die Straße zum Fort liegt eben im Hang: quer waagrecht, längs geglättet, daneben läuft es aus. Lage kartiert, Höhe aus dem Laser."""
    for t, p in alle:
        if t.get('highway') != 'unclassified' or p[:, 0].max() > 420 or 'Farol' not in t.get('name', ''): continue
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; u = np.arange(0, L[-1] + 1, 1.0); m = np.stack([np.interp(u, L, p[:, k]) for k in (0, 1)], 1); h = map_coordinates(z, [m[:, 1] - Y[0, 0], m[:, 0] - X[0, 0]], order=1, mode='nearest'); h = gaussian_filter(h, 7, mode='nearest')
        q = np.nonzero((X > p[:, 0].min() - 9) & (X < p[:, 0].max() + 9) & (Y > p[:, 1].min() - 9) & (Y < p[:, 1].max() + 9)); d = np.hypot(X[q][:, None] - m[:, 0], Y[q][:, None] - m[:, 1]); i = d.argmin(1); w = glatt(7.5, 3.6, d[np.arange(len(i)), i]); z[q] = z[q] * (1 - w) + h[i] * w
    return z


def masken(alle, z, X, Y, fort):
    """Straße, Pflaster, Wege und Bewuchs auf der Landspitze, 25 cm je Punkt. Straßen und Wege sind kartiert, Breiten und ausgetretene Flächen geschätzt."""
    x0, y0, x1, y1 = FELD; d = FELDNETZ; E, N = np.meshgrid(np.arange(x0, x1, d) + d / 2, np.arange(y0, y1, d) + d / 2); n1, n2, n3 = (wolke(E, N, g, k) for g, k in ((7, 401), (1.6, 402), (17, 403))); null = lambda: np.zeros(E.shape); asphalt, pflaster, weg = null(), null(), null()
    for t, p in alle:
        art = t.get('highway'); b = BREITE.get(art)
        if not b or p[:, 0].max() < x0 or p[:, 0].min() > x1 or p[:, 1].max() < y0 or p[:, 1].min() > y1: continue
        q = (slice(*np.clip(((np.array([p[:, 1].min() - 6, p[:, 1].max() + 6]) - y0) / d).astype(int), 0, E.shape[0])), slice(*np.clip(((np.array([p[:, 0].min() - 6, p[:, 0].max() + 6]) - x0) / d).astype(int), 0, E.shape[1])))
        if t.get('area') == 'yes': m = zu_strecke(E[q], N[q], p) * np.where(im_vieleck(E[q], N[q], p), -1, 1); pflaster[q] = np.maximum(pflaster[q], glatt(0.5, -0.9, m + 0.9 * n1[q] + 0.45 * n2[q]) * (0.80 + 0.20 * np.clip(n3[q] + n1[q], -1, 1))); weg[q] = np.maximum(weg[q], glatt(3.0, 0.0, m + 1.4 * n1[q])); continue      # Rand vertreten und versandet
        a = zu_strecke(E[q], N[q], p)
        if b >= 4: asphalt[q] = np.maximum(asphalt[q], glatt(b / 2 + 0.06, b / 2 - 0.06, a + 0.10 * n2[q])); weg[q] = np.maximum(weg[q], glatt(b / 2 + 2.2, b / 2 + 0.2, a + 1.1 * n1[q]))
        else: weg[q] = np.maximum(weg[q], glatt(b / 2 + 0.55, b / 2 - 0.35, a + 0.45 * n1[q] + 0.18 * n2[q]) * (0.85 + 0.15 * n1[q]))
    # Rund ums Fort und an der Kante nach Norden ist alles zertreten: Dort stehen an großen Tagen die Zuschauer
    r = zu_strecke(E, N, fort) * np.where(im_vieleck(E, N, fort), 0, 1); h = map_coordinates(z, [N - Y[0, 0], E - X[0, 0]], order=1, mode='nearest'); gy, gx = np.gradient(gaussian_filter(z, 2)); steil = map_coordinates(np.hypot(gx, gy), [N - Y[0, 0], E - X[0, 0]], order=1, mode='nearest')
    tritt = np.maximum(glatt(20, 5, r + 9 * n3 + 3 * n1), 0.85 * glatt(0.05, 0.55, n3 + 0.45 * n1 + 0.9 * glatt(150, 50, E) - 0.45) * glatt(190, 120, E)); weg = np.maximum(weg, 0.9 * tritt * glatt(0.75, 0.45, steil))
    gruen = glatt(-0.30, 0.26, wolke(E, N, 21, 404) + 0.35 * n1 + 0.62 * lin(35, 170, E + 0.7 * np.maximum(N, 0)) - 0.38) * glatt(9, 14, h) * glatt(1.15, 0.75, steil) * (1 - 0.92 * weg) * (1 - pflaster) * (1 - asphalt)
    return dict(asphalt=asphalt, pflaster=pflaster, weg=weg * (1 - asphalt) * (1 - pflaster), gruen=gruen)


class Oberflaeche:
    """Höhe der fertigen Oberfläche: auf der Landspitze aus Blender (oben.npz), sonst aus dem Gelände."""
    def __init__(s, zk):
        o = np.load(os.path.join(ZIEL, 'oben.npz')); s.nah = (o['z'].astype(float), float(o['x0']), float(o['y0']), float(o['d'])); s.weit = (o['feld'].astype(float), float(o['fx0']), float(o['fy0']), float(o['fd'])); K = KARTE; s.karte = (zk, K['x0'] + K['d'] / 2, K['y0'] + K['d'] / 2, K['d'])
    def __call__(s, x, y):
        ein = np.ndim(x) == 0; x, y = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(y, float)); r = None
        for z, x0, y0, d in (s.karte, s.weit, s.nah):
            i, j = (y - y0) / d, (x - x0) / d; w = map_coordinates(z, [i, j], order=1, mode='nearest'); drin = (i >= 0) & (j >= 0) & (i <= z.shape[0] - 1) & (j <= z.shape[1] - 1) & (w > -8); r = w if r is None else np.where(drin, w, r)
        return r[0] if ein else r
    def steil(s, x, y, d=1.5): return np.hypot(s(x + d, y) - s(x - d, y), s(x, y + d) - s(x, y - d)) / (2 * d)


def freie_sonne(hoch, x, y, z, weit=600):
    """1 = Sonne, 0 = im Schatten von Gelände, Häusern oder Wald. hoch: Funktion für die Höhe samt allem, was darauf steht."""
    a, h = math.radians(SONNE[1]), math.tan(math.radians(SONNE[0])); m = np.full(np.shape(x), -9.0); t = 4.0
    while t < weit: m = np.maximum(m, (hoch(x + math.sin(a) * t, y + math.cos(a) * t) - z) / t); t *= 1.16
    return glatt(0.03, -0.03, m - h)


def zu_sehen(hoch, x, y, z, luft=1.0, weit=5200):
    """Von irgendeinem der AUGEN aus zu sehen? luft: so viel darf der Sichtstrahl unter der Oberfläche laufen (das Netz ist 3 m grob)."""
    r = np.zeros(len(x), bool); f = np.r_[np.geomspace(0.01, 0.2, 24), np.linspace(0.21, 0.985, 130)][:, None]
    for a in AUGEN:
        e = np.nonzero(~r & (np.hypot(x - a[0], y - a[1]) < weit))[0]
        for t in range(0, len(e), 4000): k = e[t:t + 4000]; s = a[2] + (z[k] - a[2]) * f; r[k] |= (s + luft - hoch(a[0] + (x[k] - a[0]) * f, a[1] + (y[k] - a[1]) * f)).min(0) > 0
    return r


def landkarte(alle, X, Y, zk, haus):
    """Was wo liegt, auf dem 3-m-Netz der Bodenkarte: Wald, junger Wald, Sand, Ort, Wege, Häuser."""
    null = lambda: np.zeros(X.shape); wald, sand, stadt, weg, hs = null(), null(), null(), null(), null(); n2 = wolke(X, Y, 38, 5)
    for t, p in alle:
        if t.get('natural') == 'wood' or t.get('landuse') == 'forest': wald = np.maximum(wald, im_vieleck(X, Y, p))
        if t.get('natural') in ('beach', 'sand'): sand = np.maximum(sand, im_vieleck(X, Y, p))
        if t.get('landuse') in ('residential', 'retail', 'construction', 'commercial', 'industrial'): stadt = np.maximum(stadt, im_vieleck(X, Y, p))
        b = BREITE.get(t.get('highway'))
        if b and t.get('area') != 'yes':
            q = (X > p[:, 0].min() - 9) & (X < p[:, 0].max() + 9) & (Y > p[:, 1].min() - 9) & (Y < p[:, 1].max() + 9)
            if q.any(): weg[q] = np.maximum(weg[q], glatt(b / 2 + 2.5, b / 2, zu_strecke(X[q], Y[q], p)))
    for h in haus: q = (abs(X - h[0]) < 50) & (abs(Y - h[1]) < 50); u, v = X[q] - h[0], Y[q] - h[1]; c, s = math.cos(h[4]), math.sin(h[4]); hs[q] = np.maximum(hs[q], glatt(3, 0, np.maximum(abs(u * c + v * s) - h[2] / 2, abs(-u * s + v * c) - h[3] / 2)))
    nah = gaussian_filter(np.maximum(stadt, hs), 9)                               # nicht zwischen den Häusern
    # Pflanzung nördlich des Orts, ab dem Fuß der Düne. Die Stufen im Oberflächenmodell verraten, welche Felder hoch stehen
    kueste = np.interp(Y[:, :1], [900, 1400, 2000, 2800, 3600, 4400, 5100], [310, 330, 460, 620, 850, 1080, 1290]); pflanzung = glatt(-25, 45, X - kueste - 40 * n2) * glatt(980, 1120, Y + 60 * n2 + 0.10 * (X - 400)) * glatt(0.18, 0.05, nah); stufe = gaussian_filter(zk, 6) - gaussian_filter(zk, 60); jung = pflanzung * glatt(-1.0, -4.5, stufe)
    return dict(wald=np.maximum(wald, pflanzung) * (1 - weg) * (1 - hs), jung=jung, sand=sand, stadt=stadt, weg=weg, haus=hs)


def pflanzen(ober, M, X, Y, zk, L, haus, rng, mass):
    """Orte der Pflanzen als Tabelle: Ost, Nord, Höhe, Art (Spalte in der Tafel), Höhe und Breite in m, Ton. Alles geschätzt, gewürfelt nach Lage, Hang und Bewuchs."""
    A = {m['name']: i for i, m in enumerate(mass)}; o = []; d = KARTE['d']; fx0, fy0, fx1, fy1 = FELD
    auf = lambda a, x, y: map_coordinates(a, [(y - KARTE['y0']) / d - .5, (x - KARTE['x0']) / d - .5], order=1, mode='nearest'); maske = lambda k, x, y: map_coordinates(M[k], [(y - fy0) / FELDNETZ - .5, (x - fx0) / FELDNETZ - .5], order=1, mode='constant')
    im_feld = lambda x, y: (x > fx0 + 3) & (x < fx1 - 3) & (y > fy0 + 3) & (y < fy1 - 3)
    def dazu(art, x, y, hoch, breit, ton): x, y = np.asarray(x), np.asarray(y); o.append(np.c_[x, y, ober(x, y), np.full(len(x), A[art]), np.broadcast_to(hoch, x.shape), np.broadcast_to(breit, x.shape), np.clip(ton, 0, 1)])
    def wuerfel(n, x0, y0, x1, y1): return rng.uniform(x0, x1, n), rng.uniform(y0, y1, n)
    # 1. Klippe nah am Fort: Grasbüschel in Flecken, Mittagsblume an der Kante, dazwischen Ginster und Mastix
    x, y = wuerfel(26000, -30, -28, 235, 150); h, s = ober(x, y), ober.steil(x, y); g, w = maske('gruen', x, y), maske('weg', x, y); hart = maske('asphalt', x, y) + maske('pflaster', x, y); frei = (hart < 0.05) & (zu_strecke(x, y, haus['fort']) > 0.9) & ~im_vieleck(x, y, haus['fort']) & (h > 13) & (h < 90); fl = wolke(x, y, 9, 61)
    k = frei & (s < 0.95) & (rng.random(len(x)) < 0.05 + 0.55 * g * (1 - w) * glatt(-0.5, 0.3, fl) + 0.10 * glatt(0.75, 0.35, w) * glatt(0.0, 0.4, fl)) & (np.hypot(x - 40, y - 20) < 60 + 150 * rng.random(len(x))); v = rng.uniform(0.6, 1.35, k.sum()); dazu('gras', x[k], y[k], 0.55 * v, 1.25 * v, 0.35 + 0.35 * fl[k] + rng.uniform(-0.2, 0.2, k.sum()))
    x, y = wuerfel(30000, -30, -28, 330, 260); h, s = ober(x, y), ober.steil(x, y); kante = np.max([ober(x, y) - ober(x + 5 * math.cos(a), y + 5 * math.sin(a)) for a in np.arange(8) * math.pi / 4], 0); w = maske('weg', x, y) + maske('asphalt', x, y) + maske('pflaster', x, y); fl = wolke(x, y, 13, 71)
    k = (s < 1.0) & (kante > 4.5) & (h > 14) & (h < 95) & (w < 0.4) & (fl > 0.02) & (zu_strecke(x, y, haus['fort']) > 1.5) & ~im_vieleck(x, y, haus['fort']) & (rng.random(len(x)) < 0.75); xx, yy = np.repeat(x[k], 3) + rng.normal(0, 0.55, 3 * k.sum()), np.repeat(y[k], 3) + rng.normal(0, 0.55, 3 * k.sum()); v = rng.uniform(0.7, 1.3, len(xx)); dazu('mittagsblume', xx, yy, 0.24 * v, 0.75 * v, 0.6 + 0.4 * np.repeat(fl[k], 3))      # kleine Polster, die Matte darunter ist ins Felsbild gemalt (matten in kueste/nazare.py)
    # 2. Gestrüpp auf der ganzen Landspitze und am Nordhang
    x, y = wuerfel(46000, fx0, fy0, fx1, fy1); h, s = ober(x, y), ober.steil(x, y); g = maske('gruen', x, y); w = maske('weg', x, y) + maske('asphalt', x, y) + maske('pflaster', x, y); fl, f2 = wolke(x, y, 24, 81), wolke(x, y, 60, 91); k = im_feld(x, y) & (h > 11) & (s < 1.25) & (w < 0.25) & (auf(L['haus'], x, y) < 0.2) & (rng.random(len(x)) < 0.52 * glatt(0.35, 0.8, g) * glatt(-0.35, 0.35, fl) + 0.04 * (g > 0.3)); q = rng.random(k.sum()) < glatt(-0.35, 0.35, f2[k]); v = rng.uniform(0.55, 1.25, k.sum()) * (0.72 + 0.4 * lin(60, 300, x[k])); xx, yy = x[k], y[k]
    dazu('mastix', xx[q], yy[q], 1.35 * v[q], 3.1 * v[q], 0.45 + 0.4 * fl[k][q]); q = ~q; dazu('ginster', xx[q], yy[q], 1.25 * v[q], 1.8 * v[q], 0.45 + 0.4 * f2[k][q] + rng.uniform(-0.15, 0.15, q.sum()))
    x, y = wuerfel(60000, -120, 380, 1150, 1150); h, s = auf(zk, x, y), ober.steil(x, y, 4); fl, f2 = wolke(x, y, 24, 81), wolke(x, y, 60, 91); weit = np.hypot(np.maximum(x - fx1, 0), np.maximum(y - fy1, 0)); k = ~im_feld(x, y) & (h > 9) & (auf(L['strand'], x, y) < 0.2) & (s < 0.9) & (auf(L['haus'], x, y) < 0.05) & (auf(L['weg'], x, y) < 0.3) & (auf(L['stadt'], x, y) < 0.5) & (auf(L['wald'], x, y) < 0.3) & (rng.random(len(x)) < 0.75 * glatt(-0.35, 0.35, fl + 0.5 * f2) * glatt(650, 20, weit)); v = rng.uniform(0.55, 1.3, k.sum()); q = rng.random(k.sum()) < glatt(-0.35, 0.35, f2[k]); xx, yy = x[k], y[k]      # läuft nach außen aus, sonst sieht man die Grenze des feinen Felds
    dazu('mastix', xx[q], yy[q], 1.35 * v[q], 3.1 * v[q], 0.45 + 0.4 * fl[k][q]); q = ~q; dazu('ginster', xx[q], yy[q], 1.25 * v[q], 1.8 * v[q], 0.45 + 0.4 * f2[k][q])
    # 3. Schilf in Senken, vom Wind gebeugte Kiefern einzeln am Hang und oben, junge dazwischen
    x, y = wuerfel(9000, 60, 40, 1000, 1000); h = auf(zk, x, y); senke = h - auf(gaussian_filter(zk, 9), x, y); fl = wolke(x, y, 45, 101); gut = (h > 9) & (auf(L['haus'], x, y) < 0.1) & (auf(L['weg'], x, y) < 0.2) & (auf(L['stadt'], x, y) < 0.5) & (ober.steil(x, y, 4) < 0.6) & ((x > 170) | (y > 150)); k = gut & (senke < -0.8) & (fl > 0.22); v = rng.uniform(0.7, 1.15, k.sum()); dazu('schilf', x[k], y[k], 3.4 * v, 3.8 * v, rng.uniform(0.2, 0.8, k.sum()))
    k = gut & (rng.random(len(x)) < 0.012 + 0.09 * glatt(0.25, 0.6, wolke(x, y, 110, 111))) & (x > 215); n = k.sum(); v = rng.uniform(0.55, 1.1, n); q = rng.random(n) < 0.6; dazu('seekiefer', x[k][q], y[k][q], 7.6 * v[q], 6.6 * v[q], rng.uniform(0.2, 0.8, q.sum())); q = ~q; dazu('jung', x[k][q], y[k][q], 4.6 * v[q], 4.0 * v[q], rng.uniform(0.2, 0.8, q.sum()))
    # 4. Hang bis zum Ort und Düne nach Norden: Gestrüpp, Strandhafer an der Vorderkante
    x, y = wuerfel(90000, -120, 100, 1500, 4600); h = auf(zk, x, y); s = ober.steil(x, y, 4); fl, f2 = wolke(x, y, 40, 121), wolke(x, y, 150, 131); sandig = auf(L['strand'], x, y); k = ~im_feld(x, y) & (h > 7.5) & (sandig < 0.35) & (auf(L['haus'], x, y) < 0.05) & (auf(L['weg'], x, y) < 0.3) & (auf(L['stadt'], x, y) < 0.5) & (auf(L['wald'], x, y) < 0.3) & (s < 0.9) & (rng.random(len(x)) < 0.62 * glatt(-0.45, 0.35, fl) * glatt(5200, 1200, y)); q = rng.random(k.sum()) < glatt(-0.4, 0.3, f2[k]); v = rng.uniform(0.8, 1.6, k.sum()) * (1 + 0.35 * lin(700, 2500, y[k])); xx, yy = x[k], y[k]; dazu('mastix', xx[q], yy[q], 1.35 * v[q], 3.4 * v[q], 0.45 + 0.4 * fl[k][q]); q = ~q; dazu('ginster', xx[q], yy[q], 1.3 * v[q], 2.2 * v[q], 0.45 + 0.4 * fl[k][q])
    x, y = wuerfel(60000, -120, 330, 700, 3000); h = auf(zk, x, y); sandig = auf(L['strand'], x, y); fl = wolke(x, y, 16, 141); k = ~im_feld(x, y) & (h > 5.6) & (h < 13) & (rng.random(len(x)) < 0.75 * glatt(0.0, 0.5, fl) * glatt(5.6, 8.0, h)); v = rng.uniform(0.9, 1.7, k.sum()); dazu('gras', x[k], y[k], 0.75 * v, 1.7 * v, 0.55 + 0.3 * fl[k])
    # 5. Kiefernwald: vorne dicht, hinten dünn gesät, dort trägt die Farbe des Bodens. Das Oberflächenmodell misst schon die Kronen, darum stehen die Stämme darunter
    x, y = wuerfel(70000, 250, 950, 2080, 5000); w = auf(L['wald'], x, y); j = auf(L['jung'], x, y); weit = np.hypot(x + 350, y - 300); k = (w > 0.5) & (rng.random(len(x)) < 0.55 * np.clip(1.25 - weit / 4300, 0.22, 1)); v = rng.uniform(0.8, 1.2, k.sum()) * (1 + 0.25 * lin(1500, 3500, weit[k])); q = rng.random(k.sum()) < 0.25 + 0.75 * j[k]; xx, yy = x[k], y[k]; dazu('jung', xx[q], yy[q], 5.2 * v[q], 4.8 * v[q], rng.uniform(0.1, 0.8, q.sum())); q = ~q; dazu('kiefer', xx[q], yy[q], 10.5 * v[q], 7.4 * v[q], rng.uniform(0.1, 0.7, q.sum()))
    x, y = wuerfel(16000, 300, -900, 2080, 5000); w = auf(L['wald'], x, y); k = (w > 0.5) & (y < 1250); v = rng.uniform(0.7, 1.15, k.sum()); dazu('kiefer', x[k], y[k], 9.5 * v, 6.8 * v, rng.uniform(0.1, 0.7, k.sum()))
    # 6. Einzelne Bäume zwischen den Häusern
    x, y = wuerfel(5000, 330, -900, 2080, 1300); k = (auf(L['stadt'], x, y) > 0.5) & (auf(L['haus'], x, y) < 0.15) & (auf(L['weg'], x, y) < 0.3) & (rng.random(len(x)) < 0.16); v = rng.uniform(0.6, 1.2, k.sum()); q = rng.random(k.sum()) < 0.6; dazu('jung', x[k][q], y[k][q], 4.8 * v[q], 4.4 * v[q], rng.uniform(0.2, 0.9, q.sum())); q = ~q; dazu('kiefer', x[k][q], y[k][q], 8.0 * v[q], 6.5 * v[q], rng.uniform(0.2, 0.9, q.sum()))
    o = np.concatenate(o); wald = np.isin(o[:, 3], (A['kiefer'], A['jung'])) & (auf(L['wald'], o[:, 0], o[:, 1]) > 0.5); o[wald, 2] -= 0.45 * o[wald, 4]; return o


def zuschauer(ober, M, fort):
    """Zuschauer in Gruppen: dicht an der Brüstung des Forts, locker an der Kante nach Norden und an den Wegen. Zahl und Verteilung geschätzt nach dem Eindruck großer Tage."""
    rng = np.random.default_rng(3); P = fort[:-1] if np.allclose(fort[0], fort[-1]) else fort; o = []; x0, y0 = FELD[:2]; maske = lambda k, x, y: float(M[k][int((y - y0) / FELDNETZ), int((x - x0) / FELDNETZ)]); T = json.load(open(os.path.join(ZIEL, 'tafeln.json')))['leute']; steht = [i for i, q in enumerate(T['sitzt']) if not q and not T['stativ'][i]]; stativ = [i for i, q in enumerate(T['stativ']) if q]; sitzt = [i for i, q in enumerate(T['sitzt']) if q]
    platz = lambda x, y, r=0.55: all((x - a) ** 2 + (y - b) ** 2 > r * r for a, b, *_ in o); letzte = [None]
    def art(liste): k = [i for i in liste if i != letzte[0]] or liste; letzte[0] = int(rng.choice(k)); return letzte[0]
    dach = np.array([P[0], P[1], P[2], P[3], P[4], P[5], (10.5, -4.8), (23.5, 0.8), P[15], P[16]]); drin = lambda x, y: bool(im_vieleck(np.array([x]), np.array([y]), dach)[0]); rand = np.array([P[0], P[1], P[2], P[3], P[4], P[5]]); mitte = dach.mean(0)
    for A, B in zip(rand[:-1], rand[1:]):                                  # an der Brüstung: Gruppen nebeneinander, dazwischen Lücken
        L = math.hypot(*(B - A)); u = (B - A) / L; ein = np.array([-u[1], u[0]]); ein = ein if ein @ (mitte - A) > 0 else -ein; t = 1.2
        while t < L - 1.0:
            for _ in range(int(rng.choice([1, 2, 3, 4, 6], p=[.18, .30, .26, .16, .10]))):
                q = A + u * t + ein * rng.uniform(1.0, 1.45)
                if t < L - 0.9 and drin(*q) and math.hypot(*q) > 2.7 and platz(*q, 0.5): o.append((*q, 46.8, art(stativ if rng.random() < 0.14 else steht)))
                t += rng.uniform(0.62, 0.95)
            t += rng.uniform(0.7, 2.6)
    for _ in range(500):                                                    # zweite Reihe und Grüppchen auf der Plattform
        if len(o) > 92: break
        c = np.array([rng.uniform(-3, 29), rng.uniform(-3, 19)])
        for _ in range(int(rng.integers(1, 4))):
            q = c + rng.normal(0, 0.7, 2)
            if drin(*q) and math.hypot(*q) > 3 and zu_strecke(np.array([q[0]]), np.array([q[1]]), np.r_[dach, dach[:1]])[0] > 1.7 and platz(*q, 0.7): o.append((*q, 46.8, art(steht)))
    n0 = len(o)
    for v in range(9000):
        if len(o) >= 470: break
        c = np.array([rng.normal(46, 24), rng.normal(30, 13)] if rng.random() < .60 else [rng.normal(135, 45), rng.normal(66, 24)])
        if not (0 < c[0] < 255 and -18 < c[1] < 128): continue
        z = float(ober(*c)); s = float(ober.steil(*c)); w = maske('weg', *c)
        if z < 15 or s > 0.55 or rng.random() > 0.12 + 0.88 * w: continue
        n = int(rng.choice([1, 2, 3, 4, 5, 7], p=[.20, .30, .20, .15, .09, .06])); reihe = rng.uniform(-0.35, 0.35); lage = rng.random()
        for k in range(n):                                                 # nebeneinander, quer zum Blick aufs Wasser
            q = c + np.array([0.26 + 0.2 * reihe, 0.95]) * (k - (n - 1) / 2) * rng.uniform(0.62, 0.95) + rng.normal(0, 0.16, 2); zq, sq = float(ober(*q)), float(ober.steil(*q, 0.8))
            if sq > 0.7 or zq < 14 or im_vieleck(q[:1], q[1:], fort)[0] or zu_strecke(q[:1], q[1:], fort)[0] < 1.0 or not platz(*q) or maske('asphalt', *q) > 0.3 and rng.random() < 0.6: continue
            o.append((*q, zq - 0.03, art(sitzt if lage < 0.13 else stativ if lage > 0.90 and k == 0 else steht)))
    o = np.array(o); n = len(o); print(n0, 'Zuschauer auf dem Fort,', n - n0, 'auf der Klippe'); return np.c_[o, rng.uniform(0.95, 1.05, n), rng.uniform(0, 1, n)]


def steine(ober, M, fort):
    """Lose Steine auf der Klippe, 0,25 bis 1,1 m. Ort und Größe geschätzt."""
    rng = np.random.default_rng(12); o = []; maske = lambda k, x, y: float(M[k][int((y - FELD[1]) / FELDNETZ), int((x - FELD[0]) / FELDNETZ)]); hauf = [(rng.uniform(-20, 190), rng.uniform(-18, 120)) for _ in range(34)]
    while len(o) < 230:
        c = hauf[int(rng.integers(len(hauf)))]; x, y = (rng.normal(c[0], 5), rng.normal(c[1], 5)) if rng.random() < 0.75 else (rng.uniform(-25, 200), rng.uniform(-20, 130)); z = float(ober(x, y))
        if z < 14 or float(ober.steil(x, y)) > 0.9 or im_vieleck(np.array([x]), np.array([y]), fort)[0] or zu_strecke(np.array([x]), np.array([y]), fort)[0] < 1.2 or maske('asphalt', x, y) + maske('pflaster', x, y) > 0.02 or maske('weg', x, y) > 0.75 and rng.random() < 0.7: continue
        r = min(0.75, 0.13 * (1 - rng.random()) ** -0.55); o.append((x, y, z, r, rng.uniform(0, 1)))
    return np.array(o)


def gelaender(ober, alle):
    """Holzpfosten mit zwei Seilen an der Straße (Seeseite) und oben an der Südkante. Dass es dort Geländer gibt, ist angenommen, Verlauf und Form sind geschätzt."""
    linien = []; s = [p for t, p in alle if t.get('highway') == 'unclassified' and 'Farol' in t.get('name', '') and p[:, 0].max() < 215]; s = sorted(s, key=lambda p: p[:, 0].min())
    for p in s:
        p = p if p[0, 0] < p[-1, 0] else p[::-1]; u = np.gradient(p, axis=0); u /= np.hypot(*u.T)[:, None]; linien += [p + np.stack([u[:, 1], -u[:, 0]], 1) * 3.9, p - np.stack([u[:, 1], -u[:, 0]], 1) * 3.7]
    o = []
    for nr, p in enumerate(linien):
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; u = np.arange(0, L[-1], 2.4); q = np.stack([np.interp(u, L, p[:, k]) for k in (0, 1)], 1); q = q[q[:, 0] > 60]
        if len(q) > 1: o.append(np.c_[q, ober(q[:, 0], q[:, 1]), np.full(len(q), nr)])
    return np.concatenate(o)



def bodenkarte(g, alle, haus, zk=None, pfl=None):
    """Farbe mal Licht von oben. Farben sind geschätzt nach Ansicht freier Fotos: heller Sand, graugrünes Gestrüpp auf der Düne, ockerfarbene Erde an der Landspitze, Kiefern auf dem Rücken."""
    K = KARTE; X, Y = np.meshgrid(np.arange(K['x0'], K['x1'], K['d']) + K['d'] / 2, np.arange(K['y0'], K['y1'], K['d']) + K['d'] / 2); z = np.concatenate([g.hoehe(X[k:k + 200], Y[k:k + 200]) for k in range(0, len(X), 200)]) if zk is None else zk; gy, gx = np.gradient(gaussian_filter(z, 1), K['d']); steil = np.hypot(gx, gy); L = landkarte(alle, X, Y, z, haus)
    n1, n2, n3 = wolke(X, Y, 160, 1), wolke(X, Y, 38, 5), wolke(X, Y, 9, 9); f = np.zeros(z.shape + (3,)); mix = lambda w, c: f.__setitem__(Ellipsis, f * (1 - w[..., None]) + np.array(c) * w[..., None])
    f[:] = (0.150, 0.136, 0.072); mix(glatt(-0.1, 0.5, n1 + 0.6 * n2), (0.092, 0.098, 0.046)); mix(glatt(0.1, 0.7, n2 + 0.7 * n3 - 0.3 * n1), (0.255, 0.205, 0.115))         # Gestrüpp, dunklere Büsche, trockenes Gras
    mix(gaussian_filter(L['wald'], 0.8) * 0.95, (0.040, 0.050, 0.022)); mix(gaussian_filter(L['jung'], 1.5) * 0.7 * glatt(-0.4, 0.3, n2), (0.135, 0.118, 0.060)); mix(gaussian_filter(L['stadt'], 1.5) * 0.6, (0.24, 0.215, 0.175))
    strand = glatt(8.6, 6.4, z + 1.2 * n2 + 0.5 * n3) * glatt(0.42, 0.24, steil); strand = np.maximum(strand, gaussian_filter(L['sand'], 1.5) * glatt(12, 8, z)); mix(strand, (0.52, 0.405, 0.265)); f *= (1 + 0.10 * n2 + 0.10 * n3)[..., None]; mix(strand * glatt(2.6, 1.0, z + 0.5 * n1) * 0.35, (0.40, 0.31, 0.205))
    # Oben am Strand bleibt Tang und Treibgut in Streifen liegen, davor flache Mulden
    mix(strand * 0.35 * glatt(0.35, 0.0, abs(z - 4.3 - 0.5 * n1)) * glatt(-0.2, 0.4, n3), (0.22, 0.165, 0.10)); mix(glatt(0.0, 0.5, n2 + 0.5 * n3) * strand * glatt(5.2, 7.2, z) * 0.55, (0.26, 0.225, 0.115))
    spitze = glatt(430, 230, X) * glatt(330, 230, Y) * glatt(-160, -120, Y) * (z > 12); mix(spitze * glatt(-0.35, 0.35, n2 + 0.5 * n3 + glatt(160, 40, X) - 0.35), (0.36, 0.255, 0.155))                  # nackte Erde um das Fort
    mix(glatt(0.55, 1.1, steil) * (z > 3), (0.33, 0.265, 0.185))
    for t, p in alle:
        b = BREITE.get(t.get('highway'))
        if not b: continue
        q = (X > p[:, 0].min() - 9) & (X < p[:, 0].max() + 9) & (Y > p[:, 1].min() - 9) & (Y < p[:, 1].max() + 9)
        if q.any(): w = np.zeros(z.shape); w[q] = glatt(b / 2 + 1.6, b / 2 - 0.8, zu_strecke(X[q], Y[q], p)); erde = b < 4; mix(w * (0.7 if erde else 0.9), (0.38, 0.29, 0.19) if erde else (0.150, 0.145, 0.140))
    zz = z.copy()
    for h in haus: q = (abs(X - h[0]) < 60) & (abs(Y - h[1]) < 60); u, v = X[q] - h[0], Y[q] - h[1]; c, s = math.cos(h[4]), math.sin(h[4]); m = (abs(u * c + v * s) < h[2] / 2) & (abs(-u * s + v * c) < h[3] / 2); k = zz[q]; k[m] = np.maximum(k[m], h[7] + h[5]); zz[q] = k          # Häuser werfen Schatten
    dunkel = np.zeros(z.shape)
    if pfl is not None:                                                    # Pflanzen auch: jede hebt ihren Punkt, am Fuß wird es dunkler
        i, j = ((pfl[:, 1] - K['y0']) / K['d']).astype(int), ((pfl[:, 0] - K['x0']) / K['d']).astype(int); m = (i >= 0) & (i < z.shape[0]) & (j >= 0) & (j < z.shape[1]) & (pfl[:, 4] > 0.9); np.maximum.at(zz, (i[m], j[m]), (z[i[m], j[m]] + 0.8 * pfl[m, 4]) * 1.0); np.add.at(dunkel, (i[m], j[m]), np.minimum(pfl[m, 5] ** 2 / 14, 1.5)); dunkel = np.clip(gaussian_filter(dunkel, 0.7), 0, 0.55)
    licht, frei, _ = himmel_und_schatten(zz, K['d'], SONNE); licht = gaussian_filter(licht, 0.6); f *= (1 - dunkel)[..., None]
    # Farbe mal (Sonne + Himmel), wie licht() in src/land.js, dazu etwas Rücklicht vom Sand
    return f, f * (licht[..., None] * np.array((2.1, 1.75, 1.32)) + frei[..., None] * np.array((0.34, 0.41, 0.52)) + 0.05), z, dict(L, strand=strand), zz


# ---- Packen fürs Spiel. Achsen dort: Ost, hoch, Süd ----
AUGEN = [(-420, 100, 6), (-420, 320, 6), (-650, 250, 14), (-850, 300, 20), (-560, 480, 10), (-1000, 100, 30), (-700, 700, 25), (-350, 700, 8), (-60, 600, 4), (-500, -250, 25), (-900, 500, 70), (60, 60, 60), (74, -26, 63), (40, 24, 52.5), (-26, 16, 51), (18, 720, 8), (20, 420, 6)]     # von dort muss ein Haus oder eine Pflanze zu sehen sein
srgb = lambda a: np.where(a <= 0.0031308, a * 12.92, 1.055 * np.clip(a, 1e-6, None) ** (1 / 2.4) - 0.055)
def sonnenrichtung(): h, a = np.radians(SONNE); return np.array([math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h)])
def beleuchte(farbe, n, frei=1.0, schatten=1.0): return farbe * (np.maximum(n @ sonnenrichtung(), 0)[:, None] * schatten * np.array((2.1, 1.75, 1.32)) + (0.5 + 0.5 * n[:, 2:3]) * frei * np.array((0.34, 0.41, 0.52)) + 0.08)


def haeuser(haus, zk, zz):
    """Kartierte Umrisse als Liste, gebaut werden sie in src/nazareland.js aus den Wandstücken der Tafel. Kartiert: Lage, Größe, bei wenigen die Stockwerke. Geschätzt: Höhe der übrigen, Dachform, Fassaden, Farben.
    Gerechnet: wie viel Sonne jede Wand und das Dach abbekommt (Schatten von Nachbarhäusern und Gelände)."""
    k = KARTE; an = lambda a: lambda x, y: map_coordinates(a, [(y - k['y0']) / k['d'] - .5, (x - k['x0']) / k['d'] - .5], order=1, mode='nearest'); hoch, boden = an(zz), an(zk); sicht = np.zeros(len(haus), bool)
    for a in AUGEN:
        d = np.hypot(haus[:, 0] - a[0], haus[:, 1] - a[1]); f = np.linspace(0.02, 0.985, 200)[:, None]; b = a[2] + (haus[:, 7] + haus[:, 5] + 2 - a[2]) * f - np.maximum(boden(a[0] + (haus[:, 0] - a[0]) * f, a[1] + (haus[:, 1] - a[1]) * f), 0); sicht |= (b.min(0) > 0) & (d < 3000)
    h = haus[sicht]; rng = np.random.default_rng(8); n = len(h); c, s = np.cos(h[:, 4]), np.sin(h[:, 4]); licht = []
    for u, v in ((1, 0), (0, 1), (-1, 0), (0, -1)): r = np.where(u != 0, h[:, 2], h[:, 3]) / 2 + 3.2; x, y = h[:, 0] + (u * c - v * s) * r, h[:, 1] + (u * s + v * c) * r; licht.append(0.5 * freie_sonne(hoch, x, y, h[:, 7] + 0.35 * h[:, 5], 300) + 0.5 * freie_sonne(hoch, x, y, h[:, 7] + 0.85 * h[:, 5], 300))
    licht.append(freie_sonne(hoch, h[:, 0], h[:, 1], h[:, 7] + h[:, 5] + 2.0, 300)); flach = (((h[:, 2] * h[:, 3] > 900) | (rng.random(n) < 0.08)) & (h[:, 6] < .5)) * 2; turm = ((h[:, 6] > .5) & (np.hypot(h[:, 0] - 717, h[:, 1] - 112) < 40)) * 4      # Zwei Türme hat nur die Wallfahrtskirche auf dem Sítio
    print(n, 'von', len(haus), 'Häusern sind vom Wasser oder von der Klippe aus zu sehen'); o = np.c_[h[:, 0], h[:, 7], -h[:, 1]], np.c_[h[:, 2], h[:, 3], np.mod(h[:, 4], 2 * math.pi), h[:, 5]], np.c_[np.array(licht).T * 255, flach + turm + (h[:, 6] > .5), rng.integers(0, 256, (n, 2))]; return dict(p=o[0], mass=o[1], bytes=o[2])


def beiwerk(steine, zaun):
    """Steine und Geländer mit fertigem Licht je Punkt. Ihr Schatten steckt im Bild des Fels."""
    P, C, T = [], [], []; rng = np.random.default_rng(5); t = (1 + 5 ** .5) / 2; V = np.array([(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)], float); V /= np.linalg.norm(V[0]); F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    W = list(map(tuple, V)); nr = {}; G = []
    def mitte(a, b): k = (min(a, b), max(a, b)); nr.setdefault(k, len(W)); (W.append(tuple((np.array(W[a]) + W[b]) / np.linalg.norm(np.array(W[a]) + W[b]))) if nr[k] == len(W) else None); return nr[k]
    for a, b, c in F: x, y, z = mitte(a, b), mitte(b, c), mitte(c, a); G += [(a, x, z), (x, b, y), (z, y, c), (x, y, z)]
    W, G = np.array(W), np.array(G); oben = W[G].mean(1)[:, 2] > -0.45
    def flaechen(p, f, farbe, rau=0.0):
        n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; q = beleuchte(np.asarray(farbe) * (1 + rau * rng.uniform(-1, 1, (len(f), 1))), n, 0.55 + 0.45 * np.clip(n[:, 2:3] + 0.6, 0, 1)); k = sum(len(x) for x in P); P.append(p[f].reshape(-1, 3)); C.append(np.repeat(np.clip(srgb(q / 1.5), 0, 1), 3, 0)); T.append(np.arange(len(f) * 3).reshape(-1, 3) + k)
    for x, y, z, r, u in steine:
        q = np.random.default_rng(int(u * 1e6)); m = q.uniform(0.62, 1.15, 3) * (1, 1, .72); K = q.normal(size=(9, 3)); K /= np.linalg.norm(K, axis=1, keepdims=True); d = np.min([np.where(W @ k > 0.05, q.uniform(0.62, 0.95) / np.maximum(W @ k, 0.05), 9) for k in K], 0); p = W * np.minimum(d, 1.06)[:, None] * m * r; a = q.uniform(0, 6.3); p = p @ np.array([[math.cos(a), math.sin(a), 0], [-math.sin(a), math.cos(a), 0], [0, 0, 1]]); flaechen(p + [x, y, z + 0.22 * r], G[oben] if r < .3 else G[oben], np.array((.47, .385, .27)) * q.uniform(.75, 1.15), 0.06)
    def balken(a, b, d, farbe):
        a, b = np.array(a, float), np.array(b, float); u = (b - a) / np.linalg.norm(b - a); s = np.cross(u, (0, 0, 1) if abs(u[2]) < .9 else (0, 1, 0)); s /= np.linalg.norm(s); w = np.cross(s, u); e = [a + (s * i + w * j) * d for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; e += [q + b - a for q in e]; flaechen(np.array(e), np.array([(0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7), (4, 5, 6), (4, 6, 7)]), farbe)
    for a, b in zip(zaun, np.r_[zaun[1:], zaun[:1]]):
        balken(a[:3] - [0, 0, .3], a[:3] + [0, 0, 1.05], 0.055, (.30, .215, .135))
        if a[3] == b[3]: m = (a[:3] + b[:3]) / 2; [(balken(a[:3] + [0, 0, h], m + [0, 0, h - .07], 0.014, (.36, .30, .22)), balken(m + [0, 0, h - .07], b[:3] + [0, 0, h], 0.014, (.36, .30, .22))) for h in (.55, .95)]
    P = np.concatenate(P); u, i = np.unique(np.round(np.c_[P, np.concatenate(C)], 4), axis=0, return_inverse=True); return dict(p=np.c_[u[:, 0], u[:, 2], -u[:, 1]], farbe=np.c_[u[:, 3:], np.ones(len(u))], t=i.reshape(-1, 3))


def strandnetz(g, karte):
    """Der Strand ab der Landspitze nach Norden als feines Netz entlang der Wasserlinie: 3 bis 7 m statt 22 m, sonst ist die Wasserkante gezackt. Höhe aus dem Laser, geglättet; die flachen Mulden darauf sind geschätzt."""
    ys = np.arange(216, 4700, 9.0); xs = np.arange(-420, 1500, 3.0); X, Y = np.meshgrid(xs, ys); z = gaussian_filter(g.roh(X, Y), (1.3, 3.0)); 
    def kante(q):                                                       # vom trockenen Sand aus Richtung Meer, sonst gälte eine Sandbank weit draußen als Strand
        l = np.nonzero((q > 1.2) & (xs > -200))[0]
        if not len(l): return np.nan
        w = np.nonzero(q[:l[0]] < -1.6)[0]; return max(xs[w[-1]] if len(w) else -1e9, xs[l[0]] - 75)
    x0 = np.array([kante(q) for q in z]); x0 = gaussian_filter(np.where(np.isnan(x0), np.nanmin(x0), x0), 1.5)
    ab = np.r_[0, np.cumsum(np.linspace(3, 7, 26))]; E = x0[:, None] + ab; N = np.repeat(ys[:, None], len(ab), 1); H = map_coordinates(z, [(N - ys[0]) / 9.0, (E - xs[0]) / 3.0], order=1, mode='nearest'); w = glatt(1.5, 3.2, H); H = H + w * (0.16 * wolke(E, N, 26, 301) + 0.10 * wolke(E, N, 9, 302)); rand = np.minimum(np.r_[1:len(ab) + 1][::-1] - 1, 4) / 4; H = H - 1.1 * (1 - rand) - 1.4 * (np.arange(len(ys))[:, None] < 1); H = H - 4 * glatt(4.2, 5.6, H) * (N < FELD[3] + 4)      # Auf der Landspitze trägt es nur den nassen Sand, höher übernimmt der Fels
    i = np.arange(E.size).reshape(E.shape); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4); t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); K = KARTE; f = np.stack([map_coordinates(karte[..., c], [(N - K['y0']) / K['d'] - .5, (E - K['x0']) / K['d'] - .5], order=1, mode='nearest') for c in range(3)], -1); return E, N, H, f, t, x0, ys, ab[-1]


def gelaende_grob(d, feines=None):
    """Dünen, Strand, Hinterland bis 24 km. Unter dem genauen Fels liegt es tiefer."""
    H = d['polar'].astype(float); mx, my, von, sch = d['polar_lage']; a = np.radians(von + sch * np.arange(H.shape[1])); R, A = np.meshgrid(d['ringe'], a, indexing='ij'); E, N = mx + R * np.sin(A), my + R * np.cos(A); innen = np.minimum.reduce([E - FELD[0], FELD[2] - E, N - FELD[1], FELD[3] - N])
    er, na = np.gradient(E, axis=0), np.gradient(N, axis=0); et, nt = np.gradient(E, axis=1), np.gradient(N, axis=1); hr, ht = np.gradient(H, axis=0), np.gradient(H, axis=1); det = er * nt - na * et; det = np.where(abs(det) < 1e-6, 1e-6, det); gx, gy = (hr * nt - ht * na) / det, (ht * er - hr * et) / det; n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    w = lambda g, k: wolke(E, N, g, k); f = np.array((.128, .124, .070)) * (1 + .35 * w(420, 30))[..., None]; k = glatt(-.1, .35, w(900, 34) + .4 * w(210, 38))[..., None]; f = f * (1 - k) + np.array((.040, .060, .027)) * k; k = .6 * glatt(.25, .6, w(700, 44))[..., None]; f = f * (1 - k) + np.array((.23, .195, .12)) * k          # Felder und Kiefernwald der Ferne sind erfunden, nur ihre Höhe ist gemessen
    strand = (1 - .75 * glatt(1800, 3000, R)[..., None]) * glatt(8, 6, H)[..., None] * glatt(.4, .2, np.hypot(gx, gy))[..., None]; f = f * (1 - strand) + np.array((.52, .405, .265)) * strand; farbe = beleuchte(f.reshape(-1, 3), n.reshape(-1, 3)).reshape(f.shape); m = np.load(os.path.join(DATEN, 'boden.npz')); w = map_coordinates(m['gross'], [(N + 9000) / 10, (E + 15000) / 10], order=1, mode='constant', cval=99.0); H = np.where(w < 0.4, np.minimum(H, w - 0.5), np.where((w == 99) & (H < 1.5), -5, H))          # Meer
    H = np.where((E < -40) & (N < 200), -15, H)                                # rund um den Guilhim ist nur der genaue Fels zu sehen
    if feines is not None:                                                  # unter dem feinen Strandnetz liegt das grobe tiefer
        x0, ys, br = feines; a = np.interp(N, ys, x0); quer = E - a; H = H - 1.6 * lin(-40, -5, quer) * lin(br - 8, br - 34, quer) * lin(ys[0] - 8, ys[0] + 14, N) * lin(ys[-1], ys[-1] - 30, N)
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
            elif k == 'bytes': b = np.round(np.clip(a, 0, 255)).astype(np.uint8); assert e['k'] % 4 == 0
            else: ab, sk = a.min(0), np.maximum(np.ptp(a, 0), 1e-6) / 65535; b = np.round((a - ab) / sk).astype(np.uint16); e.update(ab=[round(float(v), 5) for v in ab], skala=[float(v) for v in sk])
            e.update(typ=str(b.dtype), n=int(b.size), off=off); b = b.tobytes(); b += bytes(-len(b) % 4); roh.append(b); off += len(b); kopf['teile'][name][k] = e
    j = json.dumps(kopf, ensure_ascii=False, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(pfad, 'wb').write(b'NAZ1' + np.uint32(len(j)).tobytes() + j + b''.join(roh))


def packen():
    d = np.load(os.path.join(ZIEL, 'vorlage.npz')); o = np.load(os.path.join(ZIEL, 'orte.npz')); g = Gelaende(); oeff = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public'); T = {}; tafeln = json.load(open(os.path.join(ZIEL, 'tafeln.json'))); suedlich = lambda q: np.c_[q[:, 0], q[:, 2], -q[:, 1]]
    for n, guete in (('fels', 80), ('fort', 88)):
        q = np.load(os.path.join(ZIEL, n + '.npz')); T[n] = dict(p=suedlich(q['p']), uv=q['uv'], t=q['t']); b = np.load(os.path.join(ZIEL, n + '.npy')).astype(float); Image.fromarray((np.clip(srgb(b / 1.5), 0, 1) * 255 + .5).astype(np.uint8)[::-1]).save(os.path.join(oeff, f'nazare-{n}.webp'), quality=guete, method=6)
    T['haus'] = haeuser(d['haus'], d['karte_z'], o['schattig']); E, N, H, f, t, *lage = strandnetz(g, o['karte']); L = gelaende_grob(d, lage); k = len(L['p']); T['land'] = dict(p=np.r_[L['p'], np.c_[E.ravel(), H.ravel(), -N.ravel()]], farbe=np.r_[L['farbe'], np.c_[np.clip(srgb(f.reshape(-1, 3) / 1.5), 0, 1), np.ones(E.size)]], t=np.r_[L['t'], t + k])
    l = o['leute']; T['leute'] = dict(p=suedlich(l), bytes=np.c_[l[:, 3], l[:, 4] * 128, l[:, 5] * 255, o['leute_licht'] * 255]); T['beiwerk'] = beiwerk(o['steine'], o['zaun']); stehen = o['pflanzen'][:, 3] != 7; q = o['pflanzen'][stehen]; q[q[:, 3] == 3, 2] -= 0.16 * q[q[:, 3] == 3, 4]; m = tafeln['pflanzen'];      # Die Mittagsblume liegt als Matte im Felsbild, als aufrechte Karte sähe sie von oben wie ein schwebender Teller aus
    a = q[:, 3].astype(int); kh, kb = (np.array([x[k] for x in m]) for k in ('hoehe', 'breite'))
    T['pflanzen'] = dict(p=suedlich(q), bytes=np.c_[a * 2 + (np.random.default_rng(1).random(len(q)) < .5), q[:, 4] / kh[a] * 100, q[:, 5] / kb[a] * 100, q[:, 6] * 255, o['pflanzen_licht'][stehen] * 255, np.zeros((len(q), 2))])
    Image.open(os.path.join(ZIEL, 'karte.png')).save(os.path.join(oeff, 'nazare-boden.webp'), quality=82, method=6); schreibe(os.path.join(oeff, 'nazare-land.bin'), T, karte=[KARTE[k] for k in ('x0', 'y0', 'x1', 'y1')], sonne=SONNE, feld=FELD, tafeln=tafeln); summe = 0
    for n in sorted(os.listdir(oeff)):
        if n.startswith('nazare-'): b = os.path.getsize(os.path.join(oeff, n)); summe += b; print(f'{n}: {b / 1e6:.2f} MB')
    print(f'zusammen {summe / 1e6:.2f} MB;', ', '.join(f"{n} {len(np.asarray(v['t']).reshape(-1, 3)) if 't' in v else len(v['p'])}{' Dreiecke' if 't' in v else ''}" for n, v in T.items()))


def orte():
    """Zuschauer, Pflanzen, Steine, Geländer auf der fertigen Oberfläche, danach die Bodenkarte mit ihren Schatten."""
    d = np.load(os.path.join(ZIEL, 'vorlage.npz')); M = {k[2:]: d[k].astype(float) / 255 for k in d.files if k.startswith('m_')}; g = Gelaende(); alle = osm(); fort, haus, zk = d['fort'], d['haus'], d['karte_z'].astype(float); ober = Oberflaeche(zk); K = KARTE; tafeln = json.load(open(os.path.join(ZIEL, 'tafeln.json')))['pflanzen']
    X, Y = np.meshgrid(np.arange(K['x0'], K['x1'], K['d']) + K['d'] / 2, np.arange(K['y0'], K['y1'], K['d']) + K['d'] / 2); _, _, _, L, zz = bodenkarte(g, alle, haus, zk); im = lambda a: lambda x, y: map_coordinates(a, [(y - K['y0']) / K['d'] - .5, (x - K['x0']) / K['d'] - .5], order=1, mode='nearest')
    rng = np.random.default_rng(21); p = pflanzen(ober, M, X, Y, zk, L, dict(fort=fort), rng, tafeln); vorher = len(p); hoch = im(np.where(L['haus'] > .5, zz, zk)); sicht = zu_sehen(hoch, p[:, 0], p[:, 1], p[:, 2] + 0.9 * p[:, 4]); p = p[sicht]; print(len(p), 'von', vorher, 'Pflanzen sind zu sehen:', ', '.join(f"{t['name']} {int((p[:, 3] == i).sum())}" for i, t in enumerate(tafeln)))
    p = p[np.argsort(np.hypot(p[:, 0] + 100, p[:, 1] - 100))]; l = zuschauer(ober, M, fort); st = steine(ober, M, fort); zaun = gelaender(ober, alle); _, bild, _, _, schattig = bodenkarte(g, alle, haus, zk, p); S = im(schattig); nah = lambda x, y: np.maximum(ober(x, y), 0)
    licht = lambda q, h: np.where((q[:, 0] > FELD[0]) & (q[:, 0] < FELD[2]) & (q[:, 1] > FELD[1]) & (q[:, 1] < FELD[3]), freie_sonne(nah, q[:, 0], q[:, 1], q[:, 2] + h), freie_sonne(S, q[:, 0], q[:, 1], q[:, 2] + h + 1.0)); Image.fromarray((np.clip(srgb(bild / 1.5), 0, 1) * 255).astype(np.uint8)[::-1]).save(os.path.join(ZIEL, 'karte.png'))
    np.savez_compressed(os.path.join(ZIEL, 'orte.npz'), leute=l, leute_licht=np.maximum(licht(l, 1.2), l[:, 2] == 46.8), pflanzen=p, pflanzen_licht=np.stack([licht(p, 0.15 * p[:, 4]), licht(p, 0.9 * p[:, 4])], 1), steine=st, zaun=zaun, karte=bild.astype(np.float32), schattig=schattig.astype(np.float32)); print(len(st), 'Steine,', len(zaun), 'Pfosten')


if __name__ == '__main__':
    if sys.argv[1:] in (['packen'], ['orte']): sys.stdout.reconfigure(encoding='utf8'); (packen if sys.argv[1] == 'packen' else orte)(); sys.exit()
    assert NAME == 'nazare', 'bitte mit SPOT=nazare aufrufen'; sys.stdout.reconfigure(encoding='utf8'); os.makedirs(ZIEL, exist_ok=True); alle = osm(); g = Gelaende()
    guil = next(p for t, p in alle if t.get('name') == 'Pedra do Guilhim')
    for t, p in alle:                                                     # nur die Kanten an der Landspitze und am Steilufer des Sítio
        if t.get('natural') == 'cliff' and p[:, 0].max() < 850: g.kanten.append((p[:-1], p[1:], 13.0))
    print(len(g.kanten), 'Klippenkanten'); fort = next(p for t, p in alle if t.get('historic') == 'fort'); haus = hausliste(alle, g)
    K = KOPF; X, Y = np.meshgrid(np.arange(K['x0'], K['x1'] + 0.1, K['d']), np.arange(K['y0'], K['y1'] + 0.1, K['d'])); z = np.concatenate([g.hoehe(X[k:k + 60], Y[k:k + 60]) for k in range(0, len(X), 60)])
    # Guilhim: Umriss kartiert, vom Laser nur wenige Punkte. Höchster gemessener Punkt als Kuppe
    q = im_vieleck(X, Y, guil); rand = zu_strecke(X, Y, guil); m = g.roh(X, Y); kuppe = float(m[q].max()); zg = np.where(q, kuppe + 3.0 - 6.0 * np.exp(-rand / 3.0), z); z = np.where(q, np.maximum(zg, 2), np.where((rand < 14) & ~q & (X < -40), np.minimum(z, -1.5), z)); print(f'Guilhim: höchster Messpunkt {kuppe:.1f} m, gebaut {z[q].max():.1f} m')
    z = strasse_glaetten(z, X, Y, alle); M = masken(alle, z, X, Y, fort); f, bild, zk, *_ = bodenkarte(g, alle, haus)
    az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A); H = g.hoehe(E, N)
    np.savez_compressed(os.path.join(ZIEL, 'vorlage.npz'), kopf=z.astype(np.float32), kopf_lage=[K[k] for k in ('x0', 'y0', 'd')], fort=fort, guilhim=guil, haus=haus, ringe=RINGE, polar=H.astype(np.float32), polar_lage=[*MITTE, VON, SCHRITT], sonne=SONNE, karte_lage=[KARTE[k] for k in ('x0', 'y0', 'd')], karte_z=zk.astype(np.float32), boden_fort=float(g.roh(np.array([15.]), np.array([2.]))[0]), **{'m_' + k: np.round(np.clip(m, 0, 1) * 255).astype(np.uint8) for k, m in M.items()})
    print('Landspitze', z.shape, f'{z.min():.0f} bis {z.max():.0f} m, Boden am Fort {float(g.roh(np.array([15.]), np.array([2.]))[0]):.1f} m,', len(haus), 'Häuser')
