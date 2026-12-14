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
let view='shelf',s=initial,T=initial,active=-1,frameId=0,last=0,drag=null,suppress=0,wheel,letter='';
const shelf=$('shelf'), stage=$('stage'), scrubber=$('scrubber');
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
  if (Math.abs(relative(index)) < .5 && Math.abs(T - s) < .2 && view === 'timeline') openRelease(release);
  else if (Math.abs(relative(index)) < .5 && Math.abs(T - s) < .2) document.querySelector('.album-info').scrollIntoView({behavior:reduce.matches?'instant':'smooth'});
  else select(index);
 };
 wrapper.append(front);
 stage.append(wrapper);
 return {wrapper, front};
});
function browsing() { return view === 'shelf' || view === 'timeline'; }
function relative(i){const half=releases.length/2;return mod(i-s+half,releases.length)-half}
function requestRender(){if(!frameId&&browsing())frameId=requestAnimationFrame(render)}
function select(i){clearTimeout(wheel);const n=Math.round(T),half=releases.length/2;T=n+mod(i-n+half,releases.length)-half;requestRender()}
function step(offset){clearTimeout(wheel);T=Math.round(T)+offset;requestRender()}
let size = 0;
let spacing = 0;
let depth = 0;
let curve = [];
function measure() {
 if (!browsing()) return;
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
 showDetails(r);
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
 s+=distance*(reduce.matches||Math.abs(distance)<.001?1:1-Math.exp(-(drag?.moved?18:7)*dt));
 if(Math.abs(s)>200){const offset=Math.trunc(s/releases.length)*releases.length;s-=offset;T-=offset;if(drag)drag.base-=offset}
 const i=mod(Math.round(s),releases.length);
 if(i!==active){setCaption(i,active<0?0:direction);active=i;highlightDate()}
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
 $('main').classList.toggle('chronology', next === 'timeline');
 $('shelfView').hidden = !browsing();
 window.scrollTo(0, 0);
 if (browsing()) measure();
 $('listView').hidden = view === 'shelf' || view === 'profile';
 $('artistView').hidden = view !== 'profile';
 if (view === 'shelf') return;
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
 if (asRow) {
  b.dataset.key = r.key;
  b.onpointerenter = event => {
   if (event.pointerType === 'mouse') select(releases.indexOf(r));
  };
  b.onfocus = () => select(releases.indexOf(r));
 }
 b.onclick = () => openRelease(r);
 return b;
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
 highlightDate();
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
 if (!size || Math.abs(event.deltaX) < Math.abs(event.deltaY) && !event.shiftKey) return;
 event.preventDefault();
 const delta = event.shiftKey ? event.deltaY : event.deltaX;
 T += delta * (event.deltaMode === 1 ? 16 : 1) / (spacing + size * .044) * .45;
 clearTimeout(wheel);
 wheel = setTimeout(() => step(0), 150);
 requestRender();
}, {passive:false});
addEventListener('keydown',e=>{if(!browsing()||e.target.matches('input, select, textarea')||e.altKey||e.metaKey||e.ctrlKey)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}});
addEventListener('resize', measure);
window.visualViewport?.addEventListener('resize', measure);
if ('ResizeObserver' in window) new ResizeObserver(measure).observe(shelf);reduce.addEventListener?.('change',requestRender);

function openRelease(release) {
 if (view !== 'shelf') changeView('shelf');
 select(releases.indexOf(release));
 window.scrollTo({top: 0, behavior: reduce.matches ? 'instant' : 'smooth'});
}
function highlightDate() {
 if (view !== 'timeline') return;
 for (const row of document.querySelectorAll('.entry')) {
  row.setAttribute('aria-current', String(row.dataset.key === releases[active]?.key));
 }
}
function showDetails(r) {
 $('wash').style.backgroundImage = r.art ? 'url("' + r.art + '")' : 'none';
 $('openRelease').hidden = !r.spotify;
 const tracks = TRACKLISTS[r.key];
 const list = $('tracklist');
 list.replaceChildren();
 $('trackCount').textContent = tracks.length + ' tracks';
 tracks.forEach(([title, duration, id], i) => {
  const item = node('li');
  const row = node(id ? 'button' : 'div', 'track-row');
  if (id) {
   row.dataset.track = id;
   row.setAttribute('aria-label', 'Play ' + title);
   row.onclick = () => play(r, i);
  }
  row.append(node('span','track-number',String(i+1).padStart(2,'0')),
   node('span','track-title',title), node('span','track-duration',duration));
  item.append(row);
  list.append(item);
 });
 markTrack();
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

}
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => changeView(b.dataset.view));
['query','artistFilter','yearFilter'].forEach(id => $(id).oninput = renderList);
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('openRelease').onclick = () => play(releases[active]);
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
scrubber.addEventListener('pointerleave', resetString);
scrubber.addEventListener('pointerdown', resetString);
new ResizeObserver(resetString).observe(ruler);

const station = releases.filter(r => r.spotify);
let current = releases[initial];
let trackId = '';
let controller, ready = false, failed = false;
let requestPlay = false;
let selectedUri = 'spotify:album:' + current.spotify;
let selectedIndex = null;
let endTimer;
function markTrack() {
 for (const button of $('tracklist').querySelectorAll('button')) {
  button.setAttribute('aria-current', String(button.dataset.track === trackId));
 }
}
function showSource() {
 $('source').textContent = current.title;
 $('source').setAttribute('aria-label', 'Show ' + current.title + ' by ' + current.artists.join(', '));
 $('source').title = 'View ' + current.title;
 markTrack();
}
$('source').onclick = () => openRelease(current);
function nextAlbum() {
 play(station[mod(station.indexOf(current)+1, station.length)]);
}
$('radioNext').onclick = nextAlbum;
function fallback() {
 const frame = node('iframe','player');
 frame.src = 'https://open.spotify.com/embed/' + selectedUri.split(':').slice(1).join('/');
 frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
 frame.title = 'The Biggest FM · ' + current.title;
 $('radioMount').replaceChildren(frame);
}
function play(r,index = null) {
 if (!r.spotify) return;
 clearTimeout(endTimer);
 const id = index === null ? '' : TRACKLISTS[r.key][index][2];
 const uri = id ? 'spotify:track:' + id : 'spotify:album:' + r.spotify;
 current = r;
 selectedIndex = index;
 trackId = id;
 showSource();
 const changed = selectedUri !== uri;
 selectedUri = uri;
 if (!ready) {
  requestPlay = true;
  if (failed) fallback();
  return;
 }
 if (changed) controller.loadUri(uri);
 controller.play();
}
function updatePlayback({data}) {
 const id = data.playingURI?.split(':').pop();
 const rows = TRACKLISTS[current.key];
 const index = rows.findIndex(row => row[2] === id);
 if (index < 0 || (selectedIndex !== null && index !== selectedIndex)) return;
 if (id !== trackId) {
  trackId = id;
  markTrack();
 }
 if (!data.isPaused) clearTimeout(endTimer);
 if (!data.isPaused || data.isBuffering || !data.duration || data.position < data.duration - 450) return;
 clearTimeout(endTimer);
 endTimer = setTimeout(() => {
  if (selectedIndex !== null && index+1 < rows.length) play(current,index+1);
  else if (index === rows.length-1) nextAlbum();
 }, 1000);
}
window.onSpotifyIframeApiReady = api => {
 const slot = node('div');
 $('radioMount').replaceChildren(slot);
 const uri = selectedUri;
 api.createController(slot,{uri,width:'100%',height:80}, player => {
  controller = player;
  player.addListener('playback_update', updatePlayback);
  player.addListener('ready', () => {
   ready = true;
   if (requestPlay) {
    requestPlay = false;
    if (uri !== selectedUri) player.loadUri(selectedUri);
    player.play();
   }
  });
 });
};
const script = node('script');
script.src = 'https://open.spotify.com/embed/iframe-api/v1';
script.onerror = () => {failed = true; fallback();};
document.head.append(script);
showSource();
measure();
