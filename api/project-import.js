const {parse}=require('../lib/album');
const {base,apikey}=require('../lib/billing');
const included=new Set(require('../lib/catalogue.json'));
async function load(path){
 const r=await fetch('https://open.spotify.com/'+path,{headers:{'Accept-Language':'en-ZA,en;q=0.9'},signal:AbortSignal.timeout(9000)});
 if(!r.ok)throw Error('metadata');
 return r.text();
}
async function preview(id){
 const [page,embed]=await Promise.all([load('album/'+id),load('embed/album/'+id)]);
 const a=parse(page,id),raw=embed.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1];
 const e=raw&&JSON.parse(raw)?.props?.pageProps?.state?.data?.entity;
 if(e?.uri!=='spotify:album:'+id||!e.trackList?.length||e.isPreRelease||!a.art)throw Error('metadata');
 const songs=e.trackList.map(t=>{
  const sid=t.uri?.match(/^spotify:track:([A-Za-z0-9]{22})$/)?.[1],s=Math.round(t.duration/1000);
  if(!sid||!t.title||!Number.isFinite(s)||s<1)throw Error('metadata');
  return [t.title,String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'),sid,t.subtitle||a.artist];
 });
 const date=String(e.releaseDate?.isoString||e.releaseDate||'').slice(0,10);
 return {album:{spotify:id,key:'fm-'+id,art:a.art,title:a.title,artists:(e.subtitle||a.artist).split(/, | · /),date:/^\d{4}-\d\d-\d\d$/.test(date)?date:''},songs};
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST'||!req.headers.authorization?.startsWith('Bearer '))return res.status(401).end();
 const id=req.body?.id;
 if(typeof id!=='string'||!/^[a-zA-Z0-9]{22}$/.test(id))return res.status(400).end();
 try{
  const headers={apikey,Authorization:req.headers.authorization};
  const access=await fetch(base+'/rest/v1/fm_editors?select=user_id&limit=1',{headers,signal:AbortSignal.timeout(5000)});
  if(!access.ok||!(await access.json())?.[0]?.user_id)return res.status(403).end();
  if(included.has(id))return res.status(409).json({error:'listed'});
  return res.json(await preview(id));
 }catch(e){return res.status(422).json({error:['single','future'].includes(e.message)?e.message:'metadata'})}
};
module.exports.preview=preview;
