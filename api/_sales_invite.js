'use strict';
/* Sales Orbis: invite a colleague by email (Impostazioni › Workspace e membri). When the address has no account yet,
   an owner or admin of the workspace creates one for it: the account gets a random password nobody knows, joins the
   workspace with the chosen role, and the person receives a link to choose their own password (the same signed link as
   «Password dimenticata», api/_auth_guard.js, valid INVITE_DAYS days and spent at the first use). Nobody else can sign
   up: registration stays closed. Only on the product, and only when the site can send email (AUTH_SMTP_*). */
const crypto=require('node:crypto');
const guard=require('./_auth_guard');
const {hashPassword}=require('./_auth');
const INVITE_DAYS=7;
const fail=(status,message)=>{const e=new Error(message);e.status=status;throw e};
function inviteEmail({base,to,workspace,inviter,token,lang,product}){
 const brand=product||'Sales Orbis',link=base+'/crm#reset='+token,ws=workspace?' «'+workspace+'»':'';
 if(lang==='en')return {to,subject:brand+' · You have been invited'+(workspace?' to '+workspace:''),
  text:'Hello,\n\n'+(inviter||'A colleague')+' invited you to the workspace'+ws+' on '+brand+'.\n\nOpen this link within '+INVITE_DAYS+' days to choose your password and sign in:\n'+link+
   '\n\nYour sign-in email is '+to+'. If you were not expecting this invitation, ignore this email.'};
 return {to,subject:brand+' · Sei stato invitato'+(workspace?' in '+workspace:''),
  text:'Ciao,\n\n'+(inviter||'Un collega')+' ti ha invitato nel workspace'+ws+' di '+brand+'.\n\nApri questo link entro '+INVITE_DAYS+' giorni per scegliere la tua password ed entrare:\n'+link+
   '\n\nLa tua email di accesso è '+to+'. Se non aspettavi questo invito, ignora questa email.'};
}
/* add(): the member command for an address without an account. → {invited:true, id}.
   run: the member command itself (it checks the inviter's role); the new account is removed if it refuses. */
async function add({sql,env,createTransport,email,workspace,inviter,lang,run,ip}){
 const mail=guard.mailer(env,createTransport);
 if(!mail)fail(503,'Per invitare una persona nuova il sito deve poter inviare email, e qui non è ancora configurato.');
 const to=String(email).trim().toLowerCase();
 // Same limits as «Password dimenticata»: the same address is not written to over and over.
 const client=(strings,...values)=>sql(strings.reduce((a,s,i)=>a+s+(i<values.length?'$'+(i+1):''),''),values);
 if(!(await guard.allowed(client,'forgot',to,ip||'?')))fail(429,'Questa persona è già stata invitata da poco: riprova tra un’ora.');
 const made=await sql('INSERT INTO users(email,name,password_hash) VALUES($1,$2,$3) RETURNING id,email,name,password_hash',[to,to.split('@')[0].slice(0,80),hashPassword(crypto.randomBytes(32).toString('hex'))]);
 const user=made[0];
 let result;
 try{result=await run()}catch(e){await sql('DELETE FROM users WHERE id=$1',[user.id]).catch(()=>{});throw e}
 await guard.record(client,'forgot',to,ip||'?');
 const names=await sql('SELECT name FROM sales_workspaces WHERE id=$1',[workspace]).catch(()=>[]);
 const token=guard.resetToken(user,env.JWT_SECRET,Date.now(),INVITE_DAYS*24*60);
 let sent=true;
 try{await mail.send(inviteEmail({base:mail.base,to,workspace:names[0]&&names[0].name,inviter,token,lang}))}catch(e){sent=false;console.error('sales/invite mail',e&&e.message)}
 return {...(result&&typeof result==='object'?result:{}),invited:true,sent};
}
module.exports={INVITE_DAYS,inviteEmail,add};
