'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { databaseOptions } = require('../server/conversions/runtime.cjs');
test('pg keeps the configured CA and full verification when parsing the connection URL', () => {
  const env = { DATABASE_URL:'postgresql://test@example.invalid:6543/postgres?sslmode=verify-full', DATABASE_CA_CERT:'fixture-ca' };
  const client = new Client(databaseOptions(env));
  assert.equal(client.connectionParameters.ssl.ca, 'fixture-ca');
  assert.equal(client.connectionParameters.ssl.rejectUnauthorized, true);
  assert.equal(client.connectionParameters.ssl.checkServerIdentity, undefined);
  assert.equal(client.connectionParameters.host, 'example.invalid');
});
test('a configured CA refuses conflicting SSL overrides', () => {
  for (const query of ['sslmode=disable','sslmode=no-verify','sslmode=require','ssl=false','uselibpqcompat=true','sslrootcert=other']) {
    assert.throws(() => databaseOptions({DATABASE_URL:'postgresql://test@example.invalid/postgres?'+query,DATABASE_CA_CERT:'fixture-ca'}), /conflicting_database_tls/);
  }
});
