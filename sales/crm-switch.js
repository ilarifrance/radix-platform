'use strict';
/* Sales Orbis: no half-drawn page when the menu moves to another section of /crm (Francesco, 12/12: «si apre prima una
   pagina e poi le scritte vengono riposizionate»). Each section is drawn by its own script, some of them a moment
   after the click (title first, then tabs, then the data), so for a few frames the page showed the old section, a
   bare title or blocks that moved down. From the click until the new section is complete the content stays hidden
   (html.rx-switching, crm-light-sales.css; the loading skeleton appears only if it takes more than a quarter of a
   second), then it is shown once, in its final place.
   Complete = the section named by the address is the one on screen, it is not marked data-rx-pending by its script
   (Analisi and Campagne mark themselves while they wait for data) its view script has finished (FLAGS) and the page
   has not changed for QUIET ms.
   After MAX ms the page is shown anyway. */
(function () {
  var root = document.documentElement, content = document.getElementById('content');
  if (!content || !window.RadixCrmProduct || !window.RadixCrmProduct.here || !window.RadixCrmProduct.here()) return;
  var QUIET = 90, MAX = 1500, obs = null, quiet = 0, cap = 0, shown = '';
  var FLAGS = { dashboard: 'pv-on', tasks: 'tv-on', companies: '.lv-ready', contacts: '.lv-ready' };
  function id() { return ((location.hash || '#dashboard').slice(1).split(/[?&/]/)[0]) || 'dashboard'; }
  function ready() {
    var views = content.querySelectorAll(':scope>section.rx-view');
    if (views.length !== 1 || views[0].id !== id() || views[0].hasAttribute('data-rx-pending')) return false;
    // Sections redrawn by a view script say when they are done (as crm-light-sales.css already expects).
    var flag = FLAGS[views[0].id];
    return !flag || (flag.charAt(0) === '.' ? views[0].classList.contains(flag.slice(1)) : root.classList.contains(flag));
  }
  function done() {
    clearTimeout(quiet); clearTimeout(cap); if (obs) { obs.disconnect(); obs = null; }
    shown = id(); root.classList.remove('rx-switching');
  }
  function tick() { clearTimeout(quiet); quiet = setTimeout(function () { if (ready()) done(); }, QUIET); }
  function start() {
    if (id() === shown && !root.classList.contains('rx-switching')) return;
    root.classList.add('rx-switching');
    if (!obs) { obs = new MutationObserver(tick); obs.observe(content, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-rx-pending'] }); obs.observe(root, { attributes: true, attributeFilter: ['class'] }); }
    clearTimeout(cap); cap = setTimeout(done, MAX); tick();
  }
  window.addEventListener('hashchange', start);
  start();
})();
