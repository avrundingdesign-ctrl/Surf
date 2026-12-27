# Holt Ausschnitte aus Sentinel-2-Bildern (Copernicus, frei, AWS ohne Konto): python colab/sentinel.py  ->  daten/uluwatu/sentinel/<Bild>.npz
# Es werden nur die Kacheln geladen, die den Ausschnitt berühren, nicht das ganze Bild. Bänder: B02 blau, B03 grün, B04 rot, B08 nahes Infrarot, 10 m je Punkt
import json, os, struct, sys, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)
ZIEL = os.path.join(HIER, '..', 'daten', 'uluwatu', 'sentinel'); AUSSCHNITT = (287200, 9023600, 292400, 9028400)      # West, Süd, Ost, Nord in UTM 50 Süd
BAENDER, ZAHL, UA = ('B02', 'B03', 'B04', 'B08'), 24, {'User-Agent': 'cog-reader/1.0'}
geladen = [0]


def hole(url, von, laenge):
    for v in range(4):
        try:
            d = urllib.request.urlopen(urllib.request.Request(url, headers={**UA, 'Range': f'bytes={von}-{von + laenge - 1}'}), timeout=60).read(); geladen[0] += len(d); return d
        except Exception:
            if v == 3: raise


def band(url):
    """Ausschnitt eines Bands als uint16, Zeile 0 im Norden."""
    d = hole(url, 0, 65536); assert d[:4] == b'II*\0', url; off, = struct.unpack('<I', d[4:8]); n, = struct.unpack('<H', d[off:off + 2]); t = {}
    for i in range(n):
        tag, typ, c = struct.unpack('<HHI', d[off + 2 + i * 12:off + 10 + i * 12]); g, z = {3: (2, 'H'), 4: (4, 'I'), 12: (8, 'd')}.get(typ, (0, '')); o = off + 10 + i * 12
        if not g: continue
        if g * c > 4: o, = struct.unpack('<I', d[o:o + 4])
        t[tag] = struct.unpack('<' + z * c, d[o:o + g * c] if o + g * c <= len(d) else hole(url, o, g * c))
    b, k = t[256][0], t[322][0]; assert t[258][0] == 16 and t[259][0] in (8, 32946) and t.get(317, (1,))[0] == 2, (url, t[259]); s = t[33550][0]; w0, n0 = t[33922][3], t[33922][4]; quer = -(-b // k)
    x0, x1, y0, y1 = int((AUSSCHNITT[0] - w0) // s), int((AUSSCHNITT[2] - w0) // s), int((n0 - AUSSCHNITT[3]) // s), int((n0 - AUSSCHNITT[1]) // s); a = np.zeros((y1 - y0, x1 - x0), np.uint16)
    for j in range(y0 // k, (y1 - 1) // k + 1):
        for i in range(x0 // k, (x1 - 1) // k + 1):
            q = j * quer + i
            if not t[325][q]: continue
            m = np.cumsum(np.frombuffer(zlib.decompress(hole(url, t[324][q], t[325][q])), '<u2').reshape(k, k), 1, dtype=np.uint16)
            r0, r1, c0, c1 = max(y0, j * k), min(y1, (j + 1) * k), max(x0, i * k), min(x1, (i + 1) * k); a[r0 - y0:r1 - y0, c0 - x0:c1 - x0] = m[r0 - j * k:r1 - j * k, c0 - i * k:c1 - i * k]
    return a


def bild(f):
    ziel = os.path.join(ZIEL, f['id'] + '.npz')
    if os.path.exists(ziel): return f['id'], 'da'
    try: o = {b: band(f['assets'][n]['href']) for b, n in zip(BAENDER, ('blue', 'green', 'red', 'nir'))}
    except Exception as e: return f['id'], 'FEHLER ' + str(e)[:80]
    np.savez_compressed(ziel, ecke=np.array(AUSSCHNITT), zeit=f['properties']['datetime'], wolken=f['properties']['eo:cloud_cover'], abzug=0 if f['properties'].get('earthsearch:boa_offset_applied') else 1, **o); return f['id'], 'neu'


if __name__ == '__main__':
    os.makedirs(ZIEL, exist_ok=True); frage = dict(collections=['sentinel-2-l2a'], intersects=dict(type='Point', coordinates=[115.085, -8.815]), query={'eo:cloud_cover': {'lt': 12}}, limit=100)
    f = json.load(urllib.request.urlopen(urllib.request.Request('https://earth-search.aws.element84.com/v1/search', json.dumps(frage).encode(), {**UA, 'Content-Type': 'application/json'}), timeout=60))['features']
    tage = {}; [tage.setdefault(x['properties']['datetime'][:10], x) for x in sorted(f, key=lambda x: x['properties']['eo:cloud_cover'])]; f = sorted(tage.values(), key=lambda x: x['properties']['eo:cloud_cover'])[:ZAHL]
    with ThreadPoolExecutor(6) as p: r = list(p.map(bild, f))
    for x in r: print(*x)
    print(len(f), 'Bilder,', round(geladen[0] / 1e6, 1), 'MB geladen')
