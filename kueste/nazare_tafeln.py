# Bildtafeln für die Küste von Nazaré: Pflanzen, Zuschauer, Hauswände mit Dächern, Körnung von Erde, Fels und Sand. Alles mit fertigem Licht.
#   /Applications/Blender.app/Contents/MacOS/Blender --background --disable-autoexec --python kueste/nazare_tafeln.py -- pflanzen leute haeuser korn
#   … -- probe pflanzen kiefer_a gras     nur diese Spalten, die Tafel kommt nach daten/nazare/kueste/zwischen/probe_*.png
# Nutzt die Werkzeuge aus bauen.py (Küste von Pipeline). Schreibt public/nazare-pflanzen.webp, nazare-leute.webp, nazare-haeuser.webp, nazare-erde.webp, nazare-stein.webp, nazare-sand.webp und
# die Maße der Tafeln nach daten/nazare/kueste/tafeln.json, von dort kommen sie mit colab/kueste_nazare.py packen in nazare-land.bin.
# Für die Zuschauer braucht Blender die Erweiterung MPFB (wie figur/bauen.py). Nur der Körper kommt daher, Kleidung, Haare und Kameras sind hier gebaut.
#
# Alles auf den Tafeln ist geschätzt: welche Pflanzen an der Klippe wachsen und wie groß sie sind, Fassaden, Farben, Kleidung. Nichts ist nach einem
# bestimmten Foto gebaut. Gemessen oder kartiert sind nur die Orte, siehe colab/kueste_nazare.py.
import json, math, os, random, sys, time
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); sys.dont_write_bytecode = True; sys.path.insert(0, HIER)
import bauen as K
import bpy
from mathutils import Matrix, Vector
from bauen import Netz, Wand, blaetter, haufen, speichere, stoff
ZIEL = os.path.join(WURZEL, 'daten', 'nazare', 'kueste'); K.ZW = os.path.join(ZIEL, 'zwischen'); os.makedirs(K.ZW, exist_ok=True)
SONNE_HOCH, SONNE_AZ = 16.4, 236.0                                            # wie SONNE in colab/kueste_nazare.py
_welt, _sonne = K.welt, K.sonne
def welt(oben=(0.34, 0.41, 0.52), unten=(0.25, 0.23, 0.18)): _welt(oben, unten)      # wie HIMMEL und UNTEN in nazare.py
def sonne(phi, hoch=SONNE_HOCH): _sonne(phi, hoch)
aus = lambda n: os.path.join(WURZEL, 'public', 'nazare-' + n + '.webp')
sag = lambda *a: print('TAFEL', *a, flush=True)
def merke(k, w): p = os.path.join(ZIEL, 'tafeln.json'); d = json.load(open(p)) if os.path.exists(p) else {}; d[k] = w; json.dump(d, open(p, 'w'), indent=1)


# ---- Pflanzen ----
def nadeln(n, rng, ballen, dichte, lang=0.26, je=12):
    """Büschel langer Nadeln an den Zweigspitzen, innen ein dunkler Kern."""
    blaetter(n, rng, ballen, 5, (0.16, 0.05, 4), kern=0.55)
    for m, r in ballen:
        m, r = Vector(m), Vector(r); fl = 4 * math.pi * (r.x * r.y + r.x * r.z + r.y * r.z) / 3
        for _ in range(int(fl * dichte)):
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0.35, 0.9))).normalized(); c = m + Vector((d.x * r.x, d.y * r.y, d.z * r.z)) * rng.uniform(0.70, 1.10); auf = (d + Vector((0, 0, 0.7))).normalized(); u = auf.orthogonal().normalized(); w = auf.cross(u); f = min(1, max(0, 0.5 + 0.3 * d.z + rng.uniform(-0.3, 0.3)))
            for k in range(je): x = k * 2.4 + rng.random(); s = (auf * rng.uniform(0.35, 1.2) + (u * math.cos(x) + w * math.sin(x)) * 0.8).normalized(); q = s.orthogonal().normalized() * 0.011; e = c + s * lang * rng.uniform(0.7, 1.15); n.vier(c - q, c + q, e + q * 0.4, e - q * 0.4, 1, f)
KIEFER = lambda: [stoff('borke', (0.118, 0.086, 0.068), 0.95, streu=0.10, glanz=0.1), stoff('nadel', (0.062, 0.083, 0.030), 0.6, 0.18, 0.15, 0.26), stoff('kern', (0.024, 0.031, 0.013), 0.9, streu=0.2, glanz=0.05)]


def seekiefer(rng, hoehe=8.0):
    """Vom Seewind geformte Kiefer: schiefer, geknickter Stamm, die Krone nach einer Seite gekämmt und oben abgeflacht."""
    n = Netz(); P = [Vector((-0.9 + 2.0 * (i / 12) ** 1.5 + 0.13 * math.sin(i * 1.1), 0.15 * math.sin(i * 0.8), hoehe * 0.74 * i / 12)) for i in range(13)]; n.rohr(P, [0.24 * (1 - 0.6 * i / 12) + (0.09 if i == 0 else 0) for i in range(13)], 0, 9, lambda i: rng.random()); b = []
    for i in range(34):
        u, t = rng.random(), rng.uniform(-1, 1); x = -1.6 + 4.9 * u; z = hoehe * (0.62 + 0.34 * math.sin(math.pi * min(1, 0.16 + 0.70 * u)) ** 1.2 + 0.05 * math.sin(u * 17)) - rng.random() ** 1.2 * (3.2 - 1.4 * u); g = rng.uniform(0.45, 1.05) * (1.05 - 0.35 * u); b.append(((x, t * 1.9 * math.sin(math.pi * min(1, 0.15 + 0.8 * u)), z), (g * 1.25, g, g * 0.62)))
    for m, r in b: m = Vector(m); s = P[min(12, max(5, int(m.z / hoehe / 0.80 * 12) - 3))]; k = s.lerp(m, 0.5) + Vector((0, 0, 0.06 * (m - s).length)); n.rohr([s, k, m], [0.09, 0.055, 0.02], 0, 5, lambda i: rng.random())
    nadeln(n, rng, b, 26); return n.objekt('seekiefer', KIEFER())


def kiefer(rng, hoehe=11.0, krone=5.6, halb=3.3, zahl=28):
    """Gerade gewachsene Kiefer aus der Pflanzung hinter der Düne: kahler Stamm, lockere rundliche Krone."""
    n = Netz(); P = [Vector((0.5 * (i / 14) ** 1.6 + 0.10 * math.sin(i * 0.9), 0, hoehe * 0.86 * i / 14)) for i in range(15)]; n.rohr(P, [0.21 * (1 - 0.6 * i / 14) for i in range(15)], 0, 8, lambda i: rng.random()); top = P[-1]; b = haufen(rng, zahl, (top.x, top.y, hoehe - krone * 0.52), (halb, halb * 0.85, krone * 0.46), 0.95, 0.66, 0.52, -0.8)
    for m, r in b: m = Vector(m); s = P[min(14, max(6, int((m.z - 0.18 * (m - top).length) / hoehe * 0.98 / 0.86 * 14)))]; k = s.lerp(m, 0.55) + Vector((0, 0, 0.10 * (m - s).length)); n.rohr([s, k, m], [0.09, 0.05, 0.02], 0, 5, lambda i: rng.random())
    nadeln(n, rng, b, 24); return n.objekt('kiefer', KIEFER())


def jung(rng):
    n = Netz(); P = [Vector((0.15 * math.sin(i * 0.7), 0, 4.6 * i / 9)) for i in range(10)]; n.rohr(P, [0.11 * (1 - i / 10) + 0.012 for i in range(10)], 0, 7, lambda i: rng.random()); b = []
    for i in range(24): t = (i + rng.random()) / 24; R = 1.75 * (1 - t) ** 0.6 + 0.25; w = i * 2.4 + rng.uniform(-0.3, 0.3); g = 0.62 * (1 - 0.35 * t) * rng.uniform(0.75, 1.25); b.append(((R * 0.75 * math.cos(w), R * 0.75 * math.sin(w), 0.45 + 4.2 * t), (g * 1.2, g, g * 0.75)))
    nadeln(n, rng, b, 32, 0.22); return n.objekt('jung', KIEFER())


LAUB = lambda f, d=0.24: [stoff('rinde', (0.15, 0.115, 0.09), 0.9), stoff('blatt', f, 0.65, d, 0.10, 0.28), stoff('kern', tuple(0.34 * x for x in f), 0.9, streu=0.2)]


def mastix(rng):
    """Mastixstrauch und Wacholder: dichte dunkle Polster, vom Wind glatt geschoren, zur Windseite flach auslaufend."""
    n = Netz(); b = []
    for i in range(34): u = rng.random(); x = -1.7 + 3.4 * u; h = 1.35 * math.sin(math.pi * min(1, 0.10 + 0.72 * u)) ** 0.8; g = rng.uniform(0.26, 0.48); b.append(((x, rng.uniform(-0.8, 0.8), max(0.12, h * rng.uniform(0.35, 1) - g * 0.45)), (g * 1.4, g * 1.1, g * 0.8)))
    blaetter(n, rng, b, 95, (0.085, 0.034, 6), kern=0.72); return n.objekt('mastix', LAUB((0.066, 0.088, 0.032), 0.20))


def ginster(rng):
    """Stechginster und Zistrose: lockerer, graugrüner Strauch aus aufrechten Zweigen, einige gelbe Blüten (blüht im Februar)."""
    n = Netz()
    for i in range(150):
        w, neig = rng.uniform(0, 6.3), min(1.0, abs(rng.gauss(0, 0.58))); h = Vector((math.cos(w), math.sin(w), 0)); d = (h * math.sin(neig) + Vector((0.12, 0, math.cos(neig)))).normalized(); p = h * rng.uniform(0, 0.4); l = rng.uniform(0.55, 1.35); P = [p]
        for k in range(5): d = (d + Vector((rng.gauss(0, 0.10), rng.gauss(0, 0.10), 0.03))).normalized(); p = p + d * l / 5; P.append(p)
        n.rohr(P, [0.013 * (1 - k / 6) + 0.003 for k in range(6)], 0, 3); ton = rng.uniform(0.05, 0.95); blueht = rng.random() < 0.30
        for _ in range(80):
            t = rng.uniform(0.2, 1) ** 0.7 * 4.99; a = P[int(t)].lerp(P[int(t) + 1], t % 1); s = Vector((rng.gauss(0, 0.6), rng.gauss(0, 0.6), rng.gauss(0.35, 0.5))).normalized(); q = s.orthogonal().normalized() * 0.010; e = a + s * rng.uniform(0.05, 0.14); gelb = blueht and t > 2.6 and rng.random() < 0.22
            if gelb: q *= 1.8; e = a + s * 0.05
            n.vier(a - q, a + q, e + q * 0.6, e - q * 0.6, 3 if gelb else 1, min(1, max(0, ton + rng.uniform(-0.2, 0.2))))
    b = haufen(rng, 9, (0, 0, 0.3), (0.55, 0.5, 0.35), 0.28, 0.8, 0.5, -0.4); blaetter(n, rng, b, 40, (0.07, 0.02, 5), kern=0.8); return n.objekt('ginster', LAUB((0.105, 0.115, 0.050)) + [stoff('bluete', (0.50, 0.36, 0.03), 0.6, 0.2, 0.2, 0.15)])


def schilf(rng):
    """Pfahlrohr, wie es an der portugiesischen Küste in Senken steht: 3 bis 4 m hohe Halme mit überhängenden Blättern, halb verdorrt."""
    n = Netz()
    for i in range(120):
        x, y = rng.gauss(0, 0.75), rng.gauss(0, 0.5); l = rng.uniform(2.2, 4.0) * (1 - 0.18 * abs(x)); d = Vector((0.10 * x + 0.10 + rng.gauss(0, 0.06), rng.gauss(0, 0.07), 1)).normalized(); p = Vector((x, y, 0)); P = [p]; tot = rng.random() < 0.38
        for k in range(7): d = (d + Vector((0.030, 0, 0))).normalized(); p = p + d * l / 7; P.append(p)
        n.rohr(P, [0.014 * (1 - k / 9) + 0.003 for k in range(8)], 2, 4, lambda k: rng.random()); ton = rng.random()
        for k in range(15):
            t = (0.22 + 0.78 * k / 15) * 6.99; a = P[int(t)].lerp(P[int(t) + 1], t % 1); w = rng.uniform(0, 6.3); h = Vector((math.cos(w) + 0.35, math.sin(w), 0)).normalized(); s = (h * 0.75 + Vector((0, 0, 0.75))).normalized(); q = Vector((-h.y, h.x, 0)) * 0.020; L = rng.uniform(0.35, 0.7); f = min(1, max(0, ton + rng.uniform(-0.25, 0.25)))
            for g in range(3): e = a + s * L / 3; n.vier(a - q * (1 - g / 3.2), a + q * (1 - g / 3.2), e + q * (1 - (g + 1) / 3.2), e - q * (1 - (g + 1) / 3.2), 2 if tot and k < 11 else 1, f); a = e; s = (s + Vector((h.x * 0.15, h.y * 0.15, -0.60))).normalized()
        if rng.random() < 0.35:                                                # Rispe
            for _ in range(40): a = P[-1] + d * rng.uniform(-0.35, 0.15); s = Vector((rng.gauss(0.25, 0.35), rng.gauss(0, 0.35), 0.8)).normalized(); q = s.orthogonal().normalized() * 0.010; n.vier(a - q, a + q, a + s * 0.16 + q, a + s * 0.16 - q, 2, 0.9)
    return n.objekt('schilf', [stoff('r', (0.1, 0.1, 0.1)), stoff('blatt', (0.112, 0.130, 0.045), 0.7, 0.28, 0.08, 0.25), stoff('stroh', (0.30, 0.235, 0.130), 0.8, 0.2, 0.05, 0.22)])


def gras(rng):
    """Trockene Grasbüschel, wie sie auf dem Boden der Klippe stehen: strohgelb mit grünem Grund."""
    n = Netz()
    for x, y, g, zahl in ((0, 0, 1.0, 420), (-0.30, 0.05, 0.75, 240), (0.32, -0.04, 0.70, 230), (0.10, 0.18, 0.85, 200), (0.58, 0.05, 0.42, 110), (-0.56, -0.06, 0.45, 120)):
        for _ in range(zahl):
            w = rng.uniform(0, 6.3); h = Vector((math.cos(w), math.sin(w), 0)); neig = abs(rng.gauss(0, 0.55)); l = 0.50 * g * rng.uniform(0.4, 1.15); p = Vector((x, y, 0)) + h * abs(rng.gauss(0, 0.09)) * (0.6 + g); d = (h * math.sin(neig) + Vector((0.2, 0, math.cos(neig)))).normalized(); tot = rng.random() < 0.60; q = Vector((-h.y, h.x, 0)) * 0.0042; f = rng.random()
            for k in range(4): e = p + d * l / 4; n.vier(p - q * (1 - k / 5), p + q * (1 - k / 5), e + q * (1 - (k + 1) / 5), e - q * (1 - (k + 1) / 5), 1 if tot else 0, f); p = e; d = (d + Vector((h.x * 0.20 + 0.06, h.y * 0.20, -0.20))).normalized()
    return n.objekt('gras', [stoff('halm', (0.120, 0.135, 0.046), 0.7, 0.28, 0.08, 0.26), stoff('stroh', (0.31, 0.240, 0.125), 0.8, 0.2, 0.05, 0.24)])


def mittagsblume(rng):
    """Mittagsblume (Carpobrotus): Matte aus fingerdicken, dreikantigen Blättern, grün, an den Spitzen rötlich. Hängt an der Klippe über die Kante."""
    n = Netz()
    for i in range(40): a, c = i * 2 * math.pi / 40, (i + 1) * 2 * math.pi / 40; q = lambda w, f, z: Vector((1.10 * f * math.cos(w) * (1 + 0.06 * math.sin(5 * w)), 0.52 * f * math.sin(w), z)); n.vier(q(a, 1, 0.004), q(c, 1, 0.004), q(c, 0.6, 0.085), q(a, 0.6, 0.085), 2); n.vier(q(a, 0.6, 0.085), q(c, 0.6, 0.085), q(c, 0, 0.11), q(a, 0, 0.11), 2)
    for _ in range(3200):
        a = rng.uniform(0, 6.3); r = rng.random() ** 0.6; x, y = 1.15 * r * math.cos(a), 0.55 * r * math.sin(a); z = 0.17 * (1 - r ** 2.2) * (0.7 + 0.3 * math.sin(x * 9 + y * 7)) + rng.uniform(-0.03, 0.02); w = rng.uniform(0, 6.3); d = Vector((math.cos(w) * 0.6 + 0.35 * math.cos(a) * r, math.sin(w) * 0.6 + 0.35 * math.sin(a) * r, rng.uniform(0.45, 1.1))).normalized(); l = rng.uniform(0.07, 0.125); p = Vector((x, y, max(0, z))); q = [p, p + d * l * 0.55, p + (d + Vector((0, 0, 0.12))).normalized() * l]; f = rng.random(); n.rohr(q, [0.0105, 0.0105, 0.003], 1 if rng.random() < 0.24 else 0, 3, lambda i: f)
    return n.objekt('mittagsblume', [stoff('blatt', (0.112, 0.152, 0.050), 0.6, 0.10, 0.15, 0.25), stoff('rot', (0.220, 0.105, 0.050), 0.6, 0.10, 0.15, 0.25), stoff('grund', (0.045, 0.058, 0.022), 0.9, streu=0)])


PFLANZEN = {'seekiefer': (seekiefer, 3), 'kiefer': (kiefer, 0), 'jung': (jung, 4), 'mastix': (mastix, 12), 'ginster': (ginster, 12), 'schilf': (schilf, 5), 'gras': (gras, 16), 'mittagsblume': (mittagsblume, 24)}      # Bauplan und Neigung der Kamera in Grad: Niedriges sieht man meist von oben


def pflanzen(namen):
    G = K.KACHEL; tafel = np.zeros((G * 5, G * len(namen), 4), np.float32); mass = []
    for i, n in enumerate(namen):
        t0 = time.time(); s = K.leer(); s.cycles.samples = 128; welt(); bau, neig = PFLANZEN[n]; bau(random.Random(31 + list(PFLANZEN).index(n))); lo, hi = K.huelle(); g = math.radians(neig); m, h = (lo.x + hi.x) / 2, hi.z * math.cos(g) + max(0, hi.y) * math.sin(g); unten = min(0.0, lo.y * math.sin(g)); S = max(hi.x - lo.x, h - unten) * 1.03
        k = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera')); bpy.context.collection.objects.link(k); s.camera = k; k.data.type = 'ORTHO'; k.data.ortho_scale = S; auf = Vector((0, math.sin(g), math.cos(g))); k.location = Vector((m, 0, 0)) + Vector((0, -math.cos(g), math.sin(g))) * 60 + auf * (S / 2 + unten - 0.004 * S); k.rotation_euler = (math.pi / 2 - g, 0, 0); k.data.clip_end = 200
        for j, w in enumerate(K.WINKEL): sonne(w); tafel[j * G:(j + 1) * G, i * G:(i + 1) * G] = K.ausfransen(K.rechne(f'{n}_{w}', G, G))
        d = tafel[:G, i * G:(i + 1) * G, 3]; sp, ze = np.nonzero(d.max(0) > 0.3)[0], np.nonzero(d.max(1) > 0.3)[0]; mass.append(dict(name=n, kante=round(S, 3), fuss=round(-unten / S, 3), hoehe=round(S * (G - ze[0]) / G, 2), breite=round(S * (sp[-1] - sp[0] + 1) / G, 2))); sag(mass[-1], f'deckt {(d > 0.5).mean():.2f}, {time.time() - t0:.0f} s')
    return tafel, mass


# ---- Zuschauer ----
BLICKE, LW, LH, LM = 8, 96, 192, 2.10                                          # Himmelsrichtungen, Kachel in Bildpunkten, Höhe der Kachel in m
JACKEN = dict(schwarz=(.018, .019, .022), blau=(.022, .034, .075), grau=(.13, .13, .135), oliv=(.055, .060, .032), rot=(.30, .022, .020), gelb=(.44, .27, .025), hell=(.42, .40, .36), petrol=(.020, .085, .095), braun=(.12, .070, .040), orange=(.44, .115, .018), weiss=(.55, .55, .54))
HOSEN = dict(jeans=(.040, .058, .100), dunkel=(.020, .022, .028), schwarz=(.013, .013, .014), beige=(.24, .185, .120), grau=(.085, .085, .088))
# Geschlecht (1 = Mann), Alter, Fülle, Größe in m, Jacke, Hose, Kopf, Haltung, wohin er schaut in Grad neben der Welle, Zubehör
LEUTE = [(1, .50, .55, 1.80, 'schwarz', 'jeans', 'muetze', 'taschen', 10, ''), (0, .45, .45, 1.67, 'rot', 'dunkel', 'lang', 'telefon', -12, ''), (1, .55, .60, 1.82, 'blau', 'beige', 'kurz', 'stativ', 0, 'stativ'), (1, .42, .50, 1.78, 'grau', 'dunkel', 'kapuze', 'haengen', 25, ''),
         (0, .60, .60, 1.63, 'petrol', 'jeans', 'muetze_hell', 'taschen', -30, 'tasche'), (1, .60, .72, 1.76, 'oliv', 'jeans', 'glatze', 'kamera', 5, ''), (0, .40, .42, 1.70, 'schwarz', 'schwarz', 'lang_hell', 'verschraenkt', 30, ''), (1, .48, .55, 1.84, 'blau', 'grau', 'kurz', 'zeigen', -20, ''),
         (1, .50, .60, 1.75, 'orange', 'schwarz', 'kappe', 'stativ', 8, 'stativ_weiss'), (0, .50, .50, 1.66, 'hell', 'jeans', 'lang', 'haengen', -5, 'tasche'), (1, .45, .52, 1.79, 'schwarz', 'dunkel', 'kapuze', 'telefon', 18, ''), (0, .65, .66, 1.61, 'braun', 'dunkel', 'kurz_grau', 'verschraenkt', -25, ''),
         (1, .58, .62, 1.77, 'grau', 'jeans', 'muetze', 'verschraenkt', 0, 'rucksack'), (0, .38, .45, 1.68, 'gelb', 'jeans', 'muetze', 'haengen', 40, ''), (1, .22, .45, 1.42, 'rot', 'jeans', 'muetze', 'taschen', -10, ''), (1, .52, .58, 1.81, 'blau', 'schwarz', 'kappe', 'sitzen', 5, '')]
HAAR = dict(kurz=(.040, .026, .017), lang=(.045, .027, .016), lang_hell=(.22, .145, .070), kurz_grau=(.24, .235, .225), kapuze=(.04, .026, .017), glatze=None, muetze=(.03, .032, .04), muetze_hell=(.42, .38, .32), kappe=(.05, .055, .07))


def wolke3(p, g, seed):
    r = np.random.default_rng(seed).uniform(-1, 1, (32, 32, 32)); q = p / np.asarray(g, float) + 300.3; i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): o = o + r[(i[:, 0] + a) & 31, (i[:, 1] + b) & 31, (i[:, 2] + c) & 31] * (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
    return o


def dreh(rig, name, achse, grad):
    """Knochen um eine feste Achse des Raums durch sein oberes Ende drehen."""
    p = rig.pose.bones[name]; bpy.context.view_layer.update(); a = Matrix.Translation(p.head); p.matrix = a @ Matrix.Rotation(math.radians(grad), 4, Vector(achse)) @ a.inverted() @ p.matrix; bpy.context.view_layer.update()


def zeige(rig, name, nach):
    """Knochen so drehen, dass er in eine Richtung zeigt."""
    p = rig.pose.bones[name]; bpy.context.view_layer.update(); d = (p.tail - p.head).normalized(); q = d.rotation_difference(Vector(nach).normalized()); a = Matrix.Translation(p.head); p.matrix = a @ q.to_matrix().to_4x4() @ a.inverted() @ p.matrix; bpy.context.view_layer.update()


def haltung(rig, art, rng):
    """Schaut nach -y, links ist +x. Winkel nach Augenmaß."""
    wackel = lambda s: rng.uniform(-s, s)
    for s, x in (('l', 1), ('r', -1)):
        if art == 'taschen': zeige(rig, 'upperarm_' + s, (0.24 * x, 0.26, -1)); zeige(rig, 'lowerarm_' + s, (-0.16 * x, -0.42, -1))
        elif art in ('telefon', 'kamera'): zeige(rig, 'upperarm_' + s, (0.30 * x, -0.62, -0.72 if art == 'telefon' else -0.62)); zeige(rig, 'lowerarm_' + s, (-0.46 * x, -0.50, 0.95)); zeige(rig, 'hand_' + s, (-0.35 * x, -0.45, 0.9))
        elif art == 'stativ' and s == 'r': zeige(rig, 'upperarm_r', (-0.22, -0.62, -0.8)); zeige(rig, 'lowerarm_r', (0.18, -0.9, 0.42))
        elif art == 'verschraenkt': zeige(rig, 'upperarm_' + s, (0.20 * x, -0.30, -1)); zeige(rig, 'lowerarm_' + s, (-0.95 * x, -0.52, 0.20 if s == 'l' else 0.05)); zeige(rig, 'hand_' + s, (-1.0 * x, -0.1, 0.1))
        elif art == 'zeigen' and s == 'r': zeige(rig, 'upperarm_r', (-0.45, -0.85, 0.10)); zeige(rig, 'lowerarm_r', (-0.30, -0.95, 0.22)); zeige(rig, 'hand_r', (-0.25, -0.95, 0.2))
        elif art == 'sitzen': zeige(rig, 'upperarm_' + s, (0.25 * x, -0.80, -0.75)); zeige(rig, 'lowerarm_' + s, (-0.45 * x, -0.9, 0.0)); zeige(rig, 'thigh_' + s, (0.22 * x, -0.80, 0.62)); zeige(rig, 'calf_' + s, (0.02 * x, -0.36, -1)); zeige(rig, 'foot_' + s, (0.1 * x, -1, -0.30))
        else: zeige(rig, 'upperarm_' + s, (0.16 * x, 0.06, -1)); zeige(rig, 'lowerarm_' + s, (0.05 * x, -0.20, -1))
        if art != 'sitzen': weit = 0.085 + 0.03 * rng.random(); zeige(rig, 'thigh_' + s, (weit * x, -0.05 * x * rng.random(), -1)); zeige(rig, 'calf_' + s, (0.04 * x, 0.05, -1)); zeige(rig, 'foot_' + s, (0.30 * x, -1, -0.55))
    dreh(rig, 'spine_02', (1, 0, 0), {'sitzen': 14, 'kamera': 6, 'stativ': 9}.get(art, 2 + wackel(3))); dreh(rig, 'neck_01', (1, 0, 0), {'telefon': 4, 'stativ': 8}.get(art, 2)); dreh(rig, 'head', (0, 0, 1), wackel(14))


def mensch(i, rng):
    """Körper aus MPFB in Pose, darüber Jacke, Hose, Schuhe, Haare oder Mütze aus dessen Hilfsflächen, mit Abstand und Falten."""
    import importlib; b = 'bl_ext.user_default.mpfb.services.'; HS = importlib.import_module(b + 'humanservice').HumanService; TS = importlib.import_module(b + 'targetservice').TargetService
    mann, alter, fuelle, gross, jacke, hose, kopf, art, _, zub = LEUTE[i]; h = HS.create_human(macro_detail_dict=dict(gender=float(mann), age=alter, muscle=0.5, weight=fuelle, height=0.5, proportions=0.6, cupsize=0.45, firmness=0.5, race=dict(asian=0.05, caucasian=0.9, african=0.05))); TS.bake_targets(h); rig = HS.add_builtin_rig(h, 'game_engine'); [h.modifiers.remove(m) for m in list(h.modifiers) if m.type == 'MASK']
    bpy.context.view_layer.update(); me = h.data; nv = len(me.vertices); gi = {g.name: g.index for g in h.vertex_groups}; g_in = {k: np.zeros(nv, bool) for k in ('body', 'helper-tights', 'helper-hair')}; hand = np.zeros(nv); fuss = np.zeros(nv); schaedel = np.zeros(nv); arm = np.zeros(nv); nr = {gi[k]: k for k in g_in if k in gi}; gr = {}
    for n, x in gi.items():
        if n.startswith(('hand_', 'thumb', 'index', 'middle', 'ring', 'pinky')): gr[x] = hand
        elif n.startswith(('foot', 'ball')): gr[x] = fuss
        elif n == 'head': gr[x] = schaedel
        elif n.startswith(('upperarm', 'lowerarm')): gr[x] = arm
    for v in me.vertices:
        for g in v.groups:
            if g.group in nr: g_in[nr[g.group]][v.index] |= g.weight > 0
            elif g.group in gr: gr[g.group][v.index] += g.weight
    ruhe = np.array([v.co for v in me.vertices]); koerper = g_in['body']; skal = gross / np.ptp(ruhe[koerper, 2]); J = {x.name: np.array(x.head_local) for x in rig.data.bones}; haltung(rig, art, rng); dg = bpy.context.evaluated_depsgraph_get(); P = np.array([v.co for v in h.evaluated_get(dg).to_mesh().vertices]); F = [tuple(p.vertices) for p in me.polygons]
    ruhe -= [0, 0, ruhe[koerper, 2].min()]; [J.__setitem__(k, v - [0, 0, 0]) for k, v in J.items()]; zb = np.array([v.co.z for v in me.vertices])[koerper].min(); J = {k: v - np.array([0, 0, zb]) for k, v in J.items()}; o = []; N = lambda P, F: None
    def teil(name, wo, dick, farbe, rau=0.75, fein=1, falten=0.0, welle=(0.10, 0.10, 0.05), streu=0.0, glanz=0.2):
        """Flächen, deren Punkte alle in wo liegen, um dick (Zahl oder je Punkt) nach außen versetzt."""
        f = [q for q in F if all(wo[k] for k in q)]; be = sorted({k for q in f for k in q}); neu = {k: j for j, k in enumerate(be)}; m = bpy.data.meshes.new(name); m.from_pydata(P[be].tolist(), [], [tuple(neu[k] for k in q) for q in f]); m.update(); n = np.zeros(len(be) * 3); m.vertices.foreach_get('normal', n); n = n.reshape(-1, 3); d = np.broadcast_to(np.asarray(dick, float), (nv,))[be] / skal; q = P[be] + n * d[:, None]; m.vertices.foreach_set('co', q.astype(np.float32).ravel()); m.update()
        x = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(x); s = x.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = fein; bpy.context.view_layer.objects.active = x; bpy.ops.object.select_all(action='DESELECT'); x.select_set(True); bpy.ops.object.modifier_apply(modifier='s'); m = x.data
        if falten: q = np.zeros(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', q); q = q.reshape(-1, 3); m.vertices.foreach_get('normal', n := np.zeros(q.size, np.float32)); w = wolke3(q * skal, welle, i * 7 + len(name)) + 0.6 * wolke3(q * skal, np.array(welle) * 0.45, i * 7 + 3); m.vertices.foreach_set('co', (q + n.reshape(-1, 3) * (w * falten / skal)[:, None]).astype(np.float32).ravel()); m.update()
        for p in m.polygons: p.use_smooth = True
        m.materials.append(stoff(name, farbe, rau, streu=streu, glanz=glanz)); o.append(x); return x
    haut = tuple(np.array((.36, .215, .150)) * rng.uniform(0.75, 1.1)); hals = J['neck_01'][2]; huefte = J['thigh_l'][2]; z = ruhe[:, 2]; ist = lambda g: g > 0.5
    teil('haut', koerper & ((z > hals - 0.05) & ~ist(arm) | ist(hand)), 0.0, haut, 0.55, 1)
    t = g_in['helper-tights']; armt = t & (np.abs(ruhe[:, 0]) > J['upperarm_l'][0] + 0.0) & (z > huefte + 0.2)
    teil('hose', t & (z < huefte + 0.12) & (z > 0.055) & ~armt, 0.012 + 0.016 * np.clip((huefte - z) / 0.7, 0, 1), HOSEN[hose], 0.85, 1, 0.009, (0.16, 0.16, 0.05), glanz=0.1)
    saum = huefte - 0.10; bund = np.clip((z - saum) / 0.12, 0, 1); dj = 0.034 + 0.016 * (1 - bund) + 0.012 * np.sin(np.clip((z - huefte) / (hals - huefte), 0, 1) * math.pi); dj = np.where(armt, 0.026, dj); teil('jacke', t & (z > saum) & (z < hals + 0.02), dj, JACKEN[jacke], 0.6 if jacke in ('schwarz', 'gelb', 'rot') else 0.85, 1, 0.012, (0.13, 0.13, 0.055), glanz=0.35 if jacke in ('schwarz', 'gelb', 'rot') else 0.15)
    teil('schuhe', koerper & (z < 0.10), 0.013, (.03, .028, .027) if i % 3 else (.32, .30, .28), 0.6, 1)
    # Kopf: Haaransatz als schräge Fläche über Stirn und Ohren bis in den Nacken
    hk = J['head']; oben = ruhe[koerper, 2].max(); kopfh = oben - hk[2]; y = ruhe[:, 1] - hk[1]; stirn = hk[2] + kopfh * 0.60; grenze = np.where(y < -0.045, stirn, np.where(y < 0.03, stirn - 0.06 * kopfh / 0.2, hk[2] + 0.01)); auf_kopf = koerper & (z > hk[2] - 0.02) & (z > grenze); f = HAAR[kopf]
    if kopf.startswith('kurz') or kopf.startswith('lang') or kopf in ('kapuze',): teil('haar', auf_kopf, 0.012, f, 0.6, 2, 0.005, (0.03, 0.03, 0.05), 0.2, 0.4)
    if kopf.startswith('lang') and g_in['helper-hair'].any(): teil('langhaar', g_in['helper-hair'] & (z > hals - 0.06), 0.002, f, 0.6, 1, 0.008, (0.025, 0.025, 0.12), 0.2, 0.4)
    if kopf.startswith('muetze'): teil('muetze', koerper & (z > np.where(y < -0.03, stirn - 0.012, stirn - 0.05)), 0.020 + 0.012 * np.clip((z - stirn) / 0.1, 0, 1), f, 0.95, 2, 0.003, (0.02, 0.02, 0.2), 0.1, 0.0)
    if kopf == 'kappe': teil('kappe', koerper & (z > np.where(y < -0.03, stirn, stirn - 0.03)), 0.012, f, 0.8, 2)
    if kopf == 'kapuze': teil('kapuze', koerper & (z > hals + 0.0) & (y > np.where(z > stirn + 0.03, -0.06, -0.035)) & ~ist(arm), 0.034, JACKEN[jacke], 0.85, 1, 0.006, (0.09, 0.09, 0.06))
    w = Wand(); W = lambda n: np.array(rig.pose.bones[n].head); K0 = W('head'); auge = K0 + np.array([0, -0.13, kopfh * 0.45]); boden = P[koerper, 2].min()
    if kopf == 'kappe': p = K0 + np.array([0, -0.15, kopfh * 0.62]); w.kasten(p[0] - 0.07, p[0] + 0.07, p[1] - 0.09, p[1] + 0.03, p[2] - 0.005, p[2] + 0.010, 0)
    if art in ('telefon', 'kamera'):
        m = (W('hand_l') + W('hand_r')) / 2 + np.array([0, -0.09, 0.09]); g = (0.075, 0.006, 0.037) if art == 'telefon' else (0.070, 0.035, 0.045); w.kasten(m[0] - g[0], m[0] + g[0], m[1] - g[1], m[1] + g[1], m[2] - g[2], m[2] + g[2], 0)
        if art == 'kamera': w.rohr([Vector(m + [0, -0.03, 0]), Vector(m + [0, -0.12, 0]), Vector(m + [0, -0.24, 0])], [0.036, 0.040, 0.046], 0, 12); w.rohr([Vector(m + [0, -0.24, 0]), Vector(m + [0, -0.239, 0])], [0.046, 0.001], 0, 12)
    if zub.startswith('stativ'):
        m = np.array([auge[0] + 0.02, auge[1] - 0.17, auge[2] - 0.05]); weiss = 1 if 'weiss' in zub else 0; w.kasten(m[0] - 0.065, m[0] + 0.065, m[1] - 0.05, m[1] + 0.05, m[2] - 0.06, m[2] + 0.06, 0); w.rohr([Vector(m + [0, -0.05, 0]), Vector(m + [0, -0.22, 0]), Vector(m + [0, -0.23, 0]), Vector(m + [0, -0.38, 0]), Vector(m + [0, -0.38, 0])], [0.045, 0.048, 0.064, 0.066, 0.02], weiss, 14); f0 = m + [0, -0.12, -0.07]; w.rohr([Vector(f0), Vector(f0 + [0, 0, -0.22])], [0.025, 0.022], 0, 8)
        for a in (0.5, 2.6, 4.7): w.rohr([Vector(f0 + [0, 0, -0.10]), Vector((f0[0] + 0.36 * math.sin(a), f0[1] + 0.36 * math.cos(a), boden))], [0.019, 0.011], 0, 6)
    if zub == 'rucksack':
        m = (W('spine_03') + W('spine_02')) / 2 + np.array([0, 0.20, 0.06]); rs = bpy.data.meshes.new('rs'); bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1, location=m.tolist()); x = bpy.context.object; x.scale = (0.155, 0.10, 0.235); x.data.materials.append(stoff('rucksack', (.06, .075, .05), 0.9)); o.append(x); [setattr(p, 'use_smooth', True) for p in x.data.polygons]
    if zub == 'tasche': m = W('thigh_l') + np.array([0.17, 0.02, 0.02]); w.kasten(m[0] - 0.05, m[0] + 0.05, m[1] - 0.14, m[1] + 0.14, m[2] - 0.12, m[2] + 0.11, 2)
    if w.f: o.append(w.objekt('zubehoer', [stoff('geraet', (.016, .016, .018), 0.45, glanz=0.5), stoff('weiss', (.50, .49, .46), 0.5), stoff('leder', (.10, .055, .030), 0.7)]))
    x = bpy.data.objects.new('mitte', None); bpy.context.collection.objects.link(x); bpy.data.objects.remove(h); bpy.data.objects.remove(rig)
    for q in o: q.parent = x
    x.scale = (skal,) * 3; mitte = (W2 := P[koerper & (z < 0.2)].mean(0)) if art != 'sitzen' else P[koerper & (np.abs(z - huefte) < 0.05)].mean(0); return x, Vector((mitte[0], mitte[1], boden)) * skal, 0.30 if zub.startswith('stativ') else {'zeigen': 0.27, 'sitzen': -0.16, 'kamera': 0.13, 'telefon': 0.08}.get(art, 0.0)


def leute(nummern):
    """Sonne und Mensch stehen fest, die Kamera geht außen herum: Zeile j zeigt ihn aus der Himmelsrichtung j * 45 Grad (0 = von Norden), 10 Grad von oben."""
    tafel = np.zeros((LH * BLICKE, LW * len(nummern), 4), np.float32); mass = []
    for sp, i in enumerate(nummern):
        t0 = time.time(); s = K.leer(); s.cycles.samples = 160; welt(); x, fuss, vor = mensch(i, random.Random(50 + i)); az = 285 + LEUTE[i][8]; x.rotation_euler = (0, 0, math.pi - math.radians(az)); x.location = -(Matrix.Rotation(math.pi - math.radians(az), 4, 'Z') @ (fuss + Vector((0, -vor, 0)))); a = math.radians(SONNE_AZ); sonne(0); h = math.radians(SONNE_HOCH); bpy.data.objects['sonne'].rotation_euler = Vector((math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h))).to_track_quat('Z', 'Y').to_euler()
        # Boden, der nur Licht zurückwirft und selbst nicht im Bild ist
        g = Wand(); V = Vector; g.vier(V((-6, -6, -.01)), V((6, -6, -.01)), V((6, 6, -.01)), V((-6, 6, -.01)), 0); b = g.objekt('boden', [stoff('b', (.33, .27, .19), 1)]); b.visible_camera = False
        k = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera')); bpy.context.collection.objects.link(k); s.camera = k; k.data.type = 'ORTHO'; k.data.ortho_scale = LM; k.data.clip_end = 200; n = math.radians(10)
        for j in range(BLICKE):
            w = math.radians(j * 45); d = V((math.sin(w) * math.cos(n), math.cos(w) * math.cos(n), math.sin(n))); auf = V((-math.sin(w) * math.sin(n), -math.cos(w) * math.sin(n), math.cos(n))); k.location = d * 60 + auf * (LM / 2 - 0.10); k.rotation_euler = (math.pi / 2 - n, 0, math.pi - w); tafel[j * LH:(j + 1) * LH, sp * LW:(sp + 1) * LW] = K.ausfransen(K.rechne(f'mensch{i}_{j}', LW, LH))
        d = tafel[:, sp * LW:(sp + 1) * LW, 3]; rand = max(d[:, 0].max(), d[:, -1].max()); sag('Mensch', i, LEUTE[i][7], f'{time.time() - t0:.0f} s', '' if rand < 0.3 else 'STÖSST AM RAND AN'); mass.append(round(float(LEUTE[i][3]), 2))
    return tafel, dict(kachel_m=LM, fuss=round(0.10 / LM, 4), spalten=len(nummern), blicke=BLICKE, sitzt=[int(q[7] == 'sitzen') for q in LEUTE], stativ=[int(q[9].startswith('stativ')) for q in LEUTE], groesse=mass)


# ---- Häuser: links 8 Wandstücke von 12 x 3 m (512 x 128 Bildpunkte), rechts oben 4 Dachflächen von 4 x 4 m, rechts unten die Kirche ----
# Rot, Grün, Blau: Anstrich mal Umgebungslicht. Deckung (0,25 bis 1): wie viel Sonne ankommt, wie in bauen.py. Fassaden sind erfunden, in der Art der Häuser
# auf dem Sítio: weiß gekalkt, blauer oder ockerfarbener Streifen am Sockel und um die Fenster, kleine Balkone mit Eisengitter, einzelne gekachelte Wände.
class Fassade(Wand):
    """Stoffe: 0 Putz, 1 Rahmen, 2 Glas, 3 Farbstreifen, 4 dunkles Holz und Eisen, 5 Tuch und Rollladen."""
    def flach(w, y=0.0, x1=12, z1=3): w.kasten(0, x1, y, y + 0.05, 0, z1, 0, 0.5)
    def oeffnung(w, x0, x1, z0, z1, stoff=2, rand=0.14, rahmen=3, y=0.0, laibung=0.16, laden=0.0, teile=2):
        """Fenster oder Tür mit Farbrand, etwas zurückgesetzt, Rollladen teils unten."""
        for a, b, c, d in ((x0 - rand, x0, z0 - rand, z1 + rand), (x1, x1 + rand, z0 - rand, z1 + rand), (x0, x1, z1, z1 + rand), (x0, x1, z0 - rand, z0)): w.kasten(a, b, y - 0.03, y + 0.02, max(0, c), d, rahmen)
        w.kasten(x0, x1, y - 0.012, y + 0.0, z0, z1, stoff, 0.3); t = 0.05                    # dunkle Laibung oben und auf der Schattenseite ersetzt den Rücksprung
        for k in range(teile + 1): a = x0 + (x1 - x0 - t) * k / teile; w.kasten(a, a + t, y - 0.028, y, z0, z1, 1 if stoff == 2 else stoff, 0.9)
        if stoff == 2: w.kasten(x0, x1, y - 0.028, y, (z0 + z1) / 2 - 0.02, (z0 + z1) / 2 + 0.02, 1, 0.9)
        if laden: w.kasten(x0, x1, y - 0.035, y, z1 - (z1 - z0) * laden, z1, 5, 0.5); [w.kasten(x0, x1, y - 0.038, y - 0.035, z1 - 0.07 * k, z1 - 0.07 * k + 0.012, 4) for k in range(1, int((z1 - z0) * laden / 0.07))]
    def gitter(w, x0, x1, y, hoehe=1.0, stab=0.11):
        w.kasten(x0, x1, y - 0.02, y + 0.02, hoehe - 0.05, hoehe, 4); w.kasten(x0, x1, y - 0.02, y + 0.02, 0.10, 0.14, 4)
        for k in range(int((x1 - x0) / stab) + 1): a = x0 + k * stab; w.kasten(a - 0.011, a + 0.011, y - 0.011, y + 0.011, 0.1, hoehe, 4)
    def bogen(w, x0, x1, z0, z1, stoff, y):
        """Rechteck mit halbrundem Abschluss, liegt vor der Wand."""
        r = (x1 - x0) / 2; m = (x0 + x1) / 2; h = z1 - r; w.kasten(x0, x1, y, y + 0.05, z0, h, stoff); V = Vector; P = [V((m + r * math.cos(a), y, h + r * math.sin(a))) for a in np.linspace(0, math.pi, 17)]
        for a, b in zip(P[:-1], P[1:]): w.vier(V((m, y, h)), a, b, V((m, y, h)), stoff)


def waende():
    kalk, kalk2, creme, grau, fliese = (.78, .765, .725), (.74, .72, .67), (.70, .63, .49), (.60, .585, .55), (.33, .42, .50); blau, ocker, stein, rot = (.045, .105, .30), (.55, .33, .070), (.52, .48, .41), (.34, .075, .045); R = random.Random(6)
    def eg(w): w.flach(); w.kasten(0, 12, -0.02, 0, 0, 0.75, 3); w.oeffnung(0.9, 1.9, 0.02, 2.15, 4, teile=1); w.oeffnung(3.1, 4.2, 0.95, 2.15, laden=0.35); w.oeffnung(6.3, 7.3, 0.02, 2.15, 4, teile=2); w.oeffnung(9.2, 10.4, 0.95, 2.15)
    def eg2(w): w.flach(); w.kasten(0, 12, -0.02, 0, 0, 0.6, 3); w.oeffnung(0.6, 3.2, 0.02, 2.3, 5, rahmen=1, teile=1); w.oeffnung(4.6, 5.6, 0.02, 2.15, 4, teile=1); w.oeffnung(7.0, 8.1, 0.95, 2.15, laden=1.0); w.oeffnung(9.7, 10.8, 0.95, 2.15)
    def og(w): w.flach(); [w.oeffnung(a, a + 1.05, 0.85, 2.25, laden=l) for a, l in ((0.9, 0.0), (3.9, 0.5), (6.9, 0.2), (10.0, 1.0))]; w.kasten(0, 12, -0.10, 0, 2.86, 3.0, 1)
    def og_balkon(w):
        w.flach(); w.kasten(0, 12, -0.10, 0, 2.86, 3.0, 1)
        for a, l in ((1.2, 0.0), (5.4, 0.6), (9.4, 0.25)): w.oeffnung(a, a + 1.2, 0.05, 2.25, laden=l); w.kasten(a - 0.5, a + 1.7, -0.62, 0, -0.08, 0.05, 1); w.gitter(a - 0.45, a + 1.65, -0.58)
    def wohn(w, y=1.3):
        w.flach(y); w.oeffnung(0.6, 3.4, 0.05, 2.3, y=y, rahmen=1, teile=3); w.oeffnung(4.2, 5.4, 0.85, 2.2, y=y, rahmen=1, laden=0.5); w.oeffnung(6.6, 9.4, 0.05, 2.3, y=y, rahmen=1, teile=3, laden=0.3); w.oeffnung(10.2, 11.4, 0.85, 2.2, y=y, rahmen=1); w.kasten(0, 12, -0.05, y, -0.16, 0.06, 0); w.kasten(0, 12, -0.05, 0.08, 0.06, 0.95, 0)
        for x in (0.08, 6.0, 11.92): w.kasten(x - 0.10, x + 0.10, 0.0, y, 0, 3, 0)
    def kachel(w):
        w.flach()
        for k in range(75):
            for h in range(19): w.kasten(k * 0.16 + 0.004, k * 0.16 + 0.156, -0.012, 0, h * 0.16 + 0.004, h * 0.16 + 0.156, 3 if (k + h) % 2 else 5, R.random())
        w.kasten(0, 12, -0.10, 0, 2.86, 3.0, 1); [w.oeffnung(a, a + 1.05, 0.70, 2.25, rahmen=1, y=-0.015, laden=l) for a, l in ((1.2, 0.0), (5.4, 0.4), (9.5, 0.0))]
    def laden(w):
        w.flach(); w.oeffnung(0.5, 5.2, 0.35, 2.35, rahmen=1, teile=4); w.oeffnung(6.3, 7.4, 0.02, 2.35, 2, rahmen=1, teile=1); w.oeffnung(8.4, 11.4, 0.35, 2.35, rahmen=1, teile=3); V = Vector
        for a, b in ((0.3, 5.4), (8.2, 11.6)): w.vier(V((a, -1.3, 2.05)), V((b, -1.3, 2.05)), V((b, 0, 2.7)), V((a, 0, 2.7)), 3); w.kasten(a, b, -1.31, -1.29, 1.85, 2.05, 3)
    def giebel(w): w.flach(); w.oeffnung(5.2, 6.0, 1.1, 2.0, rahmen=1); w.rohr([Vector((11.3, -0.05, 0)), Vector((11.3, -0.05, 3))], [0.05, 0.05], 1, 6)
    return [(eg, kalk, blau, (.40, .38, .33)), (eg2, kalk, ocker, (.44, .43, .40)), (og, kalk, blau, (.50, .48, .43)), (og_balkon, kalk2, ocker, (.50, .48, .43)), (wohn, creme, stein, (.46, .44, .40)), (kachel, kalk, fliese, (.62, .64, .64)), (laden, kalk2, rot, (.5, .5, .5)), (giebel, kalk2, stein, (.5, .5, .5))], stein


def kirche():
    """Drei Stücke für die Wallfahrtskirche, 24 m hoch: Mitte der Front mit Portal, Giebel und Fenstern, Turm mit Glockenöffnung, Wand des Schiffs (12 m hoch)."""
    def front(w):
        w.flach(x1=12, z1=24); w.bogen(4.6, 7.4, 0, 5.0, 1, -0.12); w.bogen(5.0, 7.0, 0, 4.6, 4, -0.16)
        for x in (1.4, 9.0): w.bogen(x, x + 1.6, 1.0, 4.2, 1, -0.10); w.bogen(x + 0.25, x + 1.35, 1.2, 3.95, 2, -0.14)
        for x in (1.3, 5.0, 8.7): w.kasten(x, x + 2.0, -0.10, 0, 7.0, 10.6, 1); w.kasten(x + 0.3, x + 1.7, -0.14, 0, 7.3, 10.3, 2); w.kasten(x + 0.95, x + 1.05, -0.16, 0, 7.3, 10.3, 1)
        for z in (5.9, 11.8, 17.4): w.kasten(0, 12, -0.35, 0, z, z + 0.45, 1)
        for x in (0.0, 3.9, 7.5, 11.4): w.kasten(x, x + 0.6, -0.18, 0, 0, 17.4, 1)
        w.bogen(5.0, 7.0, 13.2, 16.2, 1, -0.10); w.bogen(5.3, 6.7, 13.5, 15.9, 2, -0.14)
    def turm(w):
        w.flach(x1=6, z1=24); w.kasten(0, 0.75, -0.16, 0, 0, 24, 1); w.kasten(5.25, 6, -0.16, 0, 0, 24, 1); [w.kasten(0, 6, -0.4, 0, z, z + 0.45, 1) for z in (5.9, 11.8, 17.4, 23.5)]
        w.bogen(1.9, 4.1, 18.4, 22.6, 1, -0.10); w.bogen(2.25, 3.75, 18.6, 22.2, 4, -0.14); w.kasten(2.2, 3.8, -0.1, 0, 7.6, 10.0, 1); w.kasten(2.45, 3.55, -0.14, 0, 7.85, 9.75, 2)
    def schiff(w): w.flach(x1=6, z1=12); w.kasten(0, 6, -0.03, 0, 0, 1.0, 3); w.kasten(0, 0.5, -0.12, 0, 0, 12, 1); w.kasten(0, 6, -0.3, 0, 11.5, 12, 1); w.bogen(2.0, 4.0, 5.6, 9.4, 1, -0.08); w.bogen(2.25, 3.75, 5.85, 9.1, 2, -0.12); w.kasten(2.1, 3.9, -0.08, 0, 1.4, 3.4, 1); w.kasten(2.35, 3.65, -0.12, 0, 1.65, 3.15, 2)
    return [(front, 12, 24, (512, 512, 256, 512)), (turm, 6, 24, (768, 512, 128, 512)), (schiff, 6, 12, (896, 512, 128, 256))]


def haeuser():
    tafel = np.zeros((1024, 1024, 4), np.float32); tafel[..., 3] = 1; alle, stein = waende(); alle = [(f, 12, 3, (0, i * 128, 512, 128), (a, stein if i in (4, 5, 6, 7) else (.68, .665, .62), b, d)) for i, (f, a, b, d) in enumerate(alle)] + [(f, b, h, o, ((.78, .765, .72), (.50, .455, .37), (.045, .105, .30), (.2, .2, .2))) for f, b, h, o in kirche()]
    for i, (bau, br, ho, (px, py, pw, ph), (putz, rahmen, band, tuch)) in enumerate(alle):
        teil = []
        for licht in ('himmel', 'sonne'):
            s = K.leer(); s.cycles.samples = 128; s.render.film_transparent = False; w = Fassade(); bau(w)
            if licht == 'himmel':
                st = [stoff('putz', putz, 0.9, streu=0.02, glanz=0.05), stoff('rahmen', rahmen, 0.8, streu=0.03, glanz=0.1), stoff('glas', (.030, .042, .050), 0.10, streu=0, glanz=1.0), stoff('band', band, 0.8, streu=0.08, glanz=0.1), stoff('dunkel', (.040, .052, .046), 0.6, streu=0.2, glanz=0.2), stoff('tuch', tuch, 0.8, streu=0.08, glanz=0.1)]; welt((1, 1, 1), (0.60, 0.56, 0.48))
                t = st[0].node_tree; g, n, m, k = (t.nodes.new(x) for x in ('ShaderNodeTexCoord', 'ShaderNodeTexNoise', 'ShaderNodeMapRange', 'ShaderNodeMix')); q = t.nodes.new('ShaderNodeVectorMath'); q.operation = 'MULTIPLY'; q.inputs[1].default_value = (1.0, 1.0, 0.30); t.links.new(g.outputs['Object'], q.inputs[0]); t.links.new(q.outputs[0], n.inputs['Vector']); n.inputs['Scale'].default_value = 0.8; n.inputs['Detail'].default_value = 6; [setattr(m.inputs[x], 'default_value', v) for x, v in (('From Min', 0.42), ('From Max', 0.72), ('To Min', 0.0), ('To Max', 0.38))]; t.links.new(n.outputs['Fac'], m.inputs['Value']); k.data_type = 'RGBA'; b = t.nodes['Principled BSDF']; alt = b.inputs['Base Color'].links[0].from_socket; t.links.new(alt, k.inputs[6]); k.inputs[7].default_value = (.44, .40, .33, 1); t.links.new(m.outputs['Result'], k.inputs['Factor']); t.links.new(k.outputs[2], b.inputs['Base Color'])      # Regenspuren und Salz auf dem Kalk
            else: st = [stoff('x', (0.5, 0.5, 0.5), 1, streu=0, glanz=0)] * 6; welt((0, 0, 0), (0, 0, 0)); sonne(36, 24); s.cycles.max_bounces = 0
            w.kasten(-3, br + 3, -0.40, 0.3, ho, ho + 0.10, 1); w.kasten(-3, br + 3, 3.6, 3.7, -1, ho + 1, 0); w.objekt('wand', st)      # Dachüberstand, dahinter dunkel zu
            k = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera')); bpy.context.collection.objects.link(k); s.camera = k; k.data.type = 'ORTHO'; k.data.ortho_scale = max(br, ho); k.location = (br / 2, -30, ho / 2); k.rotation_euler = (math.pi / 2, 0, 0); teil.append(K.rechne(f'wand{i}_{licht}', pw, ph)[..., :3])
        voll = 0.5 * math.cos(math.radians(36)) * math.cos(math.radians(24)); f = tafel[py:py + ph, px:px + pw]; f[..., :3] = teil[0]; f[..., 3] = 0.25 + 0.75 * np.clip(teil[1].mean(2) / (np.mean(K.SONNE) * voll), 0, 1); sag('Wand', i, 'Farbe', teil[0].mean((0, 1)).round(2), 'Sonne', f[..., 3].mean().round(2))
    # Dächer: gewölbte Ziegel (Hohlpfannen) in drei Mischungen, bemoost und nachgedunkelt, dazu ein Flachdach. Kachelbar
    r = np.random.default_rng(8); y, x = np.mgrid[0:256, 0:256] / 256; fleck = sum(np.cos(2 * np.pi * (a * x + b * y) + r.uniform(0, 6.3)) * r.uniform(0.3, 1) for a in range(-4, 5) for b in range(0, 5) if a or b); fleck /= fleck.std()
    def ziegel(farben, streu): z, q = np.floor(y * 11).astype(int), np.floor(x * 18).astype(int); f = np.array(farben)[r.integers(0, len(farben), (11, 18))][z, q]; h = (1 + streu * r.uniform(-1, 1, (11, 18))[z, q]) * (0.56 + 0.44 * np.sin(np.pi * ((x * 18) % 1)) ** 0.8) * (1 - 0.42 * np.exp(-((y * 11) % 1) / 0.13)) * (1 + 0.10 * fleck); return f * h[..., None]
    platte = np.array([0.37, 0.34, 0.30]) * (1 + 0.05 * fleck + 0.05 * r.normal(size=(256, 256)))[..., None]
    for i, d in enumerate((ziegel(((.46, .175, .085), (.52, .235, .125), (.38, .130, .068)), 0.18), ziegel(((.40, .185, .11), (.29, .145, .095), (.45, .27, .17)), 0.22), ziegel(((.50, .255, .150), (.54, .32, .20)), 0.15), platte)): tafel[(i // 2) * 256:(i // 2 + 1) * 256, 512 + (i % 2) * 256:768 + (i % 2) * 256, :3] = np.clip(d, 0, 1)
    tafel[768:1024, 896:1024, :3] = np.array([.20, .185, .165]); return tafel


# ---- Körnung: Erde mit Steinen, Fels, Sand. Kachelbar, mit der echten Sonnenrichtung gerechnet. Gespeichert ist nur, wie viel heller oder dunkler als das Mittel ----
def periodisch(n, von, bis, steil, seed):
    """Rauschen, das sich am Rand wiederholt. von, bis: Wellen je Kachel."""
    r = np.random.default_rng(seed); f = np.fft.fftfreq(n) * n; k = np.hypot(*np.meshgrid(f, f)); a = np.where((k >= von) & (k <= bis), np.maximum(k, 1) ** -steil, 0); q = np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) * a).real; return q / q.std()


def stempel(h, x, y, form):
    """Form (Funktion von dx, dy in Bildpunkten) mit Umlauf eintragen. form gibt Fenster und Werte."""
    n = len(h); R, f = form; i = np.arange(math.floor(x) - R, math.floor(x) + R + 1); j = np.arange(math.floor(y) - R, math.floor(y) + R + 1); X, Y = np.meshgrid(i - x, j - y); return np.ix_(j % n, i % n), f(X, Y)


def relief(art, n=1024):
    """Höhe in m, Farbe je Punkt und Kantenlänge der Kachel. Zeilen nach Norden."""
    r = np.random.default_rng(dict(erde=3, stein=5, sand=7, mulden=9, reifen=11)[art]); eins = np.ones((n, n, 1))
    if art == 'erde':
        g = 5.0; px = n / g; h = 0.012 * periodisch(n, 2, 14, 1.0, 1) + 0.0035 * periodisch(n, 14, 90, 0.8, 2) + 0.0012 * periodisch(n, 90, 400, 0.3, 3); f = np.array([.37, .262, .160]) * eins * (1 + 0.10 * periodisch(n, 3, 30, 0.9, 4) + 0.05 * periodisch(n, 60, 400, 0.2, 5))[..., None]; tr = np.clip(0.6 + periodisch(n, 2, 8, 1, 6), 0, 1)
        for _ in range(26):                                             # Trittspuren, vom Wind verwaschen
            w = r.uniform(0, 6.3); c, s = math.cos(w), math.sin(w); o, v = stempel(h, *r.uniform(0, n, 2), (int(0.30 * px), lambda X, Y: np.exp(-(np.abs((X * c + Y * s) / (0.14 * px)) ** 4 + np.abs((-X * s + Y * c) / (0.048 * px)) ** 4)))); h[o] -= 0.011 * v; f[o] *= 1 - 0.05 * v[..., None]
        for _ in range(1500):                                          # Steine: viele kleine, wenige große, kantig
            a = 0.0065 * (1 - r.random()) ** -0.62; a = min(a, 0.075)
            x, y = r.uniform(0, n, 2)
            if r.random() > 0.25 + 0.75 * tr[int(y), int(x)]: continue
            w, e = r.uniform(0, 6.3), r.uniform(0.6, 1); c, s = math.cos(w), math.sin(w); q = r.uniform(3, 6); R = int(a * px * 1.6) + 2; hoch = a * r.uniform(0.45, 0.8); kipp = r.uniform(-0.35, 0.35, 2)
            def form(X, Y): U, V = (X * c + Y * s) / (a * px), (-X * s + Y * c) / (a * e * px); d = (np.abs(U) ** q + np.abs(V) ** q) ** (1 / q); return np.stack([np.clip(1 - d ** 3.5, 0, 1) ** 0.5 * (1 + kipp[0] * U + kipp[1] * V), (d < 0.98) * 1.0])
            o, v = stempel(h, x, y, (R, form)); h[o] = np.maximum(h[o], h[o] * 0.4 + hoch * v[0] - 0.12 * a) * v[1] + h[o] * (1 - v[1]); f[o] = f[o] * (1 - v[1][..., None]) + (np.array([.50, .43, .33]) * r.uniform(0.6, 1.15) * (1 + r.uniform(-0.05, 0.05, 3))) * v[1][..., None]
        return h, f, g
    if art == 'stein':
        g = 4.0; a, b = periodisch(n, 2, 24, 1.1, 1), periodisch(n, 2, 24, 1.1, 2); kamm = 1 - np.abs(a) ** 0.7; h = 0.050 * periodisch(n, 1, 9, 1.4, 3) + 0.020 * kamm + 0.0085 * periodisch(n, 10, 90, 0.9, 4) + 0.0026 * periodisch(n, 90, 420, 0.4, 5); lage = np.mgrid[0:n, 0:n][0] / n; w = lage * 9 + 0.35 * periodisch(n, 1, 6, 1.5, 6) * 0.6; h += 0.020 * np.abs((w % 1) - 0.5)                      # Bänke
        rr = periodisch(n, 1, 5, 1.6, 12); riss = np.exp(-(rr / 0.012) ** 2) * np.clip(0.4 + b, 0, 1); h -= 0.030 * riss; loch = np.clip(periodisch(n, 20, 70, 0.4, 7) - 1.5, 0, 1); h -= 0.022 * loch; f = np.array([.46, .36, .24]) * eins * (1 + 0.12 * periodisch(n, 3, 40, 0.9, 8) - 0.35 * riss - 0.3 * loch)[..., None]; return h, np.clip(f, 0.03, 1), g
    if art in ('mulden', 'reifen'):                                     # Mulden: vertretener, vom Wind geglätteter Sand. Reifen: Spur eines Geländewagens entlang des Strands
        g = 24.0; px = n / g; f = np.array([.52, .405, .265]) * eins
        if art == 'reifen':
            h = 0.004 * periodisch(n, 2, 20, 1.0, 21); X, Y = np.meshgrid(np.arange(n) / px, np.arange(n) / px)
            for x0, w, alt in ((7.0, 0.9, 1.0), (15.5, 1.6, 0.45)):
                for sei in (-0.8, 0.8): m = x0 + sei + w * np.sin(2 * np.pi * Y / g + x0); a = np.abs((X - m + g / 2) % g - g / 2); h += alt * (-0.045 * np.clip(1 - (a / 0.15) ** 4, 0, 1) * (0.75 + 0.25 * np.sign(np.sin(2 * np.pi * Y / 0.1875))) + 0.028 * np.exp(-((a - 0.21) / 0.06) ** 2))
            return h, f, g
        h = 0.050 * periodisch(n, 2, 14, 1.3, 22) + 0.012 * periodisch(n, 14, 60, 1.0, 23)
        for _ in range(1500): a, t = r.uniform(0.13, 0.34), r.uniform(0.012, 0.05); w = r.uniform(0, 6.3); c, s = math.cos(w), math.sin(w); o, v = stempel(h, *r.uniform(0, n, 2), (int(a * px * 3) + 2, lambda X, Y: (lambda d: -np.exp(-d ** 2) + 0.35 * np.exp(-((d - 1.5) / 0.45) ** 2))(np.hypot((X * c + Y * s) / (a * px * 1.35), (-X * s + Y * c) / (a * px))))); h[o] += t * v
        return h, f, g
    g = 6.0; px = n / g; h = 0.016 * periodisch(n, 1, 7, 1.2, 1) + 0.0042 * periodisch(n, 7, 40, 0.8, 2) + 0.0009 * periodisch(n, 80, 420, 0.1, 3); f = np.array([.52, .405, .265]) * eins * (1 + 0.04 * periodisch(n, 2, 20, 1, 4) + 0.045 * periodisch(n, 150, 500, 0, 5))[..., None]
    for spur, (x0, y0, dx, dy, alt) in enumerate(((0.10, 0.0, 0, 1, 1.0), (0.0, 0.32, 1, 0, 0.45), (0.45, 0.0, 1, 1, 0.8), (0.78, 0.0, 0, 1, 0.3), (0.0, 0.80, 1, 1, 0.55))):      # Spuren laufen über den Rand weiter
        L = math.hypot(dx, dy) * g; z = round(L / 0.72); w = math.atan2(dy, dx)
        for k in range(z):
            t = k / z; sei = 0.10 * (1 if k % 2 else -1); wo = (x0 * g + dx * g * t - math.sin(w) * (sei + 0.16 * math.sin(2 * math.pi * t)), y0 * g + dy * g * t + math.cos(w) * (sei + 0.16 * math.sin(2 * math.pi * t))); v = w + r.uniform(-0.2, 0.2); c, s = math.cos(v), math.sin(v)
            def form(X, Y): U, V = (X * c + Y * s) / px, (-X * s + Y * c) / px; d = np.sqrt((U / 0.155) ** 2 + (V / (0.062 + 0.02 * (U > 0))) ** 2); return -0.036 * np.clip(1 - d ** 3, 0, 1) ** 0.6 - 0.012 * np.exp(-((U - 0.09) ** 2 + V ** 2) / 0.003) + 0.014 * np.exp(-((d - 1.25) / 0.22) ** 2) * (1 + 0.6 * np.sign(-U))
            o, v2 = stempel(h, wo[0] * px, wo[1] * px, (int(0.34 * px), form)); h[o] += alt * v2
    for _ in range(170):                                                # Muschelsplitter, Tang, Hölzchen
        a = r.uniform(0.004, 0.012); d = r.random() < 0.45; o, v = stempel(h, *r.uniform(0, n, 2), (int(a * px * 3) + 2, lambda X, Y: np.exp(-(X ** 2 + (Y * 1.6) ** 2) / (a * px) ** 2))); h[o] += 0.006 * v; f[o] = f[o] * (1 - v[..., None]) + np.array((.13, .09, .055) if d else (.66, .62, .54)) * v[..., None]
    return h, f, g


def korn(art, aus_n):
    s = K.leer(); s.cycles.samples = 160; s.render.film_transparent = False; welt(unten=(.30, .25, .19)); n = 768; h, f, g = relief(art); m = len(h); i = (np.arange(n + 1) * m / n).astype(int) % m if m != n else np.arange(n + 1) % n; H, F = h[np.ix_(i, i)], f[np.ix_(i, i)]; x = np.arange(n + 1) * g / n; X, Y = np.meshgrid(x, x)
    v = np.stack([X, Y, H], -1).reshape(-1, 3).astype(np.float32); k = np.arange((n + 1) ** 2).reshape(n + 1, n + 1); q = np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]], -1).reshape(-1, 4).astype(np.int32); me = bpy.data.meshes.new(art); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); me.loops.add(q.size); me.loops.foreach_set('vertex_index', q.ravel()); me.polygons.add(len(q)); me.polygons.foreach_set('loop_start', np.arange(0, q.size, 4, dtype=np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(q), bool)); me.update(calc_edges=True)
    a = me.attributes.new('farbe', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[F.reshape(-1, 3), np.ones(len(v))].astype(np.float32).ravel()); mt = bpy.data.materials.new('m'); mt.use_nodes = True; b = mt.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0; t = mt.node_tree.nodes.new('ShaderNodeAttribute'); t.attribute_name = 'farbe'; mt.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color']); me.materials.append(mt); netze = [(me, 0)]
    if art == 'erde':                                                    # niedergetretene Halme und Grasstoppeln, in Flecken
        r = random.Random(4); w = Netz(); tr = periodisch(256, 1, 6, 1.2, 9)
        for _ in range(5200):
            x0, y0 = r.uniform(0, g), r.uniform(0, g); d = tr[int(y0 / g * 256), int(x0 / g * 256)]
            if r.random() > 0.10 + 0.62 * max(0.0, d): continue
            a = r.uniform(0, 6.3); l = r.uniform(0.03, 0.14); z = H[int(y0 / g * n), int(x0 / g * n)]; p = Vector((x0, y0, z - 0.002)); e = p + Vector((math.cos(a) * l, math.sin(a) * l, l * r.uniform(0.05, 0.75))); q = Vector((-math.sin(a), math.cos(a), 0)) * r.uniform(0.0012, 0.0024); w.vier(p - q, p + q, e + q * 0.4, e - q * 0.4, 1 if r.random() < 0.28 else 0, r.random())
        o = w.objekt('halme', [stoff('stroh', (.44, .345, .19), 0.8, 0.15, 0.1, 0.2), stoff('halm', (.135, .150, .055), 0.7, 0.2, 0.1, 0.2)]); netze.append((o.data, 0)); bpy.data.objects.remove(o)
    for d, _ in netze:
        for i in (-1, 0, 1):
            for j in (-1, 0, 1): o = bpy.data.objects.new('k', d); o.location = (i * g, j * g, 0); bpy.context.collection.objects.link(o)
    # Fels steht im Spiel meist senkrecht: Licht schräg von oben links statt der echten Richtung
    az, ho = (math.radians(315), 32) if art == 'stein' else (math.radians(SONNE_AZ), SONNE_HOCH if art in ('sand', 'mulden', 'reifen') else 22); ho = math.radians(ho); sonne(0); bpy.data.objects['sonne'].rotation_euler = Vector((math.sin(az) * math.cos(ho), math.cos(az) * math.cos(ho), math.sin(ho))).to_track_quat('Z', 'Y').to_euler()
    k = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera')); bpy.context.collection.objects.link(k); s.camera = k; k.data.type = 'ORTHO'; k.data.ortho_scale = g; k.location = (g / 2, g / 2, 20); b = K.rechne('korn_' + art, aus_n, aus_n)[..., :3].astype(float)
    # Langsame Schwankungen heraus, sonst sieht man die Wiederholung
    fr = np.fft.fftfreq(aus_n) * aus_n; k = np.hypot(*np.meshgrid(fr, fr)); tief = np.exp(-(k / 2.2) ** 2); grob = np.stack([np.fft.ifft2(np.fft.fft2(b[..., c]) * tief).real for c in range(3)], -1); b = b / grob; b = b if art == 'erde' else np.repeat(b.mean(2, keepdims=True), 3, 2); b /= b.mean((0, 1)); sag('Korn', art, f'Streuung {b.std():.2f}, hellste Stelle {b.max():.1f}')
    b = np.clip(b * 0.5, 0, 1); return np.dstack([np.where(b <= 0.04045, b / 12.92, ((b + 0.055) / 1.055) ** 2.4), np.ones(b.shape[:2])]), g      # speichere() rechnet nach sRGB, das hier hebt es auf: im Bild steht Wert / 2


def probe(t, name): q = np.array([0.42, 0.40, 0.36]); speichere(np.dstack([t[..., :3] * t[..., 3:] + q * (1 - t[..., 3:]), np.ones(t.shape[:2])]), os.path.join(K.ZW, f'probe_{name}.png'))


if __name__ == '__main__':
    A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['pflanzen', 'leute', 'haeuser', 'korn']
    if A[0] == 'probe':
        if A[1] == 'pflanzen': probe(pflanzen(A[2:])[0], 'pflanzen')
        if A[1] == 'leute': probe(leute([int(q) for q in A[2:]])[0], 'leute')
        if A[1] == 'korn': [speichere(korn(q, 512)[0], os.path.join(K.ZW, f'probe_{q}.png')) for q in A[2:]]
    else:
        if 'pflanzen' in A: t, m = pflanzen(list(PFLANZEN)); speichere(t, aus('pflanzen'), 84); merke('pflanzen', m); probe(t, 'pflanzen')
        if 'leute' in A: t, m = leute(range(len(LEUTE))); speichere(t, aus('leute'), 86); merke('leute', m); probe(t, 'leute')
        if 'haeuser' in A: t = haeuser(); speichere(t, aus('haeuser'), 90); speichere(np.dstack([t[..., :3] * (1.6 * t[..., 3:] - 0.04), np.ones(t.shape[:2])]), os.path.join(K.ZW, 'probe_haeuser.png'))
        if 'korn' in A:
            m = json.load(open(os.path.join(ZIEL, 'tafeln.json'))).get('korn', {}) if os.path.exists(os.path.join(ZIEL, 'tafeln.json')) else {}
            nur = [q for q in A if q in ('erde', 'stein', 'sand')] or ['erde', 'stein', 'sand']
            for q, n, guete in (('erde', 1024, 72), ('stein', 768, 72), ('sand', 768, 70)):
                if q not in nur: continue
                t, m[q] = korn(q, n)
                if q == 'sand': t[..., 0], t[..., 2] = korn('mulden', n)[0][..., 0], korn('reifen', n)[0][..., 0]; guete = 82      # grün: Körner und Fußspuren (6 m), rot: Mulden (24 m), blau: Reifenspuren (24 m)
                speichere(t, aus(q), guete); speichere(t, os.path.join(K.ZW, f'probe_{q}.png'))
            merke('korn', m)
