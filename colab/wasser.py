# Wassersimulation (FLIP) für Szurf. Läuft mit CuPy auf der GPU und mit NumPy auf dem Prozessor.
#
# Einheiten: Wassertiefe vor dem Riff h0 = 1, Erdbeschleunigung g = 1. Das Spiel skaliert später.
# x zeigt zum Strand, y nach oben (0 = tiefer Meeresboden, 1 = Ruhewasser), z am Kamm entlang.
import math, time
import numpy as np

try:
    import cupy as xp
    xp.zeros(1, xp.float32)                 # schlägt fehl, wenn keine GPU da ist
    GPU = True
    try:
        from cupyx import scatter_add as _scatter
    except ImportError:
        _scatter = lambda a, i, v: xp.add.at(a, i, v)
except Exception:
    xp = np
    GPU = False

F = float          # einfache Python-Zahlen lassen die Felder bei float32


def host(a):
    return xp.asnumpy(a) if GPU else np.asarray(a)


def splat(n, idx, w):
    """Summiert w auf die Gitterpunkte idx."""
    if GPU:
        out = xp.zeros(n, xp.float32)
        _scatter(out, idx, w)
        return out
    return np.bincount(idx, w, n).astype(np.float32)


def solitary(eps, X, y):
    """Einzelwelle nach Grimshaw, dritte Ordnung. X = Abstand vom Kamm, y = Höhe über dem Boden."""
    a = math.sqrt(0.75 * eps) * (1 - 5 / 8 * eps + 71 / 128 * eps * eps)
    s = 1 / np.cosh(np.clip(a * X, -40, 40)); t = np.tanh(a * X)
    s2, s4, s6, t2, y2 = s**2, s**4, s**6, t**2, y * y
    eta = eps * s2 - 0.75 * eps**2 * s2 * t2 + eps**3 * (5 / 8 * s2 * t2 - 101 / 80 * s4 * t2)
    u = (eps * s2 - eps**2 * (-0.25 * s2 + s4 + y2 * (1.5 * s2 - 2.25 * s4))
         - eps**3 * (19 / 40 * s2 + 0.2 * s4 - 1.2 * s6 + y2 * (-1.5 * s2 - 3.75 * s4 + 7.5 * s6)
                     + y2 * y2 * (-0.375 * s2 + 45 / 16 * s4 - 45 / 16 * s6)))
    v = math.sqrt(3 * eps) * y * t * (eps * s2 - eps**2 * (0.375 * s2 + 2 * s4 + y2 * (0.5 * s2 - 1.5 * s4))
         - eps**3 * (49 / 640 * s2 - 17 / 20 * s4 - 18 / 5 * s6 + y2 * (-13 / 16 * s2 - 25 / 16 * s4 + 7.5 * s6)
                     + y2 * y2 * (-3 / 40 * s2 + 9 / 8 * s4 - 27 / 16 * s6)))
    return eta, u, v, math.sqrt(1 + eps - eps**2 / 20 - 3 / 70 * eps**3)


class Reef:
    """Meeresboden: flach, dann eine Rampe, dann ein ebenes Riff mit Wassertiefe `depth`."""
    def __init__(self, start=99.0, slope=0.1, depth=1.0):
        self.start, self.slope, self.top = start, slope, 1 - depth

    def __call__(self, x, m=np):
        r = 0.6 * self.slope                              # Knicke leicht abrunden
        a = (x - self.start) * self.slope
        ramp = 0.5 * (a + m.sqrt(a * a + r * r)) if self.top > 0 else 0 * a
        return self.top - 0.5 * ((self.top - ramp) + m.sqrt((self.top - ramp) ** 2 + r * r)) + 0.5 * (math.sqrt(self.top ** 2 + r * r) - self.top) if self.top > 0 else ramp

    def grad(self, x, m=np):
        e = F(1e-2)
        return (self(x + e, m) - self(x - e, m)) / (2 * e)


class Water:
    def __init__(self, dx, size, bed, flip=0.985, cfl=1.0):
        self.dx = dx; self.bed = bed; self.flip = flip; self.cfl = cfl; self.t = 0.0; self.n = 0
        nx, ny, nz = [max(1, int(round(s / dx))) for s in size]
        self.nx, self.ny, self.nz = nx, ny, nz
        # Offene Anteile der Zellen und Zellwände über dem Meeresboden
        xf = (np.arange(nx + 1)) * dx; yf = np.arange(ny + 1) * dx; sub = (np.arange(8) + 0.5) / 8
        bf = bed(xf); bs = bed((np.arange(nx)[:, None] + sub[None]) * dx)            # (nx, 8)
        wx = np.clip((yf[None, 1:] - bf[:, None]) / dx, 0, 1); wx[0] = wx[-1] = 0
        wy = (bs[:, None, :] < yf[None, :, None]).mean(2); wy[:, 0] = 0
        vol = np.clip((yf[None, 1:, None] - bs[:, None, :]) / dx, 0, 1).mean(2)
        dry = vol < 0.08; vol[dry] = 0                                           # fast ganz im Boden: gilt als Boden
        wx[1:][dry] = 0; wx[:-1][dry] = 0; wy[:, 1:][dry] = 0; wy[:, :-1][dry] = 0
        up = lambda a: xp.asarray(np.repeat(a[:, :, None], nz, 2).astype(np.float32))
        self.wx, self.wy, self.vol = up(np.where(wx < 0.03, 0, wx)), up(np.where(wy < 0.03, 0, wy)), up(vol)
        self.svol = xp.maximum(self.blur(self.vol), F(1e-3)); self.cut = (self.vol > 0) & (self.vol < 0.999)
        self.p = xp.zeros((nx, ny, nz), xp.float32)
        self.iters = 0

    # --- Gitterhelfer ---
    def blur(self, a):
        for ax in (0, 1) + ((2,) if self.nz > 1 else ()):
            if ax == 2:
                a = 0.5 * a + 0.25 * (xp.roll(a, 1, 2) + xp.roll(a, -1, 2))
            else:
                b = 0.5 * a; lo = [slice(None)] * 3; hi = [slice(None)] * 3; lo[ax] = slice(None, -1); hi[ax] = slice(1, None)
                lo, hi = tuple(lo), tuple(hi)
                b[hi] += 0.25 * a[lo]; b[lo] += 0.25 * a[hi]; a = b
        return a

    def nbsum(self, a):
        s = xp.zeros_like(a)
        s[1:] += a[:-1]; s[:-1] += a[1:]; s[:, 1:] += a[:, :-1]; s[:, :-1] += a[:, 1:]
        if self.nz > 1: s += xp.roll(a, 1, 2) + xp.roll(a, -1, 2)
        return s

    def spread(self, fields, valid, layers=4):
        """Setzt Geschwindigkeiten ein paar Zellen weit in die Luft und in den Boden fort."""
        m = valid.astype(xp.float32); fields = [f * m for f in fields]
        for _ in range(layers):
            d = self.nbsum(m); new = (m == 0) & (d > 0); inv = 1 / xp.maximum(d, F(1))
            fields = [xp.where(new, self.nbsum(f) * inv, f) for f in fields]
            m = xp.where(new, F(1), m)
        return fields

    def corners(self, x, y, z, off, shape):
        """Die 4 (2D) oder 8 (3D) Nachbarpunkte jedes Teilchens mit Gewicht."""
        i0 = 1 / self.dx; nx, ny, nz = shape
        gx = x * F(i0) - F(off[0]); gy = y * F(i0) - F(off[1])
        i = xp.clip(xp.floor(gx), 0, nx - 2); j = xp.clip(xp.floor(gy), 0, ny - 2)
        fx = xp.clip(gx - i, 0, 1); fy = xp.clip(gy - j, 0, 1)
        base = (i.astype(xp.int32) * ny + j.astype(xp.int32)) * nz
        if nz == 1:
            for a in (0, 1):
                wa = fx if a else 1 - fx
                for b in (0, 1): yield base + a * ny + b, wa * (fy if b else 1 - fy)
            return
        gz = z * F(i0) - F(off[2]); k = xp.floor(gz); fz = gz - k; k = k.astype(xp.int32)
        k0 = k % nz; k1 = (k + 1) % nz
        for a in (0, 1):
            wa = fx if a else 1 - fx
            for b in (0, 1):
                wb = wa * (fy if b else 1 - fy); bb = base + (a * ny + b) * nz
                yield bb + k0, wb * (1 - fz)
                yield bb + k1, wb * fz

    OFF = ((0.0, 0.5, 0.5), (0.5, 0.0, 0.5), (0.5, 0.5, 0.0))

    def shape(self, c):
        return (self.nx + (c == 0), self.ny + (c == 1), self.nz)

    def comps(self):
        return (0, 1, 2) if self.nz > 1 else (0, 1)

    def gather(self, grids, c, x, y, z):
        out = [xp.zeros_like(x) for _ in grids]
        flat = [g.ravel() for g in grids]
        for idx, w in self.corners(x, y, z, self.OFF[c], self.shape(c)):
            for o, g in zip(out, flat): o += w * g[idx]
        return out

    # --- Teilchen ---
    def seed(self, fn, per=None, rng=None, x0=0.0, x1=None):
        """Füllt Wasser ein. fn(x, y) -> (Wasser ja/nein, u, v)."""
        per = per or (3 if self.nz == 1 else 2); rng = rng or np.random.default_rng(1); dx = self.dx
        nz = self.nz * per if self.nz > 1 else 1
        X, Y = np.meshgrid((np.arange(self.nx * per) + 0.5) / per * dx, (np.arange(self.ny * per) + 0.5) / per * dx, indexing='ij')
        X, Y = X.ravel(), Y.ravel()
        X = np.repeat(X, nz); Y = np.repeat(Y, nz); Z = np.tile((np.arange(nz) + 0.5) / (per if nz > 1 else 1) * dx, len(X) // nz)
        j = 0.35 * dx / per
        X = X + rng.uniform(-j, j, len(X)); Y = Y + rng.uniform(-j, j, len(X)); Z = Z + (rng.uniform(-j, j, len(X)) if nz > 1 else 0)
        ok, u, v = fn(X, Y); ok = ok & (Y > self.bed(X))
        self.set(X[ok], Y[ok], Z[ok], u[ok], v[ok], np.zeros(ok.sum()))
        self.ppc = per ** (3 if self.nz > 1 else 2)

    def set(self, *q):
        self.x, self.y, self.z, self.u, self.v, self.w = [xp.asarray(np.asarray(a, np.float32)) for a in q]

    def fill(self):
        m = xp.zeros(self.nx * self.ny * self.nz, xp.float32)
        for idx, w in self.corners(self.x, self.y, self.z, (0.5, 0.5, 0.5), (self.nx, self.ny, self.nz)): m += splat(m.size, idx, w)
        return self.blur(m.reshape(self.nx, self.ny, self.nz) / F(self.ppc)) / self.svol

    def sort(self):
        i = xp.clip((self.x / F(self.dx)).astype(xp.int32), 0, self.nx - 1); j = xp.clip((self.y / F(self.dx)).astype(xp.int32), 0, self.ny - 1)
        key = i * self.ny + j
        if self.nz > 1: key = key * self.nz + xp.clip((self.z / F(self.dx)).astype(xp.int32), 0, self.nz - 1)
        o = xp.argsort(key)
        for a in ('x', 'y', 'z', 'u', 'v', 'w') + (('foam',) if hasattr(self, 'foam') else ()): setattr(self, a, getattr(self, a)[o])

    # --- Druck ---
    def solve(self, div, cx, cy, cz, diag, wet, tol, maxit):
        def A(p):
            q = diag * p
            q[1:] -= cx[1:-1] * p[:-1]; q[:-1] -= cx[1:-1] * p[1:]
            q[:, 1:] -= cy[:, 1:-1] * p[:, :-1]; q[:, :-1] -= cy[:, 1:-1] * p[:, 1:]
            if cz is not None: q -= cz * xp.roll(p, 1, 2) + xp.roll(cz * 1, -1, 2) * xp.roll(p, -1, 2)
            return q
        inv = xp.where(wet, 1 / xp.maximum(diag, F(1e-6)), F(0))
        p = self.p * wet; r = (div - A(p)) * wet; z = inv * r; d = z; rz = (r * z).sum()
        goal = max(float(xp.abs(div * wet).max()) * tol, 1e-9); k = 0
        while k < maxit:
            for _ in range(10):
                q = A(d) * wet; a = rz / xp.maximum((d * q).sum(), F(1e-30))
                p = p + a * d; r = r - a * q; z = inv * r; rn = (r * z).sum(); d = z + (rn / xp.maximum(rz, F(1e-30))) * d; rz = rn; k += 1
            if float(xp.abs(r).max()) < goal: break
        self.iters = k
        return p

    def step(self, dtmax=0.05, tol=1e-3, maxit=600):
        dx = self.dx; vel = [self.u, self.v, self.w]; cs = self.comps()
        vmax = float(xp.sqrt(sum(vel[c] ** 2 for c in cs)).max())
        dt = min(dtmax, self.cfl * dx / max(vmax, 0.3)); self.dt = dt
        # Teilchen -> Gitter
        old, val = [], []
        for c in cs:
            sh = self.shape(c); n = sh[0] * sh[1] * sh[2]; mom = xp.zeros(n, xp.float32); mass = xp.zeros(n, xp.float32)
            for idx, w in self.corners(self.x, self.y, self.z, self.OFF[c], sh): mom += splat(n, idx, w * vel[c]); mass += splat(n, idx, w)
            old.append((mom / xp.maximum(mass, F(1e-6))).reshape(sh)); val.append((mass > 1e-4).reshape(sh))
        fill = self.fill(); self.f = fill
        wet = (fill > 0.5) & (self.vol > 0)
        wet[:, :-1] |= self.cut[:, :-1] & wet[:, 1:]                              # angeschnittene Bodenzellen unter Wasser sind nass
        new = [o.copy() for o in old]; new[1] -= F(dt)
        # Freie Oberfläche liegt dort, wo die Füllung 0,5 kreuzt (genauer als ganze Zellen)
        phi = xp.where(wet, xp.maximum(fill - F(0.5), F(0.02)), xp.minimum(fill - F(0.5), F(0)))
        def theta(a, b, wa, wb):          # Kehrwert des nassen Anteils zwischen zwei Zellmitten
            t = xp.where(wa == wb, F(1), xp.maximum(a, b) / xp.maximum(xp.abs(a - b), F(1e-6)))
            return 1 / xp.clip(t, F(0.12), F(1))
        both = lambda a, b: a & b
        tx = theta(phi[1:], phi[:-1], wet[1:], wet[:-1]); ty = theta(phi[:, 1:], phi[:, :-1], wet[:, 1:], wet[:, :-1])
        gx, gy = self.wx[1:-1] * tx, self.wy[:, 1:-1] * ty
        diag = xp.zeros_like(fill); diag[1:] += gx; diag[:-1] += gx; diag[:, 1:] += gy; diag[:, :-1] += gy
        cx = xp.zeros_like(self.wx); cy = xp.zeros_like(self.wy); cz = None
        cx[1:-1] = gx * both(wet[1:], wet[:-1]); cy[:, 1:-1] = gy * both(wet[:, 1:], wet[:, :-1])
        U = self.wx * new[0]; V = self.wy * new[1]
        div = -(U[1:] - U[:-1] + V[:, 1:] - V[:, :-1])
        if self.nz > 1:
            wb = xp.roll(wet, 1, 2); gz = self.vol * theta(phi, xp.roll(phi, 1, 2), wet, wb); cz = gz * both(wet, wb)
            diag += gz + xp.roll(gz, -1, 2); W = self.vol * new[2]; div -= xp.roll(W, -1, 2) - W
        # Zusammengedrückte Teilchen wieder auseinanderschieben, sonst verliert die Welle Volumen
        div += xp.clip(fill - F(1.0), 0, 0.5) * self.vol * F(0.12 * dx / dt)
        wet &= diag > 1e-4
        p = self.solve(div * wet, cx, cy, cz, diag, wet, tol, maxit); self.p = p; self.wet = wet
        pw = p * wet
        new[0][1:-1] -= (pw[1:] - pw[:-1]) * tx * (wet[1:] | wet[:-1]); new[1][:, 1:-1] -= (pw[:, 1:] - pw[:, :-1]) * ty * (wet[:, 1:] | wet[:, :-1])
        if self.nz > 1: new[2] -= (pw - xp.roll(pw, 1, 2)) * theta(phi, xp.roll(phi, 1, 2), wet, wb) * (wet | wb)
        val[0] &= self.wx > 0; val[1] &= self.wy > 0
        new[0][0] = 0; new[0][-1] = 0
        # Gitter -> Teilchen, dann mitströmen (Mittelpunktregel)
        grid = []
        for n, c in enumerate(cs):
            a, b = self.spread([new[n], old[n]], val[n]); grid.append(a)
            pn, po = self.gather([a, b], c, self.x, self.y, self.z)
            vel[c] = pn + F(self.flip) * (vel[c] - po)
        self.u, self.v = vel[0], vel[1]; self.grid = grid
        if self.nz > 1: self.w = vel[2]
        pos = [self.x, self.y, self.z]; h = F(dt)
        k1 = [self.gather([grid[n]], c, *pos)[0] for n, c in enumerate(cs)]
        mid = [pos[c] + 0.5 * h * k1[c] if c < len(k1) else pos[c] for c in range(3)]
        k2 = [self.gather([grid[n]], c, *mid)[0] for n, c in enumerate(cs)]
        for n, c in enumerate(cs): pos[c] = pos[c] + h * k2[n]
        self.x, self.y, self.z = pos
        self.collide(); self.t += dt; self.n += 1
        if GPU and self.n % 40 == 0: self.sort()
        return dt

    def collide(self):
        e = F(0.05 * self.dx); L = F(self.nx * self.dx); H = F(self.ny * self.dx)
        self.x = xp.clip(self.x, e, L - e); self.y = xp.minimum(self.y, H - e)
        if self.nz > 1: self.z = self.z % F(self.nz * self.dx)
        b = self.bed(self.x, xp).astype(xp.float32) + e; g = self.bed.grad(self.x, xp).astype(xp.float32); hit = self.y < b
        l = 1 / xp.sqrt(1 + g * g); vn = xp.minimum((self.v - g * self.u) * l, 0) * hit
        self.u = self.u + vn * g * l; self.v = self.v - vn * l; self.y = xp.where(hit, b, self.y)
        k = self.x <= e * 1.01; self.u = xp.where(k & (self.u < 0), F(0), self.u)

    def energy(self):
        m = self.dx ** (3 if self.nz > 1 else 2) / self.ppc
        kin = 0.5 * float((self.u ** 2 + self.v ** 2 + self.w ** 2).sum(dtype=xp.float64)) * m
        return kin, float(self.y.sum(dtype=xp.float64)) * m
