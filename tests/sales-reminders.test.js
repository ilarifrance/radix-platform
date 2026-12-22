'use strict';
// Avvisi dei promemoria (Francesco, 12/12): rules, server handler and cron emails with an in-memory sql.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const core=require('../sales/crm-remind-core.js'),rem=require('../api/_sales_reminders.js');
const W='11111111-1111-4111-8111-111111111111',T='22222222-2222-4222-8222-222222222222';
const H=3600000,now=Date.parse('2026-12-14T09:00:00Z');
test('a task rings from its advance until half a day after, never without an advance',()=>{
 const t=m=>({id:T,title:'Chiamare Mario',due_at:'2026-12-14T10:00:00Z',minutes:m});
 assert.equal(core.ringing(t(60),now),true);assert.equal(core.ringing(t(0),now),false);assert.equal(core.ringing(t(1440),now),true);
 assert.equal(core.ringing(t(null),now),false);assert.equal(core.ringing(t(60),now+14*H),false);
 const due=core.due([t(60)],now,[]);assert.equal(due[0].fresh,true);
 assert.equal(core.due([t(60)],now,[core.seenKey(t(60))])[0].fresh,false);
 assert.equal(core.due([t(60)],now,[core.seenKey(t(0))])[0].fresh,true,'a changed advance rings again');
});
test('when in words, Italian and English',()=>{
 assert.equal(core.when('2026-12-14T09:45:00Z',now),'tra 45 minuti');assert.equal(core.when('2026-12-14T10:00:00Z',now),'tra 1 ora');
 assert.equal(core.when('2026-12-14T08:40:00Z',now),'20 minuti fa');assert.equal(core.when('2026-12-14T09:00:30Z',now),'adesso');
 assert.equal(core.when('2026-12-14T11:00:00Z',now,'en'),'in 2 hours');assert.equal(core.when('2026-12-13T09:00:00Z',now,'en'),'1 day ago');
});
test('the command accepts only a task, an advance and the email choice',()=>{
 assert.deepEqual(rem.command({workspace:W,entity:'reminders',action:'create',data:{task_id:T,minutes:1440,by_email:true}}).data,{task_id:T,minutes:1440,by_email:true});
 assert.deepEqual(rem.command({workspace:W,data:{task_id:T,minutes:null,by_email:true}}).data,{task_id:T,minutes:null,by_email:false},'never = no email');
 assert.throws(()=>rem.command({workspace:W,data:{task_id:T,minutes:-1}}),/Anticipo/);
 assert.throws(()=>rem.command({workspace:W,data:{task_id:'x'}}),/Attività/);
 assert.throws(()=>rem.command({workspace:W,data:{task_id:T,other:1}}),/non valido/);
});
test('before migration 028 everyone gets the default and the choice says what is missing',async()=>{
 const missing=Object.assign(new Error('no table'),{code:'42P01'});
 const sql=async q=>{if(/sales_task_reminders/.test(q))throw missing;if(/^SELECT 1/.test(q))return [{}];return [{id:T,title:'Demo',due_at:'2026-12-14T10:00:00Z'}]};
 const r=await rem.handle({workspace:W},{sql,user:7,method:'GET'});
 assert.equal(r.pending,true);assert.equal(r.rows[0].minutes,60);assert.equal(r.rows[0].by_email,false);
 await assert.rejects(rem.handle({workspace:W,data:{task_id:T,minutes:0,by_email:false}},{sql,user:7,method:'POST'}),e=>e.status===503&&/028/.test(e.message));
});
test('with the table a custom row wins, «mai» included',async()=>{
 const sql=async()=>[{id:T,title:'Demo',due_at:'2026-12-14T10:00:00Z',custom:true,minutes:null,by_email:false},{id:W,title:'Altro',due_at:'2026-12-14T11:00:00Z',custom:false,minutes:null,by_email:null}];
 const r=await rem.handle({workspace:W},{sql,user:7,method:'GET'});
 assert.equal(r.rows[0].minutes,null);assert.equal(r.rows[1].minutes,60);assert.equal(r.pending,undefined);
});
test('cron: claims first, sends once through the product box, survives a missing table',async()=>{
 const sent=[],calls=[];
 const sql=async(q,p)=>{calls.push(q);if(/^UPDATE sales_task_reminders/.test(q))return [{id:T,title:'Chiamare Mario',due_at:'2026-12-14T10:00:00Z',user_id:7}];return [{email:'demo@example.com',name:'Demo'}]};
 const out=await rem.runEmails({sql,mailer:{base:'https://salesorbis.com',send:async m=>{sent.push(m)}}});
 assert.equal(out.reminders,1);assert.match(calls[0],/SET emailed_at=now\(\)/);assert.match(calls[0],/emailed_at IS NULL/);
 assert.equal(sent[0].to,'demo@example.com');assert.match(sent[0].subject,/Promemoria: Chiamare Mario/);assert.match(sent[0].text,/salesorbis\.com\/crm#tasks/);
 assert.deepEqual(await rem.runEmails({sql:async()=>{throw Object.assign(new Error('x'),{code:'42P01'})},mailer:{base:'',send:async()=>{}}}),{reminders:0,reminderErrors:0});
 assert.deepEqual(await rem.runEmails({sql,mailer:null}),{reminders:0,reminderErrors:0});
});
test('wiring: API entity, cron hook, loader on every product page, row in the window, migration',()=>{
 const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
 assert.match(read('api/_sales.js'),/reminders\.handle\(/);assert.match(read('api/_sales_send_worker.js'),/_sales_reminders'\)\.runEmails/);
 assert.match(read('sales/crm-product.js'),/crm-remind\.js/);assert.match(read('sales/crm-activity.js'),/'reminders',\{task_id:id/);
 const m=read('migrations/sales/028_task_reminders.sql');assert.match(m,/CREATE TABLE IF NOT EXISTS sales_task_reminders/);assert.match(m,/ON DELETE CASCADE/);
 assert.doesNotMatch(read('sales/crm-remind.js'),/innerHTML/);
});
