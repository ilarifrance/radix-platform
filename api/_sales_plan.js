'use strict';
/* Sales Orbis plans (migration sales 023) and their monthly limits per user (migration sales 024). Prices include VAT.
   - «completo» (8 €): the whole CRM, without the Copilota, Lead Intelligence and the email campaigns.
   - «avanzato» (17 €): the CRM and the Copilota.
   - «extreme» (59 €): the CRM, the Copilota, Lead Intelligence and the email campaigns.
   - «prova»: the trial, what «avanzato» includes (Francesco, 12/12: the free trial is on the middle plan; Lead
     Intelligence and Campagne are shown as «solo Extreme»), with smaller limits.
   Limits are per user, per workspace and per calendar month (Europe/Rome), counted in sales_plan_usage:
   «ai» = requests to the AI (/api/chat), «lead» = contacts sent to a paid email provider, «send» = emails queued.
   Only the product applies them (api/_product.js); on RADIX every workspace has everything, without limits.
   Before migration 023 there is no plan column and every workspace counts as «extreme».
   The plan is set by whoever sells it (tools/sales-orbis/db.js plan …, later the payments), never by the customer. */
const PLANS = Object.freeze(['prova', 'completo', 'avanzato', 'extreme']);
const DEFAULT = 'prova';
const NO_COLUMN = 'extreme';
const NAMES = Object.freeze({ prova: 'Prova', completo: 'Completo', avanzato: 'Avanzato', extreme: 'Extreme' });
// What each plan includes beyond the CRM itself.
const FEATURES = Object.freeze({ copilot: Object.freeze(['prova', 'avanzato', 'extreme']), lead: Object.freeze(['extreme']), campaigns: Object.freeze(['extreme']) });
// Monthly limits per user (docs/sales-orbis.md, «Piani»: the margins behind these numbers).
const LIMITS = Object.freeze({
  prova: Object.freeze({ ai: 100, lead: 0, send: 0 }),
  completo: Object.freeze({ ai: 0, lead: 0, send: 0 }),
  avanzato: Object.freeze({ ai: 140, lead: 0, send: 0 }),
  extreme: Object.freeze({ ai: 350, lead: 300, send: 1500 })
});
// Monthly ceilings for a whole workspace, whatever the number of users: only the trial has them, because anyone can open
// one and invite colleagues without paying (about 9 € of AI at most, per trial workspace).
const WORKSPACE_LIMITS = Object.freeze({ prova: Object.freeze({ ai: 300 }) });
const METRICS = Object.freeze(['ai', 'lead', 'send']);
// The /api/sales resources of Lead Intelligence (lead-intelligence.html and its scripts).
const LEAD_ENTITIES = Object.freeze(['lead_lists', 'lead_contact_jobs', 'lead_growth_projects', 'lead_public_lookup', 'lead_provider_status',
  'lead_import_token', 'email_finder']);
const LOCKED = 'Lead Intelligence è inclusa nel piano Extreme: chiedi all’owner del workspace di passare a Extreme.';
const CAMPAIGNS_LOCKED = 'Le campagne email sono incluse nel piano Extreme: chiedi all’owner del workspace di passare a Extreme.';
const COPILOT_LOCKED = 'Il Copilota è incluso nei piani Avanzato ed Extreme: chiedi all’owner del workspace di cambiare piano.';
const OVER = Object.freeze({
  ai: 'Hai usato tutte le richieste al Copilota di questo mese previste dal piano. Si azzerano il primo del mese, oppure l’owner può passare a un piano più ampio.',
  lead: 'Hai usato tutte le ricerche email a pagamento di questo mese previste dal piano. Si azzerano il primo del mese, oppure l’owner può passare a un piano più ampio.',
  send: 'Questi invii superano le email di questo mese previste dal piano. Riduci i destinatari: il conto si azzera il primo del mese.'
});
const OVER_TRIAL = Object.freeze({
  ai: 'Il workspace ha usato tutte le richieste al Copilota previste dalla prova per questo mese. Con un piano a pagamento il limite è per utente.',
  lead: 'Il workspace ha usato tutte le ricerche email a pagamento previste dalla prova per questo mese. Con un piano a pagamento il limite è per utente.',
  send: 'Il workspace ha usato tutte le email previste dalla prova per questo mese. Con un piano a pagamento il limite è per utente.'
});
// A trial that has ended leaves the workspace readable and stops every change, until a plan is bought.
const TRIAL_OVER = 'La prova è finita: il CRM è in sola lettura. Per continuare a lavorare scegli un piano in Impostazioni › Piano e pagamento.';
/* Money ceilings, in euro per calendar month, on what we pay to providers (AI and paid email searches). They are estimates
   from the counted requests (COST, same numbers as docs/sales-orbis.md): the hard ceiling is the spend limit set in the
   provider's own console. One workspace: 30 €. The whole product: SALES_PROVIDER_BUDGET_EUR, 150 € when not set. */
const COST = Object.freeze({ ai: 0.03, lead: 0.035 });
const WORKSPACE_BUDGET_EUR = 30, PRODUCT_BUDGET_EUR = 150;
const OVER_BUDGET = 'Il workspace ha raggiunto il tetto di spesa di questo mese per Copilota e ricerche a pagamento. Si azzera il primo del mese: per alzarlo scrivi a support@salesorbis.com.';
const PRODUCT_PAUSED = 'Copilota e ricerche a pagamento sono in pausa fino al primo del mese: è stato raggiunto il tetto di spesa del servizio. Il resto del CRM funziona.';
function productBudget(env) { const n = Number((env || {}).SALES_PROVIDER_BUDGET_EUR); return Number.isFinite(n) && n > 0 ? n : PRODUCT_BUDGET_EUR; }
const NOT_READY = 'Il conteggio dei limiti del piano non è ancora attivo in questo archivio: serve la migrazione sales 024 (da approvare).';

class LimitError extends Error { constructor(status, message) { super(message); this.status = status; } }
const known = plan => (PLANS.includes(plan) ? plan : DEFAULT);
function has(plan, feature) { return (FEATURES[feature] || []).includes(known(plan)); }
function limits(plan) { return LIMITS[known(plan)]; }
// The plan of a workspace; «extreme» on a database without the column (42703).
async function planOf(sql, workspace) {
  try {
    const r = await sql('SELECT plan FROM sales_workspaces WHERE id=$1', [workspace]);
    return r[0] && PLANS.includes(r[0].plan) ? r[0].plan : DEFAULT;
  } catch (e) { if (e && e.code === '42703') return NO_COLUMN; throw e; }
}
// The trial (migration sales 027): only the plan «prova» with an end date has one. → null, or {ends, daysLeft, expired};
// daysLeft counts the days still usable (0 on the last day and after the end).
const TRIAL_WARN_DAYS = 5;
function trialState(plan, endsAt, now) {
  if (plan !== 'prova' || !endsAt) return null;
  const end = new Date(endsAt).getTime(), t = now === undefined ? Date.now() : Number(now);
  if (!Number.isFinite(end)) return null;
  const left = end - t;
  return { ends: new Date(end).toISOString(), daysLeft: left > 0 ? Math.ceil(left / 864e5) : 0, expired: left <= 0 };
}
async function trialOf(sql, workspace, plan, now) {
  try {
    const r = await sql('SELECT trial_ends_at FROM sales_workspaces WHERE id=$1', [workspace]);
    return trialState(plan, r[0] && r[0].trial_ends_at, now);
  } catch (e) { if (e && e.code === '42703') return null; throw e; }
}
// null when the request may go on, else the [status, message] to answer.
async function gate(entity, workspace, { sql, product }) {
  if (!product || !LEAD_ENTITIES.includes(entity) || !workspace) return null;
  return has(await planOf(sql, workspace), 'lead') ? null : [403, LOCKED];
}

const MONTH = "date_trunc('month', now() AT TIME ZONE 'Europe/Rome')::date";
const missing = e => e && e.code === '42P01';
// Takes n from this month's allowance, all or nothing; false when it would go over the limit.
async function take(sql, { workspace, user, metric, n, limit }) {
  if (!METRICS.includes(metric) || !Number.isSafeInteger(n) || n < 0) throw new LimitError(400, 'Conteggio non valido.');
  if (n === 0) return true;
  if (n > limit) return false;
  try {
    const r = await sql(`INSERT INTO sales_plan_usage(workspace_id,user_id,month,metric,used) VALUES($1,$2,${MONTH},$3,$4::int)
      ON CONFLICT (workspace_id,user_id,month,metric) DO UPDATE SET used=sales_plan_usage.used+EXCLUDED.used
      WHERE sales_plan_usage.used+EXCLUDED.used<=$5::int RETURNING used`, [workspace, user, metric, n, limit]);
    return r.length > 0;
  } catch (e) { if (missing(e)) throw new LimitError(503, NOT_READY); throw e; }
}
// This month's use of the whole workspace for one metric (every user together).
async function workspaceUsed(sql, workspace, metric) {
  try {
    const r = await sql(`SELECT COALESCE(SUM(used),0)::int AS used FROM sales_plan_usage WHERE workspace_id=$1 AND month=${MONTH} AND metric=$2`, [workspace, metric]);
    return Number(r[0] && r[0].used) || 0;
  } catch (e) { if (missing(e)) return 0; throw e; }
}
// Estimated euro spent this month on providers: by one workspace, or by the whole product (workspace null).
async function spent(sql, workspace) {
  try {
    const r = await sql(`SELECT metric,COALESCE(SUM(used),0)::int AS used FROM sales_plan_usage WHERE month=${MONTH} AND metric IN ('ai','lead')${workspace ? ' AND workspace_id=$1' : ''} GROUP BY metric`, workspace ? [workspace] : []);
    return r.reduce((t, x) => t + (COST[x.metric] || 0) * (Number(x.used) || 0), 0);
  } catch (e) { if (missing(e)) return 0; throw e; }
}
// true when the trial of the workspace has ended (only on the product; false without the column or without an end date).
async function readOnly(sql, workspace, { product, now } = {}) {
  if (!product || !workspace) return false;
  const t = await trialOf(sql, workspace, await planOf(sql, workspace), now);
  return !!(t && t.expired);
}
// Gives back what was taken and not used (a failed AI call, a provider that did not answer, emails not queued).
async function give(sql, { workspace, user, metric, n }) {
  if (!Number.isSafeInteger(n) || n <= 0) return;
  try { await sql(`UPDATE sales_plan_usage SET used=GREATEST(used-$4::int,0) WHERE workspace_id=$1 AND user_id=$2 AND month=${MONTH} AND metric=$3`, [workspace, user, metric, n]); }
  catch (e) { if (!missing(e)) throw e; }
}
// This month's use of one user in one workspace: {ai, lead, send}; zeros before migration 024.
async function usage(sql, workspace, user) {
  const out = { ai: 0, lead: 0, send: 0 };
  try {
    const r = await sql(`SELECT metric,used FROM sales_plan_usage WHERE workspace_id=$1 AND user_id=$2 AND month=${MONTH}`, [workspace, user]);
    for (const x of r) if (METRICS.includes(x.metric)) out[x.metric] = Number(x.used) || 0;
  } catch (e) { if (!missing(e)) throw e; }
  return out;
}
/* The meter of one request: null off the product (no limits), else {plan, take(metric,n), give(metric,n)}.
   take throws a LimitError (429 over the limit, 403 when the plan has no allowance at all, 503 before migration 024). */
async function meter(sql, { workspace, user, product, env = process.env }) {
  if (!product) return null;
  const plan = await planOf(sql, workspace), lim = limits(plan);
  const trial = await trialOf(sql, workspace, plan);
  return {
    plan,
    limits: lim,
    async take(metric, n) {
      if (trial && trial.expired) throw new LimitError(402, TRIAL_OVER);
      if (!lim[metric]) throw new LimitError(403, metric === 'ai' ? COPILOT_LOCKED : metric === 'lead' ? LOCKED : CAMPAIGNS_LOCKED);
      if (!(await take(sql, { workspace, user, metric, n, limit: lim[metric] }))) throw new LimitError(429, OVER[metric]);
      // The ceiling of the workspace, checked after the user's own: what went over is given back at once.
      const cap = (WORKSPACE_LIMITS[plan] || {})[metric];
      if (cap && n > 0 && (await workspaceUsed(sql, workspace, metric)) > cap) {
        await give(sql, { workspace, user, metric, n });
        throw new LimitError(429, OVER_TRIAL[metric]);
      }
      // The money ceilings: the workspace first, then the whole product.
      if (COST[metric] && n > 0) {
        const over = (await spent(sql, workspace)) > WORKSPACE_BUDGET_EUR ? OVER_BUDGET : (await spent(sql, null)) > productBudget(env) ? PRODUCT_PAUSED : '';
        if (over) { await give(sql, { workspace, user, metric, n }); throw new LimitError(429, over); }
      }
    },
    give(metric, n) { return give(sql, { workspace, user, metric, n }); }
  };
}
// The workspace an AI request counts on: the one asked for (when the user is a member), else the user's workspace with the
// widest plan. null when the user is in no workspace.
async function aiWorkspace(sql, user, wanted) {
  const r = await sql('SELECT m.workspace_id AS id FROM sales_memberships m WHERE m.user_id=$1', [user]);
  const ids = r.map(x => x.id);
  if (wanted && ids.includes(wanted)) return wanted;
  let best = null, rank = -2;
  for (const id of ids) {
    const p = await planOf(sql, id), k = has(p, 'copilot') ? limits(p).ai : -1;
    if (k > rank) { rank = k; best = id; }
  }
  return best;
}
module.exports = { TRIAL_OVER, COST, WORKSPACE_BUDGET_EUR, PRODUCT_BUDGET_EUR, OVER_BUDGET, PRODUCT_PAUSED, productBudget, spent, readOnly, WORKSPACE_LIMITS, OVER_TRIAL, workspaceUsed, TRIAL_WARN_DAYS, trialState, trialOf, PLANS, DEFAULT, NO_COLUMN, NAMES, FEATURES, LIMITS, METRICS, LEAD_ENTITIES, LOCKED, COPILOT_LOCKED, CAMPAIGNS_LOCKED, OVER, NOT_READY, LimitError,
  has, limits, planOf, gate, take, give, usage, meter, aiWorkspace };
