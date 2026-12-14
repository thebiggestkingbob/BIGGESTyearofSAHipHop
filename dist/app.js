'use strict';
const $=id=>document.getElementById(id);
const mod=(x,n)=>((x%n)+n)%n, clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const compactRelease = matchMedia('(max-width: 650px), (pointer: coarse)');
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
let view='shelf',s=initial,T=initial,active=-1,frameId=0,last=0,drag=null,suppress=0,wheel,lastFocus=null,closing=false,opening,letter='';
const shelf=$('shelf'), stage=$('stage'), dialog=$('releaseDialog'), scrubber=$('scrubber');
const colours=['#23453e','#894a32','#31466b','#6b3c3a','#4f5532','#544268','#375564'];
function node(tag,cls,value){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e}
function cover(r){
 const e=node('div','cover');e.style.setProperty('--colour',colours[r.colour%colours.length]);e.append(node('span','',r.title));
 if(r.art){const img=node('img');img.alt='';img.draggable=false;img.decoding='async';img.onerror=()=>img.remove();img.src=r.art;e.append(img)}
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
  if (Math.abs(relative(index)) < .5 && Math.abs(T - s) < .2) openRelease(release, front);
  else select(index);
 };
 wrapper.append(front);
 stage.append(wrapper);
 return {wrapper, front};
});
function relative(i){const half=releases.length/2;return mod(i-s+half,releases.length)-half}
function requestRender(){if(!frameId&&view==='shelf')frameId=requestAnimationFrame(render)}
function select(i){clearTimeout(wheel);const n=Math.round(T),half=releases.length/2;T=n+mod(i-n+half,releases.length)-half;requestRender()}
function step(offset){clearTimeout(wheel);T=Math.round(T)+offset;requestRender()}
let size = 0;
let spacing = 0;
let depth = 0;
let curve = [];
function measure() {
 if (view !== 'shelf') return;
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
 const animate=direction&&!reduce.matches;
 for(const old of [...mask.children]){
  if(!animate){old.remove();continue}
  const from=getComputedStyle(old).transform;old.getAnimations().forEach(a=>a.cancel());
  old.animate([{transform:from},{transform:'translateY('+(-direction*108)+'%)'}],{duration:400,easing:'cubic-bezier(.2,.8,.2,1)',fill:'forwards'}).onfinish=()=>old.remove();
 }
 mask.append(group);
 if(animate)group.animate([{transform:'translateY('+direction*108+'%)'},{transform:'none'}],{duration:400,easing:'cubic-bezier(.2,.8,.2,1)'});
 const dateOffset = (time(r) - rangeStart) / day;
 $('dateMarker').hidden = !Number.isFinite(dateOffset);
 if (Number.isFinite(dateOffset)) {
  $('dateMarker').style.left = (100 * dateOffset / rangeDays) + '%';
  if (document.activeElement !== scrubber) scrubber.value = dateOffset;
  scrubber.setAttribute('aria-valuetext', dateLabel.format(time(r)));
 }
}
function render(now){
 frameId=0;if(view!=='shelf'||!size)return;
 const dt=last?Math.min(.05,(now-last)/1000):1/60;last=now;
 const distance=T-s, direction=Math.sign(distance);
 s+=distance*(reduce.matches||Math.abs(distance)<.001?1:1-Math.exp(-(drag?.moved?18:7)*dt));
 if(Math.abs(s)>200){const offset=Math.trunc(s/releases.length)*releases.length;s-=offset;T-=offset;if(drag)drag.base-=offset}
 const i=mod(Math.round(s),releases.length);
 if(i!==active){setCaption(i,active<0?0:direction);active=i}
 jackets.forEach(({wrapper, front}, index) => {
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
 if(s!==T)requestRender();else last=0;
}
function fillSelect(id,options){for(const option of options){const e=node('option','',option);e.value=option;$(id).append(e)}}
fillSelect('artistFilter',artists);fillSelect('yearFilter',[...new Set(dated.map(r=>r.date.slice(0,4)))]);
function changeView(next) {
 view = next;
 document.querySelectorAll('[data-view]').forEach(button => {
  button.setAttribute('aria-current', String(button.dataset.view === (view === 'profile' ? 'artists' : view)));
 });
 $('shelfView').hidden = view !== 'shelf';
 $('listView').hidden = view === 'shelf' || view === 'profile';
 $('artistView').hidden = view !== 'profile';
 if (view === 'shelf') {
  measure();
  return;
 }
 if (view === 'profile') return;
 $('listTitle').textContent = view === 'artists' ? 'Browse by artist' : 'Release timeline';
 $('yearControl').hidden = view === 'artists';
 $('alphabet').hidden = view !== 'artists';
 renderList();
}
function externalLink(label, url, classes = '') {
 const link = node('a', classes, label);
 link.href = url;
 link.target = '_blank';
 link.rel = 'noopener';
 return link;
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
function openArtist(name) {
 changeView('profile');
 const root = $('artistView');
 const releasesByArtist = releases.filter(release => release.artists.includes(name));
 const profile = ARTIST_INFO[name];
 const back = node('button', 'button', 'All artists');
 back.onclick = () => {
  letter = '';
  $('alphabet').querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(!item.dataset.letter)));
  $('query').value = '';
  $('artistFilter').value = '';
  changeView('artists');
  $('listTitle').focus();
 };
 const info = node('div');
 const heading = node('h1', '', name);
 heading.tabIndex = -1;
 info.append(heading);
 if (profile?.bio) {
  info.append(node('p', '', profile.bio));
 }
 if (profile?.spotify) {
  const links = node('div', 'links');
  links.append(externalLink('Artist on Spotify', 'https://open.spotify.com/artist/' + profile.spotify, 'button'));
  info.append(links);
 }
 const top = node('div', 'profile-top');
 top.append(info, artistArtwork(name, releasesByArtist));
 const grid = node('div', 'grid');
 releasesByArtist.forEach(release => grid.append(resultButton(release, false)));
 root.classList.add('profile');
 root.replaceChildren(back, top, node('h2', '', 'Catalogue releases'), grid);
 heading.focus();
 window.scrollTo(0, 0);
}
function resultButton(r,asRow){
 const b=node('button',asRow?'entry':'card');b.type='button';
 if (asRow) {
  const date = node('time', '', r.date ? dateLabel.format(time(r)) : 'Date unconfirmed');
  if (r.date) date.dateTime = r.date;
  b.append(date);
 }
 b.append(cover(r));const text=node('span');text.append(node('strong','',r.title),node('small','',r.artists.join(' · ')+(asRow?'':r.date?' · '+dateLabel.format(time(r)):'')));b.append(text);
 b.onclick=()=>openRelease(r,b);return b;
}
const initialFor = name => /^[A-Z]/i.test(name) ? name[0].toUpperCase() : '#';
for (const initial of ['', ...new Set(artists.map(initialFor))]) {
 const button = node('button', 'button', initial || 'All');
 button.dataset.letter = initial;
 button.setAttribute('aria-pressed', String(initial === letter));
 button.onclick = () => {
  letter = initial;
  $('alphabet').querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.letter === letter)));
  renderList();
 };
 $('alphabet').append(button);
}
function renderList() {
 const artist = $('artistFilter').value;
 const query = $('query').value.trim().toLocaleLowerCase();
 const year = $('yearFilter').value;
 const matches = release => [release.title, ...release.artists, ...(release.aliases || [])].join(' ').toLocaleLowerCase().includes(query);
 const rows = releases.filter(release => (!artist || release.artists.includes(artist)) && (!year || view === 'artists' || release.date?.startsWith(year)) && matches(release));
 const target = $('results');
 target.replaceChildren();
 if (view === 'artists') {
  const grid = node('div', 'artist-index');
  for (const name of artists) {
   if ((artist && name !== artist) || (letter && initialFor(name) !== letter)) continue;
   const credits = rows.filter(release => release.artists.includes(name));
   if (!credits.length) continue;
   const card = node('button', 'artist-card');
   card.append(artistArtwork(name, credits), node('strong', '', name), node('small', '', credits.length + (credits.length === 1 ? ' release' : ' releases')));
   card.onclick = () => openArtist(name);
   grid.append(card);
  }
  const count = grid.childElementCount;
  $('resultCount').textContent = count + (count === 1 ? ' artist' : ' artists');
  target.append(count ? grid : node('p', 'empty', 'No artists match these filters.'));
  return;
 }
 $('resultCount').textContent = rows.length + (rows.length === 1 ? ' release' : ' releases');
 if (!rows.length) target.append(node('p', 'empty', 'No releases match these filters.'));
 const groups = new Map();
 for (const release of rows) {
  const month = release.date ? monthLabel.format(time(release)) : 'Date unconfirmed';
  if (!groups.has(month)) groups.set(month, []);
  groups.get(month).push(release);
 }
 for (const [month, items] of groups) {
  const section = node('section', 'month');
  const list = node('div', 'entries');
  items.forEach(release => list.append(resultButton(release, true)));
  section.append(node('h2', '', month), list);
  target.append(section);
 }
}
const clip=r=>'inset('+Math.max(0,r.top)+'px '+Math.max(0,innerWidth-r.right)+'px '+Math.max(0,innerHeight-r.bottom)+'px '+Math.max(0,r.left)+'px round 4px)';
function openRelease(r,origin){
 if(dialog.open)return;
 lastFocus=origin?.tabIndex>=0?origin:$('openRelease');
 const center=jackets[mod(Math.round(s),releases.length)].front;
 const from=(view==='shelf'?center:origin?.querySelector('.cover')||origin)?.getBoundingClientRect();
 dialog.showModal();
 const date = $('releaseDate');
 date.textContent = r.date ? dateLabel.format(time(r)) : 'Release date unconfirmed';
 if (r.date) date.dateTime = r.date;
 else date.removeAttribute('datetime');
 $('releaseTitle').textContent = r.title;
 $('detailCover').replaceChildren(cover(r));
 $('listen').replaceChildren();
 $('credits').textContent = r.artists.join(' · ');
 const tracks = TRACKLISTS[r.key];
 const tracklist = $('tracklist');
 tracklist.replaceChildren();
 $('trackCount').textContent = tracks.length + (tracks.length === 1 ? ' track' : ' tracks');
 for (const [index, [title, duration]] of tracks.entries()) {
  const row = node('li', 'track-row');
  const number = node('span', 'track-number', String(index + 1).padStart(2, '0'));
  number.setAttribute('aria-hidden', 'true');
  row.append(number, node('span', 'track-title', title), node('span', 'track-duration', duration));
  tracklist.append(row);
 }
 const bios = $('releaseBios');
 bios.replaceChildren();
 for (const artist of r.artists) {
  const profile = ARTIST_INFO[artist];
  if (!profile?.bio) continue;
  const bio = node('div', 'release-bio');
  if (r.artists.length > 1) bio.append(node('h4', '', artist));
  bio.append(node('p', '', profile.bio));
  bios.append(bio);
 }
 $('releaseAbout').hidden = !bios.childElementCount;
 $('releaseAboutTitle').textContent = r.artists.length > 1 ? 'About the artists' : 'About the artist';
 $('listen').hidden = !r.spotify;
 if (r.spotify) mountSpotify($('listen'), r, false);
 dialog.scrollTop=0;
 if (reduce.matches) return;
 if (compactRelease.matches || CSS.supports('-webkit-touch-callout', 'none')) {
  opening = dialog.animate([{opacity: 0}, {opacity: 1}], {duration: 180, easing: 'ease-out'});
  return;
 }
 if(from?.width)opening=dialog.animate([{clipPath:clip(from)},{clipPath:'inset(0 round 0px)'}],{duration:720,easing:'cubic-bezier(.76,0,.18,1)',fill:'both'});
 const visual=$('detailCover');visual.animate([{clipPath:'circle(0% at 44% 58%)'},{clipPath:'circle(82% at 44% 58%)'}],{duration:800,delay:260,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'});
}
function finishClose(restore=true){opening?.cancel();opening=null;dialog.close();releaseController?.destroy?.();releaseController=null;playerRequests.delete($('listen'));$('listen').replaceChildren();closing=false;if(restore&&lastFocus?.isConnected)lastFocus.focus({preventScroll:true})}
function closeRelease(){
 if(!dialog.open||closing)return;
 const origin=(view==='shelf'?jackets[mod(Math.round(s),releases.length)].front:lastFocus?.querySelector('.cover')||lastFocus)?.getBoundingClientRect();
 if (!origin?.width || reduce.matches || compactRelease.matches || CSS.supports('-webkit-touch-callout', 'none')) {
  finishClose();
  return;
 }
 closing=true;const current=getComputedStyle(dialog).clipPath;opening?.cancel();
 const animation=dialog.animate([{clipPath:current==='none'?'inset(0 round 0px)':current},{clipPath:clip(origin)}],{duration:470,fill:'both',easing:'cubic-bezier(.76,0,.18,1)'});
 animation.onfinish=()=>{finishClose();animation.cancel()};
}
$('closeRelease').onclick=closeRelease;dialog.oncancel=e=>{e.preventDefault();closeRelease()};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>changeView(b.dataset.view));
['query','artistFilter','yearFilter'].forEach(id=>$(id).oninput=renderList);
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('openRelease').onclick=()=>openRelease(releases[mod(Math.round(s),releases.length)]);
const shortMonth = new Intl.DateTimeFormat('en-ZA', {month: 'short', timeZone: 'UTC'});
scrubber.min = 0;
scrubber.max = rangeDays;
function selectDate(value) {
 const when = rangeStart + Number(value) * day;
 const nearest = dated.reduce((best, release) => Math.abs(time(release) - when) < Math.abs(time(best) - when) ? release : best);
 select(releases.indexOf(nearest));
}
scrubber.oninput = () => selectDate(scrubber.value);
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
function startDrag(id, x, y) {
 if (dialog.open || !size) return;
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
shelf.addEventListener('wheel',e=>{if(dialog.open||!size)return;if (!e.deltaX && Math.abs(T-s)<.03 && e.target===shelf) return;e.preventDefault();const delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;T+=delta*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)/(spacing + size * .044)*.45;clearTimeout(wheel);wheel=setTimeout(()=>{T=Math.round(T);requestRender()},150);requestRender()},{passive:false});
addEventListener('keydown',e=>{if(view!=='shelf'||dialog.open||e.target.matches('input, select, textarea')||e.altKey||e.metaKey||e.ctrlKey)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}});
addEventListener('resize', measure);
window.visualViewport?.addEventListener('resize', measure);
if ('ResizeObserver' in window) new ResizeObserver(measure).observe(shelf);reduce.addEventListener?.('change',requestRender);
measure();

function spotifyAlbum(release) {
 return 'https://open.spotify.com/album/' + release.spotify;
}

const station = [releases[initial], ...releases.filter(release => release.spotify && release !== releases[initial])];
let radioIndex = 0;
let radioController = null;
let releaseController = null;
let spotifyAPI;
let radioExpanded = false;
let advanceTimer;
const playerRequests = new WeakMap();

function showRadio(expanded) {
 radioExpanded = expanded;
 $('radioPanel').hidden = !expanded;
 $('radioToggle').setAttribute('aria-expanded', String(expanded));
 $('radioToggle').setAttribute('aria-label', (expanded ? 'Hide' : 'Show') + ' The Biggest FM player');
}

function spotifyFrame(release) {
 const frame = node('iframe', 'player');
 frame.title = 'Spotify player for ' + release.title;
 frame.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
 frame.src = spotifyAlbum(release).replace('/album/', '/embed/album/');
 frame.height = '80';
 return frame;
}

function mountSpotify(target, release, compact) {
 const request = Symbol();
 playerRequests.set(target, request);
 if (!spotifyAPI) {
  target.replaceChildren(spotifyFrame(release));
  return;
 }
 const slot = node('div');
 target.replaceChildren(slot);
 spotifyAPI.createController(slot, {
  uri: 'spotify:album:' + release.spotify,
  width: '100%',
  height: 80,
 }, controller => {
  if (playerRequests.get(target) !== request || (!compact && !dialog.open)) {
   controller.destroy?.();
   return;
  }
  const frame = target.querySelector('iframe');
  if (frame) {
   frame.classList.add('player');
   frame.title = 'Spotify player for ' + release.title;
  }
  if (!compact) {
   releaseController = controller;
   controller.addListener('playback_started', pauseRadio);
   controller.addListener('playback_update', ({data}) => {
    if (!data.isPaused && !data.isBuffering) pauseRadio();
   });
   return;
  }
  radioController = controller;
  let currentTrack;
  let finalTrackReached = false;
  controller.addListener('playback_started', ({data}) => {
   clearTimeout(advanceTimer);
   currentTrack = data.playingURI;
   finalTrackReached = false;
   releaseController?.pause();
  });
  controller.addListener('playback_update', ({data}) => {
   const playing = !data.isPaused && !data.isBuffering;
   if (data.playingURI !== currentTrack || !data.duration) return;
   if (playing && data.position >= data.duration - 1200) finalTrackReached = true;
   if (finalTrackReached && data.isPaused && data.position >= data.duration - 1000) {
    finalTrackReached = false;
    advanceTimer = setTimeout(() => advanceRadio(true), 2800);
   }
  });
 });
}

function pauseRadio() {
 clearTimeout(advanceTimer);
 radioController?.pause();
}

function updateRadioLabel() {
 const release = station[radioIndex];
 $('radioStatus').textContent = release.title + ' · ' + release.artists.join(' · ');
}

function advanceRadio(play) {
 clearTimeout(advanceTimer);
 radioIndex = (radioIndex + 1) % station.length;
 updateRadioLabel();
 const release = station[radioIndex];
 if (radioController) {
  radioController.loadUri('spotify:album:' + release.spotify);
  if (play) radioController.play();
 } else {
  $('radioMount').replaceChildren(spotifyFrame(release));
 }
}

window.onSpotifyIframeApiReady = api => {
 spotifyAPI = api;
 if (radioExpanded && !$('radioMount').firstChild) {
  mountSpotify($('radioMount'), station[radioIndex], true);
 }
};
const spotifyScript = node('script');
spotifyScript.src = 'https://open.spotify.com/embed/iframe-api/v1';
spotifyScript.async = true;
document.head.append(spotifyScript);

$('radioToggle').onclick = () => {
 showRadio(!radioExpanded);
 if (radioExpanded && !$('radioMount').firstChild) {
  updateRadioLabel();
  mountSpotify($('radioMount'), station[radioIndex], true);
 }
};
$('radioNext').onclick = () => advanceRadio(true);
