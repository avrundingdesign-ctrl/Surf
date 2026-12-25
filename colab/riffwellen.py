# Wellenformen für Saint-Leu: echte Querschnitte des Riffs, darauf die Wassersimulation aus wasser.py.
#   python colab/riffwellen.py [Feinheit]      alle Stellen und Größen, mehrere gleichzeitig, nach daten/formen/
# Danach: node colab/einlesen.mjs --riff       baut daraus public/saint-leu-formen.bin
#
# Aus der Messung: der Querschnitt in Laufrichtung der Welle. Aus dem Swell-Rechner: Höhe und Wasserstand.
# Vereinfacht: im Becken läuft eine Einzelwelle genau auf den Hang zu, ohne die Schräge zum Riff.
import os, sys, time
from concurrent.futures import ProcessPoolExecutor, as_completed
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wasser import *
import ablauf
from ablauf import *

from spots import DATEN, SPOT
ZIEL = os.path.join(DATEN, 'formen')
STELLEN = SPOT['stellen']                                     # Meter entlang der Riffkante, wie in sektionen.py. Hossegor: Anteil der besten Linken des Swells
SWELLS = SPOT['groessen']


class Schnitt:
    """Meeresboden als Tabelle: Höhe über dem tiefen Boden, in Einheiten von h0."""
    def __init__(self, x, y): self.x, self.y = np.asarray(x, np.float64), np.asarray(y, np.float64)
    def __call__(self, x, m=np): return m.interp(x, m.asarray(self.x), m.asarray(self.y))
    def grad(self, x, m=np): e = F(2e-2); return (self(x + e, m) - self(x - e, m)) / (2 * e)


def querschnitt(stelle, swell):
    """Boden in Laufrichtung durch die Bruchstelle, dazu Wellenhöhe weiter draußen und Herkunft der Punkte."""
    import saintleu, sektionen as K
    d = saintleu.laden(os.path.join(DATEN, 'swell', saintleu.name(SWELLS[swell]) + '.npz')); r, i = K.stelle(d, STELLEN[stelle]); B, Hb = r['ort'][i], float(r['H'][i])
    f0 = np.array([d['E'][1, 0] - d['E'][0, 0], d['N'][1, 0] - d['N'][0, 0]]) / d['dx']; q0 = np.array([d['E'][0, 1] - d['E'][0, 0], d['N'][0, 1] - d['N'][0, 0]]) / d['dx']; o = np.array([d['E'][0, 0], d['N'][0, 0]])
    def hol(a, p): u = (p - o) @ f0 / d['dx']; v = (p - o) @ q0 / d['dx']; i, j = np.clip(u, 0, a.shape[0] - 1.01).astype(int), np.clip(v, 0, a.shape[1] - 1.01).astype(int); u, v = u - i, v - j; return (a[i, j] * (1 - v) + a[i, j + 1] * v) * (1 - u) + (a[i + 1, j] * (1 - v) + a[i + 1, j + 1] * v) * u
    z = np.exp(1j * 2 * math.pi / d['T'] * d['zeit']); gx, gy = np.gradient(z, d['dx']); kx, ky = (np.conj(z) * gx).imag, (np.conj(z) * gy).imag                     # Laufrichtung: Phase wächst
    ring = np.array([B + 25 * np.array([math.cos(a), math.sin(a)]) * s for a in np.linspace(0, 6.28, 12, endpoint=False) for s in (0.3, 0.7, 1)]); draussen = hol(d['tiefe'], ring) > hol(d['tiefe'], B[None])[0]
    lauf = hol(kx, ring[draussen]).mean() * f0 + hol(ky, ring[draussen]).mean() * q0; lauf /= np.hypot(*lauf); s = np.arange(-220, 80, 0.5); P = B + s[:, None] * lauf
    b = np.load(os.path.join(DATEN, 'boden.npz')); fein, her = b['spot'], b['spot_h']; x0, y0 = b['spot_ecke']; quer = np.array([-lauf[1], lauf[0]]); t = np.zeros(len(s))
    for q in range(-8, 9, 2): p = P + q * quer; t += d['stand'] - fein[(p[:, 1] - y0).round().astype(int), (p[:, 0] - x0).round().astype(int)] / 9        # quer über 16 m gemittelt: einzelne Rinnen tragen keine Welle
    t += d['stand'] * (1 - 9) ; g = np.exp(-0.5 * (np.arange(-24, 25) * 0.5 / 3.0) ** 2); t = np.convolve(np.pad(t, 24, mode='edge'), g / g.sum(), 'valid')
    h0 = 1.7 * Hb; a = np.nonzero(t[s < 0] > h0)[0][-1]; H0 = float(hol(d['H'], (B + (s[a] + np.arange(-15, 16, 5.0))[:, None] * lauf)).mean()); hr = her[(P[:, 1] - y0).round().astype(int), (P[:, 0] - x0).round().astype(int)][(s > s[a]) & (s < 15)]
    return dict(ort=[round(float(v)) for v in B], s=s[a:] - s[a], tiefe=np.minimum(t[a:], h0), h0=h0, H0=H0, Hb=Hb, bruch=-s[a], lauf=float(np.degrees(np.arctan2(lauf[0], lauf[1])) % 360), herkunft=[round(float((hr == k).mean()), 2) for k in range(3)])


def lauf(s, bis, every=0.05, hist=22):
    """Rechnet bis zum Einschlag der Lippe und noch `bis` weiter. Bilder der Füllung alle 0,05, dazu Zwischenstände der Teilchen."""
    fr, tt, snaps, hit, wo, nxt, n = [], [], [], None, 0, s.t, round(1 / s.dx); fels = host(s.vol)[:, :, 0] == 0
    for _ in range(6000):
        s.step()
        if s.t < nxt: continue
        nxt += every; f = pack(s.f)[:, :, 0]; f[fels] = 255; fr.append(f); tt.append(s.t)          # Fels zählt wie Wasser, sonst gilt er als Luft
        if len(tt) % 4 == 0: snaps = (snaps + [(s.t, [host(a) for a in (s.x, s.y, s.z, s.u, s.v, s.w)])])[-hist:]
        if hit is None:
            front = np.nonzero(f[:, int(1.12 * n)] > 128)[0]; k = front.max() if len(front) else 0
            if len(front) and tube(f[max(0, k - 2 * n):k + n]) > 0.006 * n * n: hit, wo = s.t, k * s.dx
            if k * s.dx > s.nx * s.dx - 0.5: break
        if hit and s.t > hit + bis: break
    return dict(f=fr, t=tt, snaps=snaps, hit=hit, wo=wo)


def fenster(g, s0, vor, n, zurueck=4.5, voraus=5.0):
    """Zwischenstand des groben Laufs, `vor` Zeiteinheiten vor dem Einschlag, auf ein feines Gitter um die Welle übertragen."""
    t, snap = min(g['snaps'], key=lambda a: abs(a[0] - g['hit'] + vor)); a = s0; a.set(*snap); fl = a.fill(); grids = []
    for c in (0, 1):
        sh = a.shape(c); m = xp.zeros(sh[0] * sh[1], xp.float32); w0 = xp.zeros_like(m); vel = (a.u, a.v)[c]
        for idx, w in a.corners(a.x, a.y, a.z, a.OFF[c], sh): m += splat(m.size, idx, w * vel); w0 += splat(m.size, idx, w)
        grids.append(a.spread([(m / xp.maximum(w0, F(1e-6))).reshape(sh)], (w0 > 1e-3).reshape(sh))[0])
    f = g['f'][int(np.argmin(abs(np.array(g['t']) - t)))]; m0 = round(1 / a.dx); xc = f[:, int(1.15 * m0)].argmax() * 0 + float(np.nonzero(f[:, int(1.15 * m0)] > 128)[0].mean()) / m0
    x0 = round(max(0, xc - zurueck) * n) / n; x1 = min(a.nx * a.dx, xc + voraus + 1.1 * vor); s = Water(1 / n, (x1 - x0, HOCH, 0), Shift(a.bed, x0, 0.0)); s.t = t
    def start(X, Y):
        gx, gy = xp.asarray((X + x0).astype(np.float32)), xp.asarray(Y.astype(np.float32)); z = xp.zeros_like(gx); v = xp.zeros_like(gx); flat = fl.ravel()
        for idx, w in a.corners(gx, gy, z, (0.5, 0.5, 0), (a.nx, a.ny, 1)): v += w * flat[idx]
        return host(v) > 0.5, host(a.gather([grids[0]], 0, gx, gy, z)[0]), host(a.gather([grids[1]], 1, gx, gy, z)[0])
    s.seed(start); return s, x0


def vergroessern(f, k):
    """Grobes Bild auf ein k-mal feineres Raster, weich."""
    a = f.astype(np.float32)
    for ax in (0, 1): m = a.shape[ax]; q = np.clip((np.arange(m * k) + 0.5) / k - 0.5, 0, m - 1.001); i = q.astype(int); v = (q - i).reshape((-1, 1) if ax == 0 else (1, -1)); a = np.take(a, i, ax) * (1 - v) + np.take(a, i + 1, ax) * v
    return a.astype(np.uint8)


def rechne(stelle, swell, n, grob=24, vor=2.6, nach=1.2):
    t0 = time.time(); q = querschnitt(stelle, swell); h0 = q['h0']; flach = max(0.10, float(q['tiefe'][-60:].mean()) / h0); x = np.r_[0, TOE, TOE + q['s'][1:] / h0, 99]; y = np.r_[0, 0, 1 - np.maximum(q['tiefe'][1:] / h0, 0.10), 1 - flach]
    bed = Schnitt(x, y); eps = min(q['H0'], q['Hb'], 0.62 * h0) / h0; L = round(TOE + q['bruch'] / h0 + SPOT.get('becken', 7)); name = f'{stelle}_{swell}'; s = Water(1 / grob, (L, HOCH, 0), bed)
    s.seed(lambda X, Y: (lambda e: (Y < 1 + e[0], e[1], e[2]))(solitary(eps, X - 3.3, Y))); g = lauf(s, nach); q.update(L=L, eps=eps, grob=time.time() - t0)
    if g['hit'] is None or np.interp((g['wo'] - TOE) * h0 + 10, q['s'], q['tiefe']) < 0:               # keine Lippe, oder erst keine 10 m vor dem Strand
        return name, dict(q, sekunden=time.time() - t0), None
    w, x0 = fenster(g, s, vor, n); tw = w.t; r = lauf(w, nach); k = n // grob; assert n % grob == 0; q['sekunden'] = time.time() - t0; hit = r['hit']
    if hit is None: return name, q, None
    # Ein Film aus beiden Läufen: anfangs das grobe Bild, danach das feine Fenster darin
    bild, zeit, i0 = [], [], round(x0 * n); T = np.array(g['t'])
    for f, t in zip(g['f'], g['t']):
        if hit - 8 < t < tw + 0.3: bild.append(vergroessern(f, k)); zeit.append(t)
    for f, t in zip(r['f'], r['t']):
        if t >= tw + 0.3: b = vergroessern(g['f'][int(np.argmin(abs(T - t)))], k); b[i0:i0 + len(f), :f.shape[1]] = f; bild.append(b); zeit.append(t)
    kopf = dict(version=1, stelle=stelle, swell=swell, welle=dict(typ='hohl', n=n, L=L, hoch=HOCH, toe=TOE, einschlag=hit, tempo=40, eps=eps, depth=flach, slope=0), **{a: b for a, b in q.items() if np.isscalar(b) or a in ('herkunft', 'ort')})
    os.makedirs(ZIEL, exist_ok=True); save(os.path.join(ZIEL, name + '.szurf'), kopf, dict(f2=np.array(bild), t2=np.array(zeit, np.float32))); return name, q, hit


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf8'); n = int(sys.argv[1]) if len(sys.argv) > 1 else 48; nur = sys.argv[2:]; t0 = time.time()
    with ProcessPoolExecutor(4) as ex:
        for j in as_completed([ex.submit(rechne, a, b, n) for b in ('mittel', 'gross', 'klein', 'riesig') if b in SWELLS for a in STELLEN if not nur or f'{a}_{b}' in nur]):
            name, q, hit = j.result(); print(f"{(time.time() - t0) / 60:.1f} min  {name:14s} h0 {q['h0']:.1f} m, Welle {q['H0']:.1f} m (bricht mit {q['Hb']:.1f}), Boden gemessen/interpoliert/geschätzt {q['herkunft']}, grob {q['grob']:.0f} s, ganz {q['sekunden']:.0f} s, Einschlag {hit}", flush=True)
