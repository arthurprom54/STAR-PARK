// 7.6.4 — nunca misturar tela nova com código velho.
// Antes era cache-first: o index.html novo (sem cache) abria com o app.js
// velho guardado no aparelho, então o botão do PDF não tinha ação e a lista
// do candidato saía no formato antigo. Agora é network-first: busca na rede
// (revalidando), guarda a cópia nova e só usa o cache se estiver offline.
// Sem ignoreSearch — arquivo de versão velha nunca responde por um pedido novo.
const CACHE='star-park-public-shell-7.6.11';
const STATIC=['/','/index.html','/fonts.css','/styles.css','/starpark-next.css','/starpark-7.css','/replay-7-2.js','/replay-7-2.css','/app.js','/starpark-next.js','/starpark-7.js','/manifest.webmanifest','/assets/starpark-7-icon.svg','/assets/fonts/lilita-one.woff2','/assets/fonts/dm-sans.woff2','/assets/fonts/fredoka.woff2','/assets/fonts/space-grotesk.woff2'];
self.addEventListener('install',event=>event.waitUntil(
  caches.open(CACHE)
    // cache:'reload' fura o cache HTTP velho do aparelho: a cópia guardada na
    // instalação já nasce da versão nova, nunca da anterior.
    .then(cache=>Promise.allSettled(STATIC.map(item=>fetch(item,{cache:'reload'}).then(response=>{
      if(response.ok)return cache.put(item,response);
      return undefined;
    }))))
    .then(()=>self.skipWaiting())
));
self.addEventListener('activate',event=>event.waitUntil(
  caches.keys()
    .then(keys=>Promise.all(keys.filter(key=>key.startsWith('star-park-public-shell-')&&key!==CACHE).map(key=>caches.delete(key))))
    .then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  // API (inclui o download do PDF) nunca passa pelo cache.
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.includes('/admin')||url.pathname.includes('/member'))return;
  const journalAsset=['/journal-replay.js','/journal-replay.css'].includes(url.pathname);
  if(!STATIC.includes(url.pathname)&&!journalAsset)return;
  event.respondWith((async()=>{
    try{
      // Network-first revalidando (no-cache): se o servidor disser que mudou,
      // vem o arquivo novo; o cache HTTP velho nunca entrega código antigo.
      let networkRequest=request;
      try{networkRequest=new Request(request,{cache:'no-cache'});}catch{/* navegação: usa o pedido original */}
      const response=await fetch(networkRequest);
      if(response.ok){
        const copy=response.clone();
        caches.open(CACHE).then(cache=>cache.put(request,copy)).catch(()=>{});
      }
      return response;
    }catch{
      const cached=await caches.match(request,{ignoreVary:true});
      if(cached)return cached;
      if(request.mode==='navigate'){
        const shell=await caches.match('/index.html',{ignoreVary:true});
        if(shell)return shell;
      }
      return Response.error();
    }
  })());
});
