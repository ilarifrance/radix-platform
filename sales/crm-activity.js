'use strict';
/* The «Attività» window (rules in sales/crm-activity-core.js): da fare or già fatta, the kind, the day and the time.
   window.RadixCrmActivity.open({name, who, links, members, me, mode, post(entity,data), onDone(message)}).
   One window for the deal panel of the Pipeline and for the records of the CRM page. Text only (textContent). */
(()=>{
const C=()=>window.RadixCrmActivityCore;
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const pad=n=>String(n).padStart(2,'0');
const dayOf=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
function css(){if(document.querySelector('link[data-crm-activity]'))return;const l=document.createElement('link');l.rel='stylesheet';l.href='/sales/crm-activity.css';l.dataset.crmActivity='';document.head.append(l)}
function seg(label,options,value,onPick){
 const box=E('div',undefined,'ca-seg');box.setAttribute('role','radiogroup');box.setAttribute('aria-label',label);
 const set=v=>{for(const b of box.children){const on=b.dataset.v===v;b.setAttribute('aria-checked',String(on));b.classList.toggle('is-on',on)}};
 for(const [v,t] of options){const b=E('button',t);b.type='button';b.dataset.v=v;b.setAttribute('role','radio');b.onclick=()=>{set(v);onPick(v)};box.append(b)}
 set(value);return box}
function open(opts){
 const o=opts||{};if(typeof HTMLDialogElement==='undefined'||!C())return false;css();
 const st={mode:o.mode==='done'?'done':'todo',type:'call'};
 const dlg=E('dialog',undefined,'ca-dialog'),form=E('form');form.method='dialog';form.noValidate=true;
 const h=E('h2','Attività'+(o.name?' · '+o.name:''));h.id='ca-title';dlg.setAttribute('aria-labelledby','ca-title');
 const now=new Date(),tomorrow=new Date(now.getTime()+86400000);
 const date=E('input');date.type='date';date.setAttribute('aria-label','Giorno');
 const time=E('input');time.type='time';time.step='300';time.setAttribute('aria-label','Ora');
 const quick=E('div',undefined,'ca-quick');
 const what=E('input');what.type='text';what.maxLength=200;what.setAttribute('aria-label','Titolo');
 const note=E('textarea');note.rows=3;note.maxLength=4000;note.setAttribute('aria-label','Note');
 const whoSel=E('select');whoSel.setAttribute('aria-label','Assegnata a');
 const members=Array.isArray(o.members)?o.members:[];for(const m of members)whoSel.append(new Option(m.name+(m.id===o.me?' (tu)':''),String(m.id)));if(o.me)whoSel.value=String(o.me);
 const urgent=E('input');urgent.type='checkbox';
 const R=window.RadixCrmRemindCore,remind=E('select');remind.setAttribute('aria-label','Avvisami');
 if(R){for(const [v,t] of R.CHOICES)remind.append(new Option(t,v));remind.value=String(R.DEFAULT)}
 const mail=E('input');mail.type='checkbox';const rowMail=E('label',undefined,'ca-check');rowMail.append(mail,E('span','Anche per email'));
 const rowRemind=E('div',undefined,'ca-row ca-remind');rowRemind.append(E('span','Avvisami','ca-label'),remind,rowMail);
 remind.addEventListener('change',()=>{rowMail.hidden=remind.value==='never';if(rowMail.hidden)mail.checked=false});
 const err=E('p',undefined,'ca-err');err.setAttribute('role','alert');err.hidden=true;
 const ok=E('button','','primary ca-ok');ok.type='submit';const no=E('button','Annulla');no.type='button';no.onclick=()=>dlg.close();
 const lWhen=E('span','','ca-label'),lWhat=E('span','','ca-label'),rowNote=E('label',undefined,'ca-row'),rowWho=E('label',undefined,'ca-row'),rowUrg=E('label',undefined,'ca-check'),hint=E('p',undefined,'ca-hint');
 const whenRow=E('div',undefined,'ca-when');whenRow.append(date,time);
 const rowWhat=E('label',undefined,'ca-row');rowWhat.append(lWhat,what);
 rowNote.append(E('span','Com’è andata','ca-label'),note);rowWho.append(E('span','Assegnata a','ca-label'),whoSel);rowUrg.append(urgent,E('span','Urgente'));
 function sync(){
  const done=st.mode==='done';
  lWhen.textContent=done?'Quando è successo':'Quando';lWhat.textContent=done?'Titolo':'Cosa fare';
  what.placeholder=C().title(st.mode,st.type,o.who||o.name);
  if(done){date.value=dayOf(now);time.value=pad(now.getHours())+':'+pad(now.getMinutes());date.max=dayOf(now)}
  else{date.removeAttribute('max');if(!date.dataset.set){date.value=dayOf(tomorrow);time.value='10:00'}}
  quick.hidden=done;rowNote.hidden=!done;rowRemind.hidden=done||!R;rowWho.hidden=done||members.length<2;rowUrg.hidden=done;
  note.placeholder=st.type==='email'?'In una riga: cosa hai scritto.':st.type==='call'?'Cosa vi siete detti, cosa avete deciso.':'Cosa è successo, cosa avete deciso.';
  ok.textContent=done?'Registra':'Salva promemoria';
  hint.textContent=done?'Finisce nella cronologia della scheda.':'Compare in Attività e nel Calendario a quel giorno e ora; se hai collegato Outlook o Google lo trovi anche lì.';
 }
 for(const [days,label] of C().QUICK){const b=E('button',label);b.type='button';b.onclick=()=>{date.value=dayOf(new Date(now.getTime()+days*86400000));date.dataset.set='1';if(!days&&time.value<=pad(now.getHours())+':'+pad(now.getMinutes())){const t=new Date(now.getTime()+3600000);time.value=pad(Math.min(t.getHours(),23))+':00'}};quick.append(b)}
 date.addEventListener('change',()=>{date.dataset.set='1'});
 const bar=E('div',undefined,'ca-bar');bar.append(no,ok);
 form.append(h,
  seg('Da fare o già fatta',[['todo','Da fare'],['done','Già fatta']],st.mode,v=>{st.mode=v;delete date.dataset.set;sync()}),
  E('span','Tipo','ca-label'),seg('Tipo di attività',C().TYPES,st.type,v=>{st.type=v;sync()}),
  lWhen,whenRow,quick,rowRemind,rowWhat,rowNote,rowWho,rowUrg,hint,err,bar);
 form.addEventListener('submit',async e=>{e.preventDefault();err.hidden=true;
  const [y,m,d]=(date.value||'').split('-').map(Number),[hh,mm]=(time.value||'').split(':').map(Number);
  const when=y&&m&&d&&Number.isFinite(hh)?new Date(y,m-1,d,hh,mm||0,0,0).getTime():NaN;
  const plan=C().plan({mode:st.mode,type:st.type,when,title:what.value.trim()||what.placeholder,note:note.value,assignee:rowWho.hidden?o.me:whoSel.value,urgent:urgent.checked,links:o.links,who:o.who||o.name},Date.now());
  if(plan.error){err.textContent=plan.error;err.hidden=false;return}
  ok.disabled=true;
  try{const made=await o.post(plan.entity,plan.data);
   // The advance of the reminder, only when it is not the default (1 hour before, in the CRM): one more small save.
   let extra='';
   if(plan.entity==='tasks'&&R&&(remind.value!==String(R.DEFAULT)||mail.checked)){
    const id=made&&((made.rows&&made.rows[0]&&made.rows[0].id)||made.id);
    try{if(!id)throw new Error('');await o.post('reminders',{task_id:id,minutes:R.minutesOf(remind.value),by_email:mail.checked})}
    catch(x){extra=' '+((x&&x.message)||'L’avviso resta quello solito: un’ora prima, nel CRM.')}
   }
   if(window.RadixCrmRemind)window.RadixCrmRemind.refresh();
   dlg.close();if(o.onDone)await o.onDone(plan.label+(o.name?' su «'+o.name+'».':'.')+extra)}
  catch(x){err.textContent=(x&&x.message)||'Non salvato: riprova.';err.hidden=false;ok.disabled=false}
});
 dlg.addEventListener('close',()=>dlg.remove());dlg.append(form);document.body.append(dlg);sync();dlg.showModal();what.focus();
 return true;
}
window.RadixCrmActivity={open};
})();
