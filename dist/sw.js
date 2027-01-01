// Cache only public shell files. No auth responses, API requests or Spotify audio.
const cacheName='tappedin-fm-shell-9';
const files=['/','/app.js','/editor-data.js','/install.js','/style.css','/releases.js','/tracks.js','/artists.js','/manifest.webmanifest','/icon-192.png','/icon-512.png','/maskable-512.png','/apple-touch-icon.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('tappedin-fm-shell-')&&key!==cacheName)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||!files.includes(url.pathname))return;
 if(url.search&&(req.mode!=='navigate'||[...url.searchParams.keys()].some(k=>!['feed','song','artist','album','about'].includes(k))))return;
 event.respondWith((async()=>{
  const cache=await caches.open(cacheName);
  try{
   const res=await fetch(req);
   if(res.ok&&!url.search&&!res.redirected)await cache.put(url.pathname,res.clone()).catch(()=>{});
   if(res.status<500)return res;
   return await cache.match(url.pathname)||res;
  }catch{
   return await cache.match(url.pathname)||Response.error();
  }
 })());
});

