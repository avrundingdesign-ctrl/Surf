// Verbindung zur Bestenliste auf der TRIN-Seite. Spiel und Seite liegen unter derselben Adresse, darum gilt die Anmeldung dort auch hier.
// Gibt es die Schnittstelle nicht (zu Hause, ohne Netz), ist `da` falsch und das Spiel läuft wie immer.
// Die Punkte rechnet der Server aus den Manövern selbst nach, siehe fahrt() in wertung.js.
const WEG = '/api/surf-it/', MERKE = 'szurf.beleg';
// Ein Beleg gilt beim Server 14 Tage, darin steht, wann er ausgestellt wurde (beleg~Marke~Zeit~…)
const gilt = (beleg) => Date.now() - +String(beleg).split('~')[2] < 14 * 864e5;
// Diese Spots nimmt der Server an (surf_scores im TRIN-Repo). Ein neuer kommt erst dazu, wenn es dort die Migration gibt. Alle anderen fragen gar nicht erst
const SPOTS_ONLINE = ['uebung', 'saint-leu', 'pipeline', 'hossegor', 'nias', 'uluwatu', 'nazare'];

async function frage(pfad, daten) {
  const r = await fetch(WEG + pfad, daten === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(daten) });
  if (!r.headers.get('content-type')?.includes('json')) throw new Error('keine Schnittstelle');
  return r.json();
}

export class Online {
  constructor(lager) { this.lager = lager; this.da = false; this.stand = null; this.marke = null; }
  // Liste einer Welle holen: { liste, surfer, ich }. ich fehlt bei Gästen
  async lies(spot) { if (!this.kennt(spot)) return null; try { const s = await frage(`bestenliste?spot=${spot}`); if (!Array.isArray(s.liste)) return null; this.da = true; return (this.stand = s); } catch { return null; } }
  kennt(spot) { return SPOTS_ONLINE.includes(spot); }
  get angemeldet() { return !!this.stand?.ich; }

  // Beim Aufstehen: Der Server merkt sich, wann es losging
  beginn() { this.marke = this.da ? frage('start', {}).then((r) => r.marke ?? null).catch(() => null) : null; }
  // Nach der Welle. Gibt die Antwort des Servers zurück, null wenn etwas fehlt
  async melde(fahrt, packen) {
    const wartet = this.marke; this.marke = null; const marke = await wartet; if (!marke) return null;
    try {
      const aufnahme = await packen().catch(() => undefined), r = await frage('welle', { fahrt, marke, aufnahme }); if (r.fehler) return r;
      if (!r.angemeldet && r.beleg) this.merke(fahrt, aufnahme, r);
      return r;
    } catch { return null; }
  }

  // --- Gäste: Die beste Welle je Spot bleibt im Browser, bis ein Konto da ist ---
  get gemerkt() { try { const d = JSON.parse(this.lager.getItem(MERKE)); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } catch { return {}; } }
  merke(fahrt, aufnahme, { beleg, punkte }) { const d = this.gemerkt; if ((d[fahrt.spot]?.punkte ?? -1) >= punkte) return; d[fahrt.spot] = { fahrt, aufnahme, beleg, punkte }; this.lager.setItem(MERKE, JSON.stringify(d)); }
  // Nach dem Anmelden nachtragen. Gibt die Antworten je Spot zurück. „ungueltig“ heißt hier: Der Shop steht gerade auf einem älteren Stand und kennt die Welle nicht. Dann bleibt sie liegen, solange der Beleg gilt
  async nachtragen() {
    const d = this.gemerkt, fertig = {}; if (!this.angemeldet) return fertig;
    for (const [spot, { fahrt, aufnahme, beleg }] of Object.entries(d)) {
      try { const r = await frage('welle', { fahrt, aufnahme, beleg }); if (r.fehler === 'zu-oft' || (r.fehler === 'ungueltig' && gilt(beleg))) continue; if (!r.fehler) fertig[spot] = r; delete d[spot]; this.lager.setItem(MERKE, JSON.stringify(d)); } catch { return fertig; }      // kein Netz: beim nächsten Mal
    }
    return fertig;
  }
  async nenne(name) { try { return await frage('name', { name }); } catch { return { fehler: 'netz' }; } }
}
// Aufgezeichnete Fahrt eines Spielers, nur für das Admin-Konto (?fahrt=12)
export const holeFahrt = async (id) => { const r = await frage(`fahrt/${id}`); if (r.fehler) throw new Error(r.fehler); return r; };
