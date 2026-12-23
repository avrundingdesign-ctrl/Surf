# Baut das Notebook szurf_saintleu.ipynb: alle Swells über dem Riff von Saint-Leu auf der Grafikkarte.
# Der Meeresboden steckt klein gepackt mit im Notebook. Aufruf: python colab/bauen_saintleu.py (braucht daten/boden.npz)
import base64, io, json, os
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); lies = lambda n: open(os.path.join(D, n), encoding='utf8').read()
d = np.load(os.path.join(D, '..', 'daten', 'boden.npz')); b = io.BytesIO()
np.savez_compressed(b, gross=np.round(np.clip(d['gross'], -160, 20) * 100).astype(np.int16), gross_lage=d['gross_lage']); t = base64.b64encode(b.getvalue()).decode(); boden = '\n'.join(t[i:i + 2000] for i in range(0, len(t), 2000))
zellen = []
def text(t): zellen.append(dict(cell_type='markdown', metadata={}, source=t.strip().splitlines(True)))
def code(t, titel, zu=False): zellen.append(dict(cell_type='code', execution_count=None, outputs=[], metadata={'cellView': 'form'} if zu else {}, source=(f'#@title {titel}\n' + t.strip()).splitlines(True)))

text('''
# Szurf: Swells über dem echten Riff von Saint-Leu

1. Oben **Laufzeit → Laufzeittyp ändern** öffnen und prüfen, dass **T4-GPU** gewählt ist.
2. **Laufzeit → Alle ausführen** klicken. Nach dem ersten Swell steht da, wie lange der Rest dauert.
3. Am Ende lädt der Browser **`saintleu_swells.zip`** herunter. Fragt Chrome nach, bitte erlauben.
4. Claude Bescheid geben, die Datei darf im Download-Ordner bleiben.
5. Danach **Laufzeit → Laufzeit trennen und löschen**, damit keine Recheneinheiten weiterlaufen.

Es wird nichts installiert, nichts hochgeladen und nichts von deinem Google Drive gelesen.
Bricht es ab, einfach noch einmal **Alle ausführen**: fertige Swells werden übersprungen.

Meeresboden: Litto3D® Réunion 2016 und HOMONIM La Réunion, Shom/IGN, Licence Ouverte 2.0, verkleinert.
''')
code('''
import os, sys, time
os.makedirs('szurf/colab', exist_ok=True); os.makedirs('szurf/daten', exist_ok=True); os.makedirs('szurf/swell', exist_ok=True)
sys.path.insert(0, os.path.abspath('szurf/colab'))
''', 'Ordner anlegen')
for n, t in (('riff.py', 'Der Swell-Rechner'), ('spots.py', 'Die Zahlen je Spot'), ('saintleu.py', 'Der Spot')): zellen.append(dict(cell_type='code', execution_count=None, outputs=[], metadata={}, source=(f'%%writefile szurf/colab/{n}\n' + lies(n)).splitlines(True)))
code(f"import base64\nn = open('szurf/daten/boden_klein.npz', 'wb').write(base64.b64decode(\'\'\'\n{boden}\n\'\'\'))\nprint('Meeresboden:', n, 'Byte')", 'Meeresboden', True)
code('''
import saintleu
from riff import GPU, xp
if not GPU and not os.environ.get('SZURF_KLEIN'):
    raise SystemExit('Es ist keine GPU aktiv. Bitte oben Laufzeit -> Laufzeittyp ändern -> T4 GPU wählen und dann noch einmal alles ausführen.')
print('Rechnet auf:', xp.cuda.runtime.getDeviceProperties(0)['name'].decode() if GPU else 'Prozessor')
''', 'Grafikkarte prüfen')
code('''
FEIN = float(os.environ.get('SZURF_KLEIN') or 4)      # Meter je Gitterzelle
faelle = saintleu.FAELLE[:2] if os.environ.get('SZURF_KLEIN') else saintleu.FAELLE
start = time.time(); fehler = []; gerechnet = 0
for i, f in enumerate(faelle, 1):
    neu = not os.path.exists(f'szurf/swell/{saintleu.name(f)}.npz')
    try: info = saintleu.lauf(f, 'szurf/swell', FEIN, 'boden_klein.npz')
    except Exception as e: fehler.append(saintleu.name(f)); info = f'{saintleu.name(f)}: ging nicht, {e!r}'
    gerechnet += neu; rest = (time.time() - start) / max(gerechnet, 1) * (len(faelle) - i) / 60
    print(f'{i} von {len(faelle)}  {info}  (noch etwa {rest:.0f} Minuten)', flush=True)
print('Fertig.' if not fehler else f'Nicht geklappt: {fehler}')
''', 'Alle Swells rechnen')
code('''
import zipfile
with zipfile.ZipFile('saintleu_swells.zip', 'w') as z:
    for n in sorted(os.listdir('szurf/swell')): z.write('szurf/swell/' + n, n)
print(f"{len(os.listdir('szurf/swell'))} Swells, {os.path.getsize('saintleu_swells.zip') / 1e6:.0f} MB")
try:
    from google.colab import files
    files.download('saintleu_swells.zip')
    print('Die Datei saintleu_swells.zip liegt jetzt in deinen Downloads.')
except ImportError: pass
''', 'Ergebnis herunterladen')
nb = dict(nbformat=4, nbformat_minor=5, metadata=dict(accelerator='GPU', colab=dict(name='szurf_saintleu.ipynb', provenance=[], gpuType='T4'), kernelspec=dict(name='python3', display_name='Python 3'), language_info=dict(name='python')), cells=zellen)
for i, z in enumerate(zellen): z['id'] = f'leu{i:02d}'
p = os.path.join(D, 'szurf_saintleu.ipynb'); json.dump(nb, open(p, 'w', encoding='utf8', newline='\n'), ensure_ascii=False, indent=1); print(len(zellen), 'Zellen,', round(os.path.getsize(p) / 1e6, 1), 'MB')
