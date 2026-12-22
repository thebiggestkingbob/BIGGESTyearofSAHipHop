const {album}=require('../lib/album');
const {mode,create,lookup,destination}=require('../lib/payments');
const secret=process.env.CRON_SECRET;
const base='https://gfnckxtvjuvwwuxgwtjl.supabase.co';
const apikey='sb_publishable_GLSgUund6lbePvJM1nXJUw_lOoJ3y4m';
const catalogue=new Set(require('../lib/catalogue.json'));
async function rpc(op,p){
 const response=await fetch(base+'/rest/v1/rpc/fm_orders_v1',{method:'POST',headers:{apikey,'Content-Type':'application/json'},body:JSON.stringify({token:secret,op,p}),signal:AbortSignal.timeout(8000)});
 const result=await response.json();
 if(!response.ok&&['processing','locked','stale','price locked'].includes(result.message))throw Error(result.message);
 if(!response.ok)throw Error(result.code==='23505'?'duplicate':result.message==='price changed'?'price':'db');
 return result;
}
async function reconcile(o){
 const data=await lookup(o);
 if(data.metadata?.fmOrder!==o.id)throw Error('mismatch');
 const order=await rpc('sync',{id:o.id,total:o.amount,checkout:o.checkout,result:data.status});
 return {order,data};
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 const fail=(code,error)=>res.status(code).json({error});
 if(mode!=='live'||!secret)return fail(503,'preview');
 try{
  if(req.method==='GET'&&req.headers.authorization==='Bearer '+secret){
   const pending=await rpc('pending',{});
   const results=await Promise.allSettled(pending.map(reconcile));
   return res.json({checked:results.length,errors:results.filter(x=>x.status==='rejected').length});
  }
  if(req.method!=='POST'||!req.headers.authorization?.startsWith('Bearer '))return fail(401,'login');
  const auth=await fetch(base+'/auth/v1/user',{headers:{apikey,Authorization:req.headers.authorization},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!auth.ok)return fail(401,'login');
  const owner=(await auth.json()).id;
  if(!owner)return fail(401,'login');
  const {action,id,items,total,revision}=req.body||{};
  if(action==='history')return res.json(await rpc('history',{owner}));
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||!['create','status','resume','cancel','delete','edit'].includes(action))return fail(400,'input');
  let o,data;
  if(action!=='create'){
   o=await rpc('get',{id,owner});
   if(o.phase==='pending'&&o.checkout){
    try{const result=await reconcile(o);o=result.order;data=result.data}
    catch(e){if(!['cancel','delete'].includes(action))throw e}
   }
   if(['cancel','delete'].includes(action)){
    const result=await rpc(action,{id,owner,revision});
    return res.json({withdrawn:result.withdrawn,phase:result.phase,gateway:result.gateway_state});
   }
   if(o.withdrawn||action==='status')return res.json({withdrawn:o.withdrawn,phase:o.phase,total:o.amount,gateway:o.gateway_state,reference:data?.paymentId||o.checkout});
  }
  if(action==='create'||action==='edit'){
   if(!Array.isArray(items)||!items.length||!Number.isSafeInteger(total)||items.some(t=>!t||typeof t.spotify_id!=='string'||!/^[A-Za-z0-9]{22}$/.test(t.spotify_id)))return fail(400,'input');
   if(items.some(t=>catalogue.has(t.spotify_id))||new Set(items.map(t=>t.spotify_id)).size!==items.length)return fail(409,'duplicate');
   const verified=[];
   for(let i=0;i<items.length;i+=6)verified.push(...await Promise.all(items.slice(i,i+6).map(t=>album(t.spotify_id))));
   o=await rpc(action,{id,owner,items:verified,role:null,total,revision});
   if(o.amount!==total)return fail(409,'price');
   if(action==='edit'||o.withdrawn)return res.json({phase:o.phase,total:o.amount,withdrawn:o.withdrawn});
   if(o.phase==='pending'&&o.checkout){
    const result=await reconcile(o);o=result.order;data=result.data;
   }
  }
  if(o.phase!=='pending'||o.withdrawn)return res.json({phase:o.phase,total:o.amount,withdrawn:o.withdrawn});
  if(!o.checkout){
   data=await create(o);
   o=await rpc('attach',{id,owner,checkout:data.id,revision:o.revision});
   if(o.checkout!==data.id||o.phase!=='pending'||o.withdrawn)throw Error('conflict');
  }
  if(!['created','started','pending'].includes(data.status))return res.json({phase:o.phase,total:o.amount,gateway:data.status});
  return res.json({phase:'pending',gateway:data.status,total:o.amount,redirect:destination(data)});
 }catch(e){
  if(['duplicate','price','processing','locked','stale','price locked','metadata','single','future'].includes(e.message))return fail(409,e.message);
  console.error('FM order issue',/^(db|conflict|check|mismatch|destination|gateway_\d+|key_scope)$/.test(e.message)?e.message:'unavailable');
  return fail(503,'retry');
 }
};
