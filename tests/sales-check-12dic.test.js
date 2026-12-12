'use strict';
// Francesco's check of 12/12: import window that pairs the columns, messages in sight, Copilot with totals and formatting.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const CSV=require('../sales/crm-csv-core.js');
const HEAD=['ID contatto','ID azienda','Azienda','Settore','Città','Regione','Paese','Dipendenti','Fatturato annuo EUR','Sito web','Nome','Cognome','Ruolo','Email','Telefono','Fonte lead','Stato lead','Priorità','Responsabile','Data acquisizione','Ultimo contatto','Prossima attività','Scadenza attività','Valore opportunità EUR','Note'];

test('import: old .xls files can be picked (and get the message), columns are paired from the headers',()=>{
 assert.match(CSV.ACCEPT,/\.xls(,|$)/);assert.match(CSV.ACCEPT,/application\/vnd\.ms-excel/);
 const c=CSV.autoColumns('contacts',HEAD);
 assert.equal(c.first_name,'Nome');assert.equal(c.last_name,'Cognome');assert.equal(c.email,'Email');assert.equal(c.company,'Azienda');assert.equal(c.lead_source,'Fonte lead');
 const rest=HEAD.filter(h=>!Object.values(c).includes(h)),k=CSV.autoColumns('companies',rest);
 assert.equal(k.industry,'Settore');assert.equal(k.annual_revenue_cents,'Fatturato annuo EUR');assert.equal(k.employees,'Dipendenti');
 assert.ok(CSV.fieldsFor('contacts').length>5);
});
test('import: chosen columns replace the header reading, Excel day numbers in date columns become dates',()=>{
 assert.equal(CSV.serialDate('46203'),'30/06/2026');assert.equal(CSV.serialDate('Padova'),'Padova');
 const parsed=CSV.fromRows([['Persona','Posta','Ditta'],['Ada Rossi','ada@example.com','Demo Srl']]);
 const m=CSV.mapRows('contacts',parsed,{extended:true,columns:{name:'Persona',email:'Posta',company:'Ditta'}});
 assert.equal(m.rows.length,1);assert.equal(m.rows[0].name,'Ada Rossi');assert.equal(m.rows[0].email,'ada@example.com');assert.equal(m.rows[0].company,'Demo Srl');
});
test('import: the window is wired, asks before importing in its own dialog and shows the progress',()=>{
 const html=read('radix-sales.html'),tools=read('sales/crm-tools.js'),map=read('sales/crm-import-map.js');
 assert.ok(html.indexOf('sales/crm-import-map.js')<html.indexOf('sales/crm-tools.js')&&html.includes('sales/crm-import-map.css'));
 assert.match(tools,/M\.ask\(kind,parsed,file\.name\)/);assert.match(tools,/M\.confirm\(title,lines,'Importa'\)/);assert.match(tools,/M\.progress\('Importazione in corso'\)/);
 assert.match(map,/C\(\)\.create\(k, h\)/);assert.doesNotMatch(map,/innerHTML|localStorage/);
 require('../lib/radix-i18n-en.js');const I=require('../lib/radix-i18n.js'),T=I.compile(globalThis.RadixI18nEn,I.HAND);
 for(const it of ['Abbina le colonne del file','Crea un campo per ognuna','Da abbinare','Non importare','Tutte le colonne sono abbinate.','11 colonne non sono abbinate: scegli un campo, creane uno o lasciale fuori.'])assert.notEqual(T.t(it),it,it);
});
test('messages in sight: progress stays, a result closes by itself, an error stays; product only',()=>{
 const T=require('../sales/crm-toast.js');
 assert.equal(T.kindOf('Importazione in corso…',false),'busy');assert.equal(T.kindOf('Importati 50 di 50.',false),'done');assert.equal(T.kindOf('Record non trovato.',true),'error');
 assert.equal(T.kindOf('Importati 50 di 50. Da sapere: '+'x'.repeat(120)+' …',false),'done','a long result is never a spinner');
 assert.ok(T.QUIET.has('Dati aggiornati dal server.'));assert.ok(T.stayMs('x')>=7000&&T.stayMs('x'.repeat(900))<=12000);
 const src=read('sales/crm-toast.js');assert.match(src,/hasAttribute\('data-product'\)/);assert.doesNotMatch(src,/innerHTML|fetch\(|localStorage/);
 assert.match(read('radix-sales.html'),/sales\/crm-toast\.js" defer><\/script><link rel="stylesheet" href="sales\/crm-toast\.css">/);
});
test('Copilot: true totals and pipelines in the snapshot, product wording, formatted answers',async()=>{
 const {snapshot}=require('../api/_crm-context');
 const W='5b1d2c3e-4f50-4a61-8b72-9c83d4e5f601';
 const sql=async q=>/sales_workspaces w/.test(q)?[{role:'owner',name:'Demo',own_only:false}]:/AS contacts/.test(q)?[{contacts:50,companies:35}]:/FROM sales_processes p/.test(q)?[{title:'Vendita',stages:'Primo contatto › Firma'}]:[];
 const text=await snapshot(sql,1,W);
 assert.match(text,/Totali nel CRM: 50 contatti, 35 aziende/);assert.match(text,/Pipeline di vendita: Vendita \(Primo contatto › Firma\)/);
 assert.match(await snapshot(async q=>/sales_workspaces w/.test(q)?[{role:'owner',name:'Demo',own_only:false}]:[],1,W),/Pipeline di vendita: nessuna ancora creata\./);
 const chat=read('api/chat.js');assert.match(chat,/onProduct && agentKey === "crm-copilot"/);assert.match(chat,/Copilota commerciale di Sales Orbis/);assert.match(chat,/«Crea la pipeline»/);
 const ui=read('sales/crm-copilot.js');assert.match(ui,/function rich\(/);assert.doesNotMatch(ui,/innerHTML/);assert.match(read('sales/crm-copilot.css'),/cc-started \.cc-chips\{display:none\}/);
});
