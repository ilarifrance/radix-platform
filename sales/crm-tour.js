'use strict';
/* Sales Orbis, the tour after the first-access questions (sales/crm-welcome.js): a bar that walks the owner through
   Pipeline, Contatti and Attività, one page per step, with «Indietro» and «Continua». The step travels in the address
   (?tour=1..3, then ?tour=fine), so nothing is stored and closing the bar ends it. Read only: it never writes. */
(() => {
const P = window.RadixCrmProduct; if (!P || !P.here()) return;
const m = /[?&]tour=(1|2|3|fine)(?:&|$)/.exec(location.search); if (!m) return;
const E = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = String(text); if (cls) n.className = cls; return n; };
const STEPS = [
  { label: 'Pipeline', href: '/sales-pipeline-premium.html?tour=1', title: 'Qui segui le trattative', text: 'Ogni colonna è una fase della vendita. Aggiungi un’opportunità e trascinala avanti quando la trattativa procede.' },
  { label: 'Contatti', href: '/crm?tour=2#contacts', title: 'Qui stanno persone e aziende', text: 'Aggiungi un contatto a mano, oppure importa un file Excel o CSV dal bottone «Azioni».' },
  { label: 'Attività', href: '/crm?tour=3#tasks', title: 'Qui trovi cosa fare oggi', text: 'Telefonate, riunioni e promemoria con la loro scadenza. Metti la spunta quando hai finito.' }];
const plain = () => location.pathname + location.hash;
const link = (label, href, cls) => { const a = E('a', label, cls); a.href = href; return a; };
function bar(n) {
  const s = STEPS[n - 1], box = E('aside', undefined, 'tr-bar'); box.id = 'crm-tour'; box.setAttribute('aria-label', 'Giro guidato');
  const ol = E('ol', undefined, 'tr-steps');
  STEPS.forEach((x, i) => { const li = E('li', undefined, i + 1 < n ? 'is-done' : i + 1 === n ? 'is-now' : ''); if (i + 1 === n) li.setAttribute('aria-current', 'step'); li.append(E('span', i + 1 < n ? '✓' : i + 1, 'tr-num'), E('span', x.label, 'tr-name')); ol.append(li); });
  const tx = E('div', undefined, 'tr-text'); tx.append(E('b', s.title), E('span', s.text));
  const act = E('div', undefined, 'tr-act');
  if (n > 1) act.append(link('Indietro', STEPS[n - 2].href, 'tr-back'));
  act.append(n < STEPS.length ? link('Continua', STEPS[n].href, 'tr-go') : link('Completa la configurazione', '/crm?tour=fine#dashboard', 'tr-go'));
  const x = link('Chiudi', plain(), 'tr-close'); x.setAttribute('aria-label', 'Chiudi il giro guidato');
  box.append(ol, tx, act, x); document.body.append(box); document.documentElement.classList.add('has-tour');
}
function done() {
  const dlg = E('dialog', undefined, 'tr-done'); dlg.setAttribute('aria-labelledby', 'tr-done-title');
  const h = E('h2', 'Il CRM è pronto'); h.id = 'tr-done-title';
  const foot = E('div', undefined, 'tr-done-foot'), go = E('button', 'Inizia a lavorare', 'tr-go'); go.type = 'button';
  const end = () => { try { history.replaceState(null, '', plain()); } catch (e) { /* address unchanged */ } if (dlg.open) dlg.close(); dlg.remove(); };
  go.addEventListener('click', end); dlg.addEventListener('cancel', ev => { ev.preventDefault(); end(); });
  const guide = link('Apri la guida completa', '/crm#guida', 'tr-back');
  foot.append(guide, go);
  dlg.append(E('span', '✓', 'tr-done-mark'), h, E('p', 'Hai visto le tre pagine che userai ogni giorno. Il resto lo trovi nella guida, quando ti serve.'), foot);
  document.body.append(dlg); if (typeof dlg.showModal === 'function') dlg.showModal(); go.focus();
}
const run = () => m[1] === 'fine' ? done() : bar(+m[1]);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true }); else run();
})();
