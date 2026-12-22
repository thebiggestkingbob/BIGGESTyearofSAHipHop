const {album}=require('../lib/album');
const {mode,create,lookup,destination}=require('../lib/payments');
const {secret,base,apikey,rpc,reconcile,ensureHook}=require('../lib/billing');
const catalogue=new Set(require('../lib/catalogue.json'));
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 const fail=(code,error)=>res.status(code).json({error});
 if(mode!=='live'||!secret)return fail(503,'preview');
 try{
  if(req.method==='GET'&&req.headers.authorization==='Bearer '+secret){
   await ensureHook();
   const pending=await rpc('pending',{});
   const results=await Promise.allSettled(pending.map(reconcile));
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
  if(action==='history')return res.json(await rpc('history',{owner}));
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||!['create','quote','close','eft','status','resume','cancel','delete','edit'].includes(action))return fail(400,'input');
  let o,data;
  if(!['create','quote'].includes(action)){
   o=await rpc('get',{id,owner});
   if(o.phase==='pending'&&o.checkout){
    try{const result=await reconcile(o);o=result.order;data=result.data}
    catch(e){if(!['cancel','delete'].includes(action))throw e}
   }
   if(action==='close'){
    if(o.revision!==revision)throw Error('stale');
    if(o.phase==='pending'&&o.checkout&&o.gateway_state!=='expired')o=(await reconcile(o,true)).order;
    return res.json({phase:o.phase,gateway:o.gateway_state,withdrawn:o.withdrawn});
   }
   if(action==='eft'){
    o=await rpc('eft',{id,owner,revision});
    return res.json({phase:o.phase,withdrawn:o.withdrawn});
   }
   if(['cancel','delete'].includes(action)){
    const result=await rpc(action,{id,owner,revision});
    return res.json({withdrawn:result.withdrawn,phase:result.phase,gateway:result.gateway_state});
   }
   if(o.withdrawn||action==='status'||o.eft_ref&&action==='resume')return res.json({linked:!!o.checkout,expired_seen:o.expired_seen,withdrawn:o.withdrawn,phase:o.phase,total:o.amount,gateway:o.gateway_state,reference:data?.paymentId||o.checkout});
  }
  if(['create','edit','quote'].includes(action)){
   if(!Array.isArray(items)||!items.length||items.length>60||!Number.isSafeInteger(total)||items.some(t=>!t||typeof t.spotify_id!=='string'||!/^[A-Za-z0-9]{22}$/.test(t.spotify_id)))return fail(400,'input');
   if(items.some(t=>catalogue.has(t.spotify_id))||new Set(items.map(t=>t.spotify_id)).size!==items.length)return fail(409,'duplicate');
   const verified=[];
   for(let i=0;i<items.length;i+=6)verified.push(...await Promise.all(items.slice(i,i+6).map(t=>album(t.spotify_id))));
   o=await rpc(action,{id,owner,items:verified,role:null,total,revision,code,method:method==='eft'?'eft':'card'});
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
  if(!['created','started','pending'].includes(data.status))return res.json({phase:o.phase,total:o.amount,gateway:data.status});
  return res.json({phase:'pending',gateway:data.status,total:o.amount,redirect:destination(data)});
 }catch(e){
  if(['invalid code','eft unavailable','duplicate','price','processing','locked','stale','price locked','metadata','single','future'].includes(e.message))return fail(409,e.message);
  console.error('FM order issue',/^(db|conflict|check|mismatch|destination|gateway_\d+|key_scope)$/.test(e.message)?e.message:'unavailable');
  return fail(503,e.message==='key_scope'||/^gateway_40[13]$/.test(e.message)?'gateway_auth':e.message==='gateway_400'?'gateway_request':'retry');
 }
};
