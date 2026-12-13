'use strict';
// Sales Orbis plans (api/_sales_plan.js, migrations sales 023 and 024): what each plan includes and its monthly limits per
// user; only the product applies them. The database part runs on PGlite (in-memory Postgres, fake data) and is skipped without it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Plan = require('../api/_sales_plan.js');
const DB = require('../tools/sales-orbis/db.js');
let PGlite = null; try { PGlite = require('@electric-sql/pglite').PGlite; } catch { PGlite = null; }
const SKIP = PGlite ? false : 'optional: npm i --no-save @electric-sql/pglite';
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('what each plan includes, and its monthly limits', () => {
  assert.deepEqual(Plan.PLANS, ['prova', 'completo', 'avanzato', 'extreme']);
  for (const [p, lead, copilot] of [['prova', false, true], ['completo', false, false], ['avanzato', false, true], ['extreme', true, true]]) {
    assert.equal(Plan.has(p, 'lead'), lead, p + ' lead'); assert.equal(Plan.has(p, 'copilot'), copilot, p + ' copilot');
  }
  assert.equal(Plan.has('altro', 'copilot'), true, 'an unknown value counts as the default, prova');
  // Francesco, 12/12: the trial is on the middle plan; Lead Intelligence and the email campaigns only with Extreme.
  for (const p of Plan.PLANS) assert.equal(Plan.has(p, 'campaigns'), p === 'extreme', p + ' campaigns');
  assert.deepEqual(Plan.limits('completo'), { ai: 0, lead: 0, send: 0 });
  assert.deepEqual(Plan.limits('avanzato'), { ai: 140, lead: 0, send: 0 });
  assert.deepEqual(Plan.limits('extreme'), { ai: 350, lead: 300, send: 1500 });
  assert.deepEqual(Plan.limits('prova'), { ai: 100, lead: 0, send: 0 });
  for (const e of ['lead_lists', 'lead_contact_jobs', 'lead_growth_projects', 'lead_public_lookup', 'lead_provider_status', 'lead_import_token', 'email_finder'])
    assert.ok(Plan.LEAD_ENTITIES.includes(e), e);
  for (const e of ['companies', 'contacts', 'opportunities', 'tasks', 'leads', 'send_queue', 'workspace_settings']) assert.ok(!Plan.LEAD_ENTITIES.includes(e), e + ' is CRM');
});

test('the limits keep the margins (prices with VAT 22%, estimated costs)', () => {
  const PRICE = { completo: 8, avanzato: 17, extreme: 59 }, FIXED = 2, AI = 0.03, LEAD = 0.035;
  const margin = p => { const net = PRICE[p] / 1.22, l = Plan.limits(p), cost = FIXED + PRICE[p] * 0.015 + 0.25 + l.ai * AI + l.lead * LEAD; return (net - cost) / net; };
  assert.ok(margin('completo') >= 0.5, 'completo ' + margin('completo'));
  assert.ok(margin('avanzato') >= 0.5, 'avanzato ' + margin('avanzato'));
  assert.ok(margin('extreme') >= 0.4, 'extreme ' + margin('extreme'));
});

test('gate: only on the product, only Lead Intelligence, «extreme» before migration 023', async () => {
  const sqlOf = plan => async () => [{ plan }];
  const ws = '44444444-4444-4444-8444-444444444444';
  assert.deepEqual(await Plan.gate('lead_lists', ws, { sql: sqlOf('avanzato'), product: true }), [403, Plan.LOCKED]);
  assert.deepEqual(await Plan.gate('email_finder', ws, { sql: sqlOf('completo'), product: true }), [403, Plan.LOCKED]);
  assert.equal(await Plan.gate('lead_lists', ws, { sql: sqlOf('completo'), product: false }), null, 'RADIX: everything');
  assert.equal(await Plan.gate('companies', ws, { sql: sqlOf('completo'), product: true }), null);
  assert.deepEqual(await Plan.gate('lead_lists', ws, { sql: sqlOf('prova'), product: true }), [403, Plan.LOCKED], 'the trial is the middle plan');
  assert.equal(await Plan.gate('lead_lists', ws, { sql: sqlOf('extreme'), product: true }), null);
  const noColumn = async () => { const e = new Error('column "plan" does not exist'); e.code = '42703'; throw e; };
  assert.equal(await Plan.planOf(noColumn, ws), 'extreme');
  assert.equal(await Plan.meter(sqlOf('completo'), { workspace: ws, user: 1, product: false }), null, 'RADIX: no limits');
});

test('db.js plan: only a workspace id and a known plan', () => {
  assert.match(DB.plan({ workspace: '44444444-4444-4444-8444-444444444444', plan: 'avanzato' }), /UPDATE sales_workspaces SET plan = 'avanzato' WHERE id = '44444444-4444-4444-8444-444444444444';/);
  assert.throws(() => DB.plan({ workspace: 'x', plan: 'extreme' }));
  assert.throws(() => DB.plan({ workspace: '44444444-4444-4444-8444-444444444444', plan: 'base' }), 'the old name is gone');
  assert.match(read('migrations/sales/023_workspace_plan.sql'), /DEFAULT 'prova'/);
  assert.match(read('migrations/sales/023_workspace_plan.sql'), /'prova','completo','avanzato','extreme'/);
  assert.match(read('migrations/sales/024_plan_usage.sql'), /CREATE TABLE IF NOT EXISTS sales_plan_usage/);
});

test('pages: the menu drops Lead Intelligence without it, the Copilota button goes with «completo», the settings show the limits', () => {
  const nav = read('sales/sales-nav.js');
  assert.match(nav, /NO_LEAD = \['prova', 'completo', 'avanzato'\]/);
  assert.match(nav, /function markLead\(root\)/);
  assert.match(nav, /b\.textContent = 'Extreme'/);
  assert.match(nav, /a\.sx-link\[href\$="#campagne"\]/, 'Campagne is marked too');
  assert.match(nav, /PRODUCT_HIDDEN = \[[^\]]*'\/sales-linkedin\.html', '\/sales-growth-projects\.html'\]/, 'LinkedIn and Progetti commerciali are hidden on the product');
  assert.match(read('sales/crm-plan-lock.js'), /p !== 'extreme'/);
  assert.match(read('sales/crm-campagne.js'), /lock\.card\('campaigns'\)/);
  assert.match(read('lead-intelligence.html'), /sales\/crm-plan-lock\.js/);
  assert.match(nav, /setAttribute\('data-plan', plan\)/);
  assert.match(read('sales/crm-copilot.css'), /html\[data-product\]\[data-plan="completo"\] \.cc-fab,html\[data-product\]\[data-ai="off"\] \.cc-fab\{opacity:\.6\}/);
  assert.match(read('sales/sales.js'), /localStorage\.setItem\('rx-ws-plan',plan\)/);
  const st = read('shell/settings.js');
  assert.match(st, /async piano\(out\)\{[\s\S]{0,120}out\.append\(await planCard\(\)\)/, 'the plan has its own entry, «Piano e pagamento»');
  assert.match(st, /Richieste al Copilota: \{0\} su \{1\}/);
  const en = require('../lib/radix-i18n-en.js');
  const dict = en.DICT || en.default || en;
  const text = JSON.stringify(dict);
  for (const k of ['Piano: Avanzato', 'Piano: Extreme', 'Richieste al Copilota: {0} su {1}', Plan.LOCKED, Plan.COPILOT_LOCKED, Plan.CAMPAIGNS_LOCKED, 'Lead Intelligence è nel piano Extreme', 'Le campagne email sono nel piano Extreme', 'Solo con Extreme', 'Vedi i piani', Plan.OVER.ai, Plan.OVER.lead, Plan.OVER.send])
    assert.ok(text.includes(JSON.stringify(k).slice(1, -1)) || read('lib/radix-i18n-en.js').includes(k), 'EN: ' + k);
});

function neonLike(db) {
  return async function sql(strings, ...values) {
    if (Array.isArray(strings) && strings.raw) { let text = ''; strings.forEach((s, i) => { text += s + (i < values.length ? '$' + (i + 1) : ''); }); return (await db.query(text, values)).rows; }
    return (await db.query(strings, values[0] || [])).rows;
  };
}
function call(handler, { host, query }) {
  return new Promise((resolve, reject) => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; },
      json(b) { resolve({ status: this.statusCode, body: b }); return this; }, end(b) { resolve({ status: this.statusCode, body: b }); } };
    Promise.resolve(handler({ method: 'GET', query, headers: { host } }, res)).catch(reject);
  });
}

test('on a real (in-memory) Postgres: plans close Lead Intelligence on the product only, limits count per user and month', { skip: SKIP }, async () => {
  const prev = process.env.RADIX_PRODUCT; delete process.env.RADIX_PRODUCT;
  const db = new PGlite();
  try {
    await db.exec(DB.schema());
    const ws = '55555555-5555-4555-8555-555555555555';
    await db.exec(DB.owner({ email: 'owner@example.com', name: 'Owner Prova', workspace: 'Azienda di prova', password: 'password-di-prova', id: ws }));
    const uid = (await db.query("SELECT id FROM users WHERE email='owner@example.com'")).rows[0].id;
    const { createHandler } = require('../api/_sales.js'), { createStore } = require('../api/_sales_store.js');
    const h = createHandler({ getSessionUser: () => ({ uid }), getStore: () => createStore(neonLike(db)) });
    const lists = host => call(h, { host, query: { entity: 'lead_lists', workspace: ws } });
    const settings = await call(h, { host: 'sales-orbis.test', query: { entity: 'workspace_settings', workspace: ws } });
    assert.equal(settings.body.settings.plan, 'prova', 'a new workspace starts on the trial');
    assert.deepEqual(settings.body.settings.limits, { ai: 100, lead: 0, send: 0 });
    assert.deepEqual(settings.body.settings.usage, { ai: 0, lead: 0, send: 0 });
    assert.equal((await lists('sales-orbis.test')).status, 403, 'the trial has no Lead Intelligence');
    await db.exec(DB.plan({ workspace: ws, plan: 'avanzato' }));
    const locked = await lists('sales-orbis.test');
    assert.equal(locked.status, 403); assert.equal(locked.body.error, Plan.LOCKED);
    assert.equal((await call(h, { host: 'sales-orbis.test', query: { entity: 'companies', workspace: ws } })).status, 200, 'the CRM stays open');
    assert.equal((await lists('radix.example.com')).status, 200, 'RADIX has no plans');
    await db.exec(DB.plan({ workspace: ws, plan: 'extreme' }));
    assert.equal((await lists('sales-orbis.test')).status, 200);

    // Limits: all or nothing, given back, per user, read in the settings.
    const sql = neonLike(db);
    await db.exec(DB.plan({ workspace: ws, plan: 'avanzato' }));
    assert.equal(await Plan.aiWorkspace(sql, uid, ws), ws);
    assert.equal(await Plan.aiWorkspace(sql, uid, '66666666-6666-4666-8666-666666666666'), ws, 'not a member there: their own workspace');
    const m = await Plan.meter(sql, { workspace: ws, user: uid, product: true });
    assert.equal(m.plan, 'avanzato');
    for (let k = 0; k < 140; k++) await m.take('ai', 1);
    await assert.rejects(m.take('ai', 1), e => e.status === 429 && e.message === Plan.OVER.ai);
    await m.give('ai', 1); await m.take('ai', 1);
    await assert.rejects(m.take('lead', 1), e => e.status === 403 && e.message === Plan.LOCKED, 'no paid searches in «avanzato»');
    await assert.rejects(m.take('send', 1), e => e.status === 403 && e.message === Plan.CAMPAIGNS_LOCKED, 'no email campaigns in «avanzato»');
    await db.exec(DB.plan({ workspace: ws, plan: 'extreme' }));
    const x = await Plan.meter(sql, { workspace: ws, user: uid, product: true });
    await x.take('send', 1400);
    await assert.rejects(x.take('send', 101), e => e.status === 429, 'over the limit: nothing taken');
    await x.take('send', 100);
    const after = await call(h, { host: 'sales-orbis.test', query: { entity: 'workspace_settings', workspace: ws } });
    assert.deepEqual(after.body.settings.usage, { ai: 140, lead: 0, send: 1500 });
    await db.exec(DB.plan({ workspace: ws, plan: 'completo' }));
    const c = await Plan.meter(sql, { workspace: ws, user: uid, product: true });
    await assert.rejects(c.take('ai', 1), e => e.status === 403 && e.message === Plan.COPILOT_LOCKED);
    // A new month starts from zero.
    await db.query("UPDATE sales_plan_usage SET month = month - interval '1 month'");
    assert.deepEqual(await Plan.usage(sql, ws, uid), { ai: 0, lead: 0, send: 0 });
  } finally {
    if (prev !== undefined) process.env.RADIX_PRODUCT = prev;
    await db.close();
  }
});

test('trial (migration sales 027): only «prova» with an end date, days left, expired', () => {
  const P = require('../api/_sales_plan.js'), now = Date.parse('2026-12-05T12:00:00Z');
  assert.equal(P.trialState('prova', null, now), null);
  assert.equal(P.trialState('avanzato', '2026-12-20T12:00:00Z', now), null);
  assert.deepEqual(P.trialState('prova', '2026-12-20T12:00:00Z', now), { ends: '2026-12-20T12:00:00.000Z', daysLeft: 15, expired: false });
  assert.equal(P.trialState('prova', '2026-12-05T18:00:00Z', now).daysLeft, 1);
  assert.deepEqual(P.trialState('prova', '2026-12-01T00:00:00Z', now), { ends: '2026-12-01T00:00:00.000Z', daysLeft: 0, expired: true });
  const sql = fs.readFileSync('migrations/sales/027_trial_end.sql', 'utf8');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz;/);
});
test('trialOf: null before migration 027, the state after it', async () => {
  const P = require('../api/_sales_plan.js');
  const old = async () => { const e = new Error('no column'); e.code = '42703'; throw e; };
  assert.equal(await P.trialOf(old, 'w', 'prova'), null);
  const t = await P.trialOf(async () => [{ trial_ends_at: '2026-12-20T12:00:00Z' }], 'w', 'prova', Date.parse('2026-12-19T12:00:00Z'));
  assert.equal(t.daysLeft, 1);
});

test('a trial workspace has a monthly ceiling for all its users together; paid plans do not', async () => {
  assert.deepEqual(Plan.WORKSPACE_LIMITS, { prova: { ai: 300 } });
  const ws = '11111111-1111-4111-8111-111111111111';
  const fake = (plan, total) => { const calls = []; const sql = async (text, params) => { calls.push(text);
    if (/SELECT plan FROM/.test(text)) return [{ plan }];
    if (/INSERT INTO sales_plan_usage/.test(text)) return [{ used: 1 }];
    if (/SUM\(used\)/.test(text)) return [{ used: total }];
    return []; }; sql.calls = calls; return sql; };
  const over = fake('prova', 301), m = await Plan.meter(over, { workspace: ws, user: 7, product: true });
  await assert.rejects(m.take('ai', 1), e => e.status === 429 && e.message === Plan.OVER_TRIAL.ai);
  assert.ok(over.calls.some(t => /GREATEST\(used-/.test(t)), 'what went over the ceiling is given back');
  const under = fake('prova', 300); await (await Plan.meter(under, { workspace: ws, user: 7, product: true })).take('ai', 1);
  const paid = fake('extreme', 99999); await (await Plan.meter(paid, { workspace: ws, user: 7, product: true })).take('ai', 1);
  assert.ok(!paid.calls.some(t => /SUM\(used\)/.test(t) && !/GROUP BY metric/.test(t)), 'paid plans: no ceiling in requests for the workspace');
});

test('after the trial the workspace is read-only; money ceilings stop AI and paid lookups', async () => {
  const ws = '11111111-1111-4111-8111-111111111111', past = new Date(Date.now() - 864e5).toISOString(), future = new Date(Date.now() + 864e5).toISOString();
  const db = ({ plan = 'prova', ends = null, wsSpent = 0, allSpent = 0 }) => { const calls = []; const sql = async (text, params) => { calls.push(text);
    if (/SELECT plan FROM/.test(text)) return [{ plan }];
    if (/SELECT trial_ends_at/.test(text)) return [{ trial_ends_at: ends }];
    if (/INSERT INTO sales_plan_usage/.test(text)) return [{ used: 1 }];
    if (/GROUP BY metric/.test(text)) return [{ metric: 'ai', used: Math.round((params.length ? wsSpent : allSpent) / Plan.COST.ai) }];
    if (/SUM\(used\)/.test(text)) return [{ used: 1 }];
    return []; }; sql.calls = calls; return sql; };
  assert.equal(await Plan.readOnly(db({ ends: past }), ws, { product: true }), true);
  assert.equal(await Plan.readOnly(db({ ends: future }), ws, { product: true }), false);
  assert.equal(await Plan.readOnly(db({ ends: past }), ws, { product: false }), false, 'RADIX: never');
  assert.equal(await Plan.readOnly(db({ plan: 'avanzato', ends: past }), ws, { product: true }), false, 'a paid plan has no trial');
  const m = o => Plan.meter(db(o), { workspace: ws, user: 7, product: true, env: {} });
  await assert.rejects((await m({ ends: past })).take('ai', 1), e => e.status === 402 && e.message === Plan.TRIAL_OVER);
  await assert.rejects((await m({ plan: 'extreme', wsSpent: 30.03 })).take('ai', 1), e => e.status === 429 && e.message === Plan.OVER_BUDGET);
  await assert.rejects((await m({ plan: 'extreme', allSpent: 150.03 })).take('lead', 1), e => e.status === 429 && e.message === Plan.PRODUCT_PAUSED);
  await (await m({ plan: 'extreme', wsSpent: 29, allSpent: 149 })).take('ai', 1);
  await (await m({ plan: 'extreme', wsSpent: 99, allSpent: 999 })).take('send', 1);
  assert.equal(Plan.productBudget({ SALES_PROVIDER_BUDGET_EUR: '80' }), 80);
  assert.equal(Plan.productBudget({}), 150);
  const api = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api', '_sales.js'), 'utf8');
  assert.match(api, /req\.method==='POST'&&!c\.billing&&await plans\.readOnly\(/, 'changes stop, buying a plan stays possible');
});
