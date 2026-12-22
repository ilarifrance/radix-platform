'use strict';
/* Reminders of the activities (rules in sales/crm-remind-core.js, table in migration sales 028).
   GET  entity=reminders → the caller's open tasks with a time in the next 8 days (or just past), each with its advance
        («minutes», default 60, null = never) and «by_email». Before migration 028: default for everyone, pending:true.
   POST entity=reminders {task_id, minutes|null, by_email} → the choice for one task of the workspace.
   runEmails(): called by the cron worker (api/_sales_send_worker.js) every 10 minutes; claims a row by setting emailed_at
   first, so an email never leaves twice, and sends it through the product's own box (AUTH_SMTP_*). */
const core=require('../sales/crm-remind-core.js');
const ENTITY='reminders';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const fail=(status,message)=>{const e=new Error(message);e.status=status;throw e};
const MINE="(t.assignee_id=$2 OR (t.assignee_id IS NULL AND (to_jsonb(t)->>'created_by')::integer=$2))";
const WINDOW="t.status<>'done' AND t.due_at IS NOT NULL AND t.due_at>now()-interval '12 hours' AND t.due_at<now()+interval '8 days'";
function query(q){if(Object.keys(q).some(k=>!['entity','workspace'].includes(k))||!uuid(q.workspace))fail(400,'Parametri non validi.');return {workspace:q.workspace,entity:ENTITY}}
function command(body){
 const d=body&&body.data;
 if(!body||!uuid(body.workspace)||!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['task_id','minutes','by_email'].includes(k)))fail(400,'Promemoria non valido.');
 if(!uuid(d.task_id))fail(400,'Attività non valida.');
 const minutes=d.minutes===undefined?core.DEFAULT:d.minutes;
 if(!core.valid(minutes))fail(400,'Anticipo non valido.');
 if(d.by_email!==undefined&&typeof d.by_email!=='boolean')fail(400,'Scelta dell’email non valida.');
 return {workspace:body.workspace,entity:ENTITY,action:'update',data:{task_id:d.task_id,minutes,by_email:d.by_email===true&&minutes!==null}};
}
const shape=(r,custom)=>({id:r.id,title:r.title,due_at:new Date(r.due_at).toISOString(),minutes:custom&&r.custom?(r.minutes===null?null:Number(r.minutes)):core.DEFAULT,by_email:!!(custom&&r.by_email),opportunity_id:r.opportunity_id||null,company_id:r.company_id||null,contact_id:r.contact_id||null});
async function handle(c,{sql,user,method}){
 if(method==='GET'){
  try{
   const rows=await sql('SELECT t.id,t.title,t.due_at,t.opportunity_id,t.company_id,t.contact_id,(r.task_id IS NOT NULL) AS custom,r.minutes,r.by_email FROM sales_tasks t LEFT JOIN sales_task_reminders r ON r.workspace_id=t.workspace_id AND r.task_id=t.id WHERE t.workspace_id=$1 AND '+MINE+' AND '+WINDOW+' ORDER BY t.due_at LIMIT 200',[c.workspace,user]);
   return {rows:rows.map(r=>shape(r,true)),default:core.DEFAULT};
  }catch(e){
   if(!e||e.code!=='42P01')throw e;
   const rows=await sql('SELECT t.id,t.title,t.due_at,t.opportunity_id,t.company_id,t.contact_id FROM sales_tasks t WHERE t.workspace_id=$1 AND '+MINE+' AND '+WINDOW+' ORDER BY t.due_at LIMIT 200',[c.workspace,user]);
   return {rows:rows.map(r=>shape(r,false)),default:core.DEFAULT,pending:true};
  }
 }
 const d=c.data;
 const t=await sql('SELECT 1 FROM sales_tasks t WHERE t.workspace_id=$1 AND t.id=$2',[c.workspace,d.task_id]);
 if(!t.length)fail(404,'Attività non trovata.');
 try{
  await sql('INSERT INTO sales_task_reminders(workspace_id,task_id,minutes,by_email) VALUES($1,$2,$3,$4) ON CONFLICT(workspace_id,task_id) DO UPDATE SET minutes=EXCLUDED.minutes,by_email=EXCLUDED.by_email,emailed_at=NULL,updated_at=now()',[c.workspace,d.task_id,d.minutes,d.by_email]);
 }catch(e){if(e&&e.code==='42P01')fail(503,'La scelta dell’avviso non è ancora attiva in questo archivio: serve la migrazione sales 028 (da approvare). Per ora l’avviso arriva nel CRM un’ora prima.');throw e}
 return {rows:[{task_id:d.task_id,minutes:d.minutes,by_email:d.by_email}]};
}
// Cron: emails of the reminders that are due. mailer = {base, send(msg)} (api/_auth_guard.js mailer) or null.
async function runEmails({sql,mailer,limit=20}){
 const out={reminders:0,reminderErrors:0};
 if(!mailer)return out;
 let rows;
 try{
  rows=await sql("UPDATE sales_task_reminders r SET emailed_at=now() FROM sales_tasks t WHERE r.workspace_id=t.workspace_id AND r.task_id=t.id AND r.by_email AND r.emailed_at IS NULL AND r.minutes IS NOT NULL AND t.status<>'done' AND t.due_at IS NOT NULL AND t.due_at-make_interval(mins=>r.minutes)<=now() AND t.due_at>now()-interval '1 day' AND (r.workspace_id,r.task_id) IN (SELECT r2.workspace_id,r2.task_id FROM sales_task_reminders r2 WHERE r2.by_email AND r2.emailed_at IS NULL ORDER BY r2.updated_at LIMIT "+Number(limit)+") RETURNING t.id,t.title,t.due_at,COALESCE(t.assignee_id,(to_jsonb(t)->>'created_by')::integer) AS user_id");
 }catch(e){if(e&&e.code==='42P01')return out;throw e}
 for(const r of rows){
  try{
   const u=(await sql('SELECT email,name FROM users WHERE id=$1',[r.user_id]))[0];
   if(!u||!u.email)continue;
   await mailer.send({to:u.email,...core.email({title:r.title,due_at:r.due_at,name:u.name},mailer.base)});
   out.reminders++;
  }catch(e){out.reminderErrors++;console.error('reminder email failed',e&&e.code)}
 }
 return out;
}
module.exports={ENTITY,query,command,handle,runEmails};
