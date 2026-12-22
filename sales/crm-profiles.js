'use strict';
/* «Profili e permessi» in Impostazioni (rules in sales/crm-profiles-core.js, saved in the «__profili__» row of
   sales_segments by owners and admins). RadixCrmProfilesPanel.mount(out,{api,workspace,manage,owner,me}):
   one card per profile with its switches («Cosa vede», «Cosa può fare»), then the people with their profile.
   «Admin» is the role of owners and admins: it sees and does everything and has no switches. Text only. */
(()=>{
const P=window.RadixCrmProfiles;if(!P)return;
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const clone=v=>JSON.parse(JSON.stringify(v));
const newId=()=>'p'+Math.random().toString(36).slice(2,10);
function toggle(label,hint,on,onChange,disabled){
 const l=E('label',undefined,'so-prof-switch');const i=E('input');i.type='checkbox';i.checked=!!on;i.disabled=!!disabled;i.addEventListener('change',()=>onChange(i.checked));
 const t=E('span',undefined,'so-prof-text');t.append(E('span',label,'so-prof-name'));if(hint)t.append(E('span',hint,'so-prof-hint'));
 l.append(i,E('span',undefined,'so-prof-knob'),t);return l}
async function mount(out,o){
 const post=(entity,action,data)=>o.api(entity,{body:{workspace:o.workspace(),entity,action,data}});
 const box=E('div',undefined,'so-profiles');out.append(box);box.append(E('p','Caricamento dei profili…','st-sub'));
 let row=null,st=null,members=[],roles={},dirty=false;
 try{const [d,m]=await Promise.all([o.api('segments',{subject:'profiles'}),o.api('members')]);row=(d.rows||[])[0]||null;st=clone(P.settings(row)||P.defaults());members=m.rows||[]}
 catch(e){box.replaceChildren(E('p','Profili non leggibili: '+(e.message||e),'st-err'));return}
 for(const m of members)roles[m.id]=m.role;
 const msg=E('p',undefined,'so-prof-msg');msg.setAttribute('role','status');
 const save=E('button','Salva profili e permessi','st-btn st-primary');save.type='button';
 const touch=()=>{dirty=true;save.disabled=false;msg.textContent='Modifiche non ancora salvate.';msg.dataset.kind='warn'};
 if(!o.manage){
  const mine=P.profileOf(P.settings(row),o.me,roles[o.me]||'member'),c=E('section',undefined,'st-card');
  c.append(E('h2','Il tuo profilo: '+(P.settings(row)?mine.name:'completo')),E('p','Lo decide un amministratore del workspace.','st-sub'));
  const see=E('ul',undefined,'so-prof-list');for(const [k,l] of P.SEE){const li=E('li',undefined,mine.see[k]?'is-on':'is-off');li.append(E('b',mine.see[k]?'Sì':'No'),E('span',l));see.append(li)};
  const can=E('ul',undefined,'so-prof-list');for(const [k,l] of P.CAN){const li=E('li',undefined,mine.can[k]?'is-on':'is-off');li.append(E('b',mine.can[k]?'Sì':'No'),E('span',l));can.append(li)};
  c.append(E('h3','Cosa vedi'),see,E('h3','Cosa puoi fare'),can);box.replaceChildren(c);return}
 function profileCard(p){
  const c=E('section',undefined,'st-card so-prof-card');
  const head=E('div',undefined,'so-prof-head');const name=E('input');name.type='text';name.maxLength=40;name.value=p.name;name.setAttribute('aria-label','Nome del profilo');name.setAttribute('data-i18n-skip','');
  name.addEventListener('input',()=>{p.name=name.value;touch();people()});
  const def=E('label',undefined,'so-prof-default');const r=E('input');r.type='radio';r.name='so-prof-default';r.checked=st.default===p.id;r.addEventListener('change',()=>{st.default=p.id;touch();draw()});
  def.append(r,E('span','Profilo di chi non ne ha uno'));
  const del=E('button','Togli profilo','st-btn');del.type='button';del.disabled=st.default===p.id||st.list.length<2;
  del.title=del.disabled?'Il profilo predefinito non si toglie: scegline prima un altro.':'';
  del.addEventListener('click',()=>{st.list=st.list.filter(x=>x!==p);for(const [u,id] of Object.entries(st.members))if(id===p.id)delete st.members[u];touch();draw()});
  head.append(name,def,del);
  const cols=E('div',undefined,'so-prof-cols'),see=E('div'),can=E('div');
  see.append(E('h3','Cosa vede'));for(const [k,l] of P.SEE)see.append(toggle(l,'',p.see[k],v=>{p.see[k]=v;touch()}));
  can.append(E('h3','Cosa può fare'));for(const [k,l,h] of P.CAN)can.append(toggle(l,h,p.can[k],v=>{p.can[k]=v;touch()}));
  cols.append(see,can);c.append(head,cols);return c}
 const cards=E('div',undefined,'so-prof-cards'),peopleBox=E('section',undefined,'st-card');
 function people(){
  peopleBox.replaceChildren(E('h2','Persone'),E('p','Ogni account ha un profilo. «Admin» vede e fa tutto e può cambiare questa pagina.','st-sub'));
  const ul=E('ul',undefined,'st-members so-prof-people');
  for(const m of members){
   const li=E('li');const me=m.id===o.me;li.append(E('strong',(m.name||m.email||'Membro')+(me?' · tu':'')),E('span',m.email&&m.name?m.email:'','st-sub'));
   const role=roles[m.id];
   if(role==='owner'||me||(role==='admin'&&!o.owner)){li.append(E('span',role==='owner'?'Admin (proprietario)':['admin'].includes(role)?'Admin':P.profileOf(st,m.id,role).name,'st-badge'));ul.append(li);continue}
   const sel=E('select');sel.setAttribute('aria-label','Profilo di '+(m.name||m.email||'membro'));sel.setAttribute('data-i18n-skip','');
   sel.append(new Option('Admin','admin'));for(const p of st.list)sel.append(new Option(p.name||'Profilo',p.id));
   sel.value=role==='admin'?'admin':(st.members[String(m.id)]&&st.list.some(p=>p.id===st.members[String(m.id)])?st.members[String(m.id)]:st.default);
   sel.addEventListener('change',()=>{if(sel.value==='admin'){roles[m.id]='admin';delete st.members[String(m.id)]}else{roles[m.id]=m.role==='viewer'?'viewer':'member';st.members[String(m.id)]=sel.value}touch()});
   li.append(sel);ul.append(li)}
  if(!members.length)ul.append(E('li','Nessun membro visibile.','st-sub'));
  peopleBox.append(ul)}
 function draw(){
  cards.replaceChildren();
  const admin=E('section',undefined,'st-card so-prof-card so-prof-admin');admin.append(E('h2','Admin'),E('p','Vede e fa tutto, e decide i profili degli altri. Sono il proprietario e gli amministratori del workspace.','st-sub'));
  cards.append(admin);for(const p of st.list)cards.append(profileCard(p));
  const add=E('button','+ Nuovo profilo','st-btn');add.type='button';add.disabled=st.list.length>=12;
  add.addEventListener('click',()=>{const base=clone(st.list.find(p=>p.id===st.default)||st.list[0]);st.list.push({...base,id:newId(),name:'Nuovo profilo'});touch();draw()});
  cards.append(add);people()}
 save.disabled=true;
 save.addEventListener('click',async()=>{
  for(const p of st.list)p.name=p.name.trim();
  const bad=P.error(st);if(bad){msg.textContent='Non salvato: '+bad;msg.dataset.kind='err';return}
  save.disabled=true;msg.textContent='Salvataggio…';msg.dataset.kind='busy';
  try{
   const saved=row?await post('segments','update',{id:row.id,version:row.version,filters:{[P.KEY]:st}}):await post('segments','create',{name:P.RESERVED,filters:{[P.KEY]:st}});
   row=(saved.rows||[])[0]||row;
   for(const m of members)if(roles[m.id]!==m.role){await post('members','update',{user_id:m.id,role:roles[m.id]});m.role=roles[m.id]}
   dirty=false;msg.textContent='Salvato. Vale dal prossimo caricamento di pagina di ogni persona.';msg.dataset.kind='ok';
  }catch(e){msg.textContent='Non salvato: '+(e.message||e);msg.dataset.kind='err';save.disabled=false}
 });
 const bar=E('div',undefined,'so-prof-bar');bar.append(save,msg);
 const intro=E('section',undefined,'st-card');intro.append(E('h2','Come funziona'),E('p','Decidi cosa vede e cosa può fare ogni profilo, poi dai un profilo a ogni persona.','st-sub'));
 if(!row)intro.append(E('p','Finché non salvi, tutti vedono e fanno tutto come oggi.','st-note'));
 box.replaceChildren(intro,cards,peopleBox,bar);draw();
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
}
window.RadixCrmProfilesPanel={mount};
})();
