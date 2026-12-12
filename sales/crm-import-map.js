'use strict';
/* Import of contacts and companies (sales/crm-tools.js): the window that pairs the columns of the file with the fields of
   the CRM. Every column has its row: the name in the file, an example of what it holds, and the field it goes to. The
   pairing read from the headers (sales/crm-csv-core.js autoColumns) is already chosen; a column the CRM does not know
   says «Da abbinare» and the person picks a field, creates one with the same name («Aggiungi campo», for every record of
   that kind) or leaves it out. In a file of contacts the columns about the company (Settore, Sito web, Dipendenti…) go
   to the company of the contact. The same module gives the confirmation and the progress of the import, in the page's
   own windows. Nothing is written here but the new fields, through RadixCrmCustom.create. */
(() => {
const E = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = String(text); if (cls) n.className = cls; return n; };
const CSV = () => window.RadixCrmCsv, F = () => window.RadixCrmFields, C = () => window.RadixCrmCustom;
const ok = () => typeof document.createElement('dialog').showModal === 'function';
// Names of the fields that have no entry in crm-fields-core.js, or a clearer one in this window.
const NAMES = { contacts: { name: 'Nome e cognome (insieme)', company: 'Azienda (nome)', street: 'Via e numero civico', zip: 'CAP', city: 'Città', province: 'Provincia', country: 'Paese' },
  companies: { name: 'Nome dell’azienda', city: 'Città (sede)' } };
const ADDRESS = { billing_: ' (fatturazione)', shipping_: ' (spedizione)' };
function label(kind, key) {
  if (NAMES[kind][key]) return NAMES[kind][key];
  const f = F() && F().FIELDS[kind] && F().FIELDS[kind][key]; let t = f ? f.label : key;
  for (const p of Object.keys(ADDRESS)) if (key.startsWith(p)) t += ADDRESS[p];
  return t;
}
function dialog(cls, titleText) {
  const d = E('dialog', undefined, 'im-dialog ' + cls), h = E('h2', titleText); h.id = 'im-title-' + cls; d.setAttribute('aria-labelledby', h.id);
  d.append(h); document.body.append(d); return d;
}
// The first value of the column, as an example.
const sample = (parsed, h) => { for (const r of parsed.rows) { const v = String(r[h] ?? '').trim(); if (v) return v.length > 48 ? v.slice(0, 47) + '…' : v; } return ''; };

/* Targets of a column: «f:campo» a field of the kind, «co:campo» a field of the contact's company, «cu:id» an added field
   of the kind, «cc:id» an added field of the company, «new:kind» a field to create, '' not imported. */
async function ask(kind, parsed, fileName) {
  if (!ok() || !CSV() || !CSV().autoColumns) return undefined;                       // old browser: the import goes on as before
  const withCompany = kind === 'contacts', defs = C() ? await C().load() : [];
  const noDiv = window.RadixCrmProduct?.here?.() ? k => k !== 'division' : () => true;
  const own = CSV().fieldsFor(kind).filter(noDiv), comp = withCompany ? CSV().fieldsFor('companies').filter(k => k !== 'name').filter(noDiv) : [];
  const custom = e => (C() ? C().of(defs, e) : []);
  // The pairing read from the headers.
  const choice = new Map(parsed.headers.filter(Boolean).map(h => [h, '']));
  const auto = CSV().autoColumns(kind, parsed.headers);
  for (const [f, h] of Object.entries(auto)) choice.set(h, 'f:' + f);
  if (C()) for (const [id, h] of Object.entries(C().columnsFor(defs, kind, parsed.headers))) if (!choice.get(h)) choice.set(h, 'cu:' + id);
  if (withCompany) {
    const rest = [...choice].filter(([, v]) => !v).map(([h]) => h), ac = CSV().autoColumns('companies', rest);
    for (const [f, h] of Object.entries(ac)) if (f !== 'name') choice.set(h, 'co:' + f);
    if (C()) for (const [id, h] of Object.entries(C().columnsFor(defs, 'companies', rest))) if (!choice.get(h)) choice.set(h, 'cc:' + id);
  }
  const known = new Map(choice);                                                        // what the CRM recognised by itself

  return new Promise(resolve => {
    const d = dialog('im-map', 'Abbina le colonne del file'); let settled = false;
    const end = v => { if (settled) return; settled = true; d.close(); d.remove(); resolve(v); };
    const n = parsed.rows.length;
    d.append(E('p', 'A sinistra le colonne ' + (fileName ? 'di «' + fileName + '»' : 'del file') + ', a destra il campo del CRM in cui finiscono. ' + n + (n === 1 ? ' riga' : ' righe') + ' da importare.', 'im-lead'));
    const status = E('p', undefined, 'im-status'); status.setAttribute('role', 'status');
    const all = E('button', 'Crea un campo per ognuna', 'im-all'); all.type = 'button';
    const bar = E('div', undefined, 'im-bar'); bar.append(status, all); d.append(bar);
    const table = E('div', undefined, 'im-rows'); table.setAttribute('role', 'list');
    const head = E('div', undefined, 'im-row im-head'); head.append(E('span', 'Colonna del file'), E('span', 'Campo del CRM')); table.append(head);
    const selects = new Map();
    function options(sel, h) {
      const group = (text, list) => { if (!list.length) return; const g = E('optgroup'); g.label = text; for (const [v, t] of list) { const o = E('option', t); o.value = v; g.append(o); } sel.append(g); };
      const skip = E('option', 'Non importare'); skip.value = ''; sel.append(skip);
      group(withCompany ? 'Contatto' : 'Azienda', own.map(k => ['f:' + k, label(kind, k)]));
      if (withCompany) group('Azienda del contatto', comp.map(k => ['co:' + k, label('companies', k)]));
      group('Campi aggiunti', [...custom(kind).map(x => ['cu:' + x.id, x.label]), ...(withCompany ? custom('companies').map(x => ['cc:' + x.id, x.label + ' (azienda)']) : [])]);
      group('Nuovo campo', [['new:' + kind, 'Crea il campo «' + h + '»' + (withCompany ? ' sui contatti' : '')], ...(withCompany ? [['new:companies', 'Crea il campo «' + h + '» sulle aziende']] : [])]);
    }
    for (const h of choice.keys()) {
      const row = E('div', undefined, 'im-row'); row.setAttribute('role', 'listitem');
      const left = E('div', undefined, 'im-col'); left.append(E('strong', h)); const s = sample(parsed, h); left.append(E('small', s ? 'Esempio: ' + s : 'colonna vuota'));
      const sel = E('select'); sel.setAttribute('aria-label', 'Campo del CRM per la colonna ' + h); options(sel, h); sel.value = choice.get(h);
      sel.addEventListener('change', () => { choice.set(h, sel.value); draw(); });
      const right = E('div', undefined, 'im-field'); const flag = E('span', undefined, 'im-flag'); right.append(sel, flag);
      row.append(left, right); table.append(row); selects.set(h, { row, sel, flag });
    }
    d.append(table);
    const err = E('p', undefined, 'im-error'); err.setAttribute('role', 'alert'); err.hidden = true;
    const foot = E('div', undefined, 'im-foot'), cancel = E('button', 'Annulla', 'im-cancel'), go = E('button', 'Continua', 'im-go'); cancel.type = go.type = 'button';
    foot.append(cancel, go); d.append(err, foot);
    function draw() {
      let open = 0;
      for (const [h, x] of selects) {
        const v = choice.get(h), mine = known.get(h);
        x.row.classList.toggle('is-open', !v); x.row.classList.toggle('is-new', v.startsWith('new:'));
        x.flag.textContent = !v ? (mine ? 'Non importata' : 'Da abbinare') : v.startsWith('new:') ? 'Campo nuovo' : v === mine ? 'Riconosciuta' : 'Scelta da te';
        if (!v && !mine) open++;
      }
      status.textContent = open ? open + (open === 1 ? ' colonna non è abbinata: scegli un campo, creane uno o lasciala fuori.' : ' colonne non sono abbinate: scegli un campo, creane uno o lasciale fuori.') : 'Tutte le colonne sono abbinate.';
      all.hidden = !open; err.hidden = true;
    }
    all.addEventListener('click', () => { for (const [h, x] of selects) if (!choice.get(h) && !known.get(h)) { choice.set(h, 'new:' + kind); x.sel.value = 'new:' + kind; } draw(); });
    cancel.addEventListener('click', () => end(null));
    d.addEventListener('cancel', e => { e.preventDefault(); end(null); });
    go.addEventListener('click', async () => {
      const used = new Map(); let twice = '';
      for (const [h, v] of choice) { if (!v || v.startsWith('new:')) continue; if (used.has(v)) twice = '«' + used.get(v) + '» e «' + h + '»'; used.set(v, h); }
      const say = m => { err.textContent = m; err.hidden = false; };
      if (twice) return say('Le colonne ' + twice + ' vanno nello stesso campo: cambiane una.');
      if (withCompany ? !(used.has('f:name') || used.has('f:first_name') || used.has('f:last_name')) : !used.has('f:name')) return say(withCompany ? 'Serve almeno una colonna con il nome del contatto (Nome, Cognome o Nome e cognome).' : 'Serve la colonna con il nome dell’azienda.');
      if (!used.has('f:company') && [...choice.values()].some(v => v.startsWith('co:') || v.startsWith('cc:') || v === 'new:companies') && withCompany) return say('Per riempire i campi dell’azienda serve la colonna con il nome dell’azienda.');
      go.disabled = cancel.disabled = true; go.textContent = 'Creo i campi…';
      const out = { columns: {}, custom: {}, company: { columns: {}, custom: {} }, created: 0 };
      try {
        for (const [h, v] of choice) {
          if (!v) continue;
          const [t, k] = [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)];
          if (t === 'f') out.columns[k] = h; else if (t === 'co') out.company.columns[k] = h; else if (t === 'cu') out.custom[k] = h; else if (t === 'cc') out.company.custom[k] = h;
          else if (t === 'new') { const f = await C().create(k, h); if (!f || !f.id) throw Error('Campo «' + h + '» non creato.'); (k === kind ? out.custom : out.company.custom)[f.id] = h; out.created++; }
        }
      } catch (e) { go.disabled = cancel.disabled = false; go.textContent = 'Continua'; return say((e && e.message) || 'Campo non creato: riprova.'); }
      end(out);
    });
    draw(); d.showModal();
  });
}

// «Importare 50 contatti e creare 35 aziende?»: the page's own window instead of the browser's.
function confirm(titleText, lines, okText) {
  if (!ok()) return Promise.resolve(window.confirm([titleText, ...lines].join('\n')));
  return new Promise(resolve => {
    const d = dialog('im-confirm', titleText); let settled = false;
    const end = v => { if (settled) return; settled = true; d.close(); d.remove(); resolve(v); };
    for (const l of lines) d.append(E('p', l, 'im-line'));
    const foot = E('div', undefined, 'im-foot'), cancel = E('button', 'Annulla', 'im-cancel'), go = E('button', okText || 'Importa', 'im-go'); cancel.type = go.type = 'button';
    cancel.addEventListener('click', () => end(false)); go.addEventListener('click', () => end(true));
    d.addEventListener('cancel', e => { e.preventDefault(); end(false); });
    foot.append(cancel, go); d.append(foot); d.showModal(); go.focus();
  });
}

// The import while it runs: a bar and «12 di 85». It cannot be closed until done() is called.
function progress(titleText) {
  if (!ok()) return { set() {}, done() {} };
  const d = dialog('im-progress', titleText), text = E('p', 'Preparazione…', 'im-line'), bar = E('progress'); bar.max = 1; bar.value = 0;
  text.setAttribute('role', 'status'); d.append(bar, text); d.addEventListener('cancel', e => e.preventDefault()); d.showModal();
  return { set(n, total, what) { bar.max = Math.max(1, total); bar.value = Math.min(n, total); text.textContent = (what ? what + ': ' : '') + n + ' di ' + total; }, done() { d.close(); d.remove(); } };
}
window.RadixCrmImportMap = { ask, confirm, progress };
})();
