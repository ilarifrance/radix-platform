'use strict';
// Sales Orbis: «Crea un account» (api/_sales_signup.js), closed by default, and the first-access questions
// (sales/crm-welcome.js, api/_sales_workspace_settings.js «onboarding»). Fake data only.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const S=require('../api/_sales_signup.js'),W=require('../api/_sales_workspace_settings.js'),guard=require('../api/_auth_guard.js'),{verifyPassword}=require('../api/_auth.js');
const route=require('../api/auth/[action].js');
const env={JWT_SECRET:'segreto-di-prova-solo-per-i-test',PUBLIC_URL:'https://example.test',AUTH_SMTP_HOST:'smtp.example.test',AUTH_SMTP_USER:'u',AUTH_SMTP_PASS:'p',AUTH_MAIL_FROM:'Prova <noreply@example.test>',RADIX_PRODUCT:'sales-orbis'};
const open={...env,SALES_SIGNUP_OPEN:'1'};
const body={name:' Utente  Demo ',email:' Utente@Example.test ',company:'Demo Srl',accept:true};
function db({old=false}={}){const users=[],workspaces=[],members=[],audit=[],log=[];let attempts=0;
 const client=async(strings,...p)=>{const q=strings.join('?').trim();log.push(q);
  if(/FROM auth_attempts/.test(q))return [{by_email:attempts,by_ip:0}];
  if(/^INSERT INTO auth_attempts/.test(q)){attempts++;return []}
  if(/^DELETE FROM auth_attempts/.test(q))return [];
  if(/^SELECT 1 FROM users/.test(q))return users.filter(u=>u.email===p[0]);
  if(/^INSERT INTO users/.test(q)){const u={id:users.length+7,email:p[0],name:p[1],password_hash:p[2]};users.push(u);return [u]}
  if(/^INSERT INTO sales_workspaces/.test(q)){if(old){const e=new Error('column "trial_ends_at" does not exist');e.code='42703';throw e}workspaces.push({id:p[0],name:p[1],days:p[2]});return []}
  if(/^INSERT INTO sales_memberships/.test(q)){members.push({workspace:p[0],user:p[1]});return []}
  if(/^INSERT INTO sales_audit/.test(q)){audit.push(JSON.parse(p[3]));return []}
  if(/^DELETE FROM users/.test(q)){const i=users.findIndex(u=>u.id===p[0]);if(i>=0)users.splice(i,1);return []}
  if(/^DELETE FROM/.test(q))return [];
  throw new Error('query non prevista: '+q)};
 return {client,users,workspaces,members,audit,log}}
const mailer=sent=>()=>({sendMail:async m=>{sent.push(m)}});
test('signup: closed unless SALES_SIGNUP_OPEN=1, and then nothing touches the database',async()=>{
 assert.equal(S.open(env),false);assert.equal(S.open({SALES_SIGNUP_OPEN:'true'}),false);assert.equal(S.open(open),true);
 const d=db();
 await assert.rejects(S.create({client:d.client,env,createTransport:mailer([]),body}),e=>e.status===403);
 assert.equal(d.log.length,0);
});
test('signup: account with a password nobody knows, workspace on a 15-day trial, owner, terms recorded, link by email',async()=>{
 const d=db(),sent=[];
 const r=await S.create({client:d.client,env:open,createTransport:mailer(sent),body,ip:'1.2.3.4',lang:'it',product:'Sales Orbis'});
 assert.deepEqual(r,{ok:true,message:S.DONE});
 assert.equal(d.users.length,1);assert.equal(d.users[0].email,'utente@example.test');assert.equal(d.users[0].name,'Utente Demo');assert.equal(verifyPassword('',d.users[0].password_hash),false);
 assert.equal(d.workspaces.length,1);assert.equal(d.workspaces[0].name,'Demo Srl');assert.equal(d.workspaces[0].days,15);
 assert.deepEqual(d.members,[{workspace:d.workspaces[0].id,user:7}]);assert.equal(d.audit[0].accepted,true);
 assert.match(d.log.find(q=>/^INSERT INTO sales_workspaces/.test(q)),/'prova', now\(\) \+ make_interval/);assert.match(d.log.find(q=>/^INSERT INTO sales_memberships/.test(q)),/'owner'/);
 assert.equal(sent.length,1);assert.equal(sent[0].to,'utente@example.test');assert.match(sent[0].subject,/Scegli la tua password/);assert.match(sent[0].text,/15 giorni di prova/);
 const token=/\/crm#reset=([\w.-]+)/.exec(sent[0].text)[1],now=Date.now(),claims=guard.readResetToken(token,open.JWT_SECRET,now+23*36e5);
 assert.ok(claims&&guard.tokenMatches(claims,d.users[0]));assert.equal(guard.readResetToken(token,open.JWT_SECRET,now+25*36e5),null);
 // The same address again: the same answer, no second account, no second email.
 assert.deepEqual(await S.create({client:d.client,env:open,createTransport:mailer(sent),body}),r);
 assert.equal(d.users.length,1);assert.equal(d.workspaces.length,1);assert.equal(sent.length,1);
});
test('signup: bad input, no mail set-up, limits and a database without migration 027 create nothing',async()=>{
 const d=db(),sent=[];
 for(const b of [{...body,name:''},{...body,email:'x'},{...body,company:' '},{...body,accept:false},{...body,accept:'true'},null])
  await assert.rejects(S.create({client:d.client,env:open,createTransport:mailer(sent),body:b}),e=>e.status===400);
 await assert.rejects(S.create({client:d.client,env:{JWT_SECRET:'x',SALES_SIGNUP_OPEN:'1'},body}),e=>e.status===503);
 assert.equal(d.users.length,0);
 const o=db({old:true});
 await assert.rejects(S.create({client:o.client,env:open,createTransport:mailer(sent),body}),e=>e.status===503&&/027/.test(e.message));
 assert.equal(o.users.length,0);assert.equal(sent.length,0);
 const l=db();for(let i=0;i<5;i++)await S.create({client:l.client,env:open,createTransport:mailer(sent),body:{...body,email:'a'+i+'@example.test'}});
 assert.equal(l.users.length,3,'after three requests the limiter answers the same without creating');
 assert.match(S.welcomeEmail({base:'https://example.test',to:'x@example.test',name:'Jane',token:'t.t',lang:'en'}).text,/15 days of free trial/);
});
test('signup route: 404 on RADIX, GET tells the page whether it is open, POST closed is 403',async()=>{
 const res=()=>{const r={code:0,body:null,setHeader(){},status(c){r.code=c;return r},json(b){r.body=b;return r}};return r};
 let r=res();await route.signup({method:'GET',headers:{host:'radix.example.test'}},r,{env:{}});assert.equal(r.code,404);
 r=res();await route.signup({method:'GET',headers:{}},r,{env});assert.deepEqual(r.body,{open:false});
 r=res();await route.signup({method:'GET',headers:{}},r,{env:open});assert.deepEqual(r.body,{open:true});
 r=res();await route.signup({method:'POST',headers:{},body},r,{env});assert.equal(r.code,403);
 const d=db(),sent=[];r=res();await route.signup({method:'POST',headers:{'x-radix-lang':'en'},body:JSON.stringify(body)},r,{env:open,createTransport:mailer(sent),client:d.client});
 assert.equal(r.code,200);assert.match(sent[0].subject,/Choose your password/);
});
test('sign-in page: the link to create an account appears only when the server says registration is open',()=>{
 const s=fs.readFileSync('sales/crm-solo.js','utf8');
 assert.match(s,/if\(product\)signupOpen\(\)\.then\(open=>\{if\(open&&/);assert.match(s,/\/api\/auth\/signup/);assert.match(s,/box\.required=true/);assert.match(s,/'\/terms'/);assert.match(s,/'\/privacy'/);
});
test('first-access questions: answers validated and saved once, asked only while never answered',async()=>{
 const ws='11111111-1111-4111-8111-111111111111',cmd=data=>W.command({workspace:ws,entity:'workspace_settings',action:'update',data});
 assert.deepEqual(cmd({onboarding:{role:'sales',team:'2-5',start:'pipeline'}}).data,{onboarding:{role:'sales',team:'2-5',start:'pipeline'}});
 assert.deepEqual(cmd({onboarding:{skipped:true}}).data,{onboarding:{skipped:true}});
 assert.deepEqual(cmd({onboarding:{crm:'sheets',sector:'it',goals:['pipeline','team'],start:'examples'}}).data,{onboarding:{crm:'sheets',sector:'it',goals:['pipeline','team'],start:'examples'}});
 for(const o of [{role:'ceo'},{team:'3'},{start:'x'},{note:'x'},'x',{skipped:'yes'},{crm:'maybe'},{sector:'x'},{goals:'pipeline'},{goals:['x']},{goals:['team','team']}])assert.throws(()=>cmd({onboarding:o}),e=>e.status===400);
 let saved=null;const sql=async(q,p)=>{if(/^UPDATE sales_workspaces SET onboarding/.test(q)){saved=JSON.parse(p[1]);return []}if(/^SELECT onboarding/.test(q))return [{onboarding:saved}];return [{currency:'EUR'}]};
 assert.equal((await W.handle({workspace:ws},{sql,role:'owner',method:'GET'})).settings.welcome,true);
 await assert.rejects(W.handle({workspace:ws,data:{onboarding:{skipped:true}}},{sql,role:'member',method:'POST'}),e=>e.status===403);
 const r=await W.handle({workspace:ws,data:{onboarding:{role:'owner',team:'1'}}},{sql,role:'owner',method:'POST'});
 assert.equal(r.settings.welcome,undefined);assert.equal(saved.role,'owner');assert.match(saved.at,/^\d{4}-/);
 const old=async q=>{if(/onboarding/.test(q)){const e=new Error('no column');e.code='42703';throw e}return [{currency:'EUR'}]};
 assert.equal((await W.handle({workspace:ws},{sql:old,role:'owner',method:'GET'})).settings.welcome,undefined,'before 027 nobody is asked');
 await assert.rejects(W.handle({workspace:ws,data:{onboarding:{skipped:true}}},{sql:old,role:'owner',method:'POST'}),e=>e.status===503);
 const m=fs.readFileSync('migrations/sales/027_trial_end.sql','utf8');assert.match(m,/ADD COLUMN IF NOT EXISTS onboarding jsonb/);assert.doesNotMatch(m,/DROP|DELETE|TRUNCATE/);
 const w=fs.readFileSync('sales/crm-welcome.js','utf8'),h=fs.readFileSync('radix-sales.html','utf8');
 assert.match(h,/sales\/crm-welcome\.js" defer/);assert.match(h,/sales\/crm-welcome\.css/);
 assert.match(w,/a\.role\(\) !== 'owner'/);assert.match(w,/settings\.welcome !== true/);assert.doesNotMatch(w,/localStorage|sessionStorage|innerHTML/);
 assert.match(fs.readFileSync('sales/sales.js','utf8'),/RadixCrmWelcome\?\.offer/);
 // The tour after the questions: on the CRM page and on the pipeline, read only, nothing stored.
 const t=fs.readFileSync('sales/crm-tour.js','utf8');assert.match(h,/sales\/crm-tour\.js" defer/);assert.match(fs.readFileSync('sales-pipeline-premium.html','utf8'),/\/sales\/crm-tour\.js/);
 assert.match(w,/sales-pipeline-premium\.html\?tour=1/);assert.doesNotMatch(t,/localStorage|sessionStorage|innerHTML|fetch\(/);
 // After sign-in a new owner lands on the Home with the globe: it sends them once to /crm, where the questions open.
 const o=fs.readFileSync('sales/orbit-welcome.js','utf8');assert.match(fs.readFileSync('sales-orbit-higgsfield.html','utf8'),/\/sales\/orbit-welcome\.js/);
 assert.match(o,/settings\.welcome === true/);assert.match(o,/location\.replace\('\/crm'\)/);assert.match(o,/sessionStorage/);assert.doesNotMatch(o,/localStorage|innerHTML|method/);
});
