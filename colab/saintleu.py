# Swells über dem Boden eines Spots rechnen, Vorgabe Saint-Leu. Braucht daten/boden.npz (python colab/boden.py).
# Für Pipeline SPOT=pipeline davor schreiben, dann gilt daten/pipeline/ (python colab/boden_pipeline.py). Zahlen je Spot in spots.py.
#   python colab/saintleu.py                alle Fälle aus FAELLE, mehrere gleichzeitig, nach daten/swell/
#   python colab/saintleu.py 1.8 14 215 0   einzelne Fälle: Höhe m, Periode s, Richtung (woher) in Grad, Wasserstand m
# Auf der Grafikkarte: colab/szurf_saintleu.ipynb (gebaut mit python colab/bauen_saintleu.py).
#
# Höhe, Periode und Richtung gelten draußen im tiefen Wasser. Wasserstand gegen den mittleren Stand.
#
# Hossegor rechnet in zwei Stufen (SPOT['innen']): Der Canyon vor Capbreton bündelt eine einzelne glatte Welle zu Streifen, die es in echtem Swell nicht gibt.
# Darum laufen draußen auf 8 m Gitter je Swell neun Wellen mit etwas anderer Richtung und Periode, einmal für alle Höhen und Wasserstände (daten/hossegor/aussen/).
# Ihre gemittelte Energie und Laufrichtung gehen gut einen Kilometer vor dem Strand als eine Welle in den feinen Lauf mit den Sandbänken.
import itertools, math, os, sys, time
from concurrent.futures import ProcessPoolExecutor, as_completed
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riff import rechnen, GPU
from spots import DATEN, SPOT

KERNE = int(os.environ.get('KERNE', 6))                      # so viele Fälle gleichzeitig
ECKE, FENSTER = SPOT['ecke'], SPOT['fenster']
VOR, NACH, SEITE, TIEF = [SPOT[k] for k in ('vor', 'nach', 'seite', 'tief')]; ZWEI = 'innen' in SPOT; WEIT = (VOR, NACH, SEITE)
if ZWEI: VOR, NACH, SEITE = SPOT['innen']                     # ab hier gilt der feine Lauf, WEIT ist das große Gebiet
FAELLE = list(itertools.product(*SPOT['faelle']))
FAELLE.sort(key=lambda f: (f[3] != SPOT['mitte'][2], f[2] != SPOT['mitte'][1], f[0] != SPOT['mitte'][0]))      # die wichtigsten zuerst


def drehung(richtung):
    """Einheitsvektoren (Ost, Nord): Laufrichtung der Welle und quer dazu, nach links gesehen."""
    a = math.radians(richtung + SPOT.get('nordung', 0) + 180); return (math.sin(a), math.cos(a)), (-math.cos(a), math.sin(a))


def gebiet_(): return VOR, NACH, SEITE


def gelaende(richtung, dx, datei='boden.npz', gebiet=None):
    VOR, NACH, SEITE = gebiet or gebiet_()
    d = np.load(os.path.join(DATEN, datei)); g = d['gross'] / (100 if d['gross'].dtype == np.int16 else 1); x0, y0, s = d['gross_lage']; f, q = drehung(richtung)
    a, b = np.meshgrid(np.arange(-VOR, NACH, dx), np.arange(-SEITE, SEITE, dx), indexing='ij'); E = ECKE[0] + a * f[0] + b * q[0]; N = ECKE[1] + a * f[1] + b * q[1]
    y = np.clip((N - y0) / s - 0.375, 0, g.shape[0] - 1.01); x = np.clip((E - x0) / s - 0.375, 0, g.shape[1] - 1.01); i, j = y.astype(int), x.astype(int); u, v = y - i, x - j
    z = (g[i, j] * (1 - v) + g[i, j + 1] * v) * (1 - u) + (g[i + 1, j] * (1 - v) + g[i + 1, j + 1] * v) * u
    return E, N, z


AUSSEN_H, AUSSEN_DX = 1.6, 8.0                                # Höhe und Gitter der Läufe draußen. Dort bricht noch nichts, die Höhe geht nur als Verhältnis weiter


def draussen(T, richtung):
    """Eine glatte Welle über das große Gebiet, einmal gerechnet und aufgehoben: Höhe als Vielfaches der Höhe draußen und Ankunftszeit."""
    p = os.path.join(DATEN, 'aussen', 'T%.2f_R%d.npz' % (T, richtung)); neu = not os.path.exists(p)
    if neu:
        _, _, z = gelaende(richtung, AUSSEN_DX, gebiet=WEIT); h = np.minimum(-z, TIEF); w = np.clip((np.arange(len(h)) * AUSSEN_DX / 400), 0, 1)[:, None]; w = w * w * (3 - 2 * w); r = rechnen(TIEF + (h - TIEF) * w, AUSSEN_DX, T, AUSSEN_H, budget=1500)
        ab = round((WEIT[0] - 3200) / AUSSEN_DX); os.makedirs(os.path.dirname(p), exist_ok=True); teil = f'{p}.{os.getpid()}.npz'; np.savez_compressed(teil, H=(r['H'][ab:] / AUSSEN_H).astype(np.float16), zeit=r['zeit'][ab:].astype(np.float32), ab=ab, fertig=r['fertig'], sekunden=r['sekunden']); os.replace(teil, p)
    return np.load(p)


def weit(T, richtung): d = draussen(T, richtung); return f"{T:.2f} s aus {richtung} Grad: {float(d['sekunden']):.0f} s, {'fertig' if d['fertig'] else 'ABGEBROCHEN'}"


def mischung(T, richtung):
    """Richtungen und Perioden mit ihren Gewichten: Gauß mit drei Stützstellen je Achse."""
    dr, dt = SPOT['streuung']; return [(T * (1 + dt * i), richtung + dr * j, (1, 4, 1)[i + 1] * (1, 4, 1)[j + 1] / 36) for i in (-1, 0, 1) for j in (-1, 0, 1)]


def rand(T, richtung, dx):
    """Höhe (Vielfaches) und Ankunftszeit entlang des äußeren Rands des feinen Laufs, gemittelt über die Mischung."""
    E, N, z = gelaende(richtung, dx); E, N, h = E[0], N[0], np.maximum(-z[0], 1.0); energie = 0; fluss = np.zeros((2, len(E)))
    for t, r, g in mischung(T, richtung):
        d = draussen(t, r); H, zt = d['H'].astype(float), d['zeit'].astype(float); f, q = drehung(r); a = ((E - ECKE[0]) * f[0] + (N - ECKE[1]) * f[1] + WEIT[0]) / AUSSEN_DX - int(d['ab']); b = ((E - ECKE[0]) * q[0] + (N - ECKE[1]) * q[1] + WEIT[2]) / AUSSEN_DX
        i, j = np.clip(a, 1, H.shape[0] - 2.01), np.clip(b, 1, H.shape[1] - 2.01); m, n = i.astype(int), j.astype(int); u, v = i - m, j - n; hol = lambda A: (A[m, n] * (1 - v) + A[m, n + 1] * v) * (1 - u) + (A[m + 1, n] * (1 - v) + A[m + 1, n + 1] * v) * u
        w = np.exp(2j * math.pi / t * zt); gx, gy = np.gradient(w); kx, ky = hol((np.conj(w) * gx).imag), hol((np.conj(w) * gy).imag); k = np.hypot(kx, ky) + 1e-9; e = g * hol(H ** 2); energie = energie + e; fluss += e * np.array([kx * f[0] + ky * q[0], kx * f[1] + ky * q[1]]) / k
    n = max(1, round(60 / dx)); g = np.exp(-0.5 * (np.arange(-3 * n, 3 * n + 1) / n) ** 2); weich = lambda a: np.convolve(np.pad(a, 3 * n, mode='edge'), g / g.sum(), 'valid'); energie, fluss = weich(energie), np.array([weich(a) for a in fluss])
    f, q = drehung(richtung); s = (fluss[0] * q[0] + fluss[1] * q[1]) / np.hypot(*fluss); from riff import dispersion; c = dispersion(h, T)[1]; return np.sqrt(energie), np.r_[0, np.cumsum(0.5 * (s[1:] / c[1:] + s[:-1] / c[:-1]))] * dx


def fall(H0, T, richtung, stand, dx, datei='boden.npz', **mehr):
    _, _, z = gelaende(richtung, dx, datei); h = np.minimum(stand - z, TIEF)
    if ZWEI:
        hoch, zeit = rand(T, richtung, dx); n = round(150 / dx); w = np.clip(np.arange(len(h)) / n, 0, 1)[:, None]; glatt = np.array([np.convolve(np.pad(h[0], n, mode='edge'), np.ones(2 * n + 1) / (2 * n + 1), 'valid')]); h = glatt * (1 - w) + h * w      # am Rand keine kleinen Bodenwellen
        return rechnen(h, dx, T, H0, budget=1500, welle=(hoch * H0, zeit), **mehr)
    w = np.clip((np.arange(len(h)) * dx / 400), 0, 1)[:, None]; w = w * w * (3 - 2 * w)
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
    if ZWEI:                                                  # erst alles draußen, jede glatte Welle einmal
        l = sorted({(a, b) for f in faelle for a, b, _ in mischung(f[1], f[2])}); l = [a for a in l if not os.path.exists(os.path.join(DATEN, 'aussen', 'T%.2f_R%d.npz' % a))]
        with ProcessPoolExecutor(1 if GPU else min(KERNE, max(1, len(l)))) as ex:
            for n, a in enumerate(as_completed([ex.submit(weit, *a) for a in l]), 1): print(f'draußen {n}/{len(l)} nach {(time.time() - t) / 60:.1f} min: {a.result()}', flush=True)
    with ProcessPoolExecutor(1 if GPU else min(KERNE, len(faelle))) as ex:
        for n, a in enumerate(as_completed([ex.submit(lauf, f, ziel, SPOT['fein']) for f in faelle]), 1): print(f'{n}/{len(faelle)} nach {(time.time() - t) / 60:.1f} min: {a.result()}', flush=True)
