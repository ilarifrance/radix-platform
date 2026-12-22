'use strict';
/* Scheda del record, inside Customer360 (sales.js calls RadixCrmRecord.mount):
   - «Riepilogo AI»: one click on «Genera riepilogo» = one request to the Copilota (/api/chat),
     with only this record's data in the message (no crmScope, so the server adds no workspace
     snapshot). Nothing is requested on open.
   - «Registra un’attività»: Email · Chiamata · Evento · Attività. Each form creates one existing
     entity through POST /api/sales (interactions or tasks), linked to the record.
     Email only registers, unless direct sending is configured: then «Invia e registra» uses
     sales/crm-send-direct.js (one message from the workspace mailbox or the server Gmail, after an explicit confirmation), like the ticket replies.
     Chiamata, Evento and Attività show «Slot liberi» under their date (RadixCrmCalendars.slotPicker, the same list
     as «Registra chiamata» in the Foglio chiamate): a click fills the date; only for who can save the form. */
(()=>{
const core=window.RadixCrmRecordCore;if(!core)return;
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=String(text);if(cls)n.className=cls;return n};
const B=(text,fn,cls)=>{const b=E('button',text,cls);b.type='button';b.addEventListener('click',fn);return b};
const app=()=>window.RadixSalesApp;
// Summaries live here, not in the DOM: sales.js rebuilds Customer360 on every render.
const summaries=new Map(),boxes=new Map(),tabs=new Map();
// The Copilota answered «not available» (no AI key on this site): the summary box is not offered again on the next records.
let aiOff=false;
const sender=()=>window.RadixCrmSendDirect;
// Direct send = a workspace mailbox (Impostazioni › Caselle email) or the server Gmail (sales/crm-send-direct.js).
async function emailConfigured(){const S=sender();return S?await S.ready():null}
const keyOf=ctx=>[app().state.workspace,ctx.subject,ctx.id].join(':');
const recordOf=ctx=>(ctx.rows||[]).find(x=>x.entity===ctx.subject&&x.record&&x.record.id===ctx.id)?.record||null;

/* ---------- Riepilogo AI ---------- */
function paint(out,entry){
 out.replaceChildren();if(!entry)return;
 if(entry.status==='busy'){out.append(E('p','Sto leggendo la scheda…','crm-rec-wait'));return}
 if(entry.status==='error'){out.append(E('p',entry.error,'notice'));return}
 const s=entry.summary;
 if(s.complete){for(const [k,label] of [['situation','Situazione'],['risks','Rischi'],['next','Prossimo passo consigliato']]){const b=E('div',undefined,'crm-rec-part crm-rec-'+k);b.append(E('h4',label),E('p',s[k]));out.append(b)}}
 else out.append(E('p',s.raw,'crm-rec-raw'));
 out.append(E('p','Generato da AI: verifica prima di usarlo.','crm-rec-warn'));
 out.append(E('small','Generato alle '+new Date(entry.at).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit',timeZone:(globalThis.RadixCrmDates?globalThis.RadixCrmDates.zone():'Europe/Rome')})+' dai dati di questa scheda.','crm-rec-meta'));
}
function repaint(key){for(const out of boxes.get(key)||[]){if(out.isConnected)paint(out,summaries.get(key));else boxes.get(key).delete(out)}const btn=document.querySelector('.crm-rec-ai[data-key="'+CSS.escape(key)+'"] .crm-rec-generate');if(btn)label(btn,summaries.get(key))}
function label(btn,entry){btn.textContent=entry&&entry.status==='done'?'Rigenera riepilogo':'Genera riepilogo';btn.disabled=!!entry&&entry.status==='busy';btn.setAttribute('aria-busy',String(!!entry&&entry.status==='busy'))}
async function generate(ctx){
 const a=app(),key=keyOf(ctx),prev=summaries.get(key);if(prev&&prev.status==='busy')return;
 const facts=core.summaryFacts(ctx.subject,ctx.id,ctx.rows,{stages:a.rows('stages'),members:a.rows('members'),now:Date.now()});
 if(!facts){summaries.set(key,{status:'error',error:'Dati della scheda non caricati: riapri la scheda.'});repaint(key);return}
 summaries.set(key,{status:'busy'});repaint(key);
 let entry;
 try{
  const r=await fetch('/api/chat',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({role:'crm-copilot',messages:[{role:'user',content:core.summaryPrompt(facts)}]})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok){if(r.status===503||r.status===501)aiOff=true;throw new Error(d.error||'AI non disponibile ('+r.status+').')}
  if(typeof d.reply!=='string'||!d.reply.trim())throw new Error('Risposta vuota: riprova.');
  entry={status:'done',summary:core.parseSummary(d.reply),at:Date.now()};
 }catch(e){entry=prev&&prev.status==='done'?{...prev,note:e.message}:{status:'error',error:e.message||String(e)};if(prev&&prev.status==='done')a.error(e.message)}
 summaries.set(key,entry);repaint(key);
}
function summaryPanel(ctx){
 const key=keyOf(ctx),box=E('section',undefined,'crm-rec-ai');box.dataset.key=key;box.setAttribute('aria-labelledby','crm-rec-ai-title');
 const head=E('div',undefined,'crm-rec-head');const h=E('h3','✦ Riepilogo AI');h.id='crm-rec-ai-title';
 const btn=B('Genera riepilogo',()=>generate(ctx),'crm-rec-generate');label(btn,summaries.get(key));
 btn.title='Riassume solo i dati di questa scheda: campi, attività, interazioni, opportunità e ticket collegati. Ogni clic è una richiesta all’AI; nulla viene modificato.';head.append(h,btn);
 box.append(head);
 const out=E('div',undefined,'crm-rec-out');out.setAttribute('aria-live','polite');paint(out,summaries.get(key));
 if(!boxes.has(key))boxes.set(key,new Set());boxes.get(key).add(out);box.append(out);return box;
}

/* ---------- Registra un’attività ---------- */
function field(form,label,control,hint){const l=E('label',label);l.append(control);form.append(l);if(hint)form.append(E('small',hint));return control}
function input(name,type,value,max){const i=E('input');i.name=name;i.type=type;if(value!=null)i.value=value;if(max)i.maxLength=max;return i}
function area(name,rows,placeholder){const t=E('textarea');t.name=name;t.rows=rows;t.maxLength=4000;if(placeholder)t.placeholder=placeholder;return t}
// «Slot liberi»: free times from Outlook / Google (if linked) and the CRM, in the working hours set in Calendario.
function slots(form,tab,control,canWrite){
 const C=window.RadixCrmCalendars;if(!C||!control||core.slotField(tab,canWrite)!==control.name)return null;
 const box=C.slotPicker({onPick:v=>{control.value=v;control.dispatchEvent(new Event('input',{bubbles:true}));control.dispatchEvent(new Event('change',{bubbles:true}))}});
 box.classList.add('crm-rec-slots');form.append(box);return box;
}
function values(form){const o={};for(const [k,v] of new FormData(form))o[k]=v;return o}
async function save(ctx,rec,plan){
 const a=app();if(a.state.busy)return;
 if(plan.send){
  if(!await emailConfigured()){a.error('Invio diretto non configurato: usa «Registra email».');return}
  if(!window.confirm('Inviare ora l’email a '+plan.send.to+'?\nOggetto: '+plan.send.subject+'\nL’invio non si può annullare.'))return;
 }else if(!window.confirm('Registrare «'+plan.data.title+'» su «'+ctx.title+'»?'))return;
 a.lock(true);a.error('');a.notice(plan.send?'Invio in corso…':'Salvataggio sul server…');
 let sent=false,ok=false;
 try{
  if(plan.send){
   await sender().send({to:plan.send.to,subject:plan.send.subject,body:plan.send.body});sent=true;
  }
  await a.api(plan.entity,{body:{workspace:a.state.workspace,entity:plan.entity,action:'create',data:plan.data}});ok=true;
 }catch(e){a.error((sent?'Email inviata, ma non registrata nel CRM: ':'')+(e.message||String(e))+(sent?' Registrala con «Registra email» senza reinviarla.':''));a.notice('Operazione non completata.')}
 finally{a.lock(false)}
 if(!ok)return;
 await a.refresh(false);
 await a.openCustomer?.(ctx.subject,{id:ctx.id,name:ctx.title});
 a.notice(plan.label+' su «'+ctx.title+'».');
}
function form(ctx,rec,tab,writableTasks){
 const f=E('form',undefined,'crm-rec-form');f.noValidate=true;
 const actions=E('div',undefined,'actions');
 const submit=(extra={})=>{const plan=core.composerPlan(tab,{...values(f),...extra},ctx.subject,rec,Date.now(),ctx.rows);if(plan.error){app().error(plan.error);return}app().error('');save(ctx,rec,plan)};
 if(tab==='email'){
  const to=core.recipientFor(ctx.subject,rec,ctx.rows);
  f.append(E('p',to?'Destinatario: '+to:'Nessuna email valida su questa scheda: l’email si può solo registrare.','crm-rec-to'));
  if(to)f.append(input('to','hidden',to));
  field(f,'Oggetto *',input('subject','text','',180));field(f,'Testo *',area('body',5,'Cosa hai scritto o cosa vuoi scrivere.'));
  const reg=E('button','Registra email');reg.type='submit';actions.append(reg);
  const note=E('p','Registra un’email già inviata da un altro programma. Nessun messaggio parte.','muted');
  if(to){const send=B('Invia e registra',()=>submit({send:'1'}),'primary');
   emailConfigured().then(ready=>{if(!f.isConnected)return;if(ready){send.disabled=!!app().state.busy;actions.prepend(send)}note.textContent=ready?'«Invia e registra» manda un solo messaggio '+sender().describe(ready)+', dopo una conferma. «Registra email» lo segna soltanto.':'Invio diretto non configurato (nessuna casella in Impostazioni › Caselle email): l’email si registra soltanto.'})}
  f.append(actions,note);
 }else if(tab==='call'||tab==='meeting'){
  field(f,'Titolo',input('title','text','',200)).placeholder=(tab==='call'?'Chiamata con ':'Riunione con ')+(core.counterpart(ctx.subject,rec,ctx.rows)||ctx.title);
  const when=field(f,tab==='call'?'Quando (vuoto = adesso)':'Data e ora *',input('when','datetime-local',tab==='call'?core.localInput():''));
  slots(f,tab,when,app().writable('interactions'));
  field(f,tab==='call'?'Esito e note':'Note',area('body',4,tab==='call'?'Cosa vi siete detti, cosa avete deciso.':'Ordine del giorno, luogo, partecipanti.'));
  const ok=E('button',tab==='call'?'Registra chiamata':'Registra evento','primary');ok.type='submit';actions.append(ok);
  f.append(actions,E('p',tab==='call'?'Diventa un’interazione «telefonata» della scheda.':'Diventa un’interazione «incontro» e compare nel calendario CRM come riunione. Nessun invito viene inviato.','muted'));
 }else{
  if(!writableTasks){f.append(E('p','Il tuo ruolo non può creare attività.','muted'));return f}
  field(f,'Cosa fare *',input('title','text','',200)).placeholder='Es. Inviare il preventivo';
  slots(f,tab,field(f,'Scadenza (opzionale)',input('due','datetime-local','')),writableTasks===true);
  const pr=E('select');pr.name='priority';for(const [v,t] of [['normal','Normale'],['low','Bassa'],['high','Alta'],['urgent','Urgente']])pr.append(new Option(t,v));field(f,'Priorità',pr);
  const as=E('select');as.name='assignee_id';as.append(new Option('Non assegnata',''));for(const m of app().rows('members'))as.append(new Option(m.name+(m.id===app().state.me?' (tu)':''),String(m.id)));as.value=app().state.me?String(app().state.me):'';field(f,'Assegnata a',as);
  const ok=E('button','Crea attività','primary');ok.type='submit';actions.append(ok);
  f.append(actions,E('p','Compare tra le Attività e nel calendario CRM alla scadenza.','muted'));
 }
 f.addEventListener('submit',e=>{e.preventDefault();submit()});
 return f;
}
function composerPanel(ctx){
 const a=app(),key=keyOf(ctx),rec=recordOf(ctx);
 const box=E('section',undefined,'crm-rec-composer');box.setAttribute('aria-labelledby','crm-rec-cmp-title');
 const h=E('h3','Registra un’attività');h.id='crm-rec-cmp-title';box.append(h);
 const call=core.meetingCall(a.state.workspace,ctx.subject,rec);
 let callLink=null;
 if(call&&a.writable('interactions')){const P=window.RadixCrmProduct?.here?.();
  // Sales Orbis has no RADIX call room (meeting.html is not a product page): the phone dials the number and the
  // «Chiamata» tab opens below to log how it went.
  callLink=E('a',P?'📞 Chiama '+call.number:'📞 Chiama da RADIX e registra','crm-rec-call');
  callLink.href=P?'tel:'+call.number.replace(/[^\d+]/g,''):call.href;
  callLink.title=P?'Chiama '+call.number+' dal tuo telefono, poi registra la chiamata qui sotto':'Chiama '+call.number+' dal numero RADIX: la telefonata viene registrata, trascritta e salvata qui nello storico';
  box.append(callLink)}
 if(!a.writable('interactions')){box.append(E('p','Sola lettura: il tuo ruolo non può registrare attività.','muted'));return box}
 if(!rec){box.append(E('p','Scheda non caricata: riapri la scheda.','muted'));return box}
 const bar=E('div',undefined,'crm-rec-tabs');bar.setAttribute('role','tablist');bar.setAttribute('aria-label','Tipo di attività');
 const body=E('div',undefined,'crm-rec-tabpanel');body.setAttribute('role','tabpanel');
 const show=tab=>{tabs.set(key,tab);for(const b of bar.children){const on=b.dataset.tab===tab;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1}body.replaceChildren(form(ctx,rec,tab,a.writable('tasks')))};
 core.TABS.forEach(([tab,name])=>{const b=B(name,()=>show(tab));b.setAttribute('role','tab');b.dataset.tab=tab;bar.append(b)});
 bar.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;const list=[...bar.children],i=list.indexOf(document.activeElement);if(i<0)return;const n=list[(i+(e.key==='ArrowRight'?1:list.length-1))%list.length];n.click();n.focus()});
 // «Nota di riunione» (sales/crm-deal-flow.js): the long note of a meeting, kept on this record and shown in its history.
 if(window.RadixDealFlow&&window.RadixDealFlow.meetingNote){
  const link=ctx.subject==='contacts'?{contact_id:rec.id,company_id:rec.company_id||null}:ctx.subject==='companies'?{company_id:rec.id}:{opportunity_id:rec.id,company_id:rec.company_id||null,contact_id:rec.contact_id||null};
  const mb=B('📝 Nota di riunione',()=>{if(a.state.busy)return;window.RadixDealFlow.meetingNote({workspace:a.state.workspace,name:ctx.title,link,assignee:a.state.me||null,say:a.error,
   onDone:async()=>{await a.refresh(false);await a.openCustomer?.(ctx.subject,{id:ctx.id,name:ctx.title});a.notice('Nota di riunione salvata su «'+ctx.title+'».')}})},'crm-rec-call crm-rec-meet');
  mb.title='Scrivi le note di una riunione: restano nello storico di questa scheda';box.append(mb)}
 // Sales Orbis (12/12): one «Aggiungi attività» window (da fare or già fatta, kind, day and time) instead of four tabs
 // that each asked for a title; the email form stays, opened by «Scrivi email».
 const A=window.RadixCrmActivity;
 if(A&&window.RadixCrmProduct?.here?.()){
  const who=core.counterpart(ctx.subject,rec,ctx.rows)||ctx.title;
  const add=(mode)=>{if(a.state.busy)return;A.open({name:ctx.title,who,mode,links:core.recordLinks(ctx.subject,rec),members:a.writable('tasks')?a.rows('members'):[],me:a.state.me||null,
   post:(entity,data)=>a.api(entity,{body:{workspace:a.state.workspace,entity,action:'create',data}}),
   onDone:async msg=>{await a.refresh(false);await a.openCustomer?.(ctx.subject,{id:ctx.id,name:ctx.title});a.notice(msg)}})};
  h.textContent='Attività';
  const main=B('Aggiungi attività',()=>add('todo'),'primary crm-rec-add');const mail=B('Scrivi email',()=>{body.hidden=!body.hidden;if(!body.hidden)body.replaceChildren(form(ctx,rec,'email',a.writable('tasks')))},'crm-rec-mail');
  const row=E('div',undefined,'crm-rec-addbar');row.append(main,mail);body.hidden=true;box.append(row,body);
  if(callLink&&callLink.href.startsWith('tel:'))callLink.addEventListener('click',()=>add('done'));
  return box;
 }
 box.append(bar,body);show(tabs.get(key)||'email');
 if(callLink&&callLink.href.startsWith('tel:'))callLink.addEventListener('click',()=>show('call'));
 return box;
}

/* ---------- Dettagli (Aziende e Contatti) ---------- */
// Only the fields that have a value, grouped as in the edit form (sales/crm-fields-core.js).
// Rows from an archive without migration 011 simply have fewer fields to show.
const MAIN={companies:['industry','website','email','phone','city','vat_number'],contacts:['role','company_id','email','phone','mobile']};
function detailsPanel(ctx){
 const F=window.RadixCrmFields,a=app(),rec=recordOf(ctx);if(!F||!rec||!['companies','contacts'].includes(ctx.subject))return null;
 const related=e=>(ctx.rows||[]).filter(x=>x.entity===e).map(x=>x.record);
 const lists={companies:[...related('companies'),...a.rows('companies')],contacts:[...related('contacts'),...a.rows('contacts')],members:a.rows('members')};
 const groups=F.details(ctx.subject,rec,lists);
 // The main fields are always listed, as in the edit form: an empty one shows «Aggiungi» and opens the editor.
 const first=groups.find(g=>g.id==='info')||(groups.unshift({id:'info',label:'Informazioni',items:[]}),groups[0]);
 const order=MAIN[ctx.subject],defs=(F.SECTIONS[ctx.subject]||[]).flatMap(x=>x.fields);
 for(const g of groups)if(g!==first)for(const it of g.items.filter(i=>order.includes(i.key))){g.items.splice(g.items.indexOf(it),1);first.items.push(it)}
 for(const k of order)if(!first.items.some(i=>i.key===k)){const d=defs.find(x=>x.key===k);if(d)first.items.push({key:k,label:d.label,text:'',type:d.type,empty:true})}
 first.items.sort((x,y)=>(order.indexOf(x.key)+1||99)-(order.indexOf(y.key)+1||99));
 for(let i=groups.length-1;i>=0;i--)if(!groups[i].items.length)groups.splice(i,1);
 // «Campi aggiunti» (015), when the workspace has any and the record has a value.
 const extra=window.RadixCrmCustom?.group(ctx.subject,rec);if(extra)groups.push(extra);if(!groups.length)return null;
 const box=E('section',undefined,'crm-rec-details');box.setAttribute('aria-labelledby','crm-rec-det-title');
 const head=E('div',undefined,'crm-rec-head');const h=E('h3','Dettagli');h.id='crm-rec-det-title';head.append(h);
 if(a.writable(ctx.subject))head.append(B('Modifica',()=>a.edit(ctx.subject,rec)));
 box.append(head);
 const cols=E('div',undefined,'crm-rec-det-cols');
 for(const g of groups){const part=E('div',undefined,'crm-rec-det-group');part.dataset.section=g.id;part.append(E('h4',g.label));const dl=E('dl');
  for(const it of g.items){const dd=E('dd');dd.dataset.key=it.key;
   const target=it.ref&&(it.type==='company'?lists.companies:lists.contacts).find(r=>r.id===it.ref);
   if(it.empty){if(a.writable(ctx.subject)){const b=B('Aggiungi',()=>a.edit(ctx.subject,rec),'crm-rec-add');b.setAttribute('aria-label','Aggiungi · '+it.label);dd.append(b)}else dd.append(E('span','—','crm-rec-none'))}
   else if(target&&a.openCustomer){const b=B(it.text,()=>a.openCustomer(it.type==='company'?'companies':'contacts',target),'crm-rec-link');b.title='Apri la scheda · '+it.text;dd.append(b)}
   else if(it.key==='pec'||it.key==='email')dd.append(Object.assign(E('a',it.text),{href:'mailto:'+it.text}));
   else if(/^(phone|mobile)$/.test(it.key)&&it.text.replace(/\D/g,'').length>=6)dd.append(Object.assign(E('a',it.text),{href:'tel:'+it.text.replace(/[^\d+]/g,'')}));
   else if(it.type==='url'&&/^https?:\/\//i.test(it.text))dd.append(Object.assign(E('a',it.text.replace(/^https?:\/\//,'')),{href:it.text,target:'_blank',rel:'noopener noreferrer'}));
   else dd.textContent=it.text;
   dl.append(E('dt',it.label),dd)}
  part.append(dl);cols.append(part)}
 box.append(cols);return box;
}

// Opportunity: the deal at a glance (stage, value, close date, contact, company), with «Modifica».
function dealPanel(ctx){
 const a=app(),rec=recordOf(ctx);if(ctx.subject!=='opportunities'||!rec)return null;
 const of=e=>(ctx.rows||[]).filter(x=>x.entity===e).map(x=>x.record);
 const stage=a.rows('stages').find(s=>s.id===rec.stage_id),contact=of('contacts').find(c=>c.id===rec.contact_id),company=of('companies').find(c=>c.id===rec.company_id);
 const prob=rec.probability??(stage?stage.probability:null);
 const box=E('section',undefined,'crm-rec-details crm-rec-deal');box.setAttribute('aria-labelledby','crm-rec-deal-title');
 const head=E('div',undefined,'crm-rec-head');const h=E('h3','Opportunità');h.id='crm-rec-deal-title';head.append(h);
 if(a.writable('opportunities'))head.append(B('Modifica',()=>a.edit('opportunities',rec)));
 // «Crea preventivo» from the record too (the list row already has it): the quote opens with company, contact and deal set.
 if(!rec.outcome||rec.outcome==='open'){const q=E('a','Crea preventivo','crm-quote-link');q.href='/sales-vendite.html?opp='+encodeURIComponent(rec.id)+'#quotes/new';head.append(q)}
 box.append(head);
 const dl=E('dl');const row=(k,v)=>{if(v==null||v==='')return;const dd=E('dd');if(v instanceof Node)dd.append(v);else dd.textContent=String(v);dl.append(E('dt',k),dd)};
 row('Fase',stage?stage.title:'');row('Valore','€ '+(Number(rec.amount_cents||0)/100).toLocaleString('it-IT',{maximumFractionDigits:2}));
 row('Probabilità',prob==null?'':prob+'%');row('Chiusura prevista',rec.expected_close?new Date(rec.expected_close+'T00:00:00').toLocaleDateString('it-IT'):'');
 row('Esito',rec.outcome==='won'?'Vinta':rec.outcome==='lost'?'Persa'+(rec.lost_reason?' · '+rec.lost_reason:''):'Aperta');
 if(contact)row('Contatto',B(contact.name||'Contatto',()=>a.openCustomer('contacts',contact),'crm-rec-link'));
 if(company)row('Azienda',B(company.name||'Azienda',()=>a.openCustomer('companies',company),'crm-rec-link'));
 const cols=E('div',undefined,'crm-rec-det-cols');const part=E('div',undefined,'crm-rec-det-group');part.append(dl);cols.append(part);box.append(cols);return box;
}
/* ---------- Collegati, prossime attività e storia ---------- */
const initials=t=>String(t||'').trim().split(/\s+/).filter(w=>/^[\p{L}\p{N}]/u.test(w)).slice(0,2).map(w=>w[0].toUpperCase()).join('')||'·';
const dayText=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleDateString('it-IT',{day:'numeric',month:'short',year:'numeric',timeZone:(globalThis.RadixCrmDates?globalThis.RadixCrmDates.zone():'Europe/Rome')}):''};
const timeText=v=>{const d=new Date(v);if(!Number.isFinite(d.getTime()))return'';const t=d.toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit',timeZone:(globalThis.RadixCrmDates?globalThis.RadixCrmDates.zone():'Europe/Rome')});return t==='00:00'?'':t};
const euro=c=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(Number(c||0)/100);
// Names, titles and notes are the customer's words: the language layer leaves them as written.
const raw=(tag,text,cls)=>{const n=E(tag,text,cls);n.setAttribute('data-i18n-skip','');return n};
const others=(ctx,e)=>(ctx.rows||[]).filter(x=>x.entity===e&&x.record&&!(e===ctx.subject&&x.record.id===ctx.id)).map(x=>x.record);
function block(id,title,count){const box=E('section',undefined,'crm-rec-block crm-rec-'+id);const head=E('div',undefined,'crm-rec-head');const h=E('h3',title);h.id='crm-rec-'+id+'-title';box.setAttribute('aria-labelledby',h.id);head.append(h);if(count!=null)head.append(E('span',count,'crm-rec-count'));box.append(head);return box}
// A compact row that opens the record it names.
function rowLink(entity,rec,main,sub,side){const a=app(),b=E('button',undefined,'crm-rec-row');b.type='button';b.title='Apri la scheda · '+main;
 const av=E('span',entity==='opportunities'?'€':initials(main),'crm-rec-av');av.setAttribute('aria-hidden','true');const tx=E('span',undefined,'crm-rec-row-text');tx.append(raw('b',main));if(sub)tx.append(E('small',sub));b.append(av,tx);if(side)b.append(E('span',side,'crm-rec-row-side'));
 b.addEventListener('click',()=>a.openCustomer?.(entity,rec));return b}
function relatedPanel(ctx,entity){
 const a=app(),list=others(ctx,entity);
 const title={contacts:'Contatti',companies:'Azienda',opportunities:'Opportunità'}[entity];
 if(entity==='companies'&&!list.length)return null;
 const box=block('rel-'+entity,title,entity==='companies'?null:list.length);
 if(!list.length){box.append(E('p',entity==='contacts'?'Nessun contatto collegato a questa azienda.':'Nessuna opportunità collegata.','crm-rec-empty'));return box}
 const stage=id=>a.rows('stages').find(x=>x.id===id)?.title||'';
 for(const r of list.slice(0,8)){
  if(entity==='contacts')box.append(rowLink(entity,r,r.name||'Contatto',[r.role,r.email].filter(Boolean).join(' · ')));
  else if(entity==='companies')box.append(rowLink(entity,r,r.name||'Azienda',[r.industry,r.city].filter(Boolean).join(' · ')));
  else box.append(rowLink(entity,r,r.title||'Opportunità',r.outcome==='won'?'Vinta':r.outcome==='lost'?'Persa':stage(r.stage_id)||'Aperta',euro(r.amount_cents)))}
 if(list.length>8)box.append(E('p','e altri '+(list.length-8)+'.','crm-rec-empty'));
 return box}
// One click on the circle: the task is done (the normal update command, with its version), then the record reloads.
async function completeTask(ctx,t){const a=app();if(a.state.busy||!a.writable('tasks'))return;a.lock(true);a.error('');let ok=false;
 try{await a.api('tasks',{body:{workspace:a.state.workspace,entity:'tasks',action:'update',data:{id:t.id,version:t.version,status:'done'}}});ok=true}
 catch(e){a.error(e.message||'Attività non aggiornata: premi Aggiorna e riprova.')}finally{a.lock(false)}
 if(!ok)return;window.RadixCrmData?.reset?.();await a.refresh(false);await a.openCustomer?.(ctx.subject,{id:ctx.id,name:ctx.title});a.notice('Attività completata: «'+t.title+'».')}
function agendaPanel(ctx){
 const a=app(),open=others(ctx,'tasks').filter(t=>t.status!=='done').sort((x,y)=>String(x.due_at||'9999').localeCompare(String(y.due_at||'9999')));
 const box=block('agenda','Prossime attività',open.length);
 if(!open.length){box.append(E('p','Nessuna attività in programma. Creane una dalla linguetta «Attività» qui sopra.','crm-rec-empty'));return box}
 const ul=E('ul',undefined,'crm-rec-list');const member=id=>a.rows('members').find(m=>String(m.id)===String(id))?.name||'';
 for(const t of open.slice(0,10)){const li=E('li',undefined,'crm-rec-task');const late=t.due_at&&Date.parse(t.due_at)<Date.now();if(late)li.classList.add('late');
  if(a.writable('tasks')){const c=B('',()=>completeTask(ctx,t),'crm-rec-check');c.title='Segna come completata';c.setAttribute('aria-label','Segna come completata: '+t.title);li.append(c)}
  const tx=E('div',undefined,'crm-rec-item');tx.append(raw('b',t.title));const sub=E('small');
  if(t.due_at){if(late)sub.append(E('span','Scaduta','crm-rec-late'),document.createTextNode(' · '));sub.append(document.createTextNode([dayText(t.due_at),timeText(t.due_at)].filter(Boolean).join(', ')))}else sub.append(document.createTextNode('Senza scadenza'));
  const who=member(t.assignee_id);if(who)sub.append(document.createTextNode(' · '),raw('span',who));tx.append(sub);li.append(tx);ul.append(li)}
 box.append(ul);return box}
const KIND_ICON={email:['✉','Email'],call:['📞','Chiamata'],meeting:['👥','Riunione'],note:['📝','Nota'],linkedin:['in','LinkedIn']};
function historyPanel(ctx){
 const inter=others(ctx,'interactions').map(i=>({at:i.occurred_at,kind:i.kind,title:i.title,body:i.body,row:i}));
 const done=others(ctx,'tasks').filter(t=>t.status==='done').map(t=>({at:t.completed_at||t.updated_at||t.due_at,kind:'task',title:t.title,body:''}));
 const all=[...inter,...done].sort((x,y)=>String(y.at||'').localeCompare(String(x.at||'')));
 const box=block('history','Storia',all.length);
 if(!all.length){box.append(E('p','Ancora nessuna attività registrata. Registra qui sopra la prima email, chiamata o riunione: resta in questa storia.','crm-rec-empty'));return box}
 const ol=E('ol',undefined,'crm-rec-list crm-rec-timeline');
 for(const x of all.slice(0,30)){const li=E('li');const k=x.kind==='task'?['✓','Attività completata']:KIND_ICON[x.kind]||['•','Interazione'];
  const ic=E('span',k[0],'crm-rec-ico');ic.setAttribute('aria-hidden','true');const tx=E('div',undefined,'crm-rec-item');
  const top=E('p',undefined,'crm-rec-top');top.append(x.title?raw('b',x.title):E('b',k[1]),E('small',[k[1],dayText(x.at),timeText(x.at)].filter(Boolean).join(' · ')));tx.append(top);
  if(x.body)tx.append(raw('p',x.body,'crm-rec-body'));
  // «Bozza follow-up» on meetings and calls (sales/crm-follow-up.js), as on the interaction cards.
  if(x.row&&window.RadixCrmFollowUp?.mount)window.RadixCrmFollowUp.mount(tx,x.row);
  li.append(ic,tx);ol.append(li)}
 if(all.length>30)box.append(E('p','Mostrate le 30 più recenti.','crm-rec-empty'));
 box.append(ol);return box}
// The line under the name: what the record is, at a glance.
function subtitle(ctx){const rec=recordOf(ctx);if(!rec)return null;const a=app();
 const company=id=>others(ctx,'companies').find(c=>c.id===id)?.name||'';
 const parts=ctx.subject==='companies'?['Azienda',rec.industry,rec.city]:ctx.subject==='contacts'?['Contatto',rec.role,company(rec.company_id)]:['Opportunità',a.rows('stages').find(s=>s.id===rec.stage_id)?.title,company(rec.company_id)];
 const p=E('p',undefined,'crm-rec-sub');parts.filter(Boolean).forEach((t,i)=>{if(i)p.append(document.createTextNode(' · '));p.append(E('span',t))});return p}
// Left: who it is (details, linked records, AI summary). Right: what to do and what happened (composer, next tasks, history).
// Returns the entities it has shown, so sales.js does not list them again as cards.
function mount(panel,ctx){
 if(!app()||!ctx||!core.SUBJECT_LABEL[ctx.subject])return null;
 const wrap=E('div',undefined,'crm-rec');const side=E('div',undefined,'crm-rec-side'),main=E('div',undefined,'crm-rec-main');
 const sub=subtitle(ctx);if(sub)panel.append(sub);
 const det=detailsPanel(ctx)||dealPanel(ctx);if(det)side.append(det);
 if(ctx.subject==='companies')side.append(relatedPanel(ctx,'contacts'),relatedPanel(ctx,'opportunities'));
 if(ctx.subject==='contacts'){const co=relatedPanel(ctx,'companies');if(co)side.append(co);side.append(relatedPanel(ctx,'opportunities'))}
 if(!aiOff||summaries.has(keyOf(ctx)))side.append(summaryPanel(ctx));
 main.append(composerPanel(ctx),agendaPanel(ctx));
 // «Percorso commerciale»: activities on the contact before (and around) its opportunities (sales/crm-journey.js).
 const journey=window.RadixCrmJourney?.panel(ctx);if(journey)main.append(journey);
 main.append(historyPanel(ctx));
 wrap.append(side,main);panel.append(wrap);
 return ['companies','contacts','opportunities','tasks','interactions'];
}
window.RadixCrmRecord={mount};
})();
