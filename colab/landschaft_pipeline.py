# Strand, Häuser und Berge von Pipeline fürs Spiel: SPOT=pipeline python colab/landschaft_pipeline.py  ->  public/pipeline-land.bin
# und daten/pipeline/licht.npy, daraus macht kueste/bauen.py public/pipeline-boden.webp. Vorher müssen kueste/bauen.py -- baeume und kueste/strand.py gelaufen sein.
# Das Höhennetz ist wie in landschaft.py (Saint-Leu), Häuser und Bäume haben mehr Angaben (fassung 2 im Kopf, siehe leseLand in src/land.js).
#
# Gemessen (Laserpunkte 2013, siehe kronen.py): Orte, Höhen und Breiten von Bäumen und Hecken bis etwa 600 m vom Strand, Traufe und First der
# Häuser, Dächer, die in der Karte fehlen, die Grenze zwischen Sand und Bewuchs. Gerechnet: Schatten und Licht am Boden, was vom Wasser aus zu sehen ist.
# Gemessen: Geländehöhe, nah aus dem Laserraster (1 m), dann aus CUDEM (3 m), beide ohne Häuser und Bäume, fern aus
# Copernicus GLO-30 (30 m, mit Bäumen und Häusern). Von Hand kartiert: Umrisse der Häuser aus OpenStreetMap.
# Geschätzt: Leute, Schirme und Rettungsturm am Strand, Pflanzenarten, Fassaden, alle Farben, der Wald am Hang (Dichte nach dem Unterschied zwischen Copernicus und CUDEM), Haushöhen außerhalb des Lasers.
import glob, json, math, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boden import MESS, bilinear
from boden_pipeline import SPOT_X, SPOT_Y, aus
from kronen import ECKE, KASUARINE, LAUB_A, LAUB_B, LAUB_C, LAUB_D, NX, NY, PALME_B, daecher, dachform, duenenhecke, himmel, in_haus, kronen, leitungen, oberflaeche, schatten, weich
from landschaft import RINGE, SCHRITT
from raster import geotiff
from spots import DATEN, NAME, WURZEL, nach_grad, nach_utm

MITTE = (1910.0, 2090.0)                                       # Mittelpunkt des Netzes: im Wasser an der Riffspitze
VON, BIS = 25.0, 278.0                                         # Himmelsrichtungen in Grad: von Sunset Beach bis zur Kaʻena-Spitze
DUENE, BREIT = 3.6, 110.0                                      # Sand ist alles, was vom Wasser aus tiefer liegt als der Fuß der Düne, höchstens so weit. Gemessen ist die Form, geschätzt diese Grenze
# Farbe nach Höhenlage: Gärten am Strand, bewaldeter Hang, Hochfläche, oben Bergwald
STUFEN = [[0, [0.15, 0.185, 0.075]], [25, [0.11, 0.165, 0.055]], [90, [0.065, 0.125, 0.04]], [250, [0.12, 0.165, 0.065]], [500, [0.06, 0.115, 0.045]], [900, [0.045, 0.09, 0.04]], [1300, [0.05, 0.085, 0.045]]]


def haeuser(hoehe, rng):
    """Umrisse aus OpenStreetMap als Rechtecke: Ost, Nord, Länge, Breite, Drehung ab Nord, Höhe."""
    p = os.path.join(DATEN, 'osm', 'haeuser.json')
    if not os.path.exists(p): print('Keine Häuser: daten/pipeline/osm/haeuser.json fehlt'); return np.zeros((0, 6))
    o = []
    for w in json.load(open(p, encoding='utf8'))['elements']:
        g = w.get('geometry') or []
        if len(g) < 4: continue
        e, n = nach_utm(np.array([q['lon'] for q in g[:-1]]), np.array([q['lat'] for q in g[:-1]])); q = np.stack([n, e], 1); u = np.roll(q, -1, 0) - q; k = u[np.argmax((u ** 2).sum(1))]; k = k / np.hypot(*k)      # längste Wand gibt die Richtung
        a, b = q @ k, q @ np.array([-k[1], k[0]]); l, br = np.ptp(a), np.ptp(b); m = (a.max() + a.min()) / 2 * k + (b.max() + b.min()) / 2 * np.array([-k[1], k[0]])
        if br > l: l, br, k = br, l, np.array([-k[1], k[0]])
        if l < 4 or br < 3 or l > 70: continue
        t = w.get('tags', {}); zahl = lambda s: float(s.split()[0]) if s and s.split()[0].replace('.', '', 1).isdigit() else None; h, s = zahl(t.get('height')), zahl(t.get('building:levels'))
        o.append((m[1], m[0], l, br, math.atan2(k[1], k[0]), h or (3.1 * s if s else (3.2 if l * br < 90 else 5.2) + rng.uniform(0, 1.4))))
    return np.array(o)


SONNE = (22.4, 232.4)                                          # Höhe und Himmelsrichtung wie in SPOTS (src/spot.js)
LICHT, HIMMEL = np.array([2.1, 1.75, 1.32]), np.array([0.30, 0.36, 0.46])      # wie licht() in src/land.js


def zu_sehen(e, n, oben, top, hoehe, fern_top):
    """Was sieht man vom Wasser aus? Blick von 16 Stellen in 6 m Höhe, so hoch steigt etwa die Drohne. top: Gelände mit Bewuchs im Laserausschnitt."""
    sehen = np.zeros(len(e), bool); s = np.r_[np.arange(12, 700, 2.0), 700 * 1.012 ** np.arange(125)]
    for r, w in [(0, 0)] + [(q, a) for q in (110, 215) for a in np.radians(np.arange(0, 360, 45) + q)]:
        x, y = MITTE[0] + r * math.sin(w), MITTE[1] + r * math.cos(w)
        if hoehe(np.array([x]), np.array([y]))[0] > -0.3: continue
        az = np.radians(np.arange(0, 360, 0.4)); S, A = np.meshgrid(s, az, indexing='ij'); X, Y = x + S * np.sin(A), y + S * np.cos(A); i, j = (Y - ECKE[1]).astype(int), (X - ECKE[0]).astype(int); da = (i >= 0) & (i < NY) & (j >= 0) & (j < NX)
        T = np.where(da, top[np.clip(i, 0, NY - 1), np.clip(j, 0, NX - 1)], fern_top(X, Y)) - S * S * 0.87 / 12742000; H = np.maximum.accumulate((T - 6) / S, 0)      # Horizont bis zu jeder Entfernung
        d, a = np.hypot(e - x, n - y), np.arctan2(e - x, n - y) % (2 * math.pi); k, l = np.clip(np.searchsorted(s, d - 5) - 1, 0, len(s) - 1), np.round(a / math.radians(0.4)).astype(int) % len(az); sehen |= (oben - d * d * 0.87 / 12742000 - 6) / d > np.minimum(np.minimum(H[k, l], H[k, (l + 1) % len(az)]), H[k, l - 1]) - 0.0005
    return sehen


def sonne_an(e, n, z, rad, top, weit=90):
    """Wie viel Sonne kommt an einer Stelle in der Höhe z an? Ohne die eigene Krone (rad)."""
    a, r = math.radians(SONNE[0]), math.radians(SONNE[1]); zu = np.zeros(len(e))
    for s in np.arange(1.0, weit, 1.0): i, j = (n + s * math.cos(r) - ECKE[1]).astype(int), (e + s * math.sin(r) - ECKE[0]).astype(int); da = (i >= 0) & (i < NY) & (j >= 0) & (j < NX) & (s > rad); t = np.where(da, top[np.clip(i, 0, NY - 1), np.clip(j, 0, NX - 1)], -99); zu = np.maximum(zu, np.clip((t - z - s * math.tan(a)) / 2.5, 0, 1))
    return 1 - 0.72 * zu                                       # Kronen sind löchrig, etwas Sonne kommt immer durch


TURM = 122.0                                                   # Meter entlang des Strands ab der Mitte: vor den Toilettenhäuschen des Ehukai Beach Park, die in der Karte stehen
# Leben am Strand, alles geschätzt: Mitte der Gruppe entlang des Strands in Metern, wie viele Leute, wie viele Schirme, Bretter im Sand
GRUPPEN = [(-176, 3, 1, 0), (-118, 5, 1, 0), (-62, 6, 1, 1), (-16, 11, 1, 1), (22, 9, 2, 0), (58, 6, 1, 1), (92, 5, 1, 0), (TURM - 9, 4, 1, 1), (176, 4, 1, 0)]
STEHT, SITZT, FOTO, GEHT, RETTER, SCHIRME, BRETTER = (0, 1, 2, 3, 6, 9, 10), (7, 8), (4, 5), 11, 12, (13, 14), 15      # Spalten der Tafel aus kueste/strand.py


def strandleben(boden, sand, sonnig, rng):
    """Wer wo am Strand steht: Ost, Nord ab MITTE und Spalte der Tafel. Dazu der Rettungsturm (Ost, Nord). Nur auf trockenem Sand in der Sonne, niemand steht im anderen."""
    a, b = [np.array([math.sin(math.radians(w)), math.cos(math.radians(w))]) for w in (40, 130)]; d = np.arange(40, 330, 0.5); o = []
    def ort(t, tief):      # tief: Meter ab der Wasserlinie landeinwärts
        q = np.array(MITTE) + a * t + b * d[:, None]; i, j = (q[:, 1] - ECKE[1]).astype(int), (q[:, 0] - ECKE[0]).astype(int); h = boden[i, j]; w = np.nonzero(h > 0.5)[0]; k = min(w[0] + int(tief * 2), len(d) - 1); return q[k] - MITTE, h[k], sand[i[k], j[k]] and sonnig[i[k], j[k]] > 0.6
    def andere(t, tief, wahl):      # nicht zweimal dieselbe Person nebeneinander
        p = ort(t, tief)[0]; nah = {q[2] for q in o if np.hypot(*(p - q[:2])) < 22}; frei = [a for a in wahl if a not in nah] or [a for a in STEHT if a not in nah] or list(wahl); return int(rng.choice(frei))
    def stelle(t, tief, art, abstand=1.1):
        for _ in range(30):
            p, h, gut = ort(t, tief)
            if gut and h > (0.9 if art == GEHT else 1.5) and all(np.hypot(*(p - q[:2])) > max(abstand, q[3]) for q in o): o.append((*p, art, abstand)); return True
            t += rng.normal(0, 2); tief += rng.normal(0, 1.5)
        return False
    turm = ort(TURM, 24)[0]; o.append((*turm, -1, 4.5)); stelle(TURM - 3.5, 15, RETTER)
    for t0, leute, schirme, bretter in GRUPPEN:
        for _ in range(schirme):
            t, tief = t0 + rng.normal(0, 9), rng.uniform(15, 27); t2 = t + rng.choice([-2.6, 2.6])
            if stelle(t, tief, andere(t, tief, SCHIRME), 2.2) and rng.random() < 0.8: stelle(t2, tief - 1.5, andere(t2, tief, SITZT)); leute -= 1
        for _ in range(bretter): stelle(t0 + rng.normal(0, 8), rng.uniform(17, 26), BRETTER, 2.0)
        while leute > 0:
            m = min(leute, int(rng.choice([1, 2, 3], p=[0.4, 0.4, 0.2]))); t = t0 + rng.normal(0, 13); wer = rng.random(); tief = rng.uniform(9, 14) if wer < 0.28 else rng.uniform(10, 26)
            for q in range(m): x = t + q * rng.uniform(1.2, 2.0); stelle(x, tief + rng.normal(0, 0.7), andere(x, tief, FOTO if wer < 0.28 else SITZT if wer < 0.48 else STEHT))
            leute -= m
    for t in (-88, 37, 148): stelle(t, 4.5, GEHT)
    return np.array([q[:3] for q in o if q[2] >= 0]), turm


def lichtkarte(boden, h, s, sand, wald, rng):
    """Farbe mal Licht am Boden, 1 m je Punkt, linear. Zeile 0 ist Norden."""
    gy, gx = np.gradient(weich(boden, 0.7)); l = np.sqrt(1 + gx ** 2 + gy ** 2); a, r = math.radians(SONNE[0]), math.radians(SONNE[1]); d = np.clip((-gx * math.sin(r) * math.cos(a) - gy * math.cos(r) * math.cos(a) + math.sin(a)) / l, 0, None)
    f1, f2 = [(lambda q: q / q.std())(weich(rng.normal(size=boden.shape), k)) for k in (1.6, 9)]; gras = np.array([0.105, 0.135, 0.045]); laub = np.array([0.135, 0.122, 0.066]); c = np.where(wald[..., None], np.array([0.022, 0.032, 0.013]), np.where((h > 1)[..., None], laub, gras)) * (1 + 0.16 * f1 + 0.16 * f2)[..., None]
    w = weich(sand.astype(np.float32), 1.1)[..., None]; c = c * (1 - w) + np.array([0.56, 0.475, 0.345]) * (1 + 0.018 * f1 + 0.03 * f2)[..., None] * w      # Sand vom North Shore: gelblich, grob
    return (c * ((weich(s, 0.6) * d)[..., None] * LICHT + (himmel(boden, h))[..., None] * (0.55 * HIMMEL + 0.45 * HIMMEL.mean()) * 1.15))[::-1]


def bauen():
    rng = np.random.default_rng(5); az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A)
    kacheln = [geotiff(p) for p in sorted(glob.glob(os.path.join(DATEN, 'copernicus', '*.tif')))]; modell = geotiff(glob.glob(os.path.join(DATEN, 'cudem', '*.tif'))[0]); b = np.load(os.path.join(DATEN, 'boden.npz')); z, guete = b['spot'], b['spot_h']
    def cop(e, n):
        r = np.full(np.shape(e), np.nan, np.float32)
        for k in kacheln: v = aus(k, e, n); r = np.where(np.isfinite(r), r, v)
        return np.nan_to_num(r, nan=0.0)
    fern = cop(E, N)
    for f in (0.99, 1.01): v = cop(MITTE[0] + R * f * np.sin(A), MITTE[1] + R * f * np.cos(A)); fern = np.where(R > 3000, np.maximum(fern, 0.5 * (fern + v)), fern)      # Grate nicht zwischen den Ringen verlieren
    def hoehe(e, n, weit=None):
        m = aus(modell, e, n); w = np.clip((9000 - np.hypot(e - MITTE[0], n - MITTE[1])) / 2000, 0, 1) if weit is not None else 1.0; r = np.where(np.isfinite(m), np.nan_to_num(m) * w + (0 if weit is None else weit) * (1 - w), 0 if weit is None else weit)
        innen = (e > SPOT_X[0] + 1) & (e < SPOT_X[1] - 2) & (n > SPOT_Y[0] + 1) & (n < SPOT_Y[1] - 2); return np.where(innen, bilinear(z, np.clip(n - SPOT_Y[0], 0, z.shape[0] - 2), np.clip(e - SPOT_X[0], 0, z.shape[1] - 2)), r)
    H = hoehe(E, N, fern); see = (H < 0) | (fern < 0.6) & (R > 9000); H = np.where(see, np.minimum(H, -0.5), H); H = np.clip(H, -3, None) - R * R * 0.87 / (2 * 6371000)      # Erdkrümmung mit Lichtbrechung
    # Abstand zum Meer in einem 4-m-Raster um den Spot
    X, Y = np.meshgrid(np.arange(600, 4600, 4.0), np.arange(400, 4600, 4.0)); g = hoehe(X, Y); d = np.where(g < 0.1, 0, 99).astype(np.int32)
    for _ in range(99): q = d.copy(); q[1:] = np.minimum(q[1:], d[:-1] + 1); q[:-1] = np.minimum(q[:-1], d[1:] + 1); q[:, 1:] = np.minimum(q[:, 1:], d[:, :-1] + 1); q[:, :-1] = np.minimum(q[:, :-1], d[:, 1:] + 1); d = q
    drin = lambda e, n: (e > 600) & (e < 4590) & (n > 400) & (n < 4590); uf = lambda e, n: np.where(drin(e, n), d[np.clip((n - 400) / 4, 0, d.shape[0] - 1).astype(int), np.clip((e - 600) / 4, 0, d.shape[1] - 1).astype(int)] * 4.0 * 0.8, 400.0)      # 0,8: gezählt wird über Ecken, die Küste läuft schräg
    # Laserausschnitt: Bewuchs und Dächer über dem Boden
    q = (slice(ECKE[1] - SPOT_Y[0], ECKE[1] - SPOT_Y[0] + NY), slice(ECKE[0] - SPOT_X[0], ECKE[0] - SPOT_X[0] + NX)); boden, laser = z[q], guete[q] == MESS; h = leitungen(oberflaeche(boden)); gx, gy = np.meshgrid(np.arange(NX) + ECKE[0] + 0.5, np.arange(NY) + ECKE[1] + 0.5); ufer = uf(gx, gy); da = lambda e, n: (e > ECKE[0] + 8) & (e < ECKE[0] + NX - 8) & (n > ECKE[1] + 8) & (n < ECKE[1] + NY - 8)
    haus = haeuser(hoehe, rng); haus = haus[drin(haus[:, 0], haus[:, 1]) & (uf(haus[:, 0], haus[:, 1]) > 12)]; innen = da(haus[:, 0], haus[:, 1]); karte = haus[innen]; neu = daecher(h, in_haus(karte, 1.0)); nah = np.r_[karte, neu]; form = dachform(nah, h); hier = form[:, 3] > 0
    weg = in_haus(nah, 0.8); hv = np.where(weg >= 0, np.where(h > np.r_[form[:, 1], 0][weg] + 1.6, h, 0), h)      # Äste über einem Dach bleiben Baum
    haus = np.r_[np.c_[nah[:, :5], np.where(hier, form[:, 0], nah[:, 5]), np.where(hier, form[:, 1], nah[:, 5] + 1.4), form[:, 2]], np.c_[haus[~innen][:, :6], haus[~innen][:, 5] + 1.4, np.ones((~innen).sum())]]; hz = hoehe(haus[:, 0], haus[:, 1])
    # Sand: vom Wasser aus alles Offene, bis der Bewuchs anfängt
    offen = (weich(np.where(hv > 1.0, hv, 0), 1.0) < 0.35) & (weg < 0) & (boden < 7.5) & (ufer < BREIT); sand = boden < 0.3
    for _ in range(int(BREIT)): n = sand.copy(); n[1:] |= sand[:-1]; n[:-1] |= sand[1:]; n[:, 1:] |= sand[:, :-1]; n[:, :-1] |= sand[:, 1:]; sand = sand | n & offen
    sandig = lambda e, n, hh: np.where(da(e, n), sand[np.clip(n - ECKE[1], 0, NY - 1).astype(int), np.clip(e - ECKE[0], 0, NX - 1).astype(int)], (uf(e, n) < 14) | (uf(e, n) < BREIT) & (hh < DUENE))
    # Pflanzen: gemessen im Laserausschnitt, dahinter Wald am Hang
    p = kronen(np.where(boden > 0.8, hv, 0), boden, ufer, rng); mitten = weich(sand.astype(np.float32), 4)[(p[:, 1] - ECKE[1]).astype(int), (p[:, 0] - ECKE[0]).astype(int)] > 0.55; p = p[~(sandig(p[:, 0], p[:, 1], 0) & (p[:, 2] < 1.5)) & ~(mitten & (p[:, 2] < 4))];      # niedrige Dinge mitten auf dem Sand sind Leute, Bretter, Treibholz
    gemessen = len(p); p = np.r_[p, duenenhecke(sand, boden, weg, rng)]; vorn = len(p); w = []
    for r0, r1, ab, steil in ((0, 1500, 6.0, 0), (0, 1500, 6.0, 0.42), (1500, 2600, 8.0, 0), (1500, 2600, 8.0, 0.42), (2600, 4200, 12.0, 0)):      # an steilen Hängen doppelt so dicht, sonst sieht man zwischen den Reihen den Boden
        e, n = [v.ravel() + rng.uniform(-0.48, 0.48, v.size) * ab for v in np.meshgrid(np.arange(600, 5200, ab), np.arange(-600, 5200, ab))]; r = np.hypot(e - MITTE[0], n - MITTE[1]); k = (r >= r0) & (r < r1); e, n = e[k], n[k]; i, j = np.clip(n - ECKE[1], 0, NY - 1).astype(int), np.clip(e - ECKE[0], 0, NX - 1).astype(int); hh = hoehe(e, n)
        frei = ~(da(e, n) & (laser[i, j] | (h[i, j] > 0))) & (hh > 1.5) & (uf(e, n) > 30); wuchs = np.clip(cop(e, n) - hh, 0, 14); hang = np.hypot(hoehe(e + 12, n) - hoehe(e - 12, n), hoehe(e, n + 12) - hoehe(e, n - 12)) / 24; dicht = np.where(hang > 0.18, 0.96, np.clip(0.25 + wuchs / 7, 0.25, 0.92)); k = frei & (hang >= steil) & (rng.uniform(size=len(e)) < dicht); e, n, wuchs = e[k], n[k], wuchs[k]; m = len(e)
        hb = np.clip(rng.normal(7.5, 1.9, m) + 0.25 * wuchs, 3.5, 15); w.append(np.stack([e, n, hb, np.maximum(hb * rng.uniform(0.95, 1.5, m), ab * 1.25), rng.choice([LAUB_A, LAUB_B, LAUB_C, LAUB_D, KASUARINE, PALME_B], m, p=[0.18, 0.31, 0.27, 0.19, 0.035, 0.015])], 1))
    p = np.r_[p, np.concatenate(w)]; pz = hoehe(p[:, 0], p[:, 1]); am_hang = np.arange(len(p)) >= vorn
    # Licht am Hang: Neigung zur Sonne und Schatten der Grate, beides aus dem Gelände gerechnet. Die Stämme stecken im Unterholz
    e, n = p[am_hang, 0], p[am_hang, 1]; a, r = math.radians(SONNE[0]), math.radians(SONNE[1]); nx, ny = [(hoehe(e + 14 * u, n + 14 * v) - hoehe(e - 14 * u, n - 14 * v)) / 28 for u, v in ((1, 0), (0, 1))]; neigt = (math.sin(a) - (nx * math.sin(r) + ny * math.cos(r)) * math.cos(a)) / np.sqrt(1 + nx ** 2 + ny ** 2) / math.sin(a); zu = np.zeros(len(e)); z0 = pz[am_hang]
    for t in 14 * 1.16 ** np.arange(27): zu = np.maximum(zu, np.clip((hoehe(e + t * math.sin(r), n + t * math.cos(r)) - z0 - 3 - t * math.tan(a)) / 8, 0, 1))
    lage = np.ones(len(p)); lage[am_hang] = np.clip(0.16 + 0.62 * np.clip(neigt, 0, 1.7), 0, 1) * (1 - 0.75 * zu); pz = pz - np.where(am_hang, 0.27 * p[:, 2], 0)
    if len(haus): frei = np.ones(len(p), bool); aussen = ~da(p[:, 0], p[:, 1]); q = np.nonzero(aussen)[0]; frei[q] = np.concatenate([(np.hypot(p[k, 0][:, None] - haus[None, :, 0], p[k, 1][:, None] - haus[None, :, 1]) > haus[None, :, 2] * 0.5 + 1).all(1) for k in np.array_split(q, len(q) // 3000 + 1)]); p, pz, lage = p[frei], pz[frei], lage[frei]
    # Verdecktes weglassen. Schlanke Palmen und lockere Ränder verdecken nichts, darum zählt nur, was auch 1 m daneben noch hoch ist
    kern = h.copy()
    for y, x in ((0, 1), (0, -1), (1, 0), (-1, 0)): kern = np.minimum(kern, np.roll(h, (y, x), (0, 1)))
    ft = lambda e, n: hoehe(e, n, cop(e, n)); s = zu_sehen(p[:, 0], p[:, 1], pz + p[:, 2], boden + 0.75 * kern, hoehe, ft); alle = len(p); p, pz, lage = p[s], pz[s], lage[s]; s = zu_sehen(haus[:, 0], haus[:, 1], hz + haus[:, 6], boden + 0.6 * kern, hoehe, ft); hauszahl = len(haus); haus, hz = haus[s], hz[s]
    o = np.argsort(np.hypot(p[:, 0] - MITTE[0], p[:, 1] - MITTE[1])); p, pz, lage = p[o], pz[o], lage[o]                    # Nahes zuerst, dann malt die Grafikkarte Verdecktes nicht
    top = boden + h; unten, oben = [lage * sonne_an(p[:, 0], p[:, 1], pz + f * p[:, 2], p[:, 3] * 0.5 + 0.5, top) for f in (0.3, 0.85)]
    wand = [sonne_an(haus[:, 0] + np.sin(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), haus[:, 1] + np.cos(haus[:, 4] + k * math.pi / 2) * (haus[:, 2 + k % 2] / 2 + 1), hz + 0.55 * haus[:, 5], 1.0, top) for k in range(4)] + [sonne_an(haus[:, 0], haus[:, 1], hz + haus[:, 6] + 0.4, haus[:, 2] * 0.5, top)]      # vor jeder Wand und über dem Dach
    ort = np.zeros(E.shape)
    for a in range(len(R)):
        if RINGE[a] < 2600 and len(haus): ort[a] = np.minimum((np.hypot(E[a][:, None] - haus[None, :, 0], N[a][:, None] - haus[None, :, 1]) < 45).sum(1) / 9, 1)
    sonnig = schatten(boden, h, SONNE); leute, turm = strandleben(boden, sand, sonnig, np.random.default_rng(12)); ht = h.copy(); i, j = int(turm[1] + MITTE[1] - ECKE[1]), int(turm[0] + MITTE[0] - ECKE[0]); ht[i - 1:i + 2, j - 1:j + 2] = 4.6      # der Turm wirft Schatten in die Bodenkarte, die Leute zeichnet das Spiel
    licht = lichtkarte(boden, hv, schatten(boden, ht, SONNE), sand, ~laser & (h <= 0) & (boden > 8), rng); info = dict(gipfel=float(H.max()), gemessen=gemessen, pflanzen=f'{len(p)} von {alle}', haeuser=f'{len(haus)} von {hauszahl}', nur_im_laser=len(neu), arten=np.bincount(p[:, 4].astype(int), minlength=16).tolist(), leute=len(leute))
    return leute, turm, H, ort, np.where(sandig(E, N, H), 5, 60), haus, hz, wand, p, pz, unten, oben, licht, info          # das Spiel färbt Abstände unter 8 m als Sand, ab 20 m nicht mehr


if __name__ == '__main__':
    assert NAME == 'pipeline', 'bitte mit SPOT=pipeline aufrufen'; sys.stdout.reconfigure(encoding='utf8'); leute, turm, H, ort, ufer, haus, hz, wand, p, pz, unten, oben, licht, info = bauen(); print(info, len(RINGE), 'Ringe x', H.shape[1], 'Richtungen')
    r = lambda a, k=1: np.round(np.asarray(a) * k).astype(np.int16); blob = [np.where(H < 3000, np.round(H * 10), 0).astype(np.int16).tobytes()]
    blob += [np.stack([r(haus[:, 0] - MITTE[0], 4), r(haus[:, 1] - MITTE[1], 4), r(hz, 10), r(haus[:, 2], 10), r(haus[:, 3], 10), r(haus[:, 4], 1000), r(haus[:, 5], 10), r(haus[:, 6], 10), r(haus[:, 7] + sum(np.round(w * 7) * 2 ** (1 + 3 * i) for i, w in enumerate(wand[:4]))), r(wand[4], 100)], 1).tobytes()]      # Walm und Sonne vor den vier Wänden (je 0 bis 7) in einer Zahl
    blob += [np.stack([r(p[:, 0] - MITTE[0], 4), r(p[:, 1] - MITTE[1], 4), r(pz, 10), r(p[:, 2], 10), r(p[:, 3], 10), r(p[:, 4] % 8 + 2048 * (p[:, 4] // 8) + 8 * np.round(unten * 15) + 128 * np.round(oben * 15))], 1).tobytes()]      # Art (drei Bit unten, das vierte oben), Sonne unten und oben in einer Zahl
    blob += [np.round(ort * 255).astype(np.uint8).tobytes(), np.clip(ufer, 0, 255).astype(np.uint8).tobytes()]
    k = json.dumps(dict(fassung=2, mitte=MITTE, von=VON, schritt=SCHRITT, ringe=[round(float(a), 1) for a in RINGE], richtungen=H.shape[1], haeuser=len(haus), baeume=len(p), stufen=STUFEN, sand=5.0, tafel=json.load(open(os.path.join(WURZEL, 'daten', 'kueste', 'zwischen', 'baeume.json'))), boden=dict(ecke=ECKE, breite=2048),
                        strand=dict(json.load(open(os.path.join(WURZEL, 'daten', 'kueste', 'zwischen', 'strand.json'))), orte=[[round(float(e), 2), round(float(n), 2), int(a)] for e, n, a in leute], turm=[round(float(v), 2) for v in turm]),
                        quelle='Gelände, Bäume und Dächer: USACE/NOAA Laser 2013, NOAA NCEI CUDEM 2021 und Copernicus GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, bereitgestellt durch COPERNICUS, EU und ESA). Häuser: © OpenStreetMap-Mitwirkende, ODbL. Oberflächen: Poly Haven, CC0'), ensure_ascii=False).encode(); k += b' ' * (-(len(k) + 4) % 4)
    ziel = os.path.join(WURZEL, 'public', 'pipeline-land.bin'); open(ziel, 'wb').write(struct.pack('<I', len(k)) + k + b''.join(blob)); print(round(os.path.getsize(ziel) / 1e3), 'kB')
    q = np.zeros((2048, 2048, 3), np.float32); q[2048 - NY:, :NX] = licht; q[:2048 - NY, :NX] = licht[:1]; q[:, NX:] = q[:, NX - 1:NX]; np.save(os.path.join(DATEN, 'licht.npy'), q.astype(np.float16))      # unten links sitzt die Südwestecke
