# Strand, Häuser und Berge von Pipeline fürs Spiel: SPOT=pipeline python colab/landschaft_pipeline.py  ->  public/pipeline-land.bin
# Gleiches Format wie landschaft.py (Saint-Leu), aber andere Quellen.
#
# Gemessen: Geländehöhe, nah aus dem Laserraster (1 m), dann aus CUDEM (3 m), beide ohne Häuser und Bäume, fern aus
# Copernicus GLO-30 (30 m, mit Bäumen und Häusern). Von Hand kartiert: Umrisse der Häuser aus OpenStreetMap.
# Geschätzt: Haushöhen ohne Angabe in der Karte, alle Bäume, alle Farben, ab welcher Höhe die Düne bewachsen ist.
import glob, json, math, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boden import bilinear
from boden_pipeline import SPOT_X, SPOT_Y, aus
from landschaft import RINGE, SCHRITT
from raster import geotiff
from spots import DATEN, NAME, WURZEL, nach_grad, nach_utm

MITTE = (1910.0, 2090.0)                                       # Mittelpunkt des Netzes: im Wasser an der Riffspitze
VON, BIS = 25.0, 278.0                                         # Himmelsrichtungen in Grad: von Sunset Beach bis zur Kaʻena-Spitze
DUENE, BREIT = 3.6, 110.0                                      # Sand ist alles, was vom Wasser aus tiefer liegt als der Fuß der Düne, höchstens so weit. Gemessen ist die Form, geschätzt diese Grenze
# Farbe nach Höhenlage: Gärten am Strand, bewaldeter Hang, Hochfläche, oben Bergwald
STUFEN = [[0, [0.15, 0.185, 0.075]], [25, [0.11, 0.165, 0.055]], [90, [0.065, 0.125, 0.04]], [250, [0.12, 0.165, 0.065]], [500, [0.06, 0.115, 0.045]], [900, [0.045, 0.09, 0.04]], [1300, [0.05, 0.085, 0.045]]]


def haeuser(hoehe, rng):
    """Umrisse aus OpenStreetMap als Rechtecke: Ost, Nord, Länge, Breite, Drehung ab Nord, Höhe."""
    p = os.path.join(DATEN, 'osm', 'haeuser.json')
    if not os.path.exists(p): print('Keine Häuser: daten/pipeline/osm/haeuser.json fehlt'); return np.zeros((0, 6))
    o = []
    for w in json.load(open(p, encoding='utf8'))['elements']:
        g = w.get('geometry') or []
        if len(g) < 4: continue
        e, n = nach_utm(np.array([q['lon'] for q in g[:-1]]), np.array([q['lat'] for q in g[:-1]])); q = np.stack([n, e], 1); u = np.roll(q, -1, 0) - q; k = u[np.argmax((u ** 2).sum(1))]; k = k / np.hypot(*k)      # längste Wand gibt die Richtung
        a, b = q @ k, q @ np.array([-k[1], k[0]]); l, br = np.ptp(a), np.ptp(b); m = (a.max() + a.min()) / 2 * k + (b.max() + b.min()) / 2 * np.array([-k[1], k[0]])
        if br > l: l, br, k = br, l, np.array([-k[1], k[0]])
        if l < 4 or br < 3 or l > 70: continue
        t = w.get('tags', {}); zahl = lambda s: float(s.split()[0]) if s and s.split()[0].replace('.', '', 1).isdigit() else None; h, s = zahl(t.get('height')), zahl(t.get('building:levels'))
        o.append((m[1], m[0], l, br, math.atan2(k[1], k[0]), h or (3.1 * s if s else (3.2 if l * br < 90 else 5.2) + rng.uniform(0, 1.4))))
    return np.array(o)


def bauen():
    rng = np.random.default_rng(5); az = np.radians(np.arange(VON, BIS + 0.01, SCHRITT)); R, A = np.meshgrid(RINGE, az, indexing='ij'); E, N = MITTE[0] + R * np.sin(A), MITTE[1] + R * np.cos(A)
    kacheln = [geotiff(p) for p in sorted(glob.glob(os.path.join(DATEN, 'copernicus', '*.tif')))]; modell = geotiff(glob.glob(os.path.join(DATEN, 'cudem', '*.tif'))[0]); b = np.load(os.path.join(DATEN, 'boden.npz')); z = b['spot']
    def cop(e, n):
        r = np.full(np.shape(e), np.nan, np.float32)
        for k in kacheln: v = aus(k, e, n); r = np.where(np.isfinite(r), r, v)
        return np.nan_to_num(r, nan=0.0)
    fern = cop(E, N)
    for f in (0.99, 1.01): v = cop(MITTE[0] + R * f * np.sin(A), MITTE[1] + R * f * np.cos(A)); fern = np.where(R > 3000, np.maximum(fern, 0.5 * (fern + v)), fern)      # Grate nicht zwischen den Ringen verlieren
    def hoehe(e, n, weit=None):
        m = aus(modell, e, n); w = np.clip((9000 - np.hypot(e - MITTE[0], n - MITTE[1])) / 2000, 0, 1) if weit is not None else 1.0; r = np.where(np.isfinite(m), np.nan_to_num(m) * w + (0 if weit is None else weit) * (1 - w), 0 if weit is None else weit)
        innen = (e > SPOT_X[0] + 1) & (e < SPOT_X[1] - 2) & (n > SPOT_Y[0] + 1) & (n < SPOT_Y[1] - 2); return np.where(innen, bilinear(z, np.clip(n - SPOT_Y[0], 0, z.shape[0] - 2), np.clip(e - SPOT_X[0], 0, z.shape[1] - 2)), r)
    H = hoehe(E, N, fern); see = (H < 0) | (fern < 0.6) & (R > 9000); H = np.where(see, np.minimum(H, -0.5), H); H = np.clip(H, -3, None) - R * R * 0.87 / (2 * 6371000)      # Erdkrümmung mit Lichtbrechung
    # Abstand zum Meer in einem 4-m-Raster um den Spot
    X, Y = np.meshgrid(np.arange(600, 4600, 4.0), np.arange(400, 4600, 4.0)); g = hoehe(X, Y); d = np.where(g < 0.1, 0, 99).astype(np.int32)
    for _ in range(99): q = d.copy(); q[1:] = np.minimum(q[1:], d[:-1] + 1); q[:-1] = np.minimum(q[:-1], d[1:] + 1); q[:, 1:] = np.minimum(q[:, 1:], d[:, :-1] + 1); q[:, :-1] = np.minimum(q[:, :-1], d[:, 1:] + 1); d = q
    drin = lambda e, n: (e > 600) & (e < 4590) & (n > 400) & (n < 4590); uf = lambda e, n: np.where(drin(e, n), d[np.clip((n - 400) / 4, 0, d.shape[0] - 1).astype(int), np.clip((e - 600) / 4, 0, d.shape[1] - 1).astype(int)] * 4.0 * 0.8, 400.0)      # 0,8: gezählt wird über Ecken, die Küste läuft schräg
    sand = lambda e, n, h: (uf(e, n) < 14) | (uf(e, n) < BREIT) & (h < DUENE)
    haus = haeuser(hoehe, rng)
    if len(haus): haus = haus[drin(haus[:, 0], haus[:, 1]) & (uf(haus[:, 0], haus[:, 1]) > 12)]
    hz = hoehe(haus[:, 0], haus[:, 1]) if len(haus) else np.zeros(0)
    # Bäume: Palmen und Kasuarinen gleich hinter dem Sand, Gärten zwischen den Häusern, dichter Hang dahinter
    e, n = rng.uniform(700, 4400, 90000), rng.uniform(500, 4500, 90000); u, h = uf(e, n), hoehe(e, n); frei = np.ones(len(e), bool)
    for a in range(0, len(e), 4000): frei[a:a + 4000] = (np.hypot(e[a:a + 4000, None] - haus[None, :, 0], n[a:a + 4000, None] - haus[None, :, 1]) > haus[None, :, 2] * 0.5 + 2).all(1) if len(haus) else True
    nah = np.hypot(e - MITTE[0], n - MITTE[1]); vorn = (u < BREIT + 45); dichte = np.where(sand(e, n, h), 0, np.where(vorn, 0.45, np.where(h > 14, 0.16, 0.12))) * np.where(nah > 1500, 0.5, 1); ok = frei & (h > 1.5) & (rng.uniform(size=len(e)) < dichte); baum = np.stack([e, n], 1)[ok]; bz = h[ok]; bh = np.where(vorn[ok], rng.uniform(7, 15, len(baum)), rng.uniform(4, 11, len(baum)))
    ort = np.zeros(E.shape)
    for a in range(len(R)):
        if RINGE[a] < 2600 and len(haus): ort[a] = np.minimum((np.hypot(E[a][:, None] - haus[None, :, 0], N[a][:, None] - haus[None, :, 1]) < 45).sum(1) / 9, 1)
    return H, ort, np.where(sand(E, N, H), 5, 60), haus, hz, baum, bz, bh, dict(gipfel=float(H.max()))          # das Spiel färbt Abstände unter 8 m als Sand, ab 20 m nicht mehr


if __name__ == '__main__':
    assert NAME == 'pipeline', 'bitte mit SPOT=pipeline aufrufen'; sys.stdout.reconfigure(encoding='utf8'); H, ort, ufer, haus, hz, baum, bz, bh, info = bauen(); print(info, len(RINGE), 'Ringe x', H.shape[1], 'Richtungen,', len(haus), 'Häuser,', len(baum), 'Bäume')
    r = lambda a, k=1: np.round(np.asarray(a) * k).astype(np.int16); blob = [np.where(H < 3000, np.round(H * 10), 0).astype(np.int16).tobytes()]; haus = haus.reshape(-1, 6)
    blob += [np.stack([r(haus[:, 0] - MITTE[0], 4), r(haus[:, 1] - MITTE[1], 4), r(hz, 10), r(haus[:, 2], 10), r(haus[:, 3], 10), r(haus[:, 4], 1000), r(haus[:, 5], 10)], 1).tobytes(), np.stack([r(baum[:, 0] - MITTE[0], 4), r(baum[:, 1] - MITTE[1], 4), r(bz, 10), r(bh, 10)], 1).tobytes()]
    blob += [np.round(ort * 255).astype(np.uint8).tobytes(), np.clip(ufer, 0, 255).astype(np.uint8).tobytes()]
    k = json.dumps(dict(mitte=MITTE, von=VON, schritt=SCHRITT, ringe=[round(float(a), 1) for a in RINGE], richtungen=H.shape[1], haeuser=len(haus), baeume=len(baum), stufen=STUFEN, sand=5.0, quelle='Gelände: USACE/NOAA Laser 2013, NOAA NCEI CUDEM 2021 und Copernicus GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, bereitgestellt durch COPERNICUS, EU und ESA)' + ('. Häuser: © OpenStreetMap-Mitwirkende, ODbL' if len(haus) else '')), ensure_ascii=False).encode(); k += b' ' * (-(len(k) + 4) % 4)
    p = os.path.join(WURZEL, 'public', 'pipeline-land.bin'); open(p, 'wb').write(struct.pack('<I', len(k)) + k + b''.join(blob)); print(round(os.path.getsize(p) / 1e3), 'kB')
