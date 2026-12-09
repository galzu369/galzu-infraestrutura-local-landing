'use strict';
const {Pool}=require('pg');
const Stripe=require('stripe');
const {databaseOptions}=require('../server/conversions/runtime.cjs');
async function main(){
  if(process.env.VERCEL_ENV!=='preview'||process.env.STRIPE_MODE!=='test') throw Error('sandbox_required');
  if(!process.env.PGPASSWORD||!process.env.DATABASE_CA_CERT) throw Error('database_configuration_missing');
  const db=new Pool({...databaseOptions(),max:1,connectionTimeoutMillis:10000});
  try {
    const counts=await db.query("SELECT (SELECT count(*)::int FROM academy_measurement.purchases) AS purchases,(SELECT count(*)::int FROM academy_measurement.outbox) AS outbox");
    console.log('ACADEMY_DATABASE_OK',JSON.stringify(counts.rows[0]));
  }finally{await db.end();}
  const stripe=new Stripe(process.env.STRIPE_API_KEY,{maxNetworkRetries:0,timeout:10000});
  const account=await stripe.accounts.retrieve();
  if(account.id!==process.env.STRIPE_ACCOUNT_ID) throw Error('stripe_account_mismatch');
  console.log('ACADEMY_STRIPE_ACCOUNT_OK');
}
main().catch(e=>{console.error('ACADEMY_PREFLIGHT_FAILED',e.code||e.type||e.message);process.exitCode=1;});
