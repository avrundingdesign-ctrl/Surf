# Pflanzen, Hauswände und Dächer für die Küste von Hossegor. Nutzt die Werkzeuge aus bauen.py (Küste von Pipeline), nur die Arten und Fassaden sind andere.
#   /Applications/Blender.app/Contents/MacOS/Blender --background --disable-autoexec --python kueste/hossegor.py -- baeume haeuser boden
#   … -- probe kiefer_a strandhafer     rechnet nur diese Pflanzen und legt die Tafel nach daten/hossegor/zwischen/probe.png
# Solange bauen.py noch nicht im selben Ordner liegt: KUESTE=/Pfad/zum/Ordner davor.
# Schreibt public/hossegor-baeume.webp, hossegor-haeuser.webp und aus daten/hossegor/licht.npy (colab/landschaft_hossegor.py) hossegor-boden.webp.
#
# Alles hier ist geschätzt: welche Pflanzen dort wachsen (Strandkiefer, Eiche, Tamariske, Strandhafer) und wie die Häuser im Ort aussehen (heller Putz,
# farbiges Holz, rote Ziegel). Nichts ist nach einem Foto eines bestimmten Hauses gebaut. Gemessen sind Orte und Höhen, siehe colab/landschaft_hossegor.py.
import json, math, os, random, sys, time
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); sys.dont_write_bytecode = True; sys.path.insert(0, os.environ.get('KUESTE') or HIER)
import bauen as K
import bpy
from mathutils import Vector
from bauen import Netz, Wand, aeste, blaetter, busch, haufen, laub, speichere, stoff
D = os.path.join(WURZEL, 'daten', 'hossegor'); K.ZW = os.path.join(D, 'zwischen'); os.makedirs(K.ZW, exist_ok=True)


def nadeln(n, rng, ballen, dichte, lang=0.30, je=13):
    """Kiefernkrone: Büschel langer Nadeln, die von Zweigspitzen nach außen und oben stehen, innen ein dunkler Kern."""
    blaetter(n, rng, ballen, 5, (0.16, 0.05, 4), kern=0.55)
    for m, r in ballen:
        m, r = Vector(m), Vector(r); fl = 4 * math.pi * (r.x * r.y + r.x * r.z + r.y * r.z) / 3
        for _ in range(int(fl * dichte)):
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0.35, 0.9))).normalized(); c = m + Vector((d.x * r.x, d.y * r.y, d.z * r.z)) * rng.uniform(0.72, 1.08); auf = (d + Vector((0, 0, 0.7))).normalized(); u = auf.orthogonal().normalized(); w = auf.cross(u); f = min(1, max(0, 0.5 + 0.3 * d.z + rng.uniform(-0.3, 0.3)))
            for k in range(je): x = k * 2.4 + rng.random(); s = (auf * rng.uniform(0.35, 1.2) + (u * math.cos(x) + w * math.sin(x)) * 0.8).normalized(); q = s.orthogonal().normalized() * 0.011; e = c + s * lang * rng.uniform(0.7, 1.15); n.vier(c - q, c + q, e + q * 0.4, e - q * 0.4, 1, f)


KIEFER = lambda: [stoff('borke', (0.165, 0.098, 0.068), 0.9, streu=0.25), stoff('nadel', (0.050, 0.079, 0.026), 0.5, 0.18, 0.35, 0.24), stoff('kern', (0.020, 0.028, 0.012), 0.9, streu=0.2)]


def kiefer(rng, hoehe, krone, halb, zahl, schief=0.8):
    """Strandkiefer: hoher, kahler, leicht gebogener Stamm mit rötlicher Borke, oben ein lockerer Schirm aus Wolken von Nadeln."""
    n = Netz(); a = rng.uniform(0, 6.3); P = [Vector((schief * (i / 14) ** 1.6 * math.cos(a) + 0.12 * math.sin(i * 0.9), schief * (i / 14) ** 1.6 * math.sin(a), hoehe * 0.86 * i / 14)) for i in range(15)]; n.rohr(P, [0.27 * (1 - 0.62 * i / 14) + (0.10 if i == 0 else 0) for i in range(15)], 0, 9, lambda i: rng.random())
    top = P[-1]; b = haufen(rng, zahl, (top.x, top.y, hoehe - krone * 0.52), (halb, halb * 0.85, krone * 0.42), 0.95, 0.62, 0.52, -0.75)
    for m, r in b: m = Vector(m); s = P[min(14, max(6, int((m.z - 0.18 * (m - top).length) / hoehe * 0.98 / 0.86 * 14)))]; k = s.lerp(m, 0.55) + Vector((0, 0, 0.10 * (m - s).length)); n.rohr([s, k, m], [0.10, 0.06, 0.02], 0, 5, lambda i: rng.random())
    for i in range(7): z = rng.uniform(0.35, 0.62) * hoehe; w = rng.uniform(0, 6.3); s = P[int(z / hoehe / 0.86 * 14)]; n.rohr([s, s + Vector((math.cos(w), math.sin(w), 0.15)) * rng.uniform(0.3, 1.1)], [0.035, 0.012], 0, 4)      # abgebrochene Äste
    nadeln(n, rng, b, 26); return n.objekt('kiefer', KIEFER())


def jung(rng):
    """Junge Kiefer, 7 m: bis weit hinunter grün, unregelmäßiger Kegel."""
    n = Netz(); P = [Vector((0.15 * math.sin(i * 0.7), 0, 6.6 * i / 9)) for i in range(10)]; n.rohr(P, [0.14 * (1 - i / 10) + 0.015 for i in range(10)], 0, 7, lambda i: rng.random()); b = []
    for i in range(24): t = (i + rng.random()) / 24; z = 1.0 + 5.7 * t; R = 1.9 * (1 - t) ** 0.7 + 0.25; w = i * 2.4 + rng.uniform(-0.3, 0.3); g = 0.62 * (1 - 0.45 * t) * rng.uniform(0.8, 1.2); b.append(((R * 0.75 * math.cos(w), R * 0.75 * math.sin(w), z), (g * 1.15, g, g * 0.75)))
    nadeln(n, rng, b, 34, 0.24); return n.objekt('jung', KIEFER())


def eiche(rng):
    """Kork- oder Steineiche: knorriger Stamm, dichte graugrüne Krone aus kleinen Blättern."""
    n = Netz(); b = haufen(rng, 34, (0.2, 0, 4.9), (3.1, 2.8, 2.1), 1.10, 0.82, 0.42, -0.62); aeste(n, rng, [(0, 0, 0), (0.2, 0.1, 0.9), (0.05, 0, 1.9), (0.25, 0, 2.7)], b, 0.27); blaetter(n, rng, b, 46, (0.10, 0.048, 6), kern=0.68)
    f = (0.060, 0.078, 0.034); return n.objekt('eiche', [stoff('rinde', (0.15, 0.125, 0.10), 0.95, streu=0.25), stoff('blatt', f, 0.5, 0.18, 0.35, 0.26), stoff('kern', tuple(0.36 * x for x in f), 0.9, streu=0.2)])


def tamariske(rng):
    """Tamariske: mehrere schiefe Stämme, graugrüne federige Zweige, vom Wind nach einer Seite gekämmt."""
    n = Netz()
    for i in range(130):
        w = rng.gauss(0.35, 0.75); q = rng.gauss(0, 0.5); l = rng.uniform(1.7, 3.6); d = Vector((math.sin(w), q * 0.6, abs(math.cos(w)) + 0.25)).normalized(); p = Vector((rng.uniform(-0.5, 0.5), rng.uniform(-0.3, 0.3), rng.uniform(0, 0.3))); P = [p]
        for k in range(8): d = (d + Vector((0.05, 0, -0.035 * k))).normalized(); p = p + d * l / 8; P.append(p)
        n.rohr(P, [0.030 * (1 - k / 9) + 0.004 for k in range(9)], 0, 4); ton = rng.uniform(0.1, 0.9)
        for _ in range(95):
            t = rng.uniform(0.25, 1) * 7.99; a = P[int(t)].lerp(P[int(t) + 1], t % 1); s = Vector((rng.gauss(0.25, 0.6), rng.gauss(0, 0.6), rng.gauss(0.15, 0.55))).normalized(); q = s.orthogonal().normalized() * 0.013; e = a + s * rng.uniform(0.14, 0.38); n.vier(a - q, a + q, e + q * 0.5, e - q * 0.5, 1, min(1, max(0, ton + rng.uniform(-0.2, 0.2))))
    return n.objekt('tamariske', [stoff('rinde', (0.14, 0.10, 0.08), 0.9), stoff('blatt', (0.105, 0.130, 0.068), 0.6, 0.25, 0.25, 0.24)])


def strandhafer(rng):
    """Ein Horst Strandhafer: lange, übergebogene Halme, in der Mitte hoch, am Rand niedrig und locker. Unten strohgelb, oben graugrün."""
    n = Netz()
    for x, y, g, zahl in ((0, 0, 1.0, 520), (-0.42, 0.1, 0.72, 230), (0.50, -0.05, 0.62, 200), (0.16, 0.25, 0.85, 220), (0.86, 0.1, 0.36, 70), (-0.80, -0.1, 0.42, 80)):
        for _ in range(zahl):
            w = rng.uniform(0, 6.3); h = Vector((math.cos(w), math.sin(w), 0)); neig = abs(rng.gauss(0, 0.50)); l = g * rng.uniform(0.45, 1.15); p = Vector((x, y, 0)) + h * abs(rng.gauss(0, 0.13)) * (0.6 + g); d = (h * math.sin(neig) + Vector((0.18, 0, math.cos(neig)))).normalized(); tot = rng.random() < 0.38; q = Vector((-h.y, h.x, 0)) * 0.0062; f = rng.random()
            for k in range(4): e = p + d * l / 4; n.vier(p - q * (1 - k / 5), p + q * (1 - k / 5), e + q * (1 - (k + 1) / 5), e - q * (1 - (k + 1) / 5), 1 if tot or k == 0 else 0, f); p = e; d = (d + Vector((h.x * 0.20, h.y * 0.20, -0.22))).normalized()
    return n.objekt('strandhafer', [stoff('halm', (0.150, 0.170, 0.075), 0.55, 0.28, 0.35, 0.25), stoff('stroh', (0.34, 0.27, 0.15), 0.7, 0.2, 0.25, 0.22)])


PFLANZEN = {      # Reihenfolge = Spalte in der Tafel und Art in hossegor-land.bin (colab/landschaft_hossegor.py)
    'kiefer_a': lambda r: kiefer(r, 17.0, 7.2, 4.3, 32), 'kiefer_b': lambda r: kiefer(r, 13.5, 5.6, 3.7, 24, 1.6), 'kiefer_c': jung, 'eiche': eiche,
    'laub': lambda r: laub(random.Random(23), 2), 'tamariske': tamariske, 'strandhafer': strandhafer, 'gestruepp': lambda r: busch(r, 1)}


def waende():
    """Acht Wandstücke, Reihenfolge wie in Pipeline: 0 bis 3 Fassaden, 4 und 5 Seeseite, 6 Erdgeschoss offen, 7 Giebel."""
    R = random.Random(5); putz, putz2, rot, gruen, blau = (0.76, 0.74, 0.69), (0.70, 0.63, 0.50), (0.27, 0.035, 0.030), (0.045, 0.13, 0.085), (0.07, 0.16, 0.24)
    def flach(w, y=0.0): w.kasten(0, 12, y, y + 0.05, 0, 3, 0, 0.5)
    def laeden(w, x0, x1, z0, z1, y=0.0):      # Fenster mit aufgeklappten Klappläden
        w.fenster(x0, x1, z0, z1, y=y, teile=2, rahmen=0.06); b = (x1 - x0) / 2
        for a in (x0 - b - 0.06, x1 + 0.06):
            w.kasten(a, a + b, y - 0.06, y - 0.02, z0 - 0.04, z1 + 0.04, 1, 0.45)
            for k in range(int((z1 - z0) / 0.09)): w.kasten(a + 0.05, a + b - 0.05, y - 0.068, y - 0.06, z0 + k * 0.09, z0 + k * 0.09 + 0.05, 1, 0.75)
    def a(w): flach(w); laeden(w, 1.5, 2.7, 0.75, 2.2); laeden(w, 5.4, 6.6, 0.75, 2.2); laeden(w, 9.3, 10.5, 0.75, 2.2)
    def b(w): flach(w); w.fenster(1.0, 3.6, 0.06, 2.3, teile=3); laeden(w, 6.4, 7.6, 0.75, 2.2); laeden(w, 9.6, 10.8, 0.75, 2.2)
    def c(w):      # Fachwerk, baskische Art: weißer Putz, dunkelrotes Holz
        flach(w); [w.kasten(0, 12, -0.05, 0.02, z - 0.09, z + 0.09, 1) for z in (0.09, 1.5, 2.91)]
        for k in range(17): x = 0.05 + k * 0.7435; w.kasten(x - 0.07, x + 0.07, -0.05, 0.02, 0, 3, 1)
        w.fenster(2.40, 3.68, 0.7, 2.2, y=-0.03, teile=2); w.fenster(6.86, 8.14, 0.7, 2.2, y=-0.03, teile=2)
    def d(w): flach(w); w.bretter(R, 0, 12, 0, 0.6); w.fenster(1.2, 3.2, 0.9, 2.2); w.fenster(5.2, 6.2, 0.9, 2.2, teile=1); laeden(w, 9.0, 10.2, 0.75, 2.2)
    def balkon(w, y=1.5):      # Seeseite: Loggia mit Glasfront und Holzgeländer
        flach(w, y); w.fenster(0.7, 5.2, 0.06, 2.35, y=y, teile=4); w.fenster(6.8, 11.3, 0.06, 2.35, y=y, teile=4); w.kasten(0, 12, -0.02, y, -0.2, 0.05, 3); w.kasten(0, 12, -0.05, 0.1, 2.72, 3, 0); w.gelaender(0, 12, 0.03, stab=0.12)
        for x in (0.1, 6.0, 11.9): w.kasten(x - 0.12, x + 0.12, -0.05, y, 0, 3, 0)
    def glas(w): flach(w); w.fenster(0.6, 5.4, 0.06, 2.4, teile=4); w.fenster(6.6, 11.4, 0.06, 2.4, teile=4); w.gelaender(0.3, 11.7, -0.55, stab=0.12); w.kasten(0.2, 11.8, -0.6, 0, -0.12, 0.05, 0)
    def unten(w):      # Erdgeschoss mit Garagentoren und Ladenfront
        flach(w); [w.kasten(x, x + 2.5, -0.02, 0.03, 0.05, 2.25, 1, 0.5) for x in (0.6, 3.6)]; w.fenster(7.0, 11.4, 0.4, 2.4, teile=3)
        for k in range(8): w.kasten(0.65, 6.05, -0.03, -0.02, 0.1 + k * 0.27, 0.12 + k * 0.27, 0)
    def giebel(w): flach(w); laeden(w, 5.4, 6.4, 0.9, 2.1)
    return [(a, putz, rot), (b, putz2, gruen), (c, putz, rot), (d, putz, blau), (balkon, putz, (0.60, 0.58, 0.54)), (glas, putz2, rot), (unten, (0.62, 0.59, 0.53), gruen), (giebel, putz, rot)]


def daecher(t):
    """Vier Dachflächen von 4 x 4 m: drei Mischungen gewölbter roter Ziegel und ein Kiesdach für die Wohnblocks."""
    r = np.random.default_rng(8); y, x = np.mgrid[0:256, 0:256] / 256
    def ziegel(farben, streu): z, q = np.floor(y * 12).astype(int), np.floor(x * 18).astype(int); f = np.array(farben)[r.integers(0, len(farben), (12, 18))][z, q]; h = (1 + streu * r.uniform(-1, 1, (12, 18))[z, q]) * (0.62 + 0.38 * np.sin(np.pi * ((x * 18) % 1)) ** 0.8) * (1 - 0.42 * np.exp(-((y * 12) % 1) / 0.13)); return f * h[..., None]
    kies = np.array([0.33, 0.31, 0.28]) * (1 + 0.10 * r.normal(size=(256, 256)))[..., None]
    for i, d in enumerate((ziegel(((0.44, 0.155, 0.075), (0.50, 0.21, 0.11), (0.36, 0.115, 0.06)), 0.18), ziegel(((0.40, 0.17, 0.10), (0.30, 0.13, 0.085), (0.47, 0.25, 0.15)), 0.22), ziegel(((0.50, 0.23, 0.13), (0.54, 0.29, 0.18)), 0.15), kies)): t[(i // 2) * 256:(i // 2 + 1) * 256, 512 + (i % 2) * 256:768 + (i % 2) * 256, :3] = np.clip(d, 0, 1)
    return t


if __name__ == '__main__':
    A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['baeume', 'haeuser']; K.PFLANZEN, K.waende = PFLANZEN, waende; aus = lambda n: os.path.join(WURZEL, 'public', 'hossegor-' + n + '.webp')
    if A[0] == 'probe': t, m = K.baeume(A[1:]); q = np.array([0.35, 0.45, 0.6]); speichere(np.dstack([t[..., :3] * t[..., 3:] + q * (1 - t[..., 3:]), np.ones(t.shape[:2])]), os.path.join(K.ZW, 'probe.png'))
    if 'baeume' in A: t, m = K.baeume(list(PFLANZEN)); speichere(t, aus('baeume')); json.dump(m, open(os.path.join(K.ZW, 'baeume.json'), 'w')); q = np.array([0.35, 0.45, 0.6]); speichere(np.dstack([t[..., :3] * t[..., 3:] + q * (1 - t[..., 3:]), np.ones(t.shape[:2])]), os.path.join(K.ZW, 'baeume.png'))
    if 'haeuser' in A: t = daecher(K.haeuser()); speichere(t, aus('haeuser'), 92); speichere(np.dstack([t[..., :3] * (1.6 * t[..., 3:] - 0.04), np.ones(t.shape[:2])]), os.path.join(K.ZW, 'haeuser.png'))
    if 'boden' in A: K.leer(); a = np.load(os.path.join(D, 'licht.npy')).astype(np.float32); speichere(np.dstack([a, np.ones(a.shape[:2])]), aus('boden'), 86)
