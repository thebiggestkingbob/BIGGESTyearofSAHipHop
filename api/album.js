const {album}=require('../lib/album');
module.exports=async(req,res)=>{
 if(req.method!=='GET')return res.status(405).end();
 try{
  const value=await album(req.query.id);
  res.setHeader('Cache-Control','public,s-maxage=1800,stale-while-revalidate=3600');return res.json(value);
 }catch(e){res.setHeader('Cache-Control','no-store');return res.status(e.message==='metadata'?503:422).json({error:e.message})}
};
