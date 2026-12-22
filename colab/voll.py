# Weißwasser in voller Qualität: doppelt so breit wie im Testlauf, länger, und das Rechengebiet fährt mit der Welle mit.
# Baut auf wasser.py und ablauf.py auf.
BREIT, NACH = 2.4, 5.0                # Breite am Kamm entlang und Dauer nach dem Einschlag, in h0


def boden_neu(s, bed):
    """Derselbe Kasten über einem anderen Stück Meeresboden."""
    a = Water(s.dx, (s.nx * s.dx, s.ny * s.dx, s.nz * s.dx), bed); s.bed = bed
    for k in ('wx', 'wy', 'vol', 'svol', 'cut'): setattr(s, k, getattr(a, k))


def weiter(s, riff, m, rng, per=2):
    """Schiebt den Kasten m Zellen zum Strand. Hinten fällt altes Wasser heraus, vorn kommt ruhiges dazu."""
    dx = s.dx; s.x0 += m * dx; bed = Shift(riff, s.x0, s.y0)
    X, Y, Z = [a.ravel() for a in np.meshgrid((np.arange(m * per) + 0.5) / per * dx + (s.nx - m) * dx, (np.arange(s.ny * per) + 0.5) / per * dx, (np.arange(s.nz * per) + 0.5) / per * dx, indexing='ij')]
    j = 0.35 * dx / per; X, Y, Z = [a + rng.uniform(-j, j, len(a)) for a in (X, Y, Z)]; ok = (Y < 1 - s.y0) & (Y > bed(X)); x = s.x - F(m * dx); bleibt = xp.nonzero(x > F(0.05 * dx))[0]; s.x = x
    neu = dict(x=X[ok], y=Y[ok], z=Z[ok])
    for k in ('x', 'y', 'z', 'u', 'v', 'w', 'foam'): setattr(s, k, xp.concatenate([getattr(s, k)[bleibt], xp.asarray(neu.get(k, np.zeros(ok.sum())).astype(np.float32))]))
    s.p = xp.concatenate([s.p[m:], xp.repeat(s.p[-1:], m, 0)]); boden_neu(s, bed)


def unruhe(s, seed):
    """Feinere Unregelmäßigkeiten entlang des Kamms, damit nicht alle Schaumfinger gleich aussehen."""
    rng = np.random.default_rng(seed); kz = 2 * math.pi / (s.nz * s.dx); top = xp.clip((s.y + F(s.y0) - F(1.05)) / F(0.4), 0, 1); wob = xp.zeros_like(s.z)
    for _ in range(12): wob += F(rng.uniform(-1, 1) / 3) * xp.sin(s.z * F(kz * rng.integers(5, 16)) + F(rng.uniform(0, 6.28)))
    s.u = s.u + F(0.05) * wob * top; s.v = s.v + F(0.03) * wob * top


def halb(a):
    """Mittelt je zwei Zellen in jeder Richtung."""
    a = a[:a.shape[0] // 2 * 2, :a.shape[1] // 2 * 2]; a = a[::2] + a[1::2]; a = a[:, ::2] + a[:, 1::2]; return (a[:, :, ::2] + a[:, :, 1::2]) * F(0.125)


def anfang(r, n, seed=7):
    s = slab(r, n, width=2 * round(BREIT * n / 2) / n, seed=seed); unruhe(s, seed + 1); return s


def run3d_voll(r, n, after=NACH, budget=4500, every=0.05, spray=3000, seed=7, fest=False):
    s = anfang(r, n, seed); t0 = time.time(); fr, fo, sp, tt, xx, nxt = [], [], [], [], [], s.t; rng = np.random.default_rng(3); sh = (s.nx, s.ny, s.nz); N = s.nx * s.ny * s.nz; stop = r['hit'] + after; g = 2 if n >= 56 else 1
    print(f'  Gitter {s.nx} x {s.ny} x {s.nz}, {s.x.size:,} Teilchen'); m = max(1, round(0.5 * n)); fein = (lambda a: a) if g == 1 else halb
    while time.time() - t0 < budget and s.t < stop:
        dt = s.step(tol=3e-3, maxit=300); foam_step(s, dt)
        if not fest and s.n % 4 == 0 and float((s.x * (s.u > 0.3)).max()) > s.nx * s.dx - 1.2: weiter(s, r['bed'], m, rng)
        if s.t < nxt: continue
        nxt += every; tt.append(s.t); xx.append(s.x0)
        mm = xp.zeros(N, xp.float32); w0 = xp.zeros(N, xp.float32); wo = (s.x, s.y, s.z, (0.5, 0.5, 0.5), sh)
        for idx, w in s.corners(*wo): mm += splat(N, idx, w * s.foam); w0 += splat(N, idx, w)
        f = (w0.reshape(sh) / F(s.ppc)); f = s.blur(f) / s.svol * (s.vol > 0)
        fr.append(host(fein(xp.clip((f - F(0.5)) / F(0.7) * 254 + 128, 0, 255)).astype(xp.uint8)))
        fo.append(host(fein(xp.clip(mm / xp.maximum(w0, F(0.5)) * 255, 0, 255).reshape(sh)).astype(xp.uint8)) & 0xF8)
        lo = xp.zeros_like(s.x); flat = f.ravel()
        for idx, w in s.corners(*wo): lo += w * flat[idx]
        k = host(xp.nonzero(lo < 0.28)[0]); k = np.sort(rng.choice(k, min(spray, len(k)), replace=False)) if len(k) else k; o = np.zeros((spray, 6), np.int16); kk = xp.asarray(k)
        if len(k): o[:len(k)] = np.stack([host(a[kk]) * 3000 for a in (s.x, s.y, s.z, s.u, s.v, s.w)], 1).clip(-32000, 32000)
        sp.append(o); el = time.time() - t0; rest = el / max(s.t - tt[0], 1e-3) * (stop - s.t) if s.t > tt[0] else 0
        say(f'  3D: Zeit {s.t:5.2f} von {stop:.2f}, {el / s.n * 1000:.0f} ms je Schritt, {len(k)} Tropfen, noch etwa {rest / 60:.0f} Minuten')
    took = time.time() - t0; say(f'  3D: fertig in {took / 60:.1f} Minuten, {s.n} Schritte, das Gebiet ist {xx[-1] - xx[0]:.1f} mitgefahren', True)
    return dict(n=n // g, x0=xx[0], y0=s.y0, xs=np.array(xx, np.float32), f=np.array(fr), foam=np.array(fo), spray=np.array(sp), t=np.array(tt, np.float32), sec=took, steps=s.n, parts=int(s.x.size), hit=r['hit'], full=s.t >= stop, gerechnet=n)


def sektion_sichern(pfad, r, d, karte, klein):
    w = dict(typ=r['name'], n=r['n'], L=r['L'], hoch=HOCH, toe=TOE, einschlag=r['hit'], sekunden=r['sec'], schritte=r['steps'], volumen=r['vol'], tempo=40, **SEKTION[r['name']])
    kopf = dict(version=2, karte=karte, klein=klein, welle=w, weisswasser=dict(n=d['n'], gerechnet=d['gerechnet'], x0=d['x0'], y0=d['y0'], sekunden=d['sec'], schritte=d['steps'], teilchen=d['parts'], fertig=bool(d['full']), tropfen=3000))
    save(pfad, kopf, dict(f2=r['f'], u2=r['u'], v2=r['v'], t2=r['t'], f3=d['f'], foam3=d['foam'], tropfen=d['spray'], t3=d['t'], x3=d['xs']))


def aufraeumen():
    if GPU and hasattr(xp, 'get_default_memory_pool'): xp.get_default_memory_pool().free_all_blocks()


def stufe(r, stufen, grenze):
    """Nimmt die feinste Stufe, die in den Speicher der Karte passt und rechtzeitig fertig wird."""
    for n in stufen:
        try:
            s = anfang(r, n)
            for _ in range(3): dt = s.step(tol=3e-3, maxit=300)
            float(s.x[0]); t0 = time.time(); t1 = s.t
            for _ in range(6): s.step(tol=3e-3, maxit=300); foam_step(s, dt)
            float(s.x[0]); dauer = (time.time() - t0) / (s.t - t1) * (NACH + 0.4) * 1.15                     # später ist mehr verspritzt, das dauert etwas länger
        except Exception as e:
            if 'memory' not in (type(e).__name__ + str(e)).lower(): raise
            print(f'  Feinheit {n}: zu wenig Speicher auf der Karte'); dauer = 1e9
        s = None; aufraeumen()
        if dauer < 1e9: print(f'  Feinheit {n}: etwa {dauer / 60:.0f} Minuten')
        if dauer < grenze: break
    return n
