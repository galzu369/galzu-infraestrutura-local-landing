'use strict';
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {Client} = require('pg');
const Stripe = require('stripe');
const {handle} = require('../server/studio/orders.cjs');

async function verify() {
  assert.equal(process.env.VERCEL_TARGET_ENV, 'studio-sandbox');
  assert.equal(process.env.VERCEL_GIT_COMMIT_REF, 'studio-verified-preview');
  const connectionString = process.env.STUDIO_DATABASE_URL;
  assert.ok(connectionString);
  const env = {STUDIO_MODE:'sandbox', VERCEL_ENV:'preview', STUDIO_WEBHOOK_SECRET:randomUUID()};
  const session = 'cs_test_studio_probe_' + randomUUID().replaceAll('-', '');
  const body = JSON.stringify({type:'checkout.session.completed', livemode:false, data:{object:{
    id:session, object:'checkout.session', livemode:false, mode:'payment', status:'complete',
    payment_status:'paid', currency:'eur', amount_total:6900, payment_link:'plink_1UmHxO2fERZEtVckbVWEmLTR'
  }}});
  let sends = 0;
  for (const replay of [false,true]) {
    const db = new Client({connectionString, connectionTimeoutMillis:10000});
    await db.connect();
    try {
      const {rows:[role]} = await db.query("SELECT current_user AS name, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid) AS membership, has_table_privilege(r.oid,'studio_orders.notice','DELETE') AS can_delete FROM pg_roles r WHERE rolname=current_user");
      assert.equal(role.name,'studio_runtime');
      assert.deepEqual([role.rolsuper,role.rolcreaterole,role.rolcreatedb,role.rolbypassrls,role.membership,role.can_delete], Array(6).fill(false));
      const response = await handle(new Request('https://example.invalid/studio', {method:'POST',body,headers:{
        'stripe-signature':Stripe.webhooks.generateTestHeaderString({payload:body,secret:env.STUDIO_WEBHOOK_SECRET})
      }}), env, {db,send:async()=>{sends++;return 'inert-sandbox';}});
      assert.equal(response.status,204);
      assert.equal(sends,1);
      if (replay) {
        const {rows} = await db.query('SELECT state,provider_id FROM studio_orders.notice WHERE mode=$1 AND session_id=$2',['sandbox',session]);
        assert.deepEqual(rows,[{state:'accepted',provider_id:'inert-sandbox'}]);
      }
    } finally {await db.end();}
  }
  console.log('Studio sandbox: restricted role, persistence across connections, duplicate suppressed, inert transport PASS');
}
verify().catch(()=>{console.error('Studio sandbox persistence check failed');process.exitCode=1;});
