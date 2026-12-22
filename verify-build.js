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
   const orders=await require('./lib/billing').rpc('pending',{});
   state.payment=await Promise.all(orders.slice(0,3).map(async o=>{
    const d=await lookup(o);
    if(d.metadata?.fmOrder!==o.id||!d.paymentId)return 'unmatched';
    try{
     const payment=await yoco('payments/'+encodeURIComponent(d.paymentId));
     return {status:payment.status,reason:/^[a-z_-]{1,45}$/i.test(payment.failureReason||'')?payment.failureReason:null};
    }catch(e){return e.message.startsWith('gateway_')?e.message:'unavailable'}
   }));
   const id='10upZ9wALA9z8ByE3nZTHk';
   state.music=await Promise.all(['album/','embed/album/'].map(async path=>{
    const r=await fetch('https://open.spotify.com/'+path+id,{signal:AbortSignal.timeout(7500)});
    const html=await r.text(),raw=html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1];
    const entity=raw&&JSON.parse(raw)?.props?.pageProps?.state?.data?.entity;
    return [r.status,(html.match(/property="music:song"/g)||[]).length,html.match(/property="music:release_date" content="([^"]*)"/)?.[1],entity&&Object.keys(entity),entity?.trackList?.length,Object.keys(entity?.trackList?.[0]||{})];
   }));

  }
 }catch(e){state.error=/^(key_scope|gateway_\d+|mismatch|destination)$/.test(e.message)?e.message:'unavailable'}
 console.log('FM gateway verification',JSON.stringify(state));
 if(mode==='test')fs.writeFileSync('dist/fm-test.json',JSON.stringify(state));
})();
