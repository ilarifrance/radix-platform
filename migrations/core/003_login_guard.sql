-- 003_login_guard: log of every team login attempt (/api/auth/login).
-- Used by api/_login_guard.js to stop password guessing (5 failures per email, 30 per IP, in 15 minutes)
-- and by the security monitor (failed logins per hour). Rows older than 90 days are deleted by the app.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS auth_login_events (
  id          bigserial PRIMARY KEY,
  email       text NOT NULL,
  ip          text NOT NULL,
  ok          boolean NOT NULL,
  user_agent  text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_login_events_fail_email ON auth_login_events (email, created_at) WHERE ok = false;
CREATE INDEX IF NOT EXISTS auth_login_events_fail_ip ON auth_login_events (ip, created_at) WHERE ok = false;
CREATE INDEX IF NOT EXISTS auth_login_events_created ON auth_login_events (created_at);
