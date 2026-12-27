// Die Wellenauswahl auf der Startseite: links die Liste, rechts die Erde (globus.js). Bringt ihr Element #welt und ihr CSS selbst mit, index.html weiß nichts davon.
// Die Liste geht auch ohne Erde: Kommt globus.js nicht oder streikt die Grafik, bleibt der Hintergrund einfach dunkel.
import { ALLE, ORTE, adresse, besteWelle, ersteWahl, ort } from './welt.js';
import { SPRACHE, t, zahl } from './sprache.js';

const CSS = `
  #welt { position:fixed; inset:0; z-index:8; overflow:hidden; background:var(--deep); transition:opacity .9s, visibility .9s } #welt.weg { opacity:0; visibility:hidden; pointer-events:none }
  #welt canvas { width:100%; height:100%; cursor:grab; touch-action:none } #welt canvas.greift { cursor:grabbing }
  #welt .schatten { position:absolute; inset:0; pointer-events:none; background:linear-gradient(78deg,rgba(4,26,34,.80) 0,rgba(4,26,34,.45) 38%,rgba(4,26,34,0) 66%) }
  #welt .marken { position:absolute; inset:0; overflow:hidden; pointer-events:none } #welt .marken button { position:absolute; left:0; top:0; width:0; height:0; padding:0; border:0; background:none; color:inherit; font:600 14px/1 inherit; font-size:14px; cursor:pointer; pointer-events:auto; will-change:transform }
  #welt .marken i { position:absolute; left:-4.5px; top:-4.5px; width:9px; height:9px; border-radius:50%; background:var(--ink); box-shadow:0 0 0 1.5px rgba(4,26,34,.55); transition:transform .25s, background .25s } #welt .marken i::after { content:''; position:absolute; inset:-14px }
  #welt .marken span { position:absolute; left:13px; top:-9px; padding:2px 4px 3px; white-space:nowrap; opacity:.82; text-shadow:0 0 6px rgba(4,26,34,.9),0 1px 2px rgba(4,26,34,.8); transition:opacity .25s } #welt .marken button:is(:hover,.vor,.an) span { opacity:1 } #welt .marken button:is(:hover,.vor) i { transform:scale(1.3) }
  #welt .marken .an i { background:var(--coral); transform:scale(1.45) } #welt .marken .an span { font-size:18px; top:-12px; left:16px }
  /* Überschrift und Hauptknopf stehen genau da, wo sie auch im Menü am Spot stehen (index.html): dort kommt darüber noch „Weltkarte" und darunter die Zeile mit Ton und Sprache */
  #welt { --oben:calc(5vh + 47px); --fuss:3.5vh; --zeile:50px } #welt .spalte { position:absolute; left:6vw; top:var(--oben); bottom:calc(var(--fuss) + var(--zeile)); width:min(34em,88vw); display:flex; flex-direction:column; align-items:flex-start; pointer-events:none } #welt .spalte > * { pointer-events:auto }
  #welt .titel { flex:none; display:flex; flex-wrap:nowrap; align-items:flex-end; gap:0 22px; margin:0;  transition:opacity .3s } #welt .titel h1 { margin-bottom:0; white-space:nowrap } #welt .marke { display:flex; align-items:center; gap:8px; color:inherit; text-decoration:none; font-weight:600; font-size:18px; padding:4px 0; border-radius:6px; transition:opacity .3s } #welt .logo { height:58px } #welt .marke:hover span { text-decoration:underline; text-underline-offset:4px }
  #welt .liste { display:flex; flex-direction:column; align-items:flex-start; margin:clamp(10px,3.4vh,44px) 0 0 -10px; transition:opacity .35s }
  #welt .liste button { display:grid; grid-template:auto 0fr / auto 1fr; gap:0 12px; align-items:baseline; text-align:left; font:inherit; color:inherit; background:none; border:0; border-radius:8px; padding:clamp(2px,.55vh,6px) 10px; cursor:pointer; opacity:.74; transition:opacity .2s, grid-template-rows .28s }
  #welt .liste button:is(:hover,[aria-checked=true]) { opacity:1 } #welt .liste button[aria-checked=true] { grid-template-rows:auto 1fr }
  #welt .liste b { font-weight:600; font-size:clamp(21px,3.8vh,42px); line-height:1.22; letter-spacing:-.015em } #welt .liste small { font-size:clamp(14px,1.8vh,18px); opacity:.8 } #welt .liste [data-id=uebung] { margin-top:clamp(8px,1.8vh,20px) }
  #welt .mehr { grid-column:1/-1; align-self:stretch; min-height:0; overflow:hidden; visibility:hidden; transition:visibility .28s } #welt [aria-checked=true] .mehr { visibility:visible } #welt .mehr span { display:block; max-width:28em; text-wrap:balance; padding:1px 0 5px; font-size:clamp(15px,1.95vh,19px); line-height:1.4 } #welt .mehr em { font-style:normal; font-weight:600; color:#ffd9a0 }
  #welt .hin { flex:none; margin-top:auto; font:600 20px "Segoe UI",sans-serif; color:var(--deep); background:var(--ink); border:0; border-radius:8px; padding:13px 26px; cursor:pointer; transition:opacity .35s } #welt .hin:hover { background:#fff }
  #welt .lauf { position:absolute; left:0; bottom:0; width:min(17em,100%); opacity:0; transition:opacity .4s; pointer-events:none } #welt .lauf div { height:3px; border-radius:2px; background:rgba(244,239,228,.28); overflow:hidden } #welt .lauf i { display:block; height:100%; background:var(--ink); transform-origin:0 50%; transform:scaleX(0); transition:transform .25s } #welt .lauf p { margin:10px 0 0; font-size:15px; font-variant-numeric:tabular-nums }
  #welt .fuss { position:absolute; left:6vw; right:5vw; bottom:var(--fuss); height:34px; display:flex; align-items:center; gap:22px; font-size:15px; pointer-events:none; text-shadow:0 0 8px rgba(4,26,34,.8); transition:opacity .35s } #welt .fuss > * { pointer-events:auto } #welt .fuss a { color:inherit; text-decoration:none; border-radius:6px } #welt .fuss a:hover, #welt .fuss .quelle a { text-decoration:underline; text-underline-offset:4px } #welt .quelle { margin-left:auto; font-size:14px; opacity:.75 }
  #welt :is(button,a):focus-visible { outline:3px solid var(--coral); outline-offset:3px } #welt .liste button:focus-visible { outline-offset:0 }
  #welt .tuch { position:absolute; inset:0; background:var(--deep) center/cover; opacity:0; visibility:hidden; transition:opacity .5s } #welt .tuch.an { opacity:1; visibility:visible } #welt .tuch.wolken { transition:none; animation:treiben 24s linear forwards } @keyframes treiben { to { transform:scale(1.3) } }
  #welt .ort h1 { letter-spacing:-.02em }      /* wie #menu h1 in index.html: eng gesetzt läuft „Uluwatu“ zusammen */
  #welt.los :is(.liste,.hin,.fuss,.marke) { opacity:0; pointer-events:none } #welt.los .lauf { opacity:1 } #welt .titel.wechsel { opacity:0 }
  @media (max-height:860px) { #welt { --oben:calc(4vh + 43px); --fuss:2.5vh; --zeile:46px } } @media (max-height:740px) { #welt .logo { height:42px } } @media (max-height:660px) { #welt { --oben:2vh } #welt .hin { padding:9px 22px } }
  @media (max-width:760px) { #welt { --oben:3vh } #welt .titel { flex-wrap:wrap } #welt .titel h1 { font-size:min(17vw,11vh) } #welt .marken { bottom:auto; height:36vh } #welt .schatten { background:linear-gradient(0deg,rgba(4,26,34,.92) 30%,rgba(4,26,34,.35) 70%,rgba(4,26,34,.1)) } #welt .liste { margin-top:auto } #welt .hin { margin-top:18px; padding:11px 24px } #welt .fuss small { display:none } #welt .quelle { margin-left:0 } }
  @media (prefers-reduced-motion:reduce) { #welt .liste button, #welt .mehr, #welt .marken i { transition:none } }
`;
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

export class WeltMenu {
  // hin(id) wird gerufen, sobald jemand losfliegt. lager: der Browserspeicher, der auch gesperrt sein darf
  constructor({ lager, hin }) {
    this.hin = hin; this.still = matchMedia('(prefers-reduced-motion: reduce)').matches; this.start = ersteWahl(location.search, lager); this.id = this.start.id; this.globus = null;
    document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
    const el = this.el = document.createElement('main'); el.id = 'welt'; el.innerHTML = `<div class="tuch"></div><div class="schatten"></div><div class="spalte"><div class="titel"><h1>Surf It</h1><a class="marke" href="/surf-it" aria-label="${t('Zurück zu TRIN')}"><span>by</span><i class="logo"></i></a></div>`
      + `<div class="liste" role="radiogroup" aria-label="${t('Welle')}"></div><button type="button" class="hin"></button><div class="lauf" role="status"><div><i></i></div><p></p></div></div>`
      + `<div class="fuss"><small>${t('<kbd>↑</kbd> <kbd>↓</kbd> wählen, <kbd>Enter</kbd> los')}</small><span class="quelle">${t('Bild der Erde: NASA.')} <a href="quellen.html" target="_blank" rel="noopener">${t('Quellen')}</a></span><a class="sprache" lang="${SPRACHE === 'de' ? 'en' : 'de'}">${SPRACHE === 'de' ? 'English' : 'Deutsch'}</a></div>`;
    const $ = this.$ = (q) => el.querySelector(q), liste = $('.liste');
    this.zeilen = ALLE.map((id) => {
      const o = ort(id), z = document.createElement('button'), b = besteWelle(id, lager); z.type = 'button'; z.dataset.id = id; z.setAttribute('role', 'radio');
      z.innerHTML = `<b>${t(o.name)}</b><small>${t(o.land)}</small><span class="mehr"><span>${t(o.satz)}${b === null ? '' : ` <em>${t('Beste Welle {0}', zahl(b))}</em>`}</span></span>`;
      // Zeigen dreht die Erde hin, wählen tut erst der Klick. Beim Verlassen geht es zurück zum gewählten
      z.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.zeig(id); }); return z;
    }); liste.append(...this.zeilen);
    // Beim ersten Klick klappt die Liste um, der zweite trifft dann vielleicht eine andere Zeile. Ein Doppelklick meint die erste
    liste.addEventListener('click', (e) => { if (e.detail > 1) return this.los(); const z = e.target.closest('[data-id]'); if (z) this.waehle(z.dataset.id); }); liste.addEventListener('pointerleave', () => this.zeig(this.id));
    $('.hin').addEventListener('click', () => this.los()); this.tasten = (e) => this.taste(e); addEventListener('keydown', this.tasten);
    this.rest = [...document.body.children].filter((k) => !['SCRIPT', 'STYLE'].includes(k.tagName) && k.id !== 'laden' && !k.inert); for (const k of this.rest) k.inert = true;      // solange die Karte davor liegt, findet Tab nur sie
    document.body.append(el); this.waehle(this.id, true);
  }
  // Holt die Erde dazu. Ohne sie bleibt die Liste
  async erde() {
    const stumm = (e) => { console.warn('Erde:', e?.message ?? e); this.globus?.weg(); this.globus = null; };
    try { const { Globus } = await import('./globus.js'); if (this.unterwegs) return; this.globus = new Globus(this.el, { wahl: { id: this.id, nah: this.start.nah && this.id === this.start.id }, still: this.still, beiMarke: (id) => this.waehle(id), name: (id) => t(ORTE[id].name) }); await this.globus.lade(); } catch (e) { stumm(e); }
  }
  zeig(id) { if (this.vor === id || this.unterwegs) return; this.vor = id; this.globus?.zeige(id); }
  waehle(id, leise) {
    if (this.unterwegs) return; this.id = this.vor = id; for (const z of this.zeilen) { const an = z.dataset.id === id; z.setAttribute('aria-checked', an); z.tabIndex = an ? 0 : -1; }
    this.$('.hin').textContent = t(id === 'uebung' ? 'Zur Übungswelle' : 'Hinfliegen'); this.$('.sprache').href = adresse(id, location.search, { welt: true, lang: SPRACHE === 'de' ? 'en' : 'de' }); if (!leise) this.globus?.waehle(id);
  }
  taste(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || this.unterwegs) return; const r = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
    if (r) { e.preventDefault(); const n = ALLE.length, i = (ALLE.indexOf(this.id) + r + n) % n; this.waehle(ALLE[i]); this.zeilen[i].focus({ preventScroll: true }); }
    else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat && !e.target.closest?.('a, .hin')) { e.preventDefault(); this.los(); }
  }
  los() { if (this.unterwegs) return; this.unterwegs = true; removeEventListener('keydown', this.tasten); this.hin(this.id); }

  // Der Weg zum Spot. Danach ist die Erde abgebaut, und es steht nur noch ein ruhiges Bild da, das auch weiterläuft, während main.js rechnet
  async flieg() {
    const id = this.id, tuch = this.$('.tuch'), titel = this.$('.titel'), G = this.globus, fliegt = G?.fertig && !this.still && ORTE[id]; this.el.classList.add('los'); titel.classList.add('wechsel');
    setTimeout(() => { this.$('h1').textContent = t(ort(id).name); titel.classList.add('ort'); titel.classList.remove('wechsel'); }, 320);
    if (fliegt) { await G.flieg(id); const url = await G.standbild().catch(() => null); if (url) { const b = new Image(); b.src = url; await b.decode().catch(() => {}); tuch.style.backgroundImage = `url(${url})`; tuch.classList.add('wolken'); this.url = url; } }
    tuch.classList.add('an'); await warte(fliegt ? 80 : 520); G?.weg(); this.globus = null;
  }
  stand(x) { this.$('.lauf i').style.transform = `scaleX(${x})`; this.$('.lauf p').textContent = x > 0.995 ? t('Gleich fertig') : `${t('Lädt')} ${Math.floor(x * 100)} %`; }
  // Blendet in das Spiel über, das dahinter schon läuft
  async weg() { for (const k of this.rest) k.inert = false; this.el.classList.add('weg'); await warte(950); this.el.remove(); if (this.url) URL.revokeObjectURL(this.url); }
}
