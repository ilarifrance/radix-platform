'use strict';
/* The caller's profile, applied to the pages (rules in sales/crm-profiles-core.js; the server enforces the same in
   api/_sales_profiles.js). On every page of Sales Orbis, for members and viewers only: the menu entries the profile does
   not include are hidden, the Copilot is switched off, and the buttons that import, export or delete are hidden when the
   profile cannot. The last answer is kept for the session, so the next page hides at once instead of after the read. */
(()=>{
const P=window.RadixCrmProfiles;if(!P||!document.documentElement.hasAttribute('data-product')||window.RadixCrmProfileApply)return;
const KEY='so-profile';
const get=async url=>{const r=await fetch(url,{credentials:'same-origin',cache:'no-store'});return r.ok?r.json():null};
const VERBS={import:/^\s*(\+\s*)?Importa\b/i,export:/^\s*(Esporta|Scarica CSV|Scarica Excel)\b/i,delete:/^\s*(Elimina|Cancella)\b/i};
const source=n=>{try{const s=window.RadixI18n&&window.RadixI18n.source&&window.RadixI18n.source(n);if(typeof s==='string'&&s)return s}catch{}return n.textContent||''};
let profile=null,observer=null;
function buttons(root){
 if(!profile)return;
 const off=Object.keys(VERBS).filter(k=>profile.can[k]===false);if(!off.length)return;
 for(const b of (root.querySelectorAll?root.querySelectorAll('button,a[role=button],summary'):[])){
  if(b.dataset.soProfile||b.closest('.so-profiles'))continue;
  const t=source(b);if(off.some(k=>VERBS[k].test(t))){b.dataset.soProfile='off';b.hidden=true;b.style.setProperty('display','none','important')}
 }
}
function menu(){
 if(!profile)return;
 for(const [area,ends] of Object.entries(P.MENU)){
  if(profile.see[area]!==false)continue;
  for(const end of ends)for(const a of document.querySelectorAll('nav a[href$="'+end+'"],aside a[href$="'+end+'"]')){const li=a.closest('li')||a;if(li.dataset.soProfile)continue;li.dataset.soProfile='off';li.hidden=true;li.style.setProperty('display','none','important')}
 }
 if(profile.see.copilot===false){if(document.documentElement.getAttribute('data-ai')!=='off')document.documentElement.setAttribute('data-ai','off');for(const f of document.querySelectorAll('.cc-fab'))if(!f.dataset.soProfile){f.dataset.soProfile='off';f.hidden=true;f.style.setProperty('display','none','important')}}
}
function apply(p){
 profile=p&&p.id!=='admin'?p:null;if(!profile){if(observer){observer.disconnect();observer=null}return}
 menu();buttons(document);
 if(!observer&&document.body){observer=new MutationObserver(list=>{menu();for(const m of list)for(const n of m.addedNodes)if(n.nodeType===1)buttons(n)});observer.observe(document.body,{childList:true,subtree:true})}
}
async function load(){
 try{
  const w=await get('/api/sales?entity=workspaces&offset=0'),ws=w&&Array.isArray(w.rows)&&w.rows[0];if(!ws)return;
  if(['owner','admin'].includes(ws.role)){try{sessionStorage.removeItem(KEY)}catch{}apply(null);return}
  const [me,d]=await Promise.all([get('/api/auth/me'),get('/api/sales?entity=segments&subject=profiles&offset=0&workspace='+encodeURIComponent(ws.id))]);
  const user=me&&(me.user||me),p=P.profileOf(P.settings(d&&Array.isArray(d.rows)?d.rows[0]:null),user&&user.id,ws.role);
  try{sessionStorage.setItem(KEY,JSON.stringify(p))}catch{}
  apply(p);
 }catch{}
}
function start(){try{const c=JSON.parse(sessionStorage.getItem(KEY)||'null');if(c&&c.see&&c.can)apply(c)}catch{}load()}
window.RadixCrmProfileApply={refresh:load};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
