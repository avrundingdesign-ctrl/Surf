# Meeresboden und Strand von Pipeline (Oʻahu) aus den Messdaten zusammensetzen.
#   SPOT=pipeline python colab/boden_pipeline.py        liest daten/pipeline/ und schreibt daten/pipeline/boden.npz
#
# Quellen: Laserraster 2013 USACE NCMP Topobathy Lidar DEM, Oʻahu (NOAA/USACE, 1 m, September bis November 2013) und das
# Tiefenmodell CUDEM 1/9 Bogensekunde (NOAA NCEI 2021, etwa 3 m). Beide in Höhen über dem mittleren Meeresspiegel.
# Anders als in Saint-Leu gibt es zum Laserraster keine Angabe, wie weit der nächste Messpunkt weg ist. "gemessen" heißt
# hier also: Das Raster hat dort einen Wert. Sand, der im Herbst 2013 auf dem Riff lag, ist mitgemessen.
import glob, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from boden import MESS, GESCHAETZT, GROB, bilinear
from raster import geotiff
from spots import DATEN, NAME, nach_grad, nach_utm

SPOT_X, SPOT_Y = (900, 3300), (900, 3500)                              # feines Raster um den Spot, 1 m
GROSS = dict(x0=-2400, y0=-1600, nx=1500, ny=1900, dx=4)               # Rechengebiet, 4 m


def aus(karte, E, N):
    """Werte eines Rasters (geotiff) an den Stellen E, N."""
    a, lo, la, sx, sy = karte; x, y = nach_grad(E, N); i, j = (la - y) / sy - 0.5, (x - lo) / sx - 0.5; ok = (i >= 0) & (i < a.shape[0] - 1) & (j >= 0) & (j < a.shape[1] - 1)
    r = np.full(np.shape(E), np.nan, np.float32); r[ok] = bilinear(a, i[ok], j[ok]); return r


def laser(E, N):
    z = np.full(np.shape(E), np.nan, np.float32)
    for p in sorted(glob.glob(os.path.join(DATEN, 'laser', '*.tif'))): v = aus(geotiff(p), E, N); z = np.where(np.isfinite(z), z, v)
    return z


def schliessen(z, loch, start, runden=400):
    """Kleine Löcher glatt schließen wie boden.fuellen, rechnet aber nur an den Löchern selbst: Es sind viele, über die ganze Karte verstreut."""
    z = np.where(loch, start, z).astype(np.float64); i, j = np.nonzero(loch); rot = (i + j) % 2 == 0; teile = [(i[m], j[m]) for m in (rot, ~rot)]
    for _ in range(runden):
        weg = 0.0
        for a, b in teile:
            if len(a): r = 0.25 * (z[a + 1, b] + z[a - 1, b] + z[a, b + 1] + z[a, b - 1]) - z[a, b]; z[a, b] += 1.8 * r; weg = max(weg, float(abs(r).max()))
        if weg < 1e-4: break
    return z.astype(np.float32)


def bauen():
    probe = np.random.default_rng(1).uniform((-2400, -1600), (3600, 6000), (500, 2)); lo, la = nach_grad(*probe.T); e, n = nach_utm(lo, la); fehler = float(np.hypot(e - probe[:, 0], n - probe[:, 1]).max()); assert fehler < 0.01, fehler
    U, V = np.meshgrid(GROSS['x0'] + np.arange(GROSS['nx']) * GROSS['dx'], GROSS['y0'] + np.arange(GROSS['ny']) * GROSS['dx']); lo, la = nach_grad(U, V)
    modell = geotiff(glob.glob(os.path.join(DATEN, 'cudem', '*.tif'))[0], (lo.min() - 0.002, la.min() - 0.002, lo.max() + 0.002, la.max() + 0.002)); grob = aus(modell, U + 1.5, V + 1.5)
    X, Y = np.meshgrid(np.arange(*SPOT_X), np.arange(*SPOT_Y)); z = laser(X, Y); g = aus(modell, X, Y); d = (z - g)[np.isfinite(z) & np.isfinite(g) & (z < -1) & (z > -15)]; versatz, streu = float(np.median(d)), float(np.median(abs(d - np.median(d))))
    # Lücken im Laserraster: kleine glatt schließen, was am Rand offen ist, kommt aus dem Tiefenmodell
    loch = ~np.isfinite(z); weit = loch.copy()
    for _ in range(12): q = weit.copy(); q[1:] &= weit[:-1]; q[:-1] &= weit[1:]; q[:, 1:] &= weit[:, :-1]; q[:, :-1] &= weit[:, 1:]; weit = q          # nur was mehr als 24 m breit ist, bleibt
    for _ in range(16): q = weit.copy(); q[1:] |= weit[:-1]; q[:-1] |= weit[1:]; q[:, 1:] |= weit[:, :-1]; q[:, :-1] |= weit[:, 1:]; weit = q & loch
    rand = np.ones_like(loch); rand[1:-1, 1:-1] = False; weit |= rand & loch
    klein = loch & ~weit; zz = np.where(weit, g + versatz, z); zz = schliessen(zz, klein, g + versatz); h = np.where(weit, GROB, np.where(klein, GESCHAETZT, MESS)).astype(np.uint8)
    # Grobes Gebiet: Mittel über 4 x 4 Punkte des feinen Rasters, außen das Tiefenmodell, Übergang über 60 m
    n = GROSS['dx']; i0, j0 = (SPOT_Y[0] - GROSS['y0']) // n, (SPOT_X[0] - GROSS['x0']) // n; k, l = zz.shape[0] // n, zz.shape[1] // n; B = grob + versatz; H = np.full(B.shape, GROB, np.uint8); fein = zz.reshape(k, n, l, n).mean((1, 3))
    a, b = np.meshgrid(np.arange(k), np.arange(l), indexing='ij'); w = np.clip(np.minimum.reduce([a, k - 1 - a, b, l - 1 - b]) / 15, 0, 1); q = (slice(i0, i0 + k), slice(j0, j0 + l)); B[q] = fein * w + B[q] * (1 - w); H[q] = h.reshape(k, n, l, n).max((1, 3))
    bericht = dict(versatz=versatz, streuung=streu, lagefehler=fehler, luecken=int(klein.sum()), leer=int((~np.isfinite(B)).sum())); return zz, h, np.where(np.isfinite(B), B, 5.0).astype(np.float32), H, bericht


if __name__ == '__main__':
    assert NAME == 'pipeline', 'bitte mit SPOT=pipeline aufrufen'; sys.stdout.reconfigure(encoding='utf8'); zz, h, B, H, b = bauen()
    im = (zz < 0) & (zz > -12); print(f"Laser und Tiefenmodell unterscheiden sich um {b['versatz']:+.2f} m (Streuung {b['streuung']:.2f} m), Umrechnung auf {b['lagefehler'] * 1000:.1f} mm genau, {b['leer']} leere Punkte im Rechengebiet")
    print(f"Wasser bis 12 m: {100 * (h[im] == MESS).mean():.1f} % aus dem Laserraster, {100 * (h[im] == GESCHAETZT).mean():.1f} % kleine Lücken geschlossen, {100 * (h[im] == GROB).mean():.1f} % Tiefenmodell. Tiefste Stelle im Rechengebiet {B.min():.0f} m")
    np.savez_compressed(os.path.join(DATEN, 'boden.npz'), spot=zz.astype(np.float32), spot_h=h, spot_ecke=(SPOT_X[0], SPOT_Y[0]), gross=B, gross_h=H, gross_lage=[GROSS[k] for k in ('x0', 'y0', 'dx')], bericht=json.dumps(b)); print('geschrieben: boden.npz')
