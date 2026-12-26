
const CACHE='star-park-public-shell-7.6.3';
const STATIC=['/','/index.html','/fonts.css','/styles.css','/starpark-next.css','/starpark-7.css','/replay-7-2.js','/replay-7-2.css','/app.js','/starpark-next.js','/starpark-7.js','/manifest.webmanifest','/assets/starpark-7-icon.svg','/assets/fonts/lilita-one.woff2','/assets/fonts/dm-sans.woff2','/assets/fonts/fredoka.woff2','/assets/fonts/space-grotesk.woff2'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>Promise.allSettled(STATIC.map(item=>cache.add(item)))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('star-park-public-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.includes('/admin')||url.pathname.includes('/member'))return;
  const journalAsset=['/journal-replay.js','/journal-replay.css'].includes(url.pathname);if(!STATIC.includes(url.pathname)&&!journalAsset)return;
  event.respondWith(caches.match(request,{ignoreSearch:true}).then(cached=>cached||fetch(request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}
    return response;
  }).catch(()=>request.mode==='navigate'?caches.match('/index.html'):Response.error())));
});
