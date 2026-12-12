'use strict';
/* Analisi and Report as one menu entry (Francesco, 17/11): the two pages (#analytics, analytics-view.js; #report,
   crm-report.js) get the same two tabs under their title, «Cruscotto» (the analyses, overall and by period) and
   «Report» (the report you build). Navigation only: each tab is the page's own hash link. */
(()=>{
const content=document.getElementById('content');if(!content)return;
const PRODUCT=!!window.RadixCrmProduct?.here?.();
const TABS=[['#analytics','Cruscotto'],['#report','Report']];
function tabs(here){const n=document.createElement('nav');n.className='an-tabs';n.setAttribute('aria-label','Analisi');
 for(const [h,label] of TABS){const a=document.createElement('a');a.href=h;a.textContent=label;if(h===here)a.setAttribute('aria-current','page');n.append(a)}return n}
function place(){for(const id of ['analytics','report']){const s=document.getElementById(id);if(!s||s.parentNode!==content)continue;
  const row=s.querySelector(':scope>.row');if(!row)continue;
  // Sales Orbis: the two tabs are one page, so the title does not change with the tab.
  if(PRODUCT){const h=row.querySelector('h2');if(h&&h.dataset.an!=='1'){h.textContent='Analisi';h.dataset.an='1'}}const cur=s.querySelector(':scope>nav.an-tabs');
  if(cur&&cur.previousElementSibling===row)continue;if(cur)cur.remove();row.after(tabs('#'+id))}}
// Placed in the same turn the page is drawn (the observer runs before the browser paints), so the title and the
// tabs never appear one frame late and push the page down. place() changes nothing when all is in place.
new MutationObserver(place).observe(content,{childList:true,subtree:true});
addEventListener('hashchange',place);place();
})();
