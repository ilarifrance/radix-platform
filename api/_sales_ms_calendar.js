'use strict';
/* Outlook calendar in both directions (Microsoft Graph, delegated Calendars.ReadWrite), for whoever connected their own
   Microsoft 365 mailbox in Impostazioni › Caselle email (sales_mailboxes.created_by): the same sign-in gives the calendar.
   - busy(): that person's Outlook events between two moments, read live (nothing stored), for «Calendario» and the free slots.
   - sync(): after a task or a planned call / meeting is saved, changed or deleted in the CRM, the matching Outlook event is
     created, moved or removed. A task goes to the calendar of its assignee (else of who saved it), a call or meeting to the
     calendar of who saved it. The event is found again through a named property holding «tasks:<id>» / «interactions:<id>»
     (api/_ms_oauth.js), so no column is added. Tasks done or without a due date, and calls / meetings already past, have no event.
   Never throws to the caller: the CRM record is already saved, the answer only says what happened to the calendar
   ('created' | 'updated' | 'removed' | 'none' | 'reconnect' | 'error' | null when the person has no Microsoft mailbox). */
const providers=require('./_oauth_providers');
const TASK_MIN=30,MEET_MIN=60,TIMEOUT=8000;
const KIND={call:'Chiamata',meeting:'Riunione'};
async function mailboxOf(sql,workspace,user){
 const r=await sql("SELECT workspace_id,id,from_email,provider,oauth_ciphertext,oauth_iv,oauth_tag FROM sales_mailboxes WHERE workspace_id=$1 AND created_by=$2 AND provider IN ('microsoft','google') AND oauth_ciphertext IS NOT NULL ORDER BY (provider='microsoft') DESC,id LIMIT 1",[workspace,user]);
 return r[0]||null;
}
// The access token of the person's calendar: {token} | {state:'reconnect'} | null (no Microsoft mailbox, or not configured).
async function access(sql,{workspace,user,env,fetchImpl}){
 if(!providers.NAMES.some(n=>providers.ALL[n].configured(env)))return null;
 const m=await mailboxOf(sql,workspace,user);if(!m)return null;
 m.provider=m.provider||'microsoft';
 const P=providers.of(m.provider);if(!P||!P.configured(env))return null;
 let rt;try{rt=P.openToken(m,env)}catch{return {state:'reconnect',address:m.from_email,provider:m.provider}}
 let t;try{t=await P.refreshCal(env,rt,fetchImpl)}catch(e){if(e&&e.code==='EAUTH')return {state:'reconnect',address:m.from_email,provider:m.provider};throw e}
 if(t.refresh_token&&t.refresh_token!==rt){const e=P.sealToken(t.refresh_token,workspace,m.id,env);await sql('UPDATE sales_mailboxes SET oauth_ciphertext=$3,oauth_iv=$4,oauth_tag=$5 WHERE workspace_id=$1 AND id=$2',[workspace,m.id,e.oauth_ciphertext,e.oauth_iv,e.oauth_tag])}
 return {token:t.access_token,address:m.from_email,provider:m.provider,api:P};
}
const within=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error('timeout')),ms).unref?.())]);
// {rows:[{start,end,allDay,summary?}], source:{id:'microsoft',status,address}} or null when the person has no Microsoft mailbox.
async function busy(sql,{workspace,user,from,to,env=process.env,fetchImpl=fetch}){
 let prov='microsoft';
 try{
  const a=await access(sql,{workspace,user,env,fetchImpl});if(!a)return null;
  prov=a.provider;
  if(!a.token)return {rows:[],source:{id:prov,status:'reconnect',address:a.address}};
  // Events this CRM wrote for its own tasks and meetings are already on the page as such: not a second time as «Occupato».
  const rows=(await within(a.api.listEvents(a.token,{from,to},fetchImpl),TIMEOUT)).filter(r=>!r.own).map(({own,...r})=>r);
  return {rows,source:{id:prov,status:'ok',address:a.address}};
 }catch(e){return {rows:[],source:{id:prov,status:e&&e.code==='EREAD'?'reconnect':'error'}}}
}
// What the record should look like on the calendar: {user, event|null}. null event = no event (remove it if there).
async function plan(sql,{workspace,entity,id,actor}){
 if(entity==='tasks'){
  const r=(await sql(`SELECT t.title,t.due_at,t.assignee_id,t.status,c.name AS contact,co.name AS company FROM sales_tasks t
   LEFT JOIN sales_contacts c ON c.workspace_id=t.workspace_id AND c.id=t.contact_id LEFT JOIN sales_companies co ON co.workspace_id=t.workspace_id AND co.id=t.company_id
   WHERE t.workspace_id=$1 AND t.id=$2`,[workspace,id]))[0];
  if(!r)return {user:actor,event:null};
  const user=r.assignee_id||actor,start=r.due_at?Date.parse(new Date(r.due_at).toISOString()):NaN;
  if(!Number.isFinite(start)||r.status==='done')return {user,event:null};
  return {user,event:{title:r.title,start,minutes:TASK_MIN,note:[r.contact,r.company].filter(Boolean).join(' · ')}};
 }
 if(entity==='interactions'){
  const r=(await sql(`SELECT i.title,i.kind,i.occurred_at,i.body,c.name AS contact,co.name AS company FROM sales_interactions i
   LEFT JOIN sales_contacts c ON c.workspace_id=i.workspace_id AND c.id=i.contact_id LEFT JOIN sales_companies co ON co.workspace_id=i.workspace_id AND co.id=i.company_id
   WHERE i.workspace_id=$1 AND i.id=$2`,[workspace,id]))[0];
  if(r&&!KIND[r.kind])return null;
  if(!r)return {user:actor,event:null};
  const start=Date.parse(new Date(r.occurred_at).toISOString());
  if(!Number.isFinite(start)||start<Date.now())return {user:actor,event:null,keep:!!r};
  return {user:actor,event:{title:r.title,start,minutes:MEET_MIN,note:[[r.contact,r.company].filter(Boolean).join(' · '),r.body].filter(Boolean).join('\n\n')}};
 }
 return null;
}
async function sync(sql,{workspace,entity,id,actor,env=process.env,fetchImpl=fetch}){
 try{
  if(!['tasks','interactions'].includes(entity)||typeof id!=='string')return null;
  const p=await plan(sql,{workspace,entity,id,actor});if(!p||p.keep)return null;
  const a=await access(sql,{workspace,user:p.user,env,fetchImpl});if(!a)return null;
  if(!a.token)return 'reconnect';
  const key=entity+':'+id;
  return await within(p.event?a.api.putEvent(a.token,{key,...p.event},fetchImpl):a.api.deleteEvent(a.token,key,fetchImpl),TIMEOUT);
 }catch(e){return e&&e.code==='EREAD'?'reconnect':'error'}
}
module.exports={busy,sync,plan,TASK_MIN,MEET_MIN};
