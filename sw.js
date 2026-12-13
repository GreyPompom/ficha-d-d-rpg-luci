const CACHE='luci-offline-20261213-hp31';
const ASSETS=["./OFFLINE.md","./", "./cao-da-morte-ficha-referencia.png", "./documentos.html", "./index.html", "./LEIA-ME.md", "./livro-do-jogador.pdf", "./luci-consulta-rapida.docx", "./luci-consulta-rapida.md", "./luci-dados.json", "./luci-direcao-visual.md", "./luci-documentacao-editavel.md", "./luci-ficha.docx", "./luci-ficha.md", "./luci-formas-prompts.md", "./luci-gato.png", "./luci-guia-completo.docx", "./luci-guia-completo.md", "./luci-historia.docx", "./luci-historia.md", "./luci-lobo-atroz.png", "./luci-ui.html", "./luci-urso.png", "./luci.png", "./manifest.webmanifest", "./persistence.js", "./README.md"];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(ASSETS);await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('luci-offline-')&&name!==CACHE)await caches.delete(name);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(new URL(self.registration.scope).pathname))return;
 if(url.pathname.endsWith('.zip'))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  // PDF viewers may ask for byte ranges even when the full book is cached.
  if(request.headers.has('range')) {
   const cached=await cache.match(url.href,{ignoreSearch:true});
   if(cached){
    const data=await cached.arrayBuffer(),size=data.byteLength;
    const range=/^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range'));
    if(range&&(range[1]||range[2])){
     const start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]));
     const end=range[1]?(range[2]?Math.min(Number(range[2]),size-1):size-1):size-1;
     if(start>=size||start>end)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
     const headers=new Headers(cached.headers);
     headers.set('Content-Range',`bytes ${start}-${end}/${size}`);headers.set('Accept-Ranges','bytes');headers.set('Content-Length',String(end-start+1));
     return new Response(data.slice(start,end+1),{status:206,headers});
    }
   }
  }
  try{const response=await fetch(request);if(response.ok){const copy=response.clone();event.waitUntil(cache.put(request,copy).catch(()=>{}))}return response}
  catch(_){return await cache.match(request,{ignoreSearch:true}) || (request.mode==='navigate'?await cache.match('./index.html'):null) || new Response('Arquivo indisponível offline',{status:503})}
 })());
});
