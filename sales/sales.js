'use strict';
(() => {
const $ = id => document.getElementById(id);
// «Nuovo contatto» instead of «Crea · Contatti» on the create buttons and in the editor title.
const NEW={companies:'Nuova azienda',contacts:'Nuovo contatto',leads:'Nuovo lead',opportunities:'Nuova opportunità',tasks:'Nuova attività',interactions:'Nuova interazione',tickets:'Nuova richiesta',processes:'Nuovo processo',stages:'Nuova fase'};
const names = {dashboard:'Panoramica',companies:'Aziende',contacts:'Contatti',leads:'Lead',opportunities:'Opportunità',tasks:'Attività',interactions:'Interazioni',tickets:'Assistenza',members:'Membri',processes:'Processi',stages:'Fasi'};
const entities = Object.keys(names).filter(x => x !== 'dashboard');
// The last workspace chosen in the CRM, shared with the Sales pages (Lead Intelligence, Growth, LinkedIn): a convenience only.
const wsMemo={get(){try{return localStorage.getItem('radix.workspace')||''}catch{return ''}},set(v){try{if(v)localStorage.setItem('radix.workspace',v)}catch{}}};
// Interaction types as people read them (the stored value stays call/meeting/note/email).
const INTERACTION_KINDS={note:'Nota',call:'Telefonata',meeting:'Incontro',email:'Email registrata'};
const PAGE=500;// rows per list page (api/_sales.js caps at 500); «Carica altri» adds the next page
const state = {me:null,workspace:null,workspaces:[],rows:{},more:{},offset:{},errors:{},search:{},taskDue:'all',busy:false,ready:false,generation:0,page:PAGE};
let editing = null;
let customer = null;
const transitionKeys = new Map();
const ticketStatus={open:'Aperto',pending:'In attesa del cliente',resolved:'Risolto',closed:'Chiuso'},ticketChannel={email:'Email',phone:'Telefono',chat:'Chat',web:'Sito web',other:'Altro'};
function transitionKey(row,stage){const fingerprint=[state.workspace,row.id,row.version,stage.id].join(':');if(!transitionKeys.has(fingerprint))transitionKeys.set(fingerprint,crypto.randomUUID());return transitionKeys.get(fingerprint);}
const el = (tag, text, cls) => { const n=document.createElement(tag); if(text!==undefined)n.textContent=String(text); if(cls)n.className=cls; return n; };
const button = (text, fn, cls) => {const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;};
const title = row => row.name || row.title || row.id;
const rows = entity => state.rows[entity] || [];
// Date e ore in ora italiana (sales/crm-dates-core.js); senza il modulo resta il valore UTC dell'API.
const when = iso => window.RadixCrmDates?.label(iso) || iso || '';
const role = () => state.workspaces.find(w=>w.id===state.workspace)?.role;
const writable = entity => state.ready && !['members','customer360'].includes(entity) && (['processes','stages'].includes(entity)?['admin','owner'].includes(role()):['member','admin','owner'].includes(role()));
// Hook for sales/crm-tools.js (CSV, segments, GDPR, follow-up automation): same state and API, no second copy.
// Sales Orbis: «Scheda» instead of the RADIX name «Customer360».
const PRODUCT=!!window.RadixCrmProduct?.here?.(),C360=PRODUCT?'Apri scheda':'Customer360';
window.RadixSalesApp={state,mutate:(...a)=>mutate(...a),rows:e=>rows(e),api:(...a)=>api(...a),refresh:(...a)=>refresh(...a),role:()=>role(),writable:e=>writable(e),notice:m=>notice(m),error:m=>error(m),lock:v=>lock(v),title:r=>title(r),openCustomer:(...a)=>openCustomer(...a),edit:(e,r)=>openEditor(e,r),remove:(e,r)=>removeRecord(e,r),closeCustomer:()=>{if(customer&&!state.busy){customer=null;render();}},render:()=>{if(!state.busy)render();}};
function notice(message){$('status').textContent=message;}
function error(message){$('error').textContent=message || ''; $('error').hidden=!message;$('editor-error').textContent=message || '';$('editor-error').hidden=!message;}
function lock(value){state.busy=value;document.querySelectorAll('button, input, select, textarea').forEach(n=>{if(value){n.dataset.preDisabled=String(n.disabled);n.disabled=true;}else if(n.dataset.preDisabled!==undefined){n.disabled=n.dataset.preDisabled==='true';delete n.dataset.preDisabled;}});$('main').setAttribute('aria-busy',String(value));}
class ApiError extends Error { constructor(message,status=0){super(message);this.status=status;} }
function invalidateAccess(){
 state.generation++;state.ready=false;state.workspace=null;state.workspaces=[];state.rows={};state.more={};state.offset={};state.errors={};state.search={};state.taskDue='all';editing=null;customer=null;transitionKeys.clear();
 $('editor').close();$('editor-form').reset();$('editor-fields').replaceChildren();$('editor-title').textContent='';$('content').replaceChildren();renderWorkspace();
}
function current(generation){return generation===state.generation;}
async function api(entity, options={}) {
 const generation=state.generation;
 const query=new URLSearchParams({entity,offset:String(options.offset || 0)});
 if(options.subject)query.set('subject',options.subject);
 if(options.id)query.set('id',options.id);
 if(options.search!==undefined)query.set('search',options.search);
 if(options.due!==undefined)query.set('due',options.due);
 if(options.limit)query.set('limit',String(options.limit));
 if(state.workspace && entity!=='workspaces')query.set('workspace',state.workspace);
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);
 try{
  const response=await fetch('/api/sales'+(options.body?'':'?'+query),{method:options.body?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,...(options.body?{headers:{'Content-Type':'application/json','x-radix-sales':'1'},body:JSON.stringify(options.body)}:{})});
  let data;try{data=await response.json();}catch{data={};if(response.ok)throw new ApiError('Risposta server non valida ('+response.status+').',response.status);}
  if(!response.ok){if(current(generation) && [401,403].includes(response.status)){invalidateAccess();error('Accesso non disponibile. Accedi nuovamente o verifica la membership, poi premi Aggiorna.');}if(response.status===401)throw new ApiError('Sessione non autenticata o scaduta. Accedi alla piattaforma sullo stesso dominio, poi premi Aggiorna.',response.status);throw new ApiError(typeof data.error==='string'?data.error:data.error?.message || 'Richiesta rifiutata ('+response.status+').',response.status);}
  if(!options.body && !Array.isArray(data.rows))throw new Error('Risposta API priva di rows.');
  return data;
 }catch(e){if(e.name==='AbortError')throw new ApiError('Tempo di attesa scaduto. Se era un salvataggio, verifica i dati con Aggiorna prima di riprovare.');throw e;}finally{clearTimeout(timer);}
}
async function load(entity, append=false){
 const generation=state.generation;const offset=append?state.offset[entity]:0;
 try{const data=await api(entity,{offset,limit:PAGE,...(entity==='tasks'?{due:state.taskDue}:{}),...(state.search[entity]!==undefined?{search:state.search[entity]}:{})});if(!current(generation))return;state.rows[entity]=append?[...rows(entity),...data.rows.filter(r=>!rows(entity).some(old=>old.id===r.id))]:data.rows;state.offset[entity]=offset+data.rows.length;state.more[entity]=data.rows.length>0&&data.rows.length===(Number(data.limit)||100);delete state.errors[entity];ownWords(entity,data.rows);}
 catch(e){if(!current(generation))throw e;state.errors[entity]=e.message;if(!append){state.rows[entity]=[];state.more[entity]=false;}throw e;}
}
async function reload(){
 if(!state.workspace)return;
 const generation=++state.generation;
 state.ready=false;state.rows={};state.more={};state.offset={};state.errors={};customer=null;
 // The views that read through crm-data.js (Panoramica, tabelle) see the same fresh data: without this a saved
 // record left «Suggerimenti per oggi» and «Primi passi» as they were until Aggiorna or a reload of the page.
 window.RadixCrmData?.reset?.();
 const result=await Promise.allSettled(Object.keys(names).map(entity=>load(entity)));
 if(!current(generation))return;state.ready=result.every(r=>r.status==='fulfilled');render();
 if(!state.ready)error('Alcuni dati non sono disponibili. Scrittura disabilitata: premi Aggiorna per riprovare.');
}
// The workspace currency (Impostazioni › CRM › Valuta): remembered for this browser's pages (lib/radix-i18n.js); a change
// reloads once so every amount is shown with it. Best effort: without the setting the pages keep what they had.
// The trial is about to end, or has ended (api/_sales_plan.js trialState): one line above the page, with the way out.
function trialNotice(t){
 const old=document.getElementById('crm-trial');if(old)old.remove();
 if(!t||!t.ends)return;
 // Before the last five days: one quiet line with the last day, so the end of the trial is always in sight.
 if(!t.expired&&t.daysLeft>5){const day=new Date(t.ends).toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric'});
  const q=el('aside',undefined,'crm-trial crm-trial-soft');q.id='crm-trial';q.setAttribute('role','note');q.append(el('span','Prova gratuita: finisce il '+day+', restano '+t.daysLeft+' giorni.'),' ');
  const l=el('a','Vedi i piani');l.href='/impostazioni.html?area=sales#piano';q.append(l);const c0=$('content');if(c0&&c0.parentNode)c0.parentNode.insertBefore(q,c0);return}
 const box=el('aside',undefined,'panel crm-trial');box.id='crm-trial';box.setAttribute('role','status');
 box.append(el('strong',t.expired?'La prova è finita: il CRM è in sola lettura.':t.daysLeft===1?'Ultimo giorno di prova.':'La prova finisce tra '+t.daysLeft+' giorni.'),' ');
 const a=el('a','Scegli un piano');a.href='/impostazioni.html?area=sales#piano';box.append(a);
 const c=$('content');if(c&&c.parentNode)c.parentNode.insertBefore(box,c);
}
async function syncCurrency(){
 const I=window.RadixI18n;if(!I||!I.saveWsCurrency||!state.workspace)return;
 try{const d=await api('workspace_settings');const code=d&&d.settings&&d.settings.currency;
  // Sales Orbis plan (api/_sales_plan.js), for the menu of every Sales page (sales/sales-nav.js).
  trialNotice(d&&d.settings&&d.settings.trial);
  // First access of the owner on Sales Orbis: three short questions, once per workspace (sales/crm-welcome.js).
  window.RadixCrmWelcome?.offer(d&&d.settings);
  // No AI key on the server: the Copilota button says «non attivo» (sales/crm-copilot.js reads html[data-ai]).
  if(d&&d.settings&&d.settings.ai_off)document.documentElement.setAttribute('data-ai','off');else document.documentElement.removeAttribute('data-ai');
  const plan=d&&d.settings&&d.settings.plan;if(plan){try{localStorage.setItem('rx-ws-plan',plan)}catch{}window.dispatchEvent(new CustomEvent('rx-ws-plan',{detail:plan}))}
  if(!code)return;
  let before=null;try{before=localStorage.getItem(I.WS_KEY)}catch{}
  if(before!==code&&I.saveWsCurrency(window,code)&&(before||code!=='EUR'))location.reload();}catch{}
}
async function refresh(memberships=true){
 if(state.busy)return;lock(true);error('');notice('Caricamento dal server…');
 try{
  if(memberships&&state.me===null){try{const r=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});const d=r.ok?await r.json():null;state.me=Number.isInteger(d?.user?.id)?d.user.id:0;}catch{state.me=0;}}
  if(memberships){const generation=state.generation;const result=await api('workspaces');if(!current(generation))return;state.workspaces=result.rows;if(!result.rows.some(w=>w.id===state.workspace)){const kept=wsMemo.get();state.workspace=(result.rows.find(w=>w.id===kept)||result.rows[0])?.id || null;}}
  wsMemo.set(state.workspace);
  renderWorkspace();
  if(!state.workspace){state.ready=false;state.rows={};$('content').replaceChildren();$('membership').textContent='Nessun workspace disponibile. Chiedi a un amministratore di assegnarti una membership. Nessun workspace viene creato automaticamente.';notice('Nessun dato da mostrare.');return;}
  await reload();notice(state.ready?'Dati aggiornati dal server.':'Caricamento parziale.');
  syncCurrency();
 }catch(e){state.ready=false;state.rows={};$('content').replaceChildren();error(e.message);notice('Caricamento non riuscito.');}
 finally{lock(false);$('workspace').disabled=!state.workspaces.length;}
}
function renderWorkspace(){const select=$('workspace');select.replaceChildren();if(!state.workspaces.length){const o=el('option','Nessuna appartenenza');o.value='';select.append(o);}state.workspaces.forEach(w=>{const o=el('option',w.name+' · '+w.role);o.value=w.id;select.append(o);});select.value=state.workspace || '';select.disabled=state.busy || !state.workspaces.length;if(state.busy)select.dataset.preDisabled=String(!state.workspaces.length);const m=$('membership');m.textContent='Ruolo: '+(role() || 'non disponibile')+(role()==='viewer'?' · Sola lettura.':'');m.hidden=!!state.workspaces.length&&role()!=='viewer';}
function selectControl(labelText, choices, value){const wrap=el('div');const label=el('label',labelText);const select=el('select');choices.forEach(([v,t])=>{const o=el('option',t);o.value=v;select.append(o);});select.value=value == null ? '' : String(value);label.append(select);wrap.append(label);return {wrap,select};}
function relation(entity,id){return rows(entity).find(r=>r.id===id)?title(rows(entity).find(r=>r.id===id)):id?'Riferimento non caricato':'Non assegnato';}
function card(entity,row,readonly=false){
 const c=el('article',undefined,'card');const h3=el('h3',title(row));c.append(h3);
 if(entity==='opportunities'&&!readonly&&window.RadixDealFlow){const open=()=>window.RadixDealFlow.openDetail({workspace:state.workspace,deal:row,stages:rows('stages'),canWrite:writable('opportunities'),assignee:state.me||null,say:error,onDone:async m=>{await reload();if(m)notice(m)}});h3.classList.add('deal-open');h3.tabIndex=0;h3.setAttribute('role','button');h3.title='Apri il dettaglio';h3.addEventListener('click',open);h3.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});}
 if(entity==='contacts'&&row.role)c.append(el('p',row.role,'muted'));
 if(row.company_id)c.append(el('p','Azienda: '+relation('companies',row.company_id),'muted'));
 if(['contacts','companies'].includes(entity)){const reach=[row.email,row.phone,entity==='companies'?row.city:null].filter(Boolean).join(' · ');if(reach)c.append(el('p',reach,'muted'));if(entity==='companies'&&row.website)c.append(el('p',row.website,'muted'));if(entity==='contacts')c.append(el('p',row.marketing_consent?'Consenso marketing registrato'+(row.consent_at?' il '+row.consent_at.slice(0,10):''):'Nessun consenso marketing','muted'));}
 if(entity==='opportunities'&&row.outcome&&row.outcome!=='open')c.append(el('p',row.outcome==='won'?'Vinta'+(row.closed_at?' il '+row.closed_at.slice(0,10):''):'Persa'+(row.lost_reason?' · '+row.lost_reason:''),'outcome outcome-'+row.outcome));
 if(entity==='opportunities'&&(row.probability!=null||stageProbability(row)!=null))c.append(el('p','Probabilità: '+(row.probability??stageProbability(row))+'%'+(row.probability==null?' (dalla fase)':''),'muted'));
 if(entity==='opportunities')c.append(el('p','Valore: € '+new Intl.NumberFormat('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(row.amount_cents || 0)/100)));
 if(entity==='opportunities'){const q=el('a','Crea preventivo','crm-quote-link');q.href='/sales-vendite.html?opp='+encodeURIComponent(row.id)+'#quotes/new';c.append(q);}
 if(entity==='opportunities')c.append(el('p','Responsabile: '+relation('members',row.owner_id)+' · Chiusura prevista: '+(row.expected_close ? (window.RadixCrmDates?.dateLabel(row.expected_close)||row.expected_close) : 'non impostata')));
 if(entity==='processes')c.append(el('p','Tipo: '+({opportunity:'Opportunità',task:'Attività'}[row.kind]||row.kind)));
 if(entity==='stages')c.append(el('p',relation('processes',row.process_id)+' · Posizione '+row.position+' · Attività automatica: '+(row.task_title || 'nessuna')));
 if(!readonly && ((entity==='opportunities'&&(!row.outcome||row.outcome==='open')) || (entity==='tasks' && row.process_id))){
  const stageRows=rows('stages').filter(s=>s.process_id===row.process_id).sort((a,b)=>a.position-b.position);
  const options=[['', 'Seleziona fase'],...stageRows.map(s=>[s.id,s.title])];
  if(row.stage_id && !stageRows.some(s=>s.id===row.stage_id))options.push([row.stage_id,'Fase corrente non caricata']);
  const control=selectControl('Fase di '+title(row),options,row.stage_id);control.select.disabled=!writable(entity);
  const move=button('Conferma cambio fase',async()=>{const stage=stageRows.find(s=>s.id===control.select.value);if(!stage || stage.id===row.stage_id)return;if(entity==='opportunities'&&window.RadixDealFlow){if(state.busy)return;lock(true);try{await window.RadixDealFlow.moveDeal({workspace:state.workspace,deal:row,stage,stages:stageRows,canWrite:writable(entity),assignee:state.me||null,say:error,onDone:async m=>{await reload();if(m)notice(m)}})}finally{lock(false)}return;}if(entity==='tasks'){await mutate(entity,'update',{id:row.id,version:row.version,process_id:row.process_id,stage_id:stage.id},'Confermare il cambio fase?');return;}if(!globalThis.crypto?.randomUUID){error('Cambio fase non disponibile: apri la pagina in HTTPS.');return;}await mutate(entity,'transition',{id:row.id,version:row.version,stage_id:stage.id,key:transitionKey(row,stage)},'Spostare «'+title(row)+'» in «'+stage.title+'»?'+(stage.task_title?' Verrà creata l’attività «'+stage.task_title+'».':''));});move.disabled=!writable(entity);c.append(control.wrap,move);
 }
 if(entity==='tasks' && !readonly){
  const control=selectControl('Stato di '+title(row),[['todo','Da svolgere'],['doing','In corso'],['done','Completata']],row.status);control.select.disabled=!writable(entity);
  const save=button('Conferma stato',()=>{if(control.select.value!==row.status)mutate(entity,'update',{id:row.id,version:row.version,status:control.select.value},'Aggiornare lo stato di «'+title(row)+'»?');});save.disabled=!writable(entity);c.append(control.wrap,save);
  if(row.process_id)c.append(el('p',relation('processes',row.process_id)+' · '+relation('stages',row.stage_id),'muted'));
 }
 if(row.contact_id)c.append(el('p','Contatto: '+relation('contacts',row.contact_id),'muted'));
 if(row.opportunity_id)c.append(el('p','Opportunità: '+relation('opportunities',row.opportunity_id),'muted'));
 if(entity==='members')c.append(...memberControls(row,readonly));
 if(entity==='tasks' && readonly)c.append(el('p','Stato: '+({todo:'da fare',doing:'in corso',done:'fatta'}[row.status]||row.status)+(row.stage_id?' · Fase: '+relation('stages',row.stage_id):'')));
 if(entity==='opportunities' && readonly)c.append(el('p','Fase: '+relation('stages',row.stage_id)));
 if(entity==='tasks')c.append(el('p','Assegnatario: '+relation('members',row.assignee_id)+' · Priorità: '+({low:'bassa',normal:'normale',high:'alta',urgent:'urgente'}[row.priority||'normal']||row.priority)+' · Scadenza: '+(row.due_at ? when(row.due_at) : 'nessuna')));
 if(entity==='stages' && row.task_title)c.append(el('p','Regole esplicite: '+relation('members',row.task_assignee_id)+' · '+(row.task_priority || 'non impostata')+' · Giorni: '+(row.task_due_days ?? 'non impostati')));
 if(entity==='interactions'){c.append(el('p','Tipo: '+(INTERACTION_KINDS[row.kind]||row.kind)+' · Data: '+when(row.occurred_at)+(row.created_by?' · Registrata da '+relation('members',row.created_by):'')));if(row.body)c.append(el('p',row.body,'interaction-body'));}
 if(entity==='tickets'){
  c.append(el('p',(ticketStatus[row.status]||row.status)+' · Priorità: '+({low:'bassa',normal:'normale',high:'alta',urgent:'urgente'}[row.priority]||row.priority)+' · Canale: '+(ticketChannel[row.channel]||row.channel),'ticket-state ticket-'+row.status));
  c.append(el('p','Assegnato a: '+relation('members',row.assignee_id)+' · Scadenza: '+(row.due_at?when(row.due_at):'nessuna')+(row.resolved_at?' · Risolto il '+(window.RadixCrmDates?.dayLabel(row.resolved_at)||row.resolved_at.slice(0,10)):''),'muted'));
  if(row.body)c.append(el('p',row.body,'interaction-body'));if(row.resolution)c.append(el('p','Soluzione: '+row.resolution,'muted'));
  if(!readonly){const control=selectControl('Stato di '+title(row),Object.entries(ticketStatus),row.status);control.select.disabled=!writable(entity);
   const save=button('Conferma stato',()=>{if(control.select.value!==row.status)mutate(entity,'update',{id:row.id,version:row.version,status:control.select.value},'Portare «'+title(row)+'» in «'+ticketStatus[control.select.value]+'»?');});save.disabled=!writable(entity);c.append(control.wrap,save);}
 }
 if(!readonly && ['companies','contacts','opportunities'].includes(entity))c.append(button(C360,()=>openCustomer(entity,row)));
 if(!readonly && writable(entity)){const a=el('div',undefined,'actions');a.append(button('Modifica',()=>openEditor(entity,row)),button('Elimina',()=>removeRecord(entity,row),'danger'));c.append(a);}
 window.RadixCrmTools?.card(entity,row,c,readonly);
 return c;
}
// The one delete of a record, shared by the cards and the list views (sales/crm-list.js).
function removeRecord(entity,row){return mutate(entity,'delete',{id:row.id,version:row.version},'Eliminare definitivamente «'+title(row)+'»? I collegamenti potrebbero impedire l’eliminazione.');}
async function searchRecords(entity,value){
 if(state.busy || !state.workspace || !['companies','contacts'].includes(entity))return;
 if(value.length>200 || /[\u0000-\u001f\u007f]/.test(value)){error('Ricerca non valida: massimo 200 caratteri, senza caratteri di controllo.');return;}
 const generation=state.generation;state.search[entity]=value.trim();lock(true);error('');notice('Ricerca sul server…');
 try{await load(entity);if(current(generation))notice('Ricerca completata.');}
 catch(e){if(current(generation))error(e.message);}
 finally{if(current(generation))render();lock(false);if(current(generation))document.getElementById('search-'+entity)?.focus();}
}
function searchControl(entity){
 const form=el('form',undefined,'name-search');const label=el('label','Cerca per nome · '+names[entity]);const input=el('input');
 input.id='search-'+entity;input.type='search';input.maxLength=200;input.value=state.search[entity] || '';label.append(input);
 const submit=el('button','Cerca');submit.type='submit';
 form.addEventListener('submit',event=>{event.preventDefault();return searchRecords(entity,input.value);});
 form.append(label,submit,button('Azzera ricerca',()=>searchRecords(entity,'')));
 return form;
}
function taskDueControl(){
 const control=selectControl('Scadenza attività / follow-up',[['all','Tutte (incluse completate)'],['overdue','Scadute aperte'],['upcoming','Prossime 168 ore · aperte'],['unscheduled','Senza scadenza · aperte']],state.taskDue);
 control.select.addEventListener('change',async()=>{
  if(state.busy || !state.workspace || !['all','overdue','upcoming','unscheduled'].includes(control.select.value))return;
  const generation=state.generation;state.taskDue=control.select.value;lock(true);error('');notice('Filtro scadenze sul server…');
  try{await load('tasks');if(current(generation))notice('Filtro scadenze aggiornato.');}
  catch(e){if(current(generation))error(e.message);}
  finally{if(current(generation))render();lock(false);}
 });
 const box=el('div');box.append(control.wrap,el('p','Filtro su tutte le attività del workspace prima della paginazione. Ora del server; prossime = da adesso incluso a 168 ore escluse. Nessun invio automatico.','muted'));return box;
}
const stageProbability=row=>rows('stages').find(s=>s.id===row.stage_id)?.probability??null;
const ROLE_NAMES={owner:'Owner',admin:'Admin',member:'Membro',viewer:'Sola lettura'};
// Owners/admins manage members; only an owner grants owner/admin (the server enforces the same rules).
// Members are added, changed and removed in Impostazioni › Workspace e membri (impostazioni.html#membri): the CRM only lists them.
function memberControls(row){
 return [el('p','Ruolo: '+(ROLE_NAMES[row.role]||row.role)+(row.id===state.me?' · tu':''),'muted')];
}
// In-app reminder: my open tasks that are overdue or due within 24 hours.
// What the workspace wrote (titles, names, notes) is shown as written in every language (lib/radix-i18n.js own()).
const OWN_FIELDS={tasks:['title','description'],opportunities:['title','notes'],interactions:['title','body'],companies:['name','notes'],contacts:['name','notes'],tickets:['title','description'],leads:['title','name','notes']};
function ownWords(entity,list){const f=OWN_FIELDS[entity],I=window.RadixI18n;if(!f||!I||!I.own)return;const out=[];for(const r of list||[])for(const k of f)if(r&&r[k])out.push(String(r[k]));I.own(out)}
function reminderPanel(){
 if(!state.me)return null;const now=Date.now(),soon=now+864e5;
 const mine=rows('tasks').filter(t=>t.assignee_id===state.me&&t.status!=='done'&&t.due_at);
 const late=mine.filter(t=>Date.parse(t.due_at)<now),due=mine.filter(t=>{const d=Date.parse(t.due_at);return d>=now&&d<soon;});
 if(!late.length&&!due.length)return null;
 const box=el('aside',undefined,'panel reminder');box.setAttribute('role','status');
 box.append(el('strong','Promemoria'),el('p',[late.length?late.length+(late.length===1?' attività scaduta':' attività scadute'):'',due.length?due.length+' in scadenza entro 24 ore':''].filter(Boolean).join(' · ')));
 const list=el('ul');[...late,...due].slice(0,5).forEach(t=>{const li=el('li'),own=el('span',title(t));own.setAttribute('data-i18n-skip','');li.append(own,' · '+when(t.due_at));list.append(li);});box.append(list);
 const a=el('a','Apri le attività');a.href='#tasks';box.append(a);return box;
}
function render(){
 const root=$('content');root.replaceChildren();if(!state.workspace)return;
 // The lists follow the header «Dipartimento» (sales/crm-division.js); state.rows and the lookups of the cards stay whole.
 const shown=entity=>window.RadixCrmDivision?window.RadixCrmDivision.rows(entity,rows(entity),state.rows):rows(entity);
 if(customer)root.append(customerPanel());
 const reminder=reminderPanel();if(reminder)root.append(reminder);
 for(const [entity,label] of Object.entries(names)){
  const section=el('section',undefined,'panel');section.id=entity;const heading=el('div',undefined,'row');heading.append(el('h2',label));
  if(entity!=='dashboard' && writable(entity))heading.append(button(NEW[entity]||'Crea · '+label,()=>openEditor(entity), 'primary'));section.append(heading);
  if(entity==='members'&&state.ready&&['owner','admin'].includes(role())){const a=el('a','Aggiungi membri e cambia ruoli in Impostazioni','crm-mb-link');a.href='/impostazioni.html?area=sales#membri';section.append(a)}
  if(['companies','contacts'].includes(entity))section.append(searchControl(entity));
  if(entity==='tasks')section.append(taskDueControl());
  if(state.search[entity])section.append(el('p','Filtro nome attivo: '+state.search[entity]+' · ricerca su tutte le anagrafiche del workspace, prima della paginazione.','muted'));
  if(state.errors[entity])section.append(el('p',state.errors[entity],'notice'));
  if(entity==='dashboard'){
   const stats=rows(entity)[0];if(stats){const metrics=el('div',undefined,'metrics');for(const key of ['companies','contacts','leads','opportunities','tasks','open_amount_cents']){const box=el('div',undefined,'metric');box.append(el('span',names[key] || 'Valore pipeline · valuta workspace'),el('strong',key==='open_amount_cents'?new Intl.NumberFormat('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(stats[key] || 0)/100):stats[key] ?? '—'));metrics.append(box);}section.append(metrics);}else section.append(el('p','Indicatori server non disponibili.','muted'));
  }else{
   if(state.more[entity])section.append(el('p','Mostrati i primi '+rows(entity).length+': «Carica altri» qui sotto aggiunge i successivi.','muted'));
   if(entity==='tickets'){
    const board=el('div',undefined,'board');board.setAttribute('aria-label','Assistenza · ticket per stato');
    Object.entries(ticketStatus).forEach(([status,name])=>{const col=el('div',undefined,'column');const items=shown(entity).filter(r=>r.status===status);col.append(el('h3',name+' — '+items.length));items.forEach(r=>col.append(card(entity,r)));if(!items.length)col.append(el('p','Nessun ticket.','muted'));board.append(col);});section.append(board);
   }else if(entity==='opportunities' || entity==='tasks'){
    const board=el('div',undefined,'board');board.setAttribute('aria-label',label+' · vista kanban');
    const kind=entity==='tasks'?'task':'opportunity';
    const groups=rows('processes').filter(p=>p.kind===kind).flatMap(p=>rows('stages').filter(s=>s.process_id===p.id).sort((a,b)=>a.position-b.position).map(s=>({name:title(p)+' / '+s.title,matches:r=>r.process_id===p.id && r.stage_id===s.id})));
    const configured=[...groups];
    if(entity==='tasks')groups.push({name:'Senza processo',matches:r=>!r.process_id && !r.stage_id});
    const open=r=>entity!=='opportunities'||!r.outcome||r.outcome==='open';
    groups.forEach(g=>{const m=g.matches;g.matches=r=>open(r)&&m(r);});
    groups.push({name:'Fase non assegnata / non caricata',matches:r=>open(r)&&!configured.some(g=>g.matches(r)) && !(entity==='tasks' && !r.process_id && !r.stage_id)});
    if(entity==='opportunities')groups.push({name:'Vinte',matches:r=>r.outcome==='won'},{name:'Perse',matches:r=>r.outcome==='lost'});
    groups.forEach(({name,matches})=>{const col=el('div',undefined,'column');const items=shown(entity).filter(matches);col.append(el('h3',name+' — '+items.length));items.forEach(r=>col.append(card(entity,r)));if(!items.length)col.append(el('p','Nessun record caricato.','muted'));board.append(col);});section.append(board);
   }else if(entity==='leads'&&window.RadixCrmLeads?.section(section)){/* lead view: sales/crm-leads.js */}
   else shown(entity).forEach(r=>section.append(card(entity,r)));
   window.RadixCrmTools?.section(entity,section);window.RadixCrmImportDeals?.section(entity,section);
   if(!rows(entity).length)section.append(el('p',state.errors[entity]?'Dati non disponibili: riprova la ricerca o premi Aggiorna.':state.search[entity]?'Nessun risultato per la ricerca.':'Nessun record caricato. Nessun dato dimostrativo.','muted'));
   else if(!shown(entity).length)section.append(el('p','Nessun record in questo dipartimento.','muted'));
   if(state.more[entity])section.append(button('Carica altri · '+label,async()=>{if(state.busy)return;lock(true);error('');notice('Caricamento pagina…');try{await load(entity,true);render();notice('Pagina caricata.');}catch(e){error(e.message);}finally{lock(false);}}));
  }
  root.append(section);
 }
 // New controls created while a request is pending must remain locked until completion.
 if(state.busy)document.querySelectorAll('#content button,#content select,#content input').forEach(n=>{n.dataset.preDisabled=String(n.disabled);n.disabled=true;});
}
function validUTC(value){
 const match=/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d{1,3})?Z$/.exec(value);
 if(!match||value.startsWith('0000-'))return false;const date=new Date(value);return Number.isFinite(date.getTime()) && date.toISOString().slice(0,19)===match[1]+'T'+match[2];
}
async function openCustomer(subject,row){
 if(state.busy || !state.workspace)return;
 customer={subject,id:row.id,title:title(row),rows:[],offset:0,more:false,error:''};await loadCustomer();$('customer360')?.focus();
}
async function loadCustomer(append=false){
 if(state.busy || !customer)return;
 const selected=customer,generation=state.generation;lock(true);error('');
 try{
  const data=await api('customer360',{subject:selected.subject,id:selected.id,offset:append?selected.offset:0});
  if(!current(generation) || customer!==selected)return;
  selected.rows=append?[...selected.rows,...data.rows]:data.rows;selected.offset=(append?selected.offset:0)+data.rows.length;selected.more=data.rows.length===100;selected.error='';
 }catch(e){if(current(generation) && customer===selected)selected.error=e.message;}
 finally{if(current(generation) && customer===selected)render();lock(false);}
}
function customerPanel(){
 const panel=el('section',undefined,'panel customer360');panel.id='customer360';panel.tabIndex=-1;
 const heading=el('div',undefined,'row');const h2=el('h2',(PRODUCT?'':'Customer360 · ')+customer.title);
 // Sales Orbis: the record is a page of its own; «‹ Aziende» goes back to the list it was opened from.
 const back=button(PRODUCT?(names[customer.subject]||'Elenco'):'Chiudi Customer360',()=>{if(!state.busy){customer=null;render();}},PRODUCT?'crm-rec-back':undefined);
 if(PRODUCT){panel.classList.add('crm-rec-page');back.title='Chiudi scheda';heading.append(back,h2)}else heading.append(h2,back);panel.append(heading);
 if(customer.error)panel.append(el('p',customer.error,'notice'),button(PRODUCT?'Riprova':'Riprova Customer360',()=>loadCustomer(customer.offset>0)));
 // Riepilogo AI and the activity composer for this record (sales/crm-record.js).
 const shown=(customer.rows.length&&window.RadixCrmRecord?.mount(panel,{subject:customer.subject,id:customer.id,title:customer.title,rows:customer.rows}))||[];
 customer.rows.filter(item=>!shown.includes(item.entity)).forEach(item=>{const group=el('div');group.append(el('h3',names[item.entity] || item.entity),card(item.entity,item.record,true));panel.append(group);});
 if(!customer.rows.length && !customer.error)panel.append(el('p','Nessun record restituito.','muted'));
 if(customer.more)panel.append(button(PRODUCT?'Carica altri 100':'Carica altri 100 · Customer360',()=>loadCustomer(true)));
 return panel;
}
async function mutate(entity,action,data,confirmation){
 if(state.busy || !writable(entity))return false;if(confirmation&&!window.confirm(confirmation))return false;
 lock(true);error('');notice('Salvataggio sul server…');let saved=false;
 const generation=state.generation;
 try{await api(entity,{body:{workspace:state.workspace,entity,action,data}});if(!current(generation))return;saved=true;$('editor').close();await reload();notice(state.ready?'Modifica confermata dal server.':'Modifica salvata; ricaricamento parziale.');}
 catch(e){const advice=[401,403].includes(e.status)?' Accesso invalidato: verifica sessione e membership, poi premi Aggiorna.':e.status===409?' Conflitto: premi Aggiorna prima di modificare nuovamente.':' Verifica con Aggiorna prima di ripetere una richiesta incerta.';error(e.message+(saved?' La modifica è stata salvata.':advice));notice('Operazione non completata o da verificare.');}
 finally{lock(false);}
 return saved;
}
// Aziende e Contatti as in Salesforce: «Informazioni», addresses, «Dati fiscali», «Altro», each a
// section that folds (closed on a phone except the first). Fields from sales/crm-fields-core.js.
function recordSections(entity,row,host,references,selectControl){
 const RF=window.RadixCrmFields;const wide=!window.matchMedia||window.matchMedia('(min-width: 700px)').matches;
 // Archive without migration 011: rows come back without the added keys, so those fields stay read-only.
 const loaded=rows(entity),missing=loaded.length>0&&!loaded.some(r=>RF.supported(entity,r));
 if(missing)host.append(el('p','Questo archivio non ha ancora i campi aggiuntivi (ragione sociale, indirizzi, dati fiscali…): arrivano con la migrazione sales 011, da approvare. Gli altri campi si salvano normalmente.','notice rf-missing'));
 const inputs={};
 RF.SECTIONS[entity].forEach((sec,i)=>{
  const box=el('details',undefined,'rf-sec');box.dataset.section=sec.id;box.open=wide||i===0;
  const sum=el('summary');const count=el('small',undefined,'rf-count');sum.append(el('span',sec.label),count);box.append(sum);
  const grid=el('div',undefined,'rf-grid');box.append(grid);
  for(const fd of sec.fields){
   const value=RF.formValue(entity,fd.key,row);let control,wrap;
   if(['select','choice','member','company','contact'].includes(fd.type)){
    let choices=['select','choice'].includes(fd.type)?[['','Non impostato'],...fd.options]:references(fd.type==='member'?'members':fd.type==='company'?'companies':'contacts',row?.[fd.key]);
    // Settore / Ruolo written before the list: kept as an option until a voice is picked.
    if(fd.type==='choice'&&value&&!fd.options.some(([v])=>v===value))choices=[...choices,[value,value+' (da scegliere nell’elenco)']];
    if(row&&((fd.type==='company'&&entity==='companies')||(fd.type==='contact'&&entity==='contacts')))choices=choices.filter(([v])=>v!==row.id);
    const c=selectControl(fd.label,choices,value);control=c.select;wrap=c.wrap;
   }else{
    wrap=el('div');const l=el('label',fd.label);
    if(fd.type==='area'){control=el('textarea');control.rows=3;wrap.className='rf-full';}
    else{control=el('input');control.type={email:'email',url:'url',tel:'tel',date:'date',int:'number'}[fd.type]||'text';
     if(fd.type==='int'){control.min='0';control.step='1';control.max='10000000';control.inputMode='numeric';}
     if(fd.type==='money'){control.inputMode='decimal';control.placeholder='Es. 1.250.000';}
     if(fd.type==='date'){control.min='1900-01-01';control.max=new Date().toISOString().slice(0,10);}
     if(fd.type==='url')control.placeholder='https://';
     if(['vat','taxcode','sdi'].includes(fd.type)){control.autocapitalize='characters';control.spellcheck=false;}}
    if(fd.max)control.maxLength=fd.max;control.value=value;l.append(control);wrap.append(l);
    // «Dipartimento»: suggestions from the values already used on companies and contacts.
    if(fd.suggest){const dl=el('datalist');dl.id='rf-dl-'+entity+'-'+fd.key;for(const v of [...new Set([...rows('companies'),...rows('contacts')].map(r=>String(r?.[fd.key]??'').trim()).filter(Boolean))].sort((x,y)=>x.localeCompare(y,'it'))){const o=el('option');o.value=v;dl.append(o);}control.setAttribute('list',dl.id);wrap.append(dl);}
   }
   control.name=fd.key;if(fd.added&&missing){control.disabled=true;control.dataset.rfMissing='1';}
   if(fd.hint)wrap.append(el('small',fd.hint,'rf-hint'));
   if(['street'].some(x=>fd.key.endsWith(x)))wrap.classList.add('rf-full');
   grid.append(wrap);inputs[fd.key]=control;
  }
  if(sec.id==='shipping')grid.prepend(Object.assign(button('Copia l’indirizzo di fatturazione',()=>{for(const k of ['street','zip','city','province','country']){const from=inputs['billing_'+k],to=inputs['shipping_'+k];if(from&&to&&!to.disabled)to.value=from.value;}update();},'rf-copy'),{title:'Riempie i campi qui sotto con quelli dell’indirizzo di fatturazione'}));
  const update=()=>{const n=sec.fields.filter(fd=>inputs[fd.key]&&String(inputs[fd.key].value||'').trim()).length;count.textContent=n?n+(n===1?' compilato':' compilati'):'';};
  box.addEventListener('input',update);box.addEventListener('change',update);update();
  host.append(box);
 });
 // «Aggiungi campo» (015): fields of the whole workspace, after the fixed sections.
 if(window.RadixCrmCustom&&!missing)window.RadixCrmCustom.section(entity,row,host);
 // A contact takes the Dipartimento of its company when the field is still empty.
 if(entity==='contacts'&&inputs.company_id&&inputs.division&&!inputs.division.disabled)inputs.company_id.addEventListener('change',()=>{if(String(inputs.division.value||'').trim())return;const co=rows('companies').find(c=>c.id===inputs.company_id.value);if(co?.division){inputs.division.value=co.division;inputs.division.dispatchEvent(new Event('input',{bubbles:true}));}});
 if(entity==='contacts'){const name=host.querySelector('input[name="name"]'),hint=()=>{if(name)name.placeholder=RF.displayName(inputs.first_name?.value,inputs.last_name?.value)||'Vuoto = Nome e Cognome';};
  for(const k of ['first_name','last_name'])inputs[k]?.addEventListener('input',hint);hint();}
}
// «+ Nuova azienda» / «+ Nuovo contatto» under the Azienda / Contatto list of the editor: a name and «Crea», then the new
// record is chosen in the list. A name already in the CRM (crm-quick-core.js) is chosen instead of creating a duplicate.
function quickAdd(select,entity,fields){
 const Q=window.RadixCrmQuick,wrap=select?.parentElement?.parentElement;if(!Q||!wrap||!writable(entity))return;
 const company=entity==='companies',box=el('div',undefined,'quick-add'),form=el('div',undefined,'quick-add-form'),msg=el('small',undefined,'quick-add-msg'),input=el('input');
 input.maxLength=200;input.placeholder=company?'Nome della nuova azienda':'Nome e cognome del nuovo contatto';input.setAttribute('aria-label',input.placeholder);form.hidden=true;
 const choose=row=>{if(![...select.querySelectorAll('option')].some(o=>o.value===row.id)){const o=el('option',title(row));o.value=row.id;select.append(o);}select.value=row.id;select.dispatchEvent(new Event('change',{bubbles:true}));};
 const close=()=>{form.hidden=true;open.hidden=false;input.value='';};
 let saving=false;
 const create=button('Crea',async()=>{
  const name=input.value.replace(/\s+/g,' ').trim();if(!name){msg.textContent=company?'Scrivi il nome dell’azienda.':'Scrivi il nome del contatto.';input.focus();return;}if(saving)return;
  const companyId=company?null:[...fields.querySelectorAll('select')].find(n=>n.name==='company_id')?.value||null;
  const same=Q.findByName(rows(entity),name,r=>!companyId||r.company_id===companyId);
  if(same){choose(same);close();msg.textContent='«'+title(same)+'» era già nel CRM: l’ho scelto.';return;}
  saving=true;create.disabled=true;msg.textContent='Creazione in corso…';
  try{const data=await api(entity,{body:{workspace:state.workspace,entity,action:'create',data:company?{name}:{name,company_id:companyId}}});const row=data.rows?.[0];
   if(!row?.id)throw new Error('Il server non ha restituito il record: premi Aggiorna e verifica.');
   state.rows[entity]=[...rows(entity),row];choose(row);close();msg.textContent=(company?'Azienda':'Contatto')+' «'+title(row)+'» creat'+(company?'a':'o')+' e scelt'+(company?'a':'o')+'. Completa i dati dalla sua scheda quando vuoi.';}
  catch(e){msg.textContent='Non creato: '+e.message;}
  finally{saving=false;create.disabled=false;}
 },'quick-add-create');
 const open=button(company?'+ Nuova azienda':'+ Nuovo contatto',()=>{form.hidden=false;open.hidden=true;msg.textContent='';input.focus();},'quick-add-open');
 // Enter in this field creates the record, it does not submit the whole editor.
 input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();create.click();}if(e.key==='Escape'){e.preventDefault();close();}});
 form.append(input,create,button('Annulla',close,'quick-add-cancel'));box.append(open,form,msg);wrap.append(box);
}
function openEditor(entity,row=null){
 if(state.busy || !writable(entity))return;
 error('');editing={entity,row};$('editor-title').textContent=row?'Modifica · '+names[entity]:(NEW[entity]||'Crea · '+names[entity]);const fields=$('editor-fields');fields.replaceChildren();
 const addInput=(key,label,type='text',value='',required=false)=>{const box=el('div');const l=el('label',label);const input=el('input');input.name=key;input.type=type;input.value=value ?? '';input.required=required;if(type==='text')input.maxLength=200;if(type==='number'){input.min='0';input.step='1';input.max=String(Number.MAX_SAFE_INTEGER);}l.append(input);box.append(l);fields.append(box);return input;};
 const addSelect=(key,label,options,value='',required=false)=>{const control=selectControl(label,options,value);control.select.name=key;control.select.required=required;fields.append(control.wrap);return control.select;};
 const references=(entity,value)=>{const choices=[['','Non assegnato'],...rows(entity).map(r=>[r.id,title(r)])];if(value && !rows(entity).some(r=>r.id===value))choices.push([value,'Riferimento corrente non caricato']);return choices;};
 const priorities=[['low','Bassa'],['normal','Normale'],['high','Alta'],['urgent','Urgente']];
 // Date e ore in ora italiana: l'input mostra Europe/Rome, il salvataggio converte in UTC ISO (crm-dates-core.js).
 // slots: «Slot liberi» sotto il campo (solo per chi può scrivere: l'editor si apre solo allora).
 const localInput=(key,label,value,required=false,slots=false)=>{const D=window.RadixCrmDates;
  if(!D){const input=addInput(key,label+' · UTC','text',value || '',required);input.placeholder='2026-10-10T14:30:00Z';fields.append(el('small','ISO UTC esplicito: YYYY-MM-DDTHH:mm:ssZ.'));return input;}
  const v=D.toInput(value);const input=addInput(key,label,'datetime-local',v,required);const box=fields.children[fields.children.length-1];box.className='editor-when';input.min='1900-01-01T00:00';input.max='9999-12-31T23:59';if(/T\d{2}:\d{2}:\d{2}$/.test(v))input.step='1';
  const hint=el('small',D.local&&D.local()?(required?'Ora locale.':'Ora locale. Lascia vuoto se non serve.'):(required?'Ora italiana.':'Ora italiana. Lascia vuoto se non serve.'));box.append(hint);
  if(!required){const clear=button('Togli la data',()=>{input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));},'editor-date-clear');hint.append(clear);}
  const C=window.RadixCrmCalendars;
  if(slots&&writable(entity)&&C?.slotPicker){const picker=C.slotPicker({onPick:p=>{const r=D.fromInput(p);if(!r.value)return;input.value=D.toInput(r.value);input.step='60';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}});picker.classList.add('editor-slots');box.append(picker);}
  return input;};
 const RF=window.RadixCrmFields,record=!!RF&&['companies','contacts'].includes(entity);$('editor').classList?.toggle('rf-wide',record);
 if(record&&entity==='contacts'){const n=addInput('name','Nome visualizzato','text',row?.name||'',false);n.placeholder='Vuoto = Nome e Cognome';}
 else addInput(['companies','contacts'].includes(entity)?'name':'title',record?'Nome azienda *':'Nome / titolo *','text',row?title(row):'',true);
 const addText=(key,label,max,type='text')=>{const input=addInput(key,label,type,row?.[key]||'');input.maxLength=max;return input;};
 const addArea=(key,label,max)=>{const l=el('label',label);const t=el('textarea');t.name=key;t.maxLength=max;t.rows=4;t.value=row?.[key]||'';l.append(t);fields.append(l);return t;};
 if(record)recordSections(entity,row,fields,references,selectControl);
 if(entity==='companies'&&!record){addText('industry','Settore',120);addText('website','Sito web',300,'url').placeholder='https://';addText('email','Email',254,'email');addText('phone','Telefono',40,'tel');addText('city','Città',120);addArea('notes','Note',4000);}
 if(entity==='contacts'&&!record){addText('role','Ruolo',120);addText('email','Email',254,'email');addText('phone','Telefono',40,'tel');addText('linkedin_url','Profilo LinkedIn',300,'url').placeholder='https://';addArea('notes','Note',4000);
  const l=el('label');const box=el('input');box.type='checkbox';box.name='marketing_consent';box.checked=Boolean(row?.marketing_consent);l.append(box,el('span',' Ha dato il consenso a ricevere comunicazioni marketing'));fields.append(l);
  fields.append(el('small','Registra il consenso solo se la persona lo ha dato esplicitamente. Togliendo la spunta si registra la revoca.'));}
 if(entity==='contacts'&&record){const l=el('label');const box=el('input');box.type='checkbox';box.name='marketing_consent';box.checked=Boolean(row?.marketing_consent);l.append(box,el('span',' Ha dato il consenso a ricevere comunicazioni marketing'));fields.append(l);
  fields.append(el('small','Registra il consenso solo se la persona lo ha dato esplicitamente. Togliendo la spunta si registra la revoca.'));}
 let companySel=null,contactSel=null;
 if(['contacts','leads','opportunities','tasks','interactions','tickets'].includes(entity)&&!(record&&entity==='contacts'))companySel=addSelect('company_id','Azienda',references('companies',row?.company_id),row?.company_id);
 if(['leads','opportunities','tasks','interactions','tickets'].includes(entity))contactSel=addSelect('contact_id','Contatto',references('contacts',row?.contact_id),row?.contact_id);
 // Company and contact go together: with a company chosen the list shows only its people; choosing a person fills in their company.
 if(companySel&&contactSel){
  const people=rows('contacts'),byId=new Map(people.map(r=>[String(r.id),r])),opts=sel=>{try{return Array.from(sel.options||[])}catch{return []}};
  const narrow=()=>{const c=companySel.value,keep=contactSel.value;
   for(const o of opts(contactSel)){const r=byId.get(o.value);const off=!!(c&&r&&String(r.company_id||'')!==c);o.hidden=off;o.disabled=off;}
   const k=byId.get(keep);if(c&&k&&String(k.company_id||'')!==c)contactSel.value='';};
  companySel.addEventListener('change',narrow);
  contactSel.addEventListener('change',()=>{const r=byId.get(contactSel.value);if(r&&r.company_id&&companySel.value!==String(r.company_id)&&opts(companySel).some(o=>o.value===String(r.company_id))){companySel.value=String(r.company_id);narrow();}});
  if(!row)narrow();else{const c=companySel.value;for(const o of opts(contactSel)){const r=byId.get(o.value);const off=!!(c&&r&&String(r.company_id||'')!==c&&o.value!==contactSel.value);o.hidden=off;o.disabled=off;}}
 }
 // Lead (migration 012): status, source, owner, notes. «Convertito» only through «Converti» in the lead view.
 if(entity==='leads'){
  const L=window.RadixCrmLeadsCore;
  if(row?.status==='convertito')fields.append(el('p','Lead convertito'+(row.converted_at?' il '+row.converted_at.slice(0,10):'')+': lo stato non cambia più.','muted'));
  else addSelect('status','Stato *',L?L.EDITABLE:[['nuovo','Nuovo']],row?.status||'nuovo',true);
  addText('status_reason','Motivo (se non qualificato)',500);addText('source','Fonte (es. LinkedIn, sito, evento)',80);
  addSelect('owner_id','Responsabile',references('members',row?.owner_id),row?.owner_id);addArea('notes','Note',4000);
 }
 if(entity==='interactions')fields.append(el('p','Collega almeno un’azienda, un contatto o un’opportunità. Registrare un’email non la invia.','muted'));
 if(entity==='tickets'){
  addArea('body','Descrizione della richiesta',4000);
  addSelect('status','Stato *',Object.entries(ticketStatus),row?.status||'open',true);
  addSelect('priority','Priorità *',priorities,row?.priority||'normal',true);
  addSelect('channel','Canale *',Object.entries(ticketChannel),row?.channel||'email',true);
  addSelect('assignee_id','Assegnato a',references('members',row?.assignee_id),row?.assignee_id);
  localInput('due_at','Scadenza (opzionale)',row?.due_at,false,true);
  addArea('resolution','Soluzione (quando lo risolvi)',4000);
 }
 if(entity==='processes' && !row)addSelect('kind','Tipo *',[['opportunity','Opportunità'],['task','Attività']],'opportunity',true);
 if(entity==='stages'){
  addSelect('process_id','Processo *',references('processes',row?.process_id),row?.process_id,true);addInput('position','Posizione *','number',row?.position ?? 0,true);addInput('task_title','Attività automatica al passaggio (solo opportunità)','text',row?.task_title || '');
 }
 if(entity==='stages'){
  addSelect('task_assignee_id','Assegnatario attività automatica',references('members',row?.task_assignee_id),row?.task_assignee_id);
  addSelect('task_priority','Priorità attività automatica',[['','Non impostata'],...priorities],row?.task_priority);
  const days=addInput('task_due_days','Scadenza attività automatica (giorni 0–3650)','number',row?.task_due_days ?? '');days.max='3650';
  const sp=addInput('probability','Probabilità di chiusura in questa fase %','number',row?.probability ?? '');sp.max='100';
  fields.append(el('p','Con un titolo automatico, specifica tutte e tre le regole. Senza titolo, lascia tutte le regole vuote.','muted'));
 }
 if(entity==='interactions'){
  addSelect('kind','Tipo *',Object.entries(INTERACTION_KINDS),row?.kind || 'note',true);
  // «Slot liberi» per un’interazione da fissare: nuova, o già in programma (data futura); non per quelle passate.
  // A new interaction starts at «now» (to the minute): most are logged right after the call or meeting.
  localInput('occurred_at','Data interazione *',row?.occurred_at || (row?.id ? '' : new Date(Math.floor(Date.now()/60000)*60000).toISOString()),true,!row||(Date.parse(row.occurred_at)>Date.now()));
  addSelect('opportunity_id','Opportunità collegata',references('opportunities',row?.opportunity_id),row?.opportunity_id);
  const label=el('label','Testo (opzionale, massimo 4000 caratteri)');const body=el('textarea');body.name='body';body.maxLength=4000;body.rows=6;body.value=row?.body || '';label.append(body);fields.append(label);
 }
 if(entity==='opportunities'){
  // The amount is typed in currency units («24.000» or «24.000,50»), like «Fatturato annuo»; the API keeps cents.
  const amount=addInput('amount_cents','Importo *','text',window.RadixCrmFields?window.RadixCrmFields.centsToEuro(row?.amount_cents ?? 0):(row?.amount_cents ?? 0),true);amount.inputMode='decimal';
  addSelect('owner_id','Responsabile opportunità',references('members',row?.owner_id),row?.owner_id);
  const close=addInput('expected_close','Chiusura prevista (opzionale)','date',row?.expected_close || '');close.min='0001-01-01';close.max='9999-12-31';
  const prob=addInput('probability','Probabilità di chiusura % (vuoto = quella della fase)','number',row?.probability ?? '');prob.max='100';
  if(row){addSelect('outcome','Esito',[['open','Aperta'],['won','Vinta'],['lost','Persa']],row.outcome||'open',true);addText('lost_reason','Motivo della perdita (obbligatorio se persa)',500);}
  // Second currency and «Aggiungi campo» (migration 025, sales/crm-fx.js): only where the workspace has them.
  const F=window.RadixCrmFx;if(F)F.load(state.workspace).then(st=>{if(!st||!editing||editing.entity!=='opportunities'||editing.row!==row||!amount.isConnected)return;
   F.attach(amount,amount.closest('div'),row);
   if(window.RadixCrmCustom&&!st.pending&&!fields.querySelector('[data-section="custom"]'))window.RadixCrmCustom.section('opportunities',row,fields);});
 }
 if(entity==='tasks'){
  // A new task is mine unless I pick someone else: no more «Non assegnata» by oversight.
  addSelect('assignee_id','Assegnatario',references('members',row?.assignee_id),row?row.assignee_id:(state.me??''));
  addSelect('priority','Priorità *',priorities,row?.priority || 'normal',true);
  // A new task gets a due date (today at 18:00, or tomorrow at 9:00 late in the day), so it shows up in «Oggi» or
  // «Questa settimana» right after saving instead of hiding under «Senza data». «Togli la data» clears it.
  const dueDefault=()=>{const D=window.RadixCrmDates;if(!D)return null;const now=D.inputAt(Date.now());if(!now)return null;
   const r=D.fromInput(Number(now.slice(11,13))<17?now.slice(0,10)+'T18:00':D.addDays(now.slice(0,10),1)+'T09:00');return r.value||null};
  localInput('due_at','Scadenza (opzionale)',row?row.due_at:dueDefault(),false,true);
  addSelect('opportunity_id','Opportunità collegata',references('opportunities',row?.opportunity_id),row?.opportunity_id);
  addSelect('status','Stato *',[['todo','Da svolgere'],['doing','In corso'],['done','Completata']],row?.status || 'todo',true);
 }
 if((entity==='opportunities' && !row) || entity==='tasks'){
  const kind=entity==='tasks'?'task':'opportunity';const processes=rows('processes').filter(p=>p.kind===kind);const processChoices=[['',entity==='tasks'?'Nessun processo':'Seleziona processo'],...processes.map(p=>[p.id,p.title])];
  if(row?.process_id && !processes.some(p=>p.id===row.process_id))processChoices.push([row.process_id,'Processo corrente non caricato']);
  // A new opportunity starts in the first pipeline, first stage: one click less, and no «Processo *» left empty.
  const fresh=entity==='opportunities'&&!row&&processes.length>0;
  const process=addSelect('process_id','Processo'+(entity==='opportunities'?' *':''),processChoices,row?.process_id||(fresh?processes[0].id:''),entity==='opportunities');
  // Empty workspace (no pipeline yet): one click creates the standard one, then the form comes back with what was typed.
  if(entity==='opportunities'&&!row&&!processes.length&&writable('processes')&&writable('stages')){
   const note=el('div',undefined,'notice editor-pipeline');note.append(el('p','Non c’è ancora una pipeline: serve per dare una fase all’opportunità.'));
   note.append(button('Crea la pipeline standard (Primo contatto → Firma)',()=>createDefaultPipeline(),'primary'));fields.append(note);
  }
  const stage=addSelect('stage_id','Fase',[],row?.stage_id,entity==='opportunities');
  const fill=()=>{stage.replaceChildren();const choices=[['','Nessuna fase'],...rows('stages').filter(s=>s.process_id===process.value).sort((a,b)=>a.position-b.position).map(s=>[s.id,s.title])];if(row?.stage_id && process.value===row.process_id && !choices.some(c=>c[0]===row.stage_id))choices.push([row.stage_id,'Fase corrente non caricata']);choices.forEach(([v,t])=>{const o=el('option',t);o.value=v;stage.append(o);});stage.value=process.value===row?.process_id?row?.stage_id || '':'';if(fresh&&!stage.value&&choices.length>1)stage.value=choices[1][0];stage.required=Boolean(process.value);};process.addEventListener('change',fill);fill();
 }
 for(const n of fields.querySelectorAll('select')){if(n.name==='company_id'&&entity!=='companies')quickAdd(n,'companies',fields);if(n.name==='contact_id'&&entity!=='contacts')quickAdd(n,'contacts',fields);}
 // «Detta i campi» (sales/crm-dictation.js): the dictated values go into this form, saved by its own button.
 window.RadixCrmDictation?.editor(entity,row,fields);
 if(!$('editor').open)$('editor').showModal();fields.querySelector('input')?.focus();
}
// «Vendita»: Primo contatto 10% · Qualifica 25% · Proposta 50% · Negoziazione 75% · Firma 90% (editable later in Pipeline › Personalizza).
const DEFAULT_PIPELINE=[['Primo contatto',10],['Qualifica',25],['Proposta',50],['Negoziazione',75],['Firma',90]];
async function createDefaultPipeline(){
 if(state.busy||!editing||editing.entity!=='opportunities'||editing.row)return;
 const f=$('editor-form'),keep={};for(const [k,v] of new FormData(f))if(typeof v==='string'&&v!=='')keep[k]=v;
 lock(true);error('');notice('Creo la pipeline…');let ok=false;
 try{
  const p=await api('processes',{body:{workspace:state.workspace,entity:'processes',action:'create',data:{title:'Vendita',kind:'opportunity'}}});
  const proc=p.rows&&p.rows[0];if(!proc||!proc.id)throw new Error('Pipeline non creata: premi Aggiorna e controlla.');
  for(const [i,[title,probability]] of DEFAULT_PIPELINE.entries())await api('stages',{body:{workspace:state.workspace,entity:'stages',action:'create',data:{title,position:i,probability,process_id:proc.id}}});
  await load('processes');await load('stages');ok=true;notice('Pipeline «Vendita» creata: la trovi e la modifichi in Pipeline.');
 }catch(e){error(e.message+' Premi Aggiorna prima di riprovare.');}
 finally{lock(false);}
 if(!ok)return;
 openEditor('opportunities');const g=$('editor-form');
 for(const [k,v] of Object.entries(keep)){if(k==='process_id'||k==='stage_id')continue;const c=g.elements.namedItem(k);if(!c)continue;if(c.tagName==='SELECT'&&![...c.options].some(o=>o.value===v))continue;c.value=v;}
}
$('editor-form').addEventListener('submit',event=>{
 event.preventDefault();if(!editing || state.busy)return;const {entity,row}=editing;const data={};
 const RF=window.RadixCrmFields,record=!!RF&&['companies','contacts'].includes(entity);
 for(const [key,value] of new FormData(event.currentTarget)){
  // Aziende e Contatti: every field of crm-fields-core.js is parsed (and checked) the same way.
  if(key.startsWith('custom:')||key.startsWith('fx_'))continue;
  if(record&&key==='name'&&entity==='contacts'){data.name=value.trim();continue;}
  if(record&&key!=='name'&&RF.fieldOf(entity,key)){const r=RF.parse(entity,key,value,{selfId:row?.id,current:row?.[key]});if(r.error){error(r.error);return;}data[key]=r.value;continue;}
  if(key==='amount_cents'&&RF){const n=RF.euroToCents(value);if(!Number.isSafeInteger(n) || n<0){error('Importo non valido.');return;}data[key]=n;}
  else if(['position','amount_cents'].includes(key)){const n=Number(value);if(!Number.isSafeInteger(n) || n<0){error('Inserisci un intero non negativo valido.');return;}data[key]=n;}
  else if(['owner_id','assignee_id','task_assignee_id','task_due_days'].includes(key)){
   if(!value.trim())data[key]=null;
   else{const n=Number(value);if(!/^\d+$/.test(value) || !Number.isSafeInteger(n) || (key==='task_due_days'?(n<0 || n>3650):(n<1 || n>2147483647))){error('Assegnatario o giorni non validi.');return;}data[key]=n;}
  }
  else if(key==='expected_close'){
   const v=value.trim();if(!v)data[key]=null;
   else if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!validUTC(v+'T00:00:00Z')){error('Usa una data di chiusura reale YYYY-MM-DD.');return;}else data[key]=v;
  }
  else if(['due_at','occurred_at'].includes(key)){
   const D=window.RadixCrmDates,v=value.trim();
   if(!D){if(!v && key==='due_at')data[key]=null;else if(!validUTC(v)){error('Usa una data reale ISO UTC esplicita, ad esempio 2026-10-10T14:30:00Z.');return;}else data[key]=v;continue;}
   // Valore non toccato = quello salvato, identico (nessuna deriva); altrimenti ora italiana → UTC ISO.
   const r=D.keep(row?.[key],v);
   if(r.error||(r.value&&!validUTC(r.value))){error((key==='due_at'?'Scadenza':'Data interazione')+': '+(r.error||'data non valida.')+' Usa il selettore di data e ora.');return;}
   if(r.value==null&&key==='occurred_at'){error('Indica la data dell’interazione.');return;}
   data[key]=r.value;
  }
  else if(['website','industry','email','phone','city','notes','role','linkedin_url','lost_reason','resolution','source','status_reason'].includes(key))data[key]=value.trim()||null;
  else if(key==='marketing_consent')continue;
  else if(key==='outcome')data[key]=value;
  else if(key==='probability'){const v=value.trim();if(!v)data[key]=null;else{const n=Number(v);if(!/^\d+$/.test(v)||n>100){error('La probabilità è un numero da 0 a 100.');return;}data[key]=n;}}
  else if(key==='body'){data[key]=value.trim();if(data[key].length>4000){error('Il testo supera 4000 caratteri.');return;}}
  else if(key==='task_priority')data[key]=value || null;
  else if(key.endsWith('_id') || key==='task_title')data[key]=value.trim() || null;
  else{data[key]=value.trim();if(!data[key]){error('Compila i campi obbligatori senza usare solo spazi.');return;}}
 }
 if(entity==='stages'){
  const rules=[data.task_assignee_id,data.task_priority,data.task_due_days];
  if(data.task_title?rules.some(v=>v==null):rules.some(v=>v!=null)){error('Titolo automatico e tutte e tre le regole devono essere compilati insieme, oppure tutti vuoti.');return;}
 }
 if(record){
  if(entity==='contacts'&&!data.name)data.name=RF.displayName(data.first_name,data.last_name);
  if(!data.name){error(entity==='contacts'?'Indica il nome visualizzato oppure Nome e Cognome.':'Indica il nome dell’azienda.');return;}
  // Added fields left as stored are not resent: an archive without migration 011 still saves the rest.
  const kept=RF.prune(entity,data,row);for(const k of Object.keys(data))if(!Object.hasOwn(kept,k))delete data[k];
  const custom=window.RadixCrmCustom?.collect(event.currentTarget,row);if(custom)data.custom=custom;
 }
 if(entity==='contacts'){const consent=Boolean(event.currentTarget.elements.marketing_consent?.checked);data.marketing_consent=consent;data.consent_at=consent?(row?.marketing_consent&&row.consent_at?row.consent_at:new Date().toISOString().slice(0,19)+'Z'):null;}
 if(entity==='opportunities'&&row){if(data.outcome==='lost'&&!data.lost_reason){error('Indica il motivo della perdita.');return;}if(data.outcome!=='lost')delete data.lost_reason;
  // Unchanged fields are not resent: the server rejects lost_reason on an open/won deal.
  for(const k of ['outcome','lost_reason','probability'])if(Object.hasOwn(data,k)&&data[k]===(row[k]??null))delete data[k];}
 if(entity==='opportunities'){
  // Second amount and rate: sent only when they differ from what is stored, so an archive before 025 still saves the rest.
  const fx=window.RadixCrmFx?.values(event.currentTarget)||{};if(fx.error){error(fx.error);return;}
  for(const k of ['amount2_cents','exchange_rate']){if(!Object.hasOwn(fx,k))continue;const a=row?row[k]??null:null,b=fx[k];if((a==null&&b==null)||(a!=null&&b!=null&&Number(a)===Number(b)))continue;data[k]=b;}
  const custom=window.RadixCrmCustom?.collect(event.currentTarget,row);if(custom)data.custom=custom;
 }
 if(entity==='leads'){
  if(data.status==='non_qualificato'&&!data.status_reason){error('Scrivi perché il lead non è qualificato.');return;}
  if(data.status&&data.status!=='non_qualificato'&&data.status_reason&&data.status_reason===(row?.status_reason??null))data.status_reason=null;
  // Values left as stored (or at their default on a new lead) are not resent: an archive before 012 still saves the rest.
  const stored=k=>row?(row[k]??(k==='status'?'nuovo':null)):(k==='status'?'nuovo':null);
  for(const k of ['status','status_reason','source','owner_id','notes'])if(Object.hasOwn(data,k)&&data[k]===stored(k))delete data[k];
 }
 if(row){data.id=row.id;data.version=row.version;}
 mutate(entity,row?'update':'create',data,'Confermare il salvataggio di «'+(data.name || data.title)+'» nel workspace corrente?');
});
$('editor-cancel').addEventListener('click',()=>{if(!state.busy)$('editor').close();});
$('editor').addEventListener('cancel',event=>{if(state.busy)event.preventDefault();});
$('workspace').addEventListener('change',()=>{if(state.busy)return;state.search={};state.taskDue='all';state.workspace=$('workspace').value;wsMemo.set(state.workspace);$('editor').close();refresh(false);});
$('refresh').addEventListener('click',()=>refresh(true));
for(const [entity,label] of Object.entries(names)){const a=el('a',label);a.href='#'+entity;$('navigation').append(a);}
refresh(true);
})();
