'use strict';
/* Sales Orbis, first access of the owner of a workspace: a window with three named steps on top (you, your company,
   your goals) and, when they are more than one, the colleagues to invite. Asked once per workspace: the answers are saved
   in the workspace (api/_sales_workspace_settings.js «onboarding», migration sales 027) and «Salta» is an answer too.
   After the questions the CRM is prepared (standard pipeline or example data) and the person is walked through
   Pipeline, Contatti and Attività (sales/crm-tour.js). Every write is an ordinary command of the CRM API.
   sales.js offers it when the settings say «welcome». */
(() => {
const P = window.RadixCrmProduct; if (!P || !P.here()) return;
const app = () => window.RadixSalesApp;
const E = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = String(text); if (cls) n.className = cls; return n; };
const ROLES = [['owner', 'Titolare o direzione'], ['sales_lead', 'Responsabile commerciale'], ['sales', 'Commerciale'], ['marketing', 'Marketing'], ['support', 'Assistenza clienti'], ['other', 'Altro']];
const TEAMS = [['1', 'Solo io'], ['2-5', 'Da 2 a 5'], ['6-20', 'Da 6 a 20'], ['21+', 'Più di 20']];
const CRMS = [['no', 'No, è il primo'], ['sheets', 'Uso fogli Excel'], ['yes', 'Sì, ne ho già usato uno']];
const SECTORS = [['consulting', 'Consulenza e servizi professionali'], ['it', 'Informatica e software'], ['manufacturing', 'Industria e produzione'], ['trade', 'Commercio e distribuzione'],
  ['food', 'Alimentare e ristorazione'], ['construction', 'Edilizia e impianti'], ['real_estate', 'Immobiliare'], ['finance', 'Finanza e assicurazioni'],
  ['health', 'Sanità e benessere'], ['education', 'Formazione'], ['services', 'Altri servizi'], ['other', 'Altro']];
const GOALS = [['pipeline', 'Seguire le trattative fino alla firma'], ['contacts', 'Tenere in ordine aziende e contatti'], ['tasks', 'Non dimenticare telefonate e richiami'],
  ['team', 'Lavorare insieme ai colleghi'], ['email', 'Scrivere ai clienti dal CRM'], ['leads', 'Trovare nuovi clienti'], ['reports', 'Vedere i numeri delle vendite']];
const STEPS = ['Tu', 'La tua azienda', 'I tuoi obiettivi', 'I colleghi'];
const DEFAULT_STAGES = [['Primo contatto', 10], ['Qualifica', 25], ['Proposta', 50], ['Negoziazione', 75], ['Firma', 90]];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let shown = false;
async function send(entity, action, data) {
  const a = app(), r = await a.api(entity, { body: { workspace: a.state.workspace, entity, action, data } });
  return r && r.rows && r.rows[0];
}
const save = answers => send('workspace_settings', 'update', { onboarding: answers });
// The standard pipeline, in the person's language, unless the workspace already has one.
async function pipeline() {
  const a = app(); if (a.rows('processes').some(p => p.kind === 'opportunity')) return;
  const I = window.RadixI18n, X = window.RadixCrmExamples, plan = X && X.plan ? X.plan(I && I.en ? 'en' : 'it', Date.now()) : null;
  const stages = plan ? plan.stages : DEFAULT_STAGES.map(([title, probability], position) => ({ title, probability, position }));
  const proc = await send('processes', 'create', { title: plan ? plan.pipeline : 'Vendita', kind: 'opportunity' });
  if (!proc || !proc.id) throw new Error('Pipeline non creata: premi Aggiorna e controlla.');
  for (const s of stages) await send('stages', 'create', { title: s.title, probability: s.probability, position: s.position, process_id: proc.id });
}
// Prepares the CRM (example data, or the standard pipeline) and starts the tour from the pipeline.
async function start(examples) {
  if (examples && window.RadixCrmExamplesUi) await window.RadixCrmExamplesUi.load(); else await pipeline();
  location.href = '/sales-pipeline-premium.html?tour=1';
}
function chips(legend, name, list, state) {
  const f = E('fieldset', undefined, 'wl-set'); f.append(E('legend', legend));
  const row = E('div', undefined, 'wl-chips');
  for (const [value, label] of list) {
    const l = E('label', undefined, 'wl-chip'), i = E('input'); i.type = 'radio'; i.name = name; i.value = value; i.checked = state[name] === value;
    i.addEventListener('change', () => { state[name] = value; });
    l.append(i, E('span', label)); row.append(l);
  }
  f.append(row); return f;
}
function stepper(step, total) {
  const ol = E('ol', undefined, 'wl-steps'); ol.setAttribute('aria-label', 'Passo ' + step + ' di ' + total);
  STEPS.slice(0, total).forEach((label, i) => {
    const n = i + 1, li = E('li', undefined, n < step ? 'is-done' : n === step ? 'is-now' : '');
    if (n === step) li.setAttribute('aria-current', 'step');
    li.append(E('span', n < step ? '✓' : n, 'wl-num'), E('span', label, 'wl-name')); ol.append(li);
  });
  return ol;
}
function open() {
  const dlg = E('dialog', undefined, 'wl-dialog'); dlg.id = 'crm-welcome'; dlg.setAttribute('aria-labelledby', 'wl-title');
  const a0 = app(), empty = !['companies', 'contacts', 'opportunities'].some(e => a0.rows(e).length);
  const state = { role: null, team: null, crm: null, sector: null, goals: [], examples: empty && !!window.RadixCrmExamplesUi }; let step = 1, busy = false;
  // Someone who works alone has nobody to invite.
  const steps = () => state.team && state.team !== '1' ? 4 : 3;
  const close = () => { if (dlg.open) dlg.close(); dlg.remove(); };
  const answers = () => { const o = {}; for (const k of ['role', 'team', 'crm', 'sector']) if (state[k]) o[k] = state[k]; if (state.goals.length) o.goals = state.goals.slice(); return o; };
  // Whatever happens, the questions are asked once: the answers given so far are saved, then the CRM is prepared.
  async function finish(emails, skipped) {
    if (busy) return; busy = true; const a = app(); let failed = [];
    dlg.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      const ans = answers(); if (!skipped) ans.start = state.examples ? 'examples' : 'pipeline';
      await save(Object.keys(ans).length ? ans : { skipped: true }).catch(() => {});
      for (const email of emails || []) { try { await send('members', 'add', { email, role: 'member' }); } catch (e) { failed.push(email); } }
      if (skipped) { close(); return; }
      if (failed.length) { close(); a.error('Invito non riuscito per: ' + failed.join(', ') + '. Riprova da Impostazioni › Workspace e membri.'); return; }
      await start(state.examples);
    } catch (e) { close(); a.error((e && e.message) || 'Operazione non riuscita: premi Aggiorna e riprova.'); }
    finally { busy = false; }
  }
  function draw() {
    const total = steps(), title = E('h2'); title.id = 'wl-title';
    const body = E('div', undefined, 'wl-body'), foot = E('div', undefined, 'wl-foot');
    const btn = (label, cls, fn) => { const b = E('button', label, cls); b.type = 'button'; b.addEventListener('click', fn); return b; };
    const back = () => btn('Indietro', 'wl-skip', () => { step--; draw(); });
    const last = () => step === total;
    const go = () => btn(last() ? 'Prepara il CRM' : 'Avanti', 'wl-go', () => { if (last()) finish(); else { step++; draw(); } });
    if (step === 1) {
      title.textContent = 'Benvenuto in Sales Orbis';
      body.append(E('p', 'Tre domande per preparare il CRM su misura. Ci vuole meno di un minuto.', 'wl-lead'),
        chips('Qual è il tuo ruolo?', 'role', ROLES, state), chips('Hai già usato un CRM?', 'crm', CRMS, state));
      foot.append(btn('Salta', 'wl-skip', () => finish(null, true)), go());
    } else if (step === 2) {
      title.textContent = 'La tua azienda';
      const l = E('label', 'Di cosa si occupa?', 'wl-field'), sel = E('select'), none = E('option', 'Scegli il settore'); none.value = ''; sel.append(none);
      for (const [value, label] of SECTORS) { const o = E('option', label); o.value = value; o.selected = state.sector === value; sel.append(o); }
      sel.addEventListener('change', () => { state.sector = sel.value || null; }); l.append(sel);
      const team = chips('In quanti userete il CRM?', 'team', TEAMS, state);
      // The number of steps on top follows the answer: alone, nobody to invite.
      team.addEventListener('change', () => { dlg.querySelector('.wl-steps').replaceWith(stepper(step, steps())); });
      body.append(l, team);
      foot.append(back(), go());
    } else if (step === 3) {
      title.textContent = 'I tuoi obiettivi';
      body.append(E('p', 'Cosa vuoi fare con Sales Orbis? Scegli tutto quello che ti serve.', 'wl-lead'));
      const list = E('div', undefined, 'wl-goals');
      for (const [value, label] of GOALS) {
        const l = E('label', undefined, 'wl-goal'), i = E('input'); i.type = 'checkbox'; i.value = value; i.checked = state.goals.includes(value);
        i.addEventListener('change', () => { state.goals = state.goals.filter(g => g !== value); if (i.checked) state.goals.push(value); });
        l.append(i, E('span', label)); list.append(l);
      }
      body.append(list);
      if (empty && window.RadixCrmExamplesUi) {
        const l = E('label', undefined, 'wl-examples'), i = E('input'); i.type = 'checkbox'; i.checked = state.examples;
        i.addEventListener('change', () => { state.examples = i.checked; });
        const tx = E('span'); tx.append(E('b', 'Metti dati di esempio'), E('small', 'Aziende, contatti e trattative finti per provare subito. Li togli con un clic.'));
        l.append(i, tx); body.append(l);
      }
      foot.append(back(), go());
    } else {
      title.textContent = 'Invita i colleghi';
      body.append(E('p', 'Ricevono un’email con il link per scegliere la password. Puoi farlo anche dopo, dalle Impostazioni.', 'wl-lead'));
      const inputs = [], err = E('p', undefined, 'wl-err'); err.setAttribute('role', 'alert'); err.hidden = true;
      for (let i = 0; i < 3; i++) { const l = E('label', 'Email del collega ' + (i + 1), 'wl-field'), inp = E('input'); inp.type = 'email'; inp.autocomplete = 'off'; inp.maxLength = 254; l.append(inp); inputs.push(inp); body.append(l); }
      body.append(err);
      foot.append(back(), btn('Prepara il CRM', 'wl-go', () => {
        const emails = [...new Set(inputs.map(i => i.value.trim().toLowerCase()).filter(Boolean))], bad = emails.find(e => !EMAIL.test(e));
        if (bad) { err.textContent = 'Controlla questo indirizzo: ' + bad; err.hidden = false; return; }
        finish(emails);
      }));
    }
    dlg.replaceChildren(stepper(step, total), title, body, foot);
    (dlg.querySelector('.wl-body input:checked') || dlg.querySelector('.wl-body input,.wl-body select') || dlg.querySelector('.wl-go'))?.focus();
  }
  // Esc is «Salta»: the page is never left with a question that comes back at every visit.
  dlg.addEventListener('cancel', ev => { ev.preventDefault(); finish(null, true); });
  document.body.append(dlg); draw(); dlg.showModal();
}
/* offer(settings): called by sales.js after the workspace settings are read. Only the owner is asked, only once per page,
   and after the language question when that is on screen. */
function offer(settings) {
  const a = app();
  if (shown || !settings || settings.welcome !== true || !a || a.role() !== 'owner' || typeof document.createElement('dialog').showModal !== 'function') return false;
  shown = true;
  const lang = document.getElementById('rx-lang-first');
  if (lang && lang.open) lang.addEventListener('close', () => setTimeout(open, 0), { once: true }); else open();
  return true;
}
window.RadixCrmWelcome = { offer, ROLES, TEAMS, CRMS, SECTORS, GOALS };
})();
