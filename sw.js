'use strict';
const base=new URL(self.registration.scope);
const cacheName='life-demo:'+base.pathname+'v3-auto2';
const paths=['./auto.html','./auto.webmanifest','./auto.js','./auto-auth.js','./auto-drive.js','./auto-codec.js','./auto-state.js','./','./index.html','./style.css','./app.js','./app.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'];
const allowed=new Set(paths.map(path=>new URL(path,base).href));
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(cacheName);
 await cache.addAll([...allowed].map(url=>new Request(url,{cache:'reload',credentials:'omit',redirect:'error'})));
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
 if(event.data!=='check'||!event.ports[0])return;
 event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  const rows=await Promise.all([...allowed].map(url=>cache.match(url)));
  event.ports[0].postMessage(rows.every(r=>r?.ok)?'cached':'incomplete');
 })());
});
self.addEventListener('fetch',event=>{
 const r=event.request;
 if(r.method!=='GET'||!allowed.has(r.url))return;
 event.respondWith((async()=>{
  const cache=await caches.open(cacheName);
  return (await cache.match(r.url))||fetch(r);
 })());
});

