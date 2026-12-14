'use strict';
const { Pool } = require('pg');
const Stripe = require('stripe');
const { randomUUID } = require('node:crypto');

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
  return { mode: env.STUDIO_MODE, session: s.id, pack: ['Start','Premium'][i], euros: [69,249][i] };
}

async function dispatch(order, db, send) {
  // Obtain a permanent claim before the external call. Ambiguous sends require reconciliation.
  const claim = await db.query(
    'INSERT INTO studio_orders.notice(mode,session_id,package,state) VALUES($1,$2,$3,\'sending\') ON CONFLICT DO NOTHING RETURNING session_id',
    [order.mode, order.session, order.pack]);
  if (!claim.rows.length) {
    const existing = await db.query('SELECT state FROM studio_orders.notice WHERE mode=$1 AND session_id=$2',[order.mode,order.session]);
    if (existing.rows[0]?.state === 'accepted') return 'duplicate';
    throw Error('reconciliation_required');
  }
  const providerId = await send(order);
  if (!providerId) throw Error('provider_id_required');
  await db.query('UPDATE studio_orders.notice SET state=\'accepted\', provider_id=$3 WHERE mode=$1 AND session_id=$2',[order.mode,order.session,providerId]);
  return 'accepted';
}

async function sendMail(order, env) {
  const token = await fetch('https://oauth2.googleapis.com/token', { method:'POST', body:new URLSearchParams({
    client_id:env.STUDIO_GOOGLE_CLIENT_ID, client_secret:env.STUDIO_GOOGLE_CLIENT_SECRET,
    refresh_token:env.STUDIO_GMAIL_REFRESH_TOKEN, grant_type:'refresh_token'
  }), signal:AbortSignal.timeout(8000) });
  if (!token.ok) throw Error('mail_auth');
  const { access_token } = await token.json();
  const subject = (order.mode === 'sandbox' ? '[SANDBOX] ' : '') + 'GALZV Creative Studio - Encomenda paga - ' + order.pack;
  const {orderReference} = await import('../../assets/studio/order-reference.mjs');
  const briefRef = await orderReference(order.session);
  const raw = ['To: '+owner,'From: '+owner,'Subject: '+subject,'Message-ID: <'+randomUUID()+'@galzu.pro>',
    'MIME-Version: 1.0','Content-Type: text/plain; charset=utf-8','',
    'Pacote '+order.pack+' · '+order.euros+' EUR.',...(briefRef ? ['Referência do brief: '+briefRef] : []),'Referência Stripe: '+order.session].join('\r\n');
  const result = await fetch('https://gmail.googleapis.com/gmail/v1/users/'+encodeURIComponent(owner)+'/messages/send',{
    method:'POST', headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json'},
    body:JSON.stringify({raw:Buffer.from(raw).toString('base64url')}), signal:AbortSignal.timeout(8000)
  });
  if (!result.ok) throw Error('mail_send');
  return (await result.json()).id;
}

async function handle(request, env=process.env, dependencies={}) {
  if (request.method !== 'POST') return new Response(null,{status:405});
  const secret = env.STUDIO_WEBHOOK_SECRET;
  if (!secret || !['sandbox','live'].includes(env.STUDIO_MODE) ||
      (env.STUDIO_MODE === 'live' && env.VERCEL_ENV !== 'production') ||
      (env.STUDIO_MODE === 'sandbox' && env.VERCEL_ENV === 'production')) return new Response(null,{status:503});
  let event;
  try {
    const body=await request.text();
    event=Stripe.webhooks.constructEvent(body,request.headers.get('stripe-signature'),secret);
  } catch { return new Response(null,{status:400}); }
  try {
    const order=classify(event,env);
    if (!order) return new Response(null,{status:204});
    if (!dependencies.db && !env.STUDIO_DATABASE_URL) throw Error('studio_db_required');
    if (!dependencies.send && ![env.STUDIO_GOOGLE_CLIENT_ID,env.STUDIO_GOOGLE_CLIENT_SECRET,env.STUDIO_GMAIL_REFRESH_TOKEN].every(Boolean)) throw Error('mail_configuration');
    const db=dependencies.db || (pool ||= new Pool({connectionString:env.STUDIO_DATABASE_URL,max:2}));
    await dispatch(order,db,dependencies.send || (o=>sendMail(o,env)));
    return new Response(null,{status:204});
  } catch { return new Response(null,{status:503}); }
}
module.exports={handle};
