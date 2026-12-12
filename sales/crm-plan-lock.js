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
  // unknown(): Sales Orbis and the plan not read yet (first visit in this browser): the page waits instead of showing
  // for a moment tools the plan may not have.
  function unknown() { return product && !plan(); }
  window.RadixCrmPlanLock = { locked: locked, card: card, unknown: unknown };
  if (!/\/lead-intelligence\.html$/.test(location.pathname)) return;
  var T0 = Date.now();
  function apply() {
    var main = document.getElementById('main'); if (!main) return;
    var wait = unknown() && Date.now() - T0 < 4000; document.documentElement.classList.toggle('plan-wait', wait);
    if (wait) { setTimeout(apply, 4100 - (Date.now() - T0)); }
    var on = locked(), cur = main.querySelector(':scope>.plan-lock');
    document.documentElement.classList.toggle('plan-locked', on);
    if (on && !cur) { var top = main.querySelector(':scope>.top'); if (top) top.after(card('lead')); else main.prepend(card('lead')); } if (!on && cur) cur.remove();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply); else apply();
  // This page does not read the workspace settings: when the plan is not known yet, ask for it here.
  if (unknown() && typeof fetch === 'function') (function () {
    var get = function (q) { return fetch('/api/sales?' + new URLSearchParams(q), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }); };
    var memo = ''; try { memo = localStorage.getItem('radix.workspace') || ''; } catch (e) {}
    get({ entity: 'workspaces', offset: '0' }).then(function (d) {
      var rows = (d && d.rows) || [], w = rows.filter(function (x) { return x.id === memo; })[0] || rows[0];
      return w ? get({ entity: 'workspace_settings', workspace: w.id, offset: '0' }) : null;
    }).then(function (d) {
      var p = d && d.settings && d.settings.plan; if (!p) return;
      try { localStorage.setItem('rx-ws-plan', p); } catch (e) {}
      window.dispatchEvent(new CustomEvent('rx-ws-plan', { detail: p }));
    }).catch(function () {});
  })();
  window.addEventListener('rx-ws-plan', apply);
})();
