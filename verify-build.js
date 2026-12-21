const {create,lookup,destination,yoco,mode}=require('./lib/payments');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
(async()=>{
 let state={mode};
 try{
  if(mode==='test'){
   const o={id:randomUUID(),attempt:1,amount:300};
   const data=await create(o);destination(data);
   const back=await lookup({...o,checkout:data.id});
   state.test=back.status;state.lookup=back.metadata?.fmOrder===o.id;state.redirect=!!back.redirectUrl;
  }else{
   await yoco('webhooks');state.authenticated=true;
  }
 }catch(e){state.error=/^(key_scope|gateway_\d+|mismatch|destination)$/.test(e.message)?e.message:'unavailable'}
 console.log('FM gateway verification',JSON.stringify(state));
 if(mode==='test')fs.writeFileSync('dist/fm-test.json',JSON.stringify(state));
})();
