# Pflanzen, Hauswände und Dächer für Lagundri Bay auf Nias. Nutzt die Werkzeuge aus bauen.py (Küste von Pipeline), nur Arten und Fassaden sind andere.
#   KUESTE_DATEN=/Pfad/zu/daten/kueste /Applications/Blender.app/Contents/MacOS/Blender --background --disable-autoexec --python kueste/nias.py -- baeume haeuser boden
#   … -- probe kokos_a banane     rechnet nur diese Pflanzen und legt die Tafel nach daten/nias/zwischen/probe.png
# Für die Dächer braucht es corrugated_iron_02 (Poly Haven, CC0). KUESTE_DATEN nur, wenn es nicht im eigenen daten/kueste liegt.
# Schreibt public/nias-baeume.webp, nias-haeuser.webp und aus daten/nias/licht.npy (colab/landschaft_nias.py) nias-boden.webp.
#
# Alles hier ist geschätzt: was dort wächst (Kokospalmen, Strandmandel, Mango, Bananen) und wie die Losmen aussehen (zwei Stockwerke, Veranden zum Meer, bunter Putz oder
# Bretter, Wellblech). Nichts ist nach einem Foto eines bestimmten Hauses gebaut.
import json, math, os, random, sys
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); sys.dont_write_bytecode = True; sys.path.insert(0, HIER)
import bauen as K
import bpy
from mathutils import Vector
from bauen import Netz, busch, laub, palme, speichere, stoff
D = os.path.join(WURZEL, 'daten', 'nias'); K.ZW = os.path.join(D, 'zwischen'); os.makedirs(K.ZW, exist_ok=True); K.DATEN = os.environ.get('KUESTE_DATEN') or K.DATEN


def stoff_hell(name, farbe, rau=0.6, durch=0.0, glanz=0.4, streu=0.12):
    """Vor den Losmen steht die Sonne hinter den Palmen: mehr Licht durch die Blätter, weniger weißer Glanz."""
    return stoff(name, tuple(1.25 * v for v in farbe), rau + 0.08, min(0.6, durch * 1.75), glanz * 0.6, streu) if durch else stoff(name, farbe, rau, durch, glanz, streu)


def banane(rng):
    """Bananenstaude: mehrere Scheinstämme, große überhängende Blätter, vom Wind in Streifen gerissen, unten welke."""
    n = Netz()
    for x, y, h in ((0, 0, 2.9), (0.75, 0.3, 2.2), (-0.7, -0.2, 2.5), (0.2, -0.6, 1.5), (-0.3, 0.7, 1.9)):
        f = Vector((x, y, 0)); top = f + Vector((rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2), h)); n.rohr([f, f.lerp(top, 0.5), top], [0.14, 0.115, 0.07], 0, 8, lambda i: rng.random())
        for i in range(9):
            welk = i > 7; az = i * 2.4 + rng.uniform(-0.3, 0.3); w = math.radians(82 - 11 * i + rng.uniform(-6, 6)); l = rng.uniform(1.7, 2.3) * (0.7 + 0.1 * h); a = Vector((math.cos(az), math.sin(az), 0)); quer = Vector((-a.y, a.x, 0)); p = top.copy(); ton = rng.uniform(0.15, 0.9); P = [p.copy()]
            for k in range(16): w -= (0.05 + 0.012 * k) * (1.6 if welk else 1); p = p + (a * math.cos(w) + Vector((0, 0, math.sin(w)))) * l / 16; P.append(p.copy())
            n.rohr(P[::4], [0.028, 0.022, 0.016, 0.010, 0.004], 2 if welk else 1, 5, lambda j: 0.9)
            for k in range(2, 16):
                b = 0.33 * math.sin(math.pi * min(1, (k - 1) / 15.5) ** 0.75) ** 0.6; d = (P[k + 1] - P[k]).normalized(); auf = quer.cross(d); auf = auf if auf.z > 0 else -auf
                for s in (-1, 1): r = (quer * s + auf * (0.30 - 0.5 * welk) + Vector((0, 0, -rng.uniform(0, 0.45)))).normalized(); luecke = d * l / 16 * rng.uniform(0.02, 0.18); e = r * b * rng.uniform(0.85, 1.08) + d * 0.05; n.vier(P[k], P[k + 1] - luecke, P[k + 1] - luecke + e, P[k] + e, 2 if welk else 1, min(1, ton + rng.uniform(-0.1, 0.1)))
    return n.objekt('banane', [stoff('stamm', (0.17, 0.17, 0.07), 0.6, streu=0.25), stoff('blatt', (0.085, 0.155, 0.028), 0.4, 0.38, 0.45, 0.2), stoff('welk', (0.22, 0.15, 0.07), 0.8, 0.2)])


PFLANZEN = {      # Reihenfolge = Spalte in der Tafel und Art in nias-land.bin (colab/landschaft_nias.py)
    'kokos_a': lambda r: palme(r, 16.5, 1.4, 26, 4.7), 'kokos_b': lambda r: palme(r, 13.0, 2.9, 24, 4.6), 'kokos_schief': lambda r: palme(r, 8.2, 4.2, 25, 4.5), 'kokos_jung': lambda r: palme(r, 1.9, 0.15, 17, 4.2),
    'ketapang': lambda r: laub(r, 0), 'mango': lambda r: laub(r, 1), 'banane': banane, 'gestruepp': lambda r: busch(r, 1)}


def waende():
    """Acht Wandstücke von 12 x 3 m, Reihenfolge wie in Pipeline: 0 bis 3 Fassaden, 4 und 5 Seeseite, 6 Erdgeschoss offen, 7 Giebel."""
    R = random.Random(9); weiss, holz = (0.70, 0.69, 0.64), (0.17, 0.105, 0.06)
    def flach(w, y=0.0): w.kasten(0, 12, y, y + 0.05, 0, 3, 0, 0.5)
    def tuer(w, x, y=0.0): w.kasten(x, x + 0.95, y - 0.035, y + 0.01, 0.05, 2.1, 1, 0.4); w.kasten(x + 0.08, x + 0.87, y - 0.045, y - 0.03, 0.15, 1.0, 1, 0.8); w.kasten(x + 0.08, x + 0.87, y - 0.045, y - 0.03, 1.12, 2.0, 1, 0.8)
    def putz(w): flach(w); tuer(w, 0.7); w.fenster(2.3, 3.7, 0.95, 2.1, lamellen=True); tuer(w, 5.2); w.fenster(6.8, 8.2, 0.95, 2.1, lamellen=True); w.fenster(9.6, 11.0, 0.95, 2.1, lamellen=True); w.kasten(0, 12, -0.03, 0.02, 0, 0.35, 3, 0.2)
    def bretter(w): w.bretter(R, 0, 12, 0, 3, hoch=True, breit=0.2); w.fenster(1.2, 2.6, 1.0, 2.1, lamellen=True); tuer(w, 4.4); w.fenster(6.4, 7.8, 1.0, 2.1, lamellen=True); w.fenster(9.4, 10.6, 1.0, 2.1, teile=2)
    def creme(w): flach(w); w.fenster(0.9, 2.7, 0.9, 2.15, teile=3); tuer(w, 4.0); w.fenster(6.0, 7.8, 0.9, 2.15, teile=3); w.fenster(9.4, 11.2, 0.9, 2.15, teile=3); [w.kasten(x - 0.12, x + 0.12, -0.05, 0.02, 0, 3, 0, 0.8) for x in (0.1, 3.4, 8.6, 11.9)]
    def matten(w):      # Wände aus geflochtenen Matten zwischen Latten
        for k in range(24):
            for j in range(12): w.kasten(k * 0.5, k * 0.5 + 0.49, -0.01 - 0.012 * ((k + j) % 2), 0.03, j * 0.25, j * 0.25 + 0.245, 0, 0.25 + 0.5 * ((k + j) % 2))
        for x in (0.05, 3.0, 6.0, 9.0, 11.95): w.kasten(x - 0.05, x + 0.05, -0.06, 0.02, 0, 3, 1)
        w.kasten(0, 12, -0.05, 0.02, 0.85, 0.93, 1); w.fenster(1.0, 2.2, 1.0, 2.0, teile=1, lamellen=True); w.fenster(7.0, 8.2, 1.0, 2.0, teile=1, lamellen=True); tuer(w, 4.1)
    def losmen(w, y=1.9, stab=0.15):      # Zimmer an Zimmer: Tür und Fenster, davor die Veranda mit Geländer, Bank und Handtüchern
        w.bretter(R, 0, 12, 0, 3, y=y, hoch=True, breit=0.22); w.kasten(0, 12, -0.02, y, -0.2, 0.05, 3); w.kasten(0, 12, -0.05, 0.1, 2.74, 3, 1); w.gelaender(0, 12, 0.03, hoehe=0.95, stab=stab)
        for x in (0.3, 4.3, 8.3): tuer(w, x, y); w.fenster(x + 1.5, x + 2.8, 0.95, 2.1, y=y, teile=2, lamellen=True)
        for x in (0.08, 4.0, 8.0, 11.92): w.kasten(x - 0.08, x + 0.08, -0.05, 0.11, 0, 2.8, 1)
        w.kasten(1.8, 3.2, y - 0.6, y - 0.15, 0.05, 0.45, 3); w.kasten(9.9, 11.1, y - 0.6, y - 0.15, 0.05, 0.45, 3); w.kasten(5.4, 6.1, -0.06, 0.07, 0.35, 0.96, 0, 1.0)
    def beton(w):      # gemauert: dicke Pfeiler, Brüstung, dahinter Glas
        flach(w, 1.7); w.fenster(0.7, 3.3, 0.06, 2.2, y=1.7, teile=3); tuer(w, 4.6, 1.7); w.fenster(6.7, 9.0, 0.06, 2.2, y=1.7, teile=3); tuer(w, 10.2, 1.7); w.kasten(0, 12, -0.02, 1.7, -0.2, 0.05, 3); w.kasten(0, 12, -0.05, 0.12, 2.68, 3, 0); w.kasten(0, 12, 0.0, 0.10, 0.05, 0.55, 0, 0.7); w.kasten(0, 12, -0.03, 0.13, 0.86, 0.95, 1)
        for x in (0.14, 4.0, 8.0, 11.86): w.kasten(x - 0.14, x + 0.14, -0.05, 0.2, 0, 3, 0, 0.6)
    def unten(w):      # offenes Erdgeschoss: Pfosten, Tische, Theke, Bretter an der Wand
        w.kasten(0, 12, 3.2, 3.3, 0, 3, 0, 0.3); w.kasten(0, 12, -0.05, 0.1, 2.7, 3, 1)
        for x in (0.1, 3.0, 6.0, 9.0, 11.9): w.kasten(x - 0.1, x + 0.1, -0.06, 0.14, 0, 2.8, 1)
        for x in (1.0, 4.0): w.kasten(x, x + 1.4, 0.8, 1.5, 0.70, 0.78, 3); w.kasten(x + 0.1, x + 1.3, 0.3, 0.6, 0.38, 0.45, 3)
        w.kasten(6.6, 9.4, 1.6, 2.2, 0, 1.1, 3, 0.8); [w.kasten(9.7 + 0.42 * k, 9.7 + 0.42 * k + 0.34, 2.8, 2.9, 0.1, 2.0 + 0.1 * (k % 3), 1, 0.2 * k) for k in range(5)]
    def giebel(w): w.bretter(R, 0, 12, 0, 3, hoch=True, breit=0.24); w.fenster(5.2, 6.4, 1.0, 2.0, teile=1, lamellen=True)
    return [(putz, (0.20, 0.44, 0.42), weiss), (bretter, (0.27, 0.175, 0.105), (0.42, 0.36, 0.26)), (creme, (0.66, 0.58, 0.42), (0.13, 0.20, 0.27)), (matten, (0.42, 0.33, 0.19), holz), (losmen, (0.36, 0.24, 0.145), (0.50, 0.43, 0.32)), (beton, (0.66, 0.64, 0.58), (0.10, 0.27, 0.33)), (unten, (0.40, 0.36, 0.29), (0.22, 0.15, 0.09)), (giebel, (0.33, 0.225, 0.14), holz)]


def daecher(t):
    """Vier Dachflächen von 4 x 4 m: rostiges, graues und rot gestrichenes Wellblech (Farbflecken aus dem Bild von Poly Haven), dazu Palmblätter."""
    r = np.random.default_rng(12); y, x = np.mgrid[0:256, 0:256] / 256
    im = bpy.data.images.load(os.path.join(K.DATEN, 'corrugated_iron_02', 'textures', 'corrugated_iron_02_diff_1k.jpg')); n = im.size[0]; b = np.empty(n * n * 4, np.float32); im.pixels.foreach_get(b); b = b.reshape(n, n, 4)[..., :3]; b = np.where(b <= 0.04045, b / 12.92, ((b + 0.055) / 1.055) ** 2.4); b = b.reshape(256, n // 256, 256, n // 256, 3).mean((1, 3))
    grau = b.mean(2) / b.mean(); f = np.zeros((256, 256)); [f.__iadd__(np.cos(2 * np.pi * (a * x + c * y) + r.uniform(0, 6.3)) * r.uniform(0.3, 1)) for a in range(-4, 5) for c in range(0, 5) if a or c]; f /= f.std(); laeufe = np.convolve(np.tile(r.normal(size=256), 3), np.ones(5) / 5, 'same')[256:512] * 1.6
    rippe = 0.80 + 0.20 * np.cos(2 * np.pi * x * 18); naht = 1 - 0.35 * np.exp(-((y * 2) % 1) / 0.02); rost = np.clip(0.5 + 0.32 * f + 0.30 * laeufe[None, :] + 0.5 * (grau - 1), 0, 1)[..., None]
    blech = lambda farbe, wieviel: (np.array(farbe) * (1 - rost * wieviel) + np.array([0.25, 0.105, 0.048]) * rost * wieviel) * (rippe * naht * (0.75 + 0.25 * grau))[..., None]
    z = (y * 11) % 1; halm = np.stack([np.interp((np.arange(256) + s) % 256, np.arange(256), r.normal(size=256)) for s in r.integers(0, 256, 11)])[(y * 11).astype(int), (x * 255).astype(int)]; palm = np.array([0.285, 0.215, 0.135]) * ((0.62 + 0.38 * z) * (1 + 0.20 * halm + 0.09 * f))[..., None]
    for i, d in enumerate((blech((0.40, 0.40, 0.38), 1.0), blech((0.46, 0.47, 0.46), 0.35), blech((0.34, 0.085, 0.055), 0.45), palm)): t[(i // 2) * 256:(i // 2 + 1) * 256, 512 + (i % 2) * 256:768 + (i % 2) * 256, :3] = np.clip(d, 0, 1)
    return t


def auf_blau(t): q = np.array([0.35, 0.45, 0.6]); return np.dstack([t[..., :3] * t[..., 3:] + q * (1 - t[..., 3:]), np.ones(t.shape[:2])])


if __name__ == '__main__':
    A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['baeume', 'haeuser']; K.PFLANZEN, K.waende = PFLANZEN, waende; K.stoff = stoff_hell if 'baeume' in A or A[0] == 'probe' else stoff; aus = lambda n: os.path.join(WURZEL, 'public', 'nias-' + n + '.webp')
    if A[0] == 'probe': t, m = K.baeume(A[1:]); speichere(auf_blau(t), os.path.join(K.ZW, 'probe.png'))
    if 'baeume' in A: t, m = K.baeume(list(PFLANZEN)); speichere(t, aus('baeume')); json.dump(m, open(os.path.join(K.ZW, 'baeume.json'), 'w')); speichere(auf_blau(t), os.path.join(K.ZW, 'baeume.png'))
    if 'haeuser' in A: t = daecher(K.haeuser()); speichere(t, aus('haeuser'), 92); speichere(np.dstack([t[..., :3] * (1.6 * t[..., 3:] - 0.04), np.ones(t.shape[:2])]), os.path.join(K.ZW, 'haeuser.png'))
    if 'boden' in A: K.leer(); a = np.load(os.path.join(D, 'licht.npy')).astype(np.float32); speichere(np.dstack([a, np.ones(a.shape[:2])]), aus('boden'), 86)
