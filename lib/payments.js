const root='https://payments.yoco.com/api/';
const mode=process.env.VERCEL_ENV==='production'?'live':'test';
const key=(process.env.YOCO_SECRET_KEY||'').trim();
const origin=mode==='live'?'https://tappedinfm.co.za':'https://'+process.env.VERCEL_URL;
async function yoco(path,body,id){
 if(!key.startsWith('sk_'+mode+'_'))throw Error('key_scope');
 const headers={Authorization:'Bearer '+key};
 if(body)Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':id});
 const res=await fetch(root+path,{headers,method:body?'POST':'GET',body:body&&JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!res.ok)throw Error('gateway_'+res.status);
 return res.json();
}
function check(data,o){
 if(!data.id||o.checkout&&data.id!==o.checkout||data.amount!==o.amount*100||data.currency!=='ZAR'||String(data.processingMode??data.mode).toLowerCase()!==mode)throw Error('mismatch');
 return data;
}
async function create(o){
 const back=origin+'/?submission='+o.id;
 return check(await yoco('checkouts',{amount:o.amount*100,currency:'ZAR',metadata:{fmOrder:o.id},clientReferenceId:o.id+'-'+o.attempt,expiresAt:new Date(Date.now()+3600000).toISOString(),successUrl:back,cancelUrl:back+'&result=cancel',failureUrl:back+'&result=failed'},o.id+'-'+o.attempt),o);
}
async function lookup(o){return check(await yoco('checkouts/'+encodeURIComponent(o.checkout)),o)}
function destination(data){
 const u=new URL(data.redirectUrl);
 if(u.protocol!=='https:'||!u.hostname.endsWith('.yoco.com'))throw Error('destination');
 return u.href;
}
async function expire(o){
 return check(await yoco('checkouts/'+encodeURIComponent(o.checkout)+'/expire',{},o.id+'-close-'+o.attempt),o);
}
module.exports={expire,yoco,create,lookup,destination,mode};
