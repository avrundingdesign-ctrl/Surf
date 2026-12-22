# Probe des Colab-Notebooks ohne GPU, sehr grob, etwa eine Minute je Sektion (braucht numpy und pillow):
#   SZURF_KLEIN=weich python werkzeug/notebook_probe.py <Zielordner> [streng]
# Führt die Zellen des Notebooks der Reihe nach aus. Mit "streng": ein Ersatz für CuPy, der Host- und GPU-Felder nicht mischen lässt
import sys, os, json, types, numpy as np
NB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'colab', 'szurf_voll.ipynb'); os.environ.setdefault('SZURF_KLEIN', 'hohl'); os.makedirs(sys.argv[1], exist_ok=True); os.chdir(sys.argv[1]); used = set()
if len(sys.argv) > 2:
    class Dev(np.ndarray):
        def __array_ufunc__(self, uf, how, *inp, out=None, **kw):
            for a in list(inp) + list(out or ()):
                if isinstance(a, (np.ndarray, np.generic)) and not isinstance(a, Dev): raise TypeError(f'gemischt: {uf.__name__} mit {type(a).__name__} {getattr(a, "dtype", "")}')
            used.add('ufunc.' + uf.__name__ + ('' if how == '__call__' else '.' + how)); raw = lambda a: a.view(np.ndarray) if isinstance(a, Dev) else a
            r = getattr(uf, how)(*[raw(a) for a in inp], **({'out': tuple(raw(o) for o in out)} if out else {}), **kw)
            if out: return out[0]
            r = np.asarray(r); assert r.dtype != np.float64 or any(getattr(a, 'dtype', None) == np.float64 for a in inp) or kw.get('dtype') is not None, f'float64 aus {uf.__name__}'
            return r.view(Dev)
        def __array_function__(self, f, t, a, k): raise TypeError('numpy-Funktion auf GPU-Feld: ' + f.__name__)
        def __getitem__(self, i):
            for q in (i if isinstance(i, tuple) else (i,)):
                if isinstance(q, np.ndarray) and not isinstance(q, Dev): raise TypeError('Index vom Host')
            r = np.ndarray.__getitem__(self, i); return r if isinstance(r, np.ndarray) else np.asarray(r).view(Dev)
        def sum(self, *a, **k): used.add('ndarray.sum'); return np.asarray(self.view(np.ndarray).sum(*a, **k)).view(Dev)
        def max(self, *a, **k): used.add('ndarray.max'); return np.asarray(self.view(np.ndarray).max(*a, **k)).view(Dev)
    m = types.ModuleType('cupy')
    def wrap(name):
        f = getattr(np, name)
        def g(*a, **k):
            used.add('xp.' + name)
            for q in a:
                if name != 'asarray' and isinstance(q, (np.ndarray, np.generic)) and not isinstance(q, Dev): raise TypeError(f'xp.{name} mit Host-Feld')
            raw = [q.view(np.ndarray) if isinstance(q, Dev) else [p.view(np.ndarray) if isinstance(p, Dev) else 1/0 for p in q] if isinstance(q, list) else q for q in a]; r = f(*raw, **k)
            if name == 'nonzero': return tuple(q.view(Dev) for q in r)
            r = np.asarray(r); assert r.dtype != np.float64 or name == 'asarray' and raw[0].dtype == np.float64, f'float64 aus xp.{name}'
            return r.view(Dev)
        return g
    for n in 'zeros zeros_like asarray clip floor sqrt abs maximum minimum where roll argsort nonzero sin concatenate repeat'.split(): setattr(m, n, wrap(n))
    for n in 'float32 float64 int32 int8 uint8'.split(): setattr(m, n, getattr(np, n))
    def asnumpy(a): assert isinstance(a, Dev), 'asnumpy auf Host-Feld'; return np.array(a.view(np.ndarray))
    m.asnumpy = asnumpy; m.cuda = types.SimpleNamespace(runtime=types.SimpleNamespace(getDeviceProperties=lambda i: {'name': b'Ersatz'}))
    x = types.ModuleType('cupyx')
    def scatter_add(a, i, v): assert isinstance(a, Dev) and isinstance(i, Dev) and isinstance(v, Dev) and v.dtype == a.dtype == np.float32 and i.dtype == np.int32, (i.dtype, v.dtype); np.add.at(a.view(np.ndarray), i.view(np.ndarray), v.view(np.ndarray))
    x.scatter_add = scatter_add; sys.modules['cupy'] = m; sys.modules['cupyx'] = x
ip = types.ModuleType('IPython'); d = types.ModuleType('IPython.display'); d.Image = lambda p: p; d.display = lambda p: print('Bild:', p, os.path.getsize(p) // 1000, 'kB'); sys.modules['IPython'] = ip; sys.modules['IPython.display'] = d
g = {'__name__': '__main__'}
for c in json.load(open(NB, encoding='utf8'))['cells']:
    if c['cell_type'] == 'code': exec(compile(''.join(c['source']), c['source'][0].strip(), 'exec'), g)
print('GPU-Zweig:', g['GPU']); print('benutzt:', ' '.join(sorted(used)))
