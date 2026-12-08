'use strict';
const {Pool}=require('pg');
const fs=require('node:fs');
const path=require('node:path');
async function main(){
  if(!process.env.DATABASE_URL || process.env.ACADEMY_DB_MIGRATION_CONFIRMED!=='true') throw new Error('Set DATABASE_URL for the dedicated Academy database and ACADEMY_DB_MIGRATION_CONFIRMED=true.');
  const db=new Pool({connectionString:process.env.DATABASE_URL,max:1});
  try { await db.query(fs.readFileSync(path.join(__dirname,'../server/conversions/schema.sql'),'utf8')); console.log('Academy measurement schema ready.'); }
  finally {await db.end();}
}
main().catch(()=>{console.error('Migration failed; check the selected database and permissions.');process.exitCode=1;});
