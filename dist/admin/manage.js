'use strict';
const $=id=>document.getElementById(id);
function el(tag,text,cls){
 const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;
}
function button(name,click,cls){
 const b=el('button',name,cls);b.type='button';b.onclick=click;return b;
}
const tabs={platform:'Platform',artist:'Artists',project:'Projects',listener:'Listeners',post:'Feed',history:'History'};
const schema={
 platform:[['heading','Home headline','area',90],['intro','Home introduction','area',800],['inside','Inside FM','area',800],['feature','First project on Home','select'],['cta','Project button','text',36],['banner','Feed announcement · clear to remove','area',240]],
 artist:[['bio','Biography','area',1800],['portrait','Portrait URL','url',1000]],
 project:[['title','Project title','text',150],['date','Release date','date'],['art','Cover URL','url',1000]],
 listener:[['badge','Profile label · optional','text',38],['hidePhoto','Hide profile photo','checkbox'],['hideBio','Hide biography','checkbox'],['hideLinks','Hide social links','checkbox'],['hideFeed','Hide activity from Feed and profile lists','checkbox']],
 post:[['hidden','Hide this post from Feed and profile lists','checkbox']]
};
let client,uid,kind='platform',catalog={},rows,selected,dirty=false,busy=false;
const records=new Map();
const key=(k,id)=>k+':'+id;
const current=(k,id)=>records.get(key(k,id))?.content||{};
function message(text){$('status').textContent=text}
function gate(text,login=false){
 $('studio').hidden=true;$('gate').hidden=false;$('gate').replaceChildren(el('h1','FM Admin'),el('p',text));
 if(login){
  const link=el('a','Sign in on FM ↗','primary');link.href='/?feed=1';link.target='_blank';link.rel='noopener';
  const box=el('div',null,'actions');box.append(link,button('Check access',()=>location.reload()));$('gate').append(box);
 }else $('gate').append(button('Retry',()=>location.reload()));
}
function proceed(){return !busy&&(!dirty||confirm('Discard your unpublished changes?'))}
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}};
async function collect(table,fields,order){
 const list=[];
 for(;;){
  const {data,error}=await client.from(table).select(fields).order(order,{ascending:false}).order(table==='fm_content'?'target':'id').range(list.length,list.length+499);
  if(error)throw error;list.push(...data);if(data.length<500)return list;
 }
}
async function init(){
 client=window.supabase.createClient(fmPublishing.url,fmPublishing.key,{auth:{flowType:'pkce',detectSessionInUrl:false}});
 const {data:{session}}=await client.auth.getSession();
 if(!session)return gate('Open FM and select Profile to sign in. Return here and check access.',true);
 uid=session.user.id;
 const {data,error}=await client.from('fm_editors').select('user_id').eq('user_id',uid);
 if(error)throw error;
 if(!data.length)return gate('This account does not have publishing access. Switch accounts on FM, then check access.',true);
 client.auth.onAuthStateChange((_,s)=>{if(s?.user.id!==uid){dirty=false;location.reload()}});
 const [live,people,events,log]=await Promise.all([
  collect('fm_content','*','kind'),collect('fm_listeners','id,name,username,label:profile->>displayName,bio:profile->>bio,photo:profile->>photo','updated_at'),
  collect('fm_events','id,created_at,owner,item,verb,message:data->>message','created_at'),
  client.from('fm_content_log').select('kind,target,previous,published_at,revision').order('published_at',{ascending:false}).limit(100)
 ]);
 if(log.error)throw log.error;
 live.forEach(r=>records.set(key(r.kind,r.target),r));
 const names=new Map(),music=new Map();
 const projects=RELEASES.map(r=>{
  const values={...r,...current('project',r.key)};
  music.set('album:'+r.spotify,values.title);
  for(const [title,,id] of TRACKLISTS[r.key])music.set(id,title);
  return {id:r.key,name:values.title,sub:r.artists.join(' · '),image:values.art,base:{title:r.title,date:r.date,art:r.art}};
 }).sort((a,b)=>a.name.localeCompare(b.name));
 catalog.platform=[{id:'home',name:'Home and Feed',base:fmPublishing.defaults}];
 catalog.project=projects;
 catalog.artist=[...new Set(RELEASES.flatMap(r=>r.artists))].sort().map(id=>{
  const a=ARTIST_INFO[id]||{},items=projects.filter(p=>RELEASES.find(r=>r.key===p.id).artists.includes(id));
  return {id,name:id,sub:items.map(p=>p.name).join(' · '),image:current('artist',id).portrait||a.portrait||items[0].image,fallback:items[0].image,base:{bio:a.bio||'',portrait:a.portrait||''}};
 });
 catalog.listener=people.map(p=>{
  const name=p.label||p.username||p.name;names.set(p.id,name);
  return {id:p.id,name,sub:'@'+(p.username||p.name),image:/^data:image\/(jpeg|png|webp);base64,/.test(p.photo)?p.photo:null,bio:p.bio,base:{}};
 });
 catalog.post=events.filter(e=>['played','shared','liked','comment','favourite'].includes(e.verb)).map(e=>({
  id:e.id,name:names.get(e.owner)||'Listener',sub:(e.verb==='comment'?'Comment':e.verb)+' · '+(music.get(e.item)||e.item.replace(/^artist:/,'')),
  detail:e.message,when:new Date(e.created_at).toLocaleString('en-ZA'),base:{}
 }));
 catalog.history=log.data.map(r=>{
  const source=catalog[r.kind]?.find(x=>x.id===r.target);
  return {...r,id:r.revision,name:tabs[r.kind]+' · '+(source?.name||r.target),sub:new Date(r.published_at).toLocaleString('en-ZA'),source};
 });
 $('tabs').replaceChildren(...Object.entries(tabs).map(([k,title])=>button(title,()=>switchTab(k))));
 $('search').oninput=drawList;$('reload').onclick=()=>{if(proceed()){dirty=false;location.reload()}};
 $('gate').hidden=true;$('studio').hidden=false;
 const last=sessionStorage.getItem('fm-editor-last')?.split('|')||[];
 switchTab(Object.hasOwn(tabs,last[0])?last[0]:'platform',last[1]);
 if(sessionStorage.getItem('fm-saved')){message('Published. Refresh FM to see your changes.');sessionStorage.removeItem('fm-saved')}
}
function switchTab(k,id){
 if(!proceed())return;dirty=false;kind=k;rows=catalog[k];selected=rows.find(r=>r.id===id)||rows[0];
 message('');$('title').textContent=tabs[k];$('search').value='';$('search').placeholder='Search '+tabs[k].toLowerCase()+' ('+rows.length+')';
 $('library').hidden=k==='platform';
 [...$('tabs').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(Object.keys(tabs)[i]===k)));
 drawList();edit();
}
function drawList(){
 const q=$('search').value.toLowerCase().trim(),list=$('list');list.replaceChildren();
 const found=rows.filter(r=>[r.name,r.sub,r.detail].join(' ').toLowerCase().includes(q));
 let offset=0;
 function more(){
  list.querySelector('.more')?.remove();
  for(const r of found.slice(offset,offset+60)){
   const b=button('',()=>{if(!proceed())return;dirty=false;selected=r;message('');drawList();edit()},'row');
   b.setAttribute('aria-pressed',String(r===selected));
   if(r.image){const img=el('img');img.alt='';img.loading='lazy';img.src=r.image;img.onerror=()=>img.remove();b.append(img)}
   const info=el('span',r.name);info.append(el('small',(current(kind,r.id).hidden?'Hidden · ':'')+(r.detail||r.sub||'').slice(0,90)));b.append(info);list.append(b);
  }
  offset+=60;if(offset<found.length)list.append(button('Show more',more,'more'));
 }
 more();if(!found.length)list.append(el('p','No results.'));
}
function edit(){
 const root=$('workspace');root.replaceChildren();
 if(!selected)return root.append(el('p',kind==='history'?'Your published changes will appear here.':'Nothing here yet.'));
 const history=kind==='history',k=history?selected.kind:kind,r=history?selected.source:selected;
 if(!r)return root.append(el('p','This record is no longer available.'));
 const live=records.get(key(k,r.id)),saved=live?.content||{},start=history?selected.previous:saved;
 const form=el('form'),fields=el('div'),preview=el('div',null,'preview'),notice=el('p'),controls={};
 notice.role='status';
 fields.append(el('h2',r.name));
 if(r.sub)fields.append(el('p',r.sub,'hint'));
 if(history)fields.append(el('p','Restore the version immediately before '+selected.sub+'. This replaces the current settings for this record.','label'));
 if(['post','listener'].includes(k))fields.append(el('p','Visibility settings affect the site only. Records, chart counts and sign-in access stay intact.','hint'));
 if(k==='platform')fields.append(el('p','Use a new line for each part of your headline. The announcement appears above the Feed.','hint'));
 for(const [id,title,type,max] of schema[k]){
  const label=el('label',title),input=controls[id]=el(type==='area'?'textarea':type==='select'?'select':'input');
  input.name=id;
  if(type==='select')for(const p of catalog.project)input.add(new Option(p.name+' · '+p.sub,p.id));
  if(input.tagName==='INPUT')input.type=type;
  if(max)input.maxLength=max;
  if(type==='checkbox')label.prepend(input);else label.append(input);
  if(type==='url')label.append(el('small','Paste a direct HTTPS image link. Use an image you have permission to publish.'));
  if(['title','heading','intro','inside','cta','art','date','feature'].includes(id))input.required=true;
  if(type==='date'){input.min='1900-01-01';input.max='2100-12-31'}
  input.disabled=history;fields.append(label);
 }
 function value(){
  const obj={};
  for(const [id] of schema[k]){
   const input=controls[id],v=input.type==='checkbox'?input.checked:input.value.trim();
   if(v!==(r.base[id]??(input.type==='checkbox'?false:'')))obj[id]=v;
  }
  return obj;
 }
 function fill(data){
  for(const [id,input] of Object.entries(controls)){
   if(input.type==='checkbox')input.checked=!!data[id];else input.value=data[id]??r.base[id]??'';
  }
  paint();
 }
 function paint(){
  const v={...r.base,...value()};preview.replaceChildren(el('span','PREVIEW','label'));
  function art(src,round=false){
   if(!src)return;
   const pic=el('img',null,round?'portrait':'');pic.alt='';pic.referrerPolicy='no-referrer';pic.src=src;
   pic.onerror=()=>pic.replaceWith(el('small','Image unavailable'));preview.append(pic);
  }
  if(k==='platform'){
   const p=catalog.project.find(p=>p.id===v.feature);
   preview.append(el('h2',v.heading),el('p',v.intro),el('b',v.cta));art(p?.image);
   preview.append(el('h3','Inside FM'),el('p',v.inside));if(v.banner)preview.append(el('h3','Feed'),el('p',v.banner));
  }else if(k==='artist'){art(fmPublishing.image(v.portrait)||r.fallback,true);preview.append(el('h2',r.name),el('p',v.bio))}
  else if(k==='project'){art(fmPublishing.image(v.art));preview.append(el('h2',v.title),el('p',r.sub),el('small',v.date))}
  else if(k==='listener'){
   if(!v.hidePhoto)art(r.image,true);
   preview.append(el('h2',r.name),el('small',r.sub),el('p',v.badge,'label'));
   if(!v.hideBio)preview.append(el('p',r.bio));
   preview.append(el('small',v.hideFeed?'Activity hidden':'Activity visible'),el('small',v.hideLinks?'Links hidden':'Links allowed'));
  }else preview.append(el('h2',r.name),el('small',r.when),el('p',r.sub),el('p',r.detail),el('strong',v.hidden?'Hidden from lists':'Visible in lists'));
 }
 const save=el('button',history?'Restore version':'Publish changes','primary'),actions=el('div',null,'actions');
 save.type='submit';actions.append(save);
 if(!history)actions.append(button('Reset to defaults',()=>{if(!busy){fill({});dirty=true;notice.textContent='Review defaults and publish to apply.'}}));
 fields.append(actions,notice);form.append(fields,preview);root.append(form);fill(start);
 form.oninput=()=>{dirty=true;notice.textContent='Unpublished changes';paint()};
 form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const content=history?start:value();
  if(Object.values(controls).some(i=>i.required&&!i.value.trim())){notice.textContent='Complete the required fields.';return}
  if(JSON.stringify(content)===JSON.stringify(saved)){notice.textContent='Already published.';return}
  if(!confirm(history?'Restore this version on the live site?':'Publish changes to '+r.name+' on TAPPED IN FM?'))return;
  busy=true;save.disabled=true;notice.textContent='Publishing…';
  for(const i of Object.values(controls))i.disabled=true;
  try{
   const src=content.art||content.portrait;
   if(src&&src!==(saved.art||saved.portrait)){
    if(!fmPublishing.image(src))throw Error('Use a direct HTTPS image URL.');
    const pic=new Image();pic.referrerPolicy='no-referrer';pic.src=src;
    await Promise.race([pic.decode(),new Promise((_,reject)=>setTimeout(reject,10000))]).catch(()=>{throw Error('The image could not load. Check the link.')});
   }
   const table=client.from('fm_content');
   const request=live?table.update({content}).eq('kind',k).eq('target',r.id).eq('revision',live.revision):table.insert({kind:k,target:r.id,content});
   const {data,error}=await request.select('revision').single();
   if(error||!data)throw Error(error?.code==='23505'||error?.code==='PGRST116'?'This record changed. Refresh and review the latest version.':'Could not publish. Check your connection and editor access.');
   dirty=false;sessionStorage.setItem('fm-editor-last',k+'|'+r.id);sessionStorage.setItem('fm-saved','1');location.reload();
  }catch(err){notice.textContent=err.message;busy=false;save.disabled=false;for(const i of Object.values(controls))i.disabled=history}
 };
}
init().catch(()=>gate('Could not load FM Admin. Check your connection and try again.'));
