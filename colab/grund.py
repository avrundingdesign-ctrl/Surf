# Schneidet den gemessenen Meeresboden rund um die Welle aus und legt ihn für das Tauchen ab: SPOT=pipeline daten/venv/bin/python -I colab/grund.py  ->  public/pipeline-grund.bin
# Braucht daten/pipeline/boden.npz (colab/boden_pipeline.py). Nichts daran ist geglättet oder geschätzt, nur von 1 m auf 2 m gemittelt.
# Aufbau: 4 Byte Länge, Kopf als JSON (ecke: Ost und Nord der Mitte des ersten Punkts, netz, nx, ny), dann nx * ny Höhen über Mittelwasser in cm (Int16), Zeilen nach Norden.
# BODEN=/pfad/boden.npz nimmt eine andere Datei
import json, math, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from spots import DATEN, SPOT, WURZEL

d = np.load(os.environ.get('BODEN') or os.path.join(DATEN, 'boden.npz')); z = d['spot']; e0, n0 = [int(v) for v in d['spot_ecke']]; P = []
for s in json.load(open(os.path.join(WURZEL, 'public', SPOT['datei'] + '.json')))['swells']:
    for (e, n), l in zip(s['ort'], s['lauf']): a = math.radians(l); P += [(e + math.sin(a) * w + math.cos(a) * q, n + math.cos(a) * w - math.sin(a) * q) for w in (-110, 90) for q in (-60, 60)]      # so weit kommt man paddelnd, dazu ein Stück am Kamm entlang
(a, b), (c, e) = np.floor(np.min(P, 0) / 2) * 2, np.ceil(np.max(P, 0) / 2) * 2; a, b = max(a, e0), max(b, n0); nx, ny = int((c - a) / 2), int((e - b) / 2); i, j = int(b - n0), int(a - e0)
h = z[i:i + 2 * ny, j:j + 2 * nx].reshape(ny, 2, nx, 2).mean((1, 3)); assert h.shape == (ny, nx) and np.isfinite(h).all(); k = json.dumps(dict(ecke=[a + 0.5, b + 0.5], netz=2, nx=nx, ny=ny)).encode(); k += b' ' * (-(len(k) + 4) % 4)
p = os.path.join(WURZEL, 'public', SPOT['datei'] + '-grund.bin'); open(p, 'wb').write(struct.pack('<I', len(k)) + k + np.round(h.clip(-60, 60) * 100).astype('<i2').tobytes()); print(nx, 'x', ny, 'Punkte', os.path.getsize(p) // 1000, 'kB, Höhen', h.min().round(1), 'bis', h.max().round(1), 'm')
