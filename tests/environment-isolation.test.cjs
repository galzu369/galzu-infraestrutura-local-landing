'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {provisioningSQL}=require('../server/conversions/provisioning.cjs');
const {schemaFor,createContext}=require('../server/conversions/service.cjs');
const {config}=require('../server/conversions/config.cjs');
let pg;
test.before(async()=>{pg=new PGlite();await pg.exec(fs.readFileSync('server/conversions/schema.sql','utf8'));await pg.exec(provisioningSQL());});
test.after(async()=>pg.close());
test('live and test roles only access their own private tables, with RLS and no ownership',async()=>{
 for(const [role,s,other,live] of [['academy_test_app','academy_measurement','academy_live',false],['academy_live_app','academy_live','academy_measurement',true]]){
  await pg.exec(`SET ROLE ${role}`);
  await pg.query(`INSERT INTO ${s}.purchases(session_id,payment_intent,livemode,cohort,amount_total,currency,paid_at,source,source_status) VALUES($1,$2,$3,'fixture',18000,'eur',1,'{}','unknown')`,[role,role,live]);
  assert.equal((await pg.query(`SELECT count(*)::int n FROM ${s}.purchases`)).rows[0].n,1);
  await assert.rejects(pg.query(`SELECT * FROM ${other}.purchases`),/permission denied/);
  await assert.rejects(pg.query(`DELETE FROM ${s}.purchases`),/permission denied/);
  await assert.rejects(pg.query(`TRUNCATE ${s}.purchases`),/permission denied/);
  await assert.rejects(pg.query(`UPDATE ${s}.purchases SET livemode=$1`,[!live]),/mode_boundary/);
  await pg.exec('RESET ROLE');
 }
 assert.equal(schemaFor({mode:'live'}),'academy_live');
 assert.equal(schemaFor({mode:'test'}),'academy_measurement');
 assert.ok((await pg.query("SELECT relrowsecurity FROM pg_class WHERE relnamespace IN ('academy_live'::regnamespace,'academy_measurement'::regnamespace) AND relkind='r'")).rows.every(r=>r.relrowsecurity));
});
test('retention minimizes old matching data but retains payment and delivery evidence',async()=>{
 await pg.query("INSERT INTO academy_live.contexts(reference_hash,cohort,consent_version,source,user_data,expires_at) VALUES('expired','fixture','v1','{}','{}',now()-interval '1 second'),('current','fixture','v1','{}','{}',now()+interval '1 day')");
 await pg.query("INSERT INTO academy_live.outbox(session_id,event_id,payload,state,receipt) VALUES('academy_live_app','retention','{\"user_data\":{\"em\":[\"hash\"]},\"event_name\":\"Purchase\"}','sent','{\"events_received\":1}')");
 await pg.exec('SET ROLE academy_live_app; SELECT academy_live.minimize_data(); RESET ROLE');
 assert.equal((await pg.query('SELECT count(*)::int n FROM academy_live.contexts')).rows[0].n,1);
 const row=(await pg.query('SELECT payload,receipt,state FROM academy_live.outbox')).rows[0];
 assert.equal(row.payload.user_data,undefined);assert.equal(row.payload.event_name,'Purchase');assert.equal(row.receipt.events_received,1);assert.equal(row.state,'sent');
 assert.equal((await pg.query('SELECT count(*)::int n FROM academy_live.purchases')).rows[0].n,1);
});
test('context quota refuses storage at the limit',async()=>{
 await pg.query("INSERT INTO academy_measurement.contexts(reference_hash,cohort,consent_version,source,user_data) SELECT 'limit-'||g,'fixture','v1','{}','{}' FROM generate_series(1,100) g");
 const db={query:(...args)=>pg.query(...args),connect:async()=>({query:(...args)=>pg.query(...args),release(){}})};
 await assert.rejects(createContext(db,{mode:'test',consentVersion:'v1',cohorts:{pt:{cohort:'fixture',url:'https://buy.stripe.com/test_fixture'}}},{language:'pt',consent:true,consent_version:'v1'},'fixture'),/context_rate_limit/);
 assert.equal((await pg.query('SELECT count(*)::int n FROM academy_measurement.contexts')).rows[0].n,100);
});
test('production cannot use sandbox mode or an administrative database login',()=>{
 const env={ACADEMY_MEASUREMENT_ENABLED:'true',DATABASE_URL:'postgresql://postgres:fixture@localhost/postgres',DATABASE_CA_CERT:'fixture',STRIPE_API_KEY:'rk_test_fixture',STRIPE_WEBHOOK_SECRET:'fixture',STRIPE_ACCOUNT_ID:'acct_fixture',APP_ORIGIN:'https://example.invalid',ACADEMY_MEASUREMENT_START_AT:new Date().toISOString(),ACADEMY_PAYMENT_LINKS_JSON:'{}',VERCEL_ENV:'production'};
 assert.throws(()=>config(env),/test_mode_in_production/);
 assert.throws(()=>config({...env,STRIPE_MODE:'live',STRIPE_API_KEY:'rk_live_fixture'}),/database_role_mismatch/);
});
