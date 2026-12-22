# Ablauf des Testlaufs: Querschnitt brechen lassen, daraus ein Stück Weißwasser in 3D, alles in eine Datei.
import gzip, json, struct
if 'xp' not in globals(): from wasser import *          # im Notebook steht wasser.py schon in der Zelle davor

# Riff und Welle je Sektionstyp (Wellenhöhe, Rampe, Wassertiefe auf dem Riff; alles in Vielfachen von h0)
SEKTION = {
    'weich': dict(eps=0.36, slope=0.055, depth=0.37),
    'steil': dict(eps=0.45, slope=0.10, depth=0.32),
    'hohl': dict(eps=0.62, slope=0.12, depth=0.26),
    'zu': dict(eps=0.55, slope=0.16, depth=0.26),
}
TOE, LAUF, HOCH = 5.6, 8.5, 2.3       # Beginn der Rampe, Länge des Riffs, Höhe des Beckens

SCHER = (3.5, 9.0)                    # ab hier entsteht Schaum, ab hier voll


class Shift:
    """Derselbe Meeresboden, verschoben: für den kleinen 3D-Ausschnitt."""
    def __init__(self, bed, x0, y0): self.bed, self.x0, self.y0 = bed, x0, y0
    def __call__(self, x, m=np): return self.bed(x + F(self.x0), m) - F(self.y0)
    def grad(self, x, m=np): return self.bed.grad(x + F(self.x0), m)


def pack(fill):
    """Füllung als 0..255, Oberfläche bei 128. Innen glatt, damit die Datei klein bleibt."""
    return host(xp.clip((fill - F(0.5)) / F(0.7) * 254 + 128, 0, 255).astype(xp.uint8))


def tube(f):
    """Fläche der Luft, die unter der Lippe eingeschlossen ist, in Zellen."""
    air = np.pad(f <= 128, 1); air[:, 0] = False; air[:, -1] = True
    free = np.zeros_like(air); free[:, -1] = True; last = -1
    while free.sum() != last:                                         # Luft von oben her fluten, was übrig bleibt ist eingeschlossen
        last = free.sum()
        for _ in range(12):
            g = free.copy(); g[1:] |= free[:-1]; g[:-1] |= free[1:]; g[:, 1:] |= free[:, :-1]; g[:, :-1] |= free[:, 1:]; free = g & air
    return int((air & ~free).sum())


def say(txt, end=False): print('\r' + txt.ljust(100), end='\n' if end else '', flush=True)


def becken(name, n):
    q = SEKTION[name]; bed = Reef(TOE, q['slope'], q['depth']); L = TOE + (1 - q['depth']) / q['slope'] + LAUF
    s = Water(1 / n, (L, HOCH, 0), bed)
    def start(X, Y):
        e, u, v, c = solitary(q['eps'], X - 3.3, Y); return Y < 1 + e, u, v
    s.seed(start); return s, bed, L


def feinheit(bau, stufen, schritte, grenze):
    """Nimmt die feinste Stufe, die auf dieser Karte in der Zeit fertig wird."""
    for n in stufen:
        s = bau(n); s.step(); s.step(); t0 = time.time()
        for _ in range(6): s.step()
        ms = (time.time() - t0) / 6 * 1000; dauer = ms / 1000 * schritte * n
        print(f'  Feinheit {n}: {ms:.0f} ms je Schritt, etwa {dauer / 60:.1f} Minuten')
        if dauer < 0.6 * grenze: break
    return n


def run2d(name, n, after=3.0, budget=600, every=0.05):
    q = SEKTION[name]; s, bed, L = becken(name, n); t0 = time.time(); m0 = float((s.fill() * s.vol).sum())
    fr, uu, vv, tt, snaps, hit, nxt = [], [], [], [], [], None, 0.0
    while time.time() - t0 < budget:
        s.step()
        if s.t < nxt: continue
        nxt += every; f = pack(s.f * (s.vol > 0))[:, :, 0]; fr.append(f); tt.append(s.t)
        c = lambda a: host(xp.clip(a * 40, -127, 127).astype(xp.int8))
        uu.append(c(s.grid[0][:-1:2, ::2, 0])); vv.append(c(s.grid[1][::2, :-1:2, 0]))
        if hit is None:
            snaps = (snaps + [(s.t, [host(a) for a in (s.x, s.y, s.z, s.u, s.v, s.w)])])[-14:]
            front = np.nonzero((f[:, int(1.12 * n)] > 128))[0]                       # Wellenkörper über Ruhewasser
            if len(front) and tube(f[max(0, front.max() - 2 * n):front.max() + n, int((1 - q['depth'] + 0.08) * n):]) > 0.008 * n * n: hit = s.t      # Lippe hat Luft eingeschlossen
        say(f'  {name}: Zeit {s.t:5.2f}, Schritt {s.n}, {(time.time() - t0) / s.n * 1000:.0f} ms je Schritt' + (f', Einschlag bei {hit:.2f}' if hit else ''))
        if (hit and s.t > hit + after) or float(s.x.max()) < 0: break
        if front.size and front.max() / n > L - 0.6: break
    took = time.time() - t0; vol = float((s.fill() * s.vol).sum()) / m0
    say(f'  {name}: fertig in {took:.0f} s, {s.n} Schritte, {s.x.size:,} Teilchen, Einschlag bei {hit}, Wasservolumen {vol * 100:.1f} %', True)
    if hit is None: print('  Achtung: kein Einschlag der Lippe erkannt.')
    return dict(name=name, n=n, L=L, bed=bed, f=np.array(fr), u=np.array(uu), v=np.array(vv), t=np.array(tt, np.float32), hit=hit, snaps=snaps, sec=took, steps=s.n, vol=vol, ppc=s.ppc)


def slab(r, n3, width=1.2, lead=0.35, back=3.0, front=5.0, seed=7):
    """3D-Ausschnitt um die Lippe, kurz vor dem Einschlag, mit kleinen Unregelmäßigkeiten entlang des Kamms."""
    n = r['n']; want = r['hit'] - lead; t, snap = min(r['snaps'], key=lambda a: abs(a[0] - want))
    a = Water(1 / n, (r['L'], HOCH, 0), r['bed']); a.set(*snap); a.ppc = r['ppc']; a.fill_ = a.fill()
    grids = []
    for c in (0, 1):
        sh = a.shape(c); m = xp.zeros(sh[0] * sh[1], xp.float32); w0 = xp.zeros_like(m); vel = (a.u, a.v)[c]
        for idx, w in a.corners(a.x, a.y, a.z, a.OFF[c], sh): m += splat(m.size, idx, w * vel); w0 += splat(m.size, idx, w)
        ok = (w0 > 1e-3).reshape(sh); grids.append(a.spread([(m / xp.maximum(w0, F(1e-6))).reshape(sh)], ok)[0])
    k = int(np.argmin(abs(r['t'] - t))); body = np.nonzero((r['f'][k][:, int(1.2 * n)] > 128))[0]; xc = body.max() / n
    x0 = max(0.0, xc - back); x1 = min(r['L'], xc + front); y0 = float(np.floor((r['bed'](np.array([xc]))[0] - 0.12) * n3) / n3)
    s = Water(1 / n3, (x1 - x0, 2.15 - y0, width), Shift(r['bed'], x0, y0)); s.x0, s.y0, s.t = x0, y0, t
    rng = np.random.default_rng(seed); modes = [(rng.integers(1, 7), rng.uniform(0, 6.28), rng.uniform(-1, 1)) for _ in range(10)]
    def start(X, Y):
        gx, gy = xp.asarray((X + x0).astype(np.float32)), xp.asarray((Y + y0).astype(np.float32)); z = xp.zeros_like(gx)
        fl = xp.zeros_like(gx); flat = a.fill_.ravel()
        for idx, w in a.corners(gx, gy, z, (0.5, 0.5, 0), (a.nx, a.ny, 1)): fl += w * flat[idx]
        return host(fl) > 0.5, host(a.gather([grids[0]], 0, gx, gy, z)[0]), host(a.gather([grids[1]], 1, gx, gy, z)[0])
    s.seed(start, per=2, rng=rng)
    kz = 2 * math.pi / (s.nz * s.dx); wob = sum(b * xp.sin(s.z * F(kz * m) + F(ph)) for m, ph, b in modes) / 3
    top = xp.clip((s.y + F(y0) - F(1.05)) / F(0.4), 0, 1)
    s.u = s.u + F(0.05) * wob * top; s.v = s.v + F(0.03) * wob * top; s.w = F(0.03) * xp.roll(wob, 17) * top
    s.foam = xp.zeros_like(s.x)
    return s


def shear(s):
    """Wie stark das Wasser an jeder Stelle verwirbelt und auseinandergerissen wird (Betrag des Geschwindigkeitsgefälles)."""
    C = [0.5 * (s.grid[0][1:] + s.grid[0][:-1]), 0.5 * (s.grid[1][:, 1:] + s.grid[1][:, :-1]), 0.5 * (s.grid[2] + xp.roll(s.grid[2], -1, 2))]; q = xp.zeros_like(C[0]); k = 0.5 / s.dx
    for a in C:
        q[1:-1] += ((a[2:] - a[:-2]) * k) ** 2; q[:, 1:-1] += ((a[:, 2:] - a[:, :-2]) * k) ** 2; q += ((xp.roll(a, -1, 2) - xp.roll(a, 1, 2)) * k) ** 2
    return xp.sqrt(q)


def foam_step(s, dt):
    """Schaum: Wasser, das an der Luft zerrissen oder verwirbelt wird, trägt danach Bläschen mit sich und wird langsam wieder klar."""
    near = xp.where(s.vol > 0, xp.clip(1 - s.f, 0, 1), 0.0)
    for _ in range(max(1, round(0.09 / s.dx))): near = s.blur(near)                      # wie nah ist die Luft
    t = xp.clip((shear(s) * s.wet - SCHER[0]) / (SCHER[1] - SCHER[0]), 0, 1); grow = (t * xp.clip(near * 6 - 0.15, 0, 1)).ravel()
    fl = xp.zeros_like(s.x); gr = xp.zeros_like(s.x); flat = s.f.ravel()
    for idx, w in s.corners(s.x, s.y, s.z, (0.5, 0.5, 0.5), (s.nx, s.ny, s.nz)): fl += w * flat[idx]; gr += w * grow[idx]
    s.loose = fl < 0.28
    s.foam = xp.minimum(s.foam * math.exp(-dt / 3.5) + dt * (9.0 * s.loose.astype(xp.float32) + 7.0 * gr), 1.0)


def run3d(r, n3, after=3.2, budget=900, every=0.05, spray=3000, **kw):
    s = slab(r, n3, **kw); t0 = time.time(); fr, fo, sp, tt, nxt = [], [], [], [], s.t; rng = np.random.default_rng(3); N = s.nx * s.ny * s.nz; stop = r['hit'] + after
    print(f'  Gitter {s.nx} x {s.ny} x {s.nz}, {s.x.size:,} Teilchen')
    while time.time() - t0 < budget and s.t < stop:
        dt = s.step(tol=3e-3, maxit=300); foam_step(s, dt)
        if s.t < nxt: continue
        nxt += every; fr.append(pack(s.f * (s.vol > 0))); tt.append(s.t)
        m = xp.zeros(N, xp.float32); w0 = xp.zeros(N, xp.float32)
        for idx, w in s.corners(s.x, s.y, s.z, (0.5, 0.5, 0.5), (s.nx, s.ny, s.nz)): m += splat(N, idx, w * s.foam); w0 += splat(N, idx, w)
        fo.append(host(xp.clip(m / xp.maximum(w0, F(0.5)) * 255, 0, 255).astype(xp.uint8)).reshape(s.nx, s.ny, s.nz) & 0xF8)
        k = host(xp.nonzero(s.loose)[0]); k = np.sort(rng.choice(k, min(spray, len(k)), replace=False)) if len(k) else k; o = np.zeros((spray, 6), np.int16); kk = xp.asarray(k)
        if len(k): o[:len(k)] = np.stack([host(a[kk]) * m_ for a, m_ in ((s.x, 3000), (s.y, 3000), (s.z, 3000), (s.u, 3000), (s.v, 3000), (s.w, 3000))], 1).clip(-32000, 32000)
        sp.append(o); el = time.time() - t0
        say(f'  3D: Zeit {s.t:5.2f} von {stop:.2f}, Schritt {s.n}, {el / s.n * 1000:.0f} ms je Schritt, {len(k)} Tropfen')
    took = time.time() - t0; say(f'  3D: fertig in {took:.0f} s, {s.n} Schritte, {s.iters} Druck-Iterationen zuletzt', True)
    return dict(n=n3, x0=s.x0, y0=s.y0, f=np.array(fr), foam=np.array(fo), spray=np.array(sp), t=np.array(tt, np.float32), sec=took, steps=s.n, parts=int(s.x.size), hit=r['hit'], full=s.t >= stop)


def save(path, meta, arrays):
    """Kopf als JSON, dahinter die Zahlen am Stück, alles gepackt."""
    head, blob, off = dict(meta, felder=[]), [], 0
    for name, a in arrays.items():
        a = np.ascontiguousarray(a); head['felder'].append(dict(name=name, typ=str(a.dtype), form=list(a.shape), ab=off)); blob.append(a.tobytes()); off += a.nbytes
    h = json.dumps(head).encode(); h += b' ' * (-len(h) % 8)
    with gzip.open(path, 'wb', compresslevel=6) as f: f.write(b'SZURF001' + struct.pack('<II', len(h), 0) + h + b''.join(blob))
