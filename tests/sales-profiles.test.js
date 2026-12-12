'use strict';
// «Profili e permessi» (Francesco, 12/12): rules, reserved row, server checks and the own-records SQL.
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../sales/crm-profiles-core.js'),srv=require('../api/_sales_profiles.js'),reserved=require('../api/_sales_reserved.js'),vis=require('../api/_sales_visibility.js');
const W='11111111-1111-4111-8111-111111111111';
test('defaults: Base and Pro are valid, Pro is the profile of whoever has none',()=>{
 const d=core.defaults();assert.equal(core.error(d),null);assert.deepEqual(d.list.map(p=>p.name),['Base','Pro']);assert.equal(d.default,'pro');
 const base=d.list[0];assert.equal(base.see.mail,false);assert.equal(base.see.pipeline,true);assert.equal(base.can.all,false);assert.equal(base.can.delete,false);
});
test('validation: shape, ids, names, complete switches, assignments to existing profiles',()=>{
 const d=core.defaults();
 assert.match(core.error({...d,extra:1}),/formato/);
 assert.match(core.error({...d,default:'x'}),/predefinito/);
 assert.match(core.error({...d,members:{7:'nope'}}),/non esiste/);
 assert.match(core.error({...d,members:{abc:'pro'}}),/non esiste/);
 assert.match(core.error({...d,list:[{...d.list[0],id:'admin'}]}),/identificativo/);
 assert.match(core.error({...d,list:[{...d.list[0],see:{pipeline:true}},d.list[1]]}),/incompleti/);
 assert.match(core.error({...d,list:[{...d.list[0],name:''},d.list[1]]}),/nome/);
 assert.equal(core.error({...d,members:{7:'base'}}),null);
});
test('who gets which profile: owners and admins everything, no row nothing restricted',()=>{
 const s={...core.defaults(),members:{7:'base'}};
 assert.equal(core.profileOf(s,7,'owner'),core.FULL);assert.equal(core.profileOf(s,7,'admin'),core.FULL);assert.equal(core.profileOf(null,7,'member'),core.FULL);
 assert.equal(core.profileOf(s,7,'member').id,'base');assert.equal(core.profileOf(s,8,'member').id,'pro');assert.equal(core.profileOf(s,8,'viewer').id,'pro');
 assert.equal(core.settings({filters:{profiles:{bad:1}}}),null);assert.equal(core.settings({filters:{profiles:s}}),s);
});
test('what a profile may open and do, and hidden amounts',()=>{
 const s=core.defaults(),base=s.list[0],pro=s.list[1];
 assert.match(core.denied(base,{method:'GET',entity:'tickets'}),/non comprende Assistenza/);
 assert.match(core.denied(base,{method:'GET',area:'mail'}),/Posta/);
 assert.equal(core.denied(base,{method:'GET',entity:'contacts'}),null);
 assert.match(core.denied(base,{method:'POST',entity:'contacts',action:'delete'}),/eliminare/);
 assert.match(core.denied(pro,{method:'POST',entity:'contacts',action:'delete'}),/eliminare/);
 assert.match(core.denied(base,{method:'GET',entity:'export'}),/esportare/);assert.equal(core.denied(pro,{method:'GET',entity:'export'}),null);
 assert.match(core.denied(pro,{method:'POST',entity:'custom_fields',action:'create'}),/campi/);
 assert.equal(core.denied(core.FULL,{method:'POST',entity:'contacts',action:'delete'}),null);
 const hidden={...base,can:{...base.can,amounts:false}},rows=[{id:1,amount_cents:500,title:'x'},{id:2,amount_cents:null}];
 assert.deepEqual(core.mask(hidden,rows),[{id:1,amount_cents:null,title:'x'},{id:2,amount_cents:null}]);assert.equal(rows[0].amount_cents,500,'the original row is untouched');
 assert.equal(core.mask(base,rows),rows);assert.equal(core.mask(core.FULL,rows),rows);
});
test('server: one read for members only, shape of the request, missing table = nothing restricted',async()=>{
 const s={...core.defaults(),members:{7:'base'}};let n=0;
 const sql=async(q,p)=>{n++;assert.match(q,/FROM sales_segments WHERE workspace_id=\$1 AND lower\(btrim\(name\)\)=\$2/);assert.deepEqual(p,[W,'__profili__']);return [{filters:{profiles:s}}]};
 assert.equal(await srv.load(sql,W,7,'owner'),core.FULL);assert.equal(n,0);
 const p=await srv.load(sql,W,7,'member');assert.equal(p.id,'base');assert.equal(n,1);
 assert.match(srv.check(p,{entity:'mail_read',mailRead:true},'GET'),/Posta/);assert.match(srv.check(p,{entity:'calendar_links',calendars:true},'GET')||'',/^$/,'Base sees the calendar');
 assert.match(srv.check(p,{entity:'quotes',documents:true},'GET'),/Preventivi e fatture/);
 assert.equal(await srv.load(async()=>{throw Object.assign(new Error('x'),{code:'42P01'})},W,7,'member'),core.FULL);
});
test('reserved row: validated like the others, written by owners and admins, read with subject=profiles',()=>{
 assert.equal(reserved.bySubject('profiles'),'__profili__');assert.ok(reserved.NAMES.includes('__profili__'));
 assert.equal(reserved.filtersError({profiles:core.defaults()}),null);assert.match(reserved.filtersError({profiles:{list:[]}}),/Profili non validi/);
});
test('own records only: the profile narrows the same predicate as the workspace switch',()=>{
 const p=vis.visible('opportunities');
 assert.match(p,/OR EXISTS\(SELECT 1 FROM sales_memberships v_pm JOIN sales_segments v_ps/);assert.match(p,/lower\(btrim\(v_ps\.name\)\)='__profili__'/);
 assert.match(p,/v_pp->'can'->>'all'='false'/);assert.match(p,/COALESCE\(v_ps\.filters->'profiles'->'members'->>\(\(\$2\)::text\),v_ps\.filters->'profiles'->>'default'\)/);
 assert.match(p,/v_pm\.role IN\('member','viewer'\)/);
});
