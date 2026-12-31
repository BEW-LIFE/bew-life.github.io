const cache='life-paired-shell-b6ef522bf8e464'
const urls=['./','./index.html','./life.js','./apps.html','./apps.js','./life.webmanifest','../icon-180.png','../icon-192.png','../icon-512.png'].map(s=>new URL(s,self.registration.scope).href)
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(urls))))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 if(e.request.method==='GET'&&urls.includes(e.request.url))e.respondWith(fetch(e.request).catch(async()=> (await caches.open(cache)).match(e.request)))
})
