# Baut den Surfer: Körper aus MPFB, Lycra und Boardshorts aus dessen Hilfsflächen, Skelett, dann public/surfer.glb.
#   /Applications/Blender.app/Contents/MacOS/Blender --background --python figur/bauen.py
# Braucht Blender 5.2, die Erweiterung MPFB 2.0.18 und daten/figur/ (aus makehuman_system_assets_cc0.zip und hands01_cc0.zip, beide CC0).
# Nie die glb von Hand ändern, sondern hier ändern und neu bauen. Farben und Stoffmuster macht src/figur.js.
import bpy, bmesh, importlib, os, sys, math, time
import numpy as np
from mathutils import Vector
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); DATEN = os.path.join(WURZEL, 'daten', 'figur'); ZIEL = os.path.join(WURZEL, 'public', 'surfer.glb')
b = 'bl_ext.user_default.mpfb.services.'
HS = importlib.import_module(b + 'humanservice').HumanService; TS = importlib.import_module(b + 'targetservice').TargetService
GROESSE = 1.78                                                                    # m, passt zu RIDER = 75 kg in src/boards.js
FORM = dict(gender=1.0, age=0.5, muscle=0.78, weight=0.53, proportions=0.8, cupsize=0.5, firmness=0.5, race=dict(asian=0.0, caucasian=1.0, african=0.0))

for o in list(bpy.data.objects): bpy.data.objects.remove(o)

def mensch(hoehe): return HS.create_human(macro_detail_dict={**FORM, 'height': hoehe})
def koerperhoehe(h):
    dg = bpy.context.evaluated_depsgraph_get(); m = h.evaluated_get(dg).to_mesh(); z = [v.co.z for v in m.vertices]; return max(z) - min(z)      # Hilfsflächen sind ausgeblendet
lo, hi = 0.3, 0.8
for _ in range(7):
    m = (lo + hi) / 2; h = mensch(m); g = koerperhoehe(h); bpy.data.objects.remove(h); lo, hi = (m, hi) if g < GROESSE else (lo, m)
h = mensch((lo + hi) / 2)
for n, w in (('mindfront_hand_thenar_eminence', 0.6), ('mindfront_hand_hypothenar', 0.6), ('mindfront_hand_fingers_correction', 0.7), ('jujube_knobby_knuckles', 0.35)): TS.load_target(h, os.path.join(DATEN, 'haende', n + '.target'), weight=w)
TS.bake_targets(h); rig = HS.add_builtin_rig(h, 'game_engine'); rig.name = 'skelett'
for m in [m for m in h.modifiers if m.type == 'MASK']: h.modifiers.remove(m)

gi = {g.name: g.index for g in h.vertex_groups}; knochen = [x.name for x in rig.data.bones]; J = {x.name: (x.head_local.copy(), x.tail_local.copy()) for x in rig.data.bones}
def gruppe(n): return {v.index for v in h.data.vertices if any(g.group == gi[n] and g.weight > 0 for g in v.groups)}
KOERPER, ENG = gruppe('body'), gruppe('helper-tights')
ARM = [J['upperarm_l'][0], J['lowerarm_l'][0]]; BEIN = [J['thigh_l'][0], J['calf_l'][0]]
def lot(p, q):      # wie weit liegt q entlang der Strecke p[0] -> p[1], 0 bis 1
    d = p[1] - p[0]; return (q - p[0]).dot(d) / d.length_squared
def am(q): return Vector((abs(q.x), q.y, q.z))                                     # linke und rechte Seite gleich behandeln
AERMEL, BEINLANG = 0.80, 0.84                                                      # Säume: Anteil von Oberarm und Oberschenkel
Z_HALS = J['neck_01'][0].z + 0.004; Z_LYCRA = J['thigh_l'][0].z + 0.055; Z_BUND = J['thigh_l'][0].z + 0.115
def istarm(q): q = am(q); return q.x > ARM[0].x + 0.012 and lot(ARM, q) > 0.02

def teil(name, behalten):
    o = h.copy(); o.data = h.data.copy(); o.name = name; bpy.context.collection.objects.link(o)
    if o.data.shape_keys: o.shape_key_clear()
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in behalten], context='VERTS'); return o, bm
def schnitt(bm, wo, normal, nur=None):      # alles auf der Seite der Normalen fällt weg, die Kante wird sauber gerade
    f = [x for x in bm.faces if nur is None or nur(x.calc_center_median())]; geom = list({v for x in f for v in x.verts}) + list({e for x in f for e in x.edges}) + f
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=wo, plane_no=normal, dist=1e-5); weg = [x for x in bm.faces if (nur is None or nur(x.calc_center_median())) and (x.calc_center_median() - wo).dot(normal) > 0]; bmesh.ops.delete(bm, geom=weg, context='FACES')
    rand = {v for v in bm.verts if v.is_boundary and abs((v.co - wo).dot(normal)) < 1e-3}; nah = rand | {e.other_vert(v) for v in rand for e in v.link_edges}      # liegt der Schnitt knapp neben einer Punktreihe, entstehen Splitter: zusammenziehen
    ziel = {}
    for v in nah - rand:
        r = min((e.other_vert(v) for e in v.link_edges if e.other_vert(v) in rand), key=lambda q: (q.co - v.co).length)
        if (r.co - v.co).length < 0.016: ziel[v] = r
    bmesh.ops.weld_verts(bm, targetmap=ziel)
def spiegel(v, s): return Vector((v.x * s, v.y, v.z))
def fertig(o, bm, glatt=0):
    lose = [v for v in bm.verts if not v.link_faces]; bmesh.ops.delete(bm, geom=lose, context='VERTS'); bm.normal_update(); bm.to_mesh(o.data); bm.free()
    for p in o.data.polygons: p.use_smooth = True
    return o
def saum(bm, tief=0.014, dick=0.0025):      # Stoffkante nach innen umschlagen, sonst sieht man, dass er keine Dicke hat
    bm.normal_update(); rand = [e for e in bm.edges if len(e.link_faces) == 1]; innen = {}
    for e in rand:
        f = e.link_faces[0]; m = f.calc_center_median() - (e.verts[0].co + e.verts[1].co) / 2
        for v in e.verts: innen.setdefault(v, []).append(m.normalized())
    n0 = {v: v.normal.copy() for v in innen}
    for d, t in ((dick, 0.0), (dick, tief)):
        r = bmesh.ops.extrude_edge_only(bm, edges=rand); neu = [x for x in r['geom'] if isinstance(x, bmesh.types.BMVert)]; rand = [x for x in r['geom'] if isinstance(x, bmesh.types.BMEdge) and x.is_boundary]; paare = {}
        for v in neu:
            alt = min(innen, key=lambda a: (a.co - v.co).length_squared); paare[v] = alt
        neuinnen, neun = {}, {}
        for v, alt in paare.items():
            ein = sum(innen[alt], Vector()).normalized(); v.co += (-n0[alt] * d if t == 0 else ein * t); neuinnen[v] = innen[alt]; neun[v] = n0[alt]
        innen, n0 = neuinnen, neun
def feiner(bm, wo=lambda q: True):
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if wo((e.verts[0].co + e.verts[1].co) / 2)], cuts=1, use_grid_fill=True, smooth=0.6)

# --- Stoff fallen lassen: Blender rechnet die Falten auf dem Körper, die Feinheiten landen in einem Normalenbild ---
import tempfile, hashlib
TMP = tempfile.mkdtemp(); SC = bpy.context.scene; SC.render.engine = 'CYCLES'; SC.cycles.device = 'CPU'; SC.cycles.samples = 1
def nur(*o):
    bpy.ops.object.select_all(action='DESELECT')
    for x in o: x.select_set(True)
    bpy.context.view_layer.objects.active = o[-1]
def bearbeiten(o, *schritte):
    nur(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    for f in schritte: f()
    bpy.ops.object.mode_set(mode='OBJECT')
puppe, bm = teil('puppe', KOERPER); fertig(puppe, bm); puppe.modifiers.clear(); c = puppe.modifiers.new('c', 'COLLISION'); puppe.collision.thickness_outer = 0.0025; puppe.collision.cloth_friction = 12
def fallen(o, fest, bilder, steif, biege, schrumpf=0.0, schwere=1.0):
    import time; t0 = time.time()
    n = len(o.data.vertices); fein = o.copy(); fein.data = o.data.copy(); fein.name = o.name + '_fein'; bpy.context.collection.objects.link(fein); fein.modifiers.clear()
    bm = bmesh.new(); bm.from_mesh(fein.data); bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=1, use_grid_fill=True, smooth=0.5); bm.to_mesh(fein.data); bm.free()
    g = fein.vertex_groups.new(name='fest'); [g.add([v.index], fest(v.co), 'REPLACE') for v in fein.data.vertices if fest(v.co) > 0]
    m = fein.modifiers.new('stoff', 'CLOTH'); k = m.settings; k.quality = 6; k.mass = 0.25; k.tension_stiffness = k.compression_stiffness = steif; k.shear_stiffness = steif * 0.4; k.bending_stiffness = biege; k.vertex_group_mass = 'fest'; k.shrink_min = schrumpf; k.use_internal_springs = False; k.effector_weights.gravity = schwere
    m.collision_settings.distance_min = 0.0025; m.collision_settings.collision_quality = 3; m.point_cache.frame_start = 1; m.point_cache.frame_end = bilder; SC.frame_start, SC.frame_end = 1, bilder
    ein0 = np.empty(len(fein.data.vertices) * 3, np.float32); fein.data.vertices.foreach_get('co', ein0); hindernis = [np.array([v.co for v in x.data.vertices], np.float32) for x in bpy.data.objects if any(m.type == 'COLLISION' for m in x.modifiers)]
    lager = os.path.join(DATEN, 'zwischen'); os.makedirs(lager, exist_ok=True); datei = os.path.join(lager, o.name + '_' + hashlib.sha1(b''.join([ein0.tobytes(), *(x.tobytes() for x in hindernis), repr((bilder, steif, biege, schrumpf, schwere, 3)).encode()])).hexdigest()[:16] + '.npy')
    if os.path.exists(datei): neu = fein.data; fein.modifiers.clear(); neu.vertices.foreach_set('co', np.load(datei)); neu.update()      # nichts geändert: Falten vom letzten Mal
    else:
        for f in range(1, bilder + 1): SC.frame_set(f)
        neu = bpy.data.meshes.new_from_object(fein.evaluated_get(bpy.context.evaluated_depsgraph_get())); fein.modifiers.clear(); fein.data = neu; SC.frame_set(1); a = np.empty(len(neu.vertices) * 3, np.float32); neu.vertices.foreach_get('co', a); np.save(datei, a)
    for i in range(n): o.data.vertices[i].co = neu.vertices[i].co                      # Unterteilen hängt neue Punkte hinten an, die ersten n sind die alten
    for q in list(neu.polygons) + list(o.data.polygons): q.use_smooth = True
    print('=== Stoff %s: %d Punkte, %d Bilder, %.1f s' % (o.name, len(neu.vertices), bilder, time.time() - t0)); return fein
def bild(name, gr, farbe=False): i = bpy.data.images.new(name, gr, gr, float_buffer=False); i.colorspace_settings.name = 'sRGB' if farbe else 'Non-Color'; return i
def backziel(o, i, uv=None):
    m = bpy.data.materials.new('back'); m.use_nodes = True; t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = i; m.node_tree.nodes.active = t; o.data.materials.clear(); o.data.materials.append(m)
    for q in o.data.polygons: q.material_index = 0
    return m
def falten(o, fein, gr):
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='uv'); bearbeiten(o, lambda: bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.006)); i = bild(o.name + '_falten', gr); backziel(o, i)
    nur(fein, o); bpy.ops.object.bake(type='NORMAL', use_selected_to_active=True, cage_extrusion=0.012, max_ray_distance=0.03, margin=6, normal_space='TANGENT'); bpy.data.objects.remove(fein); return i
def nachsaum(o, *a):
    bm = bmesh.new(); bm.from_mesh(o.data); uv = bm.loops.layers.uv.active; alt = {}
    for f in bm.faces:
        for l in f.loops: alt[l.vert.co.copy().freeze()] = l[uv].uv.copy()
    vorher = set(bm.faces); saum(bm, *a); from mathutils.kdtree import KDTree as KD; kd = KD(len(alt)); ks = list(alt); [kd.insert(c, i) for i, c in enumerate(ks)]; kd.balance()
    for f in bm.faces:
        if f not in vorher:
            for l in f.loops: l[uv].uv = alt[ks[kd.find(l.vert.co)[1]]]
    fertig(o, bm)

# --- Boardshorts: Bund bis kurz über dem Knie, zum Saum hin weiter ---
hose, bm = teil('hose', ENG)
schnitt(bm, Vector((0, 0, Z_BUND)), Vector((0, 0, 1)))
if True:
    weg = [f for f in bm.faces if istarm(f.calc_center_median()) and abs(f.calc_center_median().x) > 0.27]; bmesh.ops.delete(bm, geom=weg, context='FACES')
d = (BEIN[1] - BEIN[0]).normalized(); wo = BEIN[0].lerp(BEIN[1], BEINLANG)
for s in (1, -1): schnitt(bm, spiegel(wo, s), spiegel(d, s), lambda c, s=s: c.x * s > 0 and c.z < BEIN[0].z)
feiner(bm); bm.normal_update()
for v in bm.verts:
    q = am(v.co); t = max(0.0, min(1.0, lot(BEIN, q) / BEINLANG)); achse = BEIN[0].lerp(BEIN[1], lot(BEIN, q)); r = q - achse; w = math.atan2(r.y, r.x)
    innenseite = max(0.0, 1 - q.x / 0.03) * (1 - t)                                 # im Schritt darf nichts auseinanderlaufen
    falte = (math.sin(w * 5 + 1.3 + 2.2 * t) * 0.5 + math.sin(w * 9 + 4.0 * t) * 0.3) * 0.0135 * t ** 1.2 + math.sin(w * 2 + v.co.z * 46) * 0.0036 * (1 - abs(2 * t - 0.6))
    v.co += v.normal * ((0.0065 + 0.046 * t ** 0.9 + falte) * (1 - innenseite))
for _ in range(2): bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
fertig(hose, bm)
fein = fallen(hose, lambda q: 1.0 if q.z > Z_BUND - 0.035 else 0.0, 34, 12.0, 0.35, -0.02, 1.0); HO_N = falten(hose, fein, 1024); nachsaum(hose, 0.022, 0.003)

# --- Lycra: Rumpf und halbe Ärmel ---
lycra, bm = teil('lycra', ENG)
schnitt(bm, Vector((0, 0, Z_HALS)), Vector((0, 0, 1))); schnitt(bm, Vector((0, 0, Z_LYCRA)), Vector((0, 0, -1)), lambda c: not istarm(c))
for s in (1, -1):
    d = (ARM[1] - ARM[0]).normalized(); wo = ARM[0].lerp(ARM[1], AERMEL); schnitt(bm, spiegel(wo, s), spiegel(d, s), lambda c, s=s: c.x * s > 0 and istarm(c))
inseln = []; offen = set(bm.faces)
while offen:
    st = [offen.pop()]; ins = [st[0]]
    while st:
        for e in st.pop().edges:
            for f in e.link_faces:
                if f in offen: offen.discard(f); st.append(f); ins.append(f)
    inseln.append(ins)
inseln.sort(key=len, reverse=True)
for i in inseln[1:]: bmesh.ops.delete(bm, geom=i, context='FACES')
feiner(bm, lambda q: istarm(q) or q.z > J['spine_03'][0].z + 0.05 or q.z < Z_LYCRA + 0.10); bm.normal_update()      # fein, wo man es sieht: Ärmel, Schultern, Saum
for v in bm.verts:      # sitzt eng, unten etwas lockerer über dem Bund
    u = 0 if istarm(v.co) else max(0.0, 1 - (v.co.z - Z_LYCRA) / 0.10); v.co += v.normal * 0.0022
fertig(lycra, bm)
fein = fallen(lycra, lambda q: 1.0 if q.z > Z_HALS - 0.03 or q.z < Z_BUND - 0.004 else 0.0, 26, 9.0, 0.02, -0.035, 1.6); LY_N = falten(lycra, fein, 1024)
for v in lycra.data.vertices:                                                        # steckt im Bund: dort nach innen ziehen, sonst sticht es durch die Shorts
    k = max(0.0, min(1.0, (Z_BUND + 0.004 - v.co.z) / 0.012)); v.co -= v.normal * 0.007 * k
nachsaum(lycra); bpy.data.objects.remove(puppe)

# --- Haut: nur was herausschaut, dazu ein Stück unter den Stoff hinein ---
def bedeckt(q):
    a = am(q)
    if istarm(q): return lot(ARM, a) < AERMEL - 0.16
    if q.z > Z_HALS - 0.03: return False
    return lot(BEIN, a) < BEINLANG - 0.34
Z_KOPF = Z_HALS - 0.03
haut, bm = teil('haut', KOERPER); bmesh.ops.delete(bm, geom=[f for f in bm.faces if bedeckt(f.calc_center_median()) or (f.calc_center_median().z > Z_KOPF and not istarm(f.calc_center_median()))], context='FACES')
# Hals unter dem Kragen schließen: aus der Ich-Perspektive fehlt der Kopf, sonst schaut man in den hohlen Rumpf
hals = [f for f in h.data.polygons if Z_HALS - 0.075 < f.center.z < Z_HALS - 0.006 and not istarm(f.center) and abs(f.center.x) < 0.095 and all(i in KOERPER for i in f.vertices)]; fertig(haut, bm)
stumpf, bm = teil('stumpf', {i for f in hals for i in f.vertices}); mitte = {tuple(sorted(f.vertices)) for f in hals}; bm.faces.ensure_lookup_table()
rand = [e for e in bm.edges if e.is_boundary]; oben = max(v.co.z for e in rand for v in e.verts); rand = [e for e in rand if min(v.co.z for v in e.verts) > oben - 0.035]; nf = bmesh.ops.triangle_fill(bm, edges=rand, use_beauty=True); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); fertig(stumpf, bm); nur_join = (stumpf, haut)
bpy.ops.object.select_all(action='DESELECT'); stumpf.select_set(True); haut.select_set(True); bpy.context.view_layer.objects.active = haut; bpy.ops.object.join()
kopf, bm = teil('kopf', KOERPER); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z <= Z_KOPF or istarm(f.calc_center_median())], context='FACES'); fertig(kopf, bm)

# --- Hautbild: Bauch und Rücken sieht man nie, ihren Platz bekommen Hände, Arme, Beine und Füße. Dazu Hautfalten und Härchen ---
def lade(ordner, wort, gr, jpg=False):
    f = next(os.path.join(ordner, x) for x in sorted(os.listdir(ordner)) if x.endswith('.png') and wort in x); i = bpy.data.images.load(f)
    if i.size[0] > gr: i.scale(gr, gr)
    return alsjpg(i, wort) if jpg else i
def alsjpg(i, name, q=88):                                                         # ohne Durchsicht reicht ein JPEG, ein Viertel so groß
    z = os.path.join(TMP, name + '.jpg'); cs = i.colorspace_settings.name; i.filepath_raw = z; i.file_format = 'JPEG'; i.save(quality=q); n = bpy.data.images.load(z); n.colorspace_settings.name = cs; return n
def aus(i): a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(i.size[1], i.size[0], 4)
def ein(a, name, farbe): i = bild(name, a.shape[0], farbe); i.pixels.foreach_set(np.ascontiguousarray(a, np.float32).ravel()); i.update(); return i
def weich(a, r):
    k = np.exp(-0.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2); k /= k.sum(); f = lambda x: np.convolve(np.pad(x, 3 * r, 'edge'), k, 'valid'); return np.apply_along_axis(f, 0, np.apply_along_axis(f, 1, a))
def normalenbild(h, k):
    gy, gx = np.gradient(h); n = np.dstack([-gx * k, -gy * k, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True); return np.dstack([n * 0.5 + 0.5, np.ones_like(h)])
foto = lade(os.path.join(DATEN, 'haut'), 'diffuse', 2048)
def starkster(o):
    na = {g.index: g.name for g in o.vertex_groups if g.name in knochen}; aus = []
    for v in o.data.vertices: g = max((x for x in v.groups if x.group in na), key=lambda x: x.weight, default=None); aus.append(na[g.group] if g else '')
    return aus
def hautbild(o, gr):
    d = o.data; d.uv_layers[0].name = 'alt'; neu = d.uv_layers.new(name='uv'); d.uv_layers.active = neu; neu.active_render = True; kn = starkster(o)
    bearbeiten(o, lambda: bpy.ops.uv.select_all(action='SELECT'), lambda: bpy.ops.uv.average_islands_scale())
    neu = d.uv_layers['uv']; hand = lambda n: n.startswith(('hand', 'index', 'middle', 'ring', 'pinky', 'thumb'))
    for q in d.polygons:
        f = 1.75 if hand(kn[q.vertices[0]]) and sum(hand(kn[v]) for v in q.vertices) * 2 >= len(q.vertices) else 1.0
        if f > 1:
            for l in q.loop_indices: neu.data[l].uv = (neu.data[l].uv[0] * f, neu.data[l].uv[1] * f)
    bearbeiten(o, lambda: bpy.ops.uv.select_all(action='SELECT'), lambda: bpy.ops.uv.pack_islands(rotate=True, margin=0.006))
    neu = d.uv_layers['uv']; A = np.array([l.uv for l in neu.data]); lo, sp = A.min(0), (A.max(0) - A.min(0)).max(); A = .004 + (A - lo) / sp * .992      # sicher im Bild
    for l, q in zip(neu.data, A): l.uv = q
    neu = d.uv_layers['uv']; ziel = bild('haut_farbe', gr, True); m = backziel(o, ziel); nt = m.node_tree; uvk = nt.nodes.new('ShaderNodeUVMap'); uvk.uv_map = 'alt'; t = nt.nodes.new('ShaderNodeTexImage'); t.image = foto; e = nt.nodes.new('ShaderNodeEmission'); au = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    nt.links.new(uvk.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], au.inputs[0]); nur(o); bpy.ops.object.bake(type='EMIT', margin=10)
    neu = d.uv_layers['uv']; a = aus(ziel); innen = (a[..., :3].sum(2) > .01).astype(np.float32)
    # Am Rand jeder Insel ist im Foto schon Hintergrund, das gibt helle Nähte: ein paar Punkte abtragen und von innen auffüllen
    kern = (weich(innen, 6) > .985).astype(np.float32)
    for rad in (3, 7): w = weich(kern, rad); neuf = np.dstack([weich(a[..., c] * kern, rad) for c in range(3)]) / np.maximum(w, 1e-4)[..., None]; loch = (kern < .5) & (w > .02); a[loch, :3] = neuf[loch]; kern = np.maximum(kern, loch.astype(np.float32))
    lum = a[..., :3] @ np.array([.3, .59, .11], np.float32); da = (lum > .004).astype(np.float32); fein = np.clip(lum - weich(lum * da, 5) / np.maximum(weich(da, 5), 1e-3), -.06, .06) * np.clip(weich(da, 4) * 3 - 2, 0, 1)      # Hautfalten sind im Foto dunkler als ihre Umgebung: daraus wird Tiefe
    # Härchen: kurze, dünne Striche entlang von Unterarm und Schienbein
    rng = np.random.default_rng(4); d.calc_loop_triangles(); P = np.array([v.co for v in d.vertices]); N = np.array([v.normal for v in d.vertices]); U = np.array([l.uv for l in neu.data]); T = np.array([t.vertices for t in d.loop_triangles]); L = np.array([t.loops for t in d.loop_triangles]); K = np.array(kn)
    haar = np.zeros((gr, gr), np.float32)
    for s in ('l', 'r'):
        for name, dichte, lang in (('lowerarm_', 5.5e4, .011), ('calf_', 7.0e4, .013), ('hand_', 0.8e4, .006)):
            w = K[T[:, 0]] == name + s; t, l = T[w], L[w]
            if not len(t): continue
            e1, e2 = P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]; fl = np.linalg.norm(np.cross(e1, e2), axis=1) / 2; achse = np.array(J[name + s][1] - J[name + s][0]); achse /= np.linalg.norm(achse); nm = N[t].mean(1)
            innen = np.clip(1.15 - 1.1 * np.maximum(0, nm @ np.array([0, -.55, -.55 if name != 'calf_' else .5])), .12, 1) if name != 'calf_' else np.clip(.75 - .6 * nm[:, 1], .25, 1)      # Innenseite des Arms und Wade fast kahl
            lage = ((P[t].mean(1) - np.array(J[name + s][0])) @ achse) / np.linalg.norm(np.array(J[name + s][1] - J[name + s][0])); weg = np.clip((lage - .02) / .22, 0, 1) * (1 if name != 'calf_' else np.clip((1.0 - lage) / .12, 0, 1)); p = fl * innen * weg ** 1.3 + 1e-12; n = rng.poisson(dichte * p.sum()); c = rng.choice(len(t), n, p=p / p.sum()); r1, r2 = np.sqrt(rng.random(n)), rng.random(n); b = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], 1); uv = (U[l[c]] * b[..., None]).sum(1)
            quer = np.cross(nm[c], achse); ri = achse + quer * rng.normal(.25 if name != 'calf_' else 0, .42, n)[:, None]; E1, E2 = e1[c], e2[c]; g11, g12, g22 = (E1 * E1).sum(1), (E1 * E2).sum(1), (E2 * E2).sum(1); d1, d2 = (ri * E1).sum(1), (ri * E2).sum(1); de = g11 * g22 - g12 ** 2 + 1e-18
            x, y = (d1 * g22 - d2 * g12) / de, (d2 * g11 - d1 * g12) / de; du = x[:, None] * (U[l[c, 1]] - U[l[c, 0]]) + y[:, None] * (U[l[c, 2]] - U[l[c, 0]]); la = lang * rng.uniform(.5, 1.4, n); bieg = rng.normal(0, .35, n)
            for k in np.linspace(0, 1, 34):
                q = (uv + du * (la * k)[:, None] + np.stack([-du[:, 1], du[:, 0]], 1) * (la * bieg * k * k)[:, None]) * gr - .5; i0 = np.floor(q).astype(int); fr = q - i0; st = (1 - k) ** .7 * .34
                for ox in (0, 1):
                    for oy in (0, 1): np.maximum.at(haar, (np.clip(i0[:, 1] + oy, 0, gr - 1), np.clip(i0[:, 0] + ox, 0, gr - 1)), (fr[:, 0] if ox else 1 - fr[:, 0]) * (fr[:, 1] if oy else 1 - fr[:, 1]) * st)
    hf = np.array([.16, .095, .055]); a[..., :3] = a[..., :3] * (1 - haar[..., None]) + hf * haar[..., None]; a[..., 3] = 1
    d.uv_layers.remove(d.uv_layers['alt']); return alsjpg(ein(a, 'haut_f', True), 'haut_f', 90), alsjpg(ein(normalenbild(fein * 16 + haar * .5, 1.0), 'haut_n', False), 'haut_n', 90)
HAUT_F, HAUT_N = hautbild(haut, 2048)

# --- Haare und Augen, nur für die Außenansicht. Sie hängen starr am Kopf ---
from importlib import import_module
def zubehoer(name, datei, art):
    o = HS.add_mhclo_asset(datei, h, asset_type=art, subdiv_levels=0, material_type='MAKESKIN'); o.name = name
    for m in list(o.modifiers):
        if m.type != 'ARMATURE': o.modifiers.remove(m)
    o.vertex_groups.clear(); o.vertex_groups.new(name='head').add(range(len(o.data.vertices)), 1.0, 'REPLACE')
    if not any(m.type == 'ARMATURE' for m in o.modifiers): o.modifiers.new('Armature', 'ARMATURE').object = rig
    return o
haare = zubehoer('haare', os.path.join(DATEN, 'short04', 'short04.mhclo'), 'Hair'); augen = zubehoer('augen', os.path.join(DATEN, 'augen', 'low-poly', 'low-poly.mhclo'), 'Eyes'); brauen = zubehoer('brauen', os.path.join(DATEN, 'eyebrow001', 'eyebrow001.mhclo'), 'Eyebrows')

# --- Material: nur das Nötigste, den Rest macht das Spiel ---
def stoff(name, bild=None, alpha=False, farbe=(0.5, 0.5, 0.5, 1), falten=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); bs.inputs['Base Color'].default_value = farbe; bs.inputs['Roughness'].default_value = 0.5
    if bild:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bild; m.node_tree.links.new(t.outputs['Color'], bs.inputs['Base Color'])
        if alpha: m.node_tree.links.new(t.outputs['Alpha'], bs.inputs['Alpha'])
    if falten:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = falten; n = m.node_tree.nodes.new('ShaderNodeNormalMap'); m.node_tree.links.new(t.outputs['Color'], n.inputs['Color']); m.node_tree.links.new(n.outputs['Normal'], bs.inputs['Normal'])
    return m
foto.scale(1024, 1024)
for o, m in ((haut, stoff('haut', HAUT_F, falten=HAUT_N)), (kopf, stoff('kopf', alsjpg(foto, 'kopf_f'))), (lycra, stoff('lycra', falten=alsjpg(LY_N, 'ly', 92))), (hose, stoff('hose', falten=alsjpg(HO_N, 'ho', 92))), (brauen, stoff('brauen', lade(os.path.join(DATEN, 'eyebrow001'), 'eyebrow', 256), True)), (haare, stoff('haare', lade(os.path.join(DATEN, 'short04'), 'diffuse', 1024), True)), (augen, stoff('augen', lade(os.path.join(DATEN, 'augen', 'materials'), 'brown', 256, True)))):
    o.data.materials.clear(); o.data.materials.append(m)
    for p in o.data.polygons: p.material_index = 0
TEILE = [haut, kopf, lycra, hose, haare, augen, brauen]
for o in TEILE:                                                                      # nur Knochengewichte, höchstens vier je Punkt
    o.parent = rig
    for g in [g for g in o.vertex_groups if g.name not in knochen]: o.vertex_groups.remove(g)
    for k in [k for k in o.data.keys()]:
        try: del o.data[k]
        except Exception: pass
# --- Wo wenig Himmel hinkommt (Achsel, zwischen den Fingern, unter dem Saum), je Punkt als Farbe ---
SC.cycles.samples = 96; SC.render.bake.target = 'VERTEX_COLORS'; SC.world = SC.world or bpy.data.worlds.new('w'); SC.world.light_settings.distance = 0.22; h.hide_render = True
SCHATTEN = [haut, kopf, lycra, hose]
for o in TEILE: o.hide_render = o not in SCHATTEN
for o in SCHATTEN:
    f = o.data.color_attributes.new('schatten', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = f; o.data.color_attributes.render_color_index = 0; nur(o); bpy.ops.object.bake(type='AO')
bm = bmesh.new(); bm.from_mesh(h.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in KOERPER], context='VERTS'); vol = abs(bm.calc_volume()); bm.free()
bpy.data.objects.remove(h)
bpy.ops.object.select_all(action='DESELECT')
for o in TEILE + [rig]: o.hide_set(False); o.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=ZIEL, export_format='GLB', use_selection=True, export_image_format='AUTO', export_jpeg_quality=88, export_animations=False, export_skins=True, export_influence_nb=4, export_normals=True, export_tangents=False, export_morph=False, export_extras=False, export_vertex_color='ACTIVE', export_yup=True)
print('=== Surfer: Höhe %.3f m, Rauminhalt %.1f l' % (GROESSE, vol * 1000))
for o in TEILE: print('   %-6s %6d Dreiecke, %d Punkte' % (o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), len(o.data.vertices)))
print('   Datei %.2f MB' % (os.path.getsize(ZIEL) / 1e6))
