# Vorschaubilder als GIF
from PIL import Image as Bild


def mix(a, b, t): return np.asarray(a, np.float32) * (1 - t[..., None]) + np.asarray(b, np.float32) * t[..., None]


def gif(path, frames, ms=50): frames[0].save(path, save_all=True, append_images=frames[1:], duration=ms, loop=0); return path


def gif2d(r, path='welle_2d.gif', von=-2.2, bis=2.6):
    """Querschnitt, die Kamera fährt mit der Welle mit."""
    n = r['n']; h = r['hit'] or float(r['t'][-1]) - bis; out = []; y0 = int((1 - SEKTION[r['name']]['depth'] - 0.1) * n); tops = []
    for f in r['f']: c = np.nonzero(f[:, int(1.15 * n)] > 128)[0]; tops.append(c.max() if len(c) else 0)
    i0, i1 = [int(np.argmin(abs(r['t'] - (h + d)))) for d in (von, bis)]; path_x = np.polyval(np.polyfit(r['t'][i0:i1], tops[i0:i1], 2), r['t'])
    for i in range(i0, i1, 2):
        a = int(np.clip(path_x[i] - 2.3 * n, 0, r['f'].shape[1] - int(3.5 * n))); f = r['f'][i][a:a + int(3.5 * n), y0:int(1.95 * n)].T[::-1].astype(np.float32) / 255
        t = np.clip((f - 0.5) * 6 + 0.5, 0, 1); deep = np.linspace(0, 1, f.shape[0])[:, None] * np.ones_like(f)
        im = mix((214, 226, 236), (0, 0, 0), 0 * f) * (1 - t[..., None]) + mix((70, 178, 170), (8, 62, 88), np.clip(deep * 1.3 - 0.2, 0, 1)) * t[..., None]
        out.append(Bild.fromarray(im.clip(0, 255).astype(np.uint8)).resize((960, int(960 * f.shape[0] / f.shape[1])), Bild.BICUBIC))
    return gif(path, out)


def gif3d(d, path='weisswasser_3d.gif', tilt=0.38, up=3):
    """Blick vom Strand schräg von oben auf die brechende Welle. Das Stück wird zur Seite hin wiederholt."""
    out = []; nx, ny, nz = d['f'].shape[1:]; low = (1 - d['y0']) * d['n'] + 1; high = ny + tilt * nx * 0.75
    rows = int((high - low) * up); py = high - (np.arange(rows) + 0.5) / up
    for f, fo in zip(d['f'][::2], d['foam'][::2]):
        v = f.astype(np.float32); v = 0.5 * v + 0.25 * (np.roll(v, 1, 2) + np.roll(v, -1, 2)); G = np.stack([-np.gradient(v, axis=0), -np.gradient(v, axis=1), -0.5 * (np.roll(v, -1, 2) - np.roll(v, 1, 2))])
        nrm = np.zeros((3, rows, nz), np.float32); white = np.zeros((rows, nz), np.float32); todo = np.ones((rows, nz), bool); Z = np.arange(nz)[None]
        for q in range(2 * nx - 1):                                    # Sehstrahl: von vorn oben schräg nach hinten unten
            i = nx - 1 - q // 2; j = np.round(py - tilt * q / 2).astype(int); ok = (j >= 0) & (j < ny); J = np.clip(j, 0, ny - 1)
            new = (v[i][J] > 128) & ok[:, None] & todo
            if new.any(): nrm[:, new] = G[:, i][:, J][:, new]; white[new] = fo[i][J][new] / 255.0; todo &= ~new
        nrm /= np.sqrt((nrm ** 2).sum(0)) + 1e-6; li = np.clip(0.50 * nrm[0] + 0.75 * nrm[1] + 0.42 * nrm[2], 0, 1)
        im = mix(mix((8, 66, 92), (96, 200, 188), li), mix((140, 164, 182), (255, 255, 255), li), np.clip(white * 1.6, 0, 1)); im[todo] = (206, 220, 232); im = np.tile(im, (1, 3, 1))
        out.append(Bild.fromarray(im.clip(0, 255).astype(np.uint8)).resize((960, int(960 * rows / up / (3 * nz))), Bild.BICUBIC))
    return gif(path, out)
