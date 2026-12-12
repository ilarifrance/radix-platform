'use strict';
// Francesco's check of 12/12, second part: the «Attività» window, automatic tasks per pipeline stage, pages shown only
// when complete, one current entry in the menu, no «Dipartimento» on the product.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const load = (f, name) => { const w = {}; w.window = w; w.globalThis = w; vm.runInNewContext(read(f), w); return name ? w[name] : w; };

test('activity window: «da fare» becomes a task with a due time, «già fatta» an interaction', () => {
  const src = read('sales/crm-activity-core.js');
  const m = {}; const ctx = { module: m, window: {}, self: {} }; ctx.globalThis = ctx; vm.runInNewContext(src, ctx);
  const C = m.exports || ctx.window.RadixCrmActivityCore || ctx.RadixCrmActivityCore;
  assert.ok(C && typeof C.plan === 'function', 'core exported');
  const now = Date.parse('2026-12-12T10:00:00Z'), links = { contact_id: 'c1' };
  const todo = C.plan({ mode: 'todo', type: 'call', when: now + 86400000, links, who: 'Giulia Barbieri', assignee: 3 }, now);
  assert.equal(todo.error, null); assert.equal(todo.entity, 'tasks'); assert.equal(todo.data.title, 'Chiamare Giulia Barbieri');
  assert.equal(todo.data.contact_id, 'c1'); assert.ok(todo.data.due_at);
  const done = C.plan({ mode: 'done', type: 'visit', when: now - 3600000, links, who: 'Giulia Barbieri', note: 'Visto lo stabilimento' }, now);
  assert.equal(done.error, null); assert.equal(done.entity, 'interactions'); assert.equal(done.data.kind, 'meeting'); assert.equal(done.data.body, 'Visto lo stabilimento');
  assert.match(C.plan({ mode: 'done', type: 'call', when: now + 3600000, links }, now).error, /futuro/);
  assert.match(C.plan({ mode: 'todo', type: 'call', when: now - 3 * 86400000, links }, now).error, /passata/);
  assert.match(C.plan({ mode: 'todo', type: 'call', when: now, links: {} }, now).error, /Scheda non caricata/);
  // The title left empty is the one shown in the field, so in English it is saved in English.
  assert.match(read('sales/crm-activity.js'), /title:what\.value\.trim\(\)\|\|what\.placeholder/);
  for (const f of ['radix-sales.html', 'sales-pipeline-premium.html']) assert.match(read(f), /crm-activity-core\.js[\s\S]*crm-activity\.js[\s\S]*crm-deal-flow\.js/, f);
});

test('pipeline setup: each column can create a task when a deal enters it', () => {
  const S = load('sales/pipeline-setup-core.js', 'RadixPipelineSetup');
  assert.equal(S.AUTO['Nuovo contatto'][0], 'Chiamare il contatto');
  const draft = [{ title: 'Nuovo contatto', probability: '10', task: { title: 'Chiamare il contatto', days: '1' } }, { title: 'Chiusa', probability: '90', task: { title: '', days: '' } }];
  const p = S.plan([], draft, [], { auto: true, me: 7 });
  assert.ok(!p.error, p.error);
  const text = JSON.stringify(p);
  assert.match(text, /"task_title":"Chiamare il contatto"/); assert.match(text, /"task_due_days":1/); assert.match(text, /"task_assignee_id":7/);
  assert.match(read('sales/pipeline-premium.js'), /Quando entra qui crea/);
});

test('pages are shown once, complete: section switch on /crm and the first paint of every product page', () => {
  const sw = read('sales/crm-switch.js');
  assert.match(sw, /rx-switching/); assert.match(sw, /data-rx-pending/); assert.match(sw, /dashboard: 'pv-on', tasks: 'tv-on'/);
  assert.match(read('radix-sales.html'), /crm-switch\.js" defer><\/script><script src="sales\/sales-views\.js"/);
  assert.match(read('sales/crm-light-sales.css'), /html\.rx-switching #content>section/);
  assert.match(read('sales/analytics-view.js'), /s\.dataset\.rxPending='1'/);
  assert.match(read('sales/crm-campagne.js'), /delete s\.dataset\.rxPending/);
  // The tabs of Analisi are placed before the browser paints, not one frame later.
  assert.match(read('sales/crm-analisi-tabs.js'), /new MutationObserver\(place\)/);
  const pr = read('sales/crm-product.js');
  assert.match(pr, /function settle\(root\)/); assert.match(pr, /el\.style\.visibility = 'hidden'/); assert.match(pr, /root\.setTimeout\(show, HARD\)/);
  // In Node (API, tests) the file still loads with no document.
  assert.equal(typeof require('../sales/crm-product.js').here, 'function');
});

test('settle: the page is revealed when it stops changing, and always within the hard limit', () => {
  const timers = []; let observed = null;
  const el = { style: {}, classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); } }, setAttribute() {} };
  const doc = { documentElement: el, readyState: 'complete', body: {}, head: null, addEventListener() {} };
  const root = { document: doc, location: { hostname: 'salesorbis.com', pathname: '/crm' }, setTimeout(fn, ms) { timers.push([fn, ms]); return timers.length; }, clearTimeout(i) { if (timers[i - 1]) timers[i - 1][0] = () => {}; },
    MutationObserver: function (cb) { this.observe = () => { observed = cb; }; this.disconnect = () => { observed = null; }; } };
  root.self = root;
  vm.runInNewContext(read('sales/crm-product.js'), root);
  assert.equal(el.style.visibility, 'hidden'); assert.ok(observed, 'watching the page');
  timers.filter(t => t[1] === 120).pop()[0]();
  assert.equal(el.style.visibility, ''); assert.equal(observed, null);
});

test('menu: one current entry on a page with several, no Dipartimento on the product', () => {
  const nav = read('sales/sales-nav.js');
  assert.match(nav, /if \(!tab\) tab = '#quotes'; else if \(tab !== '#quotes' && tab !== '#invoices'\) tab = '#products';/);
  assert.match(read('sales/crm-fields-core.js'), /NO_DIVISION/); assert.match(read('sales/crm-list-core.js'), /NO_DIVISION/);
  assert.match(read('sales/crm-rules.js'), /Attività suggerite/);
});
