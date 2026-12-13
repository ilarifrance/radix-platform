'use strict';
/* Sales Orbis: paying for a plan with Stripe (Impostazioni › Piano e pagamento). An owner or admin picks a plan; Stripe
   Checkout opens with one seat per member of the workspace, and when Stripe says the subscription is paid the workspace
   moves to that plan (webhook, signed by Stripe). «Gestisci abbonamento» opens Stripe's own customer portal (card,
   invoices, cancel). No card data ever passes through this site.
   Off until the owner of the site sets STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and the price of each plan
   (STRIPE_PRICE_COMPLETO, STRIPE_PRICE_AVANZATO, STRIPE_PRICE_EXTREME: ids of recurring per-seat prices made in Stripe).
   The Stripe ids of a workspace live in sales_workspaces (migration sales 027). */
const crypto=require('node:crypto');
const ENTITY='billing';
const PRICE_ENV=Object.freeze({completo:'STRIPE_PRICE_COMPLETO',avanzato:'STRIPE_PRICE_AVANZATO',extreme:'STRIPE_PRICE_EXTREME'});
const PAID=Object.keys(PRICE_ENV);
/* Prices are net of VAT (business customers). A company based in Italy pays Italian VAT on top: the Stripe tax rate
   STRIPE_TAX_RATE_IT (22%, exclusive, made in Stripe by the owner of the site) is set on its subscription. A company based
   abroad pays the price as it is. Where the company is based is asked on the plan page, before Stripe opens. */
const COUNTRIES=Object.freeze(['IT','other']);
const taxRateOf=env=>{const v=String((env||{}).STRIPE_TAX_RATE_IT||'');return /^txr_[A-Za-z0-9]{6,}$/.test(v)?v:''};
class BillingError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=(status,message)=>{throw new BillingError(status,message)};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const priceOf=(env,plan)=>{const v=String((env||{})[PRICE_ENV[plan]]||'');return /^price_[A-Za-z0-9]{6,}$/.test(v)?v:''};
// Which plans can be bought here and now: the ones with a price, when the keys are set.
const offered=env=>env&&env.STRIPE_SECRET_KEY&&env.STRIPE_WEBHOOK_SECRET?PAID.filter(p=>priceOf(env,p)):[];
function command(body){
 if(!object(body)||Object.keys(body).some(k=>!['workspace','entity','action','data'].includes(k))||body.entity!==ENTITY||!uuid(body.workspace)||!object(body.data))fail(400,'Richiesta di pagamento non valida.');
 if(body.action==='checkout'){if(Object.keys(body.data).some(k=>!['plan','country'].includes(k))||!PAID.includes(body.data.plan))fail(400,'Piano non valido.');
  if(body.data.country!==undefined&&!COUNTRIES.includes(body.data.country))fail(400,'Scegli dove ha sede la tua azienda.');
  return {workspace:body.workspace,entity:ENTITY,action:'checkout',data:{plan:body.data.plan,...(body.data.country?{country:body.data.country}:{})}}}
 if(body.action==='portal'){if(Object.keys(body.data).length)fail(400,'Richiesta di pagamento non valida.');return {workspace:body.workspace,entity:ENTITY,action:'portal',data:{}}}
 fail(400,'Richiesta di pagamento non valida.');
}
function form(o,prefix,out=[]){for(const [k,v] of Object.entries(o)){if(v===undefined||v===null)continue;const key=prefix?prefix+'['+k+']':k;
 if(typeof v==='object')form(v,key,out);else out.push(encodeURIComponent(key)+'='+encodeURIComponent(String(v)));}return out.join('&')}
async function stripe(env,path,params,fetchImpl=globalThis.fetch){
 const r=await fetchImpl((env.STRIPE_API_BASE||'https://api.stripe.com')+'/v1/'+path,{method:'POST',headers:{Authorization:'Bearer '+env.STRIPE_SECRET_KEY,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':crypto.randomUUID()},body:form(params)});
 const j=await r.json().catch(()=>({}));
 if(!r.ok){console.error('sales stripe',path,r.status,j&&j.error&&j.error.type);fail(502,'Il servizio di pagamento non risponde: riprova tra poco.')}
 return j;
}
function originOf(req,env){
 if(env.PUBLIC_URL&&/^https:\/\//.test(env.PUBLIC_URL))return String(env.PUBLIC_URL).replace(/\/+$/,'');
 const host=String((req.headers||{})['x-forwarded-host']||(req.headers||{}).host||'').split(',')[0].trim();
 if(!/^[a-z0-9.-]+$/i.test(host))fail(400,'Richiesta non valida.');
 return 'https://'+host;
}
const BACK='/impostazioni.html?area=sales';
// One seat per member who can work in the CRM (viewers only read: no seat).
function checkoutParams({workspace,plan,price,seats,email,origin,customer,lang,taxRate}){
 return {mode:'subscription',locale:lang==='en'?'en':'it',...(customer?{customer}:{customer_email:email||undefined}),client_reference_id:workspace,
  line_items:[{price,quantity:seats,adjustable_quantity:{enabled:true,minimum:1,maximum:500}}],
  metadata:{workspace,plan},subscription_data:{metadata:{workspace,plan},...(taxRate?{default_tax_rates:[taxRate]}:{})},billing_address_collection:'required',tax_id_collection:{enabled:true},...(customer?{customer_update:{name:'auto',address:'auto'}}:{}),
  success_url:origin+BACK+'&pagamento=ok#piano',cancel_url:origin+BACK+'&pagamento=annullato#piano'};
}
async function ids(sql,workspace){
 try{return (await sql('SELECT stripe_customer,stripe_subscription FROM sales_workspaces WHERE id=$1',[workspace]))[0]||{}}
 catch(e){if(e&&e.code==='42703')fail(503,'Il pagamento non è ancora attivo in questo archivio: serve la migrazione sales 027 (da approvare).');throw e}
}
/* handle(): {url} of the Stripe page to open. Only on the product, only owner and admin. */
async function handle(c,{sql,role,user,env=process.env,req,fetchImpl,lang}){
 if(!['owner','admin'].includes(role))fail(403,'Solo owner e admin gestiscono il piano del workspace.');
 if(!offered(env).length)fail(503,'Il pagamento online non è ancora attivo: scrivi a sales@salesorbis.com.');
 const have=await ids(sql,c.workspace),origin=originOf(req||{},env);
 if(c.action==='portal'){
  if(!have.stripe_customer)fail(400,'Questo workspace non ha ancora un abbonamento.');
  const s=await stripe(env,'billing_portal/sessions',{customer:have.stripe_customer,return_url:origin+BACK+'#piano'},fetchImpl);
  if(!s.url)fail(502,'Il servizio di pagamento non risponde: riprova tra poco.');return {url:s.url};
 }
 const price=priceOf(env,c.data.plan);if(!price)fail(400,'Questo piano non si può ancora acquistare online: scrivi a sales@salesorbis.com.');
 // A company based in Italy never pays without VAT: until the tax rate is set, it is asked to write to us.
 const taxRate=c.data.country==='IT'?taxRateOf(env):'';
 if(c.data.country==='IT'&&!taxRate)fail(503,'Per le aziende con sede in Italia il pagamento online non è ancora attivo: scrivi a sales@salesorbis.com.');
 // A workspace that already pays changes plan from the portal: never two subscriptions for one workspace.
 if(have.stripe_subscription)fail(409,'Questo workspace ha già un abbonamento: per cambiarlo usa «Gestisci abbonamento».');
 const n=await sql("SELECT count(*)::int AS n FROM sales_memberships WHERE workspace_id=$1 AND role<>'viewer'",[c.workspace]);
 const s=await stripe(env,'checkout/sessions',checkoutParams({workspace:c.workspace,plan:c.data.plan,price,seats:Math.max(1,Number(n[0]&&n[0].n)||1),email:user&&user.email,origin,customer:have.stripe_customer,lang,taxRate}),fetchImpl);
 if(!s.url)fail(502,'Il servizio di pagamento non risponde: riprova tra poco.');return {url:s.url};
}
// Stripe-Signature: t=<time>,v1=<hmac of "t.body"> with the endpoint secret; 5 minutes of tolerance.
function verifyWebhook(raw,header,secret,now=Date.now()){
 if(!secret||typeof header!=='string')return false;
 const parts=Object.create(null),v1=[];for(const kv of header.split(',')){const i=kv.indexOf('=');const k=kv.slice(0,i).trim(),v=kv.slice(i+1).trim();if(k==='v1')v1.push(v);else parts[k]=v}
 const t=Number(parts.t);if(!Number.isInteger(t)||Math.abs(now/1000-t)>300||!v1.length)return false;
 const want=Buffer.from(crypto.createHmac('sha256',secret).update(t+'.').update(raw).digest('hex'));
 return v1.some(s=>{const b=Buffer.from(s);return b.length===want.length&&crypto.timingSafeEqual(b,want)});
}
const planOfPrice=(env,price)=>PAID.find(p=>priceOf(env,p)&&priceOf(env,p)===price)||null;
/* webhook(): what Stripe tells us, after its signature is checked.
   - checkout paid → the workspace gets the plan, the trial end is cleared, the Stripe ids are kept;
   - subscription updated → the plan follows the price now on the subscription (a change made in the portal);
   - subscription ended, or unpaid → back to «prova» with the trial already over (the page asks to choose a plan).
   Events for anything else, or for another product of the same Stripe account, are acknowledged and ignored. */
async function webhook({sql,raw,signature,env=process.env,now}){
 if(!verifyWebhook(raw,signature,env.STRIPE_WEBHOOK_SECRET,now))fail(400,'Firma non valida.');
 let ev;try{ev=JSON.parse(raw.toString('utf8'))}catch{fail(400,'Evento non valido.')}
 const o=ev&&ev.data&&ev.data.object||{},meta=o.metadata||{};
 if(ev.type==='checkout.session.completed'){
  const w=o.client_reference_id||meta.workspace;
  if(!uuid(w)||!PAID.includes(meta.plan)||o.mode!=='subscription')return {received:true,ignored:true};
  if(o.payment_status!=='paid'&&o.payment_status!=='no_payment_required')return {received:true,ignored:true};
  await sql('UPDATE sales_workspaces SET plan=$2,trial_ends_at=NULL,stripe_customer=$3,stripe_subscription=$4 WHERE id=$1',[w,meta.plan,o.customer||null,o.subscription||null]);
  return {received:true,workspace:w,plan:meta.plan};
 }
 if(/^customer\.subscription\.(updated|deleted)$/.test(ev.type)){
  const w=meta.workspace;if(!uuid(w))return {received:true,ignored:true};
  const over=ev.type.endsWith('deleted')||['canceled','unpaid','incomplete_expired'].includes(o.status);
  if(over){await sql("UPDATE sales_workspaces SET plan='prova',trial_ends_at=now(),stripe_subscription=NULL WHERE id=$1 AND stripe_subscription=$2",[w,o.id]);return {received:true,workspace:w,plan:'prova'}}
  const item=o.items&&o.items.data&&o.items.data[0],plan=item&&item.price?planOfPrice(env,item.price.id):null;
  if(!plan||!['active','trialing','past_due'].includes(o.status))return {received:true,ignored:true};
  await sql('UPDATE sales_workspaces SET plan=$2,trial_ends_at=NULL WHERE id=$1 AND stripe_subscription=$3',[w,plan,o.id]);
  return {received:true,workspace:w,plan};
 }
 return {received:true,ignored:true};
}
module.exports={ENTITY,PRICE_ENV,PAID,COUNTRIES,taxRateOf,BillingError,offered,priceOf,command,checkoutParams,handle,verifyWebhook,webhook,form};
