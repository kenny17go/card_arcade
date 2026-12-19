const prefix='gongzhu-'+self.registration.scope+'-',cache=prefix+'1.6.1'
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(['./','./index.html','./app.webmanifest','./180.png','./192.png','./512.png'])).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(caches.keys().then(a=>Promise.all(a.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))
self.onfetch=e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.open(cache).then(async c=>await c.match(e.request,{ignoreSearch:true})||fetch(e.request)))}
