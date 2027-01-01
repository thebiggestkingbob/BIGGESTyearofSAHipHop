'use strict';
const $=id=>document.getElementById(id);
function el(tag,text,cls){
 const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;
}
function button(name,click,cls){
 const b=el('button',name,cls);b.type='button';b.onclick=click;return b;
}
const tabs={overview:'Overview',audience:'Audience',sales:'Sales',marketing:'Marketing',submissions:'Submissions',reviews:'Reviews',transactions:'Transactions',prints:'Print shop',payments:'Payments',project:'Projects',artist:'Artists',listener:'Listeners',post:'Feed',platform:'Platform',team:'Admins',history:'History'};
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
  const link=el('a','Sign in on FM','primary');link.href='/?feed=1';link.target='_blank';link.rel='noopener';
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
 fmPublishing.appendProjects(await fmPublishing.additions());
 const [live,people,events,log]=await Promise.all([
  collect('fm_content','*','kind'),collect('fm_listeners','id,name,username,label:profile->>displayName,bio:profile->>bio,photo:profile->>photo','updated_at'),
  collect('fm_events','id,created_at,owner,item,verb,message:data->>message','created_at'),
  client.from('fm_content_log').select('kind,target,previous,published_at,revision').order('published_at',{ascending:false}).limit(100)
 ]);
 if(log.error)throw log.error;
 live.forEach(r=>records.set(key(r.kind,r.target),r));
 desk.prepare(events);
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
 catalog.musicComments=events.filter(e=>e.verb==='comment'&&e.message).map(e=>({id:e.id,author:e.owner,name:member(e.owner),sub:music.get(e.item)||e.item,detail:e.message,when:clock(e.created_at)}));
 catalog.history=log.data.map(r=>{
  const source=catalog[r.kind]?.find(x=>x.id===r.target);
  return {...r,id:r.revision,name:tabs[r.kind]+' · '+(source?.name||r.target),sub:new Date(r.published_at).toLocaleString('en-ZA'),source};
 });
 $('tabs').replaceChildren(...Object.entries(tabs).map(([k,title])=>button(title,()=>switchTab(k))));
 desk.navigation();
 $('search').oninput=drawList;$('reload').onclick=()=>{if(proceed()){dirty=false;location.reload()}};
 $('gate').hidden=true;$('studio').hidden=false;
 const last=sessionStorage.getItem('fm-editor-last')?.split('|')||[];
 const jump=location.hash.slice(1);
 switchTab(jump==='add'?'add':['promos','payments/promos'].includes(jump)?'promos':Object.hasOwn(tabs,jump)?jump:'overview',last[0]===jump?last[1]:null);
 if(sessionStorage.getItem('fm-saved')){message('Published. Refresh FM to see your changes.');sessionStorage.removeItem('fm-saved')}
}
function switchTab(k,id){
 if(!proceed())return;
 if(k==='add')return importPage();
 desk.changed(k);
 const parent=k==='promos'?'payments':k;
 dirty=false;kind=k;history.replaceState(null,'',k==='promos'?'#payments/promos':'#'+k);rows=catalog[k]||[];selected=rows.find(r=>r.id===id)||rows[0];
 message('');$('title').textContent=tabs[parent];$('search').value='';$('search').placeholder='Search '+tabs[parent].toLowerCase()+' ('+rows.length+')';
 $('library').hidden=k==='platform';
 [...$('tabs').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(Object.keys(tabs)[i]===parent)));
 $('paymentTabs')?.remove();
 $('workspace').inert=false;$('workspace').removeAttribute('aria-busy');
 if(desk.pages.includes(k)){$('library').hidden=true;desk.open(k);return}
 if(k==='project')$('title').append(button('+ Add project',()=>importPage(),'addProject'));
 if(k==='reviews'){
  const nav=el('nav');nav.id='paymentTabs';
  const projects=button('Submission reviews',()=>switchTab('reviews')),comments=button('Music comments',()=>{
   projects.setAttribute('aria-pressed','false');comments.setAttribute('aria-pressed','true');
   rows=catalog.musicComments;selected=rows[0];$('search').value='';$('search').placeholder='Search music comments';drawList();edit();
  });
  projects.setAttribute('aria-pressed','true');nav.append(projects,comments);$('status').before(nav);
 }
 if(['submissions','reviews','transactions'].includes(k)){loadOrders(k,id);return}
 if(parent==='payments'){
  const nav=el('nav');nav.id='paymentTabs';nav.setAttribute('aria-label','Payment settings');
  for(const [page,label] of [['payments','EFT and Yoco'],['promos','Promo codes']]){
   const b=button(label,()=>{if(kind!==page)switchTab(page)});
   b.setAttribute('aria-pressed',String(page===k));nav.append(b);
  }
  $('status').before(nav);
  $('library').hidden=true;billingTab(k);return;
 }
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
 if(['submissions','reviews','transactions'].includes(kind))return orderDetails(root,selected);
 if(kind==='listener')desk.listenerStats(root,selected.id);
 if(['project','artist'].includes(kind))desk.musicStats(root,kind,selected.id);
 const history=kind==='history',k=history?selected.kind:kind,r=history?selected.source:selected;
 if(!r)return root.append(el('p','This record is no longer available.'));
 const live=records.get(key(k,r.id)),saved=live?.content||{},start=history?selected.previous:saved;
 const form=el('form'),fields=el('div'),preview=el('div',null,'preview'),notice=el('p'),controls={};
 notice.role='status';
 fields.append(el('h2',r.name));
 if(['project','artist'].includes(k)&&window.parent!==window)fields.append(button('View on FM',()=>{if(proceed())parent.fmExit(k,r.id)},'go'));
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
   dirty=false;sessionStorage.setItem('fm-editor-last',k+'|'+r.id);sessionStorage.setItem('fm-saved','1');window.history.replaceState(null,'','#'+k);location.reload();
  }catch(err){notice.textContent=err.message;busy=false;save.disabled=false;for(const i of Object.values(controls))i.disabled=history}
 };
}
init().catch(()=>gate('Could not load FM Admin. Check your connection and try again.'));

function billingTab(section){
 const root=$('workspace'),promos=section==='promos',nav=$('paymentTabs');
 const fn=promos?'fm_promotions':'fm_eft_admin';
 // A tab can be left and reopened while the first request is in flight.
 const currentPage=()=>nav.isConnected&&kind===section;
 let pending=false;
 async function request(op,p={}){
  if(pending||!currentPage())return;
  pending=true;
  const read=op==='list',controller=new AbortController();
  let timer;
  try{
   if(read)root.replaceChildren(el('p','Loading…'));
   else{root.inert=true;message('Saving…')}
   root.setAttribute('aria-busy','true');
   const deadline=new Promise((_,reject)=>{
    timer=setTimeout(()=>{reject(new Error('timeout'));controller.abort()},12000);
   });
   // Supabase RPC returns a thenable query builder, not a native Promise.
   const query=client.rpc(fn,{op,p});
   query.abortSignal?.(controller.signal);
   const {data,error}=await Promise.race([query,deadline]);
   if(!currentPage())return;
   if(error)throw error;
   if(!Array.isArray(promos?data:data?.orders))throw new Error('Unexpected response');
   paint(data);
   dirty=false;
   message(({issue:'Promo code issued.',confirm:'Transfer confirmed. Submission released for review.',save:'EFT settings saved.',disable:'EFT disabled for new orders.',toggle:'Code updated.'})[op]||'');
  }catch(error){
   if(!currentPage())return;
   if(read){
    message(controller.signal.aborted?'The request timed out. Try again or open another tab.':'Could not load this section. Check your connection and retry.');
    root.replaceChildren(button('Retry',()=>request('list'),'primary'));
   }else{
    message(error?.code==='23505'?'That code already exists.':error?.message==='expired'?'Choose today or a later expiry.':'Could not confirm the change. Refresh to check before trying again.');
   }
   $('status').scrollIntoView({block:'nearest'});
  }finally{
   clearTimeout(timer);pending=false;
   if(currentPage()){root.inert=false;root.removeAttribute('aria-busy')}
  }
 }
 function paint(data){
  const form=el('form'),left=el('section'),right=el('section',null,'billingList');
  root.replaceChildren(form);form.append(left,right);
  const fields={};
  function field(name,title,type='text',initial='',props={}){
   const label=el('label',title),input=fields[name]=el(type==='select'?'select':'input');
   if(type==='select')for(const item of ['Current','Business','Cheque','Savings'])input.add(new Option(item,item));
   else input.type=type;
   Object.assign(input,{name,required:true,autocomplete:'off'},props);
   if(type==='checkbox'){input.checked=!!initial;label.prepend(input)}
   else{input.value=initial;label.append(input)}
   left.append(label);return input;
  }
  const submit=el('button',promos?'Issue code':'Save EFT settings','primary');submit.type='submit';
  if(promos){
   left.append(el('h2','Issue a promo code'),el('p','Applies to the submission total after launch pricing. Use 100% to cover the full fee.','hint'));
   const generate=()=>'FM-'+crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
   const code=field('code','Code','text',generate(),{pattern:'[A-Za-z0-9][A-Za-z0-9\\x2D]{3,31}',maxLength:32});
   code.oninput=()=>code.value=code.value.toUpperCase();
   field('percent','Discount (%)','number',100,{min:1,max:100});
   field('uses','Maximum submissions','number',1,{min:1,max:100000});
   field('expires','Last valid day in South Africa (optional)','date','',{required:false});
   left.append(submit,el('small','Pending orders reserve a use. Pausing a code stops new orders. Existing discounts stay in place.'));
   right.append(el('h2','Issued codes'));
   if(!data.length)right.append(el('p','No codes issued yet.'));
   for(const c of data){
    const card=el('article'),expired=c.expires_at&&Date.parse(c.expires_at)<=Date.now();
    const status=expired?'Expired':!c.active?'Paused':c.used>=c.max_uses?'Limit reached':'Active';
    card.append(el('h3',c.code),el('strong',c.percent_off+'% off · '+status),el('small',c.used+' of '+c.max_uses+' used · '+c.reserved+' pending'));
    if(c.expires_at)card.append(el('small','Valid through '+new Date(Date.parse(c.expires_at)-1).toLocaleDateString('en-ZA',{timeZone:'Africa/Johannesburg'})));
    const copy=button('Copy code',async()=>{try{await navigator.clipboard.writeText(c.code);copy.textContent='Copied'}catch{message('Select the code to copy it.')}});
    card.append(copy);
    if(!expired)card.append(button(c.active?'Pause':'Activate',()=>{if(proceed())request('toggle',{code:c.code,active:!c.active})}));
    right.append(card);
   }
  }else{
   const bank=data.bank||{};
   left.append(el('h2',bank.enabled?'EFT is on':'EFT is off'),el('p','Only enter the business account details customers need to make a transfer. Existing orders keep their original instructions.','hint'));
   field('bank','Bank','text',bank.bank,{minLength:2,maxLength:80});
   field('holder','Account holder','text',bank.holder,{minLength:2,maxLength:100});
   field('account','Account number','text',bank.account,{pattern:'[0-9]{5,20}',inputMode:'numeric'});
   field('branch','Branch code','text',bank.branch,{pattern:'[0-9]{6}',inputMode:'numeric'});
   field('type','Account type','select',bank.type||'Business');
   field('enabled','Offer manual EFT at checkout','checkbox',bank.enabled,{required:false});
   left.append(submit);
   if(bank.enabled)left.append(button('Turn off new EFT orders',()=>{if(proceed())request('disable')}));
   left.append(el('h3','Yoco notifications'),el('small',data.hook?'Webhook registered.':'Automatic setup runs at the next card checkout or scheduled check.'));
   if(!data.hook)left.append(button('Connect notifications',async()=>{
    try{
     const token=(await client.auth.getSession()).data.session?.access_token;
     const res=await fetch('/api/submissions',{method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'notifications'})});
     if(!(await res.json()).ready)throw Error();if(currentPage())message('Yoco notifications connected.');
    }catch{if(currentPage())message('Could not connect notifications. Payment checks remain available.')}
   }));
   right.append(el('h2','Bank transfers'),el('p','Match the reference and exact amount to cleared funds in your bank account. A screenshot alone is not confirmation.','hint'));
   if(!data.orders.length)right.append(el('p','No transfers yet.'));
   for(const o of data.orders){
    const card=el('article');
    card.append(el('h3',o.eft_ref),el('strong','R'+o.amount+' · '+(o.withdrawn?'Withdrawn':o.phase==='paid'?'Confirmed':'Awaiting funds')),el('small',o.titles),el('small','Account ending '+o.ending+' · '+new Date(o.created_at).toLocaleString('en-ZA')));
    if(!o.withdrawn&&o.phase==='pending')card.append(button('Confirm transfer',()=>{
     if(!proceed())return;
     if(prompt('After verifying R'+o.amount+' has cleared, enter the bank statement reference to confirm this transfer.')?.trim().toUpperCase()===o.eft_ref)request('confirm',{ref:o.eft_ref,amount:o.amount,revision:o.revision});
     else message('Transfer not confirmed.');
    }));
    right.append(card);
   }
  }
  form.oninput=()=>dirty=true;
  form.onsubmit=e=>{
   e.preventDefault();const values=Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,i.type==='checkbox'?i.checked:i.value.trim()]));
   if(confirm(promos?'Issue '+values.code+' for '+values.percent+'% off, up to '+values.uses+' submissions?':values.enabled?'Publish these banking details for new EFT orders?':'Save these details with EFT switched off?'))request(promos?'issue':'save',values);
  };
 }
 request('list');
}

const clock=v=>v?new Date(v).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'})+' SAST':'';
function member(id){const p=catalog.listener.find(x=>x.id===id);return p?p.name+' '+p.sub:'Former listener'}
async function loadOrders(k,id){
 const target=el('p','Loading…');$('workspace').replaceChildren(target);$('list').replaceChildren();
 const all=[];
 try{
  for(;;){
   const {data,error}=await client.rpc('fm_editor_orders',{page_start:all.length}).abortSignal(AbortSignal.timeout(15000));
   if(!target.isConnected)return;
   if(error||!Array.isArray(data))throw Error();
   all.push(...data);if(data.length<100)break;
  }
  const cleared=await desk.cleared(k,all,target);
  if(!target.isConnected)return;
  rows=all.filter(o=>k==='transactions'?o.amount>0&&cleared.has(o.id)===desk.archived:k==='reviews'?!o.withdrawn&&o.projects.some(t=>t.status!=='Payment pending'):!o.withdrawn).map(o=>{
   const status=[o.withdrawn?'Withdrawn':'',o.phase==='paid'?'Paid':o.phase==='free'?'Free':o.gateway_state||'Pending'].filter(Boolean).join(' · ');
   const method=o.eft_ref?'EFT':o.amount?'Yoco':'Free';
   return {...o,name:member(o.owner_id),method,status,detail:method+' · R'+o.amount+' · '+status+' · '+o.projects.map(t=>t.title).join(', '),sub:[o.id,o.eft_ref,o.checkout_ref,...o.projects.flatMap(t=>[t.title,t.artist,t.status])].join(' ')};
  });
  $('search').placeholder='Search '+tabs[k].toLowerCase()+' ('+rows.length+')';
  selected=rows.find(x=>x.id===id)||rows[0];drawList();edit();
 }catch{target.textContent='Unable to load orders. Refresh to retry.'}
}
function orderDetails(root,r){
 if(r.author){
  root.append(el('small',r.when,'label'),el('h2',r.name),el('strong',r.sub),el('p',r.detail),button('View listener',()=>switchTab('listener',r.author)));return;
 }
 const card=el('article',null,'orderDetails');
 card.append(el('small',clock(r.created_at),'label'),el('h2',r.name),el('strong',r.method+' · R'+r.amount+' · '+r.status),el('p','Order '+r.id));
 if(r.discount)card.append(el('p',r.promo_code+' · R'+r.discount+' off'));
 if(r.eft_ref||r.checkout_ref)card.append(el('p',r.method+' reference '+(r.eft_ref||r.checkout_ref)));
 if(r.paid_at)card.append(el('p','Paid '+clock(r.paid_at)+(r.confirmed_by?' · '+member(r.confirmed_by):'')));
 else if(r.checked_at)card.append(el('small','Checked '+clock(r.checked_at)));
 if(r.gateway_state==='processing')card.append(el('p','Yoco has not confirmed settlement. Do not collect a second payment.'));
 if(catalog.listener.some(x=>x.id===r.owner_id))card.append(button('View listener',()=>switchTab('listener',r.owner_id)));
 if(kind==='transactions')desk.clearButton(card,r);
 for(const t of r.projects){
  const line=el('section'),link=el('a','Open on Spotify');
  link.href='https://open.spotify.com/album/'+t.spotify_id;link.target='_blank';link.rel='noopener';
  line.append(el('h3',t.title),el('p',t.artist+' · '+t.year),el('strong',t.status),link);
  if(t.reviewer)line.append(el('small','Published by '+member(t.reviewer)+' · '+clock(t.reviewed_at)));
  if(!r.withdrawn&&['Received','Approved','In review'].includes(t.status))line.append(button('Review & publish',()=>importPage(t.spotify_id),'primary'));
  card.append(line);
 }
 root.append(card);
}
function importPage(id){
 if(!proceed())return;
 desk.changed('project');dirty=false;kind='add';history.replaceState(null,'','#add');$('paymentTabs')?.remove();$('library').hidden=true;
 $('title').textContent='Add project';message('');
 [...$('tabs').children].forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.key==='project')));
 const root=$('workspace'),form=el('form'),fields=el('div'),side=el('div',null,'preview'),link=el('input'),status=el('p'),submit=el('button','Preview project','primary');
 root.inert=false;root.removeAttribute('aria-busy');link.type='url';link.required=true;link.placeholder='https://open.spotify.com/album/…';link.setAttribute('aria-label','Spotify album or EP link');
 if(id)link.value='https://open.spotify.com/album/'+id;
 status.role='status';fields.append(el('h2','Spotify album or EP'),el('p','Publish directly to FM. No submission fee.'),link,submit,status);
 side.append(el('small','Paste a link to review the credits and tracklist.'));
 form.append(fields,side);root.replaceChildren(form);
 let version=0;
 link.oninput=()=>{version++;side.replaceChildren();submit.disabled=false;status.textContent=''};
 form.onsubmit=async e=>{
  e.preventDefault();const v=++version;
  const sid=link.value.trim().match(/^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?album\/([A-Za-z0-9]{22})(?:[/?#]|$)/)?.[1];
  if(!sid){status.textContent='Paste a Spotify album or EP link.';return}
  if(RELEASES.some(r=>r.spotify===sid)){status.textContent='This project is already in the catalogue.';return}
  submit.disabled=true;side.replaceChildren();status.textContent='Loading tracks…';
  try{
   const token=(await client.auth.getSession()).data.session?.access_token;
   const res=await fetch('/api/project-import',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id:sid}),signal:AbortSignal.timeout(16000)});
   const {album,songs,error}=await res.json();if(v!==version||!form.isConnected)return;
   if(!res.ok)throw Error(({single:'Singles are excluded.',future:'Choose a release through 2027.',listed:'Already listed.'})[error]||'Spotify could not load the tracklist. Try again.');
   const img=el('img');img.src=album.art;img.alt=album.title;
   const date=el('input'),credits=el('input'),publish=button('Publish project',async()=>{
    if(!date.value||!date.checkValidity()||!credits.value.trim()){status.textContent='Check the artist and release date.';return}
    const artists=credits.value.split(';').map(a=>a.trim()).filter(Boolean);
    if(!artists.length)return;
    if(busy)return;busy=publish.disabled=link.disabled=submit.disabled=true;status.textContent='Publishing…';
    try{
     const result=await client.rpc('fm_add_project',{album:{...album,date:date.value,artists},songs});
     if(result.error)throw result.error;
     dirty=false;location.hash='project';sessionStorage.setItem('fm-editor-last','project|'+album.key);sessionStorage.setItem('fm-saved','1');location.reload();
    }catch(err){status.textContent=err.code==='23505'?'Already published. Refresh the catalogue.':err.message==='unresolved submission'?'This submission has an unresolved payment or review.':'Could not verify publication. Refresh Projects before retrying.'}
    finally{busy=publish.disabled=link.disabled=submit.disabled=false}
   },'primary');
   date.type='date';date.max='2027-12-31';date.min='1900-01-01';date.required=true;date.value=album.date;credits.value=album.artists.join('; ');
   const artistLabel=el('label','Artists · separate with semicolons'),dateLabel=el('label','Release date');artistLabel.append(credits);dateLabel.append(date);
   side.append(img,el('h2',album.title),artistLabel,dateLabel,el('strong',songs.length+' tracks'));
   songs.forEach(([title,duration,,artist],i)=>side.append(el('small',(i+1)+'. '+title+' · '+artist+' · '+duration)));
   side.append(publish);status.textContent='Check the release and tracks before publishing.';
  }catch(err){if(v===version)status.textContent=err.message||'Could not import. Try again.'}
  finally{if(v===version)submit.disabled=false}
 };
 if(id)form.requestSubmit();
}

