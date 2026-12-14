'use strict';
const { Pool } = require('pg');
const Stripe = require('stripe');
const { createHash, createHmac } = require('node:crypto');

const owner = 'galzuconsult@gmail.com';
const testLinks = ['plink_1UmHxO2fERZEtVckbVWEmLTR', 'plink_1UmIWu2fERZEtVckiOFyULzQ'];
const types = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'];
let pool;

function classify(event, env) {
  const live = env.STUDIO_MODE === 'live';
  if (!['sandbox', 'live'].includes(env.STUDIO_MODE)) throw Error('mode_required');
  if (!types.includes(event.type) || event.livemode !== live) return;
  const s = event.data.object;
  if (s.object !== 'checkout.session' || s.livemode !== live || s.mode !== 'payment' ||
      s.status !== 'complete' || s.payment_status !== 'paid' || s.currency !== 'eur') return;
  const links = live ? [env.STUDIO_LIVE_START_LINK, env.STUDIO_LIVE_PREMIUM_LINK] : testLinks;
  if (live && (links.some(x => !/^plink_[a-zA-Z0-9]+$/.test(x || '') || testLinks.includes(x)) || links[0] === links[1])) throw Error('invalid_live_links');
  const i = links.indexOf(s.payment_link);
  if (i < 0 || s.amount_total !== [6900, 24900][i]) return;
  const prefix = live ? 'cs_live_' : 'cs_test_';
  if (typeof s.id !== 'string' || !s.id.startsWith(prefix) || !/^[a-zA-Z0-9_]+$/.test(s.id)) return;
  return { buyer: s.customer_details?.email, mode: env.STUDIO_MODE, session: s.id, pack: ['Start','Premium'][i], euros: [69,249][i] };
}


function accessCode(order, key) {
  return createHmac('sha256',key).update([order.mode,order.session,order.buyer].join('\0')).digest('base64url');
}

function digest(code) {
  return createHash('sha256').update(code).digest('hex');
}

function database(env) {
  if (!env.STUDIO_DATABASE_URL) throw Error('studio_db_required');
  return pool ||= new Pool({connectionString:env.STUDIO_DATABASE_URL,max:2});
}

async function dispatch(db, order, kind, message, send, codeHash) {
  // Table names are fixed. The existing internal ledger keeps its previous claims.
  const buyer = kind === 'buyer';
  const table = buyer ? 'studio_orders.buyer_notice' : 'studio_orders.notice';
  const params = [order.mode,order.session,order.pack];
  if (buyer) params.push(codeHash);
  const claim = await db.query(`INSERT INTO ${table} AS n
    (mode,session_id,package,state${buyer ? ',code_hash' : ''})
    VALUES ($1,$2,$3,'sending'${buyer ? ',$4' : ''})
    ON CONFLICT (mode,session_id) DO UPDATE SET provider_id=NULL
    WHERE n.state='sending' AND n.provider_id='retry:not-submitted'
    ${buyer ? 'AND n.code_hash=EXCLUDED.code_hash' : ''}
    RETURNING session_id`,params);
  if (!claim.rows.length) {
    const existing = await db.query(`SELECT state FROM ${table} WHERE mode=$1 AND session_id=$2`,params.slice(0,2));
    if (existing.rows[0]?.state === 'accepted') return;
    throw Error('reconciliation_required');
  }
  let id;
  try {
    id = await send(message);
  } catch (error) {
    // Only an explicit transport guarantee of non-submission permits another attempt.
    if (error.code === 'NOT_SUBMITTED') {
      await db.query(`UPDATE ${table} SET provider_id='retry:not-submitted' WHERE mode=$1 AND session_id=$2 AND state='sending'`,params.slice(0,2));
    }
    throw error;
  }
  if (!id || id === 'retry:not-submitted') throw Error('provider_id_required');
  await db.query(`UPDATE ${table} SET state='accepted',provider_id=$3 WHERE mode=$1 AND session_id=$2`,[...params.slice(0,2),id]);
}

async function deliver(order, env, db, send) {
  const {orderReference,noticeText} = await import('../../assets/studio/order-reference.mjs');
  const reference = await orderReference(order.session);
  if (!reference) throw Error('invalid_reference');
  const prefix = order.mode === 'sandbox' ? '[SANDBOX] ' : '';
  const internal = {kind:'internal',to:owner,subject:prefix+'GALZV Creative Studio · Encomenda paga · '+order.pack,
    body:await noticeText(order.pack,order.euros,order.session)};
  async function buyerNotice() {
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(order.buyer || '')) throw Error('buyer_email_required');
    if (!env.STUDIO_BRIEF_SECRET || Buffer.byteLength(env.STUDIO_BRIEF_SECRET)<32) throw Error('brief_key_required');
    const origin = new URL(env.STUDIO_BRIEF_ORIGIN);
    if (origin.protocol!=='https:' || origin.origin!==env.STUDIO_BRIEF_ORIGIN) throw Error('invalid_origin');
    const code = accessCode(order,env.STUDIO_BRIEF_SECRET);
    const message = {kind:'buyer',to:order.buyer,subject:prefix+'GALZV Creative Studio · Brief do pacote '+order.pack,
      body:`Recebemos o pagamento de ${order.euros} € pelo pacote ${order.pack}.\nReferência da encomenda: ${reference}\n\nPara preparar o brief, abre ${origin.origin}/studio-brief.html e introduz este código de acesso: ${code}\nO código é pessoal e válido durante 30 dias.\n\nEquipa GALZV Creative Studio`};
    await dispatch(db,order,'buyer',message,send,digest(code));
  }
  const results = await Promise.allSettled([dispatch(db,order,'internal',internal,send),buyerNotice()]);
  if (results.some(r=>r.status==='rejected')) throw Error('delivery_incomplete');
}

function sandbox(env) {
  return env.STUDIO_MODE==='sandbox' && env.VERCEL_ENV!=='production';
}

async function handle(request,env=process.env,deps={}) {
  if (request.method!=='POST') return new Response(null,{status:405});
  if (!sandbox(env) || !env.STUDIO_WEBHOOK_SECRET) return new Response(null,{status:503});
  let event;
  try {
    event=Stripe.webhooks.constructEvent(await request.text(),request.headers.get('stripe-signature'),env.STUDIO_WEBHOOK_SECRET);
  } catch {return new Response(null,{status:400});}
  try {
    const order=classify(event,env);
    if (!order) return new Response(null,{status:204});
    // Real delivery remains disabled until the message review and transport authorization.
    if (!deps.send) return new Response(null,{status:503});
    await deliver(order,env,deps.db || database(env),deps.send);
    return new Response(null,{status:204});
  } catch {return new Response(null,{status:503});}
}

async function lookup(request,env=process.env,deps={}) {
  const reply=(status,body={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  if (request.method!=='POST') return reply(405);
  if (!sandbox(env)) return reply(503);
  if (request.headers.get('content-type')?.split(';')[0]!=='application/json') return reply(415);
  let code;
  try {({code}=await request.json());} catch {return reply(400);}
  if (typeof code!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) return reply(403);
  try {
    const db=deps.db || database(env);
    const {rows}=await db.query(`SELECT session_id,package FROM studio_orders.buyer_notice
      WHERE mode=$1 AND code_hash=$2 AND created_at>now()-interval '30 days'`,[env.STUDIO_MODE,digest(code)]);
    if (!rows.length) return reply(403);
    const {orderReference}=await import('../../assets/studio/order-reference.mjs');
    return reply(200,{reference:await orderReference(rows[0].session_id),pack:rows[0].package});
  } catch {return reply(503);}
}
module.exports={handle,lookup};
