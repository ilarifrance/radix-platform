'use strict';
/* One activity, asked the way a person thinks about it (Francesco, 12/12): is it still to do or already done, what kind
   (call, email, meeting, visit, other) and exactly when. «Da fare» becomes a task with its day and time (it shows in
   Attività, in the calendar and, with a linked calendar, in Outlook/Google); «Già fatta» becomes an interaction in the
   history of the record. No title to invent: it is built from the kind and the person, and can be changed.
   Pure rules, shared by sales/crm-activity.js and the tests. */
(function(root){
const TYPES=Object.freeze([['call','Chiamata'],['email','Email'],['meeting','Riunione'],['visit','Visita'],['todo','Altro']]);
const TODO=Object.freeze({call:'Chiamare ',email:'Scrivere a ',meeting:'Riunione con ',visit:'Visita a ',todo:'Attività per '});
const DONE=Object.freeze({call:'Chiamata con ',email:'Email a ',meeting:'Riunione con ',visit:'Visita a ',todo:'Nota su '});
const KIND=Object.freeze({call:'call',email:'email',meeting:'meeting',visit:'meeting',todo:'note'});
const QUICK=Object.freeze([[0,'Oggi'],[1,'Domani'],[3,'Tra 3 giorni'],[7,'Tra una settimana']]);
const text=(v,n)=>String(v==null?'':v).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const utc=ms=>new Date(ms).toISOString().slice(0,19)+'Z';
const isType=t=>TYPES.some(x=>x[0]===t);
function title(mode,type,who){return ((mode==='done'?DONE:TODO)[isType(type)?type:'todo']+(text(who,120)||'questa scheda')).slice(0,200)}
// input: {mode, type, when (ms, local day and time already resolved), title, note, assignee, links, who}; now in ms.
function plan(input,now){
 const i=input||{},at=Number.isFinite(now)?now:Date.now(),mode=i.mode==='done'?'done':'todo',type=isType(i.type)?i.type:'call';
 const links={};for(const k of ['opportunity_id','company_id','contact_id'])if(i.links&&i.links[k])links[k]=i.links[k];
 if(!Object.keys(links).length)return {error:'Scheda non caricata: riapri la scheda.'};
 const when=Number(i.when);if(!Number.isFinite(when))return {error:'Indica giorno e ora.'};
 const name=text(i.title,200)||title(mode,type,i.who);
 if(mode==='done'){
  if(when>at+5*60000)return {error:'Un’attività già fatta non può essere nel futuro: scegli «Da fare».'};
  const body=String(i.note==null?'':i.note).trim();if(body.length>4000)return {error:'Il testo supera 4000 caratteri.'};
  return {error:null,entity:'interactions',label:'Attività registrata',data:{title:name,kind:KIND[type],occurred_at:utc(when),...(body?{body}:{}),...links}};
 }
 if(when<at-24*3600000)return {error:'La data è già passata: scegli «Già fatta» oppure un altro giorno.'};
 const who=Number(i.assignee);
 return {error:null,entity:'tasks',label:'Promemoria salvato',data:{title:name,...links,assignee_id:Number.isSafeInteger(who)&&who>0?who:null,priority:i.urgent?'high':'normal',status:'todo',due_at:utc(when)}};
}
const core={TYPES,QUICK,KIND,title,plan};
if(typeof module==='object'&&module.exports)module.exports=core;
root.RadixCrmActivityCore=core;
})(typeof globalThis!=='undefined'?globalThis:this);
