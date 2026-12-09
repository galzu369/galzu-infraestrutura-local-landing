'use strict';
const {objectId,recordPurchase,recordRefund}=require('./service.cjs');
async function processEvent(db,stripe,cfg,event){
  if(event.livemode!==cfg.livemode || (event.account && event.account!==cfg.account)) throw new Error('event_account_or_mode_mismatch');
  if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)){
    // A replay of an unpaid completion is not the eventual payment confirmation.
    if(event.data.object.payment_status !== 'paid') return {ignored:'not_paid'};
    const session=await stripe.checkout.sessions.retrieve(event.data.object.id);
    const cohort=Object.values(cfg.cohorts).find(c=>c.linkId===objectId(session.payment_link));
    if(!cohort) return {ignored:'unrelated_link'};
    if(session.payment_status!=='paid' || session.status!=='complete') return {ignored:'not_paid'};
    const items=await stripe.checkout.sessions.listLineItems(session.id,{limit:2});
    const pi=await stripe.paymentIntents.retrieve(objectId(session.payment_intent),{expand:['latest_charge']});
    if(pi.status!=='succeeded' || pi.livemode!==cfg.livemode) throw new Error('payment_not_succeeded');
    const charge=typeof pi.latest_charge==='string' ? await stripe.charges.retrieve(pi.latest_charge) : pi.latest_charge;
    return recordPurchase(db,cfg,event,session,items,charge);
  }
  if(event.type==='charge.refunded'){
    const charge=await stripe.charges.retrieve(event.data.object.id);
    if(charge.livemode!==cfg.livemode) throw new Error('charge_mode_mismatch');
    // Do not store unrelated account refunds. Resolve by the existing registry or
    // by the Checkout Session when refund delivery precedes payment delivery.
    const pi=objectId(charge.payment_intent);
    if(!pi) return {ignored:'unrelated_refund'};
    const sessions=await stripe.checkout.sessions.list({payment_intent:pi,limit:10});
    if(!sessions.data.some(s=>Object.values(cfg.cohorts).some(c=>c.linkId===objectId(s.payment_link)))) return {ignored:'unrelated_refund'};
    await recordRefund(db,charge,cfg);
    return {refund:true};
  }
  // Failed, pending, expired and success-page requests never create purchases.
  return {ignored:'event_type'};
}
module.exports={processEvent};
