'use strict';
// Sales Orbis: paying a plan with Stripe (api/_sales_billing.js). Fake keys and fake Stripe only.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const B=require('../api/_sales_billing.js'),W=require('../api/_sales_workspace_settings.js');
const ws='11111111-1111-4111-8111-111111111111';
const env={STRIPE_SECRET_KEY:'chiave-finta-di-prova',STRIPE_WEBHOOK_SECRET:'firma-finta-di-prova',STRIPE_PRICE_COMPLETO:'price_finto0001',STRIPE_PRICE_EXTREME:'price_finto0003',PUBLIC_URL:'https://example.test'};
const cmd=(action,data)=>B.command({workspace:ws,entity:'billing',action,data});
function db(row={}){const state={plan:'prova',trial:'x',stripe_customer:null,stripe_subscription:null,...row},log=[];
 const sql=async(q,p)=>{log.push(q);
  if(/^SELECT stripe_customer/.test(q))return [{stripe_customer:state.stripe_customer,stripe_subscription:state.stripe_subscription}];
  if(/^SELECT count/.test(q))return [{n:3}];
  if(/^UPDATE sales_workspaces SET plan=\$2,trial_ends_at=NULL,stripe_customer/.test(q)){Object.assign(state,{plan:p[1],trial:null,stripe_customer:p[2],stripe_subscription:p[3]});return []}
  if(/^UPDATE sales_workspaces SET plan='prova'/.test(q)){if(state.stripe_subscription===p[1])Object.assign(state,{plan:'prova',trial:'now',stripe_subscription:null});return []}
  if(/^UPDATE sales_workspaces SET plan=\$2,trial_ends_at=NULL WHERE/.test(q)){if(state.stripe_subscription===p[2])Object.assign(state,{plan:p[1],trial:null});return []}
  throw new Error('query non prevista: '+q)};
 return {sql,state,log}}
const stripeStub=calls=>async(url,o)=>{calls.push({url,body:decodeURIComponent(o.body),auth:o.headers.Authorization});return {ok:true,json:async()=>({url:'https://checkout.example.test/s'})}};
const signed=(ev,secret=env.STRIPE_WEBHOOK_SECRET,t=Math.floor(Date.now()/1000))=>{const raw=Buffer.from(JSON.stringify(ev));return {raw,signature:'t='+t+',v1='+crypto.createHmac('sha256',secret).update(t+'.').update(raw).digest('hex')}};
test('billing: off without keys or prices; only the plans with a price are offered',()=>{
 assert.deepEqual(B.offered({}),[]);assert.deepEqual(B.offered({...env,STRIPE_WEBHOOK_SECRET:''}),[]);assert.deepEqual(B.offered(env),['completo','extreme']);
 assert.equal(B.priceOf({STRIPE_PRICE_COMPLETO:'non-un-prezzo'},'completo'),'');
 assert.deepEqual(cmd('checkout',{plan:'extreme'}).data,{plan:'extreme'});
 for(const [a,d] of [['checkout',{plan:'prova'}],['checkout',{plan:'extreme',seats:1}],['portal',{x:1}],['refund',{}]])assert.throws(()=>cmd(a,d),e=>e.status===400);
});
test('checkout: owner or admin, one seat per working member, Stripe page returned, never two subscriptions',async()=>{
 const d=db(),calls=[],user={uid:7,email:'demo@example.test'};
 await assert.rejects(B.handle(cmd('checkout',{plan:'completo'}),{sql:d.sql,role:'member',user,env}),e=>e.status===403);
 await assert.rejects(B.handle(cmd('checkout',{plan:'completo'}),{sql:d.sql,role:'owner',user,env:{}}),e=>e.status===503);
 await assert.rejects(B.handle(cmd('checkout',{plan:'avanzato'}),{sql:d.sql,role:'owner',user,env,fetchImpl:stripeStub(calls)}),e=>e.status===400);
 const r=await B.handle(cmd('checkout',{plan:'completo'}),{sql:d.sql,role:'admin',user,env,fetchImpl:stripeStub(calls),lang:'en'});
 assert.deepEqual(r,{url:'https://checkout.example.test/s'});assert.equal(calls.length,1);
 const c=calls[0];assert.match(c.url,/\/v1\/checkout\/sessions$/);assert.match(c.body,/mode=subscription/);assert.match(c.body,/line_items\[0\]\[price\]=price_finto0001/);assert.match(c.body,/line_items\[0\]\[quantity\]=3/);
 assert.match(c.body,new RegExp('client_reference_id='+ws));assert.match(c.body,/metadata\[plan\]=completo/);assert.match(c.body,/success_url=https:\/\/example\.test\/impostazioni\.html\?area=sales&pagamento=ok#piano/);assert.match(c.body,/locale=en/);
 const paying=db({stripe_customer:'cus_finto',stripe_subscription:'sub_finto'});
 await assert.rejects(B.handle(cmd('checkout',{plan:'completo'}),{sql:paying.sql,role:'owner',user,env,fetchImpl:stripeStub(calls)}),e=>e.status===409);
 await B.handle(cmd('portal',{}),{sql:paying.sql,role:'owner',user,env,fetchImpl:stripeStub(calls)});assert.match(calls[1].url,/billing_portal\/sessions$/);assert.match(calls[1].body,/customer=cus_finto/);
 await assert.rejects(B.handle(cmd('portal',{}),{sql:d.sql,role:'owner',user,env,fetchImpl:stripeStub(calls)}),e=>e.status===400);
});
test('webhook: only signed events; paid checkout sets the plan, a change follows the price, the end goes back to an ended trial',async()=>{
 const d=db(),ev={type:'checkout.session.completed',data:{object:{mode:'subscription',payment_status:'paid',client_reference_id:ws,customer:'cus_finto',subscription:'sub_finto',metadata:{workspace:ws,plan:'completo'}}}};
 await assert.rejects(B.webhook({sql:d.sql,...signed(ev,'altra-firma'),env}),e=>e.status===400);
 await assert.rejects(B.webhook({sql:d.sql,...signed(ev,env.STRIPE_WEBHOOK_SECRET,Math.floor(Date.now()/1000)-900),env}),e=>e.status===400);
 assert.equal(d.log.length,0);
 assert.deepEqual(await B.webhook({sql:d.sql,...signed(ev),env}),{received:true,workspace:ws,plan:'completo'});
 assert.deepEqual(d.state,{plan:'completo',trial:null,stripe_customer:'cus_finto',stripe_subscription:'sub_finto'});
 const unpaid=db();await B.webhook({sql:unpaid.sql,...signed({...ev,data:{object:{...ev.data.object,payment_status:'unpaid'}}}),env});assert.equal(unpaid.state.plan,'prova');
 const other={type:'checkout.session.completed',data:{object:{mode:'subscription',payment_status:'paid',metadata:{company_id:'x'}}}};
 assert.deepEqual(await B.webhook({sql:d.sql,...signed(other),env}),{received:true,ignored:true});
 const up={type:'customer.subscription.updated',data:{object:{id:'sub_finto',status:'active',metadata:{workspace:ws},items:{data:[{price:{id:'price_finto0003'}}]}}}};
 await B.webhook({sql:d.sql,...signed(up),env});assert.equal(d.state.plan,'extreme');
 await B.webhook({sql:d.sql,...signed({type:'customer.subscription.deleted',data:{object:{id:'sub_vecchio',metadata:{workspace:ws}}}}),env});assert.equal(d.state.plan,'extreme','another subscription does not end this one');
 await B.webhook({sql:d.sql,...signed({type:'customer.subscription.deleted',data:{object:{id:'sub_finto',metadata:{workspace:ws}}}}),env});
 assert.equal(d.state.plan,'prova');assert.equal(d.state.trial,'now');assert.equal(d.state.stripe_subscription,null);
});
test('wiring: the page, the route and the migration',()=>{
 const v=JSON.parse(fs.readFileSync('vercel.json','utf8'));assert.ok(v.rewrites.some(r=>r.source==='/api/sales-stripe'&&r.destination==='/api/accounting?stripe=sales'));
 const a=fs.readFileSync('api/accounting.js','utf8');assert.match(a,/req\.query\.stripe==='sales'\?salesStripeWebhook/);assert.match(a,/bodyParser:false/);
 const s=fs.readFileSync('api/_sales.js','utf8');assert.match(s,/if\(c\.billing\)\{if\(!onProduct\)fail\(404/);
 const m=fs.readFileSync('migrations/sales/027_trial_end.sql','utf8');assert.match(m,/ADD COLUMN IF NOT EXISTS stripe_customer text/);assert.match(m,/ADD COLUMN IF NOT EXISTS stripe_subscription text/);
 const p=fs.readFileSync('shell/settings.js','utf8');assert.match(p,/Gestisci abbonamento/);assert.match(p,/pay\('checkout',\{plan:p,country:csel\.value\},b\)/);
 for(const f of ['api/_sales_billing.js','shell/settings.js'])assert.doesNotMatch(fs.readFileSync(f,'utf8'),/sk_(live|test)_|whsec_[A-Za-z0-9]/,'no key in the code');
});
test('settings: buy and subscribed appear only when Stripe is set up',async()=>{
 const sql=async q=>/stripe_subscription/.test(q)?[{stripe_subscription:'sub_finto'}]:[{currency:'EUR'}];
 assert.equal((await W.handle({workspace:ws},{sql,role:'owner',method:'GET'})).settings.buy,undefined);
 const keep={};for(const k of Object.keys(env)){keep[k]=process.env[k];process.env[k]=env[k]}
 try{const s=(await W.handle({workspace:ws},{sql,role:'owner',method:'GET'})).settings;assert.deepEqual(s.buy,['completo','extreme']);assert.equal(s.subscribed,true)}
 finally{for(const k of Object.keys(env)){if(keep[k]===undefined)delete process.env[k];else process.env[k]=keep[k]}}
});

test('the webhook function finds every accounting module when bundled: management is required by name', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api', '_accounting.js'), 'utf8');
  assert.match(src, /require\('\.\.\/lib\/accounting\/management'\)/);
});

test('VAT: prices are net; a company in Italy gets the Italian tax rate on its subscription, a company abroad pays the price as it is',async()=>{
 assert.deepEqual(cmd('checkout',{plan:'extreme',country:'IT'}).data,{plan:'extreme',country:'IT'});
 assert.throws(()=>cmd('checkout',{plan:'extreme',country:'FR'}),e=>e.status===400);
 const base={workspace:ws,plan:'completo',price:'price_finto0001',seats:2,origin:'https://example.test'};
 assert.deepEqual(B.checkoutParams({...base,taxRate:'txr_finto0001'}).subscription_data.default_tax_rates,['txr_finto0001']);
 assert.equal(B.checkoutParams(base).subscription_data.default_tax_rates,undefined);
 assert.equal(B.taxRateOf({STRIPE_TAX_RATE_IT:'txr_finto0001'}),'txr_finto0001');assert.equal(B.taxRateOf({STRIPE_TAX_RATE_IT:'22'}),'');
 const p=fs.readFileSync('shell/settings.js','utf8');assert.match(p,/st-bill-country/);assert.doesNotMatch(p,/IVA esclusa/);
});
