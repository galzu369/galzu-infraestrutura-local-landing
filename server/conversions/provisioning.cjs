'use strict';
const fs = require('node:fs');
const path = require('node:path');
// Reviewed provisioning SQL, without passwords. Run only on the selected GALZV project.
function provisioningSQL() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .replace(/^BEGIN;\n/, '').replace(/COMMIT;\s*$/, '').replaceAll('academy_measurement', 'academy_live');
  let sql = 'BEGIN;\n' + schema;
  for (const [s, role, live] of [['academy_measurement','academy_test_app',false],['academy_live','academy_live_app',true]]) {
    sql += `
DO $roles$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${role}') THEN
    CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${role}' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN
    RAISE EXCEPTION 'Unexpected privileged runtime role';
  END IF;
END $roles$;
REVOKE ALL ON SCHEMA ${s} FROM PUBLIC;
GRANT USAGE ON SCHEMA ${s} TO ${role};
`;
    for (const t of ['contexts','purchases','refunds','events','outbox']) {
      sql += `GRANT SELECT, INSERT, UPDATE ON ${s}.${t} TO ${role};\n`;
      sql += `DO $policy$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='${s}' AND tablename='${t}' AND policyname='app_access') THEN CREATE POLICY app_access ON ${s}.${t} TO ${role} USING (true) WITH CHECK (true); END IF; END $policy$;\n`;
    }
    sql += `GRANT DELETE ON ${s}.contexts TO ${role};
DO $constraint$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='${s}.purchases'::regclass AND conname='mode_boundary') THEN
 ALTER TABLE ${s}.purchases ADD CONSTRAINT mode_boundary CHECK (livemode = ${live});
END IF; END $constraint$;
CREATE OR REPLACE FUNCTION ${s}.minimize_data() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $cleanup$
BEGIN
 DELETE FROM ${s}.contexts WHERE expires_at < now();
 UPDATE ${s}.outbox SET state='uncertain', updated_at=now() WHERE state='sending' AND updated_at < now()-interval '5 minutes';
 UPDATE ${s}.outbox SET state='expired', updated_at=now() WHERE state='pending' AND (payload->>'event_time')::bigint < extract(epoch FROM now()-interval '6 days');
 UPDATE ${s}.outbox o SET payload=o.payload-'user_data'
 FROM ${s}.purchases p WHERE p.session_id=o.session_id AND p.paid_at < extract(epoch FROM now()-interval '30 days')
 AND o.state IN ('sent','rejected','uncertain','cancelled','expired') AND o.payload ? 'user_data';
END $cleanup$;
REVOKE ALL ON FUNCTION ${s}.minimize_data() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ${s}.minimize_data() TO ${role};
`;
  }
  return sql + 'COMMIT;\n';
}
module.exports = { provisioningSQL };
if (require.main === module) process.stdout.write(provisioningSQL());
