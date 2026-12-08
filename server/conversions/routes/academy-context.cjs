'use strict';
const {runtime,rawBody,reply}=require('../runtime.cjs');
const {createContext}=require('../service.cjs');
module.exports=async (req,res)=>{
  if(req.method!=='POST') return reply(res,405,{error:'method_not_allowed'});
  try {
    const {cfg,db}=runtime();
    if(!cfg.enabled) return reply(res,503,{error:'disabled'});
    if(req.headers.origin!==cfg.origin || !String(req.headers['content-type']).startsWith('application/json')) return reply(res,403,{error:'invalid_origin'});
    const bytes=await rawBody(req,4096);
    let body;
    try { body=JSON.parse(bytes.toString('utf8')); } catch { return reply(res,400,{error:'invalid_request'}); }
    if(!body || body.consent!==true || body.consent_version!==cfg.consentVersion || !cfg.cohorts[body.language]) return reply(res,400,{error:'invalid_request'});
    // Bound anonymous storage; hosting-layer rate limits should also be enabled.
    const recent=await db.query("SELECT count(*)::int AS n FROM academy_measurement.contexts WHERE created_at>now()-interval '1 minute'");
    if(recent.rows[0].n>=100) return reply(res,429,{error:'try_later'});
    return reply(res,200,await createContext(db,cfg,body,req.headers['user-agent']));
  } catch { return reply(res,503,{error:'temporarily_unavailable'}); }
};
