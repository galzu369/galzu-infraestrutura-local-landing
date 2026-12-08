'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {Readable}=require('node:stream');
const Stripe=require('stripe');
const {PGlite}=require('@electric-sql/pglite');
const {config,CONSENT_VERSION}=require('../server/conversions/config.cjs');
const {hash,createContext,recordPurchase,recordRefund,deliver}=require('../server/conversions/service.cjs');
const {processEvent}=require('../server/conversions/webhook.cjs');
const {rawBody}=require('../server/conversions/runtime.cjs');
const cfg={enabled:true,metaEnabled:true,mode:'test',livemode:false,account:'acct_fixture',origin:'https://example.invalid',consentVersion:CONSENT_VERSION,
  start:Math.floor(Date.now()/1000)-60,cohorts:{pt:{linkId:'plink_fixture',priceId:'price_fixture',url:'https://buy.stripe.com/test_fixture',cohort:'pt_20270102',language:'pt',scheduleKey:'schedule'}},
  apiVersion:'v27.0',dataset:'123',token:'fixture',testCode:'TEST_FIXTURE'};
const now=()=>Math.floor(Date.now()/1000);
let pg, db;
test.before(async()=>{
  pg=new PGlite();
  await pg.exec(fs.readFileSync(path.join(__dirname,'../server/conversions/schema.sql'),'utf8'));
  // Serialize transactions on one PGlite connection; production uses pg.Pool.
  let tail=Promise.resolve();
  db={query:(...args)=>pg.query(...args),connect:async()=>{
    const previous=tail;let unlock;tail=new Promise(resolve=>unlock=resolve);await previous;
    return {query:(...args)=>pg.query(...args),release:()=>unlock()};
  }};
});
test.after(async()=>pg.close());
test.beforeEach(async()=>pg.exec('TRUNCATE academy_measurement.outbox,academy_measurement.purchases,academy_measurement.contexts,academy_measurement.events,academy_measurement.refunds CASCADE'));
function fixture(id='1'){
  const session={id:'cs_'+id,payment_intent:'pi_'+id,payment_link:'plink_fixture',livemode:false,status:'complete',payment_status:'paid',mode:'payment',amount_total:18000,currency:'eur',created:now(),customer_details:{email:' Test@Example.Invalid '},custom_fields:[{key:'schedule',dropdown:{value:'10h12h'}}]};
  const event={id:'evt_'+id,type:'checkout.session.completed',created:now(),livemode:false,data:{object:{id:session.id,payment_status:'paid'}}};
  const items={data:[{quantity:1,price:{id:'price_fixture',unit_amount:18000,currency:'eur'}}],has_more:false};
  const charge={payment_intent:session.payment_intent,paid:true,status:'succeeded',amount_refunded:0,currency:'eur',livemode:false};
  return {session,event,items,charge};
}
async function attach(f,body={}){
  const response=await createContext(db,cfg,{language:'pt',consent:true,consent_version:CONSENT_VERSION,utm_source:'meta',utm_campaign:'academy_pt_20270102_builder_v8',...body},'Fixture browser');
  f.session.client_reference_id=new URL(response.url).searchParams.get('client_reference_id');return f;
}
const record=f=>recordPurchase(db,cfg,f.event,f.session,f.items,f.charge);
async function rows(table){return (await db.query('SELECT * FROM academy_measurement.'+table)).rows;}
const success=async()=>({ok:true,status:200,json:async()=>({events_received:1,fbtrace_id:'fixture'})});

test('confirmed payment preserves source and sends one Purchase using actual amount',async()=>{
  const f=await attach(fixture());assert.deepEqual(await record(f),{recorded:true});
  const purchases=await rows('purchases');assert.equal(purchases.length,1);assert.equal(purchases[0].source.utm_source,'meta');assert.equal(purchases[0].source_status,'observed_source');assert.equal(purchases[0].schedule,'10h12h');
  const out=await rows('outbox');assert.equal(out.length,1);assert.equal(out[0].payload.custom_data.value,180);assert.equal(out[0].payload.custom_data.currency,'EUR');assert.deepEqual(out[0].payload.user_data.em,[hash('test@example.invalid')]);
  assert.equal(JSON.stringify(out).includes('Test@Example'),false);
  let sent;
  await deliver(db,cfg,async(url,options)=>{sent={url,options,body:JSON.parse(options.body)};return success();});
  assert.equal(sent.body.data.length,1);assert.equal(sent.body.test_event_code,'TEST_FIXTURE');assert.equal(sent.body.data[0].event_name,'Purchase');assert.equal((await rows('outbox'))[0].state,'sent');
});
test('duplicate and concurrently repeated events insert and send only once',async()=>{
  const f=await attach(fixture());
  const results=await Promise.all([record(f),record({...f,event:{...f.event,id:'evt_again'}}),record(f)]);
  assert.equal(results.filter(r=>r.recorded).length,1);assert.equal((await rows('purchases')).length,1);
  let sends=0;await Promise.all([deliver(db,cfg,async()=>{sends++;return success();}),deliver(db,cfg,async()=>{sends++;return success();})]);
  assert.equal(sends,1);await record(f);await deliver(db,cfg,async()=>{sends++;return success();});assert.equal(sends,1);
});
test('unique payment intent also blocks a second session for the same payment',async()=>{
  const f=await attach(fixture());await record(f);f.session.id='cs_duplicate';f.event.id='evt_second';assert.deepEqual(await record(f),{duplicate:true});assert.equal((await rows('purchases')).length,1);
});
test('pending, failed and free sessions never create a purchase',async()=>{
  for(const status of ['unpaid','no_payment_required']){const f=fixture(status);f.session.payment_status=status;await record(f);}
  assert.equal((await rows('purchases')).length,0);
  const f=fixture();const stripe={checkout:{sessions:{retrieve:async()=>({...f.session,payment_status:'unpaid'})}}};
  assert.deepEqual(await processEvent(db,stripe,cfg,f.event),{ignored:'not_paid'});
  f.event.type='checkout.session.async_payment_failed';assert.deepEqual(await processEvent(db,{},cfg,f.event),{ignored:'event_type'});
});
test('async success after an unpaid completion records one purchase',async()=>{
  const f=await attach(fixture());f.session.payment_status='unpaid';await record(f);f.session.payment_status='paid';f.event.type='checkout.session.async_payment_succeeded';await record(f);assert.equal((await rows('purchases')).length,1);
});
test('legacy link payments remain valid registry entries without invented attribution or consent',async()=>{
  await record(fixture());const p=(await rows('purchases'))[0];assert.equal(p.source_status,'unknown');assert.deepEqual(p.source,{});assert.equal((await rows('outbox')).length,0);
});
test('historical payment is never backfilled into Meta',async()=>{
  const f=await attach(fixture());f.session.created=cfg.start-100;await record(f);assert.equal((await rows('purchases')).length,1);assert.equal((await rows('outbox')).length,0);
});
test('context cannot be reused for a second payment',async()=>{
  const a=await attach(fixture('1')),b=fixture('2');b.session.client_reference_id=a.session.client_reference_id;
  await record(a);await record(b);assert.equal((await rows('purchases')).length,2);assert.equal((await rows('outbox')).length,1);assert.equal((await rows('purchases'))[1].source_status,'unknown');
});
test('expired or wrong-cohort context does not attribute or send',async()=>{
  for(const mode of ['expired','wrong_cohort']){
    const f=await attach(fixture(mode));
    await db.query(mode==='expired'?"UPDATE academy_measurement.contexts SET expires_at=now()-interval '1 second'":"UPDATE academy_measurement.contexts SET cohort='other'");
    await record(f);
  }
  assert.equal((await rows('outbox')).length,0);
});
test('wrong product, live mode, amount or charge fails closed',async()=>{
  for(const change of [f=>f.session.livemode=true,f=>f.items.data[0].price.id='price_other',f=>f.items.data[0].quantity=2,f=>f.charge.paid=false,f=>f.session.amount_total=0]){
    const f=fixture();change(f);await assert.rejects(record(f));
  }
  assert.equal((await rows('purchases')).length,0);
});
test('unrelated Payment Link is ignored',async()=>{
  const f=fixture();f.session.payment_link='plink_other';assert.deepEqual(await record(f),{ignored:'unrelated_link'});
});
test('refund received before purchase blocks conversion and preserves refund',async()=>{
  const f=await attach(fixture());await recordRefund(db,{...f.charge,amount_refunded:18000});await record(f);
  assert.equal(Number((await rows('purchases'))[0].refund_amount),18000);assert.equal((await rows('outbox')).length,0);
});
test('refund cancels pending delivery and reordered refund events cannot reduce refunded amount',async()=>{
  const f=await attach(fixture());await record(f);await recordRefund(db,{...f.charge,amount_refunded:18000});await recordRefund(db,{...f.charge,amount_refunded:9000});
  assert.equal(Number((await rows('purchases'))[0].refund_amount),18000);assert.equal((await rows('outbox'))[0].state,'cancelled');
  assert.deepEqual(await deliver(db,cfg,()=>{throw new Error('must not send')}),{idle:true});
});
test('refund after successful delivery is tracked locally without another Purchase',async()=>{
  const f=await attach(fixture());await record(f);await deliver(db,cfg,success);await recordRefund(db,{...f.charge,amount_refunded:9000});
  assert.equal((await rows('outbox'))[0].state,'sent');assert.equal(Number((await rows('purchases'))[0].refund_amount),9000);
});
test('database error rolls back purchase and consent consumption together',async()=>{
  const f=await attach(fixture());
  const failing={...db,connect:async()=>{const c=await db.connect();return{...c,query:(sql,args)=>sql.includes('INSERT INTO academy_measurement.outbox')?Promise.reject(new Error('db failure')):c.query(sql,args)}}};
  await assert.rejects(recordPurchase(failing,cfg,f.event,f.session,f.items,f.charge));
  assert.equal((await rows('purchases')).length,0);assert.equal((await rows('contexts'))[0].consumed_session,null);
  await record(f);assert.equal((await rows('outbox')).length,1);
});
test('ambiguous timeout or server error is quarantined, never automatically resent',async()=>{
  const f=await attach(fixture());await record(f);let sends=0;
  await deliver(db,cfg,async()=>{sends++;throw new Error('timeout after remote acceptance')});
  assert.equal((await rows('outbox'))[0].state,'uncertain');await deliver(db,cfg,async()=>{sends++;return success()});assert.equal(sends,1);
});
test('explicit Meta rejection does not count as sent',async()=>{
  await record(await attach(fixture()));await deliver(db,cfg,async()=>({ok:false,status:400,json:async()=>({error:{code:100,message:'omit sensitive details'}})}));
  const out=(await rows('outbox'))[0];assert.equal(out.state,'rejected');assert.deepEqual(out.receipt,{status:400,code:100});
});
test('crashed sender is quarantined and stale purchases expire without falsifying timestamps',async()=>{
  await record(await attach(fixture('a')));await db.query("UPDATE academy_measurement.outbox SET state='sending',updated_at=now()-interval '10 minutes'");
  await deliver(db,cfg,success);assert.equal((await rows('outbox'))[0].state,'uncertain');
  const f=await attach(fixture('b'));await record(f);await deliver(db,cfg,success,now()+7*86400);assert.equal((await rows('outbox')).find(o=>o.session_id==='cs_b').state,'expired');
});
test('delivery flag prevents all Meta requests',async()=>{
  await record(await attach(fixture()));assert.deepEqual(await deliver(db,{...cfg,metaEnabled:false},()=>{throw Error('must not send')}),{disabled:true});assert.equal((await rows('outbox'))[0].state,'pending');
});
test('consent is explicit and invalid/source PII values are discarded',async()=>{
  await assert.rejects(createContext(db,cfg,{language:'pt',consent:false},'ua'));
  const f=await attach(fixture(),{utm_source:'person@example.com',fbc:'bad',fbp:'bad'});await record(f);
  const p=(await rows('purchases'))[0];assert.equal(p.source.utm_source,undefined);const out=(await rows('outbox'))[0];assert.equal(out.payload.user_data.fbc,undefined);
});
test('test/live environment safeguards',()=>{
  assert.equal(config({}).enabled,false);
  const env={ACADEMY_MEASUREMENT_ENABLED:'true',DATABASE_URL:'fixture',STRIPE_API_KEY:'rk_test_fixture',STRIPE_WEBHOOK_SECRET:'fixture',STRIPE_ACCOUNT_ID:'acct_fixture',APP_ORIGIN:'https://example.invalid',ACADEMY_MEASUREMENT_START_AT:new Date().toISOString(),ACADEMY_PAYMENT_LINKS_JSON:JSON.stringify(cfg.cohorts)};
  assert.equal(config(env).livemode,false);
  assert.throws(()=>config({...env,STRIPE_MODE:'live'}),/key_mode_mismatch/);
  assert.throws(()=>config({...env,STRIPE_MODE:'live',STRIPE_API_KEY:'rk_live_fixture',VERCEL_ENV:'preview'}),/live_key_in_preview/);
  assert.throws(()=>config({...env,META_DELIVERY_ENABLED:'true',META_DATASET_ID:'123',META_ACCESS_TOKEN:'fixture',META_API_VERSION:'v27.0'}),/test_code_required/);
});
test('Stripe raw body signature detects tampering and stale deliveries',async()=>{
  const stripe=new Stripe('rk_test_fixture');const payload=JSON.stringify(fixture().event);const secret='whsec_fixture';
  const signature=stripe.webhooks.generateTestHeaderString({payload,secret});
  const raw=await rawBody(Readable.from([Buffer.from(payload)]));assert.equal(stripe.webhooks.constructEvent(raw,signature,secret).id,'evt_1');
  assert.throws(()=>stripe.webhooks.constructEvent(raw+' ',signature,secret));
  const old=stripe.webhooks.generateTestHeaderString({payload,secret,timestamp:now()-1000});assert.throws(()=>stripe.webhooks.constructEvent(raw,old,secret));
  await assert.rejects(rawBody(Readable.from([Buffer.alloc(5000)]),4096));
});
test('private schema has RLS enabled and no anonymous policy',async()=>{
  const r=await db.query("SELECT relname,relrowsecurity FROM pg_class WHERE relnamespace='academy_measurement'::regnamespace AND relkind='r'");assert.equal(r.rows.length,5);assert.ok(r.rows.every(x=>x.relrowsecurity));
  assert.equal((await db.query("SELECT * FROM pg_policies WHERE schemaname='academy_measurement'")).rows.length,0);
});
