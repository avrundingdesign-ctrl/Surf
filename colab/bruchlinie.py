# Wo bricht die Welle von Uluwatu, und wie schnell läuft der Bruch? python colab/bruchlinie.py  ->  daten/uluwatu/bruchlinie.json und zwischen/bruch.png
#
# Gemessen: Weißwasser in 16 wolkenfreien Sentinel-2-Bildern (10 m je Punkt, 2019 bis 2026, geladen mit sentinel.py). Außenkante des Weißwassers je Stelle der Küste, über alle Tage gemittelt,
# und die Richtung der Wellenkämme davor (Strukturtensor). Küstenlinie: OpenStreetMap.
# Gerechnet: Bruchtempo = Wellentempo / tan(Winkel zwischen Kamm und Bruchlinie). Das Wellentempo an der Bruchstelle ist geschätzt (Wurzel aus g mal Tiefe, Tiefe = 1,25 mal Wellenhöhe).
# Wie groß der Swell an den Tagen war und wie das Wasser stand, wissen wir nicht. Die Bilder entstehen alle um 10.40 Uhr Ortszeit.
import glob, json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)
from spots import SPOTS, nach_utm
S = SPOTS['uluwatu']; DATEN = os.path.join(HIER, '..', S['daten']); E0, N0 = S['e0'], S['n0']
FREI = ['2019-08-21', '2019-09-10', '2020-01-18', '2020-08-25', '2021-05-22', '2021-07-06', '2022-05-22', '2023-07-26', '2023-10-19', '2023-12-23', '2024-05-11', '2024-06-15', '2024-10-28', '2025-09-23', '2026-05-31', '2026-06-07']      # von Hand ausgesucht: keine Wolke über der Welle
A = (287900, 9024000, 291300, 9026300); W, N = 287200, 9028400           # Ausschnitt und Nordwestecke der gespeicherten Bilder, UTM 50 Süd


def szenen():
    o = []
    for p in sorted(glob.glob(os.path.join(DATEN, 'sentinel', '*.npz')), key=lambda p: str(np.load(p)['zeit'])):
        d = np.load(p); t = str(d['zeit'])[:10]
        if t in FREI: ab = 1000 * int(d['abzug']) if int(t[:4]) >= 2022 else 0; o.append((t, {b: d[b][(N - A[3]) // 10:(N - A[1]) // 10, (A[0] - W) // 10:(A[2] - W) // 10].astype(np.float32) - ab for b in ('B02', 'B03', 'B04', 'B08')}))
    return o


def kueste():
    """Küstenlinie der Karte als ein Zug von Süden nach Nordosten, Meter ab der Ecke des Spots."""
    z = []
    for e in json.load(open(os.path.join(DATEN, 'osm', 'uluwatu.json'), encoding='utf8'))['elements']:
        if e.get('tags', {}).get('natural') == 'coastline': g = e['geometry']; z.append(np.stack(nach_utm(np.array([p['lon'] for p in g]), np.array([p['lat'] for p in g]), S), 1))
    zug = z.pop(0)
    while z:
        d = [(min(np.hypot(*(zug[-1] - q[0])), np.hypot(*(zug[-1] - q[-1]))), min(np.hypot(*(zug[0] - q[0])), np.hypot(*(zug[0] - q[-1])))) for q in z]; i = min(range(len(z)), key=lambda i: min(d[i]))
        if min(d[i]) > 30: break
        q = z.pop(i)
        if d[i][0] <= d[i][1]: zug = np.r_[zug, q if np.hypot(*(zug[-1] - q[0])) < np.hypot(*(zug[-1] - q[-1])) else q[::-1]]
        else: zug = np.r_[q if np.hypot(*(zug[0] - q[-1])) < np.hypot(*(zug[0] - q[0])) else q[::-1], zug]
    return zug if zug[0, 1] < zug[-1, 1] else zug[::-1]


def grundlinie(zug, schritt=10.0, glatt=9):
    """Geglättete Küste zwischen Tempel und Padang Padang alle 10 m, dazu die Normale aufs Meer."""
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(zug, axis=0).T))]; f = np.arange(0, s[-1], schritt); q = np.stack([nd.gaussian_filter1d(np.interp(f, s, zug[:, i]), glatt) for i in (0, 1)], 1); t = np.gradient(q, axis=0); t /= np.hypot(*t.T)[:, None]; return q, np.stack([-t[:, 1], t[:, 0]], 1), t


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf8'); O = szenen(); zug = kueste(); q, nn, tt = grundlinie(zug); print(len(O), 'Bilder, Küste', len(q), 'Stellen von', q[0].round(), 'bis', q[-1].round())
    h, b = O[0][1]['B02'].shape; ex, ny = np.arange(b) * 10 + A[0] + 5 - E0, A[3] - 5 - np.arange(h) * 10 - (N0 + 10000000)      # Mitte der Bildpunkte in Metern ab der Ecke
    pix = lambda e, n: ((A[3] - (n + N0 + 10000000)) / 10 - 0.5, (e + E0 - A[0]) / 10 - 0.5); lies = lambda a, e, n: nd.map_coordinates(a, pix(e, n), order=1, mode='nearest')
    EE, NN = np.meshgrid(ex, ny)
    abstand = np.min([np.hypot(EE - x, NN - y) for x, y in q[(q[:, 0] > -500) & (q[:, 0] < 4000) & (q[:, 1] > -500)][::2]], 0); nah = abstand < 130; d = np.arange(20, 420, 5.0); quer = lambda a: lies(a, (q[:, 0, None] + nn[:, 0, None] * d), (q[:, 1, None] + nn[:, 1, None] * d)); weiss, kante = [], []
    for t, a in O:
        meer = np.median(a['B08'][:60, :100]); w = (a['B08'] > meer + 420) & (a['B02'] > 900); lab, zahl = nd.label(w | nah); w &= lab == lab[tuple(np.argwhere(nah)[0])]; weiss.append(w); z = quer(w.astype(np.float32)) > 0.5; kante.append(np.where(z.any(1), d[z.shape[1] - 1 - np.argmax(z[:, ::-1], 1)], np.nan))
    haeufig = np.mean(weiss, 0); kante = np.array(kante); drin = (q[:, 0] + E0 > A[0] + 100) & (q[:, 0] + E0 < A[2] - 100) & (q[:, 1] + N0 + 10000000 > A[1] + 60)
    mitte, aussen = [nd.gaussian_filter1d(np.nan_to_num(np.nanpercentile(kante, p, axis=0), nan=0), 3) for p in (50, 85)]
    # Richtung der Kämme 30 bis 250 m vor der Bruchlinie: in den Bildern mit deutlicher Dünung
    kamm = {}
    for t, a in O:
        r = 0.5 * (a['B08'] + a['B03']); schlecht = nd.binary_dilation((a['B08'] > np.median(a['B08'][:60, :100]) + 170) | (abstand < 60), iterations=3); m = (~schlecht).astype(np.float32); gl = lambda v, s: nd.gaussian_filter(v * m, s) / np.maximum(nd.gaussian_filter(m, s), 0.02)      # Weißwasser, Wolken und Land zählen nicht mit
        g = np.where(schlecht, 0, gl(r, 0.7) - gl(r, 3.5)); gy, gx = np.gradient(g); innen = ~nd.binary_dilation(schlecht, iterations=1); m = innen.astype(np.float32); J = [gl(v, 7) for v in (gx * gx, gy * gy, gx * gy)]; genug = nd.gaussian_filter(m, 7) > 0.25
        kamm[t] = (0.5 * np.arctan2(2 * J[2], J[0] - J[1]), np.where(genug, np.hypot(J[0] - J[1], 2 * J[2]) / (J[0] + J[1] + 1e-6), 0))      # Winkel der Normalen auf den Kamm im Bild (x Ost, y Süd) und wie einheitlich er dort ist
    out = []
    for i in np.nonzero(drin)[0][::5]:
        r = []
        for t, (w, k) in kamm.items():
            for vor in (50, 90, 130, 170):
                p = q[i] + nn[i] * (mitte[i] + vor); wi, ki = lies(np.cos(2 * w), *p[:, None])[0], lies(np.sin(2 * w), *p[:, None])[0]; kk = lies(k, *p[:, None])[0]
                if kk > 0.35: r.append((wi * kk, ki * kk))
        lauf, zahl = None, len(r)
        if zahl >= 6:
            r = np.array(r); einig = float(np.hypot(*r.sum(0)) / np.hypot(*r.T).sum()); r = r.sum(0); w = 0.5 * math.atan2(r[1], r[0]); v = np.array([math.cos(w), -math.sin(w)]); v = v if v @ nn[i] < 0 else -v; lauf = math.degrees(math.atan2(v[0], v[1])) % 360      # dorthin läuft die Welle
        out.append(dict(m=round(float(i * 10)), ort=[round(float(v)) for v in q[i]], kueste=round(math.degrees(math.atan2(*tt[i])) % 360), mitte=round(float(mitte[i])), aussen=round(float(aussen[i])), lauf=None if lauf is None else round(lauf), zahl=zahl, einig=round(einig, 2) if lauf is not None else 0))
    # Bruchlinie als Weg auf der Karte, ihre Richtung und der Winkel zum Kamm
    L = {n: q + nn * v[:, None] for n, v in (('mitte', mitte), ('aussen', aussen))}
    for n in L: L[n] = np.stack([nd.gaussian_filter1d(L[n][:, i], 5) for i in (0, 1)], 1)
    for o in out:
        i = int(o['m'] / 10)
        for n in L:
            v = L[n][min(i + 4, len(q) - 1)] - L[n][max(i - 4, 0)]; o['weg_' + n] = [round(float(x)) for x in L[n][i]]; ri = math.degrees(math.atan2(*v)) % 360; o['richtung_' + n] = round(ri)
            if o['lauf'] is not None: o['winkel_' + n] = round(((ri - o['lauf'] + 540) % 360 - 180) + 90)      # 0: bricht überall gleichzeitig, groß: läuft langsam
    print('  m  Bruchlinie(Ost,Nord) Richtung | Welle läuft nach, Winkel, Tempo Bruch bei c=6 m/s | Bilder, Einigkeit')
    for o in out:
        w = o.get('winkel_mitte'); print(o['m'], o['weg_mitte'], o['richtung_mitte'], 'aussen', o['aussen'], '|', o['lauf'], w, round(6 / math.tan(math.radians(w)), 1) if w and 3 < w < 88 else '-', '|', o['zahl'], o['einig'])
    json.dump(dict(stellen=out), open(os.path.join(DATEN, 'bruchlinie.json'), 'w'), ensure_ascii=False)
    # Bild: Häufigkeit des Weißwassers auf dem klarsten Bild, Küste und beide Linien
    a = dict(O)['2026-06-07']; r = np.clip(np.stack([a['B04'], a['B03'], a['B02']], 2) / 2600, 0, 1) ** 0.55; f = haeufig[..., None]; r = r * (1 - 0.0 * f); k = 5; im = Image.fromarray((r * 255).astype(np.uint8)).resize((b * k, h * k), 1); D = ImageDraw.Draw(im); zu = lambda p: [(float((x + E0 - A[0]) / 10 * k), float((A[3] - (y + N0 + 10000000)) / 10 * k)) for x, y in p]
    ov = Image.fromarray((np.dstack([np.full((h, b), 255), 255 - 200 * haeufig, np.full((h, b), 40), (haeufig > 0.12) * (60 + 190 * haeufig)])).astype(np.uint8), 'RGBA').resize((b * k, h * k), 1); im2 = im.convert('RGBA'); im2.alpha_composite(ov); im2 = im2.convert('RGB'); bilder = []
    for x in (im, im2):
        D = ImageDraw.Draw(x); D.line(zu(zug), fill=(255, 60, 60), width=2); D.line(zu(L['mitte'][drin]), fill=(60, 255, 90), width=2); D.line(zu(L['aussen'][drin]), fill=(80, 220, 255), width=2)
        for o in out:
            D.text(zu([o['ort']])[0], str(o['m']), fill=(255, 255, 0))
            if o['lauf'] is not None: p = np.array(o['weg_mitte']); v = np.array([math.sin(math.radians(o['lauf'])), math.cos(math.radians(o['lauf']))]); D.line(zu([p - v * 160, p - v * 60]), fill=(255, 255, 255), width=1)
        bilder.append(np.asarray(x))
    Image.fromarray(np.vstack(bilder)).save(os.path.join(DATEN, 'zwischen', 'bruch.png'))
