// Schalter für den Riesenswell: jede Welle 2 m höher (RIESIG in profile.js). Er sitzt oben im Feld für den Wind und zieht mit ihm
// zwischen Menü und Pause um. Bringt sein CSS selbst mit, die Knöpfe sehen aus wie die vom Wind.
import { RIESIG } from './profile.js';
import { t } from './sprache.js';

const CSS = `
  #wind #riesig { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin:0 0 14px; padding:0 0 14px; border-bottom:1px solid rgba(244,239,228,.25) }
  #riesig b { display:inline; font:600 17px/1.3 "Segoe UI",sans-serif; margin:0 6px 0 0 } #wind #riesig span { width:auto; margin-left:auto } #wind #riesig small { flex-basis:100%; display:block; margin:2px 0 0; font-size:12.5px; opacity:.85 } #wind #riesig small:empty { display:none }
  @media (max-height:800px) and (min-width:1080px) { #spot #wind #riesig { margin-bottom:5px; padding-bottom:5px } #spot #wind #riesig small { display:none } }`;

export class RiesenMenu {
  // wunsch: aus der Adresse (?riesig), sonst gilt die letzte Wahl. onPick(an) wird bei jeder neuen Wahl gerufen
  constructor(platz, lager, wunsch, onPick) {
    this.lager = lager; this.an = wunsch ?? lager.getItem('szurf.riesig') === 'an'; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
    const el = this.el = document.createElement('div'); el.id = 'riesig'; el.setAttribute('role', 'radiogroup'); el.setAttribute('aria-label', t('Wellenhöhe'));
    el.innerHTML = `<b>${t('Wellen')}</b><button type="button" role="radio">${t('Normal')}</button><button type="button" role="radio">${t('Riesig, +{0} m', RIESIG)}</button><span></span><small></small>`; platz.prepend(el);
    this.knoepfe = [...el.querySelectorAll('button')]; this.knoepfe.forEach((b, i) => b.addEventListener('click', (e) => { if (e.detail) b.blur(); if (this.an === !!i) return; this.an = !!i; lager.setItem('szurf.riesig', i ? 'an' : 'aus'); this.zeige(); onPick(this.an); })); this.zeige();
  }
  // hoehe: so hoch wird die Welle, text: was dazu zu sagen ist
  sage(hoehe, text = '') { this.el.querySelector('span').textContent = hoehe; this.el.querySelector('small').textContent = text; }
  zeige() { this.knoepfe.forEach((b, i) => { b.setAttribute('aria-pressed', this.an === !!i); b.setAttribute('aria-checked', this.an === !!i); }); }
}
