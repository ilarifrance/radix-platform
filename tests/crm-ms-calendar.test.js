'use strict';
// Outlook calendar in both directions (api/_sales_ms_calendar.js, api/_ms_oauth.js): fake Graph, fake database, fake data.
const test = require('node:test');
const assert = require('node:assert/strict');
const ms = require('../api/_ms_oauth.js');
const cal = require('../api/_sales_ms_calendar.js');
const env = { MS_CLIENT_ID: 'client', MS_CLIENT_SECRET: 'not-a-real-secret', MAILBOX_ENC_KEY: Buffer.alloc(32, 7).toString('base64'), JWT_SECRET: 'x'.repeat(32) };
const W = '11111111-1111-4111-8111-111111111111', MB = '22222222-2222-4222-8222-222222222222', T = '33333333-3333-4333-8333-333333333333';
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, clone() { return this; } });
function graph(state) {
  return async (url, o = {}) => {
    const u = String(url); state.calls.push((o.method || 'GET') + ' ' + u.split('?')[0].replace('https://graph.microsoft.com/v1.0', ''));
    if (u.includes('/oauth2/v2.0/token')) { state.scope = new URLSearchParams(o.body).get('scope'); return state.denied ? json(400, { error: 'invalid_grant' }) : json(200, { access_token: 'at', refresh_token: 'rt2' }); }
    if (u.includes('/me/calendarView')) return json(200, { value: [{ subject: 'Board', start: { dateTime: '2026-12-02T10:00:00.0000000' }, end: { dateTime: '2026-12-02T11:00:00.0000000' } }, { subject: 'Free', showAs: 'free', start: { dateTime: '2026-12-02T12:00:00' }, end: { dateTime: '2026-12-02T13:00:00' } }] });
    if (u.includes('/me/events?')) return json(200, { value: state.event ? [{ id: 'ev1' }] : [] });
    if (o.method === 'POST' && u.endsWith('/me/events')) { state.event = JSON.parse(o.body); return json(201, { id: 'ev1' }); }
    if (o.method === 'PATCH') { state.event = { ...state.event, ...JSON.parse(o.body) }; return json(200, { id: 'ev1' }); }
    if (o.method === 'DELETE') { state.event = null; return { ok: true, status: 204, json: async () => ({}) }; }
    return json(404, {});
  };
}
function db(state) {
  const sealed = ms.sealToken('rt1', W, MB, env);
  return async (q, a) => {
    if (/FROM sales_mailboxes/.test(q)) return state.mailbox && a[1] === 7 ? [{ workspace_id: W, id: MB, from_email: 'jo@example.test', ...sealed }] : [];
    if (/UPDATE sales_mailboxes/.test(q)) { state.rotated = true; return []; }
    if (/FROM sales_tasks/.test(q)) return state.task ? [state.task] : [];
    if (/FROM sales_interactions/.test(q)) return state.interaction ? [state.interaction] : [];
    throw new Error('unexpected query ' + q);
  };
}
test('sign-in asks for the calendar too; mail keeps its own scopes', () => {
  assert.match(ms.CAL_SCOPE, /Calendars\.ReadWrite/); assert.doesNotMatch(ms.READ_SCOPE, /Calendars/);
  assert.match(decodeURIComponent(ms.authorizeUrl(env, { redirectUri: 'https://x.test/api/ms-oauth', state: 's' })), /Calendars\.ReadWrite/);
});
test('busy: Outlook events of the person’s own mailbox, free ones left out; nobody else’s', async () => {
  const s = { calls: [], mailbox: true }, f = graph(s);
  const r = await cal.busy(db(s), { workspace: W, user: 7, from: Date.parse('2026-12-01T00:00:00Z'), to: Date.parse('2026-12-08T00:00:00Z'), env, fetchImpl: f });
  assert.deepEqual(r.rows, [{ start: Date.parse('2026-12-02T10:00:00Z'), end: Date.parse('2026-12-02T11:00:00Z'), allDay: false, summary: 'Board' }]);
  assert.equal(r.source.status, 'ok'); assert.match(s.scope, /Calendars\.ReadWrite/); assert.equal(s.rotated, true);
  assert.equal(await cal.busy(db(s), { workspace: W, user: 8, from: 0, to: 1, env, fetchImpl: f }), null);
  s.denied = true;
  assert.equal((await cal.busy(db(s), { workspace: W, user: 7, from: 0, to: 1, env, fetchImpl: f })).source.status, 'reconnect');
});
test('sync: a task with a due date becomes an event, moves with it, and goes away when done or deleted', async () => {
  const s = { calls: [], mailbox: true, task: { title: 'Call Jo', due_at: '2026-12-03T09:00:00Z', assignee_id: 7, status: 'todo', contact: 'Jo Test', company: 'Acme Test' } }, f = graph(s), sql = db(s);
  const run = () => cal.sync(sql, { workspace: W, entity: 'tasks', id: T, actor: 9, env, fetchImpl: f });
  assert.equal(await run(), 'created');
  assert.equal(s.event.subject, 'Call Jo'); assert.equal(s.event.start.dateTime, '2026-12-03T09:00:00'); assert.equal(s.event.end.dateTime, '2026-12-03T09:30:00');
  assert.deepEqual(s.event.singleValueExtendedProperties, [{ id: ms.CAL_PROP, value: 'tasks:' + T }]); assert.equal(s.event.body.content, 'Jo Test · Acme Test');
  s.task.due_at = '2026-12-04T15:00:00Z'; assert.equal(await run(), 'updated'); assert.equal(s.event.start.dateTime, '2026-12-04T15:00:00');
  s.task.status = 'done'; assert.equal(await run(), 'removed'); assert.equal(s.event, null);
  assert.equal(await run(), 'none');
  s.task = null; s.mailbox = false; assert.equal(await run(), null);
});
test('sync: notes and past meetings touch nothing; a planned meeting is written; failures never throw', async () => {
  const s = { calls: [], mailbox: true, interaction: { title: 'Note', kind: 'note', occurred_at: new Date(Date.now() + 864e5).toISOString(), body: '' } }, f = graph(s), sql = db(s);
  const run = () => cal.sync(sql, { workspace: W, entity: 'interactions', id: T, actor: 7, env, fetchImpl: f });
  assert.equal(await run(), null); assert.equal(s.calls.length, 0);
  s.interaction = { title: 'Old', kind: 'meeting', occurred_at: '2020-01-01T10:00:00Z', body: '' }; assert.equal(await run(), null); assert.equal(s.calls.length, 0);
  s.interaction = { title: 'Demo', kind: 'meeting', occurred_at: new Date(Date.now() + 864e5).toISOString(), body: 'Agenda' }; assert.equal(await run(), 'created'); assert.equal(s.event.body.content, 'Agenda');
  s.denied = true; assert.equal(await run(), 'reconnect');
  assert.equal(await cal.sync(async () => { throw new Error('db down'); }, { workspace: W, entity: 'tasks', id: T, actor: 7, env, fetchImpl: f }), 'error');
  assert.equal(await cal.sync(sql, { workspace: W, entity: 'tasks', id: T, actor: 7, env: {}, fetchImpl: f }), null);
});
