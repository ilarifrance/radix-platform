'use strict';
// Guard for the team login (/api/auth/login): stops password guessing and keeps a log of every attempt.
// Two layers:
//  - per instance, in memory: at most LOCAL_MAX attempts per IP in WINDOW_MS (cheap, no database);
//  - shared, on the database (table auth_login_events, migrations/core/003_login_guard.sql): at most
//    MAX_FAILS_EMAIL failed attempts per email and MAX_FAILS_IP per IP in the last 15 minutes.
// If the table does not exist yet (migration not applied) the database layer is skipped: login keeps working.
// The log also feeds the security monitor (failed logins per hour).

const WINDOW_MS = 15 * 60 * 1000;
const LOCAL_MAX = 20;
const MAX_FAILS_EMAIL = 5;
const MAX_FAILS_IP = 30;
const RETRY_AFTER_S = 15 * 60;
const KEEP_DAYS = 90;

function ipOf(req) {
  const h = (req && req.headers) || {};
  return String(h['x-forwarded-for'] || h['x-real-ip'] || (req && req.socket && req.socket.remoteAddress) || '')
    .split(',')[0].trim().slice(0, 64) || '?';
}

function localLimiter({ max = LOCAL_MAX, windowMs = WINDOW_MS, size = 5000 } = {}) {
  const hits = new Map();
  return function hit(key, now = Date.now()) {
    const list = (hits.get(key) || []).filter(t => now - t < windowMs);
    list.push(now);
    hits.delete(key);
    hits.set(key, list);
    if (hits.size > size) hits.delete(hits.keys().next().value);
    return list.length > max;
  };
}
const localHit = localLimiter();

const missingTable = err => !!err && err.code === '42P01';

// → { blocked: boolean, reason?: 'ip_local'|'email'|'ip' }
async function check(client, { email, ip }, { hit = localHit, now = Date.now() } = {}) {
  if (hit(ip, now)) return { blocked: true, reason: 'ip_local' };
  try {
    const rows = await client`SELECT
        count(*) FILTER (WHERE email = ${email})::int AS by_email,
        count(*) FILTER (WHERE ip = ${ip})::int AS by_ip
      FROM auth_login_events
      WHERE ok = false AND created_at > now() - interval '15 minutes'`;
    const r = rows[0] || {};
    if ((r.by_email || 0) >= MAX_FAILS_EMAIL) return { blocked: true, reason: 'email' };
    if ((r.by_ip || 0) >= MAX_FAILS_IP) return { blocked: true, reason: 'ip' };
  } catch (err) {
    if (!missingTable(err)) console.error('[login-guard] check', err && err.message);
  }
  return { blocked: false };
}

async function record(client, { email, ip, ok, userAgent }, { random = Math.random } = {}) {
  try {
    await client`INSERT INTO auth_login_events (email, ip, ok, user_agent)
      VALUES (${String(email || '').slice(0, 254)}, ${ip}, ${!!ok}, ${String(userAgent || '').slice(0, 300)})`;
    if (random() < 0.01) await client`DELETE FROM auth_login_events WHERE created_at < now() - make_interval(days => ${KEEP_DAYS})`;
  } catch (err) {
    if (!missingTable(err)) console.error('[login-guard] record', err && err.message);
  }
}

function tooMany(res) {
  res.setHeader('Retry-After', String(RETRY_AFTER_S));
  return res.status(429).json({ error: 'Troppi tentativi di accesso. Riprova tra 15 minuti.' });
}

module.exports = { check, record, tooMany, ipOf, localLimiter, WINDOW_MS, LOCAL_MAX, MAX_FAILS_EMAIL, MAX_FAILS_IP };
