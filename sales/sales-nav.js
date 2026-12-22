// One Sales menu for every Sales / Lead page (Sales Orbit, CRM, Pipeline, Lead Intelligence, LinkedIn, Campagne, Progetti).
// Navigation only: static pages get their <aside> menu replaced; on radix-sales.html the links sales.js renders
// in #navigation are kept (same elements, same hrefs) and only regrouped, with the cross-page links added around them.
'use strict';
(function () {
  // Sales Orbis shows the CRM as /crm (no «radix» in the address bar; vercel.json sends /radix-sales.html there).
  var CRM = window.RadixCrmProduct && window.RadixCrmProduct.here() ? '/crm' : '/radix-sales.html';
  var GROUPS = [
    { label: 'Sales', items: [
      { href: '/sales-orbit-higgsfield.html', text: 'Sales Orbit', ic: 'globe' },
      { href: CRM + '#dashboard', text: 'Panoramica', ic: 'home' },
      { href: CRM + '#today', text: 'Oggi', ic: 'clock' },
      { href: '/sales-pipeline-premium.html', text: 'Pipeline', ic: 'flow' },
      { href: CRM + '#companies', text: 'Aziende', ic: 'building' },
      { href: CRM + '#contacts', text: 'Contatti', ic: 'person' },
      { href: CRM + '#tasks', text: 'Attività', ic: 'check' },
      { href: CRM + '#tickets', text: 'Assistenza', ic: 'chat' },
      { href: CRM + '#calendar', text: 'Calendario', ic: 'cal' },
      { href: '/sales-posta.html', text: 'Posta', ic: 'mail' },
      { href: CRM + '#analytics', text: 'Analisi', ic: 'chart' },
      { href: CRM + '#report', text: 'Report', ic: 'steps' }
   
    ] },
    { label: 'Vendite', items: [
      { href: '/sales-vendite.html#quotes', text: 'Preventivi', ic: 'steps' },
      { href: '/sales-vendite.html#invoices', text: 'Fatture', ic: 'check' },
      { href: '/sales-vendite.html#products', text: 'Prodotti e listini', ic: 'building' }
    ] },
    { label: 'Acquisizione', items: [
      { href: '/lead-intelligence.html', text: 'Lead Intelligence', ic: 'magnet' },
      { href: '/sales-linkedin.html', text: 'LinkedIn', ic: 'team' },
      { href: '/sales-growth-campaigns.html', text: 'Campagne', ic: 'target' },
      { href: '/sales-growth-projects.html', text: 'Progetti commerciali', ic: 'steps' }
    ] },
    { label: 'Dati CRM', fold: true, items: [
      { href: CRM + '#opportunities', text: 'Opportunità', ic: 'target' },
      { href: CRM + '#leads', text: 'Lead', ic: 'magnet' },
      { href: CRM + '#interactions', text: 'Interazioni', ic: 'chat' },
      { href: CRM + '#members', text: 'Membri', ic: 'team' },
      { href: CRM + '#processes', text: 'Processi', ic: 'flow' },
      { href: CRM + '#stages', text: 'Fasi', ic: 'steps' }
    ] },
    // Password, membri, caselle email, collegamenti, regole CRM: one page for every setting (impostazioni.html).
    { label: 'Sistema', items: [
      { href: '/impostazioni.html?area=sales', text: 'Impostazioni', ic: 'sliders' },
      // The CRM guide, a page outside the app: opens in a new tab.
      { href: 'https://claude.ai/artifact/LiTrxo5b2apoCBfp2hKX7s', text: 'Aiuto · Guida al CRM', ic: 'bulb', external: true }
    ] }
  ];
  var HOME = { href: '/control-center-v2.html', text: 'Command Center', ic: 'home' };
  // «Solo CRM» (a colleague who only works in the CRM): opening /crm remembers it in this browser; the menu then has no
  // Command Center (the rest of the menu stays), and an «Esci» entry. ?completo=1 on any Sales page turns it off.
  var P = window.RadixCrmProduct, product = !!(P && P.here()); // «Sales Orbis»: CRM sold on its own host
  var SOLO_KEY = 'radix.crm-solo', solo = location.pathname === '/crm' || product;
  var ROOT = product ? '/' : '/crm';
  try {
    if (location.pathname === '/crm') localStorage.setItem(SOLO_KEY, '1');
    else if (/[?&]completo=1/.test(location.search)) localStorage.removeItem(SOLO_KEY);
    solo = localStorage.getItem(SOLO_KEY) === '1' || product;
  } catch (e) { /* storage blocked: /crm alone stays reduced */ }
  // Sales Orbis plans (api/_sales_plan.js): Lead Intelligence and Campagne only with «extreme» (Francesco, 12/12: the
  // trial is on the middle plan), the Copilota not with «completo» (the server refuses them too). The plan is the one
  // of the workspace last opened in the CRM (sales/sales.js keeps it in this browser); html[data-plan] is for the CSS.
  var LEAD = '/lead-intelligence.html', NO_LEAD = ['prova', 'completo', 'avanzato'], plan = '', baseOnly = false;
  function setPlan(p) {
    plan = product && typeof p === 'string' ? p : '';
    baseOnly = NO_LEAD.indexOf(plan) >= 0;
    if (plan) document.documentElement.setAttribute('data-plan', plan); else document.documentElement.removeAttribute('data-plan');
  }
  try { setPlan(localStorage.getItem('rx-ws-plan')); } catch (e) { setPlan(''); }
  // The first visit learns the plan after the menu is built: the link goes away then.
  window.addEventListener('rx-ws-plan', function (e) {
    setPlan(e.detail);
    markLead(document);
  });
  // Without them in the plan the two links stay, marked «Extreme» (Francesco, 1/12 and 12/12): people see what exists,
  // and the page they open says it is part of the Extreme plan (sales/crm-plan-lock.js).
  function markLead(root) {
    [].slice.call(root.querySelectorAll('a.sx-link[href="' + LEAD + '"],a.sx-link[href$="#campagne"]')).forEach(function (a) {
      var b = a.querySelector('.sx-badge');
      a.classList.toggle('sx-off', baseOnly);
      if (baseOnly && !b) { b = document.createElement('span'); b.className = 'sx-badge'; b.textContent = 'Extreme'; b.title = 'Incluso nel piano Extreme'; a.append(b); }
      if (!baseOnly && b) b.remove();
    });
  }
  var LOGOUT = { href: '/crm?esci=1', text: 'Esci', ic: 'person', logout: true };
  // Sales Orbis menu (Francesco, 17/11): no «Oggi» (Attività covers it; the #today page still opens from a link),
  // «Assistenza» at the end of the Sales group. RADIX keeps its menu as it is.
  // Also no «Report» (it is a tab of Analisi, crm-analisi-tabs.js) and no «Dati CRM» group (its pages are linked from
  // Impostazioni › Dati del CRM, shell/settings.js).
  // Also no LinkedIn and no «Progetti commerciali» for now (Francesco, 12/12).
  var PRODUCT_HIDDEN = [CRM + '#today', CRM + '#report', '/sales-linkedin.html', '/sales-growth-projects.html'], PRODUCT_LAST = [CRM + '#tickets'];
  // /crm and /radix-sales.html are the same CRM page (and / on the product).
  function page(p) { return (p === '/crm' || p === '/radix-sales.html' || (product && p === '/')) ? CRM : p; }
  var path = page(location.pathname);
  var onCrm = path === CRM;
  // Sales Orbis: the RADIX pages still link the old addresses in their texts (/radix-sales.html,
  // the Command Center and the Sales Orbit globe). On the product a click on one of them opens the CRM page that
  // replaces it, keeping the query and the section (#contacts…), so no old RADIX page or menu opens.
  function productHref(href) {
    var u; try { u = new URL(href, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin) return null;
    if (u.pathname === '/radix-sales.html') return '/crm' + u.search + u.hash;
    if (u.pathname === '/control-center-v2.html') return '/crm';
    return null;
  }
  if (product) {
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      var to = a && productHref(a.getAttribute('href'));
      if (to) a.setAttribute('href', to);
    }, true);
  }

  function isCurrent(href) {
    var u = new URL(href, location.href);
    if (page(u.pathname) !== path) return false;
    // Pages with more than one menu entry (Preventivi, Fatture, Prodotti e listini): only the entry of the open tab,
    // so the three are never marked together while the page loads. No hash yet = the first entry.
    if (!onCrm) {
      if (!u.hash) return true;
      var tab = (location.hash || '').split('/')[0];
      if (!tab) tab = '#quotes'; else if (tab !== '#quotes' && tab !== '#invoices') tab = '#products';
      return u.hash === tab;
    }
    // Report opens as a tab of Analisi: Analisi stays the current entry.
    var here = location.hash || '#dashboard';
    return u.hash === (here === '#report' && product ? '#analytics' : here);
  }
  function link(item, existing) {
    var a = existing || document.createElement('a');
    // On the CRM page its own sections stay plain hash links, as sales.js renders them.
    if (!existing) a.setAttribute('href', onCrm && item.href.indexOf(CRM + '#') === 0 ? item.href.slice(CRM.length) : item.href);
    if (item.external) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    if (item.logout) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(function () {}).then(function () { location.href = ROOT; });
      });
    }
    a.className = 'sx-link';
    a.style.setProperty('--sx-ic', 'url(/sales/icons/' + item.ic + '.svg)');
    if (!existing) { var s = document.createElement('span'); s.textContent = item.text; a.append(s); }
    else if (!a.querySelector('span')) { var t = document.createElement('span'); t.textContent = item.text; a.textContent = ''; a.append(t); }
    return a;
  }
  // Every page outside the CRM is a new page load: the menu is drawn again. It must look as it was left (Francesco,
  // 5/12): same scroll position, «Altro» still open if it was. Remembered for this tab only (sessionStorage).
  var STAY = 'sx-nav-stay';
  function stay(root, fold) {
    if (root.sxStay || !root.addEventListener) return;
    root.sxStay = true;
    var box = root.closest && root.closest('.sx-side') || root, was = null;
    try { was = JSON.parse(sessionStorage.getItem(STAY) || 'null'); } catch (e) { was = null; }
    var save = function () {
      try { sessionStorage.setItem(STAY, JSON.stringify({ top: box.scrollTop || 0, open: !!(fold && fold.open) })); } catch (e) {}
    };
    if (was) {
      if (fold && was.open) fold.open = true;
      var put = function () { if (was.top) box.scrollTop = was.top; };
      put();
      if (window.requestAnimationFrame) window.requestAnimationFrame(put);
      // The CRM page draws its content a moment later: until then the menu may be too short to scroll.
      setTimeout(put, 250); setTimeout(put, 900);
    }
    root.addEventListener('click', save, true);
    if (fold) fold.addEventListener('toggle', save);
    window.addEventListener('pagehide', save);
  }
  function mark(root) {
    [].slice.call(root.querySelectorAll('a.sx-link')).forEach(function (a) {
      if (isCurrent(a.href)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var fold = root.querySelector('details.sx-fold');
    if (fold && fold.querySelector('[aria-current]')) fold.open = true;
    stay(root, fold);
    // On phones the menu is one scrolling row: bring the current page into view.
    var cur = root.querySelector('a.sx-link[aria-current]');
    if (cur && root.scrollWidth > root.clientWidth) root.scrollLeft = cur.offsetLeft - root.offsetLeft - 12;
  }
  function build(nav, reuse) {
    var frag = document.createDocumentFragment();
    if (!solo) frag.append(link(HOME));
    GROUPS.forEach(function (g) {
      if (product && g.fold) return;
      // Sales Orbis: «Campagne» opens the email campaigns of the CRM (sales/crm-campagne.js); the planning studio
      // (sales-growth-campaigns.html) is linked from there.
      var CAMPAIGNS = '/sales-growth-campaigns.html';
      var items = g.items.slice();
      // On the product only its own pages: no Sales Orbit globe and no RADIX guide (pageAllowed in crm-product.js).
      if (product) items = items.filter(function (it) { return !it.external && P.pageAllowed(it.href.split(/[?#]/)[0]) && PRODUCT_HIDDEN.indexOf(it.href) < 0; });
      // On the product «Assistenza» is used less than the rest: last in its group (Francesco, 17/11).
      if (product) items = items.map(function (it) { return it.href === '/sales-orbit-higgsfield.html' ? { href: it.href, text: 'Home', ic: it.ic } : it; });
      if (product) items = items.map(function (it) { return it.href === CAMPAIGNS ? { href: CRM + '#campagne', text: it.text, ic: it.ic } : it; });
      if (product) items.sort(function (a, b) { return (PRODUCT_LAST.indexOf(a.href) >= 0) - (PRODUCT_LAST.indexOf(b.href) >= 0); });
      // Sales Orbis: the setup guide is a page of its own (sales/crm-guide.js).
      if (product && g.label === 'Sistema') items = [{ href: CRM + '#guida', text: 'Guida', ic: 'bulb' }].concat(items);
      if (solo && g.label === 'Sistema') items = items.concat([LOGOUT]);
      var box = document.createElement(g.fold ? 'details' : 'div');
      box.className = g.fold ? 'sx-group sx-fold' : 'sx-group';
      var head = document.createElement(g.fold ? 'summary' : 'p');
      head.className = 'sx-label'; head.textContent = g.label; box.append(head);
      items.forEach(function (it) { box.append(link(it, reuse && reuse(it))); });
      frag.append(box);
    });
    if (product) more(frag);
    markLead(frag);
    nav.append(frag);
  }
  // Sales Orbis: a short menu. The pages opened less often go under «Altro», closed until one of them is the current page
  // (mark() opens it). On a phone the menu is one scrolling row: the group is open and its label hidden (sales-nav.css).
  var PRODUCT_MORE = ['/sales-vendite.html#quotes', '/sales-vendite.html#invoices', '/sales-vendite.html#products', '/sales-linkedin.html', '/sales-growth-projects.html'];
  var PHONE = '(max-width: 900px)';
  function more(frag) {
    var moved = [].slice.call(frag.querySelectorAll('a.sx-link')).filter(function (a) { return PRODUCT_MORE.indexOf(a.getAttribute('href')) >= 0; });
    if (!moved.length) return;
    var box = document.createElement('details'); box.className = 'sx-group sx-fold sx-more';
    var head = document.createElement('summary'); head.className = 'sx-label'; head.textContent = 'Altro'; box.append(head);
    moved.forEach(function (a) { box.append(a); });
    var mq = window.matchMedia ? window.matchMedia(PHONE) : null;
    if (mq) { if (mq.matches) box.open = true; if (mq.addEventListener) mq.addEventListener('change', function (e) { if (e.matches) box.open = true; }); }
    var groups = [].slice.call(frag.querySelectorAll('.sx-group'));
    groups.forEach(function (g) { if (!g.querySelector('a.sx-link')) g.remove(); });
    groups = [].slice.call(frag.querySelectorAll('.sx-group'));
    var last = groups[groups.length - 1];
    if (last) frag.insertBefore(box, last); else frag.append(box);
  }

  // Without a CRM workspace every Sales page is empty: say so once, at the top, in plain words.
  function accessNotice() {
    if (!window.fetch) return;
    fetch('/api/sales?entity=workspaces&offset=0', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
      if (r.status === 401) return { login: true };
      return r.ok ? r.json() : null;
    }).then(function (d) {
      if (!d || (!d.login && Array.isArray(d.rows) && d.rows.length)) return;
      if (!d.login && !Array.isArray(d.rows)) return;
      var main = document.getElementById('main'); if (!main || main.querySelector('.sx-access')) return;
      document.documentElement.classList.add('sx-no-crm');
      var box = document.createElement('section'); box.className = 'sx-access'; box.setAttribute('role', 'status');
      var orb = document.createElement('span'); orb.className = 'sx-access-orb'; orb.setAttribute('aria-hidden', 'true');
      var txt = document.createElement('div');
      var h = document.createElement('h2'); h.textContent = d.login ? 'Accedi per vedere il CRM' : 'Il tuo account non è ancora collegato al CRM';
      var p = document.createElement('p');
      p.textContent = d.login ? 'Le pagine Sales mostrano i dati del tuo workspace dopo l’accesso a RADIX.'
        : 'Le pagine Sales mostrano solo i dati del workspace commerciale a cui appartieni, e oggi il tuo account non ne ha nessuno. Chiedi a un amministratore di aggiungerti: da quel momento qui trovi aziende, contatti, opportunità e attività.';
      txt.append(h, p);
      var act = document.createElement('div'); act.className = 'sx-access-actions';
      var home = document.createElement('a'); home.href = solo ? ROOT : '/control-center-v2.html'; home.textContent = solo ? 'Vai all’accesso' : 'Torna al Command Center';
      act.append(home);
      if (!d.login && navigator.clipboard) {
        var copy = document.createElement('button'); copy.type = 'button'; copy.textContent = 'Copia la richiesta di accesso';
        copy.onclick = function () {
          fetch('/api/auth/me', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (me) {
            var u = me && (me.user || me), who = u && (u.email || u.name) ? ' (' + (u.email || u.name) + ')' : '';
            return navigator.clipboard.writeText('Ciao, puoi aggiungere il mio account' + who + ' al workspace CRM di RADIX? Grazie.');
          }).then(function () { copy.textContent = 'Richiesta copiata'; }, function () { copy.textContent = 'Copia non riuscita'; });
        };
        act.append(copy);
      }
      box.append(orb, txt, act);
      var first = main.firstElementChild;
      if (first && (first.tagName === 'HEADER' || first.classList.contains('skip'))) first.after(box); else main.prepend(box);
    }).catch(function () {});
  }
  accessNotice();
  // Lead Intelligence opened without it in the plan: say why it is empty, once, at the top.
  function planNotice() {
    if (!baseOnly || path !== LEAD) return;
    var main = document.getElementById('main') || document.querySelector('main'); if (!main || main.querySelector('.sx-access')) return;
    var box = document.createElement('section'); box.className = 'sx-access'; box.setAttribute('role', 'status');
    var orb = document.createElement('span'); orb.className = 'sx-access-orb'; orb.setAttribute('aria-hidden', 'true');
    var txt = document.createElement('div');
    var h = document.createElement('h2'); h.textContent = 'Lead Intelligence non è attiva';
    var p = document.createElement('p'); p.textContent = 'La ricerca dei lead non è attiva in questo workspace. Per attivarla scrivi a support@salesorbis.com.';
    txt.append(h, p);
    var act = document.createElement('div'); act.className = 'sx-access-actions';
    var back = document.createElement('a'); back.href = ROOT; back.textContent = 'Torna al CRM'; act.append(back);
    box.append(orb, txt, act); main.prepend(box);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', planNotice); else planNotice();

  if (!onCrm) {
    // Static Sales pages: the menu lives in the page's own <aside>; this script runs right after it, before paint.
    var side = document.currentScript && document.currentScript.previousElementSibling;
    if (!side || side.tagName !== 'ASIDE') side = document.querySelector('aside');
    if (!side) return;
    side.classList.add('sx-side');
    if (side.parentElement) side.parentElement.classList.add('sx-app');
    side.textContent = '';
    var brand = document.createElement('a');
    brand.className = 'sx-brand'; brand.href = product ? '/sales-orbit-higgsfield.html' : solo ? ROOT : '/sales-orbit-higgsfield.html';
    brand.innerHTML = product ? 'Sales <b>Orbis</b><small>CRM</small>' : 'RAD<b>I</b>X<small>Sales Intelligence</small>';
    var nav = document.createElement('nav');
    nav.className = 'sx-nav'; nav.setAttribute('aria-label', 'Menu Sales');
    build(nav);
    side.append(brand, nav);
    mark(nav);
    return;
  }

  // radix-sales.html: regroup #navigation once sales.js and the view scripts have filled it.
  var crmNav = document.getElementById('navigation');
  if (!crmNav) return;
  document.documentElement.classList.add('sx-crm');
  if (crmNav.parentElement) crmNav.parentElement.classList.add('sx-app');
  var busy = false, timer = 0;
  function regroup() {
    var own = {};
    [].slice.call(crmNav.querySelectorAll('a[href^="#"]')).forEach(function (a) { own[a.getAttribute('href')] = a; });
    if (!own['#dashboard']) return;
    var extra = [].slice.call(crmNav.querySelectorAll('a[href^="#"]'));
    busy = true;
    var keep = [];
    build(crmNav, function (it) {
      var h = it.href.indexOf(CRM + '#') === 0 ? it.href.slice(CRM.length) : '';
      var a = h && own[h]; if (a) keep.push(a);
      return a || null;
    });
    // Anything sales.js adds that the menu does not list yet stays reachable under Dati CRM.
    var fold = crmNav.querySelector('details.sx-fold');
    // (On the product there is no Dati CRM group: those links are dropped below, the pages open from Impostazioni.)
    // Sales Orbis (Francesco, 24/11): Opportunità, Interazioni, Membri, Processi e Fasi sono doppioni di Pipeline, della
    // storia del contatto e delle Impostazioni: fuori dal menu. Le pagine restano raggiungibili dal loro indirizzo.
    var PRODUCT_DROP = ['#opportunities', '#interactions', '#members', '#processes', '#stages'];
    extra.forEach(function (a) {
      if (product && keep.indexOf(a) === -1 && PRODUCT_DROP.indexOf(a.getAttribute('href')) >= 0) { a.remove(); return; }
      if (keep.indexOf(a) === -1 && fold) { link({ ic: 'steps', text: a.textContent }, a); fold.append(a); }
    });
    // Drop what was there before the groups (old Sales Orbit link, stray text), keeping the grouped nodes.
    [].slice.call(crmNav.childNodes).forEach(function (n) {
      if (n.nodeType !== 1 || !(n.classList.contains('sx-group') || n.classList.contains('sx-link'))) n.remove();
    });
    var links = crmNav.querySelectorAll(':scope > a.sx-link');
    for (var i = 1; i < links.length; i++) links[i].remove();
    crmNav.classList.add('sx-nav');
    if (!crmNav.querySelector(':scope > .sx-brand')) {
      var brand = document.createElement('a'); brand.className = 'sx-brand'; brand.href = product ? '/sales-orbit-higgsfield.html' : solo ? ROOT : '/sales-orbit-higgsfield.html';
      brand.innerHTML = product ? 'Sales <b>Orbis</b><small>CRM</small>' : 'RAD<b>I</b>X<small>Sales Intelligence</small>';
      crmNav.prepend(brand);
    }
    mark(crmNav);
    busy = false;
  }
  function later() { if (busy || crmNav.classList.contains('sx-nav')) return; clearTimeout(timer); timer = setTimeout(regroup, 60); }
  new MutationObserver(later).observe(crmNav, { childList: true });
  window.addEventListener('hashchange', function () { mark(crmNav); });
  later();
  // Selettori di vista: la scelta resta alla stessa altezza dello schermo (sales/keep-switcher.js).
  if (!document.querySelector('script[src="/sales/keep-switcher.js"]')) { const k = document.createElement('script'); k.src = '/sales/keep-switcher.js'; document.head.append(k); }
})();
