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


test('2027 pricing uses verified release years and preserves free/card/EFT flows', async t=>{
 const cases=[{years:[2025],amount:60},{years:[2026],amount:0},{years:[2027],amount:120},{years:[2025,2026,2027],amount:180},{years:[2025,2025,2025],amount:180},{years:[2027],amount:120,method:'eft'}];
 for(const [j,c] of cases.entries()){
  const id=randomUUID(),ids=c.years.map((_,i)=>('test'+j+i).padEnd(22,'x')),orders=[],charges=[];
  const items=ids.map(spotify_id=>({spotify_id,release_year:1900}));
  const ok=value=>({ok:true,json:async()=>value});
  const mock=t.mock.method(globalThis,'fetch',async(url,opts)=>{
   if(url.endsWith('/auth/v1/user'))return ok({id:'owner'});
   if(url.startsWith('https://open.spotify.com/album/')){
    const year=c.years[ids.indexOf(url.split('/').at(-1))];
    assert.ok(year);
    return {ok:true,text:async()=>'<meta property="og:title" content="Mock project"><meta property="og:description" content="Mock artist · Album · '+year+'">'}
   }
   if(url.includes('/rpc/')){
    const {op,p}=JSON.parse(opts.body);
    if(op==='hookSetup')return ok({setup:false});
    if(op==='create'||op==='quote'){
     assert.equal(p.pricing,'2027');
     assert.deepEqual(p.items.map(v=>v.release_year),c.years);
     assert.equal(p.total,c.amount);
     if(op==='quote')return ok({total:c.amount,discount:0});
     const order={id,amount:c.amount,attempt:1,revision:0,phase:c.amount?'pending':'free',eft_ref:c.method==='eft'?'MOCK':null};
     orders.push(order);return ok(order);
    }
    if(op==='attach')return ok({...orders[0],checkout:p.checkout});
    throw Error('Unexpected operation '+op);
   }
   if(url.endsWith('/checkouts')){
    const body=JSON.parse(opts.body);charges.push(body.amount);
    assert.equal(body.amount,c.amount*100);
    return ok({id:'ch_mock',amount:body.amount,currency:'ZAR',processingMode:'live',status:'created',redirectUrl:'https://c.yoco.com/checkout/mock'});
   }
   throw Error('Unexpected URL');
  });
  async function run(action){
   let status=200,result;
   await submit({method:'POST',headers:{authorization:'Bearer test'},body:{action,id,items,total:c.amount,method:c.method||'card'}},{setHeader(){},status(x){status=x;return this},json(x){result=x}});
   assert.equal(status,200);
   return result;
  }
  assert.equal((await run('quote')).total,c.amount);
  const result=await run('create');
  assert.equal(result.total,c.amount);
  assert.deepEqual(charges,c.amount&&!c.method?[c.amount*100]:[]);
  assert.equal(Boolean(result.redirect),Boolean(c.amount&&!c.method));
  mock.mock.restore();
 }
});

test('Spotify metadata allows 2027 albums and rejects 2028 and singles',()=>{
 const {parse}=require('../lib/album');
 const meta=(year,kind='Album')=>'<meta property="og:title" content="Mock"><meta property="og:description" content="Artist · '+kind+' · '+year+'">';
 for(const year of [2025,2026,2027])assert.equal(parse(meta(year),'mock').release_year,year);
 assert.throws(()=>parse(meta(2028),'mock'),/future/);
 assert.throws(()=>parse(meta(2027,'Single'),'mock'),/single/);
});
