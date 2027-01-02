const slots=["0", "1", "10", "12", "13", "14", "17", "18", "19", "2", "20", "21", "22", "23", "24", "26", "27", "28", "29", "3", "30", "31", "32", "33", "34", "35", "36", "4", "5", "6", "7", "8"]
const version='da5fedd-inline-v1'
const addr=p=>new URL(p,self.registration.scope).href
const reader=['./','./index.html','./life.js','./life.webmanifest','../icon-180.png','../icon-192.png','../icon-512.png'].map(addr)
const scripts=addr('./launch.js')
function group(url){
 if(reader.includes(url))return 'reader'
 if(url===scripts)return 'runtime'
 const m=/\/a(\d+)\.(html|png|webmanifest)$/.exec(url)
 if(m&&slots.includes(m[1])&&addr('./a'+m[1]+'.'+m[2])===url)return 'app-'+m[1]
}
async function store(url){
 const key=group(url)
 const c=await caches.open('bew-'+key+'-'+version)
 const response=await fetch(url,{cache:'no-cache'})
 if(!response.ok||response.redirected)throw new Error("Incomplete update")
 if(response.ok&&!response.redirected)await c.put(url,response.clone()).catch(()=>{})
 return response
}
async function warm(url){
 const k=group(url)
 if(!k||k==='runtime')return
 const list=k==='reader'?reader:[scripts,...['html','png','webmanifest'].map(ext=>addr('./a'+k.slice(4)+'.'+ext))]
 await Promise.allSettled(list.map(store))
}
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 await self.clients.claim()
 const pages=await self.clients.matchAll({type:'window'})
 await Promise.allSettled(pages.map(p=>warm(p.url)))
})()))
self.addEventListener('fetch',e=>{
 const url=e.request.url,k=group(url)
 if(!k||e.request.method!=='GET')return
 if(e.request.mode==='navigate'&&k!=='runtime')e.waitUntil(warm(url))
 e.respondWith(store(url).catch(async()=>{
  const c=await caches.open('bew-'+k+'-'+version)
  const hit=await c.match(url)
  if(hit)return hit
  for(const name of (await caches.keys()).reverse()){
   if(name==='reader-shell-f5a924de4e3bbcd7'||name.startsWith('bew-'+k+'-')){
    const old=await (await caches.open(name)).match(url)
    if(old)return old
   }
  }
  return new Response('Reconnect to finish updating this app.',{status:503})
 }))
})
