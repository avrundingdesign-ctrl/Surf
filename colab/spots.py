# Welcher Spot gerechnet wird. Vorgabe ist Saint-Leu, für Pipeline vor jeden Aufruf SPOT=pipeline schreiben:
#   SPOT=pipeline python colab/saintleu.py
# Eine Umgebungsvariable, weil die Rechnungen in eigenen Prozessen laufen und die sie erben.
#
# Alle Längen in Metern. Ost und Nord zählen ab der Ecke (e0, n0) in UTM, in Hossegor in Lambert-93.
#   ecke      Mitte des Rechengebiets, wo die Welle zu brechen beginnt
#   vor, nach, seite, tief   Rechengebiet: vor und hinter der Ecke, zu beiden Seiten, größte Tiefe
#   fenster   so viel wird aufgehoben: vor der Ecke und zu beiden Seiten
#   kante     Riffkante als Tiefenlinie: Tiefe, Anfang und Ende (Ost, Nord), Glättung in m. Saint-Leu hat seine eigenen Zahlen in sektionen.py
#   aussen    so weit vor der Kante wird nach dem Bruch gesucht
#   start     bis hierher (m entlang der Kante) darf die fahrbare Strecke beginnen, ende = Anteil der Höhe, ab dem sie ausgelaufen ist
#   anlauf    so viele Meter nach dem Start müssen langsam genug brechen, damit man aus dem Paddeln hineinkommt
#   fein      Gitter des Swell-Rechners in m
#   hohl      wann die Welle eine Lippe wirft. Saint-Leu: ab dieser Iribarren-Zahl, wenn sie nicht langsam bricht (gesetzt)
#   hohl_ab   Pipeline: ab dieser Höhe in m, an neun Querschnitten mit riffwellen.py geeicht. Alle sieben ab 2,2 m überschlagen sich, die beiden
#             mit 1,8 m auf dem Riff nicht. Die Iribarren-Zahl trennt dort nicht (0,16 mit Lippe, 0,45 ohne)
#   datei, quelle       Name der Dateien in public/ und Nennung der Quellen
#   stellen, groessen    Querschnitte und Swells für riffwellen.py. becken: so weit rechnet es hinter der Bruchstelle weiter, in Wassertiefen (sonst 7).
#             In Pipeline überschlägt sich die Welle im Löser erst 28 bis 51 m dahinter, mit 7 endete das Becken genau dort und die Lippe fehlte
#   nordung   nur Hossegor: Die französischen Daten liegen in Lambert-93, dessen Gitter hier 3,22 Grad gegen Nord verdreht ist. Alle Richtungen in den Fällen
#             und Tabellen zählen ab wahrem Nord, gerechnet wird im Gitter: Gitterrichtung = Himmelsrichtung + nordung
#   streuung  nur Hossegor: Abweichungen von Richtung (Grad) und Periode (Anteil), über die draußen gemittelt wird. innen = so weit vor der Ecke beginnt der feine Lauf
#   faelle    Höhe draußen, Periode, Richtung (woher), Wasserstand. mitte = die wichtigsten, die zuerst drankommen
import math, os

WURZEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SPOTS = {
    'saint-leu': dict(daten='daten', datei='saint-leu', quelle='Meeresboden: Litto3D Réunion 2016 und HOMONIM La Réunion, Shom/IGN, Licence Ouverte 2.0', hohl=1.0,
                      ecke=(1850.0, 3650.0), vor=3200, nach=800, seite=1500, tief=150.0, fenster=(900, 900),
                      faelle=((1.0, 1.8, 2.8), (12, 16), (200, 215, 235), (-0.3, 0.1, 0.5)), mitte=(1.8, 215, 0.1), aussen=160, start=800, fein=5.0,
                      stellen={'knick': 690, 'mitte': 810, 'innen': 950}, groessen={'klein': (1.0, 16, 215, 0.1), 'mittel': (1.8, 16, 215, 0.1), 'gross': (2.8, 16, 215, 0.1)}),
    'pipeline': dict(daten='daten/pipeline', datei='pipeline', quelle='Meeresboden: USACE/NOAA Topobathy Lidar Oʻahu 2013 und NOAA NCEI CUDEM 2021', hohl_ab=2.2,
                     e0=596000, n0=2394000, meridian=-159, ecke=(1880.0, 2110.0), vor=3200, nach=600, seite=1500, tief=150.0, fenster=(900, 900),
                     faelle=((1.0, 1.4, 1.8), (13, 17), (285, 300, 310), (-0.3, 0.0, 0.3)), mitte=(1.4, 300, 0.0), aussen=200, start=220, ende=0.4, anlauf=20, fein=4.0, becken=13,
                     kante=dict(tiefe=1.2, von=(1880, 1830), bis=(2230, 2190), glatt=25),
                     stellen={'spitze': 185, 'mitte': 215, 'innen': 240}, groessen={'klein': (1.0, 17, 300, 0.0), 'mittel': (1.4, 17, 300, 0.0), 'gross': (1.8, 17, 300, 0.0)}),
    'hossegor': dict(daten='daten/hossegor', datei='hossegor', quelle='Meeresboden: Litto3D Nouvelle-Aquitaine 2020-2022, Shom/IGN 2025 (doi.org/10.17183/LITTO3D_NAQ_2020_2022), Licence Ouverte 2.0, und EMODnet/Shom, Canyon von Capbreton 2013, CC BY 4.0',
                     e0=331000, n0=6290000, lambert=True, nordung=3.22, null=0.316, hohl_ab=1.1, hohl_steil=0.15,      # Lippe laut riffwellen.py: in 8 von 9 Schnitten, ab 1,1 m Höhe. Keine auf der flachen Bank mit Iribarren 0,06, die kleinste mit Lippe hatte 0,23
                     ecke=(10700.0, 6100.0), vor=9000, nach=500, seite=3400, tief=150.0, fenster=(1000, 1350), fein=4.0,
                     faelle=((1.0, 1.6, 2.4), (10, 14), (270, 285, 300), (-0.9, 0.0, 0.9)), mitte=(1.6, 285, 0.0), aussen=700, start=9999, ende=0.4, anlauf=20,
                     innen=(1100, 450, 1700), streuung=(15, 0.087), kante='ufer', nord=6800, becken=13,      # nord: nur Linken bis hier, weiter oben fehlt dem Laser bis zu ein Drittel der Brandungszone
                    
                     stellen={'anfang': 0.15, 'mitte': 0.5, 'ende': 0.85}, groessen={'klein': (1.6, 14, 285, 0.0), 'mittel': (2.4, 14, 270, 0.9), 'gross': (1.6, 14, 300, 0.9)}),
    # Nullpunkt ist der Leuchtturm. Kein Riff, sondern ein flacher Sandhang neben dem Canyon: Bruchlinien mit nazare.py statt sektionen.py
    'nazare': dict(daten='daten/nazare', datei='nazare', quelle='Meeresboden: Instituto Hidrográfico, APA und IGP über EMODnet (Laser und Fächerlot 2011) und EMODnet Digital Bathymetry 2024, CC BY 4.0',
                   e0=492679, n0=4383859, meridian=-9, ecke=(-900.0, 250.0), vor=11000, nach=1600, seite=5500, tief=250.0, fenster=(2600, 3000),
                   faelle=((5.0, 6.5, 9.0), (14, 18), (285, 300, 315), (0.0,)), mitte=(6.5, 300, 0.0), fein=10.0),
    # Kein gemessener Boden, darum keine Rechnung: Weg, Höhe und Tempo der Welle stehen in nias.py. Nur die Riffkante ist gemessen
    'nias': dict(daten='daten/nias', datei='nias', quelle='Riffkante: Copernicus GLO-30 (Radar 2011 bis 2015). Eine Messung des Bodens gibt es nicht: Riff und Welle sind geschätzt', e0=357000, n0=61000, meridian=99),
    # Uluwatu: auch kein gemessener Boden. Die Bruchlinie steht in Satellitenbildern (bruchlinie.py), Weg, Höhe und Tempo der Welle in uluwatu.py. Südhalbkugel, darum zählt Nord hier negativ ab dem Äquator
    'uluwatu': dict(daten='daten/uluwatu', datei='uluwatu', quelle='Bruchlinie: Sentinel-2 (Copernicus, 16 Bilder 2019 bis 2026). Tempo, Höhe und Abfolge der Sektionen: aus Videos abgelesen. Eine Messung des Bodens gibt es nicht: Riff und Form der Welle sind geschätzt', e0=288000, n0=-976400, meridian=117),
}
NAME = os.environ.get('SPOT', 'saint-leu'); SPOT = SPOTS[NAME]; DATEN = os.path.join(WURZEL, SPOT['daten'])


# Umrechnung zwischen Länge/Breite und UTM (Krüger-Reihe, Nordhalbkugel). Saint-Leu hat seine eigene in boden.py
_a, _f = 6378137.0, 1 / 298.257222101; _n = _f / (2 - _f); _A = _a / (1 + _n) * (1 + _n ** 2 / 4 + _n ** 4 / 64); _e = 2 * math.sqrt(_n) / (1 + _n)
_AL = (_n / 2 - 2 * _n ** 2 / 3 + 5 * _n ** 3 / 16, 13 * _n ** 2 / 48 - 3 * _n ** 3 / 5, 61 * _n ** 3 / 240)
_BE = (_n / 2 - 2 * _n ** 2 / 3 + 37 * _n ** 3 / 96, _n ** 2 / 48 + _n ** 3 / 15, 17 * _n ** 3 / 480)
_DE = (2 * _n - 2 * _n ** 2 / 3 - 2 * _n ** 3, 7 * _n ** 2 / 3 - 8 * _n ** 3 / 5, 56 * _n ** 3 / 15)


_LE, _LN, _LC, _LY = 0.0818191910428158, 0.7256077650532670, 11754255.426, 12655612.050      # Lambert-93 (IGN): Exzentrizität, Exponent, Konstante, Nord des Pols


def nach_utm(lon, lat, s=None):
    """Grad nach Meter ab der Ecke des Spots, in UTM oder (Hossegor) in Lambert-93."""
    import numpy as np
    s = s or SPOT
    if s.get('lambert'): p = np.radians(lat); r = _LC * np.exp(-_LN * (np.arctanh(np.sin(p)) - _LE * np.arctanh(_LE * np.sin(p)))); g = _LN * np.radians(np.asarray(lon) - 3); return 700000 + r * np.sin(g) - s['e0'], _LY - r * np.cos(g) - s['n0']
    p, l = np.radians(lat), np.radians(np.asarray(lon) - s['meridian']); t = np.sinh(np.arctanh(np.sin(p)) - _e * np.arctanh(_e * np.sin(p)))
    xi, et = np.arctan2(t, np.cos(l)), np.arctanh(np.sin(l) / np.sqrt(1 + t * t)); E, N = et, xi
    for j, c in enumerate(_AL, 1): E = E + c * np.cos(2 * j * xi) * np.sinh(2 * j * et); N = N + c * np.sin(2 * j * xi) * np.cosh(2 * j * et)
    return 500000 + 0.9996 * _A * E - s['e0'], 0.9996 * _A * N - s['n0']


def nach_grad(E, N, s=None):
    """Meter ab der Ecke des Spots nach Länge und Breite."""
    import numpy as np
    s = s or SPOT
    if s.get('lambert'):
        x, y = np.asarray(E) + s['e0'] - 700000, _LY - np.asarray(N) - s['n0']; l = -np.log(np.hypot(x, y) / _LC) / _LN; p = np.arcsin(np.tanh(l))
        for _ in range(6): p = np.arcsin(np.tanh(l + _LE * np.arctanh(_LE * np.sin(p))))
        return np.degrees(np.arctan2(x, y) / _LN) + 3, np.degrees(p)
    et, xi = (np.asarray(E) + s['e0'] - 500000) / (0.9996 * _A), (np.asarray(N) + s['n0']) / (0.9996 * _A); u, v = xi, et
    for j, c in enumerate(_BE, 1): u = u - c * np.sin(2 * j * xi) * np.cosh(2 * j * et); v = v - c * np.cos(2 * j * xi) * np.sinh(2 * j * et)
    k = np.arcsin(np.sin(u) / np.cosh(v)); p = k
    for j, c in enumerate(_DE, 1): p = p + c * np.sin(2 * j * k)
    return np.degrees(np.arctan2(np.sinh(v), np.cos(u))) + s['meridian'], np.degrees(p)
