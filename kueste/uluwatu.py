# Fels, Boden, Pflanzen und Häuser für Uluwatu. Nutzt die Werkzeuge aus bauen.py (Küste von Pipeline) und nias.py
#   KUESTE_DATEN=/Pfad/zu/daten/kueste /Applications/Blender.app/Contents/MacOS/Blender --background --disable-autoexec --python kueste/uluwatu.py -- boden
#   … -- ansicht [Ordner] [Blick …]   schnelle Bilder der Klippe zum Prüfen
#   … -- baeume  /  … -- haeuser     public/uluwatu-baeume.webp und -haeuser.webp, dürfen gleichzeitig laufen
#   … -- probe     Licht auf den Fels, halb so groß und verrauscht      … -- fels     fertig, schreibt public/uluwatu-fels.webp
# Reihenfolge: colab/fels_uluwatu.py (Form und Farbe), colab/landschaft_uluwatu.py (Pflanzen, Häuser, Gelände), dann hier fels und boden.
#
# Gerechnet: Licht und Schatten für die Sonne Ende Juni um 16.40 Uhr. Alles andere an der Klippe ist geschätzt, siehe colab/fels_uluwatu.py. Die Fotos waren nur Vorlage, kein Bild ist übernommen.
import json, math, os, random, sys, time
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); sys.dont_write_bytecode = True; sys.path.insert(0, HIER)
import bauen as K
import bpy
from bauen import Netz, aeste, blaetter, busch, gabeln, haufen, laub, palme, speichere, stoff
import nias as N
from mathutils import Vector
D = os.path.join(WURZEL, 'daten', 'uluwatu'); K.ZW = N.K.ZW = ZW = os.path.join(D, 'zwischen'); os.makedirs(ZW, exist_ok=True); K.DATEN = os.environ.get('KUESTE_DATEN') or K.DATEN
SONNE, HIMMEL, UNTEN = (2.1, 1.75, 1.32), (0.36, 0.40, 0.46), (0.17, 0.20, 0.20)       # wie licht() in src/land.js. Unten das Rücklicht vom Wasser und vom Schaum am Fuß
MITTE = (1700.0, 1400.0); T0 = time.time(); sag = lambda *a: print(f'[{time.time() - T0:4.0f} s]', *a, flush=True)


def szene(sonne):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL' if sys.platform == 'darwin' else 'NONE'; p.get_devices()
    for d in p.devices: d.use = d.type != 'CPU'
    s.cycles.device = 'GPU' if any(d.type != 'CPU' for d in p.devices) else 'CPU'; s.cycles.use_denoising = False; s.cycles.max_bounces = 3; s.cycles.transparent_max_bounces = 24; s.cycles.sample_clamp_indirect = 4; s.render.threads_mode = 'FIXED'; s.render.threads = 4; s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; t = w.node_tree; t.nodes.clear(); n = t.nodes.new; k, x, r, b, o, a = n('ShaderNodeTexCoord'), n('ShaderNodeSeparateXYZ'), n('ShaderNodeMapRange'), n('ShaderNodeMix'), n('ShaderNodeBackground'), n('ShaderNodeOutputWorld'); b.data_type = 'RGBA'
    r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = -0.1, 0.1; t.links.new(k.outputs['Generated'], x.inputs[0]); t.links.new(x.outputs['Z'], r.inputs['Value']); t.links.new(r.outputs['Result'], b.inputs['Factor']); b.inputs[6].default_value, b.inputs[7].default_value = (*UNTEN, 1), (*HIMMEL, 1); t.links.new(b.outputs[2], o.inputs['Color']); t.links.new(o.outputs[0], a.inputs['Surface'])
    o = bpy.data.objects.new('sonne', bpy.data.lights.new('sonne', 'SUN')); bpy.context.collection.objects.link(o); o.data.energy = math.pi; o.data.color = SONNE; o.data.angle = math.radians(0.6); h, a = np.radians(sonne); o.rotation_euler = Vector((math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h))).to_track_quat('Z', 'Y').to_euler(); return s


def netz(name, v, f, stoff=None, farbe=None, uv=None):
    """Netz aus Feldern, v ab MITTE. farbe je Punkt, uv je Punkt."""
    v = np.asarray(v, np.float64) - [*MITTE, 0]; f = np.asarray(f, np.int32); m = bpy.data.meshes.new(name); m.vertices.add(len(v)); m.vertices.foreach_set('co', v.astype(np.float32).ravel()); m.loops.add(f.size); m.loops.foreach_set('vertex_index', f.ravel()); m.polygons.add(len(f)); m.polygons.foreach_set('loop_start', np.arange(0, f.size, f.shape[1], dtype=np.int32)); m.update(calc_edges=True)
    if farbe is not None: m.attributes.new('farbe', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[farbe, np.ones(len(farbe))].astype(np.float32).ravel())
    if uv is not None: m.uv_layers.new(name='uv'); m.uv_layers.active.data.foreach_set('uv', uv[f.ravel()].astype(np.float32).ravel())
    m.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    if stoff: m.materials.append(stoff)
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o


def matt(name, farbe=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); d, o = t.nodes.new('ShaderNodeBsdfDiffuse'), t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(d.outputs[0], o.inputs[0])
    if farbe: d.inputs['Color'].default_value = (*farbe, 1)
    else: a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'farbe'; t.links.new(a.outputs['Color'], d.inputs['Color'])
    return m


def gitter(n, m, o=0): i = np.arange(n * m).reshape(n, m) + o; return np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)       # außen ist dort, wo normalen() in fels_uluwatu.py hinzeigt


def fels(F):
    V, U, C, X, o = [], [], [], [], 0
    for i in range(int(F['n'])): p = F[f'p{i}']; V.append(p.reshape(-1, 3)); U.append(F[f'u{i}'].reshape(-1, 2)); C.append(F[f'c{i}'].reshape(-1, 3)); X.append(gitter(*p.shape[:2], o)); o += p.shape[0] * p.shape[1]
    r = netz('fels', np.concatenate(V), np.concatenate(X), matt('fels'), np.concatenate(C).astype(np.float32), np.concatenate(U)); sag('Fels:', o, 'Punkte'); return r


def pflanzen():
    """Büsche und Bäume als einfache Körper: Sie werfen nur Schatten und dunkeln den Boden ab, gezeichnet werden sie im Spiel."""
    w = os.path.join(ZW, 'orte.npz')
    if not os.path.exists(w): sag('noch keine Pflanzen, erst colab/landschaft_uluwatu.py'); return
    P = np.load(w)['pflanzen']; r = np.random.default_rng(4); st = matt('laub', (.10, .13, .045)); t = st.node_tree; d, a = t.nodes['Diffuse BSDF'], t.nodes['Material Output']; x, l = t.nodes.new('ShaderNodeMixShader'), t.nodes.new('ShaderNodeBsdfTransparent'); x.inputs[0].default_value = 0.42; t.links.new(l.outputs[0], x.inputs[1]); t.links.new(d.outputs[0], x.inputs[2]); t.links.new(x.outputs[0], a.inputs[0]); formen = []      # locker wie Laub, sonst wird der Fels darunter schwarz
    for k in range(4):
        V, X, o = [], [], 0
        for _ in range(9): q = r.normal(0, 0.24, 3) * [1, 1, 0.8] + [0, 0, 0.66]; g = r.uniform(0.15, 0.28); u, v = np.meshgrid(np.linspace(0, 2 * np.pi, 8), np.linspace(-1.5, 1.5, 6), indexing='ij'); V.append(np.dstack([np.cos(u) * np.cos(v), np.sin(u) * np.cos(v), np.sin(v)]).reshape(-1, 3) * g + q); X.append(gitter(8, 6, o)); o += 48
        n = netz(f's{k}', np.concatenate(V) + [*MITTE, 0], np.concatenate(X), st); n.hide_render = True; formen.append(n.data)
    for i, (x, y, z, h, b) in enumerate(P): q = bpy.data.objects.new('s', formen[i % 4]); q.location = (x - MITTE[0], y - MITTE[1], z); q.scale = (b, b, h); q.rotation_euler = (0, 0, r.uniform(0, 6.3)); bpy.context.collection.objects.link(q)
    sag(len(P), 'Pflanzen werfen Schatten')


BLICKE = dict(start=((1480, 1330, 3), (1700, 1400, 22), 62), bucht=((1610, 1500, 3), (1760, 1440, 18), 40), ritt=((1700, 1600, 3), (2050, 1560, 14), 70), sued=((1480, 1330, 3), (1400, 700, 24), 50), oben=((1560, 1620, 90), (1780, 1440, 10), 60), nah=((1700, 1500, 10), (1790, 1470, 14), 60))
def ansicht(ordner, nur, proben=40):
    s = bpy.context.scene; s.cycles.samples = proben; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = 1100, 560; s.render.image_settings.file_format = 'JPEG'; netz('meer', [(-9000, -9000, 0), (9000, -9000, 0), (9000, 9000, 0), (-9000, 9000, 0)], [(0, 1, 2, 3)], matt('meer', (.05, .12, .13)))
    k = bpy.data.objects.new('k', bpy.data.cameras.new('k')); bpy.context.collection.objects.link(k); s.camera = k; k.data.clip_end = 20000
    for n, (a, b, w) in BLICKE.items():
        if nur and n not in nur: continue
        a, b = Vector((a[0] - MITTE[0], a[1] - MITTE[1], a[2])), Vector((b[0] - MITTE[0], b[1] - MITTE[1], b[2])); k.location = a; k.rotation_euler = (b - a).to_track_quat('-Z', 'Y').to_euler(); k.data.angle = math.radians(w); s.render.filepath = os.path.join(ordner, f'fels_{n}.jpg'); bpy.ops.render.render(write_still=True); sag('Bild', n)


def backe(o, F, probe):
    B, H = (int(v) // (2 if probe else 1) for v in F['bild']); s = bpy.context.scene; b = bpy.data.images.new('fels', B, H, float_buffer=True, alpha=False); m = o.data.materials[0]; t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = b; m.node_tree.nodes.active = t
    s.cycles.samples = 24 if probe else 128; s.render.bake.margin = 5; s.render.bake.margin_type = 'EXTEND'; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'COLOR'}); a = np.zeros(B * H * 4, np.float32); b.pixels.foreach_get(a); sag('Licht gerechnet'); return a.reshape(H, B, 4)[::-1]


# ---- Pflanzen: trockener Busch der Bukit-Halbinsel, heller und olivgrüner als auf Nias. Arten und Farben nach den Fotos geschätzt ----
def krone(rng, ballen, fuss, dick, dichte, blatt, farbe, durch=0.3, kern=0.6, verzweigt=True):
    n = Netz(); (gabeln if verzweigt else aeste)(n, rng, fuss, ballen, dick); blaetter(n, rng, ballen, dichte, blatt, kern=kern); return n.objekt('krone', [stoff('rinde', (0.21, 0.185, 0.15), 0.9), stoff('blatt', farbe, 0.5, durch, 0.3, 0.26), stoff('kern', tuple(0.42 * v for v in farbe), 0.9, streu=0.2)])


def pandanus(rng):
    """Schraubenbaum an der Felskante: Stelzwurzeln, wenige Äste, oben Schöpfe aus langen, geknickten Blättern."""
    n = Netz(); mitte = Vector((0, 0, 1.5))
    for k in range(7): a = k * 0.9; n.rohr([Vector((math.cos(a) * 0.75, math.sin(a) * 0.75, 0)), Vector((math.cos(a) * 0.3, math.sin(a) * 0.3, 0.75)), Vector((0, 0, 1.2))], [0.045, 0.05, 0.05], 0, 5)
    n.rohr([Vector((0, 0, 0.6)), mitte], [0.12, 0.11], 0, 7)
    for k in range(6):
        a = k * 1.05 + rng.uniform(-0.3, 0.3); w = rng.uniform(0.7, 1.7); kopf = Vector((math.cos(a) * w, math.sin(a) * w * 0.8, rng.uniform(2.3, 3.9))); n.rohr([mitte, mitte.lerp(kopf, 0.5) + Vector((0, 0, -0.15)), kopf], [0.09, 0.075, 0.06], 0, 6)
        for i in range(46):
            az = i * 2.4; steil = math.radians(80 - 2.1 * i + rng.uniform(-8, 8)); l = rng.uniform(0.95, 1.45); r = Vector((math.cos(az), math.sin(az), 0)); quer = Vector((-r.y, r.x, 0)) * 0.042; p = kopf + r * 0.05; ton = rng.random(); welk = i > 41
            for j in range(4): q = p + (r * math.cos(steil) + Vector((0, 0, math.sin(steil)))) * l / 4; b = 1 - 0.22 * j; n.vier(p - quer * b, p + quer * b, q + quer * (b - 0.22), q - quer * (b - 0.22), 2 if welk else 1, ton); p = q; steil -= 0.42 if j else 0.12
    return n.objekt('pandanus', [stoff('stamm', (0.23, 0.20, 0.16), 0.85), stoff('blatt', (0.125, 0.165, 0.052), 0.42, 0.24, 0.45, 0.24), stoff('welk', (0.30, 0.21, 0.11), 0.85, 0.15)])


def trockenbusch(rng):
    n = Netz(); b = haufen(rng, 17, (0, 0, 0.8), (1.7, 1.1, 1.2), 0.46, 0.95, 0.7, -0.6); blaetter(n, rng, b, 34, (0.12, 0.045, 5), kern=0.42)
    for _ in range(60): x, y = rng.uniform(-1.7, 1.7), rng.uniform(-0.8, 0.8); z = rng.uniform(1.0, 2.5); n.rohr([Vector((x * 0.45, y * 0.5, 0)), Vector((x * 0.85, y, z * 0.6)), Vector((x * 1.12 + rng.uniform(-0.25, 0.25), y, z))], [0.018, 0.012, 0.004], 0, 4)
    return n.objekt('busch', [stoff('zweig', (0.27, 0.235, 0.18), 0.9), stoff('blatt', (0.185, 0.165, 0.070), 0.6, 0.25, 0.2, 0.3), stoff('kern', (0.095, 0.080, 0.045), 0.9, streu=0.2)])


def gestruepp(rng):
    n = Netz(); b = haufen(rng, 23, (0, 0, 1.0), (1.9, 1.2, 1.6), 0.55, 0.95, 0.55, -0.65); blaetter(n, rng, b, 56, (0.15, 0.062, 5), kern=0.66)
    for _ in range(22): x, y = rng.uniform(-1.6, 1.6), rng.uniform(-0.7, 0.7); z = rng.uniform(1.4, 3.0); n.rohr([Vector((x * 0.7, y, 0)), Vector((x, y, z * 0.6)), Vector((x * 1.15 + rng.uniform(-0.2, 0.2), y, z))], [0.016, 0.011, 0.004], 0, 4)
    return n.objekt('busch', [stoff('zweig', (0.20, 0.17, 0.13), 0.9), stoff('blatt', (0.112, 0.178, 0.040), 0.5, 0.34, 0.3, 0.28), stoff('kern', (0.055, 0.082, 0.023), 0.9, streu=0.2)])


PFLANZEN = {      # Reihenfolge = Spalte in der Tafel und Art in uluwatu-land.bin (colab/landschaft_uluwatu.py)
    'kokos_a': lambda r: palme(r, 14.0, 1.2, 24, 4.4), 'kokos_b': lambda r: palme(r, 10.5, 2.3, 23, 4.2), 'pandanus': pandanus,
    'trockenbaum': lambda r: krone(r, haufen(r, 24, (0, 0, 4.2), (2.7, 2.4, 2.0), 0.62, 0.7, 0.85, -0.8), [(0, 0, 0), (0.15, 0, 1.0), (0.05, 0, 2.0)], 0.17, 15, (0.15, 0.06, 5), (0.190, 0.185, 0.075), 0.3, 0.30),
    'akazie': lambda r: krone(r, haufen(r, 34, (0, 0, 5.0), (4.3, 3.7, 1.15), 0.92, 0.48, 0.66, -0.6), [(0, 0, 0), (0.2, 0, 1.3), (0, 0.1, 2.4)], 0.22, 22, (0.17, 0.05, 7), (0.122, 0.172, 0.046), 0.34, 0.55),
    'baum': lambda r: krone(r, haufen(r, 27, (0.2, 0, 4.4), (3.2, 2.8, 2.6), 1.0, 0.68, 0.66, -0.7), [(0, 0, 0), (-0.1, 0, 1.0), (0.1, 0, 2.1)], 0.22, 21, (0.22, 0.09, 6), (0.102, 0.165, 0.038), 0.32, 0.64),
    'trockenbusch': trockenbusch, 'gestruepp': gestruepp}


# ---- Häuser: acht Wandstücke von 12 x 3 m, Reihenfolge wie überall: 0 bis 3 Fassaden, 4 und 5 Seeseite, 6 Erdgeschoss offen, 7 Giebel ----
def waende():
    R = random.Random(21); weiss, teak = (0.70, 0.69, 0.65), (0.125, 0.075, 0.042)
    def flach(w, y=0.0): w.kasten(0, 12, y, y + 0.05, 0, 3, 0, 0.5)
    def tuer(w, x, y=0.0, b=0.95): w.kasten(x, x + b, y - 0.04, y + 0.01, 0.05, 2.15, 1, 0.4); [w.kasten(x + 0.08, x + b - 0.08, y - 0.055, y - 0.04, a, a + 0.8, 1, 0.8) for a in (0.2, 1.15)]
    def villa(w): flach(w); w.fenster(0.8, 4.4, 0.06, 2.35, teile=4); tuer(w, 5.6, b=1.2); w.fenster(7.6, 11.2, 0.06, 2.35, teile=4)
    def holz(w): w.bretter(R, 0, 12, 0, 3, hoch=True, breit=0.17); w.fenster(1.0, 2.6, 0.9, 2.1, lamellen=True); tuer(w, 4.2, b=1.3); w.fenster(6.6, 8.2, 0.9, 2.1, lamellen=True); w.fenster(9.6, 11.2, 0.9, 2.1, teile=2)
    def putz(w): flach(w); w.fenster(1.0, 2.8, 0.9, 2.2, teile=2); tuer(w, 4.4); w.fenster(6.4, 8.2, 0.9, 2.2, teile=2); w.fenster(9.5, 11.0, 0.9, 2.2, teile=2); w.kasten(0, 12, -0.04, 0.02, 0, 0.4, 3, 0.4)
    def paras(w):      # Kalkstein in Lagen, Pfeiler mit Gesims
        for j in range(12):
            for k in range(-1, 21): a = k * 0.6 + 0.3 * (j % 2); w.kasten(max(a, 0), min(max(a + 0.585, 0.01), 12), -R.uniform(0.0, 0.03), 0.05, j * 0.25, j * 0.25 + 0.238, 0, R.random())
        for x in (0.25, 4.1, 7.9, 11.75): w.kasten(x - 0.25, x + 0.25, -0.12, 0.02, 0, 3, 0, 0.8); w.kasten(x - 0.33, x + 0.33, -0.18, 0.02, 2.62, 2.8, 0, 0.9)
        tuer(w, 5.3, b=1.4); w.fenster(1.4, 2.8, 0.9, 2.1, teile=2, lamellen=True); w.fenster(9.2, 10.6, 0.9, 2.1, teile=2, lamellen=True)
    def warung(w, y=2.6):      # offen zum Meer: Bambuspfosten, Geländer, halb heruntergelassene Rollos, Tische, dahinter Theke und dunkle Rückwand
        w.kasten(0, 12, y, y + 0.05, 0, 3, 0, 0.2); w.kasten(0, 12, -0.02, y, -0.2, 0.05, 3); w.kasten(0, 12, -0.06, 0.1, 2.78, 3, 1); w.gelaender(0, 12, 0.03, hoehe=0.92, stab=0.24)
        for x in (0.08, 2.4, 4.8, 7.2, 9.6, 11.92): w.kasten(x - 0.075, x + 0.075, -0.05, 0.10, 0, 2.9, 1, R.random())
        for x, h in ((0.2, 1.05), (2.55, 0.5), (7.35, 0.85), (9.75, 0.4)): [w.kasten(x, x + 2.1, 0.02, 0.05, 2.78 - (j + 1) * 0.1, 2.78 - j * 0.1 - 0.012, 0, 0.6 + 0.4 * R.random()) for j in range(int(h * 10))]
        for x in (0.7, 3.2, 8.0, 10.2): w.kasten(x, x + 1.2, 0.7, 1.4, 0.72, 0.80, 3, 0.8); w.kasten(x + 0.1, x + 1.1, 0.35, 0.6, 0.1, 0.48, 3, 0.4)
        w.kasten(4.9, 7.1, 1.7, 2.3, 0.05, 1.12, 3, 0.9); w.fenster(5.0, 7.0, 1.35, 2.2, y=y, teile=4)
    def glas(w, y=2.0):      # heller Beton, Glas bis zum Boden, Geländer aus Glas
        flach(w, y); w.fenster(0.4, 5.6, 0.06, 2.45, y=y, teile=4); w.fenster(6.4, 11.6, 0.06, 2.45, y=y, teile=4); w.kasten(0, 12, -0.02, y, -0.2, 0.05, 0); w.kasten(0, 12, -0.10, 0.15, 2.66, 3, 0, 0.7); w.kasten(0, 12, -0.02, 0.0, 0.12, 0.98, 2); w.kasten(0, 12, -0.04, 0.02, 0.98, 1.03, 1)
        for x in (0.18, 6.0, 11.82): w.kasten(x - 0.18, x + 0.18, -0.06, 0.25, 0, 3, 0, 0.6)
    def unten(w):
        w.kasten(0, 12, 3.2, 3.3, 0, 3, 0, 0.25); w.kasten(0, 12, -0.06, 0.12, 2.72, 3, 1)
        for x in (0.12, 3.0, 6.0, 9.0, 11.88): w.kasten(x - 0.12, x + 0.12, -0.06, 0.18, 0, 2.8, 1, R.random())
        for x in (0.8, 3.9, 9.6): w.kasten(x, x + 1.4, 1.0, 1.7, 0.70, 0.78, 3)
        w.kasten(6.5, 8.6, 1.6, 2.2, 0, 1.1, 3, 0.8)
    def matten(w):
        for k in range(24):
            for j in range(12): w.kasten(k * 0.5, k * 0.5 + 0.49, -0.01 - 0.012 * ((k + j) % 2), 0.03, j * 0.25, j * 0.25 + 0.245, 0, 0.25 + 0.5 * ((k + j) % 2))
        for x in (0.05, 3.0, 6.0, 9.0, 11.95): w.kasten(x - 0.05, x + 0.05, -0.06, 0.02, 0, 3, 1)
        w.fenster(5.2, 6.4, 1.0, 2.0, teile=1, lamellen=True)
    return [(villa, (0.68, 0.66, 0.60), teak), (holz, (0.21, 0.125, 0.070), (0.10, 0.065, 0.04)), (putz, (0.60, 0.53, 0.40), teak), (paras, (0.50, 0.44, 0.33), teak), (warung, (0.40, 0.29, 0.155), (0.33, 0.235, 0.12)), (glas, (0.60, 0.59, 0.55), (0.10, 0.09, 0.08)), (unten, (0.33, 0.29, 0.22), (0.27, 0.19, 0.105)), (matten, (0.42, 0.32, 0.18), (0.20, 0.13, 0.07))]


def daecher(t):
    """Vier Dachflächen von 4 x 4 m: Alang-Alang (Gras), Tonziegel hell und dunkel, Wellblech."""
    t = N.daecher(t); r = np.random.default_rng(8); y, x = np.mgrid[0:256, 0:256] / 256; f = np.zeros((256, 256))
    for a in range(-4, 5):
        for c in range(0, 5): f += (np.cos(2 * np.pi * (a * x + c * y) + r.uniform(0, 6.3)) * r.uniform(0.3, 1)) if a or c else 0
    f /= f.std(); halm = np.stack([np.convolve(np.tile(r.normal(size=256), 3), np.ones(2) / 2, 'same')[256:512] for _ in range(16)])[(y * 16).astype(int) % 16, (x * 255).astype(int)]; stufe = (y * 4) % 1
    gras = np.array([0.25, 0.205, 0.14]) * ((0.70 + 0.30 * stufe) * (1 + 0.20 * halm + 0.10 * f))[..., None]
    def ton(farbe): z = np.floor(y * 14); q = np.floor(x * 16); k = r.uniform(-1, 1, (14, 16))[z.astype(int), q.astype(int)]; rund = 0.72 + 0.28 * np.abs(np.sin(np.pi * x * 16)); return np.array(farbe) * ((1 + 0.17 * k + 0.09 * f) * rund * (1 - 0.40 * np.exp(-((y * 14) % 1) / 0.13)))[..., None]
    blech = t[0:256, 512:768, :3].copy()
    for i, d in enumerate((gras, ton((0.30, 0.135, 0.080)), ton((0.20, 0.105, 0.070)), blech)): t[(i // 2) * 256:(i // 2 + 1) * 256, 512 + (i % 2) * 256:768 + (i % 2) * 256, :3] = np.clip(d, 0, 1)
    return t


if __name__ == '__main__':
    A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['boden']; aus = lambda n: os.path.join(WURZEL, 'public', 'uluwatu-' + n + '.webp')
    if A[0] in ('ansicht', 'probe', 'fels'):
        F = np.load(os.path.join(ZW, 'fels.npz')); szene(F['sonne']); o = fels(F); pflanzen()
        if A[0] == 'ansicht': ansicht(A[1] if len(A) > 1 else ZW, A[2:])
        else: a = backe(o, F, A[0] == 'probe'); a[..., :3] = np.clip(a[..., :3] / 1.5, 0, 1); a[..., 3] = 1; speichere(a, aus('fels'), 84); sag('Bild gespeichert,', os.path.getsize(aus('fels')) // 1000, 'kB')
    if 'baeume' in A: K.PFLANZEN = PFLANZEN; t, m = K.baeume(list(PFLANZEN)); speichere(t, aus('baeume')); json.dump(m, open(os.path.join(ZW, 'baeume.json'), 'w')); speichere(N.auf_blau(t), os.path.join(ZW, 'baeume.png'))
    if 'haeuser' in A: K.waende = waende; t = daecher(K.haeuser()); speichere(t, aus('haeuser'), 92); speichere(np.dstack([t[..., :3] * (1.6 * t[..., 3:] - 0.04), np.ones(t.shape[:2])]), os.path.join(ZW, 'haeuser.png'))
    if 'boden' in A: K.leer(); a = np.load(os.path.join(D, 'licht.npy')).astype(np.float32); speichere(np.dstack([a, np.ones(a.shape[:2])]), aus('boden'), 86)
