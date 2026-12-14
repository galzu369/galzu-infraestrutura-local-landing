const test=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const Stripe=require('stripe');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {handle}=require('../server/studio/orders.cjs');
test('Studio sandbox: signed HTTP requests, isolated ledger and replay protection',async()=>{
 const db=new PGlite();
 try {
 await db.exec(readFileSync(path.join(__dirname,'../server/studio/schema.sql'),'utf8'));
 const sent=[];
 const env={STUDIO_MODE:'sandbox',STUDIO_WEBHOOK_SECRET:'whsec_local_fixture',VERCEL_ENV:'preview'};
 const data={object:'checkout.session',id:'cs_test_studio_start_fixture',mode:'payment',livemode:false,status:'complete',payment_status:'paid',currency:'eur',payment_link:'plink_1UmHxO2fERZEtVckbVWEmLTR',amount_total:6900};
 async function post(changes={},eventChanges={},bad=false,send=async o=>{sent.push(o);return 'fixture-'+o.pack}) {
  const body=JSON.stringify({id:'evt_fixture',type:'checkout.session.completed',livemode:false,data:{object:{...data,...changes}},...eventChanges});
  const sig=Stripe.webhooks.generateTestHeaderString({payload:body,secret:bad?'invalid':env.STUDIO_WEBHOOK_SECRET});
  const req=new Request('http://localhost/api/studio-orders',{method:'POST',headers:{'stripe-signature':sig},body});
  return (await handle(req,env,{db,send})).status;
 }
 assert.equal(await post({}, {}, true),400);
 for(const patch of [{payment_link:'plink_academy_fixture'},{payment_status:'unpaid'},{livemode:true},{amount_total:24900},{id:'cs_live_wrong'},{currency:'usd'}]) assert.equal(await post(patch),204);
 assert.equal(await post({}, {livemode:true}),204);
 assert.equal(await post({}, {type:'charge.succeeded'}),204);
 assert.equal(sent.length,0);
 await Promise.all([post(),post()]);
 assert.equal(await post({},{type:'checkout.session.async_payment_succeeded'}),204);
 assert.equal(await post({id:'cs_test_studio_premium_fixture',payment_link:'plink_1UmIWu2fERZEtVckiOFyULzQ',amount_total:24900}),204);
 assert.deepEqual(sent.map(x=>x.pack),['Start','Premium']);
 let attempts=0;
 const ambiguous=async()=>{attempts++;throw Error('unknown');};
 for(let n=0;n<2;n++) assert.equal(await post({id:'cs_test_ambiguous'},{},false,ambiguous),503);
 assert.equal(attempts,1);
 assert.equal((await db.query("SELECT count(*) AS n FROM studio_orders.notice WHERE state='accepted'")).rows[0].n,2);
 } finally {await db.close();}
});