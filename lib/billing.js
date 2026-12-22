const {lookup,expire,yoco}=require('./payments');
const secret=process.env.CRON_SECRET;
const base='https://gfnckxtvjuvwwuxgwtjl.supabase.co';
const apikey='sb_publishable_GLSgUund6lbePvJM1nXJUw_lOoJ3y4m';

async function rpc(op,p){
 const response=await fetch(base+'/rest/v1/rpc/fm_orders_v1',{method:'POST',headers:{apikey,'Content-Type':'application/json'},body:JSON.stringify({token:secret,op,p}),signal:AbortSignal.timeout(8000)});
 const result=await response.json();
 if(!response.ok&&['already paid','invalid code','eft unavailable','processing','locked','stale','price locked'].includes(result.message))throw Error(result.message);
 if(!response.ok)throw Error(result.code==='23505'?'duplicate':result.message==='price changed'?'price':'db');
 return result;
}
// Reconcile is always read-only at the gateway. Closing an order is a separate operation.
async function sync(o,data){
 if(data.metadata?.fmOrder!==o.id)throw Error('mismatch');
 const expiredAt=data.status==='expired'&&Number.isFinite(Date.parse(data.expiresAt))&&Date.parse(data.expiresAt)<=Date.now()?data.expiresAt:undefined;
 const order=await rpc('sync',{id:o.id,total:o.amount,checkout:o.checkout,result:data.status,expiredAt});
 return {order,data};
}
async function reconcile(o){return sync(o,await lookup(o))}
async function closeCheckout(o){
 try{return await sync(o,await expire(o))}
 catch(e){
  // Yoco can reject expiry while a payment is in flight or has already settled.
  if(e.message==='gateway_409')return reconcile(o);
  throw e;
 }
}
async function recover(o){
 const result=await reconcile(o);
 const current=result.order;
 if(current.withdrawn&&current.phase==='pending'&&current.checkout&&current.gateway_state!=='expired'){
  return closeCheckout(current);
 }
 return result;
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
module.exports={rpc,secret,base,apikey,reconcile,recover,closeCheckout,ensureHook};
