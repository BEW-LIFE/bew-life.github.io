const prefix='app-615cb791a0b01fd2-',cache=prefix+'eb648643925ea448a536b61d331b66f47a496d6a3d533b4c9b6270bb66b314b5',files=["./", "./index.html", "./phone-icon.png", "./phone-touch.js", "./phone.webmanifest", "./offline.js"];
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(files)));
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k)))));
self.onfetch=e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.open(cache).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))};
