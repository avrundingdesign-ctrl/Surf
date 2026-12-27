# Die Erde für die Wellenauswahl: daten/venv/bin/python -I colab/erde.py  ->  public/erde.webp, public/erde-kueste.webp und tests/erde-land.bin
#
# Rohdaten in daten/erde/, beide frei (heruntergeladen am 27.12.2026):
#   blue-marble/world.topo.bathy.200407.3x5400x2700.jpg   NASA Blue Marble Next Generation, Juli 2004, mit Geländeschatten und Meerestiefen (R. Stöckli, NASA Earth Observatory)
#     https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x5400x2700.jpg
#   natural-earth/ne_50m_land.geojson                     Umrisse der Kontinente, Natural Earth 1:50 Mio., gemeinfrei
#     https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson
#
# Aus dem Bild: Land und Relief des Meeresbodens. Angepasst: alle Farben. Das Meer hat die Farben des Spiels (tiefes Petrol, flach heller), das Land ist ruhiger und heller als im Original.
# erde-kueste.webp ist der Abstand zur Küste (Mitte = Küstenlinie, heller = Land). Damit bleibt die Küste im Shader auch beim Anflug scharf, und nur das Meer glitzert.
# erde-land.bin: Land oder Wasser auf 0,1 Grad, gepackt, nur für tests/welt.mjs.
import json, os, zlib
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); DATEN = os.path.join(WURZEL, 'daten', 'erde')
W, H = 4096, 2048
REICHT = 6.0                                                   # so weit reicht der Abstand zur Küste in erde-kueste.webp, Pixel (ein Pixel sind am Äquator 9,8 km)
TIEFE = [(0.00, '041a22'), (0.15, '06242e'), (0.40, '0a343f'), (0.65, '0f4751'), (0.85, '155860'), (1.00, '1e6d73')]      # Farbe des Meeres von der Tiefsee bis zum Schelf


def land(b, h):
    """Maske der Kontinente, gerastert aus den Umrissen: 1 = Land."""
    m = Image.new('L', (b, h), 0); z = ImageDraw.Draw(m)
    for f in json.load(open(os.path.join(DATEN, 'natural-earth', 'ne_50m_land.geojson'), encoding='utf8'))['features']:
        g = f['geometry']
        for flaeche in [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']:
            for i, ring in enumerate(flaeche): z.polygon([((x + 180) / 360 * b - 0.5, (90 - y) / 180 * h - 0.5) for x, y in ring], fill=0 if i else 255)
    return np.asarray(m) > 127


def fuelle(bild, gut):
    """Farbe des nächsten guten Pixels überall dort, wo keins ist: Land läuft unter die Küste, Meer ebenso."""
    i = nd.distance_transform_edt(~gut, return_distances=False, return_indices=True); return bild[i[0], i[1]]


def verlauf(x, stufen):
    f = np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for _, c in stufen], np.float32); return np.stack([np.interp(x, [s for s, _ in stufen], f[:, k]) for k in range(3)], -1).astype(np.float32)


def weich(a, s): return nd.gaussian_filter(a, (s, s, 0) if a.ndim == 3 else s, mode=['nearest', 'wrap', 'nearest'][:a.ndim])


# Küste: Abstand mit Vorzeichen auf dem doppelt so feinen Netz, danach gemittelt. Rand links und rechts gehört zusammen
fein = land(2 * W, 2 * H); roh = np.asarray(Image.open(os.path.join(DATEN, 'blue-marble', 'world.topo.bathy.200407.3x5400x2700.jpg')).convert('RGB').resize((W, H), Image.LANCZOS), np.float32); hell = roh.mean(-1)
# Das Schelfeis der Antarktis fehlt in den Umrissen, im Bild ist es weiß. Hier zählt es als Land
sued = nd.binary_opening(hell > 150, iterations=2); sued[:int(H * 150 / 180)] = False; fein |= np.repeat(np.repeat(sued, 2, 0), 2, 1); rand = 32; m = np.pad(fein, ((0, 0), (rand, rand)), mode='wrap')
d = (nd.distance_transform_edt(m).astype(np.float32) - nd.distance_transform_edt(~m).astype(np.float32))[:, rand:-rand] / 2; del m
d = d.reshape(H, 2, W, 2).mean((1, 3)); ist = d > 0
Image.fromarray(np.clip(127.5 + 127.5 * d / REICHT, 0, 255).round().astype(np.uint8)).save(os.path.join(WURZEL, 'public', 'erde-kueste.webp'), quality=88, method=6)

blau = roh[..., 2] - 0.5 * (roh[..., 0] + roh[..., 1])

# Meer: wie hell das Bild dort ist, sagt, wie tief es ist (Tiefsee fast schwarz, Schelf blau). Eis und Flachriffe fallen heraus
see = ~ist & (d < -0.8) & (blau > 4) & (hell < 110); t = fuelle(np.clip((roh[..., 2] - 14) / 118, 0, 1), see)
t = 0.72 * weich(t, 1.1) + 0.28 * weich(t, 6); t = np.clip(t, 0, 1) ** 0.86
meer = verlauf(t, TIEFE)

# Land: heller in den Tiefen (die Wälder sind im Original fast schwarz), etwas weniger bunt, eine Spur wärmer, Eis nicht reinweiß
gut = ist & (d > 0.8) & ~((blau > 6) & (hell < 60)); l = fuelle(roh, gut) / 255
l = 0.55 * l + 0.45 * weich(l, 0.9); g = l.mean(-1, keepdims=True); l = g + (l - g) * 0.80
l = l ** 0.78 * np.array([1.0, 0.985, 0.93], np.float32); eis = np.clip((g - 0.72) / 0.2, 0, 1); l = l * (1 - eis) + eis * np.array([0.87, 0.90, 0.90], np.float32) * (0.35 + 0.65 * g)
see2 = ist & (((hell < 26) & (blau > -6)) | ((blau > 8) & (hell < 70))); l[nd.binary_opening(see2, iterations=1)] = np.array([0x0d, 0x3f, 0x4b]) / 255      # die großen Seen sind im Original schwarz

aus = np.where(ist[..., None], np.clip(l, 0, 1) * 255, meer); ziel = os.path.join(WURZEL, 'public', 'erde.webp')
Image.fromarray(aus.round().astype(np.uint8)).save(ziel, quality=84, method=6)
open(os.path.join(WURZEL, 'tests', 'erde-land.bin'), 'wb').write(zlib.compress(np.packbits(land(3600, 1800)).tobytes(), 9))
for n in ('public/erde.webp', 'public/erde-kueste.webp', 'tests/erde-land.bin'): print(n, round(os.path.getsize(os.path.join(WURZEL, n)) / 1024), 'KB')
