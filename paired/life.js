const {exchange}=(()=>{
const base='https://www.googleapis.com/drive/v3/files'
const upload='https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id'
const utf=new TextEncoder(), safe=s=>typeof s==='string'&&/^[\w-]+$/.test(s)
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
async function seal(key,req){
 const iv=crypto.getRandomValues(new Uint8Array(12)),tag=utf.encode('LIFEREQ1')
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:tag},key,utf.encode(JSON.stringify(req)))
 return new Uint8Array(await new Blob([tag,iv,encrypted]).arrayBuffer())
}
async function openReply(key,bytes,job){
 const tag=utf.encode('LIFERES1')
 if(bytes.length>33554432||!tag.every((v,i)=>bytes[i]===v))throw Error('Invalid reply')
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(8,20),additionalData:tag},key,bytes.slice(20))
 const r=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(raw))
 if(r.id!==job.id||r.request_sha256!==await hash(job.bytes)||r.busy!==false||!Array.isArray(r.updates)||!Array.isArray(r.conflicts))throw Error('Unconfirmed reply')
 return r
}
// Contract: single writer under a Web Lock. save resolves only after a durable commit.
// apply must merge against current drafts, retain conflicts, and clear the job atomically.
function exchange({key,folderId,authorizedFetch,load,save,apply,reserveReply=false,locks=navigator.locks}){
 if(!safe(folderId)||key.extractable)throw Error('Pairing required')
 const locked=fn=>locks.request('life-drive-exchange',fn)
 const get=async url=>{
   const r=await authorizedFetch(url,{cache:'no-store',signal:AbortSignal.timeout(30000)})
   if(!r.ok)throw Error('Drive unavailable '+r.status)
   return r
 }
 const queue=payload=>locked(async()=>{
   if(await load())throw Error('Keep newer drafts until previous reply arrives')
   const id=crypto.randomUUID(),bytes=await seal(key,{id,payload})
   if(bytes.length>33554432)throw Error('Request too large')
   await save({id,bytes,folderId})
   return id
 })
 const refresh=()=>locked(async()=>{
   let job=await load()
   if(!job)return 'idle'
   if(job.folderId!==folderId||!safe(job.id))throw Error('Wrong folder or request')
   async function send(field,saved,suffix,content){
   if(!job[field]){
     const {ids}=await (await get(base+'/generateIds?count=1&space=drive')).json()
     if(!safe(ids?.[0]))throw Error('No upload ID')
     job={...job,[field]:ids[0]};await save(job)
   }
   if(!safe(job[field]))throw Error('Invalid upload ID')
   if(!job[saved]){
     const boundary='life'+crypto.randomUUID()
     const meta=JSON.stringify({id:job[field],parents:[folderId],name:job.id+suffix})
     const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',meta,'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n',content,'\r\n--'+boundary+'--\r\n'],{type:'multipart/related; boundary='+boundary})
     const res=await authorizedFetch(upload,{method:'POST',body,signal:AbortSignal.timeout(60000)})
     if(res.status===409){
       const params=new URLSearchParams({q:"'"+folderId+"' in parents and trashed = false",fields:'nextPageToken,incompleteSearch,files(id,name,parents,trashed)',spaces:'drive',pageSize:'1000'})
       let found=false
       const seen=new Set()
       while(!found){
         const page=await (await get(base+'?'+params)).json()
         if(page.incompleteSearch||!Array.isArray(page.files))throw Error('Incomplete folder listing')
         found=page.files.some(f=>f.id===job[field]&&f.trashed===false&&f.parents?.includes(folderId)&&f.name===job.id+suffix)
         if(found)break
         if(!page.nextPageToken||seen.has(page.nextPageToken))throw Error('Missing or moved request')
         seen.add(page.nextPageToken);params.set('pageToken',page.nextPageToken)
       }
       const prior=await (await get(base+'/'+job[field]+'?alt=media')).arrayBuffer()
       if(await hash(prior)!==await hash(content))throw Error('Upload conflict')
     }else if(!res.ok||(await res.json()).id!==job[field])throw Error('Upload unconfirmed')
     job={...job,[saved]:true};await save(job)
   }
   }
   const pending=utf.encode('WAIT:'+job.id)
   if(reserveReply&&!job.sent)await send('replyId','reserved','.lifereply',pending)
   await send('remote','sent','.liferequest',job.bytes)
   const q="'"+folderId+"' in parents and trashed = false and name = '"+job.id+".lifereply'"
   const list=await (await get(base+'?'+new URLSearchParams({q,fields:'nextPageToken,incompleteSearch,files(id,name,parents,trashed)',spaces:'drive'}))).json()
   if(list.nextPageToken||list.incompleteSearch||!Array.isArray(list.files)||list.files.length>1)throw Error('Ambiguous reply')
   if(!list.files.length)return 'waiting for PC'
   const f=list.files[0]
   if((job.replyId&&f.id!==job.replyId)||!safe(f.id)||f.trashed!==false||!f.parents?.includes(folderId)||f.name!==job.id+'.lifereply')throw Error('Unexpected reply')
   const bytes=new Uint8Array(await (await get(base+'/'+f.id+'?alt=media')).arrayBuffer())
   if(bytes.length===pending.length&&pending.every((v,i)=>v===bytes[i]))return 'waiting for PC'
   await apply(await openReply(key,bytes,job),job,bytes)
   return 'reply processed'
 })
 return {queue,refresh}
}

return {exchange}})();
const {createDriveAuth}=(()=>{
const scope = 'https://www.googleapis.com/auth/drive.file'

// Load https://accounts.google.com/gsi/client separately. Call connect from a click.
function createDriveAuth({clientId, env = globalThis}) {
  if (typeof clientId !== 'string' || !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId))
    throw new Error('Invalid Google web client ID')
  let token, expires, cancel
  function disconnect() {
    token = expires = undefined
    cancel?.()
  }
  function isConnected() {
    if (token && Date.now() < expires) return true
    token = expires = undefined
    return false
  }
  function connect() {
    return new Promise((resolve,reject) => {
      if (!env.isSecureContext || !env.navigator?.userActivation?.isActive)
        return reject(new Error('Tap Connect in a secure browser'))
      disconnect()
      let done = false
      const timeout = setTimeout(() => finish(), 120000)
      function finish(result) {
        if (done) return
        done = true
        clearTimeout(timeout)
        cancel = undefined
        const ttl = Number(result?.expires_in)
        if (!result || result.error || result.scope?.trim?.() !== scope ||
            typeof result.access_token !== 'string' || !/^[A-Za-z0-9._~+\/=-]+$/.test(result.access_token) ||
            !Number.isFinite(ttl) || ttl <= 30)
          return reject(new Error('Drive authorization unavailable'))
        token = result.access_token
        expires = Date.now() + (Math.min(ttl,3600)-30)*1000
        resolve()
      }
      cancel = () => finish()
      try {
        env.google.accounts.oauth2.initTokenClient({
          client_id:clientId, scope, include_granted_scopes:false,
          callback:finish, error_callback:cancel
        }).requestAccessToken({prompt:'select_account'})
      } catch { finish() }
    })
  }
  async function authorizedFetch(input, {signal,body,method='GET'}={}) {
    const url = new URL(input)
    const keys = [...url.searchParams.keys()]
    const list = url.pathname === '/drive/v3/files' &&
      keys.every(k => ['q','fields','pageSize','spaces','pageToken'].includes(k)) &&
      (/^'[\w-]+' in parents and trashed = false(?: and name = '(?:[\w-]+\.lifereply|life-(?:pair|library)\.bin)')?$/.test(url.searchParams.get('q')) ||
       url.searchParams.get('q')==="'root' in parents and trashed = false and name = 'LIFE Sync' and mimeType = 'application/vnd.google-apps.folder'")
    const media = /^\/drive\/v3\/files\/[\w-]+$/.test(url.pathname) && url.search === '?alt=media'
    const generate = url.pathname === '/drive/v3/files/generateIds' && url.search === '?count=1&space=drive'
    const upload = url.pathname === '/upload/drive/v3/files' && url.search === '?uploadType=multipart&fields=id' &&
      method === 'POST' && body instanceof Blob && /^multipart\/related; boundary=[\w-]{1,70}$/.test(body.type)
    const read = method === 'GET' && body === undefined && (list || media || generate)
    if (url.origin !== 'https://www.googleapis.com' || url.username || url.password || url.hash ||
        keys.length !== new Set(keys).size || !(read || upload))
      throw new Error('Unsupported Drive request')
    if (!isConnected()) return new Response(null,{status:401})
    const current = token
    const response = await env.fetch(url.href, {
      method, body, signal, redirect:'error', credentials:'omit', cache:'no-store',
      referrerPolicy:'no-referrer', headers:{Authorization:'Bearer ' + current}
    })
    if (token !== current || !isConnected()) return new Response(null,{status:401})
    if (response.status === 401) disconnect()
    return response
  }
  return {connect,disconnect,authorizedFetch,isConnected}
}

return {createDriveAuth}})();
const {prepare,fetchLibrary}=(()=>{
const setupBase='https://www.googleapis.com/drive/v3/files'
const setupUpload='https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id'
const setupMime='application/vnd.google-apps.folder'
const setupRoot="'root' in parents and trashed = false and name = 'LIFE Sync' and mimeType = '"+setupMime+"'"
const setupFields='id,name,shared,trashed,ownedByMe,mimeType,appProperties,parents,size'
const setupLibrary='life-library.bin',setupMarker='life-pair.bin'
const setupValid=id=>typeof id==='string' && /^[\w-]+$/.test(id)
const setupEqual=(a,b)=>a.length===b.length&&a.every((v,i)=>b[i]===v)
const setupFallback=new Map()

async function setupFiles(auth,input){
 if(!(input instanceof Uint8Array)||input.length!==32)throw Error('Invalid pairing marker')
 const marker=input.slice()
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',marker)),x=>x.toString(16).padStart(2,'0')).join('')
 const pending=new TextEncoder().encode('WAIT:'+digest)
 const get=async url=>{
  const response=await auth.authorizedFetch(url,{signal:AbortSignal.timeout(180000)})
  if(!response.ok)throw Error('Drive lookup failed '+response.status)
  return response
 }
 async function find(q){
  const params=new URLSearchParams({q,spaces:'drive',fields:'nextPageToken,incompleteSearch,files('+setupFields+')'})
  const page=await (await get(setupBase+'?'+params)).json()
  if(page.nextPageToken||page.incompleteSearch||!Array.isArray(page.files)||page.files.length>1)throw Error('Ambiguous Drive item')
  if(!page.files.length)return null
  const item=page.files[0]
  if(!setupValid(item?.id)||item.shared!==false||item.ownedByMe!==true||item.trashed!==false)throw Error('Unsafe Drive item')
  return item
 }
 async function folder(){
  const root=await find(setupRoot)
  if(!root||root.name!=='LIFE Sync'||root.mimeType!==setupMime||root.appProperties?.lifeProbe!=='v1')throw Error('Missing private LIFE Sync folder')
  return root.id
 }
 const folderId=await folder()
 async function item(name){
  const f=await find("'"+folderId+"' in parents and trashed = false and name = '"+name+"'")
  if(f&&(f.name!==name||f.parents?.length!==1||f.parents[0]!==folderId||f.mimeType!=='application/octet-stream'||f.appProperties?.lifePair!==digest))
   throw Error('Unrelated LIFE file. Existing data preserved.')
  return f
 }
 async function content(f){
  const limit=f.name===setupMarker?32:160000000
  if(!/^\d+$/.test(f.size)||Number(f.size)>limit)throw Error('Invalid file size')
  const b=await (await get(setupBase+'/'+f.id+'?alt=media')).blob()
  if(b.size!==Number(f.size))throw Error('Drive file changed during transfer')
  return b
 }
 async function verify(f,expected){
  if(!f||Number(f.size)!==expected.length||!setupEqual(new Uint8Array(await (await content(f)).arrayBuffer()),expected))
   throw Error('Pairing file mismatch. Existing data preserved.')
 }
 async function create(name,bytes){
  if(await folder()!==folderId)throw Error('Drive folder changed')
  const existing=await item(name)
  if(existing){await verify(existing,bytes);return existing}
  // Reserve the same Drive ID across an interrupted upload. Never use an update endpoint.
  const slot='life-setup-v1/'+folderId+'/'+digest+'/'+name
  const storage=globalThis.localStorage
  let id=storage?storage.getItem(slot):setupFallback.get(slot)
  if(!id){
   const allocated=await (await get(setupBase+'/generateIds?count=1&space=drive')).json()
   id=allocated.ids?.[0]
   if(!setupValid(id))throw Error('No upload ID')
   if(storage)storage.setItem(slot,id)
   else setupFallback.set(slot,id)
  }
  if(!setupValid(id))throw Error('Invalid upload ID')
  const boundary='life'+crypto.randomUUID()
  const meta=JSON.stringify({id,name,parents:[folderId],mimeType:'application/octet-stream',appProperties:{lifePair:digest}})
  const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',meta,'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n',bytes,'\r\n--'+boundary+'--\r\n'],{type:'multipart/related; boundary='+boundary})
  const res=await auth.authorizedFetch(setupUpload,{method:'POST',body,signal:AbortSignal.timeout(60000)})
  if(res.status!==409&&(!res.ok||(await res.json()).id!==id))throw Error('Unconfirmed setup upload')
  const saved=await item(name)
  if(saved?.id!==id)throw Error('Waiting for Drive to confirm upload')
  await verify(saved,bytes)
  return saved
 }
 return {folderId,marker,pending,item,verify,create,content}
}
async function prepare(auth,marker){
 const run=async()=>{
  const s=await setupFiles(auth,marker)
  const existing=await s.item(setupMarker)
  if(existing)await s.verify(existing,s.marker)
  let slot=await s.item(setupLibrary)
  if(!slot){
   if(existing)throw Error('Missing original library slot')
   slot=await s.create(setupLibrary,s.pending)
  }else if(!existing||Number(slot.size)<=s.pending.length)await s.verify(slot,s.pending)
  if(!existing)await s.create(setupMarker,s.marker)
  return {folderId:s.folderId,libraryId:slot.id}
 }
 return globalThis.navigator?.locks?globalThis.navigator.locks.request('life-setup-drive',run):run()
}
async function fetchLibrary(auth,libraryId,marker){
 if(!setupValid(libraryId))throw Error('Invalid library ID')
 const s=await setupFiles(auth,marker)
 await s.verify(await s.item(setupMarker),s.marker)
 const slot=await s.item(setupLibrary)
 if(slot?.id!==libraryId)throw Error('Library slot changed')
 const blob=await s.content(slot)
 if(blob.size===s.pending.length&&setupEqual(new Uint8Array(await blob.arrayBuffer()),s.pending))return null
 const expected=new TextEncoder().encode('LIFE1:index.html')
 if(blob.size<=s.pending.length||!setupEqual(new Uint8Array(await blob.slice(4,4+expected.length).arrayBuffer()),expected))throw Error('Invalid library header')
 // Caller must authenticate each encrypted part before installation.
 return blob
}

return {prepare,fetchLibrary}})();
const {pairCredentials}=(()=>{
async function pairCredentials(code){
 if(!/^[A-Za-z0-9_-]{43}$/.test(code))throw Error('Invalid pairing code')
 const decoded=atob(code.replaceAll('-','+').replaceAll('_','/')+'=')
 const bytes=Uint8Array.from(decoded,c=>c.charCodeAt(0))
 if(btoa(decoded).replaceAll('+','-').replaceAll('/','_').slice(0,-1)!==code)throw Error('Invalid code ending')
 const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt'])
 const prefix=new TextEncoder().encode('LIFE-pair-v1')
 const material=new Uint8Array([...prefix,...bytes])
 const marker=new Uint8Array(await crypto.subtle.digest('SHA-256',material))
 bytes.fill(0);material.fill(0)
 return {key,marker}
}

return {pairCredentials}})();
function mergeDraft(old,u,sent,conflict){
 if(old?.pending&&old.value!==u.value){
  if(conflict||!sent||old.conflict)return {...old,conflict:u}
  return {...old,revision:u.revision}
 }
 return {value:u.value,revision:u.revision}
}
const $=s=>document.querySelector(s),hint=$('#hint'),form=$('form'),say=t=>hint.textContent=t;
let writing=0,db,secret,token,files,box={},waiting=false,failed=false,ready=false,last='',label='',show=()=>{},queue=Promise.resolve()
const enc=new TextEncoder(),dec=new TextDecoder()
function tx(key,value){
 return new Promise((ok,no)=>{const t=db.transaction('life',value===undefined?'readonly':'readwrite'),s=t.objectStore('life'),r=value===undefined?s.get(key):s.put(value,key);t.oncomplete=()=>ok(r.result);t.onabort=()=>no(t.error)})
}
async function seal(key,bytes){
 const iv=crypto.getRandomValues(new Uint8Array(12))
 await tx(key,{iv,body:await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(key)},secret,bytes)})
}
async function read(key){
 let a=await tx(key);if(a)return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:a.iv,additionalData:enc.encode(key)},secret,a.body))
}
async function save(k,v){await seal(k,enc.encode(JSON.stringify(v)))}
async function get(k){let x=await read(k);if(x)return JSON.parse(dec.decode(x))}
const recoverable=new Map()
async function retryLocal(){
 if(writing||waiting||!failed||!recoverable.size)return
 writing++;show()
 try{
  for(const [id,version] of recoverable){
   await save('row/'+version.key,box[version.key])
   await save(id,version)
   recoverable.delete(id)
  }
  failed=false
  if(!window.lifeView.flush())failed=true
 }catch{failed=true}
 finally{writing--;show()}
 await queue
}
function commit(k,obj){
 box[k]=obj;writing++
 const id='version/'+crypto.randomUUID(),version={key:k,at:new Date().toISOString(),...obj}
 queue=queue.then(async()=>{await save('row/'+k,obj);await save(id,version)}).catch(()=>{recoverable.set(id,version);failed=true}).finally(()=>{writing--;show()})
 show()
}
window.phoneStore={getItem:k=>box[k]?.value??null,setItem(k,value){
 if(failed)throw Error('storage')
 let row=box[k]||{revision:''}
 if(value!==row.value)commit(k,{...row,value,pending:true})
}}
function script(bytes){
 return new Promise((ok,no)=>{let s=document.createElement('script');s.src=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));s.onload=()=>{URL.revokeObjectURL(s.src);ok()};s.onerror=no;document.head.append(s)})
}
const lifeRules={"tabs":{"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855":[0,"9bc56096ea757f786a231c29df4dbdf6c58d1368d91a734e21a33c7487837895"],"5b08a9dfc2c8dbf86c2b22912bd3d27769ffb766becf61592ffdd0b57ce54ddc":[356,"bbec9a14e503cd23d7dbc05587fe18e89ac73d0b81c757a5e1bc4dbd4282c307"],"e50d6842338ff087684513c41924f3b38e5e9ca50810a292efa5a7d99fa77757":[7,"843f9ada16c32fffe60fd67869af337ce96b3839cbb96b5886df97fdf2ae977a"],"ed6f8e50548aa1e0af8ca8002e33c596e1ca0cb1d54b15072e4c70beb006e8bd":[764,"464308dc44276453ca95f8c225a26ef3652d02f0762f20d7f26be586c148c336"],"8be6c1e197831ca5fc095683b2ef4acdd9fa51f7a9f4b3eaba90dd795847ae5c":[360,"258faf3bb01094dcdd8339d3da8307b792f00db00457e81ac577a976ad54b4c0"]},"root":"0b55c94483f361ad5024e175dc4091067163f5b7c4ccfce75ff74c805623bd31"}
async function lifeHash(s){
 const b=await crypto.subtle.digest('SHA-256',enc.encode(s))
 return Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('')
}
async function boot(){
 const asset=n=>read(files[n]),html=new DOMParser().parseFromString(dec.decode(await asset('index.html')),'text/html')
 html.querySelectorAll('script').forEach(x=>x.remove())
 const style=document.createElement('style')
 style.textContent=[...html.querySelectorAll('style')].map(x=>x.textContent).join('\n')+dec.decode(await asset('records.css'))+`
 body{height:100dvh;overflow:hidden;flex-direction:column}#frame{display:flex;min-height:0;flex:1}
 #frame{min-width:0;width:100%;overflow:hidden}body:has(#frame){display:flex;box-sizing:border-box;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
 #frame :is(#ss,#menu){flex:none;min-width:40px;height:44px;padding:0 6px;background:transparent;border:0;box-shadow:none;color:inherit;font:19px system-ui;opacity:.8}
 #frame #ss.warn{opacity:1;font-size:13px;font-weight:700}#frame header{flex-wrap:wrap}
 #frame aside:has(>#menu){position:relative}#frame aside>#menu{position:absolute;top:0;right:4px}
 #reopen:not([hidden]){position:fixed;bottom:env(safe-area-inset-bottom);right:0;z-index:60}
 #panel{max-width:460px;height:auto;max-height:84dvh;padding:22px;border-radius:16px}
 #originalComments,#missingComments{background:#342c1b;color:#ffdc82;padding:8px}
 @media(min-width:761px) and (max-height:500px){#body table:has(tr>:nth-child(6)){display:block;max-width:100%;overflow-x:auto}
 #body table:has(tr>:nth-child(6)) :is(td,th){min-width:62px}
 }
 #panel button{background:#343641;margin:4px}#panel pre{background:#22242a;padding:10px;white-space:pre-wrap;max-height:25vh;overflow:auto}
 @media(max-width:760px){aside{display:none;width:100%}body.menu aside{display:flex}body.menu section{display:none}
 header small{max-width:100%;width:100%}header button,#tabs button{padding:8px;font-size:13px}#tabs{overflow:auto}#frame main{min-width:0}#body table:has(tr>:nth-child(6)){display:block;overflow-x:auto;max-width:100%}#body table:has(tr>:nth-child(6)) :is(td,th){min-width:62px}#threadView{max-height:35dvh}#frame header{flex-wrap:wrap}#tabs button{flex-shrink:0}
 #cr .workspace{flex-direction:column}#crlist{width:100%;max-height:22vh;flex-shrink:0}#cr .tools{max-height:24vh;overflow:auto}#cr .tools>*{max-width:100%}#cr .stream{padding:6px}#cr .entry{padding:10px}#cr .top{padding:8px}#cr .top strong{font-size:16px}#cr{height:96dvh}input{font-size:16px}}
 `;document.head.append(style)
 let frame=document.createElement('div');frame.id='frame';frame.append(...html.body.children)
 document.body.innerHTML='<button hidden id=reopen>Update ready \u00b7 reopen</button><dialog id=panel></dialog>'
 document.body.append(frame)
 const head=frame.querySelector('section header')||frame.querySelector('header')||frame
 const menu=document.createElement('button'),gear=document.createElement('button')
 menu.id='menu';menu.textContent='\u2630';menu.setAttribute('aria-label','LIFE menu')
 gear.id='ss';gear.textContent='\u2699\ufe0e';gear.setAttribute('aria-label','Sync settings')
 head.prepend(menu);head.append(gear)
 function drawer(open){
  document.body.classList.toggle('menu',open)
  menu.setAttribute('aria-expanded',String(open))
  const side=frame.querySelector('aside')
  if(open&&side)side.prepend(menu);else head.prepend(menu)
 }
 menu.onclick=()=>drawer(!document.body.classList.contains('menu'))
 $('nav').addEventListener('click',e=>{if(e.target.closest('button'))drawer(false)})
 $('#reopen').onclick=()=>{if(!window.lifeView.editingKey()&&!failed&&!writing)queue.then(()=>{if(!failed)location.reload()})}
 window.loadArchive=async t=>{try{await script(await asset('records-data.js'));t.onload()}catch{t.onerror()}}
 await script(await asset('library.js'))
 let reader=dec.decode(await asset('reader.js')).replaceAll('localStorage.','window.phoneStore.')
 await script(reader+`
 if(typeof jumpTo==='function'&&typeof jumpIndex==='object'){
  const oldJump=jumpTo
  jumpTo=function(id){
   if(!Object.hasOwn(jumpIndex,id)||!flushDraft())return false
   const i=jumpIndex[id]
   if(active!==i)openDoc(i)
   if(page.querySelectorAll('#'+id).length>1){
    openDoc(i,true);statusLine.textContent='Original destination · draft kept'
   }
   return oldJump(id)
  }
 }
 if(typeof attachThread==='function'){
  const oldOpen=openDoc,oldEdit=q('#edit').onclick
  function removeHint(){q('#originalComments')?.remove();q('#missingComments')?.remove()}
  openDoc=function(i,original=false){
   const value=oldOpen(i,original)
   if(active!==i||editing)return value
   removeHint()
   if(docs[i].folder==='LIFE'&&[478,479].includes(docs[i].pos)&&!q('#threadView')){
    const draft=!original&&window.phoneStore.getItem(key(i))!==null
    const hint=document.createElement(draft?'button':'p')
    hint.id=draft?'originalComments':'missingComments'
    hint.textContent=draft?'Show comments on original':'Comment locations unavailable for this copy'
    if(draft)hint.onclick=()=>openDoc(i,true)
    page.before(hint)
   }
   return value
  }
  q('#edit').onclick=function(e){const v=oldEdit.call(this,e);if(editing)removeHint();return v}
 }
 window.lifeView={resume:(saved,remember)=>{
  const previous=openDoc
  const savedKey=typeof saved==='string'?saved:saved?.key
  let lastKey,lastOriginal
  function record(original){
   const current=key(active)
   const preview=original===true&&window.phoneStore.getItem(current)!==null
   if(current===lastKey&&preview===lastOriginal)return
   lastKey=current;lastOriginal=preview
   remember(preview?{key:current,original:true}:current)
  }
  openDoc=function(i,original=false){
   const result=previous(i,original)
   if(!editing&&active===i)record(original)
   return result
  }
  const matches=docs.flatMap((_,i)=>key(i)===savedKey?[i]:[])
  if(matches.length===1)openDoc(matches[0],saved?.original===true)
 },jumpAt:i=>{if(!editing&&docs[i]){openDoc(i);return active===i}return false},editingKey:()=>editing?key(active):null,reload:k=>{if(!editing&&key(active)===k)openDoc(active)},flush:flushDraft,title:k=>docs.find(d=>'draft-'+d.id===k)?.title||k,plain:v=>{let t=document.createElement('template');t.innerHTML=clean(v||'');return t.content.textContent}}
 `)
 if(!window.lifeView)throw Error('reader')
 // Earlier builds have no cursor. Only a single pending draft is unambiguous.
 const cursor='journal/last-document-v1'
 // Keep the v4 string and store an independently sealed view in the same put.
 // A legacy reader rewrites the whole record and naturally drops the view.
 const viewData=iv=>enc.encode('journal/last-view-v1/'+Array.from(iv).join('.'))
 async function writePosition(current){
  const key=typeof current==='string'?current:current.key
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(cursor)},secret,enc.encode(JSON.stringify(key)))
  const nonce=crypto.getRandomValues(new Uint8Array(12))
  const choice=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:viewData(iv)},secret,Uint8Array.of(current?.original===true?1:0))
  await tx(cursor,{iv,body,view:{iv:nonce,body:choice}})
 }
 let saved
 try{
  const record=await tx(cursor)
  if(record){
   const {iv,body,view}=record
   const data=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode(cursor)},secret,body)
   saved=JSON.parse(dec.decode(data))
   if(typeof saved==='string'&&view){
    const choice=await crypto.subtle.decrypt({name:'AES-GCM',iv:view.iv,additionalData:viewData(iv)},secret,view.body)
    if(new Uint8Array(choice)[0]===1)saved={key:saved,original:true}
   }
  }
 }catch{} // A broken optional preference must not block drafts.
 if(saved===undefined){
  const pending=Object.keys(box).filter(k=>box[k].pending)
  if(pending.length===1)saved=pending[0]
 }
 window.lifeView.resume(saved,current=>{
  writing++;show()
  queue=queue.then(()=>writePosition(current)).catch(()=>{
   label='Could not save reading position'
  }).finally(()=>{writing--;show()})
 })
 await script(await asset('records-map.js'))
 let records=dec.decode(await asset('records.js')).replace("t.src='records-data.js';","t.type='application/json';").replace('document.head.append(t)','document.head.append(t);window.loadArchive(t)')
 await script(records)
 const panel=$('#panel'),count=()=>Object.values(box).filter(v=>v.pending).length
 show=()=>{
 const text=failed?'Storage error · keep open':writing?'Saving · keep open':(Object.values(box).some(r=>r.conflict)?'Review conflicts · ':'')+(label||'Last sync '+(last||'never'))+' · '+count()+' pending'
 gear.title=text;gear.setAttribute('aria-label','Sync settings. '+text)
 const alert=failed||writing||Object.values(box).some(r=>r.conflict)
 gear.classList.toggle('warn',!!alert);gear.textContent=failed?'Storage error - keep open':writing?'Saving...':alert?'Review conflicts':'\u2699\ufe0e'
 }
 $('#ss').onclick=()=>{
 panel.replaceChildren()
 function add(tag,text,click){let el=document.createElement(tag);el.textContent=text;if(click)el.onclick=click;panel.append(el)}

 add('h3','LIFE Sync');add('small','Mobile 3.1');add('p',gear.title)
 if(failed&&recoverable.size){
  add('button','Retry local save',async()=>{panel.close();await retryLocal()})
  panel.lastElementChild.id='retryLocal'
 }
 add('p','Last confirmed '+(last||'never')+' · '+count()+' pending. Close LIFE on your PC to receive draft edits.')
 add('button',auth.isConnected()?'Sync now':'Reconnect Google Drive',async()=>{
  panel.close()
  try{if(!auth.isConnected()&&!await reconnect()){label='Loading sign-in · tap again';show();return}nextCheck=0;sync()}catch{label='Reconnect Drive';show()}
 })
 add('button','Done',()=>panel.close())
 for(let [k,r] of Object.entries(box))if(r.conflict){
 add('h4',lifeView.title(k));add('pre','Phone\n'+lifeView.plain(r.value));add('pre','PC\n'+lifeView.plain(r.conflict.value))
 function choose(phone){if(box[k]!==r||lifeView.editingKey()||waiting||failed){panel.close();return}
 commit(k,{revision:r.conflict.revision,value:phone?r.value:r.conflict.value,pending:phone});lifeView.reload(k);panel.close();queue.then(sync)}
 add('button','Keep phone',()=>choose(true));add('button','Keep PC',()=>choose(false))
 }
 panel.showModal()
 }

 async function resolveTab(anchor){
  const r=lifeRules.tabs[await lifeHash(anchor)]
  if(!r)return -1
  let found=-1
  for(const [i,d] of docs.entries()){
   if(d.pos!==r[0]||await lifeHash(d.id+'|'+d.title)!==r[1])continue
   if(found>=0)return -1
   found=i
  }
  return found
 }
 const rootDoc=docs.find(d=>d.folder==='LIFE'&&d.pos===0)
 if(rootDoc&&await lifeHash(rootDoc.id.split(':')[0])===lifeRules.root){
  const items=new Map()
  for(const d of docs){
   if(!d.html.includes('https://claude.ai/artifact/'))continue
   for(const [,raw,slug,fragment] of d.html.matchAll(/href="(https:\/\/claude\.ai\/artifact\/([a-zA-Z0-9]{22})(?:#([a-f0-9-]{13}))?)"/g)){
    if(items.has(raw))continue
    if(fragment&&slug===rootDoc.id.split(':')[0]){
     const i=await resolveTab(fragment)
     if(i>=0)items.set(raw,{i})
    }
   }
  }
  frame.addEventListener('click',async e=>{
   const dest=items.get(e.target.closest?.('#body a[href]')?.getAttribute('href'))
   if(!dest||window.lifeView.editingKey()||typeof routeArtifact==='function')return
   e.preventDefault();e.stopPropagation()
   if(dest.i!==undefined){window.lifeView.jumpAt(dest.i);return}
  },true)
 }

 ready=true;show();sync()
 addEventListener('online',sync);document.addEventListener('visibilitychange',()=>{if(document.hidden)lifeView.flush();else sync()})
 setInterval(()=>{if(!document.hidden)sync()},30000)
}
async function decryptPart(key,name,bytes){
 let tag=enc.encode(name),n=tag.length
 if(!tag.every((x,i)=>bytes[i]===x))throw Error('Wrong type')
 return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(n,n+12),additionalData:tag},key,bytes.slice(n+12))
}
async function readLibrary(key,file,consume){
 let pos=0
 for(let name of ['index.html','reader.js','library.js','records.js','records-data.js','records-map.js','records.css','drafts']){
 let size=new DataView(await file.slice(pos,pos+4).arrayBuffer()).getUint32(0);pos+=4
 if(size>160000000||pos+size>file.size)throw Error('Size')
 let z=await decryptPart(key,'LIFE1:'+name,new Uint8Array(await file.slice(pos,pos+size).arrayBuffer()));pos+=size
 let data=await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 await consume(name,data)
 }
 if(pos!==file.size)throw Error('Unexpected bytes')
}
let identity,wire,busy=false,nextCheck=0
const auth=createDriveAuth({clientId:'864870917649-c434hham1e8egakuv26jbij1jvae0rel.apps.googleusercontent.com'})
function loadGoogle(){
 if(!navigator.onLine||window.google?.accounts?.oauth2||document.querySelector('#gsi'))return
 const s=document.createElement('script');s.id='gsi';s.src='https://accounts.google.com/gsi/client';s.onerror=()=>s.remove();document.head.append(s)
}
async function reconnect(){
 if(!window.google?.accounts?.oauth2){loadGoogle();return false}
 await auth.connect()
 return true
}
async function sync(){
 if(!ready||failed||waiting||document.hidden)return
 if(!navigator.onLine||!auth.isConnected()){label=navigator.onLine?'Tap to reconnect':'Offline';show();return}
 waiting=true
 try{
  await queue
  if(failed)return
  if(!await tx('job')){
   const known={},changes=[]
   for(const [key,row] of Object.entries(box)){
    known[key]=row.revision
    if(row.pending&&!row.conflict)changes.push({key,base:row.revision,value:row.value})
   }
   if(!changes.length&&Date.now()<nextCheck){label='';return}
   await save('inflight',{known,changes})
   await wire.queue({known,changes})
  }
  label='Checking Drive';show()
  const outcome=await wire.refresh()
  label=outcome==='waiting for PC'?'Waiting for PC':''
 }catch{label=auth.isConnected()?'Retrying · tap for details':'Tap to reconnect'}
 finally{waiting=false;show()}
}
async function applyReply(result,job){
 const {known,changes}=await get('inflight')
 if((await tx('job'))?.id!==job.id)throw Error('Unexpected job')
 if(window.lifeView.editingKey())throw Error('Finish editing')
 for(const u of result.updates){
  const k=u.key
  if(!k.startsWith('draft-'))throw Error('Invalid key')
  const old=box[k],sent=changes.find(c=>c.key===k)
  if(old?.conflict){if(old.conflict.revision!==u.revision)commit(k,{...old,conflict:u});continue}
  if(!sent&&(old?.revision!==known[k]||old?.pending))continue
  const next=mergeDraft(old,u,sent,result.conflicts.includes(k))
  commit(k,next)
  if(next.value!==old?.value)window.lifeView.reload(k)
 }
 await queue
 if(failed)throw Error('Local write error')
 last=new Date().toLocaleString();await tx('last',last)
 await tx('job',null);nextCheck=Date.now()+300000
}
async function openLibrary(){
 files=await get('manifest')
 if(!files)return false
 last=await tx('last')||''
 const keys=await new Promise((ok,no)=>{let r=db.transaction('life').objectStore('life').getAllKeys(IDBKeyRange.bound('row/','row0'));r.onsuccess=()=>ok(r.result);r.onerror=no})
 for(const key of keys)box[key.slice(4)]=await get(key)
 wire=exchange({key:secret,folderId:identity.folderId,reserveReply:true,authorizedFetch:auth.authorizedFetch,load:()=>tx('job'),save:j=>tx('job',j),apply:applyReply})
 await boot();return true
}
async function retrieve(){
 say('Phone ready. Approve on the PC, then leave LIFE open while the library arrives.')
 const blob=await fetchLibrary(auth,identity.libraryId,identity.marker)
 if(!blob)return false
 const manifest={}
 let drafts
 await readLibrary(secret,blob,async(name,data)=>{
  say('Opening library · '+(Object.keys(manifest).length+1)+' of 8')
  if(name==='drafts'){drafts=JSON.parse(dec.decode(data));return}
  const slot='asset/'+crypto.randomUUID()
  await seal(slot,data);manifest[name]=slot
 })
 if(!Array.isArray(drafts)||Object.keys(manifest).length!==7)throw Error('Incomplete')
 for(const row of drafts)if(row.key.startsWith('draft-')&&!await get('row/'+row.key))await save('row/'+row.key,row)
 await save('manifest',manifest)
 return openLibrary()
}
async function begin(){
 if(busy)return
 busy=true
 const btn=$('#connect')
 btn.disabled=true
 try{
  if(!auth.isConnected()&&!await reconnect()){say('Google sign-in is loading. Tap again in a moment.');return}
  if(!identity){
   const code=$('#code').value.trim()
   if(!/^[A-Za-z0-9_-]{43}[.][a-f0-9]{8}$/.test(code))return say('Check the full code including the period and eight characters at the end.')
   const raw=Uint8Array.from(atob(code.slice(0,43).replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0))
   const checksum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)).slice(0,4),x=>x.toString(16).padStart(2,'0')).join('')
   raw.fill(0)
   if(checksum!==code.slice(44))return say('Code mismatch. Check the letters and numbers. No pairing files created.')
   const pair=await pairCredentials(code.slice(0,43))
   $('#code').value=''
   say('Checking your private LIFE Sync folder…')
   const ids=await prepare(auth,pair.marker)
   await tx('identity',{...pair,...ids})
   identity=await tx('identity')
   secret=identity.key
   $('#field').hidden=true
  }
  for(let i=0;i<24;i++){
   if(await retrieve())return
   await new Promise(resolve=>setTimeout(resolve,5000))
  }
  say('Waiting for PC confirmation. Tap again to check.')
 }catch(e){say('Could not finish pairing. Check the code, Drive account and PC. Your saved data is unchanged.')}
 finally{busy=false;btn.disabled=false}
}
async function start(){
 if(window.top!==window)return
 if(!matchMedia('(display-mode: standalone)').matches&&!navigator.standalone){say('Use Share → Add to Home Screen. Open as Web App.');return}
 db=await new Promise((ok,no)=>{let r=indexedDB.open('life-paired-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('life');r.onsuccess=()=>ok(r.result);r.onerror=no})
 identity=await tx('identity')
 loadGoogle();addEventListener('online',loadGoogle)
 if(identity){secret=identity.key;if(await openLibrary())return}
 $('#intro').textContent=identity?'Finish downloading your encrypted library.':'Use the pairing code from LIFE on your PC. Keep it private.'
 $('#field').hidden=!!identity
 $('#connect').hidden=false;$('#connect').onclick=begin
 say('Records stay encrypted in transit. No personal files are published.')
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./service.js').catch(()=>{})
navigator.locks.request('life-private-reader',{ifAvailable:true},async lock=>{
 if(!lock)return say('Close the other LIFE window to continue.')
 await start();await new Promise(()=>{})
}).catch(()=>say('Unable to open local storage. Keep your saved data and reopen LIFE.'))

;(()=>{
 let x,y
 document.addEventListener('touchstart',e=>{x=e.touches[0].clientX;y=e.touches[0].clientY},{passive:true,capture:true})
 document.addEventListener('touchmove',e=>{
  if(!e.cancelable||e.defaultPrevented)return
  const path=e.composedPath()
  if(path.some(n=>n.matches?.('canvas,video,[role=slider],input,textarea,[contenteditable=true],.leaflet-container,[data-zoom]')))return
  if(e.touches.length>1){e.preventDefault();return}
  const t=e.touches[0],dx=x-t.clientX,dy=y-t.clientY
  x=t.clientX;y=t.clientY
  if(Math.abs(dx)>=Math.abs(dy))return
  for(const n of path){
   if(n.nodeType!==1)continue
   const max=n.scrollHeight-n.clientHeight
   if(max>0&&(n===document.scrollingElement||/auto|scroll|overlay/.test(getComputedStyle(n).overflowY))&&(dy<0?n.scrollTop>0:n.scrollTop<max-.5))return
  }
  e.preventDefault()
 },{passive:false})
})()
