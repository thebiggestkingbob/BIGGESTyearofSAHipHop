const {create,lookup,destination,yoco,mode}=require('./lib/payments');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
(async()=>{
 let state={mode};
 try{
  if(mode==='test'&&process.env.VERCEL_GIT_COMMIT_REF==='fm-project-intake-v2'){
   const o={id:randomUUID(),attempt:1,amount:300};
   const data=await create(o);destination(data);
   const back=await lookup({...o,checkout:data.id});
   state.test=back.status;state.lookup=back.metadata?.fmOrder===o.id;state.redirect=!!back.redirectUrl;
  }else if(mode==='live'){
   const result=await fetch('https://gfnckxtvjuvwwuxgwtjl.supabase.co/rest/v1/rpc/fm_orders_v1',{method:'POST',headers:{apikey:'sb_publishable_GLSgUund6lbePvJM1nXJUw_lOoJ3y4m','Content-Type':'application/json'},body:JSON.stringify({op:'history',p:{owner:randomUUID()},token:process.env.CRON_SECRET})});
   state.orders=result.ok&&Array.isArray(await result.json());
   await yoco('webhooks');state.authenticated=true;
   const pending=await require('./lib/billing').rpc('pending',{});
   state.checks=await Promise.all(pending.slice(0,5).map(async o=>{
    const d=await lookup(o);
    return {withdrawn:o.withdrawn,matched:d.metadata?.fmOrder===o.id,status:d.status,hasFailure:!!d.failureReason,hasPayment:!!d.paymentId};
   }));
  }
 }catch(e){state.error=/^(key_scope|gateway_\d+|mismatch|destination)$/.test(e.message)?e.message:'unavailable'}
 console.log('FM gateway verification',JSON.stringify(state));
 if(mode==='test')fs.writeFileSync('dist/fm-test.json',JSON.stringify(state));
})();
