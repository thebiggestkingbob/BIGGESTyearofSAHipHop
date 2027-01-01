const {album}=require('../lib/album');
const {mode,create,destination}=require('../lib/payments');
const {secret,base,apikey,rpc,reconcile,recover,closeCheckout,ensureHook}=require('../lib/billing');
const catalogue=new Set(require('../lib/catalogue.json'));
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 const fail=(code,error)=>res.status(code).json({error});
 if(mode!=='live'||!secret)return fail(503,'preview');
 try{
  if(req.method==='GET'&&req.headers.authorization==='Bearer '+secret){
   await ensureHook();
   const pending=await rpc('pending',{});
   const results=await Promise.allSettled(pending.map(o=>recover(o)));
   return res.json({checked:results.length,errors:results.filter(x=>x.status==='rejected').length});
  }
  if(req.method!=='POST'||!req.headers.authorization?.startsWith('Bearer '))return fail(401,'login');
  const auth=await fetch(base+'/auth/v1/user',{headers:{apikey,Authorization:req.headers.authorization},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!auth.ok)return fail(401,'login');
  const owner=(await auth.json()).id;
  if(!owner)return fail(401,'login');
  const {action,id,items,total,revision,code,method}=req.body||{};
  if(action==='options')return res.json(await rpc('options',{}));
  if(action==='notifications'){
   const access=await fetch(base+'/rest/v1/fm_editors?select=user_id',{headers:{apikey,Authorization:req.headers.authorization},signal:AbortSignal.timeout(5000)});
   if(!access.ok||!(await access.json()).some(x=>x.user_id===owner))return fail(403,'login');
   await ensureHook();return res.json({ready:!!(await rpc('hookKey',{})).key});
  }
  if(typeof code!=='undefined'&&(typeof code!=='string'||code.length>32))return fail(400,'invalid code');
  if(action==='history'){
   const rows=await rpc('history',{owner});
   return res.json(rows.filter(row=>!row.withdrawn||row.settled_after_cancel));
  }
  if(action==='availability'){
   if(!Array.isArray(items)||!items.length||items.length>60||items.some(t=>!t||typeof t.spotify_id!=='string'||!/^[A-Za-z0-9]{22}$/.test(t.spotify_id)))return fail(400,'input');
   const matches=await rpc('prior',{owner,items});
   const due=matches.filter(x=>!x.expired_seen||Date.parse(x.expired_seen)<Date.now()-31*60000);
   await Promise.allSettled(due.map(x=>recover(x)));
   const rows=await rpc('history',{owner});
   const related=rows.filter(row=>row.withdrawn&&row.projects?.some(t=>items.some(v=>v.spotify_id===t.spotify_id)));
   return res.json({paid:related.some(x=>x.settled_after_cancel),pending:related.some(x=>x.phase==='pending'&&x.linked)});
  }
  if(action==='cleanup'){
   const rows=await rpc('history',{owner});
   const due=rows.filter(x=>x.withdrawn&&x.phase==='pending'&&x.linked&&
    (!x.checked_at||Date.parse(x.checked_at)<Date.now()-60000)&&
    (!x.expired_seen||Date.parse(x.expired_seen)<Date.now()-31*60000)).slice(0,6);
   await Promise.allSettled(due.map(async row=>{
    const current=await rpc('get',{id:row.id,owner});
    if(current.withdrawn&&current.checkout&&current.phase==='pending')await recover(current);
   }));
   return res.json({ok:true});
  }
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||!['create','quote','close','eft','status','resume','cancel','delete','edit'].includes(action))return fail(400,'input');
  let o,data;
  if(!['create','quote'].includes(action)){
   o=await rpc('get',{id,owner});
   if(o.phase==='pending'&&o.checkout){
    if(!['cancel','delete'].includes(action)){
     const result=await reconcile(o);o=result.order;data=result.data;
    }
   }
   if(action==='close'){
    if(o.revision!==revision)throw Error('stale');
    if(o.phase==='pending'&&o.checkout&&o.gateway_state!=='expired')o=(await closeCheckout(o)).order;
    return res.json({phase:o.phase,gateway:o.gateway_state,withdrawn:o.withdrawn});
   }
   if(action==='eft'){
    o=await rpc('eft',{id,owner,revision});
    return res.json({phase:o.phase,withdrawn:o.withdrawn});
   }
   if(['cancel','delete'].includes(action)){
    const result=await rpc(action,{id,owner,revision});
    if(result.checkout&&result.phase==='pending'&&result.gateway_state!=='expired'){
     // Withdrawal is durable even if Yoco is temporarily unavailable.
     try{await recover(result)}catch{console.warn('FM withdrawal pending reconciliation')}
    }
    return res.json({withdrawn:result.withdrawn,phase:result.phase,gateway:result.gateway_state});
   }
   if(o.withdrawn||action==='status'||o.eft_ref&&action==='resume')return res.json({linked:!!o.checkout,expired_seen:o.expired_seen,withdrawn:o.withdrawn,phase:o.phase,total:o.amount,gateway:o.gateway_state,reference:data?.paymentId||o.checkout});
  }
  if(['create','edit','quote'].includes(action)){
   if(!Array.isArray(items)||!items.length||items.length>60||!Number.isSafeInteger(total)||items.some(t=>!t||typeof t.spotify_id!=='string'||!/^[A-Za-z0-9]{22}$/.test(t.spotify_id)))return fail(400,'input');
   if(items.some(t=>catalogue.has(t.spotify_id))||new Set(items.map(t=>t.spotify_id)).size!==items.length)return fail(409,'duplicate');
   const verified=[];
   for(let i=0;i<items.length;i+=6)verified.push(...await Promise.all(items.slice(i,i+6).map(t=>album(t.spotify_id))));
   const payload={id,owner,items:verified,pricing:'2027',role:null,total,revision,code,method:method==='eft'?'eft':'card'};
   try{o=await rpc(action,payload)}
   catch(e){
    if(e.message!=='processing')throw e;
    // Only reconcile the caller's withdrawn orders matching the submitted projects.
    const matches=await rpc('prior',{owner,items:verified});
    const due=matches.filter(x=>!x.expired_seen||Date.parse(x.expired_seen)<Date.now()-31*60000);
    await Promise.allSettled(due.map(x=>recover(x)));
    try{o=await rpc(action,payload)}
    catch(retry){
     if(retry.message==='processing'&&!matches.length)throw Error('duplicate');
     throw retry;
    }
   }
   if(action==='quote')return res.json({total:o.total,discount:o.discount});
   if(o.amount!==total)return fail(409,'price');
   if(action==='edit'||o.withdrawn||o.eft_ref)return res.json({phase:o.phase,total:o.amount,withdrawn:o.withdrawn});
   if(o.phase==='pending'&&o.checkout){
    const result=await reconcile(o);o=result.order;data=result.data;
   }
  }
  if(o.phase!=='pending'||o.withdrawn)return res.json({phase:o.phase,total:o.amount,withdrawn:o.withdrawn});
  if(!o.checkout){
   await ensureHook();
   data=await create(o);
   o=await rpc('attach',{id,owner,checkout:data.id,revision:o.revision});
   if(o.checkout!==data.id||o.phase!=='pending'||o.withdrawn)throw Error('conflict');
  }
  if(!['created','started'].includes(data.status))return res.json({phase:o.phase,total:o.amount,gateway:o.gateway_state,linked:!!o.checkout,expired_seen:o.expired_seen});
  return res.json({phase:'pending',gateway:data.status,total:o.amount,redirect:destination(data)});
 }catch(e){
  if(['already paid','invalid code','eft unavailable','duplicate','price','processing','locked','stale','price locked','metadata','single','future'].includes(e.message))return fail(409,e.message);
  console.error('FM order issue',/^(db|conflict|check|mismatch|destination|gateway_\d+|key_scope)$/.test(e.message)?e.message:'unavailable');
  return fail(503,e.message==='key_scope'||/^gateway_40[13]$/.test(e.message)?'gateway_auth':e.message==='gateway_400'?'gateway_request':'retry');
 }
};

