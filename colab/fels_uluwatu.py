# Klippe von Uluwatu als Felsnetz: SPOT=uluwatu python colab/fels_uluwatu.py  ->  daten/uluwatu/zwischen/fels.npz, dazu public/uluwatu-fels.bin (das grobe Netz). Danach landschaft_uluwatu.py (Pflanzen und Häuser darauf), dann kueste/uluwatu.py -- fels (Licht)
#
# Ein Höhennetz von oben kann keine senkrechte Wand zeigen, sie verschmiert zu Zacken. Darum ist der Fels ein Band: s läuft an der Küste entlang, t quer dazu vom Wasser über Kehle,
# Blöcke, bewachsenen Hang und Wand bis auf die Hochfläche. So gehen auch Überhänge und die Höhle. Dasselbe Band gibt es zweimal, fein für das Licht und grob fürs Spiel, mit denselben Bildkoordinaten.
#
# Gemessen: Verlauf der Küste (OpenStreetMap), Höhe der Oberkante und ungefähr, wie weit die Wand hinter dem Ufer steht (Copernicus GLO-30, 30 m).
# Kartiert: Lage der Bucht von Suluban. Nach Fotos und Video, also geschätzt: der Querschnitt, Schichten, Risse, Überhänge, lose Blöcke, Größe der Höhle (Menschen als Maßstab), alle Farben.
import os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy import ndimage as nd
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)

BILD = (4096, 2560)                                            # Breite und Höhe des Felsbilds
# von, bis (m an der Küste ab der Bucht von Suluban, positiv nach Nordosten), Ausschnitt im Bild (x0, y0, x1, y1 in Punkten, y von unten), Netz im Spiel und Netz fürs Licht: Schritt an der Küste in m, Reihen quer
STUECKE = [(-800, -267, (0, 0, 4096, 640), (2.2, 54), (0.36, 270)), (-267, 267, (0, 640, 4096, 1280), (2.2, 54), (0.36, 270)), (267, 800, (0, 1280, 4096, 1920), (2.2, 54), (0.36, 270)),
           (-2200, -800, (0, 1920, 4096, 2240), (5.0, 38), (0.75, 150)), (800, 1600, (0, 2240, 2048, 2560), (5.0, 38), (0.75, 150))]
BROCKEN_FELD = (2048, 2240, 4096, 2560); BROCKEN = (8, 4)      # lose Blöcke: Ausschnitt und Raster darin
SULUBAN = (1764.0, 1446.0)
RAND = 5                                                       # Rand jedes Ausschnitts in Punkten
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


# ---- Rauschen, wie in kueste/nazare.py ----
def rausch(p, groesse, seed):
    r = np.random.default_rng(seed).uniform(-1, 1, (64, 64, 64)).astype(np.float32); q = p / np.asarray(groesse, float) + 1000.37; i = np.floor(q).astype(np.int32); f = (q - i).astype(np.float32); f = f * f * (3 - 2 * f); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): o = o + r[(i[..., 0] + a) & 63, (i[..., 1] + b) & 63, (i[..., 2] + c) & 63] * (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
    return o
def wolke(p, groesse, seed, stufen=4): return sum(rausch(p + 13.7 * k, np.asarray(groesse, float) / 2 ** k, seed + k) * 0.55 ** k for k in range(stufen)) / 1.5
def kamm(p, groesse, seed, stufen=3): return sum((1 - 2 * np.abs(rausch(p + 7.1 * k, np.asarray(groesse, float) / 2 ** k, seed + k))) * 0.5 ** k for k in range(stufen)) / 1.75
def bloecke(p, groesse, seed):
    """Kantige Zellen mit je einem festen Wert -1 bis 1: So bricht Kalk."""
    r = np.random.default_rng(seed).uniform(0, 1, (32, 32, 32, 4)).astype(np.float32); q = p / np.asarray(groesse, float) + 500.21; i = np.floor(q).astype(np.int32); f = (q - i).astype(np.float32); best, wert = np.full(p.shape[:-1], 9.0, np.float32), np.zeros(p.shape[:-1], np.float32)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1): w = r[(i[..., 0] + a) & 31, (i[..., 1] + b) & 31, (i[..., 2] + c) & 31]; d = (a + w[..., 0] - f[..., 0]) ** 2 + (b + w[..., 1] - f[..., 1]) ** 2 + (c + w[..., 2] - f[..., 2]) ** 2; m = d < best; best = np.where(m, d, best); wert = np.where(m, w[..., 3], wert)
    return 2 * wert - 1

# Bänke: verschieden dick, jede steht verschieden weit vor und hat ihren eigenen Ton. Auf den Fotos liegen sie fast waagrecht
_r = np.random.default_rng(23); _d = _r.choice([0.6, 1.0, 1.7, 2.9, 4.8], 160, p=[.20, .26, .26, .18, .10]) * _r.uniform(0.8, 1.25, 160); GRENZE = np.cumsum(_d) - 40; VOR = _r.uniform(-1, 1, 160) * np.minimum(1, 0.45 + _d / 4); TON = _r.uniform(0, 1, (160, 3))
def schicht(b, feld):
    i = np.clip(np.searchsorted(GRENZE, b), 1, 158); u = b - GRENZE[i - 1]; o = GRENZE[i] - b; w0, w1 = 0.5 * sm(0.35, 0, u), 0.5 * sm(0.35, 0, o); e = (lambda a: a[..., None]) if feld.ndim == 2 else (lambda a: a); return feld[i] * e(1 - w0 - w1) + feld[i - 1] * e(w0) + feld[i + 1] * e(w1)
def fuge(b): i = np.clip(np.searchsorted(GRENZE, b), 1, 158); return np.exp(-np.minimum(b - GRENZE[i - 1], GRENZE[i] - b) / 0.16)
def bett(p): return p[..., 2] + 1.6 * wolke(p, (120, 120, 300), 40, 2) + 0.35 * wolke(p, (17, 17, 60), 44, 2)


class Kante:
    """Die Küste mit allem, was sich an ihr entlang ändert. G: Gelaende aus landschaft_uluwatu.py."""
    def __init__(k, G):
        zug = G.zug; s = np.r_[0, np.cumsum(np.hypot(*np.diff(zug, axis=0).T))]; k.f = np.arange(0, s[-1], 2.0); k.roh = np.stack([np.interp(k.f, s, zug[:, i]) for i in (0, 1)], 1); k.weit = {}
        n = len(G.q); e = np.array([k.f[np.argmin(np.hypot(*(k.roh - q).T))] for q in G.q]); o = np.argsort(e); an = lambda a, gl: nd.gaussian_filter1d(np.interp(k.f, e[o], a[o]), gl)
        top = nd.grey_closing(nd.median_filter(G.oben, 5), 17); k.top = np.maximum(an(top, 14), 14); k.wand = np.clip(an(nd.median_filter(G.wand, 5), 12) * 0.85, 8, 60)                     # an Landspitzen misst das Radar daneben, darum geschlossen
        k.strand = np.clip(1.5 * an(G.in2(G.strand2, *G.q.T), 5), 0, 1); r = np.random.default_rng(5); l = lambda gl: (lambda a: a / a.std())(nd.gaussian_filter1d(r.normal(size=len(k.f)), gl)); k.hang = np.clip(0.52 + 0.13 * l(30) + 0.05 * l(8), 0.20, 0.72); k.kehle = np.clip(1.7 + 1.2 * l(9) + 0.6 * l(3), 0.2, 4.2); k.front = np.clip(1 + 0.5 * l(6), 0.2, 2.2)
        i = np.argmin(np.hypot(*(k.roh - SULUBAN).T)); k.suluban = k.f[i]; k.f = k.f - k.suluban; b = k.f; k.hoehle = np.sqrt(np.clip(1 - (b / 15) ** 2, 0, 1)); nah = np.exp(-(b / 60) ** 2); k.hang = k.hang * (1 - nah) + 0.55 * nah; k.wand = k.wand * (1 - nah) + 26 * nah

    def linie(k, s, d):
        """Punkt d Meter landein (negativ: im Wasser) an der Stelle s, dazu die Richtung aufs Meer. Je weiter landein, desto stärker geglättet, sonst faltet sich das Band an Landspitzen."""
        G = (3, 8, 20, 45); wo = np.clip(np.interp(np.abs(d), (0, 8, 25, 70), (0, 1, 2, 3)), 0, 2.999); u = (s - k.f[0]) / 2.0; o = np.zeros((*np.broadcast(s, d).shape, 4), np.float32)
        for j, gl in enumerate(G):
            if gl not in k.weit: q = nd.gaussian_filter1d(k.roh, gl, axis=0); t = np.gradient(q, axis=0); t /= np.hypot(*t.T)[:, None] + 1e-9; k.weit[gl] = np.c_[q, -t[:, 1], t[:, 0]]
            w = np.clip(1 - np.abs(wo - j), 0, 1); i = np.clip(u.astype(int), 0, len(k.f) - 2); v = (u - i)[..., None]; o = o + (k.weit[gl][i] * (1 - v) + k.weit[gl][i + 1] * v) * w[..., None]
        n = o[..., 2:] / (np.hypot(o[..., 2], o[..., 3])[..., None] + 1e-9); return o[..., :2] - n * d[..., None], n


# Querschnitt: Stützstellen in t, dazu Abstand landein und Höhe. Die Wand bekommt am meisten Platz im Bild, der Hang ist ohnehin bewachsen
T = np.array([0, .05, .10, .15, .19, .24, .30, .35, .45, .55, .88, .92, 1.0])
def quer(k, s):
    a = lambda x: np.interp(s, k.f, x); top, w, st, kh, fr, h = map(a, (k.top, k.wand, k.strand, k.kehle, k.front, k.hoehle)); hz = np.maximum(a(k.hang) * top, 6 + 0.50 * w); hz = np.minimum(hz, np.minimum(0.72 * top, top - 6)); w = np.maximum(w, 8 + 0.35 * hz); fuss = 1.6 * st; tief = kh * (1 - 0.6 * st) + 11 * h; dach = 2.6 + 2.6 * h; vor = 6 * st * (1 - h)
    d = [-9 + 0 * s, -2.5 + vor, 0.5 + vor + 0.3 * tief, 1.0 + vor + tief, 0.6 + vor + 0.85 * tief, -0.6 + vor, 0.2 + vor, 4.5 + vor, 0.5 * w + 3 + 0.4 * vor, w - 1.5, w + 2.2, w + 4.5, w + 24]
    z = [-3.0 + 0 * s, -1.2 + fuss, 0.1 + fuss, 1.0 + fuss, dach + fuss, dach + 1.2 + fuss, 5.2 * fr + 1.6 + fuss + 1.5 * h, 6.4 * fr + 1.8 + fuss + 1.5 * h, 0, hz, top - 1.2, top + 0.2, top - 3.0]; z[8] = z[7] + 0.42 * np.maximum(hz - z[7], 0); z[9] = np.maximum(hz, z[8] + 0.5); return np.stack(d), np.stack(z), top


def band(k, von, bis, schritt, reihen, fein):
    """Ein Stück des Bands: Punkte (Stellen, Reihen, 3) in m ab der Ecke des Spots, dazu Bildkoordinaten 0 bis 1 im Ausschnitt."""
    n = max(2, int(round((bis - von) / schritt)) + 1); s = np.linspace(von, bis, n); t = np.linspace(0, 1, reihen); D, Z, top = quer(k, s); i = np.clip(np.searchsorted(T, t, 'right') - 1, 0, len(T) - 2); u = (t - T[i]) / (T[i + 1] - T[i])
    d = (D[i] * (1 - u)[:, None] + D[i + 1] * u[:, None]).T; z = (Z[i] * (1 - u)[:, None] + Z[i + 1] * u[:, None]).T; S = np.repeat(s[:, None], reihen, 1); xy, nn = k.linie(S, d); p = np.dstack([xy, z]).astype(np.float64); tt = np.repeat(t[None], n, 0)
    wand = sm(.53, .58, tt) * sm(.925, .885, tt); fuss = sm(.085, .13, tt) * sm(.37, .31, tt); hang = sm(.32, .38, tt) * sm(.58, .53, tt); oben = sm(.89, .94, tt); innen = np.repeat(np.interp(s, k.f, k.hoehle)[:, None], reihen, 1) * sm(.09, .13, tt) * sm(.25, .20, tt)
    krumm = p + 1.4 * np.stack([wolke(p, (8, 8, 8), 300 + j, 2) for j in range(3)], -1); b = bett(p); schief = np.dstack([krumm[..., :2], bett(krumm)])
    pfeiler = kamm(p, (30, 30, 120), 60, 3); bruch = wolke(p, (10, 10, 7), 70, 4); gross, mittel, klein = bloecke(schief, (14, 14, 9), 80), bloecke(schief, (6, 6, 3.2), 81), bloecke(schief, (2.7, 2.7, 1.5), 82); lochig = kamm(p, (2.4, 2.4, 1.9), 90, 3)
    rippe = wolke(p, (85, 85, 400), 62, 2); vor = 5.5 * rippe * sm(.30, .50, tt) * sm(1.0, .93, tt) * (1 - innen) + wand * (1.25 * schicht(b, VOR) + 2.4 * (pfeiler - 0.2) + 0.9 * bruch + 1.1 * gross + 0.75 * mittel + 0.35 * klein) + fuss * (1 - 0.7 * innen) * (1.7 * wolke(p, (7, 7, 6), 95, 3) + 1.0 * mittel + 0.55 * lochig + 0.7 * gross)
    kuppe = wand * sm(.80, .87, tt) * 1.3 * np.clip(wolke(p, (22, 22, 60), 97, 2) + 0.2, 0, 1); vor = vor + kuppe                         # Überhang unter der Kante
    p[..., :2] += nn * vor[..., None]; p[..., 2] += hang * (1.1 * wolke(p, (12, 12, 12), 100, 3) + 0.7 * mittel * sm(-.1, .5, wolke(p, (25, 25, 25), 104, 2))) + fuss * 0.8 * wolke(p, (6, 6, 6), 106, 3) + oben * 0.5 * wolke(p, (14, 14, 14), 108, 2) * sm(1.0, .96, tt) + sm(.60, .90, tt) * sm(1.0, .95, tt) * (2.2 * wolke(p[..., :2] @ np.eye(2, 3), (38, 38, 1), 110, 3) - 1.2 * sm(.35, .8, kamm(p[..., :2] @ np.eye(2, 3), (26, 26, 1), 112, 2)))      # die Kante ist nie gerade
    if not fein: return p, S, tt
    return p, S, tt, dict(b=bett(p), wand=wand, fuss=fuss, hang=hang, oben=oben, innen=innen, top=np.repeat(top[:, None], reihen, 1), krumm=krumm, strand=np.repeat(np.interp(s, k.f, k.strand)[:, None], reihen, 1))


def normalen(p):
    a, b = np.gradient(p, axis=0), np.gradient(p, axis=1); n = np.cross(b, a); return n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)       # zeigt aus dem Fels heraus: b quer landein, a an der Küste nach Norden


def farben(p, A):
    """Grundfarbe ohne Licht, linear. gruen: wie bewachsen, danach stehen auch die Pflanzen."""
    n = normalen(p); auf = n[..., 2]; b, wand, fuss, hang, oben = (A[x] for x in ('b', 'wand', 'fuss', 'hang', 'oben')); F = lambda *c: np.array(c, np.float32); mix = lambda c, w, f: c * (1 - np.clip(w, 0, 1)[..., None]) + np.asarray(f, np.float32) * np.clip(w, 0, 1)[..., None]
    ton = schicht(b, TON); q = np.dstack([A['krumm'][..., :2], b]); stein = 0.6 * bloecke(q, (6, 6, 3.2), 83) + 0.4 * bloecke(q, (2.3, 2.3, 1.3), 84); hell = F(.455, .445, .405) * (1 - ton[..., :1]) + F(.350, .335, .300) * ton[..., :1]; ocker = F(.395, .320, .230) * (1 - ton[..., 1:2]) + F(.310, .240, .165) * ton[..., 1:2]
    c = mix(hell, sm(.15, .80, wolke(p, (34, 34, 12), 120, 3) + 0.5 * (ton[..., 2] - 0.45)), ocker); c = c * (1 + 0.17 * stein)[..., None]
    fein = 0.5 + 0.5 * np.sin(b * 11.5 + 1.5 * wolke(p, (9, 9, 4), 122, 2)); c = c * (1 - wand * (0.48 * fuge(b) * sm(-.5, .2, wolke(p, (20, 20, 4), 124, 2)) + 0.13 * fein))[..., None]      # Schichtfugen und feine Bänder, wie sie auf allen Fotos zu sehen sind
    streif = sm(.10, .60, wolke(p, (3.6, 3.6, 55), 130, 3)); c = mix(c, 0.72 * streif * wand, F(.165, .152, .135)); c = mix(c, 0.55 * sm(.05, .55, wolke(p, (15, 15, 15), 140, 3)), F(.27, .255, .230)); c = mix(c, 0.5 * wand * sm(.3, .75, wolke(p, (6, 6, 30), 143, 2)), F(.57, .54, .47))      # Wasserstreifen, graue und frische Stellen
    dunkel = np.clip(fuss * 1.0 + 0.55 * sm(16, 7, p[..., 2]) * (1 - hang), 0, 1) * (1 - 0.75 * A['innen']); c = mix(c, 0.90 * dunkel, F(.098, .100, .099) * (1 + 0.35 * wolke(p, (3, 3, 3), 150, 3))[..., None]); c = mix(c, A['innen'] * 0.7, F(.36, .255, .155))
    c = mix(c, 0.85 * hang, F(.150, .125, .085) * (1 + 0.4 * wolke(p, (5, 5, 5), 152, 3))[..., None]); nass = sm(2.4, 0.5, p[..., 2] - 1.5 * A['strand'] + 0.9 * wolke(p, (5, 5, 5), 155, 3)); c = mix(c, 0.88 * nass * (1 - A['strand']), F(.048, .043, .034)); c = mix(c, 0.55 * sm(1.1, 0.3, p[..., 2]) * sm(.4, .8, auf) * (1 - A['strand']), F(.085, .105, .03))
    c = mix(c, A['strand'] * sm(.55, .8, auf) * sm(4.2, 2.8, p[..., 2]) * (fuss + A['innen'] > .02), F(.60, .52, .39))      # Sand in der Bucht und in der Höhle
    # Bewuchs: dicht am Hang, auf Absätzen der Wand, als Vorhang von der Oberkante herab
    dicht = wolke(p, (26, 26, 20), 160, 3); vorhang = wand * sm(.0, 1., (p[..., 2] - A['top'] + 10 + 8 * wolke(p, (9, 9, 60), 165, 3)) / 7) * sm(-.35, .20, wolke(p, (14, 14, 40), 168, 2)); absatz = wand * sm(.28, .65, auf) * sm(-.35, .10, wolke(p, (11, 11, 11), 170, 3))
    gruen = np.clip(np.maximum.reduce([hang * sm(-.75, -.30, dicht) * sm(4.5, 7, p[..., 2]), vorhang, absatz, 0.9 * fuss * sm(.45, .8, auf) * sm(6.0, 7.6, p[..., 2]) * sm(-.3, .2, dicht), 0.85 * oben * sm(-.6, .1, dicht)]), 0, 1)
    laub = F(.055, .082, .024) * (1 + 0.55 * wolke(p, (3.5, 3.5, 3.5), 180, 3))[..., None]; laub = mix(laub, sm(.1, .6, wolke(p, (18, 18, 18), 185, 2)), F(.115, .105, .045)); c = mix(c, gruen, laub); c = mix(c, oben * (1 - gruen), F(.19, .165, .085)); return np.clip(c, 0.01, 1), gruen


def brocken(k, G):
    """Lose Felsen am Fuß und auf der Riffplatte, unten ausgewaschen wie Pilze. Die zwei großen stehen vor der Bucht von Suluban (Kanten kartiert), die anderen sind verteilt, wo die Fotos welche zeigen."""
    r = np.random.default_rng(31); L = [(1746, 1421, 11.5, 13.0), (1741, 1456, 10.5, 11.5)]; frei = (k.f > -1800) & (k.f < 1050) & (np.abs(k.f) > 45)
    while len(L) < BROCKEN[0] * BROCKEN[1]:
        s = r.choice(k.f[frei & (k.strand < 0.4)]); d = -r.uniform(0.5, 13); (q, _) = k.linie(np.array([s]), np.array([d])); a = r.choice([2.2, 3.2, 4.6, 6.2], p=[.34, .34, .22, .10]) * r.uniform(0.85, 1.2)
        if all(np.hypot(q[0, 0] - x, q[0, 1] - y) > 1.3 * (a + b) for x, y, b, _ in L): L.append((*q[0], a, a * r.uniform(0.75, 1.25)))
    return L


def kugel(x, y, a, h, nr, nu, nv):
    """Ein loser Fels: Halbkugel mit Kehle unten, nu Punkte ringsum, nv nach oben."""
    u = np.linspace(2 * np.pi, 0, nu); v = np.linspace(0, 1, nv);      # rechtsherum, sonst zeigen die Flächen nach innen und das Licht wird schwarz
    U, V = np.meshgrid(u, v, indexing='ij'); w = np.interp(V, [0, .16, .30, .42, .60, .80, .93, 1], [.78, .66, .74, 1.0, 1.0, .80, .45, 0.0]); z = np.interp(V, [0, .16, .30, .42, .60, .80, .93, 1], [-1.4, .5, 1.7, .30 * h + .8, .58 * h + .6, .86 * h, .98 * h, h]); e = np.array([1.15, 0.87]) if nr % 2 else np.array([0.9, 1.12]); p = np.dstack([x + a * e[0] * w * np.cos(U), y + a * e[1] * w * np.sin(U), z])
    m = p + 0 * p; aus = np.dstack([np.cos(U), np.sin(U), 0.35 * np.sin(np.pi * V / 2)]); g = min(a, 6) / 6; q = m * [1, 1, 1] + 37.0 * nr; f = np.minimum(1, 6 * (1 - V)); p += aus * (g * (3.4 * wolke(q, (8, 8, 7), 400, 3) + 1.5 * bloecke(q, (4.5, 4.5, 3.2), 401) + 1.3 * kamm(q, (2.6, 2.6, 2.0), 402, 3)) * f)[..., None]; p[:, -1] = p[:, -1].mean(0); p[-1] = p[0]; return p


def zur_sonne(n):
    """1: Fläche zeigt genau zur Sonne, unter 0: abgewandt."""
    from landschaft_uluwatu import SONNE
    h, a = np.radians(SONNE); return n @ np.array([np.sin(a) * np.cos(h), np.cos(a) * np.cos(h), np.sin(h)])


def stueck(a):
    k, von, bis, (ds, nt), (df, nf) = a; grob = band(k, von, bis, ds, nt, False)[0]; p, S, tt, A = band(k, von, bis, df, nf, True); c, gr = farben(p, A); g = 3 if ds < 3 else 2; N = normalen(p)[::g, ::g]; auf = N[..., 2]; hin = zur_sonne(N)
    return grob, p, c, np.c_[p[::g, ::g].reshape(-1, 3), auf.ravel(), gr[::g, ::g].ravel(), A['hang'][::g, ::g].ravel(), A['oben'][::g, ::g].ravel(), A['wand'][::g, ::g].ravel(), tt[::g, ::g].ravel(), S[::g, ::g].ravel(), hin.ravel()]


def alles(G):
    """Teile fürs Licht (fein, mit Farbe) und fürs Spiel. Jedes Teil ist ein Gitter, uv je Punkt im ganzen Bild."""
    k = Kante(G); fein, spiel, kandidaten = [], [], []; B, H = BILD
    ecken = lambda f: ((f[0] + RAND) / B, (f[1] + RAND) / H, (f[2] - RAND) / B, (f[3] - RAND) / H); uvs = lambda n, m, f: np.dstack(np.meshgrid(np.linspace(f[0], f[2], n), np.linspace(f[1], f[3], m), indexing='ij'))
    k.linie(np.zeros(1), np.zeros(1))      # füllt die geglätteten Linien, bevor die Stücke auf vier Prozesse gehen
    with ProcessPoolExecutor(4) as pool: fertig = list(pool.map(stueck, [(k, von, bis, a, b) for von, bis, _, a, b in STUECKE]))
    for (von, bis, feld, _, _), (grob, p, c, kand) in zip(STUECKE, fertig):
        spiel.append((grob, uvs(*grob.shape[:2], ecken(feld)))); fein.append((p, uvs(*p.shape[:2], ecken(feld)), c)); kandidaten.append(kand); print(f'{von} bis {bis} m: {p.shape[0]} x {p.shape[1]} Punkte, Spiel {grob.shape[:2]}', flush=True)
    x0, y0, x1, y1 = BROCKEN_FELD; bx, by = (x1 - x0) / BROCKEN[0], (y1 - y0) / BROCKEN[1]; L = brocken(k, G)
    for i, (x, y, a, h) in enumerate(L):
        f = (x0 + i % BROCKEN[0] * bx, y0 + i // BROCKEN[0] * by, x0 + (i % BROCKEN[0] + 1) * bx, y0 + (i // BROCKEN[0] + 1) * by); gr_ = a > 7; p = kugel(x, y, a, h, i, *((28, 15) if gr_ else (15, 9))); spiel.append((p, uvs(*p.shape[:2], ecken(f)))); p = kugel(x, y, a, h, i, 150, 70); n = normalen(p)
        eins = np.ones(p.shape[:2]); A = dict(b=bett(p), wand=0 * eins, fuss=eins, hang=0 * eins, oben=0 * eins, innen=0 * eins, top=99 * eins, krumm=p, strand=0 * eins); c, gr = farben(p, A); kr = (sm(.45, .8, n[..., 2]) * sm(0.62 * h, 0.8 * h, p[..., 2]) * (a > 4))[..., None]; c = c * (1 - 0.8 * kr) + np.array([.06, .085, .026]) * 0.8 * kr; fein.append((p, uvs(*p.shape[:2], ecken(f)), c))
        if a > 4: kandidaten.append(np.c_[p[::6, ::5].reshape(-1, 3), n[::6, ::5, 2].ravel(), kr[::6, ::5].ravel(), np.zeros((p[::6, ::5].shape[0] * p[::6, ::5].shape[1], 1)), np.zeros((p[::6, ::5].shape[0] * p[::6, ::5].shape[1], 3)), np.full((p[::6, ::5].shape[0] * p[::6, ::5].shape[1], 1), -1.0), zur_sonne(n[::6, ::5]).ravel()])
    return k, fein, spiel, np.concatenate(kandidaten), L


def von_oben(teile, ecke, nx, ny, stufe=3):
    """Höchster Punkt des Felses je Quadratmeter, -99 wo keiner ist. Darauf stehen Pflanzen und Häuser, und das Gelände darunter weicht aus."""
    o = np.full(ny * nx, -99, np.float32)
    for p, *_ in teile:
        for a in range(stufe):
            for b in range(stufe):
                u, v = a / stufe, b / stufe; q = (p[:-1, :-1] * (1 - u) + p[1:, :-1] * u) * (1 - v) + (p[:-1, 1:] * (1 - u) + p[1:, 1:] * u) * v; i, j = (q[..., 1] - ecke[1]).astype(int).ravel(), (q[..., 0] - ecke[0]).astype(int).ravel(); m = (i >= 0) & (i < ny) & (j >= 0) & (j < nx); np.maximum.at(o, i[m] * nx + j[m], q[..., 2].ravel()[m].astype(np.float32))
    return o.reshape(ny, nx)


if __name__ == '__main__':
    import landschaft_uluwatu as U
    from spots import DATEN, NAME
    assert NAME == 'uluwatu', 'bitte mit SPOT=uluwatu aufrufen'; sys.stdout.reconfigure(encoding='utf8'); G = U.Gelaende(np.random.default_rng(17), fels=False); k, fein, spiel, kand, L = alles(G); d = {}
    for i, (p, uv, c) in enumerate(fein): d[f'p{i}'], d[f'u{i}'], d[f'c{i}'] = p.astype(np.float32), uv.astype(np.float32), c.astype(np.float16)
    # Fürs Spiel: Kopf als JSON, dann je Teil die Punkte als ganze Zahlen. Bildkoordinaten und Dreiecke folgen aus dem Gitter
    xyz = np.concatenate([p.reshape(-1, 3) for p, _ in spiel]); mitte = [round(float(v)) for v in (xyz.min(0) + xyz.max(0)) / 2]; mass = 0.04; assert np.abs((xyz - mitte) / mass).max() < 32700
    import json, struct
    from spots import WURZEL
    kopf = json.dumps(dict(ab=[mitte[0] - U.MITTE[0], mitte[1] - U.MITTE[1], mitte[2]], mass=mass, teile=[[*p.shape[:2], *[round(float(v), 6) for v in (*uv[0, 0], *uv[-1, -1])]] for p, uv in spiel])).encode(); kopf += b' ' * (-(len(kopf) + 4) % 4); ziel = os.path.join(WURZEL, 'public', 'uluwatu-fels.bin')
    open(ziel, 'wb').write(struct.pack('<I', len(kopf)) + kopf + np.round((xyz - mitte) / mass).astype(np.int16).tobytes()); print(round(os.path.getsize(ziel) / 1e3), 'kB')
    E = (900, -400); np.savez(os.path.join(DATEN, 'zwischen', 'fels.npz'), n=len(fein), bild=BILD, sonne=U.SONNE, kandidaten=kand.astype(np.float32), brocken=np.array(L), suluban=k.suluban, ecke=E, oben=von_oben(fein, E, 2600, 2700), **d)
    print(len(fein), 'Teile,', sum(p.shape[0] * p.shape[1] for p, *_ in fein), 'Punkte fürs Licht,', sum(2 * (p.shape[0] - 1) * (p.shape[1] - 1) for p, _ in spiel), 'Dreiecke im Spiel, Suluban bei', k.suluban, 'm, Oberkante', k.top[(k.f > -2200) & (k.f < 1600)].min().round(), 'bis', k.top[(k.f > -2200) & (k.f < 1600)].max().round(), 'm')
