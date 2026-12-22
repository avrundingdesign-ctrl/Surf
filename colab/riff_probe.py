# Prüft riff.py an Fällen, deren Lösung man kennt: python colab/riff_probe.py
import math, os, sys
import numpy as np
sys.stdout.reconfigure(encoding='utf8'); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riff import rechnen, dispersion, bruchgrenze

bad = 0
def check(name, ok, info):
    global bad; print(('ok     ' if ok else 'FEHLER ') + f'{name}  ({info})', flush=True); bad += not ok

lin = dict(brechen=False, hoch=False)
# 1. Ebener Boden: Höhe bleibt, Tempo passt zur Theorie
for h0, T, dx in ((3.0, 12, 4.0), (10.0, 12, 5.0), (30.0, 16, 8.0)):
    k, c, _ = dispersion(np.array([h0]), T); nx = int(5 * 2 * math.pi / k[0] / dx); r = rechnen(np.full((nx, 8), h0), dx, T, 1.0, **lin)
    m = slice(nx // 5, 4 * nx // 5); v = (m.stop - 1 - m.start) * dx / (r['zeit'][m.stop - 1, 4] - r['zeit'][m.start, 4])
    check(f'Ebener Boden, {h0:.0f} m, {T} s', abs(v / c[0] - 1) < 0.015 and abs(r['H'][m] - 1).max() < 0.04, f'Tempo {v:.2f} statt {c[0]:.2f} m/s, Höhe {r["H"][m].min():.3f} bis {r["H"][m].max():.3f}')

# 2. Gerader Hang: Aufsteilen nach dem Energiefluss
T, dx = 14, 5.0; x = np.arange(260) * dx; h = np.maximum(25 - np.maximum(x - 200, 0) / 40, 2.5); r = rechnen(np.repeat(h[:, None], 8, 1), dx, T, 1.0, **lin)
_, _, cg = dispersion(h, T); th = np.sqrt(cg[0] / cg); q = (x > 250) & (h > 4); e = r['H'][q, 4] / th[q] - 1
check('Aufsteilen am Hang 1:40', abs(e).max() < 0.06, f'größte Abweichung {100 * abs(e).max():.1f} %, Höhe bei 4 m Tiefe {r["H"][q, 4][-1]:.2f} statt {th[q][-1]:.2f}')

# 3. Schräger Hang: Drehen nach Snellius
win = math.radians(25); nx, ny = 300, 420; X, Y = np.meshgrid(np.arange(nx) * dx, (np.arange(ny) - ny / 2) * dx, indexing='ij'); D = X * math.cos(win) + Y * math.sin(win)
h = np.clip(25 - (D - 550) / 40, 4, 25); r = rechnen(h, dx, T, 1.0, **lin); zx, zy = np.gradient(r['zeit'], dx); ist = np.arctan2(zy, zx) - win
_, c, cg = dispersion(h, T); soll = -np.arcsin(math.sin(win) * c / dispersion(np.array([25.0]), T)[1][0]); hs = np.sqrt(dispersion(np.array([25.0]), T)[2][0] / cg * math.cos(win) / np.cos(soll))
q = (abs(Y) < 150) & (h < 15) & (h > 5) & (X < 1350); e1 = np.degrees(abs(ist - soll)[q]); e2 = abs(r['H'] / hs - 1)[q]
check('Drehen am schrägen Hang', np.median(e1) < 1.0 and np.percentile(e1, 95) < 3, f'Winkel im Mittel {np.median(e1):.2f} Grad daneben, 95 % unter {np.percentile(e1, 95):.2f}')
check('Höhe am schrägen Hang', np.median(e2) < 0.04, f'im Mittel {100 * np.median(e2):.1f} % daneben')

# 4. Brechen auf einem Riff: danach pendelt sich die Höhe beim 0,4-Fachen der Tiefe ein
dx = 3.0; x = np.arange(420) * dx; h = np.maximum(15 - np.maximum(x - 150, 0) / 20, 2.0); r = rechnen(np.repeat(h[:, None], 8, 1), dx, 13, 2.0); H = r['H'][:, 4]; b = np.argmax(r['bruch'][:, 4])
check('Bricht auf dem Hang', 0 < b and abs(H[b] / h[b] / bruchgrenze(H[b], 13, 1 / 20) - 1) < 0.12, f'in {h[b]:.1f} m Tiefe mit {H[b]:.1f} m Höhe, Verhältnis {H[b] / h[b]:.2f}, Weggel sagt {bruchgrenze(H[b], 13, 1 / 20):.2f}')
check('Beruhigt sich auf dem Riff', abs(H[380] / 2.0 - 0.4) < 0.08, f'{H[380]:.2f} m auf 2 m Tiefe')
b3 = np.argmax(rechnen(np.repeat(h[:, None], 8, 1), dx, 13, 3.0)['bruch'][:, 4]); check('Größerer Swell bricht weiter draußen', 0 < b3 < b - 3, f'3 m Swell {(b - b3) * dx:.0f} m weiter draußen als 2 m')
sys.exit(1 if bad else 0)
