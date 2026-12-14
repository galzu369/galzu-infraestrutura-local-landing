const {Client} = require('pg');
const assert = require('node:assert/strict');

async function verify() {
  assert.equal(process.env.VERCEL_TARGET_ENV, 'studio-sandbox');
  assert.equal(process.env.VERCEL_GIT_COMMIT_REF, 'studio-verified-preview');
  const connectionString = process.env.STUDIO_DATABASE_URL;
  const uri = new URL(connectionString);
  assert.equal(uri.protocol, 'postgresql:');
  assert.equal(uri.username, 'studio_runtime');
  assert.ok(uri.hostname.endsWith('.neon.tech'));
  const db = new Client({connectionString, connectionTimeoutMillis:12000});
  await db.connect();
  try {
    await db.query('BEGIN READ ONLY');
    const {rows:[role]} = await db.query(`SELECT current_user AS name,
      rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication AS elevated,
      EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid) AS membership,
      has_schema_privilege(current_user,'studio_orders','CREATE') AS schema_create,
      has_table_privilege(current_user,'studio_orders.notice','DELETE') AS can_delete
      FROM pg_roles r WHERE rolname=current_user`);
    assert.deepEqual(role,{name:'studio_runtime',elevated:false,membership:false,schema_create:false,can_delete:false});
    await db.query('SELECT mode, session_id, state FROM studio_orders.notice LIMIT 0');
    await db.query('ROLLBACK');
    console.log('Studio Postgres: restricted role and schema SELECT verified; read-only transaction rolled back');
  } finally {await db.end();}
}
verify().catch(error=>{
  const codes=['ERR_INVALID_URL','ERR_ASSERTION','28P01','42501','42P01','ENOTFOUND','ETIMEDOUT','ECONNREFUSED','SELF_SIGNED_CERT_IN_CHAIN'];
  console.error('Studio read-only check failed:',codes.includes(error.code)?error.code:'connection or query failed');
  process.exitCode=1;
});
