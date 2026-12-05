'use strict';
/* Sales Orbis, first access of the owner of a workspace: three short screens (who you are, where you start, invite the
   colleagues), once per workspace. The answers are saved in the workspace (api/_sales_workspace_settings.js «onboarding»,
   migration sales 027); «Salta» is an answer too, so the questions never come back. What happens next is what the person
   picked: the contacts to import, the standard pipeline, or example data. Every write is an ordinary command of the CRM
   API. sales.js offers it when the settings say «welcome». */
(() => {
const P = window.RadixCrmProduct; if (!P || !P.here()) return;
const app = () => window.RadixSalesApp;
const E = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = String(text); if (cls) n.className = cls; return n; };
const ROLES = [['owner', 'Titolare o direzione'], ['sales_lead', 'Responsabile commerciale'], ['sales', 'Commerciale'], ['marketing', 'Marketing'], ['support', 'Assistenza clienti'], ['other', 'Altro']];
const TEAMS = [['1', 'Solo io'], ['2-5', 'Da 2 a 5'], ['6-20', 'Da 6 a 20'], ['21+', 'Più di 20']];
const STARTS = [
  ['import', 'Importo i miei contatti', 'Da un file Excel o CSV che hai già.'],
  ['pipeline', 'Creo la pipeline di vendita', 'Cinque fasi pronte, da Primo contatto a Firma. Le cambi quando vuoi.'],
  ['examples', 'Guardo il CRM con dati di esempio', 'Aziende, contatti e opportunità finti, che togli con un clic.']];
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
async function start(choice) {
  const a = app();
  if (choice === 'pipeline') { await pipeline(); location.href = '/sales-pipeline-premium.html'; return; }
  if (choice === 'examples' && window.RadixCrmExamplesUi) { await window.RadixCrmExamplesUi.load(); return; }
  if (choice === 'import') { location.hash = '#contacts'; a.notice('Per importare i contatti: bottone «Azioni», poi «Importa».'); }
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
function open() {
  const dlg = E('dialog', undefined, 'wl-dialog'); dlg.id = 'crm-welcome'; dlg.setAttribute('aria-labelledby', 'wl-title');
  const state = { role: null, team: null, start: null }; let step = 1, busy = false;
  // Three screens; someone who works alone has nobody to invite.
  const steps = () => state.team === '1' ? 2 : 3;
  const close = () => { if (dlg.open) dlg.close(); dlg.remove(); };
  const answers = () => { const o = {}; for (const k of ['role', 'team', 'start']) if (state[k]) o[k] = state[k]; return o; };
  // Whatever happens, the questions are asked once: the answers given so far are saved, then the choice is carried out.
  async function finish(emails) {
    if (busy) return; busy = true; const a = app(); let failed = [];
    try {
      await save(Object.keys(answers()).length ? answers() : { skipped: true }).catch(() => {});
      for (const email of emails || []) { try { await send('members', 'add', { email, role: 'member' }); } catch (e) { failed.push(email); } }
      close();
      if (state.start) await start(state.start);
      if (failed.length) a.error('Invito non riuscito per: ' + failed.join(', ') + '. Riprova da Impostazioni › Workspace e membri.');
      else if (emails && emails.length) a.notice(emails.length === 1 ? 'Invito inviato.' : 'Inviti inviati.');
    } catch (e) { close(); a.error((e && e.message) || 'Operazione non riuscita: premi Aggiorna e riprova.'); }
    finally { busy = false; }
  }
  function draw() {
    const title = E('h2'); title.id = 'wl-title';
    const count = E('p', 'Passo ' + step + ' di ' + steps(), 'wl-count'), body = E('div', undefined, 'wl-body'), foot = E('div', undefined, 'wl-foot');
    const btn = (label, cls, fn) => { const b = E('button', label, cls); b.type = 'button'; b.addEventListener('click', fn); return b; };
    if (step === 1) {
      title.textContent = 'Benvenuto in Sales Orbis';
      body.append(E('p', 'Due domande per preparare il CRM. Ci vuole meno di un minuto.', 'wl-lead'),
        chips('Qual è il tuo ruolo?', 'role', ROLES, state), chips('In quanti userete il CRM?', 'team', TEAMS, state));
      foot.append(btn('Salta', 'wl-skip', () => { state.role = state.team = state.start = null; finish(); }), btn('Avanti', 'wl-go', () => { step = 2; draw(); }));
    } else if (step === 2) {
      title.textContent = 'Da dove vuoi iniziare?';
      const list = E('div', undefined, 'wl-starts');
      for (const [value, label, hint] of STARTS) {
        const b = btn(undefined, 'wl-start', () => { state.start = value; if (steps() === 3) { step = 3; draw(); } else finish(); });
        b.setAttribute('aria-pressed', String(state.start === value)); b.append(E('b', label), E('small', hint)); list.append(b);
      }
      body.append(list);
      foot.append(btn('Indietro', 'wl-skip', () => { step = 1; draw(); }), btn('Decido dopo', 'wl-skip', () => { state.start = null; if (steps() === 3) { step = 3; draw(); } else finish(); }));
    } else {
      title.textContent = 'Invita i colleghi';
      body.append(E('p', 'Ricevono un’email con il link per scegliere la password. Puoi farlo anche dopo, dalle Impostazioni.', 'wl-lead'));
      const inputs = [], err = E('p', undefined, 'wl-err'); err.setAttribute('role', 'alert'); err.hidden = true;
      for (let i = 0; i < 3; i++) { const l = E('label', 'Email del collega ' + (i + 1), 'wl-field'), inp = E('input'); inp.type = 'email'; inp.autocomplete = 'off'; inp.maxLength = 254; l.append(inp); inputs.push(inp); body.append(l); }
      body.append(err);
      foot.append(btn('Lo faccio dopo', 'wl-skip', () => finish()), btn('Invia gli inviti', 'wl-go', () => {
        const emails = [...new Set(inputs.map(i => i.value.trim().toLowerCase()).filter(Boolean))], bad = emails.find(e => !EMAIL.test(e));
        if (bad) { err.textContent = 'Controlla questo indirizzo: ' + bad; err.hidden = false; return; }
        if (!emails.length) { err.textContent = 'Scrivi almeno un’email, oppure premi «Lo faccio dopo».'; err.hidden = false; return; }
        finish(emails);
      }));
    }
    dlg.replaceChildren(count, title, body, foot);
    (dlg.querySelector('input:checked') || dlg.querySelector('input,.wl-start') || dlg.querySelector('.wl-go'))?.focus();
  }
  // Esc is «Salta»: the page is never left with a question that comes back at every visit.
  dlg.addEventListener('cancel', ev => { ev.preventDefault(); state.role = state.team = state.start = null; finish(); });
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
window.RadixCrmWelcome = { offer, ROLES, TEAMS, STARTS };
})();
