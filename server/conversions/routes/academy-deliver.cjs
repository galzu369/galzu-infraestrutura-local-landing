'use strict';
const {timingSafeEqual}=require('node:crypto');
const {runtime,reply}=require('../runtime.cjs');
const {deliver}=require('../service.cjs');
module.exports=async(req,res)=>{
  if(req.method!=='POST') return reply(res,405,{error:'method_not_allowed'});
  try {
    const {cfg,db}=runtime();
    const actual=Buffer.from(req.headers.authorization || '');
    const expected=Buffer.from(`Bearer ${cfg.workerSecret || ''}`);
    if(!cfg.workerSecret || actual.length!==expected.length || !timingSafeEqual(actual,expected)) return reply(res,401,{error:'unauthorized'});
    if(!cfg.enabled) return reply(res,503,{error:'disabled'});
    return reply(res,200,await deliver(db,cfg));
  } catch { return reply(res,503,{error:'delivery_unavailable'}); }
};
