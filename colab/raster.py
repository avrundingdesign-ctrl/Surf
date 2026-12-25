# Liest Höhenraster (GeoTIFF, 32-Bit-Kommazahlen, Deflate, Predictor 3) ohne Zusatzpakete.
# So sind die Laserkacheln und das Tiefenmodell der NOAA und die Kacheln von Copernicus GLO-30 gepackt.
import math, struct, zlib
import numpy as np


def geotiff(pfad, fenster=None):
    """Raster [Zeile von Nord, Spalte von West], Länge und Breite der Nordwestecke, Schritte in Grad.
    fenster = (West, Süd, Ost, Nord) in Grad liest nur die Blöcke, die es berühren, der Rest bleibt NaN."""
    d = open(pfad, 'rb').read(); assert d[:4] == b'II*\0', pfad; off, = struct.unpack('<I', d[4:8]); n, = struct.unpack('<H', d[off:off + 2]); t = {}
    for i in range(n):
        tag, typ, c = struct.unpack('<HHI', d[off + 2 + i * 12:off + 10 + i * 12]); g, z = {2: (1, 's'), 3: (2, 'H'), 4: (4, 'I'), 12: (8, 'd')}.get(typ, (0, ''))
        if not g: continue
        o = off + 10 + i * 12
        if g * c > 4: o, = struct.unpack('<I', d[o:o + 4])
        t[tag] = d[o:o + c] if typ == 2 else struct.unpack('<' + z * c, d[o:o + g * c])
    b, h, k = t[256][0], t[257][0], t[322][0]; assert t[258][0] == 32 and t[259][0] in (8, 32946) and t[317][0] == 3 and t[323][0] == k, (pfad, t[259], t[317])
    sx, sy = t[33550][:2]; lo, la = t[33922][3] - t[33922][0] * sx, t[33922][4] + t[33922][1] * sy; a = np.full((h, b), np.nan, np.float32); quer = math.ceil(b / k)
    for i, (o, l) in enumerate(zip(t[324], t[325])):
        y, x = (i // quer) * k, (i % quer) * k
        if fenster and (lo + x * sx > fenster[2] or lo + (x + k) * sx < fenster[0] or la - y * sy < fenster[1] or la - (y + k) * sy > fenster[3]) or not l: continue
        q = np.frombuffer(zlib.decompress(d[o:o + l]), np.uint8).reshape(k, k * 4); q = np.cumsum(q, 1, dtype=np.uint8).reshape(k, 4, k)          # Bytes erst aufsummieren, dann die vier Ebenen verzahnen
        a[y:y + k, x:x + k] = np.ascontiguousarray(q.transpose(0, 2, 1)).view('>f4')[..., 0][:h - y, :b - x]
    if 42113 in t: leer = float(t[42113].split(b'\0')[0]); a[a <= leer * 0.999 if leer < 0 else a == leer] = np.nan
    return a, lo, la, sx, sy


def streifen(pfad):
    """Ungepacktes GeoTIFF in Metern, wie es der Dienst des IGN liefert. Raster [Zeile von Nord, Spalte von West], Ost und Nord der Nordwestecke, Schritt."""
    d = open(pfad, 'rb').read(); assert d[:4] == b'II*\0', pfad; off, = struct.unpack('<I', d[4:8]); n, = struct.unpack('<H', d[off:off + 2]); t = {}
    for i in range(n):
        tag, typ, c = struct.unpack('<HHI', d[off + 2 + i * 12:off + 10 + i * 12]); g, z = {2: (1, 's'), 3: (2, 'H'), 4: (4, 'I'), 12: (8, 'd')}.get(typ, (0, '')); o = off + 10 + i * 12
        if not g: continue
        if g * c > 4: o, = struct.unpack('<I', d[o:o + 4])
        t[tag] = d[o:o + c] if typ == 2 else struct.unpack('<' + z * c, d[o:o + g * c])
    assert t[258][0] == 32 and t[259][0] == 1 and t[339][0] == 3 and t[277][0] == 1, pfad; a = np.frombuffer(b''.join(d[o:o + l] for o, l in zip(t[273], t[279])), '<f4').reshape(t[257][0], t[256][0]).copy()
    if 42113 in t: a[a == np.float32(t[42113].split(b'\0')[0])] = np.nan
    a[a < -9000] = np.nan; s = t[33550][0]; return a, t[33922][3] - t[33922][0] * s, t[33922][4] + t[33922][1] * s, s
