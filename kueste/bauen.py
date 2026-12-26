# Rechnet die Bilder für die Küste: Pflanzen, Hauswände, Dächer. Sonne und Land stehen im Spiel fest, darum steckt das teure Licht hier
# und nicht im Shader. Aufruf (Blender 5.2 ohne Fenster), Teile einzeln oder alle:
#   /Applications/Blender.app/Contents/MacOS/Blender --background --disable-autoexec --python kueste/bauen.py -- baeume haeuser
#   … -- probe palme_a kasuarine       rechnet nur diese Pflanzen und legt die Tafel nach daten/kueste/zwischen/probe.png
# Alle Pflanzen sind hier selbst gebaut, höchstens 16 Spalten (4 Bit in der Landschaftsdatei). Für die Dächer braucht es daten/kueste/corrugated_iron_02 (Poly Haven, CC0, Blender 1k).
# Schreibt public/kueste-baeume.webp, kueste-haeuser.webp, kueste-sand.webp und pipeline-boden.webp. Die Maße der Pflanzen stehen in daten/kueste/zwischen/baeume.json
# und kommen mit colab/landschaft_pipeline.py in die Landschaftsdatei. Die Bilder nie von Hand ändern.
#
# Farben im Bild sind Licht, nicht Anstrich: Farbe mal (Sonne + Himmel) wie in licht() in src/land.js, linear, als sRGB gepackt.
import bpy, json, math, os, random, sys, time
import numpy as np
from mathutils import Vector
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); DATEN = os.path.join(WURZEL, 'daten', 'kueste'); ZW = os.path.join(DATEN, 'zwischen'); os.makedirs(ZW, exist_ok=True)
ARG = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['baeume', 'haeuser']
KACHEL, WINKEL = 256, (0, 45, 90, 135, 180)              # Pixel je Bild. Winkel zwischen Blick und Sonne: 0 = Sonne im Rücken, 180 = Gegenlicht. Die Sonne steht rechts, für links wird gespiegelt
HOCH = 22.4                                              # Sonnenhöhe von Pipeline, siehe SPOTS in src/spot.js
SONNE, HIMMEL, BODEN = (2.1, 1.75, 1.32), (0.30, 0.36, 0.46), (0.24, 0.21, 0.15)      # wie licht() in src/land.js


# ---- Grundlagen ----
def leer():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'METAL' if sys.platform == 'darwin' else 'NONE'; p.get_devices()
    for d in p.devices: d.use = d.type != 'CPU'
    s.cycles.device = 'GPU' if any(d.type != 'CPU' for d in p.devices) else 'CPU'; s.cycles.samples = 96; s.cycles.use_denoising = False; s.cycles.max_bounces = 8; s.cycles.transparent_max_bounces = 24; s.cycles.sample_clamp_indirect = 4
    s.render.film_transparent = True; s.render.use_persistent_data = True; s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_mode = 'RGBA'; s.view_settings.view_transform = 'Standard'; return s


def welt(oben=HIMMEL, unten=BODEN):
    """Himmel oben, warmes Licht vom Sand unten."""
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; t = w.node_tree; t.nodes.clear(); n = t.nodes.new
    k, s, r, b, o = n('ShaderNodeTexCoord'), n('ShaderNodeSeparateXYZ'), n('ShaderNodeMapRange'), n('ShaderNodeMix'), n('ShaderNodeBackground'); a = n('ShaderNodeOutputWorld'); b.data_type = 'RGBA'
    r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = -0.15, 0.15; t.links.new(k.outputs['Generated'], s.inputs[0]); t.links.new(s.outputs['Z'], r.inputs['Value']); t.links.new(r.outputs['Result'], b.inputs['Factor'])
    b.inputs[6].default_value, b.inputs[7].default_value = (*unten, 1), (*oben, 1); t.links.new(b.outputs[2], o.inputs['Color']); t.links.new(o.outputs[0], a.inputs['Surface'])


def sonne(phi, hoch=HOCH):
    """phi: Winkel zwischen Blick und Sonne, die Kamera schaut nach +y, die Sonne steht rechts."""
    o = bpy.data.objects.get('sonne') or bpy.data.objects.new('sonne', bpy.data.lights.new('sonne', 'SUN'))
    if not o.users_collection: bpy.context.collection.objects.link(o)
    o.data.energy = math.pi; o.data.color = SONNE; o.data.angle = math.radians(0.6); a, h = math.radians(phi), math.radians(hoch); d = Vector((math.sin(a) * math.cos(h), -math.cos(a) * math.cos(h), math.sin(h))); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()


def stoff(name, farbe, rau=0.6, durch=0.0, glanz=0.4, streu=0.12):
    """Einfacher Stoff mit etwas Farbstreuung je Teil. durch: Anteil Licht, der durch das Blatt scheint."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rau; b.inputs['Specular IOR Level'].default_value = glanz
    a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'ton'; h = t.nodes.new('ShaderNodeMix'); h.data_type = 'RGBA'; f = np.array(farbe); h.inputs[6].default_value = (*(f * (1 - 2.2 * streu)), 1); h.inputs[7].default_value = (*np.clip(f * (1 + 2.2 * streu) + (0.012 if durch else 0), 0, 1), 1)
    t.links.new(a.outputs['Fac'], h.inputs['Factor']); t.links.new(h.outputs[2], b.inputs['Base Color'])
    if durch:
        l = t.nodes.new('ShaderNodeBsdfTranslucent'); q = t.nodes.new('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = 'MULTIPLY'; q.inputs['Factor'].default_value = 1; q.inputs[7].default_value = (1.35, 1.5, 0.6, 1); t.links.new(h.outputs[2], q.inputs[6]); t.links.new(q.outputs[2], l.inputs['Color'])
        x = t.nodes.new('ShaderNodeMixShader'); x.inputs[0].default_value = durch; t.links.new(b.outputs[0], x.inputs[1]); t.links.new(l.outputs[0], x.inputs[2]); t.links.new(x.outputs[0], t.nodes['Material Output'].inputs['Surface'])
    return m


class Netz:
    """Sammelt Vierecke, je Viereck ein Stoff und ein Farbton zwischen 0 und 1."""
    def __init__(s): s.v, s.f, s.m, s.t = [], [], [], []
    def vier(s, a, b, c, d, stoff=0, ton=0.5): n = len(s.v); s.v += [a, b, c, d]; s.f.append((n, n + 1, n + 2, n + 3)); s.m.append(stoff); s.t.append(ton)
    def rohr(s, punkte, radien, stoff=0, ecken=8, ton=lambda i: 0.5):
        r0 = None
        for i, (p, r) in enumerate(zip(punkte, radien)):
            d = (punkte[min(i + 1, len(punkte) - 1)] - punkte[max(i - 1, 0)]).normalized(); u = d.orthogonal() if abs(d.z) < 0.9 else Vector((1, 0, 0)); u = (u - d * u.dot(d)).normalized(); w = d.cross(u); ring = [p + (u * math.cos(k * 2 * math.pi / ecken) + w * math.sin(k * 2 * math.pi / ecken)) * r for k in range(ecken)]
            if r0:
                for k in range(ecken): s.vier(r0[k], r0[(k + 1) % ecken], ring[(k + 1) % ecken], ring[k], stoff, ton(i))
            r0 = ring
    def objekt(s, name, stoffe):
        m = bpy.data.meshes.new(name); m.from_pydata(s.v, [], s.f); [m.materials.append(x) for x in stoffe]; m.polygons.foreach_set('material_index', s.m); a = m.attributes.new('ton', 'FLOAT', 'FACE'); a.data.foreach_set('value', s.t); m.update(); o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o


# ---- Pflanzen: jede baut sich um den Ursprung und nennt Höhe und Breite der Krone in m ----
def palme(rng, hoehe, neigung, wedel=26, laenge=4.3):
    """Kokospalme: gebogener Stamm mit Ringen, Wedel mit einzelnen Fiedern, unten ein paar trockene."""
    n = Netz(); a = rng.uniform(-0.5, 0.5); weg = lambda t: Vector((neigung * t ** 1.7 * math.cos(a), neigung * t ** 1.7 * math.sin(a), hoehe * t)); P = [weg(i / 26) for i in range(27)]; n.rohr(P, [0.21 - 0.09 * (i / 26) ** 0.7 + (0.12 * max(0, 1 - i / 2)) + 0.012 * (i % 2) for i in range(27)], 0, 9, lambda i: rng.uniform(0.15, 0.85)); top = P[-1]
    for i in range(wedel):
        alt = i / (wedel - 1); az = i * 2.39996 + rng.uniform(-0.25, 0.25); heb = math.radians(78 - 112 * alt ** 0.85 + rng.uniform(-7, 7)); l = laenge * rng.uniform(0.86, 1.08) * (0.72 + 0.28 * math.sin(math.pi * min(1, 0.25 + alt))); haengt = 1.05 + 0.5 * rng.random(); tot = 1 if alt > 0.93 else 0; st = 2 if tot else 1; ton = rng.uniform(0.2, 0.9)
        q = top.copy(); w = heb; h = Vector((math.cos(az), math.sin(az), 0)); quer = Vector((-h.y, h.x, 0)); teile = 34; pk = [q.copy()]
        for k in range(teile): w -= haengt * (0.35 + k / teile) / teile * 1.15; q = q + (h * math.cos(w) + Vector((0, 0, math.sin(w)))) * l / teile; pk.append(q.copy())
        n.rohr(pk[::3], [0.035 * (1 - j / 13) + 0.006 for j in range(len(pk[::3]))], st, 4, lambda j: ton)
        for k in range(3, teile + 1):
            f = k / teile; fl = 0.92 * math.sin(math.pi * min(1, 0.13 + 0.87 * f) ** 0.72) ** 0.6 * (laenge / 4.3) + 0.06; d = (pk[k] - pk[k - 1]).normalized(); auf = quer.cross(d); auf = auf if auf.z > 0 else -auf
            for s in (-1, 1):
                for z in (0, 0.5):
                    p = pk[k - 1].lerp(pk[k], z); r = (quer * s * (0.80 + rng.uniform(-0.08, 0.08)) + d * (0.52 + 0.3 * f) + auf * (0.22 - 0.3 * tot + rng.uniform(-0.1, 0.1))).normalized(); m = p + r * fl * 0.5; e = m + (r + Vector((0, 0, -0.85 - rng.uniform(0, 0.5) - 1.2 * tot))).normalized() * fl * 0.52; b = d * 0.030
                    n.vier(p - b, p + b, m + b * 1.1, m - b * 1.1, st, ton); n.vier(m - b * 1.1, m + b * 1.1, e + b * 0.15, e - b * 0.15, st, ton)
    for i in range(9):
        c = top + Vector((math.cos(i * 2.4) * 0.26, math.sin(i * 2.4) * 0.26, -0.25 - 0.13 * (i % 3))); R = 0.13; n.rohr([c + Vector((0, 0, z * R)) for z in (-1, -0.6, 0, 0.6, 1)], [0.02, R * 0.8, R, R * 0.8, 0.02], 3, 7, lambda j: rng.uniform(0.2, 0.8))
    return n.objekt('palme', [stoff('stamm', (0.20, 0.175, 0.145), 0.9, streu=0.2), stoff('wedel', (0.055, 0.095, 0.022), 0.38, 0.30, 0.5, 0.2), stoff('trocken', (0.20, 0.135, 0.07), 0.8, 0.15), stoff('nuss', (0.10, 0.115, 0.03), 0.5)])


def kasuarine(rng, hoehe=14.0, breit=5.2):
    """Kasuarine (Ironwood): graugrüne, hängende Nadelbüschel an ausladenden Ästen, unregelmäßiger Umriss."""
    n = Netz(); P = [Vector((0.35 * math.sin(i * 0.5), 0.3 * math.cos(i * 0.4) - 0.3, hoehe * 0.97 * i / 20)) for i in range(21)]; n.rohr(P, [0.30 * (1 - i / 21) ** 0.8 + 0.02 for i in range(21)], 0, 8, lambda i: rng.uniform(0.2, 0.8))
    for i in range(92):
        t = 0.13 + 0.85 * (i + rng.random()) / 92; s = P[int(t * 20)].lerp(P[min(20, int(t * 20) + 1)], t * 20 % 1); az = i * 2.39996 + rng.uniform(-0.5, 0.5); l = breit * (1.0 - 0.66 * max(0, t - 0.35) / 0.65) * (0.45 + 0.55 * min(1, t / 0.38)) * (0.45 + 0.75 * rng.random() ** 0.8); h = Vector((math.cos(az), math.sin(az), 0)); w = math.radians(rng.uniform(12, 62)); q = s.copy(); A = [q.copy()]
        for k in range(8): q = q + (h * math.cos(w) + Vector((0, 0, math.sin(w)))) * l / 8; w -= 0.05; A.append(q.copy())
        n.rohr(A, [0.055 * (1 - k / 9) + 0.008 for k in range(9)], 0, 4, lambda k: 0.5); ton = rng.uniform(0.1, 0.9)
        for b in range(22):
            u = 0.18 + 0.82 * (b + rng.random()) / 22; p = A[int(u * 7.99)].lerp(A[min(8, int(u * 7.99) + 1)], u * 7.99 % 1); r = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.uniform(-0.1, 0.9))).normalized(); z = p + r * rng.uniform(0.25, 0.75); n.rohr([p, z], [0.014, 0.006], 0, 3)
            for _ in range(20):
                c = p.lerp(z, rng.uniform(0.2, 1)) ; d = Vector((rng.gauss(0, 0.55), rng.gauss(0, 0.55), -0.55 - rng.random() * 0.7)).normalized(); L = rng.uniform(0.35, 0.8); quer = d.orthogonal().normalized() * 0.011; m = c + (d + r * 0.6).normalized() * L * 0.5; e = m + (d + Vector((0, 0, -0.6))).normalized() * L * 0.5
                n.vier(c - quer, c + quer, m + quer, m - quer, 1, min(1, max(0, ton + rng.uniform(-0.2, 0.2)))); n.vier(m - quer, m + quer, e + quer * 0.3, e - quer * 0.3, 1, ton)
    return n.objekt('kasuarine', [stoff('rinde', (0.13, 0.105, 0.085), 0.9), stoff('nadel', (0.062, 0.085, 0.040), 0.6, 0.22, 0.3, 0.22)])


def blaetter(n, rng, ballen, dichte, blatt, stoffe=(1, 2), kern=0.74):
    """Krone aus Ballen (Mitte, Halbmesser x y z): Rosetten aus einzelnen Blättern auf der Hülle, innen ein dunkler Kern, damit man nicht hindurchsieht.
    blatt: Länge, Breite, Blätter je Rosette."""
    L, B, je = blatt
    for m, r in ballen:
        m, r = Vector(m), Vector(r); ringe, ecken = 7, 10; P = [[m + Vector((r.x * math.sin(t) * math.cos(w), r.y * math.sin(t) * math.sin(w), r.z * math.cos(t))) * kern * rng.uniform(0.86, 1.06) for w in np.arange(ecken) * 2 * math.pi / ecken] for t in np.linspace(0.02, math.pi - 0.02, ringe)]
        for i in range(ringe - 1):
            for k in range(ecken): n.vier(P[i][k], P[i + 1][k], P[i + 1][(k + 1) % ecken], P[i][(k + 1) % ecken], stoffe[1], rng.random())
        fl = 4 * math.pi * (((r.x * r.y) ** 1.6 + (r.x * r.z) ** 1.6 + (r.y * r.z) ** 1.6) / 3) ** (1 / 1.6); bt = rng.uniform(0.25, 0.75)
        for _ in range(int(fl * dichte)):
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0.18, 1))).normalized(); t = rng.uniform(0.76, 1.10) if rng.random() < 0.8 else rng.uniform(1.0, 1.24); c = m + Vector((d.x * r.x, d.y * r.y, d.z * r.z)) * t
            if c.z < 0.05: continue
            if any(sum(((c[i] - Vector(m2)[i]) / r2[i]) ** 2 for i in range(3)) < 0.55 for m2, r2 in ballen if Vector(m2) != m): continue      # steckt in einem anderen Ballen
            auf = (Vector((d.x / r.x, d.y / r.y, d.z / r.z)).normalized() + Vector((rng.gauss(0, 0.35), rng.gauss(0, 0.35), 0.55 + rng.gauss(0, 0.3)))).normalized(); u = auf.orthogonal().normalized(); w = auf.cross(u); v = rng.uniform(0, 6.3); f = min(1, max(0, bt + rng.uniform(-0.25, 0.25)))
            for k in range(je):
                x = v + k * 6.283 / je + rng.uniform(-0.3, 0.3); q = (u * math.cos(x) + w * math.sin(x)); l = L * rng.uniform(0.7, 1.15); s1 = (q * 0.9 + auf * rng.uniform(0.15, 0.7)).normalized(); s2 = (s1 + Vector((0, 0, -0.55))).normalized(); quer = s1.cross(auf).normalized() * B * 0.5; a = c + s1 * l * 0.12; b = c + s1 * l * 0.55; e = b + s2 * l * 0.45
                n.vier(a - quer * 0.3, a + quer * 0.3, b + quer, b - quer, stoffe[0], f); n.vier(b - quer, b + quer, e + quer * 0.35, e - quer * 0.35, stoffe[0], f)


def aeste(n, rng, fuss, ballen, dick):
    """Stamm bis unter die Krone, von dort ein Ast in jeden Ballen."""
    oben = Vector(fuss[-1]); n.rohr([Vector(p) for p in fuss], [dick * (1.25 - 0.55 * i / (len(fuss) - 1)) for i in range(len(fuss))], 0, 9, lambda i: rng.random())
    for m, r in ballen: m = Vector(m); k = oben.lerp(m, 0.5) + Vector((0, 0, -0.12 * (m - oben).length)); n.rohr([oben, k, m], [dick * 0.5, dick * 0.33, dick * 0.12], 0, 6, lambda i: rng.random())


def gabeln(n, rng, fuss, ballen, dick, zahl=6):
    """Wie aeste, aber erst wenige kräftige Äste, die sich dann zu den Ballen verzweigen."""
    oben = Vector(fuss[-1]); n.rohr([Vector(p) for p in fuss], [dick * (1.25 - 0.45 * i / (len(fuss) - 1)) for i in range(len(fuss))], 0, 9, lambda i: rng.random()); M = [Vector(m) for m, r in ballen]; mitte = sum(M, Vector()) / len(M); G = []
    for i in range(zahl):
        a = i * 2 * math.pi / zahl + rng.uniform(-0.3, 0.3); f = rng.uniform(0.38, 0.55); w = max((q - mitte).to_2d().length for q in M); e = Vector((mitte.x + f * w * math.cos(a), mitte.y + f * w * math.sin(a), oben.z + (mitte.z - oben.z) * rng.uniform(0.62, 0.8))); k = oben.lerp(e, 0.5) + Vector((0, 0, rng.uniform(-0.3, 0.3))); n.rohr([oben - Vector((0, 0, 0.2)), k, e], [dick * 0.55, dick * 0.42, dick * 0.28], 0, 7, lambda i: rng.random()); G.append(e)
    for m in M: e = min(G, key=lambda g: (g - m).length); n.rohr([e, e.lerp(m, 0.5) + Vector((0, 0, rng.uniform(-0.15, 0.15))), m], [dick * 0.24, dick * 0.15, dick * 0.07], 0, 5, lambda i: rng.random())


def haufen(rng, n, mitte, halb, gross, flach=0.8, abstand=0.75, unten=-0.55):
    """n Ballen zufällig in einem Ellipsoid, außen kleiner, mit Mindestabstand. So entsteht ein Umriss mit Buchten und Lücken."""
    o = []; v = 0
    while len(o) < n and v < 4000:
        v += 1; d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized() * rng.random() ** 0.42
        if d.z < unten: continue
        g = gross * rng.uniform(0.62, 1.25) * (1.15 - 0.4 * d.length); m = Vector(mitte) + Vector((d.x * halb[0], d.y * halb[1], d.z * halb[2]))
        if all((m - Vector(q)).length > abstand * (g + r[1]) * (1 - v / 5000) for q, r in o): o.append((tuple(m), (g * rng.uniform(0.95, 1.4), g * rng.uniform(0.9, 1.2), g * flach * rng.uniform(0.85, 1.15))))
    return o


def laub(rng, art, hell=1.0):
    n = Netz()
    if art == 0:      # Kamani (Strandmandel): flache Lagen mit Lücken, große Blätter
        b = haufen(rng, 22, (0.3, 0, 5.5), (4.0, 3.4, 2.7), 1.25, 0.5, 0.5, -0.8); aeste(n, rng, [(0, 0, 0), (0.15, 0, 1.6), (0.1, 0, 3.2), (0.4, 0, 4.8), (0.3, 0, 6.6)], b, 0.22); blaetter(n, rng, b, 15, (0.29, 0.155, 6), kern=0.6); f, d = (0.062, 0.100, 0.025), 0.34
    if art == 1:      # breiter, dichter Schattenbaum
        b = haufen(rng, 24, (0, 0, 5.8), (5.0, 4.2, 3.3), 1.35, 0.78, 0.6, -0.6); aeste(n, rng, [(0, 0, 0), (0.1, 0.1, 1.3), (-0.1, 0, 2.7)], b, 0.40); blaetter(n, rng, b, 17, (0.21, 0.10, 6), kern=0.68); f, d = (0.042, 0.074, 0.021), 0.26
    if art == 2:      # Hau und Milo: rundlich, bis zum Boden belaubt, heller
        b = haufen(rng, 22, (0, 0, 2.3), (3.6, 2.8, 2.9), 1.05, 0.85, 0.58, -0.75); aeste(n, rng, [(0, 0, 0), (0, 0, 0.8), (0.1, 0, 1.6)], b, 0.18); blaetter(n, rng, b, 24, (0.19, 0.14, 5), kern=0.7); f, d = (0.076, 0.114, 0.029), 0.34
    if art == 3:      # Heliotrop: niedrig und breit wie ein Schirm, silbrig hellgrüne Rosetten, typisch direkt am Sand
        b = haufen(rng, 34, (0, 0, 2.7), (3.7, 3.1, 1.5), 0.86, 0.62, 0.62, -0.75); gabeln(n, rng, [(0, 0, 0), (0.25, 0.1, 0.7), (0.1, 0, 1.4)], b, 0.24); blaetter(n, rng, b, 30, (0.20, 0.062, 10), kern=0.6); f, d = (0.150, 0.190, 0.092), 0.26
    if art == 4:      # Regenbaum (Monkeypod): weit ausladender, flacher Schirm auf kräftigen Ästen
        b = haufen(rng, 44, (0, 0, 7.6), (7.4, 6.4, 2.3), 1.4, 0.5, 0.64, -0.6); gabeln(n, rng, [(0, 0, 0), (0.2, 0, 1.5), (0, 0.1, 3.2)], b, 0.42); blaetter(n, rng, b, 15, (0.23, 0.12, 6), kern=0.6); f, d = (0.084, 0.135, 0.030), 0.36
    if art == 5:      # Mango, Guave und was sonst in Gärten steht: lockere, helle Krone auf zwei Stämmen
        b = haufen(rng, 26, (0.2, 0, 4.9), (3.4, 3.0, 2.9), 1.05, 0.62, 0.72, -0.75); aeste(n, rng, [(0, 0, 0), (-0.2, 0, 1.1), (-0.35, 0, 2.4)], b[::2], 0.17); aeste(n, rng, [(0.15, 0, 0), (0.45, 0, 1.2), (0.7, 0, 2.6)], b[1::2], 0.15); blaetter(n, rng, b, 20, (0.24, 0.085, 7), kern=0.62); f, d = (0.108, 0.160, 0.036), 0.38
    f = tuple(x * hell for x in f)
    return n.objekt('laub', [stoff('rinde', (0.13, 0.105, 0.08), 0.9), stoff('blatt', f, 0.46, d, 0.35, 0.26), stoff('kern', tuple(0.36 * x for x in f), 0.9, streu=0.2)])


def busch(rng, art):
    n = Netz()
    if art == 0:      # Naupaka: dichte, hellgrüne Polster auf der Düne
        b = haufen(rng, 22, (0, 0, 0.35), (2.5, 1.1, 1.05), 0.55, 0.85, 0.55, -0.3); blaetter(n, rng, b, 80, (0.135, 0.058, 7), kern=0.7); f, d = (0.098, 0.150, 0.038), 0.30
    else:             # Hecke und Gestrüpp, unregelmäßiger und dunkler
        b = haufen(rng, 20, (0, 0, 1.0), (1.8, 1.1, 1.6), 0.52, 1.0, 0.55, -0.6); blaetter(n, rng, b, 60, (0.15, 0.058, 5), kern=0.66); f, d = (0.064, 0.094, 0.029), 0.28
        for _ in range(26): x, y = rng.uniform(-1.6, 1.6), rng.uniform(-0.7, 0.7); z = rng.uniform(1.2, 2.9); n.rohr([Vector((x * 0.7, y, 0)), Vector((x, y, z * 0.6)), Vector((x * 1.15 + rng.uniform(-0.2, 0.2), y, z))], [0.016, 0.011, 0.004], 0, 4)
    return n.objekt('busch', [stoff('rinde', (0.13, 0.105, 0.08), 0.9), stoff('blatt', f, 0.48, d, 0.32, 0.26), stoff('kern', tuple(0.36 * x for x in f), 0.9, streu=0.2)])


def schraubenbaum(rng):
    """Hala (Pandanus): Stelzwurzeln, gegabelte Äste, an jedem Ende ein Schopf langer, überhängender Schwertblätter."""
    n = Netz(); knie = Vector((0, 0, 1.5))
    for i in range(11): a = i * 2.4; r = rng.uniform(0.45, 0.95); n.rohr([Vector((r * math.cos(a), r * math.sin(a), 0)), Vector((0.5 * r * math.cos(a), 0.5 * r * math.sin(a), 0.75)), knie + Vector((0, 0, rng.uniform(-0.4, 0.2)))], [0.035, 0.04, 0.045], 0, 5)
    n.rohr([knie - Vector((0, 0, 0.7)), knie, knie + Vector((0.1, 0, 0.8))], [0.10, 0.13, 0.12], 0, 7); enden = []
    for i in range(6):
        a = i * 2.4 + rng.uniform(-0.3, 0.3); m = knie + Vector((0.9 * math.cos(a), 0.9 * math.sin(a), rng.uniform(0.9, 1.5))); n.rohr([knie + Vector((0.1, 0, 0.7)), m], [0.10, 0.075], 0, 6)
        for k in (-0.6, 0.6): e = m + Vector((0.8 * math.cos(a + k), 0.8 * math.sin(a + k), rng.uniform(0.5, 1.3))); n.rohr([m, e], [0.07, 0.055], 0, 6); enden.append(e)
    for e in enden:
        ton = rng.uniform(0.3, 0.7)
        for k in range(84):
            a = k * 2.39996; heb = math.radians(84 - 118 * k / 84 + rng.uniform(-8, 8)); h = Vector((math.cos(a), math.sin(a), 0)); quer = Vector((-h.y, h.x, 0)) * 0.055; l = rng.uniform(1.05, 1.6); q = e.copy(); w = heb; alt = [q - quer, q + quer]
            for j in range(4):
                q = q + (h * math.cos(w) + Vector((0, 0, math.sin(w)))) * l / 4; w -= 0.42; br = quer * (1 - (j + 1) / 4.6); n.vier(alt[0], alt[1], q + br, q - br, 2 if k > 79 else 1, min(1, max(0, ton + rng.uniform(-0.25, 0.25)))); alt = [q - br, q + br]
    return n.objekt('hala', [stoff('rinde', (0.20, 0.17, 0.14), 0.9), stoff('schwert', (0.085, 0.130, 0.040), 0.42, 0.24, 0.45, 0.24), stoff('trocken', (0.22, 0.155, 0.08), 0.8, 0.15)])


def banane(rng):
    """Bananenstaude: mehrere Scheinstämme, breite, hängende, eingerissene Blätter."""
    n = Netz()
    for i in range(7):
        a = i * 2.4; r = 0.0 if i == 0 else rng.uniform(0.5, 1.15); fuss = Vector((r * math.cos(a), r * math.sin(a), 0)); hoch = rng.uniform(1.0, 2.6); top = fuss * 1.15 + Vector((0, 0, hoch)); n.rohr([fuss, top], [0.095, 0.06], 0, 8, lambda j: rng.random())
        for k in range(9):
            b = k * 2.39996 + rng.random(); heb = math.radians(80 - 84 * k / 9 + rng.uniform(-8, 8)); h = Vector((math.cos(b), math.sin(b), 0)); quer = Vector((-h.y, h.x, 0)); l = rng.uniform(1.7, 2.4); w = heb; q = top.copy(); P = [q.copy()]; teile = 16; ton = rng.uniform(0.2, 0.9)
            for j in range(teile): w -= 0.115; q = q + (h * math.cos(w) + Vector((0, 0, math.sin(w)))) * l / teile; P.append(q.copy())
            n.rohr(P[::4], [0.028, 0.022, 0.016, 0.011, 0.005], 0, 4)
            for j in range(2, teile):
                br = 0.30 * math.sin(math.pi * min(1, (j - 1) / (teile - 1)) ** 0.75) + 0.03; d = P[j + 1] - P[j]
                for s in (-1, 1):
                    if rng.random() < 0.10: continue      # vom Wind eingerissen
                    f = Vector((0, 0, -0.35 - 0.35 * rng.random())); a0, a1 = P[j], P[j] + d * 0.94; n.vier(a0, a1, a1 + (quer * s + f) * br, a0 + (quer * s + f) * br, 1, min(1, max(0, ton + rng.uniform(-0.12, 0.12))))
    return n.objekt('banane', [stoff('stamm', (0.105, 0.115, 0.045), 0.7), stoff('blatt', (0.105, 0.180, 0.036), 0.38, 0.40, 0.45, 0.2)])


PFLANZEN = {      # Reihenfolge = Spalte in der Tafel und Art in pipeline-land.bin (colab/kronen.py)
    'palme_a': lambda r: palme(r, 9.6, 2.6), 'palme_b': lambda r: palme(r, 7.4, 0.7, 30, 4.0), 'kasuarine': kasuarine,
    'laub_a': lambda r: laub(r, 0, 1.35), 'laub_b': lambda r: laub(r, 1, 1.45), 'laub_c': lambda r: laub(r, 2, 1.15), 'naupaka': lambda r: busch(r, 0), 'gestruepp': lambda r: busch(r, 1),
    'palme_c': lambda r: palme(r, 13.2, 4.4, 24, 4.6), 'palme_d': lambda r: palme(r, 4.4, 0.25, 20, 3.7), 'heliotrop': lambda r: laub(r, 3), 'regenbaum': lambda r: laub(r, 4), 'laub_d': lambda r: laub(r, 5), 'hala': schraubenbaum, 'banane': banane, 'kasuarine_b': lambda r: kasuarine(r, 17.0, 3.9)}


def huelle():
    dg = bpy.context.evaluated_depsgraph_get(); lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for i in dg.object_instances:
        if i.object.type != 'MESH': continue
        for c in i.object.bound_box: p = i.matrix_world @ Vector(c); lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    return lo, hi


def lies(pfad):
    im = bpy.data.images.load(pfad, check_existing=False); im.colorspace_settings.name = 'Non-Color'; w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)[::-1]      # oberste Zeile zuerst, Farbe mit Deckung malgenommen


def rechne(name, breite, hoehe):
    s = bpy.context.scene; s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = breite, hoehe, 100; s.render.filepath = os.path.join(ZW, name + '.exr'); bpy.ops.render.render(write_still=True); return lies(s.render.filepath)


def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def ausfransen(a, runden=24):
    """Farbe über den Rand der Blätter hinaus fortsetzen, sonst gibt es beim Verkleinern dunkle Säume."""
    f, d = a[..., :3].copy(), a[..., 3]; voll = d > 0.02; f[voll] /= d[voll][:, None]; f[~voll] = 0; g = voll.astype(np.float32)
    for _ in range(runden):
        sf, sg = np.zeros_like(f), np.zeros_like(g)
        for y, x in ((0, 1), (0, -1), (1, 0), (-1, 0)): sf += np.roll(f * g[..., None], (y, x), (0, 1)); sg += np.roll(g, (y, x), (0, 1))
        neu = (g == 0) & (sg > 0); f[neu] = sf[neu] / sg[neu][:, None]; g[neu] = 1
    f[g == 0] = f[voll].mean(0) if voll.any() else 0; return np.dstack([f, d])


def speichere(a, pfad, guete=90):
    """a: linear, oberste Zeile zuerst."""
    h, w = a.shape[:2]; im = bpy.data.images.new('aus', w, h, alpha=True); im.colorspace_settings.name = 'sRGB'; q = np.dstack([srgb(a[..., :3]), a[..., 3]]).astype(np.float32)[::-1]; im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(q.ravel()); s = bpy.context.scene
    im.file_format = 'WEBP' if pfad.endswith('webp') else 'PNG'; im.filepath_raw = pfad; im.save(filepath=pfad, quality=guete); bpy.data.images.remove(im); print(pfad, round(os.path.getsize(pfad) / 1e3), 'kB')


def baeume(namen):
    tafel = np.zeros((KACHEL * len(WINKEL), KACHEL * len(namen), 4), np.float32); mass = []
    for i, n in enumerate(namen):
        t0 = time.time(); s = leer(); welt(); PFLANZEN[n](random.Random(11 + list(PFLANZEN).index(n))); lo, hi = huelle(); m, h = (lo.x + hi.x) / 2, hi.z; S = max(hi.x - lo.x, h) * 1.03
        k = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera')); bpy.context.collection.objects.link(k); s.camera = k; k.data.type = 'ORTHO'; k.data.ortho_scale = S; k.location = (m, -60, S / 2 - 0.004 * S); k.rotation_euler = (math.pi / 2, 0, 0); k.data.clip_end = 200
        for j, w in enumerate(WINKEL): sonne(w); a = rechne(f'{n}_{w}', KACHEL, KACHEL); tafel[j * KACHEL:(j + 1) * KACHEL, i * KACHEL:(i + 1) * KACHEL] = ausfransen(a)
        d = tafel[:KACHEL, i * KACHEL:(i + 1) * KACHEL, 3]; sp, ze = np.nonzero(d.max(0) > 0.3)[0], np.nonzero(d.max(1) > 0.3)[0]; mass.append(dict(name=n, kante=round(S, 2), hoehe=round(S * (KACHEL - ze[0]) / KACHEL, 2), breite=round(S * (sp[-1] - sp[0] + 1) / KACHEL, 2))); print('PFLANZE', mass[-1], f'deckt {(d > 0.5).mean():.2f}, {time.time() - t0:.0f} s', flush=True)
    return tafel, mass


# ---- Häuser: 8 Wandstücke von 12 x 3 m (links in der Tafel, 512 x 128 Pixel) und 4 Dachflächen von 4 x 4 m (rechts oben, 256 x 256) ----
# Rot, Grün, Blau: Anstrich mal Umgebungslicht. Deckung: wie viel Sonne ankommt (Schatten von Dachüberstand, Pfosten, Laibung). Richtung und Stärke der Sonne rechnet das Spiel je Wand.
# Die Deckung läuft von 0,25 bis 1: Bei 0 würfe der Kompressor die Farbe weg
class Wand(Netz):
    def kasten(s, x0, x1, y0, y1, z0, z1, stoff, ton=0.5):
        V = Vector; s.vier(V((x0, y0, z0)), V((x1, y0, z0)), V((x1, y0, z1)), V((x0, y0, z1)), stoff, ton); s.vier(V((x0, y0, z1)), V((x1, y0, z1)), V((x1, y1, z1)), V((x0, y1, z1)), stoff, ton); s.vier(V((x0, y0, z0)), V((x0, y1, z0)), V((x1, y1, z0)), V((x1, y0, z0)), stoff, ton)
        s.vier(V((x0, y0, z0)), V((x0, y0, z1)), V((x0, y1, z1)), V((x0, y1, z0)), stoff, ton); s.vier(V((x1, y0, z0)), V((x1, y1, z0)), V((x1, y1, z1)), V((x1, y0, z1)), stoff, ton)
    def bretter(s, rng, x0, x1, z0, z1, y=0.0, hoch=False, breit=0.19):
        if hoch:
            for k in range(int((x1 - x0) / breit) + 1): a = x0 + k * breit; s.kasten(a, min(a + breit - 0.012, x1), y - rng.uniform(0.0, 0.012), y + 0.05, z0, z1, 0, rng.random())
        else:
            for k in range(int((z1 - z0) / breit) + 1): a = z0 + k * breit; s.kasten(x0, x1, y - rng.uniform(0.006, 0.016), y + 0.05, a, min(a + breit - 0.014, z1), 0, rng.random())
    def fenster(s, x0, x1, z0, z1, y=0.0, teile=2, lamellen=False, rahmen=0.07):
        s.kasten(x0 - rahmen, x1 + rahmen, y - 0.045, y + 0.01, z0 - rahmen, z0, 1); s.kasten(x0 - rahmen, x1 + rahmen, y - 0.045, y + 0.01, z1, z1 + rahmen, 1)
        for k in range(teile + 1): a = x0 + (x1 - x0) * k / teile; s.kasten(a - rahmen / 2, a + rahmen / 2, y - 0.045, y + 0.01, z0, z1, 1)
        s.kasten(x0, x1, y - 0.018, y + 0.01, z0, z1, 2)
        if lamellen:
            for k in range(int((z1 - z0) / 0.11)): s.kasten(x0, x1, y - 0.03, y - 0.02, z0 + k * 0.11, z0 + k * 0.11 + 0.035, 1)
    def gelaender(s, x0, x1, y, hoehe=1.0, stab=0.13):
        s.kasten(x0, x1, y - 0.04, y + 0.04, hoehe - 0.07, hoehe, 1); s.kasten(x0, x1, y - 0.03, y + 0.03, 0.1, 0.15, 1)
        for k in range(int((x1 - x0) / stab)): a = x0 + (k + 0.5) * stab; s.kasten(a - 0.02, a + 0.02, y - 0.02, y + 0.02, 0.12, hoehe - 0.05, 1)


def waende():
    R = random.Random(3); weiss, dunkel = (0.74, 0.73, 0.69), (0.10, 0.085, 0.07)
    def a(w): w.bretter(R, 0, 12, 0, 3); w.fenster(1.0, 2.8, 0.9, 2.2); w.fenster(5.0, 7.0, 0.9, 2.2); w.fenster(9.2, 10.6, 0.9, 2.2)
    def b(w): w.bretter(R, 0, 12, 0, 3); w.fenster(1.2, 4.8, 0.08, 2.3, teile=3); w.fenster(6.6, 10.6, 0.08, 2.3, teile=4)
    def c(w): w.bretter(R, 0, 12, 0, 3, hoch=True, breit=0.24); w.fenster(0.9, 4.3, 0.7, 2.35, teile=3); w.fenster(6.0, 7.2, 0.7, 2.35, teile=1); w.fenster(8.4, 11.2, 0.7, 2.35, teile=2)
    def d(w): w.bretter(R, 0, 12, 0, 3, hoch=True, breit=0.3); w.fenster(1.0, 3.2, 1.0, 2.2, lamellen=True); w.fenster(4.8, 7.0, 1.0, 2.2, lamellen=True); w.fenster(8.8, 11.0, 1.0, 2.2, lamellen=True)
    def lanai(w, y=2.0, stab=0.13):      # tiefe Veranda: Wand 2 m zurück, Boden, Pfosten, Geländer
        w.bretter(R, 0, 12, 0, 3, y=y); w.fenster(0.9, 4.6, 0.06, 2.25, y=y, teile=3); w.fenster(6.4, 7.6, 0.9, 2.2, y=y, teile=1); w.fenster(8.6, 11.4, 0.06, 2.25, y=y, teile=2); w.kasten(0, 12, -0.02, y, -0.2, 0.05, 3); w.kasten(0, 12, -0.05, 0.1, 2.72, 3, 1); w.gelaender(0, 12, 0.03, stab=stab)
        for x in (0.07, 3.0, 6.0, 9.0, 11.93): w.kasten(x - 0.07, x + 0.07, -0.05, 0.09, 0, 2.8, 1)
        w.kasten(2.0, 2.9, y - 0.75, y - 0.1, 0.05, 0.5, 3); w.kasten(9.6, 10.6, y - 0.8, y - 0.1, 0.05, 0.55, 3)
    def unten(w):      # Pfähle und Lattenwerk unter aufgeständerten Häusern, dazu ein offener Stellplatz
        w.kasten(0, 12, 3.4, 3.5, 0, 3, 0, 0.3); w.kasten(0, 12, -0.05, 0.1, 2.7, 3, 1)
        for x in (0.1, 2.9, 5.9, 8.9, 11.9): w.kasten(x - 0.1, x + 0.1, -0.06, 0.14, 0, 2.8, 1)
        for k in range(30): w.kasten(k * 0.195, k * 0.195 + 0.075, 0.0, 0.03, 0, 2.7, 1)
        for k in range(14): w.kasten(0, 5.9, 0.03, 0.05, k * 0.195, k * 0.195 + 0.075, 1)
        w.kasten(6.8, 8.6, 1.2, 3.2, 0.25, 1.45, 3)
    def h(w): w.bretter(R, 0, 12, 0, 3); w.fenster(4.6, 5.8, 1.1, 2.1, teile=1)
    return [(a, (0.62, 0.61, 0.56), weiss), (b, (0.52, 0.46, 0.34), weiss), (c, (0.20, 0.125, 0.075), dunkel), (d, (0.30, 0.36, 0.28), weiss), (lanai, (0.55, 0.52, 0.44), weiss), (lambda w: lanai(w, 2.4, 0.19), (0.24, 0.16, 0.10), (0.16, 0.11, 0.075)), (unten, (0.24, 0.22, 0.19), (0.38, 0.35, 0.30)), (h, (0.60, 0.58, 0.52), weiss)]


def haeuser():
    tafel = np.zeros((1024, 1024, 4), np.float32); tafel[..., 3] = 1
    for i, (bau, anstrich, rahmen) in enumerate(waende()):
        teil = []
        for licht in ('himmel', 'sonne'):
            s = leer(); s.cycles.samples = 128; s.render.film_transparent = False; w = Wand(); bau(w)
            if licht == 'himmel':
                glas = bpy.data.materials.new('glas'); glas.use_nodes = True; q = glas.node_tree.nodes['Principled BSDF']; q.inputs['Base Color'].default_value = (0.035, 0.05, 0.055, 1); q.inputs['Roughness'].default_value = 0.08; q.inputs['Specular IOR Level'].default_value = 1.0
                st = [stoff('w', anstrich, 0.8, streu=0.07, glanz=0.1), stoff('r', rahmen, 0.7, streu=0.03, glanz=0.1), glas, stoff('b', (0.20, 0.15, 0.10), 0.8, streu=0.1, glanz=0.1)]; welt((1, 1, 1), (0.55, 0.52, 0.45))
            else: st = [stoff('x', (0.5, 0.5, 0.5), 1, streu=0, glanz=0)] * 4; welt((0, 0, 0), (0, 0, 0)); sonne(38, 30); s.cycles.max_bounces = 0
            w.kasten(-3, 15, -0.75, 0.3, 3.0, 3.12, 1); w.kasten(-3, 15, 3.6, 3.7, -1, 4, 0); w.objekt('wand', st)      # Dachüberstand
            k = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera')); bpy.context.collection.objects.link(k); s.camera = k; k.data.type = 'ORTHO'; k.data.ortho_scale = 12; k.location = (6, -30, 1.5); k.rotation_euler = (math.pi / 2, 0, 0); teil.append(rechne(f'wand{i}_{licht}', 512, 128)[..., :3])
        voll = 0.5 * math.cos(math.radians(38)) * math.cos(math.radians(30)); y = i * 128; tafel[y:y + 128, :512, :3] = teil[0]; tafel[y:y + 128, :512, 3] = 0.25 + 0.75 * np.clip(teil[1].mean(2) / (np.mean(SONNE) * voll), 0, 1); print('WAND', i, 'Farbe', teil[0].mean((0, 1)).round(2), 'Sonne', tafel[y:y + 128, :512, 3].mean().round(2), flush=True)
    # Dächer: Reihen und Flecken, kachelbar. Wellblech aus dem Bild von Poly Haven
    r = np.random.default_rng(4); y, x = np.mgrid[0:256, 0:256] / 256
    def flecken(k): f = np.zeros((256, 256)); [f.__iadd__(np.cos(2 * np.pi * (a * x + b * y) + r.uniform(0, 6.3)) * r.uniform(0.3, 1)) for a in range(-k, k + 1) for b in range(0, k + 1) if a or b]; return f / f.std()
    def ziegel(farbe, reihen, quer, streu): z = np.floor(y * reihen); q = np.floor(x * quer + 0.5 * (z % 2)) % quer; t = r.uniform(-1, 1, (reihen, quer))[z.astype(int), q.astype(int)]; k = 1 - 0.45 * np.exp(-((y * reihen) % 1) / 0.12); return np.clip(np.array(farbe) * ((1 + streu * t + 0.07 * flecken(3)) * k)[..., None], 0, 1)
    im = bpy.data.images.load(os.path.join(DATEN, 'corrugated_iron_02', 'textures', 'corrugated_iron_02_diff_1k.jpg')); n = im.size[0]; b = np.empty(n * n * 4, np.float32); im.pixels.foreach_get(b); b = b.reshape(n, n, 4)[..., :3]; b = np.where(b <= 0.04045, b / 12.92, ((b + 0.055) / 1.055) ** 2.4); blech = b.reshape(256, n // 256, 256, n // 256, 3).mean((1, 3)); blech = blech.mean(2, keepdims=True) / blech.mean()
    rippe = (0.80 + 0.20 * np.cos(2 * np.pi * x * 14))[..., None]
    for i, d in enumerate((ziegel((0.13, 0.10, 0.08), 26, 14, 0.22), ziegel((0.20, 0.20, 0.20), 26, 14, 0.16), np.array([0.44, 0.45, 0.43]) * (0.7 + 0.3 * blech) * rippe, np.array([0.17, 0.25, 0.20]) * (0.75 + 0.25 * blech) * rippe)): tafel[(i // 2) * 256:(i // 2 + 1) * 256, 512 + (i % 2) * 256:768 + (i % 2) * 256, :3] = d
    return tafel


if __name__ == '__main__':
    if ARG[0] == 'probe':
        t, _ = baeume(ARG[1:]); q = np.array([0.35, 0.45, 0.6]); speichere(np.dstack([t[..., :3] * t[..., 3:] + q * (1 - t[..., 3:]), np.ones(t.shape[:2])]), os.path.join(ZW, 'probe.png'))
    if 'baeume' in ARG:
        t, mass = baeume(list(PFLANZEN)); np.save(os.path.join(ZW, 'baeume.npy'), t.astype(np.float16)); speichere(t, os.path.join(WURZEL, 'public', 'kueste-baeume.webp')); json.dump(mass, open(os.path.join(ZW, 'baeume.json'), 'w'))
    if 'boden' in ARG:      # Lichtkarte des Strands aus colab/landschaft_pipeline.py und die Körnung des Sands (Poly Haven), beide nur umgepackt
        leer(); a = np.load(os.path.join(WURZEL, 'daten', 'pipeline', 'licht.npy')).astype(np.float32); speichere(np.dstack([a, np.ones(a.shape[:2])]), os.path.join(WURZEL, 'public', 'pipeline-boden.webp'), 86); o = np.full((512, 512, 4), 0.5, np.float32); o[..., 3] = 1
        for k, n in enumerate(('coast_sand_01', 'damp_beach_sand')):
            im = bpy.data.images.load(os.path.join(DATEN, n, 'textures', n + '_diff_1k.jpg')); im.colorspace_settings.name = 'Non-Color'; w = im.size[0]; b = np.empty(w * w * 4, np.float32); im.pixels.foreach_get(b); g = b.reshape(w, w, 4)[..., :3].mean(2).reshape(512, w // 512, 512, w // 512).mean((1, 3)); g = (g - g.mean()) / g.std(); g = np.clip(0.5 + 0.15 * g, 0, 1); o[..., k] = np.where(g <= 0.04045, g / 12.92, ((g + 0.055) / 1.055) ** 2.4)
        speichere(o, os.path.join(WURZEL, 'public', 'kueste-sand.webp'), 80)
    if 'haeuser' in ARG: t = haeuser(); np.save(os.path.join(ZW, 'haeuser.npy'), t.astype(np.float16)); speichere(t, os.path.join(WURZEL, 'public', 'kueste-haeuser.webp'), 92); speichere(np.dstack([t[..., :3] * (1.6 * t[..., 3:] - 0.04), np.ones(t.shape[:2])]), os.path.join(ZW, 'haeuser_probe.png'))
