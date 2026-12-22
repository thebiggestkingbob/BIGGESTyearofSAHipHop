'use strict';
const desk=(()=>{
 const embedded=parent!==window&&parent.location.origin===location.origin;
 const pages=['overview','sales','marketing','audience','prints','team'];
 const group={overview:'Insights',submissions:'Operations',project:'Publishing',team:'Access'};
 const paths={
  overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  audience:'M3 20V9h4v11zM10 20V4h4v16zM17 20v-8h4v8z',
  sales:'M3 6h18v13H3zM3 10h18M6 15h4',
  marketing:'M3 9h5l12-5v16L8 15H3zM8 9v6M5 15l1 6h4l-1-5',
  submissions:'M3 13l3-9h12l3 9v7H3zM3 13h6l1 3h4l1-3h6',
  reviews:'M5 3h14v18H5zM8 9h7M8 14l3 3 5-5',
  transactions:'M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6M9 12h6',
  prints:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h1',
  payments:'M20 8V5H3v15h17v-4M3 8h18v8h-7v-5h7M17 13.5h.3',
  project:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  artist:'M7 12V7a5 5 0 0 1 10 0v5a5 5 0 0 1-10 0M4 12a8 8 0 0 0 16 0M12 20v2',
  listener:'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 20a7 6 0 0 1 14 0M17 4q6 3 0 8M18 15q3 1 3 5',
  post:'M3 4h18v13H9l-6 4zM7 9h10M7 12h6',
  platform:'M3 4h18v16H3zM3 9h18M10 9v11',
  team:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-5',
  history:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l4 2',
  rail:'M3 4h18v16H3zM15 4v16',refresh:'M20 10a8 8 0 1 0 0 5M20 5v5h-5'
 };
 const ns='http://www.w3.org/2000/svg';
 function svg(tag,attrs){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n}
 function icon(k){
  const n=svg('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true});
  n.append(svg('path',{d:paths[k]}));return n;
 }
 function box(cls,...children){const n=el('div',null,cls);n.append(...children);return n}
 const text=(s,c)=>el('span',s,c),small=s=>el('small',s),title=s=>el('h2',s);
 const go=(s,k,id)=>button(s,()=>switchTab(k,id),'go');
 const num=n=>n.toLocaleString('en-ZA'),rand=n=>'R'+num(n);
 let events=[],summary,orders=[],days=1,metric=0,archived=false;
 const tracks=new Map(),projects=new Map(),day=86400000,offset=7200000;
 const dayOf=t=>Math.floor((Date.parse(t)+offset)/day);
 const label=d=>new Date(d*day).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
 function prepare(data){
  events=data.filter(e=>!['removed','unliked'].includes(e.verb));
  for(const r of RELEASES){
   projects.set(r.spotify,r);
   for(const [song,,id,artist] of TRACKLISTS[r.key])tracks.set(id,{song,artist,r});
  }
 }
 function navigation(){
  if(embedded){
   document.body.classList.add('embedded');
   window.safeToLeave=proceed;
   document.body.classList.toggle('night',parent.document.body.classList.contains('dark')||parent.document.documentElement.classList.contains('dark'));
  }
  const toggle=$('railToggle'),compact=matchMedia('(max-width:800px)');
  const set=collapsed=>{
   document.body.classList.toggle('mini',collapsed);
   toggle.setAttribute('aria-expanded',String(!collapsed));
   toggle.title=collapsed?'Show pages':'Collapse pages';toggle.setAttribute('aria-label',toggle.title);
  };
  toggle.replaceChildren(icon('rail'),text('Pages'));toggle.onclick=()=>{
   const collapsed=!document.body.classList.contains('mini');set(collapsed);
   if(!compact.matches)localStorage.setItem('fm-nav',collapsed?'mini':'open');
  };
  const reset=()=>set(compact.matches||localStorage.getItem('fm-nav')==='mini');reset();compact.addEventListener('change',reset);
  const reload=$('reload');reload.replaceChildren(icon('refresh'));reload.title='Refresh';reload.setAttribute('aria-label','Refresh');
  [...$('tabs').children].forEach((b,i)=>{
   const k=Object.keys(tabs)[i];b.dataset.key=k;b.title=tabs[k];b.setAttribute('aria-label',tabs[k]);
   b.replaceChildren(icon(k),text(tabs[k]));if(group[k])b.dataset.group=group[k];
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(compact.matches&&!document.body.classList.contains('mini'))set(true);else if(embedded&&proceed())parent.fmExit()}});
  document.addEventListener('click',e=>{if(compact.matches&&!$('rail').contains(e.target))set(true)});
  if(embedded)$('gate').before(button('Back to profile',()=>{if(proceed())parent.fmExit()},'returnFM'));
 }
 function changed(k){
  if(k!==kind)metric=0;
  if(k!=='transactions')archived=false;
  document.body.dataset.page=k;
  if(innerWidth<=800){document.body.classList.add('mini');$('railToggle').setAttribute('aria-expanded','false');$('railToggle').setAttribute('aria-label','Show pages')}
  window.scrollTo(0,0);
 }
 async function rpc(op,p={}){
  const {data,error}=await client.rpc('fm_console',{op,p}).abortSignal(AbortSignal.timeout(15000));
  if(error)throw error;return data;
 }
 async function orderList(){
  const a=[];
  for(;;){
   const {data,error}=await client.rpc('fm_editor_orders',{page_start:a.length}).abortSignal(AbortSignal.timeout(15000));
   if(error||!Array.isArray(data))throw Error();
   a.push(...data);if(data.length<100)return a;
  }
 }
 async function cleared(k,all,target){
  if(k!=='transactions')return new Set();
  const info=await rpc('summary'),list=new Set(info.cleared);
  if(!target.isConnected)return list;
  const nav=el('nav');nav.id='paymentTabs';
  for(const [v,l] of [[false,'Transactions'],[true,'Archive · '+list.size]]){
   const b=button(l,()=>{archived=v;switchTab(k)});b.setAttribute('aria-pressed',String(v===archived));nav.append(b);
  }
  $('status').before(nav);return list;
 }
 function clearButton(card,r){
  if(r.phase!=='pending'||!r.withdrawn&&!['expired','failed','declined','cancelled','canceled','reversed'].includes(r.gateway_state))return;
  const b=button(archived?'Restore transaction':'Clear from list',async()=>{
   if(!archived&&!confirm('Move this attempt to the archive? Payment checks keep running and any later payment will reappear.'))return;
   b.disabled=true;
   try{await rpc(archived?'restore':'clear',{id:r.id});if(b.isConnected)switchTab('transactions')}
   catch{b.disabled=false;message('Check the latest payment status and retry.')}
  },'go');card.append(b);
 }
 async function open(k){
  const root=box('dashboard',el('p','Loading…'));$('workspace').replaceChildren(root);
  try{
   const [info,all]=await Promise.all([rpc('summary'),pages.slice(0,4).includes(k)?orderList():[]]);
   if(!root.isConnected)return;
   summary=info;orders=all;
   if(k==='team')return await team(root);
   if(k==='prints')return prints(root);
   dashboard(root,k);
  }catch(e){if(root.isConnected)root.replaceChildren(el('p','Unable to load this section.'),button('Retry',()=>open(k),'primary'))}
 }
 function section(name,action){
  const b=box('surface');b.append(box('sectionHead',title(name),...(action?[action]:[])));return b;
 }
 function tabsBar(options,active,fn){
  const bar=box('choices');
  options.forEach(([v,s])=>{const b=button(s,()=>fn(v));b.setAttribute('aria-pressed',String(active===v));bar.append(b)});return bar;
 }
 function image(url,name){
  const fallback=text(name.slice(0,1).toUpperCase(),'initial');
  if(!url)return fallback;
  const i=el('img');i.src=url;i.alt='';i.loading='lazy';i.onerror=()=>i.replaceWith(fallback);return i;
 }
 const person=id=>catalog.listener.find(p=>p.id===id);
 function row(name,sub,right,fn,img,ratio){
  const b=fn?button('',fn,'line'):box('line');
  if(img!==undefined)b.append(image(img,name));
  b.append(box('lineText',el('b',name),small(sub)),el('strong',right));
  if(ratio){const bar=box('miniBar');bar.style.width=ratio*100+'%';b.append(bar)}
  return b;
 }
 function groupBy(items,key){
  const map=new Map();
  for(const v of items){const k=key(v);if(k){if(!map.has(k))map.set(k,[]);map.get(k).push(v)}}
  return [...map.entries()].sort((a,b)=>b[1].length-a[1].length);
 }
 function musicStats(root,k,id){
  const list=RELEASES.filter(r=>k==='artist'?r.artists.includes(id):r.key===id);
  const ids=new Set(list.flatMap(r=>['album:'+r.spotify,...TRACKLISTS[r.key].map(x=>x[2])]));
  const items=events.filter(e=>ids.has(e.item)),plays=items.filter(x=>x.verb==='played');
  const bar=box('personStats');
  for(const [s,n] of [['Plays',plays.length],['Listeners',new Set(plays.map(x=>x.owner)).size],['Likes',items.filter(e=>e.verb==='liked').length],['Shares',items.filter(e=>e.verb==='shared').length],['Comments',items.filter(e=>e.verb==='comment').length]])bar.append(box('',el('strong',num(n)),small(s)));
  root.append(el('h3',k==='artist'?'Credited projects · All time':'Project and tracks · All time','miniTitle'),bar);
 }
 function listenerStats(root,id){
  const items=events.filter(e=>e.owner===id),plays=items.filter(e=>e.verb==='played');
  const bar=box('personStats');
  for(const [s,n] of [['Plays',plays.length],['Songs',new Set(plays.map(x=>x.item)).size],['Likes',items.filter(e=>e.verb==='liked').length],['Comments',items.filter(e=>e.verb==='comment').length]])bar.append(box('',el('strong',num(n)),small(s)));
  if(embedded)bar.append(button('View profile',()=>{if(proceed())parent.fmExit('listener',id)},'go'));
  root.append(bar);
 }
 function dashboard(root,k){
  const hourly=days===1,unit=hourly?3600000:day,today=Math.floor((Date.now()+offset)/unit);
  const stamp=t=>Math.floor((Date.parse(t)+offset)/unit);
  const caption=t=>hourly?String(t%24).padStart(2,'0')+'h':label(t);

  const sales=k==='sales',audience=k==='audience',marketing=k==='marketing';
  const ledger=[...orders.map(o=>({...o,type:'Submission'})),...summary.prints.map(o=>({...o,type:o.sku.split(' ')[0]}))];
  const facts=[
   ...events.map(e=>({at:stamp(e.created_at),type:e.verb,who:e.owner,e})),
   ...summary.joins.map(e=>({at:stamp(e.at),type:'join',who:e.id})),
   ...ledger.filter(o=>o.paid_at).map(o=>({at:stamp(o.paid_at),type:'paid',amount:o.amount,o})),
   ...orders.map(o=>({at:stamp(o.created_at),type:'order',o})),
   ...summary.prints.map(o=>({at:stamp(o.created_at),type:'print',o}))
  ];
  const first=hourly?today-23:days?today-days+1:facts.reduce((n,e)=>Math.min(n,e.at),today),span=today-first+1;
  const current=facts.filter(e=>e.at>=first&&e.at<=today),prev=facts.filter(e=>e.at>=first-span&&e.at<first);
  const active=current.filter(x=>x.e).map(x=>x.e),plays=active.filter(e=>e.verb==='played');
  const paid=current.filter(x=>x.type==='paid').map(x=>x.o);
  const amount=a=>a.reduce((s,x)=>s+x.amount,0);
  const unique=a=>new Set(a.map(e=>e.who)).size;
  const measures={
   plays:['Plays','played'],people:['Listeners','played',unique],new:['Sign-ups','join'],likes:['Music likes','liked'],
   comments:['Comments','comment'],shares:['Shares','shared'],fans:['Artist favourites','favourite'],
   revenue:['Confirmed sales','paid',amount,rand],buyers:['Paid orders','paid'],requests:['Print requests','print'],
   projects:['Projects submitted','order',a=>a.reduce((s,x)=>s+(x.o.withdrawn?0:x.o.projects.length),0)],
   songs:['Unique songs','played',a=>new Set(a.map(e=>e.e.item)).size],
   orders:['Submission orders','order'],discount:['Promo savings','order',a=>a.reduce((s,x)=>s+(x.o.withdrawn?0:x.o.discount||0),0),rand]
  };
  const keys=sales?['revenue','buyers','orders','requests']:audience?['people','new','plays','songs']:marketing?['shares','likes','comments','fans']:['plays','people','projects','revenue'];
  const choices=tabsBar([[1,'24H'],[7,'7D'],[30,'30D'],[90,'90D'],[0,'All']],days,v=>{days=v;dashboard(root,k)});
  const period=box('period',text((hourly?label(Math.floor(first/24))+' '+caption(first)+' – '+label(Math.floor(today/24))+' '+caption(today):label(first)+' – '+label(today)+' '+new Date(today*day).getUTCFullYear())+' · SAST'),choices);
  const stats=box('kpis'),chart=section(''),side=section(''),pair=box('pair',chart,side);
  root.replaceChildren(period,stats,pair);
  const width=Math.ceil(span/90),buckets=Math.ceil(span/width);
  function bucket(a,start){
   const bins=Array.from({length:buckets},()=>[]);
   a.forEach(e=>bins[Math.floor((e.at-start)/width)].push(e));return bins;
  }
  const nowBins=bucket(current,first),oldBins=bucket(prev,first-span);
  keys.forEach((key,i)=>{
   const [name,type,calc=a=>a.length,format=num]=measures[key],value=a=>calc(a.filter(e=>e.type===type));
   const n=value(current),old=value(prev),vs=old?Math.round((n-old)*100/old):null;
   const data=nowBins.map(value),before=oldBins.map(value);
   const b=button('',()=>{metric=i;dashboard(root,k)},'kpi');b.setAttribute('aria-pressed',String(i===metric));
   b.append(text(name),el('strong',format(n)),small(days?(vs===null?'Prior period · 0':(vs>0?'+':'')+vs+'% vs prior'):'All time'),spark(data));
   if(format(n).length>6)b.classList.add('wideNumber');stats.append(b);
   if(i===metric)graph(chart,name,data,before,first,width,format,days>0,caption);
  });
  const byPerson=groupBy(plays,e=>e.owner);
  const top=groupBy(plays,e=>tracks.get(e.item)?.r);
  const titleFor=r=>catalog.project.find(p=>p.id===r.key);
  function musicList(b,results,unit){
   if(!results.length)b.append(small('No '+unit+' in this period.'));
   results.slice(0,5).forEach(([r,items])=>{
    const p=titleFor(r);b.append(row(p.name,p.sub,num(items.length),()=>switchTab('project',p.id),p.image,items.length/results[0][1].length));
   });
  }
  const lower=box('pair lower');root.append(lower);
  if(sales){
   const totals=['Submission','Poster','Canvas'].map(t=>[t==='Submission'?'Music submissions':t+'s',amount(paid.filter(x=>x.type===t))]);
   donut(side,'Revenue mix',totals,rand);
   const recent=section('Confirmed payments',go('Transactions','transactions'));
   for(const x of paid.sort((a,b)=>Date.parse(b.paid_at)-Date.parse(a.paid_at)).slice(0,8))recent.append(row(x.sku||x.projects.map(p=>p.title).join(', '),label(dayOf(x.paid_at))+' · '+(x.sku?'Manual':x.eft_ref?'EFT':'Yoco'),rand(x.amount),()=>switchTab(x.sku?'prints':'transactions',x.id)));
   if(!paid.length)recent.append(small('No confirmed payments in this period.'));
   const flow=section('Submission orders',go('Review','submissions'));
   const list=current.filter(e=>e.type==='order').map(x=>x.o);
   for(const [s,test] of [['Paid',x=>x.phase==='paid'],['Free',x=>x.phase==='free'&&!x.withdrawn],['Outstanding',x=>x.phase==='pending'&&!x.withdrawn&&!summary.cleared.includes(x.id)],['Withdrawn or archived',x=>x.phase!=='paid'&&(x.withdrawn||summary.cleared.includes(x.id))]])flow.append(row(s,'',num(list.filter(test).length)));
   flow.append(small('Orders by creation date. Sales use the payment date and exclude unconfirmed transfers.'));
   lower.append(recent,flow);
  }else if(marketing){
   donut(side,'Engagement',[['Likes','liked'],['Comments','comment'],['Shares','shared'],['Favourites','favourite']].map(([s,v])=>[s,active.filter(e=>e.verb===v).length]));
   const reach=section('Most shared projects',go('Edit Feed banner','platform'));
   musicList(reach,groupBy(active.filter(x=>x.verb==='shared'),e=>tracks.get(e.item)?.r||projects.get(e.item.replace(/^album:/,''))),'shares');
   const campaigns=section('Promo performance',go('Promo codes','promos'));
   const promoted=current.filter(x=>x.type==='order'&&x.o.promo_code&&!x.o.withdrawn).map(x=>x.o);
   for(const [code,list] of groupBy(promoted,x=>x.promo_code)){
    const complete=list.filter(o=>o.phase!=='pending');
    campaigns.append(row(code,complete.length+' completed of '+list.length+' orders · '+rand(complete.reduce((s,o)=>s+o.discount,0))+' saved',rand(amount(complete)),()=>switchTab('promos')));
   }
   if(!promoted.length)campaigns.append(small('No promo orders in this period. Create a code under Payments to track redemptions.'));
   lower.append(reach,campaigns);
  }else if(audience){
   const joined=new Set(current.filter(x=>x.type==='join').map(x=>x.who));
   const n=byPerson.filter(([id])=>joined.has(id)).length;
   donut(side,'Listening accounts',[['New accounts',n],['Earlier accounts',byPerson.length-n]]);
   const people=section('Listener activity',go('All profiles','listener'));
   const search=el('input'),results=box('results');search.type='search';search.placeholder='Find a listener';search.setAttribute('aria-label','Find a listener');
   const segments=[['all','Everyone'],['repeat','Repeat'],['quiet','No plays']];
   let segment='all';
   const totals=new Map(byPerson),list=catalog.listener.slice().sort((a,b)=>(totals.get(b.id)?.length||0)-(totals.get(a.id)?.length||0));
   function filter(){
    const switcher=tabsBar(segments,segment,k=>{segment=k;filter()});
    results.replaceChildren(switcher);
    for(const p of list){
     const a=totals.get(p.id)||[],visits=new Set(a.map(e=>dayOf(e.created_at))).size;
     if(segment==='repeat'&&visits<2||segment==='quiet'&&a.length||!(p.name+p.sub).toLowerCase().includes(search.value.toLowerCase().trim()))continue;
     results.append(row(p.name,p.sub+' · '+visits+' listening days',num(a.length)+' plays',()=>switchTab('listener',p.id),p.image));
    }
    if(!results.querySelector('.line'))results.append(small('No matching listeners.'));
   }
   search.oninput=filter;people.append(search,results);filter();
   const favourites=section('Top projects by plays',go('Projects','project'));musicList(favourites,top,'plays');lower.append(people,favourites);
  }else{
   side.querySelector('h2').textContent='Top projects';
   side.querySelector('.sectionHead').append(go('All projects','project'));
   musicList(side,top,'plays');
   const pulse=section('Most Tapped In',go('Audience','audience'));
   for(const [id,list] of byPerson.slice(0,5)){
    const p=person(id);if(p)pulse.append(row(p.name,p.sub,num(list.length)+' plays',()=>switchTab('listener',id),p.image));
   }
   if(!byPerson.length)pulse.append(small('No listening activity in this period.'));
   const work=section('Needs attention');
   for(const [name,n,page] of [['Ready for review',orders.filter(o=>!o.withdrawn).flatMap(x=>x.projects).filter(t=>['Received','In review','Approved'].includes(t.status)).length,'reviews'],['Transfers to confirm',orders.filter(o=>o.eft_ref&&o.phase==='pending'&&!o.withdrawn).length,'payments'],['Print requests',summary.prints.filter(x=>x.status==='Requested').length,'prints'],['Prints to fulfil',summary.prints.filter(x=>['Paid','Printing','Dispatched'].includes(x.status)).length,'prints']])work.append(row(name,'',num(n),()=>switchTab(page)));
   work.append(go('Add project','add'));
   lower.append(pulse,work);
  }
  const factsBar=box('facts');
  for(const [s,n,page] of [['Accounts',catalog.listener.length,'listener'],['Artists',catalog.artist.length,'artist'],['Projects',projects.size,'project'],['Tracks',tracks.size,'project'],['Post likes',summary.reactions.likes,'post'],['Replies',summary.reactions.replies,'post'],['Votes',summary.reactions.votes,'post']]){
   const b=button('',()=>switchTab(page));b.append(el('strong',num(n)),small(s));factsBar.append(b);
  }
  root.append(el('h3','Platform totals · All time','caption'),factsBar);
 }
 function spark(data){
  const s=svg('svg',{viewBox:'0 0 90 32','aria-hidden':true}),max=Math.max(...data,1);
  const points=data.map((v,i)=>[i*87/Math.max(data.length-1,1)+1,30-28*v/max]);
  s.append(svg('polyline',{fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linejoin':'round',points:points.join(' ')}));return s;
 }
 function graph(card,name,data,before,first,width,format,compare,caption){
  const head=card.querySelector('.sectionHead');head.replaceChildren(title(name+' over time'));
  let show=compare;
  const check=el('input'),toggle=el('label','Prior period');check.type='checkbox';check.checked=show;toggle.prepend(check);if(compare)head.append(toggle);
  const plot=box('plot'),read=box('readout');card.append(read,plot);
  function paint(){
   plot.replaceChildren();
   const n=data.length,max=Math.max(4,...data,...(show?before:[])),step=Math.ceil(max/4),top=4*step;
   const s=svg('svg',{viewBox:'0 0 800 240',preserveAspectRatio:'none','aria-hidden':true});
   const x=i=>n===1?400:i*800/(n-1),y=v=>235-v/top*230;
   const g=svg('linearGradient',{id:'shade',x1:0,y1:0,x2:0,y2:1});
   for(const [offset,a] of [[0,0.22],[1,0]])g.append(svg('stop',{offset,'stop-color':'#fa1722','stop-opacity':a}));
   s.append(g);
   for(let i=0;i<5;i++){
    const z=y(step*i);s.append(svg('path',{d:'M0 '+z+'H800',stroke:'var(--line)','stroke-dasharray':'4 4'}));
    const tick=text(format(step*i),'tick');tick.style.top=z/2.4+'%';plot.append(tick);
   }
   function line(values,color,fill){
    const d='M'+values.map((v,i)=>[x(i),y(v)]).join(' L');
    if(fill)s.append(svg('path',{d:d+' L800 235H0Z',fill:'url(#shade)'}));
    s.append(svg('path',{d,stroke:color,'stroke-width':fill?2.8:1.6,'stroke-dasharray':fill?'none':'5 5','stroke-linejoin':'round','vector-effect':'non-scaling-stroke',fill:'none'}));
   }
   if(show)line(before,'#a7a6ab',false);line(data,'#f41520',true);plot.append(s);
   const dot=box('cursor'),pin=box('pin');plot.append(dot,pin);
   let selected=n-1;
   function point(i){
    selected=Math.min(n-1,Math.max(0,i));
    const dayStart=first+selected*width,px=x(selected)/8+'%';
    dot.style.left=pin.style.left=px;pin.style.top=y(data[selected])/2.4+'%';
    read.replaceChildren(text(caption(dayStart)+(width>1?' – '+label(Math.min(dayStart+width-1,Math.floor((Date.now()+offset)/day))):'')),el('b',format(data[selected])));
    if(show)read.append(text('Prior · '+format(before[selected])));
    plot.setAttribute('aria-valuetext',read.innerText);plot.setAttribute('aria-valuenow',selected);
   }
   const labels=Math.min(n,innerWidth<600?3:5);
   for(let j=0;j<labels;j++){
    const i=labels===1?0:Math.round(j*(n-1)/(labels-1)),tick=text(caption(first+i*width),'dateTick');tick.style.left=x(i)/8+'%';plot.append(tick);
   }
   plot.tabIndex=0;plot.setAttribute('role','slider');plot.setAttribute('aria-label',name+' by date');plot.setAttribute('aria-valuemin','0');plot.setAttribute('aria-valuemax',n-1);
   plot.onpointerdown=plot.onpointermove=e=>{const r=plot.getBoundingClientRect();point(Math.round((n-1)*(e.clientX-r.left)/r.width))};
   plot.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();point(e.key==='Home'?0:e.key==='End'?n-1:selected+(e.key==='ArrowLeft'?-1:1))}};
   point(data.findLastIndex(v=>v>0)<0?n-1:data.findLastIndex(v=>v>0));
  }
  check.onchange=()=>{show=check.checked;paint()};paint();
 }
 function donut(card,name,parts,format=num){
  card.querySelector('h2').textContent=name;
  const colors=['#ef111c','#24242b','#ff9398','#99999e'],total=parts.reduce((s,x)=>s+x[1],0);
  const ring=box('ring'),center=box('center'),list=box('legend');ring.append(center);
  function render(i){
   let start=0;
   ring.style.background=total?'conic-gradient('+parts.map(([,v],j)=>{
    const a=start;start+=v*100/total;return (i<0||j===i?colors[j]:'var(--line)')+' '+a+'% '+start+'%';
   }).join(',')+')':'var(--line)';
   center.replaceChildren(el('strong',format(i<0?total:parts[i][1])),small(i<0?'Total':(total?Math.round(parts[i][1]*100/total):0)+'%'));
  }
  parts.forEach(([name,n],i)=>{
   const b=button('',()=>render(i));b.style.setProperty('--key',colors[i]);b.append(text(name),el('strong',format(n)));
   b.onfocus=b.onpointerenter=()=>render(i);b.onblur=b.onpointerleave=()=>render(-1);list.append(b);
  });render(-1);card.append(box('breakdown',ring,list));
 }
 async function team(root){
  if(!summary.owner){root.replaceChildren(el('p','Only the owner can manage admin access.'));return}
  const data=await rpc('team');
  const members=section('Admin access'),invite=section('Add an admin'),log=section('Access history');
  const form=el('form',null,'invite'),email=el('input'),find=el('button','Find account','primary'),result=el('div');
  email.type='email';email.required=true;email.placeholder='Verified account email';email.setAttribute('aria-label',email.placeholder);
  form.append(email,find);invite.append(el('p','Admins can publish, moderate, see customer requests and confirm payments. Only you can manage access.'),form,result);
  email.oninput=()=>result.replaceChildren();
  form.onsubmit=async e=>{
   e.preventDefault();const query=email.value.trim();find.disabled=true;result.textContent='Checking…';
   try{
    const match=await rpc('find',{email:query});
    if(email.value.trim()!==query)return;
    if(data.members.includes(match.id)){result.textContent='This account already has access.';return}
    const grant=button('Grant admin access',async()=>{
     if(!confirm('Give @'+match.handle+' publishing and payment access?'))return;
     grant.disabled=true;
     try{await rpc('grant',{email:query,id:match.id});if(root.isConnected)open('team')}
     catch{result.textContent='Access could not be confirmed. Refresh to check.'}
    },'primary');
    result.replaceChildren(el('h3','@'+match.handle),grant);
   }catch{result.textContent='Could not find a verified FM account. Check the email and try again.'}
   finally{find.disabled=false}
  };
  for(const id of data.members){
   const p=person(id),line=row(p?.name||'Former account',p?.sub||'',id===uid?'Owner':'Admin',null,p?.image);
   if(id!==uid)line.append(button('Revoke',async()=>{
    if(!confirm('Remove admin access for '+member(id)+'?'))return;
    try{await rpc('revoke',{id});if(root.isConnected)open('team')}catch{message('Could not revoke access. Refresh and retry.')}
   },'go'));
   members.append(line);
  }
  for(const entry of data.log)log.append(row(member(entry.target),clock(entry.happened_at),entry.action==='grant'?'Granted':'Revoked'));
  if(!data.log.length)log.append(small('No access changes yet.'));
  root.replaceChildren(box('pair',members,invite),log);
 }
 function prints(root){
  const all=summary.prints,products=['Poster 30','Poster 50','Canvas 30','Canvas 50'],states={Requested:['Quoted','Cancelled'],Quoted:['Paid','Cancelled'],Paid:['Printing'],Printing:['Dispatched'],Dispatched:['Delivered']};
  const prices=[249,499,549,999],labels={Quoted:'Mark quoted',Cancelled:'Cancel request',Paid:'Confirm payment',Printing:'Start printing',Dispatched:'Mark dispatched',Delivered:'Mark delivered'};
  const cards=box('kpis'),queue=section('Print orders'),list=box('printList'),search=el('input'),filters=box('filters');
  let product='',stage='Open';
  products.forEach((sku,i)=>{
   const items=all.filter(x=>x.sku===sku),paid=items.filter(x=>x.paid_at);
   const card=button('',()=>{product=product===sku?'':sku;paint()},'kpi');
   const [type,s]=sku.split(' ');
   card.append(text(type+' · '+s+' × '+s+' cm'),el('strong',rand(prices[i])),small(paid.length+' sold · '+rand(paid.reduce((n,x)=>n+x.amount,0))));cards.append(card);
  });
  search.type='search';search.placeholder='Find by project, listener or order';search.setAttribute('aria-label',search.placeholder);search.oninput=paint;
  queue.append(small('Customers request a print using their FM email. Agree delivery and collect payment separately. Confirm only after checking the reference.'),search,filters,list);
  root.replaceChildren(cards,queue);
  function paint(){
   [...cards.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(products[i]===product)));
   filters.replaceChildren(tabsBar(['Open','Delivered','Cancelled','All'].map(x=>[x,x]),stage,v=>{stage=v;paint()}));
   list.replaceChildren();
   for(const x of all){
    const r=projects.get(x.spotify_id),who=member(x.customer);
    if(product&&product!==x.sku||stage!=='All'&&(stage==='Open'?!states[x.status]:x.status!==stage)||![r?.title,who,x.id,x.status].join(' ').toLowerCase().includes(search.value.toLowerCase().trim()))continue;
    const block=el('article'),actions=box('actions');
    block.append(row(r?.title||x.spotify_id,who+' · '+x.sku+' cm · '+label(dayOf(x.created_at)),rand(x.amount)+' · '+x.status,null,r?.art),small(x.id),actions);
    if(states[x.status])actions.append(button('Show contact',async e=>{
     const btn=e.currentTarget;
     try{const c=await rpc('contact',{id:x.id});btn.replaceWith(text(c?.email||'No verified contact'))}catch{message('Could not retrieve the contact.')}
    },'go'));
    for(const status of states[x.status]||[]){
     const b=button(labels[status],async()=>{
      const receipt=status==='Paid'?prompt('Enter the verified payment reference for '+rand(x.amount)+'. Exclude delivery.'):null;
      if(status==='Paid'&&(!receipt||receipt.trim().length<4))return;
      if(!confirm(labels[status]+' for '+x.sku+' · '+rand(x.amount)+'?'))return;
      b.disabled=true;
      try{await rpc('fulfil',{id:x.id,status,from:x.status,receipt});if(root.isConnected)open('prints')}
      catch(e){b.disabled=false;message(e.code==='23505'?'This reference has already been used.':'Status could not be updated. Refresh and retry.')}
     },status==='Cancelled'?'go':'primary');actions.append(b);
    }
    list.append(block);
   }
   if(!list.childElementCount)list.append(el('p',all.length?'No orders match these filters.':'No print requests yet. Requests from Shop the cover will appear here.','empty'));
  }
  paint();
 }
 return {pages,navigation,prepare,changed,open,cleared,clearButton,listenerStats,musicStats,get archived(){return archived}};
})();
