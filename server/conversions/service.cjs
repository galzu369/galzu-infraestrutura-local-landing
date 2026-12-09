'use strict';
const { createHash, randomBytes } = require('node:crypto');
const hash = value => createHash('sha256').update(value).digest('hex');
const objectId = value => typeof value === 'string' ? value : value?.id;
// Schema selection is derived from Stripe mode, never from request data.
const schemaFor = (cfg = {}) => cfg.mode === 'live' || cfg.livemode === true ? 'academy_live' : 'academy_measurement';
const UTM = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'];
const safeText = (value, max = 150) => typeof value === 'string' && /^[a-zA-Z0-9_.-]+$/.test(value) ? value.slice(0, max) : null;

async function transaction(db, fn) {
  const c = await db.connect();
  try { await c.query('BEGIN'); const result = await fn(c); await c.query('COMMIT'); return result; }
  catch (error) { await c.query('ROLLBACK'); throw error; }
  finally { c.release(); }
}

async function createContext(db, cfg, body, agent) {
  const S = schemaFor(cfg);
  const cohort = cfg.cohorts[body.language];
  if (!cohort || body.consent !== true || body.consent_version !== cfg.consentVersion) throw new Error('invalid_context');
  const source = {};
  for (const key of UTM) { const value = safeText(body[key]); if (value) source[key] = value; }
  const user = {};
  if (agent) user.client_user_agent = String(agent).slice(0, 512);
  if (/^fb\.\d\.\d{13}\.[a-zA-Z0-9_-]+$/.test(body.fbc || '') && body.fbc.length <= 512) user.fbc = body.fbc;
  if (/^fb\.\d\.\d{13}\.\d+$/.test(body.fbp || '') && body.fbp.length <= 128) user.fbp = body.fbp;
  const ref = randomBytes(32).toString('hex');
  await transaction(db, async c => {
    // Serialize the quota check with insertion, including concurrent requests.
    await c.query(`LOCK TABLE ${S}.contexts IN SHARE ROW EXCLUSIVE MODE`);
    const recent = await c.query(`SELECT count(*)::int AS n FROM ${S}.contexts WHERE created_at>now()-interval '1 minute'`);
    if (recent.rows[0].n >= 100) throw new Error('context_rate_limit');
    await c.query(`INSERT INTO ${S}.contexts(reference_hash,cohort,consent_version,source,user_data) VALUES($1,$2,$3,$4,$5)`, [hash(ref),cohort.cohort,cfg.consentVersion,source,user]);
  });
  const url = new URL(cohort.url);
  url.searchParams.set('client_reference_id', ref);
  for (const [key,value] of Object.entries(source)) url.searchParams.set(key,value);
  return { url: url.href };
}

function minorUnits(currency) {
  // Stripe uses two decimals for ISK and UGX charge amounts; they are not zero-decimal here.
  if (['bif','clp','djf','gnf','jpy','kmf','krw','mga','pyg','rwf','vnd','vuv','xaf','xof','xpf'].includes(currency)) return 1;
  if (['bhd','jod','kwd','omr','tnd'].includes(currency)) return 1000;
  return 100;
}

async function recordPurchase(db, cfg, event, session, lineItems, charge) {
  const S = schemaFor(cfg);
  const cohort = Object.values(cfg.cohorts).find(c => c.linkId === objectId(session.payment_link));
  if (!cohort) return { ignored: 'unrelated_link' };
  if (session.livemode !== cfg.livemode) throw new Error('mode_mismatch');
  if (session.status !== 'complete' || session.payment_status !== 'paid' || session.mode !== 'payment') return { ignored: 'not_paid' };
  const item = lineItems.data?.[0];
  if (lineItems.has_more || lineItems.data?.length !== 1 || item.quantity !== 1 || objectId(item.price) !== cohort.priceId || item.price.unit_amount !== 18000 || item.price.currency !== 'eur') throw new Error('product_mismatch');
  if (!Number.isSafeInteger(session.amount_total) || session.amount_total <= 0 || !/^[a-z]{3}$/.test(session.currency || '')) throw new Error('invalid_amount');
  const pi = objectId(session.payment_intent);
  if (!pi || charge?.paid !== true || charge.status !== 'succeeded' || objectId(charge.payment_intent) !== pi) throw new Error('unconfirmed_charge');
  const schedule = session.custom_fields?.find(f => f.key === cohort.scheduleKey)?.dropdown?.value || null;
  return transaction(db, async c => {
    // Lock the payment first so duplicate Stripe event IDs and different events for the
    // same payment cannot create a second purchase or outbox entry.
    const inserted = await c.query(`INSERT INTO ${S}.purchases(session_id,payment_intent,livemode,cohort,schedule,amount_total,currency,paid_at,source,source_status)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'{}','unknown') ON CONFLICT DO NOTHING RETURNING session_id`,
      [session.id,pi,cfg.livemode,cohort.cohort,schedule,session.amount_total,session.currency,event.created]);
    if (!inserted.rows.length) return { duplicate: true };
    let context;
    const reference = session.client_reference_id;
    if (/^[a-f0-9]{64}$/.test(reference || '')) {
      const r = await c.query(`UPDATE ${S}.contexts SET consumed_session=$1 WHERE reference_hash=$2 AND cohort=$3
        AND consumed_session IS NULL AND expires_at>now() AND created_at<to_timestamp($4 + 1) AND consent_version=$5 RETURNING *`,
        [session.id,hash(reference),cohort.cohort,session.created,cfg.consentVersion]);
      context = r.rows[0];
    }
    const source = context?.source || {};
    const status = context ? (Object.keys(source).length ? 'observed_source' : 'unknown') : 'unknown';
    await c.query(`UPDATE ${S}.purchases SET source=$2,source_status=$3 WHERE session_id=$1`, [session.id,source,status]);
    await c.query(`INSERT INTO ${S}.refunds(payment_intent,amount,currency) VALUES($1,$2,$3)
      ON CONFLICT(payment_intent) DO UPDATE SET amount=GREATEST(${S}.refunds.amount,EXCLUDED.amount),updated_at=now()`, [pi,charge.amount_refunded || 0,charge.currency]);
    const refunds = await c.query(`SELECT amount,currency FROM ${S}.refunds WHERE payment_intent=$1 FOR UPDATE`, [pi]);
    const refund = Number(refunds.rows[0].amount);
    await c.query(`UPDATE ${S}.purchases SET refund_amount=$2,refund_currency=$3 WHERE session_id=$1`, [session.id,refund,refunds.rows[0].currency]);
    const email = session.customer_details?.email?.trim().toLowerCase();
    // Historical purchases and unconsented/direct legacy checkouts stay in the registry only.
    if (context && session.created >= cfg.start && event.created >= cfg.start && refund === 0 && email && context.user_data.client_user_agent) {
      const id = 'academy_' + hash(`${cfg.account}:${cfg.mode}:${pi}`);
      const payload = { event_name:'Purchase', event_time:event.created, event_id:id, action_source:'website',
        event_source_url: cfg.origin + (cohort.language === 'en' ? '/training.html' : '/formacao.html'),
        user_data:{ ...context.user_data, em:[hash(email)] },
        custom_data:{ currency:session.currency.toUpperCase(), value:session.amount_total / minorUnits(session.currency), order_id:id,
          content_type:'product', content_ids:[cohort.cohort], num_items:1 } };
      await c.query(`INSERT INTO ${S}.outbox(session_id,event_id,payload) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [session.id,id,payload]);
    }
    await c.query(`INSERT INTO ${S}.events(event_id,event_type) VALUES($1,$2) ON CONFLICT DO NOTHING`, [event.id,event.type]);
    return { recorded:true };
  });
}

async function recordRefund(db, charge, cfg = {}) {
  const S = schemaFor(cfg);
  const pi = objectId(charge.payment_intent);
  if (!pi) return;
  return transaction(db, async c => {
    await c.query(`INSERT INTO ${S}.refunds(payment_intent,amount,currency) VALUES($1,$2,$3)
      ON CONFLICT(payment_intent) DO UPDATE SET amount=GREATEST(${S}.refunds.amount,EXCLUDED.amount),updated_at=now()`, [pi,charge.amount_refunded || 0,charge.currency]);
    await c.query(`UPDATE ${S}.purchases SET refund_amount=GREATEST(refund_amount,$2),refund_currency=$3 WHERE payment_intent=$1`, [pi,charge.amount_refunded || 0,charge.currency]);
    if (charge.amount_refunded > 0) await c.query(`UPDATE ${S}.outbox SET state='cancelled',updated_at=now() WHERE session_id IN
      (SELECT session_id FROM ${S}.purchases WHERE payment_intent=$1) AND state='pending'`, [pi]);
  });
}

async function deliver(db, cfg, send = fetch, now = Math.floor(Date.now()/1000)) {
  const S = schemaFor(cfg);
  if (!cfg.metaEnabled) return { disabled:true };
  // A crash after sending must not trigger an automatic resend: same-source CAPI
  // retries are not assumed to be deduplicated by Meta. Reconcile uncertain manually.
  await db.query(`UPDATE ${S}.outbox SET state='uncertain',updated_at=now() WHERE state='sending' AND updated_at<now()-interval '5 minutes'`);
  await db.query(`UPDATE ${S}.outbox SET state='expired',updated_at=now() WHERE state='pending' AND (payload->>'event_time')::bigint < $1`, [now-6*86400]);
  const claimed = await db.query(`UPDATE ${S}.outbox SET state='sending',attempts=attempts+1,updated_at=now()
    WHERE session_id=(SELECT o.session_id FROM ${S}.outbox o JOIN ${S}.purchases p USING(session_id)
      WHERE o.state='pending' AND p.refund_amount=0 ORDER BY o.updated_at FOR UPDATE OF o SKIP LOCKED LIMIT 1) RETURNING *`);
  if (!claimed.rows.length) return { idle:true };
  const row = claimed.rows[0];
  let state = 'uncertain', receipt = {};
  try {
    const response = await send(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.dataset}/events`, {
      method:'POST', headers:{ 'Content-Type':'application/json', Authorization:`Bearer ${cfg.token}` },
      body:JSON.stringify({ data:[row.payload], ...(cfg.testCode ? {test_event_code:cfg.testCode} : {}) }), signal:AbortSignal.timeout(10000)
    });
    const body = await response.json();
    if (response.ok && body.events_received === 1) { state='sent'; receipt={events_received:1,fbtrace_id:body.fbtrace_id || null}; }
    else if (!response.ok && response.status>=400 && response.status<500 && body.error) { state='rejected'; receipt={status:response.status,code:body.error.code || null}; }
    // 5xx, invalid JSON, timeout and ambiguous responses require manual reconciliation.
  } catch { /* Never log payload, email hashes, tokens or provider exception messages. */ }
  await db.query(`UPDATE ${S}.outbox SET state=$2,receipt=$3,updated_at=now() WHERE session_id=$1 AND state='sending'`, [row.session_id,state,receipt]);
  return { state };
}
module.exports = { schemaFor, hash, objectId, transaction, createContext, recordPurchase, recordRefund, deliver, minorUnits };
