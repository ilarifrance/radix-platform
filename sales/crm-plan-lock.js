'use strict';
/* Sales Orbis: Lead Intelligence and Campagne are part of the Extreme plan (Francesco, 12/12; api/_sales_plan.js
   refuses them on the server). With another plan, the trial included, the two pages stay in the menu marked
   «Extreme» and, when opened, show what they are and how to get them instead of tools that answer with an error.
   RadixCrmPlanLock.card(what) → the card; .locked() → true when the plan of this workspace (kept in this browser by
   sales/sales.js) is known and is not Extreme. On lead-intelligence.html the card replaces the page content. */
(function () {
  var P = window.RadixCrmProduct, product = !!(P && P.here && P.here());
  var TEXT = {
    lead: ['Lead Intelligence è nel piano Extreme', 'Trova nuovi contatti da LinkedIn, da un file o da un fornitore, cerca le loro email e portali nel CRM già pronti per la prima email.'],
    campaigns: ['Le campagne email sono nel piano Extreme', 'Scegli un gruppo di contatti, scrivi una campagna o una sequenza di email e mandala dalle caselle del workspace, con i clic tracciati.']
  };
  function plan() { try { return localStorage.getItem('rx-ws-plan') || ''; } catch (e) { return ''; } }
  function locked() { var p = plan(); return product && !!p && p !== 'extreme'; }
  function E(tag, text, cls) { var n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; }
  function card(what) {
    var t = TEXT[what] || TEXT.lead, box = E('section', '', 'plan-lock'); box.setAttribute('role', 'note');
    var go = E('a', 'Vedi i piani', 'plan-lock-go'); go.href = '/impostazioni.html?area=sales#piano';
    box.append(E('span', 'Solo con Extreme', 'plan-lock-tag'), E('h2', t[0]), E('p', t[1]),
      E('p', plan() === 'prova' ? 'La prova gratuita comprende il CRM completo e il Copilota. Per usare anche questa parte passa al piano Extreme.' : 'Il piano di questo workspace non la comprende. Per usarla passa al piano Extreme.', 'plan-lock-how'), go);
    return box;
  }
  window.RadixCrmPlanLock = { locked: locked, card: card };
  if (!/\/lead-intelligence\.html$/.test(location.pathname)) return;
  function apply() {
    var main = document.getElementById('main'); if (!main) return;
    var on = locked(), cur = main.querySelector(':scope>.plan-lock');
    document.documentElement.classList.toggle('plan-locked', on);
    if (on && !cur) { var top = main.querySelector(':scope>.top'); if (top) top.after(card('lead')); else main.prepend(card('lead')); } if (!on && cur) cur.remove();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply); else apply();
  window.addEventListener('rx-ws-plan', apply);
})();
