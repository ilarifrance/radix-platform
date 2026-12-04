'use strict';
/* Mailboxes connected with one click: which module speaks to the provider of a mailbox (sales_mailboxes.provider).
   Both modules have the same shape: configured, redirectOf, signState, verifyState, authorizeUrl, exchangeCode, refresh,
   refreshCal, listEvents, putEvent, deleteEvent, me, sendMail, sealToken, openToken. */
const microsoft=require('./_ms_oauth'),google=require('./_google_oauth');
const ALL=Object.freeze({microsoft,google});
const LABEL=Object.freeze({microsoft:'Microsoft',google:'Google'});
const HOST=Object.freeze({microsoft:'graph.microsoft.com',google:'gmail.googleapis.com'});
const ENV=Object.freeze({microsoft:'MS_CLIENT_ID e MS_CLIENT_SECRET',google:'GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET'});
const is=p=>Object.hasOwn(ALL,String(p));
const of=p=>is(p)?ALL[p]:null;
const isError=e=>e instanceof microsoft.MsError||e instanceof google.GoogleError;
module.exports={ALL,LABEL,HOST,ENV,NAMES:Object.freeze(Object.keys(ALL)),is,of,isError};
