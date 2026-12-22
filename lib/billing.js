const {lookup,expire,yoco}=require('./payments');
const secret=process.env.CRON_SECRET;
const base='https://gfnckxtvjuvwwuxgwtjl.supabase.co';
const apikey='sb_publishable_GLSgUund6lbePvJM1nXJUw_lOoJ3y4m';

async function rpc(op,p){
 const response=await fetch(base+'/rest/v1/rpc/fm_orders_v1',{method:'POST',headers:{apikey,'Content-Type':'application/json'},body:JSON.stringify({token:secret,op,p}),signal:AbortSignal.timeout(8000)});
 const result=await response.json();
 if(!response.ok&&['invalid code','eft unavailable','processing','locked','stale','price locked'].includes(result.message))throw Error(result.message);
 if(!response.ok)throw Error(result.code==='23505'?'duplicate':result.message==='price changed'?'price':'db');
 return result;
}
async function reconcile(o,closing=false){
 const data=closing?await expire(o):await lookup(o);
 if(data.metadata?.fmOrder!==o.id)throw Error('mismatch');
 const order=await rpc('sync',{id:o.id,total:o.amount,checkout:o.checkout,result:data.status});
 return {order,data};
}
async function ensureHook(){
 try{
  if(!(await rpc('hookSetup',{})).setup)return;
  const url='https://tappedinfm.co.za/api/yoco-events';
  const result=await yoco('webhooks',{name:'fm-live-settlement',url,events:['payment.succeeded','checkout.expired']},'fm-live-settlement-v1');
  if(!result.secret?.startsWith('whsec_')||result.url!==url)throw Error('registration');
  await rpc('hookSave',{key:result.secret});
 }catch(e){console.error('FM notification setup',/^gateway_\d+$/.test(e.message)?e.message:'unavailable')}
}
module.exports={rpc,secret,base,apikey,reconcile,ensureHook};
