const cache=new Map();
const decode=s=>s.replace(/&(amp|quot|apos|lt|gt|#\d+|#x[a-f0-9]+);/gi,(_,v)=>v.startsWith('#')?String.fromCodePoint(parseInt(v.slice(v[1]==='x'?2:1),v[1]==='x'?16:10)):({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'})[v]);
function parse(html,id){
 const tags={};
 for(const [tag] of html.matchAll(/<meta\b[^>]+>/gi)){
  const k=tag.match(/(?:property|name)="([^"]+)"/i)?.[1],v=tag.match(/content="([^"]*)"/i)?.[1];
  if(k&&v)tags[k]=decode(v);
 }
 const desc=tags['og:description']||'';
 const parts=desc.split(/\s+·\s+/);
 const kind=parts.findIndex(x=>/^(album|ep|single|compilation)$/i.test(x));
 const artist=parts.slice(0,kind).join(' · ').trim();
 const title=(tags['og:title']||decode(html.match(/<title[^>]*>(.*?)<\/title>/i)?.[1]||'').replace(/^Listen to /i,'').replace(/ - (?:EP|Album|Compilation|Single) by .*$/i,'')).replace(/^Listen to /i,"").replace(/ - (?:EP|Album|Compilation|Single) by .*\| Spotify$/i,"").trim();
 const year=Number((tags['music:release_date']||parts[kind+1]||'').slice(0,4));
 if(kind>=0&&/^single$/i.test(parts[kind]))throw Error('single');
 if(!title||!artist||kind<1||!Number.isInteger(year)||year<1900||title.length>180)throw Error('metadata');
 if(year>2027)throw Error('future');
 return {spotify_id:id,title,artist,release_year:year,art:/^https:\/\/i\.scdn\.co\/image\/[a-z0-9]+$/i.test(tags['og:image'])?tags['og:image']:''};
}
async function album(id){
 if(typeof id!=='string'||!/^[A-Za-z0-9]{22}$/.test(id))throw Error('input');
 const hit=cache.get(id);if(hit?.until>Date.now())return hit.value;
 try{
  const res=await fetch('https://open.spotify.com/album/'+id,{headers:{'Accept-Language':'en-ZA,en;q=0.9'},signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw Error('metadata');
  const value=parse(await res.text(),id);
  if(cache.size>=300)cache.delete(cache.keys().next().value);
  cache.set(id,{value,until:Date.now()+900000});return value;
 }catch(e){if(['single','future'].includes(e.message))throw e;throw Error('metadata')}
}
module.exports={album,parse};

