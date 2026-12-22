# Swells über dem Boden von Saint-Leu rechnen. Braucht daten/boden.npz (python colab/boden.py).
#   python colab/saintleu.py                alle Fälle aus FAELLE, mehrere gleichzeitig, nach daten/swell/
#   python colab/saintleu.py 1.8 14 215 0   einzelne Fälle: Höhe m, Periode s, Richtung (woher) in Grad, Wasserstand m
# Auf der Grafikkarte: colab/szurf_saintleu.ipynb (gebaut mit python colab/bauen_saintleu.py).
#
# Höhe, Periode und Richtung gelten draußen im tiefen Wasser. Wasserstand gegen den mittleren Stand.
import itertools, math, os, sys, time
from concurrent.futures import ProcessPoolExecutor, as_completed
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riff import rechnen, GPU

DATEN = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'daten')
ECKE = (1850.0, 3650.0)                       # Knick der Riffkante, Ost und Nord in Metern ab der Kachelecke
VOR, NACH, SEITE, TIEF = 3200, 800, 1500, 150.0
FENSTER = (900, 900)                          # aufgehoben wird: so weit vor den Knick, so weit zu beiden Seiten
FAELLE = list(itertools.product((1.0, 1.8, 2.8), (12, 16), (200, 215, 235), (-0.3, 0.1, 0.5)))
FAELLE.sort(key=lambda f: (f[3] != 0.1, f[2] != 215, f[0] != 1.8))      # die wichtigsten zuerst


def drehung(richtung):
    """Einheitsvektoren (Ost, Nord): Laufrichtung der Welle und quer dazu, nach links gesehen."""
    a = math.radians(richtung + 180); return (math.sin(a), math.cos(a)), (-math.cos(a), math.sin(a))


def gelaende(richtung, dx, datei='boden.npz'):
    d = np.load(os.path.join(DATEN, datei)); g = d['gross'] / (100 if d['gross'].dtype == np.int16 else 1); x0, y0, s = d['gross_lage']; f, q = drehung(richtung)
    a, b = np.meshgrid(np.arange(-VOR, NACH, dx), np.arange(-SEITE, SEITE, dx), indexing='ij'); E = ECKE[0] + a * f[0] + b * q[0]; N = ECKE[1] + a * f[1] + b * q[1]
    y = np.clip((N - y0) / s - 0.375, 0, g.shape[0] - 1.01); x = np.clip((E - x0) / s - 0.375, 0, g.shape[1] - 1.01); i, j = y.astype(int), x.astype(int); u, v = y - i, x - j
    z = (g[i, j] * (1 - v) + g[i, j + 1] * v) * (1 - u) + (g[i + 1, j] * (1 - v) + g[i + 1, j + 1] * v) * u
    return E, N, z


def fall(H0, T, richtung, stand, dx, datei='boden.npz', **mehr):
    _, _, z = gelaende(richtung, dx, datei); h = np.minimum(stand - z, TIEF); w = np.clip((np.arange(len(h)) * dx / 400), 0, 1)[:, None]; w = w * w * (3 - 2 * w)
    return rechnen(TIEF + (h - TIEF) * w, dx, T, H0, budget=1500, **mehr)         # draußen sanft auf eine gleichmäßige Tiefe


def ausschnitt(dx): return slice(round((VOR - FENSTER[0]) / dx), None), slice(round((SEITE - FENSTER[1]) / dx), round((SEITE + FENSTER[1]) / dx))
def name(f): return 'H%.1f_T%d_R%d_W%+.1f' % f


def sichern(pfad, f, r):
    q = ausschnitt(r['dx']); np.savez_compressed(pfad, H=np.round(r['H'][q] * 100).astype(np.uint16), zeit=np.round(r['zeit'][q] * 100).astype(np.int32), bruch=np.packbits(r['bruch'][q]), fall=f, dx=r['dx'], fertig=r['fertig'], perioden=r['perioden'], sekunden=r['sekunden'])


def laden(pfad):
    d = np.load(pfad); f = d['fall']; dx = float(d['dx']); q = ausschnitt(dx); H = d['H'] / 100; E, N, z = [a[q] for a in gelaende(f[2], dx)]
    return dict(H=H, zeit=d['zeit'] / 100, bruch=np.unpackbits(d['bruch'])[:H.size].reshape(H.shape).astype(bool), E=E, N=N, tiefe=f[3] - z, dx=dx, H0=f[0], T=f[1], richtung=f[2], stand=f[3], fertig=bool(d['fertig']))


def lauf(f, ziel, dx, datei='boden.npz'):
    p = os.path.join(ziel, name(f) + '.npz')
    if os.path.exists(p): return name(f) + ' schon da'
    r = fall(*f, dx, datei); sichern(p, f, r); return f"{name(f)}: {r['sekunden']:.0f} s, {r['perioden']} Perioden, {'fertig' if r['fertig'] else 'ABGEBROCHEN'}, höchste Welle {r['H'][ausschnitt(dx)].max():.1f} m"


if __name__ == '__main__' and '__file__' in globals():
    sys.stdout.reconfigure(encoding='utf8'); ziel = os.path.join(DATEN, 'swell'); os.makedirs(ziel, exist_ok=True); t = time.time(); v = [float(a) for a in sys.argv[1:]]
    faelle = [(v[i], int(v[i + 1]), int(v[i + 2]), v[i + 3]) for i in range(0, len(v), 4)] or FAELLE
    with ProcessPoolExecutor(1 if GPU else min(6, len(faelle))) as ex:
        for n, a in enumerate(as_completed([ex.submit(lauf, f, ziel, 5.0) for f in faelle]), 1): print(f'{n}/{len(faelle)} nach {(time.time() - t) / 60:.1f} min: {a.result()}', flush=True)
