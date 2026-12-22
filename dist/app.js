'use strict';
// Retire the old public address only after the new HTTPS host serves FM.
let publicOrigin=location.origin;
async function checkDomain(){
 if(location.hostname!=='tappedin-fm.vercel.app'||location.hash)return;
 const original=new URL(location.href);
 if(['code','error','access_token','token','token_hash','refresh_token'].some(k=>original.searchParams.has(k)))return;
 const target='https://tappedinfm.co.za';
 try{
  const res=await fetch(target+'/fm-domain.txt',{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(3500)});
  if(!res.ok||(await res.text()).trim()!=='tappedin-fm-89c00569df4a525f')return;
  publicOrigin=target;
  if(location.href===original.href&&!interacted)location.replace(target+original.pathname+original.search);
 }catch{/* Keep the current host available while DNS or TLS is pending. */}
}
let interacted=false;
for(const event of ['pointerdown','keydown','wheel'])addEventListener(event,()=>interacted=true,{once:true,passive:true});
checkDomain();
const views={shelf:'flow',artists:'grid'};
const $=id=>document.getElementById(id);
const mod=(x,n)=>((x%n)+n)%n, clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const time=r=>r.date?Date.parse(r.date+'T00:00:00Z'):NaN;
const dateLabel=new Intl.DateTimeFormat('en-ZA',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const monthLabel=new Intl.DateTimeFormat('en-ZA',{month:'long',year:'numeric',timeZone:'UTC'});
const published={...fmPublishing.defaults,...fmPublishing.get('platform','home')};
const listenerConfig=p=>fmPublishing.get('listener',p?.uid);
let canEditFM=false;
function addCredit(target,r){
 if(!r?.submittedBy)return;
 const line=node('span','submittedBy','Submitted by @'+r.submittedBy);
 line.dataset.spotify=r.spotify;target.append(line);
}
let adminJump=false;
function openStudio(){
 if(!canEditFM||!user())return;
 if($('studioView'))return;closeSearch();panel.close();fmGuide.stop();
 if(!$('deskTab')){
  const tab=labelled('Admin','M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',()=>{if(!$('studioView'))openStudio()});
  tab.id='deskTab';tab.className='tab';tab.dataset.view='studio';tab.append(node('span','','Admin'));$('dock').append(tab);
 }
 document.querySelectorAll('#dock .tab').forEach(b=>b.setAttribute('aria-current',String(b.id==='deskTab')));
 const studio=node('iframe','studioView');studio.id='studioView';studio.title='FM Admin';studio.src='/admin/?embedded=1';
 document.body.classList.add('managingFM');$('main').inert=true;
 document.body.append(studio);
}
function leaveStudio(){
 const frame=$('studioView');if(!frame)return;
 frame.remove();document.body.classList.remove('managingFM');$('main').inert=false;
}
document.addEventListener('click',e=>{
 const f=$('studioView');
 if(f&&e.target.closest('#dock [data-view]:not(#deskTab),#fixed button:not(#search),#source')&&f.contentWindow.safeToLeave?.()===false){e.stopImmediatePropagation();e.preventDefault()}
},true);
window.fmExit=(kind,id)=>{
 leaveStudio();
 $('deskTab')?.setAttribute('aria-current','false');
 if(kind==='artist')return profile(id);
 if(kind==='project'){const r=releases.find(r=>r.key===id);if(r)return goTo(r)}
 if(kind==='listener'){const p=db.people.find(p=>p.uid===id);if(p)return listener(p)}
 if(view!=='listener'||person!==user())account();
};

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
let view='charts',s=initial,T=initial,active=-1,frameId=0,last=0,drag=null,suppress=0,wheel,letter='';
const shelf=$('shelf'), stage=$('stage'), scrubber=$('scrubber');
const colours=['#111'];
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
  select(index);
 };
 wrapper.append(front);
 stage.append(wrapper);
 return {wrapper, front};
});
function browsing() { return !document.body.classList.contains('gridMode')&&['shelf','timeline','profile'].includes(view); }
function coverOffset(i){const half=releases.length/2;return mod(i-s+half,releases.length)-half}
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
 addCredit(group,r);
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
 for(const dot of document.querySelectorAll('.anchor'))dot.setAttribute('aria-current',String(+dot.dataset.day===dateOffset));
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
  const offset = coverOffset(index);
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
addEventListener('keydown',e=>{if(panel.open||theatre.open||!browsing()||e.target.matches('input, select, textarea')||e.altKey||e.metaKey||e.ctrlKey)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}});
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
let finger = null,touchStartX=0;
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
 e.preventDefault();touchStartX=e.clientX;finger=e.pointerId;scrubber.setPointerCapture(finger);
 cancelAnimationFrame(pluck);touchDate(e);
};
scrubber.onpointermove=e=>{if(e.pointerId===finger)touchDate(e)};
scrubber.onpointerup=e=>{
 if(e.pointerId!==finger||Math.abs(e.clientX-touchStartX)>6)return;
 const r=releases[mod(Math.round(T),releases.length)],offset=(time(r)-rangeStart)/day;
 if(groups.get(offset)?.length>1)ruler.querySelector('[data-day="'+offset+'"]')?.click();
};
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
let hoverIntent;
function cancelHover(){clearTimeout(hoverIntent);if(finger===null)resetString()}
scrubber.addEventListener('pointermove', event => {
 if (event.pointerType !== 'mouse' || event.buttons) return;
 const x = clamp(event.clientX - ruler.getBoundingClientRect().left, 0, ruler.clientWidth);
 const offset = Math.round(x / ruler.clientWidth * rangeDays);
 clearTimeout(hoverIntent);
 if(Math.abs(event.clientY-ruler.getBoundingClientRect().top)>10){cancelHover();return}
 hoverIntent=setTimeout(()=>{
 if(!browsing()||panel.open)return;
 selectDate(offset);
 hoverDate.dataset.day = offset;
 hoverDate.textContent = dateLabel.format(time(releases[mod(Math.round(T),releases.length)]));
 hoverDate.hidden = false;
 hoverDate.style.left = clamp(x,55,ruler.clientWidth-55)+'px';
 lastX = x;
 cancelAnimationFrame(pluck);
 drawString(x,reduce.matches ? 0 : 11);
 },180);
});
scrubber.addEventListener('pointerleave',cancelHover);
window.addEventListener('scroll',cancelHover,{passive:true});
scrubber.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')cancelHover()});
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
 leaveStudio();
 olderObserver?.disconnect();
 $('singlePost')?.remove();document.body.classList.remove('readingPost');
 if(next!=='about'&&new URLSearchParams(location.search).has('about'))history.replaceState({},'',location.pathname);
 $('about').hidden=next!=='about';
 if(next==='about'&&/song|album|artist/.test(location.search)&&!new URLSearchParams(location.search).has('code'))history.replaceState({},'',location.pathname);
 if(next==='about'){buildTour();$('about').start()}

 closeSearch();
 $('notifications').hidden=next!=='notifications';
 $('bell').setAttribute('aria-current',String(next==='notifications'));
 if(next==='notifications')notifications();
 $('social').hidden=next!=='feed';
 const mode=views[next];
 document.body.classList.toggle('gridMode',mode==='grid');
 showSwitch(next);

 if(next!=='profile')document.querySelector('.gallery-back')?.remove();
 clearTimeout(hoverIntent);
 if(stopGallery){stopGallery();stopGallery=null}
 $('listener').hidden=next!=='listener';
 clearTimeout(hoverTimer); pinned=false;view=next;
 $('panel').close();
 document.body.dataset.view=next;
 document.querySelectorAll('.tab').forEach(b=>b.setAttribute('aria-current',String(b.dataset.view===(next==='profile'?'artists':next))));
 $('artistView').hidden=next!=='artists'&&next!=='profile';
 $('listView').hidden=next!=='timeline';
 $('charts').hidden=next!=='charts';
 $('shelfView').hidden=!browsing();
 $('feature').hidden=next!=='timeline'&&next!=='profile';
 shelf.hidden=!$('feature').hidden;
 $('main').className='shell view-'+next;
 if(mode==='grid'){
  $('artistView').hidden=false;$('shelfView').hidden=true;gallery(next==='shelf');
 }else if(next==='artists')artistFlow();
 if(next==='timeline') timeline();
 if(next==='feed')showFeed();
 if(next==='charts'){chart=-1; $('wash').style.backgroundImage='url('+current.art+')';charts(true);}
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
   addCredit(copy,r);b.append(node('time','',dateLabel.format(time(r))),cover(r),copy);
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
let stopGallery;
function gallery(albums=false){
 const root=$('artistView'),canvas=node('div','canvas'),wall=node('div','wall');
 const group=node('div','loop');
 if(albums)for(const r of releases.slice().reverse()){
  const cell=node('div','artist-cell sleeve'),tile=button('',()=>goTo(r),'tile');
  tile.append(cover(r),node('strong','',r.title));addCredit(tile.lastChild,r);tile.setAttribute('aria-label',r.title+' · '+r.artists.join(', '));
  cell.append(tile,loveButton(albumItem(r)));group.append(cell);
 }else for(const name of artists){
  const tile=button('',()=>profile(name),'tile');
  tile.setAttribute('aria-label',name);
  tile.append(artistArtwork(name,releases.filter(r=>r.artists.includes(name))),node('strong','',name));
  const cell=node('div','artist-cell');cell.append(tile,favButton(name));group.append(cell);
 }
 wall.append(group);
 for(let i=0;i<1;i++){
  const repeat=group.cloneNode(true);repeat.setAttribute('aria-hidden','true');
  const source=group.querySelectorAll('button');
  repeat.querySelectorAll('button').forEach((b,j)=>{b.tabIndex=-1;b.onclick=source[j].onclick});
  wall.append(repeat);
 }
 let y=0,velocity=0,lastFrame=0,frame,paused=reduce.matches,touch;
 const pause=button('',()=>{paused=!paused;velocity=0;label()},'motion-toggle');
 function label(){pause.textContent=paused?'Resume motion':'Pause motion'}
 label();const plane=node('div','plane');plane.append(wall);canvas.append(plane);root.replaceChildren(canvas,pause);
 function move(now){
  const dt=Math.min(50,now-(lastFrame||now));lastFrame=now;
  const h=group.offsetHeight;
  if(h){
   y=mod(y+dt*((paused?0:.024)+velocity),h);
   velocity*=Math.exp(-dt/170);
   wall.style.transform='translate3d(0,'+(-y)+'px,0)';
  }
  frame=requestAnimationFrame(move);
 }
 function scroll(e){
  if(e.ctrlKey||panel.open||theatre.open)return;
  e.preventDefault();velocity=clamp(velocity+e.deltaY*(e.deltaMode?14:1)/200,-2.8,2.8);
 }
 canvas.ontouchstart=e=>{touch=e.touches[0].clientY;velocity=0};
 canvas.addEventListener('touchmove',e=>{
  if(e.touches.length!==1)return;
  const dy=touch-e.touches[0].clientY;touch-=dy;y+=dy;velocity=clamp(dy/28,-2,2);
 },{passive:true});
 window.addEventListener('wheel',scroll,{passive:false});
 frame=requestAnimationFrame(move);
 stopGallery=()=>{cancelAnimationFrame(frame);window.removeEventListener('wheel',scroll)};
}
function releaseButton(r,fn){
 const b=button('',fn,'release-link'),c=node('span');
 c.append(node('strong','',r.title),node('small','',r.artists.join(' · ')));
 addCredit(c,r);b.append(cover(r),c);return b;
}
function profile(name,target){
 changeView('profile');
 const credits=releases.filter(r=>r.artists.includes(name)).reverse();
 const root=$('artistView'),nav=node('div','artist-nav');
 const visit=d=>profile(artists[mod(artists.indexOf(name)+d,artists.length)]);
 nav.append(labelled('Previous artist','M15 4L7 12L15 20',()=>visit(-1)),button('All artists',()=>changeView('artists')),labelled('Next artist','M9 4L17 12L9 20',()=>visit(1)));
 root.replaceChildren(nav);
 const portrait=artistArtwork(name,credits),options=node('div','artist-tools');
 options.append(favButton(name),node('small','artist-total',count(artistLikes(name),'like')));
 options.append(labelled('Share artist',paths.send,()=>cardDialog(credits[0],name)));
 const impact=button('',()=>locateImpact(name),'jumpImpact');
 impact.append(impactStats(impactOf(name)),node('span','','Artist impact'));
 options.append(button('Compare',()=>compare(true,name)));
 root.append(portrait,node('h1','',name),options,impact,node('p','',ARTIST_INFO[name]?.bio));
 for(const r of credits)root.append(releaseButton(r,()=>preview(r)));
 const features=releases.filter(r=>!credits.includes(r)&&byAlbum.get(r).some(t=>credited(t,name)));
 if(features.length)root.append(node('h2','appears','Appears on'));
 for(const r of features)root.append(releaseButton(r,()=>preview(r)));
 focusRelease(target||credits[0]);
}
function showDetails(r,force=false){
 if(!force&&lastDetail===r)return;
 lastDetail=r;albumSocial(r);
 const feature=$('feature');
 if(!feature.hidden){
  const front=node('div','large-art');
  front.append(cover(r));front.setAttribute('aria-label',r.title);
  feature.replaceChildren(front);
  if(!reduce.matches)front.animate([{transform:'translateY(10px) scale(.976)'},{transform:'none'}],{duration:390,easing:'cubic-bezier(.2,.8,.2,1)'});
 }
 $('trackCount').textContent=byAlbum.get(r).length+' tracks';
 if(view==='profile'||view==='timeline')addCredit($('trackCount'),r);
 $('tracklist').replaceChildren(...byAlbum.get(r).map(t=>trackRow(t)));
 $('releaseBios').replaceChildren(...r.artists.map(name=>{
  const bio=node('div','release-bio');
  bio.append(button(name,()=>profile(name,r)),node('p','',ARTIST_INFO[name]?.bio));return bio;
 }));
 $('releaseAboutTitle').textContent=r.artists.length>1?'About the artists':'About the artist';
 markTrack();
}


const panel=$('panel'), bodyPanel=$('panelBody');
function modal(title,...items){
 $('panelTitle').textContent=title;bodyPanel.replaceChildren(...items);
 if(!panel.open)panel.showModal();
 panel.scrollTop=0;
}
$('closePanel').onclick=()=>panel.close();
let db={people:[],session:null,comments:[],plays:{},activity:[]};
// Only the public key belongs in the browser. Identity comes from Supabase Auth.
const fmUrl='https://gfnckxtvjuvwwuxgwtjl.supabase.co', fmPublic='sb_publishable_GLSgUund6lbePvJM1nXJUw_lOoJ3y4m';
const fm=window.supabase?.createClient(fmUrl,fmPublic,{auth:{flowType:'pkce',detectSessionInUrl:false}});
const fmReturn=location.hostname==='tappedinfm.co.za'?'https://tappedinfm.co.za/':'https://tappedin-fm.vercel.app/';
let fmUid=null,fmVersion=0,fmQueue=Promise.resolve(),fmSaved='',fmStamp='',fmBusy=false;
const fmNotice=node('div','fmNotice');
fmNotice.role='status';document.body.append(fmNotice);
function fmWarn(s){fmNotice.textContent=s;fmNotice.hidden=!s}
fmWarn('');
function fmProfile(p){
 const {likes,artists,following,known,unheard,bio,photo,links,zone,displayName}=p;
 return {likes,artists,following,known,unheard,bio,photo,links,zone,displayName};
}
function fmWrite(task,onFailure){
 const owner=fmUid;fmVersion++;
 fmQueue=fmQueue.then(async()=>{
  if(!owner||owner!==fmUid)return false;
  const result=await task(owner);
  if(result.error)throw result.error;
  return true;
 }).catch(err=>{
  fmStamp='';
  if(onFailure)onFailure(err);
  else fmWarn('Unable to save a change. Check your connection and try again.');
  return false;
 });
 return fmQueue;
}
function fmPersist(){
 const me=user();if(!me||me.uid!==fmUid)return;
 const profile=JSON.stringify(fmProfile(me));
 if(profile!==fmSaved){
  fmSaved=profile;
  fmWrite(owner=>fm.from('fm_listeners').update({profile:JSON.parse(profile)}).eq('id',owner));
 }
 for(const x of [...db.activity,...db.comments]){
  if(x.eventId||x.name!==me.name)continue;
  x.eventId=crypto.randomUUID();
  const {message,card,match,zone}=x;
  const row={id:x.eventId,item:x.id,verb:x.verb||'comment',data:{message,card,match,zone,ends:x.poll?.ends,project:x.verb==='played'?'album:'+itemsById.get(x.id)?.r?.spotify:undefined}};
  fmWrite(()=>fm.from('fm_events').insert(row));
 }
}
function fmRespond(x){
 const me=user();if(!me||!x.eventId)return;
 const data=x.engagement;
 const row={event:x.eventId,liked:!!data?.likes.includes(me.key),vote:x.poll?.votes.find(v=>v.key===me.key)?.choice??null,
 replies:(data?.comments||[]).filter(c=>c.name===me.name).map(({at,message})=>({at,message}))};
 fmWrite(()=>fm.from('fm_responses').upsert(row,{onConflict:'event,owner'}));
}
async function fmRows(table,order){
 const rows=[];
 for(;;){
  const {error,data}=await fm.from(table).select('*').order(order).order(table==='fm_responses'?'owner':'id').range(rows.length,rows.length+499);
  if(error)throw error;
  rows.push(...data);if(data.length<500)return rows;
 }
}
function fmZone(z){try{new Intl.DateTimeFormat('en',{timeZone:z});return z}catch{return 'UTC'}}
function fmPerson({name,username,id,profile:p}){
 const list=k=>Array.isArray(p[k])?[...new Set(p[k].filter(x=>typeof x==='string'))]:[];
 const links=Object.fromEntries(Object.entries(p.links||{}).filter(([k,v])=>['Instagram','YouTube','X'].includes(k)&&typeof v==='string'&&/^https:\/\/(www\.)?(instagram\.com|youtube\.com|x\.com)\//i.test(v)));
 return {uid:id,key:name.toLowerCase(),name,username:username||name,displayName:String(p.displayName||'').trim().slice(0,32),likes:list('likes').filter(x=>itemsById.has(x)),artists:list('artists').filter(x=>artists.includes(x)),known:list('known'),unheard:list('unheard'),following:list('following'),links,zone:fmZone(p.zone),bio:String(p.bio||'').slice(0,170),photo:typeof p.photo==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(p.photo)?p.photo:''};
}
function fmHydrate(profiles,events,responses){
 const people=profiles.map(fmPerson),byId=new Map(people.map(p=>[p.uid,p]));
 const me=byId.get(fmUid),posts=new Map(),activity=[],comments=[],plays={};
 for(const row of events.reverse()){
  const p=byId.get(row.owner),id=row.item,d=row.data;
  if(!p||!(itemsById.has(id)||id.startsWith('artist:')&&artists.includes(id.slice(7))))continue;
  const x={id,eventId:row.id,name:p.name,at:Date.parse(row.created_at),engagement:{likes:[],comments:[]}};
  if(row.verb==='comment'){
   x.message=String(d.message||'').slice(0,2000);comments.push(x);
  }else{
   x.verb=row.verb;
   if(x.verb==='played'&&itemsById.has(id))plays[id]=(plays[id]||0)+1;
   if(x.verb==='shared'){
    x.zone=fmZone(d.zone);
    if(validChart(d.chart))x.chart=d.chart;
    else if(validTaste(d.taste))x.taste=d.taste;
    else if(d.match){
     const m=d.match;
     if(!Array.isArray(m.ids)||m.ids.length!==2||!m.ids.every(k=>m.isArtist?artists.includes(k):releases.some(r=>r.key===k))||!Array.isArray(m.stats)||m.stats.length!==2||!m.stats.every(v=>v&&typeof v==='object'&&Object.values(v).every(Number.isFinite)))continue;
     x.match=m;
     if(Number.isFinite(d.ends))x.poll={ends:d.ends,votes:[]};
    }else if(d.card){
     const r=releases.find(r=>r.key===d.card.key);
     if(!r||d.card.artist&&!artists.includes(d.card.artist))continue;
     const a=d.card.artist||null;
     x.card={key:r.key,artist:a,name:a||r.title,credit:String(d.card.credit||''),art:a&&ARTIST_INFO[a]?.portrait||r.art,by:p.name,at:x.at,zone:fmZone(d.card.zone),label:String(d.card.label||''),numbers:Array.isArray(d.card.numbers)?d.card.numbers.filter(v=>Array.isArray(v)&&Number.isFinite(v[0])&&typeof v[1]==='string').slice(0,6):[]};
    }else continue;
   }
   activity.push(x);
  }
  posts.set(row.id,x);
 }
 for(const r of responses){
  const p=byId.get(r.owner),x=posts.get(r.event);if(!p||!x)continue;
  if(r.liked)x.engagement.likes.push(p.key);
  if(r.vote!==null&&x.poll)x.poll.votes.push({key:p.key,choice:r.vote});
  for(const reply of r.replies)if(Number.isFinite(reply?.at)&&typeof reply.message==='string')x.engagement.comments.push({name:p.name,message:reply.message,at:reply.at});
 }
 db={people,session:me?.key||null,comments,plays,activity,notices:notificationGroups(me,posts,responses,byId,comments)};
 updateRanks();paintBell();
 if(view==='notifications')notifications();
 fmSaved=me?JSON.stringify(fmProfile(me)):'';
 if(person)person=byId.get(person.uid);
 accountIcon();syncFavourites();updateCounters();
 if(view==='feed')showFeed();
 if(view==='charts')charts();
 if(view==='listener'&&person)drawListener();
}
async function fmRead(force=false){
 if(!fm||!force&&(document.querySelector('#charts:not([hidden]) [aria-expanded=true],#social:not([hidden]) .feedInsert [aria-expanded=true]')||fmBusy||document.hidden||panel.open||$('singlePost')||((view==='feed'||view==='listener')&&scrollY>300)||document.querySelector('input:focus,textarea:focus,.thread:not([hidden])')))return;
 const n=++fmVersion;fmBusy=true;
 try{
  await fmQueue;
  const {data:revision,error}=await fm.rpc('fm_version');
  if(error)throw error;
  const stamp=JSON.stringify([fmUid,revision]);
  if(!force&&fmStamp===stamp)return;
  const all=await Promise.all([fmRows('fm_listeners','updated_at'),fmRows('fm_events','created_at'),fmRows('fm_responses','event')]);
  if(n!==fmVersion)return;
  fmHydrate(...all);fmStamp=stamp;preloadHot();
  if(fmNotice.textContent.includes('Reconnecting'))fmWarn('');
 }catch(err){fmWarn('Listener activity is unavailable. Reconnecting…');if(force)throw err}
 finally{fmBusy=false}
}
function user(){return db.people.find(p=>p.key===db.session)}
function save(){
 fmPersist();
 accountIcon();
 if(view==='charts'){if($('charts').querySelector('.thread'))updateMetrics();else charts()}
 if(view==='listener'&&!$('listener').querySelector('.thread')){const old=[...document.querySelectorAll('#listener .recentStrip')].map(x=>x.scrollLeft);drawListener();document.querySelectorAll('#listener .recentStrip').forEach((x,i)=>x.scrollLeft=old[i]||0)}
 syncFavourites();updateCounters();
 if(view==='feed'){
  const notice=$('fresh');if(notice)notice.hidden=false;
 }
 for(const lock of document.querySelectorAll('.locked'))lock.unlock?.();
}
function fmField(type,label,autocomplete){
 const i=node('input');i.type=type;i.placeholder=label;i.required=true;i.autocomplete=autocomplete;i.setAttribute('aria-label',label);return i;
}
async function fmLogout(){
 await fmQueue;
 const {error}=await fm.auth.signOut({scope:'local'});
 if(error){fmWarn('Sign out failed. Try again.');return}
 forgetPlayback=true;try{sessionStorage.removeItem(playbackKey);localStorage.removeItem(playbackKey)}catch{}
 location.reload();
}
// Authenticate first. A random handle keeps emails and Google names private.
async function fmSession(session,done){
 const uid=session?.user.id||null;
 if(fmUid!==uid){canEditFM=false;leaveStudio()}
 fmUid=uid;
 await fmRead(true);
 if(!uid||fmUid!==uid)return;
 for(let attempt=0;!user()&&attempt<3;attempt++){
  const name='listener_'+crypto.randomUUID().slice(0,8);
  const {error}=await fm.from('fm_listeners').insert({name});
  // Another tab may have created the listener while we were loading.
  if(error&&error.code!=='23505')throw error;
  await fmRead(true);
  if(fmUid!==uid)return;
 }
 if(!user())throw Error('Listener unavailable');
 fm.from('fm_editors').select('user_id').eq('user_id',uid).then?.(({data})=>{
  if(fmUid===uid&&data?.length){canEditFM=true;if(adminJump&&view==='listener'&&person===user()){adminJump=false;openStudio()}if(view==='listener'&&person===user()&&!document.querySelector('.thread'))drawListener()}
 });
 if(panel.open)panel.close();
 done?.();
}
function listenerLabel(name){
 const p=db.people.find(p=>p.name===name);return p?.displayName||p?.username||name;
}
function signIn(done,create=false){
 if(!fm)return modal('+TAP IN',node('p','','Sign-in is unavailable. Please reload the page.'));
 if(fmUid&&!user())return fmSession({user:{id:fmUid}},done).catch(()=>fmWarn('Unable to load your profile. Please retry.'));
 const form=node('form','fmForm'),email=fmField('email','Email','email'),pass=fmField('password','Password',create?'new-password':'current-password');
 const submit=node('button','button primary',create?'Create account':'Sign in'),status=node('small');
 status.role='status';if(create){pass.minLength=8;pass.placeholder='Password · 8 characters minimum'}
 const google=button('Continue with Google',async()=>{
  const {error}=await fm.auth.signInWithOAuth({provider:'google',options:{redirectTo:fmReturn}});
  if(error)status.textContent=error.message;
 },'button');
 google.classList.add('googleLogin');
 google.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" width="20" height="20" viewBox="0 0 18 18"><path fill="#4285F4" d="M17.64 9.205c0-.637-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.909c1.702-1.567 2.683-3.875 2.683-6.614Z"/><path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.957-2.181l-2.91-2.258c-.805.54-1.836.859-3.047.859-2.344 0-4.328-1.583-5.035-3.711H.957v2.332A9 9 0 0 0 9 18Z"/><path fill="#FBBC05" d="M3.965 10.709A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.283-1.709V4.959H.957A9 9 0 0 0 0 9c0 1.452.348 2.827.957 4.041Z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.508.454 3.44 1.346l2.581-2.581C13.463.892 11.426 0 9 0A9 9 0 0 0 .957 4.959l3.008 2.332C4.672 5.163 6.656 3.58 9 3.58Z"/></svg>');
 google.hidden=true;
 fetch(fmUrl+'/auth/v1/settings',{headers:{apikey:fmPublic}}).then(r=>r.json()).then(x=>google.hidden=!x.external?.google).catch(()=>{});
 const toggle=button(create?'Already a listener? Sign in':'Create an account',()=>signIn(done,!create));
 form.append(google,email,pass,submit,status,toggle,node('small','','Your profile and listening activity are public. Your email stays private.'));
 if(!create)form.append(button('Forgot password?',async()=>{
  if(!email.reportValidity())return;
  const {error}=await fm.auth.resetPasswordForEmail(email.value.trim(),{redirectTo:fmReturn});
  status.textContent=error?.message||'Check your inbox for the reset link.';
 }));
 form.onsubmit=async e=>{
  e.preventDefault();submit.disabled=true;status.textContent='Connecting…';
  try{
   const credentials={email:email.value.trim(),password:pass.value};
   const {data,error}=create?await fm.auth.signUp({...credentials,options:{emailRedirectTo:fmReturn}}):await fm.auth.signInWithPassword(credentials);
   if(error){status.textContent=error.message;return}
   pass.value='';
   if(!data.session){status.textContent='Check your email to confirm your account, then sign in.';return}
   await fmSession(data.session,done);
  }catch{status.textContent='Unable to connect. Please try again.'}
  finally{submit.disabled=false}
 };
 modal('+TAP IN',form,themeButton(),button('Tour & tips',fmGuide.settings));
}
function fmRecover(){
 const form=node('form','fmForm'),pass=fmField('password','New password','new-password'),status=node('small');pass.minLength=8;
 form.append(pass,node('button','button primary','Save password'),status);
 form.onsubmit=async e=>{e.preventDefault();const {error}=await fm.auth.updateUser({password:pass.value});if(error)status.textContent=error.message;else location.reload()};
 modal('Reset password',form);
}
async function fmStart(){
 if(!fm)return fmWarn(navigator.onLine?'Listener service unavailable. Reload to reconnect.':'Offline · Browse the catalogue. Reconnect for music and listener activity.');
 const url=new URL(location.href),code=url.searchParams.get('code');
 let recovery=false;
 if(code){
  const {data,error}=await fm.auth.exchangeCodeForSession(code);
  recovery=data?.redirectType==='recovery';
  url.searchParams.delete('code');history.replaceState(null,'',url);
  if(error)fmWarn('Link expired or opened in another browser. Sign in again.');
 }
 const {data}=await fm.auth.getSession();
 await fmSession(data.session);
 if(recovery)fmRecover();
 fm.auth.onAuthStateChange((event,session)=>{
  if(event==='SIGNED_OUT'&&fmUid||event==='SIGNED_IN'&&fmUid&&session?.user.id!==fmUid)location.reload();
 });
 setInterval(()=>fmRead(),15000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)fmRead()});
}
function preferences(p,done){
 const deck=releases.slice().reverse(),known=new Set(p.known||[]),area=node('div','swipe'),status=node('small'),finish=button('Finish',complete,'button primary');
 let index=0,busy=false;
 function complete(){
  if(panel.open===false)return;
  p.known=[...known];p.unheard=deck.filter((r,i)=>(i<index||p.unheard?.includes(r.key))&&!known.has(r.key)).map(r=>r.key);
  if(p!==user())return;
  save();panel.close();done?.();
 }
 function draw(){
  if(index===deck.length){complete();return}
  const r=deck[index],card=node('div','gesture'),actions=node('div','swipe-actions');
  status.textContent=(index+1)+' / '+deck.length+' · '+known.size+' tapped in';
  card.append(cover(r),node('h3','',r.title),node('p','',r.artists.join(' · ')));addCredit(card,r);
  let start=null;
  function choose(right){
   if(busy)return;busy=true;
   if(right)known.add(r.key);else known.delete(r.key);
   index++;
   const end=()=>{busy=false;if(panel.open&&area.isConnected)draw()};
   if(reduce.matches)return end();
   card.animate([{transform:card.style.transform||'none'},{transform:'translateX('+(right?120:-120)+'%) rotate('+(right?16:-16)+'deg)'}],{duration:185,easing:'ease-in'}).onfinish=end;
  }
  card.onpointerdown=e=>{if(e.isPrimary){start=e.clientX;card.setPointerCapture(e.pointerId)}};
  card.onpointermove=e=>{if(start===null||busy)return;const d=e.clientX-start;card.style.transform='translateX('+d+'px) rotate('+d/24+'deg)'};
  card.onpointerup=e=>{if(start===null)return;const dx=e.clientX-start;start=null;if(Math.abs(dx)>45)choose(dx>0);else card.style.transform=''};
  card.onpointercancel=()=>{start=null;card.style.transform=''};
  actions.append(button("Haven’t heard it",()=>choose(false)),button('Tapped in',()=>choose(true),'button primary'));
  area.replaceChildren(card,actions);
 }
 modal('Which projects do you know?',node('p','','Swipe right if you know it. Swipe left if it’s new to you.'),status,area,finish);
 draw();
}
function account(){
 const p=user();if(!p)return signIn(()=>listener(user()));
 listener(p);
}
$('account').onclick=account;
$('bell').onclick=()=>{const show=()=>{changeView('notifications');fmRead()};user()?show():signIn(show)};
paintBell();
function refresh(){save()}
function like(t){
 if(!user())return signIn(()=>like(t));
 const likes=user().likes,i=likes.indexOf(t.id);
 if(i<0){likes.unshift(t.id);record('liked',t)}else {likes.splice(i,1);record('unliked',t)}
 refresh();
}
function trackRow(t,queue=null,isolated=false){
 const row=node('li','song-row'),b=button('',()=>play(t.r,t.i,queue),'track-row');
 b.dataset.track=t.id;b.setAttribute('aria-label','Play '+t.title);
 const title=node('span','track-title',t.title);title.append(node('small','',t.artist));
 if(queue){row.classList.add('with-thumb');row.append(cover(t.r))}

 b.append(node('span','track-number',String(t.i+1).padStart(2,'0')),title,node('span','track-duration',t.duration));
 row.append(b,reactions(t,null,isolated,queue));return row;
}
const norm=s=>s.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]/gu,'');
$('search').setAttribute('aria-label','Search');
$('search').className='icon';
$('search').replaceChildren(icon('M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L21 21'));
function closeSearch(){
 $('finder').hidden=true;$('search').setAttribute('aria-expanded','false');document.body.classList.remove('searching');
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('finder').hidden){closeSearch();$('search').focus()}});
$('search').onclick=()=>{
 if(!$('finder').hidden){closeSearch();return}
 $('finder').hidden=false;$('search').setAttribute('aria-expanded','true');document.body.classList.add('searching');
 const input=node('input'),results=node('div','search-results');
 input.type='search';input.placeholder='Artist, project or song';input.setAttribute('aria-label',input.placeholder);
 input.oninput=()=>{
  results.replaceChildren();const q=norm(input.value);if(!q)return;
  function section(title,items,make){
   if(items.length)results.append(node('h3','',title),...items.map(make));
  }
  section('Listeners',db.people.filter(p=>norm([p.username,p.displayName].join(' ')).includes(q)),p=>author(p.name));
  section('Artists',artists.filter(n=>norm(n).includes(q)),n=>button(n,()=>profile(n)));
  section('Projects',releases.filter(r=>norm([r.title,...r.aliases||[],...r.artists].join(' ')).includes(q)),r=>releaseButton(r,()=>goTo(r)));
  section('Songs',tracks.filter(t=>norm(t.title).includes(q)||norm(t.artist).includes(q)),t=>button(t.title+' · '+t.artist,()=>play(t.r,t.i)));
  if(!results.childElementCount)results.append(node('p','','No matches. Try a different spelling.'));
 };
 const addProject=()=>results.append(button('Missing a project? Submit music',()=>fmGuide.submit(),'button'));
 const searchInput=input.oninput;input.oninput=()=>{searchInput();addProject()};addProject();
 const line=node('div','query');line.append(input,labelled('Clear search and close','M5 5L19 19M19 5L5 19',closeSearch));
 $('finder').replaceChildren(line,results);input.focus({preventScroll:true});
};
function goTo(r,t){
 leaveStudio();
 closeSearch();
 panel.close();
 if(!browsing()){views.shelf='flow';changeView('shelf')}
 else if(view==='profile')profile(r.artists[0],r);
 focusRelease(r);
 const target=t?$('tracklist').children[t.i]:$('shelfView');
 target.scrollIntoView({block:t?'center':'start',behavior:motion()});
}
let chart=-1;
function count(n,label){return n+' '+label+(n===1?'':'s')}
function charts(animate=false){
 
 const root=$('charts'),stats=node('div','stats'),intro=node('div','intro');
 const data=windowStats(),total=data.events.filter(x=>x.verb==='played').length;
 for(const [value,label,action] of [[releases.length,'Projects','shelf'],[artists.length,'Artists','artists'],[tracks.length,'Tracks','timeline']]){
  const stat=button('',()=>changeView(action)),num=node('strong');countUp(num,value,animate);stat.append(num,node('small','',label));stats.append(stat);
 }
 const greeting=node('div','greeting');
 greeting.append(node('small','pride','Proudly South African (Pitori)'),node('h1','','Charts'));
 intro.append(greeting,stats);
 root.replaceChildren(intro,chartBar(),metrics(data,total,animate),listenerBoard(),chartGrid(data),leaders(data));
 markTrack();
}

const reloading=performance.getEntriesByType('navigation')[0]?.type==='reload';
const playbackKey='fm-playback-v1';
let restore=null;
try{
 const saved=JSON.parse(sessionStorage.getItem(playbackKey)||localStorage.getItem(playbackKey)||'null');
 if(saved&&tracks.some(t=>t.id===saved.id)&&Number.isFinite(saved.ms)&&saved.ms>=0)restore=saved;
}catch{}
let playlist=null;
let current=releases[initial],song=byAlbum.get(current)[0],controller,ready=false,playing=false,wantsPlay=false,counted=false,position=0,watchdog,endTimer;
let resumeAt=0,lastSaved=0,forgetPlayback=false;
if(restore){
 song=tracks.find(t=>t.id===restore.id);current=song.r;
 resumeAt=restore.ms;position=resumeAt;
}
function rememberPlayback(force=false){
 if(!counted||forgetPlayback||(!force&&Date.now()-lastSaved<1500))return;
 lastSaved=Date.now();
 const ms=durationMs&&position>=durationMs-1300?0:position;
 const data=JSON.stringify({id:song.id,ms});
 try{sessionStorage.setItem(playbackKey,data);localStorage.setItem(playbackKey,data)}catch{}
}
addEventListener('pagehide',()=>rememberPlayback(true));
document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberPlayback(true)});
const triangle='M6 3V21L21 12Z',pausePath='M5 3H10V21H5ZM14 3H19V21H14Z';
$('skip').append(icon('M4 4V20L16 12ZM17 4H20V20H17Z'));
$('expand').append(icon('M3 10h4v4H3zM10 10h4v4h-4zM17 10h4v4h-4z'));
function provider(open){
 if(open&&theatre.open)theatre.close();
 $('provider').hidden=!open;scheduleIdle();$('expand').setAttribute('aria-expanded',String(open));
}
$('expand').onclick=()=>provider($('provider').hidden);
function markTrack(){
 for(const b of document.querySelectorAll('[data-track]'))b.setAttribute('aria-current',String(b.dataset.track===song.id&&counted));
}
function sync(){
 $('handoff').href=$('previewLink').href='https://open.spotify.com/track/'+song.id;
 $('previewLink').hidden=!(durationMs>0&&durationMs<31000);
 $('thumb').src=current.art;$('song').textContent=song.title;
 $('origin').textContent=(playing?'Playing':wantsPlay?'Loading':'Paused')+' · '+current.title;
 $('source').title=song.artist+' · '+current.title;
 $('toggle').setAttribute('aria-label',playing?'Pause':'Play');
 $('toggle').replaceChildren(icon(playing?pausePath:triangle));
 markTrack();if(theatre.open)paintTheatre();
}
$('source').onclick=()=>{provider(false);goTo(current,song)};
function advance(){
 if(playlist?.length){
  const next=playlist[(playlist.indexOf(song)+1)%playlist.length];
  if(next===song){counted=false;controller?.seek?.(0)}
  play(next.r,next.i,playlist);
 }else if(song.i+1<byAlbum.get(current).length)play(current,song.i+1);
 else play(releases[(releases.indexOf(current)+1)%releases.length]);
}
$('skip').onclick=advance;
$('toggle').onclick=()=>{
 if(playing){wantsPlay=false;clearTimeout(watchdog);clearTimeout(endTimer);controller.pause()}
 else play(current,song.i,playlist);
};
function fallback(){
 const f=node('iframe');f.title='Spotify';f.allow='autoplay; encrypted-media';
 f.src='https://open.spotify.com/embed/track/'+song.id;
 $('radioMount').replaceChildren(f);provider(true);
}
let failed=false,loaded=song.id;
function play(r,index=0,queue=null){
 initialSelection=false;playlist=queue;
 clearTimeout(watchdog);clearTimeout(endTimer);
 const t=byAlbum.get(r)[index];
 if(t.id!==song.id){resumeAt=0;playing=false;position=0;durationMs=0;counted=false}
 current=r;song=t;wantsPlay=true;
 if(failed){sync();fallback();return}
 if(ready){
  if(loaded!==t.id){loaded=t.id;controller.loadUri('spotify:track:'+t.id)}
  if(resumeAt>0){
   try{controller.seek?.(Math.floor(resumeAt/1000))}catch{}
   resumeAt=0;
  }
  controller.play();
 }
 sync();
 watchdog=setTimeout(()=>{if(!playing){if(ready)wantsPlay=false;sync();provider(true)}},4500);
}
function queueFollowing(delay){
 clearTimeout(endTimer);
 const selected=song;
 endTimer=setTimeout(()=>{
  if(song!==selected||!wantsPlay)return;
  counted=false;position=0;
  advance();
 },delay);
}
function playback({data:d}){
 if(d.playingURI && !d.playingURI.endsWith(song.id))return;
 if(d.isBuffering)return;
 const last=position;
 if(resumeAt&&d.isPaused&&!wantsPlay)return;
 if(!d.isPaused)resumeAt=0;
 position=d.position||0;durationMs=d.duration||durationMs;
 $('previewLink').hidden=!(durationMs>0&&durationMs<31000);progressAt=performance.now();
 const changed=playing!==!d.isPaused;
 const ended=counted&&wantsPlay&&d.isPaused&&d.duration>0&&Math.max(position,last)>=d.duration-1300;
 playing=!d.isPaused;
 if(playing){
  if(wantsPlay&&!counted&&!$('provider').hidden)provider(false);
  wantsPlay=true;clearTimeout(watchdog);clearTimeout(endTimer);
  if(!counted){
   counted=true;if(user()){record('played',song);db.plays[song.id]=(db.plays[song.id]||0)+1;save()}if(view==='feed')refreshPicks();
  }
  // Some previews stop sending updates when Spotify shows its end screen.
  if(d.duration>0 && d.duration-position<6500)queueFollowing(Math.max(0,d.duration-position)+500);
 }else if(ended)queueFollowing(180);
 else if(changed){wantsPlay=false;clearTimeout(endTimer)}
 rememberPlayback(changed||ended);
 if(changed||ended){if(!playing&&!ended)startedAt=0;sync();scheduleIdle()}
}
for(const link of [$('previewLink'),$('handoff')])link.onclick=()=>{if(playing)$('toggle').click()};
window.onSpotifyIframeApiReady=api=>{
 const preload=new MutationObserver(()=>{
  const frame=$('radioMount').querySelector('iframe');
  if(frame){if(!frame.allow.includes('encrypted-media'))frame.allow+='; encrypted-media';frame.loading='eager';preload.disconnect()}
 });
 preload.observe($('radioMount'),{childList:true,subtree:true});
 const slot=node('div');$('radioMount').replaceChildren(slot);
 loaded=song.id;api.createController(slot,{uri:'spotify:track:'+loaded,width:'100%',height:80},player=>{
  controller=player;player.addListener('playback_update',playback);
  player.addListener('ready',()=>{if(!ready){ready=true;if(wantsPlay)play(current,song.i,playlist);else if(loaded!==song.id){loaded=song.id;controller.loadUri('spotify:track:'+loaded)}}});
 });
};
const script=node('script');script.src='https://open.spotify.com/embed/iframe-api/v1';
script.onerror=()=>{failed=true;if(wantsPlay)fallback()};document.head.append(script);
accountIcon();

// IANA zone.tab country mappings
const zoneCountries={"Europe/Andorra":"AD","Asia/Dubai":"AE","Asia/Kabul":"AF","America/Antigua":"AG","America/Anguilla":"AI","Europe/Tirane":"AL","Asia/Yerevan":"AM","Africa/Luanda":"AO","Antarctica/McMurdo":"AQ","Antarctica/Casey":"AQ","Antarctica/Davis":"AQ","Antarctica/DumontDUrville":"AQ","Antarctica/Mawson":"AQ","Antarctica/Palmer":"AQ","Antarctica/Rothera":"AQ","Antarctica/Syowa":"AQ","Antarctica/Troll":"AQ","Antarctica/Vostok":"AQ","America/Argentina/Buenos_Aires":"AR","America/Argentina/Cordoba":"AR","America/Argentina/Salta":"AR","America/Argentina/Jujuy":"AR","America/Argentina/Tucuman":"AR","America/Argentina/Catamarca":"AR","America/Argentina/La_Rioja":"AR","America/Argentina/San_Juan":"AR","America/Argentina/Mendoza":"AR","America/Argentina/San_Luis":"AR","America/Argentina/Rio_Gallegos":"AR","America/Argentina/Ushuaia":"AR","Pacific/Pago_Pago":"AS","Europe/Vienna":"AT","Australia/Lord_Howe":"AU","Antarctica/Macquarie":"AU","Australia/Hobart":"AU","Australia/Melbourne":"AU","Australia/Sydney":"AU","Australia/Broken_Hill":"AU","Australia/Brisbane":"AU","Australia/Lindeman":"AU","Australia/Adelaide":"AU","Australia/Darwin":"AU","Australia/Perth":"AU","Australia/Eucla":"AU","America/Aruba":"AW","Europe/Mariehamn":"AX","Asia/Baku":"AZ","Europe/Sarajevo":"BA","America/Barbados":"BB","Asia/Dhaka":"BD","Europe/Brussels":"BE","Africa/Ouagadougou":"BF","Europe/Sofia":"BG","Asia/Bahrain":"BH","Africa/Bujumbura":"BI","Africa/Porto-Novo":"BJ","America/St_Barthelemy":"BL","Atlantic/Bermuda":"BM","Asia/Brunei":"BN","America/La_Paz":"BO","America/Kralendijk":"BQ","America/Noronha":"BR","America/Belem":"BR","America/Fortaleza":"BR","America/Recife":"BR","America/Araguaina":"BR","America/Maceio":"BR","America/Bahia":"BR","America/Sao_Paulo":"BR","America/Campo_Grande":"BR","America/Cuiaba":"BR","America/Santarem":"BR","America/Porto_Velho":"BR","America/Boa_Vista":"BR","America/Manaus":"BR","America/Eirunepe":"BR","America/Rio_Branco":"BR","America/Nassau":"BS","Asia/Thimphu":"BT","Africa/Gaborone":"BW","Europe/Minsk":"BY","America/Belize":"BZ","America/St_Johns":"CA","America/Halifax":"CA","America/Glace_Bay":"CA","America/Moncton":"CA","America/Goose_Bay":"CA","America/Blanc-Sablon":"CA","America/Toronto":"CA","America/Iqaluit":"CA","America/Atikokan":"CA","America/Winnipeg":"CA","America/Resolute":"CA","America/Rankin_Inlet":"CA","America/Regina":"CA","America/Swift_Current":"CA","America/Edmonton":"CA","America/Cambridge_Bay":"CA","America/Inuvik":"CA","America/Vancouver":"CA","America/Creston":"CA","America/Dawson_Creek":"CA","America/Fort_Nelson":"CA","America/Whitehorse":"CA","America/Dawson":"CA","Indian/Cocos":"CC","Africa/Kinshasa":"CD","Africa/Lubumbashi":"CD","Africa/Bangui":"CF","Africa/Brazzaville":"CG","Europe/Zurich":"CH","Africa/Abidjan":"CI","Pacific/Rarotonga":"CK","America/Santiago":"CL","America/Coyhaique":"CL","America/Punta_Arenas":"CL","Pacific/Easter":"CL","Africa/Douala":"CM","Asia/Shanghai":"CN","Asia/Urumqi":"CN","America/Bogota":"CO","America/Costa_Rica":"CR","America/Havana":"CU","Atlantic/Cape_Verde":"CV","America/Curacao":"CW","Indian/Christmas":"CX","Asia/Nicosia":"CY","Asia/Famagusta":"CY","Europe/Prague":"CZ","Europe/Berlin":"DE","Europe/Busingen":"DE","Africa/Djibouti":"DJ","Europe/Copenhagen":"DK","America/Dominica":"DM","America/Santo_Domingo":"DO","Africa/Algiers":"DZ","America/Guayaquil":"EC","Pacific/Galapagos":"EC","Europe/Tallinn":"EE","Africa/Cairo":"EG","Africa/El_Aaiun":"EH","Africa/Asmara":"ER","Europe/Madrid":"ES","Africa/Ceuta":"ES","Atlantic/Canary":"ES","Africa/Addis_Ababa":"ET","Europe/Helsinki":"FI","Pacific/Fiji":"FJ","Atlantic/Stanley":"FK","Pacific/Chuuk":"FM","Pacific/Pohnpei":"FM","Pacific/Kosrae":"FM","Atlantic/Faroe":"FO","Europe/Paris":"FR","Africa/Libreville":"GA","Europe/London":"GB","America/Grenada":"GD","Asia/Tbilisi":"GE","America/Cayenne":"GF","Europe/Guernsey":"GG","Africa/Accra":"GH","Europe/Gibraltar":"GI","America/Nuuk":"GL","America/Danmarkshavn":"GL","America/Scoresbysund":"GL","America/Thule":"GL","Africa/Banjul":"GM","Africa/Conakry":"GN","America/Guadeloupe":"GP","Africa/Malabo":"GQ","Europe/Athens":"GR","Atlantic/South_Georgia":"GS","America/Guatemala":"GT","Pacific/Guam":"GU","Africa/Bissau":"GW","America/Guyana":"GY","Asia/Hong_Kong":"HK","America/Tegucigalpa":"HN","Europe/Zagreb":"HR","America/Port-au-Prince":"HT","Europe/Budapest":"HU","Asia/Jakarta":"ID","Asia/Pontianak":"ID","Asia/Makassar":"ID","Asia/Jayapura":"ID","Europe/Dublin":"IE","Asia/Jerusalem":"IL","Europe/Isle_of_Man":"IM","Asia/Kolkata":"IN","Indian/Chagos":"IO","Asia/Baghdad":"IQ","Asia/Tehran":"IR","Atlantic/Reykjavik":"IS","Europe/Rome":"IT","Europe/Jersey":"JE","America/Jamaica":"JM","Asia/Amman":"JO","Asia/Tokyo":"JP","Africa/Nairobi":"KE","Asia/Bishkek":"KG","Asia/Phnom_Penh":"KH","Pacific/Tarawa":"KI","Pacific/Kanton":"KI","Pacific/Kiritimati":"KI","Indian/Comoro":"KM","America/St_Kitts":"KN","Asia/Pyongyang":"KP","Asia/Seoul":"KR","Asia/Kuwait":"KW","America/Cayman":"KY","Asia/Almaty":"KZ","Asia/Qyzylorda":"KZ","Asia/Qostanay":"KZ","Asia/Aqtobe":"KZ","Asia/Aqtau":"KZ","Asia/Atyrau":"KZ","Asia/Oral":"KZ","Asia/Vientiane":"LA","Asia/Beirut":"LB","America/St_Lucia":"LC","Europe/Vaduz":"LI","Asia/Colombo":"LK","Africa/Monrovia":"LR","Africa/Maseru":"LS","Europe/Vilnius":"LT","Europe/Luxembourg":"LU","Europe/Riga":"LV","Africa/Tripoli":"LY","Africa/Casablanca":"MA","Europe/Monaco":"MC","Europe/Chisinau":"MD","Europe/Podgorica":"ME","America/Marigot":"MF","Indian/Antananarivo":"MG","Pacific/Majuro":"MH","Pacific/Kwajalein":"MH","Europe/Skopje":"MK","Africa/Bamako":"ML","Asia/Yangon":"MM","Asia/Ulaanbaatar":"MN","Asia/Hovd":"MN","Asia/Macau":"MO","Pacific/Saipan":"MP","America/Martinique":"MQ","Africa/Nouakchott":"MR","America/Montserrat":"MS","Europe/Malta":"MT","Indian/Mauritius":"MU","Indian/Maldives":"MV","Africa/Blantyre":"MW","America/Mexico_City":"MX","America/Cancun":"MX","America/Merida":"MX","America/Monterrey":"MX","America/Matamoros":"MX","America/Chihuahua":"MX","America/Ciudad_Juarez":"MX","America/Ojinaga":"MX","America/Mazatlan":"MX","America/Bahia_Banderas":"MX","America/Hermosillo":"MX","America/Tijuana":"MX","Asia/Kuala_Lumpur":"MY","Asia/Kuching":"MY","Africa/Maputo":"MZ","Africa/Windhoek":"NA","Pacific/Noumea":"NC","Africa/Niamey":"NE","Pacific/Norfolk":"NF","Africa/Lagos":"NG","America/Managua":"NI","Europe/Amsterdam":"NL","Europe/Oslo":"NO","Asia/Kathmandu":"NP","Pacific/Nauru":"NR","Pacific/Niue":"NU","Pacific/Auckland":"NZ","Pacific/Chatham":"NZ","Asia/Muscat":"OM","America/Panama":"PA","America/Lima":"PE","Pacific/Tahiti":"PF","Pacific/Marquesas":"PF","Pacific/Gambier":"PF","Pacific/Port_Moresby":"PG","Pacific/Bougainville":"PG","Asia/Manila":"PH","Asia/Karachi":"PK","Europe/Warsaw":"PL","America/Miquelon":"PM","Pacific/Pitcairn":"PN","America/Puerto_Rico":"PR","Asia/Gaza":"PS","Asia/Hebron":"PS","Europe/Lisbon":"PT","Atlantic/Madeira":"PT","Atlantic/Azores":"PT","Pacific/Palau":"PW","America/Asuncion":"PY","Asia/Qatar":"QA","Indian/Reunion":"RE","Europe/Bucharest":"RO","Europe/Belgrade":"RS","Europe/Kaliningrad":"RU","Europe/Moscow":"RU","Europe/Simferopol":"UA","Europe/Kirov":"RU","Europe/Volgograd":"RU","Europe/Astrakhan":"RU","Europe/Saratov":"RU","Europe/Ulyanovsk":"RU","Europe/Samara":"RU","Asia/Yekaterinburg":"RU","Asia/Omsk":"RU","Asia/Novosibirsk":"RU","Asia/Barnaul":"RU","Asia/Tomsk":"RU","Asia/Novokuznetsk":"RU","Asia/Krasnoyarsk":"RU","Asia/Irkutsk":"RU","Asia/Chita":"RU","Asia/Yakutsk":"RU","Asia/Khandyga":"RU","Asia/Vladivostok":"RU","Asia/Ust-Nera":"RU","Asia/Magadan":"RU","Asia/Sakhalin":"RU","Asia/Srednekolymsk":"RU","Asia/Kamchatka":"RU","Asia/Anadyr":"RU","Africa/Kigali":"RW","Asia/Riyadh":"SA","Pacific/Guadalcanal":"SB","Indian/Mahe":"SC","Africa/Khartoum":"SD","Europe/Stockholm":"SE","Asia/Singapore":"SG","Atlantic/St_Helena":"SH","Europe/Ljubljana":"SI","Arctic/Longyearbyen":"SJ","Europe/Bratislava":"SK","Africa/Freetown":"SL","Europe/San_Marino":"SM","Africa/Dakar":"SN","Africa/Mogadishu":"SO","America/Paramaribo":"SR","Africa/Juba":"SS","Africa/Sao_Tome":"ST","America/El_Salvador":"SV","America/Lower_Princes":"SX","Asia/Damascus":"SY","Africa/Mbabane":"SZ","America/Grand_Turk":"TC","Africa/Ndjamena":"TD","Indian/Kerguelen":"TF","Africa/Lome":"TG","Asia/Bangkok":"TH","Asia/Dushanbe":"TJ","Pacific/Fakaofo":"TK","Asia/Dili":"TL","Asia/Ashgabat":"TM","Africa/Tunis":"TN","Pacific/Tongatapu":"TO","Europe/Istanbul":"TR","America/Port_of_Spain":"TT","Pacific/Funafuti":"TV","Asia/Taipei":"TW","Africa/Dar_es_Salaam":"TZ","Europe/Kyiv":"UA","Africa/Kampala":"UG","Pacific/Midway":"UM","Pacific/Wake":"UM","America/New_York":"US","America/Detroit":"US","America/Kentucky/Louisville":"US","America/Kentucky/Monticello":"US","America/Indiana/Indianapolis":"US","America/Indiana/Vincennes":"US","America/Indiana/Winamac":"US","America/Indiana/Marengo":"US","America/Indiana/Petersburg":"US","America/Indiana/Vevay":"US","America/Chicago":"US","America/Indiana/Tell_City":"US","America/Indiana/Knox":"US","America/Menominee":"US","America/North_Dakota/Center":"US","America/North_Dakota/New_Salem":"US","America/North_Dakota/Beulah":"US","America/Denver":"US","America/Boise":"US","America/Phoenix":"US","America/Los_Angeles":"US","America/Anchorage":"US","America/Juneau":"US","America/Sitka":"US","America/Metlakatla":"US","America/Yakutat":"US","America/Nome":"US","America/Adak":"US","Pacific/Honolulu":"US","America/Montevideo":"UY","Asia/Samarkand":"UZ","Asia/Tashkent":"UZ","Europe/Vatican":"VA","America/St_Vincent":"VC","America/Caracas":"VE","America/Tortola":"VG","America/St_Thomas":"VI","Asia/Ho_Chi_Minh":"VN","Pacific/Efate":"VU","Pacific/Wallis":"WF","Pacific/Apia":"WS","Asia/Aden":"YE","Indian/Mayotte":"YT","Africa/Johannesburg":"ZA","Africa/Lusaka":"ZM","Africa/Harare":"ZW"};
function zoneNow(){return user()?.zone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'}
function flagFor(z){
 const cc=zoneCountries[z];return cc?String.fromCodePoint(...[...cc].map(c=>127397+c.charCodeAt(0))):'';
}
function stamp(ms,z=zoneNow()){
 const d=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:z,month:'short',day:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms).map(x=>[x.type,x.value]));
 return d.day+' '+d.month+" '"+d.year+' · '+d.hour+':'+d.minute;
}
function timeSetting(p){
 const label=node('label','zoneSetting','Time zone'),select=node('select'),sample=node('small');
 select.setAttribute('aria-label','Time zone');
 const names=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(['en'],{type:'region'}):null;
 const zones=Object.entries(zoneCountries).map(([z,cc])=>[z,(names?.of(cc)||cc)+' · '+z.split('/').at(-1).replaceAll('_',' ')]).sort((a,b)=>a[1].localeCompare(b[1]));
 select.append(new Option('Automatic · '+Intl.DateTimeFormat().resolvedOptions().timeZone,''),new Option('UTC','UTC'));
 for(const [z,name] of zones){
  try{new Intl.DateTimeFormat('en',{timeZone:z})}catch{continue}
  select.append(new Option(flagFor(z)+' '+name,z));
 }
 select.value=p.zone||'';
 select.onchange=()=>{const z=select.value||Intl.DateTimeFormat().resolvedOptions().timeZone;sample.textContent=flagFor(z)+' '+stamp(Date.now(),z)+' · '+z};
 select.onchange();label.append(select,sample);return {label,select};
}
function printTime(ctx,ms,z,right,y){
 z=z||zoneNow();ctx.save();ctx.textAlign='right';ctx.fillStyle='#090909';ctx.font='400 30px Arial,sans-serif';
 const date=stamp(ms,z);ctx.fillText(date,right,y);const x=right-ctx.measureText(date).width-16;
 if(zoneCountries[z]==='ZA'){
  ctx.translate(x-51,y-31);ctx.scale(1.7,1.7);ctx.beginPath();ctx.rect(0,0,30,20);ctx.clip();
  ctx.fillStyle='#e03c31';ctx.fillRect(0,0,30,10);ctx.fillStyle='#001489';ctx.fillRect(0,10,30,10);
  for(const [color,w] of [['white',10],['#007749',6]]){
   ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(-6,-4);ctx.lineTo(15,10);ctx.lineTo(-6,24);ctx.stroke();
   ctx.beginPath();ctx.moveTo(15,10);ctx.lineTo(30,10);ctx.stroke();
  }
  for(const [color,a] of [['#ffb81c',11.4],['#000',9]]){
   ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,10-a*2/3);ctx.lineTo(a,10);ctx.lineTo(0,10+a*2/3);ctx.fill();
  }
 }else{ctx.font='32px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';ctx.fillText(flagFor(z)||z,x,y,95)}
 ctx.restore();
}
function printName(ctx,msg,x,y,width,center=false,size=38,weight=800){
 ctx.save();ctx.fillStyle='#090909';ctx.textAlign=center?'center':'left';ctx.font=weight+' '+size+'px Arial,sans-serif';
 const lines=[];let line='';
 for(const word of msg.trim().split(/\s+/)){
  const next=line?line+' '+word:word;
  if(ctx.measureText(next).width<=width){line=next;continue}
  if(line)lines.push(line);line='';
  for(const char of word){if(ctx.measureText(line+char).width>width){lines.push(line);line=''}line+=char}
 }
 if(line)lines.push(line);
 lines.forEach((l,i)=>ctx.fillText(l,x,y+(i-(center?(lines.length-1)/2:0))*(size+5)));
 ctx.restore();return lines.length;
}
function pollBox(item){
 const poll=item.poll,m=item.match,box=node('section','pollBox'),status=node('small'),alert=node('small');
 const choices=m.ids.map((id,i)=>{
  const b=button('',()=>vote(i),'voteChoice');
  b.append(node('strong','',m.isArtist?id:releases.find(r=>r.key===id).title),node('span'));return b
 });
 function vote(choice){
  if(Date.now()>=poll.ends)return paint();
  if(!user())return signIn(()=>vote(choice));
  const old=poll.votes;
  poll.votes=old.filter(v=>v.key!==user().key).concat({key:user().key,choice});
  try{fmRespond(item);alert.textContent=''}
  catch{poll.votes=old;alert.textContent='Browser storage is full. Your vote was not saved.'}
  refreshPolls();
 }
 function paint(){
  const mins=Math.ceil((poll.ends-Date.now())/60000),closed=mins<=0,total=poll.votes.length;
  const mine=poll.votes.find(v=>v.key===user()?.key)?.choice;
  const first=total?Math.round(100*poll.votes.filter(v=>v.choice===0).length/total):0;
  choices.forEach((b,i)=>{
   const percent=i&&total?100-first:first;
   b.disabled=closed;b.setAttribute('aria-pressed',String(i===mine));b.style.setProperty('--votes',(mine!=null||closed?percent:0)+'%');
   b.lastChild.textContent=mine!=null||closed?percent+'%':'Vote';
  });
  const left=mins>=1440?Math.floor(mins/1440)+'d '+Math.floor(mins%1440/60)+'h':mins>=60?Math.floor(mins/60)+'h '+mins%60+'m':mins+'m';
  status.textContent=count(total,'vote')+' · '+(closed?'Poll closed':left+' left')+(mine!=null&&!closed?' · Tap to change your vote':'');status.title=stamp(poll.ends);
 }
 box.refresh=paint;status.role='status';alert.role='alert';
 box.append(node('strong','',m.isArtist?'Who’s your pick?':'Which project gets your vote?'),...choices,status,alert);
 paint();return box;
}
function refreshPolls(){document.querySelectorAll('.pollBox').forEach(el=>el.refresh())}
setInterval(refreshPolls,10000);document.addEventListener('visibilitychange',refreshPolls);

function record(verb,t){
 db.activity.unshift({verb,id:t.id,name:user()?.name||null,at:Date.now()});
 if(verb==='played'&&user())updateRanks();
}
function listenFrom(t){play(t.r,t.i)}
function author(name){
 const p=db.people.find(p=>p.name===name),b=button('',()=>listener(p),'author');
 b.append(p?ranked(p,'span'):name);return b;
}
let person,followingOnly=false;
function listener(p){
 if(!p)return;
 profileTab="Activity";listenerDays=30;person=p;changeView('listener');drawListener();
}
function relativeTime(ms){
 const mins=Math.floor(Math.max(0,Date.now()-ms)/60000);
 return mins<1?'Just now':mins<60?count(mins,'minute')+' ago':mins<1440?count(Math.floor(mins/60),'hour')+' ago':count(Math.floor(mins/1440),'day')+' ago';
}
function timeButton(ms){
 const b=button(relativeTime(ms),()=>{
  const full=b.getAttribute('aria-expanded')!=='true';
  b.setAttribute('aria-expanded',full);b.textContent=full?stamp(ms):relativeTime(ms);
 },'postTime');
 b.dataset.at=ms;b.title=stamp(ms);b.setAttribute('aria-expanded','false');return b;
}
setInterval(()=>document.querySelectorAll('.postTime[aria-expanded=false]').forEach(b=>b.textContent=relativeTime(+b.dataset.at)),60000);

// The public badge always spans 30 days. Filtered leaderboards use their own window.
function rankTag(rank,days=30){
 const tag=node('span','fmBadge',rank?'#'+rank:'—');
 tag.title='Most Tapped In · '+periodLabel(days)+' · '+(rank?'Rank '+rank:'No plays yet');
 tag.setAttribute('aria-label',tag.title);return tag;
}
function ranked(p,tag='strong',row,days=30){
 const label=node(tag,'rankedName',listenerLabel(p.name));
 const badge=rankTag((row||db.ranks?.get(p.name))?.rank,days);
 if(!row)badge.dataset.listener=p.name;
 label.append(badge);return label;
}
function updateRanks(){
 const home=document.querySelector('#about .listenerBoard');if(home)home.replaceWith(listenerBoard(30,true));
 db.ranks=new Map(listenerRanks(30).map(r=>[r.p.name,r]));
 for(const badge of document.querySelectorAll('.fmBadge[data-listener]')){
  const name=badge.dataset.listener,next=rankTag(db.ranks.get(name)?.rank);
  next.dataset.listener=name;badge.replaceWith(next);
 }
}
function listenerBoard(days=period,home=false){
 const box=node('section','listenerBoard'),heading=node('div','rankHeading'),list=node('div','fmPodium');
 const rows=listenerRanks(days),preview=rows.filter(x=>x.rank).slice(0,5);
 const expand=button('View list',()=>{open=!open;draw()},'rankLink');
 let open=false;
 heading.append(node('h3','','Most Tapped In'));
 if(rows.length>preview.length)heading.append(expand);
 if(!home)box.append(heading);
 box.append(node('small','',home?'Leading listeners · Last 30 days':'Plays over '+periodLabel(days)+' · Unique songs break ties'),list);
 function draw(){
  list.replaceChildren();expand.textContent=open?'Show less':'View list';expand.setAttribute('aria-expanded',String(open));
  for(const row of open?rows:preview){
   const b=button('',()=>listener(row.p),'fmLeader'),copy=node('span');
   copy.append(ranked(row.p,'strong',row,days),node('small','',count(row.plays,'play')+' · '+count(row.songs.size,'song')));
   b.append(avatar(row.p),copy);list.append(b);
  }
 }
 draw();
 if(!rows.length)box.append(node('p','empty','Play a song while signed in to get on the chart.'));
 return box;
}
function cardPick(id,i){
 if(i===3||i===4)return artists.includes(id)?{title:id,art:()=>artistArtwork(id,impactOf(id).own)}:null;
 const t=itemsById.get(id);
 if(!t||!t.r||(i===5)!==id.startsWith('album:'))return null;
 return {title:t.title,art:()=>cover(t.r)};
}
function validTaste(d){
 return [1,7,30].includes(d?.days)&&Array.isArray(d.picks)&&d.picks.length===6&&d.picks.some(Boolean)&&
 d.picks.every((id,i)=>id===null||typeof id==='string'&&cardPick(id,i));
}
const soundLabels=['Hot song','Most played song','Most liked song','Most played artist','Most liked artist','Most played project'];
function soundCounts(data){
 return [[data.events.filter(e=>e.verb==='played').length,'Plays'],[data.likes.length+favEvents(data).length,'Likes'],[data.comments.length,'Comments'],[data.events.filter(e=>e.verb==='shared').length,'Shares']];
}
function soundSnapshot(p,data){
 const {heard,projects,acts}=listeningLibrary(p);
 return {at:Date.now(),rank:db.ranks?.get(p.name)?.rank||0,counts:soundCounts(data).map(x=>x[0]),
  reach:[[heard.length,tracks.length],[projects.length,releases.length],[acts.length,artists.length]]};
}
function soundDetails(d){
 const x=d.snapshot,num=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
 if(!x||!Number.isSafeInteger(x.at)||x.at<=0||x.at>8640000000000000||!num(x.rank)||
 !Array.isArray(x.counts)||x.counts.length!==4||!x.counts.every(num)||
 !Array.isArray(x.reach)||x.reach.length!==3||!x.reach.every(a=>Array.isArray(a)&&a.length===2&&a.every(num)&&a[0]<=a[1]))return null;
 const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(x.at).toUpperCase()+' SAST';
 return {stamp,rank:x.rank,stats:x.counts.map((n,i)=>[n,['Plays','Likes','Comments','Shares'][i]]),
 progress:x.reach.map(([n,total],i)=>[n,total,['Songs','Projects','Artists'][i],total?Math.round(100*n/total):0])};
}
function soundImage(p,d){
 const canvas=node('canvas'),ctx=canvas.getContext('2d'),photos=[];
 canvas.width=1080;canvas.height=1440;
 function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
 function label(text,x,y,size,width,color='#111',weight=800){
  ctx.fillStyle=color;ctx.font=weight+' '+size+'px Arial, sans-serif';ctx.fillText(text,x,y,width);
 }
 function photo(src,x,y,s,fallback){
  rect(x,y,s,s,'#eee');label(fallback.slice(0,1),x+s*.27,y+s*.69,s*.55,s*.66);
  if(!src)return;
  photos.push(new Promise(resolve=>{
   const img=new Image();img.crossOrigin='anonymous';
   img.onload=()=>{const side=Math.min(img.width,img.height);ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,x,y,s,s);resolve(true)};
   img.onerror=()=>resolve(false);img.src=src;
  }));
 }
 const red='#e50912';
 rect(0,0,1080,1440,'#fff');label('+',56,104,80,65,red);label('TAPPED IN FM',116,100,54,490);
 label('MY SOUND  /  '+periodLabel(d.days).toUpperCase(),670,97,32,340,red);
 rect(60,143,960,5,'#101010');
 photo(listenerConfig(p).hidePhoto?null:p.photo,60,185,136,listenerLabel(p.name));
 label(listenerLabel(p.name),225,249,58,635);label('@'+p.username,226,304,34,590,'#555',500);
 const info=soundDetails(d),rank=info?info.rank:db.ranks?.get(p.name)?.rank;
 label(rank?'#'+rank:'—',866,250,60,152,red);label('30D RANK',868,300,25,152,'#555');
 if(info){
  rect(60,355,960,150,'#111');
  info.stats.forEach(([n,title],i)=>{
   const x=92+235*i;
   label(String(n),x,436,70,204,'white');label(title.toUpperCase(),x,478,25,204,'#eee');
  });
  label('CATALOGUE  /  ALL TIME',60,563,27,620,red);
  info.progress.forEach(([n,total,title,pct],i)=>{
   const x=60+326*i;
   label(title,x,612,30,297,'#555',600);
   label(n+' / '+total,x,665,46,296);
   rect(x,687,302,7,'#ddd');rect(x,687,total?302*n/total:0,7,red);
   label(pct+'% heard · '+(total-n)+' left',x,733,25,302,'#555',500);
  });
 }
 d.picks.forEach((id,i)=>{
  const pick=id&&cardPick(id,i),y=info?767+98*i:360+166*i,track=itemsById.get(id);
  rect(60,y,960,2,'#ddd');
  const src=track?.r.art||(id&&(ARTIST_INFO[id]?.portrait||impactOf(id).own[0]?.art));
  photo(src,60,y+(info?12:20),info?76:126,pick?.title||'+');
  label(soundLabels[i].toUpperCase(),info?158:218,y+(info?35:52),info?23:26,790,red);
  label(pick?.title||'—',info?157:217,y+(info?77:110),info?37:46,info?860:790);
 });
 rect(60,1360,960,4,red);label('TAPPEDINFM.CO.ZA',60,1411,25,400);
 if(info)label(info.stamp,571,1411,27,449,'#555',600);
 canvas.ready=Promise.all(photos);return canvas;
}
function openSound(p,d){
 if(!p||!validTaste(d))return;
 const wrap=node('section','tastePreview');
 wrap.append(tasteCard(p,d,true),saveMatch(soundImage(p,d),'TAPPED-IN-FM-My-Sound.png'),button('Listener charts',()=>showPersonal(p,d.days),'button'));
 modal('My Sound',wrap);
}
function tasteCard(p,d,interactive=false){
 const card=node('span','tasteCard'),head=node('span','tasteHead'),brand=node('span','tasteBrand');
 brand.append(node('b','','+'),'TAPPED IN FM');
 head.append(brand,node('small','','MY SOUND · '+periodLabel(d.days)));
 const who=node('span','tasteWho'),info=soundDetails(d);
 if(info){
  const name=node('span','soundName');
  name.append(node('strong','',listenerLabel(p.name)),node('small','','@'+p.username));
  const badge=rankTag(info.rank);badge.append(node('small','','30d rank'));
  who.append(avatar(p),name,badge);
 }else who.append(avatar(p),ranked(p));
 card.append(head,who);
 if(info){
  const numbers=node('span','soundCounts'),reach=node('span','soundReach');
  for(const [n,title] of info.stats){
   const cell=node('span');cell.append(node('b','',n),node('small','',title));numbers.append(cell);
  }
  for(const [n,total,title,pct] of info.progress){
   const cell=node('span'),meter=node('progress');meter.max=total||1;meter.value=n;meter.setAttribute('aria-label',title);
   cell.append(node('small','',title),node('b','',n+' / '+total),meter,node('small','',pct+'% heard · '+(total-n)+' left'));reach.append(cell);
  }
  card.append(numbers,node('small','soundScope','Catalogue / All time'),reach);
 }
 const labels=soundLabels;
 d.picks.forEach((id,i)=>{
  const pick=id&&cardPick(id,i),row=interactive&&pick?button('',()=>{
   panel.close();
   if(i===3||i===4)return profile(id);
   const t=itemsById.get(id);if(t.album)goTo(t.r);else listenFrom(t);
  },'tasteRow'):node('span','tasteRow'),copy=node('span');
  copy.append(node('small','',labels[i]),node('strong','',pick?.title||'—'));
  if(itemsById.get(id)?.album)addCredit(copy,itemsById.get(id).r);
  row.append(pick?pick.art():node('b','tasteBlank','+'),copy);
  if(interactive&&pick){
   const t=itemsById.get(id);
   if(t&&!t.album)copy.append(node('small','',t.artist));

   row.setAttribute('aria-label',(i<3?'Play ':'Open ')+pick.title);
  }
  card.append(row);
 });
 if(info)card.append(node('small','soundStamp',info.stamp));
 return card;
}
function tastePreview(days=30){
 const p=user();if(!p)return signIn(()=>tastePreview(days));
 const data=windowStats(days,p),{lists}=rankedMusic(data,true);
 const picks=lists.map(([x])=>x?.t?.id||x?.a?.name||(x?.r?albumItem(x.r).id:null));
 const taste={days,picks,snapshot:soundSnapshot(p,data)},id=picks.find(k=>itemsById.has(k))||'artist:'+(picks[3]||picks[4]);
 if(!validTaste(taste))return modal('My sound',node('p','','Play a song or like music to start your listener card.'));
 const note=node('p',''),share=button('Share to Feed',async()=>{
  if(share.disabled||p.uid!==fmUid)return;
  share.disabled=true;note.textContent='Sharing…';
  const eventId=crypto.randomUUID(),verb='shared';
  const ok=await fmWrite(()=>fm.from('fm_events').insert({id:eventId,item:id,verb,data:{taste}}),()=>{note.textContent='Could not share your card. Try again.'});
  if(!ok){share.disabled=false;return}
  if(p.uid!==fmUid)return;
  if(!db.activity.some(e=>e.eventId===eventId))db.activity.unshift({eventId,verb,id,taste,name:p.name,at:Date.now()});
  if(share.isConnected&&panel.open){followingOnly=false;changeView('feed')}
  else if(view==='feed')showFeed();
 },'button primary');
 note.role='status';const wrap=node('section','tastePreview');
 wrap.append(tasteCard(p,taste,true),share,saveMatch(soundImage(p,taste),'TAPPED-IN-FM-My-Sound.png'),note);modal('My Sound',wrap);
}
function notificationGroups(me,posts,responses,byId,comments){
 if(!me)return [];
 const groups=new Map();
 function add(item,p,action,at,n,detail=''){
  if(!p||p.uid===me.uid||!n)return;
  const key=item.eventId+':'+action;
  if(!groups.has(key))groups.set(key,{key,item,action,people:new Map(),at:0,total:0});
  const g=groups.get(key);
  g.people.set(p,at);g.total+=n;
  if(at>=g.at){g.at=at;g.detail=detail}
 }
 for(const r of responses){
  const x=posts.get(r.event);if(!x||x.name!==me.name)continue;
  const p=byId.get(r.owner),at=Date.parse(r.updated_at)||x.at;
  if(r.liked)add(x,p,'liked',at,1);
  if(x.poll&&r.vote!=null)add(x,p,'voted on',at,1);
  const replies=r.replies.filter(c=>Number.isFinite(c?.at)&&typeof c.message==='string').sort((a,b)=>b.at-a.at);
  if(replies.length)add(x,p,'replied to',Math.min(at,replies[0].at),replies.length,replies[0].message);
 }
 // Track discussions use @handles instead of post responses.
 const names=new Map([...byId.values()].map(p=>[p.name,p]));
 for(const c of comments)if(c.message.split(/\s+/).some(word=>word.replace(/[,!?:]+$/,'').toLowerCase()==='@'+me.username.toLowerCase()))
  add(c,names.get(c.name),'mentioned you on',c.at,1,c.message);
 const result=[...groups.values()].sort((a,b)=>b.at-a.at);
 let seen={};try{seen=JSON.parse(localStorage.getItem('fm-seen-'+me.uid))||{}}catch{}
 for(const g of result){
  g.actors=[...g.people.keys()].sort((a,b)=>g.people.get(b)-g.people.get(a));
  g.version=g.actors.map(p=>p.uid).sort().join(',')+':'+g.total;
  g.fresh=seen[g.key]!==g.version;
 }
 return result;
}
function paintBell(){
 const b=$('bell'),n=db.notices?.filter(g=>g.fresh).length||0;
 b.replaceChildren(icon('M5 10a7 7 0 0 1 14 0c0 4 2 5 2 7H3c0-2 2-3 2-7ZM10 20q2 3 4 0'));
 b.setAttribute('aria-label','Notifications'+(n?' · Unread':''));
 b.classList.toggle('unread',!!n);
}
function notifications(){
 const me=user(),root=$('notifications');root.replaceChildren(node('h1','','Notifications'));
 if(!me)return;
 if(!db.notices.length)root.append(node('p','empty','Likes, replies, mentions and votes on your posts will appear here.'));
 for(const g of db.notices){
  const {actors,item,action}=g,p=actors[0],track=itemsById.get(item.id);
  const label=item.chart?'chart':item.taste?'listener card':item.match?'comparison':item.card?'card':item.message?'comment':'post';
  const b=button('',()=>viewPost(item,[item],null),'fmNoticeRow'),copy=node('span');
  copy.append(ranked(p));
  if(actors.length===2)copy.append(' and ',ranked(actors[1]));
  else if(actors.length>2)copy.append(' and '+(actors.length-1)+' others');
  copy.append(' '+action+' '+(action==='mentioned you on'?track?.title:('your '+label+(item.verb!=='shared'?' · '+(track?.title||item.id.slice(7)):''))));
  if(g.detail)copy.append(node('small','',g.detail));
  copy.append(node('small','',relativeTime(g.at)+(g.total>1?' · '+g.total+' '+({'liked':'likes','replied to':'replies','voted on':'votes'}[action]||'mentions') :'')));
  b.append(avatar(p),copy);if(g.fresh)b.classList.add('freshNotice');
  root.append(b);g.fresh=false;
 }
 try{localStorage.setItem('fm-seen-'+me.uid,JSON.stringify(Object.fromEntries(db.notices.map(g=>[g.key,g.version]))))}catch{}
 paintBell();
}

function listenerRanks(days){
 const stats=new Map(db.people.map(p=>[p.name,{p,plays:0,songs:new Set()}]));
 const since=Date.now()-day*days;
 for(const e of db.activity){
  if(e.verb!=='played'||e.at<since)continue;
  const v=stats.get(e.name);if(v){v.plays++;v.songs.add(e.id)}
 }
 const rows=[...stats.values()].sort((a,b)=>b.plays-a.plays||b.songs.size-a.songs.size||a.p.username.localeCompare(b.p.username));
 let rank=0;
 rows.forEach((r,i)=>{
  if(!i||r.plays!==rows[i-1].plays||r.songs.size!==rows[i-1].songs.size)rank=i+1;
  r.rank=r.plays?rank:null;
 });
 return rows;
}
function periodLabel(d){return d===1?'24h':d+'d'}
function inviteTools(){
 const tray=node('div','inviteTools'),status=node('small'),url=new URL('/',publicOrigin).href;
 status.role='status';
 async function copy(){
  try{await navigator.clipboard.writeText(url);status.textContent='Invite link copied.'}
  catch{const input=node('input');input.readOnly=true;input.value=url;status.replaceChildren(input);input.select()}
 }
 const invite=button('Invite friends',async()=>{
  if(navigator.share)try{await navigator.share({title:'+TAPPED IN FM',text:'Come discover South African music with me on TAPPED IN FM.',url});return}catch(e){if(e.name==='AbortError')return}
  await copy();
 },'button primary');
 tray.append(invite,button('Copy link',copy),status);return tray;
}
function directory(initial,days=period){
 const page=node('section','discovery fmDirectory'),list=node('div','peopleList'),intro=node('div','rankIntro'),filters=node('div','rankFilters');
 const layout=node('div','rankLayout'),rail=node('section','rankRail'),detail=node('section','rankDetail');
 const search=node('input');search.type='search';search.placeholder='Find a listener';search.setAttribute('aria-label',search.placeholder);
 const hero=node('div');hero.append(node('h2','','Most Tapped In'),node('p','','Ranked by plays, then unique songs. A play counts when a track starts.'));
 intro.append(hero,inviteTools());
 let rows,selected=initial?.uid,chosen=!!selected;
 const narrow=matchMedia('(max-width: 849px)');
 function followButton(p){
  const following=user()?.following?.includes(p.key);
  const b=button(following?'Following':'Follow',()=>{
   if(!user())return signIn(()=>directory(p,days));
   const me=user();me.following=following?me.following.filter(k=>k!==p.key):[...me.following,p.key];save();drawList();drawDetail();
  },'followAction');b.setAttribute('aria-pressed',String(!!following));return b;
 }
 function drawList(){
  list.replaceChildren();
  const q=norm(search.value.trim().replace(/^@/,''));
  for(const {p,plays,songs,rank} of rows){
   if(!norm([p.username,p.displayName].join(' ')).includes(q))continue;
   const row=node('div','personRow'),info=node('span'),open=button('',()=>{
    selected=p.uid;chosen=true;drawList();drawDetail();
    if(narrow.matches)panel.scrollTop=0;
    detail.focus({preventScroll:true});
   },'personOpen');
   open.setAttribute('aria-pressed',String(selected===p.uid));
   info.append(ranked(p,'strong',{rank},days),node('small','',count(plays,'play')+' · '+count(songs.size,'song')));
   open.append(avatar(p),info);row.append(open);
   if(p===user())row.append(node('small','','You'));else row.append(followButton(p));
   list.append(row);
  }
  if(!list.children.length)list.append(node('p','empty',q?'No matching listeners.':'Invite a friend to start listening.'));
 }
 function drawDetail(){
  page.classList.toggle('hasChoice',chosen);detail.replaceChildren();
  const row=rows.find(r=>r.p.uid===selected);if(!row)return;
  const {p,rank,plays,songs}=row,data=windowStats(days,p);
  const back=button('All listeners',()=>{chosen=false;page.classList.remove('hasChoice');panel.scrollTop=0;list.querySelector('[aria-pressed=true]')?.focus()},'rankBack');
  const header=node('div','listenerSummary'),info=node('div');
  const open=button('View profile',()=>listener(p),'openListener');
  info.append(ranked(p,'strong',row,days),node('small','','@'+p.username),open);
  header.append(avatar(p),info);if(user()!==p)header.append(followButton(p));
  const totals=node('div','rankTotals');
  for(const [n,title] of [[rank?'#'+rank:'–','Rank'],[plays,'Plays'],[songs.size,'Unique songs'],[data.comments.length,'Comments']]){
   const cell=node('div');cell.append(node('strong','',n),node('small','',title));totals.append(cell);
  }
  if(p===user())info.append(button('Share card',()=>tastePreview(days),'openListener'));
  detail.append(back,header,totals,node('h3','rankCaption','Charts · '+periodLabel(days)),radioButton(p,days),chartGrid(data,true,days,p));
  markTrack();
 }
 function draw(){
  rows=listenerRanks(days);
  if(!chosen)selected=rows[0]?.p.uid;
  for(const b of filters.children)b.setAttribute('aria-pressed',String(+b.dataset.days===days));
  drawList();drawDetail();
 }
 for(const n of [1,7,30]){
  const b=button(periodLabel(n),()=>{days=n;draw()});b.dataset.days=n;filters.append(b);
 }
 search.oninput=drawList;detail.tabIndex=-1;
 rail.append(search,list);layout.append(rail,detail);page.append(intro,filters,layout);
 draw();modal('Most Tapped In',page);
}
function swipeChart(p){
 const root=node('section','taste'),bar=node('div','tasteBar'),keys=node('div','tasteKeys'),results=node('div','tasteResults');
 const sets=[[],[],[]];
 for(const r of releases)sets[p.known?.includes(r.key)?0:p.unheard?.includes(r.key)?1:2].push(r);
 const header=node('div','tasteHeader');
 header.append(node('strong','','Project check-in'));
 if(user()===p)header.append(button('Update picks',()=>preferences(p)));
 const labels=['Tapped in','Still to tap in','Not rated'];
 labels.forEach((label,i)=>{
  const segment=node('span');segment.style.width=sets[i].length/releases.length*100+'%';bar.append(segment);
  const b=button('',()=>{
   const active=b.getAttribute('aria-expanded')==='true';
   for(const k of keys.children)k.setAttribute('aria-expanded','false');
   results.replaceChildren();if(active)return;b.setAttribute('aria-expanded','true');
   for(const r of sets[i]){
    const open=button('',()=>goTo(r),'tasteCover');open.append(cover(r),node('span','',r.title));addCredit(open,r);results.append(open);
   }
  },'tasteKey');
  b.append(node('b','',sets[i].length),node('span','',label));b.setAttribute('aria-expanded','false');b.disabled=!sets[i].length;keys.append(b);
 });
 wheelStrip(results);root.append(header,bar,keys,results);return root;
}
// Music comments are events. Post replies share one response per listener.
function commentTools(row,c,messageNode,parent=null){
 const me=user();
 if(!me||me.name!==c.name||!(parent||c).eventId)return;
 const tools=node('div','commentTools'),notice=node('small');
 notice.role='status';
 const edit=button('Edit',()=>compose(false)),remove=button('Delete',()=>compose(true));
 function reset(){tools.replaceChildren(edit,remove,notice);notice.textContent=''}
 function compose(deleting){
  const editor=node('textarea');editor.value=c.message;editor.maxLength=parent?500:2000;
  editor.setAttribute('aria-label','Edit comment');
  const cancel=button('Cancel',reset);
  const submit=button(deleting?'Confirm delete':'Save',async()=>{
   const message=editor.value.trim();
   if(!deleting&&!message){notice.textContent='Enter a comment.';return}
   if(me.uid!==fmUid)return;
   submit.disabled=cancel.disabled=editor.disabled=true;
   const threadBefore=row.closest('.thread');
   const ok=await fmWrite(async owner=>{
    if(!parent){
     const q=fm.from('fm_events');
     return (deleting?q.delete():q.update({data:{message}})).eq('id',c.eventId)
      .eq('owner',owner).eq('verb','comment').eq('data->>message',c.message).select('id').single();
    }
    const mine=parent.engagement.comments.filter(x=>x.name===me.name);
    const before=mine.map(x=>({message:x.message,at:x.at}));
    const after=mine.filter(x=>!deleting||x!==c).map(x=>({message:x===c?message:x.message,at:x.at}));
    return fm.from('fm_responses').update({replies:after}).eq('owner',owner).eq('event',parent.eventId)
     .eq('replies',JSON.stringify(before)).select('event').single();
   },()=>notice.textContent='Could not save. Reload to check the latest comments.');
   submit.disabled=cancel.disabled=editor.disabled=false;
   if(!ok||me.uid!==fmUid)return;
   if(deleting){
    const list=parent?parent.engagement.comments:db.comments;
    const index=list.indexOf(c);if(index!==-1)list.splice(index,1);
   }else{c.message=message;messageNode.textContent=message;reset()}
   if(parent){
    document.querySelectorAll('.discussion').forEach(x=>x.refreshPost?.());
   }else{
    if(deleting){row.remove();if(row.matches('.post')&&$('singlePost')){$('singlePost').remove();document.body.classList.remove('readingPost')}}
    updateCounters();
    if(view==='charts')updateMetrics();
    if(row.matches('.post')||!document.querySelector('.thread')){
     if(view==='listener')drawListener();
     if(view==='feed')showFeed();
    }else if(view==='feed'||view==='listener'){
     // Rebuild the feed when the inline editor closes.
     const thread=threadBefore;
     if(thread)thread.dataset.changed='true';
    }
   }
  });
  notice.textContent='';
  tools.replaceChildren(deleting?node('strong','',parent?'Delete this reply?':'Delete this comment and its replies?'):editor,submit,cancel,notice);
  if(!deleting)editor.focus();
 }
 reset();row.append(tools);
}
function socialBar(item,post,detail,open){
 const root=node('div','discussion'),bar=node('div','postActions'),thread=node('div','conversation'),list=node('div');
 const form=node('form'),input=node('input'),send=node('button','button primary','Post');
 const data=item.engagement??={likes:[],comments:[]};
 const like=labelled('Like post',paths.heart,()=>{
  if(!user())return signIn(()=>open());
  const k=user().key,i=data.likes.indexOf(k);
  if(i===-1)data.likes.push(k);else data.likes.splice(i,1);
  if(!persist()){if(i===-1)data.likes.pop();else data.likes.push(k)}
  paint();
 });
 const comment=labelled('Comment on post',paths.chat,()=>{
  thread.hidden=!thread.hidden;comment.setAttribute('aria-expanded',String(!thread.hidden));
  if(!thread.hidden)input.focus();
 });
 const lc=node('span'),cc=node('span'),notice=node('small');notice.role='status';
 function persist(){
  try{fmRespond(item);notice.textContent='';return true}
  catch{notice.textContent='Browser storage is full. Your change could not be saved.';return false}
 }
 function paint(){
  like.setAttribute('aria-pressed',String(data.likes.includes(user()?.key)));lc.textContent=data.likes.length;cc.textContent=data.comments.length;
  list.replaceChildren();
  for(const c of data.comments){
   const row=node('div','postReply');row.append(author(c.name),timeButton(c.at),node('p','',c.message));commentTools(row,c,row.lastChild,item);list.append(row);
  }
 }
 like.append(lc);comment.append(cc);bar.append(like,comment);
 if(post.classList.contains('musicActivity'))bar.prepend(node('small','','Post'));
 if(!detail)bar.append(button('View post',open,'readPost'));
 thread.hidden=!detail;comment.setAttribute('aria-expanded',String(detail));
 input.placeholder='Comment on this post';input.setAttribute('aria-label',input.placeholder);input.maxLength=500;input.required=true;
 form.append(input,send);form.onsubmit=e=>{
  e.preventDefault();const message=input.value.trim();if(!message)return;
  const add=()=>{
   data.comments.push({message,at:Date.now(),name:user().name});
   if(!persist()){data.comments.pop();return}
   input.value='';paint();if(!post.isConnected)open();
  };
  if(!user())return signIn(add);add();
 };
 thread.append(list,form);root.append(bar,notice,thread);paint();root.refreshPost=paint;return root;
}
function viewPost(item,group,p){
 const old=$('singlePost');if(old)old.remove();
 const y=scrollY,root=node('section','singlePost');root.id='singlePost';
 const back=button(view==='listener'?'Back to profile':view==='notifications'?'Back to notifications':'Back to Feed',()=>{
  root.remove();document.body.classList.remove('readingPost');
  document.querySelectorAll('.discussion').forEach(x=>x.refreshPost());
  window.scrollTo(0,y);
 },'returnPost');
 root.append(back,postContent(item,group,p,true));
 $('main').append(root);document.body.classList.add('readingPost');window.scrollTo(0,0);back.focus({preventScroll:true});
}
function matchCard(item){
 const m=item.match,canvas=node('canvas','duelCard'),ctx=canvas.getContext('2d');
 canvas.width=1080;canvas.height=1440;
 const rows=Object.keys(m.stats[0]),red='#f51119',ink='#090909';
 const pair=m.ids.map(id=>m.isArtist?id:releases.find(r=>r.key===id));
 const names=pair.map(x=>m.isArtist?x:x.title);
 canvas.setAttribute('role','img');canvas.setAttribute('aria-label',names.join(' versus ')+'. '+rows.map(k=>k+' '+m.stats[0][k]+' to '+m.stats[1][k]).join(', '));
 function type(msg,x,y,size,col=ink,width=960,weight=800,align='left'){
  ctx.textAlign=align;ctx.font=weight+' '+size+'px Arial,sans-serif';ctx.fillStyle=col;ctx.fillText(String(msg),x,y,width);
 }
 ctx.fillStyle='white';ctx.fillRect(0,0,1080,1440);
 ctx.save();ctx.translate(60,50);
 for(const path of document.querySelectorAll('.wordmark svg path')){
  ctx.save();ctx.fillStyle=path.getAttribute('fill')||'#000';
  if(path.parentNode.tagName==='g')ctx.translate(73,9);
  if(path.hasAttribute('transform'))ctx.translate(41,0);
  ctx.fill(new Path2D(path.getAttribute('d')),'evenodd');ctx.restore();
 }
 type('FM',392,21,24,red);ctx.restore();
 type(m.isArtist?'ARTISTS':'PROJECTS',1020,100,34,red,400,800,'right');
 type('VS',540,358,60,red,86,900,'center');
 const images=pair.map((x,i)=>{
  const left=i?612:60,top=146,w=408;
  printName(ctx,names[i],left+w/2,651,455,true);
  if(!m.isArtist&&x.submittedBy)type('Submitted by @'+x.submittedBy,left+w/2,731,20,'#555',400,500,'center');
  ctx.fillStyle='#eee';ctx.fillRect(left,top,w,w);type(names[i].slice(0,1),left+w/2,415,170,ink,w,800,'center');
  return new Promise(resolve=>{
   const img=new Image();img.crossOrigin='anonymous';
   img.onload=()=>{const side=Math.min(img.width,img.height);ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,left,top,w,w);resolve(true)};
   img.onerror=()=>resolve(false);
   img.src=m.isArtist?(ARTIST_INFO[x]?.portrait||impactOf(x).own[0].art):x.art;
  });
 });
 rows.forEach((label,i)=>{
  const [a,b]=m.stats.map(s=>s[label]),y=786+i*552/rows.length;
  type(a.toLocaleString(),60,y,49,a>b?red:ink,260);
  type(b.toLocaleString(),1020,y,49,b>a?red:ink,260,800,'right');
  type(label,540,y,37,ink,425,400,'center');
  ctx.fillStyle='#ddd';ctx.fillRect(60,y+21,960,2);
 });
 const credit='Shared by '+listenerLabel(item.name),rank=db.ranks?.get(item.name)?.rank;
 type(credit,60,1380,30,ink,404);
 type(rank?'#'+rank:'—',70+Math.min(404,ctx.measureText(credit).width),1380,30,'#ed1019',80);
 printTime(ctx,item.at,item.zone,1020,1380);
 canvas.ready=Promise.all(images);return canvas;
}
function saveMatch(canvas,filename='TAPPED-IN-FM-VS.png'){
 const wrap=node('div','saveMatch'),a=node('a','','Save image'),note=node('small');
 a.download=filename;wrap.append(a,note);
 canvas.ready.then(ok=>{
  if(!ok.every(Boolean))note.textContent='Unavailable photos use initials.';
  canvas.toBlob(blob=>{
   if(!blob){note.textContent='Unable to create image.';return}
   const file=new File([blob],a.download,{type:'image/png'});
   a.href=URL.createObjectURL(blob);
   const observer=new MutationObserver(()=>{if(!wrap.isConnected){URL.revokeObjectURL(a.href);observer.disconnect()}});
   if(!wrap.isConnected){URL.revokeObjectURL(a.href);return}
   observer.observe(document.body,{childList:true,subtree:true});
   if(navigator.canShare?.({files:[file]}))wrap.append(button('Share image',async()=>{try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')note.textContent='Use Save image instead.'}}));
  },'image/png');
 });
 return wrap;
}
function editLinks(p){
 const form=node('form','social-form'),inputs=[];
 for(const [name,host] of [['Instagram','instagram.com'],['YouTube','youtube.com'],['X','x.com']]){
  const label=node('label','',name),input=node('input');
  input.value=p.links?.[name]||'';input.placeholder='@handle or https://'+host;
  label.append(input);form.append(label);inputs.push({input,host,name});
 }
 const warning=node('p');warning.role='alert';form.append(warning,node('button','button primary','Save links'));
 form.onsubmit=e=>{
  e.preventDefault();const links={};
  for(const {input,host,name} of inputs){
   const v=input.value.trim();if(!v)continue;
   try{
    const raw=/^@?[\w.-]+$/.test(v)?host+'/'+(name==='YouTube'?'@':'')+v.replace(/^@/,''):v;
    const u=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw);
    if(![host,'www.'+host,'m.'+host].includes(u.hostname)||u.pathname==='/'||u.username||u.password||u.port)throw Error();
    links[name]='https://'+u.hostname+u.pathname;
   }catch{warning.textContent='Check your '+name+' profile link.';return}
  }
  p.links=links;save();panel.close();
 };
 modal('Social links',form);
}
function socialIcon(label){
 const shapes={
  Instagram:'<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.6" cy="6.5" r="1.25"/>',
  YouTube:'<path fill-rule="evenodd" d="M1 12C1 4.6 1.6 4.3 12 4.3S23 4.6 23 12 22.4 19.7 12 19.7 1 19.4 1 12ZM10 8.6v6.8l5.8-3.4Z"/>',
  X:'<path fill-rule="evenodd" d="M2 2h6.1l5.25 7.1L19.6 2h2.1l-7.39 8.4L22.8 22h-6.1l-5.78-7.87L4 22H1.9l8.05-9.16ZM5.1 3.6l12.4 16.8h2.15L7.25 3.6Z"/>'
 };
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML=shapes[label];return svg;
}
function drawListener(){
 const p=person,me=user(),root=$('listener'),links=node('div','links'),tools=node('div','links');
 if(!p)return;
 if(p!==me&&profileTab!=='Charts')tools.append(radioButton(p,listenerDays));
 const followers=db.people.filter(x=>x.following?.includes(p.key));
 for(const [label,url] of Object.entries(listenerConfig(p).hideLinks?{}:p.links||{})){
  if(!/^https:\/\/(www\.|m\.)?(instagram\.com|youtube\.com|x\.com)\//i.test(url))continue;
  const a=node('a','profileSocial');a.title=label;a.setAttribute('aria-label',label);a.append(socialIcon(label));a.href=url;a.target='_blank';a.rel='noopener noreferrer';links.append(a);
 }
 if(p===me){
  if(canEditFM)tools.append(button('Admin',openStudio,'button studioButton'));
  tools.append(button('My prints',myPrints,'button'));
  tools.append(button('Share card',()=>tastePreview(profileTab==='Charts'?listenerDays:30),'button primary'));
 }else{
  const follow=()=>{
   if(!user())return signIn(()=>listener(p));
   const list=user().following??=[];const i=list.indexOf(p.key);
   if(i<0)list.push(p.key);else list.splice(i,1);
   save();
  };
  tools.append(button(me?.following?.includes(p.key)?'Unfollow':'Follow',follow,'button primary'));
 }

 const counts=node('div','links');
 counts.append(button(count(followers.length,'follower'),()=>modal('Followers',...followers.map(x=>author(x.name)))),
 button((p.following||[]).length+' following',()=>modal('Following',...db.people.filter(x=>p.following?.includes(x.key)).map(x=>author(x.name)))));
 const columns=node('div','columns'),music=node('section'),history=node('section');
 const songs=p.likes.map(id=>tracks.find(t=>t.id===id)).filter(Boolean);
 const shuffle=button('Shuffle',()=>{
   const list=songs.slice();for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[j],list[i]]=[list[i],list[j]]}
   play(list[0].r,list[0].i,list);
  });
 music.append(node('h2','','Liked songs'));
 if(songs.length)music.append(button('Play in order',()=>play(songs[0].r,songs[0].i,songs),'button primary'),shuffle,...songs.map(t=>trackRow(t,songs)));
 else music.append(node('p','empty','Like a song to add it to this playlist.'));
 const likedAlbums=releases.filter(r=>p.likes.includes(albumItem(r).id));
 if(likedAlbums.length)music.append(node('h2','','Liked albums'),...likedAlbums.map(r=>releaseButton(r,()=>goTo(r))));
 profileBody(root,p,counts,links,tools,music);
 markTrack();
}
function suggestions(){
 const me=user(),weights=new Map(),played=new Set(),known=new Set(me?.known||[]);
 function boost(n,w){if(n)weights.set(n,(weights.get(n)||0)+w)}
 function add(r,w){if(r)for(const n of r.artists)boost(n,w)}
 const recent=db.activity.filter(e=>me&&e.name===me.name&&e.verb==='played').slice(0,30);
 for(const [i,e] of recent.entries()){
  const r=itemsById.get(e.id)?.r;if(!r)continue;played.add(r.key);add(r,6/(i+1));
 }
 for(const n of me?.artists||[])boost(n,5);
 for(const id of me?.likes||[])add(itemsById.get(id)?.r,2);
 add(current,30);
 for(const n of song.artist.split(', '))boost(n,15);
 const hot=windowStats(1).plays;
 return releases.filter(r=>r!==current&&!known.has(r.key)).map(r=>{
  const tracks=byAlbum.get(r),artists=new Set(r.artists);
  for(const t of tracks)for(const n of t.artist.split(', '))artists.add(n);
  const affinity=[...artists].reduce((a,n)=>a+(weights.get(n)||0),0);
  const plays=tracks.reduce((a,t)=>a+(hot.get(t.id)||0),0);
  return {r,score:affinity+(me?.unheard?.includes(r.key)?8:0)+Math.log1p(plays)-(played.has(r.key)?20:0)};
 }).sort((a,b)=>b.score-a.score||time(b.r)-time(a.r)).map(x=>x.r);
}
const sideFeed=matchMedia('(min-width: 1000px)');
sideFeed.addEventListener('change',()=>{if(view==='feed'&&!$('singlePost'))showFeed()});
function artistSuggestions(projects){
 const me=user(),seen=new Set([...(me?.artists||[]),...current.artists]);
 const result=[];
 function consider(name){
  if(!artists.includes(name)||seen.has(name))return;
  seen.add(name);result.push(name);
 }
 for(const n of song.artist.split(', '))consider(n);
 for(const r of [current,...projects]){
  for(const n of r.artists)consider(n);
  for(const t of byAlbum.get(r))for(const n of t.artist.split(', '))consider(n);
 }
 for(const n of artists)consider(n);
 return result;
}
function discoveryPool(){
 const projects=suggestions();
 return {projects,names:artistSuggestions(projects),listeners:listenerRanks(7).filter(x=>x.p!==user())};
}
function feedFeature(kind,round,pool){
 const slot=node('section','feedInsert');slot.dataset.kind=kind;slot.dataset.round=round;
 const title=node('h2','',['Your activity','Discover projects','Discover artists','Most Tapped In'][kind]);
 slot.append(title);
 if(kind===0){
  const me=user(),days=[30,7,1][round%3];
  if(me){
   const data=windowStats(days,me),entries=data.events.filter(e=>e.verb==='played');
   const stats=node('div','miniStats');
   stats.append(node('strong','',count(entries.length,'play')),node('span','',count(data.likes.length+favEvents(data).length,'like')),node('span','',count(data.comments.length,'comment')));
   slot.append(node('small','','Last '+(days===1?'24 hours':days+' days')),stats);
   const recent=node('div','quickPlays');
   const seen=new Set();
   for(const e of entries){
    const t=itemsById.get(e.id);if(!t||seen.has(e.id))continue;
    seen.add(e.id);
    const b=button('',()=>listenFrom(t),'recent');b.title=t.title;b.setAttribute('aria-label','Replay '+t.title);
    b.append(cover(t.r));recent.append(b);if(seen.size===6)break;
   }
   if(seen.size)slot.append(recent);
   slot.append(button('My charts',()=>showPersonal(me,days),'rankLink'));
  }else slot.append(node('small','','Sign in to track your listening.'),button('+TAP IN',()=>signIn(),'button primary'));
 }else if(kind===1||kind===2){
  const wall=node('div','suggested');
  const from=round*6;
  if(kind===1){
   const picks=pool.projects.slice(from,from+6);
   if(!picks.length)return null;
   slot.append(node('small','','Inspired by '+song.title+' · '+song.artist));
   for(const r of picks)wall.append(releaseButton(r,()=>goTo(r)));
  }else{
   wall.classList.add('artistPicks');
   for(const n of pool.names.slice(from,from+6)){
    const b=button('',()=>profile(n),'release-link');
    b.append(artistArtwork(n,impactOf(n).own),node('strong','',n));wall.append(b);
   }
   if(!wall.childElementCount)return null;
  }
  slot.append(wall);wheelStrip(wall);
 }else{
  const rows=pool.listeners.slice(round*3,round*3+3);
  for(const {p,plays,rank} of rows){
   const b=button('',()=>listener(p),'miniListener');
   b.append(avatar(p),ranked(p,'strong',{rank},7),node('small','',count(plays,'play')+' · 7d'));slot.append(b);
  }
  const extra=node('div','extraListeners');extra.hidden=true;
  const toggle=button('View list',()=>{
   extra.hidden=!extra.hidden;toggle.textContent=extra.hidden?'View list':'Show less';toggle.setAttribute('aria-expanded',String(!extra.hidden));
   if(!extra.childElementCount)for(const row of listenerRanks(7).filter(r=>!rows.some(x=>x.p===r.p))){
    const b=button('',()=>listener(row.p),'miniListener');
    b.append(avatar(row.p),ranked(row.p,'strong',row,7),node('small','',count(row.plays,'play')+' · 7d'));extra.append(b);
   }
  },'rankLink');toggle.setAttribute('aria-expanded','false');
  slot.append(extra);if(db.people.length>rows.length)slot.append(toggle);slot.append(inviteTools());
 }
 return slot;
}
let feedPool;
function refreshPicks(){
 if(view!=='feed')return;
 feedPool=discoveryPool();
 for(const slot of $('social').querySelectorAll('.feedInsert')){
  const next=feedFeature(+slot.dataset.kind,+slot.dataset.round,feedPool);
  if(next)slot.replaceWith(next);else slot.remove();
 }
}
function showFeed(){
 const root=$('social'),stream=node('section'),head=node('div','feedHead');
 const fresh=labelled('Reload activity','M20 11A8 8 0 1 0 19 16M12 7v5l3 2',async()=>{
  fresh.disabled=true;
  try{await fmRead(true);if(view==='feed'){showFeed();scrollTo(0,0)}}catch{}finally{fresh.disabled=false}
 });fresh.id='fresh';
 head.append(node('h1','','Feed'),fresh);
 feedPool=discoveryPool();
 stream.append(head);
 if(published.banner)stream.append(node('p','fmAnnouncement',published.banner));
 fmInstall.offer(stream);stream.append(feed(null));root.replaceChildren(stream);
 if(sideFeed.matches){
  const rail=node('aside','fmSidebar');
  rail.setAttribute('aria-label','Discover on FM');
  for(let k=0;k<4;k++){const slot=feedFeature(k,0,feedPool);if(slot)rail.append(slot)}
  root.append(rail);
 }

}
let profileTab='Activity',listenerDays=30;
function avatar(p){
 const badge=node('span','avatar',(p?.displayName||p?.username||p?.name)?.slice(0,1).toUpperCase()||'+');
 if(p?.photo&&!listenerConfig(p).hidePhoto){const img=node('img');img.alt='';img.src=p.photo;badge.replaceChildren(img)}
 return badge;
}
function editProfile(p){
 const form=node('form','identityForm'),bio=node('textarea'),file=node('input'),pic=avatar(p),warn=node('small'),submit=node('button','button primary','Save changes');
 const handle=fmField('text','Username','username');handle.maxLength=32;handle.value=p.username;
 const label=node('label','handleLabel','Username');label.append(handle);
 const display=fmField('text','Display name','nickname');display.required=false;display.maxLength=32;display.value=p.displayName||'';
 let photo=p.photo;
 bio.maxLength=170;bio.value=p.bio||'';bio.placeholder='What are you listening to?';bio.setAttribute('aria-label','Bio');
 file.type='file';file.accept='image/*';file.setAttribute('aria-label','Profile photo');
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return;
  submit.disabled=true;const url=URL.createObjectURL(f);
  try{
   const img=new Image();img.src=url;await img.decode();
   const c=node('canvas');c.width=c.height=320;
   const w=img.naturalWidth,h=img.naturalHeight,k=Math.min(w,h);
   c.getContext('2d').drawImage(img,(w-k)/2,(h-k)/2,k,k,0,0,320,320);
   photo=c.toDataURL('image/jpeg',.83);pic.replaceChildren(...avatar({name:p.name,photo}).childNodes);warn.textContent='';
  }catch{warn.textContent='Choose a JPEG or PNG photo.'}finally{URL.revokeObjectURL(url);submit.disabled=false}
 };
 const tz=timeSetting(p);
 form.append(label,display,pic,file,button('Remove photo',()=>{photo=null;pic.textContent=p.name[0];file.value=''}),bio,tz.label,warn,submit);
 form.onsubmit=async e=>{
  e.preventDefault();if(submit.disabled||p.uid!==fmUid)return;
  const username=handle.value.trim().replace(/^@/,'');
  if(!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$/.test(username)){warn.textContent='Use letters, numbers, underscores, dots or hyphens. Start with a letter, number or underscore.';return}
  const changes={displayName:display.value.trim(),zone:tz.select.value,photo,bio:bio.value.trim()};
  submit.disabled=true;warn.textContent='Saving…';
  const ok=await fmWrite(async owner=>{
   const profile={...fmProfile(user()),...changes};
   const result=await fm.from('fm_listeners').update({username,profile}).eq('id',owner).select('id').single();
   if(!result.error){Object.assign(user(),changes,{username});fmSaved=JSON.stringify(fmProfile(user()))}
   return result;
  },err=>{warn.textContent=err?.code==='23505'?'That username is taken. Choose another.':'Could not save your profile. Please try again.'});
  submit.disabled=false;
  if(!ok||p.uid!==fmUid)return;
  if(form.isConnected)panel.close();
  accountIcon();if(view==='listener'){person=user();drawListener()}else if(view==='feed')showFeed();
 };
 modal('Edit profile',form);
}
function listeningLibrary(p){
 const plays=db.activity.filter(e=>e.name===p.name&&e.verb==='played');
 const ids=new Set(plays.map(e=>e.id));
 const heard=tracks.filter(t=>ids.has(t.id)),projects=[...new Set(heard.map(t=>t.r))];
 const acts=artists.filter(name=>impactOf(name).all.some(t=>ids.has(t.id)));
 return {plays,heard,projects,acts};
}
function listeningStats(p){
 const {heard,projects,acts}=listeningLibrary(p);
 const stats=node('div','fmListening');
 for(const [label,items] of [['Songs',heard],['Projects',projects],['Artists',acts]]){
  const b=button('',()=>{
   const list=node('section','fmData');
   list.append(node('p','','All time · '+(label==='Artists'?'Includes credited features.':'Each '+label.toLowerCase().slice(0,-1)+' counts once.')));
   if(!items.length)list.append(node('p','empty','No listening history yet.'));
   for(const entry of items){
    const row=button('',()=>{panel.close();if(label==='Songs')play(entry.r,entry.i);else if(label==='Artists')profile(entry);else goTo(entry)},'fmDetailRow');
    row.append(label==='Artists'?artistArtwork(entry,impactOf(entry).own):cover(entry.r||entry),node('b','',entry.title||entry));list.append(row);
   }
   modal(label+' · '+items.length,list);
  },'fmStat');
  b.append(node('strong','',items.length.toLocaleString()),node('small','',label));stats.append(b);
 }
 return stats;
}
function insights(p){
 const box=node('section','fmInsight'),filters=node('div','ranges'),body=node('div');
 function render(n){
  for(const el of filters.children)el.setAttribute('aria-pressed',String(el.dataset.n===String(n)));
  const stats=node('div','fmInsightNumbers');
  for(const [value,label] of soundCounts(windowStats(n,p))){
   const cell=node('div');cell.append(node('b','',value),node('small','',label));stats.append(cell);
  }
  body.replaceChildren(stats,node('p','','Every track start counts as a play. Your profile totals count distinct songs, projects and credited artists across all time. Likes exclude removals. Comments count music discussions.'),
   button('Charts · '+periodLabel(n),()=>showPersonal(p,n),'rankLink'));
  if(p===user())body.append(button('My Sound · '+periodLabel(n),()=>tastePreview(n),'rankLink'));
 }
 for(const n of [1,7,30]){const b=button(periodLabel(n),()=>render(n));b.dataset.n=n;filters.append(b)}
 box.append(node('h2','','Listening insights'),node('small','','Red rank · Last 30 days by plays, then unique songs.'),filters,body);
 render(30);
 if(p===user())box.append(progressPanel(p));
 return box;
}
function profileBody(root,p,counts,links,tools,music){
 const mast=node('section','identity'),name=node('div'),tabs=node('nav','socialTabs'),content=node('section','profileContent');
 const title=node('div','profileTitle'),bioLine=node('div','bioLine');
 title.append(ranked(p,'h1'));
 let photo=avatar(p);
 if(p===user()){
  const settings=labelled('Settings','M10 2h4l.6 2.6 1.9.9 2.4-1.3 2.8 3-1.5 2.3.8 2 2 1v3l-2.8.6-1.2 2 1 2-3 2-2-1.5-2 .4-1 2H9l-.7-2.7-2-.9-2.4 1-2.3-3 1.5-2-.7-2-2-.8V10l2.7-.8 1-2-1-2 3-2 2 1.5 1.6-.7Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',()=>{
   const menu=node('div','profileSettings');
   menu.append(button('Edit profile',()=>editProfile(p)),button('Social links',()=>editLinks(p)),button('My submissions',fmGuide.historyList),button('Tour & tips',fmGuide.settings),themeButton());
   menu.append(button('Project credits',creditPreference));
   menu.append(button('Sign out',fmLogout));modal('Settings',menu);
  });title.append(settings);
  const edit=button('',()=>editProfile(p),'editPortrait');edit.setAttribute('aria-label','Edit profile photo');
  edit.append(photo,icon('M4 16 16 4l4 4L8 20l-5 1ZM13 7l4 4'));photo=edit;
 }
 name.append(title,node('small','','@'+p.username));
 if(listenerConfig(p).badge)bioLine.append(node('strong','fmFeatureLabel',listenerConfig(p).badge));
 if(links.childElementCount)bioLine.append(links);
 if(bioLine.childElementCount)name.append(bioLine);
 if(p.bio&&!listenerConfig(p).hideBio)name.append(node('p','',p.bio));
 counts.classList.add('connections');tools.classList.add('profileActions');
 name.append(counts);mast.append(name,photo,listeningStats(p));
 const labels=['Activity','Charts','Insights','Comments','Shared','Liked songs'];
 if(!labels.includes(profileTab))profileTab='Activity';
 for(const label of labels){
  const b=button(label,()=>{profileTab=label;drawListener()});b.setAttribute('aria-pressed',profileTab===label);tabs.append(b);
 }
 content.append(profileTab==='Charts'?personalCharts(p):profileTab==='Insights'?insights(p):profileTab==='Liked songs'?music:feed(p,profileTab));
 root.replaceChildren(mast,tools,tabs,content);if(profileTab==='Insights')content.append(swipeChart(p));
 const activeTab=tabs.querySelector('[aria-pressed=true]');if(activeTab)tabs.scrollLeft=Math.max(0,activeTab.offsetLeft-tabs.offsetLeft-(tabs.clientWidth-activeTab.offsetWidth)/2);
}
function wheelStrip(el){
 el.addEventListener('wheel',e=>{
  if(e.ctrlKey||el.scrollWidth<=el.clientWidth||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
  const delta=e.deltaY*(e.deltaMode?24:1);
  if((delta<0&&el.scrollLeft<=0)||(delta>0&&el.scrollLeft>=el.scrollWidth-el.clientWidth-1))return;
  e.preventDefault();el.scrollLeft+=delta;
 },{passive:false});
 let x,start,dragged;
 el.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse')return;x=e.clientX;start=el.scrollLeft;dragged=false});
 el.addEventListener('pointermove',e=>{if(x==null||!e.buttons)return;if(Math.abs(e.clientX-x)>6){dragged=true;el.setPointerCapture(e.pointerId);el.scrollLeft=start+x-e.clientX}});
 el.onpointerup=el.onpointercancel=()=>{x=null;setTimeout(()=>dragged=false,0)};
 el.addEventListener('click',e=>{if(dragged){e.preventDefault();e.stopPropagation()}},true);el.ondragstart=()=>false;
}
function openShared(item){
 if(item.chart)return chartDialog(item.chart);
 if(item.taste)return openSound(db.people.find(p=>p.name===item.name),item.taste);
 if(item.match){
  const m=item.match,pair=m.ids.map(id=>m.isArtist?id:releases.find(r=>r.key===id));
  return compare(m.isArtist,...pair,m.stats);
 }
 const d=item.card,c=drawCard(d),r=releases.find(x=>x.key===d.key);
 modal(d.name,c,button(d.artist?'View artist':'View project',()=>{panel.close();d.artist?profile(d.artist):goTo(r)},'button primary'));
}
function musicPost(item,p){
 const t=itemsById.get(item.id);if(!t)return;
 const part=node('div','songPost'),playButton=button('',()=>listenFrom(t),'songPreview'),art=node('span','miniVinyl'),copy=node('span');
 art.append(cover(t.r));copy.append(node('strong','',t.title),node('small','',t.artist||t.r.artists.join(' · ')));
 addCredit(copy,t.r);playButton.append(art,copy,icon(triangle));playButton.setAttribute('aria-label','Play '+t.title);
 part.append(playButton,reactions(t,item.message?db.people.find(x=>x.name===item.name)?.username:null,!p));return part;
}
function postContent(item,group,p,detail=false){
 const open=()=>viewPost(item,group,p);
 const post=node('article','post'),head=node('div','postHead'),who=db.people.find(x=>x.name===item.name);
 const authorButton=author(item.name);authorButton.prepend(avatar(who));
 const verb=item.chart?'shared a chart':item.taste?'shared a listener card':item.match?'shared a comparison':item.verb==='shared'?'shared a card':item.verb==='favourite'?'liked an artist':item.verb==='played'?'recently played':item.verb||'commented';
 head.append(authorButton,node('span','',verb),timeButton(item.at));post.append(head);
 if(item.verb==='shared'){
  const action=button('',detail?()=>openShared(item):open,'cardLink');
  const card=item.chart?chartImage(item.chart):item.taste?tasteCard(who,item.taste):item.match?matchCard(item):drawCard(item.card);card.classList.add('feedCard');
  action.append(card);post.append(action);
  if(detail||item.taste||item.chart)post.append(button(item.match?'Explore comparison':'Open card',()=>openShared(item),'exploreShared'));
  if(item.poll)post.append(pollBox(item));
  if(item.match)post.append(saveMatch(card));
  if(detail&&item.taste&&who)post.append(saveMatch(soundImage(who,item.taste),'TAPPED-IN-FM-My-Sound.png'));
 }else if(item.verb==='favourite'){
  const name=item.id.slice(7),own=releases.filter(r=>r.artists.includes(name));
  if(!own.length)return post;
  const b=button('',()=>profile(name),'artistPost');b.append(artistArtwork(name,own),node('strong','',name));post.append(b,favButton(name));
 }else{
  if(item.message){const copy=node('p','',item.message);post.append(copy);commentTools(post,item,copy)}
  const strip=node('div',group.length>1?'recentStrip':'oneSong');
  for(const song of group){const part=musicPost(song,p);if(part)strip.append(part)}
  if(group.length>1)wheelStrip(strip);
  post.append(strip);
 }
 const anchor=group.anchor||item;
 if(!item.chart&&!item.match&&!item.card&&!item.taste)post.classList.add('musicActivity');
 post.append(socialBar(anchor,post,detail,open));
 if(!detail)post.onclick=e=>{if(!e.target.closest('button,a,input,textarea,.commentTools,form,.discussion,.recentStrip,.pollBox')&&!window.getSelection()?.toString())open()};
 return post;
}
let olderObserver;
function feed(p,tab){
 olderObserver?.disconnect();
 const box=node('div','feed');
 if(!p&&user()){
  const nav=node('nav','socialTabs');
  for(const mode of [false,true]){
   const b=button(mode?'Following':'Everyone',()=>{followingOnly=mode;showFeed()});b.setAttribute('aria-pressed',mode===followingOnly);nav.append(b)
  }box.append(nav);
 }
 const hiddenNames=new Set(db.people.filter(p=>listenerConfig(p).hideFeed).map(p=>p.name));
 const items=[...db.activity,...db.comments].filter(x=>!hiddenNames.has(x.name)&&!fmPublishing.get('post',x.eventId).hidden&&x.name&&(!x.verb||['liked','played','favourite','shared'].includes(x.verb))).sort((a,b)=>b.at-a.at);
 const batches=[];let prev;
 for(const item of items){
  const same=prev&&prev.name===item.name&&prev.verb===item.verb&&['played','liked'].includes(item.verb)&&prev.at-item.at<86400000;
  if(!same)batches.push([]);
  const group=batches.at(-1);group.anchor=item;if(group.length<7)group.push(item);prev=item;
 }
 const groups=batches.filter(([x])=>p?x.name===p.name:!followingOnly||!user()||user().following?.includes(x.name.toLowerCase())).filter(([x])=>tab==='Comments'?x.message:tab==='Shared'?x.verb==='shared':true);
 if(!groups.length)box.append(node('p','empty',p?'No '+(tab||'activity').toLowerCase()+' yet.':followingOnly?'No activity from listeners you follow yet.':'Play a song or share a comparison to start your feed.'));
 let cursor=0,feature=0,nextAt=3;
 const more=button('More activity',append);
 if('IntersectionObserver' in window){
  olderObserver=new IntersectionObserver(entries=>{
   if(entries.some(e=>e.isIntersecting)&&more.isConnected&&more.getClientRects().length)append();
  },{rootMargin:'0px 0px 480px 0px'});
 }
 function append(){
  olderObserver?.unobserve(more);more.remove();
  const end=Math.min(groups.length,cursor+12);
  for(let i=cursor;i<end;i++){
   box.append(postContent(groups[i][0],groups[i],p));
   if(!p&&!sideFeed.matches&&i+1===nextAt){
    const slot=feedFeature(feature%4,Math.floor(feature/4),feedPool);
    if(slot)box.append(slot);
    feature++;nextAt+=[3,4,5][feature%3];
   }
  }
  if(!p&&!sideFeed.matches&&!cursor&&groups.length<3){
   for(const k of [0,1,2,3]){const slot=feedFeature(k,0,feedPool);if(slot)box.append(slot)}
  }
  cursor=end;
  if(cursor<groups.length){box.append(more);olderObserver?.observe(more)}
 }
 append();return box;
}
function share(r,t){
 const url=new URL(location.pathname,publicOrigin);
 url.searchParams.set(t?'song':'album',t?.id||r.spotify);
 const title=(t?.title||r.title)+' — '+(t?.artist||r.artists.join(', ')),links=node('div','links');
 if(theatre.open){
  const bar=$('liveActions'),old=bar.querySelector('.sharing');
  if(old){old.remove();return}
  links.classList.add('sharing');
  const copy=button('Copy link',async()=>{
   try{await navigator.clipboard.writeText(url.href);copy.textContent='Copied'}catch{const field=node('input');field.readOnly=true;field.value=url.href;links.append(field);field.select()}
  });
  links.append(copy);
  if(navigator.share)links.append(button('Share',()=>navigator.share({title,url:url.href}).catch(()=>{})));
  const x=node('a','','X');x.href='https://twitter.com/intent/tweet?url='+encodeURIComponent(url.href);x.target='_blank';x.rel='noopener noreferrer';links.append(x);
  links.append(button('Create card',()=>cardDialog(r)));bar.append(links);return;
 }
 if(navigator.share)links.append(button('Share via device',async()=>{
  try{await navigator.share({title,text:title,url:url.href})}catch(e){if(e.name!=='AbortError')status.textContent='Copy the link instead.'}
 },'button primary'));
 for(const [label,target] of [['WhatsApp','https://wa.me/?text='+encodeURIComponent(title+' '+url.href)],['X','https://twitter.com/intent/tweet?text='+encodeURIComponent(title)+'&url='+encodeURIComponent(url.href)],['Facebook','https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(url.href)]]){
  const a=node('a','',label);a.href=target;a.target='_blank';a.rel='noopener noreferrer';links.append(a);
 }
 const field=node('input'),status=node('small');field.readOnly=true;field.value=url.href;
 modal('Share music',node('h3','',title),button('Create a trading card',()=>cardDialog(r),'button primary'),links,field,button('Copy link',async()=>{
  try{await navigator.clipboard.writeText(url.href);status.textContent='Link copied.'}catch{field.select();status.textContent='Select and copy the link above.'}
 }),status);
}
async function shopCall(op,p={}){
 const {data,error}=await fm.rpc('fm_console',{op,p}).abortSignal(AbortSignal.timeout(14000));
 if(error)throw error;
 return data;
}
async function creditPreference(){
 const area=node('div','fmQueue','Checking visibility…');modal('Project credits',area);
 try{
  let {visible}=await shopCall('credits');
  const b=button('',async()=>{
   b.disabled=true;
   try{
    const result=await shopCall('credits',{visible:!visible});visible=result.visible;
    if(!visible){
     for(const r of releases)if(r.submittedBy===user()?.username)delete r.submittedBy;
     for(const n of document.querySelectorAll('.submittedBy'))if(n.textContent==='Submitted by @'+user()?.username)n.remove();
    }
    paint();area.append(node('small','','Saved. Public credits update on the next page load.'));
   }catch{area.append(node('small','','Could not confirm your change. Reopen to check.'))}
   finally{b.disabled=false}
  },'button primary');
  function paint(){
   area.replaceChildren(node('p','',visible?'Your public username appears on projects you submitted once they are published.':'Your username is hidden on projects you submitted.'),b);
   b.textContent=visible?'Hide my credits':'Show my credits';
  }
  paint();
 }catch{area.textContent='Could not load this preference. Please try again.'}
}
async function myPrints(){
 if(!user())return signIn(myPrints);
 const area=node('div','fmQueue','Loading print requests…');modal('My prints',area);
 try{
  const list=await shopCall('my_prints');
  area.textContent=list.length?'':'You haven’t requested a print yet. Choose Shop print on a project to get started.';
  for(const item of list){
   const r=releases.find(x=>x.spotify===item.spotify_id),card=node('div','fmOrder');
   if(r)card.append(releaseButton(r,()=>goTo(r)));
   card.append(node('b','',item.sku+' cm · R'+item.amount+' · '+item.status),node('small','',new Date(item.created_at).toLocaleDateString('en-ZA')+' · '+item.id.slice(0,8)));
   if(['Requested','Quoted'].includes(item.status))card.append(button('Cancel request',async e=>{
    if(!confirm('Cancel this print request?'))return;
    const b=e.currentTarget;b.disabled=true;
    try{await shopCall('cancel_print',{id:item.id});if(card.isConnected&&panel.open)myPrints()}
    catch{b.disabled=false;card.append(node('small','','Reopen My prints to check the latest status.'))}
   }));
   area.append(card);
  }
 }catch{area.replaceChildren(button('Retry loading prints',myPrints,'button'))}
}
function shop(r,sku='Poster 30'){
 const box=node('div','print'),art=cover(r),choose=node('div','options'),price=node('h2'),desc=node('p');
 let selection;
 function review(){
  if(!user())return signIn(()=>shop(r,sku));
  const status=node('small'),id=crypto.randomUUID();
  const request=button('Request this print',async()=>{
   request.disabled=true;status.textContent='Sending request…';
   try{
    const order=await shopCall('request',{id,sku,spotify:r.spotify});
    if(!status.isConnected||!panel.open)return;
    modal('Print requested',releaseButton(r,()=>goTo(r)),node('b','',selection+' · '+price.textContent),
     node('p','','Reference '+order.id.slice(0,8)+'. We’ll use your FM email to arrange delivery and payment. No charge has been made.'),button('My prints',myPrints,'button primary'));
   }catch(e){
    request.disabled=false;status.textContent=e.message==='Verified email required'?'Verify your account email to request a print.':e.message==='Daily limit'?'Daily request limit reached.':'Unable to verify your request. Check My prints before retrying.';
   }
  },'button primary');
  modal('Review print',releaseButton(r,()=>goTo(r)),node('p','',selection),node('h2','',price.textContent),
   node('p','','Delivery is extra. By requesting a print, you agree that FM can use your verified account email to arrange delivery and payment. No online charge.'),request,status,button('Change selection',()=>shop(r,sku)),button('My prints',myPrints));
 }
 for(const [kind,size,cost] of [['Poster',30,249],['Poster',50,499],['Canvas',30,549],['Canvas',50,999]]){
  const label=kind+' · '+size+' × '+size+' cm',key=kind+' '+size;
  const option=button(label,()=>{
   sku=key;selection=label;price.textContent='R'+cost;art.classList.toggle('canvas-print',kind==='Canvas');
   desc.textContent=kind==='Canvas'?'Stretched canvas':'Unframed matte poster';
   for(const x of choose.children)x.setAttribute('aria-pressed',String(x===option));
  });
  choose.append(option);if(sku===key)option.click();
 }
 const heading=node('h3','',r.title);addCredit(heading,r);
 box.append(art,heading,choose,price,desc,button('Review print',review,'button primary'),node('small','','Delivery excluded. Payment is arranged separately.'));
 modal('Shop the cover',box);
}
// Albums and tracks share the activity feed, with separate IDs for reactions.
const albumItem=r=>({id:'album:'+r.spotify,album:true,title:r.title,r,i:0});
const itemsById=new Map([...tracks,...releases.map(albumItem)].map(x=>[x.id,x]));
function credited(t,name){return t.artist.split(/,\s*/).some(n=>norm(n)===norm(name))}
function favButton(name){
 const b=labelled('Favourite '+name,paths.heart,()=>{
  function toggle(){
   const list=user().artists,i=list.indexOf(name);
   if(i<0)list.push(name);else list.splice(i,1);
   record(i<0?'favourite':'removed',{id:'artist:'+name});
   save();
  }
  if(!user())signIn(()=>{if(!user().artists.includes(name))toggle()});
  else toggle();
 });
 b.dataset.fav=name;b.setAttribute('aria-pressed',String(!!user()?.artists.includes(name)));
 return b;
}
function syncFavourites(){
 document.querySelectorAll('[data-fav]').forEach(b=>b.setAttribute('aria-pressed',String(!!user()?.artists.includes(b.dataset.fav))));
}
function albumSocial(r){
 const t=albumItem(r);
 $('albumSocial').replaceChildren(reactions(t),button('Compare',()=>compare(false,r),'projectCompare'));
}
function updateCounters(){
 document.querySelectorAll('[data-like]').forEach(b=>{
  b.setAttribute('aria-pressed',String(!!user()?.likes.includes(b.dataset.like)));
 });
 for(const b of document.querySelectorAll('[data-metric]'))b.textContent=valueFor(itemsById.get(b.dataset.item),b.dataset.metric);
 const el=document.querySelector('.artist-total');
 if(el)el.textContent=count(artistLikes($('artistView').querySelector('h1').textContent),'like');
}
let period=30;
function windowStats(days=period,person=null){
 const since=Date.now()-days*86400000;
 const within=e=>e.at>=since&&(!person||e.name===person.name);
 const events=db.activity.filter(within),comments=db.comments.filter(within);
 const plays=new Map(),likes=[],likeEvents=[],seen=new Set();
 for(const e of events){
  if(e.verb==='played')plays.set(e.id,1+(plays.get(e.id)||0));
  if(e.verb!=='liked'&&e.verb!=='unliked')continue;
  const key=JSON.stringify([e.name,e.id]);
  if(seen.has(key))continue;seen.add(key);
  if(e.verb==='liked'&&db.people.some(p=>p.name===e.name&&p.likes.includes(e.id))){likes.push(e.id);likeEvents.push(e)}
 }
 return {events,comments,plays,likes,likeEvents};
}
function chartBar(){
 const bar=node('div','chart-bar'),filters=node('div','ranges'),heading=node('div');
 heading.append(node('strong','','Listener activity'),node('small','','Across FM'));
 for(const n of [1,7,30]){
  const b=button(n===1?'24h':n+'d',()=>{const y=scrollY;period=n;charts(true);window.scrollTo(0,y)});
  b.setAttribute('aria-pressed',String(n===period));filters.append(b);
 }
 bar.append(heading,filters);return bar;
}
setInterval(()=>{if(view==='charts'&&!panel.open&&!theatre.open&&!$('charts').querySelector('.thread,.impactOpen,[aria-expanded=true]')&&!$('charts').contains(document.activeElement))charts()},60000);

// Group shared release days so no marker hides another album.
const groups=new Map();
for(const r of dated){
 const offset=(time(r)-rangeStart)/day;
 if(!groups.has(offset))groups.set(offset,[]);
 groups.get(offset).push(r);
}
for(const [offset,items] of groups){
 const label=dateLabel.format(time(items[0]));
 const dot=button('',()=>{
  cancelHover();
  if(items.length===1)select(releases.indexOf(items[0]));
  else modal(label,...items.map(r=>releaseButton(r,()=>{panel.close();focusRelease(r)})));
 },'anchor');
 dot.dataset.day=offset;dot.style.left=100*offset/rangeDays+'%';
 dot.title=label+' · '+items.map(r=>r.title).join(' / ');dot.setAttribute('aria-label',dot.title);
 dot.onpointerenter=e=>{
  if(e.pointerType!=='mouse')return;
  clearTimeout(hoverIntent);
  hoverIntent=setTimeout(()=>{
   hoverDate.hidden=false;hoverDate.textContent=label+(items.length>1?' · '+items.length+' releases':'');
   lastX=offset*ruler.clientWidth/rangeDays;
   hoverDate.style.left=clamp(lastX,80,ruler.clientWidth-80)+'px';cancelAnimationFrame(pluck);drawString(lastX,reduce.matches?0:10);
   if(items.length===1)selectDate(offset);
  },220);
 };
 dot.onpointerleave=cancelHover;
 ruler.append(dot);
}
scrubber.addEventListener('keydown',e=>{
 if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)){
  e.preventDefault();step(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1);
 }
});

// The Spotify controller stays mounted while the listening view is open.
const theatre=$('theatre');
let durationMs=0,progressAt=0,idleTimer,progressFrame,lastInput=Date.now(),startedAt=0;
const clock=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
function progress(){
 if(!theatre.open)return;
 const value=Math.min(durationMs,position+(playing?performance.now()-progressAt:0));
 $('elapsed').max=durationMs||1;$('elapsed').value=value;
 $('played').textContent=clock(value);$('length').textContent=durationMs?clock(durationMs):'–:––';
 progressFrame=requestAnimationFrame(progress);
}
function paintTheatre(){
 if($('artwork').getAttribute('src')!==current.art||theatre.queue!==playlist||theatre.album!==current){
  theatre.queue=playlist;theatre.album=current;
  $('artwork').src=current.art;$('artwork').alt=current.title;
  theatre.style.setProperty('--art','url("'+current.art+'")');
  $('albumTitle').textContent=playlist?.label||(playlist?'Play queue':current.title);
  if(!playlist)addCredit($('albumTitle'),current);
  $('albumQueue').replaceChildren(...(playlist||byAlbum.get(current)).map((t,i)=>{
   const li=node('li'),b=button('',()=>play(t.r,t.i,playlist),'queue-song');
   b.dataset.id=t.id;
   b.append(node('span','',String(i+1).padStart(2,'0')),node('strong','',t.title),node('span','',t.duration));
   li.append(b);return li;
  }));
 }
 if($('liveActions').dataset.trackId!==song.id){
  $('liveActions').dataset.trackId=song.id;
  $('liveActions').replaceChildren(reactions(song));
 }
 $('nowSong').textContent=song.title;$('byline').textContent=song.artist;
 $('bigPlay').replaceChildren(icon(playing?pausePath:triangle));
 $('bigPlay').setAttribute('aria-label',playing?'Pause':'Play');
 for(const b of $('albumQueue').querySelectorAll('button')){
  b.setAttribute('aria-current',String(b.dataset.id===song.id));
  if(b.dataset.id===song.id&&$('albumQueue').scrollHeight>$('albumQueue').clientHeight){
   const list=$('albumQueue');list.scrollTop=b.offsetTop-list.clientHeight/2;
  }
 }
}
function openPlayer(){
 if(theatre.open||panel.open)return;
 provider(false);theatre.showModal();paintTheatre();progress();
}
function scheduleIdle(){
 clearTimeout(idleTimer);
 if(!playing||theatre.open||document.hidden||document.querySelector('.thread input:focus')||panel.open||!$('provider').hidden)return;
 if(!startedAt)startedAt=Date.now();
 idleTimer=setTimeout(openPlayer,Math.max(0,30000-(Date.now()-Math.max(startedAt,lastInput))));
}
function activity(){lastInput=Date.now();scheduleIdle()}
for(const name of ['pointerdown','pointermove','keydown','wheel','touchmove','scroll','visibilitychange'])document.addEventListener(name,activity,{passive:true,capture:true});
theatre.onclose=()=>{cancelAnimationFrame(progressFrame);activity()};
panel.addEventListener('close',activity);
$('cinema').append(icon('M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15'));
$('cinema').onclick=openPlayer;
$('exitPlayer').append(icon('M5 5L19 19M19 5L5 19'));
$('exitPlayer').onclick=()=>theatre.close();
$('bigPlay').onclick=()=>$('toggle').click();
$('bigSkip').append($('skip').firstElementChild.cloneNode(true));
$('bigSkip').onclick=advance;

const paths={
 heart:'M12 21 3.7 12.8C-2 7 5.6-1 12 5.7 18.4-1 26 7 20.3 12.8Z',
 chat:'M21.5 11.5A9.4 9.4 0 0 1 8 20L2 22 4 16A9.4 9.4 0 1 1 21.5 11.5Z',
 reply:'M3 4h18v13H9l-6 4zM7 9h10M7 13h7',
 send:'M8 11l8-5M8 13l8 5M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 shop:'M4 7H20L21 21H3ZM8 9V6a4 4 0 0 1 8 0V9',
 flow:'M6 3H18V21H6ZM2 6V18M22 6V18',
 grid:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z'
};
function accountIcon(){
 const b=$('account');b.className='icon';b.title=user()?.displayName||user()?.username||'+TAP IN';
 b.replaceChildren(icon('M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0Z'));b.setAttribute('aria-label','Profile');
}
function themeButton(){
 const b=button('',()=>{document.documentElement.classList.toggle('dark');try{localStorage.setItem('tap-dark',String(dark()))}catch{}paint()});
 function dark(){return document.documentElement.classList.contains('dark')}
 function paint(){b.textContent='Dark mode · '+(dark()?'On':'Off');b.setAttribute('aria-pressed',dark())}
 paint();return b;
}
try{document.documentElement.classList.toggle('dark',localStorage.getItem('tap-dark')==='true')}catch{}
for(const [key,label,path] of [
 ['about','Home','M3 10L12 3 21 10V21H15V14H9V21H3Z'],
 ['feed','Feed','M3 4H21V11H3ZM3 15H21M3 20H15'],
 ['charts','Charts','M4 20V12H7V20ZM11 20V4H14V20ZM18 20V9H21V20Z'],
 ['shelf','Albums','M3 3H21V21H3ZM17 12A5 5 0 1 1 7 12 5 5 0 0 1 17 12ZM12 12H12.1'],
 ['artists','Artists','M15 8A4 4 0 1 1 7 8 4 4 0 0 1 15 8ZM3 21Q3 14 11 14T19 21M18 5Q23 8 18 11M20 15Q23 17 23 20'],
 ['timeline','Timeline','M22 12A10 10 0 1 1 2 12 10 10 0 0 1 22 12ZM12 6V12L16 15']
]){
 const b=labelled(label,path,()=>changeView(key));b.className='tab';b.dataset.view=key;b.append(node('span','',label));$('dock').append(b);
}
function showSwitch(next){
 const box=$('switches');box.hidden=!views[next];box.replaceChildren();
 if(box.hidden)return;
 for(const k of ['flow','grid']){
  const b=labelled(k==='flow'?'Cover flow':'Motion grid',paths[k],()=>{views[next]=k;changeView(next)});
  b.setAttribute('aria-pressed',views[next]===k);box.append(b);
 }
 box.append(button('Compare',()=>compare(next==='artists',next==='artists'?null:releases[active]),'compareLink'));
}
function artistFlow(){
 const root=$('artistView'),rail=node('div','rail');
 root.replaceChildren(rail);
 for(const name of artists){
  const cell=node('div','artist-cell'),b=button('',()=>{if(!moved)profile(name)},'tile');
  b.append(artistArtwork(name,releases.filter(r=>r.artists.includes(name))),node('strong','',name));cell.append(b,favButton(name));rail.append(cell);
 }
 let frame=0,down,moved=false;
 function draw(){
  frame=0;const width=rail.children[0].offsetWidth,center=rail.scrollLeft/width;
  [...rail.children].forEach((el,i)=>{
   const d=clamp(i-center,-3,3);
   el.style.transform='perspective(1200px) rotateY('+(-d*30)+'deg) scale('+(1-Math.abs(d)*.13)+')';
   el.style.zIndex=String(100-Math.round(Math.abs(d)*20));
  });
 }
 rail.onscroll=()=>{if(!frame)frame=requestAnimationFrame(draw)};
 rail.onwheel=e=>{if(e.ctrlKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;e.preventDefault();rail.scrollBy({left:Math.sign(e.deltaY)*rail.children[0].offsetWidth,behavior:motion()})};
 rail.onpointerdown=e=>{moved=false;if(e.pointerType==='mouse'&&!e.target.closest('.icon')){down=[e.clientX,rail.scrollLeft];rail.style.scrollSnapType='none';e.target.setPointerCapture(e.pointerId)}};
 rail.onpointermove=e=>{if(down){const dx=e.clientX-down[0];if(Math.abs(dx)>4)moved=true;rail.scrollLeft=down[1]-dx}};
 rail.onpointerup=rail.onpointercancel=()=>{down=null;rail.style.scrollSnapType=''};
 rail.ondragstart=()=>false;
 draw();window.addEventListener('resize',draw);
 stopGallery=()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',draw)};
}
function artistLikes(name){return db.people.filter(p=>p.artists.includes(name)).length}
function valueFor(t,key){
 if(key==='likes')return db.people.filter(p=>p.likes.includes(t.id)).length;
 if(key==='comments')return db.comments.filter(c=>c.id===t.id).length;
 return t.album?byAlbum.get(t.r).reduce((n,x)=>n+(db.plays[x.id]||0),0):db.plays[t.id]||0;
}
function number(t,key){
 const n=node('small','',valueFor(t,key));n.dataset.metric=key;n.dataset.item=t.id;n.title=key;return n;
}
function loveButton(t){
 const b=labelled('Like '+t.title,paths.heart,()=>like(t));b.dataset.like=t.id;
 b.setAttribute('aria-pressed',String(!!user()?.likes.includes(t.id)));return b;
}
function reactions(t,reply,includeDisc=false,queue=null){
 const box=node('div','reactions'),bar=node('div','bar'),love=loveButton(t);
 const plays=labelled('Play '+t.title,triangle,()=>play(t.r,t.i,queue));plays.classList.add('plays');plays.append(number(t,'plays'));
 const comment=labelled((reply?'Reply to '+reply:'Comments on '+t.title),reply?paths.reply:paths.chat,()=>expand(t,box,comment,reply));
 love.append(number(t,'likes'));comment.append(number(t,'comments'));
 if(t.album||includeDisc&&view!=='feed')bar.append(plays);
 else{const n=number(t,'plays');n.setAttribute('aria-label',n.textContent+' plays');const summary=node('span','playCount');summary.append(n,' plays');bar.append(summary)}
 bar.append(love,comment);
 if(t.album)bar.append(labelled('Share '+t.title,paths.send,()=>share(t.r)));
 {
  if(includeDisc)bar.append(labelled('View album','M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM5 12a7 7 0 0 1 7-7',()=>{if(theatre.open)theatre.close();goTo(t.r)}));
  if(t.album||includeDisc)bar.append(labelled('Shop print',paths.shop,()=>shop(t.r)));
 }
 box.append(bar);return box;
}
function expand(t,box,comment,reply){
 const previous=box.querySelector('.thread');
 if(previous){previous.remove();if(previous.dataset.changed){if(view==='feed')showFeed();if(view==='listener')drawListener()}comment.setAttribute('aria-expanded','false');if(view==='charts'&&!theatre.open)charts();return}
 const heard=()=>user()&&db.activity.some(e=>e.verb==='played'&&e.name===user().name&&(t.album?byAlbum.get(t.r).some(x=>x.id===e.id):e.id===t.id));
 const thread=node('section','thread'),form=node('form'),input=node('input'),list=node('div');
 comment.setAttribute('aria-expanded','true');
 input.placeholder='Add a comment';input.setAttribute('aria-label','Your comment');input.required=true;input.maxLength=500;
 if(reply)input.value='@'+reply+' ';
 function paint(){
  list.replaceChildren();
  for(const c of db.comments.filter(c=>c.id===t.id)){
   const handle=db.people.find(x=>x.name===c.name)?.username||c.name;const line=node('div','remark');line.append(author(c.name),node('span','',c.message),labelled('Reply to '+handle,paths.reply,()=>{if(form.hidden){lock.scrollIntoView({block:'nearest'});return}input.value='@'+handle+' ';input.focus()}));commentTools(line,c,line.children[1]);list.append(line);
  }
 }
 const submit=button('Post',()=>{},'plain');submit.type='submit';
 form.append(input,submit);thread.append(form,list);box.append(thread);paint();
 const lock=node('div','locked');thread.prepend(lock);
 function unlock(){
  const ok=!!heard();form.hidden=!ok;lock.hidden=ok;
  if(!ok)lock.replaceChildren(node('span','',user()?(t.album?'Play a song from this project to comment.':'Play this song to comment.'):'Tap in and listen before commenting.'),user()?button('Play',()=>listenFrom(t),'button primary'):button('+TAP IN',()=>signIn(unlock),'button primary'));
 }
 lock.unlock=unlock;unlock();if(!form.hidden)input.focus({preventScroll:true});
 form.onsubmit=e=>{
  e.preventDefault();const message=input.value.trim();if(!message)return;
  function post(){
   db.comments.unshift({id:t.id,name:user().name,message,at:Date.now()});input.value='';save();paint();
   if(view==='charts'&&!theatre.open)updateMetrics();
  }
  if(heard())post();else unlock();
 };
}
function countUp(el,value,animate=true){
 el.textContent=value.toLocaleString();
 if(!animate||!value||reduce.matches)return;
 const start=performance.now();el.setAttribute('aria-label',el.textContent);
 function tick(now){
  if(!el.isConnected)return;
  const t=Math.min(1,Math.max(0,(now-start)/950));
  el.textContent=Math.floor(value*(1-(1-t)**3)).toLocaleString();
  if(t<1)requestAnimationFrame(tick);
 }
 el.textContent='0';requestAnimationFrame(tick);
}
function metricDetail(key,rows,days){
 const root=node('div','fmData'),intro=node('p','',({
  'Active listeners':'Each listener with recorded activity counts once. Open a listener to see their music.',
  'Plays':'Each track start counts, including repeat plays. Select a song to play it.',
  'Likes':'Song, project and artist likes added in this period and still active.',
  'Comments':'Comments on songs and projects, newest first. Feed replies are excluded.'
 })[key]);
 root.append(intro);
 let offset=0;
 const more=button('Show more',append,'button');
 function append(){
  more.remove();
  for(const x of rows.slice(offset,offset+30)){
   const p=db.people.find(q=>q.name===x.name),t=itemsById.get(x.id),artist=x.id?.startsWith('artist:')?x.id.slice(7):null;
   const b=button('',()=>{
    if(key==='Active listeners')return listener(p);
    panel.close();
    if(artist)return profile(artist);
    if(t?.album||key==='Comments')return goTo(t.r,t.album?undefined:t);
    if(t)listenFrom(t);
   },'fmDetailRow'),copy=node('span');
   if(key==='Active listeners'){
    b.append(avatar(p));copy.append(p?ranked(p):node('b','',x.name),node('small','',count(x.total,'action')+' · '+count(x.plays,'play')));
   }else{
    if(t)b.append(cover(t.r));else if(artist)b.append(artistArtwork(artist,impactOf(artist).own));
    copy.append(node('b','',artist||t?.title||'Music'),node('small','',listenerLabel(x.name)+' · '+relativeTime(x.at)));
    if(t?.album)addCredit(copy,t.r);
    if(x.message)copy.append(node('span','',x.message));
   }
   b.append(copy);root.append(b);
  }
  offset+=30;if(offset<rows.length)root.append(more);
 }
 append();if(!rows.length)root.append(node('p','empty','No activity in this period.'));
 root.prepend(node('h2','',key+' · '+rows.length.toLocaleString()+' / '+periodLabel(days)));return root;
}
function metrics(data,total,animate=false){
 const box=node('div','metrics'),people=new Map(),days=period;
 for(const e of [...data.events,...data.comments]){
  if(!e.name)continue;
  const row=people.get(e.name)||{name:e.name,total:0,plays:0};
  row.total++;if(e.verb==='played')row.plays++;people.set(e.name,row);
 }
 const detail=node('section','metricList');detail.hidden=true;
 const groups=[['Active listeners',[...people.values()].sort((a,b)=>b.total-a.total)],['Plays',data.events.filter(e=>e.verb==='played')],['Likes',[...data.likeEvents,...favEvents(data)].sort((a,b)=>b.at-a.at)],['Comments',data.comments]];
 for(const [key,rows] of groups){
  const item=button('',()=>{
   const opening=item.getAttribute('aria-expanded')!=='true';
   for(const b of box.querySelectorAll('.fmMetric'))b.setAttribute('aria-expanded',String(opening&&b===item));
   detail.replaceChildren();detail.hidden=!opening;
   if(opening){
    detail.append(button('All charts',()=>{item.click();item.focus()},'allRanks'),metricDetail(key,rows,days));
    detail.scrollIntoView({block:'start',behavior:motion()});
   }
  },'fmMetric'),number=node('strong');
  item.setAttribute('aria-label','Explore '+key+' · '+rows.length);item.setAttribute('aria-expanded','false');
  countUp(number,rows.length,animate);item.append(number,node('span','',key));box.append(item);
 }
 box.append(detail);return box;
}
function updateMetrics(){
 const data=windowStats();document.querySelector('.metrics')?.replaceWith(metrics(data,data.events.filter(e=>e.verb==='played').length));
}
function favEvents(data){
 const seen=new Set();
 return data.events.filter(e=>{
  if(!e.id?.startsWith('artist:')||!['favourite','removed'].includes(e.verb))return false;
  const key=JSON.stringify([e.id,e.name]);if(seen.has(key))return false;
  seen.add(key);return e.verb==='favourite';
 });
}
const impactMap=new Map();
function impactOf(name){
 if(!impactMap.has(name)){
  const own=releases.filter(r=>r.artists.includes(name)),lead=own.flatMap(r=>byAlbum.get(r));
  const guest=tracks.filter(t=>!own.includes(t.r)&&credited(t,name));
  impactMap.set(name,{name,own,all:[...lead,...guest],songs:lead.length,features:guest.length,albums:own.length,total:lead.length+guest.length+own.length});
 }
 return impactMap.get(name);
}
function impactStats(a){
 const box=node('div','breakdown');
 box.append(node('strong','','Impact · '+a.total),node('span','',[count(a.songs,'song'),count(a.features,'feature'),count(a.albums,'project')].join(' · ')));
 return box;
}

function matchup(x,artist){return artist?artistArtwork(x,impactOf(x).own):cover(x)}
function compare(isArtist,initial,opponent,shared,pollHours=0){
 const pool=isArtist?artists:releases;
 const pair=[initial||pool[0],opponent||pool.find(x=>x!==(initial||pool[0]))];
 const wrap=node('section','versus'),sides=node('div','match'),stats=node('div','comparison');
 const title=x=>isArtist?x:x.title;
 const caption=x=>isArtist?'View artist':x.artists.join(' · ');
 const modes=node('div','vsModes'),tray=node('section','vsTray');
 tray.hidden=true;
 for(const artist of [true,false]){
  const b=button(artist?'Artists':'Projects',()=>{
   if(artist===isArtist)return;
   const choices=pair.map(x=>artist?x.artists[0]:impactOf(x).own[0]);
   compare(artist,choices[0],choices[1]===choices[0]?null:choices[1]);
  });b.setAttribute('aria-pressed',artist===isArtist);modes.append(b);
 }
 function choose(i){
  if(!tray.hidden&&tray.dataset.side==i){tray.hidden=true;return}
  tray.dataset.side=i;tray.hidden=false;
  const list=node('div','vsChoices'),head=node('div','trayHead');
  head.append(node('strong','','Replace '+title(pair[i])),button('Close',()=>tray.hidden=true));
  for(const x of pool){
   const b=button('',()=>{pair[i]=x;shared=null;tray.hidden=true;render();panel.scrollTop=0;controls[i].pick.focus({preventScroll:true})},'vsChoice');
   b.append(matchup(x,isArtist),node('span','',title(x)));b.disabled=pair.includes(x);
   b.setAttribute('aria-pressed',x===pair[i]);list.append(b);
  }
  tray.replaceChildren(head,list);tray.scrollIntoView({block:'nearest',behavior:motion()});
 }
 const controls=pair.map((_,i)=>{
  const side=node('div','contender'),pick=button(isArtist?'Change artist':'Change project',()=>choose(i),'vsChange');
  const open=button('',()=>{panel.close();isArtist?profile(pair[i]):goTo(pair[i])},'vsOpen'),art=node('div','matchArt'),name=node('h2'),credit=node('small');
  open.append(art,name,credit);side.append(open,pick);sides.append(side);
  return {art,name,credit,pick,open};
 });
 sides.append(node('strong','vs','VS'));
 function snapshotPair(){
  return {isArtist,ids:pair.map(x=>isArtist?x:x.key),stats:shared||pair.map(fields)};
 }
 async function post(){
  if(publish.disabled)return;
  const me=user();
  if(!me||!fmUid||me.uid!==fmUid)return signIn(()=>compare(isArtist,...pair,shared,pollHours));
  const match=snapshotPair(),at=Date.now();
  // Anchor the event to a catalogue item. The match retains both contenders.
  const id=isArtist?'artist:'+pair[0]:albumItem(pair[0]).id;
  const entry={verb:'shared',id,eventId:crypto.randomUUID(),name:me.name,at,zone:zoneNow(),match};
  if(pollHours)entry.poll={ends:at+pollHours*3600000,votes:[]};
  const row={id:entry.eventId,item:id,verb:entry.verb,data:{match,zone:entry.zone,ends:entry.poll?.ends}};
  const enabled=[...wrap.querySelectorAll('button:enabled')];
  enabled.forEach(b=>b.disabled=true);
  publish.disabled=true;publish.textContent='Sharing…';postStatus.textContent='';
  const saved=await fmWrite(()=>fm.from('fm_events').insert(row),()=>{
   const message='Comparison could not be saved. Please try again.';
   if(panel.open&&wrap.isConnected)postStatus.textContent=message;
   else fmWarn(message);
  });
  enabled.forEach(b=>b.disabled=false);
  publish.disabled=false;selectDuration(pollHours);
  if(!saved||me.uid!==fmUid)return;
  if(!db.activity.some(x=>x.eventId===entry.eventId))db.activity.unshift(entry);
  if(panel.open&&wrap.isConnected){
   panel.close();followingOnly=false;changeView('feed');
  }else if(view==='feed')showFeed();
 }
 function fields(x){
  const a=isArtist?impactOf(x):null,r=a?a.own[0]:x;
  const d=snapshot(r,a?.name),n=d.numbers.map(row=>row[0]);
  const values=a?{'Impact':a.total,'Songs':a.songs,'Features':a.features,'Projects':a.albums,'Artist likes':artistLikes(x)}:
   {'Songs':n[3],'Project likes':n[4],'Listeners':n[5]};
  return {...values,Plays:n[0],'Music likes':n[1],Comments:n[2]};
 }
 function render(){
  pair.forEach((x,i)=>{
   const {art,name,credit,open}=controls[i];
   art.replaceChildren(matchup(x,isArtist));name.textContent=title(x);credit.textContent=caption(x);
   open.setAttribute('aria-label','View '+title(x));
  });
  stats.replaceChildren();
  const canvas=matchCard({name:user()?.name||'Guest',at:Date.now(),match:snapshotPair()});
  download.replaceChildren(saveMatch(canvas));
  const [left,right]=shared||pair.map(fields);
  for(const label of Object.keys(left)){
   const a=left[label],b=right[label],line=node('div','duel');
   line.append(node('strong',a>b?'ahead':'',a.toLocaleString()),node('span','',label),node('strong',b>a?'ahead':'',b.toLocaleString()));
   const meter=node('div','split');
   meter.style.setProperty('--share',(a+b?100*a/(a+b):50)+'%');
   if(a!==b)meter.classList.add(a>b?'left':'right');
   line.append(meter);stats.append(line);
  }
 }
 stats.setAttribute('aria-live','polite');
 const download=node('div','comparisonExport');
 const duration=node('div','pollDuration');
 duration.setAttribute('role','group');duration.setAttribute('aria-label','Comparison poll duration');
 const postStatus=node('small','postStatus');postStatus.setAttribute('role','alert');
 const publish=button('Share to Feed',post,'button primary vsPost');
 function selectDuration(hours){
  pollHours=hours;
  for(const b of duration.children)b.setAttribute('aria-pressed',String(+b.dataset.hours===hours));
  publish.textContent=hours?'Share poll to Feed':'Share to Feed';
 }
 for(const [hours,label] of [[0,'No poll'],[24,'24h'],[168,'7d']]){
  const b=button(label,()=>selectDuration(hours),'duration');b.dataset.hours=hours;duration.append(b);
 }
 selectDuration(pollHours);
 wrap.append(modes,sides,tray,duration,publish,postStatus,download,stats,node('small','scope','All releases · Listener activity'));
 render();modal(isArtist?'Artist vs artist':'Project vs project',wrap);
}
let expandedArtist;
function locateImpact(name){
 expandedArtist=name;
 changeView('charts');
 if(!document.querySelector('.impactOpen')){
  impactWindow=undefined;charts();
 }
 const selected=document.querySelector('.portrait[aria-expanded=true]');
 selected?.focus({preventScroll:true});
 (document.querySelector('.impactOpen')||document.querySelector('.race')).scrollIntoView({block:'center',behavior:motion()});
}

let impactWindow;
function impactRace(acts){
 const root=node('section','race'),tools=node('div','months'),plot=node('div','portraits');
 const month=r=>{const d=new Date(time(r));return d.getUTCFullYear()*12+d.getUTCMonth()};
 const start=month(dated[0]),end=month(dated.at(-1)),span=end-start;
 const selected=impactWindow??=[0,span];
 const label=i=>new Date(Date.UTC(Math.floor(start/12),start%12+i,1)).toLocaleString('en-GB',{month:'short',timeZone:'UTC'});
 const handles=['Start month','End month'].map((name,i)=>{
  const input=node('input');input.type='range';input.min=0;input.max=span;input.step=1;
  input.setAttribute('aria-label',name);input.oninput=()=>set(i,+input.value);
  tools.append(input);return input;
 });
 function set(i,value){
  expandedArtist=null;
  selected[i]=i?Math.max(selected[0],value):Math.min(selected[1],value);draw();
 }
 for(let i=0;i<=span;i++){
  const b=button(label(i),()=>set(i<(selected[0]+selected[1])/2?0:1,i),'month');
  tools.append(b);
 }
 root.append(tools,plot);
 const items=new Map();
 function draw(){
  tools.classList.toggle('single',selected[0]===selected[1]);
  handles.forEach((h,i)=>{
   h.value=selected[i];h.setAttribute('aria-valuetext',label(selected[i]));
   tools.style.setProperty(i?'--to':'--from',(100*selected[i]/(span||1))+'%');
  });
  tools.querySelectorAll('.month').forEach((b,i)=>b.classList.toggle('edge',selected.includes(i)));
  const inside=r=>month(r)>=start+selected[0]&&month(r)<=start+selected[1];
  const scores=acts.map(a=>{
   const own=a.own.filter(inside),songs=own.reduce((n,r)=>n+byAlbum.get(r).length,0);
   const features=a.all.filter(t=>!a.own.includes(t.r)&&inside(t.r)).length;
   return {...a,songs,features,albums:own.length,total:songs+features+own.length};
  }).filter(a=>a.total).sort((a,b)=>b.total-a.total||b.songs-a.songs||b.features-a.features||a.name.localeCompare(b.name));
  const before=new Map([...plot.children].map(b=>[b,b.getBoundingClientRect()]));
  plot.replaceChildren();
  if(!scores.length)plot.append(node('small','','No releases in this period.'));
  scores.forEach(a=>{
   let b=items.get(a.name);
   if(!b){
    b=button('',()=>{},'portrait');
    b.append(artistArtwork(a.name,a.own),node('span','impactTip'));items.set(a.name,b);
   }
   const stats=[count(a.songs,'song'),count(a.features,'feature'),count(a.albums,'project')].join(' · ');
   b.lastChild.replaceChildren(node('strong','',a.name+' · '+a.total),node('span','',stats));
   b.setAttribute('aria-label',a.name+', impact '+a.total+', '+stats);
   b.setAttribute('aria-expanded','false');
   b.onclick=()=>expandArtist(a,b);
   b.style.setProperty('--size',Math.sqrt(a.total/scores[0].total));
   b.onpointerenter=b.onfocus=()=>{
    const tip=b.lastChild;tip.style.marginLeft='0px';
    const rect=tip.getBoundingClientRect();
    tip.style.marginLeft=Math.max(8-rect.left,Math.min(0,innerWidth-8-rect.right))+'px';
   };
   plot.append(b);
  });
  const chosen=scores.find(a=>a.name===expandedArtist);
  if(chosen)expandArtist(chosen,items.get(chosen.name),true);
  if(!reduce.matches)for(const b of plot.children){
   const old=before.get(b),r=b.getBoundingClientRect();
   b.animate([{transform:old?'translate('+(old.x-r.x)+'px,'+(old.y-r.y)+'px)':'scale(.5)'},{transform:'none'}],{duration:400,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
 }
 function expandArtist(a,b,restore=false){
  const collapse=!restore&&expandedArtist===a.name;
  plot.querySelector('.impactOpen')?.remove();
  plot.querySelector('[aria-expanded=true]')?.setAttribute('aria-expanded','false');
  expandedArtist=collapse?null:a.name;
  if(collapse){b.focus({preventScroll:true});return}
  b.setAttribute('aria-expanded','true');
  const info=node('section','impactOpen'),copy=node('div'),actions=node('div','impactActions');
  copy.append(node('h3','',a.name),impactStats(a));
  actions.append(button('View artist',()=>profile(a.name)),button('Compare',()=>compare(true,a.name)),button('Close',()=>expandArtist(a,b)));
  info.append(artistArtwork(a.name,a.own),copy,actions);
  let last=b;
  while(last.nextElementSibling&&last.nextElementSibling.offsetLeft>last.offsetLeft)last=last.nextElementSibling;
  last.after(info);
  if(!restore){
   if(!reduce.matches)info.animate([{clipPath:'inset(0 0 100%)'},{clipPath:'inset(0)'}],{duration:240});
   if(info.getBoundingClientRect().bottom>innerHeight-98)info.scrollIntoView({behavior:motion(),block:'center'});
  }
 }
 draw();return root;
}
function leaders(data){
 const box=node('section','leaders');
 const acts=artists.map(impactOf);
 box.append(node('h2','','Artist impact'),impactRace(acts));
 const days=new Set([...data.comments,...data.events].map(x=>new Date(x.at).toLocaleDateString('sv-SE')));
 if(days.size)box.append(node('h2','','Daily activity'));
 for(const day of [...days].sort().reverse()){
  const same=x=>new Date(x.at).toLocaleDateString('sv-SE')===day;
  const events=data.events.filter(same);
  box.append(node('strong','',day),node('small','',[count(events.filter(x=>x.verb==='played').length,'play'),count(events.filter(x=>x.verb==='liked'||x.verb==='favourite').length,'like'),count(data.comments.filter(same).length,'comment')].join(' · ')));
 }
 return box;
}

function songScores(data){
 const scores=new Map(data.plays);
 for(const id of data.likes)scores.set(id,(scores.get(id)||0)+1);
 for(const c of data.comments)scores.set(c.id,(scores.get(c.id)||0)+1);
 return scores;
}
let initialSelection=!restore;
function preloadHot(){
 if(!initialSelection||playing||wantsPlay||counted)return;
 initialSelection=false;
 const scores=songScores(windowStats(1));
 const hot=tracks.filter(t=>scores.get(t.id)>0).sort((a,b)=>scores.get(b.id)-scores.get(a.id)||a.title.localeCompare(b.title))[0];
 if(!hot||hot.id===song.id)return;
 current=hot.r;song=hot;position=durationMs=0;sync();if(view==='feed')refreshPicks();
 if(ready){loaded=song.id;controller.loadUri('spotify:track:'+loaded)}
 else if(failed)fallback();
}
function rankedMusic(data,personalView){
 const scores=songScores(data);

 const likes=new Map(),comments=new Map();
 for(const id of data.likes)likes.set(id,(likes.get(id)||0)+1);
 for(const c of data.comments)comments.set(c.id,(comments.get(c.id)||0)+1);
 const songData=tracks.map(t=>({t,p:data.plays.get(t.id)||0,l:likes.get(t.id)||0,c:comments.get(t.id)||0}));
 const projects=releases.map(r=>({r,p:byAlbum.get(r).reduce((s,t)=>s+(data.plays.get(t.id)||0),0)}));
 const f=favEvents(data);
 const acts=artists.map(name=>{const a=impactOf(name);return {a,p:a.all.reduce((s,t)=>s+(data.plays.get(t.id)||0),0),l:f.filter(e=>e.id==='artist:'+name).length}});
 const sets=[['Hot songs',songData,x=>scores.get(x.t.id)||0],['Most played songs',songData,x=>x.p],['Most liked songs',songData,x=>x.l],['Most played artists',acts,x=>x.p],['Most liked artists',acts,x=>x.l],['Most played projects',projects,x=>x.p]];
 function art(x){return x.a?artistArtwork(x.a.name,x.a.own):cover(x.t?.r||x.r)}
 function name(x){return x.a?.name||x.t?.title||x.r.title}
 // One listener can like a song or artist once. Show the most recent of tied likes first.
 const likedAt=new Map();
 if(personalView)for(const e of data.events)if((e.verb==='liked'||e.verb==='favourite')&&!likedAt.has(e.id))likedAt.set(e.id,e.at);
 const likeTime=x=>likedAt.get(x.t?.id||'artist:'+x.a?.name)||0;
 const lists=sets.map(([,items,score],i)=>items.filter(x=>score(x)>0).sort((a,b)=>score(b)-score(a)||((i===2||i===4)&&(likeTime(b)-likeTime(a)))||name(a).localeCompare(name(b))).slice(0,10));
 return {sets,lists,name,art};
}
function showPersonal(p,days){
 listener(p);listenerDays=days;profileTab='Charts';drawListener();
 $('listener').querySelector('.socialTabs').scrollIntoView({block:'start'});
}
function playList(queue,label){
 if(!queue.length)return;
 queue.label=label;
 if(panel.open)panel.close();
 play(queue[0].r,queue[0].i,queue);
}
function radioButton(p,days){
 const {lists}=rankedMusic(windowStats(days,p),true);
 const tracksById=new Map();
 for(let i=0;i<5;i++)for(const list of lists.slice(0,3)){
  const t=list[i]?.t;if(t)tracksById.set(t.id,t);
 }
 const queue=[...tracksById.values()],label='@'+p.username+' Radio · '+periodLabel(days);
 const b=button('▶ Play radio',()=>playList(queue,label),'button radioPlay');
 b.title=queue.length?label+' · '+count(queue.length,'song'):'No charted songs in this period';
 b.disabled=!queue.length;
 if(!queue.length)b.textContent='No radio yet';
 return b;
}
function personalCharts(p){
 const wrap=node('section','personalCharts'),filters=node('div','ranges');
 for(const days of [1,7,30]){
  const b=button(periodLabel(days),()=>{listenerDays=days;drawListener()});
  b.setAttribute('aria-pressed',String(days===listenerDays));filters.append(b);
 }
 filters.append(radioButton(p,listenerDays));
 wrap.append(filters,chartGrid(windowStats(listenerDays,p),true,listenerDays,p));return wrap;
}
const chartNames=['Hot songs','Most played songs','Most liked songs','Most played artists','Most liked artists','Most played projects'];
function validChart(d){
 return Number.isInteger(d?.index)&&d.index>=0&&d.index<6&&[1,7,30].includes(d.days)&&Number.isSafeInteger(d.at)&&d.at>0&&d.at<8640000000000000&&
 (!d.owner||typeof d.owner==='string'&&d.owner.length<=64)&&Array.isArray(d.rows)&&d.rows.length>0&&d.rows.length<=5&&
 d.rows.every(x=>typeof x?.id==='string'&&Number.isSafeInteger(x.score)&&x.score>0&&cardPick(x.id,d.index));
}
function chartImage(d){
 const c=node('canvas');c.width=1080;c.height=1440;
 const ctx=c.getContext('2d'),photos=[],red='#e50912';
 function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
 function text(s,x,y,size,width,color='#111',weight=800){
  ctx.fillStyle=color;ctx.font=weight+' '+size+'px Arial, sans-serif';ctx.fillText(String(s),x,y,width);
 }
 rect(0,0,1080,1440,'white');text('+',50,107,86,60,red);text('TAPPED IN FM',113,102,53,520);
 text('CHARTS  /  '+periodLabel(d.days).toUpperCase(),725,98,32,295,red);
 rect(58,143,964,4,'#111');text(chartNames[d.index],54,253,91,960);
 text(d.owner?'@'+d.owner:'Across FM',60,318,37,815,red);
 d.rows.forEach(({id,score},i)=>{
  const pick=cardPick(id,d.index),t=itemsById.get(id),y=367+i*192;
  const src=t?.r.art||ARTIST_INFO[id]?.portrait||(!t&&impactOf(id).own[0]?.art);
  rect(58,y,964,2,'#ddd');text(String(i+1).padStart(2,'0'),58,y+114,55,72,red);
  rect(158,y+23,146,146,'#eee');text('+',200,y+120,75,80,red);
  if(src)photos.push(new Promise(resolve=>{
   const img=new Image();img.crossOrigin='anonymous';
   img.onload=()=>{const size=Math.min(img.width,img.height);ctx.drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,158,y+23,146,146);resolve(true)};
   img.onerror=()=>resolve(false);img.src=src;
  }));
  text(pick.title,336,y+88,44,514);
  if(t?.album&&t.r.submittedBy)text('Submitted by @'+t.r.submittedBy,336,y+168,20,514,'#555',500);
  text(t?.artist||t?.r.artists.join(' · ')||'Artist',336,y+137,30,514,'#555',500);
  text(score,888,y+91,54,132);text(['PTS','PLAYS','LIKES','PLAYS','LIKES','PLAYS'][d.index],888,y+134,26,132,red);
 });
 rect(58,1344,964,4,red);text('TAPPEDINFM.CO.ZA',58,1404,27,420);
 text(new Date(d.at).toLocaleString('en-GB',{timeZone:'Africa/Johannesburg',dateStyle:'medium',timeStyle:'short'})+' SAST',573,1404,26,445,'#555');
 c.ready=Promise.all(photos);return c;
}
function chartDialog(d,publish=false){
 if(!validChart(d))return;
 const wrap=node('section','chartPreview'),canvas=chartImage(d),note=node('small');
 wrap.append(canvas,saveMatch(canvas,'TAPPED-IN-FM-Charts.png'));
 if(publish){
  const post=button('Share to Feed',async()=>{
   const me=user();if(!me)return signIn(()=>chartDialog(d,true));
   if(post.disabled)return;
   post.disabled=true;note.textContent='Sharing…';
   const id=d.rows[0].id,eventId=crypto.randomUUID(),item=[3,4].includes(d.index)?'artist:'+id:id;
   const ok=await fmWrite(()=>fm.from('fm_events').insert({id:eventId,item,verb:'shared',data:{chart:d}}),()=>{note.textContent='Could not post. Try again.'});
   if(!ok){post.disabled=false;return}
   if(me.uid!==fmUid)return;
   if(!db.activity.some(x=>x.eventId===eventId))db.activity.unshift({eventId,id:item,verb:'shared',chart:d,name:me.name,at:Date.now()});
   if(post.isConnected&&panel.open){followingOnly=false;changeView('feed')}
  },'button primary');
  wrap.append(post,note);
 }else{
  const list=d.rows.map(x=>itemsById.get(x.id));
  if(d.index<3)wrap.append(button('▶ Play chart',()=>playList(list,chartNames[d.index]),'button primary'));
  d.rows.forEach(({id},i)=>{
   const t=list[i],b=button('',()=>{
    panel.close();
    if(d.index<3){list.label=chartNames[d.index];play(t.r,t.i,list)}
    else if(d.index===5)goTo(t.r);else profile(id);
   },'fmDetailRow');
   const pick=cardPick(id,d.index);b.append(pick.art(),node('b','',pick.title),node('span','',d.index<3?'▶':'↗'));if(d.index===5)addCredit(b.querySelector('b'),t.r);wrap.append(b);
  });
 }
 modal(chartNames[d.index],wrap);
}
function chartGrid(data,personalView=false,days=period,owner=null){
 function actions(i){
  const controls=node('div','chartTools'),list=lists[i].slice(0,personalView?5:10);controls.setAttribute('role','group');controls.setAttribute('aria-label',chartNames[i]);
  if(i<3)controls.append(button('▶ Play',()=>playList(list.map(x=>x.t),chartNames[i]+' · '+periodLabel(days)),'chartPlay'));
  controls.append(button('Share card',()=>chartDialog({index:i,days,at:Date.now(),owner:owner?.username,
   rows:list.slice(0,5).map(x=>({id:x.t?.id||x.a?.name||albumItem(x.r).id,score:sets[i][2](x)}))},true),'chartShare'));
  return controls;
 }
 const {sets,lists,name,art}=rankedMusic(data,personalView);
 const root=node('section','liveRanks'),grid=node('div','rankGrid'),detail=node('section','topTen');
 function update(){
  detail.replaceChildren();detail.hidden=chart<0;grid.hidden=chart>=0;
  if(chart<0)return;
  detail.append(button('All charts',()=>{const previous=chart;chart=-1;update();grid.children[previous].querySelector('button')?.focus({preventScroll:true});grid.children[previous].scrollIntoView({block:'nearest'})},'allRanks'));
  const list=lists[chart],queue=list.map(x=>x.t);queue.label=chartNames[chart]+' · '+periodLabel(days);
  detail.append(node('h2','',sets[chart][0]));if(list.length)detail.append(actions(chart));
  if(!list.length)detail.append(node('p','empty','No activity in this period yet.'));
  if(chart===0)detail.append(node('small','','Ranked by plays + likes + comments'));
  list.forEach((x,i)=>{
   let b;
   if(x.t){
    b=trackRow(x.t,queue,true);b.querySelector('.track-number').textContent=String(i+1).padStart(2,'0');
    b.querySelector('.track-title').append(node('small','',count(x.p,'play')+' · '+count(x.l,'like')+' · '+count(x.c,'comment')));
    for(const [k,v] of [['plays',x.p],['likes',x.l],['comments',x.c]]){
     const m=b.querySelector('[data-metric="'+k+'"]');m.textContent=v;m.removeAttribute('data-metric');
    }
   }else{
    b=button('',()=>x.a?profile(x.a.name):goTo(x.r),'rankItem');
    b.append(art(x),node('b','',String(i+1).padStart(2,'0')),node('strong','',name(x)),node('small','',chart===4?count(x.l,'like'):count(x.p,'play')));if(x.r)addCredit(b.querySelector('strong'),x.r);
   }
   b.classList.add(i===0?'champion':i<5?'podium':'runner');detail.append(b);
  });
  markTrack();
 }
 sets.forEach(([title,,score],i)=>{
  const box=node('section','rankBlock'),head=node('div','rankHeading');
  const list=lists[i],queue=list.slice(0,personalView?5:10).map(x=>x.t);queue.label=title+' · '+periodLabel(days);
  head.append(node('h3','',title));
  if(!personalView&&list.length){
   const expand=button('View list',()=>{chart=i;update();detail.scrollIntoView({block:'start',behavior:motion()});detail.firstChild.focus({preventScroll:true})},'rankExpand');
   expand.setAttribute('aria-label','View '+title+' list');head.append(expand);
  }
  box.append(head);if(list.length)box.append(actions(i));
  if(!i)box.append(node('small','scoreNote','Plays + likes + comments'));
  if(!list.length)box.append(node('p','noRank',i===2||i===4?'No likes in this period.':'No activity in this period.'));
  list.slice(0,5).forEach((x,j)=>{
   const b=button('',()=>{
    if(x.t)play(x.t.r,x.t.i,queue);
    else if(x.a)profile(x.a.name);
    else goTo(x.r);
   },'topEntry');
   const info=node('span','rankName'),sub=x.t?.artist||x.r?.artists.join(' · ');
   info.append(node('strong','',name(x)));if(sub)info.append(node('small','',sub));if(x.r)addCredit(info,x.r);
   const unit=['point','play','like','play','like','play'][i];
   if(x.t)b.dataset.track=x.t.id;
   b.setAttribute('aria-label',(x.t?'Play ':'Open ')+name(x)+' · '+count(score(x),unit));
   b.append(node('b','rankNumber',String(j+1).padStart(2,'0')),art(x),info,node('span','rankValue',count(score(x),unit)));
   box.append(b);
  });
  grid.append(box);
 });
 root.append(grid);
 if(!personalView){root.append(detail);update()}
 return root;
}
function progressPanel(p){
 const history=new Set(db.activity.filter(e=>e.verb==='played'&&e.name===p.name).map(e=>e.id));
 const box=node('section','journey'),totals=node('div','journeyStats'),known=new Set(p.known||[]);
 const heard=t=>history.has(t.id),played=r=>byAlbum.get(r).some(heard);
 const playedArtists=artists.filter(n=>impactOf(n).all.some(heard));
 for(const [label,n,max] of [['Songs',tracks.filter(heard).length,tracks.length],['Projects',releases.filter(played).length,releases.length],['Artists',playedArtists.length,artists.length]]){
  const cell=node('div'),meter=node('progress');meter.max=max;meter.value=n;
  cell.append(node('small','',label),node('strong','',n+' / '+max),meter,node('small','',Math.round(100*n/max)+'% heard · '+(max-n)+' left'));totals.append(cell);
 }
 box.append(node('h2','','Your listening'),totals,node('h2','','Bucket list'),node('small','','A song is marked heard when playback starts. Finish a project by playing every song.'));
 const list=node('div','bucket');
 for(const r of releases.filter(r=>known.has(r.key))){
  const songs=byAlbum.get(r),left=songs.filter(t=>!heard(t));
  const item=node('div'),b=releaseButton(r,()=>goTo(r));item.append(b,button(left.length?'Play remaining · '+left.length:'Completed',()=>left.length?play(left[0].r,left[0].i,left):goTo(r)));list.append(item);
 }
 if(!list.children.length)list.append(node('p','','Select familiar projects to start your list.'));
 box.append(list,button('Choose projects',()=>preferences(p)));
 const discovery=releases.filter(r=>!known.has(r.key)&&!played(r)&&r.artists.some(n=>!playedArtists.includes(n))).reverse().slice(0,4);
 if(discovery.length){
  const picks=node('div','bucket');for(const r of discovery)picks.append(releaseButton(r,()=>goTo(r)));box.append(node('h3','','Discover new artists'),picks);
 }
 return box;
}
function snapshot(r,artist){
 const a=artist?impactOf(artist):null,tt=a?a.all:byAlbum.get(r),projects=a?a.own:[r];
 const ids=new Set([...tt.map(t=>t.id),...projects.map(x=>albumItem(x).id)]);
 const sum=tt.reduce((n,t)=>n+(db.plays[t.id]||0),0),comments=db.comments.filter(c=>ids.has(c.id)).length;
 const likes=db.people.reduce((n,p)=>n+p.likes.filter(id=>ids.has(id)).length,0);
 return {key:r.key,artist,name:artist||r.title,credit:artist?'Artist impact · '+a.total:r.artists.join(' · '),art:artist&&ARTIST_INFO[artist]?.portrait||r.art,by:user()?.name||'Guest',at:Date.now(),zone:zoneNow(),
  numbers:[[sum,'Plays'],[likes,'Music likes'],[comments,'Comments'],[a?a.songs:tt.length,'Songs'],[a?a.features:db.people.filter(p=>p.likes.includes(albumItem(r).id)).length,a?'Features':'Project likes'],[a?a.albums:new Set(db.activity.filter(e=>e.verb==='played'&&ids.has(e.id)&&e.name).map(e=>e.name)).size,a?'Projects':'Listeners']],
  label:artist?count(artistLikes(artist),'artist like'):''};
}
function drawCard(d){
 const c=node('canvas','trade');c.width=1080;c.height=1440;c.setAttribute('aria-label',d.name+' · '+d.credit);
 const ctx=c.getContext('2d'),red='#f51119',ink='#050505';
 function rect(x,y,w,h,fill){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h)}
 function type(msg,x,y,size,col='white',width=944,weight=800){
  ctx.font=weight+' '+size+'px Arial, sans-serif';ctx.fillStyle=col;ctx.fillText(String(msg),x,y,width);
 }
 rect(0,0,1080,1440,'white');
 ctx.save();ctx.translate(70,66);
 for(const path of document.querySelectorAll('.wordmark svg path')){
  ctx.save();ctx.fillStyle=path.getAttribute('fill')||'#000';
  if(path.parentNode.tagName==='g')ctx.translate(73,9);
  if(path.hasAttribute('transform'))ctx.translate(41,0);
  ctx.fill(new Path2D(path.getAttribute('d')),'evenodd');ctx.restore();
 }
 type('FM',392,21,24,'#f51119');ctx.restore();
  type(d.artist?'ARTIST':'PROJECT',785,115,36,red,215);
 printName(ctx,d.name,540,485,940,true);
 const source=!d.artist&&releases.find(r=>r.key===d.key);if(source?.submittedBy)type('Submitted by @'+source.submittedBy,70,802,21,'#555',935,500);
 const nameRows=printName(ctx,d.name,70,856,940);
 const baseline=856+nameRows*43+12;printName(ctx,d.credit,70,baseline,d.artist?620:940,false,31,500);if(d.artist)type(d.label,731,baseline,30,ink,279,500);
 d.numbers.forEach(([n,l],i)=>{const x=72+i%3*318,y=1095+Math.floor(i/3)*116;type(n,x,y,68,ink,290);type(l.toUpperCase(),x,y+36,23,red,285,400)});
 rect(70,1277,940,3,red);const credit='Shared by '+listenerLabel(d.by),rank=db.ranks?.get(d.by)?.rank;
 type(credit,70,1327,31,ink,404);
 type(rank?'#'+rank:'—',80+Math.min(404,ctx.measureText(credit).width),1327,31,'#ed1019',80);
 printTime(ctx,d.at,d.zone,1010,1327);
 const img=new Image();img.crossOrigin='anonymous';
 c.ready=new Promise(resolve=>{
  img.onload=()=>{
   ctx.save();ctx.beginPath();ctx.rect(70,156,940,635);ctx.clip();
   rect(70,156,940,635,'white');
   const k=Math.min(635/img.width,635/img.height);
   ctx.drawImage(img,540-img.width*k/2,473-img.height*k/2,img.width*k,img.height*k);ctx.restore();resolve(true);
  };
  img.onerror=()=>resolve(false);img.src=d.art;
 });
 return c;
}
function cardDialog(r,artist){
 const d=snapshot(r,artist),c=drawCard(d),tools=node('div','links'),info=node('small','','Preparing 1080 × 1440 PNG…');
 const post=button('Post to Feed',()=>{
  if(!user())return signIn(()=>cardDialog(r,artist));
  d.at=Date.now();d.by=user().name;d.zone=zoneNow();
  db.activity.unshift({verb:'shared',name:d.by,at:d.at,id:albumItem(r).id,card:d});save();
  panel.close();if(theatre.open)theatre.close();followingOnly=false;changeView('feed');
 },'button primary');
 const download=node('a','','Download PNG');download.download='TAPPED-IN-FM.png';
 tools.append(post);
 const alternatives=node('div','links');
 alternatives.append(button('Project',()=>cardDialog(r)));
 for(const name of r.artists)alternatives.append(button(name,()=>cardDialog(r,name)));
 modal('Trading card',alternatives,c,tools,info);
 c.ready.then(ok=>c.toBlob(blob=>{
  if(!blob)return;
  const url=URL.createObjectURL(blob);download.href=url;tools.append(download);
  panel.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
  const file=new File([blob],download.download,{type:'image/png'});
  if(navigator.canShare?.({files:[file]}))tools.append(button('Share image',()=>navigator.share({files:[file]}).catch(()=>{})));
  info.textContent='1080 × 1440 PNG'+(ok?'':' · Artwork unavailable, using the title.');
 },'image/png'));
}


// About uses the same releases, playback and listener state as the rest of FM.
function buildTour(){
 const page=$('about');
 if(page.childElementCount)return;
 const picks=[...new Set([published.feature,'g2g','bontle','rush-awa','bodese','amehlo','bleedn'])].map(k=>releases.find(r=>r.key===k)).filter(Boolean);
 let index=0,chosen=picks[0];
 const hero=node('div','fmIntro'),intro=node('div'),record=node('div','fmRecord'),sleeve=button('',()=>goTo(chosen),'fmSleeve');
 const vinyl=node('div','fmVinyl'),art=node('div','fmArt'),caption=node('div','fmCaption'),by=node('span');
 by.setAttribute('aria-live','polite');
 const headline=node('h1');
 published.heading.split('\n').forEach((line,i)=>{
  if(i)headline.append(node('br'));
  headline.append(line.replace(/\.$/,''));
  if(line.endsWith('.'))headline.append(node('span','','.'));
 });
 intro.append(node('small','fmKicker','+TAPPED IN FM   /   PITORI, ZA'),headline,node('p','',published.intro));
 const buttons=node('div','fmActions');
 buttons.append(button(published.cta,()=>goTo(chosen),'fmCTA'),button('Take the tour',()=>fmGuide.step(0),'fmLink'),fmInstall.action());
 intro.append(node("small","localNote","Charts reflect signed-in listeners’ activity."),buttons);
 art.append(vinyl,sleeve);
 function flip(step){
  index=mod(index+step,picks.length);chosen=picks[index];
  [...dots.children].forEach((el,i)=>el.setAttribute('aria-pressed',i===index));const image=cover(chosen);image.querySelector('img').loading='eager';
  sleeve.replaceChildren(image);sleeve.setAttribute('aria-label','Explore '+chosen.title);
  vinyl.replaceChildren(cover(chosen));by.replaceChildren(node('b','',chosen.title),node('small','',chosen.artists.join(' · ')));addCredit(by,chosen);
  if(step&&!reduce.matches)image.animate([{transform:'translateX('+Math.sign(step)*50+'%) rotateY('+Math.sign(step)*65+'deg)'},{transform:'none'}],{duration:530,easing:'cubic-bezier(.2,.8,.2,1)'});
 }
 let down;
 art.onpointerdown=e=>{down=e.clientX};
 art.onpointercancel=()=>down=null;
 art.onpointerup=e=>{
  if(down!=null&&Math.abs(e.clientX-down)>28){
   flip(Math.sign(down-e.clientX));
   const cancel=e=>{e.stopPropagation();e.preventDefault()};
   art.addEventListener('click',cancel,{capture:true,once:true});
   setTimeout(()=>art.removeEventListener('click',cancel,true),350);
  }
  down=null;
 };
 const dots=node('div','coverDots');
 picks.forEach((r,i)=>{const dot=button('',()=>flip(i-index),'coverDot');dot.setAttribute('aria-label','Show '+r.title);dots.append(dot)});
 caption.append(by,dots);
 let lastWheel=0;
 art.addEventListener('wheel',e=>{if(e.ctrlKey)return;e.preventDefault();const delta=Math.abs(e.deltaY)>Math.abs(e.deltaX)?e.deltaY:e.deltaX;if(Math.abs(delta)>2&&performance.now()-lastWheel>370){flip(Math.sign(delta));lastWheel=performance.now()}},{passive:false});
 flip(0);record.append(art,caption);hero.append(intro,record);
 const strip=node('div','fmStrip'),film=node('div','fmFilm');
 const reel=dated;
 for(const r of [...reel,...reel]){
  const item=button('',()=>goTo(r),'fmTile');item.setAttribute('aria-label',r.title+' by '+r.artists.join(', '));item.append(cover(r));addCredit(item,r);film.append(item);
 }
 strip.append(film);wheelStrip(strip);
 let hold=0;
 for(const ev of ['wheel','touchstart','touchmove','pointerdown'])strip.addEventListener(ev,()=>hold=performance.now()+2200,{passive:true});
 let offset=0,prior=0;
 function glide(now){
  if(page.hidden){page.resume=null;return}
  if(!reduce.matches&&!page.classList.contains('paused')&&!strip.matches(':hover,:focus-within')&&now>hold&&film.offsetWidth){
   offset+=Math.min(50,now-prior)*.035;
   if(offset>=1){strip.scrollLeft=(strip.scrollLeft+Math.floor(offset))%(film.offsetWidth/2);offset%=1}
  }
  prior=now;page.resume=requestAnimationFrame(glide);
 }
 page.start=()=>{if(!page.resume)page.resume=requestAnimationFrame(glide)};
 const pause=button('Pause motion',()=>{
  const paused=page.classList.toggle('paused');pause.textContent=paused?'Resume motion':'Pause motion';
 },'fmPause');
 const numbers=node('div','fmNumbers');
 for(const [value,label,viewName] of [[artists.length,'Artists','artists'],[releases.length,'Projects','shelf'],[tracks.length,'Tracks','timeline']]){
  const b=button('',()=>changeView(viewName),'fmCount'),num=node('strong','',value);
  if('IntersectionObserver' in window){
   const obs=new IntersectionObserver(entries=>{if(entries[0].isIntersecting){countUp(num,value);obs.disconnect()}});obs.observe(num);
  }
  b.append(num,node('span','',label));numbers.append(b);
 }
 const guide=node('div','fmGuide'),left=node('div'),right=node('div','fmTopics');
 function illustrate(i){
  const feature=node('div','tourImage');
  if(i===6){feature.append(listenerBoard(30,true));return feature}
  const row=node('div','scene scene'+(i===7?6:i));
  const set=[picks[0],picks[1],picks[3]];
  if(i===1)for(const r of set)row.append(artistArtwork(r.artists[0], [r]));
  else if(i===4)row.append(drawCard(snapshot(chosen)));
  else if(i===3||i===2)for(const [j,r] of set.entries()){
   const line=node('div','sampleTrack');line.append(node('b','',i===2?'0'+(j+1):'＋'),cover(r),node('strong','',byAlbum.get(r)[0].title));row.append(line);
  }
  else if(i===0)for(const r of set)row.append(cover(r));
  else row.append(cover(chosen));
  feature.append(row);return feature;
 }
 const title=node('h2');title.innerHTML='Inside<span> FM.</span>';
 left.append(title,node('p','',published.inside));
 const topics=[
 ['Dig through releases','Swipe through sleeves in Albums or switch to the moving grid. The Timeline puts every release in date order. Tap a cover to explore its tracklist and artist credits.','Browse timeline',()=>changeView('timeline')],
 ['Follow the credits','A feature can lead you to your next favourite artist. Artist Impact adds up songs, guest appearances and projects across the months you choose. Compare two artists side by side.','Compare artists',()=>compare(true,chosen.artists[0])],
 ['See what’s hot','Hot Songs gives each play, like and comment equal weight. Explore six Top 10 charts over 24 hours, 7 days or 30 days. Signed-in listeners shape the charts.','Explore charts',()=>changeView('charts')],
 ['Make a listening list','Tap in and swipe right on projects you know. Your profile tracks the songs you’ve started, what’s left to hear and artists to discover. Play Liked Songs in order or on shuffle.','Open profile',account],
 ['Put someone on','Play a song before commenting. Follow listeners, reply on the Feed or turn a favourite project into a trading card to post or download.','Make a card',()=>cardDialog(chosen)],
 ['Keep listening','Start a track and browse with the player pinned above. Open full screen for the queue and controls. Spotify may play previews depending on your account and browser.','Play first track',()=>play(chosen)],
 ['Most Tapped In','Who’s listening the most? Every track you start counts. When plays are tied, the listener with more unique songs ranks higher. Your red rank tracks the last 30 days. Share your listener card on the Feed to show the songs, artists and projects you keep coming back to.','Explore listener charts',()=>directory(null,30)],
 ['Grow the catalogue','Know an album or EP we missed? Fans and artists can help tell the story of South African music, one project at a time.','How submissions work',()=>$('submissions').scrollIntoView({block:'start'})]
 ];
 topics.forEach(([name,copy,label,action],i)=>{
  const row=node('article','fmChapter'),copyBox=node('div','chapterText');
  copyBox.append(node('small','fmKicker','0'+(i+1)),node('h3','',name),node('p','',copy),button(label,action,'fmLink'));
  row.append(copyBox,illustrate(i));right.append(row);
 });
 guide.append(left,right);
 const end=node('section','fmEnd fmCause');end.id='submissions';
 const story=node('div','fmStory'),visual=node('div','fmStoryArt');
 const portraits=node('div','fmPortraits'),sleeves=node('div','fmArchive');
 const roster=Object.keys(ARTIST_INFO).filter(n=>ARTIST_INFO[n].portrait&&releases.some(r=>r.artists.includes(n)));
 let frame=0,paused=reduce.matches;
 function rotate(step){
  frame+=step;
  const fresh=[];
  for(let i=0;i<2;i++){
   const name=roster[mod(frame*2+i,roster.length)];
   const open=button('',()=>profile(name));open.setAttribute('aria-label','Explore '+name);
   open.append(artistArtwork(name,releases.filter(r=>r.artists.includes(name))),node('small','',name));fresh.push(open);
  }
  for(let i=0;i<3;i++){
   const r=releases[mod(frame*3+i,releases.length)],open=button('',()=>goTo(r));
   open.setAttribute('aria-label','Explore '+r.title);open.append(cover(r),node('small','',r.title));addCredit(open.lastChild,r);fresh.push(open);
  }
  portraits.replaceChildren(...fresh.slice(0,2));sleeves.replaceChildren(...fresh.slice(2));
  if(step&&!reduce.matches)fresh.forEach((el,i)=>el.animate([{opacity:.1,transform:'translateY(12px)'},{opacity:1,transform:'none'}],{duration:420,delay:i*45,fill:'backwards'}));
 }
 const control=node('div','fmArtControl');
 const motionButton=button(paused?'Play':'Pause',()=>{paused=!paused;motionButton.textContent=paused?'Play':'Pause'});
 control.append(node('small','','IN ROTATION'),button('Previous',()=>rotate(-1)),motionButton,button('Next',()=>rotate(1)));
 control.children[1].setAttribute('aria-label','Previous featured artists and albums');control.lastChild.setAttribute('aria-label','Next featured artists and albums');
 visual.append(portraits,sleeves,control);rotate(0);
 setInterval(()=>{
  if(page.hidden||paused||document.hidden||page.classList.contains('paused')||visual.matches(':focus-within')||panel.open)return;
  const r=visual.getBoundingClientRect();if(r.top<innerHeight&&r.bottom>0)rotate(1);
 },4200);
 const heading=node('h2');heading.innerHTML='Put SA music<br>on the map<span>.</span>';
 story.append(node('small','fmKicker','BUILD THE CATALOGUE WITH US'),heading,
 node('p','','From Pitori to the world. Help us build the biggest catalogue of South African music, from the EP your friends still talk about to the album that changed your sound.'),
 node('h3','','Artists, bring your catalogue.'),
 node('p','','Send us your latest album or the EP that started it all. We check the release date, tracklist and credits so listeners can follow your work from one project to the next.'),
 node('h3','','Fans, put someone on.'),
 node('p','','Anyone can submit a missing project. Once it’s published, play it, share a card or tell the Feed which song to start with. Your recommendations help others find the music. Signed-in plays, likes and comments shape the charts.'));
 const details=node('div','fmTerms');
 details.append(node('small','fmKicker','PROJECT SUBMISSIONS  /  ALL GENRES'),node('h3','','What the fee supports'),
 node('p','','Submission fees help pay for checking credits, filling gaps in the timeline and keeping FM running. Every project goes through review. Paying never buys a chart position or guarantees publication.'),
 node('p','','Paste a Spotify album or EP link. FM finds the artist, title and release year. Add another link for a bundle, then review the total and sign in. Track each project in My submissions.'));
 const rates=node('div','fmRates');
 function showRates(){
  const sale=fmGuide.promo();
  rates.replaceChildren(node('small','fmOffer',sale?'LAUNCH SPECIAL  /  ENDS 31 DEC 2026':'SUBMISSION FEES'));
  const list=[['2026 releases','FREE','Albums and EPs'],['Pre-2026 releases',sale?'R120':'R300','Once-off per project']];
  if(sale)list.push(['3+ earlier projects','R300','Once-off per bundle']);
  const grid=node('section','rateGrid');
  for(const [name,price,sub] of list){
   const tile=node('article');tile.append(node('span','',name));
   const amount=node('div','offerPrice');
   if(sale&&price==='R120')amount.append(node('del','','R300'));
   amount.append(node('strong','',price));tile.append(amount,node('small','',sub));grid.append(tile);
  }
  rates.append(grid);
  if(sale)rates.append(node('small','rateFine','Save 60% on individual submissions through 31 December. Only pre-2026 releases count towards a bundle.'));
 }
 showRates();
 if(fmGuide.promo()){const timer=setInterval(()=>{if(!fmGuide.promo()){showRates();clearInterval(timer)}},15000)}
 const actions=node('div','fmActions'),support=node('a','fmLink','Support FM');
 support.href='https://pay.yoco.com/thebiggest';support.target='_blank';support.rel='noopener';
 actions.append(button('Submit music',()=>fmGuide.submit(),'fmCTA'),button('My submissions',fmGuide.historyList,'fmLink'),support);
 end.append(story,visual,rates,actions,details);
 page.append(hero,numbers,strip,pause,guide,end);
 if(!reduce.matches&&'IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
   if(isIntersecting&&!page.classList.contains('paused'))target.animate([{transform:'translateY(28px)',clipPath:'inset(0 0 100%)'},{transform:'none',clipPath:'inset(0)'}],{duration:650,easing:'cubic-bezier(.2,.8,.2,1)'});
  }));
  [headline,numbers,title,...right.children,end].forEach(el=>observer.observe(el));
 }
}
'use strict';
const fmGuide=(()=>{
 const read=k=>{try{return localStorage.getItem('fm.guide.'+k)}catch{}};
 const save=(k,v)=>{try{localStorage.setItem('fm.guide.'+k,v)}catch{}};
 const promo=()=>Date.now()<Date.parse('2026-12-31T22:00:00Z');
 const fee=n=>promo()?(n>=3?300:n*120):n*300;
 const prices=()=>promo()?'2026 releases are free. Pre-2026 projects are R120 once-off or R300 total for 3+ through 31 December.':'2026 releases are free. Pre-2026 releases cost R300 once-off per project.';
 function priceCopy(terms){
  terms.replaceChildren();
  if(promo())terms.append('2026 releases are free. Pre-2026 projects · ',node('del','','R300'),' ',node('b','','R120 once-off'),' or R300 total for 3+ through 31 December.');
  else terms.append(prices());
 }
 const errors={'invalid code':'This code is invalid, expired, paused or fully used.','eft unavailable':'EFT is unavailable. Refresh and choose another method.',gateway_auth:'Card checkout is temporarily unavailable. Your submission is saved in My submissions.',gateway_request:'Yoco couldn’t open checkout. Your submission is saved in My submissions.',metadata:'Spotify couldn’t confirm the details. Retry the link.',single:'Use an album or EP, not a single.',future:'Only projects released through 2026 are eligible.',input:'Paste a Spotify album or EP link.',duplicate:'Already listed or submitted. Check My submissions.',price:'Your price changed. Review the total again.',login:'Please sign in again.','already paid':'Payment already received for this project. See My submissions for the receipt.',processing:'We’re confirming an earlier payment for this project. You can keep listening or submit a different project.',locked:'This project is already under editorial review.',stale:'This submission changed. Reopen My submissions.', 'price locked':'Keep the original total while checkout is linked. To change the amount, resolve any pending payment first.'};
 async function order(action,payload={}){
  const token=(await fm.auth.getSession()).data.session?.access_token;
  if(!token)throw Error(errors.login);
  const response=await fetch('/api/submissions',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...payload,action}),signal:AbortSignal.timeout(25000)});
  const data=await response.json();
  if(!response.ok)throw Object.assign(Error(errors[data.error]||'We couldn’t verify this submission. Your details are still here.'),{code:data.error});
  return data;
 }
 function albumLine(t){
  const line=node('div','fmAlbumRow'),copy=node('div'),name=node('b'),by=node('small');
  copy.append(name,by);line.append(copy);
  function fill(x){
   name.textContent=x.title;by.textContent=[x.artist,x.year||x.release_year].filter(Boolean).join(' · ');
   if(x.art&&!line.querySelector('img')){const img=node('img');img.alt='';img.src=x.art;line.prepend(img)}
  }
  fill(t);addCredit(copy,releases.find(r=>r.spotify===t.spotify_id));
  if(!t.artist&&t.spotify_id)metadata(t.spotify_id).then(fill).catch(()=>{});
  if(t.status&&!['Payment pending','Received','Cancelled'].includes(t.status))copy.append(node('small','',t.status));
  return line;
 }
 async function historyList(focus){
  stop();
  if(typeof focus!=='string')focus=null;
  if(!user()){
   try{sessionStorage.setItem('fmHistoryReturn',JSON.stringify({focus,until:Date.now()+600000}))}catch{}
   return signIn(()=>{try{sessionStorage.removeItem('fmHistoryReturn')}catch{}historyList(focus)});
  }
  const box=node('section','fmQueue','Loading submissions…'),next=button('Submit music',()=>submit(),'button primary');
  modal(focus?'Submission':'My submissions',box,next);
  const visible=()=>box.isConnected&&panel.open;
  let eft=false;
  order('cleanup').catch(()=>{});
  order('options').then(opts=>{eft=opts.eft;if(visible())box.querySelectorAll('.fmEftOption').forEach(b=>b.hidden=!eft)}).catch(()=>{});
  try{
   let rows=(await order('history')).filter(x=>!x.withdrawn||x.settled_after_cancel);
   if(!visible())return;
   const selected=rows.find(x=>x.id===focus);
   if(selected){
    rows=[selected];next.textContent='Done';next.className='button';next.onclick=()=>panel.close();
    next.after(button('All submissions',()=>historyList()));
   }else $('panelTitle').textContent='My submissions';
   box.textContent=rows.length?'':'No active submissions.';
   if(rows.length&&!selected)next.className='button';
   for(const row of rows){
    const card=node('article','fmOrder'),state=node('strong'),tools=node('div','fmOrderTools'),note=node('small'),manage=node('details','fmManage');
    const args={id:row.id,revision:row.revision};
    const live=()=>visible()&&card.isConnected;
    let busy=false,checking=false,checked=false;
    state.role=note.role='status';
    box.append(card);card.append(...row.projects.map(albumLine),state,note,tools);
    if(row.discount)card.append(node('small','',row.promo_code+' · Saved R'+row.discount));
    if(!row.withdrawn&&row.projects.length&&row.projects.every(p=>['Payment pending','Received','Declined'].includes(p.status))){
     manage.append(node('summary','','Manage submission'));
     const actions=node('div','fmOrderTools');
     if(!row.eft_ref&&row.projects.every(p=>p.status!=='Declined'))actions.append(button('Edit projects',()=>submit({items:row.projects,code:row.promo_code,discount:row.discount,...args}),'button'));
     actions.append(button('Withdraw',()=>confirmAction('cancel'),'button'),button('Delete',()=>confirmAction('delete'),'button'));
     manage.append(actions);card.append(manage);
     function confirmAction(action){
      const warning=node('div','fmConfirm');
      warning.append(node('small','',row.amount?'Withdraw this submission? A transfer or card payment may still complete. No refund is issued here.':'Withdraw this submission from review?'),
       button('Keep',()=>warning.replaceWith(actions),'button'),button(action==='delete'?'Delete submission':'Confirm withdrawal',()=>run(action),'button primary'));
      actions.replaceWith(warning);
     }
    }
    function render(){
     tools.replaceChildren();note.textContent='';
     if(row.phase==='paid'){
      state.textContent='Payment confirmed · R'+row.amount;
      if(row.settled_after_cancel)note.textContent='Payment arrived after withdrawal. Keep this reference and do not pay again. '+row.id;
     }else if(row.phase==='free')state.textContent='Submission received · Free';
     else if(row.eft_ref){
      state.textContent='Transfer R'+row.amount+' · Reference '+row.eft_ref;
      const b=row.eft_bank;
      if(b)tools.append(node('div','bankInstructions',[b.bank+' · '+b.type,b.holder,'Account '+b.account,'Branch '+b.branch].join('\n')));
      note.textContent='Use this reference once. We’ll update your submission when the transfer is confirmed.';
     }else if(row.linked&&(!checked||!['created','started'].includes(row.gateway_state))){
      state.textContent='Awaiting Yoco · R'+row.amount;
      const ref=row.reference||row.id;
      note.textContent=(params.get('submission')===row.id&&params.get('result')==='failed'?'Checkout returned without confirmation. ':'')+'Don’t pay again while Yoco is processing. You can keep listening.';
      const refLine=node('small','paymentRef','Reference · '+ref);
      const support=node('a','button','Yoco support');support.href='https://support.yoco.help/en/articles/110753-how-to-contact-yoco-support';support.target='_blank';support.rel='noopener';
      tools.append(refLine,button('Check status',()=>historyList(row.id),'button'),support,button('Keep listening',()=>panel.close(),'button'));
     }else{
      state.textContent='Total · R'+row.amount;
      tools.append(button(row.linked?'Continue payment':'Pay with Yoco',()=>run('resume'),'button primary'));
      if(!row.linked){
       const alt=button('Pay by EFT',()=>run('eft'),'button fmEftOption');alt.hidden=!eft;tools.append(alt);
      }
     }
    }
    async function run(action){
     if(busy||!live())return;
     busy=true;
     for(const b of card.querySelectorAll('button'))b.disabled=true;
     note.textContent=action==='resume'?'Opening Yoco…':action==='eft'?'Getting bank details…':'Withdrawing…';
     try{
      const result=await order(action,args);
      if(!live())return;
      if(result.redirect)return location.assign(result.redirect);
      return historyList(result.withdrawn?null:row.id);
     }catch(e){if(live())note.textContent=e.message}
     finally{busy=false;for(const b of card.querySelectorAll('button'))b.disabled=false}
    }
    async function poll(){
     if(!live()||row.phase!=='pending'||!(row.linked||row.eft_ref))return;
     const grace=Date.parse(row.expired_seen)+31*60000;
     if(!document.hidden&&!busy&&!checking&&!(row.gateway_state==='expired'&&grace>Date.now())){
      checking=true;
      try{
       const result=await order('status',args);
       if(!live())return;
       if(!busy){
        if(result.withdrawn||result.phase!==row.phase||row.linked&&!result.linked)return historyList(row.id);
        if(!checked||row.reference!==result.reference||result.gateway!==row.gateway_state||result.expired_seen!==row.expired_seen){
         row.reference=result.reference;row.gateway_state=result.gateway;row.expired_seen=result.expired_seen;checked=true;render();
        }
       }
      }catch{if(!checked&&live()&&!busy)note.textContent='Still waiting for confirmation. You can close this window while we check.'}
      finally{checking=false}
     }
     if(live())setTimeout(poll,row.eft_ref||['started','created'].includes(row.gateway_state)?30000:12000);
    }
    render();if(row.eft_ref)setTimeout(poll,30000);else poll();
   }
  }catch(e){if(visible())box.replaceChildren(node('p','',e.message),button('Reload submissions',()=>historyList(focus),'button'))}
 }
 async function metadata(id){
  const response=await fetch('/api/album?v=2&id='+encodeURIComponent(id),{signal:AbortSignal.timeout(12000)});
  const data=await response.json();
  if(!response.ok)throw Error(errors[data.error]||errors.metadata);
  return data;
 }
 function submit(d={},demo=false){
  if(!demo)stop();
  closeSearch();
  const form=node('form','fmEntry'),entries=node('div','fmEntries'),quote=node('strong'),message=node('small'),review=node('button','button primary','Review submission'),terms=node('small','',prices());
  const rows=[];let checked='',busy=false,requestId;
  const addButton=button('+ Add another project',()=>add({}),'button');
  const promoLabel=node('label','','Promo code (optional)'),code=node('input'),methodLabel=node('label','','Payment method'),method=node('select');
  code.placeholder='Enter code';code.maxLength=32;code.autocomplete='off';code.value=d.code||'';code.readOnly=!!(d.id&&d.code);promoLabel.append(code);
  method.add(new Option('Yoco checkout','card'));methodLabel.append(method);methodLabel.hidden=true;
  let available=false,amountDue=null;
  if(!demo&&!d.id&&user())order('options').then(opts=>{
   if(opts.eft&&form.isConnected){available=true;method.add(new Option('Manual EFT · Bank transfer','eft'));methodLabel.hidden=!rows.some(r=>r.data?.release_year<2026)||amountDue===0}
  }).catch(()=>{});
  const fields=node('div','fmFields'),overview=node('div','fmReview'),edit=button('Edit details',()=>{update();panel.scrollTop=0});
  fields.append(node('b','','Paste a Spotify album or EP link.'),terms,entries,addButton,promoLabel,methodLabel);
  form.append(fields,overview,quote,message,review,edit);
  code.oninput=method.onchange=()=>update();
  function key(url){return url.trim().match(/^https:\/\/open\.spotify\.com\/(?:intl-[\w-]+\/)?(?:embed\/)?album\/([\da-zA-Z]{22})\/?(?:[?#].*)?$/)?.[1]}
  function update(){
   overview.hidden=edit.hidden=true;fields.hidden=review.hidden=false;quote.className='';
   checked='';requestId=null;message.textContent='';review.textContent=d.id?'Review changes':'Review submission';priceCopy(terms);
   rows.forEach((r,i)=>{r.label.textContent='Project '+(i+1);r.remove.hidden=rows.length===1});
   const items=rows.map(r=>r.data).filter(Boolean),n=items.filter(t=>t.release_year<2026).length;
   amountDue=null;promoLabel.hidden=!n||demo;methodLabel.hidden=!n||!available;
   const duplicate=new Set(items.map(t=>t.spotify_id)).size!==items.length;
   review.disabled=busy||duplicate||items.length!==rows.length;
   quote.textContent=duplicate?'Remove the repeated link.':items.length!==rows.length?'Waiting for project details…':'Total · R'+fee(n)+' / '+n+' paid · '+(items.length-n)+' free';
  }
  function add(item){
   const block=node('section','fmProject'),label=node('b'),url=node('input'),info=node('div','fmAlbumRow'),field=node('label','','Spotify project link');
   const r={url,label},remove=button('Remove',()=>{if(rows.length>1){rows.splice(rows.indexOf(r),1);block.remove();update()}});
   r.remove=remove;rows.push(r);field.append(url);block.append(label,remove,field,info);entries.append(block);
   url.type='url';url.required=true;url.placeholder='https://open.spotify.com/album/…';url.value=item.url||(item.spotify_id?'https://open.spotify.com/album/'+item.spotify_id:'');info.role='status';
   async function resolve(){
    const id=key(url.value);r.data=null;update();
    info.textContent=id?'Finding your project…':url.value?errors.input:'';
    if(!id)return;
    try{
     const t=await metadata(id);if(key(url.value)!==id||!rows.includes(r))return;
     const copy=node('div');copy.append(node('b','',t.title),node('small','',t.artist+' · '+t.release_year));info.replaceChildren(copy);
     if(t.art){const img=node('img');img.alt='';img.src=t.art;info.prepend(img)}
     if(releases.some(x=>x.spotify===id))copy.append(node('small','','Already in the catalogue.'));
     else r.data=t;update();
    }catch(e){if(id===key(url.value))info.replaceChildren(node('span','',e.message),button('Retry',resolve,'button'))}
   }
   url.oninput=resolve;resolve();if(form.isConnected)url.focus();
  }
  (d.items||[d]).forEach(add);message.role='status';
  if(!demo)form.append(button('My submissions',()=>historyList()));
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||review.disabled||review.hidden)return;
   const items=rows.map(r=>({spotify_id:r.data.spotify_id})),full=fee(rows.filter(r=>r.data.release_year<2026).length);
   const promoCode=full&&!demo?code.value.trim().toUpperCase():'';
   const draft={items,total:amountDue??full,id:d.id,revision:d.revision,code:promoCode,method:method.value};
   if(!checked){
    requestId=d.id||crypto.randomUUID();
    if(promoCode&&user()){
     const token=requestId;
     try{
      busy=true;review.disabled=true;message.textContent='Checking discount…';
      const result=d.id&&d.code?{total:full-d.discount,discount:d.discount}:await order('quote',{...draft,id:token});
      if(token!==requestId)return;
      amountDue=result.total;methodLabel.hidden=!available||!amountDue;
      quote.textContent='R'+full+' less R'+result.discount+' · Total R'+amountDue;
     }catch(err){if(token===requestId)message.textContent=err.message;return}
     finally{busy=false;if(token!==requestId)update();else review.disabled=rows.some(r=>!r.data)}
    }
    if(!form.isConnected||!panel.open)return;
    const total=amountDue??full;checked='reviewed';
    fields.hidden=true;overview.hidden=edit.hidden=false;
    overview.replaceChildren(...rows.map(r=>albumLine(r.data)));quote.className='fmTotal';
    if(!promoCode||!user())quote.textContent='Total · R'+total;
    message.textContent=demo?'Practice only.':d.id?'Saving changes won’t start a new payment.':!user()?'Sign in to confirm the final total.':total?(method.value==='eft'?'Use the unique reference we provide for your transfer.':'Yoco will bring you back here after checkout.'):'We’ll send your submission for editorial review.';
    if(!demo)overview.append(node('small','','Published projects credit your username. Manage this in Profile settings.'));
    review.textContent=demo?'Finish tour':!user()?'Sign in to submit':d.id?'Save changes':total?(method.value==='eft'?'Get EFT details · R':'Pay R')+total+(method.value==='eft'?'':' with Yoco'):'Submit for free';
    if(form.isConnected&&panel.open)panel.scrollTop=0;return;
   }
   if(demo)return finish();
   if(!user()){
    try{sessionStorage.setItem('fmDraft',JSON.stringify(draft))}catch{}
    return signIn(()=>{sessionStorage.removeItem('fmDraft');submit(draft)},true);
   }
   busy=true;const id=requestId;
   message.textContent=d.id?'Saving changes…':draft.total&&draft.method==='card'?'Opening Yoco…':'Submitting…';
   for(const el of form.elements)el.disabled=true;
   try{
    const result=await order(d.id?'edit':'create',{...draft,id});
    if(!form.isConnected||!panel.open)return;
    if(result.redirect)return location.assign(result.redirect);
    historyList(id);
   }catch(err){
    if(!form.isConnected||!panel.open)return;
    if(err.code==='duplicate'||err.code==='already paid'){
     // Reopen the existing project without creating a second checkout.
     try{
      const existing=(await order('history')).find(x=>x.projects.some(t=>items.some(i=>i.spotify_id===t.spotify_id)));
      if(existing&&items.length===1&&form.isConnected&&panel.open)return historyList(existing.id);
     }catch{}
    }
    message.textContent=err.code?err.message:'Connection interrupted. Your details are still here. Try again to continue.';
    if(['already paid','duplicate','processing','stale','price','invalid code','price locked','locked'].includes(err.code))review.hidden=true;
    if(err.code==='processing'){
     const active=()=>form.isConnected&&panel.open&&id===requestId;
     async function check(){
      if(!active())return;
      if(!document.hidden)try{
       const result=await order('availability',{items});
       if(!active())return;
       if(result.paid){message.textContent=errors['already paid'];return}
       if(!result.pending){message.textContent='Ready to continue. Check your total before paying.';review.hidden=false;return}
      }catch{}
      if(active())setTimeout(check,30000);
     }
     setTimeout(check,30000);
    }
   }
   finally{busy=false;for(const el of form.elements)el.disabled=false}
  };
  modal(demo?'Submit music · Practice':d.id?'Edit submission':'Submit music',form);
 }
 const album=()=>releases[active]||current;
 const shelfPage=()=>{views.shelf='flow';changeView('shelf')};
 const steps=[
 ['Feed','See what people play.','.feedHead',()=>changeView('feed')],
 ['Search','Find music or listeners.','#search',()=>changeView('feed')],
 ['Charts','Choose a time range.','.ranges',()=>changeView('charts')],
 ['Albums','Swipe through albums.','#shelf',shelfPage],
 ['Tracklist','Tap a track to play it.','#tracklist .track-row',shelfPage],
 ['Player','Open the full player.','#cinema',()=>{}],
 ['Artists','Browse artist profiles.','#artistView',()=>changeView('artists')],
 ['Credits','Explore artist credits.','#releaseBios button',shelfPage],
 ['Timeline','Pick a release date.','#results .entry',()=>changeView('timeline')],
 ['Compare','Choose two artists.','.match',()=>compare(true)],
 ['Cards','Share a project card.','#panelBody .links',()=>cardDialog(album())],
 ['Listeners','Open a public profile.','.personOpen, .discovery input',directory],
 ['Following','Follow after sign-up.','.followAction, .discovery input',directory],
 ['Comments','Open the discussion.','#albumSocial [aria-label^="Comments"]',shelfPage],
 ['Insights','Track what you hear.','.journeyStats',()=>{const p=progressPanel(user()||{name:'',known:[]});p.replaceChildren(...Array.from(p.children).slice(0,2));modal(user()?'Listening stats':'New listener preview',p)}],
 ['Submit music','Fans can submit too.','.fmEntry input[type=url]',()=>submit({},true)],
 ['Spotify','Paste an album link.','.fmEntry input[type=url]',practice],
 ['Fee','Check your total.','.fmEntry strong',practice],
 ['Review','Practise without paying.','.fmEntry button.primary',practice]
 ];
 function practice(){if(!panel.open||!panel.querySelector('.fmEntry'))submit({},true)}
 const box=node('aside','fmCoach'),ring=node('div','fmRing');
 box.setAttribute('aria-live','polite');
 let ix=-1,target,mode='',serial=0;
 function hide(){
  serial++;box.remove();ring.remove();target=null;mode='';
 }
 function stop(){
  if(ix>=0||mode==='welcome')save('step','done');
  ix=-1;hide();
 }
 function skip(){
  if(ix>=0&&panel.open)panel.close();
  stop();if(view==='about'&&!panel.open)changeView('feed');
 }
 function place(){
  if(!box.isConnected)return;
  const w=innerWidth,h=innerHeight,r=target?.getBoundingClientRect();
  const left=r?Math.max(12,Math.min(w-box.offsetWidth-12,(r.left+r.right-box.offsetWidth)/2)):(w-box.offsetWidth)/2;
  box.style.left=left+'px';
  const bh=box.offsetHeight;
  const y=r?(r.bottom+bh+22<h?r.bottom+12:r.top-bh-12):h-bh-96;
  if(mode==='tip'&&box.parentNode===document.body&&(y<$('fixed').getBoundingClientRect().bottom||y+bh>h-8)){hide();return}
  box.style.top=Math.max(10,Math.min(h-bh-8,y))+'px';
  ring.hidden=!r||!r.width||!r.height||r.bottom<0||r.top>h;
  if(!ring.hidden)Object.assign(ring.style,{left:r.left-3+'px',top:r.top-3+'px',width:r.width+6+'px',height:r.height+6+'px'});
 }
 function paint(kind,title,line,controls,selector){
  hide();mode=kind;
  const host=panel.open?panel:theatre.open?theatre:document.body;
  const top=node('div','coachTop'),actions=node('div','coachActions');
  top.append(node('small','',kind==='tour'?(ix+1)+' / '+steps.length:'＋ TAPPED IN FM'),button(kind==='tip'?'Got it':'Skip',kind==='tip'?hide:skip));
  for(const [label,fn] of controls)actions.append(button(label,fn));
  box.replaceChildren(top,node('strong','',title),node('p','',line),actions);
  host.append(ring,box);
  target=selector&&document.querySelector(selector.startsWith('[data-view=')?'#dock '+selector:selector);
  if(target&&kind==='tour'&&target.getBoundingClientRect().height<innerHeight*.75)target.scrollIntoView({block:'center',behavior:'instant'});
  place();
 }
 function finish(){
  stop();panel.close();theatre.close();changeView('feed');
  if(!user()){signIn(undefined,true);bodyPanel.append(button('Continue as guest',()=>panel.close(),'button'))}
 }
 function step(i){
  if(i>=steps.length)return finish();
  if(i<0)return welcome();
  hide();ix=i;save('step',String(i));
  const [title,line,selector,run]=steps[i];
  if(i<=15)panel.close();
  theatre.close();closeSearch();run();
  save('seen'+i,'1');
  paint('tour',title,line,[['Previous',()=>step(i-1)],[i===steps.length-1?(user()?'Finish':'Sign up'):'Next',()=>step(i+1)]],selector);
 }
 function welcome(){
  panel.close();ix=-1;save('step','welcome');
  paint('welcome','Welcome to FM','Explore music together.',[['Sign in',()=>{stop();signIn()}],['Show me around',()=>step(0)]]);
 }
 function settings(){
  stop();
  modal('How it works',button('Replay tour',()=>step(0),'button primary'),button(read('mute')==='1'?'Enable tips':'Disable tips',()=>{save('mute',read('mute')==='1'?'0':'1');settings()},'button'),button('Submit music',()=>submit(),'button'));
 }
 const triggers=['[data-view=feed]','#search','[data-view=charts]','[data-view=shelf]','.track-row','#cinema','[data-view=artists]','#releaseBios button','[data-view=timeline]','.compareLink','[aria-label^="Share "]','.miniListener','.personOpen','[aria-label^="Comments"]','.profileTitle .icon'];
 document.addEventListener('click',e=>{
  if(box.contains(e.target))return;
  if(mode==='tour'){
   const old=ix;
   if(e.target.closest('#closePanel')&&old>=15){stop();return}
   if(target?.contains(e.target)&&[2,4,7,8,11].includes(ix))setTimeout(()=>{if(ix===old)step(old+1)},650);
   else if(target?.contains(e.target)&&[1,5,13].includes(ix)){
    setTimeout(()=>{if(ix===old)paint('tour',steps[old][0],['', 'Type a name to search.','','','','Browse your queue.'][old]||'Read the replies.',[['Previous',()=>step(old-1)],['Next',()=>step(old+1)]])},50)
   }
   return;
  }
  if(mode==='welcome')stop();else hide();
  if(read('mute')==='1'||$('studioView'))return;
  const i=triggers.findIndex(s=>e.target.closest(s));if(i<0||read('seen'+i))return;
  const token=serial;
  setTimeout(()=>{
   if(token!==serial||ix>=0||document.querySelector('.fmForm'))return;
   const [title,line,sel]=steps[i];save('seen'+i,'1');
   paint('tip','Did you know?',({1:'Search also finds fans.',4:'You can like tracks.',5:'Your queue is here.',12:'Follow after sign-up.',13:'Play before commenting.'})[i]||line,[['Show me',()=>step(i)]],({1:'.query',5:'#albumTitle',12:'.profileActions'})[i]||sel);
  },220);
 },true);
 for(const ev of ['resize','scroll'])addEventListener(ev,place,true);
 for(const d of [panel,theatre])d.addEventListener('close',()=>{
  if(!d.open&&d.contains(box)){
   if(ix>=0&&ix<15)paint('tour',steps[ix][0],steps[ix][1],[['Previous',()=>step(ix-1)],['Next',()=>step(ix+1)]]);
   else stop();
  }
 });
 $('submitMusic').onclick=()=>submit();
 $('submitMusic').after(button('Tour & tips',settings));
 function start(){
  if(params.has('admin')){
   history.replaceState(history.state,'',location.pathname);
   adminJump=true;account();if(canEditFM){adminJump=false;openStudio()}return;
  }
  try{const pending=JSON.parse(sessionStorage.getItem('fmHistoryReturn'));if(user()&&pending&&pending.until>Date.now()&&params.has('code')){sessionStorage.removeItem('fmHistoryReturn');return historyList(pending.focus)}}catch{}
  if(['my-submissions','submit-music','submission'].some(k=>params.has(k))){
   const url=new URL(location.href);
   for(const k of ['submission','result','my-submissions','submit-music'])url.searchParams.delete(k);
   history.replaceState(history.state,'',url);
  }
  if(params.has('my-submissions'))return historyList();
  if(params.has('submit-music'))return submit();
  const orderId=params.get('submission');
  if(orderId&&/^[0-9a-f-]{36}$/.test(orderId))return historyList(orderId);
  if(params.has('submissions')||location.hash==='#submissions'){
   changeView('about');requestAnimationFrame(()=>$('submissions').scrollIntoView({block:'start'}));return;
  }
  try{const draft=sessionStorage.getItem('fmDraft');if(user()&&draft&&!panel.open){sessionStorage.removeItem('fmDraft');return submit(JSON.parse(draft))}}catch{}
  if(location.search||location.hash||panel.open||params.has('code'))return;
  const last=read('step');
  if(last!==null&&/^\d+$/.test(last)&&+last<steps.length)step(+last);
  else if(!user()&&(!last||last==='welcome')&&!reloading)welcome();
 }
 return {stop,dismissed:()=>read('deal'),start,submit,settings,historyList,prices,promo,step,fee};
})();

window.addEventListener('popstate',()=>changeView('about'));
sync();
const params=new URLSearchParams(location.search);
const sharedTrack=tracks.find(t=>t.id===params.get('song'));
const sharedAlbum=sharedTrack?.r||releases.find(r=>r.spotify===params.get('album'));
if((reloading&&!params.has('code'))||params.has('feed')){
 if(reloading&&['about','artist','song','album'].some(k=>params.has(k))&&!params.has('code'))history.replaceState({},'',location.pathname);
 changeView('feed');
}else if(params.has('about'))changeView('about');else if(artists.includes(params.get('artist')))profile(params.get('artist'));else if(sharedAlbum){
 changeView('shelf');goTo(sharedAlbum,sharedTrack);
 if(sharedTrack){const b=$('tracklist').children[sharedTrack.i].querySelector('button');b.classList.add('shared');b.focus({preventScroll:true})}
}else changeView('about');



addEventListener('online',()=>{if(!fm||failed)fmWarn('Back online. Refresh to reconnect music and your Feed.')});
fmStart().catch(()=>fmWarn("Could not load listeners. Reload to retry.")).finally(fmGuide.start);
