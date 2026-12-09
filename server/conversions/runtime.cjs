'use strict';
const Stripe = require('stripe');
const { Pool } = require('pg');
const { config } = require('./config.cjs');
let pool, stripe, verifiedAccount;
function databaseOptions(env = process.env) {
  if (!env.DATABASE_CA_CERT) return { connectionString: env.DATABASE_URL };
  const url = new URL(env.DATABASE_URL);
  // pg's connection-string SSL settings override the explicit ssl object.
  // With a supplied CA, require full verification and prevent that override.
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'ssl', 'uselibpqcompat']) {
    if (url.searchParams.has(key) && !(key === 'sslmode' && url.searchParams.get(key) === 'verify-full')) throw new Error('conflicting_database_tls');
    url.searchParams.delete(key);
  }
  return { connectionString: url.toString(), ssl: { ca: env.DATABASE_CA_CERT, rejectUnauthorized: true } };
}
function runtime() {
  const cfg = config();
  if (!cfg.enabled) return { cfg };
  pool ||= new Pool({ ...databaseOptions(), max:3, connectionTimeoutMillis:5000, idleTimeoutMillis:10000 });
  stripe ||= new Stripe(process.env.STRIPE_API_KEY, { apiVersion:'2026-11-18.endive', maxNetworkRetries:2, timeout:10000 });
  return { cfg, db:pool, stripe };
}
async function checkAccount(stripe, cfg) {
  if (!verifiedAccount) verifiedAccount = stripe.accounts.retrieve().then(a => a.id).catch(error => { verifiedAccount=null; throw error; });
  if (await verifiedAccount !== cfg.account) throw new Error('account_mismatch');
}
async function rawBody(req, limit = 1048576) {
  const chunks=[]; let size=0;
  for await (const chunk of req) {
    const bytes=Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size+=bytes.length;
    if (size>limit) throw new Error('body_too_large');
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}
function reply(res, status, data) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.statusCode=status;
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify(data));
}
module.exports={ runtime, databaseOptions, checkAccount, rawBody, reply };
