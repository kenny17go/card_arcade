const prefix='go-academy-'+self.registration.scope+'-',cache=prefix+'0.5.1-2'
const assets=['./','index.html','ui.js','models.js','board.js','timed.js','positions','manifest.webmanifest','icon.svg','NOTICE.txt','LICENSE','b6.onnx',...['mjs','wasm'].map(x=>'wasm/1.24.3/ort-wasm-simd-threaded.'+x)]
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(assets)))
self.onactivate=e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cache)await caches.delete(key)
 await clients.claim()
})())
self.onfetch=e=>{
 if(assets.some(p=>new URL(p,self.registration.scope).href===e.request.url))
 e.respondWith(caches.open(cache).then(async c=>await c.match(e.request)||fetch(e.request)))
}
