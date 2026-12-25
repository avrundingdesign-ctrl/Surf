# Aus einem gerechneten Swell ablesen, wie die Linke des Spots läuft (Vorgabe Saint-Leu, sonst SPOT=pipeline davor): wo sie bricht, wie schnell der
# Bruch am Kamm entlangläuft, wie hoch und wie hohl sie dort ist.
#   python colab/sektionen.py [ordner]   alle Swells aus daten/swell oder daten/<ordner> (Colab: swell_colab)
#
# Weg: der Riffkante folgen (Südwest nach Nord, um die Ecke in den Pass), quer dazu nach außen gehen und
# die äußerste gebrochene Stelle nehmen. Aus der Ankunftszeit des Kamms dort folgt das Tempo des Bruchs.
#
# Hossegor hat kein Riff. Dort ist die Kante die geglättete Uferlinie, und die Bruchstellen werden quer zum Strand zu einzelnen Linien verbunden
# (linien): Jede Sandbank hat ihre eigene, an einer Rinne hört sie auf. beste() sucht je Swell die Linie mit der besten Linken und sagt, wie sie endet.
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from spots import DATEN, SPOT, WURZEL
G = 9.81; SCHRITT = 2.0


def weich(a, m):
    """Gleitendes Gaußmittel über m Meter entlang der Kante, Ränder gespiegelt."""
    n = max(1, round(3 * m / SCHRITT)); g = np.exp(-0.5 * (np.arange(-n, n + 1) * SCHRITT / m) ** 2); b = np.pad(a, n, mode='reflect', reflect_type='odd'); return np.convolve(b, g / g.sum(), 'valid')


def kante(tiefe=1.2, von=2900, bis=2080):
    """Die Riffkante als Linie in gleichen Schritten: Tiefenlinie im geglätteten Boden."""
    if SPOT.get('kante') == 'ufer': return uferlinie()
    import contourpy
    if 'kante' in SPOT: return kante_zwischen(**SPOT['kante'])
    d = np.load(os.path.join(DATEN, 'boden.npz')); z = d['spot'].astype(float); x0, y0 = d['spot_ecke']; z = np.where(np.isfinite(z), z, -30)
    k = 9; c = np.cumsum(np.cumsum(np.pad(z, ((k + 1, k), (k + 1, k)), mode='edge'), 0), 1); q = 2 * k + 1; z = (c[q:, q:] - c[:-q, q:] - c[q:, :-q] + c[:-q, :-q]) / q ** 2
    l = max((a for a in contourpy.contour_generator(x0 + np.arange(z.shape[1]), y0 + np.arange(z.shape[0]), z).lines(-tiefe) if a[:, 1].min() < von + 50 and abs(a[:, 0] - 1850).min() < 60), key=len)
    if l[0, 1] > l[-1, 1]: l = l[::-1]
    a = np.argmin(abs(l[:, 1] - von)); e = a + np.argmax((l[a:, 0] > bis) & (l[a:, 1] > 3600)); l = l[a:e if e > a else None]
    w = np.r_[0, np.cumsum(np.hypot(*np.diff(l, axis=0).T))]; s = np.arange(0, w[-1], SCHRITT); p = np.stack([np.interp(s, w, l[:, i]) for i in (0, 1)], 1)
    return np.stack([weich(p[:, i], 12) for i in (0, 1)], 1)


def uferlinie(von=5250, bis=7200, glatt=60):
    """Beachbreak: die Wasserlinie bei Mittelwasser, über glatt m (Gauß) geglättet, von Süd nach Nord."""
    d = np.load(os.path.join(DATEN, 'boden.npz')); z = d['spot']; x0, y0 = d['spot_ecke']; n = np.arange(von, bis, SCHRITT); x = np.array([x0 + np.nonzero(z[int(a - y0)] > 0)[0][0] for a in n], float); return np.stack([weich(x, glatt), n], 1)


def kante_zwischen(tiefe, von, bis, glatt):
    """Dasselbe für andere Spots: die längste Tiefenlinie, von einem Punkt bis zu einem anderen."""
    import contourpy
    d = np.load(os.path.join(DATEN, 'boden.npz')); z = d['spot'].astype(float); x0, y0 = d['spot_ecke']; k = 9; c = np.cumsum(np.cumsum(np.pad(z, ((k + 1, k), (k + 1, k)), mode='edge'), 0), 1); q = 2 * k + 1; z = (c[q:, q:] - c[:-q, q:] - c[q:, :-q] + c[:-q, :-q]) / q ** 2
    l = max(contourpy.contour_generator(x0 + np.arange(z.shape[1]), y0 + np.arange(z.shape[0]), z).lines(-tiefe), key=len); a, e = [int(np.argmin(np.hypot(*(l - np.array(p)).T))) for p in (von, bis)]; l = l[a:e] if a < e else l[e:a][::-1]
    w = np.r_[0, np.cumsum(np.hypot(*np.diff(l, axis=0).T))]; s = np.arange(0, w[-1], SCHRITT); return np.stack([weich(np.interp(s, w, l[:, i]), glatt) for i in (0, 1)], 1)


def ablesen(d, linie, einzeln=False):
    """d: Felder aus saintleu.laden. Liefert je Punkt der Kante Bruchstelle, Zeit, Höhe, Tiefe, Neigung, Tempo. einzeln: eine Liste, je Bruchlinie eins (Beachbreak)."""
    f0 = np.array([d['E'][1, 0] - d['E'][0, 0], d['N'][1, 0] - d['N'][0, 0]]) / d['dx']; q0 = np.array([d['E'][0, 1] - d['E'][0, 0], d['N'][0, 1] - d['N'][0, 0]]) / d['dx']; o = np.array([d['E'][0, 0], d['N'][0, 0]]); dx = d['dx']
    def hol(a, p):
        r = p - o; i = np.clip(r @ f0 / dx, 0, a.shape[0] - 1.01); j = np.clip(r @ q0 / dx, 0, a.shape[1] - 1.01); m, n = i.astype(int), j.astype(int); u, v = i - m, j - n
        return (a[m, n] * (1 - v) + a[m, n + 1] * v) * (1 - u) + (a[m + 1, n] * (1 - v) + a[m + 1, n + 1] * v) * u
    t = np.gradient(linie, axis=0); t /= np.hypot(*t.T)[:, None]; aussen = np.stack([-t[:, 1], t[:, 0]], 1)     # links der Laufrichtung liegt das offene Wasser
    weg = np.arange(-40, SPOT['aussen'], 1.0); P = linie[:, None] + weg[None, :, None] * aussen[:, None]; b = hol(d['bruch'].astype(float), P) > 0.5
    if einzeln: return [_entlang(d, linie[a:a + len(ab)], ab, aussen[a:a + len(ab)], hol, f0, q0) for a, ab in linien(b, weg)]
    # von innen nach außen: die äußerste Stelle, die noch mit dem Bruch an der Kante zusammenhängt (Lücken bis 12 m)
    ab = np.full(len(linie), np.nan)
    for i, r in enumerate(b):
        k = np.nonzero(r)[0]
        if len(k): s = np.split(k, np.nonzero(np.diff(k) > 12)[0] + 1); ab[i] = weg[max(s, key=len)[-1]]
    return _entlang(d, linie, ab, aussen, hol, f0, q0)


def linien(b, weg, sprung=14.0, luecke=6, kurz=20):
    """Verbindet die äußeren Enden aller gebrochenen Stücke von Zeile zu Zeile. b: gebrochen je Zeile und Abstand. Liefert (erste Zeile, Abstände) je Linie."""
    offen, fertig = [], []
    for i, r in enumerate(b):
        k = np.nonzero(r)[0]; enden = [float(weg[s[-1]]) for s in np.split(k, np.nonzero(np.diff(k) > 6)[0] + 1) if len(s) >= 5] if len(k) else []
        paare = sorted((abs(e - l['ab'][-1]) / (1 + 0.5 * (i - l['i'] - 1)), m, n) for m, l in enumerate(offen) for n, e in enumerate(enden)); wer, belegt = set(), set()
        for w, m, n in paare:
            if w > sprung or m in wer or n in belegt: continue
            l = offen[m]; vor = l['ab'][-1]; l['ab'] += [vor + (enden[n] - vor) * q / (i - l['i']) for q in range(1, i - l['i'] + 1)]; l['i'] = i; wer.add(m); belegt.add(n)
        fertig += [l for l in offen if i - l['i'] > luecke]; offen = [l for l in offen if i - l['i'] <= luecke]; offen += [dict(a=i, i=i, ab=[e]) for n, e in enumerate(enden) if n not in belegt]
    return [(l['a'], np.array(l['ab'])) for l in fertig + offen if len(l['ab']) * SCHRITT >= kurz]


def _entlang(d, linie, ab, aussen, hol, f0, q0):
    """Zeit, Höhe, Tempo an der Bruchlinie im Abstand ab vor der Kante."""
    bricht = np.isfinite(ab); n = np.arange(len(ab)); roh = ab.copy(); ab = np.interp(n, n[bricht], ab[bricht]); ab = np.array([np.median(ab[max(0, i - 7):i + 8]) for i in n]); ab = weich(ab, 14)
    B = linie + ab[:, None] * aussen; z = hol(np.cos(d['zeit'] * 2 * math.pi / d['T']), B) + 1j * hol(np.sin(d['zeit'] * 2 * math.pi / d['T']), B)
    zeit = weich(np.unwrap(np.angle(z)) * d['T'] / 2 / math.pi, 14); H = weich(np.max([hol(d['H'], B + s * aussen) for s in (-10, -5, 0, 5)], 0), 10); h = np.maximum(hol(d['tiefe'], B), 0.3)
    ds = np.r_[0, np.hypot(*np.diff(B, axis=0).T)]; V = np.gradient(np.cumsum(ds)) / np.gradient(zeit)      # so schnell läuft die Bruchstelle über Grund
    c = np.sqrt(G * (weich(h, 10) + 0.5 * H)); quer = np.sqrt(np.maximum(V * V - c * c, 0)); nei = weich((hol(d['tiefe'], B + 12 * aussen) - hol(d['tiefe'], B - 12 * aussen)) / 24, 10)
    winkel = np.degrees(np.arctan2(c, quer)); winkel = np.where(V < 0, 180 - winkel, winkel); L0 = G * d['T'] ** 2 / 2 / math.pi
    # Laufrichtung der Welle knapp vor dem Bruch (Grad ab Nord), aus dem Phasengefälle: danach dreht sich im Spiel die Landschaft
    w = np.exp(1j * 2 * math.pi / d['T'] * d['zeit']); gx, gy = np.gradient(w); kx, ky = (np.conj(w) * gx).imag, (np.conj(w) * gy).imag; k = [np.mean([hol(a, B + s * aussen) for s in (5, 15, 25, 35)], 0) for a in (kx, ky)]
    v = weich(k[0], 24)[:, None] * f0 + weich(k[1], 24)[:, None] * q0; lauf = np.degrees(np.unwrap(np.arctan2(v[:, 0], v[:, 1])))
    return dict(ort=B, lauf=lauf, bricht=bricht, zeit=zeit, H=H, h=h, V=V, c=c, quer=quer, winkel=winkel, neigung=nei, iribarren=nei / np.sqrt(H / L0), abstand=roh)


# --- Fürs Spiel ---
# Gemessen am gerechneten Swell sind Tempo, Höhe und Neigung. Von uns gesetzt sind die Grenzen, ab wann eine
# Sektion im Spiel "zu", "hohl", "steil" oder "weich" heißt, und die Grenzen für das Tempo (3 bis 20 m/s).
ZU, WEICH, KURZ = 13.0, 4.6, 12.0                       # Tempo m/s, Tempo m/s, kürzeste Sektion m. Ab wann sie hohl ist, steht je Spot in spots.py
BLICK, MACHBAR = 50.0, 10.5                            # so weit muss die Welle fahrbar sein, m, und höchstens so schnell brechen, m/s
PEEL, NETZ = 5.2, 2.0                                  # wie WAVE.peel in src/profile.js, Schritt der Tabelle in m


def strecke(r, q, w, vor, gipfel):
    """Für ein Riff mit mehreren Bruchzonen nebeneinander und einem Strand dahinter: die Strecke, auf der man am längsten auf der
    größten Welle fährt. Anfangen kann sie, wo die Welle zuerst einschlägt, und hinter jedem Stück, das zu schnell bricht. Schluss ist, wo die Welle nur noch eine
    auslaufende Schulter ist (Anteil ende der Höhe), wo der Bruch den Strand erreicht oder die nächste Bruchzone entgegenkommt.
    Los geht es am Rand des Gipfels: Wo die Welle auf der nächsten kurzen Strecke fast gleichzeitig einschlägt (gipfel), startet auch in echt niemand."""
    n = len(q); dt = np.r_[np.diff(r['zeit']), 0]; schnell = BLICK / np.maximum(vor, 0.1) > MACHBAR; ufer = weich(np.nan_to_num(r['abstand'], nan=99.0), 8) < 12
    best = (0, 0, 12)
    z = weich(r['zeit'], 6); spitzen = np.nonzero((z[1:-1] <= z[:-2]) & (z[1:-1] < z[2:]))[0] + 1                       # hier schlägt die Welle zuerst ein
    for a in np.unique(np.r_[spitzen, np.nonzero(schnell[:-1] & ~schnell[1:])[0] + 1]):
        if w[a] > SPOT['start']: break
        H = r['H'][a:]; g = gegen_ab(r['zeit'][a:]); f = np.nonzero((H < SPOT['ende'] * np.maximum.accumulate(H)) | ufer[a:] | g)[0]; e = a + int(f[0]) + 1 if len(f) else n; gut = q[a:e] < ZU; wert = float((r['H'][a:e] * np.maximum(dt[a:e], 0) * gut).sum())
        if e - a >= 12 and wert > best[0]: best = (wert, int(a), int(e))
    a, e = best[1:]; rand = np.nonzero(~gipfel[a:max(a + 1, e - 12)])[0]; return a + (int(rand[0]) if len(rand) else 0), e


def gegen_ab(zeit):
    """Wahr, wo der Bruch schon früher ankam als weiter vorn: Da läuft eine andere Bruchzone in die Gegenrichtung."""
    z = weich(zeit, 6) if len(zeit) > 20 else zeit; return np.maximum.accumulate(z) - z > 0.4


def bis_strand(boden, x, y, lauf, weit=200, hoch=0.3):
    """Meter von der Bruchstelle bis zum Sand (Boden hoch m über Mittelwasser), in Laufrichtung der Welle."""
    s = np.arange(weit); a = math.radians(lauf); i, j = np.clip((y + s * math.cos(a)).astype(int), 0, boden.shape[0] - 1), np.clip((x + s * math.sin(a)).astype(int), 0, boden.shape[1] - 1); land = np.nonzero(boden[i, j] > hoch)[0]
    return int(land[0]) if len(land) else weit


def stufen(H, i, j):
    """Grenzen in einem Stück gleicher Art, in dem die Welle deutlich kleiner wird: Das Spiel kennt je Sektion nur eine Höhe. Geteilt wird,
    wo zwei feste Höhen am besten passen, bis jedes Stück auf ein Viertel genau stimmt oder zu kurz zum Teilen ist."""
    m = round(KURZ / NETZ)
    if j - i < 2 * m or H[i:j].max() < 1.25 * H[i:j].min(): return [i, j]
    c = min(range(i + m, j - m + 1), key=lambda c: H[i:c].var() * (c - i) + H[c:j].var() * (j - c)); return stufen(H, i, c) + stufen(H, c, j)


def am_kamm(r):
    """Tempo q, Weg w an der Kante, Weg am Kamm, Zeit und die Zeit für die nächsten BLICK Meter."""
    q = np.clip(weich(np.clip(r['quer'], 0, 40), 8), 3, 20); n = len(q); w = np.arange(n) * SCHRITT; kamm = np.r_[0, np.cumsum(np.maximum(np.diff(r['zeit']), 0.02) * 0.5 * (q[:-1] + q[1:]))]; t = np.r_[0, np.cumsum(np.maximum(np.diff(r['zeit']), 0.02))]
    return q, n, w, kamm, t, np.interp(kamm + BLICK, kamm, t) - t


ENG = 35.0                                              # Beachbreak: über so viele Meter wird gemittelt, ob man mitkommt. Kürzer als BLICK, weil die Fahrten kurz sind


def front(d, linie):
    """Wann die Welle in jeder Zeile zum ersten Mal bricht (Sekunden, NaN = gar nicht) und wie weit vor der Kante das ist."""
    zeit, weg = np.full(len(linie), np.nan), np.full(len(linie), np.nan); f0 = np.array([d['E'][1, 0] - d['E'][0, 0], d['N'][1, 0] - d['N'][0, 0]]) / d['dx']; q0 = np.array([d['E'][0, 1] - d['E'][0, 0], d['N'][0, 1] - d['N'][0, 0]]) / d['dx']; o = np.array([d['E'][0, 0], d['N'][0, 0]])
    t = np.gradient(linie, axis=0); t /= np.hypot(*t.T)[:, None]; aussen = np.stack([-t[:, 1], t[:, 0]], 1); s = np.arange(-40, SPOT['aussen'], 1.0); p = (linie[:, None] + s[None, :, None] * aussen[:, None] - o) / d['dx']; i, j = np.clip(np.round(p @ f0), 0, d['H'].shape[0] - 1).astype(int), np.clip(np.round(p @ q0), 0, d['H'].shape[1] - 1).astype(int); b = d['bruch'][i, j]
    for n, r in enumerate(b):
        k = np.nonzero(r)[0]; k = [x[-1] for x in np.split(k, np.nonzero(np.diff(k) > 6)[0] + 1) if len(x) >= 5] if len(k) else []
        if k: weg[n] = s[k[-1]]; zeit[n] = d['zeit'][i[n, k[-1]], j[n, k[-1]]]
    return zeit, weg


def ausgang(tf, n, T, weit=20):
    """Wie endet die Linke? Es zählt, wann die Welle auf den nächsten 40 m nördlich zum ersten Mal bricht (tf je Zeile, ab Zeile n).
    'zu': fast überall gleichzeitig, schneller als ZU. 'gegen': vorher, die Rechte der nächsten Bank kommt entgegen. 'rinne': später oder gar nicht, sie läuft im tieferen Wasser aus.
    Dazu der Anteil dieser 40 m, der schon gebrochen ist, wenn man mit ZU m/s ankäme."""
    n = int(np.clip(round(n), 0, len(tf) - 2)); x = tf[n:n + weit + 1]; g = np.nonzero(np.isfinite(x))[0]
    if len(g) < 0.5 * len(x): return 'rinne', round(len(g) / len(x), 2)
    x = np.interp(np.arange(len(x)), g, x[g]); s = np.r_[0, np.cumsum((np.diff(x) + T / 2) % T - T / 2)]; m = np.arange(len(x)) * SCHRITT      # die Phase springt manchmal um eine Periode
    anteil = round(float((s[1:] < m[1:] / ZU).mean()), 2); return ('zu' if np.ptp(s) < m[-1] / ZU else 'gegen' if anteil > 0.5 else 'rinne'), anteil


def beste(d, linie):
    """Beachbreak: alle Linken eines Swells, die mit der längsten Fahrzeit auf der größten Welle zuerst. Es zählt nur, was als Erstes bricht, nicht das Weißwasser, das sich
    dahinter noch einmal aufbaut. Je Linke der Ausschnitt ihrer Bruchlinie und wie sie endet (ausgang)."""
    o = []; tf, wf = front(d, linie)
    for r in ablesen(d, linie, einzeln=True):
        n = len(r['zeit']); reihe = np.round((r['ort'][:, 1] - linie[0, 1]) / SCHRITT).astype(int).clip(0, len(linie) - 1); vorn = np.hypot(*(r['ort'] - linie[reihe]).T) > wf[reihe] - 25
        if n < 12: continue
        z = weich(r['zeit'], 6); nord = np.r_[np.diff(z) > 0, False] & vorn; k = np.nonzero(np.diff(np.r_[0, nord.astype(int), 0]))[0].reshape(-1, 2)      # Stücke, auf denen der Bruch nach Norden läuft
        for a, e in k:
            if e - a < 12: continue
            q = {x: v[a:e] for x, v in r.items()}; Q, m, w, kamm, t, _ = am_kamm(q); voraus = np.minimum(kamm + ENG, kamm[-1]); rasch = (voraus - kamm) / np.maximum(np.interp(voraus, kamm, t) - t, 0.05) > MACHBAR; rasch[kamm > kamm[-1] - 10] = Q[kamm > kamm[-1] - 10] > ZU; i = 0
            while i < m:      # fahrbare Stücke zwischen den zu schnellen
                if rasch[i]: i += 1; continue
                j = i
                while j < m and not rasch[j]: j += 1
                while i < j and Q[i] > MACHBAR: i += 1      # der Anfang, der noch fast gleichzeitig einschlägt, gehört nicht zur Fahrt
                if i == j: i += 1; continue
                H = q['H'][i:j]; f = np.nonzero(H < SPOT['ende'] * np.maximum.accumulate(H))[0]; j2 = i + int(f[0]) + 1 if len(f) else j
                if j2 - i >= 8 and kamm[j2 - 1] - kamm[i] >= 25 and q['ort'][j2 - 1, 1] <= SPOT['nord']:
                    g = j2
                    while g < m and rasch[g] and kamm[g] - kamm[j2 - 1] < 40: g += 1
                    schluss, zu = ausgang(tf, float(q['ort'][j2 - 1, 1] - linie[0, 1]) / SCHRITT, d['T'])
                    s = {y: v[i:max(g, j2)] for y, v in q.items()}; o.append(dict(r=s, schluss=schluss, zu=zu, laenge=float(kamm[j2 - 1] - kamm[i]), dauer=float(t[j2 - 1] - t[i]), wert=float((q['H'][i:j2 - 1] * np.minimum(np.diff(t[i:j2]), 0.7)).sum()), H=float(q['H'][i:j2].mean()), von=q['ort'][i], bis=q['ort'][j2 - 1], tempo=float((kamm[j2 - 1] - kamm[i]) / max(t[j2 - 1] - t[i], 0.1)), tiefe=float(q['h'][i:j2].mean())))
                i = max(j, i + 1)
    return sorted(o, key=lambda a: -a['wert'])


def stelle(d, wo):
    """Bruchlinie und Nummer der Stelle für einen Querschnitt. wo: Meter entlang der Riffkante, am Beachbreak Anteil der besten Linken."""
    if SPOT.get('kante') == 'ufer': r = beste(d, kante())[0]['r']; return r, round(wo * (len(r['zeit']) - 1))
    return ablesen(d, kante()), round(wo / SCHRITT)


def fahrt(r, stand=None):
    """Der fahrbare Teil als Tabelle entlang des Kamms: ab der letzten Strecke, die auf BLICK Metern schneller als MACHBAR bricht.
    stand: Beachbreak. Der Ausschnitt steht dann schon fest (beste), und der Sand beginnt am Wasserstand statt 0,3 m über Mittelwasser."""
    q, n, w, kamm, t, vor = am_kamm(r); schnell = np.nonzero((BLICK / np.maximum(vor, 0.1) > MACHBAR) & (w < SPOT['start']))[0]; a = int(schnell[-1]) + 1 if len(schnell) else 0      # Start: von hier an ist jede Strecke zu schaffen
    if stand is not None: a = 0
    elif 'ende' in SPOT: a, e = strecke(r, q, w, vor, SPOT['anlauf'] / np.maximum(np.interp(kamm + SPOT['anlauf'], kamm, t) - t, 0.1) > MACHBAR); r = {k: v[:e] for k, v in r.items()}; q = q[:e]
    dt = np.maximum(np.diff(r['zeit'][a:]), 0.02); y = np.r_[0, np.cumsum(dt * 0.5 * (q[a:-1] + q[a + 1:]))]; Y = np.arange(0, y[-1], NETZ); hol = lambda v: np.interp(Y, y, v[a:])
    v, H, xi = hol(q), hol(r['H']), hol(np.clip(r['iribarren'], 0, 3)); lippe = (H >= SPOT['hohl_ab']) & (xi >= SPOT.get('hohl_steil', 0)) if 'hohl_ab' in SPOT else (xi > SPOT['hohl']) & (v >= WEICH); art = np.where(v > ZU, 3, np.where(lippe, 2, np.where(v < WEICH, 0, 1)))
    grenzen = lambda: np.r_[0, np.nonzero(np.diff(art))[0] + 1, len(art)]
    while len(g := grenzen()) > 2 and (np.diff(g) * NETZ).min() < KURZ:                     # zu kurze Stücke gehen im längeren Nachbarn auf
        i = int(np.argmin(np.diff(g))); L = np.diff(g); j = i - 1 if i and (i == len(L) - 1 or L[i - 1] >= L[i + 1]) else i + 1; art[g[i]:g[i + 1]] = art[g[j]]
    g = grenzen(); g = g if 'hohl_ab' not in SPOT else np.array(sorted({int(c) for i, j in zip(g[:-1], g[1:]) for c in stufen(H, i, j)})); d = np.load(os.path.join(DATEN, 'boden.npz')); her = d['spot_h']; x0, y0 = d['spot_ecke']; E, N = hol(r['ort'][:, 0]), hol(r['ort'][:, 1]); teile = []
    for i, j in zip(g[:-1], g[1:]):
        u = np.concatenate([her[int(b - y0) - 12:int(b - y0) + 13, int(a_ - x0) - 12:int(a_ - x0) + 13].ravel() for a_, b in zip(E[i:j], N[i:j])]); her_ = [round(float((u == k).mean()), 2) for k in range(3)]
        teile.append(dict(art=['weich', 'steil', 'hohl', 'zu'][art[i]], von=round(i * NETZ), bis=round(j * NETZ), H=round(float(H[i:j].mean()), 2), iribarren=round(float(xi[i:j].mean()), 2), tempo=round(float(v[i:j].mean()), 1), gemessen=her_[0], interpoliert=her_[1], geschaetzt=her_[2]))
    nah = {} if 'ende' not in SPOT else dict(strand=[bis_strand(d['spot'], a - x0, b - y0, c, hoch=0.3 if stand is None else stand + 0.1) for a, b, c in zip(E[::5], N[::5], hol(r['lauf'])[::5])])
    return dict(nah, k=[round(float(a), 3) for a in PEEL / v], ort=[[round(float(a)), round(float(b))] for a, b in zip(E[::5], N[::5])], lauf=[round(float(a)) for a in hol(r['lauf'])[::5]], teile=teile, dauer=round(float(dt.sum()), 1), laenge=round(float(Y[-1])))


if __name__ == '__main__':
    import glob, json, saintleu; sys.stdout.reconfigure(encoding='utf8'); l = kante(); print(f'Riffkante {len(l) * SCHRITT:.0f} m, von {l[0].round()} bis {l[-1].round()}'); swells = []
    for p in sorted(glob.glob(os.path.join(DATEN, sys.argv[1] if len(sys.argv) > 1 else 'swell', '*.npz'))):
        d = saintleu.laden(p)
        if SPOT.get('kante') == 'ufer':      # Beachbreak: die beste Linke, dazu bis zu zwei weitere auf anderen Bänken
            o = [b for b in beste(d, l) if b['H'] >= 0.8]; f, *andere = [dict(fahrt(b['r'], float(d['stand'])), schluss=b['schluss'], zu=b['zu']) for i, b in enumerate(o[:3]) if not i or b['wert'] > 0.4 * o[0]['wert']] or [None]
            if f is None: print(f"\n{os.path.basename(p)[:-4]}: keine fahrbare Linke"); continue
            f['weitere'] = andere
        else: f = fahrt(ablesen(d, l))
        swells.append(dict(hoehe=float(d['H0']), periode=int(d['T']), richtung=int(d['richtung']), stand=float(d['stand']), **f))
        print(f"\n{os.path.basename(p)[:-4]}: {f['laenge']} m in {f['dauer']:.0f} s" + (f", endet: {f['schluss']} ({f['zu']:.0%})" if 'schluss' in f else '')); [print(f"  {t['von']:4d} bis {t['bis']:3d} m  {t['art']:5s}  {t['H']:.1f} m hoch, Bruch {t['tempo']:4.1f} m/s, Iribarren {t['iribarren']:.2f}, Boden zu {100 * t['gemessen']:.0f} % gemessen, {100 * t['geschaetzt']:.0f} % geschätzt") for t in f['teile']]
    json.dump(dict(quelle=SPOT['quelle'], netz=NETZ, swells=swells), open(os.path.join(WURZEL, 'public', SPOT['datei'] + '.json'), 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
