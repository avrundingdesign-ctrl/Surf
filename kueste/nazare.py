# Baut die Landspitze von Nazaré: Fels mit Schichten, Fort São Miguel, roter Leuchtturm. Licht und Farbe werden fertig ins Bild gerechnet.
#   /Applications/Blender.app/Contents/MacOS/Blender --background --disable-autoexec --python kueste/nazare.py -- ansicht     schnelle Bilder zum Prüfen
#   … -- probe             wie backen, aber halb so groß und verrauscht, wenige Sekunden Grafikkarte
#   … -- hoehen            formt nur den Fels und misst seine Oberfläche (oben.npz), danach colab/kueste_nazare.py orte
#   … -- backen            rechnet daten/nazare/kueste/fels.npz, fort.npz und die beiden Farbbilder, danach colab/kueste_nazare.py packen
# Vorher: SPOT=nazare python colab/kueste_nazare.py. Die ganze Reihenfolge steht dort oben in der Datei.
#
# Gemessen: Grundform und Höhen (Laser, 11 x 14 m). Kartiert: Klippenkanten, Umriss des Forts, Ort der Höhle (OpenStreetMap). Alles Feinere ist geschätzt: Schichten,
# Risse, Größe der Höhle, Farben, Höhen und Stufen des Forts, die Maße des Leuchtturms. Vorlage waren nur Ansichten auf freien Fotos, kein Bild ist übernommen.
# Achsen: x Ost, y Nord ab Leuchtturm, z Höhe über Mittelwasser, Meter.
import bpy, math, os, sys, time
import numpy as np
WURZEL = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); ZW = os.path.join(WURZEL, 'daten', 'nazare', 'kueste'); ARG = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['ansicht']
BILDER = ARG[1] if len(ARG) > 1 else ZW
SONNE, HIMMEL, UNTEN = (2.1, 1.75, 1.32), (0.34, 0.41, 0.52), (0.24, 0.25, 0.25)       # wie licht() in src/land.js, Himmel etwas heller. Unten das Rücklicht: Vor der Klippe liegt an großen Tagen alles voll weißem Schaum
FELD = (-108, -128, 632, 402)                                                          # Ausschnitt des Fels: x0, y0, x1, y1
DACH, BLOCK, VORWERK, GRUND = 46.8, 45.9, 42.6, 40.6                                   # Fort: obere Plattform, Block am Tor, Vorwerk zum Meer, Boden davor. Geschätzt, Leuchtfeuer laut Verzeichnis auf rund 50 m
FEIN, DREIECKE, GROSS, GROSS_FORT = 1.05, 46000, 3072, 2048; PROBE = ARG[0] == 'probe'; GROSS, GROSS_FORT = (1024, 512) if PROBE else (GROSS, GROSS_FORT)
D = np.load(os.path.join(ZW, 'vorlage.npz')); T0 = time.time()
sag = lambda *a: print(f'[{time.time() - T0:5.0f} s]', *a, flush=True)
lin = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1)
def glatt(a, b, x): t = lin(a, b, x); return t * t * (3 - 2 * t)


# ---- Rauschen ----
def rausch(p, groesse, seed):
    """Glattes 3D-Rauschen -1 bis 1. groesse in m, darf je Achse verschieden sein."""
    r = np.random.default_rng(seed).uniform(-1, 1, (64, 64, 64)); q = p / np.asarray(groesse, float) + 1000.37; i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): o = o + r[(i[:, 0] + a) & 63, (i[:, 1] + b) & 63, (i[:, 2] + c) & 63] * (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
    return o
def wolke(p, groesse, seed, stufen=4): return sum(rausch(p + 13.7 * k, np.asarray(groesse, float) / 2 ** k, seed + k) * 0.55 ** k for k in range(stufen)) / 1.5
def kamm(p, groesse, seed, stufen=3): return sum((1 - 2 * np.abs(rausch(p + 7.1 * k, np.asarray(groesse, float) / 2 ** k, seed + k))) * 0.5 ** k for k in range(stufen)) / 1.75

def bloecke(p, groesse, seed):
    """Kantige Zellen: je Zelle ein fester Wert -1 bis 1. So brechen Kalkbänke, in Blöcken mit scharfen Kanten."""
    r = np.random.default_rng(seed).uniform(0, 1, (32, 32, 32, 4)); q = p / np.asarray(groesse, float) + 500.21; i = np.floor(q).astype(int); f = q - i; best, wert = np.full(len(p), 9.0), np.zeros(len(p))
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1): w = r[(i[:, 0] + a) & 31, (i[:, 1] + b) & 31, (i[:, 2] + c) & 31]; d = (a + w[:, 0] - f[:, 0]) ** 2 + (b + w[:, 1] - f[:, 1]) ** 2 + (c + w[:, 2] - f[:, 2]) ** 2; m = d < best; best[m] = d[m]; wert[m] = w[m, 3]
    return 2 * wert - 1


# ---- Szene ----
def leer():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL' if sys.platform == 'darwin' else 'NONE'; p.get_devices()
    for d in p.devices: d.use = d.type != 'CPU'
    s.cycles.device = 'GPU' if any(d.type != 'CPU' for d in p.devices) else 'CPU'; s.cycles.use_denoising = False; s.cycles.max_bounces = 4; s.cycles.sample_clamp_indirect = 4; s.render.threads_mode = 'FIXED'; s.render.threads = 6; s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; t = w.node_tree; t.nodes.clear(); n = t.nodes.new; k, x, r, b, o, a = n('ShaderNodeTexCoord'), n('ShaderNodeSeparateXYZ'), n('ShaderNodeMapRange'), n('ShaderNodeMix'), n('ShaderNodeBackground'), n('ShaderNodeOutputWorld'); b.data_type = 'RGBA'
    r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = -0.1, 0.1; t.links.new(k.outputs['Generated'], x.inputs[0]); t.links.new(x.outputs['Z'], r.inputs['Value']); t.links.new(r.outputs['Result'], b.inputs['Factor']); b.inputs[6].default_value, b.inputs[7].default_value = (*UNTEN, 1), (*HIMMEL, 1); t.links.new(b.outputs[2], o.inputs['Color']); t.links.new(o.outputs[0], a.inputs['Surface'])
    from mathutils import Vector
    o = bpy.data.objects.new('sonne', bpy.data.lights.new('sonne', 'SUN')); bpy.context.collection.objects.link(o); o.data.energy = math.pi; o.data.color = SONNE; o.data.angle = math.radians(0.6); h, a = np.radians(D['sonne']); o.rotation_euler = Vector((math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h))).to_track_quat('Z', 'Y').to_euler(); return s


def netz(name, v, f, stoff=None, **werte):
    """Netz aus Feldern. f: Dreiecke oder Vierecke. werte: Zahl oder Farbe je Punkt (oder je Fläche, wenn die Länge passt)."""
    v, f = np.asarray(v, np.float32), np.asarray(f, np.int32); m = bpy.data.meshes.new(name); m.vertices.add(len(v)); m.vertices.foreach_set('co', v.ravel()); m.loops.add(f.size); m.loops.foreach_set('vertex_index', f.ravel()); m.polygons.add(len(f)); m.polygons.foreach_set('loop_start', np.arange(0, f.size, f.shape[1], dtype=np.int32)); m.update(calc_edges=True)
    for k, w in werte.items():
        w = np.asarray(w, np.float32); a = m.attributes.new(k, 'FLOAT' if w.ndim == 1 else 'FLOAT_COLOR', 'POINT' if len(w) == len(v) else 'FACE')
        if w.ndim == 1: a.data.foreach_set('value', w)
        else: a.data.foreach_set('color', np.c_[w, np.ones(len(w))].astype(np.float32).ravel())
    if stoff: m.materials.append(stoff)
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o
def allein(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def felder(o):
    m = o.data; v = np.zeros(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', v); n = np.zeros(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('normal', n); return v.reshape(-1, 3), n.reshape(-1, 3)
def dreiecke(o): m = o.data; m.calc_loop_triangles(); t = np.zeros(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('vertices', t); return t.reshape(-1, 3)
def im_vieleck(x, y, p):
    r = np.zeros(np.shape(x), bool)
    for (a, b), (c, d) in zip(p, np.roll(p, -1, 0)): t = (b > y) != (d > y); r ^= t & (x < (c - a) * (y - b) / np.where(d == b, 1e-9, d - b) + a)
    return r
def zum_rand(x, y, p):
    d = np.full(np.shape(x), 1e9); p = np.asarray(p, float)
    for a, b in zip(p, np.roll(p, -1, 0)): u = b - a; f = np.clip(((x - a[0]) * u[0] + (y - a[1]) * u[1]) / max(u @ u, 1e-9), 0, 1); d = np.minimum(d, np.hypot(x - a[0] - f * u[0], y - a[1] - f * u[1]))
    return np.where(im_vieleck(x, y, p), -d, d)


# ---- Fels ----
def bett(p):
    """Höhe quer zu den Schichten: am Fort fast waagrecht, nach Osten leicht steigend, am Sporn im Norden kippen sie deutlich zum Strand hin (geschätzt nach Fotos)."""
    y = p[:, 1] - 70; return p[:, 2] - 0.055 * p[:, 0] + 0.40 * 25 * np.logaddexp(0, y / 25) + 2.2 * wolke(p, (70, 70, 200), 40, 2)
_r = np.random.default_rng(11); _d = _r.choice([0.7, 1.1, 1.8, 2.8, 4.6], 420, p=[.22, .27, .25, .17, .09]) * _r.uniform(0.8, 1.25, 420); GRENZE = np.cumsum(_d) - 120; VOR = _r.uniform(-1, 1, 420) * np.minimum(1, 0.45 + _d / 4); TON = _r.uniform(0, 1, (420, 3))
def schicht(b, feld):
    """Wert der Schicht, an den Grenzen auf 0,5 m verschliffen."""
    i = np.clip(np.searchsorted(GRENZE, b), 1, 418); u = b - GRENZE[i - 1]; o = GRENZE[i] - b; w0, w1 = 0.5 * glatt(0.35, 0, u), 0.5 * glatt(0.35, 0, o); e = (lambda a: a[..., None]) if feld.ndim == 2 else (lambda a: a); return feld[i] * e(1 - w0 - w1) + feld[i - 1] * e(w0) + feld[i + 1] * e(w1)


MASKE = {k: D['m_' + k][::1].astype(np.float32) / 255 for k in ('asphalt', 'pflaster', 'weg', 'gruen')}
if os.path.exists(os.path.join(ZW, 'orte.npz')):                        # Matten der Mittagsblume: Kreise um ihre Orte, der Rand franst im Stoff aus
    M0 = MASKE['weg']; m = np.zeros_like(M0); d0 = (FELD[2] - FELD[0]) / M0.shape[1]; i0, j0 = np.mgrid[-8:9, -8:9]
    for x, y, _, a, *_ in np.load(os.path.join(ZW, 'orte.npz'))['pflanzen']:
        i, j = int((y - FELD[1]) / d0), int((x - FELD[0]) / d0)
        if a == 7 and 8 <= i < m.shape[0] - 9 and 8 <= j < m.shape[1] - 9: q = (slice(i - 8, i + 9), slice(j - 8, j + 9)); m[q] = np.maximum(m[q], np.clip(1.25 - np.hypot(i0, j0) * d0 / 1.3, 0, 1))
    MASKE['matten'] = m
else: MASKE['matten'] = np.zeros_like(MASKE['weg'])
# Straße, Pflaster, Wege, Bewuchs von colab/kueste_nazare.py, 25 cm je Punkt
def maske(k, x, y):
    m = MASKE[k]; d = (FELD[2] - FELD[0]) / m.shape[1]; i = np.clip((y - FELD[1]) / d - 0.5, 0, m.shape[0] - 1.001); j = np.clip((x - FELD[0]) / d - 0.5, 0, m.shape[1] - 1.001); a, b = i.astype(int), j.astype(int); u, v = i - a, j - b; return (m[a, b] * (1 - v) + m[a, b + 1] * v) * (1 - u) + (m[a + 1, b] * (1 - v) + m[a + 1, b + 1] * v) * u


def strandseite(x, y): return np.maximum(glatt(60, 110, x) * glatt(95, 150, y), glatt(150, 190, y))         # 1 = hier liegt Sand vor dem Fels, 0 = offene Brandung


def fels():
    x0, y0, x1, y1 = FELD; lx, ly, s = D['kopf_lage']; z = D['kopf'][int(y0 - ly):int(y1 - ly) + 1, int(x0 - lx):int(x1 - lx) + 1].astype(float); h, w = z.shape; X, Y = np.meshgrid(np.arange(w) + x0, np.arange(h) + y0); fort = D['fort']
    r = zum_rand(X, Y, fort); z = np.where(r < 1.5, np.minimum(z, GRUND - 1.2), np.where(r < 9, np.minimum(z, GRUND + 0.6 * lin(4, 9, r)), z)); 
    # Fuß der Klippe am offenen Wasser: Der Laser verschmiert ihn zur Rampe, in echt steht der Fels senkrecht in der Brandung (nach Fotos). Der Strand im Norden bleibt
    meer = 1 - strandseite(X, Y); insel = X < -40; steiler = np.where(insel, np.where(z < 15, -5 + 20 * glatt(3.5, 13.5, z), z), np.where(z < 17, -5 + 22 * glatt(8.5, 16, z), z))
    q = np.stack([X.ravel(), Y.ravel(), 0 * X.ravel()], 1); brocken = np.where((z > 3) & ~insel, -5 + 9.5 * lin(0.1, 1, bloecke(q, (8, 8, 50), 200)).reshape(X.shape) * (0.6 + 0.4 * rausch(q, (4, 4, 9), 201).reshape(X.shape)), -9)              # lose Blöcke am Fuß, geschätzt
    z = z * (1 - meer) + np.maximum(steiler, brocken) * meer; z = np.maximum(z, -4.0)
    # Netz aus dem Höhenfeld, unten und außen geschlossen, dann gleichmäßig neu vernetzt: Auf der senkrechten Wand gibt es sonst keine Punkte
    v = np.stack([X, Y, z], -1).reshape(-1, 3); n = len(v); i = np.arange(n).reshape(h, w); q = lambda a, b, c, d: np.stack([a, b, c, d], -1).reshape(-1, 4); f = [q(i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1])]; u = v.copy(); u[:, 2] = -9; j = i + n; f.append(q(j[:-1, :-1], j[1:, :-1], j[1:, 1:], j[:-1, 1:]))
    f += [q(j[0, :-1], j[0, 1:], i[0, 1:], i[0, :-1]), q(i[-1, :-1], i[-1, 1:], j[-1, 1:], j[-1, :-1]), q(i[:-1, 0], i[1:, 0], j[1:, 0], j[:-1, 0]), q(j[:-1, -1], j[1:, -1], i[1:, -1], i[:-1, -1])]
    o = netz('fels_grob', np.r_[v, u], np.concatenate(f)); allein(o); o.data.remesh_voxel_size = FEIN; o.data.use_remesh_fix_poles = False; o.data.use_remesh_preserve_volume = True; bpy.ops.object.voxel_remesh(); sag('neu vernetzt:', len(o.data.vertices), 'Punkte')
    p, nn = felder(o); t = dreiecke(o); fest = lin(0, 7, zum_rand(p[:, 0], p[:, 1], fort)); rand = lin(0, 14, np.minimum.reduce([p[:, 0] - x0, x1 - p[:, 0], p[:, 1] - y0, y1 - p[:, 1]]))
    # Normalen über einige Meter gemittelt: Nach ihnen richtet sich, was Wand ist und wohin sie sich vorwölbt
    a = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); grad = np.bincount(a.ravel(), minlength=len(p)).astype(float); weit = nn.astype(float).copy()
    for _ in range(14): su = np.stack([np.bincount(a[:, 0], weit[a[:, 1], k], len(p)) + np.bincount(a[:, 1], weit[a[:, 0], k], len(p)) for k in range(3)], 1); weit = 0.4 * weit + 0.6 * su / np.maximum(grad, 1)[:, None]; weit /= np.linalg.norm(weit, axis=1, keepdims=True) + 1e-9
    wand = glatt(0.16, 0.55, 1 - weit[:, 2]); q = weit * [1, 1, 0.25]; q /= np.linalg.norm(q, axis=1, keepdims=True) + 1e-9; b = bett(p); flach = np.array([1, 1, 0.33])
    krumm = p + 1.6 * np.stack([wolke(p, (8, 8, 8), 300 + k, 2) for k in range(3)], 1); schief = np.c_[krumm[:, :2], bett(krumm)]                     # Blöcke liegen in den Schichten
    pfeiler = kamm(p, (26, 26, 90), 60, 3); bruch = wolke(p, (9, 9, 7), 70, 4); gross, mittel, klein = bloecke(schief, (15, 15, 11), 80), bloecke(schief, (6.5, 6.5, 3.6), 81), bloecke(schief, (3.0, 3.0, 1.7), 82); oben = glatt(20, 31, b); seit = 0.45 + 0.55 * oben + 0.4 * wolke(p, (34, 34, 60), 90, 2)
    vor = wand * (1.35 * schicht(b, VOR) * seit + 2.3 * (pfeiler - 0.25) + 0.9 * bruch + (1 - 0.5 * oben) * (1.5 * gross + 0.85 * mittel) + 0.42 * klein); unten = glatt(6, 0.5, p[:, 2]) * wand; vor -= 1.6 * unten * (0.5 + 0.5 * wolke(p, (11, 11, 40), 95, 2))           # Brandungskehle
    # Höhle am Sporn (Gruta do Forno de Orca): Lage kartiert, Größe geschätzt
    hc = np.array([134.5, 233.0, 7.0]); e = np.sum(((p - hc) / [11, 13, 5.5]) ** 2, 1); vor -= 7.5 * wand * np.clip(1 - e, 0, 1) ** 0.6
    hart = np.clip(1.1 * maske('asphalt', p[:, 0], p[:, 1]) + 0.9 * maske('pflaster', p[:, 0], p[:, 1]) + 0.55 * maske('weg', p[:, 0], p[:, 1]), 0, 1); neu = p + q * (vor * fest * rand * (1 - hart * (1 - wand)))[:, None]; neu[:, 2] += (1 - hart) * (1 - wand) * fest * rand * (0.45 * wolke(p, (9, 9, 9), 100, 4) + 0.25 * wolke(p, (2.6, 2.6, 2.6), 105, 2)); o.data.vertices.foreach_set('co', neu.astype(np.float32).ravel()); o.data.update()
    p, nn = felder(o); auf = nn[:, 2]; b = bett(p)
    # Farben: jede Schicht ihr eigener Ton. Oben helle Kalkbänke, darunter ocker bis rostbraun, am Wasser fast schwarz, in Klüften und Streifen grau
    ton = schicht(b, TON); schief = np.c_[p[:, :2] + 1.6 * np.stack([wolke(p, (8, 8, 8), 300 + k, 2) for k in range(2)], 1), b]; blockton = 0.6 * bloecke(schief, (6.5, 6.5, 3.6), 83) + 0.4 * bloecke(schief, (2.4, 2.4, 1.5), 84); hoch = glatt(20, 33, b + 5 * wolke(p, (30, 30, 12), 110, 2)); ocker = np.array([.43, .29, .155]) * (1 - ton[:, :1]) + np.array([.50, .375, .235]) * ton[:, :1]; rost = np.array([.33, .185, .10]); hell = np.array([.56, .465, .335]) * (0.82 + 0.3 * ton[:, 1:2]); mix = lambda c, w, d: c * (1 - w[:, None]) + np.asarray(d) * w[:, None]
    c = mix(ocker, 0.75 * glatt(0.0, 0.7, wolke(p, (22, 22, 9), 120, 3) + 0.5 * (ton[:, 2] - 0.4)), rost); c = c * (1 - 0.85 * hoch[:, None]) + hell * 0.85 * hoch[:, None]; streif = glatt(0.12, 0.62, wolke(p, (4.5, 4.5, 60), 130, 3)) * wand; c = mix(c, 0.55 * streif, (.20, .175, .145)); c = mix(c, 0.35 * glatt(0.1, 0.6, wolke(p, (13, 13, 13), 140, 3)), (.36, .33, .28))
    c = c * (1 + 0.20 * blockton)[:, None]; c = mix(c, 0.5 * wand * glatt(0.25, 0.7, wolke(p, (12, 12, 26), 145, 3)), (.27, .125, .062))
    nass = glatt(10.5, 4.0, p[:, 2] + 2.6 * wolke(p, (9, 9, 9), 150, 3)) * (1 - strandseite(p[:, 0], p[:, 1])); c = mix(c, 0.9 * nass, (.062, .050, .040)); sandig = strandseite(p[:, 0], p[:, 1]) > 0.5
    erde = np.array([.37, .255, .15]) * (0.85 + 0.3 * lin(-1, 1, wolke(p, (6, 6, 6), 160, 3)))[:, None]; ebene = glatt(0.62, 0.86, auf) * np.where(sandig, 1, glatt(11, 16, p[:, 2])); c = c * (1 - ebene[:, None]) + erde * ebene[:, None]
    gruen = ebene * maske('gruen', p[:, 0], p[:, 1]); steinig = glatt(0.15, 0.6, wolke(p, (5, 5, 9), 165, 3)); c = mix(c, 0.45 * ebene * steinig * (1 - gruen), (.44, .365, .255))
    c = mix(c, np.where(sandig, glatt(8.2, 6.6, p[:, 2] + 0.7 * wolke(p, (5, 5, 5), 190, 2)) * glatt(0.55, 0.8, auf), 0), (.52, .405, .265))      # nass wird der Sand erst im Spiel
    for k, w in dict(farbe=c, bett=b, wand=np.maximum(wand, 1 - ebene) * (1 - gruen), eben=ebene * np.where(sandig, glatt(7.5, 9.5, p[:, 2]), 1)).items():
        w = np.asarray(w, np.float32); at = o.data.attributes.new(k, 'FLOAT' if w.ndim == 1 else 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('value' if w.ndim == 1 else 'color', w if w.ndim == 1 else np.c_[w, np.ones(len(w))].astype(np.float32).ravel())
    o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); o.data.materials.append(felsstoff()); o.name = 'fels_fein'; sag('Fels geformt'); return o


def felsstoff():
    """Was feiner ist als das Netz: dünne Bänke, Risse, raue Oberfläche."""
    m = bpy.data.materials.new('fels'); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0; n, l = t.nodes.new, t.links.new
    def attr(k): a = n('ShaderNodeAttribute'); a.attribute_name = k; return a
    def rechne(art, a, c, d=None):
        k = n('ShaderNodeMath'); k.operation = art
        for i, w in enumerate((a, c, d)):
            if w is None: continue
            if isinstance(w, (int, float)): k.inputs[i].default_value = w
            else: l(w, k.inputs[i])
        return k.outputs[0]
    ort = n('ShaderNodeTexCoord').outputs['Object']; wand = attr('wand').outputs['Fac']; bt = attr('bett').outputs['Fac']
    r1 = n('ShaderNodeTexNoise'); r1.inputs['Scale'].default_value = 0.55; r1.inputs['Detail'].default_value = 9; r1.inputs['Roughness'].default_value = 0.62; l(ort, r1.inputs['Vector'])
    r2 = n('ShaderNodeTexNoise'); r2.noise_dimensions = '4D'; r2.inputs['Scale'].default_value = 1; r2.inputs['Detail'].default_value = 3; dehn = n('ShaderNodeVectorMath'); dehn.operation = 'MULTIPLY'; dehn.inputs[1].default_value = (0.07, 0.07, 0.0); l(ort, dehn.inputs[0]); l(dehn.outputs[0], r2.inputs['Vector']); l(rechne('MULTIPLY', bt, 1.9), r2.inputs['W'])         # Bänke: ändern sich quer schnell, längs langsam
    st = n('ShaderNodeVectorMath'); st.operation = 'MULTIPLY'; st.inputs[1].default_value = (0.19, 0.19, 0.24); l(ort, st.inputs[0]); ver = n('ShaderNodeMix'); ver.data_type = 'VECTOR'; ver.inputs['Factor'].default_value = 0.42; l(st.outputs[0], ver.inputs[4]); l(r1.outputs['Color'], ver.inputs[5]); v = n('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; l(ver.outputs[1], v.inputs['Vector'])
    riss = n('ShaderNodeMapRange'); riss.inputs['From Max'].default_value = 0.028; l(v.outputs['Distance'], riss.inputs['Value']); rau = rechne('SUBTRACT', r1.outputs['Fac'], 0.5); bank = rechne('MULTIPLY', rechne('SUBTRACT', r2.outputs['Fac'], 0.5), wand); kluft = rechne('MULTIPLY', rechne('SUBTRACT', riss.outputs['Result'], 1.0), wand)
    hell = rechne('ADD', rechne('MULTIPLY_ADD', rau, 1.5, 1.0), rechne('MULTIPLY_ADD', bank, 1.15, rechne('MULTIPLY', kluft, 0.30))); 
    # Straße, Pflaster, Wege und Bewuchs scharf aus den Masken, sonst wären sie so grob wie das Netz
    from mathutils import Vector
    def tafel(name, kanaele): a = np.dstack([MASKE[k] for k in kanaele] + [np.ones_like(MASKE['weg'])] * (4 - len(kanaele))); im = bpy.data.images.new(name, a.shape[1], a.shape[0], float_buffer=True, alpha=False); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(a.astype(np.float32).ravel()); im.pack(); k = n('ShaderNodeTexImage'); k.image = im; k.extension = 'EXTEND'; l(lage.outputs[0], k.inputs['Vector']); q = n('ShaderNodeSeparateColor'); l(k.outputs['Color'], q.inputs[0]); return q.outputs
    v1 = n('ShaderNodeVectorMath'); v1.operation = 'SUBTRACT'; v1.inputs[1].default_value = (FELD[0], FELD[1], 0); l(ort, v1.inputs[0]); lage = n('ShaderNodeVectorMath'); lage.operation = 'MULTIPLY'; lage.inputs[1].default_value = (1 / (FELD[2] - FELD[0]), 1 / (FELD[3] - FELD[1]), 0); l(v1.outputs[0], lage.inputs[0]); eins, zwei = tafel('decke', ('asphalt', 'pflaster', 'weg')), tafel('bewuchs', ('gruen', 'matten')); eben = attr('eben').outputs['Fac']
    def mische(a, c, w): k = n('ShaderNodeMix'); k.data_type = 'RGBA'; l(a, k.inputs[6]); (l(c, k.inputs[7]) if hasattr(c, 'links') else setattr(k.inputs[7], 'default_value', (*c, 1))); l(w, k.inputs['Factor']); return k.outputs[2]
    def gruenton(): k = n('ShaderNodeRGB'); k.outputs[0].default_value = (.140, .160, .058, 1); return k.outputs[0]
    def stufe(w, a, c, hoechst=1.0): k = n('ShaderNodeMapRange'); k.interpolation_type = 'SMOOTHSTEP'; k.inputs['From Min'].default_value, k.inputs['From Max'].default_value, k.inputs['To Max'].default_value = a, c, hoechst; l(w, k.inputs['Value']); return k.outputs['Result']
    def rauschen(skala, detail): k = n('ShaderNodeTexNoise'); k.inputs['Scale'].default_value = skala; k.inputs['Detail'].default_value = detail; l(ort, k.inputs['Vector']); return k.outputs['Fac']
    fein, grob = rauschen(0.9, 5), rauschen(0.16, 4); wiese = n('ShaderNodeRGB'); wiese.outputs[0].default_value = (.128, .118, .054, 1); wiese = mische(mische(wiese.outputs[0], (.235, .192, .102), stufe(grob, 0.50, 0.66, 0.85)), (.058, .064, .029), stufe(fein, 0.50, 0.64, 0.8))
    farbe = mische(attr('farbe').outputs['Color'], wiese, rechne('MULTIPLY', rechne('MULTIPLY', stufe(rechne('ADD', zwei[0], rechne('MULTIPLY', rechne('SUBTRACT', fein, 0.5), 1.1)), 0.25, 0.70), eben), 0.92)); farbe = mische(farbe, (.455, .350, .228), rechne('MULTIPLY', rechne('MULTIPLY', eins[2], eben), 0.62)); farbe = mische(farbe, (.355, .325, .275), rechne('MULTIPLY', eins[1], eben)); teer = n('ShaderNodeRGB'); teer.outputs[0].default_value = (.112, .108, .103, 1); farbe = mische(farbe, mische(teer.outputs[0], (.185, .172, .150), stufe(grob, 0.48, 0.70, 0.8)), rechne('MULTIPLY', eins[0], eben)); matte = stufe(rechne('ADD', zwei[1], rechne('MULTIPLY', rechne('SUBTRACT', rauschen(2.6, 4), 0.5), 1.5)), 0.30, 0.52); farbe = mische(farbe, mische(gruenton(), (.300, .125, .060), stufe(rauschen(1.3, 3), 0.50, 0.68, 0.75)), rechne('MULTIPLY', matte, 0.94)); hart = rechne('MULTIPLY', rechne('ADD', eins[0], rechne('MULTIPLY', eins[1], 0.7)), eben); hell = rechne('ADD', rechne('MULTIPLY', hell, rechne('SUBTRACT', 1.0, rechne('MULTIPLY', hart, 0.75))), rechne('MULTIPLY', hart, 0.75))
    f = n('ShaderNodeVectorMath'); f.operation = 'SCALE'; l(farbe, f.inputs[0]); l(hell, f.inputs['Scale']); l(f.outputs[0], b.inputs['Base Color'])
    hoehe = rechne('ADD', rechne('MULTIPLY', rau, 1.3), rechne('MULTIPLY_ADD', bank, 1.5, rechne('MULTIPLY', kluft, 0.35))); bu = n('ShaderNodeBump'); bu.inputs['Strength'].default_value = 0.85; bu.inputs['Distance'].default_value = 1.0; l(rechne('MULTIPLY', hoehe, rechne('SUBTRACT', 1.0, rechne('MULTIPLY', rechne('MAXIMUM', hart, rechne('MULTIPLY', eben, 0.55)), 0.9))), bu.inputs['Height']); l(bu.outputs[0], b.inputs['Normal']); return m


# ---- Fort und Leuchtturm ----
class Bau:
    """Sammelt Vierecke, je Viereck Farbe und Art (0 glatt, 1 Mauerwerk, 2 Putz/Boden)."""
    def __init__(s): s.v, s.f, s.c, s.a = [], [], [], []
    def vier(s, p, farbe, art=0): n = len(s.v); s.v += [tuple(map(float, q)) for q in p]; s.f.append((n, n + 1, n + 2, n + 3)); s.c.append(farbe); s.a.append(art)
    def kasten(s, m, g, farbe, art=0, dreh=0.0):
        c, k = math.cos(dreh), math.sin(dreh); e = lambda x, y, z: (m[0] + x * g[0] / 2 * c - y * g[1] / 2 * k, m[1] + x * g[0] / 2 * k + y * g[1] / 2 * c, m[2] + z * g[2] / 2)
        for q in (((-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)), ((1, 1, -1), (-1, 1, -1), (-1, 1, 1), (1, 1, 1)), ((1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)), ((-1, 1, -1), (-1, -1, -1), (-1, -1, 1), (-1, 1, 1)), ((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1))): s.vier([e(*w) for w in q], farbe, art)
    def dreh(s, profil, farbe, n=20, mitte=(0, 0), art=0):
        """Drehkörper aus (Radius, Höhe) von unten nach oben."""
        for (r0, z0), (r1, z1) in zip(profil[:-1], profil[1:]):
            for i in range(n): a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n; e = lambda r, w, z: (mitte[0] + r * math.cos(w), mitte[1] + r * math.sin(w), z); s.vier([e(r0, a, z0), e(r0, b, z0), e(r1, b, z1), e(r1, a, z1)], farbe, art)
    def stab(s, a, b, r, farbe, n=5):
        a, b = np.array(a, float), np.array(b, float); d = (b - a) / np.linalg.norm(b - a); u = np.cross(d, [0, 0, 1] if abs(d[2]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(d, u); k = [r * (u * math.cos(t) + w * math.sin(t)) for t in np.arange(n) * 2 * math.pi / n]
        for i in range(n): j = (i + 1) % n; s.vier([a + k[i], a + k[j], b + k[j], b + k[i]], farbe)
    def mauer(s, p, oben, tief, boden, farbe, brust=0.9, dick=0.6, neigung=0.07, offen=()):
        """Block über einem Vieleck (gegen den Uhrzeiger): geneigte Außenwand, umlaufendes Gesims, Brüstung, Boden. offen: Seiten ohne Brüstung."""
        p = np.array(p, float); p = p if np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]) > 0 else p[::-1]; n = len(p); u = np.roll(p, -1, 0) - p; u /= np.linalg.norm(u, axis=1)[:, None]; aus = np.stack([u[:, 1], -u[:, 0]], 1); vor = np.roll(aus, 1, 0); g = aus + vor; g /= np.maximum(np.sum(g * aus, 1), 0.35)[:, None]; r = lambda d: p + g * d; q = lambda a, z: (a[0], a[1], z); m = lambda d, z: [q(a, z) for a in r(d)]
        ring = lambda A, B, art=1, c=farbe, nur=range(n): [s.vier([A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]], c, art) for i in nur]; kopf = oben + brust; ring(m(neigung * (oben - tief), tief), m(0, oben - 0.5)); si = tuple(1.18 * x for x in farbe); ring(m(0, oben - 0.5), m(0.18, oben - 0.42), 2, si); ring(m(0.18, oben - 0.42), m(0.18, oben - 0.2), 2, si); ring(m(0.18, oben - 0.2), m(0, oben - 0.12), 2, si); zu = [i for i in range(n) if i not in offen]
        ring(m(0, oben - 0.12), m(0, kopf), 1, farbe, zu); ring(m(0, kopf), m(-dick, kopf), 2, si, zu); ring(m(-dick, kopf), m(-dick, oben), 1, farbe, zu); ecke = m(-0.02, oben); s.flaeche(ecke, boden)
    def wagen(s, x, y, r, art, farbe, gr):
        """Auto oder Kastenwagen, steht mit allen vier Rädern auf dem Boden. Formen erfunden, keine bestimmte Marke."""
        bus = art == 'bus'; w, rad, ax = (1.0, 0.34, 1.75) if bus else (0.89, 0.31, 1.28); c, k = math.cos(r), math.sin(r); boden = {(i, j): gr(x + i * ax * c - j * w * k, y + i * ax * k + j * w * c) for i in (-1, 1) for j in (-1, 1)}; h = sum(boden.values()) / 4; nu = (boden[1, -1] + boden[1, 1] - boden[-1, -1] - boden[-1, 1]) / (4 * ax); nv = (boden[1, 1] + boden[-1, 1] - boden[1, -1] - boden[-1, -1]) / (4 * w)
        U, V = np.array([c, k, nu]), np.array([-k, c, nv]); U /= np.linalg.norm(U); V /= np.linalg.norm(V); W = np.cross(U, V); p = lambda u, v, z: tuple(np.array([x, y, h - 0.03]) + U * u + V * v + W * z); glas, gummi = (.035, .045, .052), (.018, .018, .018)
        def huelle(kette, unten, breit, farben, seite):                 # Seitenansicht von hinten nach vorn, Breite je Punkt
            for (u0, z0), (u1, z1), b0, b1, f, g in zip(kette[:-1], kette[1:], breit[:-1], breit[1:], farben, seite):
                s.vier([p(u0, -b0, z0), p(u1, -b1, z1), p(u1, b1, z1), p(u0, b0, z0)], f)
                if g is not None and abs(u1 - u0) > 0.02: q = breit[0]; s.vier([p(u0, -q, unten), p(u1, -q, unten), p(u1, -b1, z1), p(u0, -b0, z0)], g); s.vier([p(u1, q, unten), p(u0, q, unten), p(u0, b0, z0), p(u1, b1, z1)], g)
        if bus:
            K = [(-2.72, .34), (-2.76, 1.25), (-2.66, 2.34), (-2.45, 2.44), (1.35, 2.44), (1.62, 2.30), (2.12, 1.42), (2.66, 1.18), (2.80, .75), (2.76, .34)]; huelle(K, .34, [w] * len(K), [farbe] * 5 + [glas] + [farbe] * 3, [farbe] * 9)
            for v in (-1, 1): q = [(.95, 1.35), (1.92, 1.35), (1.50, 2.08), (.95, 2.08)]; e = [p(u, v * (w + .012), z) for u, z in q]; s.vier(e if v < 0 else e[::-1], glas)
        else:
            K = [(-2.08, .26), (-2.14, .62), (-2.02, .90), (-1.70, .97), (.92, .96), (1.92, .80), (2.10, .60), (2.08, .26)]; huelle(K, .26, [w] * len(K), [farbe] * 7, [farbe] * 7)
            huelle([(-1.72, .95), (-1.30, 1.40), (-1.05, 1.45), (.10, 1.46), (.34, 1.40), (1.06, .95)], .95, [w - .05, w - .20, w - .22, w - .22, w - .20, w - .05], [glas, farbe, farbe, farbe, glas], [glas] * 5)
            for v in (-1, 1): e = [p(-.42, v * (w - .035), .95), p(-.34, v * (w - .035), .95), p(-.34, v * (w - .205), 1.45), p(-.42, v * (w - .205), 1.45)]; s.vier(e if v < 0 else e[::-1], farbe)
        for i in (-1, 1):
            for j in (-1, 1):
                for a in range(10):
                    t0, t1 = 2 * math.pi * a / 10, 2 * math.pi * (a + 1) / 10; q = lambda t, v, g=1.0: p(i * ax + g * rad * math.cos(t), j * v, rad + g * rad * math.sin(t)); lauf = [q(t0, w + .02), q(t1, w + .02), q(t1, w - .2), q(t0, w - .2)]; s.vier(lauf if j > 0 else lauf[::-1], gummi)
                    for g0, g1, f, aus in ((1.0, .62, gummi, .02), (.62, .02, (.10, .10, .10), .024)): e = [q(t0, w + aus, g0), q(t1, w + aus, g0), q(t1, w + aus, g1), q(t0, w + aus, g1)]; s.vier(e if j < 0 else e[::-1], f)
    def flaeche(s, e, farbe):
        """Vieleck in Dreiecke (Ohren abschneiden), als Vierecke mit doppelter Ecke."""
        k = list(range(len(e))); P = np.array(e)[:, :2]; kr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        while len(k) > 3:
            for i in range(len(k)):
                a, b, c = k[i - 1], k[i], k[(i + 1) % len(k)]
                if kr(P[a], P[b], P[c]) <= 0 or any(kr(P[a], P[b], P[d]) >= 0 and kr(P[b], P[c], P[d]) >= 0 and kr(P[c], P[a], P[d]) >= 0 for d in k if d not in (a, b, c)): continue
                s.dreieck(e[a], e[b], e[c], farbe); k.pop(i); break
            else: break
        s.dreieck(*[e[i] for i in k[:3]], farbe)
    def dreieck(s, a, b, c, farbe): m = tuple((np.array(a) + np.array(c)) / 2); s.vier([a, b, c, m], farbe, 2)


def fort():
    b = Bau(); stein, stein2, boden = (.52, .42, .30), (.46, .365, .26), (.40, .365, .30); rot, glas = (.56, .018, .014), (.20, .27, .33)
    P = [tuple(q) for q in D['fort'][:-1]] if np.allclose(D['fort'][0], D['fort'][-1]) else [tuple(q) for q in D['fort']]; inn, tor = (10.5, -4.8), (23.5, 0.8)            # P: Umriss ab der Nordostecke gegen den Uhrzeiger
    b.mauer([P[0], P[1], P[2], P[3], P[4], P[5], inn, tor, P[15], P[16]], DACH, 36.0, boden, stein, brust=0.6); b.mauer([P[8 + 1], P[10], P[11], P[12], P[13], P[14], P[15], tor, inn], BLOCK, 36.0, boden, stein2, brust=0.75); b.mauer([P[5], P[6], P[7], P[8], P[9], inn], VORWERK, 34.0, boden, stein2, brust=0.9)
    # Tor in der einspringenden Ecke, mit hellem Rahmen, dazu dunkle Schießscharten zum Meer hin (geschätzt)
    a, c = np.array(P[14]), np.array(P[15]); u = (c - a) / np.linalg.norm(c - a); aus = np.array([u[1], -u[0]]); m = (a + c) / 2
    for w, h, tief, f in ((2.6, 3.6, 0.10, (.50, .44, .35)), (1.7, 2.9, 0.16, (.035, .028, .022))): e = lambda s, z: (*(m + u * s * w / 2 + aus * (tief + 0.4 * (1 - (z - GRUND) / 6))), z); b.vier([e(-1, GRUND - 0.5), e(1, GRUND - 0.5), e(1, GRUND + h), e(-1, GRUND + h)], f)
    for A, B in ((P[3], P[4]), (P[4], P[5]), (P[0], P[1]), (P[1], P[2]) ):
        A, B = np.array(A), np.array(B); L = np.linalg.norm(B - A); u = (B - A) / L; aus = np.array([-u[1], u[0]]); aus = aus if aus @ ((A + B) / 2 - np.array([14., 2.])) > 0 else -aus
        for t in np.arange(2.8, L - 1.5, 4.2):
            q = A + u * t; z = DACH - 2.6; h = 0.07 * (DACH - z) + 0.05; F = [(*(q - u * 0.28 + aus * h), z), (*(q + u * 0.28 + aus * h), z), (*(q + u * 0.28 + aus * h), z + 0.9), (*(q - u * 0.28 + aus * h), z + 0.9)]; nrm = np.cross(np.subtract(F[1], F[0]), np.subtract(F[3], F[0])); b.vier(F if nrm[:2] @ aus > 0 else F[::-1], (.03, .026, .022))
    # Leuchtturm: ganz rot, runder Körper, Umgang mit Geländer, verglaste Laterne, Kuppel mit Kugel und Wetterfahne
    z = DACH; b.dreh([(2.0, z - 0.3), (2.0, z + 0.55), (0.1, z + 0.55)], (.42, .36, .28), 24, art=2); z += 0.55; b.dreh([(1.98, z), (1.98, z + 0.14), (1.1, z + 0.14)], rot, 24); b.dreh([(1.16, z + 0.14), (1.16, z + 2.05), (1.24, z + 2.09), (1.24, z + 2.2), (1.02, z + 2.2)], rot, 24); b.dreh([(1.02, z + 2.2), (1.02, z + 3.55)], glas, 24); b.dreh([(1.3, z + 3.55), (1.42, z + 3.62), (1.30, z + 3.80), (1.05, z + 4.12), (0.70, z + 4.38), (0.30, z + 4.50), (0.22, z + 4.72)], rot, 24); b.dreh([(1.02, z + 3.55), (1.3, z + 3.55)], (.3, .02, .015), 24); b.dreh([(0.05, z + 4.68), (0.24, z + 4.76), (0.30, z + 4.95), (0.24, z + 5.14), (0.05, z + 5.22)], rot, 12)
    for i in range(8): a = 2 * math.pi * i / 8 + 0.2; c, k = math.cos(a), math.sin(a); b.stab((1.06 * c, 1.06 * k, z + 2.2), (1.06 * c, 1.06 * k, z + 3.6), 0.045, rot, 4); b.stab((1.88 * c, 1.88 * k, z + 0.14), (1.88 * c, 1.88 * k, z + 1.28), 0.04, rot, 4)
    for h in (0.55, 0.9, 1.22):
        for i in range(16): a, c = 2 * math.pi * i / 16 + 0.2, 2 * math.pi * (i + 1) / 16 + 0.2; b.stab((1.88 * math.cos(a), 1.88 * math.sin(a), z + h), (1.88 * math.cos(c), 1.88 * math.sin(c), z + h), 0.03, rot, 3)
    b.stab((0, 0, z + 5.2), (0, 0, z + 6.5), 0.035, rot, 4); b.stab((-0.55, 0, z + 5.75), (0.55, 0, z + 5.75), 0.025, rot, 3); b.stab((0, -0.55, z + 5.75), (0, 0.55, z + 5.75), 0.025, rot, 3); b.kasten((0.25, 0, z + 6.25), (0.55, 0.04, 0.28), rot, 0, 0.7)
    # Masten, Kastenwagen und Autos auf dem Platz (geschätzt)
    for x, y, h in ((44, 4, 7), (52, 16, 7), (66, 9, 7.5), (92, 17, 7.5)): b.stab((x, y, GRUND - 1), (x, y, GRUND + h), 0.12, (.22, .17, .12), 5)
    gr = lambda x, y: float(D['kopf'][int(round(y - D['kopf_lage'][1])), int(round(x - D['kopf_lage'][0]))])
    if os.path.exists(os.path.join(ZW, 'oben.npz')): ob = np.load(os.path.join(ZW, 'oben.npz')); gr = lambda x, y: float(ob['z'][int(round((y - float(ob['y0'])) / float(ob['d']))), int(round((x - float(ob['x0'])) / float(ob['d'])))])
    for x, y, r, art, f in ((47, 9, .5, 'bus', (.60, .59, .56)), (51, 5.5, .4, 'auto', (.055, .06, .065)), (55, 11.5, .6, 'auto', (.42, .42, .43)), (60, 5.5, .3, 'auto', (.28, .025, .02)), (72, 10, .35, 'bus', (.58, .56, .53)), (80, 14, .4, 'auto', (.07, .10, .17))): b.wagen(x, y, r, art, f, gr)
    o = netz('fort', b.v, b.f, bauStoff(), farbe=np.array(b.c), art=np.array(b.a, float)); sag('Fort:', len(b.f), 'Vierecke'); return o


def bauStoff():
    """Bruchsteinmauer: Zellen mit eigenem Ton, dunkle Fugen, stellenweise alter Putz."""
    m = bpy.data.materials.new('fort'); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0; n, l = t.nodes.new, t.links.new
    def attr(k): a = n('ShaderNodeAttribute'); a.attribute_name = k; return a.outputs
    def rechne(art, a, c, d=None):
        k = n('ShaderNodeMath'); k.operation = art
        for i, w in enumerate((a, c, d)):
            if isinstance(w, (int, float)): k.inputs[i].default_value = w
            elif w is not None: l(w, k.inputs[i])
        return k.outputs[0]
    def spanne(w, a, c, x, y): k = n('ShaderNodeMapRange'); [setattr(k.inputs[i], 'default_value', v) for i, v in (('From Min', a), ('From Max', c), ('To Min', x), ('To Max', y))]; l(w, k.inputs['Value']); return k.outputs['Result']
    ort = n('ShaderNodeTexCoord').outputs['Object']; art = attr('art')['Fac']; ist = rechne('SUBTRACT', 1.0, rechne('MULTIPLY', rechne('ABSOLUTE', rechne('SUBTRACT', art, 1.0), 0.0), 1.0)); s = n('ShaderNodeVectorMath'); s.operation = 'MULTIPLY'; s.inputs[1].default_value = (1.15, 1.15, 2.3); l(ort, s.inputs[0])
    e = n('ShaderNodeTexVoronoi'); e.feature = 'DISTANCE_TO_EDGE'; l(s.outputs[0], e.inputs['Vector']); z = n('ShaderNodeTexVoronoi'); l(s.outputs[0], z.inputs['Vector']); tz = n('ShaderNodeSeparateColor'); l(z.outputs['Color'], tz.inputs[0]); r = n('ShaderNodeTexNoise'); r.inputs['Scale'].default_value = 0.35; r.inputs['Detail'].default_value = 7; l(ort, r.inputs['Vector'])
    fuge = spanne(e.outputs['Distance'], 0.015, 0.09, 0.55, 1.0); putz = spanne(r.outputs['Fac'], 0.56, 0.66, 0.0, 0.5); mauer = rechne('MULTIPLY', fuge, spanne(tz.outputs[0], 0, 1, 0.74, 1.28)); mauer = rechne('ADD', rechne('MULTIPLY', mauer, rechne('SUBTRACT', 1.0, putz)), rechne('MULTIPLY', putz, 1.12)); fleck = spanne(r.outputs['Fac'], 0.3, 0.7, 0.78, 1.2)
    glattw = n('ShaderNodeMix'); glattw.inputs[2].default_value = 1.0; l(rechne('MINIMUM', art, 1.0), glattw.inputs['Factor']); l(fleck, glattw.inputs[3]); mw = n('ShaderNodeMix'); l(ist, mw.inputs['Factor']); mw.inputs[2].default_value = 1.0; l(mauer, mw.inputs[3]); f = n('ShaderNodeVectorMath'); f.operation = 'SCALE'; l(attr('farbe')['Color'], f.inputs[0]); l(rechne('MULTIPLY', glattw.outputs[0], mw.outputs[0]), f.inputs['Scale']); l(f.outputs[0], b.inputs['Base Color'])
    bu = n('ShaderNodeBump'); bu.inputs['Distance'].default_value = 0.10; l(rechne('MULTIPLY', ist, mauer), bu.inputs['Height']); l(bu.outputs[0], b.inputs['Normal']); return m


# ---- Backen ----
def teile(p, t):
    """Zerlegt das Netz in Stücke, die sich flach ins Bild legen lassen: nach Blickrichtung (oben oder eine von acht Himmelsrichtungen) und Zone. Gibt je Dreieck Stück und Bildpunkt-Koordinaten in m mal Schärfe."""
    n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); m = len(p); pn = np.stack([sum(np.bincount(t[:, k], n[:, a], m) for k in range(3)) for a in range(3)], 1); e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); g = pn.copy()
    for _ in range(10): g = g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9); g = 0.35 * g + 0.65 * np.stack([np.bincount(e[:, 0], g[e[:, 1], a], m) + np.bincount(e[:, 1], g[e[:, 0], a], m) for a in range(3)], 1) / np.maximum(np.bincount(e.ravel(), minlength=m), 1)[:, None]
    w = np.arange(8) * math.pi / 4; R = np.r_[[(0, 0, 1.0)], np.c_[np.cos(w), np.sin(w), 0 * w]]; f = g[t].mean(1); f /= np.linalg.norm(f, axis=1, keepdims=True); nn = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12); art = np.argmax(f @ R.T, 1); schlecht = np.einsum('ij,ij->i', nn, R[art]) < 0.12; art[schlecht] = np.argmax(nn[schlecht] @ R.T, 1)
    mi = p[t].mean(1); weg = np.hypot(mi[:, 0], mi[:, 1]); zone = np.digitize(weg, [75, 190, 330]); paar = {}; vater = np.arange(len(t)); s = art * 10 + zone
    def wurzel(i):
        while vater[i] != i: vater[i] = vater[vater[i]]; i = vater[i]
        return i
    for i, d in enumerate(t):
        for a, b in ((d[0], d[1]), (d[1], d[2]), (d[2], d[0])):
            k = (a, b) if a < b else (b, a); j = paar.setdefault(k, i)
            if j != i and s[j] == s[i]: x, y = wurzel(i), wurzel(j); vater[x] = y
    st = np.array([wurzel(i) for i in range(len(t))]); quer = np.where(art[:, None] == 0, [[1.0, 0, 0]], np.c_[-R[art, 1], R[art, 0], 0 * art]); hoch = np.where(art[:, None] == 0, [[0, 1.0, 0]], [[0, 0, 1.0]]); schaerfe = np.where(art == 0, np.array([1.55, 1.0, .46, .24])[zone], np.array([1.0, 1.0, .72, .42])[zone])
    schaerfe = np.where((mi[:, 1] < -5) & (mi[:, 0] > 60), schaerfe * 0.6, schaerfe); mittel = np.zeros(len(t)); u, inv = np.unique(st, return_inverse=True); mw = (np.bincount(inv, schaerfe) / np.bincount(inv))[inv]                  # die Südwand sieht man beim Surfen nur schräg
    P = p[t]; uv = np.stack([np.einsum('ijk,ik->ij', P, quer), np.einsum('ijk,ik->ij', P, hoch)], -1) * mw[:, None, None]; return inv, uv


def bildknoten(o, stoffe, b):
    for m in stoffe: k = m.node_tree.nodes.new('ShaderNodeTexImage'); k.image = b; m.node_tree.nodes.active = k


def backe(b, ziel, proben, quelle=None):
    s = bpy.context.scene; s.cycles.samples = proben; s.render.bake.use_selected_to_active = quelle is not None; s.render.bake.cage_extrusion = 1.6; s.render.bake.max_ray_distance = 4.0; s.render.bake.margin = 6; s.render.bake.margin_type = 'EXTEND'; allein(ziel)
    if quelle: quelle.select_set(True)
    bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'COLOR', 'EMIT'}); a = np.zeros(b.size[0] * b.size[1] * 4, np.float32); b.pixels.foreach_get(a); return a.reshape(b.size[1], b.size[0], 4)[..., :3]


def heraus(o, name, bild):
    """Punkte mit Bildkoordinaten, doppelte zusammengelegt."""
    m = o.data; m.calc_loop_triangles(); tl = np.zeros(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('loops', tl); vi = np.zeros(len(m.loops), np.int32); m.loops.foreach_get('vertex_index', vi); uv = np.zeros(len(m.loops) * 2, np.float32); m.uv_layers.active.data.foreach_get('uv', uv); p, _ = felder(o); a = np.c_[p[vi[tl]], uv.reshape(-1, 2)[tl]]; u, inv = np.unique(np.round(a, 5), axis=0, return_inverse=True)
    np.savez_compressed(os.path.join(ZW, name + '.npz'), p=u[:, :3].astype(np.float32), uv=u[:, 3:].astype(np.float32), t=inv.reshape(-1, 3).astype(np.int32)); np.save(os.path.join(ZW, name + '.npy'), bild.astype(np.float16)); sag(name, len(u), 'Punkte,', len(tl) // 3, 'Dreiecke')


def hoehen(a):
    """Höhe der fertigen Oberfläche rund um das Fort, alle halben Meter: Darauf stehen die Zuschauer."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    v, _ = felder(a); b = BVHTree.FromPolygons(v.tolist(), dreiecke(a).tolist()); mess = lambda X, Y: np.array([[(b.ray_cast(Vector((x, y, 200)), Vector((0, 0, -1)))[0] or (0, 0, -9))[2] for x in X] for y in Y], np.float32); x0, y0, x1, y1 = FELD
    np.savez_compressed(os.path.join(ZW, 'oben.npz'), x0=-30, y0=-30, d=0.5, z=mess(np.arange(-30, 260, 0.5), np.arange(-30, 130, 0.5)), fx0=x0 + 1, fy0=y0 + 1, fd=1.0, feld=mess(np.arange(x0 + 1, x1 - 0.5), np.arange(y0 + 1, y1 - 0.5))); sag('Höhen gemessen')


def schattenwerfer():
    """Zuschauer, Pflanzen, Steine und Geländer als einfache Körper: Sie werfen nur Schatten, gezeichnet werden sie im Spiel."""
    o = np.load(os.path.join(ZW, 'orte.npz')); rng = np.random.default_rng(6); st = bpy.data.materials.new('grau'); st.use_nodes = True; st.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.09, .09, .07, 1); st.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0; namen = ('seekiefer', 'kiefer', 'jung', 'mastix', 'ginster', 'schilf', 'gras', 'mittagsblume')
    def kugeln(liste):
        b = Bau()
        for x, y, z, r, h in liste: b.dreh([(r * math.cos(a), z + h * math.sin(a)) for a in np.linspace(-1.55, 1.55, 6)], (0, 0, 0), 8, (x, y))
        return b
    def halme(n, breit, hoch, dick):
        b = Bau()
        for _ in range(n): a, q, t = rng.uniform(0, 6.3), rng.normal(0, breit * .28, 2), rng.uniform(0, .8); e = np.array([math.cos(a) * t, math.sin(a) * t, 1]); w = np.array([-math.sin(a), math.cos(a), 0]) * dick; p = np.array([*q, 0]); b.vier([p - w, p + w, p + e * hoch * rng.uniform(.5, 1) + w * .4, p + e * hoch * rng.uniform(.5, 1) - w * .4], (0, 0, 0))
        return b
    baum = lambda z, r, h: kugeln([(0, 0, z * .5, .13, z * .6)] + [(*rng.normal(0, r * .5, 2), z + rng.uniform(-.6, .8) * h, r * rng.uniform(.35, .6), h * rng.uniform(.4, .7)) for _ in range(9)])
    form = dict(seekiefer=(baum(6.2, 3.0, 1.6), 8.65), kiefer=(baum(8.0, 3.0, 2.2), 10.7), jung=(kugeln([(0, 0, .9 + .55 * k, 1.75 - .22 * k, .6) for k in range(7)]), 5.2), mastix=(kugeln([(*rng.uniform(-1.2, 1.2, 2), 0.92, .70, rng.uniform(.5, .75)) for _ in range(9)]), 1.9), ginster=(halme(150, 1.6, 1.5, .045), 1.64), schilf=(halme(120, 3.0, 4.0, .035), 4.15), gras=(halme(60, 1.1, .6, .012), .77), mittagsblume=(kugeln([(0, 0, 0, 1.0, .2)]), .61)); mensch = kugeln([(-.09, 0, .42, .085, .45), (.09, 0, .42, .085, .45), (0, 0, 1.12, .23, .36), (0, 0, 1.63, .105, .13)]); netze = {k: netz('s_' + k, b.v, b.f, st) for k, (b, _) in form.items()}; netze['mensch'] = netz('s_mensch', mensch.v, mensch.f, st); stein = kugeln([(0, 0, .15, 1, .6)]); netze['stein'] = netz('s_stein', stein.v, stein.f, st)
    def setze(k, x, y, z, b, h): q = bpy.data.objects.new('s', netze[k].data); q.location = (x, y, z); q.scale = (b, b, h); q.rotation_euler = (0, 0, rng.uniform(0, 6.3)); bpy.context.collection.objects.link(q)
    x0, y0, x1, y1 = FELD; z = 0; T = {'gras': 1.55, 'mittagsblume': 2.38, 'mastix': 4.46, 'ginster': 2.26, 'schilf': 4.68, 'seekiefer': 6.77, 'kiefer': 7.48, 'jung': 4.67}
    for x, y, h, a, ho, br, _ in o['pflanzen']:
        k = namen[int(a)]
        if k == 'mittagsblume': continue                                # liegt als Matte flach auf, siehe felsstoff
        if x0 < x < x1 and y0 < y < y1: setze(k, x, y, h, br / T[k], ho / form[k][1]); z += 1
    for x, y, h, a, g, _ in o['leute']: setze('mensch', x, y, h, 1, g if a != 15 else 0.5)
    for x, y, h, r, _ in o['steine']: setze('stein', x, y, h, r * .85, r * .8)
    for x, y, h, _ in o['zaun']: setze('stein', x, y, h, .06, 1.7)
    for q in netze.values(): q.hide_render = True; q.location = (0, 0, -500)
    sag(z, 'Pflanzen,', len(o['leute']), 'Zuschauer,', len(o['steine']), 'Steine werfen Schatten')


def backen(a, b):
    schattenwerfer()
    g = a.copy(); g.data = a.data.copy(); g.name = 'fels_grob'; bpy.context.collection.objects.link(g); p, _ = felder(g); t = dreiecke(g); x0, y0, x1, y1 = FELD; mi = p[t].mean(1); gut = (mi[:, 2] > -2.4) & (mi[:, 0] > x0 + 0.8) & (mi[:, 0] < x1 - 0.8) & (mi[:, 1] > y0 + 0.8) & (mi[:, 1] < y1 - 0.8); k = D['kopf']; lx, ly, _ = D['kopf_lage']; roh = k[np.clip((mi[:, 1] - ly).round().astype(int), 0, k.shape[0] - 1), np.clip((mi[:, 0] - lx).round().astype(int), 0, k.shape[1] - 1)]; gut &= ~((mi[:, 1] > 224) & (mi[:, 2] < 3.2) & (np.abs(mi[:, 2] - roh) < 0.7) & (strandseite(mi[:, 0], mi[:, 1]) > 0.5)); t = t[gut]      # den nassen Sand zeichnet das feine Strandnetz
    be, t = np.unique(t, return_inverse=True); p = p[be]; bpy.data.objects.remove(g); g = netz('fels_klein', p, t.reshape(-1, 3)); allein(g); d = g.modifiers.new('d', 'DECIMATE'); d.ratio = DREIECKE / len(t.reshape(-1, 3)); bpy.ops.object.modifier_apply(modifier='d'); sag('verkleinert:', len(g.data.polygons), 'Flächen')
    p, _ = felder(g); t = dreiecke(g); st, uv = teile(p, t); m = g.data; bpy.data.objects.remove(g); g = netz('fels_klein', p, t); m = g.data; m.uv_layers.new(name='uv'); m.uv_layers.active.data.foreach_set('uv', (uv / 1000).astype(np.float32).ravel()); sag('Stücke:', st.max() + 1)
    allein(g); bpy.ops.object.mode_set(mode='EDIT')
    # Stücke gelten beim Packen nur als getrennt, wenn ihre Kanten im Bild auseinanderliegen: jedes ein Stück versetzen
    bpy.ops.object.mode_set(mode='OBJECT'); uv = uv / 1000 + np.stack([(st % 40) * 1.5, (st // 40) * 1.5], 1)[:, None]; m.uv_layers.active.data.foreach_set('uv', uv.astype(np.float32).ravel()); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.0022, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT'); sag('gepackt')
    u = np.zeros(len(m.loops) * 2, np.float32); m.uv_layers.active.data.foreach_get('uv', u); u = u.reshape(-1, 3, 2); fl = 0.5 * np.abs(np.cross(u[:, 1] - u[:, 0], u[:, 2] - u[:, 0])).sum(); mass = np.median(np.linalg.norm(p[t[:, 1]] - p[t[:, 0]], axis=1)[:]) ; sag(f'Bild zu {100 * fl:.0f} % genutzt, Bereich {u.min():.3f} bis {u.max():.3f}')
    x = bpy.data.materials.new('ziel'); x.use_nodes = True; m.materials.append(x); bi = bpy.data.images.new('fels', GROSS, GROSS, float_buffer=True, alpha=False); bildknoten(g, [x], bi); r = backe(bi, g, 16 if PROBE else 128, a); sag('Fels gebacken'); heraus(g, 'fels', r); g.hide_render = True
    allein(b); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002, area_weight=0.0); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.0018, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    bi = bpy.data.images.new('fort', GROSS_FORT, GROSS_FORT, float_buffer=True, alpha=False); bildknoten(b, b.data.materials, bi); r = backe(bi, b, 32 if PROBE else 256); sag('Fort gebacken'); heraus(b, 'fort', r)


# ---- Prüfbilder ----
BLICKE = dict(sued=((-60, -420, 6), (70, 0, 24), 38), wasser=((-430, 300, 4), (30, 40, 26), 40), ritt=((-560, 200, 12), (60, 40, 26), 42), nah=((-95, 75, 40), (12, 2, 42), 48), oben=((-150, -120, 110), (60, 40, 15), 55), sporn=((40, 330, 9), (150, 170, 22), 60), ost=((85, -28, 58), (8, 2, 46), 50))
def ansicht(nur=None, proben=48):
    from mathutils import Vector
    s = bpy.context.scene; s.cycles.samples = proben; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = 1100, 620; s.render.image_settings.file_format = 'JPEG'; m = bpy.data.materials.new('meer'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.03, .075, .085, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.35
    if not bpy.data.objects.get('meer'): netz('meer', [(-9000, -9000, 0), (9000, -9000, 0), (9000, 9000, 0), (-9000, 9000, 0)], [(0, 1, 2, 3)], m)
    k = bpy.data.objects.new('k', bpy.data.cameras.new('k')); bpy.context.collection.objects.link(k); s.camera = k; k.data.clip_end = 20000
    for n, (a, b, w) in BLICKE.items():
        if nur and n not in nur: continue
        k.location = a; k.rotation_euler = (Vector(b) - Vector(a)).to_track_quat('-Z', 'Y').to_euler(); k.data.angle = math.radians(w); s.render.filepath = os.path.join(BILDER, f'blender_{n}.jpg'); bpy.ops.render.render(write_still=True); sag('Bild', n)


if __name__ == '__main__':
    s = leer(); a = fels()
    if ARG[0] == 'hoehen': hoehen(a); sys.exit()
    b = fort()
    if ARG[0] == 'ansicht': schattenwerfer(); ansicht(ARG[2:] or None)
    elif ARG[0] in ('backen', 'probe'): backen(a, b)
    else: sys.exit('unbekannt: ' + ARG[0])
