'use strict';
// «Collega con Google» (api/_google_oauth.js, api/_oauth_providers.js, api/ms-oauth.js, api/_sales_ms_calendar.js):
// fake Google, fake database, fake data. No real account, key or address.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const g = require('../api/_google_oauth.js');
const providers = require('../api/_oauth_providers.js');
const cal = require('../api/_sales_ms_calendar.js');
const mailq = require('../api/_sales_mailboxes.js');
const cb = require('../api/ms-oauth.js');
const env = { GOOGLE_CLIENT_ID: 'gid.apps.example', GOOGLE_CLIENT_SECRET: 'not-a-real-secret', MAILBOX_ENC_KEY: Buffer.alloc(32, 9).toString('base64'), JWT_SECRET: 'y'.repeat(32) };
const W = '11111111-1111-4111-8111-111111111111', MB = '22222222-2222-4222-8222-222222222222', T = '33333333-3333-4333-8333-333333333333';
const NOW = Date.parse('2026-12-04T10:00:00Z');
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, clone() { return this; } });
const ALL = 'openid email profile https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events';
function google(state) {
  return async (url, o = {}) => {
    const u = String(url); state.calls.push((o.method || 'GET') + ' ' + u.split('?')[0]);
    if (u === 'https://oauth2.googleapis.com/token') { state.token = Object.fromEntries(new URLSearchParams(o.body)); return state.denied ? json(400, { error: 'invalid_grant' }) : json(200, { access_token: 'at', ...(state.token.grant_type === 'authorization_code' && !state.noRefresh ? { refresh_token: 'rt1' } : {}), scope: state.scope || ALL }); }
    if (u.includes('/userinfo')) return json(200, { email: 'Jo@Example.Test', name: 'Jo Test' });
    if (u.includes('/messages/send')) { state.sent = JSON.parse(o.body); return state.sendDenied ? json(403, { error: { message: 'Insufficient Permission' } }) : json(200, { id: 'm1' }); }
    if (u.includes('/calendars/primary/events')) {
      const q = new URL(u).searchParams;
      if ((o.method || 'GET') === 'GET' && q.get('privateExtendedProperty')) { state.lookup = q.get('privateExtendedProperty'); return json(200, { items: state.event ? [{ id: 'ev1' }] : [] }); }
      if ((o.method || 'GET') === 'GET') return state.calDenied ? json(403, { error: { message: 'no' } }) : json(200, { items: [
        { summary: 'Board', start: { dateTime: '2026-12-02T10:00:00+01:00' }, end: { dateTime: '2026-12-02T11:00:00+01:00' } },
        { summary: 'Free', transparency: 'transparent', start: { dateTime: '2026-12-02T12:00:00Z' }, end: { dateTime: '2026-12-02T13:00:00Z' } },
        { summary: 'Gone', status: 'cancelled', start: { dateTime: '2026-12-02T14:00:00Z' }, end: { dateTime: '2026-12-02T15:00:00Z' } },
        { summary: 'Holiday', start: { date: '2026-12-03' }, end: { date: '2026-12-04' } }] });
      if (o.method === 'POST') { state.event = JSON.parse(o.body); return json(200, { id: 'ev1' }); }
      if (o.method === 'PATCH') { state.event = { ...state.event, ...JSON.parse(o.body) }; return json(200, { id: 'ev1' }); }
      if (o.method === 'DELETE') { state.event = null; return { ok: true, status: 204, json: async () => ({}) }; }
    }
    return json(404, {});
  };
}
test('providers: both known, anything else refused; the sign-in asks send and calendar, never to read mail', () => {
  assert.deepEqual(providers.NAMES, ['microsoft', 'google']); assert.equal(providers.of('google'), g); assert.equal(providers.of('smtp'), null); assert.equal(providers.is('__proto__'), false);
  assert.equal(g.configured(env), true); assert.equal(g.configured({ GOOGLE_CLIENT_ID: 'x' }), false);
  const u = new URL(g.authorizeUrl(env, { redirectUri: 'https://x.test/api/google-oauth', state: 's' }));
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(u.searchParams.get('access_type'), 'offline'); assert.match(u.searchParams.get('prompt'), /consent/); assert.equal(u.searchParams.get('redirect_uri'), 'https://x.test/api/google-oauth');
  const scope = u.searchParams.get('scope'); assert.match(scope, /gmail\.send/); assert.match(scope, /calendar\.events/); assert.doesNotMatch(scope, /gmail\.readonly|gmail\.modify|mail\.google\.com/);
  assert.equal(g.redirectOf({}, 'https://salesorbis.test/'), 'https://salesorbis.test/api/google-oauth');
  assert.ok(!u.toString().includes(env.GOOGLE_CLIENT_SECRET));
});
test('vercel.json sends /api/google-oauth to the same return address; migration 026 allows the provider', () => {
  const v = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  assert.deepEqual(v.rewrites.find(r => r.source === '/api/google-oauth'), { source: '/api/google-oauth', destination: '/api/ms-oauth' });
  const m = fs.readFileSync(path.join(__dirname, '..', 'migrations/sales/026_crm_mailbox_google.sql'), 'utf8');
  assert.match(m, /provider IN \('smtp','microsoft','google'\)/); assert.match(m, /provider IN \('microsoft','google'\) AND oauth_ciphertext IS NOT NULL/);
});
test('email: plain text as RFC 5322, accents encoded, no header injection, unsubscribe headers', async () => {
  const raw = g.mime({ fromName: 'Sales "Orbis"', fromEmail: 'jo@example.test', to: 'a@example.test\r\nBcc: evil@example.test', subject: 'Perché è così — caffè?', text: 'Ciao è\nseconda riga', unsubscribe: 'https://x.test/u?t=1' });
  const [head, body] = raw.split('\r\n\r\n');
  assert.match(head, /^From: "Sales Orbis" <jo@example\.test>\r\nTo: a@example\.test Bcc: evil@example\.test\r\nSubject: =\?UTF-8\?B\?/);
  assert.ok(!/\r\nBcc:/.test(head)); assert.match(head, /List-Unsubscribe: <https:\/\/x\.test\/u\?t=1>\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click/);
  assert.equal(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'), 'Ciao è\nseconda riga');
  const subj = head.split('\r\n').filter(l => /^Subject:|^ =\?/.test(l)).join('').replace(/^Subject: /, '').split(/ (?==\?)/).map(w => Buffer.from(w.replace(/^=\?UTF-8\?B\?|\?=$/g, ''), 'base64').toString('utf8')).join('');
  assert.equal(subj, 'Perché è così — caffè?');
  const s = { calls: [] }; assert.deepEqual(await g.sendMail('at', { to: 'a@example.test', subject: 'Hi', text: 'x' }, google(s)), { ok: true });
  assert.match(Buffer.from(s.sent.raw, 'base64url').toString('utf8'), /^To: a@example\.test\r\nSubject: Hi\r\n/);
  s.sendDenied = true; await assert.rejects(g.sendMail('at', { to: 'a@example.test', subject: 'Hi', text: 'x' }, google(s)), e => e.code === 'EAUTH' && e instanceof g.GoogleError);
});
test('tokens: a sign-in without the send permission is refused; errors never show the secret', async () => {
  const s = { calls: [], scope: 'openid email https://www.googleapis.com/auth/calendar.events' };
  await assert.rejects(g.exchangeCode(env, { code: 'c', redirectUri: 'https://x.test/api/google-oauth' }, google(s)), e => e.code === 'ESCOPE');
  assert.equal(s.token.client_secret, env.GOOGLE_CLIENT_SECRET);
  const leak = async () => json(400, { error: 'invalid_client', error_description: 'bad ' + env.GOOGLE_CLIENT_SECRET });
  await assert.rejects(g.refresh(env, 'rt', leak), e => e.code === 'EAUTH' && !e.message.includes(env.GOOGLE_CLIENT_SECRET));
  await assert.rejects(g.refresh(env, 'rt', async () => { throw new Error('down'); }), e => e.code === 'EGNET');
});
function db(state) {
  const sealed = g.sealToken('rt1', W, MB, env);
  return async (q, a) => {
    if (/FROM sales_mailboxes/.test(q)) { assert.match(q, /provider IN \('microsoft','google'\)/); return state.mailbox && a[1] === 7 ? [{ workspace_id: W, id: MB, from_email: 'jo@example.test', provider: 'google', ...sealed }] : []; }
    if (/UPDATE sales_mailboxes/.test(q)) { state.rotated = true; return []; }
    if (/FROM sales_tasks/.test(q)) return state.task ? [state.task] : [];
    if (/FROM sales_interactions/.test(q)) return state.interaction ? [state.interaction] : [];
    throw new Error('unexpected query ' + q);
  };
}
test('calendar: Google events of the person’s own mailbox; free, cancelled left out; all-day kept', async () => {
  const s = { calls: [], mailbox: true }, f = google(s);
  const r = await cal.busy(db(s), { workspace: W, user: 7, from: Date.parse('2026-12-01T00:00:00Z'), to: Date.parse('2026-12-08T00:00:00Z'), env, fetchImpl: f });
  assert.deepEqual(r.rows, [{ start: Date.parse('2026-12-02T09:00:00Z'), end: Date.parse('2026-12-02T10:00:00Z'), allDay: false, summary: 'Board' }, { start: Date.parse('2026-12-03T00:00:00Z'), end: Date.parse('2026-12-04T00:00:00Z'), allDay: true, summary: 'Holiday' }]);
  assert.deepEqual(r.source, { id: 'google', status: 'ok', address: 'jo@example.test' }); assert.notEqual(s.rotated, true, 'Google keeps the same refresh token');
  assert.equal(await cal.busy(db(s), { workspace: W, user: 8, from: 0, to: 1, env, fetchImpl: f }), null);
  s.calDenied = true; assert.equal((await cal.busy(db(s), { workspace: W, user: 7, from: 0, to: 1, env, fetchImpl: f })).source.status, 'reconnect');
  s.calDenied = false; s.denied = true; assert.deepEqual((await cal.busy(db(s), { workspace: W, user: 7, from: 0, to: 1, env, fetchImpl: f })).source, { id: 'google', status: 'reconnect', address: 'jo@example.test' });
  assert.equal(await cal.busy(db(s), { workspace: W, user: 7, from: 0, to: 1, env: { ...env, GOOGLE_CLIENT_SECRET: '' }, fetchImpl: f }), null);
});
test('calendar: a task becomes a Google event, moves with it and goes away when done', async () => {
  const s = { calls: [], mailbox: true, task: { title: 'Call Jo', due_at: '2026-12-03T09:00:00Z', assignee_id: 7, status: 'todo', contact: 'Jo Test', company: 'Acme Test' } }, f = google(s), sql = db(s);
  const run = () => cal.sync(sql, { workspace: W, entity: 'tasks', id: T, actor: 9, env, fetchImpl: f });
  assert.equal(await run(), 'created');
  assert.equal(s.event.summary, 'Call Jo'); assert.equal(s.event.start.dateTime, '2026-12-03T09:00:00.000Z'); assert.equal(s.event.end.dateTime, '2026-12-03T09:30:00.000Z');
  assert.deepEqual(s.event.extendedProperties, { private: { salesRecord: 'tasks:' + T } }); assert.equal(s.event.description, 'Jo Test · Acme Test'); assert.equal(s.lookup, 'salesRecord=tasks:' + T);
  s.task.due_at = '2026-12-04T15:00:00Z'; assert.equal(await run(), 'updated'); assert.equal(s.event.start.dateTime, '2026-12-04T15:00:00.000Z');
  s.task.status = 'done'; assert.equal(await run(), 'removed'); assert.equal(s.event, null); assert.equal(await run(), 'none');
});
const res = () => { const r = { headers: {}, setHeader(k, v) { r.headers[k] = v; }, end() { r.ended = true; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
const fakeSql = (rows = {}) => { const log = []; const f = async (q, p) => { log.push({ q, p }); if (/count\(\*\)::int AS n/.test(q)) return [{ n: rows.count || 0 }]; if (/FROM sales_mailboxes WHERE workspace_id=\$1 AND lower/.test(q)) return rows.old ? [{ id: rows.old }] : []; if (/INSERT INTO sales_mailboxes/.test(q)) return [{ id: p[1] }]; return []; }; f.log = log; return f; };
test('oauth_start with provider google returns the Google address; the return visit stores a google mailbox', async () => {
  assert.throws(() => mailq.command({ workspace: W, entity: 'mailboxes', action: 'oauth_start', data: { label: 'x', provider: 'yahoo' } }));
  const c = mailq.command({ workspace: W, entity: 'mailboxes', action: 'oauth_start', data: { label: 'Jo', provider: 'google' } });
  const req = { method: 'POST', headers: { host: 'salesorbis.test' } };
  await assert.rejects(mailq.handle(c, { sql: fakeSql(), user: 7, role: 'admin', req, env: { ...env, GOOGLE_CLIENT_ID: '' }, now: NOW }), e => e.status === 503 && /GOOGLE_CLIENT_ID/.test(e.message));
  const out = await mailq.handle(c, { sql: fakeSql(), user: 7, role: 'admin', req, env, now: NOW });
  const url = new URL(out.oauth_url || (out.rows && out.rows[0].oauth_url));
  assert.equal(url.hostname, 'accounts.google.com'); assert.equal(url.searchParams.get('redirect_uri'), 'https://salesorbis.test/api/google-oauth');
  const state = url.searchParams.get('state'), st = g.verifyState(env.JWT_SECRET, state, NOW + 1000); assert.equal(st.p, 'google'); assert.equal(st.u, 7);
  const call = async (o = {}) => { const sql = o.sql || fakeSql(), s = { calls: [], ...o.state }, r = res();
    await cb.createHandler({ getSessionUser: () => ({ uid: 7 }), getStore: () => ({ sql, membership: async () => ({ role: 'owner' }) }), env: o.env || env, fetchImpl: google(s), now: () => NOW + 1000 })({ method: 'GET', query: o.query || { code: 'abc', state } }, r); return { r, sql, s }; };
  const ok = await call(); assert.match(ok.r.headers.Location, /ms=ok/);
  const ins = ok.sql.log.find(x => /INSERT INTO sales_mailboxes/.test(x.q)); assert.ok(ins); assert.equal(ins.p[4], 'jo@example.test'); assert.equal(ins.p[11], 'google'); assert.equal(ins.p[12], 'gmail.googleapis.com');
  assert.ok(!JSON.stringify(ins.p).includes('rt1'), 'the refresh token is stored encrypted');
  assert.equal(ok.s.token.redirect_uri, 'https://salesorbis.test/api/google-oauth');
  assert.match(JSON.stringify(ok.sql.log.find(x => /INSERT INTO sales_audit/.test(x.q)).p), /google/);
  const re = await call({ sql: fakeSql({ old: MB }) }); const up = re.sql.log.find(x => /UPDATE sales_mailboxes SET provider=\$8/.test(x.q)); assert.equal(up.p[7], 'google');
  assert.match((await call({ state: { noRefresh: true } })).r.headers.Location, /ms=error.*Google/);
  assert.match((await call({ env: { ...env, GOOGLE_CLIENT_SECRET: '' } })).r.headers.Location, /ms=error/);
  assert.match((await call({ query: { error: 'access_denied', state } })).r.headers.Location, /ms=error&msg=Accesso%20Google/);
});
