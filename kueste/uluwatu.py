# Boden, Klippe, Pflanzen und Häuser für Uluwatu. Nutzt die Werkzeuge aus bauen.py (Küste von Pipeline) und nias.py
#   KUESTE_DATEN=/Pfad/zu/daten/kueste /Applications/Blender.app/Contents/MacOS/Blender --background --disable-autoexec --python kueste/uluwatu.py -- boden
import os, sys
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(HIER); sys.dont_write_bytecode = True; sys.path.insert(0, HIER)
import bauen as K
from bauen import speichere
D = os.path.join(WURZEL, 'daten', 'uluwatu'); K.ZW = os.path.join(D, 'zwischen'); os.makedirs(K.ZW, exist_ok=True); K.DATEN = os.environ.get('KUESTE_DATEN') or K.DATEN

if __name__ == '__main__':
    A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['boden']; aus = lambda n: os.path.join(WURZEL, 'public', 'uluwatu-' + n + '.webp')
    if 'boden' in A: K.leer(); a = np.load(os.path.join(D, 'licht.npy')).astype(np.float32); speichere(np.dstack([a, np.ones(a.shape[:2])]), aus('boden'), 86)
