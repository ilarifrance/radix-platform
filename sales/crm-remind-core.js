'use strict';
/* Reminders of the activities (Francesco, 12/12: «quando voglio essere avvisato, 1 ora prima, 1 giorno prima, avviso
   nel CRM o email»). Pure rules, shared by the Attività window, the bell (sales/crm-remind.js), the server
   (api/_sales_reminders.js) and the tests. minutes: how long before the due time; null = never. */
(function(root){
const DEFAULT=60;
const CHOICES=Object.freeze([['0','All’ora dell’attività'],['60','1 ora prima'],['1440','1 giorno prima'],['never','Mai']]);
const minutesOf=v=>v==='never'||v===null?null:Number(v);
const valid=m=>m===null||(Number.isInteger(m)&&m>=0&&m<=10080);
// A task {id,due_at,minutes} is «ringing» from due−minutes until 12 hours after its time.
function ringing(task,now){
 const due=Date.parse(task&&task.due_at),m=task&&task.minutes;
 if(!Number.isFinite(due)||m===null||m===undefined)return false;
 return now>=due-m*60000&&now<=due+12*3600000;
}
// The key that says «this alert was seen»: a new time or a new advance rings again.
const seenKey=task=>task.id+'|'+task.due_at+'|'+task.minutes;
function due(tasks,now,seen){const s=seen instanceof Set?seen:new Set(seen||[]);return (tasks||[]).filter(t=>ringing(t,now)).sort((a,b)=>Date.parse(a.due_at)-Date.parse(b.due_at)).map(t=>({...t,fresh:!s.has(seenKey(t))}))}
// «tra 45 minuti», «tra 2 ore», «adesso», «20 minuti fa».
function when(dueAt,now,lang){
 const d=Math.round((Date.parse(dueAt)-now)/60000),a=Math.abs(d),en=lang==='en';
 if(a<2)return en?'now':'adesso';
 const n=a<60?a:a<1440?Math.round(a/60):Math.round(a/1440),unit=a<60?(en?['minute','minutes']:['minuto','minuti']):a<1440?(en?['hour','hours']:['ora','ore']):(en?['day','days']:['giorno','giorni']);
 const txt=n+' '+unit[n===1?0:1];
 return en?(d>0?'in '+txt:txt+' ago'):(d>0?'tra '+txt:txt+' fa');
}
function email(task,base,lang){
 const at=new Date(task.due_at).toISOString().slice(0,16).replace('T',' ')+' UTC',link=base+'/crm#tasks';
 if(lang==='en')return {subject:'Reminder: '+task.title,text:'Hello'+(task.name?' '+task.name:'')+',\n\nreminder from Sales Orbis:\n\n'+task.title+'\nWhen: '+at+'\n\nOpen your tasks: '+link+'\n'};
 return {subject:'Promemoria: '+task.title,text:'Ciao'+(task.name?' '+task.name:'')+',\n\npromemoria da Sales Orbis:\n\n'+task.title+'\nQuando: '+at+'\n\nApri le tue attività: '+link+'\n\n—\nReminder from Sales Orbis: '+task.title+' ('+at+'). '+link+'\n'};
}
const core={DEFAULT,CHOICES,minutesOf,valid,ringing,seenKey,due,when,email};
if(typeof module==='object'&&module.exports)module.exports=core;
root.RadixCrmRemindCore=core;
})(typeof globalThis!=='undefined'?globalThis:this);
