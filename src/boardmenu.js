// Auswahl im Startmenü. Bretter: stehen maßstäblich nebeneinander im Ständer, daneben Maße und vier Eigenschaften aus den Fahrwerten. Dazu Schwierigkeit und Haltung.
// Bringt sein CSS selbst mit, in index.html stehen nur <div id="stufen"> und <div id="boards">.
import { BOARDS, BOARD_IDS, TOW, farbrand, rideValues, shape, traits } from './boards.js';
import { STUFEN, STUFEN_IDS } from './stufen.js';
import { t } from './sprache.js';

const CSS = `
  #stufen { display:flex; flex-wrap:wrap; align-items:center; gap:8px; max-width:100% }
  #stufen button { font:inherit; font-weight:600; color:inherit; padding:5px 16px; border:1.5px solid rgba(244,239,228,.28); border-radius:8px; background:rgba(4,26,34,.35); cursor:pointer }
  #stufen button:hover { border-color:rgba(244,239,228,.7) } #stufen button[aria-checked=true] { border-color:var(--ink); background:var(--ink); color:var(--deep) }
  #stufen button:focus-visible { outline:3px solid var(--coral); outline-offset:2px } #stufen span { font-size:14px; margin-left:8px } #stufen b { flex-basis:100%; font-weight:600; margin-bottom:-2px } #menu #stufen b { display:none } #menu #stufen span { max-width:27em; line-height:1.35; text-wrap:balance }
  #haltung { display:flex } #haltung button:first-child { border-radius:6px 0 0 6px } #haltung button:last-child { border-radius:0 6px 6px 0; margin-left:-1.5px } #ein #haltung button[aria-checked=true] { background:var(--ink); color:var(--deep); border-color:var(--ink) }
  /* Bretter im Ständer. --m: so viele Pixel ist ein Meter, --l: Länge in Metern, --n: wie viele es sind, ab sieben rücken sie zusammen. Jede Spalte ist auf ganzer Höhe anklickbar, das gewählte Brett steht vorn und ist ein Fünftel größer */
  #boards { --h:clamp(58px,11.4vh,124px); --m:calc(var(--h)*min(1, 6.4/var(--n))); --g:1.24; display:flex; flex-wrap:wrap; align-items:flex-end; gap:18px 30px; margin:0 0 22px }
  #menu:has(dl:not([hidden])) #boards { --h:clamp(56px,9.2vh,110px) }      /* solange darüber die Tasten stehen */
  #boards .staender { position:relative; display:grid; grid-template-columns:repeat(var(--n),calc(var(--m)*.68)); height:calc(var(--m)*var(--max)*var(--g) + 30px) }
  #boards .staender::before { content:''; position:absolute; left:-4px; right:-4px; bottom:32px; height:2px; background:#7fe3d0; opacity:.5 }
  #boards button { position:relative; min-width:0; font:inherit; color:inherit; background:none; border:0; border-radius:8px; padding:0; cursor:pointer } #boards button:focus-visible { outline:3px solid var(--coral); outline-offset:-1px }
  #boards .brett { position:absolute; left:50%; bottom:33px; height:calc(var(--m)*var(--l)); aspect-ratio:var(--b)/var(--l); transform:translateX(-50%); filter:brightness(.8); transition:height .22s, bottom .22s, filter .22s } #boards button:hover .brett { filter:brightness(.92) }
  #boards svg { display:block; width:100%; height:100%; overflow:visible } #boards .brett .logo { position:absolute; left:50%; height:auto; transform:translate(-50%,50%) }
  #boards [aria-checked=true] { z-index:1 } #boards [aria-checked=true] .brett { height:calc(var(--m)*var(--l)*var(--g)); bottom:27px; filter:none !important }
  #boards .nr { position:absolute; left:50%; bottom:0; width:22px; margin-left:-11px; border-radius:5px; font-size:13px; line-height:20px; font-weight:600; text-align:center } #boards [aria-checked=true] .nr { background:var(--ink); color:var(--deep) }
  #boards .info { width:min(290px - 25px*max(0, var(--n) - 6), 100%); padding-bottom:2px; font-size:14px; line-height:1.4 } #boards b { display:block; font-size:22px; line-height:1.2; font-weight:600; margin-bottom:4px } #boards small { display:block; font-size:14px } #boards .info p { margin:8px 0 9px }
  #boards .info div { display:grid; grid-template-columns:86px 1fr; align-items:center; gap:10px; font-size:13px } #boards .info i { height:4px; border-radius:2px; background:linear-gradient(90deg,#7fe3d0 var(--v),rgba(244,239,228,.25) var(--v)) }
  @media (max-height:860px) { #boards { margin-bottom:16px } #boards .info { line-height:1.3 } #boards .info p { margin:6px 0 7px } }
  @media (prefers-reduced-motion:reduce) { #boards .brett { transition:none } }`;

const EIGHTHS = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];
const inch = (m) => { const e = Math.round(m / 0.0254 * 8); return `${Math.floor(e / 8)}${EIGHTHS[e % 8]}`; };
const feet = (m) => { const i = Math.round(m / 0.0254); return `${Math.floor(i / 12)}'${i % 12}`; };
const liter = (b) => t('{0} Liter, {1}', Math.round(rideValues(b).measured.vol * 1000), b.finSet);

// Umriss von oben, aufrecht mit der Nase nach oben, 100 Einheiten je Meter. Farbfeld, Streifen, Pad und Logo sitzen wie auf dem Modell (graphic in board.js)
const BREIT = 0.66;                                                     // so breit ist das Bild jedes Bretts, m
function outline(b) {
  const f = shape(b), n = 48, side = [], L = b.length, H = 100 * L, y = (v) => (50 * BREIT + 100 * v).toFixed(1), x = (t) => (t * H).toFixed(1);      // gezeichnet wird liegend, Nase rechts, und dann gedreht
  for (let i = 0; i <= n; i++) { const t = 0.5 - 0.5 * Math.cos(Math.PI * i / n); side.push([t, f.width(t) / 2]); }      // an den Enden enger, damit sie rund sind
  const notch = [0.72, 0.4, 0.15, 0, -0.15, -0.4, -0.72].map((a) => `L${x(f.start(a))} ${y(a * f.width(0) / 2)}`).join('');
  const rand = 0.46 - farbrand(b) / L, form = `M${side.map(([t, w]) => `${x(t)} ${y(-w)}`).join('L')}L${side.reverse().map(([t, w]) => `${x(t)} ${y(w)}`).join('L')}${notch}Z`, id = 'umriss-' + b.name.replace(/\W/g, ''), o = y(-b.width / 2), u = y(b.width / 2);
  const feld = (von, bis, farbe) => { const t = (m, s) => x(m === null ? 1 : rand + (m - s * 0.21 * b.width) / L); return `<path d="M${t(von, 1)} ${o}L${t(von, -1)} ${u}L${t(bis, -1)} ${u}L${t(bis, 1)} ${o}Z" fill="${farbe}"/>`; };
  const pad = b.look.pad ? [-1, 1].map((s) => `<path d="M${x(0.2)} ${y(s * 0.01)}L${x(0.2)} ${y(s * 0.332 * f.width(0.2))}L${x(0.067)} ${y(s * 0.332 * f.width(0.067))}L${x(0.067)} ${y(s * 0.01)}Z" fill="#262b30"/>`).join('') : '';
  const logo = Math.min(0.36, 0.60 * b.width), mitte = 0.46 - (farbrand(b) - (0.41 * logo + 0.035) / 0.92) / L;
  return `<span class="brett" style="--l:${L};--b:${BREIT}"><svg viewBox="0 0 ${100 * BREIT} ${H.toFixed(1)}" aria-hidden="true"><linearGradient id="${id}-rund" x2="0" y2="1"><stop stop-color="#04202a" stop-opacity=".34"/><stop offset=".2" stop-color="#fff" stop-opacity=".16"/><stop offset=".55" stop-color="#04202a" stop-opacity="0"/><stop offset="1" stop-color="#04202a" stop-opacity=".4"/></linearGradient><clipPath id="${id}"><path d="${form}"/></clipPath>
    <g transform="translate(0 ${H.toFixed(1)}) rotate(-90)"><g clip-path="url(#${id})"><path d="${form}" fill="${b.look.base}"/><path d="M${x(f.start(0))} ${y(0)}H${x(rand)}" stroke="#7a5a3a" stroke-width=".7"/>${feld(0, null, b.look.nose)}${feld(-0.056, -0.027, b.look.band)}${pad}</g><path d="${form}" fill="url(#${id}-rund)"/></g></svg><i class="logo" style="bottom:${(100 * mitte).toFixed(1)}%;width:${(100 * logo / BREIT).toFixed(1)}%;background:${b.look.base}"></i></span>`;
}

// Mausrad und Trackpad: ein Wischen ist ein Brett. Ein Trackpad schickt nach dem Loslassen noch bis zu einer Sekunde lang immer kleinere Schritte, die zählen nicht.
// Der Browser fasst Meldungen je Bild zusammen, darum zählt das geglättete Tempo (v, Pixel je ms) und nicht der einzelne Schritt. Zieht es wieder deutlich an, ist es ein neuer Wisch.
// Wer weiterdreht, kommt alle 0,35 s eins weiter. zeit in ms, weg in Pixeln, gibt -1, 0 oder 1 zurück
export class Rad {
  alt = -1e9; schritt = -1e9; r = 0; v = 0; tief = 0; spitze = 0;
  dreh(zeit, weg) {
    const w = Math.abs(weg), pause = zeit - this.alt, frisch = pause > 140 || Math.sign(weg) !== this.r, dt = frisch ? 16 : Math.max(4, pause); this.alt = zeit; this.r = Math.sign(weg);
    this.v = frisch ? Math.min(1, w / dt) : this.v + (w / dt - this.v) * (1 - Math.exp(-dt / 60)); const neu = !frisch && this.v > 1.8 * this.tief + 0.5; if (frisch || neu) this.tief = this.spitze = this.v; this.tief = Math.min(this.tief, this.v); this.spitze = Math.max(this.spitze, this.v);
    if (w < 3 || zeit - this.schritt < (frisch ? 160 : neu ? 240 : 350) || this.v < 0.6 * this.spitze) return 0; this.schritt = zeit; return this.r;
  }
}

export class BoardMenu {
  // onPick(id, brett) wird bei jeder neuen Wahl gerufen, free() sagt, ob gerade gewechselt werden darf
  constructor(el, wanted, free, onPick) {
    this.el = el; this.free = free; this.onPick = onPick;
    let saved = null; try { saved = localStorage.getItem('szurf.brett'); } catch { /* gesperrter Speicher: dann eben ohne */ }
    this.id = [wanted, saved, BOARD_IDS[0]].find((i) => BOARDS[i]);
    document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
    // Nazaré: Dort gibt es nur das Tow-Brett, statt des Ständers steht eine Zeile. Die gemerkte Wahl für die anderen Wellen bleibt
    if (wanted === 'tow') {
      const b = this.nur = TOW; this.id = 'tow'; el.style.display = 'block'; el.style.maxWidth = '38em'; el.innerHTML = `<b>${t(b.name)}</b><small>${feet(b.length)}" × ${inch(b.width)} × ${inch(b.thick)}, ${b.mass} kg. ${t(b.text)}</small>`; return;
    }
    const st = document.createElement('div'); st.className = 'staender'; st.setAttribute('role', 'radiogroup'); st.setAttribute('aria-label', t('Brett')); el.style.setProperty('--n', BOARD_IDS.length); el.style.setProperty('--max', Math.max(...BOARD_IDS.map((i) => BOARDS[i].length)));
    this.cards = BOARD_IDS.map((id, n) => {
      const b = BOARDS[id], c = document.createElement('button'); c.type = 'button'; c.setAttribute('role', 'radio'); c.setAttribute('aria-label', `${t(b.name)}, ${feet(b.length)}", ${liter(b)}`); c.title = `${t(b.name)}, ${t('Taste {0}', n + 1)}`;
      c.innerHTML = `${outline(b)}<span class="nr">${n + 1}</span>`; c.addEventListener('click', (e) => { if (e.detail) c.blur(); this.pick(id); }); st.append(c); return c;      // mit der Maus geklickt: gleich loslassen, damit Enter danach startet
    });
    this.info = document.createElement('div'); this.info.className = 'info'; this.info.setAttribute('aria-live', 'polite'); el.append(st, this.info);
    const schritt = (n, rund) => { const i = BOARD_IDS.indexOf(this.id) + n; this.pick(rund ? BOARD_IDS.at(i % BOARD_IDS.length) : BOARD_IDS[i] ?? this.id); }, rad = new Rad();
    el.addEventListener('wheel', (e) => {
      const M = el.closest('.layer'); if (e.ctrlKey || M.scrollHeight > M.clientHeight + 1) return; e.preventDefault(); if (!this.free()) return;      // kleines Fenster: dann rollt das Rad die Seite
      const n = rad.dreh(e.timeStamp, (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * [1, 30, 300][e.deltaMode]); if (n) schritt(n);
    }, { passive: false });
    addEventListener('keydown', (e) => {
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code), step = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
      if (e.repeat || e.ctrlKey || e.metaKey || !this.free()) return;
      if (n && BOARD_IDS[n[1] - 1]) this.pick(BOARD_IDS[n[1] - 1]); else if (step) schritt(step, true);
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
    const da = this.cards.includes(document.activeElement); this.cards.forEach((c, i) => { const an = BOARD_IDS[i] === this.id; c.setAttribute('aria-checked', an); c.tabIndex = an ? 0 : -1; if (an && da) c.focus(); });      // Tab hält nur beim gewählten Brett, der Fokus zieht mit
    const b = this.board, werte = traits(rideValues(b));
    this.info.innerHTML = `<b>${t(b.name)}</b><small>${feet(b.length)}" × ${inch(b.width)} × ${inch(b.thick)}</small><small>${liter(b)}</small><p>${t(b.text)}</p>` + Object.entries(werte).map(([k, v]) => `<div>${t(k)}<i style="--v:${Math.round(v * 100)}%"></i></div>`).join('');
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
    this.knoepfe = STUFEN_IDS.map((id) => { const c = document.createElement('button'); c.type = 'button'; c.setAttribute('role', 'radio'); c.textContent = t(STUFEN[id].name); c.addEventListener('click', (e) => { if (e.detail) c.blur(); this.pick(id); }); el.append(c); return c; });
    this.text = document.createElement('span'); el.append(this.text);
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
