// Auswahl im Startmenü. Bretter: Umriss maßstäblich, Maße und vier Eigenschaften aus den Fahrwerten. Darüber die Schwierigkeit.
// Bringt sein CSS selbst mit, in index.html stehen nur <div id="stufen"> und <div id="boards">.
import { BOARDS, BOARD_IDS, TOW, farbrand, rideValues, shape, traits } from './boards.js';
import { STUFEN, STUFEN_IDS } from './stufen.js';
import { t } from './sprache.js';

const CSS = `
  #stufen { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:0 0 14px; cursor:default; justify-self:start; max-width:100% }
  #stufen button { font:inherit; font-weight:600; color:inherit; padding:5px 16px; border:1.5px solid rgba(244,239,228,.28); border-radius:8px; background:rgba(4,26,34,.35); cursor:pointer }
  #stufen button:hover { border-color:rgba(244,239,228,.7) } #stufen button[aria-checked=true] { border-color:var(--ink); background:var(--ink); color:var(--deep) }
  #stufen button:focus-visible { outline:3px solid var(--coral); outline-offset:2px } #stufen span { font-size:14px; margin-left:8px } #stufen b { flex-basis:100%; font-weight:600; margin-bottom:-2px }
  #haltung { display:flex } #haltung button:first-child { border-radius:6px 0 0 6px } #haltung button:last-child { border-radius:0 6px 6px 0; margin-left:-1.5px } #ein #haltung button[aria-checked=true] { background:var(--ink); color:var(--deep); border-color:var(--ink) }
  #boards { display:grid; grid-template-columns:repeat(${BOARD_IDS.length},152px) minmax(170px,300px); gap:10px; align-items:stretch; margin:0 0 26px; cursor:default; max-width:100% }
  #boards button { font:inherit; color:inherit; text-align:left; padding:12px 11px 10px; border:1.5px solid rgba(244,239,228,.28); border-radius:8px; background:rgba(4,26,34,.35); cursor:pointer }
  #boards button:hover { border-color:rgba(244,239,228,.7) } #boards button[aria-checked=true] { border-color:var(--ink); background:rgba(4,26,34,.72) }
  #boards button:focus-visible { outline:3px solid var(--coral); outline-offset:2px }
  #boards svg { display:block; width:100%; height:36px; margin-bottom:8px } #boards b { display:block; font-weight:600 } #boards small { display:block; font-size:13px; opacity:.85; white-space:nowrap }
  #boards .info { padding:2px 0 0 10px; font-size:14px; line-height:1.4 } #boards .info div { display:grid; grid-template-columns:86px 1fr; align-items:center; gap:10px; font-size:13px }
  #boards .info i { height:4px; border-radius:2px; background:linear-gradient(90deg,#7fe3d0 var(--v),rgba(244,239,228,.25) var(--v)) } #boards .info p { font-size:14px; margin:0 0 7px }
  @media (min-width:1080px) { #menu { padding-right:3vw } #menu #stufen, #menu dl { max-width:min(36em,47vw) } }      /* daneben liegt das Feld für Swell und Wind */
  @media (max-height:860px) { #menu { padding-bottom:3vh } #menu h1 { font-size:clamp(48px,11vh,92px); margin-bottom:14px } #menu dl { gap:5px 18px; margin-bottom:16px; font-size:14px; max-width:min(44em,47vw) } #boards { margin-bottom:14px } #stufen { margin-bottom:10px } }
  @media (max-height:740px) { #menu { padding-bottom:2vh } #menu h1 { font-size:44px; margin-bottom:8px } #menu dl { gap:3px 18px; margin-bottom:12px } #boards { margin-bottom:10px } #boards button { padding:8px 11px } #boards svg { height:30px; margin-bottom:5px } #menu #go { padding:9px 22px } #menu #andere { margin-top:9px } }
  @media (max-height:710px) and (min-width:1080px) { #boards button { padding:6px 11px } #boards svg { height:26px; margin-bottom:3px } #boards .info p { font-size:13px; line-height:1.3; margin-bottom:4px } #boards .info div { font-size:12px; line-height:1.3 } #menu #boards { margin-bottom:8px } #menu #go { padding:7px 20px } #menu #ein { margin-top:9px } #spot #wind .feld { grid-template-columns:56px 1fr } #spot #wind svg { width:56px; height:56px } }
  /* sehr niedrig: Für das Feld ist neben den Brettern kein Platz mehr, es steht mit in der Reihe und man rollt */
  @media (max-height:660px) and (min-width:1080px), (max-height:710px) and (min-width:1080px) and (max-width:1095px) { #menu > #wind, #menu #spot { position:static; width:min(33em,90vw); margin-bottom:12px; padding:12px 18px } }
  /* schmaler: alles untereinander, die Bretter brechen um, die Werte stehen darunter */
  @media (max-width:1079px) { #menu { grid-template-columns:minmax(0,1fr); padding-right:6vw } #menu dl { max-width:36em } #spot div { flex-wrap:wrap } #boards { grid-template-columns:repeat(auto-fill,minmax(145px,1fr)); width:100% } #boards .info { grid-column:1/-1; padding-left:0; display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:4px 26px } #boards .info p { grid-column:1/-1; margin-bottom:2px } }`;

const EIGHTHS = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];
const inch = (m) => { const e = Math.round(m / 0.0254 * 8); return `${Math.floor(e / 8)}${EIGHTHS[e % 8]}`; };
const feet = (m) => { const i = Math.round(m / 0.0254); return `${Math.floor(i / 12)}'${i % 12}`; };

function outline(b, max) {                                               // liegend, Nase rechts
  const f = shape(b), n = 48, side = [], k = 150 / max, y = (v) => (18 + v * k).toFixed(1), x = (t) => (2 + t * b.length * k).toFixed(1);
  for (let i = 0; i <= n; i++) { const t = 0.5 - 0.5 * Math.cos(Math.PI * i / n); side.push([t, f.width(t) / 2]); }      // an den Enden enger, damit sie rund sind
  const notch = [0.72, 0.4, 0.15, 0, -0.15, -0.4, -0.72].map((a) => `L${x(f.start(a))} ${y(a * f.width(0) / 2)}`).join('');
  // Farbfeld und Streifen wie auf dem Modell (graphic in board.js)
  const rand = 0.46 - farbrand(b) / b.length, form = `M${side.map(([t, w]) => `${x(t)} ${y(-w)}`).join('L')}L${side.reverse().map(([t, w]) => `${x(t)} ${y(w)}`).join('L')}${notch}Z`, id = 'umriss-' + b.name.replace(/\W/g, ''), o = y(-b.width / 2), u = y(b.width / 2);
  const feld = (von, bis, farbe) => { const t = (m, s) => x(m === null ? 1 : rand + (m - s * 0.21 * b.width) / b.length); return `<path d="M${t(von, 1)} ${o}L${t(von, -1)} ${u}L${t(bis, -1)} ${u}L${t(bis, 1)} ${o}Z" fill="${farbe}"/>`; };
  return `<svg viewBox="0 0 154 36" aria-hidden="true"><clipPath id="${id}"><path d="${form}"/></clipPath><g clip-path="url(#${id})"><path d="${form}" fill="${b.look.base}"/><path d="M${x(f.start(0))} 18H${x(rand)}" stroke="#7a5a3a" stroke-width=".7"/>${feld(0, null, b.look.nose)}${feld(-0.056, -0.027, b.look.band)}</g></svg>`;
}

export class BoardMenu {
  // onPick(id, brett) wird bei jeder neuen Wahl gerufen, free() sagt, ob gerade gewechselt werden darf
  constructor(el, wanted, free, onPick) {
    this.el = el; this.free = free; this.onPick = onPick;
    let saved = null; try { saved = localStorage.getItem('szurf.brett'); } catch { /* gesperrter Speicher: dann eben ohne */ }
    this.id = [wanted, saved, BOARD_IDS[0]].find((i) => BOARDS[i]);
    document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
    // Nazaré: Dort gibt es nur das Tow-Brett, statt der Karten steht eine Zeile. Die gemerkte Wahl für die anderen Wellen bleibt
    if (wanted === 'tow') {
      const b = this.nur = TOW; this.id = 'tow'; el.style.display = 'block'; el.style.maxWidth = '40em'; el.innerHTML = `<b style="display:inline">${t(b.name)}</b> <small style="display:inline;white-space:normal">${feet(b.length)}" × ${inch(b.width)} × ${inch(b.thick)}, ${b.mass} kg. ${t(b.text)}</small>`; el.addEventListener('click', (e) => e.stopPropagation()); return;
    }
    const max = Math.max(...BOARD_IDS.map((i) => BOARDS[i].length));
    el.setAttribute('role', 'radiogroup'); el.setAttribute('aria-label', t('Brett'));
    this.cards = BOARD_IDS.map((id, n) => {
      const b = BOARDS[id], T = rideValues(b), c = document.createElement('button'); c.type = 'button'; c.setAttribute('role', 'radio');
      c.innerHTML = `${outline(b, max)}<b>${t(b.name)}</b><small>${feet(b.length)}" × ${inch(b.width)} × ${inch(b.thick)}</small><small>${t('{0} Liter, {1}', Math.round(T.measured.vol * 1000), b.finSet)}</small>`;
      c.title = t('Taste {0}', n + 1); c.addEventListener('click', () => this.pick(id)); el.append(c); return c;
    });
    this.info = document.createElement('div'); this.info.className = 'info'; el.append(this.info);
    el.addEventListener('click', (e) => e.stopPropagation());            // ein Klick ins Menü startet sonst die Welle
    addEventListener('keydown', (e) => {
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code), step = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
      if (e.repeat || e.ctrlKey || !this.free()) return;
      if (n && BOARD_IDS[n[1] - 1]) this.pick(BOARD_IDS[n[1] - 1]);
      else if (step) this.pick(BOARD_IDS[(BOARD_IDS.indexOf(this.id) + step + BOARD_IDS.length) % BOARD_IDS.length]);
    });
    this.show();
  }
  get board() { return this.nur ?? BOARDS[this.id]; }
  pick(id) {
    if (id === this.id) return;
    this.id = id; try { localStorage.setItem('szurf.brett', id); } catch { /* siehe oben */ }
    this.show(); this.onPick(this.board);
  }
  show() {
    this.cards.forEach((c, i) => c.setAttribute('aria-checked', BOARD_IDS[i] === this.id));
    const werte = traits(rideValues(this.board));
    this.info.innerHTML = `<p>${t(this.board.text)}</p>` + Object.entries(werte).map(([k, v]) => `<div>${t(k)}<i style="--v:${Math.round(v * 100)}%"></i></div>`).join('');
  }
  // Zeile für die Pause, el wird neu gefüllt
  zeile(el) { if (this.nur) { el.textContent = t(this.nur.name); return; } el.replaceChildren(...BOARD_IDS.map((id) => { const c = document.createElement('button'); c.type = 'button'; c.textContent = t(BOARDS[id].name); c.setAttribute('aria-pressed', id === this.id); c.addEventListener('click', () => this.pick(id)); return c; })); }
}

// Goofy oder Regular: Welcher Fuß steht vorn? Gilt sofort. Das Fahren ändert sich nicht, nur wohin der Körper schaut
export const HALTUNGEN = { goofy: ['Goofy', 'Rechter Fuß vorn'], regular: ['Regular', 'Linker Fuß vorn'] };
export class HaltungMenu {
  constructor(el, wanted, lager, onPick) {
    this.lager = lager; this.onPick = onPick; this.id = [wanted, lager.getItem('szurf.haltung'), 'goofy'].find((i) => Object.hasOwn(HALTUNGEN, i ?? ''));
    el.setAttribute('role', 'radiogroup'); el.setAttribute('aria-label', t('Haltung'));
    this.knoepfe = Object.entries(HALTUNGEN).map(([id, [name, was]]) => { const c = document.createElement('button'); c.type = 'button'; c.setAttribute('role', 'radio'); c.textContent = t(name); c.title = t(was); c.addEventListener('click', (e) => { if (e.detail) c.blur(); this.pick(id); }); el.append(c); return [id, c]; }); this.show();
  }
  pick(id) { if (id === this.id) return; this.id = id; this.lager.setItem('szurf.haltung', id); this.show(); this.onPick(); }
  show() { for (const [id, c] of this.knoepfe) c.setAttribute('aria-checked', id === this.id); }
}

// Leicht, mittel, schwer. Pfeil hoch und runter wechselt, auch in der Pause
export class StufenMenu {
  // echterSpot: dort ändert die Stufe die Welle nicht, also steht es auch nicht da
  constructor(el, wanted, free, onPick, echterSpot = false) {
    this.el = el; this.free = free; this.onPick = onPick; this.echterSpot = echterSpot;
    let saved = null; try { saved = localStorage.getItem('szurf.stufe'); } catch { /* gesperrter Speicher: dann eben ohne */ }
    this.id = [wanted, saved, 'mittel'].find((i) => Object.hasOwn(STUFEN, i ?? ''));
    el.setAttribute('role', 'radiogroup'); el.setAttribute('aria-label', t('Schwierigkeit')); el.append(Object.assign(document.createElement('b'), { textContent: t('Schwierigkeit') }));
    this.knoepfe = STUFEN_IDS.map((id) => { const c = document.createElement('button'); c.type = 'button'; c.setAttribute('role', 'radio'); c.textContent = t(STUFEN[id].name); c.addEventListener('click', () => this.pick(id)); el.append(c); return c; });
    this.text = document.createElement('span'); el.append(this.text);
    el.addEventListener('click', (e) => e.stopPropagation());            // ein Klick ins Menü startet sonst die Welle
    addEventListener('keydown', (e) => {
      const step = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
      if (step && !e.repeat && !e.ctrlKey && this.free()) this.pick(STUFEN_IDS[(STUFEN_IDS.indexOf(this.id) + step + STUFEN_IDS.length) % STUFEN_IDS.length]);
    });
    this.show();
  }
  get stufe() { return STUFEN[this.id]; }
  pick(id) {
    if (id === this.id) return;
    this.id = id; try { localStorage.setItem('szurf.stufe', id); } catch { /* siehe oben */ }
    this.show(); this.onPick(this.stufe);
  }
  show() { this.knoepfe.forEach((c, i) => c.setAttribute('aria-checked', STUFEN_IDS[i] === this.id)); const s = this.stufe; this.text.textContent = s.welle && !this.echterSpot ? `${t(s.text)}. ${t(s.welle)}` : t(s.text); }
}
