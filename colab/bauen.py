# Baut aus den .py-Dateien das Notebook szurf_testlauf.ipynb. Aufruf: python colab/bauen.py
import json, os
D = os.path.dirname(os.path.abspath(__file__)); lies = lambda n: open(os.path.join(D, n), encoding='utf8').read()
zellen = []
def text(t): zellen.append(dict(cell_type='markdown', metadata={}, source=t.strip().splitlines(True)))
def code(t, titel, zu=False): zellen.append(dict(cell_type='code', execution_count=None, outputs=[], metadata={'cellView': 'form'} if zu else {}, source=(f'#@title {titel}\n' + t.strip()).splitlines(True)))

text('''
# Szurf: Testlauf für die brechende Welle

1. Oben im Menü **Laufzeit → Laufzeittyp ändern** öffnen und prüfen, dass **T4-GPU** gewählt ist.
2. **Laufzeit → Alle ausführen** klicken.
3. Am Ende lädt der Browser **`szurf_test.szurf`** herunter. Fragt Chrome nach, bitte erlauben.
4. Die Datei in den Ordner `szurf` legen und Claude Bescheid geben.
5. Danach **Laufzeit → Laufzeit trennen und löschen**, damit keine Recheneinheiten weiterlaufen.

Es wird nichts installiert und nichts von deinem Google Drive gelesen.
''')
code('''
import os, time
KLEIN = bool(os.environ.get('SZURF_KLEIN'))         # nur für die Probe ohne GPU
STUFEN_2D, STUFEN_3D, N_PROBE = ((24, 20), (12, 10), 12) if KLEIN else ((64, 48, 36), (32, 24, 18), 48)      # Feinheit: Gitterzellen je Wassertiefe
MAX_2D, MAX_3D = 480, 600                            # spätestens nach so vielen Sekunden ist Schluss
START = time.time()
''', 'Einstellungen')
code(lies('wasser.py'), 'Wassersimulation', True)
code(lies('ablauf.py'), 'Ablauf', True)
code(lies('bilder.py'), 'Vorschaubilder', True)
code('''
if not GPU and not KLEIN:
    raise SystemExit('Es ist keine GPU aktiv. Bitte oben Laufzeit -> Laufzeittyp ändern -> T4 GPU wählen und dann noch einmal alles ausführen.')
KARTE = xp.cuda.runtime.getDeviceProperties(0)['name'].decode() if GPU else 'Prozessor'
print('Rechnet auf:', KARTE)
''', 'Grafikkarte prüfen')
code('''
print('Teil 1: Eine Welle läuft über das Riff und bricht')
N2 = feinheit(lambda n: becken('hohl', n)[0], STUFEN_2D, 17, MAX_2D)
welle = run2d('hohl', N2, budget=MAX_2D)
try:
    from IPython.display import Image, display
    display(Image(gif2d(welle)))
except Exception as e: print('Vorschau ging nicht:', repr(e))
''', 'Teil 1: die brechende Welle')
code('''
print('Teil 2: Aus der Lippe wird Weißwasser, jetzt in 3D')
if welle['hit']:
    N3 = feinheit(lambda n: slab(welle, n), STUFEN_3D, 9, MAX_3D)
    wasser3d = run3d(welle, N3, budget=MAX_3D)
else: wasser3d = None
try:
    if wasser3d: display(Image(gif3d(wasser3d)))
except Exception as e: print('Vorschau ging nicht:', repr(e))
''', 'Teil 2: das Weißwasser')
code('''
def sichern(probe=None):
    felder = dict(f2=welle['f'], u2=welle['u'], v2=welle['v'], t2=welle['t'])
    q = SEKTION[welle['name']]
    kopf = dict(version=1, karte=KARTE, klein=KLEIN, probe=probe, sekunden=round(time.time() - START),
                welle=dict(typ=welle['name'], n=welle['n'], L=welle['L'], hoch=HOCH, toe=TOE, einschlag=welle['hit'], sekunden=welle['sec'], schritte=welle['steps'], volumen=welle['vol'], tempo=40, **q))
    if wasser3d:
        felder.update(f3=wasser3d['f'], foam3=wasser3d['foam'], tropfen=wasser3d['spray'], t3=wasser3d['t'])
        kopf['weisswasser'] = dict(n=wasser3d['n'], x0=wasser3d['x0'], y0=wasser3d['y0'], sekunden=wasser3d['sec'], schritte=wasser3d['steps'], teilchen=wasser3d['parts'], fertig=wasser3d['full'], tropfen=3000)
    save('szurf_test.szurf', kopf, felder)
    return os.path.getsize('szurf_test.szurf') / 1e6

sichern()                                            # schon einmal ablegen, falls die Messung scheitert
probe = None
try:                                                 # ein paar Schritte in feinerer Auflösung: so lange dauert die volle Qualität
    if wasser3d:
        s = slab(welle, N_PROBE); s.step(tol=3e-3, maxit=300); s.step(tol=3e-3, maxit=300); t0 = time.time()
        for _ in range(6): s.step(tol=3e-3, maxit=300)
        ms = (time.time() - t0) / 6 * 1000; schritte = wasser3d['steps'] * N_PROBE / N3
        probe = dict(n=N_PROBE, ms=ms, teilchen=int(s.x.size), schritte=schritte)
        for n in (N_PROBE, 64, 80): print(f'Volle Qualität mit Feinheit {n}: etwa {ms / 1000 * schritte * (n / N_PROBE) ** 4.3 / 60:.0f} Minuten je Sektion')
        del s
except Exception as e: print('Die Messung für die volle Qualität ging nicht:', repr(e))
print(f'Datei: {sichern(probe):.1f} MB, alles zusammen {(time.time() - START) / 60:.1f} Minuten')
try:
    from google.colab import files
    files.download('szurf_test.szurf')
    print('Fertig. Die Datei szurf_test.szurf liegt jetzt in deinen Downloads.')
except ImportError: pass
''', 'Ergebnis speichern und herunterladen')
nb = dict(nbformat=4, nbformat_minor=5, metadata=dict(accelerator='GPU', colab=dict(name='szurf_testlauf.ipynb', provenance=[], gpuType='T4'), kernelspec=dict(name='python3', display_name='Python 3'), language_info=dict(name='python')), cells=zellen)
for i, z in enumerate(zellen): z['id'] = f'szurf{i:02d}'
json.dump(nb, open(os.path.join(D, 'szurf_testlauf.ipynb'), 'w', encoding='utf8', newline='\n'), ensure_ascii=False, indent=1)
print(len(zellen), 'Zellen')
