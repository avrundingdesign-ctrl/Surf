# Uluwatu auf Bali: SPOT=uluwatu python colab/uluwatu.py  ->  public/uluwatu.json und public/uluwatu-formen.bin. Bauplan: colab/BAUPLAN_uluwatu.md
#
# Gemessen: wo sie bricht. Die Linie ist die Außenkante des Weißwassers aus 16 Satellitenbildern (bruchlinie.py, 10 m je Bildpunkt).
# Aus Videos abgelesen: Reihenfolge und Dauer der Sektionen der Vorgabe (mittel, Flut: eine ganze Welle von rund 47 s), Wandhöhen an drei Tagen und das Tempo des Bruchs, 8 bis 11 m/s an einem 3-m-Tag (±20 %).
# Aus Surfguides: welche Welle bei welcher Größe und welchem Wasserstand bricht, wo es Tuben gibt, wo sie zumacht, und dass Südwest schneller bricht als Südsüdwest.
# Geschätzt: der Boden und damit die Form der Welle, wie oft sie eine Tube hat, wie viel schneller Südwest ist, der Tidenhub. Angepasst: Tempo und Anteil der Closeouts, damit man sie fahren kann.
# Übernommen: Die Form der Lippe stammt aus Rechnungen am Riff von Saint-Leu, wie in Nias.
#
# Drei Wellen an einem Riff, von Süden nach Norden: Outside Corner, The Peak vor der Höhle von Suluban, Racetrack. Es ist eine Linke, gefahren wird nach Norden und dann um die Ecke nach Ostnordost.
import json, math, os, sys
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)
from nias import NETZ, PEEL, formen, weich
from spots import NAME, SPOT, WURZEL

# Bruchlinie, Ost und Nord ab der Ecke des Spots. RIFF: mittlere Außenkante des Weißwassers. AUSSEN: Bei großem Swell bricht es rund 200 m weiter draußen (Bilder vom 10.9.2019, 26.7.2023, 7.6.2026) und läuft von dort ans Riff
RIFF = [(1499, 1297), (1518, 1347), (1532, 1390), (1547, 1427), (1566, 1463), (1596, 1503), (1641, 1545), (1699, 1580), (1759, 1607), (1818, 1627), (1873, 1643), (1927, 1660), (1981, 1675), (2034, 1688), (2086, 1702)]
AUSSEN = [(1318, 1205), (1360, 1250), (1410, 1300), (1465, 1358), (1515, 1412)] + RIFF[4:]

# weg und ab: Linie und Start darauf in m. teile: Art, bis, mittlere Höhe (die Wand ist 1,15-mal so hoch). k an Stützstellen (m, k): Tempo des Bruchs = 5,2 / k. zu: so viele machen am Ende auf so vielen Metern auf einmal zu
# tube: Auf so vielen Wellen sind die hohlen Stücke wirklich hohl, auf den anderen steil und offen [geschätzt]. Uluwatu ist vor allem eine lange Wand, Tuben gibt es laut Surfguides hauptsächlich am Racetrack bei Ebbe, am Outside Corner selten (Einwand des Nutzers vom 27.12.2026)
WELLEN = {
    ('klein', 'Flut'): dict(name='The Peak', weg=RIFF, ab=125, teile=[('steil', 40, 1.90), ('weich', 70, 1.90), ('steil', 126, 1.90), ('weich', 150, 1.45)], k=[(0, .74), (16, .84), (60, .90), (100, .92), (126, 1.02), (150, 1.28)], zu=(0, 25), tube=0),
    ('klein', 'Ebbe'): dict(name='Racetrack', weg=RIFF, ab=215, teile=[('steil', 60, 1.95), ('hohl', 96, 1.95), ('steil', 132, 1.85), ('weich', 150, 1.50)], k=[(0, .70), (16, .69), (60, .70), (96, .73), (132, .90), (150, 1.20)], zu=(.33, 25), tube=.4),
    ('mittel', 'Flut'): dict(name='The Peak bis in den Racetrack', weg=RIFF, ab=125, teile=[('steil', 34, 2.90), ('steil', 96, 2.75), ('hohl', 150, 2.85), ('steil', 190, 2.70), ('weich', 246, 2.35), ('steil', 302, 2.20), ('weich', 320, 1.65)],
                                k=[(0, .68), (14, .72), (60, .74), (96, .69), (130, .71), (160, .84), (190, .88), (240, .86), (275, .76), (302, .92), (320, 1.24)], zu=(0, 30), tube=.2),
    ('mittel', 'Ebbe'): dict(name='Racetrack', weg=RIFF, ab=215, teile=[('steil', 20, 2.75), ('hohl', 56, 2.90), ('steil', 108, 2.65), ('hohl', 146, 2.80), ('steil', 174, 2.55), ('steil', 204, 2.60), ('weich', 220, 1.90)],
                                k=[(0, .62), (14, .59), (42, .57), (82, .68), (124, .58), (160, .66), (204, .82), (220, 1.18)], zu=(.33, 34), tube=.6),
    ('gross', 'Flut'): dict(name='The Peak', weg=RIFF, ab=95, teile=[('steil', 14, 3.80), ('steil', 60, 3.85), ('steil', 134, 3.70), ('hohl', 180, 3.65), ('steil', 204, 3.20), ('weich', 220, 2.45)], k=[(0, .62), (14, .64), (44, .68), (66, .74), (100, .70), (160, .67), (204, .86), (220, 1.18)], zu=(.5, 60), tube=.15),
    ('gross', 'Ebbe'): dict(name='Outside Corner bis in den Racetrack', weg=AUSSEN, ab=85, teile=[('steil', 184, 3.80), ('hohl', 256, 3.75), ('steil', 284, 3.20), ('weich', 300, 2.40)], k=[(0, .64), (16, .63), (100, .63), (184, .60), (230, .58), (256, .68), (284, .90), (300, 1.20)], zu=(.2, 36), tube=.25),
}
HOEHE = {'klein': 1.0, 'mittel': 1.6, 'gross': 2.4}; STAND = {'Ebbe': -0.7, 'Flut': 0.7}      # Hub nach einem Beispieltag in Benoa (0,5 bis 2,3 m), etwas kleiner angesetzt [geschätzt]
RICHTUNG = {200: 1.0, 225: 0.91}; PERIODE = 16                                                   # Südsüdwest und Südwest: dort bricht sie ein Zehntel schneller [geschätzt]


def linie(weg, ab, laenge):
    """Weg ab dem Start der Welle alle Meter und seine Richtung ab Nord, geglättet, damit sich das Land beim Fahren gleichmäßig dreht."""
    p = np.array(weg, float); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; n = 60; f = np.arange(0, s[-1], 1.0); q = np.stack([np.interp(f, s, p[:, i]) for i in (0, 1)], 1); g = np.exp(-0.5 * (np.arange(-n, n + 1) / 22) ** 2); g /= g.sum()
    v = np.pad(q, ((n, n), (0, 0)), 'reflect', reflect_type='odd'); q = np.stack([np.convolve(v[:, i], g, 'valid') for i in (0, 1)], 1); s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; assert s[-1] >= ab + laenge, f'Weg zu kurz: {s[-1]:.0f} m'
    f = np.arange(0, s[-1], 1.0); q = np.stack([np.interp(f, s, q[:, i]) for i in (0, 1)], 1); r = np.degrees(np.unwrap(np.arctan2(*np.gradient(q, axis=0).T))); return q[ab:ab + laenge + 1], r[ab:ab + laenge + 1]


def bauen():
    swells = []
    for (gr, st), w in WELLEN.items():
        for ri, schnell in RICHTUNG.items():
            L = w['teile'][-1][1]; q, richt = linie(w['weg'], w['ab'], L); x = np.arange(0, L + 0.1, NETZ); k = weich(w['k'], x) * schnell; z = np.arange(0, L + 0.1, 10); i = np.minimum(z.round().astype(int), len(q) - 1); H = max(t[2] for t in w['teile']) * 1.15; c = 8 * math.sqrt(H / 3)
            lauf = [richt[a] + math.degrees(math.atan2(PEEL / np.interp(b, x, k), c)) for a, b in zip(i, z)]; lauf = np.convolve(np.pad(lauf, 2, 'edge'), np.ones(5) / 5, 'valid')      # Linke: Die Welle läuft rechts von der Fahrtrichtung auf die Küste zu
            teile, von = [], 0
            for art, bis, h in w['teile']: m = (x >= von) & (x <= bis); teile.append(dict(art=art, von=von, bis=bis, H=h, iribarren=1.15 if art == 'hohl' else 0.8 if art == 'steil' else 0.5, tempo=round(PEEL / float(k[m].mean()), 1), gemessen=0.0, interpoliert=0.0, geschaetzt=1.0)); von = bis
            swells.append(dict(name=w['name'], hoehe=HOEHE[gr], periode=PERIODE, richtung=ri, stand=STAND[st], zu=w['zu'][0], zuLaenge=w['zu'][1], tube=w['tube'], k=[round(float(v), 3) for v in k], ort=[[round(float(v)) for v in q[a]] for a in i], lauf=[round(float(v)) % 360 for v in lauf], teile=teile, dauer=round(float(np.trapezoid(k, x)) / PEEL, 1), laenge=L))
    return swells


if __name__ == '__main__':
    assert NAME == 'uluwatu', 'bitte mit SPOT=uluwatu aufrufen'; sys.stdout.reconfigure(encoding='utf8'); s = bauen()
    for w in s: print(w['hoehe'], w['stand'], w['richtung'], w['name'], w['laenge'], 'm', w['dauer'], 's', 'läuft nach', w['lauf'][0], 'bis', w['lauf'][-1], 'Start', w['ort'][0], [(t['art'], t['bis'], t['tempo']) for t in w['teile']])
    json.dump(dict(quelle=SPOT['quelle'], netz=NETZ, swells=s), open(os.path.join(WURZEL, 'public', 'uluwatu.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':')); f = formen(ort=RIFF[6]); open(os.path.join(WURZEL, 'public', 'uluwatu-formen.bin'), 'wb').write(f); print(len(f), 'Byte Formen')
