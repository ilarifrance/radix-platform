'use strict';
/* «Profili e permessi» on the server (rules in sales/crm-profiles-core.js). Owners and admins are never restricted, so
   only members and viewers cost the one extra read of the «__profili__» row. The «own records only» part is in
   api/_sales_visibility.js (SQL), next to the older workspace switch. */
const core=require('../sales/crm-profiles-core.js');
async function load(sql,workspace,user,role){
 if(['owner','admin'].includes(role)||typeof sql!=='function')return core.FULL;
 let rows;
 try{rows=await sql("SELECT filters FROM sales_segments WHERE workspace_id=$1 AND lower(btrim(name))=$2 LIMIT 1",[workspace,core.RESERVED])}
 catch(e){if(e&&['42P01','42703'].includes(e.code))return core.FULL;throw e}
 return core.profileOf(core.settings(Array.isArray(rows)?rows[0]:null),user,role);
}
// c: the parsed request of api/_sales.js → the request the rules understand.
const shape=(c,method)=>({method,entity:c.entity,action:c.action,area:c.mailRead?'mail':c.calendars?'calendar':c.documents?'documents':undefined});
// → null, or the sentence for a 403.
const check=(profile,c,method)=>core.denied(profile,shape(c,method));
// SQL: TRUE when the caller's profile shows only the own records. w, u are SQL expressions.
const ownOnly=(w,u)=>`EXISTS(SELECT 1 FROM sales_memberships v_pm JOIN sales_segments v_ps ON v_ps.workspace_id=v_pm.workspace_id AND lower(btrim(v_ps.name))='${core.RESERVED}' CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(v_ps.filters->'${core.KEY}'->'list')='array' THEN v_ps.filters->'${core.KEY}'->'list' ELSE '[]'::jsonb END) v_pp WHERE v_pm.workspace_id=${w} AND v_pm.user_id=${u} AND v_pm.role IN('member','viewer') AND v_pp->>'id'=COALESCE(v_ps.filters->'${core.KEY}'->'members'->>((${u})::text),v_ps.filters->'${core.KEY}'->>'default') AND v_pp->'can'->>'all'='false')`;
module.exports={load,check,ownOnly,mask:core.mask,FULL:core.FULL};
