# Gelände, Fort, Häuser und Bodenkarte der Küste von Nazaré für Blender und fürs Spiel vorbereiten.
#   SPOT=nazare python colab/kueste_nazare.py       liest daten/nazare/, schreibt daten/nazare/kueste/vorlage.npz und karte.png
# Danach kueste/nazare.py in Blender.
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

ZIEL = os.path.join(DATEN, 'kueste'); SONNE = (19.8, 217.0)                      # 15. Januar, 15.15 Uhr UTC: Höhe und Richtung in Grad, gerechnet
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
    f[:] = (0.135, 0.145, 0.070); mix(glatt(-0.1, 0.5, n1 + 0.6 * n2), (0.085, 0.105, 0.048)); mix(glatt(0.1, 0.7, n2 + 0.7 * n3 - 0.3 * n1), (0.215, 0.185, 0.105))         # Gestrüpp, dunklere Büsche, trockenes Gras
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
    return f, f * (licht[..., None] * np.array((2.1, 1.75, 1.32)) + frei[..., None] * np.array((0.30, 0.36, 0.46)) + 0.05), z, strand


if __name__ == '__main__':
    assert NAME == 'nazare', 'bitte mit SPOT=nazare aufrufen'; sys.stdout.reconfigure(encoding='utf8'); os.makedirs(ZIEL, exist_ok=True); alle = osm(); g = Gelaende()
    guil = next(p for t, p in alle if t.get('name') == 'Pedra do Guilhim')
    for t, p in alle:                                                     # nur die Kanten an der Landspitze und am Steilufer des Sítio
        if t.get('natural') == 'cliff' and p[:, 0].max() < 850: g.kanten.append((p[:-1], p[1:], 13.0))
    print(len(g.kanten), 'Klippenkanten'); fort = next(p for t, p in alle if t.get('historic') == 'fort'); haus = hausliste(alle, g)
    K = KOPF; X, Y = np.meshgrid(np.arange(K['x0'], K['x1'] + 0.1, K['d']), np.arange(K['y0'], K['y1'] + 0.1, K['d'])); z = np.concatenate([g.hoehe(X[k:k + 60], Y[k:k + 60]) for k in range(0, len(X), 60)])
    # Guilhim: Umriss kartiert, vom Laser nur wenige Punkte. Höchster gemessener Punkt als Kuppe
    q = im_vieleck(X, Y, guil); rand = zu_strecke(X, Y, guil); m = g.roh(X, Y); kuppe = float(m[q].max()); zg = np.where(q, kuppe + 3.0 - 6.0 * np.exp(-rand / 3.0), z); z = np.where(q, np.maximum(zg, 2), np.where((rand < 14) & ~q & (X < -40), np.minimum(z, -1.5), z)); print(f'Guilhim: höchster Messpunkt {kuppe:.1f} m, gebaut {z[q].max():.1f} m')
    f, bild, zk, strand = bodenkarte(g, alle, haus); srgb = lambda a: np.where(a <= 0.0031308, a * 12.92, 1.055 * np.clip(a, 1e-6, None) ** (1 / 2.4) - 0.055); Image.fromarray((np.clip(srgb(bild), 0, 1) * 255).astype(np.uint8)[::-1]).save(os.path.join(ZIEL, 'karte.png'))
    az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A); H = g.hoehe(E, N)
    np.savez_compressed(os.path.join(ZIEL, 'vorlage.npz'), kopf=z.astype(np.float32), kopf_lage=[K[k] for k in ('x0', 'y0', 'd')], fort=fort, guilhim=guil, haus=haus, ringe=RINGE, polar=H.astype(np.float32), polar_lage=[*MITTE, VON, SCHRITT], sonne=SONNE, karte_lage=[KARTE[k] for k in ('x0', 'y0', 'd')], karte_farbe=f.astype(np.float16), karte_z=zk.astype(np.float32), boden_fort=float(g.roh(np.array([15.]), np.array([2.]))[0]))
    print('Landspitze', z.shape, f'{z.min():.0f} bis {z.max():.0f} m, Boden am Fort {float(g.roh(np.array([15.]), np.array([2.]))[0]):.1f} m,', len(haus), 'Häuser')
