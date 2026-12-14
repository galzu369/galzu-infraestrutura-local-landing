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

 // Simulate acceptance by the transport followed by a failed ledger write.
 const originalQuery=db.query.bind(db);
 let failUpdate=true;
 db.query=async(sql,params)=>{
   if(failUpdate && sql.startsWith('UPDATE studio_orders.notice')){
     failUpdate=false;
     throw Error('simulated database outage');
   }
   return originalQuery(sql,params);
 };
 const ref='cs_test_local_1412_Start';
 const mailbox=new Map();
 let sendCount=0;
 const accept=async o=>{
   sendCount++;
   mailbox.set(o.session,{id:'fixture-message-id',sent:true,inbox:true});
   return 'fixture-message-id';
 };
 assert.equal(await post({id:ref},{},false,accept),503);
 assert.equal(await post({id:ref},{},false,accept),503);
 const outstanding=await db.query("SELECT mode,session_id,package FROM studio_orders.notice WHERE state='sending' ORDER BY session_id");
 assert.ok(outstanding.rows.some(o=>o.session_id===ref && o.package==='Start'));
 const evidence=mailbox.get(ref);
 assert.ok(evidence.sent && evidence.inbox);
 const reconciled=await db.query("UPDATE studio_orders.notice SET state='accepted',provider_id=$3 WHERE mode=$1 AND session_id=$2 AND state='sending' RETURNING session_id",['sandbox',ref,evidence.id]);
 assert.equal(reconciled.rows.length,1);
 assert.equal(await post({id:ref},{},false,accept),204);
 assert.equal(sendCount,1);
 // The two paid Start fixtures share package and price. Only the exact reference selects the brief.
 const match=await db.query("SELECT provider_id FROM studio_orders.notice WHERE mode='sandbox' AND package='Start' AND session_id=$1 AND state='accepted'",[ref]);
 assert.deepEqual(match.rows,[{provider_id:evidence.id}]);
 assert.equal((await db.query("SELECT session_id FROM studio_orders.notice WHERE mode='sandbox' AND package='Start' AND state='accepted'")).rows.length,2);
 } finally {await db.close();}
});