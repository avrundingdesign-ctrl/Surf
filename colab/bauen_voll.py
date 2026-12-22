# Baut das Notebook szurf_voll.ipynb für das Weißwasser in voller Qualität. Aufruf: python colab/bauen_voll.py
import json, os
D = os.path.dirname(os.path.abspath(__file__)); lies = lambda n: open(os.path.join(D, n), encoding='utf8').read()
zellen = []
def text(t): zellen.append(dict(cell_type='markdown', metadata={}, source=t.strip().splitlines(True)))
def code(t, titel, zu=False): zellen.append(dict(cell_type='code', execution_count=None, outputs=[], metadata={'cellView': 'form'} if zu else {}, source=(f'#@title {titel}\n' + t.strip()).splitlines(True)))

text('''
# Szurf: Weißwasser in voller Qualität

1. Oben im Menü **Laufzeit → Laufzeittyp ändern** öffnen und **T4-GPU** wählen. Mit L4 oder A100 geht es schneller.
2. Unten bei **Einstellungen** die Sektionen ankreuzen. Jede braucht auf der T4 ungefähr 10 bis 15 Minuten. **feinste_stufe** nur anhaken, wenn die Verbindung stabil ist: Dann dauert jede Sektion ungefähr eine halbe Stunde.
3. **Laufzeit → Alle ausführen** klicken und den Tab offen lassen.
4. Nach jeder Sektion lädt der Browser eine Datei herunter, zum Beispiel **`szurf_voll_hohl.szurf`**. Fragt Chrome, ob mehrere Dateien geladen werden dürfen, bitte erlauben.
5. Die Dateien können in den Downloads liegen bleiben. Claude Bescheid geben, auch schon nach der ersten.
6. Danach **Laufzeit → Laufzeit trennen und löschen**, damit keine Recheneinheiten weiterlaufen.

Es wird nichts installiert und nichts von deinem Google Drive gelesen. Geht die Verbindung verloren, fehlt höchstens die Sektion, die gerade gerechnet wurde. Lass dann nur die Sektionen angehakt, deren Datei noch nicht in deinen Downloads liegt, und klick noch einmal auf **Alle ausführen**.
''')
code('''
hohl = True #@param {type:"boolean"}
steil = True #@param {type:"boolean"}
zu = True #@param {type:"boolean"}
weich = True #@param {type:"boolean"}
feinste_stufe = False #@param {type:"boolean"}
import os, time
KLEIN = bool(os.environ.get('SZURF_KLEIN'))         # nur für die Probe ohne GPU
STUFEN_2D, STUFEN_3D = ((20,), (12, 10)) if KLEIN else ((64, 48), (64, 48, 40, 32) if feinste_stufe else (48, 40, 32))      # Feinheit: Gitterzellen je Wassertiefe
MAX_2D, ZIEL_3D, MAX_3D = 600, (60 if feinste_stufe else 25) * 60, (80 if feinste_stufe else 40) * 60      # Sekunden: Schluss in 2D, angestrebt in 3D, spätestens Schluss in 3D
WAHL = [n for n, an in dict(hohl=hohl, steil=steil, zu=zu, weich=weich).items() if an]
if KLEIN: WAHL = os.environ['SZURF_KLEIN'].split(',')
''', 'Einstellungen')
code(lies('wasser.py'), 'Wassersimulation', True)
code(lies('ablauf.py'), 'Ablauf', True)
code(lies('voll.py'), 'Mitfahrendes Rechengebiet', True)
code(lies('bilder.py'), 'Vorschaubilder', True)
code('''
if not GPU and not KLEIN:
    raise SystemExit('Es ist keine GPU aktiv. Bitte oben Laufzeit -> Laufzeittyp ändern -> T4 GPU wählen und dann noch einmal alles ausführen.')
KARTE = xp.cuda.runtime.getDeviceProperties(0)['name'].decode() if GPU else 'Prozessor'
print('Rechnet auf:', KARTE, '| Sektionen:', ', '.join(WAHL))
''', 'Grafikkarte prüfen')
code('''
import traceback
def laden(pfad):
    try:
        from google.colab import files
        files.download(pfad)
    except ImportError: pass
fertig, START = [], time.time()
for nr, name in enumerate(WAHL, 1):
    pfad = f'szurf_voll_{name}.szurf'; print(f'\\nSektion {nr} von {len(WAHL)}: {name}')
    if os.path.exists(pfad): print('  schon fertig, wird übersprungen'); fertig.append(name); laden(pfad); continue
    try:
        N2 = feinheit(lambda n: becken(name, n)[0], STUFEN_2D, 17, MAX_2D); welle = run2d(name, N2, budget=MAX_2D); aufraeumen()
        if not welle['hit']: print('  Diese Welle ist nicht gebrochen, weiter mit der nächsten.'); continue
        N3 = stufe(welle, STUFEN_3D, ZIEL_3D); wasser3d = run3d_voll(welle, N3, budget=MAX_3D); aufraeumen()
        sektion_sichern(pfad + '.teil', welle, wasser3d, KARTE, KLEIN); os.replace(pfad + '.teil', pfad); fertig.append(name)
        print(f'  Datei {pfad}: {os.path.getsize(pfad) / 1e6:.1f} MB, bisher {(time.time() - START) / 60:.0f} Minuten'); laden(pfad)
        try:
            from IPython.display import Image, display
            display(Image(gif3d(wasser3d, f'{name}_3d.gif')))
        except Exception as e: print('  Vorschau ging nicht:', repr(e))
    except Exception: print('  Hier ging etwas schief, weiter mit der nächsten Sektion:'); traceback.print_exc()
    welle = wasser3d = None; aufraeumen()
print(f'\\nFertig: {", ".join(fertig) or "nichts"}. Zusammen {(time.time() - START) / 60:.0f} Minuten. Kam eine Datei nicht an, liegt sie links unter dem Ordnersymbol.')
''', 'Rechnen und herunterladen')
nb = dict(nbformat=4, nbformat_minor=5, metadata=dict(accelerator='GPU', colab=dict(name='szurf_voll.ipynb', provenance=[], gpuType='T4'), kernelspec=dict(name='python3', display_name='Python 3'), language_info=dict(name='python')), cells=zellen)
for i, z in enumerate(zellen): z['id'] = f'voll{i:02d}'
json.dump(nb, open(os.path.join(D, 'szurf_voll.ipynb'), 'w', encoding='utf8', newline='\n'), ensure_ascii=False, indent=1)
print(len(zellen), 'Zellen')
