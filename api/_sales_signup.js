'use strict';
/* Sales Orbis: «Crea un account» on the sign-in page (sales/crm-solo.js). CLOSED unless the owner of the site sets
   SALES_SIGNUP_OPEN=1 on the product: until then the accounts are made by us and by invitations (api/_sales_invite.js).
   When open: name, work email and company → an account with a random password nobody knows, a workspace on the plan
   «prova» that ends in TRIAL_DAYS days (migration sales 027) with the person as owner, and an email with the signed link
   to choose the password (the same link as «Password dimenticata», valid LINK_HOURS hours, spent at the first use): so
   the address is verified before anyone gets in. The answer is the same whether the address already has an account or
   not. Limits: the ones of «Password dimenticata» (per address and per IP). Needs the site's mail (AUTH_SMTP_*). */
const crypto=require('node:crypto');
const guard=require('./_auth_guard');
const {hashPassword}=require('./_auth');
const TRIAL_DAYS=15,LINK_HOURS=24,TERMS='2';
const DONE='Controlla la tua email: ti abbiamo mandato il link per scegliere la password ed entrare.';
const fail=(status,message)=>{const e=new Error(message);e.status=status;throw e};
const open=env=>String((env||{}).SALES_SIGNUP_OPEN||'')==='1';
const clean=(v,max)=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,max+1):'';
function input(body){
 const b=body&&typeof body==='object'?body:{};
 const name=clean(b.name,80),company=clean(b.company,200),email=clean(b.email,254).toLowerCase();
 if(!name||name.length>80)fail(400,'Scrivi il tuo nome e cognome.');
 if(!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'Scrivi la tua email di lavoro.');
 if(!company||company.length>200)fail(400,'Scrivi il nome della tua azienda.');
 if(b.accept!==true)fail(400,'Per creare l’account serve accettare le condizioni e l’informativa sulla privacy.');
 return {name,email,company};
}
function welcomeEmail({base,to,name,token,lang,product}){
 const brand=product||'Sales Orbis',link=base+'/crm#reset='+token;
 if(lang==='en')return {to,subject:brand+' · Choose your password',
  text:'Hello '+name+',\n\nyour '+brand+' account is ready, with '+TRIAL_DAYS+' days of free trial.\n\nOpen this link within '+LINK_HOURS+' hours to choose your password and sign in:\n'+link+
   '\n\nYour sign-in email is '+to+'. If you did not ask for this account, ignore this email.'};
 return {to,subject:brand+' · Scegli la tua password',
  text:'Ciao '+name+',\n\nil tuo account '+brand+' è pronto, con '+TRIAL_DAYS+' giorni di prova gratuita.\n\nApri questo link entro '+LINK_HOURS+' ore per scegliere la password ed entrare:\n'+link+
   '\n\nLa tua email di accesso è '+to+'. Se non hai chiesto tu questo account, ignora questa email.'};
}
/* create(): client is the tagged-template database client of api/_db.js. → {ok:true, message}. */
async function create({client,env,createTransport,body,ip,lang,product}){
 if(!open(env))fail(403,'La registrazione non è aperta: scrivi a sales@salesorbis.com per avere un account.');
 const mail=guard.mailer(env,createTransport);
 if(!mail)fail(503,'La registrazione non è ancora attiva: scrivi a sales@salesorbis.com.');
 const d=input(body),answer={ok:true,message:DONE};
 if(!(await guard.allowed(client,'forgot',d.email,ip||'?')))return answer;
 await guard.record(client,'forgot',d.email,ip||'?');
 // An address that already has an account gets no second one and no hint here: «Password dimenticata» is the way in.
 if((await client`SELECT 1 FROM users WHERE email = ${d.email} LIMIT 1`).length)return answer;
 const user=(await client`INSERT INTO users (email, name, password_hash) VALUES (${d.email}, ${d.name}, ${hashPassword(crypto.randomBytes(32).toString('hex'))}) RETURNING id, email, name, password_hash`)[0];
 const workspace=crypto.randomUUID();let made=false;
 try{
  await client`INSERT INTO sales_workspaces (id, name, plan, trial_ends_at) VALUES (${workspace}, ${d.company}, 'prova', now() + make_interval(days => ${TRIAL_DAYS}))`;made=true;
  await client`INSERT INTO sales_memberships (workspace_id, user_id, role) VALUES (${workspace}, ${user.id}, 'owner')`;
  // The acceptance of the terms, with their version, stays in the workspace's audit trail.
  await client`INSERT INTO sales_audit (workspace_id, actor_id, entity, entity_id, action, detail) VALUES (${workspace}, ${user.id}, 'workspace', ${workspace}, 'signup', ${JSON.stringify({terms:TERMS,privacy:TERMS,accepted:true})}::jsonb)`;
 }catch(e){
  // Nothing half made: the membership, the workspace and the account go away together.
  if(made){await client`DELETE FROM sales_audit WHERE workspace_id = ${workspace}`.catch(()=>{});await client`DELETE FROM sales_memberships WHERE workspace_id = ${workspace}`.catch(()=>{});await client`DELETE FROM sales_workspaces WHERE id = ${workspace}`.catch(()=>{})}
  await client`DELETE FROM users WHERE id = ${user.id}`.catch(()=>{});
  if(e&&e.code==='42703')fail(503,'La registrazione non è ancora attiva in questo archivio: serve la migrazione sales 027 (da approvare).');
  throw e;
 }
 const token=guard.resetToken(user,env.JWT_SECRET,Date.now(),LINK_HOURS*60);
 await mail.send(welcomeEmail({base:mail.base,to:user.email,name:user.name,token,lang,product})).catch(e=>console.error('auth/signup mail',e&&e.message));
 return answer;
}
module.exports={TRIAL_DAYS,LINK_HOURS,DONE,open,input,welcomeEmail,create};
