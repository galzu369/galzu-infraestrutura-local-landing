(() => {
  'use strict';
  const panel=document.querySelector('[data-measurement-consent]');
  const link=document.querySelector('a[data-checkout]');
  if(!panel || !link) return;
  const consent=panel.querySelector('input');
  let original=link.href;
  const query=new URLSearchParams(location.search);
  const landingTime=Date.now();
  let version, busy=false;
  fetch('/api/academy-config',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(cfg=>{
    if(cfg?.enabled){
      const configured=new URL(cfg.payment_links?.[link.dataset.checkout]);
      if(configured.origin!=='https://buy.stripe.com' || configured.search || configured.hash) return;
      if(configured.pathname.startsWith('/test_') !== (cfg.mode==='test')) return;
      original=configured.href;link.href=original;
      version=cfg.consent_version;panel.hidden=false;
    }
  }).catch(()=>{});
  // Opt-in is per checkout, never preselected or persisted. Without JavaScript,
  // consent or an available service, the original Payment Link works unchanged.
  link.addEventListener('click',async event=>{
    if(!version || !consent.checked || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if(busy) return;
    busy=true;
    const body={language:link.dataset.checkout,consent:true,consent_version:version};
    let previous={};
    try {previous=JSON.parse(sessionStorage.getItem('galzu-origem') || '{}') || {};} catch {}
    for(const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term']){
      const value=query.get(key) || previous[key];
      if(typeof value==='string' && /^[a-zA-Z0-9_.-]{1,150}$/.test(value)) body[key]=value;
    }
    const click=query.get('fbclid');
    if(click && /^[a-zA-Z0-9_-]{1,400}$/.test(click)) body.fbc=`fb.1.${landingTime}.${click}`;
    const cookies=Object.fromEntries(document.cookie.split(';').map(c=>c.trim().split('=')));
    if(cookies._fbp) body.fbp=cookies._fbp;
    let destination=original;
    try {
      const response=await fetch('/api/academy-context',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(2500)});
      const result=response.ok ? await response.json() : null;
      if(result?.url){
        const url=new URL(result.url), base=new URL(original);
        if(url.origin===base.origin && url.pathname===base.pathname && /^[a-f0-9]{64}$/.test(url.searchParams.get('client_reference_id') || '')) destination=url.href;
      }
    } catch { /* Measurement must not stop enrolment. */ }
    if(!consent.checked) destination=original;
    location.assign(destination);
  });
})();
