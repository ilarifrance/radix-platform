'use strict';
/* Impostazioni (impostazioni.html): one page for profilo, workspace e membri, caselle email, collegamenti, CRM, crediti.
   Sections and rules: shell/settings-core.js. The CRM panels are the CRM's own modules, mounted here as they are:
   «Caselle email» (sales/crm-mailboxes.js) with «Indirizzi disiscritti» (sales/crm-suppressions.js), «Visibilità dei record» (sales/crm-visibility.js), «Scadenze SLA» (sales/crm-sla.js),
   «Campi aggiunti» (sales/crm-custom-fields.js). They talk to the CRM through window.RadixSalesApp; on this page that is the
   small host below (same /api/sales calls as sales/sales.js, no CRM records loaded). Members and automation rules need the
   whole CRM (records, pipeline), so they stay in radix-sales.html and this page links to them. */
(function(root){
const C=root.RadixSettingsCore;if(!C)return;
const $=id=>document.getElementById(id);
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const A=(text,href,cls)=>{const a=E('a',text,cls);a.href=href;return a};
const B=(text,fn,cls)=>{const b=E('button',text,cls);b.type='button';b.addEventListener('click',fn);return b};
const card=(title,sub,cls)=>{const c=E('section',undefined,'st-card'+(cls?' '+cls:''));if(title)c.append(E('h2',title));if(sub)c.append(E('p',sub,'st-sub'));return c};
// «Sales Orbis» (sales/crm-product.js): the product's settings, without the RADIX sections and with its own name.
const PRODUCT=!!(root.RadixCrmProduct&&root.RadixCrmProduct.here());
const S={section:'profilo',me:undefined,workspace:null,workspaces:[],busy:false,loaded:false,gen:0};

/* ---- CRM host: what the mounted CRM modules call (subset of sales/sales.js window.RadixSalesApp) ---- */
const state={get workspace(){return S.workspace},get workspaces(){return S.workspaces},get busy(){return S.busy},get me(){return S.me&&S.me.id||null},ready:true,rows:{}};
const role=()=>(S.workspaces.find(w=>w.id===S.workspace)||{}).role;
async function api(entity,options={}){
 const q=new URLSearchParams({entity,offset:String(options.offset||0)});
 if(options.subject)q.set('subject',options.subject);
 if(options.limit)q.set('limit',String(options.limit));
 if(S.workspace&&entity!=='workspaces')q.set('workspace',S.workspace);
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
 try{
  const r=await fetch('/api/sales'+(options.body?'':'?'+q),{method:options.body?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:ctl.signal,...(options.body?{headers:{'Content-Type':'application/json','x-radix-sales':'1'},body:JSON.stringify(options.body)}:{})});
  let d;try{d=await r.json()}catch{d={}}
  if(!r.ok){const e=new Error(r.status===401?'Sessione scaduta: accedi di nuovo a RADIX.':typeof d.error==='string'?d.error:d.error?.message||'Richiesta rifiutata ('+r.status+').');e.status=r.status;throw e}
  if(!options.body&&!Array.isArray(d.rows))throw new Error('Risposta del server non valida.');
  return d;
 }catch(e){if(e.name==='AbortError')throw new Error('Tempo di attesa scaduto: ricarica la sezione per verificare.');throw e}
 finally{clearTimeout(timer)}
}
function notice(m){const n=$('st-status');if(n){n.textContent=m||'';n.className='st-status'}}
function error(m){const n=$('st-error');if(n){n.textContent=m||'';n.hidden=!m}}
function lock(v){S.busy=v;const main=$('main');if(!main)return;main.setAttribute('aria-busy',String(v));
 main.querySelectorAll('button,input,select,textarea').forEach(n=>{if(v){n.dataset.preDisabled=String(n.disabled);n.disabled=true}else if(n.dataset.preDisabled!==undefined){n.disabled=n.dataset.preDisabled==='true';delete n.dataset.preDisabled}})}
if(!root.RadixSalesApp)root.RadixSalesApp={state,api,role,rows:e=>state.rows[e]||[],writable:e=>e!=='members'&&['member','admin','owner'].includes(role()),notice,error,lock,title:r=>r.name||r.title||r.id,refresh:async()=>{},mutate:async()=>{}};

/* ---- page ---- */
async function me(){
 if(S.me!==undefined)return S.me;
 try{const r=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});S.me=r.ok?((await r.json()).user||null):null}catch{S.me=null}
 return S.me;
}
async function workspaces(){
 if(S.loaded)return S.workspaces;
 try{const d=await api('workspaces');S.workspaces=d.rows||[];S.loaded=true}catch(e){S.workspaces=[];S.wsError=e.message}
 if(!S.workspaces.some(w=>w.id===S.workspace))S.workspace=S.workspaces[0]?.id||null;
 drawWorkspace();return S.workspaces;
}
function drawWorkspace(){
 const sel=$('st-workspace'),wrap=$('st-ws');if(!sel||!wrap)return;
 sel.replaceChildren();for(const w of S.workspaces){const o=E('option',w.name+' · '+(C.ROLE_NAMES[w.role]||w.role));o.value=w.id;sel.append(o)}
 sel.value=S.workspace||'';wrap.hidden=!S.workspaces.length||!C.SECTIONS.find(s=>s.id===S.section)?.crm;
}
function drawNav(){
 const nav=$('st-nav');if(!nav)return;nav.replaceChildren();
 for(const s of C.sectionsFor(PRODUCT)){const a=A('','#'+s.id,'st-nav-link');a.append(E('strong',s.label),E('small',s.hint));if(s.id===S.section)a.setAttribute('aria-current','page');nav.append(a)}
 // On phones the list is one scrolling row: bring the open section into view.
 const cur=nav.querySelector('[aria-current]');if(cur&&nav.scrollWidth>nav.clientWidth)nav.scrollLeft=cur.offsetLeft-nav.offsetLeft-12;
}
// CRM sections without a workspace: one plain sentence instead of empty panels.
function needWorkspace(out){
 if(S.workspace)return false;
 const c=card('Nessun workspace CRM',S.wsError?'Workspace non leggibili: '+S.wsError:'Il tuo account non è ancora in un workspace CRM: chiedi a un owner o admin di aggiungerti. Da quel momento qui trovi membri, caselle e regole del workspace.');
 out.append(c);return true;
}
const R={
 async profilo(out){
  const u=await me();
  const who=card('Profilo');
  if(!u){who.append(E('p','Non hai una sessione RADIX attiva.','st-sub'),A('Accedi a RADIX','/','st-btn st-primary'));out.append(who);return}
  const id=E('div',undefined,'st-who');id.append(E('span',C.initials(u.name,u.email),'st-avatar'));const t=E('div');t.append(E('strong',u.name||'Senza nome'),E('span',u.email||'','st-sub'));id.append(t);
  who.append(id,E('p','Nome ed email dell’account li cambia l’amministrazione di RADIX.','st-note'));out.append(who);
  const pw=card('Cambia password','Almeno '+C.PASSWORD_MIN+' caratteri. Dopo il cambio resti collegato su questo dispositivo.');
  const form=E('form',undefined,'st-form');form.noValidate=true;
  const field=(label,name,auto)=>{const l=E('label',undefined,'st-field'),i=E('input');i.type='password';i.name=name;i.autocomplete=auto;i.maxLength=C.PASSWORD_MAX;i.required=true;l.append(E('span',label),i);return [l,i]};
  const [lc,cur]=field('Password attuale','current','current-password'),[ln,nw]=field('Nuova password','password','new-password'),[lr,rp]=field('Ripeti la nuova password','confirm','new-password');
  nw.minLength=C.PASSWORD_MIN;rp.minLength=C.PASSWORD_MIN;
  // A hidden username lets password managers save the new password for the right account.
  const user=E('input');user.type='text';user.name='username';user.autocomplete='username';user.value=u.email||'';user.hidden=true;user.tabIndex=-1;user.setAttribute('aria-hidden','true');
  const msg=E('p','','st-msg');msg.setAttribute('role','status');
  const go=E('button','Salva la nuova password','st-btn st-primary');go.type='submit';
  form.append(user,lc,ln,lr,go,msg);pw.append(form);out.append(pw);
  form.addEventListener('submit',async ev=>{ev.preventDefault();if(S.busy)return;
   const data={current:cur.value,password:nw.value,confirm:rp.value},p=C.passwordProblem(data);
   msg.className='st-msg is-err';if(p){msg.textContent=p;return}
   msg.className='st-msg';msg.textContent='Salvo la password…';lock(true);
   try{const r=await fetch('/api/auth/password',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-radix-settings':'1'},body:JSON.stringify(data)});
    const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Password non aggiornata ('+r.status+').');
    form.reset();user.value=u.email||'';msg.className='st-msg is-ok';msg.textContent='Password aggiornata. Usala dal prossimo accesso.'}
   catch(e){msg.className='st-msg is-err';msg.textContent=e.message}
   finally{lock(false)}});
  const lang=card('Lingua',PRODUCT?'La lingua dell’interfaccia di Sales Orbis.':'La lingua dell’interfaccia di RADIX.');
  const l=E('label',undefined,'st-field'),sel=E('select');sel.name='lingua';
  // With the language layer loaded (lib/radix-i18n.js), English is selectable here as well as from the flag in the top bar.
  const I18N=window.RadixI18n&&typeof window.RadixI18n.saveLang==='function'?window.RadixI18n:null;
  for(const x of C.LANGUAGES){const on=x.active||!!I18N;const o=E('option',x.label+(on?'':' — '+x.note));o.value=x.id;o.disabled=!on;sel.append(o)}
  sel.value=I18N?I18N.lang:'it';
  if(I18N)sel.addEventListener('change',()=>{if(sel.value===I18N.lang)return;I18N.saveLang(window,sel.value);
   try{const u=new URL(location.href);if(u.searchParams.has('lang')){u.searchParams.set('lang',sel.value);location.href=u.toString();return}}catch(e){}
   location.reload()});
  l.append(E('span','Lingua'),sel);
  lang.append(l,E('p',PRODUCT?'La lingua vale per tutto Sales Orbis e si cambia anche dalla bandiera in alto.':I18N?'English vale per il Command Center, Project manager, Agenti AI, Archivio, Profilo del progetto, Impostazioni e il CRM; le altre aree restano in italiano per ora. La lingua si cambia anche dalla bandiera in alto.':'English è in arrivo: per ora RADIX è solo in italiano.','st-note'));out.append(lang);
 },
 async membri(out){
  await workspaces();if(needWorkspace(out))return;
  const ws=S.workspaces.find(w=>w.id===S.workspace),mine=role(),manage=C.canManage(mine);
  const head=card(ws.name,'Il tuo ruolo: '+(C.ROLE_NAMES[mine]||mine)+'. '+(manage?'Puoi aggiungere membri, cambiare i ruoli e decidere cosa vedono.':'Solo owner e admin cambiano membri e visibilità.'));
  const list=E('ul',undefined,'st-members');list.append(E('li','Caricamento dei membri…','st-sub'));head.append(list);
  out.append(head);
  // Members are managed here (the CRM lists them read-only): owner and admin add, change roles and remove;
  // only an owner grants or touches owner and admin; nobody changes their own row. The server enforces the same rules.
  const roleChoices=Object.entries(C.ROLE_NAMES).filter(([k])=>mine==='owner'||!['owner','admin'].includes(k));
  const roleSelect=(value,label)=>{const s=E('select');s.setAttribute('aria-label',label);for(const [k,t] of roleChoices){const o=E('option',t);o.value=k;s.append(o)}s.value=value;return s};
  async function mutate(action,data,question){if(S.busy||!window.confirm(question))return;lock(true);error('');notice('Salvataggio sul server…');
   try{await api('members',{body:{workspace:S.workspace,entity:'members',action,data}});notice('Membri aggiornati.');await drawMembers()}
   catch(e){error(e.message);notice('Operazione non completata.')}finally{lock(false)}}
  if(manage){const form=E('form',undefined,'st-invite');form.setAttribute('aria-label','Aggiungi un membro');
   const email=E('input');email.type='email';email.required=true;email.maxLength=254;email.placeholder=PRODUCT?'email del collega':'email dell’account RADIX';email.setAttribute('aria-label','Email');
   const sel=roleSelect('member','Ruolo');const go=E('button',PRODUCT?'Invita':'Aggiungi membro','st-btn st-primary');go.type='submit';
   form.append(email,sel,go);form.addEventListener('submit',ev=>{ev.preventDefault();const v=email.value.trim();if(!v)return;mutate('add',{email:v,role:sel.value},(PRODUCT?'Invitare ':'Aggiungere ')+v+' come '+C.ROLE_NAMES[sel.value]+'?').then(()=>{email.value=''})});
   head.append(form,E('p',PRODUCT?'Scrivi l’email del collega e scegli il ruolo. Se non ha ancora un account riceve un’email con il link per scegliere la password; il link vale 7 giorni.':'La persona deve avere già un account RADIX: lo crea l’amministrazione. Nessuna email viene inviata.','st-note'))}
  async function drawMembers(){
   try{const d=await api('members');list.replaceChildren();
    for(const m of d.rows){const li=E('li');const me=S.me&&m.id===S.me.id;li.append(E('strong',(m.name||m.email||'Membro')+(me?' · tu':'')),E('span',m.email&&m.name?m.email:'','st-sub'));
     const can=manage&&!me&&(mine==='owner'||!['owner','admin'].includes(m.role));
     if(!can){li.append(E('span',C.ROLE_NAMES[m.role]||m.role||'','st-badge'));list.append(li);continue}
     const sel=roleSelect(m.role,'Ruolo di '+(m.name||m.email||'membro'));const acts=E('span',undefined,'st-member-acts');
     const change=E('button','Cambia ruolo','st-btn');change.type='button';change.addEventListener('click',()=>{if(sel.value!==m.role)mutate('update',{user_id:m.id,role:sel.value},'Cambiare il ruolo di «'+(m.name||m.email)+'» in '+C.ROLE_NAMES[sel.value]+'?')});
     const remove=E('button','Rimuovi','st-btn st-danger');remove.type='button';remove.addEventListener('click',()=>mutate('remove',{user_id:m.id},'Rimuovere «'+(m.name||m.email)+'» dal workspace? Le sue trattative e attività vanno prima riassegnate.'));
     acts.append(sel,change,remove);li.append(acts);list.append(li)}
    if(!d.rows.length)list.append(E('li','Nessun membro visibile.','st-sub'))}
   catch(e){list.replaceChildren(E('li','Membri non leggibili: '+e.message,'st-err'))}}
  const V=root.RadixCrmVisibility;
  if(V&&V.panel&&manage){const vis=card('Visibilità dei record',undefined,'st-mount');const p=V.panel();p.open=true;vis.append(p);out.append(vis)}
  else if(V&&V.load){const vis=card('Visibilità dei record');const n=E('p','Lettura dell’impostazione…','st-sub');vis.append(n);out.append(vis);
   V.load().then(r=>{n.textContent=!r||!r.loaded?'Impostazione non leggibile.':r.settings.ownOnly?'Attiva: member e viewer vedono solo i propri record e quelli collegati. La decide un owner o un admin.':'Non attiva: tutti i membri vedono tutti i record del workspace. La decide un owner o un admin.'})}
  await drawMembers();
 },
 // «Profili e permessi» (Francesco, 12/12): what each profile sees and does, and the profile of each account.
 async profili(out){
  await workspaces();if(needWorkspace(out))return;
  const PP=root.RadixCrmProfilesPanel;if(!PP){out.append(card('Profili e permessi','Modulo non caricato: ricarica la pagina.'));return}
  await me();const mine=role();
  await PP.mount(out,{api,workspace:()=>S.workspace,manage:C.canManage(mine),owner:mine==='owner',me:S.me&&S.me.id||null});
 },
 async caselle(out){
  await workspaces();if(needWorkspace(out))return;
  const M=root.RadixCrmMailboxes;const c=card('Caselle email','Le caselle da cui partono le campagne messe in coda dal CRM (Contatti › Campagna email › Metti in coda). Solo owner e admin le aggiungono o le cambiano.');
  if(!M){c.append(E('p','Modulo delle caselle non caricato: ricarica la pagina.','st-err'));out.append(c);return}
  c.classList.add('st-mount');const p=M.panel();c.append(p);out.append(c);p.open=true;
  // «Indirizzi disiscritti» (sales/crm-suppressions.js, migration sales 017): owner and admin only.
  const D=root.RadixCrmSuppressions;
  if(D&&D.panel&&C.canManage(role())){const d=card('Indirizzi disiscritti',undefined,'st-mount');const dp=D.panel();d.append(dp);out.append(d);dp.open=true}
  else if(D)out.append(card('Indirizzi disiscritti','Chi si disiscrive resta escluso da tutte le campagne, anche se il contatto viene eliminato o reimportato. La lista la vedono e la cambiano owner e admin.'));
  // «Trova email»: which paid services run after the free sources, in which order (sales/crm-prospecting.js).
  const T=root.RadixCrmEmailFinder;
  if(T&&T.settingsPanel){const f=card('Trova email','Come il CRM cerca l’email aziendale dei contatti che ne sono senza (Contatti › seleziona › Trova email): prima gratis sul sito dell’azienda, poi i servizi a pagamento collegati, in quest’ordine.','st-mount');const fp=T.settingsPanel();f.append(fp);out.append(f);fp.open=true}
 },
 async calendari(out){
  await workspaces();if(needWorkspace(out))return;
  // The CRM's own boxes (sales/crm-calendars.js), the same the Calendario page showed before: the link to subscribe
  // Outlook / Google to the CRM appointments, and the person's own Outlook / Google links for «Occupato» and free slots.
  const K=root.RadixCrmCalendars;
  if(!K||!K.feedBox||!K.sourcesBox){const c=card('Calendari');c.append(E('p','Modulo dei calendari non caricato: ricarica la pagina.','st-err'));out.append(c);return}
  const feed=card(undefined,undefined,'st-mount st-cal');feed.append(K.feedBox());out.append(feed);
  const src=card(undefined,undefined,'st-mount st-cal');src.append(K.sourcesBox());out.append(src);
  const c=card('Nel CRM','Gli impegni dei calendari esterni compaiono come «Occupato» nel Calendario del CRM e negli slot liberi di «Registra chiamata».');
  const a=E('div',undefined,'st-actions');a.append(A('Apri il Calendario','/radix-sales.html#calendar','st-btn'));c.append(a);out.append(c);
 },
 async collegamenti(out){
  const c=card('Servizi collegati','Quali servizi esterni RADIX può usare su questo sito. Le chiavi si impostano dall’amministratore (variabili d’ambiente di Vercel): non si inseriscono nell’app e non vengono mai mostrate qui.');
  const list=E('ul',undefined,'st-conn');list.append(E('li','Controllo i collegamenti…','st-sub'));c.append(list);out.append(c);
  const ext=card('Estensione Chrome «Importa in RADIX»','Importa contatti da LinkedIn e da altre pagine direttamente in Lead Intelligence. Il collegamento si fa con un codice valido 14 giorni, creato per il workspace scelto.');
  const a=E('div',undefined,'st-actions');a.append(A('Collega l’estensione in Lead Intelligence','/lead-intelligence.html#radix-extension-link','st-btn st-primary'));ext.append(a);out.append(ext);
  const W=root.RadixWorkspace;let map=null;try{map=W&&W.integrations?await W.integrations():null}catch{map=null}
  list.replaceChildren();
  if(!map)list.append(E('li','Stato non disponibile: serve una sessione RADIX attiva. Riprova tra poco.','st-err'));
  for(const s of C.connections(map)){const li=E('li');li.dataset.state=String(s.state);const t=E('div');t.append(E('strong',s.label),E('span',s.does,'st-sub'));li.append(t,E('span',s.text,'st-badge'));list.append(li)}
 },
 async crm(out){
  await workspaces();if(needWorkspace(out))return;
  const manage=C.canManage(role());
  // «Regole delle automazioni» (sales/crm-rules.js, settings mode): on/off, new, edit, delete. The editor lists the
  // pipeline stages, the members and the lead sources, so those rows are read here first (the CRM records are not).
  // «Valuta» (api/_sales_workspace_settings.js, migration sales 021): the currency the whole workspace works in.
  const Ru=root.RadixCrmRules;
  const auto=card('Automazioni',Ru&&Ru.settingsPanel?undefined:'Le regole che propongono attività e bozze email nel CRM (trattative ferme, ticket urgenti, preventivi accettati…). Cosa propongono oggi e «Applica» sono in Attività › Automazioni.',Ru&&Ru.settingsPanel?'st-mount':undefined);
  const aa=E('div',undefined,'st-actions');aa.append(A('Apri Attività › Automazioni','/radix-sales.html#tasks','st-btn'));
  if(Ru&&Ru.settingsPanel){const p=Ru.settingsPanel();auto.append(p,aa);out.append(auto);
   try{const got=await Promise.all(['stages','processes','members','leads'].map(e=>api(e,{limit:500}).then(d=>[e,d.rows||[]]).catch(()=>[e,[]])));for(const [e,r] of got)state.rows[e]=r}catch{}
   p.open=true}
  else{auto.append(aa);if(!manage)auto.append(E('p','Le regole le cambiano owner e admin; tu puoi applicarne le proposte.','st-note'));out.append(auto)}
  const Sla=root.RadixCrmSla;
  if(Sla&&Sla.settingsPanel){const c=card('Scadenze SLA dell’assistenza','Quanto tempo ha il team per la prima risposta e per la risoluzione dei ticket, per priorità.','st-mount');const p=Sla.settingsPanel();p.open=true;c.append(p);out.append(c)}
  const cf=card('Campi aggiunti','I campi creati con «Aggiungi campo» su una scheda di Aziende o Contatti valgono per tutto il workspace. Si creano dalla scheda di un record, dove scrivi anche il primo valore.');
  const list=E('div',undefined,'st-fields');list.append(E('p','Caricamento dei campi…','st-sub'));cf.append(list);
  const fa=E('div',undefined,'st-actions');fa.append(A('Apri Aziende','/radix-sales.html#companies','st-btn'),A('Apri Contatti','/radix-sales.html#contacts','st-btn'));cf.append(fa);out.append(cf);
  const pipe=card('Pipeline, fasi e Dipartimento','Processi e fasi della pipeline (con le attività automatiche all’ingresso in una fase) si gestiscono nel CRM. «Dipartimento» è un campo di testo libero su aziende e contatti: propone i valori già usati, quindi non c’è un elenco da mantenere.');
  const pa=E('div',undefined,'st-actions');pa.append(A('Processi','/radix-sales.html#processes','st-btn'),A('Fasi','/radix-sales.html#stages','st-btn'));pipe.append(pa);out.append(pipe);
  const X=root.RadixCrmCustom;if(!X||!X.load){list.replaceChildren(E('p','Modulo dei campi non caricato.','st-err'));return}
  const defs=await X.load(true);list.replaceChildren();
  for(const [entity,label] of [['companies','Aziende'],['contacts','Contatti']]){const f=X.of(defs,entity),box=E('div',undefined,'st-field-group');box.append(E('strong',label));
   if(!f.length)box.append(E('span','Nessun campo aggiunto.','st-sub'));else{const ul=E('ul');for(const x of f)ul.append(E('li',x.label));box.append(ul)}list.append(box)}
 },
 // «Piano e pagamento» (product only): the plan, the trial and this month's limits.
 async piano(out){
  await workspaces();if(needWorkspace(out))return;
  out.append(await planCard());
 },
 // «Valuta» (Francesco, 5/12): its own entry, so it is found at once (the English clients work in pounds).
 async valuta(out){
  await workspaces();if(needWorkspace(out))return;
  out.append(await currencyCard(C.canManage(role())));
 },
 // «Dati CRM» (Francesco, 17/11): the CRM's own data pages, out of the Sales menu and reachable from here.
 async dati(out){
  const crm=PRODUCT?'/crm':'/radix-sales.html';
  const groups=[['Struttura del CRM','Chi lavora nel workspace e come sono fatte le trattative.',[['#members','Membri'],['#processes','Processi di vendita'],['#stages','Fasi']]],
   ['Elenchi completi','Tutti i record, uno per riga, con modifica e cancellazione.',[['#opportunities','Opportunità'],['#leads','Lead'],['#interactions','Interazioni']]]];
  for(const [title,hint,links] of groups){const c=card(title,hint);const ul=E('ul','', 'st-links');for(const [h,label] of links){const li=E('li');li.append(A(label,crm+h));ul.append(li)}c.append(ul);out.append(c)}
 },
 async crediti(out){
  const c=card('Crediti e fatturazione','In arrivo: qui vedrai i crediti AI usati dal team, il piano attivo e le fatture di RADIX.','st-soon');
  c.append(E('span','In arrivo','st-badge'));out.append(c);
 }
};
// The workspace currency, remembered for the pages of this browser (lib/radix-i18n.js «rx-ws-currency»): a change reloads.
function rememberCurrency(code){const I=root.RadixI18n;if(!I||!I.saveWsCurrency)return false;let before=null;try{before=localStorage.getItem(I.WS_KEY)}catch{}if(before===code)return false;return I.saveWsCurrency(root,code)}
async function currencyCard(manage){
 const I=root.RadixI18n,codes=(I&&I.CODES)||['EUR'];
 const c=card('Valuta','La valuta in cui il workspace scrive importi, preventivi e report, in italiano e in inglese. Cambia come gli importi vengono mostrati: i valori salvati restano gli stessi.');
 let names=null;try{names=new Intl.DisplayNames(['it'],{type:'currency'})}catch{names=null}
 const label=code=>code+(names?' ('+names.of(code)+')':'');
 let current='EUR',pending=false,st={};
 try{const d=await api('workspace_settings');st=d.settings||{};current=(d.settings&&d.settings.currency)||'EUR';pending=!!(d.settings&&d.settings.pending)}catch(e){c.append(E('p',e.message,'st-err'));return c}
 if(rememberCurrency(current)){location.reload();return c}
 if(!manage||pending){c.append(E('p','Valuta: '+label(current),'st-strong'));c.append(E('p',pending?'La scelta della valuta si attiva con l’aggiornamento dell’archivio (migrazione sales 021).':'La valuta la cambiano owner e admin.','st-note'));return c}
 const l=E('label','Valuta del workspace','st-label'),sel=E('select');sel.id='st-currency';sel.setAttribute('data-i18n-skip','');
 for(const code of codes){const o=E('option',label(code));o.value=code;if(code===current)o.selected=true;sel.append(o)}
 l.append(sel);
 // Second currency and default exchange rate (migration sales 025, sales/crm-fx.js): for who buys in one currency and
 // sells in another. Each opportunity then shows both amounts; the rate saved on an opportunity is not rewritten.
 // One form and one button: the second list follows the currency picked above, saved or not (pounds first, euro second).
 const fx=!st.fx_pending,exact=t=>{const x=E('span',t);x.setAttribute('data-i18n-skip','');return x};
 const l2=E('label','Seconda valuta','st-label'),sel2=E('select');sel2.id='st-currency2';sel2.setAttribute('data-i18n-skip','');
 const fill=()=>{const keep=sel2.options.length?sel2.value:(st.second_currency||'');sel2.replaceChildren();const none=E('option','Nessuna');none.value='';sel2.append(none);
  for(const code of codes){if(code===sel.value)continue;const o=E('option',label(code));o.value=code;if(code===keep)o.selected=true;sel2.append(o)}};
 fill();l2.append(sel2);
 const l3=E('label',undefined,'st-label'),unit=exact(''),rate=E('input');rate.id='st-rate';rate.type='text';rate.inputMode='decimal';rate.autocomplete='off';rate.placeholder=I&&I.en?'1.15':'1,15';
 rate.value=st.exchange_rate?(I&&I.en?String(st.exchange_rate):String(st.exchange_rate).replace('.',',')):'';
 const drawUnit=()=>{unit.textContent=sel2.value?' (1 '+sel.value+' = … '+sel2.value+')':'';l3.hidden=!sel2.value};
 l3.append('Cambio',unit,rate);drawUnit();
 sel.addEventListener('change',()=>{fill();drawUnit()});sel2.addEventListener('change',drawUnit);
 const msg=E('p','','st-note');msg.setAttribute('role','status');
 const save=B('Salva',async()=>{if(S.busy)return;
  const raw=rate.value.trim().replace(/\s/g,'').replace(',','.'),n=raw?Number(raw):null;
  if(fx&&sel2.value&&(n===null||!/^\d+(\.\d+)?$/.test(raw)||!(n>0))){msg.textContent='Scrivi il cambio: un numero maggiore di zero, ad esempio 1,15.';rate.focus();return}
  const data={};if(sel.value!==current)data.currency=sel.value;
  if(fx){data.second_currency=sel2.value||null;data.exchange_rate=sel2.value?n:null}
  if(!Object.keys(data).length)return;
  S.busy=true;save.disabled=true;msg.textContent='Salvataggio…';
  try{const d=await api('workspace_settings',{body:{workspace:S.workspace,entity:'workspace_settings',action:'update',data}});st=d.settings||st;current=st.currency||sel.value;
   msg.textContent=st.second_currency?'Salvato. Le opportunità hanno anche l’importo nella seconda valuta.':'Salvato: una sola valuta.';if(rememberCurrency(current))setTimeout(()=>location.reload(),600)}
  catch(e){msg.textContent=e.message||String(e)}finally{S.busy=false;save.disabled=false}},'st-btn st-primary');
 const a=E('div',undefined,'st-actions');a.append(save);c.append(l);
 if(fx)c.append(E('p','Se compri in una valuta e vendi in un’altra, scegli anche la seconda: ogni opportunità ha i due importi, scrivi l’uno e l’altro si calcola. Il cambio lo fissi tu e puoi cambiarlo quando vuoi; quello già salvato sulle opportunità resta com’era.','st-note'),l2,l3);
 else c.append(E('p','La seconda valuta con il cambio si attiva con l’aggiornamento dell’archivio (migrazione sales 025).','st-note'));
 c.append(a,msg);return c;
}
// Sales Orbis: the plan of the workspace (api/_sales_plan.js), read only; it is changed by whoever sells it.
const PLAN_TEXT={prova:['Prova','Il CRM completo e il Copilota, per il periodo di prova. Lead Intelligence e le campagne email sono nel piano Extreme.'],
 completo:['Completo','Il CRM completo: aziende, contatti, pipeline, attività, posta e vendite. Il Copilota è nei piani Avanzato ed Extreme.'],
 avanzato:['Avanzato','Il CRM completo e il Copilota. Lead Intelligence e le campagne email sono nel piano Extreme.'],
 extreme:['Extreme','Il CRM completo, il Copilota, Lead Intelligence e le campagne email.']};
// Price per user per month, in euro (the amount charged is the one of the Stripe price: STRIPE_PRICE_* on the server).
const PLAN_PRICE={completo:8,avanzato:17,extreme:59};
// The monthly limits of the plan, for the signed-in user (api/_sales_plan.js).
const PLAN_METER=[['ai','Richieste al Copilota: {0} su {1}'],['lead','Ricerche email a pagamento: {0} su {1}'],['send','Email messe in coda: {0} su {1}']];
async function planCard(){
 const c=card('Piano','Il piano Sales Orbis di questo workspace.');
 let s={};try{const d=await api('workspace_settings');s=d.settings||{}}catch(e){c.append(E('p',e.message,'st-err'));return c}
 const plan=PLAN_TEXT[s.plan]?s.plan:'prova',t=PLAN_TEXT[plan];rememberPlan(plan);
 c.append(E('p','Piano: '+t[0],'st-strong'),E('p',t[1],'st-note'));
 // The trial (migration sales 027): days left, the last day in full, and what happens next.
 const tr=s.trial;
 if(tr&&tr.ends){const day=new Date(tr.ends).toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Rome'});
  const p=E('p',tr.expired?'La prova è finita il '+day+'.':tr.daysLeft===1?'Ultimo giorno di prova: finisce il '+day+'.':'La prova finisce il '+day+': restano '+tr.daysLeft+' giorni.','st-strong');
  if(tr.expired||tr.daysLeft<=5)p.classList.add('st-warn');c.append(p)}
 // Paying online (api/_sales_billing.js): only when the site has Stripe set up, and only owner and admin see the buttons.
 const buy=Array.isArray(s.buy)?s.buy.filter(p=>PLAN_TEXT[p]&&p!=='prova'):[],manage=C.canManage(role());
 const pay=async(action,data,b)=>{b.disabled=true;error('');notice('Apro la pagina di pagamento…');
  try{const d=await api('billing',{body:{workspace:S.workspace,entity:'billing',action,data}});if(d&&typeof d.url==='string'&&/^https:\/\//.test(d.url)){location.href=d.url;return}throw new Error('Pagina di pagamento non disponibile: riprova tra poco.')}
  catch(e){notice('');error(e.message);b.disabled=false}};
 if(new URLSearchParams(location.search).get('pagamento')==='ok')c.append(E('p','Pagamento ricevuto, grazie. Il piano si aggiorna entro pochi secondi: se vedi ancora quello vecchio, ricarica la pagina.','st-strong'));
 if(buy.length&&manage&&s.subscribed){
  c.append(E('p','Carta, fatture, numero di utenti, cambio di piano e disdetta si gestiscono nella pagina sicura di Stripe.','st-note'));
  const row=E('div',undefined,'st-actions'),b=B('Gestisci abbonamento',()=>pay('portal',{},b),'st-btn st-primary');row.append(b);c.append(row);
 }else if(buy.length&&manage){
  c.append(E('p','Scegli un piano','st-strong'),E('p','Si paga con carta nella pagina sicura di Stripe, un utente per ogni persona del workspace. Prima di pagare vedi il totale; puoi disdire quando vuoi.','st-note'));
  // Prices are net of VAT: a company based in Italy pays 22% on top, a company abroad pays the price as it is.
  const en=!!(root.RadixI18n&&root.RadixI18n.en);let seat=null;try{seat=localStorage.getItem('rx-bill-country')}catch{}
  const cl=E('label',undefined,'st-field'),csel=E('select');csel.id='st-bill-country';cl.append(E('span','Sede della tua azienda'),csel);
  for(const [k,t] of [['IT','Italia'],['other','Altro paese']]){const o=E('option',t);o.value=k;csel.append(o)}
  csel.value=seat==='IT'||seat==='other'?seat:en?'other':'IT';
  const vat=E('p','','st-note');const say=()=>{vat.textContent=csel.value==='IT'?'Prezzi IVA esclusa: per le aziende con sede in Italia si aggiunge l’IVA al 22%.':'Prezzi IVA esclusa: per le aziende con sede fuori dall’Italia il prezzo resta questo.'};say();
  csel.addEventListener('change',()=>{try{localStorage.setItem('rx-bill-country',csel.value)}catch{}say()});
  c.append(cl,vat);
  const list=E('div',undefined,'st-plans');
  for(const p of buy){const box=E('div',undefined,'st-plan'+(p===plan?' st-plan-on':''));box.append(E('b',PLAN_TEXT[p][0]),E('span',PLAN_PRICE[p]+' € per utente al mese, IVA esclusa','st-plan-price'),E('small',PLAN_TEXT[p][1]));
   const b=B('Scegli '+PLAN_TEXT[p][0],()=>pay('checkout',{plan:p,country:csel.value},b),'st-btn st-primary');box.append(b);list.append(box)}
  c.append(list);
 }else if(buy.length&&plan==='prova')c.append(E('p','Il piano lo sceglie e lo paga un owner o un admin del workspace.','st-note'));
 else if(plan==='prova'){const how=E('p','Per continuare dopo la prova scegli un piano: Completo, Avanzato o Extreme. Scrivi a ','st-note');const m=A('sales@salesorbis.com','mailto:sales@salesorbis.com');m.setAttribute('data-i18n-skip','');how.append(m,' e lo attiviamo noi; i tuoi dati restano dove sono.');c.append(how)}
 const lim=s.limits||{},use=s.usage||{},rows=PLAN_METER.filter(([k])=>lim[k]>0);
 if(rows.length){
  c.append(E('p','I tuoi limiti di questo mese','st-strong'));
  const ul=E('ul',undefined,'st-list');rows.forEach(([k,txt])=>ul.append(E('li',txt.replace('{0}',String(use[k]||0)).replace('{1}',String(lim[k])))));
  c.append(ul,E('p','Si azzerano il primo di ogni mese.','st-note'));
 }
 return c;
}
function rememberPlan(plan){try{localStorage.setItem('rx-ws-plan',plan)}catch{}}
async function show(){
 const id=C.sectionFromHash(location.hash,PRODUCT),gen=++S.gen;S.section=id;
 drawNav();drawWorkspace();error('');notice('');
 const out=$('st-section');if(!out)return;out.replaceChildren();
 const s=C.SECTIONS.find(x=>x.id===id);const h=E('header',undefined,'st-section-head');h.append(E('h2',s.label),E('p',s.hint,'st-sub'));out.append(h);
 const body=E('div',undefined,'st-cards');out.append(body);
 try{await R[id](body)}catch(e){if(gen===S.gen)error(e.message||String(e))}
}
function start(){
 if(PRODUCT){document.title='Sales Orbis · Impostazioni';const eb=document.querySelector('.st-eyebrow');if(eb)eb.textContent='Sales Orbis · Impostazioni';
  const lead=document.querySelector('.st-lead');if(lead)lead.textContent='Profilo e password, chi lavora nel workspace, caselle email, calendari, valuta e regole del CRM: tutto in un posto.'}
 const sel=$('st-workspace');if(sel)sel.addEventListener('change',()=>{if(S.busy){sel.value=S.workspace;return}S.workspace=sel.value||null;show()});
 root.addEventListener('hashchange',show);
 me();show();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})(typeof globalThis!=='undefined'?globalThis:this);
