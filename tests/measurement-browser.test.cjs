'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {CONSENT_VERSION}=require('../server/conversions/config.cjs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../academy-measurement.js'),'utf8');
const old='https://buy.stripe.com/original';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function page({enabled=true,checked=false,fail=false,malicious=false,mode='live',event={}}={}){
  const consent={checked},panel={hidden:true,querySelector:()=>consent};
  let click,assigned;const requests=[];
  const base=mode==='test'?'https://buy.stripe.com/test_fixture':old;
  const link={href:old,dataset:{checkout:'pt'},addEventListener:(_,fn)=>click=fn};
  const ctx={document:{querySelector:s=>s.includes('consent')?panel:link,cookie:''},
    location:{search:'?utm_source=meta&utm_campaign=academy_pt_20270102_builder_v8&fbclid=test_click',assign:url=>assigned=url},
    sessionStorage:{getItem:()=>null},URL,URLSearchParams,AbortSignal,Date,
    fetch:async(url,options)=>{
      requests.push({url,options});
      if(url.endsWith('config'))return{ok:true,json:async()=>({enabled,mode,consent_version:CONSENT_VERSION,payment_links:{pt:base}})};
      if(fail)throw Error('offline');
      return{ok:true,json:async()=>({url:(malicious?'https://evil.invalid/':base)+'?client_reference_id='+'a'.repeat(64)})};
    }};
  vm.runInNewContext(source,ctx);await flush();
  let prevented=false;
  return{panel,link,requests,consent,async click(){await click({button:0,preventDefault(){prevented=true},...event});return{prevented,assigned}}};
}
test('disabled configuration hides opt-in and keeps the original checkout',async()=>{
  const p=await page({enabled:false,checked:true});assert.equal(p.panel.hidden,true);assert.equal(p.link.href,old);assert.equal((await p.click()).prevented,false);assert.equal(p.requests.length,1);
});
test('declining consent never posts context or prevents normal checkout',async()=>{
  const p=await page();assert.equal(p.panel.hidden,false);assert.deepEqual(await p.click(),{prevented:false,assigned:undefined});assert.equal(p.requests.length,1);
});
test('opt-in preserves campaign and passes opaque reference to the same payment link',async()=>{
  const p=await page({checked:true});const result=await p.click();assert.equal(result.prevented,true);assert.equal(new URL(result.assigned).origin,'https://buy.stripe.com');
  const body=JSON.parse(p.requests[1].options.body);assert.equal(body.utm_source,'meta');assert.equal(body.consent,true);assert.match(body.fbc,/^fb\.1\.\d{13}\.test_click$/);assert.equal(body.email,undefined);
});
test('network failure or invalid redirect falls back to original link without blocking enrolment',async()=>{
  for(const options of [{fail:true},{malicious:true}]){const p=await page({checked:true,...options});assert.equal((await p.click()).assigned,old);}
});
test('sandbox configuration replaces link with a sandbox-only payment URL',async()=>{
  const p=await page({checked:true,mode:'test'});assert.equal(p.link.href,'https://buy.stripe.com/test_fixture');assert.equal(new URL((await p.click()).assigned).pathname,'/test_fixture');
});
test('modified clicks retain normal browser behaviour without creating extra contexts',async()=>{
  const p=await page({checked:true,event:{ctrlKey:true}});assert.equal((await p.click()).prevented,false);assert.equal(p.requests.length,1);
});
test('built site contains neither backend code nor environment files',()=>{
  const root=require('node:path').join(__dirname,'../public');
  for(const name of ['server','api','docs','node_modules','.env','.env.example','package.json'])assert.equal(fs.existsSync(require('node:path').join(root,name)),false,name);
  assert.equal(fs.existsSync(require('node:path').join(root,'academy-measurement.js')),true);
});
test('API defaults disabled, requires POST and refuses worker calls without authentication',async()=>{
  const api=(await import('../api/index.mjs')).default;
  const base='https://example.invalid';
  assert.equal((await api.fetch(new Request(base+'/api/academy-config'))).status,200);
  const cfg=await(await api.fetch(new Request(base+'/api/academy-config'))).json();assert.equal(cfg.enabled,false);
  assert.equal((await api.fetch(new Request(base+'/api/stripe-webhook'))).status,405);
  assert.equal((await api.fetch(new Request(base+'/api/stripe-webhook',{method:'POST',body:'{}'}))).status,503);
  assert.equal((await api.fetch(new Request(base+'/api/academy-deliver',{method:'POST'}))).status,401);
  assert.equal((await api.fetch(new Request(base+'/api/anything'))).status,404);
});
