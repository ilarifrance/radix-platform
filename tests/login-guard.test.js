'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const guard = require('../api/_login_guard');

const db = (row, calls = []) => async (parts, ...values) => { calls.push({ q: parts.join('?'), values }); return row ? [row] : []; };
const noLocal = () => false;

test('in-memory limiter: blocks after LOCAL_MAX attempts in the window, forgets after it', () => {
  const hit = guard.localLimiter({ max: 3, windowMs: 1000 });
  assert.deepEqual([hit('ip', 0), hit('ip', 1), hit('ip', 2), hit('ip', 3)], [false, false, false, true]);
  assert.equal(hit('ip', 5000), false);
  assert.equal(hit('other', 3), false);
});

test('check: blocks on failures per email and per IP', async () => {
  assert.deepEqual(await guard.check(db({ by_email: 5, by_ip: 5 }), { email: 'a@b.it', ip: '1.2.3.4' }, { hit: noLocal }), { blocked: true, reason: 'email' });
  assert.deepEqual(await guard.check(db({ by_email: 0, by_ip: 30 }), { email: 'a@b.it', ip: '1.2.3.4' }, { hit: noLocal }), { blocked: true, reason: 'ip' });
  assert.deepEqual(await guard.check(db({ by_email: 4, by_ip: 29 }), { email: 'a@b.it', ip: '1.2.3.4' }, { hit: noLocal }), { blocked: false });
});

test('check and record: a missing table never blocks the login', async () => {
  const missing = async () => { const e = new Error('relation does not exist'); e.code = '42P01'; throw e; };
  assert.deepEqual(await guard.check(missing, { email: 'a@b.it', ip: 'x' }, { hit: noLocal }), { blocked: false });
  await guard.record(missing, { email: 'a@b.it', ip: 'x', ok: false });
});

test('record: writes the attempt, trims long values, cleans old rows now and then', async () => {
  const calls = [];
  await guard.record(db(null, calls), { email: 'x'.repeat(400), ip: '1.2.3.4', ok: false, userAgent: 'u'.repeat(500) }, { random: () => 0 });
  assert.match(calls[0].q, /INSERT INTO auth_login_events/);
  assert.equal(calls[0].values[0].length, 254);
  assert.equal(calls[0].values[2], false);
  assert.equal(calls[0].values[3].length, 300);
  assert.match(calls[1].q, /DELETE FROM auth_login_events/);
});

test('ipOf: first address of x-forwarded-for', () => {
  assert.equal(guard.ipOf({ headers: { 'x-forwarded-for': '5.6.7.8, 10.0.0.1' } }), '5.6.7.8');
  assert.equal(guard.ipOf({ headers: {} }), '?');
});

test('tooMany: 429 with Retry-After', () => {
  const r = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(v) { this.data = v; return this; } };
  guard.tooMany(r);
  assert.equal(r.code, 429);
  assert.equal(r.headers['Retry-After'], '900');
});
