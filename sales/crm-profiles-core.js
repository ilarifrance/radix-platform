'use strict';
/* «Profili e permessi» (Francesco, 12/12: «un elenco di cose e il profilo admin decide cosa possono vedere gli altri…
   utente base, utente pro e utente admin… e poi associare ogni account creato ad una categoria»).
   One reserved sales_segments row per workspace, «__profili__», filters={profiles:{list,members,default}}:
   list = the profiles (id, name, see{…}, can{…}), members = {userId: profileId}, default = the profile of whoever has none.
   Owners and admins are the «Admin» profile: they see and do everything, and only they change this row.
   Without the row nothing is restricted (workspaces that never opened the page keep working as before).
   Pure: no DOM, no fetch. The server enforces it (api/_sales_profiles.js, api/_sales_visibility.js). */
(function(root){
const RESERVED='__profili__',KEY='profiles';
const SEE=Object.freeze([['pipeline','Pipeline'],['contacts','Contatti'],['companies','Aziende'],['tasks','Attività'],['calendar','Calendario'],['mail','Posta'],['analytics','Analisi'],['documents','Preventivi e fatture'],['support','Assistenza'],['copilot','Copilota']]);
const CAN=Object.freeze([['all','Vedere i record di tutti','Spento: solo i propri e quelli collegati ai propri.'],['amounts','Vedere gli importi','Valore delle opportunità e totali.'],['import','Importare','Contatti e aziende da file.'],['export','Esportare','Scaricare contatti e aziende.'],['delete','Eliminare','Cancellare record.'],['setup','Modificare i campi','Campi aggiunti di contatti, aziende e opportunità.']]);
const keys=l=>l.map(x=>x[0]);
const every=(l,v)=>Object.fromEntries(keys(l).map(k=>[k,typeof v==='function'?v(k):v]));
const FULL=Object.freeze({id:'admin',name:'Admin',see:Object.freeze(every(SEE,true)),can:Object.freeze(every(CAN,true))});
const BASE=()=>({id:'base',name:'Base',see:every(SEE,k=>['pipeline','contacts','companies','tasks','calendar'].includes(k)),can:every(CAN,k=>k==='amounts')});
const PRO=()=>({id:'pro',name:'Pro',see:every(SEE,true),can:every(CAN,k=>['all','amounts','import','export'].includes(k))});
const defaults=()=>({list:[BASE(),PRO()],members:{},default:'pro'});
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const flags=(v,l)=>plain(v)&&Object.keys(v).length===l.length&&keys(l).every(k=>typeof v[k]==='boolean');
// Settings → null when valid, otherwise the reason.
function error(v){
 if(!plain(v)||Object.keys(v).sort().join()!=='default,list,members')return 'formato non previsto.';
 if(!Array.isArray(v.list)||v.list.length<1||v.list.length>12)return 'da 1 a 12 profili.';
 const ids=new Set();
 for(const p of v.list){
  if(!plain(p)||Object.keys(p).sort().join()!=='can,id,name,see')return 'profilo non valido.';
  if(typeof p.id!=='string'||!/^[a-z0-9]{1,24}$/.test(p.id)||p.id==='admin'||ids.has(p.id))return 'identificativo del profilo non valido o ripetuto.';
  ids.add(p.id);
  if(typeof p.name!=='string'||!p.name.trim()||p.name.length>40||/[\u0000-\u001f\u007f<>]/.test(p.name))return 'nome del profilo: da 1 a 40 caratteri.';
  if(!flags(p.see,SEE)||!flags(p.can,CAN))return 'permessi del profilo «'+p.name+'» incompleti.';
 }
 if(typeof v.default!=='string'||!ids.has(v.default))return 'il profilo predefinito non esiste.';
 if(!plain(v.members)||Object.keys(v.members).length>500)return 'assegnazioni non valide.';
 for(const [u,p] of Object.entries(v.members))if(!/^[1-9][0-9]{0,9}$/.test(u)||!ids.has(p))return 'assegnazione a un profilo che non esiste.';
 return null;
}
// The stored settings of a row, or null when the workspace has none (nothing restricted).
function settings(row){const v=row&&plain(row.filters)?row.filters[KEY]:undefined;return v!==undefined&&!error(v)?v:null}
// The profile that applies to a person: FULL for owners/admins and for workspaces without settings.
function profileOf(s,userId,role){
 if(['owner','admin'].includes(role)||!s)return FULL;
 const id=s.members[String(userId)]||s.default;
 return s.list.find(p=>p.id===id)||s.list.find(p=>p.id===s.default)||FULL;
}
// What an API entity belongs to; entities not listed are never blocked by «see».
const AREA=Object.freeze({opportunities:'pipeline',contacts:'contacts',companies:'companies',tasks:'tasks',tickets:'support',documents:'documents',mail_read:'mail'});
const LABEL=Object.fromEntries(SEE);
// A request against a profile → null (allowed) or the sentence to show.
function denied(p,req){
 if(!p||p===FULL)return null;
 const r=req||{},area=r.area||AREA[r.entity];
 if(area&&p.see[area]===false)return 'Il tuo profilo («'+p.name+'») non comprende '+LABEL[area]+': lo decide un amministratore in Impostazioni › Profili e permessi.';
 if(r.method==='POST'&&r.action==='delete'&&!p.can.delete)return 'Il tuo profilo («'+p.name+'») non può eliminare: chiedi a un amministratore.';
 if(r.entity==='export'&&!p.can.export)return 'Il tuo profilo («'+p.name+'») non può esportare: chiedi a un amministratore.';
 if(r.method==='POST'&&r.entity==='custom_fields'&&!p.can.setup)return 'Il tuo profilo («'+p.name+'») non può modificare i campi: chiedi a un amministratore.';
 return null;
}
// Amounts hidden from a profile: the money fields of the rows it reads become null.
const MONEY=Object.freeze(['amount_cents','amount2_cents','open_amount_cents','won_amount_cents','weighted_amount_cents']);
function mask(p,rows){
 if(!p||p===FULL||p.can.amounts||!Array.isArray(rows))return rows;
 return rows.map(r=>{if(!plain(r))return r;let out=r;for(const k of MONEY)if(k in r&&r[k]!==null){if(out===r)out={...r};out[k]=null}return out});
}
// Menu entries (href endings) of each area, for sales/sales-nav.js.
const MENU=Object.freeze({pipeline:['/sales-pipeline-premium.html'],contacts:['#contacts'],companies:['#companies'],tasks:['#tasks'],calendar:['#calendar'],mail:['/sales-posta.html'],analytics:['#analytics'],documents:['/sales-vendite.html','/sales-vendite.html#quotes','/sales-vendite.html#invoices','/sales-vendite.html#products'],support:['#tickets']});
const api={RESERVED,KEY,SEE,CAN,FULL,AREA,MENU,MONEY,defaults,error,settings,profileOf,denied,mask};
if(typeof module==='object'&&module.exports)module.exports=api;else root.RadixCrmProfiles=api;
})(typeof globalThis!=='undefined'?globalThis:this);
