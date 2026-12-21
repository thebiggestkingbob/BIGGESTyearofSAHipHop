const createTest=require('../lib/yoco-test');
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(process.env.VERCEL_ENV!=='preview')return res.status(404).end();
 if(req.method!=='POST'||req.headers['x-fm-practice']!=='1'||req.headers.origin!=='https://'+req.headers.host)return res.status(403).end();
 const result=await createTest(req.body?.year);
 res.status(result.error?400:200).json(result);
};
