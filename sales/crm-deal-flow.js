'use strict';
/* Opportunità: scheda di dettaglio a lato (senza cambiare pagina) e domande al cambio fase.
   - RadixDealFlow.openDetail(ctx): pannello laterale con i dati della trattativa, azienda, contatto, attività e
     interazioni (una lettura Customer360), con «Cambia fase», «Registra attività» e «Nuovo promemoria».
   - RadixDealFlow.moveDeal(ctx): dialogo del cambio fase — «Hai svolto attività?», prossimi passi consigliati dal
     playbook della nuova fase e promemoria di ricontatto (giorni a scelta) — poi sposta e crea solo ciò che la persona
     ha confermato. Nessuna AI, nessun invio: solo i comandi normali di /api/sales (sales/crm-deal-flow-core.js).
   ctx: {workspace, deal, stages, canWrite, onDone(msg), say(msg)}. */
(function(){
const C=window.RadixDealFlowCore;if(!C)return;
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=String(text);if(cls)n.className=cls;return n};
const money=c=>Number.isFinite(Number(c))&&c!==null&&c!==''?'€ '+new Intl.NumberFormat('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(c)/100):'—';
const day=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(v||''));return m?m[3]+'/'+m[2]+'/'+m[1]:'—'};
async function post(ws,entity,action,data){
 const r=await fetch('/api/sales',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json','x-radix-sales':'1'},body:JSON.stringify({workspace:ws,entity,action,data})});
 let d={};try{d=await r.json()}catch{d={}}
 if(!r.ok){const m=typeof d.error==='string'?d.error:d.error&&d.error.message;throw Object.assign(new Error(m||('Errore ('+r.status+')')),{status:r.status})}
 return d}
async function related(ws,deal){
 const p=new URLSearchParams({entity:'customer360',subject:'opportunities',id:deal.id,workspace:ws});
 const r=await fetch('/api/sales?'+p,{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw new Error('Dettagli non disponibili ('+r.status+').');
 const d=await r.json(),list=Array.isArray(d&&d.rows)?d.rows.filter(x=>x&&x.record&&typeof x.entity==='string'):[];
 const of=e=>list.filter(x=>x.entity===e).map(x=>x.record);
 return {company:of('companies').find(c=>c.id===deal.company_id)||null,contact:of('contacts').find(c=>c.id===deal.contact_id)||null,
  tasks:of('tasks').filter(t=>t.opportunity_id===deal.id),interactions:of('interactions').filter(i=>i.opportunity_id===deal.id)}}

/* ---------- Dialogo del cambio fase ---------- */
function ask(ctx,stage,tasks){
 return new Promise(resolve=>{
  const deal=ctx.deal,dlg=E('dialog',undefined,'df-dialog');let result=null;
  const form=E('form');form.method='dialog';
  form.append(E('h2','Sposta «'+(deal.title||'Opportunità')+'» in «'+(stage.title||'Fase')+'»'));
  if(stage.task_title)form.append(E('p','La fase crea già da sola l’attività «'+stage.task_title+'».','df-note'));
  // 1. Attività svolte
  const s1=E('section',undefined,'df-sec');s1.append(E('h3','Hai svolto delle attività su questa opportunità?'));
  const kind=E('select');kind.setAttribute('aria-label','Tipo di attività svolta');
  const none=E('option','No, nessuna da registrare');none.value='';kind.append(none);C.KINDS.forEach(([v,t])=>{const o=E('option','Sì · '+t);o.value=v;kind.append(o)});
  const body=E('textarea');body.rows=3;body.maxLength=2000;body.placeholder='Cosa è successo? (facoltativo)';body.hidden=true;body.setAttribute('aria-label','Note sull’attività svolta');
  kind.onchange=()=>{body.hidden=!kind.value;if(kind.value)body.focus()};
  s1.append(kind,body);form.append(s1);
  // 2. Prossimi passi
  const s2=E('section',undefined,'df-sec');s2.append(E('h3','Prossimi passi consigliati per questa fase'));
  const rows=[];
  const addRow=(title,label,days,checked,custom)=>{
   const row=E('div',undefined,'df-row'),cb=E('input');cb.type='checkbox';cb.checked=!!checked;
   const lab=E('label');lab.append(cb);
   let titleInput=null;
   if(custom){titleInput=E('input');titleInput.type='text';titleInput.maxLength=160;titleInput.placeholder='Altra attività…';titleInput.setAttribute('aria-label','Titolo della nuova attività');lab.append(' ',titleInput);titleInput.oninput=()=>{cb.checked=!!titleInput.value.trim()}}
   else lab.append(' '+label);
   const wrap=E('span',undefined,'df-days');wrap.append(' tra ');
   const n=E('input');n.type='number';n.min='0';n.max='365';n.value=String(days);n.setAttribute('aria-label','Giorni');wrap.append(n,' giorni');
   row.append(lab,wrap);s2.append(row);rows.push({cb,n,title,titleInput});};
  const rc=C.recontact(stage);
  addRow('Ricontattare «'+(deal.title||'Opportunità')+'»','Promemoria di ricontatto',rc.days,rc.checked);
  for(const s of C.suggestions(stage,deal,tasks,window.RadixCrmPlaybook,Date.now()))addRow(s.title,s.label,s.days,true);
  addRow('','',7,false,true);
  s2.append(E('p','Le attività finiscono in «Attività» con scadenza alle 9:00 del giorno indicato; puoi cambiare i giorni o togliere la spunta.','df-note'));
  form.append(s2);
  const err=E('p',undefined,'df-err');err.hidden=true;form.append(err);
  const bar=E('div',undefined,'df-bar'),ok=E('button','Conferma spostamento','df-ok');ok.type='submit';ok.value='ok';
  const no=E('button','Annulla');no.type='button';no.onclick=()=>dlg.close();bar.append(ok,no);form.append(bar);
  // In English the tasks are saved as the person read them: translated, without the Italian «[Playbook …]» prefix.
  const I=window.RadixI18n,loc=t=>I&&I.en?I.t(C.tagOf(t)):t;
  form.addEventListener('submit',e=>{e.preventDefault();
   const picked=rows.filter(r=>r.cb.checked&&(r.titleInput?r.titleInput.value.trim():r.title));
   result={activity:kind.value?{kind:kind.value,body:body.value}:null,tasks:picked.map(r=>({title:r.titleInput?r.titleInput.value:loc(r.title),days:r.n.value}))};dlg.close()});
  dlg.addEventListener('close',()=>{dlg.remove();resolve(result)});
  dlg.append(form);document.body.append(dlg);dlg.showModal();ok.focus();
 })}

async function moveDeal(ctx){
 const deal=ctx.deal,stage=ctx.stage;
 if(!ctx.canWrite||!deal||!stage||stage.id===deal.stage_id)return false;
 if(!globalThis.crypto||!crypto.randomUUID){(ctx.say||alert)('Cambio fase non disponibile: apri la pagina in HTTPS.');return false}
 let tasks=[];try{tasks=(await related(ctx.workspace,deal)).tasks}catch{tasks=[]}
 const choice=await ask(ctx,stage,tasks);if(!choice)return false;
 let moved;
 try{moved=await post(ctx.workspace,'opportunities','transition',{id:deal.id,version:deal.version,stage_id:stage.id,key:crypto.randomUUID()})}
 catch(e){(ctx.say||alert)(e.status===409?'Conflitto: l’opportunità è cambiata nel frattempo. Aggiorna e riprova.':(e.message||'Spostamento non riuscito.'));if(ctx.onDone)await ctx.onDone();return false}
 const row=moved&&moved.rows&&moved.rows[0],NP=window.RadixPipelineMove;
 if(NP&&NP.nextProbability){const p=NP.nextProbability(deal,ctx.stages,stage);if(p!=null&&row&&row.version!=null){try{await post(ctx.workspace,'opportunities','update',{id:deal.id,version:row.version,probability:p})}catch{}}}
 const pay=C.payloads(deal,choice,{now:Date.now(),assignee:ctx.assignee}),failed=[];let made=0;
 if(pay.interaction){try{await post(ctx.workspace,'interactions','create',pay.interaction);made++}catch(e){failed.push(e.message)}}
 for(const t of pay.tasks){try{await post(ctx.workspace,'tasks','create',t);made++}catch(e){failed.push(e.message)}}
 const msg='Spostata in «'+stage.title+'»'+(made?' · '+made+(made===1?' voce registrata.':' voci registrate.'):'.')+(failed.length?' Non registrate: '+failed.length+' ('+failed[0]+').':'');
 if(ctx.onDone)await ctx.onDone(msg);else if(ctx.say)ctx.say(msg);
 return true}

/* ---------- Scheda laterale ---------- */
let open=null;
function closeDetail(){if(open){open.remove();open=null;document.removeEventListener('keydown',onKey)}}
function onKey(e){if(e.key==='Escape')closeDetail()}
function field(label,value){const d=E('div',undefined,'df-f');d.append(E('span',label,'df-l'),E('span',value===null||value===undefined||value===''?'—':value,'df-v'));return d}
function link(href,text){const a=E('a',text);a.href=href;return a}
function personBlock(title,rec,fields){const s=E('section',undefined,'df-sec');s.append(E('h3',title));
 if(!rec){s.append(E('p','Non collegato.','df-note'));return s}
 s.append(field('Nome',rec.name));for(const [l,k,mk] of fields){const v=rec[k];if(!v){s.append(field(l,'—'));continue}const d=E('div',undefined,'df-f');d.append(E('span',l,'df-l'));d.append(mk?link(mk+v,v):E('span',v,'df-v'));s.append(d)}return s}
function openDetail(ctx){
 closeDetail();const deal=ctx.deal;if(!deal)return;
 const back=E('div',undefined,'df-back');back.onclick=closeDetail;
 const aside=E('aside',undefined,'df-drawer');aside.setAttribute('role','dialog');aside.setAttribute('aria-label','Dettaglio opportunità');
 const wrap=E('div');wrap.append(back,aside);document.body.append(wrap);open=wrap;document.addEventListener('keydown',onKey);
 const stageOf=id=>(ctx.stages||[]).find(s=>s.id===id);
 const head=E('header',undefined,'df-head');const close=E('button','Chiudi','df-close');close.type='button';close.onclick=closeDetail;head.append(E('h2',deal.title||'Opportunità'),close);aside.append(head);
 const open1=!deal.outcome||deal.outcome==='open';
 const st=stageOf(deal.stage_id),prob=deal.probability!=null&&deal.probability!==''?deal.probability:(st&&st.probability!=null?st.probability:null);
 const main=E('section',undefined,'df-sec');
 main.append(field('Fase',st?st.title:'—'),field('Valore',money(deal.amount_cents)),field('Probabilità',prob==null?'—':prob+'%'),field('Chiusura prevista',day(deal.expected_close)),field('Esito',deal.outcome==='won'?'Vinta':deal.outcome==='lost'?'Persa'+(deal.lost_reason?' · '+deal.lost_reason:''):'Aperta'));
 {const F=window.RadixCrmFx,x=F&&F.node(deal,'df-v');if(x){const d=E('div',undefined,'df-f');d.append(E('span','Seconda valuta','df-l'),x);main.children[1].after(d)}}
 aside.append(main);
 // «Campi aggiunti» of the opportunity (migration 025): the values this one has, under the main data.
 customHost(ctx.workspace);
 if(window.RadixCrmCustom)window.RadixCrmCustom.load().then(()=>{if(open!==wrap)return;const g=window.RadixCrmCustom.group('opportunities',deal);if(!g)return;for(const it of g.items)main.append(field(it.label,it.text))}).catch(()=>{});
 if(ctx.canWrite){const eb=E('button','Modifica','df-edit');eb.type='button';eb.onclick=()=>editDeal(ctx);head.insertBefore(eb,close)}
 // Stage bar: the pipeline's stages in order; a click on another stage opens the move dialog. Then «Vinta» and «Persa».
 const bar=C.stageBar(ctx.stages,deal);
 if(bar.length&&open1){
  const nav=E('div',undefined,'df-stages');nav.setAttribute('role','group');nav.setAttribute('aria-label','Fasi della pipeline');
  bar.forEach(x=>{const b=E('button',x.title,'df-stage df-stage-'+x.state);b.type='button';b.setAttribute('data-i18n-ctx','stage');
   if(x.state==='current'){b.setAttribute('aria-current','step');b.disabled=true}
   else if(!ctx.canWrite)b.disabled=true;
   else{b.title='Sposta in «'+x.title+'»';b.onclick=async()=>{const stage=(ctx.stages||[]).find(s=>s.id===x.id);if(!stage)return;nav.querySelectorAll('button').forEach(n=>{n.disabled=true});const done=await moveDeal({...ctx,stage});if(done)closeDetail();else nav.querySelectorAll('button').forEach(n=>{n.disabled=n.getAttribute('aria-current')==='step'})}}
   nav.append(b)});
  main.before(nav);
 }
 if(ctx.canWrite&&open1){
  const out=E('div',undefined,'df-bar df-outcome'),won=E('button','Vinta','df-won'),lost=E('button','Persa','df-lost');won.type='button';lost.type='button';
  won.onclick=()=>closeDeal(ctx,'won');lost.onclick=()=>closeDeal(ctx,'lost');out.append(won,lost);main.before(out);
 }
 const body=E('div');body.append(E('p','Caricamento dei dettagli…','df-note'));aside.append(body);
 related(ctx.workspace,deal).then(r=>{
  if(open!==wrap)return;body.replaceChildren();
  body.append(personBlock('Azienda',r.company,[['Sito','website'],['Email','email','mailto:'],['Telefono','phone','tel:'],['Città','city']]));
  body.append(personBlock('Contatto',r.contact,[['Ruolo','role'],['Email','email','mailto:'],['Telefono','phone','tel:']]));
  const ts=E('section',undefined,'df-sec');ts.append(E('h3','Attività'));
  const openTasks=r.tasks.filter(t=>t.status!=='done').sort((a,b)=>String(a.due_at||'9').localeCompare(String(b.due_at||'9')));
  if(!openTasks.length)ts.append(E('p','Nessuna attività aperta.','df-note'));
  openTasks.slice(0,8).forEach(t=>ts.append(E('p',(t.title||'Attività')+' · '+(t.due_at?day(t.due_at):'senza scadenza'),'df-item')));
  // «Aggiungi attività» (sales/crm-activity.js): one window, da fare or già fatta, kind, day and time. With it the
  // activities come first in the panel: what to do next is what one opens a deal for.
  const A=window.RadixCrmActivity;
  if(A&&ctx.canWrite&&open1){const add=E('button','Aggiungi attività','df-ok df-add-act');add.type='button';
   add.onclick=()=>A.open({name:deal.title,who:(r.contact&&r.contact.name)||(r.company&&r.company.name)||deal.title,links:{opportunity_id:deal.id,company_id:deal.company_id||null,contact_id:deal.contact_id||null},members:[],me:ctx.assignee||deal.owner_id||null,
    post:(entity,data)=>post(ctx.workspace,entity,'create',data),onDone:async msg=>{if(ctx.onDone)await ctx.onDone(msg);openDetail(ctx)}});
   ts.append(add);body.prepend(ts)}
  else body.append(ts);
  // Meeting notes first, whole: they are what the team reads again before the next call.
  const ms=E('section',undefined,'df-sec');ms.append(E('h3','Note di riunione'));
  const meets=r.interactions.filter(i=>i.kind==='meeting').sort((a,b)=>String(b.occurred_at||'').localeCompare(String(a.occurred_at||'')));
  if(!meets.length)ms.append(E('p','Nessuna nota di riunione.','df-note'));
  meets.slice(0,10).forEach(i=>ms.append(noteCard(i)));
  if(ctx.canWrite){const nb=E('button','+ Nota di riunione','df-add-note');nb.type='button';nb.onclick=()=>meetingNote({workspace:ctx.workspace,name:deal.title,link:{opportunity_id:deal.id,company_id:deal.company_id||null,contact_id:deal.contact_id||null},assignee:deal.owner_id||ctx.assignee||null,onDone:async()=>{if(ctx.onDone)await ctx.onDone('Nota di riunione salvata.');openDetail(ctx)}});ms.append(nb)}
  body.append(ms);
  const is=E('section',undefined,'df-sec');is.append(E('h3','Interazioni recenti'));
  const ints=r.interactions.filter(i=>i.kind!=='meeting').sort((a,b)=>String(b.occurred_at||'').localeCompare(String(a.occurred_at||'')));
  if(!ints.length)is.append(E('p','Nessuna interazione registrata.','df-note'));
  ints.slice(0,6).forEach(i=>{const p=E('p',undefined,'df-item');p.append(E('b',(i.title||C.kindLabel(i.kind))),' · '+day(i.occurred_at));if(i.body)p.append(E('br'),i.body.length>240?i.body.slice(0,240)+'…':i.body);is.append(p)});
  body.append(is);
  if(ctx.canWrite&&open1&&!window.RadixCrmActivity){
   const sec=E('section',undefined,'df-sec');sec.append(E('h3','Aggiungi'));
   const bar=E('div',undefined,'df-bar');
   const act=E('button','Registra attività svolta');act.type='button';act.onclick=()=>quickAdd(ctx,'activity',()=>openDetail(ctx));
   const rem=E('button','Nuovo promemoria');rem.type='button';rem.onclick=()=>quickAdd(ctx,'task',()=>openDetail(ctx));
   bar.append(act,rem);
   sec.append(bar);body.append(sec);
  }
  const more=E('p',undefined,'df-note');// The full record (fields, contact journey, activities): Sales Orbis shows the CRM at /crm.
  const crm=window.RadixCrmProduct&&window.RadixCrmProduct.here()?'/crm':'/radix-sales.html';
  more.append(link(crm+'?ws='+encodeURIComponent(ctx.workspace)+'&opportunita='+encodeURIComponent(deal.id)+'#opportunities','Apri la scheda completa: campi, percorso del contatto e altre azioni'));body.append(more);
 }).catch(e=>{if(open===wrap){body.replaceChildren(E('p',e.message||'Dettagli non disponibili.','df-err'))}});
 close.focus();
}
// Host for crm-custom-fields.js on a page without the CRM app (the Pipeline): the same two calls, on /api/sales.
function customHost(ws){
 if(window.RadixSalesApp||!window.RadixCrmCustom)return;
 window.RadixCrmCustomHost={state:{workspace:ws},api:async(entity,o)=>{
  if(o&&o.body)return post(ws,o.body.entity,o.body.action,o.body.data);
  const r=await fetch('/api/sales?'+new URLSearchParams({entity,workspace:ws,offset:'0'}),{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw new Error('Errore ('+r.status+')');return r.json()}}}
// One meeting note, whole: title, date and the text with its line breaks; a long one opens with «Mostra tutto».
function noteCard(i){
 const box=E('article',undefined,'df-meet');const h=E('p',undefined,'df-meet-h');h.append(E('b',i.title||'Riunione'),' · '+day(i.occurred_at));box.append(h);
 const t=String(i.body||'');if(!t)return box;
 const p=E('p',t.length>600?t.slice(0,600)+'…':t,'df-meet-b');box.append(p);
 if(t.length>600){const more=E('button','Mostra tutto','df-more');more.type='button';more.onclick=()=>{p.textContent=t;more.remove()};box.append(more)}
 return box}
/* «Nota di riunione»: title, day, who was there, the notes and (optional) the next step, in one dialog. Saved as an
   interaction of kind «meeting» on the opportunity / contact / company of ctx.link, so it shows on each of them; the
   next step becomes a task. ctx: {workspace, name, link:{opportunity_id?,company_id?,contact_id?}, assignee, onDone}. */
function meetingNote(ctx){
 const I=window.RadixI18n,en=!!(I&&I.en),dlg=E('dialog',undefined,'df-dialog df-meeting'),form=E('form');form.method='dialog';
 form.append(E('h2','Nota di riunione'));
 const lab=(text,control)=>{const l=E('label',text,'df-lab');l.append(control);form.append(l);return control};
 const title=lab('Titolo',E('input'));title.type='text';title.maxLength=200;title.value=(en?'Meeting · ':'Riunione · ')+(ctx.name||'');
 const now=new Date(),pad=n=>String(n).padStart(2,'0'),today=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate());
 const date=lab('Data',E('input'));date.type='date';date.value=today;date.max='9999-12-31';date.required=true;
 const who=lab('Partecipanti',E('input'));who.type='text';who.maxLength=200;who.placeholder='Es. Mario Rossi, Anna Bianchi';
 const notes=lab('Note',E('textarea'));notes.rows=10;notes.maxLength=3600;notes.placeholder='Di cosa avete parlato, decisioni prese, punti aperti…';
 const next=lab('Prossimo passo (facoltativo): diventa un’attività',E('input'));next.type='text';next.maxLength=160;next.placeholder='Es. Inviare la proposta';
 const days=E('input');days.type='number';days.min='0';days.max='365';days.value='3';days.setAttribute('aria-label','Giorni');const w=E('p',undefined,'df-days');w.append('Scadenza tra ',days,' giorni');form.append(w);
 const err=E('p',undefined,'df-err');err.hidden=true;form.append(err);
 const bar=E('div',undefined,'df-bar'),ok=E('button','Salva la nota','df-ok');ok.type='submit';const no=E('button','Annulla');no.type='button';no.onclick=()=>dlg.close();bar.append(ok,no);form.append(bar);
 form.addEventListener('submit',async e=>{e.preventDefault();err.hidden=true;
  const t=title.value.trim(),n=notes.value.trim(),p=who.value.trim().replace(/\s+/g,' ');
  if(!t){err.textContent='Scrivi un titolo.';err.hidden=false;title.focus();return}
  if(!n){err.textContent='Scrivi le note della riunione.';err.hidden=false;notes.focus();return}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date.value)){err.textContent='Indica la data della riunione.';err.hidden=false;date.focus();return}
  // Today: the time of saving; another day: noon of that day (the note is about the day, not the minute).
  const when=date.value===today?new Date():new Date(date.value+'T12:00:00');
  const link={};for(const k of ['opportunity_id','company_id','contact_id'])if(ctx.link&&ctx.link[k])link[k]=ctx.link[k];
  ok.disabled=true;
  try{await post(ctx.workspace,'interactions','create',{title:t,kind:'meeting',occurred_at:when.toISOString().slice(0,19)+'Z',body:(p?(en?'Attendees: ':'Partecipanti: ')+p+'\n\n':'')+n,...link});
   const step=next.value.trim();
   if(step){try{await post(ctx.workspace,'tasks','create',{title:step.slice(0,200),...link,assignee_id:ctx.assignee||null,priority:'normal',status:'todo',due_at:C.dueAt(days.value,Date.now())})}catch(x){(ctx.say||(()=>{}))('Nota salvata, ma non l’attività: '+(x.message||''))}}
   dlg.close();if(ctx.onDone)await ctx.onDone()}
  catch(x){err.textContent=x.message||'Non salvato.';err.hidden=false;ok.disabled=false}});
 dlg.addEventListener('close',()=>dlg.remove());dlg.append(form);document.body.append(dlg);dlg.showModal();notes.focus();
}
/* «Modifica» from the panel: name, amount (both currencies when the workspace has two), close date, probability and the
   added fields, without leaving the page. Only what changed is sent. */
function editDeal(ctx){
 const deal=ctx.deal,F=window.RadixCrmFx,dlg=E('dialog',undefined,'df-dialog df-editdeal'),form=E('form');form.method='dialog';
 form.append(E('h2','Modifica l’opportunità'));
 const lab=(text,control,host)=>{const box=E('div');const l=E('label',text,'df-lab');l.append(control);box.append(l);(host||form).append(box);return control};
 const title=lab('Nome dell’opportunità *',E('input'));title.type='text';title.name='title';title.maxLength=200;title.value=deal.title||'';
 const amount=lab('Importo €',E('input'));amount.type='text';amount.name='amount';amount.inputMode='decimal';amount.value=F?F.fmt(deal.amount_cents??0):String((Number(deal.amount_cents)||0)/100);
 const grid=E('div',undefined,'df-two');form.append(grid);
 const close=lab('Chiusura prevista',E('input'),grid);close.type='date';close.name='expected_close';close.min='1900-01-01';close.max='9999-12-31';close.value=String(deal.expected_close||'').slice(0,10);
 const prob=lab('Probabilità %',E('input'),grid);prob.type='number';prob.name='probability';prob.min='0';prob.max='100';prob.value=deal.probability==null?'':String(deal.probability);prob.placeholder='Quella della fase';
 const extra=E('div');form.append(extra);
 const err=E('p',undefined,'df-err');err.hidden=true;form.append(err);
 const bar=E('div',undefined,'df-bar'),ok=E('button','Salva','df-ok');ok.type='submit';const no=E('button','Annulla');no.type='button';no.onclick=()=>dlg.close();bar.append(ok,no);form.append(bar);
 const ready=F?F.load(ctx.workspace):Promise.resolve(null);
 ready.then(st=>{if(!dlg.isConnected)return;if(F)F.attach(amount,amount.closest('div'),deal);
  if(window.RadixCrmCustom&&st&&!st.pending){customHost(ctx.workspace);window.RadixCrmCustom.section('opportunities',deal,extra)}});
 form.addEventListener('submit',async e=>{e.preventDefault();err.hidden=true;const bad=(m,el)=>{err.textContent=m;err.hidden=false;if(el)el.focus()};
  const data={},t=title.value.trim();if(!t)return bad('Scrivi il nome dell’opportunità.',title);if(t!==(deal.title||''))data.title=t;
  const c=F?F.parse(amount.value):Math.round(Number(amount.value.replace(',','.'))*100);const cents=c===null?0:c;
  if(!Number.isSafeInteger(cents)||cents<0||cents>9000000000000)return bad('Importo non valido: scrivi ad esempio 24.000 oppure 24.000,50.',amount);
  if(cents!==Number(deal.amount_cents||0))data.amount_cents=cents;
  const d=close.value||null;if(d!==(String(deal.expected_close||'').slice(0,10)||null))data.expected_close=d;
  const pv=prob.value.trim();let p=null;if(pv){p=Number(pv);if(!/^\d+$/.test(pv)||p>100)return bad('La probabilità è un numero da 0 a 100.',prob)}
  if(p!==(deal.probability==null?null:Number(deal.probability)))data.probability=p;
  const fx=F?F.values(form):{};if(fx.error)return bad(fx.error);
  for(const k of ['amount2_cents','exchange_rate']){if(!Object.hasOwn(fx,k))continue;const a=deal[k]??null,b=fx[k];if((a==null&&b==null)||(a!=null&&b!=null&&Number(a)===Number(b)))continue;data[k]=b}
  const custom=window.RadixCrmCustom&&window.RadixCrmCustom.collect(form,deal);if(custom)data.custom=custom;
  if(!Object.keys(data).length){dlg.close();return}
  ok.disabled=true;
  try{await post(ctx.workspace,'opportunities','update',{id:deal.id,version:deal.version,...data});dlg.close();closeDetail();if(ctx.onDone)await ctx.onDone('«'+t+'» aggiornata.')}
  catch(x){bad(x.status===409?'L’opportunità è cambiata nel frattempo: chiudi, premi Aggiorna e riprova.':(x.message||'Non salvato.'));ok.disabled=false}});
 dlg.addEventListener('close',()=>dlg.remove());dlg.append(form);document.body.append(dlg);dlg.showModal();title.focus();
}
// «Vinta» / «Persa» from the panel: one confirmation; a lost deal needs its reason (the server requires it).
function closeDeal(ctx,outcome){
 const deal=ctx.deal,won=outcome==='won',dlg=E('dialog',undefined,'df-dialog'),form=E('form');form.method='dialog';
 form.append(E('h2',(won?'Segnare come vinta «':'Segnare come persa «')+(deal.title||'Opportunità')+'»?'));
 form.append(E('p',won?'L’opportunità esce dalla pipeline e conta tra le vinte in Analisi.':'L’opportunità esce dalla pipeline. Il motivo serve per l’analisi delle perse.','df-note'));
 let reason=null;if(!won){reason=E('input');reason.type='text';reason.maxLength=500;reason.placeholder='Motivo della perdita (es. prezzo, tempi, concorrente)';reason.setAttribute('aria-label','Motivo della perdita');form.append(reason)}
 const err=E('p',undefined,'df-err');err.hidden=true;form.append(err);
 const bar=E('div',undefined,'df-bar'),ok=E('button',won?'Sì, vinta':'Sì, persa','df-ok');ok.type='submit';const no=E('button','Annulla');no.type='button';no.onclick=()=>dlg.close();bar.append(ok,no);form.append(bar);
 form.addEventListener('submit',async e=>{e.preventDefault();err.hidden=true;
  const data={id:deal.id,version:deal.version,outcome};
  if(!won){const r=reason.value.trim();if(!r){err.textContent='Indica il motivo della perdita.';err.hidden=false;reason.focus();return}data.lost_reason=r}
  ok.disabled=true;
  try{await post(ctx.workspace,'opportunities','update',data);dlg.close();closeDetail();if(ctx.onDone)await ctx.onDone('«'+(deal.title||'Opportunità')+'» segnata come '+(won?'vinta.':'persa.'))}
  catch(x){err.textContent=x.status===409?'L’opportunità è cambiata nel frattempo: chiudi, premi Aggiorna e riprova.':(x.message||'Non salvato.');err.hidden=false;ok.disabled=false}});
 dlg.addEventListener('close',()=>dlg.remove());dlg.append(form);document.body.append(dlg);dlg.showModal();(reason||ok).focus();
}
// One activity done, or one reminder, typed in a small dialog.
function quickAdd(ctx,what,again){
 const deal=ctx.deal,dlg=E('dialog',undefined,'df-dialog'),form=E('form');form.method='dialog';
 form.append(E('h2',what==='activity'?'Registra attività svolta':'Nuovo promemoria'));
 let kind=null,body=null,title=null,days=null;
 if(what==='activity'){kind=E('select');kind.setAttribute('aria-label','Tipo');C.KINDS.forEach(([v,t])=>{const o=E('option',t);o.value=v;kind.append(o)});body=E('textarea');body.rows=3;body.maxLength=2000;body.placeholder='Cosa è successo?';body.setAttribute('aria-label','Note');form.append(kind,body)}
 else{title=E('input');title.type='text';title.maxLength=160;title.placeholder='Es. Richiamare per la risposta';title.setAttribute('aria-label','Titolo');days=E('input');days.type='number';days.min='0';days.max='365';days.value='3';days.setAttribute('aria-label','Giorni');const w=E('p');w.append('Tra ',days,' giorni');form.append(title,w)}
 const err=E('p',undefined,'df-err');err.hidden=true;form.append(err);
 const bar=E('div',undefined,'df-bar'),ok=E('button','Salva','df-ok');ok.type='submit';const no=E('button','Annulla');no.type='button';no.onclick=()=>dlg.close();bar.append(ok,no);form.append(bar);
 form.addEventListener('submit',async e=>{e.preventDefault();ok.disabled=true;err.hidden=true;
  const choice=what==='activity'?{activity:{kind:kind.value,body:body.value},tasks:[]}:{activity:null,tasks:[{title:title.value,days:days.value}]};
  const pay=C.payloads(deal,choice,{now:Date.now(),assignee:ctx.assignee});
  try{if(pay.interaction)await post(ctx.workspace,'interactions','create',pay.interaction);else if(pay.tasks[0])await post(ctx.workspace,'tasks','create',pay.tasks[0]);else{err.textContent='Scrivi un titolo.';err.hidden=false;ok.disabled=false;return}
   dlg.close();if(ctx.onDone)await ctx.onDone('Salvato.');again()}
  catch(x){err.textContent=x.message||'Non salvato.';err.hidden=false;ok.disabled=false}});
 dlg.addEventListener('close',()=>dlg.remove());dlg.append(form);document.body.append(dlg);dlg.showModal();(title||body).focus();
}
window.RadixDealFlow={moveDeal,openDetail,closeDetail,meetingNote,editDeal,customHost};
})();
