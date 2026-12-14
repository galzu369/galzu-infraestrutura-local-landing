const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const Stripe = require('stripe');
const {PGlite} = require('@electric-sql/pglite');
const {handle,lookup} = require('../server/studio/orders.cjs');

test('Studio sandbox · signed events, independent deliveries and private brief', async t=>{
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'../server/studio/schema.sql'),'utf8'));
  const env={STUDIO_MODE:'sandbox',VERCEL_ENV:'preview',STUDIO_WEBHOOK_SECRET:'fixture-signature',
    STUDIO_BRIEF_SECRET:'fixture-key-for-isolated-tests-only',STUDIO_BRIEF_ORIGIN:'https://studio.example.invalid'};
  const session={id:'cs_test_studio_fixture_01',livemode:false,object:'checkout.session',status:'complete',
    payment_status:'paid',mode:'payment',currency:'eur',payment_link:'plink_1UmHxO2fERZEtVckbVWEmLTR',
    amount_total:6900,customer_details:{email:'buyer@example.invalid'}};
  const messages=[];
  const capture=async message=>{messages.push(message);return 'fixture-id-'+messages.length;};
  async function post(patch={},send=capture,opts={}) {
    const body=JSON.stringify({type:opts.type||'checkout.session.completed',livemode:opts.live||false,data:{object:{...session,...patch}}});
    const signature=Stripe.webhooks.generateTestHeaderString({payload:body,secret:opts.bad?'wrong':env.STUDIO_WEBHOOK_SECRET});
    const response=await handle(new Request('https://studio.example.invalid/api/studio-orders',{method:'POST',body,
      headers:{'stripe-signature':signature}}),env,{db,send});
    return response.status;
  }
  function query(code) {
    return lookup(new Request('https://studio.example.invalid/api/studio-brief',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({code})}),env,{db});
  }
  await t.test('invalid signature, live, Academy, unpaid, bad amounts and event types',async()=>{
    assert.equal(await post({},capture,{bad:true}),400);
    for (const patch of [{payment_link:'plink_academy'},{amount_total:24900},{currency:'usd'},{livemode:true},
      {id:'cs_live_wrong_identity'},{payment_status:'unpaid'},{payment_link:'plink_1UmIWu2fERZEtVckiOFyULzQ'}]) {
      assert.equal(await post(patch),204);
    }
    assert.equal(await post({},capture,{live:true}),204);
    assert.equal(await post({},capture,{type:'charge.succeeded'}),204);
    assert.equal(messages.length,0);
  });
  await t.test('concurrent and asynchronous replays, matching reference, protected lookup',async()=>{
    await Promise.all([post(),post()]);
    assert.equal(await post({},capture,{type:'checkout.session.async_payment_succeeded'}),204);
    assert.equal(messages.length,2);
    const buyer=messages.find(m=>m.kind==='buyer');
    const internal=messages.find(m=>m.kind==='internal');
    assert.equal(buyer.to,session.customer_details.email);
    assert.equal(internal.to,'galzuconsult@gmail.com');
    const ref=buyer.body.match(/ST-[a-f0-9]{32}/)[0];
    assert.ok(internal.body.includes(ref));
    assert.equal(buyer.body.match(/https:\/\/\S+/)[0],env.STUDIO_BRIEF_ORIGIN+'/studio-brief.html');
    assert.ok(!buyer.body.includes(session.id));
    const code=buyer.body.match(/acesso: ([A-Za-z0-9_-]{43})/)[1];
    assert.ok(!internal.body.includes(code));
    const response=await query(code);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.deepEqual(await response.json(),{reference:ref,pack:'Start'});
    for(const invalid of [ref,session.id,'z'.repeat(43)]) assert.equal((await query(invalid)).status,403);
    await db.query("UPDATE studio_orders.buyer_notice SET created_at=now()-interval '31 days'");
    assert.equal((await query(code)).status,403);
  });
  for(const failed of ['buyer','internal']) {
    await t.test(failed+' definitely not submitted, retry only this message',async()=>{
      const patch={id:'cs_test_premium_retry_'+failed,payment_link:'plink_1UmIWu2fERZEtVckiOFyULzQ',amount_total:24900};
      let fail=true;const accepted=[];
      const transport=async m=>{
        if(m.kind===failed && fail){fail=false;throw Object.assign(Error('fixture rejected'),{code:'NOT_SUBMITTED'});}
        accepted.push(m.kind);assert.match(m.subject,/Premium/);return 'fake-id';
      };
      assert.equal(await post(patch,transport),503);
      assert.equal(accepted.length,1);
      assert.equal(await post(patch,transport),204);
      assert.equal(await post(patch,transport),204);
      assert.deepEqual(accepted.sort(),['buyer','internal']);
    });
  }
  await t.test('uncertain acceptance holds just that message until reconciled',async()=>{
    const patch={id:'cs_test_ambiguous_delivery'};const attempts=[];
    const transport=async m=>{attempts.push(m.kind);if(m.kind==='internal')throw Error('timeout');return 'fixture-buyer';};
    assert.equal(await post(patch,transport),503);
    assert.equal(await post(patch,transport),503);
    assert.deepEqual(attempts.sort(),['buyer','internal']);
    await db.query("UPDATE studio_orders.notice SET state='accepted',provider_id='fixture-reconciled' WHERE mode='sandbox' AND session_id=$1 AND state='sending'",[patch.id]);
    assert.equal(await post(patch,transport),204);
    assert.equal(attempts.length,2);
  });
  await t.test('previously accepted internal message is preserved',async()=>{
    const id='cs_test_previous_accepted';const seen=[];
    await db.query("INSERT INTO studio_orders.notice(mode,session_id,package,state) VALUES('sandbox',$1,'Start','accepted')",[id]);
    assert.equal(await post({id},async m=>{seen.push(m.kind);return 'fixture';}),204);
    assert.deepEqual(seen,['buyer']);
  });
});