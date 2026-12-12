'use strict';
/* Google mailboxes with one click (migration sales 026): sign-in with OAuth 2.0 (authorization code), email sent through the
   Gmail API (gmail.send) and the person's Google Calendar read and written (calendar.events). Same shape as api/_ms_oauth.js,
   so the callers pick the module by the provider of the mailbox (api/_oauth_providers.js).
   Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI (optional, default <site>/api/google-oauth).
   Reading Gmail is not asked: it is a «restricted» scope that needs a yearly paid security assessment.
   The refresh token is encrypted before it reaches the database and, like the client secret, never logged or returned. */
const ms=require('./_ms_oauth');
const SCOPE='openid email profile https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events';
const SEND='https://www.googleapis.com/auth/gmail.send',CAL='https://www.googleapis.com/auth/calendar.events';
const NAME='Google';
const configured=env=>!!(env&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET);
const redirectOf=(env,origin)=>String(env.GOOGLE_REDIRECT_URI||'')||String(origin||'').replace(/\/$/,'')+'/api/google-oauth';
class GoogleError extends Error{constructor(message,code,status){super(message);this.code=code;if(status&&status<500)this.responseCode=status}}
const clean=(s,env)=>{let m=String(s||'').replace(/\s+/g,' ').trim();for(const v of [env&&env.GOOGLE_CLIENT_SECRET])if(v)m=m.split(v).join('•••');return m.slice(0,300)};
const NET=()=>new GoogleError('Google non raggiungibile in questo momento.','EGNET');
function authorizeUrl(env,{redirectUri,state,loginHint}){
 // prompt=consent: Google gives a refresh token only when the person sees the consent screen.
 const q=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,response_type:'code',redirect_uri:redirectUri,scope:SCOPE,state,access_type:'offline',prompt:'consent select_account',include_granted_scopes:'false'});
 if(loginHint)q.set('login_hint',loginHint);
 return 'https://accounts.google.com/o/oauth2/v2/auth?'+q.toString();
}
async function token(env,params,fetchImpl=fetch){
 const body=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,...params});
 let r;try{r=await fetchImpl('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body})}catch{throw NET()}
 const j=await r.json().catch(()=>({}));
 if(!r.ok||!j.access_token){
  const auth=['invalid_grant','invalid_client','unauthorized_client','access_denied'].includes(j.error);
  throw new GoogleError('Accesso Google rifiutato: '+clean(j.error_description||j.error||('HTTP '+r.status),env),auth?'EAUTH':'EGOOGLE',r.status);
 }
 return {access_token:j.access_token,refresh_token:j.refresh_token||null,expires_in:Number(j.expires_in)||3600,scope:String(j.scope||'')};
}
// Google lets the person untick single permissions: without «send» the mailbox is useless, so the sign-in is refused.
async function exchangeCode(env,{code,redirectUri},f){
 const t=await token(env,{grant_type:'authorization_code',code,redirect_uri:redirectUri},f);
 if(t.scope&&!t.scope.split(/\s+/).includes(SEND))throw new GoogleError('Per collegare la casella serve il permesso di inviare email: riprova e lascia spuntate le caselle che Google propone.','ESCOPE');
 return t;
}
const refresh=(env,refreshToken,f)=>token(env,{grant_type:'refresh_token',refresh_token:refreshToken},f);
const refreshCal=refresh;
async function api(accessToken,method,url,body,fetchImpl,what){
 let r;try{r=await fetchImpl(url,{method,headers:{Authorization:'Bearer '+accessToken,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})}catch{throw NET()}
 if(r.status===204)return {};
 const j=await r.json().catch(()=>({}));
 if(!r.ok){
  const msg=clean((j.error&&(j.error.message||j.error.status))||('HTTP '+r.status)),denied=r.status===401||r.status===403;
  if(what==='calendar')throw new GoogleError(denied?'Google non permette di usare il calendario: ricollega la casella e accetta l’accesso al calendario.':'Google ha rifiutato il calendario: '+msg,denied?'EREAD':'EGOOGLE',r.status);
  throw new GoogleError('Google ha rifiutato l’invio: '+msg,denied?'EAUTH':'EGOOGLE',r.status);
 }
 return j}
const EVENTS='https://www.googleapis.com/calendar/v3/calendars/primary/events';
const KEY='salesRecord';
const when=x=>{if(x&&x.dateTime){const t=Date.parse(x.dateTime);return Number.isFinite(t)?t:null}if(x&&/^\d{4}-\d\d-\d\d$/.test(String(x.date||''))){return Date.parse(x.date+'T00:00:00Z')}return null};
// Events between from and to (ms), as busy intervals: {start,end,allDay,summary}. Cancelled and «free» ones are left out.
async function listEvents(accessToken,{from,to},fetchImpl=fetch){
 const q=new URLSearchParams({timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),singleEvents:'true',orderBy:'startTime',maxResults:'500',fields:'items(status,transparency,summary,start,end,extendedProperties/private)'});
 const j=await api(accessToken,'GET',EVENTS+'?'+q.toString(),null,fetchImpl,'calendar');
 const out=[];for(const e of Array.isArray(j.items)?j.items:[]){if(e.status==='cancelled'||e.transparency==='transparent')continue;const start=when(e.start),end=when(e.end);if(start==null||end==null||!(end>start))continue;out.push({start,end,allDay:!!(e.start&&e.start.date),summary:String(e.summary||'').slice(0,200),own:!!(e.extendedProperties&&e.extendedProperties.private&&e.extendedProperties.private[KEY])})}
 return out}
// The event written for a CRM record carries «tasks:<id>» / «interactions:<id>» in a private property: no column needed.
async function findEvent(accessToken,key,fetchImpl=fetch){
 const q=new URLSearchParams({privateExtendedProperty:KEY+'='+String(key),maxResults:'1',fields:'items(id)',showDeleted:'false'});
 const j=await api(accessToken,'GET',EVENTS+'?'+q.toString(),null,fetchImpl,'calendar');
 const id=j.items&&j.items[0]&&j.items[0].id;return typeof id==='string'&&id?id:null}
async function putEvent(accessToken,{key,title,start,minutes,note},fetchImpl=fetch){
 const body={summary:String(title||'').slice(0,250),description:String(note||'').slice(0,4000),start:{dateTime:new Date(start).toISOString()},end:{dateTime:new Date(start+minutes*60e3).toISOString()}};
 const id=await findEvent(accessToken,key,fetchImpl);
 if(id){await api(accessToken,'PATCH',EVENTS+'/'+encodeURIComponent(id),body,fetchImpl,'calendar');return 'updated'}
 await api(accessToken,'POST',EVENTS,{...body,extendedProperties:{private:{[KEY]:String(key)}}},fetchImpl,'calendar');return 'created'}
async function deleteEvent(accessToken,key,fetchImpl=fetch){
 const id=await findEvent(accessToken,key,fetchImpl);if(!id)return 'none';
 await api(accessToken,'DELETE',EVENTS+'/'+encodeURIComponent(id),null,fetchImpl,'calendar');return 'removed'}
// The signed-in account: its address is the sender of every email.
async function me(accessToken,fetchImpl=fetch){
 const r=await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+accessToken}}).catch(()=>null);
 if(!r||!r.ok)throw new GoogleError('Non riesco a leggere l’account Google collegato.','EGOOGLE',r&&r.status);
 const j=await r.json().catch(()=>({})),address=String(j.email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))throw new GoogleError('L’account Google non ha un indirizzo email utilizzabile.','EGOOGLE');
 return {address,name:String(j.name||'').slice(0,80)};
}
// One plain-text email as RFC 5322, for the Gmail API. Header values lose line breaks; non-ASCII ones go as encoded words.
const line=s=>String(s==null?'':s).replace(/[\r\n]+/g,' ').trim();
const word=s=>{const t=line(s);return /^[\x20-\x7e]*$/.test(t)?t:(t.match(/[\s\S]{1,40}/gu)||[]).map(p=>'=?UTF-8?B?'+Buffer.from(p,'utf8').toString('base64')+'?=').join('\r\n ')};
function mime({to,subject,text,unsubscribe,fromName,fromEmail}){
 const h=[];
 if(fromEmail)h.push('From: '+(fromName?'"'+word(String(fromName).replace(/["\\]/g,''))+'" ':'')+'<'+line(fromEmail)+'>');
 h.push('To: '+line(to),'Subject: '+word(subject),'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64');
 if(unsubscribe)h.push('List-Unsubscribe: <'+line(unsubscribe)+'>','List-Unsubscribe-Post: List-Unsubscribe=One-Click');
 const body=(Buffer.from(String(text||''),'utf8').toString('base64').match(/.{1,76}/g)||[]).join('\r\n');
 return h.join('\r\n')+'\r\n\r\n'+body+'\r\n';
}
async function sendMail(accessToken,msg,fetchImpl=fetch){
 await api(accessToken,'POST','https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{raw:Buffer.from(mime(msg),'utf8').toString('base64url')},fetchImpl,'send');
 return {ok:true};
}
module.exports={NAME,SCOPE,configured,redirectOf,signState:ms.signState,verifyState:ms.verifyState,authorizeUrl,exchangeCode,refresh,refreshCal,listEvents,findEvent,putEvent,deleteEvent,me,sendMail,mime,sealToken:ms.sealToken,openToken:ms.openToken,GoogleError};
