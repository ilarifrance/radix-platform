-- Sales Orbis: when and where a person wants to be reminded of a task (api/_sales_reminders.js).
-- One row per task only when the choice differs from the default («1 ora prima, nel CRM»): minutes before due_at
-- (NULL = never), by_email = also an email from the product's own box. emailed_at: the email left (never sent twice).
-- Without this table the CRM still shows the default reminder; the choice and the email need it.
-- Apply after 001-027, first on Neon radix-preview; production only with the owner's OK. Idempotent.
BEGIN;
CREATE TABLE IF NOT EXISTS sales_task_reminders (
 workspace_id uuid NOT NULL, task_id uuid NOT NULL,
 minutes integer CHECK(minutes BETWEEN 0 AND 10080), by_email boolean NOT NULL DEFAULT false,
 emailed_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,task_id),
 FOREIGN KEY(workspace_id,task_id) REFERENCES sales_tasks(workspace_id,id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS sales_task_reminders_email ON sales_task_reminders(workspace_id) WHERE by_email AND emailed_at IS NULL;
COMMIT;
