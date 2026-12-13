'use strict';
// /api/accounting — RADIX Accounting (bookkeeping and management control for client companies).
const {createHandler}=require('./_accounting');
const {getSessionUser}=require('./_auth');
const {createStore}=require('./_accounting_store');

// Copilot answers come from the Claude API (ANTHROPIC_API_KEY, already set for the agents). ACCOUNTING_AI_MODEL
// is optional and lets the cost of the copilot be tuned without a deploy of new code.
let client=null;
async function ask({system,messages}){
 if(!process.env.ANTHROPIC_API_KEY)return null;
 const Anthropic=require('@anthropic-ai/sdk');
 client=client||new (Anthropic.default||Anthropic)();
 const r=await client.beta.messages.create({
  model:process.env.ACCOUNTING_AI_MODEL||'claude-opus-5-5',max_tokens:8000,
  betas:['server-side-fallback-2026-07-01'],fallbacks:'default',output_config:{effort:'low'},
  system:[{type:'text',text:system,cache_control:{type:'ephemeral'}}],messages});
 if(r.stop_reason==='refusal')return {refused:true};
 return {text:r.content.filter(b=>b.type==='text').map(b=>b.text).join('\n').trim()};
}
// Sign-up, client accounts and the Stripe subscription: api/_accounting_billing.js (STRIPE_SECRET_KEY and
// STRIPE_WEBHOOK_SECRET). The Stripe webhook keeps its address /api/accounting-stripe, rewritten in vercel.json to
// /api/accounting?stripe=webhook so it does not take a Vercel function of its own (12 at most).
const billing=require('./_accounting_billing');
const getStore=()=>createStore(require('./_db').sql());
const handler=createHandler({getSessionUser,getClientUser:billing.getClientUser,billing,getStore,ask});
// The signature of a Stripe event is computed on the exact bytes Stripe sent, so body parsing is off for the whole
// function and the JSON of every other request is read here.
async function readJson(req){
 const chunks=[];let n=0;for await(const c of req){n+=c.length;if(n>4000000){const e=new Error('Richiesta troppo grande.');e.status=413;throw e;}chunks.push(Buffer.from(c));}
 return chunks.length?Buffer.concat(chunks).toString('utf8'):undefined;
}
async function stripeWebhook(req,res){
 res.setHeader('Cache-Control','no-store');
 try{return res.status(200).json(await billing.webhook(getStore(),req,res));}
 catch(e){if(!e.status)console.error('accounting stripe webhook',e);res.status(e.status||500).json({error:e.status?e.message:'Errore interno.'});}
}
// Sales Orbis: the Stripe webhook of the CRM plans (api/_sales_billing.js) arrives at /api/sales-stripe, rewritten here
// (vercel.json) because this is the function that reads the raw body. It answers on the product too.
async function salesStripeWebhook(req,res){
 res.setHeader('Cache-Control','no-store');
 const sb=require('./_sales_billing');
 try{
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Metodo non consentito.'});}
  const chunks=[];let n=0;for await(const c of req){n+=c.length;if(n>1e6)return res.status(413).json({error:'Richiesta troppo grande.'});chunks.push(Buffer.from(c));}
  const raw=Buffer.isBuffer(req.rawBody)?req.rawBody:Buffer.concat(chunks),client=require('./_db').sql();
  return res.status(200).json(await sb.webhook({sql:(text,params)=>client(text,params),raw,signature:req.headers['stripe-signature']}));
 }catch(e){if(!e.status)console.error('sales stripe webhook',e&&e.code,e&&e.message);return res.status(e.status||500).json({error:e.status?e.message:'Errore interno.'});}
}
const radixHandler=require('./_product').radixOnly(async function(req,res){
 if(req.query&&req.query.stripe==='webhook')return stripeWebhook(req,res);
 if(req.method!=='GET'&&req.method!=='HEAD'&&req.body===undefined){
  try{req.body=await readJson(req);}catch(e){res.setHeader('Cache-Control','no-store');return res.status(e.status||400).json({error:e.status?e.message:'Richiesta non leggibile.'});}
 }
 return handler(req,res);
});
module.exports=function(req,res){return req.query&&req.query.stripe==='sales'?salesStripeWebhook(req,res):radixHandler(req,res)};
module.exports.config={api:{bodyParser:false}};
module.exports.salesStripeWebhook=salesStripeWebhook;
module.exports.stripeWebhook=stripeWebhook;
