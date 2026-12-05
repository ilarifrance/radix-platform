'use strict';
// «Sales Orbis»: the same CRM code served on its own host (CRM only, no Command Center).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const P=require('../sales/crm-product.js');
test('host rule: only CRM hosts are the product',()=>{
  assert.equal(P.isProduct('sales-orbis.example.com'),true);
  assert.equal(P.isProduct('crm.example.com'),true);
  assert.equal(P.isProduct('radix-platform.vercel.app'),false);
  assert.equal(P.isProduct(''),false);
  assert.equal(P.isProduct(undefined),false);
});
test('host rule: the product\'s own Vercel project counts too, look-alikes do not',()=>{
  assert.equal(P.isProduct('sales-orbis-git-main-x.vercel.app'),true);
  assert.equal(P.isProduct('crmx.example.com'),false);
  assert.equal(P.isProduct('radix-sales-orbis.vercel.app'),false);
  assert.equal(P.isProductEnv({RADIX_PRODUCT:'sales-orbis'}),true);
  assert.equal(P.isProductEnv({RADIX_PRODUCT:''}),false);
  assert.equal(P.isProductEnv(undefined),false);
});
// vercel.json's catch-all as a JS RegExp: path-to-regexp turns «/:path(X)» into ^/(X)$ (the lookahead runs as written).
const sourceRe=src=>{const m=/^\/:path\((.*)\)$/.exec(src);assert.ok(m,'source is /:path(<regex>)');return new RegExp('^/(?:'+m[1]+')$')};
test('vercel.json: on the product host / and every page outside the allow-list go to the CRM; RADIX hosts keep the Command Center',()=>{
  // Vercel serves an existing static file before rewrites, so on the product host these must be redirects.
  const v=JSON.parse(read('vercel.json')),prod=v.redirects.filter(r=>r.has),roots=v.redirects.filter(r=>r.source==='/');
  assert.equal(prod.length,2,'one root redirect + one catch-all');
  for(const r of prod){assert.deepEqual(r.has,[{type:'host',value:P.HOST_VALUE}]);assert.equal(r.destination,'/crm');assert.equal(r.permanent,false)}
  const rad=roots.find(r=>!r.has);
  assert.equal(rad.destination,'/control-center-v2.html');
  assert.deepEqual(rad.missing,[{type:'host',value:P.HOST_VALUE}],'the Command Center redirect must skip the product host');
  assert.ok(v.redirects.indexOf(prod[0])<v.redirects.indexOf(rad));
  const hostRe=new RegExp('^(?:'+P.HOST_VALUE+')$');
  for(const h of ['sales-orbis.example.com','crm.example.com','sales-orbis-abc.vercel.app'])assert.ok(hostRe.test(h),h);
  for(const h of ['radix-platform.vercel.app','crmx.example.com'])assert.ok(!hostRe.test(h),h);
  const all=prod.find(r=>r.source!=='/');assert.equal(all.source,P.redirectSource(),'built from sales/crm-product.js');
  const re=sourceRe(all.source);
  for(const p of ['/control-center-v2.html','/agents.html','/admin.html','/trading.html','/contabilita/','/contabilita/index.html','/sales-orbit.html','/radix-sales.html','/index.html','/tests/crm-product.test.js','/crmx','/docs/x.md'])assert.ok(re.test(p),'redirected: '+p);
  for(const p of ['/crm','/impostazioni.html','/lead-intelligence.html','/sales-posta.html','/sales/sales.js','/lib/radix-i18n.js','/shell/settings.js','/api/sales','/api/state','/.well-known/microsoft-identity-association.json'])assert.ok(!re.test(p),'served: '+p);
  // Every page the product serves exists, and the menu links of the product stay inside the allow-list.
  for(const p of P.PAGES.filter(p=>p.endsWith('.html')))assert.ok(fs.existsSync(path.join(__dirname,'..',p)),p);
  assert.ok(!v.rewrites.some(r=>r.has),'no host rewrite: it would lose to index.html');
});
test('page allow-list: pageAllowed agrees with the redirect',()=>{
  const re=sourceRe(P.redirectSource());
  for(const p of ['/','/crm','/sales/x.js','/control-center-v2.html','/sales-orbit.html','/impostazioni.html','/contabilita/'])
    assert.equal(P.pageAllowed(p),p==='/'||!re.test(p),p);
});
test('API allow-list and AI roles on the product',()=>{
  for(const n of ['sales','auth','chat','parse-file','ms-oauth','admin'])assert.equal(P.apiAllowed(n),true,n);
  for(const n of ['state','workspace','agency-memory','accounting','trading'])assert.equal(P.apiAllowed(n),false,n);
  assert.equal(P.apiAllowed('integrations','send-email'),true);
  assert.equal(P.apiAllowed('integrations','status'),true);
  for(const s of ['heygen','higgsfield','buffer','openai-image','trading','call','transcribe','site-publish','ped-stats',''])assert.equal(P.apiAllowed('integrations',s),false,s);
  for(const r of ['crm-copilot','comm-email-outreach','comm-crm-manager'])assert.equal(P.chatRoleAllowed(r),true,r);
  for(const r of ['strategist','radix-director','fact-checker','',undefined,'crm-',{}])assert.equal(P.chatRoleAllowed(r),false,String(r));
});
test('the CRM page loads the product module before the menu',()=>{
  const h=read('radix-sales.html');
  assert.ok(h.indexOf('sales/crm-product.js')>0&&h.indexOf('sales/crm-product.js')<h.indexOf('sales/sales-nav.js'));
});
test('menu and sign-in use the product brand and never link to the Command Center in product mode',()=>{
  const n=read('sales/sales-nav.js'),s=read('sales/crm-solo.js');
  assert.match(n,/product \? 'Sales <b>Orbis<\/b>/);
  assert.match(n,/var ROOT = product \? '\/' : '\/crm'/);
  assert.match(s,/location\.pathname!=='\/crm'&&!product/);
  assert.match(s,/Sales Orbis/);
});

test('every product page loads the product module before the menu, settings included',()=>{
  for(const p of P.PAGES.filter(p=>p.endsWith('.html'))){
    const h=read(p),i=h.indexOf('/sales/crm-product.js')>=0?h.indexOf('/sales/crm-product.js'):h.indexOf('sales/crm-product.js');
    assert.ok(i>0,p+' loads sales/crm-product.js');
    const nav=h.indexOf('sales/sales-nav.js'),area=h.indexOf('shell/settings-area.js');
    if(nav>0)assert.ok(i<nav,p+': before the menu');
    if(area>0)assert.ok(i<area,p+': before the settings area');
  }
});
test('settings on the product: CRM menu, no RADIX services or billing',()=>{
  const A=require('../shell/settings-area.js'),C=require('../shell/settings-core.js');
  assert.equal(A.areaOf({search:'?area=system',product:true}),'sales');
  assert.equal(A.areaOf({search:'?area=system'}),'system');
  assert.deepEqual(C.sectionsFor(true).map(s=>s.id),C.SECTIONS.map(s=>s.id).filter(id=>!['collegamenti','crediti'].includes(id)));
  assert.deepEqual(C.sectionsFor(false),C.SECTIONS.filter(s=>!s.product),'RADIX has no plans: no «Piano e pagamento»');assert.equal(C.sectionFromHash('#piano',false),'crm');assert.equal(C.sectionFromHash('#piano',true),'piano');
  assert.equal(C.sectionFromHash('#collegamenti',true),'profilo');
  assert.equal(C.sectionFromHash('#collegamenti',false),'collegamenti');
});

test('public pages of the product: about, privacy and terms are served and say how Google data is used',()=>{
  const v=JSON.parse(read('vercel.json')),re=sourceRe(P.redirectSource());
  for(const n of ['about','privacy','terms','dpa']){
    assert.ok(!re.test('/'+n),'served: /'+n);
    assert.ok(v.rewrites.some(r=>r.source==='/'+n&&r.destination==='/sales/legal/'+n+'.html'),n);
    const h=read('sales/legal/'+n+'.html');
    assert.match(h,/default-src 'none'/);assert.doesNotMatch(h,/<script/i);assert.doesNotMatch(h,/RADIX/);
    for(const l of ['/privacy','/terms'])assert.ok(h.includes('href="'+l+'"'),n+' links '+l);
  }
  // The Italian texts sit beside the English ones, say the same things and link each other.
  for(const n of ['privacy','terms','dpa']){
    const it=read('sales/legal/it/'+n+'.html'),en=read('sales/legal/'+n+'.html');
    assert.match(it,/<html lang="it">/);assert.doesNotMatch(it,/<script/i);assert.doesNotMatch(it,/RADIX/);
    assert.ok(en.includes('href="/sales/legal/it/'+n+'.html"')&&it.includes('href="/'+n+'"'),n+': each language links the other');
    assert.equal((it.match(/<h2/g)||[]).length,(en.match(/<h2/g)||[]).length,n+': same sections in both languages');
    assert.ok(!re.test('/sales/legal/it/'+n+'.html'),'served: italian '+n);
  }
  for(const f of ['sales/legal/terms.html','sales/legal/it/terms.html']){const t=read(f);assert.match(t,/1341/);assert.match(t,/1229/)}
  for(const f of ['sales/legal/dpa.html','sales/legal/it/dpa.html']){const t=read(f);for(const s of ['Vercel','Neon','Anthropic'])assert.ok(t.includes(s),f+' lists '+s)}
  const p=read('sales/legal/privacy.html');
  assert.match(p,/Google API Services User Data Policy/);assert.match(p,/Limited Use/);
  for(const s of ['gmail.send','calendar.events'])assert.ok(p.includes(s)&&read('api/_google_oauth.js').includes(s),s);
});
