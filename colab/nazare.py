# Aus den gerechneten Swells von Nazaré ablesen, wo die Linke und die Rechte brechen und wie sie laufen.
#   SPOT=nazare python colab/nazare.py          liest daten/nazare/swell/, schreibt daten/nazare/linien.json und zeigt eine Tabelle
#   SPOT=nazare python colab/nazare.py bild x.png H6.5_T14_R300_W+0.0     dazu eine Karte
#   SPOT=nazare python colab/nazare.py spiel       schreibt die ausgesuchten Wellen nach public/nazare.json, je Größe eine Linke und eine Rechte
#
# Anders als am Riff gibt es hier keine Kante. Der Swell kreuzt sich mit dem Teil, den der Canyon umlenkt, dadurch stehen mehrere Spitzen
# nebeneinander. Jede Spitze bricht zuerst in ihrer Mitte, von dort läuft der Bruch nach beiden Seiten. Die Linke läuft nach Norden, vom Felsen weg,
# die Rechte nach Süden, auf die Landspitze mit dem Leuchtturm zu. Auch sie steht als Linke in der Datei (unter rechte, mit seite: -1), das Spiel spiegelt das Bild.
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


def andersherum(r):
    """Dieselbe Bruchlinie von Nord nach Süd gelesen: Damit ist die Rechte für alles Weitere eine Linke. Ort und Laufrichtung bleiben die echten."""
    return dict(r, quer=-r['quer'][::-1], bogen=r['bogen'][-1] - r['bogen'][::-1], **{k: r[k][::-1] for k in ('ort', 'zeit', 'H', 'h', 'lauf', 'c', 'roh')})


def zum_fels(ort):
    """Abstand jeder Stelle zu den Felsen der Landspitze und des Strands daneben, m. Fels ist, was im Raster höher als 1 m unter dem Meer liegt."""
    d = np.load(os.path.join(DATEN, 'boden.npz')); z = d['spot']; x0, y0 = d['spot_ecke']; s = float(d['spot_dx']); j, i = np.nonzero(z > -1); p = np.stack([i * s + x0, j * s + y0], 1); p = p[(abs(p[:, 1]) < 700) & (p[:, 0] < 400)]
    return np.array([np.hypot(*(p - o).T).min() for o in ort])


def linke(r, klein=KLEIN):
    """Alle Strecken, auf denen der Bruch nach Norden läuft: von einer Spitze (größte Höhe am Bruch) so weit, wie die Welle groß genug bleibt.
    Fahrbar ist darin das längste Stück, auf dem der Bruch nach links läuft und langsam genug ist."""
    t, H, n = r['zeit'], r['H'], len(r['zeit']); o = []; w = 25                                         # Spitzen liegen mindestens 100 m auseinander
    for a in [i for i in range(n) if H[i] >= H[max(0, i - w):i + w + 1].max() - 1e-9 and H[i] > 0.6 * H.max()]:
        e = a
        while e + 1 < n and H[e + 1] > klein * H[a]: e += 1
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


# Die drei Größen fürs Spiel: Swell, welche Linke (Nord der Spitze) und die gewünschte Wand in m. Die gerechnete Höhe H ist die der Wellentheorie (Tal bis Kamm),
# die Wand im Spiel ist wie an den anderen Spots 1,15-mal so hoch. Der Rest bis zum glatten Wunschwert steht als "passung" in der Datei.
WAHL = [('H6.5_T18_R285_W+0.0', 338, 12.0), ('H9.0_T14_R285_W+0.0', 13, 15.0), ('H9.0_T18_R315_W+0.0', 247, 20.0)]
# Die Rechten dazu, gemeint ist hier der Nordwert des Starts. Sie laufen vor der Landspitze entlang und enden FREI Meter vor dem Fels, auch wenn sie dahinter noch weiter brächen.
# Dafür dürfen sie am Ende kleiner sein als die Linken (Anteil der größten Höhe). Bei 12 m ist der gerechnete Swell größer als die Welle im Spiel, siehe passung
WAHL_RECHTS = [('H9.0_T18_R300_W+0.0', 128, 12.0), ('H9.0_T14_R285_W+0.0', 0, 15.0), ('H9.0_T18_R285_W+0.0', -9, 20.0)]
FREI, KLEIN_RECHTS = 62.0, 0.5
WAND, NETZ, PEEL = 1.15, 2.0, 5.2                                   # wie in sektionen.py


def fuers_spiel(r, q, wand):
    """Eine Linke als Tabelle entlang des Kamms, alle NETZ Meter. Vor dem Start hängt nichts an: Den Anlauf auf dem noch glatten Swell macht das Spiel."""
    s, e = q['i']; v = np.clip(weich(np.clip(r['quer'], 0, 40), 12)[s:e + 1], 3, 20); dt = np.maximum(np.diff(r['zeit'][s:e + 1]), 0.02); y = np.r_[0, np.cumsum(dt * 0.5 * (v[1:] + v[:-1]))]; Y = np.arange(0, y[-1], NETZ); hol = lambda a: np.interp(Y, y, a[s:e + 1])
    H, h = hol(r['H']), hol(r['h']); f = wand / (WAND * H.max()); E, N, L, V = hol(r['ort'][:, 0]), hol(r['ort'][:, 1]), hol(r['lauf']), np.interp(Y, y, v)
    d = np.load(os.path.join(DATEN, 'boden.npz')); x0, y0 = d['spot_ecke']; dx = float(d['spot_dx']); her = d['spot_h'][((N - y0) / dx).astype(int), ((E - x0) / dx).astype(int)]
    ab = np.interp(np.arange(10), [0, 9], [0, len(Y) - 1]).astype(int); k5 = slice(None, None, 5)
    return dict(wand=wand, passung=round(float(f), 3), k=[round(float(a), 3) for a in PEEL / V], ort=[[round(float(a)), round(float(b))] for a, b in zip(E[k5], N[k5])], lauf=[round(float(a)) for a in L[k5]], hoehe_wand=[round(float(a), 1) for a in (WAND * f * H)[k5]], tiefe=[round(float(a), 1) for a in h[k5]],
                boden=dict(laser=round(float((her == 0).mean()), 2), faecherlot=round(float((her == 1).mean()), 2), modell=round(float((her >= 2).mean()), 2)), c=round(float(np.interp(Y, y, r['c'][s:e + 1]).mean()), 1), dauer=round(float(dt.sum()), 1), laenge=round(float(Y[-1])))


def zeige(d, r, q, wand, n, l, o, **mehr):
    f = fuers_spiel(r, q, wand)
    if mehr: E, N = np.array(f['ort'], float).T; mehr['fels'] = [round(float(a)) for a in zum_fels(np.stack([E, N], 1))]
    o.append(dict(hoehe=float(d['H0']), periode=int(d['T']), richtung=int(d['richtung']), stand=float(d['stand']), **f, **mehr)); v = PEEL / np.array(f['k']); g = np.hypot(v, f['c'])
    print(f"{wand:.0f} m Wand aus {n}: ab {f['ort'][0]} bis {f['ort'][-1]}, {f['laenge']} m am Kamm in {f['dauer']} s, Bruch {v.min():.1f} bis {v.max():.1f} m/s, über Grund {3.6 * g.min():.0f} bis {3.6 * g.max():.0f} km/h, Wand {f['hoehe_wand'][0]} bis {f['hoehe_wand'][-1]} m, Passung {f['passung']}, Boden {f['boden']}")


def schreibe_spiel(l):
    o, rechte = [], []
    for n, nord, wand in WAHL:
        d = saintleu.laden(os.path.join(DATEN, 'swell', n + '.npz')); r = ablesen(d, l); q = min(linke(r), key=lambda q: abs(q['spitze'][1] - nord)); assert abs(q['spitze'][1] - nord) < 30, (n, q['spitze'])
        zeige(d, r, q, wand, n, l, o)
    for n, nord, wand in WAHL_RECHTS:
        d = saintleu.laden(os.path.join(DATEN, 'swell', n + '.npz')); r = andersherum(ablesen(d, l)); q = min(linke(r, KLEIN_RECHTS), key=lambda q: abs(q['start'][1] - nord)); assert abs(q['start'][1] - nord) < 15, (n, q['start'])
        s, e = q['i']; nah = zum_fels(r['ort'][s:e + 1]); k = np.nonzero(nah < FREI)[0]; q['i'] = (s, s + int(k[0]) if len(k) else e); zeige(d, r, q, wand, n, l, rechte, seite=-1)
    json.dump(dict(quelle=saintleu.SPOT['quelle'], netz=NETZ, swells=o, rechte=rechte), open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'nazare.json'), 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    assert NAME == 'nazare', 'bitte mit SPOT=nazare aufrufen'; import glob; sys.stdout.reconfigure(encoding='utf8'); l = grundlinie(); alle = []
    if sys.argv[1:] == ['spiel']: schreibe_spiel(l); sys.exit()
    bild = sys.argv[2:] if len(sys.argv) > 3 and sys.argv[1] == 'bild' else None
    for p in sorted(glob.glob(os.path.join(DATEN, 'swell', '*.npz'))):
        n = os.path.basename(p)[:-4]
        if bild and n != bild[1]: continue
        d = saintleu.laden(p); r = ablesen(d, l); f = linke(r); g0 = linke(andersherum(r), KLEIN_RECHTS); print(f'\n{n}: größte Welle am Bruch {r["H"].max():.1f} m bei Nord {r["ort"][r["H"].argmax()][1]:.0f}')
        for q in f: print(f"  Linke ab {q['start']} (Spitze Nord {q['spitze'][1]}) bis {q['ende']}: {q['H']:.1f} m hoch in {q['tiefe']} m Tiefe, {q['laenge']} m am Kamm in {q['dauer']:.0f} s = {q['quer']} m/s, Welle {q['c']} m/s nach {q['lauf']}°")
        for q in g0: print(f"  Rechte ab {q['start']} (Spitze Nord {q['spitze'][1]}) bis {q['ende']}: {q['H']:.1f} m hoch in {q['tiefe']} m Tiefe, {q['laenge']} m am Kamm in {q['dauer']:.0f} s = {q['quer']} m/s, Welle {q['c']} m/s nach {q['lauf']}°")
        alle.append(dict(name=n, linken=f, rechten=g0))
        if bild:
            import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as m; g, a = m.subplots(1, 2, figsize=(20, 10)); i = a[0].pcolormesh(d['E'], d['N'], d['H'], cmap='turbo'); g.colorbar(i, ax=a[0]); a[0].contour(d['E'], d['N'], d['tiefe'], levels=[0, 6, 10, 15, 20, 30], colors='w', linewidths=.7); a[0].contour(d['E'], d['N'], d['bruch'].astype(float), levels=[.5], colors='m', linewidths=1)
            a[0].contour(d['E'], d['N'], np.cos(2 * math.pi * d['zeit'] / d['T']), levels=[.96], colors='k', linewidths=.5); a[0].plot(*r['ort'].T, 'w-', lw=2); [a[0].plot(*r['ort'][slice(*q['i'])].T, 'r-', lw=4) for q in f]; a[0].plot(0, 0, 'r*', ms=14); a[0].set_xlim(-2000, 400); a[0].set_ylim(-400, 1600); a[0].set_title(n)
            y = r['ort'][:, 1]; a[1].plot(y, r['zeit'] - r['zeit'].min(), label='Ankunft s'); a[1].plot(y, r['H'], label='Höhe m'); a[1].plot(y, np.clip(r['quer'], -40, 40), label='Tempo am Kamm m/s'); a[1].grid(); a[1].legend(); g.tight_layout(); g.savefig(bild[0], dpi=55)
    if not bild: json.dump([dict(a, **{s: [{k: v for k, v in q.items() if k != 'i'} for q in a[s]] for s in ('linken', 'rechten')}) for a in alle], open(os.path.join(DATEN, 'linien.json'), 'w'), ensure_ascii=False)
