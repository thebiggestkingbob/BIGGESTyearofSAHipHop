const createTest=require('./lib/yoco-test');
if(process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='fm-yoco-sandbox-dec'){
 createTest(2025).then(({amount,currency,mode,error})=>{
  const status={amount,currency,mode,error,checkoutCreated:!!amount};
  console.log('FM sandbox result',JSON.stringify(status));
  require('node:fs').writeFileSync('dist/sandbox-check.json',JSON.stringify(status));
 });
}