const prefix='app-b71c53e8f61df514-',cache=prefix+'591cc1b0385eda05107e65709cf6f33843405aad3294f389693cbef96714a715',files=["./", "./index.html", "./phone-icon.png", "./phone-touch.js", "./phone.webmanifest", "./offline.js"];
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(files)));
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k)))));
self.onfetch=e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.open(cache).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))};
