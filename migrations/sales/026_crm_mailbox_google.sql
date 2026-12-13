-- CRM: caselle Google collegate con un clic (OAuth). A mailbox can now be a Google account (Gmail or Google Workspace):
-- email goes out through the Gmail API and the person's Google Calendar is read and written (api/_google_oauth.js).
-- Only the list of allowed providers changes: the refresh token uses the same encrypted oauth_* columns of migration 019.
-- Apply after 001-025, first on a test database; production only with the owner's OK. Idempotent.
BEGIN;
ALTER TABLE sales_mailboxes DROP CONSTRAINT IF EXISTS sales_mailboxes_provider_check;
ALTER TABLE sales_mailboxes ADD CONSTRAINT sales_mailboxes_provider_check CHECK(provider IN ('smtp','microsoft','google'));
ALTER TABLE sales_mailboxes DROP CONSTRAINT IF EXISTS sales_mailboxes_credentials;
ALTER TABLE sales_mailboxes ADD CONSTRAINT sales_mailboxes_credentials CHECK (
   (provider='smtp' AND password_ciphertext IS NOT NULL AND password_iv IS NOT NULL AND password_tag IS NOT NULL)
   OR (provider IN ('microsoft','google') AND oauth_ciphertext IS NOT NULL AND oauth_iv IS NOT NULL AND oauth_tag IS NOT NULL));
COMMIT;
