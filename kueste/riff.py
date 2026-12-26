# Baut den Meeresboden fürs Tauchen: eine Kachel Riff oder Sand, die sich nahtlos wiederholt, mit fertig gerechnetem Licht wie an den Küsten (kueste/bauen.py).
# Aufruf (Blender 5.2 ohne Fenster), Arten einzeln oder alle:
#   /Applications/Blender.app/Contents/MacOS/Blender --background --disable-autoexec --python kueste/riff.py -- korallen platte algen sand netz
#   … -- probe korallen        nur ein Bild aus Augenhöhe eines Tauchers nach daten/riff/probe_korallen.png
#
# Alles hier ist selbst gebaut und nach Fotos geschätzt, nichts davon ist an den Spots vermessen. Gemessen ist nur, wie tief es liegt (src/tiefe.js).
#   korallen   lebendes Riff mit Sandrinnen: Übungswelle und Saint-Leu
#   platte     Kalkplatte mit Rissen und Löchern, wenige Korallenköpfe, Seeigel: Pipeline
#   algen      abgeschliffene Platte voller Algenrasen, dazwischen Korallenstöcke: Nias
#   sand       Sandrippeln mit Muschelbruch: Hossegor
#   netz       das Lichtnetz der Wellen, für alle
#
# Schreibt public/riff-<art>.webp (Farbe mal Licht von oben, sRGB), riff-<art>-sonne.webp (Anteil der Sonne am Licht, darin flackert im Spiel das Lichtnetz)
# und riff-<art>.bin (mit gzip gepackt: Höhe des Bodens und die Korallen als Netz, Licht je Eckpunkt). Aufbau der .bin: siehe leseRiff in src/riff.js.
# Die Sonne steht in der Kachel immer bei +x und 46 Grad hoch: So hoch steht sie unter Wasser, wenn sie darüber bei 22 bis 24 Grad steht. Das Spiel dreht die Kachel passend.
import bpy, bmesh, gzip, json, math, os, struct, sys, time
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); ZW = os.path.join(WURZEL, 'daten', 'riff'); AUS = os.path.join(WURZEL, 'public'); os.makedirs(ZW, exist_ok=True)
ARG = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['korallen', 'platte', 'algen', 'sand', 'netz']
HOCH = 46.0; T = 9.0                                       # Sonnenhöhe unter Wasser, Kantenlänge der Kachel in m
SONNE, OBEN, SEITE = (2.35, 2.2, 1.9), (0.62, 0.86, 0.95), (0.10, 0.24, 0.30)      # Sonne, helles Fenster über dem Kopf, Streulicht aus dem Wasser ringsum
KETTEN = 4                                                 # Stücke je Seite: Das Spiel wählt für jedes, ob es fein oder grob gezeichnet wird


# ---- Rauschen, alles kachelbar ----
def rauschen(n, rng, von, bis, beta=1.0):
    """Zufallsfläche aus Wellen mit von bis bis Schwingungen je Kachel, Mittel 0, Streuung 1."""
    f = np.fft.fftfreq(n) * n; k = np.hypot(*np.meshgrid(f, f)); a = np.where((k >= von) & (k <= bis), np.maximum(k, 1e-6) ** -beta, 0); r = np.fft.ifft2(a * np.exp(2j * np.pi * rng.random((n, n)))).real; return (r - r.mean()) / r.std()


def zellen(u, v, m, rng, streu=0.9):
    """Abstand zum nächsten und zweitnächsten von m x m Punkten und die Nummer des nächsten. u, v in Kacheln, Abstände in Zellen."""
    px, py = [0.5 + (rng.random((m, m)) - 0.5) * streu for _ in range(2)]; x, y = (u % 1) * m, (v % 1) * m; i, j = np.floor(x).astype(int), np.floor(y).astype(int); a = np.full(u.shape, 9.0); b = a.copy(); nr = np.zeros(u.shape, int)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            p, q = (i + di) % m, (j + dj) % m; d = np.hypot(i + di + px[q, p] - x, j + dj + py[q, p] - y); n = d < a; b = np.where(n, a, np.minimum(b, d)); nr = np.where(n, q * m + p, nr); a = np.where(n, d, a)
    return a, b, nr


weich = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
misch = lambda a, b, t: a + (b - a) * (t[..., None] if np.ndim(t) and np.ndim(a + b) > np.ndim(t) else t)
F = lambda *c: np.array(c, float)


def sandfarbe(n, rng, ton):
    k = 1 + 0.045 * rauschen(n, rng, 60, n / 3, 0.3) + 0.05 * rauschen(n, rng, 2, 12, 1); return ton * k[..., None]


# ---- Boden: gibt Höhe (m), Farbe und den Anteil Sand zurück, je n x n ----
def boden(art, n, rng):
    v, u = np.meshgrid(*[(np.arange(n) + 0.5) / n] * 2, indexing='ij'); R = lambda *a: rauschen(n, rng, *a); wu, wv = u + 0.016 * R(2, 9, 1.4), v + 0.016 * R(2, 9, 1.4); fu, fv = wu + 0.004 * R(8, 40, 1), wv + 0.004 * R(8, 40, 1)
    if art == 'sand':
        # Rippeln quer zur Dünung (die Sonne steht in Hossegor rund 30 Grad daneben): rund 11 cm lang, verbogen, mit Gabelungen, oben spitz und unten rund
        ph = 2 * np.pi * (u * 67 - v * 39 + 0.95 * R(1, 5, 1.2) + 0.32 * R(5, 14, 1.0)); w = np.abs(np.sin(ph / 2)); stark = 0.45 + 0.55 * weich(-1.2, 0.8, R(1, 4, 1.0)); h = 0.021 * stark * (1 - w ** 0.75) + 0.05 * R(1, 3, 1.5) + 0.0016 * R(60, n / 4, 0.4)
        c = sandfarbe(n, rng, F(0.47, 0.385, 0.265)) * (1 - 0.20 * (stark * w ** 3))[..., None]                            # im Tal liegt dunkler, schwerer Sand
        for m, gross, hoch, ton, ab in ((36, 0.21, 0.006, F(0.66, 0.60, 0.50), 0.90), (62, 0.22, 0.005, F(0.24, 0.19, 0.16), 0.93), (100, 0.27, 0.004, F(0.72, 0.66, 0.56), 0.94)):      # Muschelbruch und Kiesel
            a, _, nr = zellen(fu, fv, m, rng); z = rng.random(m * m); da = z[nr] > ab; r = gross * (0.5 + 0.5 * rng.random(m * m))[nr]; k = da * weich(1, 0.72, a / r); h += k * hoch; c = misch(c, np.broadcast_to(ton, c.shape) * (0.75 + 0.5 * rng.random(m * m))[nr][..., None], k)
        return h, c, np.ones((n, n))
    gross, mittel, klein, fein = R(1, 4, 1.6), R(4, 14, 1.2), R(14, 60, 1.0), R(60, n / 3, 0.6); grat = 1 - np.abs(R(4, 16, 1.3)); a7, b7, nr7 = zellen(wu, wv, 7, rng); a15, b15, nr15 = zellen(fu, fv, 15, rng); a40, _, nr40 = zellen(fu, fv, 40, rng); a90, _, nr90 = zellen(fu, fv, 90, rng)
    loch = weich(0.34, 0.12, a40) * (rng.random(1600)[nr40] > 0.55) * weich(-0.5, 0.9, mittel + 0.4 * klein); pore = weich(0.32, 0.14, a90) * (rng.random(8100)[nr90] > 0.35)
    if art == 'korallen':
        fels = 0.20 * gross + 0.065 * mittel + 0.055 * grat + 0.016 * klein + 0.0035 * fein + 0.05 * weich(0.55, 0.1, a15) - 0.035 * loch - 0.006 * pore; rinne = np.abs(R(1, 3, 1.0)); fels -= 0.34 * weich(0.30, 0.05, rinne); eben, wellig = np.quantile(fels, 0.20), 0.5
    elif art == 'platte':
        # Kalkplatte: eben, in Schollen gerissen, die Risse mal schmal, mal so breit wie ein Arm. Dazu runde Töpfe, in denen Sand liegt
        stufe = (rng.random(49)[nr7] - 0.5) * 0.12 * weich(0.03, 0.30, b7 - a7); riss = weich(0.15, 0.0, (b7 - a7) - 0.02 - 0.035 * mittel) * weich(-1.0, 0.2, R(2, 5, 1)) + 0.6 * weich(0.17, 0.02, b15 - a15) * weich(-0.1, 0.7, R(2, 6, 1)); topf = weich(0.46, 0.27, a7) * (rng.random(49)[nr7] > 0.74)
        fels = 0.085 * gross + stufe + 0.028 * mittel + 0.015 * grat + 0.013 * klein + 0.0032 * fein - 0.27 * np.clip(riss, 0, 1) - 0.26 * topf - 0.030 * loch - 0.006 * pore; eben, wellig = np.quantile(fels, 0.13), 0.35
    else:                                                  # algen
        fels = 0.11 * gross + 0.045 * mittel + 0.032 * grat + 0.016 * klein + 0.004 * fein - 0.17 * weich(0.18, 0.0, b7 - a7) - 0.05 * loch - 0.007 * pore; eben, wellig = np.quantile(fels, 0.11), 0.4
    ph = 2 * np.pi * (u * 60 + 1.0 * R(1, 4, 1.2)); sand = eben + 0.012 * wellig * (1 - np.abs(np.sin(ph / 2)) ** 0.75) + 0.018 * R(1, 5, 1.4); s = weich(-0.012, 0.014, sand - fels + 0.006 * klein); h = misch(fels, sand, s)
    # Bruchstücke alter Korallen am Rand der Rinnen
    nah = weich(0.20, 0.01, fels - sand) * weich(-0.09, -0.01, fels - sand) * (1 if art == 'korallen' else 0.55); a, _, nr = zellen(fu, fv, 105, rng); z = rng.random(105 * 105); r = 0.26 + 0.26 * rng.random(105 * 105)[nr]; brocken = (z[nr] < 0.62 * nah) * weich(1, 0.55, a / r); h += brocken * 0.020
    # Farben: Algenrasen, kahler Kalk, rosa Kalkalgen auf den Kanten, dunkle Löcher
    kante = weich(-0.6, 1.5, mittel + 0.7 * grat + 0.5 * klein); K = {'korallen': dict(rasen=F(0.115, 0.098, 0.050), kalk=F(0.33, 0.275, 0.19), rosa=F(0.30, 0.150, 0.165), viel=0.26), 'platte': dict(rasen=F(0.135, 0.112, 0.058), kalk=F(0.33, 0.29, 0.21), rosa=F(0.25, 0.140, 0.140), viel=0.20), 'algen': dict(rasen=F(0.108, 0.104, 0.046), kalk=F(0.27, 0.235, 0.155), rosa=F(0.25, 0.135, 0.135), viel=0.18)}[art]
    c = misch(np.broadcast_to(K['rasen'], (n, n, 3)), K['kalk'], np.clip(0.36 + 0.24 * klein + 0.26 * R(6, 30, 0.9) + 0.10 * fein, 0, 1)); c = misch(c, K['rosa'] * (1 + 0.18 * fein)[..., None], K['viel'] * 1.6 * np.clip(weich(0.25, 1.5, R(5, 26, 0.9) + 0.9 * kante - 0.2), 0, 0.62))
    c = misch(c, F(0.060, 0.082, 0.024) * (1 + 0.3 * fein)[..., None], (0.60 if art == 'algen' else 0.38) * weich(0.4, 1.6, R(3, 14, 1.0) + 0.35 * klein)); c = misch(c, F(0.35, 0.27, 0.085) * np.ones((n, n, 1)), 0.55 * weich(1.25, 2.0, R(8, 30, 0.8)))      # Tang und gelbe Krustenkorallen
    c = c * (1 + 0.16 * fein)[..., None] * (1 - 0.62 * loch - 0.45 * pore)[..., None]; c = misch(c, sandfarbe(n, rng, F(0.60, 0.53, 0.40)), s); c = misch(c, np.broadcast_to(F(0.40, 0.36, 0.29), c.shape) * (0.65 + 0.7 * rng.random(105 * 105))[nr][..., None], brocken * 0.9)
    return h, np.clip(c, 0.01, 0.8), s


# ---- Korallen: jede steht am Ursprung. fein: Netz für nahe, sonst grob. Gibt Punkte, Dreiecke, Farbe je Punkt und die Nummer der Oberfläche (für das feine Muster im Spiel) zurück ----
class Netz:
    def __init__(s): s.v, s.f, s.c, s.n = [], [], [], 0
    def dazu(s, v, f, c): v = np.asarray(v, float); s.v.append(v); s.f.append(np.asarray(f, int).reshape(-1, 3) + s.n); s.c.append(np.broadcast_to(np.asarray(c, float), (len(v), 3))); s.n += len(v)
    def fertig(s): return np.concatenate(s.v), np.concatenate(s.f), np.concatenate(s.c)
    def rohr(s, P, r, farbe, ecken, zu=True):
        """Rohr durch die Punkte P mit den Halbmessern r, vorn geschlossen."""
        P = np.asarray(P, float); m = len(P); d = np.gradient(P, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9; q = np.where(abs(d[:, 2:3]) < 0.9, F(0, 0, 1)[None], F(1, 0, 0)[None]); a = np.cross(d, q); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(d, a); w = np.arange(ecken) * 2 * np.pi / ecken
        V = (P[:, None] + np.asarray(r)[:, None, None] * (a[:, None] * np.cos(w)[None, :, None] + b[:, None] * np.sin(w)[None, :, None])).reshape(-1, 3); f = []
        for i in range(m - 1):
            for k in range(ecken): o, p = i * ecken + k, i * ecken + (k + 1) % ecken; f += [(o, p, o + ecken), (p, p + ecken, o + ecken)]
        C = np.repeat(np.asarray(farbe, float).reshape(-1, 3) if np.ndim(farbe) == 2 else np.tile(farbe, (m, 1)), ecken, 0)
        if zu: V = np.vstack([V, P[-1] + d[-1] * r[-1] * 0.8]); C = np.vstack([C, C[-1]]); f += [((m - 1) * ecken + k, (m - 1) * ecken + (k + 1) % ecken, m * ecken) for k in range(ecken)]
        s.dazu(V, f, C)


KUGELN = {}
def kugel(stufe):
    if stufe not in KUGELN:
        b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=stufe, radius=1); b.verts.ensure_lookup_table(); KUGELN[stufe] = (np.array([v.co[:] for v in b.verts]), np.array([[v.index for v in f.verts] for f in b.faces])); b.free()
    return KUGELN[stufe]


einheit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)
def beulen(P, rng, n, breit):
    """Runde Buckel auf der Kugel P: 1 oben auf dem Buckel, 0 in den Furchen dazwischen."""
    q = einheit(rng.normal(size=(n, 3))); d = np.sort(np.arccos(np.clip(P @ q.T, -1, 1)), 1); return np.clip((d[:, 1] - d[:, 0]) / breit, 0, 1) ** 0.6


def massig(rng, R, fein, ton):
    """Porites und Hirnkoralle: rundlicher Klotz aus Buckeln, in den Furchen dunkel, oben ausgeblichen."""
    P, f = kugel((5 if R > 0.34 else 4 if R > 0.13 else 3) if fein else (3 if R > 0.2 else 2)); n = int(10 + R * 70); b = beulen(P, rng, n, 0.34); q = einheit(rng.normal(size=(5, 3))); w = sum(np.sin(P @ (k * 3.0) + i) for i, k in enumerate(q)) / 5
    r = R * (0.80 + 0.22 * b + 0.16 * w); V = P * r[:, None] * F(1, rng.uniform(0.8, 1.05), rng.uniform(0.62, 0.86)); V[:, 2] = np.maximum(V[:, 2], -0.22 * R) + 0.08 * R
    c = ton * (0.42 + 0.66 * b)[:, None] * (0.86 + 0.24 * np.clip(P[:, 2:3], -0.4, 1)); fleck = weich(0.52, 0.75, w + 0.5 * P[:, 2]); c = misch(c, F(0.40, 0.36, 0.26), 0.45 * fleck); N = Netz(); N.dazu(V, f, c); return N.fertig()


def geweih(rng, R, fein, ton):
    """Geweihkoralle: Büschel aus sich teilenden Ästen, die jungen Spitzen fast weiß."""
    N = Netz(); spitze = misch(ton, F(0.80, 0.76, 0.66), 0.72); dick = 0.0095 + 0.010 * R; e = 5 if fein else 3
    def ast(p, d, l, r, tiefe):
        z = rng.normal(size=3) * 0.16; m = p + d * l * 0.5 + z * l * 0.35; d2 = einheit(d + z * 0.6 + F(0, 0, 0.16)); q = m + d2 * l * 0.5; ende = tiefe == 0; r2 = r * (0.42 if ende else 0.80); c = [ton * 0.62, ton, spitze if ende else ton * 1.12]
        N.rohr([p, m, q] if fein else [p, q], [r, r * 0.92, r2] if fein else [r * 1.15, r2 * 1.2], np.array(c if fein else [c[0], c[2]]), e if tiefe < 2 or not fein else 7, ende or fein)
        if not ende:
            for _ in range(rng.integers(2, 5)): s = rng.normal(size=3); s = einheit(s - d2 * (s @ d2)); w = rng.uniform(0.40, 0.90); ast(q, einheit(d2 * math.cos(w) + s * math.sin(w) + F(0, 0, 0.12)), l * rng.uniform(0.62, 0.92), r2, tiefe - 1)
            if rng.random() < 0.7: s = rng.normal(size=3); s = einheit(s - d2 * (s @ d2)); ast(m, einheit(d2 * 0.5 + s * 0.8), l * 0.5, r * 0.7, 0)
    n = int(8 + R * 20)
    for i in range(n): w = i * 2.39996 + rng.uniform(-0.3, 0.3); a = 0.25 + 0.95 * math.sqrt((i + 0.5) / n); d = F(math.cos(w) * math.sin(a), math.sin(w) * math.sin(a), math.cos(a)); ast(d * F(1, 1, 0) * R * 0.34 + F(0, 0, -0.03), d, R * rng.uniform(0.32, 0.44), dick * 1.25, 2 if R > 0.2 else 1)
    return N.fertig()


def tisch(rng, R, fein, ton):
    """Tischkoralle: flacher Teller auf kurzem Fuß, oben dicht an dicht kleine Spitzen."""
    N = Netz(); h = R * rng.uniform(0.38, 0.55); m, k = (9, 44) if fein else (4, 18); w = np.arange(k) * 2 * np.pi / k; ph = rng.uniform(0, 6.28, 5); rand = 1 + sum(a * np.sin(w * n + p) for a, n, p in zip((0.10, 0.07, 0.05, 0.04, 0.03), (2, 3, 5, 9, 14), ph)); kipp = rng.uniform(-0.07, 0.07, 2)
    def flaeche(x, y): r2 = (x * x + y * y) / (R * R); return h + 0.13 * R * r2 + kipp[0] * x + kipp[1] * y + 0.010 * np.sin(x * 31 + ph[0]) * np.sin(y * 27 + ph[1])
    for unten in (0, 1):
        V, C, f = [], [], []
        for i in range(m + 1): r = R * (i / m) ** 0.8; x, y = r * np.cos(w) * (1 + (rand - 1) * i / m), r * np.sin(w) * (1 + (rand - 1) * i / m); V.append(np.stack([x, y, flaeche(x, y) - unten * (0.022 + 0.05 * R * (1 - i / m))], 1)); C.append(np.tile(ton * (0.35 if unten else 0.55 + 0.5 * (i / m) ** 3), (k, 1)))
        for i in range(m):
            for j in range(k): o, p = i * k + j, i * k + (j + 1) % k; f += [(o, p, o + k), (p, p + k, o + k)] if unten else [(o, o + k, p), (p, o + k, p + k)]      # oben zeigt nach oben, sonst bliebe es beim Rechnen dunkel
        N.dazu(np.concatenate(V), f, np.concatenate(C))
    N.rohr([(0, 0, -0.06), (0, 0, h * 0.5), (0, 0, h * 0.95)], [R * 0.30, R * 0.17, R * 0.34], ton * 0.45, 9 if fein else 5, False); s = 0.030 if fein else 0.075; n = int(R / s) + 1
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            x, y = (i + rng.uniform(-0.42, 0.42)) * s, (j + rng.uniform(-0.42, 0.42)) * s; r = math.hypot(x, y); a = math.atan2(y, x); g = R * np.interp(a % (2 * np.pi), np.r_[w, 2 * np.pi], np.r_[rand, rand[0]])
            if r > g * 0.985: continue
            t = r / g; z = float(flaeche(x, y)); l = (0.020 + 0.016 * rng.random()) * (1 if fein else 1.25); b = s * 0.36; d = F(math.cos(a), math.sin(a), 0) * 0.75 * t ** 4; o = rng.uniform(0, 6.28); q = [F(x + b * math.cos(o + e), y + b * math.sin(o + e), z + 0.0015) for e in (0, 2.09, 4.19)]; N.dazu(q + [F(x, y, z) + (F(0, 0, 1) + d) * l], [(0, 1, 3), (1, 2, 3), (2, 0, 3)], np.array([ton * 0.62] * 3 + [misch(ton, F(0.66, 0.60, 0.50), 0.35 + 0.35 * t ** 6)]))
    return N.fertig()


def blumenkohl(rng, R, fein, ton):
    """Pocillopora: Kugel aus kurzen, vorn verdickten Ästen."""
    N = Netz(); n = int(34 + R * 230) if fein else int(20 + R * 90)
    for i in range(n):
        z = 1 - 1.12 * (i + 0.5) / n; w = i * 2.39996; r = math.sqrt(max(0, 1 - z * z)); d = einheit(F(r * math.cos(w), r * math.sin(w), z) + rng.normal(size=3) * 0.10); l = R * rng.uniform(0.86, 1.08); b = R * (1.75 if fein else 2.4) / math.sqrt(n); q = einheit(rng.normal(size=3)); q = einheit(q - d * (q @ d)) * b * 0.35
        P = [d * l * 0.38, d * l * 0.74, d * l * 0.93 + q * 0.6, d * l + q] if fein else [d * l * 0.45, d * l]; c = np.array([ton * 0.22, ton * 0.62, ton * 1.05, misch(ton, F(0.70, 0.62, 0.54), 0.30)]); N.rohr(np.array(P) * F(1, 1, 0.82), [b * 0.55, b * 0.80, b * 1.0, b * 0.58] if fein else [b * 0.7, b * 0.85], c if fein else c[[0, 2]], 6 if fein else 4)
    return N.fertig()


def finger(rng, R, fein, ton):
    """Fingerkoralle: aufrechte, runde Finger dicht beieinander, manche gegabelt."""
    N = Netz(); n = int(16 + 150 * R * R + 40 * R); n = n if fein else int(n * 0.55)
    for i in range(n):
        q = math.sqrt((i + 0.5) / n); w = i * 2.39996 + rng.uniform(-0.2, 0.2); p = F(math.cos(w), math.sin(w), 0) * R * q * 0.86; h = R * (1.02 - 0.62 * q ** 2) * rng.uniform(0.72, 1.14) + 0.03; r = rng.uniform(0.013, 0.019) * (1 + 0.6 * R) * (1 if fein else 1.45); d = einheit(F(math.cos(w) * q * 0.55, math.sin(w) * q * 0.55, 1) + rng.normal(size=3) * 0.09)
        P = [p + F(0, 0, -0.03), p + d * h * 0.55, p + d * h * 0.88 + F(0, 0, 0.004), p + d * h] if fein else [p, p + d * h]; c = np.array([ton * 0.25, ton * 0.72, ton * 1.10, ton * 1.38]); N.rohr(P, [r * 0.85, r, r * 1.12, r * 0.70] if fein else [r, r * 0.9], c if fein else c[[0, 3]], 7 if fein else 4)
        if fein and rng.random() < 0.4: a = rng.uniform(0, 6.28); e = einheit(d + F(math.cos(a), math.sin(a), 0) * 0.8); s = p + d * h * 0.5; N.rohr([s, s + e * h * 0.22, s + e * h * 0.30 + F(0, 0, h * 0.12)], [r * 0.8, r * 0.85, r * 0.55], np.array([ton * 0.7, ton, ton * 1.35]), 6)
    return N.fertig()


def platten(rng, R, fein, ton):
    """Montipora: übereinander stehende, gewellte Teller."""
    N = Netz(); n = int(4 + R * 9); w0 = rng.uniform(0, 6.28); rr, ww = (6, 26) if fein else (3, 9)
    for i in range(n):
        w = w0 + i * 2.39996; r = R * rng.uniform(0.52, 0.86); p = F(math.cos(w), math.sin(w), 0) * R * 0.22; z0 = R * (0.10 + 0.62 * (i / n)); hub = rng.uniform(0.10, 0.34); ph = rng.uniform(0, 6.28, 3); a = np.linspace(-1.45, 1.45, ww); t = np.linspace(0, 1, rr); A, S = np.meshgrid(a, t); L = r * S * (1 + 0.10 * np.sin(A * 4 + ph[0]) + 0.06 * np.sin(A * 9 + ph[1])) * np.cos(A * 0.62) ** 0.4
        X, Y = p[0] + L * np.cos(A + w), p[1] + L * np.sin(A + w); Z = z0 + L * hub * (0.55 + 0.6 * S) + 0.020 * R / 0.3 * S * np.sin(A * 5 + ph[2]); f = []
        for y in range(rr - 1):
            for x in range(ww - 1): o = y * ww + x; f += [(o, o + 1, o + ww), (o + 1, o + ww + 1, o + ww)]
        hell = 0.55 + 0.35 * S ** 2 + 0.65 * weich(0.86, 1.0, S); N.dazu(np.stack([X, Y, Z], -1).reshape(-1, 3), [(a, c, b) for a, b, c in f], (ton * hell[..., None]).reshape(-1, 3)); N.dazu(np.stack([X, Y, Z - 0.012 - 0.02 * (1 - S)], -1).reshape(-1, 3), f, (ton * 0.34 * np.ones_like(hell)[..., None]).reshape(-1, 3))
    return N.fertig()


def igel(rng, R, fein, ton):
    """Diademseeigel: schwarze Kugel mit langen, dünnen Stacheln."""
    N = Netz(); P, f = kugel(2 if fein else 1); k = R * 0.30; N.dazu(P * k * F(1, 1, 0.7) + F(0, 0, k * 0.6), f, F(0.012, 0.010, 0.014)); n = 90 if fein else 26
    for i in range(n): z = 1 - 1.25 * (i + 0.5) / n; w = i * 2.39996; r = math.sqrt(max(0, 1 - z * z)); d = einheit(F(r * math.cos(w), r * math.sin(w), z) + rng.normal(size=3) * 0.12); N.rohr([d * k * 0.8 + F(0, 0, k * 0.6), d * R * rng.uniform(0.75, 1.1) + F(0, 0, k * 0.6)], [0.0026 if fein else 0.0048, 0.0007], F(0.020, 0.016, 0.024), 3, False)
    return N.fertig()


def stein(rng, R, fein, ton):
    """Loser Kalkblock mit Algen darauf."""
    P, f = kugel((4 if R > 0.2 else 3) if fein else 2); q = einheit(rng.normal(size=(7, 3))); w = sum(np.sin(P @ (k * (2.2 + i)) + i * 2) / (1 + 0.4 * i) for i, k in enumerate(q)) / 2.6; r = R * (0.86 + 0.24 * w); V = P * r[:, None] * F(1.1, 0.85, rng.uniform(0.5, 0.75)); V[:, 2] += 0.18 * R
    c = misch(np.broadcast_to(F(0.30, 0.255, 0.18), P.shape), F(0.11, 0.105, 0.045), weich(-0.1, 0.5, P[:, 2] + 0.6 * w)) * (0.8 + 0.3 * w)[:, None]; N = Netz(); N.dazu(V, f, np.clip(c, 0.02, 1)); return N.fertig()


BAUEN = dict(massig=massig, geweih=geweih, tisch=tisch, blumenkohl=blumenkohl, finger=finger, platten=platten, igel=igel, stein=stein)
MUSTER = dict(massig=1, geweih=2, tisch=2, blumenkohl=2, finger=1, platten=3, igel=0, stein=4)      # feines Muster im Spiel: 0 keins, 1 Polypen, 2 raue Spitzen, 3 Streifen, 4 Kalk
FARBEN = dict(massig=[F(0.30, 0.235, 0.085), F(0.215, 0.20, 0.085), F(0.27, 0.185, 0.105), F(0.20, 0.215, 0.13)], geweih=[F(0.36, 0.265, 0.135), F(0.30, 0.255, 0.18), F(0.25, 0.235, 0.29), F(0.38, 0.29, 0.10)], tisch=[F(0.27, 0.205, 0.11), F(0.22, 0.215, 0.13), F(0.29, 0.20, 0.155)],
              blumenkohl=[F(0.36, 0.19, 0.165), F(0.30, 0.215, 0.125), F(0.40, 0.235, 0.20)], finger=[F(0.29, 0.26, 0.11), F(0.32, 0.225, 0.12), F(0.24, 0.26, 0.15)], platten=[F(0.25, 0.180, 0.095), F(0.205, 0.195, 0.10), F(0.27, 0.185, 0.125)], igel=[F(0, 0, 0)], stein=[F(0.3, 0.25, 0.18)])
# Je Kachel: wie viele, von welcher Größe bis zu welcher (Halbmesser, m), wie gern auf Buckeln (1) oder in Löchern (-1)
PFLANZEN = {
    'korallen': [('massig', 7, 0.34, 0.60, 0.3), ('tisch', 8, 0.30, 0.62, 0.6), ('geweih', 22, 0.18, 0.40, 0.5), ('platten', 12, 0.22, 0.40, 0.2), ('finger', 20, 0.12, 0.26, 0.2), ('blumenkohl', 42, 0.08, 0.19, 0.7), ('massig', 52, 0.06, 0.20, 0.1), ('stein', 14, 0.08, 0.22, -0.5), ('igel', 9, 0.13, 0.19, -0.8)],
    'platte': [('massig', 3, 0.26, 0.42, 0.2), ('blumenkohl', 26, 0.07, 0.17, 0.8), ('massig', 26, 0.05, 0.17, 0.2), ('platten', 4, 0.14, 0.24, 0.0), ('finger', 6, 0.10, 0.18, 0.2), ('stein', 16, 0.06, 0.22, -0.8), ('igel', 26, 0.10, 0.18, -1.0)],
    'algen': [('massig', 6, 0.28, 0.50, 0.3), ('blumenkohl', 24, 0.07, 0.17, 0.7), ('geweih', 12, 0.16, 0.30, 0.5), ('platten', 9, 0.18, 0.34, 0.2), ('finger', 14, 0.10, 0.20, 0.2), ('massig', 28, 0.05, 0.18, 0.1), ('stein', 18, 0.07, 0.24, -0.5), ('igel', 14, 0.12, 0.18, -0.9)],
    'sand': [],
}


def pflanzen(art, h, s, rng):
    """Verteilt die Korallen: nicht auf Sand, gleiche Arten in Gruppen, mit Abstand nach Größe."""
    n = len(h); da = []; hoch = (h - h.mean()) / h.std(); gruppe = {}
    for name, zahl, r0, r1, wo in PFLANZEN[art]:
        g = gruppe.setdefault(name, rauschen(n, rng, 1, 4, 0.6)); gut = 1.2 * g + 1.4 * wo * hoch; schwelle = np.quantile(gut, 0.45); k = 0
        for versuch in range(zahl * 400):
            if k >= zahl: break
            i, j = rng.integers(0, n, 2); R = r0 + (r1 - r0) * rng.random() ** 1.6
            if gut[i, j] < schwelle - versuch / (zahl * 260) or s[i, j] > (0.3 if name != 'stein' else 0.98): continue
            x, y = (j + 0.5) / n * T, (i + 0.5) / n * T; eng = 0.80 if name in ('igel', 'stein', 'blumenkohl') else 0.92
            if any(math.hypot((x - a[1] + T / 2) % T - T / 2, (y - a[2] + T / 2) % T - T / 2) < eng * (R + a[4]) for a in da): continue
            e = max(1, int(R * 0.45 / T * n)); q = lambda a, b: h[(i + a) % n, (j + b) % n]; nx, ny = [np.clip((q(*m) - q(*p)) / (2 * e * T / n), -0.5, 0.5) for m, p in (((0, -e), (0, e)), ((-e, 0), (e, 0)))]
            z = min(q(0, 0), 0.25 * (q(0, e) + q(0, -e) + q(e, 0) + q(-e, 0))) - 0.02 * (R > 0.1); da.append((name, x, y, z, R, nx * (0.2 if name == 'tisch' else 0.55), ny * (0.2 if name == 'tisch' else 0.55), rng.uniform(0, 6.28), int(rng.integers(1 << 30)))); k += 1
    return da


def stock(da, fein):
    """Alle Korallen der Kachel in einem Netz."""
    V, D, C, M, n = [], [], [], [], 0
    for name, x, y, z, R, nx, ny, w, samen in da:
        r = np.random.default_rng(samen); ton = FARBEN[name][int(r.integers(len(FARBEN[name])))] * r.uniform(0.85, 1.2) * (1 + r.normal(size=3) * 0.06); v, f, c = BAUEN[name](np.random.default_rng(samen + 1), R, fein, ton); hoch = einheit(F(nx, ny, 1)); a = einheit(np.cross(F(-math.sin(w), math.cos(w), 0), hoch)); b = np.cross(hoch, a)
        V.append(v @ np.stack([a, b, hoch]) + F(x, y, z)); D.append(f + n); C.append(c); M.append(np.full(len(v), MUSTER[name])); n += len(v)
    return np.concatenate(V), np.concatenate(D), np.clip(np.concatenate(C), 0.004, 0.8), np.concatenate(M)


# ---- Blender ----
def leer(proben):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL' if sys.platform == 'darwin' else 'NONE'; p.get_devices()
    for d in p.devices: d.use = d.type != 'CPU'
    s.cycles.device = 'GPU' if any(d.type != 'CPU' for d in p.devices) else 'CPU'; s.cycles.samples = proben; s.cycles.use_denoising = False; s.cycles.max_bounces = 5; s.cycles.diffuse_bounces = 4; s.cycles.sample_clamp_indirect = 4; s.render.use_persistent_data = False; s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_mode = 'RGB'; s.render.image_settings.color_depth = '32'; return s


def licht(sonne=True, himmel=True):
    """Unter Wasser kommt das Licht fast nur von oben: die gebrochene Sonne und ein heller Kegel über dem Kopf, ringsum das Wasser selbst."""
    s = bpy.context.scene; w = bpy.data.worlds.get('w')
    if not w:
        w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; t = w.node_tree; t.nodes.clear(); n = t.nodes.new; k, z, r, m, b, o = n('ShaderNodeTexCoord'), n('ShaderNodeSeparateXYZ'), n('ShaderNodeMapRange'), n('ShaderNodeMix'), n('ShaderNodeBackground'), n('ShaderNodeOutputWorld'); m.data_type = 'RGBA'; r.interpolation_type = 'SMOOTHSTEP'
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = 0.15, 0.85; m.inputs[6].default_value, m.inputs[7].default_value = (*SEITE, 1), (*OBEN, 1); t.links.new(k.outputs['Generated'], z.inputs[0]); t.links.new(z.outputs['Z'], r.inputs['Value']); t.links.new(r.outputs['Result'], m.inputs['Factor']); t.links.new(m.outputs[2], b.inputs['Color']); t.links.new(b.outputs[0], o.inputs['Surface'])
        l = bpy.data.objects.new('sonne', bpy.data.lights.new('sonne', 'SUN')); s.collection.objects.link(l); l.data.angle = math.radians(2.2); l.data.color = SONNE; l.rotation_euler = (0, math.radians(90 - HOCH), 0)      # breiter als am Himmel: Die Wellen verwackeln sie
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0 if himmel else 0.0; bpy.data.objects['sonne'].data.energy = math.pi if sonne else 0.0


def netzobjekt(name, V, D, uv=None):
    m = bpy.data.meshes.new(name); m.vertices.add(len(V)); m.vertices.foreach_set('co', np.asarray(V, np.float32).ravel()); m.loops.add(len(D) * 3); m.loops.foreach_set('vertex_index', np.asarray(D, np.int32).ravel()); m.polygons.add(len(D)); m.polygons.foreach_set('loop_start', np.arange(len(D), dtype=np.int32) * 3); m.update(calc_edges=True); m.validate(); m.polygons.foreach_set('use_smooth', np.ones(len(D), bool))
    if uv is not None: l = m.uv_layers.new(name='uv'); l.data.foreach_set('uv', np.asarray(uv, np.float32)[np.asarray(D).ravel()].ravel())
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); return o


def matt(name, bild=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); d, o = t.nodes.new('ShaderNodeBsdfDiffuse'), t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(d.outputs[0], o.inputs['Surface'])
    if bild: q = t.nodes.new('ShaderNodeTexImage'); q.image = bild; q.interpolation = 'Linear'
    else: q = t.nodes.new('ShaderNodeAttribute'); q.attribute_name = 'farbe'
    t.links.new(q.outputs['Color'], d.inputs['Color']); return m


def szene(art, n, proben, fein=True):
    """Boden, Korallen und ringsum dieselbe Kachel noch einmal, damit Schatten über den Rand laufen."""
    s = leer(proben); licht(); rng = np.random.default_rng({'korallen': 11, 'platte': 23, 'algen': 37, 'sand': 5}[art]); h, c, sand = boden(art, n, rng); g = min(640, n); k = n // g; H = h.reshape(g, k, g, k).mean((1, 3)); H = np.pad(H, ((0, 1), (0, 1)), 'wrap'); i, j = np.meshgrid(np.arange(g + 1), np.arange(g + 1), indexing='ij')
    q = (i[:-1, :-1] * (g + 1) + j[:-1, :-1]).ravel(); D = np.concatenate([np.stack([q, q + 1, q + g + 1], 1), np.stack([q + 1, q + g + 2, q + g + 1], 1)]); uv = np.stack([j.ravel() + 0.5, i.ravel() + 0.5], 1) / g; b = bpy.data.images.new('farbe', n, n, float_buffer=True, is_data=True); b.pixels.foreach_set(np.concatenate([c, np.ones((n, n, 1))], 2).astype(np.float32).ravel())
    o = netzobjekt('boden', np.stack([uv[:, 0] * T, uv[:, 1] * T, H.ravel()], 1), D, uv); o.data.materials.append(matt('boden', b)); da = pflanzen(art, H[:-1, :-1], sand.reshape(g, k, g, k).mean((1, 3)), rng); stoecke = {}
    if da:
        for name, f in (('fein', True), ('grob', False)):
            V, D, C, M = stock(da, f); p = netzobjekt(name, V, D); a = p.data.color_attributes.new('farbe', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1))], 1).astype(np.float32).ravel()); p.data.materials.append(matt(name)); p.hide_render = name == 'grob'; stoecke[name] = (p, V, D, M, C); print(name, len(V), 'Punkte', len(D), 'Dreiecke')
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            if x or y:
                for q in [o] + ([stoecke['fein'][0]] if da else []): e = bpy.data.objects.new(q.name + '_', q.data); e.location = (x * T, y * T, 0); e['ring'] = q.name; s.collection.objects.link(e)
    return s, h, c, sand, stoecke


def rechnen(name):
    s = bpy.context.scene; s.render.filepath = os.path.join(ZW, name + '.exr'); bpy.ops.render.render(write_still=True); b = bpy.data.images.load(s.render.filepath); b.colorspace_settings.name = 'Non-Color'; w, h = b.size; a = np.empty(w * h * 4, np.float32); b.pixels.foreach_get(a); bpy.data.images.remove(b); return a.reshape(h, w, 4)[..., :3]


def packe(L): L = np.clip(L, 0, 1); return np.where(L <= 0.0031308, 12.92 * L, 1.055 * np.maximum(L, 1e-9) ** (1 / 2.4) - 0.055)
def schreibe(pfad, a, guete):
    """a in 0 bis 1, so wie es in der Datei stehen soll. Zeile 0 ist unten."""
    n, m = a.shape[:2]; a = np.repeat(a[..., None], 3, 2) if a.ndim == 2 else a; b = bpy.data.images.new('aus', m, n, is_data=True); b.pixels.foreach_set(np.concatenate([a, np.ones((n, m, 1))], 2).astype(np.float32).ravel()); s = bpy.context.scene; s.render.image_settings.file_format = 'WEBP'; s.render.image_settings.color_mode = 'RGB'; s.render.image_settings.quality = guete; s.render.image_settings.color_depth = '8'
    b.filepath_raw = pfad; b.file_format = 'WEBP'; b.save(filepath=pfad, quality=guete); bpy.data.images.remove(b); s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_depth = '32'; print(os.path.basename(pfad), round(os.path.getsize(pfad) / 1e3), 'kB')


HELL = 0.62                                                # So viel vom gerechneten Licht steht in der Datei als 1. Das Spiel teilt wieder dadurch (hell im Kopf der .bin)
def ecken_licht(o, D, C):
    """Licht je Eckpunkt mal Farbe. Erst mit allem, dann nur die Sonne. Ecken, die in einem anderen Teil stecken, bekommen kein Licht ab: Sie nehmen das ihrer Nachbarn, sonst liefe Schwarz über das ganze Dreieck."""
    s = bpy.context.scene; me = o.data; r = []
    for name, k in (('alles', dict()), ('sonne', dict(himmel=False))):
        licht(**k); a = me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = a; me.attributes.active_color_name = name
        for q in bpy.context.selected_objects: q.select_set(False)
        o.select_set(True); bpy.context.view_layer.objects.active = o; s.render.bake.target = 'VERTEX_COLORS'; s.render.bake.use_pass_direct = s.render.bake.use_pass_indirect = True; s.render.bake.use_pass_color = False; bpy.ops.object.bake(type='DIFFUSE', target='VERTEX_COLORS', use_clear=True); a = me.color_attributes[name]; x = np.empty(len(me.vertices) * 4, np.float32); a.data.foreach_get('color', x); r.append(x.reshape(-1, 4)[:, :3])
    licht(); K = np.concatenate([D[:, [0, 1]], D[:, [1, 2]], D[:, [2, 0]]]); K = np.concatenate([K, K[:, ::-1]]); zu = r[0].sum(-1) < 0.10; print('  verdeckte Ecken', round(float(zu.mean()) * 100), '%')
    for _ in range(3):
        gut = ~zu[K[:, 1]] & zu[K[:, 0]]; a, b = K[gut].T; n = np.bincount(a, minlength=len(C)); neu = n > 0
        for x in r: x[neu] = 0.55 * np.stack([np.bincount(a, x[b, k], minlength=len(C)) for k in range(3)], 1)[neu] / n[neu, None]
        zu &= ~neu
    return [x * C for x in r]


def anteil(alles, sonne): return np.clip(sonne.sum(-1) / np.maximum(alles.sum(-1), 1e-4), 0, 1)


def baue(art):
    t0 = time.time(); n = 1920; s, h, c, sand, st = szene(art, n, 96); s.render.resolution_x = s.render.resolution_y = 2048; s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'
    k = bpy.data.objects.new('k', bpy.data.cameras.new('k')); s.collection.objects.link(k); k.data.type = 'ORTHO'; k.data.ortho_scale = T; k.location = (T / 2, T / 2, 8); s.camera = k
    for o in s.objects:
        if o.name.startswith('fein') or o.name.startswith('grob'): o.visible_camera = False                                # Die Korallen werfen Schatten, sind von oben aber nicht im Bild
    A = rechnen(art + '_alles'); licht(himmel=False); S = rechnen(art + '_sonne'); licht(); print('Boden hell:', [round(float(np.quantile(A, q)), 2) for q in (0.02, 0.5, 0.98)], round(time.time() - t0), 's')
    schreibe(os.path.join(AUS, f'riff-{art}.webp'), packe(A * HELL), 84); schreibe(os.path.join(AUS, f'riff-{art}-sonne.webp'), anteil(A, S).reshape(1024, 2, 1024, 2).mean((1, 3)), 70)
    g = 512; f = np.arange(g) * n / g; H = np.stack([h[(f + q).astype(int)][:, (f + p).astype(int)] for q in (0, 1, 2) for p in (0, 1, 2)]).mean(0); lo, hi = float(H.min()), float(H.max()); kopf = dict(art=art, kachel=T, hell=HELL, hoehe=[g, round(lo, 4), round(hi, 4)], ketten=KETTEN, stufen=[]); blob = [np.round((H - lo) / (hi - lo) * 255).astype(np.uint8).tobytes()]
    s.cycles.use_denoising = False; s.cycles.samples = 160
    for name in st:
        o, V, D, M, C = st[name]
        for q in s.objects:
            if q.name.startswith('fein') or q.name.startswith('grob'): q.hide_render = not (q is o or q.get('ring') == 'fein')
        al, so = ecken_licht(o, D, C); print(name, 'Licht', [round(float(np.quantile(al, q)), 2) for q in (0.02, 0.5, 0.98)], round(time.time() - t0), 's')
        # In Stücke teilen, jedes mit eigenen Punkten. Ein Stück darf über seine Grenze ragen, denn ganze Dreiecke bleiben beisammen
        mitte = V[D].mean(1); stueck = (np.floor(mitte[:, 1] / T * KETTEN).astype(int) % KETTEN) * KETTEN + np.floor(mitte[:, 0] / T * KETTEN).astype(int) % KETTEN; teile = []; P, Q, I = [], [], []; v0 = i0 = 0
        for k in range(KETTEN * KETTEN):
            d = D[stueck == k]; p, neu = np.unique(d, return_inverse=True); neu = neu.reshape(-1, 3); assert len(p) < 65536; P.append(p); I.append(neu.astype(np.uint16).ravel()); teile.append([v0, len(p), i0, neu.size, round(float(V[p, 2].max()) if len(p) else 0, 3)]); v0 += len(p); i0 += neu.size
        p = np.concatenate(P); lage = V[p]; xyz = np.round(np.stack([(lage[:, 0] / T + 0.25) / 1.5, (lage[:, 1] / T + 0.25) / 1.5, (lage[:, 2] + 1) / 3], 1).clip(0, 1) * 65535).astype(np.uint16); farbe = np.round(np.concatenate([packe(al[p] * HELL), anteil(al[p], so[p])[:, None]], 1) * 255).astype(np.uint8); i = np.concatenate(I)
        kopf['stufen'].append(dict(punkte=len(p), ecken=len(i), teile=teile)); m = M[p].astype(np.uint8); blob += [xyz.tobytes(), farbe.tobytes(), i.tobytes(), m.tobytes()]
        if len(blob[-2]) % 4: blob[-2] += b'\0' * (4 - len(blob[-2]) % 4)
        if len(blob[-1]) % 4: blob[-1] += b'\0' * (4 - len(blob[-1]) % 4)
        if len(blob[-4]) % 4: blob[-4] += b'\0' * (4 - len(blob[-4]) % 4)
    j = json.dumps(kopf, separators=(',', ':')).encode(); j += b' ' * (-(len(j) + 4) % 4); p = os.path.join(AUS, f'riff-{art}.bin'); open(p, 'wb').write(gzip.compress(struct.pack('<I', len(j)) + j + b''.join(blob), 9, mtime=0)); print(os.path.basename(p), round(os.path.getsize(p) / 1e3), 'kB, fertig nach', round(time.time() - t0), 's')


def probe(art):
    """Schnelles Bild aus der Sicht eines Tauchers, ohne Wasser dazwischen."""
    s, h, *_ = szene(art, 1920, 48); s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'; k = bpy.data.objects.new('k', bpy.data.cameras.new('k')); s.collection.objects.link(k); k.data.angle = math.radians(88); k.location = (2.0, 1.0, float(h.max()) + 0.85); k.rotation_euler = (math.radians(62), 0, math.radians(-25)); s.camera = k; s.render.resolution_x, s.render.resolution_y = 1280, 800
    s.view_settings.exposure = -0.6; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_depth = '8'; s.render.filepath = os.path.join(ZW, f'probe_{art}.png'); bpy.ops.render.render(write_still=True)


def netz(n=512, strahlen=5_000_000):
    """Lichtnetz: Lichtstrahlen fallen durch eine wellige Oberfläche und sammeln sich am Boden zu hellen Linien. Kachelbar, eine Kachel sind 3 m."""
    rng = np.random.default_rng(3); L = 3.0; h = rauschen(1024, rng, 2, 11, 1.9); f = np.fft.fftfreq(1024) * 1024 * 2 * np.pi / L; H = np.fft.fft2(h); gx, gy = [np.fft.ifft2(1j * k * H).real for k in np.meshgrid(f, f)]; k = 0.155 / np.sqrt((gx ** 2 + gy ** 2).mean()); q = rng.random((strahlen, 2)) * 1024; i, j = q[:, 1].astype(int) % 1024, q[:, 0].astype(int) % 1024
    x, y = q[:, 0] / 1024 * L - gx[i, j] * k * 1.05, q[:, 1] / 1024 * L - gy[i, j] * k * 1.05; b, *_ = np.histogram2d(y % L, x % L, bins=n, range=((0, L), (0, L))); b = b / b.mean(); F2 = np.fft.fft2(b); r = np.hypot(*np.meshgrid(*[np.fft.fftfreq(n)] * 2)); b = np.fft.ifft2(F2 * np.exp(-2 * (np.pi * r * 0.75) ** 2)).real; print('Lichtnetz', [round(float(np.quantile(b, q)), 2) for q in (0.02, 0.5, 0.9, 0.99)]); schreibe(os.path.join(AUS, 'riff-netz.webp'), np.clip(b / 4, 0, 1) ** 0.5, 80)


if ARG[0] == 'probe': [probe(a) for a in ARG[1:]]
else:
    for a in ARG: leer(1) if a == 'netz' else None; netz() if a == 'netz' else baue(a)
