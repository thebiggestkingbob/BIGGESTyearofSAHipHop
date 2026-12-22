const crypto=require('node:crypto');
const {rpc,reconcile,secret}=require('../lib/billing');
const {mode}=require('../lib/payments');
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 const end=n=>res.status(n).end();
 if(req.method!=='POST'||mode!=='live'||!secret)return end(405);
 const id=req.headers['webhook-id'],time=req.headers['webhook-timestamp'],sig=req.headers['webhook-signature'];
 if(!id||!sig||!/^\d+$/.test(time)||Math.abs(Date.now()/1000-Number(time))>300)return end(401);
 try{
  const chunks=[];let length=0;
  for await(const part of req){length+=part.length;if(length>128000)return end(413);chunks.push(Buffer.from(part))}
  const raw=Buffer.concat(chunks);
  const {key}=await rpc('hookKey',{});
  if(!key)return end(503);
  const expected=crypto.createHmac('sha256',Buffer.from(key.slice(6),'base64')).update(id+'.'+time+'.').update(raw).digest();
  if(!sig.split(' ').some(s=>{
   const got=Buffer.from(s.slice(3),'base64');
   return s.startsWith('v1,')&&got.length===expected.length&&crypto.timingSafeEqual(got,expected)
  }))return end(401);
  const {type,payload}=JSON.parse(raw.toString('utf8'));
  if(!['payment.succeeded','checkout.expired'].includes(type)||payload?.mode!=='live')return end(200);
  const checkout=type==='checkout.expired'?payload.id:payload.metadata?.checkoutId;
  if(!checkout)return end(200);
  const order=await rpc('hookOrder',{checkout});
  if(!order)return end(200);
  if(payload.currency!=='ZAR'||payload.amount!==order.amount*100)return end(400);
  const result=await reconcile(order);
  return end(type==='payment.succeeded'&&result.order.phase!=='paid'?503:200);
 }catch{return end(503)}
};
