# Meeresboden, Strand und Klippe von Nazaré aus den Messdaten zusammensetzen.
#   SPOT=nazare python colab/boden_nazare.py        liest daten/nazare/ und schreibt daten/nazare/boden.npz
#
# Quellen, die feinste gilt:
#   Laser      590_HR_Lidar_Centro, 2011, rund 11 x 14 m, Land und Wasser bis 7 bis 11 m Tiefe
#   Fächerlot  590_HR_Nazare, 2011, rund 22 x 29 m, Canyonkopf und Schelf bis 450 m nördlich des Leuchtturms
#   Modell     EMODnet-DTM 2024, rund 90 x 115 m, alles andere im Wasser
#   Copernicus GLO-30, Land, das der Laser nicht erreicht
# Die drei ersten zählen ab Kartennull. Das liegt an der portugiesischen Festlandküste 2,00 m unter dem mittleren
# Meeresspiegel (Instituto Hidrográfico). Hier sind alle Höhen über dem mittleren Meeresspiegel.
# Der Nullpunkt der Karte ist der Leuchtturm, Ost und Nord in Metern (UTM 29).
import json, os, struct, sys
import numpy as np
from scipy.ndimage import distance_transform_edt, map_coordinates
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from raster import geotiff
from spots import DATEN, NAME, nach_grad, nach_utm

NULL = 2.0                                                              # Kartennull unter dem mittleren Meeresspiegel, m
GROSS = dict(x0=-15000, y0=-9000, nx=1760, ny=1900, dx=10)              # Rechengebiet, 10 m
SPOT_X, SPOT_Y, FEIN = (-2400, 2000), (-1800, 4800), 5                  # feines Raster um den Spot, 5 m
LASER, LOT, MODELL, LAND = 0, 1, 2, 3                                   # Herkunft jedes Punkts


def emo(pfad, n, fenster):
    """Raster aus einer .emo-Datei (Länge; Breite; kleinste, größte, mittlere Tiefe ...), n = Punkte je Grad. Gibt Höhen ab Kartennull."""
    w, s, o, nn = fenster; a = np.full((round((nn - s) * n) + 1, round((o - w) * n) + 1), np.nan, np.float32); lage = None
    with open(pfad, 'rb') as f:
        for z in f:
            t = z.split(b';', 5)
            try: lo, la = float(t[0]), float(t[1])
            except ValueError: continue
            if not (w < lo < o and s < la < nn) or not t[4]: continue
            if lage is None: lage = ((lo * n) % 1, (la * n) % 1)          # die Gitterpunkte liegen nicht auf ganzen Schritten
            i, j = round((la - s) * n), round((lo - w) * n); a[i, j] = -float(t[4])
            if (n_ := (abs(((la * n) % 1) - lage[1]) % 1)) > 0.02 and n_ < 0.98: raise ValueError('Gitter passt nicht')
    return a, w + ((lage[0] - (w * n) % 1 + 0.5) % 1 - 0.5) / n, s + ((lage[1] - (s * n) % 1 + 0.5) % 1 - 0.5) / n, 1 / n


def tiff_roh(pfad):
    """Unkomprimiertes GeoTIFF des EMODnet-Dienstes, 32-Bit-Kommazahlen, Lage als Matrix."""
    d = open(pfad, 'rb').read(); e = '>' if d[:2] == b'MM' else '<'; o, = struct.unpack(e + 'I', d[4:8]); n, = struct.unpack(e + 'H', d[o:o + 2]); t = {}
    for i in range(n):
        g, ty, c = struct.unpack(e + 'HHI', d[o + 2 + i * 12:o + 10 + i * 12]); b, z = {3: (2, 'H'), 4: (4, 'I'), 12: (8, 'd')}.get(ty, (0, ''))
        if b: p = o + 10 + i * 12 if b * c <= 4 else struct.unpack(e + 'I', d[o + 10 + i * 12:o + 14 + i * 12])[0]; t[g] = struct.unpack(e + z * c, d[p:p + b * c])
    assert t[259][0] == 1; hh, bb = t[257][0], t[256][0]; kb, kh = t[322][0], t[323][0]; quer = -(-bb // kb); a = np.zeros((-(-hh // kh) * kh, quer * kb), np.float32); m = t[34264]      # in Kacheln abgelegt
    for i, (p, l) in enumerate(zip(t[324], t[325])): y, x = i // quer * kh, i % quer * kb; a[y:y + kh, x:x + kb] = np.frombuffer(d[p:p + l], e + 'f4').reshape(kh, kb)
    a = a[:hh, :bb]
    return a[::-1], m[3] + m[0] / 2, m[7] + m[5] * (a.shape[0] - 0.5), m[0]


def hol(karte, lo, la):
    """Wert zwischen den Gitterpunkten und Abstand zum Rand der Messung in Schritten. Lücken bis zwei Schritte werden überbrückt."""
    a, w, s, d = karte; leer = ~np.isfinite(a); weg, (ii, jj) = distance_transform_edt(leer, return_indices=True); b = a[ii, jj]; tief = distance_transform_edt(np.pad(weg <= 1.5, 1))[1:-1, 1:-1]
    p = [(la - s) / d, (lo - w) / d]; return map_coordinates(b, p, order=1, mode='nearest'), map_coordinates(tief, p, order=1, cval=0.0)


def bauen(X, Y, karten, cop):
    lo, la = nach_grad(X, Y); laser, lot, modell = karten
    z, _ = hol(modell, lo, la); g = z.copy(); her = np.full(X.shape, MODELL, np.uint8)
    c, cla, cso, sx, sy = cop; h = map_coordinates(np.nan_to_num(c), [(cso - la) / sy - 0.5, (lo - cla) / sx - 0.5], order=1, mode='nearest') + NULL
    # Land, wo der Laser fehlt: Copernicus. Im Wasser steht dort 0
    land = (h > NULL + 1.0) & (z > -3); z = np.where(land, h, z); her[land] = LAND
    b, r = hol(lot, lo, la); w = np.clip((r - 0.5) / 3, 0, 1); z = z * (1 - w) + b * w; her[w > 0.5] = LOT
    a, r = hol(laser, lo, la); w = np.clip((r - 0.5) / 3, 0, 1); z = z * (1 - w) + a * w; her[w > 0.5] = LASER
    return (z - NULL).astype(np.float32), her, (g - NULL)


if __name__ == '__main__':
    assert NAME == 'nazare', 'bitte mit SPOT=nazare aufrufen'; sys.stdout.reconfigure(encoding='utf8')
    laser = emo(os.path.join(DATEN, 'lidar', '590_HR_Lidar_Centro.emo'), 7680, (-9.13, 39.53, -9.03, 39.69)); lot = emo(os.path.join(DATEN, 'canyonkopf', '590_HR_Nazare.emo'), 3840, (-9.15, 39.56, -9.06, 39.63)); modell = tiff_roh(os.path.join(DATEN, 'emodnet', 'mean.tif'))
    cop = geotiff(os.path.join(DATEN, 'glo30.tif'), (-9.3, 39.5, -8.85, 39.72)); karten = (laser, lot, modell); print('Laser', np.isfinite(laser[0]).sum(), 'Fächerlot', np.isfinite(lot[0]).sum(), 'Punkte')
    ach = lambda g: np.meshgrid(g['x0'] + (np.arange(g['nx']) + 0.375) * g['dx'], g['y0'] + (np.arange(g['ny']) + 0.375) * g['dx'])            # 0,375: so liest saintleu.gelaende das Raster
    B, H, _ = bauen(*ach(GROSS), karten, cop); X, Y = np.meshgrid(np.arange(*SPOT_X, FEIN, float), np.arange(*SPOT_Y, FEIN, float)); z, h, roh = bauen(X, Y, karten, cop)
    b = dict(kartennull=NULL, leer=int((~np.isfinite(B)).sum()), herkunft=['Laser 2011', 'Fächerlot 2011', 'EMODnet-DTM 2024', 'Copernicus GLO-30'])
    for n, a, e in (('0 bis 10 m', 0, 10), ('10 bis 30 m', 10, 30)):
        for wo, m in (('bis 450 m nördlich', (Y > 0) & (Y < 450)), ('450 bis 3000 m nördlich', (Y >= 450) & (Y < 3000))): q = m & (z < -a) & (z > -e); print(f"Tiefe {n}, {wo} des Leuchtturms: " + ', '.join(f'{b["herkunft"][k]} {100 * (h[q] == k).mean():.0f} %' for k in range(4)))
    np.savez_compressed(os.path.join(DATEN, 'boden.npz'), spot=z, spot_h=h, spot_ecke=(SPOT_X[0], SPOT_Y[0]), spot_dx=FEIN, gross=B, gross_h=H, gross_lage=[GROSS[k] for k in ('x0', 'y0', 'dx')], bericht=json.dumps(b, ensure_ascii=False)); print('geschrieben: boden.npz, tiefste Stelle', round(float(B.min())), 'm, höchste', round(float(B.max())), 'm')
