const prefix='app-415f3fa21bc1567e-',cache=prefix+'b93dc562732fc5e697b95728ff8bd91bf26086ed6c12a9e27c0023cb7f5456de',files=["./", "./index.html", "./phone-icon.png", "./phone-touch.js", "./phone.webmanifest", "./offline.js"];
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(files)));
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k)))));
self.onfetch=e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.open(cache).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))};
