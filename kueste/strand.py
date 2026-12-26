# Leben am Strand von Pipeline als Bildtafel: 13 Leute, zwei Sonnenschirme, Bretter im Sand. Alles mit fertigem Licht.
#   /Applications/Blender.app/Contents/MacOS/Blender --background --disable-autoexec --python kueste/strand.py -- alles
#   … -- probe 0 4 13        nur diese Spalten, die Tafel kommt nach daten/kueste/zwischen/strand_probe.png
# Schreibt public/kueste-strand.webp und die Maße nach daten/kueste/zwischen/strand.json, von dort kommen sie mit colab/landschaft_pipeline.py in den
# Kopf von pipeline-land.bin. Die Plätze am Strand stehen ebenfalls dort (strandleben).
# Braucht die Erweiterung MPFB (wie figur/bauen.py), nur der nackte Körper kommt daher. Haltungen aus nazare_tafeln.py, Kleidung und Zubehör sind hier gebaut.
#
# Alles auf der Tafel ist geschätzt, niemand ist einer echten Person nachgebaut.
#
# Aufbau: Spalte = wer oder was, Zeile 0 bis 6 = von wo man schaut (vom Meer aus, je 25 Grad weiter), Zeile 7 = Umriss aus Richtung der Sonne, das ist der Schatten.
import json, math, os, random, sys, time
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); sys.dont_write_bytecode = True; sys.path.insert(0, HIER)
import bauen as K
ZW = K.ZW
import nazare_tafeln as T
K.ZW = ZW                                                                      # nazare_tafeln stellt den Ordner um
import bpy
from mathutils import Matrix, Vector
from bauen import Wand, speichere, stoff
KACHEL, METER, FUSS, BLICKE, SCHRITT, MEER = 128, 2.4, 0.10, 7, 25, 310.0       # Bildpunkte und Meter je Kachel, Fußpunkt über dem Rand, Himmelsrichtung vom Strand zum Meer
SONNE_HOCH, SONNE_AZ = 22.4, 232.4                                             # wie in SPOTS (src/spot.js)

FARBE = dict(weiss=(.62, .61, .57), grau=(.20, .20, .205), schwarz=(.018, .018, .02), navy=(.022, .036, .085), blau=(.030, .125, .33), tuerkis=(.040, .32, .33), rot=(.44, .030, .024), gelb=(.62, .40, .035), orange=(.55, .16, .025), gruen=(.050, .20, .085), beige=(.34, .27, .175), jeans=(.060, .095, .17), rosa=(.52, .17, .20))
HAUT = [(.40, .245, .165), (.29, .165, .100), (.205, .112, .066), (.34, .200, .128)]
HAAR = dict(kurz=(.035, .022, .015), lang=(.040, .024, .015), lang_hell=(.27, .175, .080), kurz_grau=(.26, .255, .24), kappe=(.035, .022, .015), hut=(.05, .03, .02))
# Mann, Alter (0,5 = 25 Jahre), Fülle, Größe in m, Haut, oben, unten, Kopf, Haltung, wohin er schaut in Grad neben dem Meer, Zubehör
LEUTE = [(1, .55, .50, 1.80, 1, None, ('shorts', 'blau'), 'kurz', 'verschraenkt', 5, ''), (1, .60, .60, 1.78, 0, ('shirt', 'weiss'), ('shorts', 'beige'), 'kappe', 'haengen', -15, ''),
         (0, .52, .45, 1.67, 3, ('traeger', 'tuerkis'), ('shorts', 'jeans'), 'lang', 'haengen', 20, ''), (0, .52, .45, 1.70, 1, ('traeger', 'rot'), ('shorts', 'weiss'), 'lang_hell', 'zeigen', -10, ''),
         (1, .62, .58, 1.79, 0, ('shirt', 'grau'), ('shorts', 'schwarz'), 'kappe', 'stativ', 0, 'stativ'), (1, .58, .52, 1.76, 2, ('shirt', 'navy'), ('shorts', 'beige'), 'hut', 'stativ', 10, 'stativ_weiss'),
         (1, .50, .45, 1.82, 1, None, ('shorts', 'rot'), 'kurz', 'haengen', -5, 'brett'), (1, .52, .50, 1.80, 2, None, ('shorts', 'gruen'), 'kurz', 'sitzen', 8, ''), (0, .55, .50, 1.66, 0, ('shirt', 'gelb'), ('shorts', 'weiss'), 'lang', 'sitzen', -12, ''),
         (0, .52, .48, 1.68, 2, ('traeger', 'schwarz'), ('shorts', 'rosa'), 'lang', 'telefon', 15, ''), (1, .72, .66, 1.75, 3, ('shirt', 'orange'), ('shorts', 'grau'), 'kurz_grau', 'verschraenkt', 35, ''), (0, .60, .50, 1.69, 0, ('shirt', 'weiss'), ('rock', 'tuerkis'), 'hut', 'gehen', 88, ''),
         (1, .54, .52, 1.83, 1, ('shirt', 'gelb'), ('shorts', 'rot'), 'kappe', 'haengen', 0, '')]                 # zuletzt der Rettungsschwimmer
DINGE = ['schirm_rot', 'schirm_blau', 'bretter']


def brettform(w, fuss, dreh, laenge, breite, st, kipp=0.0, streifen=None):
    """Stehendes Surfbrett: Umriss mit Spitze oben, vorn und hinten eine Fläche, dazwischen der Rand. dreh: Richtung der Fläche in Grad."""
    a = math.radians(dreh); q, d = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0)); auf = (Vector((0, 0, 1)) + d * math.tan(math.radians(kipp))).normalized(); R = []
    for i in range(15): t = i / 14; b = breite / 2 * (math.sin(math.pi * min(1, 0.13 + 0.87 * t) ** 0.82) ** 0.62 if t < 1 else 0.02); R.append((Vector(fuss) + auf * laenge * t + d * 0.10 * (t - 0.4) ** 2, b))
    for (p0, b0), (p1, b1), i in zip(R[:-1], R[1:], range(14)):
        s = streifen if streifen is not None and i in (9, 10) else st
        for y in (-0.03, 0.03): w.vier(p0 - q * b0 + d * y, p0 + q * b0 + d * y, p1 + q * b1 + d * y, p1 - q * b1 + d * y, s, 0.5)
        for x in (-1, 1): w.vier(p0 + q * b0 * x - d * 0.03, p0 + q * b0 * x + d * 0.03, p1 + q * b1 * x + d * 0.03, p1 + q * b1 * x - d * 0.03, st, 0.5)


def mensch(i, rng):
    """Körper aus MPFB in Pose, Kleidung aus dessen Hilfsflächen mit Abstand und Falten. Rückgabe: Objekt, Fußpunkt."""
    import importlib; b = 'bl_ext.user_default.mpfb.services.'; HS = importlib.import_module(b + 'humanservice').HumanService; TS = importlib.import_module(b + 'targetservice').TargetService
    mann, alter, fuelle, gross, haut, oben, unten, kopf, art, _, zub = LEUTE[i]; h = HS.create_human(macro_detail_dict=dict(gender=float(mann), age=alter, muscle=0.62 if mann else 0.5, weight=fuelle, height=0.5, proportions=0.65, cupsize=0.4, firmness=0.5, race=dict(asian=0.35, caucasian=0.45, african=0.2))); TS.bake_targets(h); rig = HS.add_builtin_rig(h, 'game_engine'); [h.modifiers.remove(m) for m in list(h.modifiers) if m.type == 'MASK']
    bpy.context.view_layer.update(); me = h.data; nv = len(me.vertices); namen = {g.index: g.name for g in h.vertex_groups}; drin = {k: np.zeros(nv, bool) for k in ('body', 'helper-tights', 'helper-hair', 'helper-skirt')}
    for v in me.vertices:
        for g in v.groups:
            if namen[g.group] in drin: drin[namen[g.group]][v.index] |= g.weight > 0
    ruhe = np.array([v.co for v in me.vertices]); koerper = drin['body']; tief = ruhe[koerper, 2].min(); ruhe -= [0, 0, tief]; J = {x.name: np.array(x.head_local) - [0, 0, tief] for x in rig.data.bones}; skal = gross / np.ptp(ruhe[koerper, 2])
    T.haltung(rig, 'haengen' if art == 'gehen' else art, rng)
    if art == 'sitzen':      # im Sand, Knie angewinkelt, Unterarme auf den Knien. In Nazaré sitzt man auf einer Kante, darum hier eigene Beine
        for s, x in (('l', 1), ('r', -1)): T.zeige(rig, 'thigh_' + s, (0.20 * x, -0.82, 0.57)); T.zeige(rig, 'calf_' + s, (0.02 * x, -0.73, -0.68)); T.zeige(rig, 'foot_' + s, (0.12 * x, -0.95, -0.12)); T.zeige(rig, 'upperarm_' + s, (0.22 * x, -0.62, -0.75)); T.zeige(rig, 'lowerarm_' + s, (-0.25 * x, -0.95, 0.12))
    if art == 'gehen':
        for s, x in (('l', 1), ('r', -1)): T.zeige(rig, 'thigh_' + s, (0.05 * x, -0.42 * x, -1)); T.zeige(rig, 'calf_' + s, (0.02 * x, 0.10 if x > 0 else 0.62, -1)); T.zeige(rig, 'foot_' + s, (0.08 * x, -1, -0.45 if x > 0 else -1.0)); T.zeige(rig, 'upperarm_' + s, (0.16 * x, 0.36 * x, -1)); T.zeige(rig, 'lowerarm_' + s, (0.05 * x, 0.36 * x - 0.35, -1))
    P = np.array([v.co for v in h.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh().vertices]); F = [tuple(p.vertices) for p in me.polygons]; o = []; z = ruhe[:, 2]; hals, huefte, knie = J['neck_01'][2], J['thigh_l'][2], J['calf_l'][2]
    def teil(name, wo, dick, farbe, rau=0.8, fein=1, falten=0.0, glanz=0.15):
        """Flächen, deren Punkte alle in wo liegen, um dick (Meter, Zahl oder je Punkt) nach außen versetzt."""
        f = [q for q in F if all(wo[k] for k in q)]
        if not f: print('LEER', i, name); return
        be = sorted({k for q in f for k in q}); neu = {k: j for j, k in enumerate(be)}; m = bpy.data.meshes.new(name); m.from_pydata(P[be].tolist(), [], [tuple(neu[k] for k in q) for q in f]); m.update(); n = np.zeros(len(be) * 3); m.vertices.foreach_get('normal', n); q = P[be] + n.reshape(-1, 3) * (np.broadcast_to(np.asarray(dick, float), (nv,))[be] / skal)[:, None]
        if falten: q += n.reshape(-1, 3) * (T.wolke3(q * skal, (0.12, 0.12, 0.07), i * 7 + len(name)) * falten / skal)[:, None]
        m.vertices.foreach_set('co', q.astype(np.float32).ravel()); m.update(); x = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(x); x.modifiers.new('s', 'SUBSURF').render_levels = fein
        for p in m.polygons: p.use_smooth = True
        m.materials.append(stoff(name, farbe, rau, streu=0, glanz=glanz)); o.append(x)
    teil('haut', koerper, 0.0, HAUT[haut], 0.5, glanz=0.3); eng = drin['helper-tights']; a0, a1 = J['upperarm_l'], J['lowerarm_l']; laengs = (np.abs(ruhe[:, 0]) - a0[0]) * (a1[0] - a0[0]) + (z - a0[2]) * (a1[2] - a0[2]); laengs /= (a1[0] - a0[0]) ** 2 + (a1[2] - a0[2]) ** 2; arm = (np.abs(ruhe[:, 0]) > a0[0]) & (z > huefte + 0.2)
    if unten[0] == 'shorts': teil('hose', eng & (z < huefte + 0.09) & (z > knie + (0.05 if mann else 0.24)) & ~arm, 0.012 + 0.030 * np.clip((huefte - z) / 0.35, 0, 1), FARBE[unten[1]], falten=0.006)
    else: teil('rock', (drin['helper-skirt'] if drin['helper-skirt'].any() else eng) & (z < huefte + 0.12) & (z > knie - 0.12) & ~arm, 0.012, FARBE[unten[1]], falten=0.010)
    if oben: teil('oben', eng & (z > huefte - (0.04 if oben[0] == 'shirt' else -0.02)) & (z < hals - (0.0 if oben[0] == 'shirt' else 0.055)) & ((~arm | (laengs < 0.62)) if oben[0] == 'shirt' else ~arm), 0.022 if oben[0] == 'shirt' else 0.008, FARBE[oben[1]], falten=0.007 if oben[0] == 'shirt' else 0.0)
    hk = J['head']; kopfh = ruhe[koerper, 2].max() - hk[2]; y = ruhe[:, 1] - hk[1]; stirn = hk[2] + kopfh * 0.60; ansatz = np.where(y < -0.045, stirn, np.where(y < 0.03, stirn - 0.3 * kopfh, hk[2] + 0.01)); teil('haar', koerper & (z > hk[2] - 0.02) & (z > ansatz) & ~arm, 0.013, HAAR[kopf], 0.6, 1, 0.004, 0.35)
    if kopf.startswith('lang') and drin['helper-hair'].any(): teil('langhaar', drin['helper-hair'] & (z > hals - 0.06), 0.002, HAAR[kopf], 0.6, 1, 0.006, 0.35)
    w = Wand(); ort = lambda n: np.array(rig.pose.bones[n].head); K0 = ort('head'); boden = P[koerper, 2].min(); V = Vector
    if kopf == 'kappe': teil('kappe', koerper & (z > np.where(y < -0.03, stirn, stirn - 0.03)) & ~arm, 0.018, FARBE['rot' if i == 12 else 'navy'], 0.8); p = K0 + np.array([0, -0.15, kopfh * 0.62]); w.kasten(p[0] - 0.075, p[0] + 0.075, p[1] - 0.09, p[1] + 0.03, p[2] - 0.005, p[2] + 0.012, 2 if i == 12 else 1)
    if kopf == 'hut': p = K0 + np.array([0, -0.01, kopfh * 0.66]); w.rohr([V(p + [0, 0, d]) for d in (-0.012, 0.0, 0.012, 0.02, 0.09, 0.115, 0.12)], [0.19, 0.205, 0.19, 0.105, 0.095, 0.07, 0.002], 3, 16)
    if art == 'telefon': m = (ort('hand_l') + ort('hand_r')) / 2 + np.array([0, -0.09, 0.09]); w.kasten(m[0] - 0.075, m[0] + 0.075, m[1] - 0.006, m[1] + 0.006, m[2] - 0.037, m[2] + 0.037, 0)
    if zub.startswith('stativ'):      # Kamera mit langem Tele auf drei Beinen
        m = K0 + np.array([0.02, -0.30, kopfh * 0.38]); st = 4 if 'weiss' in zub else 0; w.kasten(m[0] - 0.07, m[0] + 0.07, m[1] - 0.05, m[1] + 0.05, m[2] - 0.06, m[2] + 0.06, 0); w.rohr([V(m + [0, -d, 0]) for d in (0.05, 0.22, 0.24, 0.50, 0.505)], [0.045, 0.050, 0.072, 0.078, 0.02], st, 14); f0 = m + [0, -0.16, -0.07]; w.rohr([V(f0), V(f0 + [0, 0, -0.22])], [0.028, 0.024], 0, 8)
        for a in (0.5, 2.6, 4.7): w.rohr([V(f0 + [0, 0, -0.10]), V((f0[0] + 0.40 * math.sin(a), f0[1] + 0.40 * math.cos(a), boden))], [0.022, 0.013], 0, 6)
    if zub == 'brett': f = ort('hand_r'); brettform(w, (f[0] - 0.10 / skal, f[1] - 0.02, boden), 12, 1.92 / skal, 0.50 / skal, 4, 0, 2)
    if w.f: o.append(w.objekt('zubehoer', [stoff('geraet', (.016, .016, .018), 0.45, streu=0, glanz=0.5), stoff('navy', FARBE['navy'], streu=0), stoff('rot', FARBE['rot'], streu=0), stoff('stroh', (.46, .33, .165), 0.9), stoff('weiss', (.66, .65, .61), 0.4, streu=0)]))
    x = bpy.data.objects.new('mitte', None); bpy.context.collection.objects.link(x); bpy.data.objects.remove(h); bpy.data.objects.remove(rig)
    for q in o: q.parent = x
    x.scale = (skal,) * 3; m = P[koerper & (z < 0.2)].mean(0) if art != 'sitzen' else P[koerper & (np.abs(z - huefte) < 0.05)].mean(0); vor = {'stativ': -0.22, 'stativ_weiss': -0.22}.get(zub, 0.0); return x, Vector((m[0], m[1] + vor, boden)) * skal


def ding(name):
    w = Wand(); V = Vector; bunt = [stoff('hell', FARBE['weiss'], streu=0), stoff('farbe', FARBE['rot' if name == 'schirm_rot' else 'blau'], streu=0), stoff('stange', (.45, .45, .44), 0.4, streu=0), stoff('tuch', FARBE['tuerkis' if name == 'schirm_rot' else 'orange'], streu=0), stoff('box', (.50, .06, .04) if name == 'schirm_blau' else (.04, .16, .34), streu=0)]
    if name.startswith('schirm'):      # leicht zur Sonne geneigt, acht Bahnen mit kleinem Volant, darunter Tuch und Kühlbox
        a = math.radians(SONNE_AZ); hin = V((math.sin(a), math.cos(a), 0)); achse = (V((0, 0, 1)) + hin * 0.15).normalized(); spitze = achse * 2.18; u = achse.orthogonal().normalized(); q = achse.cross(u); ring = lambda r, t: [spitze - achse * t + (u * math.cos(k * math.pi / 4) + q * math.sin(k * math.pi / 4)) * r for k in range(8)]; w.rohr([V((0, 0, 0)), spitze + achse * 0.05], [0.02, 0.018], 2, 8); R = [ring(r, t) for r, t in ((0.02, 0.0), (0.50, 0.12), (0.89, 0.38), (0.91, 0.51))]
        for i in range(3):
            for k in range(8): w.vier(R[i][k], R[i][(k + 1) % 8], R[i + 1][(k + 1) % 8], R[i + 1][k], k % 2, 0.5)
        w.kasten(-0.90, 0.75, -0.75, 0.05, 0.0, 0.025, 3); w.kasten(0.55, 0.95, 0.15, 0.45, 0.0, 0.34, 4); w.kasten(0.54, 0.96, 0.14, 0.46, 0.34, 0.40, 0)
    else: brettform(w, (-0.62, 0.05, -0.15), 24, 2.05, 0.50, 0, 9, 1); brettform(w, (0.02, 0.0, -0.18), 40, 1.95, 0.49, 3, 7); brettform(w, (0.62, -0.1, -0.12), 12, 2.2, 0.53, 0, 11, 4)
    o = w.objekt(name, bunt); return o, Vector((0, 0, 0))


def tafel(nummern):
    """Sonne und Figur stehen fest, die Kamera geht außen herum, 3 Grad von oben. In der letzten Zeile steht sie in der Sonne."""
    t = np.zeros((KACHEL * (BLICKE + 1), KACHEL * len(nummern), 4), np.float32); a = math.radians(SONNE_AZ); h = math.radians(SONNE_HOCH); V = Vector; zur_sonne = V((math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h)))
    for sp, i in enumerate(nummern):
        t0 = time.time(); s = K.leer(); s.cycles.samples = 128; K.welt()
        if i < len(LEUTE): x, fuss = mensch(i, random.Random(70 + i)); w = math.pi - math.radians(MEER + LEUTE[i][9])
        else: x, fuss = ding(DINGE[i - len(LEUTE)]); w = 0.0
        x.rotation_euler = (0, 0, w); x.location = -(Matrix.Rotation(w, 4, 'Z') @ fuss); K.sonne(0); bpy.data.objects['sonne'].rotation_euler = zur_sonne.to_track_quat('Z', 'Y').to_euler()
        g = Wand(); g.vier(V((-6, -6, -.01)), V((6, -6, -.01)), V((6, 6, -.01)), V((-6, 6, -.01)), 0); g.objekt('boden', [stoff('b', (.50, .43, .31), 1)]).visible_camera = False      # wirft nur Licht vom Sand zurück
        k = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera')); bpy.context.collection.objects.link(k); s.camera = k; k.data.type = 'ORTHO'; k.data.ortho_scale = METER; k.data.clip_end = 200
        for j in range(BLICKE + 1):
            r, n = (math.radians(MEER + (j - BLICKE // 2) * SCHRITT), math.radians(3)) if j < BLICKE else (a, h); d = V((math.sin(r) * math.cos(n), math.cos(r) * math.cos(n), math.sin(n))); auf = V((-math.sin(r) * math.sin(n), -math.cos(r) * math.sin(n), math.cos(n))); k.location = d * 60 + auf * (METER / 2 - FUSS); k.rotation_euler = (math.pi / 2 - n, 0, math.pi - r); q = K.rechne(f'strand{i}_{j}', KACHEL, KACHEL); t[j * KACHEL:(j + 1) * KACHEL, sp * KACHEL:(sp + 1) * KACHEL] = K.ausfransen(q)
        d = t[:, sp * KACHEL:(sp + 1) * KACHEL, 3]; print('STRAND', i, (LEUTE[i][8] if i < len(LEUTE) else DINGE[i - len(LEUTE)]), f'{time.time() - t0:.0f} s', 'STÖSST AM RAND AN' if max(d[:, 0].max(), d[:, -1].max()) > 0.3 else '', flush=True)
    return t


if __name__ == '__main__':
    A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['alles']; alle = list(range(len(LEUTE) + len(DINGE))); t = tafel(alle if A[0] == 'alles' else [int(q) for q in A[1:]]); q = np.array([0.52, 0.45, 0.33])
    speichere(np.dstack([t[..., :3] * t[..., 3:] + q * (1 - t[..., 3:]), np.ones(t.shape[:2])]), os.path.join(ZW, 'strand_probe.png'))
    if A[0] == 'alles': speichere(t, os.path.join(WURZEL, 'public', 'kueste-strand.webp'), 90); json.dump(dict(meter=METER, fuss=FUSS, spalten=len(alle), blicke=BLICKE, schritt=SCHRITT, meer=MEER, leute=len(LEUTE)), open(os.path.join(ZW, 'strand.json'), 'w'))
