const prefix='app-87c79649099f80d6-',cache=prefix+'c7e716b1f1b7aef48399351dbb1e2825929bb364d8277bd8f279340a563b04bd',files=["./", "./index.html", "./phone-icon.png", "./phone-touch.js", "./phone.webmanifest", "./offline.js"];
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(files)));
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k)))));
self.onfetch=e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.open(cache).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))};
