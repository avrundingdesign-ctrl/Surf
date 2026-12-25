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
    for _ in range(2 * n):                                                                               # abwechselnd längs und quer
        r = 0.5 * a; r[1:-1] += 0.25 * (a[2:] + a[:-2]); r[0] += 0.25 * (a[0] + a[1]); r[-1] += 0.25 * (a[-1] + a[-2]); a = r.T
    return a


def gebrochen(H, h, seed, tan, stabil):
    """Gebrochen bleibt gebrochen, bis die Welle klein genug ist. Läuft Reihe für Reihe mit der Welle mit, deshalb immer auf dem Prozessor."""
    n, ny = H.shape; B = np.zeros((n, ny), np.float32); jj = np.arange(ny)
    y = np.clip(jj - tan, 0, ny - 1); lo = np.minimum(y.astype(np.int32), ny - 2); v = (y - lo).astype(np.float32); u = 1 - v; hoch = H > stabil * h
    for i in np.nonzero((seed | hoch).any(1))[0]:
        if i: b = B[i - 1]; B[i] = np.where(seed[i], 1, np.where(hoch[i], b[lo[i]] * u[i] + b[lo[i] + 1] * v[i], 0))
    return B > 0.5


def rechnen(h, dx, T, H0, K=0.15, stabil=0.4, hmin=0.25, brechen=True, hoch=True, rand=None, mehr=1.0, budget=600, ruhe=0.004, melden=False, welle=None):
    """h: Wassertiefe [nx, ny] (Land negativ), H0: Wellenhöhe am äußeren Rand. Liefert Höhe, Ankunftszeit, Richtung und Bruch.
    Fertig ist es, wenn sich die Höhe im Wasser drei Perioden lang um weniger als den Anteil ruhe ändert, spätestens nach der 1,5-fachen Laufzeit.
    welle: am äußeren Rand je Spalte Höhe und Ankunftszeit statt einer geraden Welle überall gleicher Höhe (H0 ist dann nur noch der Maßstab)."""
    t0 = time.time(); h = np.asarray(h, np.float64); land = h <= hmin; h = np.maximum(h, hmin); nx, ny = h.shape; w = 2 * math.pi / T
    k, c, cg = dispersion(h, T); L = 2 * math.pi / k; nb = int(rand or 1.2 * L[0].max() / dx)            # Breite der dämpfenden Ränder
    rein = lambda a: xp.asarray(np.pad(a, ((nb, nb), (0, 0)), mode='edge')); hx, trocken = rein(h), rein(land); n = nx + 2 * nb; i0 = nb   # Ränder kommen außen dazu
    per = math.ceil(T / (0.62 * dx / float(c.max()) / math.sqrt(1 + 0.15 * H0 / h[0].min()))); dt = T / per
    sp = np.zeros(n); r = np.linspace(1, 0, nb, endpoint=False); sp[:nb] = r; sp[-nb:] = r[::-1]
    damp = xp.asarray(np.exp(-(sp ** 2.5) * 13.0 * float(c[0].max()) / (nb * dx) * dt)[:, None].astype(np.float32))
    weg = float(np.where(land, 0, dx / c).sum(0).max()); perioden = math.ceil((weg * 1.5 * mehr + 6 * T) / T)     # Land zählt nicht als Weg
    ft = np.float32; H = xp.zeros((n, ny)); f = xp.zeros((n, ny)); B = np.zeros((n, ny), bool); sl = H; eta = xp.zeros((n, ny), ft); P = xp.zeros((n - 1, ny), ft); Q = xp.zeros((n, ny - 1), ft)
    d, d1, d2 = xp.empty_like(eta), xp.empty_like(P), xp.empty_like(Q); hg = glatt(hx, max(1, round(8 / dx))); gx, gy = xp.gradient(hg, dx)
    ht = np.geomspace(0.5 * hmin, 2 * h.max() + 20, 6000); tab = [xp.asarray(a) for a in (ht, *dispersion(ht, T)[1:])]                       # Tempo aus einer Tabelle statt jedes Mal neu lösen
    tempo = lambda H: [xp.interp((hx + (0.5 * H if hoch else 0)).ravel(), tab[0], q).reshape(n, ny) for q in tab[1:]]
    messen = xp.asarray(np.pad(h > 1.0, ((nb, nb), (0, 0)))); still = 0; Hn = H

    def felder(H, f):
        c, cg = tempo(H); a = c * cg; f32 = lambda a: a.astype(ft)
        return (f32(dt / dx * 0.5 * (a[1:] + a[:-1])), f32(dt / dx * 0.5 * (a[:, 1:] + a[:, :-1])), f32(dt / dx * c / cg),
                f32(xp.exp(-xp.maximum(f, 0.5 * trocken) * dt)) * damp, f32(2 * (H0 / 2) * c[i0] * dt / dx))              # Land schluckt, was ankommt
    if welle is not None:                                                                                # schräg laufende Teile brauchen weniger Antrieb: mal Kosinus zum Rand
        wh, wz = [np.asarray(a, np.float64) for a in welle]; quer = np.clip(np.gradient(wz, dx) * c[0], -0.9, 0.9); wa = wh / H0 * np.sqrt(1 - quer ** 2); wc, ws = xp.asarray((wa * np.cos(w * wz)).astype(ft)), xp.asarray((wa * np.sin(w * wz)).astype(ft))
    raender = ((P[:nb], damp[1:nb + 1]), (P[-nb:], damp[-nb:]), (Q[:nb], damp[:nb]), (Q[-nb:], damp[-nb:])); F = felder(H, f); step = 0
    for p in range(perioden):
        re = xp.zeros_like(eta); im = xp.zeros_like(eta); ax, ay, b, fd, src = F
        for q in range(per):
            xp.subtract(eta[1:], eta[:-1], out=d1); d1 *= ax; P -= d1; xp.subtract(eta[:, 1:], eta[:, :-1], out=d2); d2 *= ay; Q -= d2
            d[:-1] = P; d[-1] = 0; d[1:] -= P; d[:, :-1] += Q; d[:, 1:] -= Q; d *= b; eta -= d
            ph = w * (step + 1) * dt; ramp = min(1.0, ph / (4 * math.pi)); eta[i0] += src * ft(ramp * math.sin(ph)) if welle is None else src * (ft(ramp * math.sin(ph)) * wc - ft(ramp * math.cos(ph)) * ws); eta *= fd
            for e, g in raender: e *= g
            if not GPU and step % 20 == 0:                                                               # winzige Restzahlen bremsen den Prozessor auf ein Drittel
                for e in (eta, P, Q): e[abs(e) < 1e-18] = 0
            step += 1; xp.multiply(eta, ft(math.cos(ph) * 2 / per), out=d); re += d; xp.multiply(eta, ft(math.sin(ph) * 2 / per), out=d); im += d
        A = re.astype(xp.float64) + 1j * im; alt = Hn; Hn = 2 * abs(A); still = still + 1 if float((abs(Hn - alt) * messen).sum()) < ruhe * float((Hn * messen).sum()) else 0
        if brechen or hoch:
            # Höhe über etwa eine Achtel Wellenlänge glätten, sonst reagiert das Brechen auf stehende Wellen
            H = 0.5 * H + 0.5 * glatt(xp.minimum(Hn, 1.6 * hx + 0.5), max(1, round(6 / dx)))
            if brechen and p > 2:
                Ax, Ay = xp.gradient(A, dx); N = abs(A) ** 2 + 1e-6 * H0 ** 2; kx = glatt((A.conj() * Ax).imag / N, 2); ky = glatt((A.conj() * Ay).imag / N, 2)   # Phase wächst in Laufrichtung
                kb = xp.hypot(kx, ky) + 1e-9; sl = -(gx * kx + gy * ky) / kb; seed = H > bruchgrenze(H, T, sl, xp) * hx; tan = xp.clip(ky / xp.maximum(kx, 0.3 * kb), -2.5, 2.5); seed[:i0 + 1] = False
                B = gebrochen(host(H), host(hx), host(seed), host(tan), stabil)
                soll = xp.where(xp.asarray(B), tempo(H)[0] * K / hx * xp.maximum(1 - (stabil * hx / xp.maximum(H, 1e-6)) ** 2, 0), 0.0); f = 0.5 * f + 0.5 * soll
            F = felder(H, f)
        if melden: print(f'\r  Periode {p + 1} von höchstens {perioden}, {(time.time() - t0):.0f} s', end='', flush=True)
        if still >= 3 and p > 6 or time.time() - t0 > budget: break
    if melden: print()
    s = slice(nb, nb + nx); arg = np.unwrap(np.angle(host(A)[s]), axis=0); arg -= 2 * math.pi * np.round((arg[0] - (arg[0, ny // 2] if welle is None else w * (wz - wz[ny // 2]) + arg[0, ny // 2])) / (2 * math.pi))
    zeit = arg / w; zeit -= zeit[0].mean()
    return dict(H=host(Hn)[s], zeit=zeit, bruch=B[s], h=h, dx=dx, T=T, H0=H0, sekunden=time.time() - t0, fertig=still >= 3 or p + 1 == perioden, perioden=p + 1, neigung=host(sl)[s])
