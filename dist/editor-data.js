'use strict';
const fmPublishing=(()=>{
 const url='https://gfnckxtvjuvwwuxgwtjl.supabase.co',key='sb_publishable_GLSgUund6lbePvJM1nXJUw_lOoJ3y4m';
 const defaults={heading:'Real people.\nReal time.\nReal charts.',intro:'TAPPED IN FM is the best social music discovery platform. Find new South African music, compare projects and put your friends on to your favourite artists. Every play, like and comment helps shape the charts.',inside:'Explore curated releases, follow the scene through our editorial timeline and dig into artist profiles. Join the conversation on the Feed, compare projects side by side or turn your favourite record into a card to share.',banner:'',feature:'g2g',cta:'Explore projects'};
 const records=new Map(),get=(kind,id)=>records.get(kind+':'+id)||{};
 function image(s){
  try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!/["'()\\\s]/.test(s)&&u.href}catch{return false}
 }
 function apply(rows){
  for(const r of rows)if(r.content)records.set(r.kind+':'+r.target,r.content);
  for(const album of RELEASES){
   const v=get('project',album.key);
   if(v.title)album.title=v.title;
   if(v.date&&Number.isFinite(Date.parse(v.date+'T00:00:00Z')))album.date=v.date;
   if(image(v.art))album.art=v.art;
  }
  for(const name of new Set(RELEASES.flatMap(r=>r.artists))){
   const v=get('artist',name),info=ARTIST_INFO[name]??={};
   if(v.bio)info.bio=v.bio;
   if(image(v.portrait))info.portrait=v.portrait;
  }
 }
 async function load(){
  const rows=[];
  for(let offset=0;;offset+=500){
   const res=await fetch(url+'/rest/v1/fm_content?select=kind,target,content&order=kind,target&limit=500&offset='+offset,{headers:{apikey:key},cache:'no-store',signal:AbortSignal.timeout(3500)});
   if(!res.ok)throw Error();
   const chunk=await res.json();rows.push(...chunk);if(chunk.length<500)return rows;
  }
 }
 return {url,key,defaults,get,apply,image,load};
})();
if(document.currentScript.hasAttribute('data-live')){
 const pending=fmPublishing.load();
 pending.catch(()=>{});
 document.addEventListener('DOMContentLoaded',async()=>{
  const cache='fm-public-content-1';
  try{
   const data=await pending;fmPublishing.apply(data);
   try{localStorage.setItem(cache,JSON.stringify(data))}catch{}
  }catch{try{fmPublishing.apply(JSON.parse(localStorage.getItem(cache)||'[]'))}catch{}}
  finally{const script=document.createElement('script');script.src='app.js';document.head.append(script)}
 },{once:true});
}
