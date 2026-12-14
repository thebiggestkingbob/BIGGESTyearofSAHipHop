'use strict';
const $=id=>document.getElementById(id);
const mod=(x,n)=>((x%n)+n)%n, clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const time=r=>r.date?Date.parse(r.date+'T00:00:00Z'):NaN;
const dateLabel=new Intl.DateTimeFormat('en-ZA',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const monthLabel=new Intl.DateTimeFormat('en-ZA',{month:'long',year:'numeric',timeZone:'UTC'});
const releases=RELEASES.slice().sort((a,b)=>(time(a)||Infinity)-(time(b)||Infinity));
const artists=[...new Set(releases.flatMap(r=>r.artists))].sort((a,b)=>a.localeCompare(b));
const dated=releases.filter(r=>r.date);
const initial=releases.findIndex(r=>r.key==='g2g');
const day = 86400000;
const firstDate = new Date(time(dated[0]));
const finalDate = new Date(time(dated.at(-1)));
const rangeStart = Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth(), 1);
const rangeEnd = Date.UTC(finalDate.getUTCFullYear(), finalDate.getUTCMonth() + 1, 0);
const rangeDays = (rangeEnd - rangeStart) / day;
let view='home',s=initial,T=initial,active=-1,frameId=0,last=0,drag=null,suppress=0,wheel,letter='';
const shelf=$('shelf'), stage=$('stage'), scrubber=$('scrubber');
const colours=['#23453e','#894a32','#31466b','#6b3c3a','#4f5532','#544268','#375564'];
function node(tag,cls,value){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e}
function cover(r){
 const e=node('div','cover');e.style.setProperty('--colour',colours[r.colour%colours.length]);e.append(node('span','',r.title));e.setAttribute('aria-hidden','true');
 if(r.art){const img=node('img');img.alt='';img.draggable=false;img.loading="lazy";img.decoding='async';img.onerror=()=>img.remove();img.src=r.art;e.append(img)}
 return e;
}
const jackets = releases.map((release, index) => {
 const wrapper = node('div', 'case');
 const front = node('button', 'front');
 const disc = node('span', 'disc');
 disc.setAttribute('aria-hidden', 'true');
 front.append(disc, cover(release));
 front.tabIndex = -1;
 front.setAttribute('aria-label', release.title);
 front.onclick = () => {
  if (performance.now() < suppress) return;
  if (Math.abs(relative(index)) < .5 && Math.abs(T-s) < .3) play(release);
  else select(index);
 };
 wrapper.append(front);
 stage.append(wrapper);
 return {wrapper, front};
});
function browsing() { return view !== 'artists' && view !== 'home'; }
function relative(i){const half=releases.length/2;return mod(i-s+half,releases.length)-half}
function requestRender(){if(!frameId&&browsing())frameId=requestAnimationFrame(render)}
function select(i){clearTimeout(wheel);const n=Math.round(T),half=releases.length/2;T=n+mod(i-n+half,releases.length)-half;requestRender()}
function step(offset){clearTimeout(wheel);T=Math.round(T)+offset;requestRender()}
let size = 0;
let spacing = 0;
let depth = 0;
let curve = [];
function measure() {
 if (!browsing() || shelf.hidden) return;
 size = parseFloat(getComputedStyle(jackets[0].front).height);
 if (!Number.isFinite(size) || size <= 0) return;
 spacing = Math.max(15, size * .136);
 depth = Math.min(size * 1.32, shelf.clientWidth * .53);
 curve = [0];
 for (let u = 2; u <= depth * 3 + 4; u += 2) {
  curve.push(curve.at(-1) + 2 / (1 + (u / depth) ** 1.46));
 }
 requestRender();
}
function setCaption(i,direction){
 const r=releases[i],mask=$('caption'),group=node('div');
 group.append(node('div','label',r.artists.join(' · ')),node('h2','',r.title),node('p','',r.date?dateLabel.format(time(r)):'Release date unconfirmed'));
 group.style.setProperty('--fit', (Math.max(2, 90 / r.title.length))+'vw');
 const animate=direction&&!reduce.matches&&Math.abs(T-s)<1;
 for(const old of [...mask.children]){
  if(!animate || old !== mask.lastElementChild){old.remove();continue}
  old.setAttribute('aria-hidden','true');
  const from=getComputedStyle(old).transform;old.getAnimations().forEach(a=>a.cancel());
  old.animate([{transform:from},{transform:'translateY('+(-direction*108)+'%)'}],{duration:400,easing:'cubic-bezier(.2,.8,.2,1)',fill:'forwards'}).onfinish=()=>old.remove();
 }
 mask.append(group);
 if(animate)group.animate([{transform:'translateY('+direction*108+'%)'},{transform:'none'}],{duration:400,easing:'cubic-bezier(.2,.8,.2,1)'});
 $('wash').style.backgroundImage='url("'+r.art+'")';
 if(Math.abs(T-s)<1)showDetails(r);
 const dateOffset = (time(r) - rangeStart) / day;
 $('dateMarker').hidden = !Number.isFinite(dateOffset);
 if (Number.isFinite(dateOffset)) {
  $('dateMarker').style.left = (100 * dateOffset / rangeDays) + '%';
  if (document.activeElement !== scrubber) scrubber.value = dateOffset;
  scrubber.setAttribute('aria-valuetext', dateLabel.format(time(r)));
 }
}
function render(now){
 frameId=0;if(!browsing()||!size)return;
 const dt=last?Math.min(.05,(now-last)/1000):1/60;last=now;
 const distance=T-s, direction=Math.sign(distance);
 s+=distance*(reduce.matches||Math.abs(distance)<.001?1:1-Math.exp(-(drag?.moved?16:(view==='timeline'||scrubbing?4.9:7))*dt));
 if(Math.abs(s)>200){const offset=Math.trunc(s/releases.length)*releases.length;s-=offset;T-=offset;if(drag)drag.base-=offset}
 const i=mod(Math.round(s),releases.length);
 if(i!==active){const first=active<0;active=i;setCaption(i,first?0:direction);highlightDate()}
 if(!shelf.hidden) jackets.forEach(({wrapper, front}, index) => {
  const offset = relative(index);
  const distance = Math.abs(offset);
  const proximity = Math.max(0, 1 - distance);
  const centre = proximity * proximity * (3 - 2 * proximity);
  const bend = distance < 1
   ? (offset + Math.sin(Math.PI * offset) / Math.PI) * .5
   : Math.sign(offset) * .5;
  const u = offset * (spacing + size * .044) + (size - spacing + size * .06) * bend;
  wrapper.hidden = Math.abs(u) > depth * 2.55;
  front.tabIndex = index === i ? 0 : -1;
  if (wrapper.hidden) return;
  const perspective = 1 + (Math.abs(u) / depth) ** 1.46;
  const point = Math.abs(u) / 2;
  const lower = Math.floor(point);
  const horizontal = Math.sign(u) * (curve[lower] + (curve[lower + 1] - curve[lower]) * (point - lower)) * perspective;
  const vertical = size * .20 * (perspective - 1);
  const z = 1250 * (1 - perspective) + centre * size * .085;
  const yaw = -Math.sign(offset) * (1 - centre) * 78;
  wrapper.style.transform = 'translate3d(' + horizontal + 'px,' + vertical + 'px,' + z + 'px) rotateY(' + yaw + 'deg)';
  wrapper.style.zIndex = String(Math.round(5000 + z));
  front.style.setProperty('--disc-offset', (centre * 19) + '%');
  front.style.setProperty('--sleeve-shade', (1 - centre) * .28);
 });
 if(s!==T)requestRender();else {last=0;showDetails(releases[i]);scrubbing=false;}
}
function artistArtwork(name, releasesByArtist) {
 const photo = ARTIST_INFO[name]?.portrait;
 if (!photo) return cover(releasesByArtist.find(release => release.art) || releasesByArtist[0]);
 const image = node('img', 'artist-portrait');
 image.src = photo;
 image.alt = name;
 image.loading = 'lazy';
 image.onerror = () => image.replaceWith(cover(releasesByArtist[0]));
 return image;
}
function startDrag(id, x, y) {
 if (!size) return;
 clearTimeout(wheel);
 drag = {id, x, y, base: T, moved: false};
}

function moveDrag(id, x, y, event) {
 if (drag?.id !== id) return;
 const dx = x - drag.x;
 const dy = y - drag.y;
 if (!drag.moved) {
  if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
   drag = null;
   return;
  }
  if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy)) return;
  drag.moved = true;
  if (event.type === 'pointermove') shelf.setPointerCapture?.(event.pointerId);
  shelf.classList.add('drag');
 }
 if (event.cancelable) event.preventDefault();
 T = drag.base - dx / (spacing + size * .044);
 requestRender();
}

function finishDrag(id) {
 if (drag?.id !== id) return;
 if (drag.moved) {
  T = Math.round(T);
  suppress = performance.now() + 250;
  requestRender();
 }
 drag = null;
 shelf.classList.remove('drag');
}

shelf.onpointerdown = event => {
 if (event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary) return;
 startDrag(event.pointerId, event.clientX, event.clientY);
};
shelf.onpointermove = event => {
 if (event.pointerType !== 'touch') moveDrag(event.pointerId, event.clientX, event.clientY, event);
};
function releasePointer(event) {
 if (event.pointerType !== 'touch') finishDrag(event.pointerId);
}
addEventListener('pointerup', releasePointer);
addEventListener('pointercancel', releasePointer);
shelf.onlostpointercapture = releasePointer;

shelf.addEventListener('touchstart', event => {
 if (event.touches.length !== 1) {
  if (drag) finishDrag(drag.id);
  return;
 }
 const touch = event.touches[0];
 startDrag('touch:' + touch.identifier, touch.clientX, touch.clientY);
}, {passive: true});
shelf.addEventListener('touchmove', event => {
 if (event.touches.length !== 1) return;
 const touch = event.touches[0];
 moveDrag('touch:' + touch.identifier, touch.clientX, touch.clientY, event);
}, {passive: false});
function releaseTouch(event) {
 for (const touch of event.changedTouches) finishDrag('touch:' + touch.identifier);
}
shelf.addEventListener('touchend', releaseTouch, {passive: true});
shelf.addEventListener('touchcancel', releaseTouch, {passive: true});
shelf.addEventListener('wheel', event => {
 if (!size || event.ctrlKey || !browsing()) return;
 event.preventDefault();
 const delta = Math.abs(event.deltaY)>=Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
 T += clamp(delta * (event.deltaMode===1?16:1) / 105,-1.2,1.2);
 clearTimeout(wheel);
 wheel = setTimeout(() => step(0), 150);
 requestRender();
}, {passive:false});
addEventListener('keydown',e=>{if(panel.open||!browsing()||e.target.matches('input, select, textarea')||e.altKey||e.metaKey||e.ctrlKey)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}});
addEventListener('resize', measure);
window.visualViewport?.addEventListener('resize', measure);
if ('ResizeObserver' in window) new ResizeObserver(measure).observe(shelf);reduce.addEventListener?.('change',requestRender);

const shortMonth = new Intl.DateTimeFormat('en-ZA', {month: 'short', timeZone: 'UTC'});
scrubber.min = 0;
scrubber.max = rangeDays;
function selectDate(value) {
 const when = rangeStart + Number(value) * day;
 const nearest = dated.reduce((best, release) => Math.abs(time(release) - when) < Math.abs(time(best) - when) ? release : best);
 scrubbing=true;
 select(releases.indexOf(nearest));
}
scrubber.oninput = () => {if(finger===null)selectDate(scrubber.value)};
let finger = null;
function touchDate(e) {
 const x=clamp(e.clientX-ruler.getBoundingClientRect().left,0,ruler.clientWidth);
 const offset=Math.round(x/ruler.clientWidth*rangeDays);
 scrubber.value=offset;
 selectDate(offset);
 hoverDate.hidden=false;
 hoverDate.style.left=clamp(x,55,ruler.clientWidth-55)+'px';
 hoverDate.textContent=dateLabel.format(time(releases[mod(Math.round(T),releases.length)]));
 lastX=x;
 drawString(x,reduce.matches?0:10);
}
scrubber.onpointerdown=e=>{
 if(e.pointerType==='mouse')return;
 e.preventDefault();finger=e.pointerId;scrubber.setPointerCapture(finger);
 cancelAnimationFrame(pluck);touchDate(e);
};
scrubber.onpointermove=e=>{if(e.pointerId===finger)touchDate(e)};
scrubber.onlostpointercapture=()=>{finger=null; resetString()};
scrubber.onblur = () => {
 const selected = releases[mod(Math.round(T), releases.length)];
 if (selected.date) scrubber.value = (time(selected) - rangeStart) / day;
};
const tickDate = new Date(rangeStart);
while (tickDate.getTime() <= rangeEnd) {
 const tick = node('span', 'date-tick', shortMonth.format(tickDate));
 tick.setAttribute('aria-hidden', 'true');
 tick.style.left = (100 * (tickDate.getTime() - rangeStart) / (rangeEnd - rangeStart)) + '%';
 $('ruler').append(tick);
 tickDate.setUTCMonth(tickDate.getUTCMonth() + 1);
}

const ruler = $('ruler');
const string = $('string').querySelector('path');
const hoverDate = $('hoverDate');
function drawString(x, lift) {
 const width = ruler.clientWidth;
 const radius = Math.min(80, width / 6);
 const left = Math.max(0, x - radius);
 const right = Math.min(width, x + radius);
 string.setAttribute('d', 'M0 18 H'+left+' C'+x+' 18 '+left+' '+(18-lift)+' '+x+' '+(18-lift)+
  ' S'+x+' 18 '+right+' 18 H'+width);
}
let pluck = 0, lastX = 0;
function resetString() {
 const moving = !hoverDate.hidden && !reduce.matches;
 hoverDate.hidden = true;
 cancelAnimationFrame(pluck);
 if (!moving) return drawString(0,0);
 const start = performance.now();
 function settle(now) {
  const t = Math.max(0, now-start);
  drawString(lastX, t < 550 ? 11*Math.cos(t*.034)*Math.exp(-t/130) : 0);
  if (t < 550) pluck = requestAnimationFrame(settle);
 }
 pluck = requestAnimationFrame(settle);
}
scrubber.addEventListener('pointermove', event => {
 if (event.pointerType !== 'mouse' || event.buttons) return;
 const x = clamp(event.clientX - ruler.getBoundingClientRect().left, 0, ruler.clientWidth);
 const offset = Math.round(x / ruler.clientWidth * rangeDays);
 if (offset !== Number(hoverDate.dataset.day) || hoverDate.hidden) selectDate(offset);
 hoverDate.dataset.day = offset;
 hoverDate.textContent = dateLabel.format(time(releases[mod(Math.round(T),releases.length)]));
 hoverDate.hidden = false;
 hoverDate.style.left = clamp(x,55,ruler.clientWidth-55)+'px';
 lastX = x;
 cancelAnimationFrame(pluck);
 drawString(x,reduce.matches ? 0 : 11);
});
scrubber.addEventListener('pointerleave',()=>{if(finger===null)resetString()});
scrubber.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')resetString()});
new ResizeObserver(resetString).observe(ruler);


let scrubbing=false, lastDetail, hoverTimer, pinned=false;
const motion=()=>reduce.matches?'instant':'smooth';
const tracks=releases.flatMap(r=>TRACKLISTS[r.key].map(([title,duration,id,artist],i)=>({title,duration,id,artist,i,r})));
const byAlbum=new Map(releases.map(r=>[r,tracks.filter(t=>t.r===r)]));
function button(text,fn,cls='plain'){
 const b=node('button',cls,text); b.type='button'; b.onclick=fn; return b;
}
function icon(path){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
 const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',path);svg.append(p);return svg;
}
function labelled(label,path,fn){
 const b=button('',fn,'icon');b.setAttribute('aria-label',label);b.title=label;b.append(icon(path));return b;
}
function changeView(next){
 if(next!=='profile')document.querySelector('.gallery-back')?.remove();
 clearTimeout(hoverTimer); pinned=false;view=next;
 $('panel').close();
 document.body.dataset.view=next;
 document.querySelectorAll('.tab').forEach(b=>b.setAttribute('aria-current',String(b.dataset.view===(next==='profile'?'artists':next))));
 $('artistView').hidden=next!=='artists'&&next!=='profile';
 $('listView').hidden=next!=='timeline';
 $('charts').hidden=next!=='home';
 $('shelfView').hidden=!browsing();
 $('feature').hidden=next!=='timeline'&&next!=='profile';
 shelf.hidden=!$('feature').hidden;
 $('main').className='shell view-'+next;
 if(next==='artists') gallery();
 if(next==='timeline') timeline();
 if(next==='home'){ $('wash').style.backgroundImage='url('+current.art+')';charts();}
 window.scrollTo(0,0);
 if(browsing()){
  if(!shelf.hidden)measure();
  else if(!size)size=300;
  if(active>=0){$('wash').style.backgroundImage='url('+releases[active].art+')'}
  if(active>=0)showDetails(releases[active],true);
  requestRender();
 }
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>changeView(b.dataset.view));
function focusRelease(r){
 clearTimeout(wheel);clearTimeout(hoverTimer);pinned=true;
 s=T=releases.indexOf(r);active=-1;
 render(performance.now());
}
function preview(r){
 focusRelease(r);
 $('shelfView').scrollIntoView({behavior:motion(),block:'start'});
}
function highlightDate(){
 if(view!=='timeline')return;
 for(const b of $('results').querySelectorAll('button'))b.setAttribute('aria-current',String(b.dataset.key===releases[active]?.key));
}
function timeline(){
 const results=$('results');
 if(!results.childElementCount){
  let lastMonth;
  for(const r of releases){
   const month=monthLabel.format(time(r));
   if(month!==lastMonth)results.append(node('h2','',month));
   lastMonth=month;
   const b=button('',()=>preview(r),'entry');
   b.dataset.key=r.key;
   const copy=node('span');copy.append(node('strong','',r.title),node('small','',r.artists.join(' · ')));
   b.append(node('time','',dateLabel.format(time(r))),cover(r),copy);
   b.onpointerenter=e=>{
    if(e.pointerType!=='mouse'||pinned)return;
    clearTimeout(hoverTimer);
    hoverTimer=setTimeout(()=>select(releases.indexOf(r)),100);
   };
   b.onpointerleave=()=>clearTimeout(hoverTimer);
   b.onfocus=()=>{if(b.matches(':focus-visible'))select(releases.indexOf(r))};
   results.append(b);
  }
  results.onpointermove=e=>{if(e.pointerType==='mouse'&&(e.movementX||e.movementY))pinned=false};
 }
 highlightDate();
}
function gallery(){
 const root=$('artistView');root.replaceChildren();
 const canvas=node('div','canvas'), wall=node('div','wall');
 let paused=reduce.matches;
 const pause=button(paused?'Resume motion':'Pause motion',()=>{
  paused=!paused;pause.textContent=paused?'Resume motion':'Pause motion';wall.classList.toggle('paused',paused);
 });
 wall.classList.toggle('paused',paused);
 const head=node('div','gallery-head');head.append(node('h1','','Artists'),pause);
 const index=node('div','alphabet');
 for(const letter of [...new Set(artists.map(n=>n[0].toUpperCase()))]){
  index.append(button(letter,()=>{
   const name=artists.find(n=>n.toUpperCase().startsWith(letter));
   const first=artists.indexOf(name);
   paint(first);wall.getAnimations().forEach(a=>a.currentTime=0);canvas.scrollTop=0;
   wall.querySelector('button').focus({preventScroll:true});
  }));
 }
 function paint(first){
  wall.replaceChildren();
  const loop=node('div','loop');
  for(let i=0;i<artists.length;i++){
   const name=artists[(first+i)%artists.length];
   const tile=button('',()=>profile(name),'tile');
   tile.append(artistArtwork(name,releases.filter(r=>r.artists.includes(name))),node('strong','',name));
   loop.append(tile);
  }
  wall.append(loop);
  const repeat=loop.cloneNode(true);repeat.setAttribute('aria-hidden','true');
  [...repeat.children].forEach((b,i)=>{b.tabIndex=-1;b.onclick=loop.children[i].onclick});
  wall.append(repeat);
 }
 paint(0);canvas.append(wall);root.append(head,index,canvas);
}
function releaseButton(r,fn){
 const b=button('',fn,'release-link'),c=node('span');
 c.append(node('strong','',r.title),node('small','',r.artists.join(' · ')));
 b.append(cover(r),c);return b;
}
function profile(name,target){
 const canvas=$('artistView').querySelector('.canvas');
 if(canvas){
  canvas.className='gallery-back';canvas.inert=true;
  canvas.setAttribute('aria-hidden','true');document.body.append(canvas);
 }
 changeView('profile');
 const credits=releases.filter(r=>r.artists.includes(name)).reverse();
 const root=$('artistView');root.replaceChildren(button('All artists',()=>changeView('artists')));
 root.append(artistArtwork(name,credits),node('h1','',name),node('p','',ARTIST_INFO[name]?.bio));
 for(const r of credits)root.append(releaseButton(r,()=>preview(r)));
 focusRelease(target||credits[0]);
}
function showDetails(r,force=false){
 if(!force&&lastDetail===r)return;
 lastDetail=r;
 const feature=$('feature');
 if(!feature.hidden){
  const front=button('',()=>play(r),'large-art');
  front.append(cover(r));front.setAttribute('aria-label','Play '+r.title);
  feature.replaceChildren(front);
  if(!reduce.matches)front.animate([{transform:'translateY(10px) scale(.976)'},{transform:'none'}],{duration:390,easing:'cubic-bezier(.2,.8,.2,1)'});
 }
 $('trackCount').textContent=byAlbum.get(r).length+' tracks';
 $('tracklist').replaceChildren(...byAlbum.get(r).map(t=>trackRow(t)));
 $('releaseBios').replaceChildren(...r.artists.map(name=>{
  const bio=node('div','release-bio');
  bio.append(button(name,()=>profile(name,r)),node('p','',ARTIST_INFO[name]?.bio));return bio;
 }));
 $('releaseAboutTitle').textContent=r.artists.length>1?'About the artists':'About the artist';
 markTrack();
}
$('openRelease').onclick=()=>play(releases[active]);

const panel=$('panel'), bodyPanel=$('panelBody');
function modal(title,...items){
 $('panelTitle').textContent=title;bodyPanel.replaceChildren(...items);
 if(!panel.open)panel.showModal();
 panel.scrollTop=0;
}
$('closePanel').onclick=()=>panel.close();
let db={people:[],session:null,comments:[],plays:{},activity:[]};
try{Object.assign(db,JSON.parse(localStorage.getItem('biggest:v2')||'{}'))}catch{}
function user(){return db.people.find(p=>p.key===db.session)}
function save(){
 try{localStorage.setItem('biggest:v2',JSON.stringify(db))}catch{$('account').title='Storage unavailable. Changes last for this visit.'}
 $('account').textContent=user()?.name||'Sign in';
 if(view==='home')charts();
}
function signIn(done){
 const form=node('form'), input=node('input');
 input.required=true;input.placeholder='Display name';input.maxLength=32;input.setAttribute('aria-label','Display name');
 form.append(input,node('button','button primary','Continue'));
 form.onsubmit=e=>{
  e.preventDefault();const name=input.value.trim();if(!name)return;
  const key=name.toLocaleLowerCase();
  let p=db.people.find(x=>x.key===key);
  if(p){db.session=key;save();panel.close();done?.();return}
  preferences({name,key,likes:[],artists:[]},done);
 };
 modal('Join the community',node('p','','Create or select a local profile. Profiles and activity are visible to anyone using this browser. No password is needed.'),form,
 ...db.people.map(p=>button(p.name,()=>{db.session=p.key;save();panel.close();done?.()})));
}
function preferences(p,done){
 const chosen=new Set(p.artists),list=node('div','choices');
 const finish=button('Save favourites',()=>{
  p.artists=[...chosen];if(!db.people.includes(p))db.people.push(p);
  db.session=p.key;save();panel.close();done?.();
 },'button primary');
 for(const name of artists){
  const b=button(name,()=>{
   if(chosen.has(name))chosen.delete(name);else chosen.add(name);
   b.setAttribute('aria-pressed',String(chosen.has(name)));
  });
  b.setAttribute('aria-pressed',String(chosen.has(name)));list.append(b);
 }
 modal('Choose your favourite artists',node('p','','Your selections shape the records on Home.'),finish,list);
}
function account(){
 const p=user();if(!p)return signIn();
 modal(p.name,button('Edit favourite artists',()=>preferences(p)),button('Sign out',()=>{db.session=null;save();panel.close()}),node('h3','','Liked songs'),...p.likes.map(id=>tracks.find(t=>t.id===id)).filter(Boolean).map(t=>trackRow(t)));
}
$('account').onclick=account;
function refresh(){
 save();if(browsing()&&active>=0)showDetails(releases[active],true);
 for(const b of document.querySelectorAll('[data-like]'))b.setAttribute('aria-pressed',String(!!user()?.likes.includes(b.dataset.like)));
}
panel.addEventListener('close',()=>{if(browsing()&&active>=0)showDetails(releases[active],true)});
function like(t){
 if(!user())return signIn(()=>like(t));
 const likes=user().likes,i=likes.indexOf(t.id);
 if(i<0)likes.unshift(t.id);else likes.splice(i,1);
 refresh();
}
function discuss(t){
 const box=node('div','discussion');
 for(const c of db.comments.filter(c=>c.id===t.id)){
  const post=node('p');post.append(node('strong','',c.name),node('span','',c.message));box.append(post);
 }
 if(!box.childElementCount)box.append(node('p','','Start the conversation about this song.'));
 const form=node('form'),input=node('input');input.maxLength=500;input.required=true;input.placeholder='Add a comment';input.setAttribute('aria-label','Your comment');
 form.append(input,node('button','button primary','Post'));
 form.onsubmit=e=>{
  e.preventDefault();if(!input.value.trim()||!user())return;
  db.comments.unshift({id:t.id,name:user().name,message:input.value.trim(),at:Date.now()});refresh();discuss(t);
 };
 modal(t.title,node('p','',t.artist),user()?form:button('Sign in to comment',()=>signIn(()=>discuss(t))),box);
}
function trackRow(t){
 const row=node('li','song-row'),b=button('',()=>play(t.r,t.i),'track-row');
 b.dataset.track=t.id;b.setAttribute('aria-label','Play '+t.title);
 const title=node('span','track-title',t.title);title.append(node('small','',t.artist));
 b.append(node('span','track-number',String(t.i+1).padStart(2,'0')),title,node('span','track-duration',t.duration));
 const love=labelled('Like '+t.title,'M12 21L3 12C-3 4 7 -1 12 6C17 -1 27 4 21 12Z',()=>like(t));
 love.dataset.like=t.id;love.setAttribute('aria-pressed',String(!!user()?.likes.includes(t.id)));
 const comment=labelled('Comments on '+t.title,'M3 4H21V17H10L4 21V17H3Z',()=>discuss(t));
 const count=db.comments.filter(c=>c.id===t.id).length;if(count)comment.append(node('small','',count));
 row.append(b,love,comment);return row;
}
const norm=s=>s.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]/gu,'');
$('search').onclick=()=>{
 const input=node('input'),results=node('div','search-results');
 input.type='search';input.placeholder='Artist, album or song';input.setAttribute('aria-label',input.placeholder);
 input.oninput=()=>{
  results.replaceChildren();const q=norm(input.value);if(!q)return;
  function section(title,items,make){
   if(items.length)results.append(node('h3','',title),...items.map(make));
  }
  section('Artists',artists.filter(n=>norm(n).includes(q)),n=>button(n,()=>profile(n)));
  section('Albums',releases.filter(r=>norm([r.title,...r.aliases||[],...r.artists].join(' ')).includes(q)),r=>releaseButton(r,()=>goTo(r)));
  section('Songs',tracks.filter(t=>norm(t.title).includes(q)||norm(t.artist).includes(q)),t=>button(t.title+' · '+t.artist,()=>{goTo(t.r,t);play(t.r,t.i)}));
  if(!results.childElementCount)results.append(node('p','','No matches. Try a different spelling.'));
 };
 modal('Search',input,results);input.focus();
};
function goTo(r,t){
 panel.close();
 if(view==='home'||view==='artists')changeView('shelf');
 else if(view==='profile')profile(r.artists[0],r);
 focusRelease(r);
 const target=t?$('tracklist').children[t.i]:$('shelfView');
 target.scrollIntoView({block:t?'center':'start',behavior:motion()});
}
let chart=0;
function count(n,label){return n+' '+label+(n===1?'':'s')}
function charts(){
 const offset=$('charts').querySelector('.picks')?.scrollLeft||0;
 const root=$('charts'),stats=node('div','stats'),intro=node('div','intro');
 const total=Object.values(db.plays).reduce((n,x)=>n+x,0);
 for(const [value,label,action] of [[releases.length,'Releases','shelf'],[artists.length,'Artists','artists'],[tracks.length,'Tracks','timeline']]){
  const stat=button('',()=>changeView(action));stat.append(node('strong','',value),node('small','',label));stats.append(stat);
 }
 intro.append(node('h1','',user()?'Welcome, '+user().name:'On record'),stats);
 const wall=node('div','picks');
 const fav=user()?.artists||[];
 const picks=releases.slice().reverse().sort((a,b)=>Number(b.artists.some(n=>fav.includes(n)))-Number(a.artists.some(n=>fav.includes(n))));
 for(const r of picks.slice(0,12)){
  const b=button('',()=>goTo(r));b.append(cover(r),node('strong','',r.title),node('small','',r.artists.join(' · ')));wall.append(b);
 }
 const columns=node('div','columns'),left=node('section'),right=node('section'),tabs=node('div','chart-tabs');
 ['Hot songs','Most played','Most liked'].forEach((name,i)=>{
  const b=button(name,()=>{chart=i;charts()});b.setAttribute('aria-pressed',String(i===chart));tabs.append(b);
 });
 left.append(tabs);
 const likes=db.people.flatMap(p=>p.likes);
 const ranking=tracks.map(t=>{
  const l=likes.filter(id=>id===t.id).length,p=db.plays[t.id]||0;
  return {t,l,p,score:[l&&p?l+p:0,p,l][chart]};
 }).filter(o=>o.score).sort((a,b)=>b.score-a.score).slice(0,10);
 if(!ranking.length)left.append(node('p','empty',['Play and like a song to put it on the hot list.','Start listening to build the play chart.','Like a song to add it here.'][chart]));
 for(const {t,p,l} of ranking){
  const row=trackRow(t);row.querySelector('.track-number').textContent=String(left.children.length).padStart(2,'0');
  row.querySelector('small').textContent=t.artist+' · '+count(p,'play')+' · '+count(l,'like');left.append(row);
 }
 right.append(node('h2','','Community'),node('small','','Activity on this browser'),node('p','totals',[count(db.people.length,'listener'),count(total,'play'),count(likes.length,'like'),count(db.comments.length,'comment')].join(' · ')));
 if(!user())right.append(button('Choose favourite artists',()=>signIn(),'button primary'));
 for(const c of db.comments.slice(0,6)){
  const t=tracks.find(t=>t.id===c.id);if(!t)continue;
  const b=button('',()=>discuss(t),'post');b.append(node('strong','',c.name+' on '+t.title),node('span','',c.message));right.append(b);
 }
 columns.append(left,right);
 root.replaceChildren(intro,node('h2','',fav.length?'For you':'Latest releases'),wall,columns);wall.scrollLeft=offset;
 markTrack();
}

let current=releases[initial],song=byAlbum.get(current)[0],controller,ready=false,playing=false,wantsPlay=false,counted=false,position=0,watchdog,endTimer;
const triangle='M6 3V21L21 12Z',pausePath='M5 3H10V21H5ZM14 3H19V21H14Z';
$('skip').append(icon('M4 4V20L16 12ZM17 4H20V20H17Z'));
$('expand').append(icon('M5 8L12 15L19 8L20 10L12 18L4 10Z'));
function provider(open){
 $('provider').hidden=!open;$('expand').setAttribute('aria-expanded',String(open));
}
$('expand').onclick=()=>provider($('provider').hidden);
function markTrack(){
 for(const b of document.querySelectorAll('[data-track]'))b.setAttribute('aria-current',String(b.dataset.track===song.id&&counted));
}
function sync(){
 $('thumb').src=current.art;$('song').textContent=song.title;
 $('origin').textContent=(playing?'Playing':wantsPlay?'Loading':'Paused')+' · '+current.title;
 $('source').title=song.artist+' · '+current.title;
 $('toggle').setAttribute('aria-label',playing?'Pause':'Play');
 $('toggle').replaceChildren(icon(playing?pausePath:triangle));
 markTrack();
}
$('source').onclick=()=>{provider(false);goTo(current,song)};
$('skip').onclick=()=>play(current,(song.i+1)%byAlbum.get(current).length);
$('toggle').onclick=()=>{
 if(playing){wantsPlay=false;clearTimeout(watchdog);clearTimeout(endTimer);controller.pause()}
 else play(current,song.i);
};
function fallback(){
 const f=node('iframe');f.title='Spotify';f.allow='autoplay; encrypted-media';
 f.src='https://open.spotify.com/embed/track/'+song.id;
 $('radioMount').replaceChildren(f);provider(true);
}
let failed=false,loaded=song.id;
function play(r,index=0){
 clearTimeout(watchdog);clearTimeout(endTimer);
 const t=byAlbum.get(r)[index];
 if(t.id!==song.id){playing=false;position=0;counted=false}
 current=r;song=t;wantsPlay=true;sync();
 if(failed){fallback();return}
 if(ready){
  if(loaded!==t.id){loaded=t.id;controller.loadUri('spotify:track:'+t.id)}
  controller.play();
 }
 watchdog=setTimeout(()=>{if(!playing){if(ready)wantsPlay=false;sync();provider(true)}},4500);
}
function queueFollowing(delay){
 clearTimeout(endTimer);
 const selected=song;
 endTimer=setTimeout(()=>{
  if(song!==selected||!wantsPlay)return;
  counted=false;position=0;
  const list=byAlbum.get(current);
  if(song.i+1<list.length)play(current,song.i+1);
  else play(releases[(releases.indexOf(current)+1)%releases.length]);
 },delay);
}
function playback({data:d}){
 if(d.playingURI && !d.playingURI.endsWith(song.id))return;
 if(d.isBuffering)return;
 const last=position;
 position=d.position||0;
 const changed=playing!==!d.isPaused;
 const ended=counted&&wantsPlay&&d.isPaused&&d.duration>0&&Math.max(position,last)>=d.duration-1300;
 playing=!d.isPaused;
 if(playing){
  if(wantsPlay&&!counted)provider(false);
  wantsPlay=true;clearTimeout(watchdog);clearTimeout(endTimer);
  if(!counted){
   counted=true;db.plays[song.id]=(db.plays[song.id]||0)+1;save();
  }
  // Some previews stop sending updates when Spotify shows its end screen.
  if(d.duration>0 && d.duration-position<6500)queueFollowing(Math.max(0,d.duration-position)+500);
 }else if(ended)queueFollowing(180);
 else if(changed){wantsPlay=false;clearTimeout(endTimer)}
 if(changed||ended)sync();
}
window.onSpotifyIframeApiReady=api=>{
 const preload=new MutationObserver(()=>{
  const frame=$('radioMount').querySelector('iframe');
  if(frame){frame.loading='eager';preload.disconnect()}
 });
 preload.observe($('radioMount'),{childList:true,subtree:true});
 const slot=node('div');$('radioMount').replaceChildren(slot);
 api.createController(slot,{uri:'spotify:track:'+loaded,width:'100%',height:80},player=>{
  controller=player;player.addListener('playback_update',playback);
  player.addListener('ready',()=>{if(!ready){ready=true;if(wantsPlay)play(current,song.i)}});
 });
};
const script=node('script');script.src='https://open.spotify.com/embed/iframe-api/v1';
script.onerror=()=>{failed=true;fallback()};document.head.append(script);
$('account').textContent=user()?.name||'Sign in';
sync();changeView('home');
