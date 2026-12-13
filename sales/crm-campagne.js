'use strict';
/* «Campagne» of Sales Orbis (#campagne, Francesco 17/11): email campaigns in their own menu entry instead of a button in
   the Contatti bar. The same panels as before, already open: the contact segment (crm-tools.js) and the sequences and
   campaigns on it (crm-campaigns.js); every send still asks for its confirmation there. When the workspace has no
   connected mailbox, a note links to Impostazioni › Caselle email (the queue sends from those mailboxes). */
(()=>{
const content=document.getElementById('content');if(!content)return;
const app=()=>window.RadixSalesApp,ws=()=>app()?.state?.workspace||null;
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=String(text);if(cls)n.className=cls;return n};
let busy=false,drawnWs=null;const T0=Date.now();
function ensure(){
 if((location.hash||'')!=='#campagne'){document.getElementById('campagne')?.remove();return null}
 let s=document.getElementById('campagne');
 if(!s||s.parentNode!==content){s=E('section',undefined,'panel cg-section');s.id='campagne';s.dataset.rxPending='1';const r=E('div',undefined,'row');r.append(E('h2','Campagne email'));s.append(r);content.append(s);drawnWs=null}
 content.querySelectorAll(':scope>section.rx-view').forEach(x=>{if(x!==s)x.classList.remove('rx-view')});s.classList.add('rx-view');document.documentElement.classList.add('rx-has-view');return s}
// The note about the missing mailbox is part of the first drawing (asked once per workspace), not added a moment
// later: added afterwards it pushed the whole page down.
const boxes={};
function mailboxes(){const w=ws();if(!app()?.writable('interactions'))return Promise.resolve(true);
 return boxes[w]||(boxes[w]=app().api('mailboxes',{}).then(d=>!d||!Array.isArray(d.rows)||d.rows.length>0,()=>true))}
function mailboxNote(){
 const p=E('p','Nessuna casella email collegata: le campagne in coda partono dalle caselle del workspace. ','notice cg-mailbox');
 const a=E('a','Collega una casella in Impostazioni');a.href='/impostazioni.html?area=sales#caselle';p.append(a);return p}
async function draw(){
 let s=ensure();if(!s)return;
 // Not in the plan (only Extreme has the campaigns): the card that says so, in place of the tools.
 const lock=window.RadixCrmPlanLock;
 if(lock?.locked()){if(!s.querySelector(':scope>.plan-lock')){busy=true;[...s.children].forEach(n=>{if(!n.classList.contains('row'))n.remove()});s.append(lock.card('campaigns'));drawnWs=null;requestAnimationFrame(()=>{busy=false})}delete s.dataset.rxPending;return}
 if(s.querySelector(':scope>.plan-lock')){s.querySelector(':scope>.plan-lock').remove();drawnWs=null}
 // First visit in this browser: the plan arrives with the workspace settings (sales.js, event rx-ws-plan). Until then
 // the section stays pending, at most 4 seconds, so the tools are not shown for a moment before the «Extreme» card.
 if(lock?.unknown?.()&&Date.now()-T0<4000){setTimeout(later,4100-(Date.now()-T0));return}
 if(!ws()||!window.RadixCrmTools?.segmentPanel||!window.RadixCrmCampaigns)return;
 if(drawnWs===ws()&&s.querySelector(':scope>.crm-segment')){delete s.dataset.rxPending;return}
 const w=ws(),has=await mailboxes();s=ensure();if(!s||ws()!==w)return;
 if(drawnWs===w&&s.querySelector(':scope>.crm-segment')){delete s.dataset.rxPending;return}
 busy=true;drawnWs=w;
 [...s.children].forEach(n=>{if(!n.classList.contains('row'))n.remove()});
 if(!has)s.append(mailboxNote());
 const lead=E('p','Scegli i contatti con il segmento, poi prepara la campagna o la sequenza: ogni invio chiede conferma. ','muted cg-lead');
 const plan=E('a','Pianifica le campagne (progetti, obiettivi, canali e budget)');plan.href='/sales-growth-campaigns.html';lead.append(plan);s.append(lead);
 const seg=RadixCrmTools.segmentPanel();seg.open=true;s.append(seg);
 const camp=RadixCrmCampaigns.panel(seg.filterOf);camp.open=true;s.append(camp);
 delete s.dataset.rxPending;
 requestAnimationFrame(()=>{busy=false})}
let q=false;const later=()=>{if(busy||q)return;q=true;setTimeout(()=>{q=false;draw()},60)};
// When the CRM redraws its sections this one is gone: put it back at once (before the next frame), not 60 ms later,
// so the other sections are never on screen in between.
new MutationObserver(()=>{if(busy)return;if((location.hash||'')==='#campagne'&&!document.getElementById('campagne'))draw();else later()}).observe(content,{childList:true});
addEventListener('hashchange',later);
document.getElementById('workspace')?.addEventListener('change',()=>{drawnWs=null;setTimeout(later,0)});
addEventListener('rx-ws-plan',()=>{drawnWs=null;later()});
later();
})();
