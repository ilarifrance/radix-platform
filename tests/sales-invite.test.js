'use strict';
// Sales Orbis: inviting a colleague without an account (api/_sales_invite.js). Fake data only.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const I=require('../api/_sales_invite.js'),guard=require('../api/_auth_guard.js'),{verifyPassword}=require('../api/_auth.js');
const env={JWT_SECRET:'segreto-di-prova-solo-per-i-test',PUBLIC_URL:'https://example.test',AUTH_SMTP_HOST:'smtp.example.test',AUTH_SMTP_USER:'u',AUTH_SMTP_PASS:'p',AUTH_MAIL_FROM:'Prova <noreply@example.test>'};
function db(){const users=[],log=[];let attempts=0;
 const sql=async(q,p)=>{log.push(q);
  if(/FROM auth_attempts/.test(q))return [{by_email:attempts,by_ip:0}];
  if(/INSERT INTO auth_attempts/.test(q)){attempts++;return []}
  if(/DELETE FROM auth_attempts/.test(q))return [];
  if(/^INSERT INTO users/.test(q)){const u={id:users.length+7,email:p[0],name:p[1],password_hash:p[2]};users.push(u);return [u]}
  if(/^DELETE FROM users/.test(q)){const i=users.findIndex(u=>u.id===p[0]);if(i>=0)users.splice(i,1);return []}
  if(/FROM sales_workspaces/.test(q))return [{name:'Demo Srl'}];
  throw new Error('query non prevista: '+q)};
 return {sql,users,log}}
test('invite: makes the account with a password nobody knows, joins, sends a 7-day link that works once',async()=>{
 const d=db(),sent=[];
 const r=await I.add({sql:d.sql,env,createTransport:()=>({sendMail:async m=>{sent.push(m)}}),email:' Nuova.Persona@Example.test ',workspace:'w',inviter:'Utente Demo',lang:'it',run:async()=>({id:7,role:'member'})});
 assert.deepEqual(r,{id:7,role:'member',invited:true,sent:true});
 assert.equal(d.users.length,1);assert.equal(d.users[0].email,'nuova.persona@example.test');assert.equal(verifyPassword('',d.users[0].password_hash),false);
 assert.equal(sent.length,1);assert.equal(sent[0].to,'nuova.persona@example.test');assert.match(sent[0].subject,/Sei stato invitato in Demo Srl/);assert.match(sent[0].text,/Utente Demo ti ha invitato nel workspace «Demo Srl»/);
 const token=/#reset=([\w.-]+)/.exec(sent[0].text)[1],now=Date.now();
 const claims=guard.readResetToken(token,env.JWT_SECRET,now+6*864e5);assert.ok(claims,'still valid after six days');assert.ok(guard.tokenMatches(claims,d.users[0]));
 assert.equal(guard.readResetToken(token,env.JWT_SECRET,now+8*864e5),null,'expired after seven days');
 assert.equal(guard.tokenMatches(claims,{...d.users[0],password_hash:'altro'}),false,'spent once the password is chosen');
});
test('invite: refused command removes the new account; no email set-up, or too many invitations, creates nothing',async()=>{
 const d=db(),sent=[],mk=()=>({sendMail:async m=>{sent.push(m)}});
 await assert.rejects(I.add({sql:d.sql,env,createTransport:mk,email:'a@example.test',workspace:'w',run:async()=>{const e=new Error('no');e.status=403;throw e}}),e=>e.status===403);
 assert.equal(d.users.length,0);assert.equal(sent.length,0);
 await assert.rejects(I.add({sql:d.sql,env:{JWT_SECRET:env.JWT_SECRET},email:'a@example.test',workspace:'w',run:async()=>({})}),e=>e.status===503);
 assert.equal(d.users.length,0);
 for(let i=0;i<3;i++)await I.add({sql:d.sql,env,createTransport:mk,email:'b'+i+'@example.test',workspace:'w',run:async()=>({})});
 await assert.rejects(I.add({sql:d.sql,env,createTransport:mk,email:'b9@example.test',workspace:'w',run:async()=>({})}),e=>e.status===429);
 assert.equal(d.users.length,3);
});
test('invite: English email, and the handler invites only on the product and only owners or admins',()=>{
 const m=I.inviteEmail({base:'https://example.test',to:'x@example.test',workspace:'Demo Ltd',inviter:'Jane',token:'t.t',lang:'en'});
 assert.match(m.subject,/You have been invited to Demo Ltd/);assert.match(m.text,/within 7 days/);
 const h=fs.readFileSync('api/_sales.js','utf8');
 assert.match(h,/c\.entity==='members'&&c\.action==='add'&&onProduct/);assert.match(h,/if\(e\.status!==404\)throw e;\s*if\(!\['owner','admin'\]\.includes\(membership\.role\)\)fail\(403/);
});
