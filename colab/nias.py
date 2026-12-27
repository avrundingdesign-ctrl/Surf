# Die Rechte von Lagundri Bay auf Nias: SPOT=nias python colab/nias.py  ->  public/nias.json und public/nias-formen.bin. Bauplan: colab/BAUPLAN_nias.md
#
# Gemessen: die Außenkante des Riffs vor Sorake. Seit dem Beben 2005 fällt die Platte trocken, darum steht sie im Höhenmodell Copernicus GLO-30 (Radar 2011 bis 2015, 30 m).
# Geschätzt: alles andere. Eine Messung des Bodens gibt es nicht, also wurde kein Swell gerechnet. Höhe, Tempo und Sektionen sind auf gutes Fahren ausgelegt (Wunsch des Nutzers):
# sauberer Start am Riffeck, lange gleichmäßige Wand, eine lange Tube, am Ende die Schulter in den tiefen Kanal der Bucht.
# Übernommen: Die Form der Lippe stammt aus Rechnungen am Riff von Saint-Leu (riffwellen.py), dort sind es die mandelförmigsten.
#
# Es ist eine Rechte: Weg und Laufrichtung stehen so in der Datei, wie sie auf der Karte liegen, gerechnet und gefahren wird sie als Linke ("seite": -1, Welt-z = seite * z).
import json, math, os, struct, sys
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)
from spots import NAME, SPOT, WURZEL
NETZ, PEEL = 2.0, 5.2                                          # Schritt von k in m, Tempo des Bruchs durch die Tabelle (WAVE.peel)

# Der Weg der Bruchstelle, etwa 20 m vor der gemessenen Riffkante: vom Riffeck nach Nordost, dann um die Ecke in die Bucht. Ost und Nord ab der Ecke des Spots
WEG = [(1938, 1831), (1960, 1849), (1984, 1870), (2005, 1893), (2020, 1917), (2030, 1942), (2036, 1968), (2039, 1994)]

# Sektionen je Größe und Wasserstand: Art, bis, mittlere Höhe (die Wand ist 1,15-mal so hoch), dazu k an Stützstellen (m, k). Kleines k: bricht schnell
WELLEN = {
    ('klein', 'Ebbe'): dict(hoehe=1.0, teile=[('steil', 26, 1.75), ('hohl', 66, 1.85), ('steil', 84, 1.70), ('weich', 100, 1.40)], k=[(0, .74), (14, .80), (40, .84), (66, .88), (84, 1.0), (100, 1.25)]),
    ('klein', 'Flut'): dict(hoehe=1.0, teile=[('steil', 78, 1.70), ('weich', 100, 1.35)], k=[(0, .78), (14, .86), (40, .92), (66, .96), (84, 1.08), (100, 1.3)]),
    ('mittel', 'Ebbe'): dict(hoehe=1.6, teile=[('steil', 16, 2.65), ('hohl', 80, 2.85), ('steil', 102, 2.50), ('weich', 118, 1.95)], k=[(0, .68), (12, .74), (40, .78), (58, .82), (76, .96), (102, 1.08), (118, 1.30)]),
    ('mittel', 'Flut'): dict(hoehe=1.6, teile=[('steil', 34, 2.60), ('hohl', 76, 2.70), ('steil', 102, 2.40), ('weich', 118, 1.90)], k=[(0, .72), (12, .80), (40, .85), (58, .87), (76, 1.0), (102, 1.1), (118, 1.32)]),
    ('gross', 'Ebbe'): dict(hoehe=2.4, teile=[('hohl', 94, 3.70), ('steil', 114, 3.30), ('weich', 130, 2.50)], k=[(0, .66), (12, .72), (40, .76), (74, .79), (94, .92), (114, 1.04), (130, 1.28)]),
    ('gross', 'Flut'): dict(hoehe=2.4, teile=[('steil', 18, 3.45), ('hohl', 86, 3.55), ('steil', 112, 3.10), ('weich', 130, 2.40)], k=[(0, .70), (12, .78), (40, .82), (66, .85), (86, .97), (112, 1.08), (130, 1.32)]),
}
STAND = {'Ebbe': -0.2, 'Flut': 0.3}                            # Tidenhub um einen halben Meter [geschätzt]
RICHTUNG, PERIODE = 210, 16                                    # Südwestswell der Trockenzeit [geschätzt]


def weich(p, x):
    """Monotone kubische Kurve durch Stützstellen, wie curve() in src/profile.js."""
    X, Y = np.array(p, float).T; d = np.diff(Y) / np.diff(X); m = np.r_[d[0], [0 if a * b <= 0 else 2 / (1 / a + 1 / b) for a, b in zip(d, d[1:])], d[-1]]; i = np.clip(np.searchsorted(X, x) - 1, 0, len(d) - 1); h = X[i + 1] - X[i]; t = (x - X[i]) / h
    return (2 * t ** 3 - 3 * t ** 2 + 1) * Y[i] + (t ** 3 - 2 * t ** 2 + t) * h * m[i] + (3 * t ** 2 - 2 * t ** 3) * Y[i + 1] + (t ** 3 - t ** 2) * h * m[i + 1]


def linie():
    """Weg alle 10 m und seine Richtung ab Nord. Etwas geglättet, damit sich das Land beim Fahren gleichmäßig dreht."""
    p = np.array(WEG, float); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; f = np.arange(0, s[-1], 1.0); q = np.stack([np.interp(f, s, p[:, i]) for i in (0, 1)], 1); g = np.exp(-0.5 * (np.arange(-24, 25) / 9) ** 2); g /= g.sum()
    v = np.pad(q, ((24, 24), (0, 0)), 'reflect', reflect_type='odd'); q = np.stack([np.convolve(v[:, i], g, 'valid') for i in (0, 1)], 1); r = np.degrees(np.unwrap(np.arctan2(*np.gradient(q, axis=0).T))); return q, r


def bauen():
    q, richt = linie(); swells = []
    for (gr, st), w in WELLEN.items():
        L = w['teile'][-1][1]; x = np.arange(0, L + 0.1, NETZ); k = weich(w['k'], x); z = np.arange(0, L + 0.1, 10); i = np.minimum(z.round().astype(int), len(q) - 1); H = max(t[2] for t in w['teile']) * 1.15; c = 8 * math.sqrt(H / 3)
        lauf = [richt[a] - math.degrees(math.atan2(PEEL / np.interp(b, x, k), c)) for a, b in zip(i, z)]; lauf = np.convolve(np.pad(lauf, 2, 'edge'), np.ones(5) / 5, 'valid')      # so läuft die Welle, damit ihr Bruch genau an der Riffkante entlangwandert
        teile, von = [], 0
        for art, bis, h in w['teile']: m = (x >= von) & (x <= bis); teile.append(dict(art=art, von=von, bis=bis, H=h, iribarren=1.15 if art == 'hohl' else 0.8 if art == 'steil' else 0.5, tempo=round(PEEL / float(k[m].mean()), 1), gemessen=0.0, interpoliert=0.0, geschaetzt=1.0)); von = bis
        swells.append(dict(hoehe=w['hoehe'], periode=PERIODE, richtung=RICHTUNG, stand=STAND[st], seite=-1, k=[round(float(v), 3) for v in k], ort=[[round(float(v)) for v in q[a]] for a in i], lauf=[round(float(v)) % 360 for v in lauf], teile=teile, dauer=round(float(np.trapezoid(k, x)) / PEEL, 1), laenge=L))
    return swells


def formen(namen=('mitte_klein', 'mitte_mittel'), ort=WEG[3]):
    """Zwei Lippenformen aus saint-leu-formen.bin. Ihr Ort ist die Mitte dieser Welle, so entscheidet im Spiel nur die Größe (mitForm in src/spot.js)."""
    d = open(os.path.join(WURZEL, 'public', 'saint-leu-formen.bin'), 'rb').read(); n, = struct.unpack('<I', d[:4]); kopf = json.loads(d[4:4 + n]); o = 4 + n; da, blob = [], []
    for f in kopf['formen']:
        m = len(f['s']) * kopf['nu'] * 4
        if f['name'] in namen: da.append({**f, 'ort': [int(v) for v in ort], 'gemessen': 0, 'geschaetzt': 1, 'herkunft': 'Saint-Leu'}); blob.append(d[o:o + m])
        o += m
    assert len(da) == len(namen) and o == len(d); k = json.dumps({**kopf, 'formen': da}, ensure_ascii=False).encode(); k += b' ' * (-(len(k) + 4) % 4); return struct.pack('<I', len(k)) + k + b''.join(blob)


if __name__ == '__main__':
    assert NAME == 'nias', 'bitte mit SPOT=nias aufrufen'; sys.stdout.reconfigure(encoding='utf8'); s = bauen()
    for w in s: print(w['hoehe'], w['stand'], w['laenge'], 'm', w['dauer'], 's', 'Laufrichtung', w['lauf'][0], 'bis', w['lauf'][-1], [(t['art'], t['bis'], t['tempo']) for t in w['teile']])
    print('Weg', s[-1]['ort']); json.dump(dict(quelle=SPOT['quelle'], netz=NETZ, swells=s), open(os.path.join(WURZEL, 'public', 'nias.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':')); f = formen(); open(os.path.join(WURZEL, 'public', 'nias-formen.bin'), 'wb').write(f); print(len(f), 'Byte Formen')
