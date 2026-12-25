# Aus den gerechneten Swells von Nazaré ablesen, wo die Linke bricht und wie sie läuft.
#   SPOT=nazare python colab/nazare.py          liest daten/nazare/swell/, schreibt daten/nazare/linien.json und zeigt eine Tabelle
#   SPOT=nazare python colab/nazare.py bild x.png H6.5_T14_R300_W+0.0     dazu eine Karte
#
# Anders als am Riff gibt es hier keine Kante. Der Swell kreuzt sich mit dem Teil, den der Canyon umlenkt, dadurch stehen mehrere Spitzen
# nebeneinander. Jede Spitze bricht zuerst in ihrer Mitte, von dort läuft der Bruch nach beiden Seiten. Die Linke läuft nach Norden, vom Felsen weg.
#
# Gerechnet: Bruchstelle, Ankunft, Höhe, Laufrichtung. Gesetzt sind die Glättung (mit der Wurzel der Größe gestreckt) und die Grenzen, bis wohin man fährt.
import json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import saintleu
from sektionen import weich, SCHRITT
from spots import DATEN, NAME
G = 9.81; MASS = 2.2                                                # Glättung gegenüber den anderen Spots: Wellen von 15 statt 3 m, Wurzel aus 5
SUED, NORD, INNEN, AUSSEN = -40, 1500, 60, 1700                     # Suchgebiet: Nord ab Leuchtturm, und so weit vor der 6-m-Linie
SCHNELL, KLEIN, KURZ = 22.0, 0.62, 60.0                             # schneller läuft kein Surfer am Kamm entlang, m/s. Ende der Fahrt: Anteil der größten Höhe. Kürzeste Fahrt, m


def grundlinie():
    """Eine glatte Linie von Süd nach Nord auf etwa 6 m Tiefe, von der aus nach außen gesucht wird."""
    d = np.load(os.path.join(DATEN, 'boden.npz')); z = d['spot']; x0, y0 = d['spot_ecke']; s = float(d['spot_dx']); n = np.arange(SUED, NORD + 1, SCHRITT); e = []
    for y in n: r = z[int((y - y0) / s)]; k = np.nonzero(r < -6)[0]; k = k[k * s + x0 < 100]; e.append(x0 + s * k.max() if len(k) else np.nan)
    e = np.array(e); ok = np.isfinite(e); return np.stack([weich(np.interp(n, n[ok], e[ok]), 90), n], 1)


def ablesen(d, linie):
    f0 = np.array([d['E'][1, 0] - d['E'][0, 0], d['N'][1, 0] - d['N'][0, 0]]) / d['dx']; q0 = np.array([d['E'][0, 1] - d['E'][0, 0], d['N'][0, 1] - d['N'][0, 0]]) / d['dx']; o = np.array([d['E'][0, 0], d['N'][0, 0]]); dx = d['dx']
    def hol(a, p):
        r = p - o; i = np.clip(r @ f0 / dx, 0, a.shape[0] - 1.01); j = np.clip(r @ q0 / dx, 0, a.shape[1] - 1.01); m, n = i.astype(int), j.astype(int); u, v = i - m, j - n
        return (a[m, n] * (1 - v) + a[m, n + 1] * v) * (1 - u) + (a[m + 1, n] * (1 - v) + a[m + 1, n + 1] * v) * u
    t = np.gradient(linie, axis=0); t /= np.hypot(*t.T)[:, None]; aussen = np.stack([-t[:, 1], t[:, 0]], 1); weg = np.arange(-INNEN, AUSSEN, 4.0); P = linie[:, None] + weg[None, :, None] * aussen[:, None]
    b = hol(d['bruch'].astype(float), P) > 0.5; ab = np.full(len(linie), np.nan)
    for i, r in enumerate(b):                                       # äußerste Stelle, die mit dem Bruch am Strand zusammenhängt (Lücken bis 60 m), Inseln davor zählen erst ab 40 m Länge
        k = np.nonzero(r)[0]
        if len(k): s = [q for q in np.split(k, np.nonzero(np.diff(k) > 15)[0] + 1) if len(q) >= 10]; ab[i] = weg[s[-1][-1]] if s else np.nan
    n = np.arange(len(ab)); ok = np.isfinite(ab); ab = np.interp(n, n[ok], ab[ok]); roh = ab.copy(); h = round(7 * MASS); ab = np.array([np.median(ab[max(0, i - h):i + h + 1]) for i in n]); ab = weich(ab, 14 * MASS); B = linie + ab[:, None] * aussen
    # Ankunft: Phase an der Bruchstelle, entlang der Linie entrollt
    w = np.exp(1j * 2 * math.pi / d['T'] * d['zeit']); z = hol(w.real, B) + 1j * hol(w.imag, B); zeit = weich(np.unwrap(np.angle(z)) * d['T'] / 2 / math.pi, 14 * MASS)
    H = weich(np.max([hol(d['H'], B + s * aussen) for s in (-20, 0, 20, 40, 60)], 0), 10 * MASS); h = np.maximum(hol(d['tiefe'], B), 1.0); ds = np.r_[0, np.hypot(*np.diff(B, axis=0).T)]
    gx, gy = np.gradient(w); kx, ky = (np.conj(w) * gx).imag, (np.conj(w) * gy).imag; k = [np.mean([hol(a, B + s * aussen) for s in (10, 40, 70, 100)], 0) for a in (kx, ky)]; v = weich(k[0], 24 * MASS)[:, None] * f0 + weich(k[1], 24 * MASS)[:, None] * q0
    lauf = np.degrees(np.unwrap(np.arctan2(v[:, 0], v[:, 1]))); c = np.sqrt(G * (weich(h, 10 * MASS) + 0.5 * H))
    # Tempo des Bruchs entlang des Kamms: Weg quer zur Laufrichtung geteilt durch die Zeit
    a = np.radians(lauf); links = np.stack([-np.cos(a), np.sin(a)], 1); quer = np.einsum('ij,ij->i', np.gradient(B, axis=0), links) / np.where(abs(np.gradient(zeit)) < 1e-3, 1e-3, np.gradient(zeit))
    return dict(ort=B, zeit=zeit, H=H, h=h, lauf=lauf, c=c, quer=quer, roh=roh, bogen=np.cumsum(ds), hol=hol)


def linke(r):
    """Alle Strecken, auf denen der Bruch nach Norden läuft: von einer Spitze (größte Höhe am Bruch) so weit, wie die Welle groß genug bleibt.
    Fahrbar ist darin das längste Stück, auf dem der Bruch nach links läuft und langsam genug ist."""
    t, H, n = r['zeit'], r['H'], len(r['zeit']); o = []; w = 25                                         # Spitzen liegen mindestens 100 m auseinander
    for a in [i for i in range(n) if H[i] >= H[max(0, i - w):i + w + 1].max() - 1e-9 and H[i] > 0.6 * H.max()]:
        e = a
        while e + 1 < n and H[e + 1] > KLEIN * H[a]: e += 1
        a0 = a
        while a0 > 0 and H[a0 - 1] > 0.9 * H[a]: a0 -= 1                                             # die Spitze selbst ist breit, los geht es auf ihrer Nordhälfte oder etwas davor
        gut = (r['quer'][a0:e + 1] > 0) & (r['quer'][a0:e + 1] < SCHNELL); k = np.nonzero(gut)[0]
        if not len(k): continue
        q = max(np.split(k, np.nonzero(np.diff(k) > 6)[0] + 1), key=len); s, z = a0 + int(q[0]), a0 + int(q[-1]); dauer = float(t[z] - t[s])
        if z - s < 8 or dauer < 4: continue
        kamm = float(np.sum(np.clip(r['quer'][s:z], 0, 40) * np.maximum(np.diff(t[s:z + 1]), 0)))
        if kamm < KURZ or any(abs(v['i'][0] - s) < 6 for v in o): continue
        o.append(dict(spitze=[round(float(v)) for v in r['ort'][a]], start=[round(float(v)) for v in r['ort'][s]], ende=[round(float(v)) for v in r['ort'][z]], i=(s, z), H=round(float(H[s:z].max()), 1), Hmittel=round(float(H[s:z].mean()), 1), Hende=round(float(H[z]), 1), tiefe=round(float(r['h'][s])), dauer=round(dauer, 1), laenge=round(kamm), quer=round(kamm / dauer, 1), c=round(float(r['c'][s:z].mean()), 1), lauf=round(float(r['lauf'][s:z].mean()))))
    return o


if __name__ == '__main__':
    assert NAME == 'nazare', 'bitte mit SPOT=nazare aufrufen'; import glob; sys.stdout.reconfigure(encoding='utf8'); l = grundlinie(); alle = []
    bild = sys.argv[2:] if len(sys.argv) > 3 and sys.argv[1] == 'bild' else None
    for p in sorted(glob.glob(os.path.join(DATEN, 'swell', '*.npz'))):
        n = os.path.basename(p)[:-4]
        if bild and n != bild[1]: continue
        d = saintleu.laden(p); r = ablesen(d, l); f = linke(r); print(f'\n{n}: größte Welle am Bruch {r["H"].max():.1f} m bei Nord {r["ort"][r["H"].argmax()][1]:.0f}')
        for q in f: print(f"  Linke ab {q['start']} (Spitze Nord {q['spitze'][1]}) bis {q['ende']}: {q['H']:.1f} m hoch in {q['tiefe']} m Tiefe, {q['laenge']} m am Kamm in {q['dauer']:.0f} s = {q['quer']} m/s, Welle {q['c']} m/s nach {q['lauf']}°")
        alle.append(dict(name=n, linken=f))
        if bild:
            import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as m; g, a = m.subplots(1, 2, figsize=(20, 10)); i = a[0].pcolormesh(d['E'], d['N'], d['H'], cmap='turbo'); g.colorbar(i, ax=a[0]); a[0].contour(d['E'], d['N'], d['tiefe'], levels=[0, 6, 10, 15, 20, 30], colors='w', linewidths=.7); a[0].contour(d['E'], d['N'], d['bruch'].astype(float), levels=[.5], colors='m', linewidths=1)
            a[0].contour(d['E'], d['N'], np.cos(2 * math.pi * d['zeit'] / d['T']), levels=[.96], colors='k', linewidths=.5); a[0].plot(*r['ort'].T, 'w-', lw=2); [a[0].plot(*r['ort'][slice(*q['i'])].T, 'r-', lw=4) for q in f]; a[0].plot(0, 0, 'r*', ms=14); a[0].set_xlim(-2000, 400); a[0].set_ylim(-400, 1600); a[0].set_title(n)
            y = r['ort'][:, 1]; a[1].plot(y, r['zeit'] - r['zeit'].min(), label='Ankunft s'); a[1].plot(y, r['H'], label='Höhe m'); a[1].plot(y, np.clip(r['quer'], -40, 40), label='Tempo am Kamm m/s'); a[1].grid(); a[1].legend(); g.tight_layout(); g.savefig(bild[0], dpi=55)
    if not bild: json.dump([dict(a, linken=[{k: v for k, v in q.items() if k != 'i'} for q in a['linken']]) for a in alle], open(os.path.join(DATEN, 'linien.json'), 'w'), ensure_ascii=False)
