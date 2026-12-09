'use strict';
const {runtime,checkAccount,rawBody,reply}=require('../runtime.cjs');
const {processEvent}=require('../webhook.cjs');
const {deliver}=require('../service.cjs');
module.exports=async(req,res)=>{
  if(req.method!=='POST') return reply(res,405,{error:'method_not_allowed'});
  let rt,event;
  try { rt=runtime(); if(!rt.cfg.enabled) return reply(res,503,{error:'disabled'}); }
  catch { return reply(res,503,{error:'configuration_required'}); }
  try {
    const bytes=await rawBody(req);
    event=rt.stripe.webhooks.constructEvent(bytes,req.headers['stripe-signature'],process.env.STRIPE_WEBHOOK_SECRET);
  } catch { return reply(res,400,{error:'invalid_signature'}); }
  try {
    await checkAccount(rt.stripe,rt.cfg);
    const result=await processEvent(rt.db,rt.stripe,rt.cfg,event);
    // Await before responding: Vercel may stop execution after the response.
    // A replay after a crash can drain an existing pending entry without inserting twice.
    if(result.recorded || result.duplicate) await deliver(rt.db,rt.cfg);
    return reply(res,200,{received:true,...result});
  } catch {
    // A non-2xx causes Stripe to retry. Never acknowledge a failed database write.
    return reply(res,503,{error:'processing_unavailable'});
  }
};
