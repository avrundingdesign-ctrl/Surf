// Bedienfeld für den Wind, im Startmenü und in der Pause. Windrose von oben gesehen: oben das Meer, unten der Strand.
// Der Pfeil zeigt, wohin der Wind weht. Bringt sein CSS selbst mit, wie boardmenu.js.
import { MAX_KMH, RUHE } from './wind.js';
import { HOCKE_NAME } from './input.js';
import { t, zahl as komma } from './sprache.js';

export const VORGABEN = [['Glasig', 3, 180], ['Ablandig', 30, 180], ['Cross', 35, -90], ['Auflandig', 32, 0], ['Sturm', 55, -45]];
const CSS = `
  #wind { cursor:default; margin:0 0 26px; max-width:36em; text-align:left; text-shadow:none; font-size:15px }
  #wind .kopf { display:flex; justify-content:space-between; gap:12px; align-items:baseline; margin:0 0 10px } #wind .kopf b { display:inline; font:600 17px/1.3 "Segoe UI",sans-serif; margin:0 }
  #wind .wahl { display:flex; flex-wrap:wrap; gap:6px; margin:0 0 12px } #wind button { font:inherit; color:inherit; background:none; padding:3px 11px; border:1.5px solid rgba(244,239,228,.45); border-radius:6px; cursor:pointer }
  #wind button:hover { border-color:var(--ink) } #wind button[aria-pressed=true] { background:var(--ink); color:var(--deep); border-color:var(--ink) }
  #wind .feld { display:grid; grid-template-columns:112px 1fr; gap:18px; align-items:center; margin:0 } #wind svg { width:112px; height:112px; display:block; cursor:grab; touch-action:none; border-radius:50% } #wind svg:active { cursor:grabbing }
  #wind :focus-visible { outline:3px solid var(--coral); outline-offset:3px } #wind input { width:100%; margin:0 0 8px; accent-color:#7fe3d0; cursor:pointer } #wind p { margin:0; font-size:14px; line-height:1.4; max-width:none; min-height:4.2em } #wind small { display:block; margin-top:8px; font-size:11.5px; line-height:1.35; opacity:.7 }
  #wind .wert { width:auto } #wind .feld > div { display:block; margin:0 }      /* in #spot gelten sonst dessen Zeilen */
  #spot #wind { display:block; border-top:1px solid rgba(244,239,228,.25); padding-top:12px; margin:12px 0 0; max-width:none } #end #wind { margin:0; max-width:none } #end #wind small { display:none }
  @media (min-width:1080px) { #menu > #wind { position:absolute; top:7vh; right:5vw; width:min(31em,38vw); margin:0; padding:18px 22px; border-radius:12px; background:rgba(4,26,34,.62) } }
  @media (max-height:1060px) { #spot #wind small { display:none } #spot #wind { padding-top:8px; margin-top:8px } #spot #wind .feld { grid-template-columns:92px 1fr } #spot #wind svg { width:92px; height:92px } }
  @media (max-height:1060px) and (min-width:1080px) { #spot { top:2vh; padding:14px 20px } #spot p { margin-bottom:7px } #spot div { margin-bottom:5px } #spot small { font-size:11px; line-height:1.3; margin-top:6px } }
  @media (max-height:860px) and (min-width:1080px) { #spot { top:1vh; padding:8px 18px } #spot p { font-size:15px; line-height:1.3; margin-bottom:5px } #spot div { margin-bottom:3px } #spot small { margin-top:4px } #spot #wind { padding-top:6px; margin-top:6px } #spot #wind .kopf, #spot #wind .wahl { margin-bottom:6px } #spot #wind .feld { grid-template-columns:70px 1fr } #spot #wind svg { width:70px; height:70px } #spot #wind input { margin-bottom:3px } #spot #wind p { font-size:13px; min-height:3.9em; margin:0 } }`;
const HIMMEL = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];

// Was man davon merkt
function folgen(w) {
  const c = Math.cos(w.grad * Math.PI / 180), stark = w.kmh >= 18, h = w.hoechste;
  if (w.grund) return t('Kabbelwellen bis {0} m, alle {1} m eine. ', komma(h), Math.round(w.L)) + t(c < -0.35 ? 'Ablandig hält er die Lippe auf und weht die Gischt aufs Meer.' : c > 0.35 ? 'Er drückt die Welle um: weichere Lippe, kurze Tube, holprige Wand.' : 'Er kommt von der Seite, die Wand wird holprig.');      // Nazaré, dort ist es nie glatt
  if (w.kmh < 6) return t('Spiegelglatt. Kein Wind, keine kleinen Wellen.'); if (!stark && h < 0.35) return t('Leichter Wind, das Wasser kräuselt sich nur.');
  const see = h > 0.2 ? t('Kabbelwellen bis {0} m, alle {1} m eine. ', komma(h), Math.round(w.L)) : t('Glattes Wasser mit feinen Riffeln. '), bricht = w.schwelle < 2.6 ? t('Sie brechen: kurz mit {0} drunter durch. ', HOCKE_NAME) : '';
  return see + bricht + t(c < -0.35 ? 'Der Wind hält die Lippe auf, die Gischt weht aufs Meer. Beim Anpaddeln musst du kräftiger ziehen.' : c > 0.35 ? 'Er drückt die Welle um: weichere Lippe, kurze Tube, holprige Wand.' : w.grad * w.seite > 0 ? 'Holprige Wand, beim Fahren Gegenwind.' : 'Holprige Wand, beim Fahren Rückenwind.');
}

export class WindMenu {
  // wind: das Modell. lauf: Laufrichtung der Welle, Grad ab Nord (nur echter Spot). onChange wird nach jeder Änderung gerufen
  constructor(wind, { lauf = null, wunsch = {}, onChange }) {
    this.wind = wind; this.lauf = lauf; this.onChange = onChange; let alt = null; try { alt = JSON.parse(localStorage.getItem('szurf.wind')); } catch { /* gesperrter Speicher: dann eben ohne */ }
    const zahl = (...a) => a.find((x) => Number.isFinite(x)); wind.setze({ kmh: zahl(wunsch.kmh, alt?.kmh, RUHE.kmh), grad: zahl(wunsch.grad, alt?.grad, RUHE.grad) });
    document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
    const el = this.el = document.createElement('div'); el.id = 'wind';
    el.innerHTML = `<div class="kopf"><b>${t('Wind')}</b><span class="wert"></span></div><div class="wahl">${VORGABEN.map(([n]) => `<button type="button">${t(n)}</button>`).join('')}</div>
      <div class="feld"><svg viewBox="-60 -60 120 120" role="slider" tabindex="0" aria-label="${t('Windrichtung')}" aria-valuemin="-180" aria-valuemax="180">
        <defs><clipPath id="rund"><circle r="56"/></clipPath></defs><g clip-path="url(#rund)"><rect x="-60" y="-60" width="120" height="120" fill="#0d5866"/><path d="M-60 33Q-20 26 10 33T60 31V60H-60Z" fill="#c9b184"/>
        <g class="welle"><path d="M-60 6Q-34 1 -8 6" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9"/><path d="M-8 6Q24 11 60 5" stroke="#7fe3d0" stroke-width="2.5" fill="none"/></g></g>
        <circle r="56" fill="none" stroke="rgba(244,239,228,.5)" stroke-width="1.5"/><text y="-40" text-anchor="middle" font-size="10" fill="#f4efe4" opacity=".8">${t('Meer')}</text><text y="50" text-anchor="middle" font-size="10" fill="#06222b">${t('Strand')}</text>
        <g class="pfeil"><path d="M0 -44V26" stroke="#ff6a45" stroke-width="5" stroke-linecap="round"/><path d="M-11 20L0 40L11 20Z" fill="#ff6a45"/></g></svg>
      <div><input type="range" min="0" max="${MAX_KMH}" step="1" aria-label="${t('Windgeschwindigkeit in km/h')}"><p></p></div></div>
      <small>${t('Höhe und Abstand der Kabbelwellen: gerechnet aus Tempo und Anlaufstrecke (JONSWAP). Geschätzt: die Anlaufstrecke. Angepasst: wann sie brechen und wie der Wind die Lippe formt.')}</small>`;
    const q = (s) => el.querySelector(s), svg = q('svg'), regler = q('input'); Object.assign(this, { svg, regler, pfeil: q('.pfeil'), welle: q('.welle'), wert: q('.wert'), text: q('p'), knopf: [...el.querySelectorAll('button')] });
    el.addEventListener('click', (e) => e.stopPropagation()); el.addEventListener('keydown', (e) => { if (e.code.startsWith('Arrow')) e.stopPropagation(); });      // sonst startet das Spiel oder das Brett wechselt
    this.knopf.forEach((b, i) => b.addEventListener('click', () => { this.setze({ kmh: VORGABEN[i][1], grad: VORGABEN[i][2] }); b.blur(); }));
    regler.addEventListener('input', () => this.setze({ kmh: +regler.value })); regler.addEventListener('pointerup', () => regler.blur());
    const dreh = (e) => { const r = svg.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; if (Math.hypot(x, y) > 6) this.setze({ grad: Math.round(Math.atan2(-x, y) * 57.29578 / 15) * 15 }); };      // unten ist der Strand, links ist +z
    svg.addEventListener('pointerdown', (e) => { svg.setPointerCapture(e.pointerId); dreh(e); }); svg.addEventListener('pointermove', (e) => { if (e.buttons) dreh(e); }); svg.addEventListener('pointerup', () => svg.blur());
    svg.addEventListener('keydown', (e) => { const d = { ArrowLeft: 15, ArrowDown: 15, ArrowRight: -15, ArrowUp: -15 }[e.code]; if (d) { e.preventDefault(); this.setze({ grad: wind.grad + d }); } });
    this.zeige();
  }
  setze(w) { this.wind.setze(w); try { localStorage.setItem('szurf.wind', JSON.stringify({ kmh: this.wind.kmh, grad: this.wind.grad })); } catch { /* siehe oben */ } this.zeige(); this.onChange(); }
  zeige() {
    const w = this.wind, aus = this.lauf === null ? '' : t(' aus {0}', t(HIMMEL[Math.round((((this.lauf + w.grad + 180) % 360 + 360) % 360) / 45) % 8]));
    this.wert.textContent = w.kmh < 3 ? t('Flaute, {0} km/h', w.kmh) : t('{0}{1}, {2} km/h, Stärke {3}', t(w.name), aus, w.kmh, w.staerke); this.regler.value = w.kmh; this.pfeil.setAttribute('transform', `rotate(${w.grad})`); this.welle.setAttribute('transform', `scale(${w.seite} 1)`);      // auf der Rechten bricht sie andersherum
   
    this.svg.setAttribute('aria-valuenow', w.grad); this.svg.setAttribute('aria-valuetext', t(w.name)); this.text.textContent = folgen(w); this.knopf.forEach((b, i) => b.setAttribute('aria-pressed', VORGABEN[i][1] === w.kmh && VORGABEN[i][2] === w.grad));
  }
}
// ?wind=35&weht=ablandig|cross|auflandig oder ein Winkel in Grad (0 = zum Strand, 180 = aufs Meer)
export function windWunsch(opt) { const g = opt.get('weht'), o = {}; if (opt.has('wind')) o.kmh = +opt.get('wind'); if (g) o.grad = { ablandig: 180, cross: -90, auflandig: 0 }[g] ?? +g; return o; }
