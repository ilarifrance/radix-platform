-- Sales Orbis: when the trial of a workspace ends (api/_sales_plan.js trialState). NULL = no end date (workspaces that
-- existed before, and every workspace on a paid plan). Set by whoever creates the workspace: «now() + 15 days».
-- Apply after 001-026, first on Neon radix-preview; production only with the owner's OK. Idempotent.
BEGIN;
ALTER TABLE sales_workspaces ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz;
-- The answers of the first access (role, team size, where to start; api/_sales_workspace_settings.js). NULL = never asked.
ALTER TABLE sales_workspaces ADD COLUMN IF NOT EXISTS onboarding jsonb;
-- The Stripe customer and subscription of a workspace that pays (api/_sales_billing.js). NULL = none.
ALTER TABLE sales_workspaces ADD COLUMN IF NOT EXISTS stripe_customer text;
ALTER TABLE sales_workspaces ADD COLUMN IF NOT EXISTS stripe_subscription text;
COMMIT;
