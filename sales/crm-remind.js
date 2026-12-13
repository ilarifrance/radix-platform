'use strict';
/* The reminders in sight (rules in sales/crm-remind-core.js, data from /api/sales?entity=reminders).
   On every page of Sales Orbis: when an activity is about to start (by its own advance: 1 hour before unless chosen
   otherwise) a card appears at the top and a pill «N promemoria» stays at the bottom left until the activity is done
   or half a day has passed. «Ho visto» only silences the card: nothing is written to the server. Text only. */
(()=>{
if(!document.documentElement.hasAttribute('data-product')||window.RadixCrmRemind)return;
const C=()=>window.RadixCrmRemindCore,KEY='so-remind-seen',EVERY=60000;
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const seen=()=>{try{const v=JSON.parse(localStorage.getItem(KEY)||'[]');return new Set(Array.isArray(v)?v:[])}catch{return new Set()}};
const remember=keys=>{try{const s=[...seen(),...keys].slice(-300);localStorage.setItem(KEY,JSON.stringify(s))}catch{}};
const EN=(()=>{try{return localStorage.getItem('rx-lang')==='en'}catch{return false}})(),L=EN?'en':'it',AT=EN?'At ':'Alle ',at=EN?'at ':'alle ';
let workspace='',tasks=[],pill=null,panel=null,card=null,timer=0;
const get=async url=>{const r=await fetch(url,{credentials:'same-origin',cache:'no-store'});return r.ok?r.json():null};
async function load(){
 try{
  if(!workspace){const w=await get('/api/sales?entity=workspaces&offset=0');workspace=(w&&Array.isArray(w.rows)&&w.rows[0]&&w.rows[0].id)||'';if(!workspace)return}
  const d=await get('/api/sales?entity=reminders&workspace='+encodeURIComponent(workspace));
  if(d&&Array.isArray(d.rows)){tasks=d.rows;try{if(window.RadixI18n&&window.RadixI18n.own)window.RadixI18n.own(tasks.map(t=>t.title))}catch{}draw()}
 }catch{}
}
const hhmm=iso=>{const d=new Date(iso);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
function line(t,now){const li=E('li');const a=E('a',t.title,'so-remind-title');a.href='/crm#tasks';li.append(a,E('span',AT+hhmm(t.due_at)+' · '+C().when(t.due_at,now,L),'so-remind-when'));return li}
function draw(){
 const now=Date.now(),due=C().due(tasks,now,seen()),fresh=due.filter(t=>t.fresh);
 if(!due.length){if(pill)pill.hidden=true;if(panel)panel.hidden=true;if(card)card.hidden=true;return}
 if(!pill){
  pill=E('button','','so-remind-pill');pill.type='button';pill.setAttribute('aria-haspopup','true');
  panel=E('section',undefined,'so-remind-panel');panel.hidden=true;panel.setAttribute('aria-label','Promemoria');
  pill.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden&&card)card.hidden=true};
  document.body.append(panel,pill);
 }
 pill.hidden=false;pill.textContent=due.length===1?'1 promemoria':due.length+' promemoria';pill.classList.toggle('is-new',fresh.length>0);
 const ul=E('ul');for(const t of due)ul.append(line(t,now));
 const all=E('a','Apri le attività','so-remind-all');all.href='/crm#tasks';
 panel.replaceChildren(E('h2','Promemoria'),ul,all);
 if(fresh.length){
  if(!card){card=E('div',undefined,'so-remind-card');card.setAttribute('role','alert');document.body.append(card)}
  const t=fresh[0],txt=E('div',undefined,'so-remind-text');
  txt.append(E('strong',fresh.length===1?'Promemoria':fresh.length+' promemoria'),E('span',t.title+' · '+at+hhmm(t.due_at)+', '+C().when(t.due_at,now,L)+(fresh.length>1?(EN?' (and '+(fresh.length-1)+' more)':' (e altri '+(fresh.length-1)+')'):'')));
  const open=E('a','Apri','so-remind-open');open.href='/crm#tasks';
  const ok=E('button','Ho visto');ok.type='button';
  const keys=fresh.map(C().seenKey);
  ok.onclick=()=>{remember(keys);card.hidden=true;draw()};open.onclick=()=>remember(keys);
  card.replaceChildren(E('span',undefined,'so-remind-bell'),txt,open,ok);card.hidden=false;
 }else if(card)card.hidden=true;
}
function start(){
 if(!C())return;
 const l=document.createElement('link');l.rel='stylesheet';l.href='/sales/crm-remind.css';document.head.append(l);
 load();timer=setInterval(()=>{if(!document.hidden){draw()}},EVERY);setInterval(()=>{if(!document.hidden)load()},5*EVERY);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()});
}
window.RadixCrmRemind={refresh:load};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
