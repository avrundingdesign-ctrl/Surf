# Swell von oben: wie Wellen über einem gemessenen Meeresboden drehen, aufsteilen und brechen.
# Läuft mit NumPy auf dem Prozessor und mit CuPy auf der GPU. Einheiten: Meter und Sekunden.
#
# Gerechnet wird die zeitabhängige Mild-Slope-Gleichung (Copeland 1985): Brechung, Beugung und Aufsteilen
# in einem Schritt, für eine Periode auf einmal. Gebrochene Wellen verlieren Energie nach Dally u. a. (1985).
# Die Bruchgrenze hängt nach Weggel (1972) von Bodenneigung und Periode ab. Hohe Wellen laufen etwas
# schneller (Hedges 1976). Was das Modell nicht kann: die Form der Lippe, dafür ist wasser.py da.
#
# Das Gitter liegt so, dass der Swell am äußeren Rand genau in Richtung x läuft. h[i, j] ist die Wassertiefe.
import math, time
import numpy as np

try:
    import cupy as xp
    xp.zeros(1, xp.float32); GPU = True
except Exception:
    xp = np; GPU = False

G = 9.81
host = lambda a: xp.asnumpy(a) if GPU else np.asarray(a)


def dispersion(h, T, m=np):
    """Wellenzahl, Phasen- und Gruppengeschwindigkeit in der Wassertiefe h."""
    w = 2 * math.pi / T; a = w * w * h / G; q = a / m.sqrt(m.tanh(a))       # q = k h, Startwert nach Eckart
    for _ in range(6):
        th = m.tanh(q); q = q - (q * th - a) / (th + q * (1 - th * th))
    k = q / h; c = w / k; s = m.minimum(2 * q, 60.0)
    return k, c, 0.5 * c * (1 + s / m.sinh(s))


def bruchgrenze(H, T, slope, m=np):
    """Größtes Verhältnis Wellenhöhe zu Wassertiefe vor dem Brechen (Weggel 1972)."""
    q = m.clip(slope, 0.0, 0.1); a = 43.75 * (1 - m.exp(-19 * q)); b = 1.56 / (1 + m.exp(-19.5 * q))
    return m.clip(b - a * H / (G * T * T), 0.6, 1.56)


def glatt(a, n=1):
    for _ in range(n):
        for ax in (0, 1):
            b = np.pad(a, [(1, 1) if d == ax else (0, 0) for d in (0, 1)], mode='edge')
            a = 0.25 * (np.take(b, range(0, a.shape[ax]), ax) + np.take(b, range(2, a.shape[ax] + 2), ax)) + 0.5 * a
    return a


def rechnen(h, dx, T, H0, K=0.15, stabil=0.4, hmin=0.25, brechen=True, hoch=True, rand=None, mehr=1.0, budget=600, melden=False):
    """h: Wassertiefe [nx, ny] (Land negativ), H0: Wellenhöhe am äußeren Rand. Liefert Höhe, Ankunftszeit, Richtung und Bruch."""
    t0 = time.time(); h = np.maximum(np.asarray(h, np.float64), hmin); nx, ny = h.shape; w = 2 * math.pi / T
    k, c, cg = dispersion(h, T); L = 2 * math.pi / k; nb = int(rand or 1.2 * L[0].max() / dx)            # Breite der dämpfenden Ränder
    hx = np.pad(h, ((nb, nb), (0, 0)), mode='edge'); n = nx + 2 * nb                                     # Ränder kommen außen dazu
    i0 = nb; per = math.ceil(T / (0.62 * dx / float(c.max()) / math.sqrt(1 + 0.15 * H0 / h[0].min()))); dt = T / per
    sp = np.zeros(n); r = np.linspace(1, 0, nb, endpoint=False); sp[:nb] = r; sp[-nb:] = r[::-1]
    damp = xp.asarray(np.exp(-(sp ** 2.5) * 13.0 * float(c[0].max()) / (nb * dx) * dt)[:, None].astype(np.float32))
    dauer = max(float((dx / c).sum(0).max()) * 1.5, 0) * mehr + 6 * T; perioden = math.ceil(dauer / T)
    H = np.zeros((n, ny)); f = np.zeros((n, ny)); B = np.zeros((n, ny), bool); eta = xp.zeros((n, ny), xp.float32); P = xp.zeros((n - 1, ny), xp.float32); Q = xp.zeros((n, ny - 1), xp.float32)
    sl = np.zeros((n, ny)); hg = glatt(hx, max(1, round(8 / dx))); gx, gy = np.gradient(hg, dx)

    def felder(H, f):
        hh = hx + (0.5 * H if hoch else 0); _, c, cg = dispersion(hh, T); a = c * cg; e = xp.asarray
        return (e((dt / dx * 0.5 * (a[1:] + a[:-1])).astype(np.float32)), e((dt / dx * 0.5 * (a[:, 1:] + a[:, :-1])).astype(np.float32)),
                e((dt / dx * c / cg).astype(np.float32)), e(np.exp(-f * dt).astype(np.float32)), e((2 * (H0 / 2) * c[i0] * dt / dx).astype(np.float32)))
    F = felder(H, f); step = 0
    for p in range(perioden):
        re = xp.zeros_like(eta); im = xp.zeros_like(eta); ax, ay, b, fd, src = F
        for q in range(per):
            P -= ax * (eta[1:] - eta[:-1]); Q -= ay * (eta[:, 1:] - eta[:, :-1])
            d = xp.zeros_like(eta); d[:-1] += P; d[1:] -= P; d[:, :-1] += Q; d[:, 1:] -= Q
            eta -= b * d; ph = w * (step + 1) * dt; ramp = min(1.0, ph / (4 * math.pi)); eta[i0] += src * float(ramp * math.sin(ph))
            eta *= damp * fd; P *= damp[1:]; Q *= damp; step += 1
            re += eta * float(math.cos(ph) * 2 / per); im += eta * float(math.sin(ph) * 2 / per)
        A = host(re).astype(np.float64) + 1j * host(im); Hn = 2 * np.abs(A)
        if not (brechen or hoch): H = Hn; continue
        # Höhe über etwa eine Achtel Wellenlänge glätten, sonst reagiert das Brechen auf stehende Wellen
        H = 0.5 * H + 0.5 * glatt(np.minimum(Hn, 1.6 * hx + 0.5), max(1, round(6 / dx)))
        if brechen and p > 2:
            Ax, Ay = np.gradient(A, dx); N = np.abs(A) ** 2 + 1e-6 * H0 ** 2; kx = glatt((np.conj(A) * Ax).imag / N, 2); ky = glatt((np.conj(A) * Ay).imag / N, 2)   # Phase wächst in Laufrichtung
            kb = np.hypot(kx, ky) + 1e-9; sl = -(gx * kx + gy * ky) / kb; g = bruchgrenze(H, T, sl); seed = H > g * hx; tan = np.clip(ky / np.maximum(kx, 0.3 * kb), -2.5, 2.5)
            B = np.zeros((n, ny)); jj = np.arange(ny)
            for i in range(i0 + 1, n):                                                                   # gebrochen bleibt gebrochen, bis die Welle klein genug ist
                y = np.clip(jj - tan[i], 0, ny - 1); lo = np.minimum(y.astype(int), ny - 2); up = B[i - 1, lo] * (1 - y + lo) + B[i - 1, lo + 1] * (y - lo)
                B[i] = np.where(seed[i], 1.0, np.where(H[i] > stabil * hx[i], up, 0.0))
            B = B > 0.5; soll = np.where(B, c_(hx, H, T, hoch) * K / hx * np.maximum(1 - (stabil * hx / np.maximum(H, 1e-6)) ** 2, 0), 0.0); f = 0.5 * f + 0.5 * soll
        F = felder(H, f)
        if melden: print(f'\r  Periode {p + 1} von {perioden}, {(time.time() - t0):.0f} s', end='', flush=True)
        if time.time() - t0 > budget: break
    if melden: print()
    s = slice(nb, nb + nx); arg = np.unwrap(np.angle(A[s]), axis=0); arg -= 2 * math.pi * np.round((arg[0] - arg[0, ny // 2]) / (2 * math.pi))
    zeit = arg / w; zeit -= zeit[0].mean()
    return dict(H=Hn[s], zeit=zeit, bruch=B[s], h=h, dx=dx, T=T, H0=H0, sekunden=time.time() - t0, fertig=p + 1 == perioden, neigung=sl[s])


def c_(h, H, T, hoch): return dispersion(h + (0.5 * H if hoch else 0), T)[1]
