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
   const result=await fetch('https://gfnckxtvjuvwwuxgwtjl.supabase.co/rest/v1/rpc/fm_orders_v1',{method:'POST',headers:{apikey:'sb_publishable_GLSgUund6lbePvJM1nXJUw_lOoJ3y4m','Content-Type':'application/json'},body:JSON.stringify({op:'pending',p:{},token:process.env.CRON_SECRET})});
   for(const row of await result.json()){
    const info=await lookup(row);
    console.log('FM checkout state',JSON.stringify({amount:row.amount,status:info.status,matching:info.metadata?.fmOrder===row.id,fields:Object.keys(info),payment:info.payment?.status}));
   }
   await yoco('webhooks');state.authenticated=true;
  }
 }catch(e){state.error=/^(key_scope|gateway_\d+|mismatch|destination)$/.test(e.message)?e.message:'unavailable'}
 console.log('FM gateway verification',JSON.stringify(state));
 if(mode==='test')fs.writeFileSync('dist/fm-test.json',JSON.stringify(state));
})();
(async()=>{
 for(const kind of ['album','embed/album']){
 try{
 const res=await fetch('https://open.spotify.com/'+kind+'/65srPuYKCFNIjtgW9fp8Az',{signal:AbortSignal.timeout(7000)});
 const html=await res.text();
 const j=JSON.parse(html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1]||'{}').props?.pageProps?.state?.data?.entity;
 console.log('FM metadata',kind,res.status,JSON.stringify({title:html.match(/<title[^>]*>(.*?)<\/title>/)?.[1],tags:html.match(/<meta [^>]*(?:music:release_date|og:description|music:musician)[^>]*>/g)?.slice(0,4),fields:Object.keys(j||{}),year:j?.releaseDate,subtitle:j?.subtitle}));
 }catch(e){console.log('FM metadata unavailable')}
 }
})();
