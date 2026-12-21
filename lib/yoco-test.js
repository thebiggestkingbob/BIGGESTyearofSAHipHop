const {randomUUID}=require('node:crypto');
async function createTest(year) {
 if(process.env.VERCEL_ENV!=='preview')return {error:'preview_only'};
 const key=(process.env.YOCO_SECRET_KEY||'').trim();
 if(!key.startsWith('sk_test_'))return {error:key?'test_key_required':'missing_key'};
 const now=Date.now(), current=new Date(now+7200000).getUTCFullYear();
 if(!Number.isInteger(year)||year<1900||year>current)return {error:'invalid_year'};
 if(year===2026)return {free:true};
 const amount=(year<2026?30000:50000)*(now<Date.parse('2026-12-31T22:00:00Z')?0.4:1);
 const back='https://'+process.env.VERCEL_URL+'/?yocoTest=';
 try{
  const response=await fetch('https://payments.yoco.com/api/checkouts',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':randomUUID()},
   body:JSON.stringify({amount,currency:'ZAR',successUrl:back+'returned',cancelUrl:back+'cancelled',failureUrl:back+'failed'})
  });
  if(!response.ok)return {error:'provider_'+response.status};
  const data=await response.json();
  if(!data.id||!data.redirectUrl||data.amount!==amount||data.currency!=='ZAR'||data.mode!=='test')return {error:['unexpected_response',!!data.id,!!data.redirectUrl,typeof data.amount,data.amount===amount,data.currency==='ZAR',data.mode===undefined?'absent':data.mode==='test'?'test':'other',Object.keys(data).join(',')].join('/')};
  const url=new URL(data.redirectUrl);
  if(url.protocol!=='https:'||!url.hostname.endsWith('.yoco.com'))return {error:'invalid_destination'};
  return {redirectUrl:url.href,amount,currency:'ZAR',mode:'test'};
 }catch{return {error:'provider_unavailable'}}
}
module.exports=createTest;
