'use strict';
/* Sales Orbis, Home with the globe: the same top bar as the CRM page (sales/crm-topbar.js), so passing from the Home to
   the CRM does not look like another site: «Cerca in tutto il CRM», a «+» that opens the «new» form on the CRM page,
   then «Workspace». The «⌘» link, the «⌘ K» hint and the connection light of RADIX are hidden (sales/orbit-light.css).
   Nothing is read or written here. RADIX keeps its header as it is. */
(function () {
  var P = window.RadixCrmProduct;
  if (!P || !P.here()) return;
  var bar = document.querySelector('#main .topbar'), search = bar && bar.querySelector('.search'), end = bar && bar.querySelector('.top-end');
  if (!bar || !search || !end) return;
  function el(tag, text, cls) { var n = document.createElement(tag); if (text != null) n.textContent = String(text); if (cls) n.className = cls; return n; }
  var NEW = [['contacts', 'Nuovo contatto'], ['companies', 'Nuova azienda'], ['opportunities', 'Nuova opportunità'], ['tasks', 'Nuova attività']];
  var input = search.querySelector('input');
  if (input) { input.placeholder = 'Cerca in tutto il CRM'; input.setAttribute('aria-label', 'Cerca in tutto il CRM'); }
  var add = el('details', null, 'tb-add');
  var sum = el('summary', '+'); sum.title = 'Crea'; sum.setAttribute('aria-label', 'Crea');
  var menu = el('div', null, 'tb-add-menu');
  NEW.forEach(function (n) { var a = el('a', n[1]); a.href = '/crm?new=' + n[0] + '#' + n[0]; menu.append(a); });
  add.append(sum, menu);
  add.addEventListener('keydown', function (e) { if (e.key === 'Escape' && add.open) { add.open = false; sum.focus(); } });
  document.addEventListener('click', function (e) { if (!add.contains(e.target)) add.open = false; });
  var results = document.getElementById('crm-search-results');
  (results || search).after(add);
  var select = document.getElementById('workspace');
  if (select) { var label = el('label', 'Workspace', 'so-ws-label'); label.htmlFor = 'workspace'; select.before(label); }
  document.documentElement.classList.add('so-tb');
})();
