// No network access or real keys required. Run with node --test tests/submissions.test.cjs
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
process.env.VERCEL_ENV='production';
process.env.YOCO_SECRET_KEY='sk_live_mock_only';
process.env.CRON_SECRET='test';
const submit=require('../api/submissions');

function setup(t){
 const orders=['started','created','processing'].map((state,i)=>({
  id:randomUUID(),checkout:'ch_'+i,amount:120,attempt:1,phase:'pending',gateway_state:state,
  linked:true,withdrawn:i===2,revision:0,projects:[{spotify_id:String(i).repeat(22)}]
 }));
 const expired=[];
 const ok=value=>({ok:true,json:async()=>structuredClone(value)});
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.endsWith('/auth/v1/user'))return ok({id:'owner'});
  if(url.includes('/rpc/')){
   const {op,p}=JSON.parse(opts.body);
   const order=orders.find(o=>o.id===p.id);
   if(op==='hookSetup')return ok({setup:false});
   if(op==='pending')return ok(orders);
   if(op!=='sync')assert.equal(p.owner,'owner');
   if(op==='get')return ok(order);
   if(op==='history')return ok(orders);
   if(op==='prior')return ok(orders.filter(o=>o.withdrawn&&o.projects[0].spotify_id===p.items[0].spotify_id));
   if(op==='sync'){assert.equal(order.checkout,p.checkout);return ok(order)}
   throw Error('Unexpected operation '+op);
  }
  const order=orders.find(o=>url.includes('/checkouts/'+o.checkout));
  assert.ok(order);
  if(url.endsWith('/expire')){
   expired.push(order.id);
   return {ok:false,status:409};
  }
  assert.equal(opts.method,'GET');
  return ok({id:order.checkout,metadata:{fmOrder:order.id},status:order.gateway_state,
   currency:'ZAR',amount:12000,processingMode:'live',redirectUrl:'https://c.yoco.com/checkout/mock'});
 });
 async function run(action,order=orders[0]){
  let response,code=200;
  await submit({method:action?'POST':'GET',headers:{authorization:'Bearer test'},
   body:{action,id:order.id,items:order.projects}},
   {setHeader(){},status(n){code=n;return this},json(x){response=x}});
  assert.equal(code,200);
  return response;
 }
 return {orders,run,expired};
}
test('scheduled checks never expire active checkouts, including the second in a batch',async t=>{
 const {orders,run,expired}=setup(t);
 assert.deepEqual(await run(),{checked:3,errors:0});
 assert.deepEqual(expired,[orders[2].id]);
});
test('withdrawals disappear, but late receipts are visible',async t=>{
 const {orders,run}=setup(t);
 assert.deepEqual(await run('history'),orders.slice(0,2));
 Object.assign(orders[2],{phase:'paid',settled_after_cancel:true});
 assert.deepEqual(await run('history'),orders);
});
test('checkouts resume only when payable and processing blocks duplicate payment',async t=>{
 const {orders,run,expired}=setup(t);
 assert.equal((await run('resume')).redirect,'https://c.yoco.com/checkout/mock');
 orders[0].gateway_state='processing';
 assert.equal((await run('resume')).redirect,undefined);
 assert.deepEqual(await run('availability',orders[2]),{pending:true,paid:false});
 assert.deepEqual(expired,[orders[2].id]);
});
