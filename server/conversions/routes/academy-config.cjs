'use strict';
const {config}=require('../config.cjs');
const {reply}=require('../runtime.cjs');
module.exports=async (req,res)=>{
  if(req.method!=='GET') return reply(res,405,{error:'method_not_allowed'});
  try {
    const cfg=config();
    return reply(res,200,{enabled:cfg.enabled,mode:cfg.mode,consent_version:cfg.consentVersion,
      payment_links:cfg.enabled?Object.fromEntries(Object.entries(cfg.cohorts).map(([lang,c])=>[lang,c.url])):{}});
  } catch { return reply(res,503,{enabled:false}); }
};
