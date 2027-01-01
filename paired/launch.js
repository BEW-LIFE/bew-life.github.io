'use strict';
const enc=new TextEncoder(),dec=new TextDecoder()
async function openPackage(slot,bytes,key){
 const compressed=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:enc.encode('suite-v1/'+slot)},key,bytes.slice(12))
 const pack=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
 if(pack.slot!==slot||!pack.files['index.html'])throw Error('Package mismatch')
 return pack.files
}
function child(assets,initial,anchor,temporary){
 const send=(type,detail={})=>parent.postMessage({type,...detail},'*')
 addEventListener('message',e=>{
  if(e.source!==parent||e.data?.type!=='prepareExit')return
  try{
   document.activeElement?.blur()
   if(typeof window.flushDraft==='function'&&window.flushDraft()===false)throw Error()
   send('exitReady',{seq:e.data.seq,ok:true})
  }catch{send('exitReady',{seq:e.data.seq,ok:false})}
 })
 window.__anchor=anchor
 window.__assets=assets

 function storage(initialValues,persistent){
  const values=new Map(Object.entries(initialValues))
  const api={
   getItem(k){return values.get(String(k))??null},
   setItem(k,v){
    k=String(k);v=String(v)
    if(values.get(k)===v)return
    values.set(k,v)
    if(persistent)send('write',{k,v})
   },
   removeItem(k){
    k=String(k)
    if(values.delete(k)&&persistent)send('write',{k,v:null})
   },
   clear(){for(const k of values.keys())api.removeItem(k)},
   key(i){return [...values.keys()][Number(i)>>>0]??null},
   get length(){return values.size}
  }
  const view=new Proxy(Object.create(api),{
   has:(t,k)=>Reflect.has(t,k)||values.has(k),
   get:(t,k)=>Reflect.has(t,k)?Reflect.get(t,k):values.get(k),
   set:(t,k,v)=>{if(typeof k!=='string')return false;api.setItem(k,v);return true},
   deleteProperty:(t,k)=>{if(typeof k==='string')api.removeItem(k);return true},
   ownKeys:()=>[...values.keys()],
   getOwnPropertyDescriptor:(t,k)=>values.has(k)?{value:values.get(k),configurable:true,enumerable:true,writable:true}:undefined,
   preventExtensions:()=>false,
   defineProperty:(t,k,d)=>{if(typeof k!=='string'||!Object.hasOwn(d,'value')||!d.configurable)return false;api.setItem(k,d.value);return true}
  })
  return {view,snapshot:()=>Object.fromEntries(values)}
 }
 const local=storage(initial,true),session=storage(temporary||{},false)
 Object.defineProperty(window,'localStorage',{value:local.view})
 Object.defineProperty(window,'sessionStorage',{value:session.view})
 Object.defineProperty(window,'__suiteReload',{value:()=>send('suiteReload',{state:local.snapshot(),session:session.snapshot()})})
 const original=window.fetch.bind(window)
 window.fetch=async url=>{
  let name=String(url).replace(/^\.\//,'').split(/[?#]/)[0],asset=Object.hasOwn(assets,name)?assets[name]:url
  if(typeof asset!=='string'||!asset.startsWith('data:'))throw Error('External request unavailable')
  return original(asset)
 }
 addEventListener('error',e=>send('fault',{name:e.error?.name||'Resource',line:e.lineno}),true)
 addEventListener('unhandledrejection',e=>send('fault',{name:e.reason?.name||'Rejected'}))
 addEventListener('click',e=>{let a=e.target.closest?.('a[href]');if(!a)return;let href=a.getAttribute('href');if(href.startsWith('#'))return;e.preventDefault();if(Object.hasOwn(assets,href)&&href.endsWith('.html'))send('page',{file:href})},true)
 addEventListener('load',()=>send('loaded',{nodes:document.body?.childElementCount||0,controls:document.querySelectorAll('button,input,canvas,svg,a').length,overflow:document.documentElement.scrollWidth-innerWidth}))
}
function chipRenderer(){
 const surface=document.createElement('canvas')
 let gpu,flat,checked=false,previous='',lastLeaves=null,hadMotion=false
 try{gpu=new THREE.WebGLRenderer({antialias:true})}catch{}
 function fallback(){
  if(flat)return
  flat=document.createElement('canvas')
  flat.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:0'
  canvas.after(flat)
  document.getElementById('hud').style.zIndex=2
  document.getElementById('tip').style.zIndex=2
 }
 const canvas=gpu?gpu.domElement:surface
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback()})
 function paint(camera){
  camera.updateMatrixWorld()
  const key=camKey()+':'+lastBuild+':'+innerWidth+':'+innerHeight
  if(previous===key&&!flying.length&&!hadMotion&&lastLeaves===leaves.length)return
  previous=key;lastLeaves=leaves.length;hadMotion=!!flying.length
  const w=innerWidth,h=innerHeight,d=Math.min(2,devicePixelRatio)
  if(flat.width!==Math.floor(w*d)||flat.height!==Math.floor(h*d)){flat.width=w*d;flat.height=h*d}
  const ctx=flat.getContext('2d')
  ctx.setTransform(d,0,0,d,0,0)
  ctx.fillStyle='#9fd3ff';ctx.fillRect(0,0,w,h)
  const horizon=h/2-Math.tan(pitch)*h/(2*Math.tan(camera.fov*Math.PI/360))
  ctx.fillStyle='#6b8f4e';ctx.fillRect(0,horizon,w,h-horizon)
  const items=[],pos=new THREE.Vector3(),mat=new THREE.Matrix4()
  for(let i=0;i<inst.count;i++){
   inst.getMatrixAt(i,mat);pos.setFromMatrixPosition(mat)
   items.push([pos.distanceToSquared(camera.position),i])
  }
  for(const m of flying){m.updateMatrix();items.push([m.position.distanceToSquared(camera.position),m])}
  const color=new THREE.Color(),inv=new THREE.Matrix4(),eye=new THREE.Vector3()
  for(const [,i] of items.sort((a,b)=>b[0]-a[0])){
   if(typeof i==='number'){inst.getMatrixAt(i,mat);color.copy(palette[hash(...leaves[i])%palette.length])}
   else{mat.copy(i.matrix);color.copy(i.material.color)}
   eye.copy(camera.position).applyMatrix4(inv.copy(mat).invert())
   const pts=[]
   for(let j=0;j<8;j++){
    pos.set((j&1)-.5,((j>>1)&1)-.5,((j>>2)&1)-.5).applyMatrix4(mat).project(camera)
    pts.push([(1+pos.x)*w/2,(1-pos.y)*h/2,pos.z])
   }
   if(pts.some(p=>p[2]>1||p[2]<-1))continue
   for(const [axis,bit,a,b] of [['x',1,2,4],['y',2,1,4],['z',4,1,2]]){
    if(Math.abs(eye[axis])<=.5)continue
    const start=eye[axis]>0?bit:0
    ctx.fillStyle=color.clone().multiplyScalar(axis==='y'?1.28:start?(axis==='x'?.91:1.03):.66).getStyle()
    ctx.beginPath()
    for(const j of [start,start+a,start+a+b,start+b])ctx.lineTo(pts[j][0],pts[j][1])
    ctx.closePath();ctx.fill()
   }
  }
 }
 return {domElement:canvas,setPixelRatio(d){gpu?.setPixelRatio(d)},setSize(w,h){
  if(gpu)gpu.setSize(w,h)
  else{canvas.width=w;canvas.height=h}
 },render(scene,camera){
  if(!innerWidth||!innerHeight)return
  if(!flat&&gpu)try{
   gpu.render(scene,camera)
   if(!checked){
    const gl=gpu.getContext(),p=new Uint8Array(4)
    for(const x of [.15,.5,.78]){
     gl.readPixels(Math.floor(gl.drawingBufferWidth*x),Math.floor(gl.drawingBufferHeight*.52),1,1,gl.RGBA,gl.UNSIGNED_BYTE,p)
     if(p[0]>p[1]&&p[1]>p[2]){checked=true;break}
    }
    if(!checked)fallback()
   }
  }catch{fallback()}
  if(!gpu)fallback()
  if(flat)paint(camera)
 }}
}

function mount(host,assets,state,anchor='',file='index.html'){
 if(!Object.hasOwn(assets,file)||!file.endsWith('.html'))throw Error('Missing screen')
 let html=dec.decode(Uint8Array.from(atob(assets[file].split(',')[1]),c=>c.charCodeAt(0)))
 if(assets['three.min.js']&&html.includes('function chipLeaf(')){
  html=html.replace('new THREE.WebGLRenderer({ antialias: true })',()=> '('+chipRenderer.toString()+')()')
   .replace('ui(); requestAnimationFrame(loop);','ui(); loop(performance.now());')
   .replace('function resize() {','function resize() { if(!innerWidth||!innerHeight)return;')
 }
 const policy="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; media-src data: blob:; frame-src about:; connect-src data:; base-uri 'none'; form-action 'none'; object-src 'none'"
 const headEnd=html.search(/<\/head>|<body\b/i)
 const first=headEnd<0?html.length:headEnd
 html=html.slice(0,first).replace(/<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/gi,'').replace(/<link\b[^>]*>/gi,'')+html.slice(first)
 html=html.replace(/<script[^>]+src=["']offline\.js["'][^>]*><\/script>/gi,'')
 .replace(/(<script\b[^>]*?src=["'])([^"']+)(["'])/gi,(s,l,f,r)=>Object.hasOwn(assets,f)?l+assets[f]+r:s)
 .replace(/url\(['"]?([a-z0-9_-]+\.ttf)['"]?\)/gi,(s,f)=>Object.hasOwn(assets,f)?'url('+assets[f]+')':s)
 .replace("location.assign(c.name+'.html')","parent.postMessage({type:'page',file:c.name+'.html'},'*')")

 if(html.includes('name="life-app" content="7"')){
  html=html.replace("function add(list) { [...list].forEach(f => { if (!files.some(g => g.name === f.name && g.size === f.size)) files.push(f); }); show(); }",retainFiles.toString().replace("function retainFiles(","function add("))
 }
 if(html.includes('name="life-app" content="33"')&&html.includes("Path=o=>{let e=box('div',o)")){
  html=html.replace(/Path=o=>\{let e=box\('div',o\).*?return e\},Link=/,'Path='+waterArc.toString()+',Link=')
   .replace("if(o.hidden)e.style.visibility='hidden'","if(o.hidden)e.hidden=true;if(o.action==='undo')e.setAttribute('aria-label','Undo last glass')")
   .replace('font:16px \'Segoe UI\'','font:16px ui-rounded,-apple-system,system-ui,sans-serif')
   .replace("draw();setInterval(draw,60000);onfocus=draw","draw();setInterval(draw,60000);onfocus=draw;addEventListener('load',draw,{once:true});matchMedia('(prefers-color-scheme:dark)').addEventListener('change',draw)")
   .replace('</style>',"body{-webkit-text-size-adjust:100%;font-variant-numeric:tabular-nums}button[hidden]{display:none!important}button[data-act]{min-height:44px;min-width:44px}button[data-act=undo]>span{border:1px solid currentColor;border-radius:50%}button[data-act=add]>span{min-height:44px}main{padding-block:8px}svg{display:block}</style>")
 }
 const csv=html.includes("sessionStorage.setItem('csvviewer-restore'")&&html.includes('location.reload();')
 if(csv)html=html.replace('location.reload();','window.__suiteReload();')
 const render=(state,temporary)=>{
  const values=JSON.stringify(JSON.stringify([assets,state,anchor,temporary])).replaceAll('<','\\u003c')
  const setup='<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'"><script>('+child.toString()+')(...JSON.parse('+values+'))</script>'
  return '<!doctype html><html><head>'+setup+html.replace(/^[\s\S]*?<html\b[^>]*>/i,'').replace(/^\s*<head[^>]*>/i,'')
 }
 const frame=document.createElement('iframe')
 frame.setAttribute('sandbox',assets['index.html']&&file==='index.html'&&html.includes('name="life-app" content="7"')?'allow-scripts allow-downloads':'allow-scripts')
 frame.style='border:0;width:100%;height:100%;display:block'

 host.__suiteReloadCleanup?.()
 if(csv){
  const channel=new AbortController()
  host.__suiteReloadCleanup=()=>channel.abort()
  const ok=obj=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.values(obj).every(v=>typeof v==='string')
  addEventListener('message',e=>{
   if(!frame.isConnected||frame.inert||e.origin!=='null'||e.source!==frame.contentWindow||e.data?.type!=='suiteReload')return
   if(ok(e.data.state)&&ok(e.data.session))frame.srcdoc=render(e.data.state,e.data.session)
  },{signal:channel.signal})
 }
 frame.srcdoc=render(state,{})
 host.replaceChildren(frame)
 return frame
}
function retainFiles(list){
 const used=new Set(files.map(f=>f.name.toLowerCase()))
 for(const f of list){
  const dot=f.name.lastIndexOf('.'),stem=dot>0?f.name.slice(0,dot):f.name,ext=dot>0?f.name.slice(dot):''
  let name=f.name,i=1
  while(used.has(name.toLowerCase()))name=stem+' ('+(++i)+')'+ext
  used.add(name.toLowerCase())
  files.push(name===f.name?f:new File([f],name,{type:f.type,lastModified:f.lastModified}))
  if(name!==f.name)say('Additional file kept as '+name)
 }
 show()
}

function waterArc(o){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),ring=document.createElementNS(ns,'circle')
 const d=o.width,r=(d-o.lineWidth)/2
 svg.setAttribute('viewBox','0 0 '+d+' '+d)
 svg.setAttribute('width',d);svg.setAttribute('height',d);svg.setAttribute('aria-hidden','true')
 for(const [key,v] of Object.entries({cx:d/2,cy:d/2,r,fill:'none',stroke:col(o.stroke),'stroke-width':o.lineWidth,'stroke-linecap':o.lineCap||'butt',transform:'rotate(-90 '+d/2+' '+d/2+')'}))ring.setAttribute(key,v)
 if(o.trim&&o.trim[1]<1)ring.setAttribute('stroke-dasharray',(2*Math.PI*r*o.trim[1])+' '+(2*Math.PI*r))
 svg.append(ring)
 return svg
}


'use strict'
function packageRequest(slot,parts){
 if(!/^(?:[0-9]|[12][0-9]|3[0-6])$/.test(slot)||['9','11','15','16','25'].includes(slot))throw Error('Unknown app')
 const i=parts.length
 if(i>9||i&&parts[0].slot!==slot||i&&i>=parts[0].count)throw Error('Invalid request')
 return {known:{['suite/'+slot+'/'+i]:i?parts[0].version:''},changes:[]}
}
async function acceptPart(slot,parts,result){
 packageRequest(slot,parts)
 const p=result.package,first=parts[0]||p
 if(!p||p.slot!==slot||p.part!==parts.length||!Number.isInteger(p.count)||p.count<1||p.count>10||p.count!==first.count||p.version!==first.version||p.digest!==first.digest||![p.digest,p.version].every(s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)))throw Error('Wrong package')
 const bytes=Uint8Array.from(atob(p.body),c=>c.charCodeAt(0))
 if(!bytes.length||bytes.length>4194304||p.part+1<p.count&&bytes.length!==4194304)throw Error('Invalid chunk')
 const next=[...parts,{slot,version:p.version,digest:p.digest,count:p.count,bytes}]
 if(next.length!==p.count)return {parts:next}
 const raw=await new Blob(next.map(x=>x.bytes)).arrayBuffer()
 const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('')
 if(id!==p.digest)throw Error('Transfer failed integrity check')
 const pack=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
 if(pack.slot!==slot||typeof pack.files?.['index.html']!=='string')throw Error('Wrong app')
 return {parts:[],files:pack.files}
}

// Persist only authenticated ciphertext. Replace a previous installation only after all chunks verify.
function installChannel({slot,key,folderId,authorizedFetch,read,commit,locks=navigator.locks}){
 packageRequest(slot,[])
 const tag=enc.encode('suite-local-v1/'+folderId+'/'+slot)
 const protect=async data=>{
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:tag},key,enc.encode(JSON.stringify(data)))
  return {iv,bytes}
 }
 const unpack=async data=>JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:data.iv,additionalData:tag},key,data.bytes)))
 async function recover(list){
  let value={parts:[]}
  for(const item of list){
   if(value.files)throw Error('Extra chunk')
   value=await acceptPart(slot,value.parts,await unpack(item))
  }
  return value
 }
 const wire=exchange({key,folderId,authorizedFetch,reserveReply:true,locks,
  load:async()=>(await read()).job,
  save:async job=>{const prev=await read();if(prev.job&&prev.job.id!==job.id)throw Error('Busy');await commit(prev,{...prev,job})},
  apply:async(result,job)=>{
   const before=await read()
   if(before.job?.id!==job.id)throw Error('Wrong job')
   const list=[...(before.waiting||[]),await protect(result)]
   const next=await recover(list)
   if(next.files)await commit(before,{job:null,waiting:[],installed:list})
   else await commit(before,{...before,job:null,waiting:list})
  }})
 return {
  open:async()=>{const x=await recover((await read()).installed||[]);if(!x.files)throw Error('Not installed');return x.files},
  restartDownload:()=>locks.request('suite-download-'+slot,async()=>{
   const before=await read()
   await commit(before,{installed:before.installed||null,job:null,waiting:[],updating:true})
  }),
  step:()=>locks.request('suite-download-'+slot,async()=>{
   const snapshot=await read()
   if(snapshot.installed&&!snapshot.updating&&!snapshot.job&&!snapshot.waiting?.length)return 'installed'
   if(!snapshot.job){
    const x=await recover(snapshot.waiting||[])
    await wire.queue(packageRequest(slot,x.parts))
   }
   const status=await wire.refresh()
   const after=await read();return after.installed&&!after.updating?'installed':status
  })
 }
}
function durableSlot(db,slot){
 const name='p'+slot
 return {
  read:()=>new Promise((ok,no)=>{
   const q=db.transaction('packages').objectStore('packages').get(name)
   q.onsuccess=()=>ok(q.result||{revision:0});q.onerror=()=>no(q.error)
  }),
  commit:(before,next)=>new Promise((ok,no)=>{
   const tx=db.transaction('packages','readwrite'),s=tx.objectStore('packages'),q=s.get(name)
   tx.onabort=()=>no(tx.error||Error('Concurrent edit'));tx.oncomplete=()=>ok()
   q.onsuccess=()=>{
    if((q.result?.revision||0)!==before.revision){tx.abort();return}
    s.put({...next,revision:before.revision+1},name)
   }
  })
 }
}

const appNames={
  "0": "Design",
  "1": "Chip Block",
  "10": "Index",
  "12": "Timeline",
  "13": "Photo Frame",
  "14": "Ocean",
  "17": "Records Calendar",
  "18": "Roulette",
  "19": "Elevation",
  "2": "Courses",
  "20": "Sheets",
  "21": "Chat",
  "22": "Transcript Calendar",
  "23": "Timestamps",
  "24": "Music",
  "26": "Activity",
  "27": "Day Timeline",
  "28": "My Day",
  "29": "Training",
  "3": "CSV Viewer",
  "30": "Daily Art",
  "31": "Fun Fact",
  "32": "Legs + Core",
  "33": "Water Tracker",
  "34": "Whiteboard",
  "35": "Word of the Day",
  "36": "Workouts",
  "4": "Displays",
  "5": "Docs",
  "6": "Clone",
  "7": "File Splitter",
  "8": "Plans"
}
const driveFiles='https://www.googleapis.com/drive/v3/files'
const folderType='application/vnd.google-apps.folder'
const folderFields='id,name,mimeType,shared,ownedByMe,trashed,appProperties'
const folderCreate=driveFiles+'?fields='+encodeURIComponent(folderFields)
const localAppName=()=>document.querySelector('link[rel="manifest"]').getAttribute('href')==='./a'+single+'.webmanifest'?appNames[single]:null
function ownName(){
 const label=localAppName()
 if(!label||!/^[A-Za-z0-9 +]+$/.test(label))throw Error('Invalid app')
 return 'BEW - '+label+' - '+single
}
function ownQuery(){
 return "'root' in parents and trashed = false and name = '"+ownName()+"' and mimeType = '"+folderType+"'"
}
function properties(){
 return {name:ownName(),mimeType:folderType,appProperties:{bewApp:single,bewSync:'v1'}}
}
function verifyOwn(f,pin){
 if(!f||!/^[\w-]+$/.test(f.id||'')||f.name!==ownName()||f.mimeType!==folderType||f.shared!==false||f.ownedByMe!==true||f.trashed!==false||
 f.appProperties?.bewApp!==single||f.appProperties?.bewSync!=='v1'||(pin&&pin!==f.id))throw Error('Unverified private app folder')
 return f.id
}
const accountQuery=()=>"'root' in parents and trashed = false and name = 'LIFE Sync' and mimeType = '"+folderType+"'"
async function resolveOwn(api,pin,oldID){
 if(!pin){
  const params=new URLSearchParams({q:accountQuery(),spaces:'drive',fields:'nextPageToken,incompleteSearch,files('+folderFields+')'})
  const r=await api(driveFiles+'?'+params,{signal:AbortSignal.timeout(25000)})
  if(!r.ok)throw Error('Cannot check account')
  const page=await r.json(),root=page.files?.[0]
  if(page.nextPageToken||page.incompleteSearch||!Array.isArray(page.files)||page.files.length!==1||!root?.id||root.name!=='LIFE Sync'||root.mimeType!==folderType||root.trashed!==false||root.shared!==false||root.ownedByMe!==true||root.appProperties?.lifeProbe!=='v1'||(oldID&&root.id!==oldID))throw Error('Wrong Drive account')
 }
 const list=async()=>{
  const q=new URLSearchParams({q:ownQuery(),spaces:'drive',fields:'nextPageToken,incompleteSearch,files('+folderFields+')'})
  const response=await api(driveFiles+'?'+q,{signal:AbortSignal.timeout(25000)})
  if(!response.ok)throw Error('Drive unavailable')
  const page=await response.json()
  if(page.nextPageToken||page.incompleteSearch||!Array.isArray(page.files)||page.files.length>1)throw Error('Ambiguous app folder')
  return page.files[0]
 }
 const existing=await list()
 if(existing||pin)return verifyOwn(existing,pin)
 const r=await api(folderCreate,{method:'POST',body:JSON.stringify(properties()),signal:AbortSignal.timeout(25000)})
 if(!r.ok)throw Error('Cannot create private folder')
 const id=verifyOwn(await r.json())
 return verifyOwn(await list(),id)
}
async function connectFolder(identity){
 const saved=await database('life-single-v1-'+single,true)
 try{
  const io=durableSlot(saved,'connection'),record=await io.read()
  if(record.session!==identity.session||record.folderId!==identity.folderId)throw Error('Connection changed')
  const pin=record.driveId||null
  const driveId=await resolveOwn(auth.authorizedFetch,pin,record.folderId)
  if(!pin)await io.commit(record,{...record,driveId})
  identity.driveId=driveId
 }finally{saved.close()}
}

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
 const oldFolder=folderId
 const locked=fn=>locks.request('app-drive-'+single,fn)
 const get=async url=>{
   const r=await authorizedFetch(url,{cache:'no-store',signal:AbortSignal.timeout(30000)})
   if(!r.ok)throw Error('Drive unavailable '+r.status)
   return r
 }
 const queue=payload=>locked(async()=>{
   if(await load())throw Error('Keep newer drafts until previous reply arrives')
   const id=crypto.randomUUID(),bytes=await seal(key,{id,payload})
   if(bytes.length>33554432)throw Error('Request too large')
   if(!safe(identity?.driveId))throw Error('App folder required')
   await save({id,bytes,folderId:identity.driveId})
   return id
 })
 const refresh=()=>locked(async()=>{
   let job=await load()
   if(!job)return 'idle'
   if(!safe(identity?.driveId)||!safe(job.id))throw Error('App folder required')
   if(job.folderId!==identity.driveId){
    if(job.folderId!==oldFolder||!safe(oldFolder))throw Error('Wrong folder')
    if(!job.sent){
     if(job.remote){
      if(!safe(job.remote)||!job.reserved||!safe(job.replyId))throw Error('Check original request')
      const previous=await authorizedFetch(base+'/'+job.remote+'?alt=media',{cache:'no-store',signal:AbortSignal.timeout(30000)})
      if(previous.ok){
       if(await hash(await previous.arrayBuffer())!==await hash(job.bytes))throw Error('Previous request changed')
       job={...job,sent:true}
      }else if(previous.status!==404)throw Error('Cannot check previous delivery')
     }
     if(!job.sent)job={id:job.id,bytes:job.bytes,folderId:identity.driveId}
     await save(job)
    }
   }
   const folderId=job.folderId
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
      (/^'[\w-]+' in parents and trashed = false(?: and name = '(?:[\w-]+\.lifereply)')?$/.test(url.searchParams.get('q')) ||
       [ownQuery(),accountQuery()].includes(url.searchParams.get('q')))
    const create=method==='POST'&&input===folderCreate&&body===JSON.stringify(properties())
    const media = /^\/drive\/v3\/files\/[\w-]+$/.test(url.pathname) && url.search === '?alt=media'
    const generate = url.pathname === '/drive/v3/files/generateIds' && url.search === '?count=1&space=drive'
    const upload = url.pathname === '/upload/drive/v3/files' && url.search === '?uploadType=multipart&fields=id' &&
      method === 'POST' && body instanceof Blob && /^multipart\/related; boundary=[\w-]{1,70}$/.test(body.type)
    const read = method === 'GET' && body === undefined && (list || media || generate)
    if (url.origin !== 'https://www.googleapis.com' || url.username || url.password || url.hash ||
        keys.length !== new Set(keys).size || !(read || upload || create))
      throw new Error('Unsupported Drive request')
    if (!isConnected()) return new Response(null,{status:401})
    const current = token
    const response = await env.fetch(url.href, {
      method, body, signal, redirect:'error', credentials:'omit', cache:'no-store',
      referrerPolicy:'no-referrer', headers:{...(create?{'Content-Type':'application/json'}:{}),Authorization:'Bearer ' + current}
    })
    if (token !== current || !isConnected()) return new Response(null,{status:401})
    if (response.status === 401) disconnect()
    return response
  }
  return {connect,disconnect,authorizedFetch,isConnected}
}

return {createDriveAuth}})();

const auth=createDriveAuth({clientId:'864870917649-c434hham1e8egakuv26jbij1jvae0rel.apps.googleusercontent.com'})
const byId=id=>document.getElementById(id)
const host=byId('host'),drive=byId('drive'),retry=byId('retry'),back=byId('back'),edits=byId('edits')
const say=text=>byId('status').textContent=text
function database(name,create){
 return new Promise((ok,no)=>{
  const q=indexedDB.open(name)
  q.onupgradeneeded=()=>{if(create)q.result.createObjectStore('packages');else q.transaction.abort()}
  q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);q.onblocked=()=>no(Error('Unavailable'))
 })
}
// State and pending exchange share one IndexedDB record. Never hold the edit lock across network I/O.
async function loadState(db,identity,slot,options={}){
 packageRequest(slot,[])
 const csv=slot==='3'
 const shared=k=>!csv||/^csvviewer-(files-v1|dark|hand|light-on|sketch-color|sketch-size|book-mode)$/.test(k)
 const project=o=>Object.fromEntries(Object.entries(o).filter(([k])=>shared(k)))
 const io=options.io||durableSlot(db,legacyMode||'state-'+slot)
 const locks=options.locks||navigator.locks
 const {key,folderId}=identity
 const tag=folderId+'/'+slot
 const cipher=(name,iv)=>({name:'AES-GCM',iv,additionalData:enc.encode(name+tag)})
 const decrypt=async(name,iv,body)=>JSON.parse(dec.decode(await crypto.subtle.decrypt(cipher(name,iv),key,body)))
 const valid=s=>s&&typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).every(k=>k.length<=2048&&typeof s[k]==='string')
 const equal=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k])
 const revision=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
 const lock=fn=>locks.request('suite-edit-'+slot,fn)
 async function read(){
  const row=await io.read()
  let data
  if(legacyMode&&!row.body)throw Error('Missing recovery copy')
  if(row.format===2){
   data=await decrypt('suite-state-v2/',row.iv,row.body)
   if(data.revision!==row.revision)throw Error('Wrong state revision')
   if(data.job)data.job.bytes=Uint8Array.from(atob(data.job.bytes),c=>c.charCodeAt(0))
  }else{
   if(row.format||row.revision&&!row.body)throw Error('Unknown state format')
   const state=row.body?await decrypt('suite-state-v1/',row.iv,row.body):{}
   data={state,dirty:!!row.body,base:'',generation:0}
  }
  if(!valid(data.state))throw Error('Invalid state')
  data.state=Object.assign(Object.create(null),data.state)
  return {row,data}
 }
 async function commit({row,data}){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  let job=null
  if(data.job){
   const parts=[]
   for(let i=0;i<data.job.bytes.length;i+=24576)parts.push(btoa(String.fromCharCode(...data.job.bytes.subarray(i,i+24576))))
   job={...data.job,bytes:parts.join('')}
  }
  const body=await crypto.subtle.encrypt(cipher('suite-state-v2/',iv),key,enc.encode(JSON.stringify({...data,job,revision:row.revision+1})))
  await io.commit(row,{format:2,iv,body})
 }
 async function packageVersion(){
  const item=(await durableSlot(db,slot).read()).installed?.[0]
  const {package:p}=await decrypt('suite-local-v1/',item.iv,item.bytes)
  if(p.slot!==slot||p.part!==0||!revision(p.version))throw Error('Wrong installation')
  return p.version
 }
 async function reviewInitial(accept=false){
  return lock(async()=>{
   const entry=await read(),d=entry.data,c=d.conflict,k='csvviewer-files-v1'
   if(!csv||d.base||!d.bootstrapped||d.job||!c||!revision(c.revision)||!equal(state,d.state)||d.state['csvviewer-files-idb']==='1')return false
   const remote=project(c.state)
   if(!remote[k])return false
   let a,b
   try{a=JSON.parse(remote[k]);b=JSON.parse(d.state[k]??'{}')}catch{return false}
   if(!valid(a)||!valid(b)||Object.keys(b).some(n=>!Object.hasOwn(a,n)||a[n]!==b[n]))return false
   if(!accept)return true
   d.firstSyncBackup={conflict:c,phone:d.state,at:Date.now()}
   const device=Object.fromEntries(Object.entries(d.state).filter(([n])=>!shared(n)))
   d.state={...device,...remote}
   d.base=c.revision;d.dirty=false;delete d.conflict
   await commit(entry)
   return true
  })
 }
 const initial=(await read()).data,state=initial.state,workout=initial.workout
 const status=async()=>{
  const {data:d}=await read()
  return d.conflict?'conflict':JSON.stringify(d.workout)!==JSON.stringify(workout)||!equal(state,d.state)?'reopen':d.job?'waiting for PC':d.dirty?'pending':'current'
 }
 async function write(k,v){
  if(typeof k!=='string'||k.length>2048||v!==null&&typeof v!=='string')throw Error('Invalid edit')
  return lock(async()=>{
   const entry=await read(),d=entry.data
   if(!equal(state,d.state))throw Error('Reopen app before editing')
   if(v===null)delete d.state[k];else d.state[k]=v
   if(equal(state,d.state))return false
   if(shared(k)){d.generation++;d.dirty=true}
   await commit(entry)
   if(v===null)delete state[k];else state[k]=v
   return shared(k)
  })
 }
 async function step(){
  return locks.request('suite-sync-'+slot,async()=>{
   const version=await (options.version||packageVersion)()
   if(!revision(version))throw Error('Missing app version')
   let workoutPending=false;const {data:start}=await read()
   if(start.conflict)return 'conflict'
   if(start.version&&start.version!==version)throw Error('App version changed')
   if(csv&&!start.base&&!start.bootstrapped&&!start.job)start.dirty=false
   if(csv&&start.state['csvviewer-files-idb']==='1')throw Error('File store is incomplete')
   const name='suite/'+slot+'/state/'+version+(slot==='3'&&!start.dirty?'/files/'+(start.history&&revision(start.historyTag)?start.historyTag:'new'):'')
   let outcome,windows=false
   const wire=exchange({key,folderId,authorizedFetch:options.authorizedFetch||auth.authorizedFetch,locks,reserveReply:true,
    load:async()=>(await read()).data.job,
    save:job=>lock(async()=>{
     const entry=await read(),d=entry.data
     if(d.job&&d.job.id!==job.id)throw Error('Concurrent transfer')
     if(!d.job){
      if(d.base!==start.base||d.conflict)throw Error('Changed base')
      d.sentGeneration=start.generation;d.sentChange=start.dirty;d.version=version
     }
     d.job=job
     await commit(entry)
    }),
    apply:(result,job)=>lock(async()=>{
     const entry=await read(),d=entry.data
     const p=result.appState; if(p?.workoutPending)workoutPending=true
     if(p?.unchanged===true){
      if(slot!=='3'||d.sentChange||!d.base||d.base!==p.revision||p.status!=='current'||p.state!==undefined)throw Error('Invalid unchanged response')
      p.state=d.state
     }
     if(slot==='3'&&p?.history&&revision(p.historyTag)){
      d.history=p.history;d.historyTag=p.historyTag
     }
     if(d.job?.id!==job.id||d.version!==version||p?.slot!==slot||p.version!==version||
        !valid(p.state)||!(revision(p.revision)||p.revision===''&&!Object.keys(p.state).length)||
        !['current','saved','conflict'].includes(p.status)||!d.sentChange&&p.status!=='current')throw Error('Invalid state reply')
     if(['4','32'].includes(slot)&&p.status!=='conflict'&&!d.conflict&&p.workout?.v===1)d.workout=p.workout
     if(csv){
      const device=Object.fromEntries(Object.entries(d.state).filter(([k])=>!shared(k)))
      p.state={...device,...project(p.state)}
      if(!d.base&&!d.bootstrapped&&!d.sentChange){
       d.bootstrapped=true
       const local=project(d.state),merged={...p.state}
       let overlaps=false
       for(const [key,value] of Object.entries(local)){
        if(!Object.hasOwn(merged,key)||merged[key]===value){merged[key]=value;continue}
        if(key!=='csvviewer-files-v1'){overlaps=true;break}
        const a=JSON.parse(merged[key]),b=JSON.parse(value)
        if(!valid(a)||!valid(b)||Object.keys(b).some(k=>Object.hasOwn(a,k)&&a[k]!==b[k])){overlaps=true;break}
        if(Object.keys(b).some(k=>!Object.hasOwn(a,k)))merged[key]=JSON.stringify({...a,...b})
       }
       if(overlaps){
        d.conflict={state:p.state,revision:p.revision,local:d.state};d.dirty=true
       }else{
        d.dirty=!equal(merged,p.state);d.state=merged;d.base=p.revision
       }
       d.job=null;outcome=p.status;await commit(entry);return
      }
     }
     const newer=d.generation!==d.sentGeneration
     const same=equal(d.state,p.state)
     if(!same&&(p.status==='conflict'||(!d.sentChange&&newer&&p.revision!==d.base))){
      d.conflict={state:p.state,revision:p.revision,local:d.state}
      d.dirty=true
     }else{
      if(d.sentChange&&!newer&&!same)throw Error('Write mismatch')
      if(!newer)d.state=p.state
      d.dirty=newer&&(!same||p.unchanged===true)
      d.base=p.revision
     }
     d.job=null
     windows=["windows","windows-settings","windows-files"].includes(p.target)?p.target:false;outcome=p.status
     await commit(entry)
    })
   })
   if(!start.job){
    const changes=[]
    if(start.dirty){
     const value=JSON.stringify(project(start.state))
     if(enc.encode(value).length>4500000)throw Error('Saved locally. Too large for sync.')
     changes.push({key:name,base:start.base,value})
    }
    await wire.queue({known:{[name]:start.base},changes})
   }
   await wire.refresh()
   const next=await status()
   return next==='current'&&workoutPending?'workout-wait':next==='current'&&windows?windows:next==='current'&&outcome==='saved'?'saved':next
  })
 }
 return {state,workout,write,step,status,reviewInitial,history:async()=> (await read()).data.history}
}

function allowed(current,m,assets){
 if(!m||typeof m!=='object'||m.anchor!==undefined&&(typeof m.anchor!=='string'||m.anchor.length>512))return false
 if(m.type==='page')return ['uber.html','door.html','Biology.html','Foundations.html','Math.html','index.html'].includes(m.file)&&Object.hasOwn(assets,m.file)
 const routes={'3':['10','20'],'10':['3','10','20'],'20':['3','10'],'17':['5']}
 if(m.type!=='open-app'||!routes[current]?.includes(m.slot))return false
 if(m.slot==='5')return typeof m.anchor==='string'&&/^[a-zA-Z0-9_-]{22}$/.test(m.anchor)
 return true
}
let db,identity,current=null,pending=null,working=false,writes=Promise.resolve(),failed=false,trail=[],timer,exiting=false
let stateTimer,checking=false
function scheduleState(delay=400){
 clearTimeout(stateTimer)
 stateTimer=setTimeout(checkState,delay)
}
async function checkState(){
 const target=current
 if(!target?.store||failed||document.hidden)return
 if(legacyMode){edits.textContent='Recovery copy · edits stay on this device';return}
 if(working||checking||exiting){scheduleState(1000);return}
 checking=true
 try{
  await writes
  if(failed||target!==current)return
  const editSeq=target.editSeq;let status=await target.store.status()
  if(status!=='conflict'&&status!=='reopen'){
   if(!navigator.onLine||!auth.isConnected()){
    if(current===target)edits.textContent=(status==='current'?'On device. ':'Changes queued. ')+'Connect to check for PC changes.'
    return
   }
   status=await target.store.step()
  }
  if(current!==target)return
  if(failed)return
  if(target.editSeq!==editSeq&&status!=='conflict'){scheduleState();return}
  if(status==='workout-wait'){edits.textContent='Settings synced. Workout source pending.';scheduleState(60000);return}
  if(status==='reopen'){
   target.frame.inert=true
   edits.textContent='PC changes received. Reopening…'
   if(!pending&&!working&&!exiting)navigate(target.slot,target.anchor,target.file,'refresh')
   else scheduleState(500)
   return
  }
  if(status==='conflict'){await showPaused(target);return}
  edits.textContent=target.workoutError?'Workout view unavailable. Showing original data.':status==='windows-files'?'Windows text files and settings synced. Attachments stay separate.':status==='windows-settings'?'Windows display settings synced. Files and history stay separate.':status==='windows'?'Synced with Windows':status==='saved'||status==='current'?'Synced with PC preview':status==='pending'?'Changes queued':'Waiting for PC'
  if(status==='windows'||status==='windows-settings'||status==='windows-files')scheduleState(120000)
  if(status==='pending'||status==='waiting for PC')scheduleState(status==='pending'?600:10000)
 }catch{
  if(current===target&&!failed){
   edits.textContent='Sync interrupted. Local changes kept. Reconnect or tap Resume.'
   if(auth.isConnected()&&navigator.onLine)scheduleState(30000)
  }
 }finally{checking=false;controls()}
}
addEventListener('online',()=>scheduleState())
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleState()})

function controls(){
 back.hidden=!trail.length
 back.disabled=working||exiting||failed
 drive.hidden=retry.hidden=!db
 drive.disabled=!db||auth.isConnected()||failed||googleLoading||connecting||!navigator.onLine
 drive.textContent=auth.isConnected()?'Connected':!navigator.onLine?'Offline':connecting?'Signing in…':googleLoading?'Loading Google…':googleReady()?'Connect':'Retry Google'
}
function navigate(slot,anchor='',file='index.html',returning=false){
 if(exiting||failed)return
 if(slot!==single){
  if(!['3','5','10','20'].includes(slot))return
  const link=document.createElement('a')
  link.href='./a'+slot+'.html'
  link.textContent='Open '+({'3':'CSV Viewer','5':'Docs','10':'Index','20':'Sheets'})[slot]
  link.addEventListener('click',async e=>{e.preventDefault();if(!working&&!exiting&&!failed&&await flush())location.assign(link.href)})
  byId('status').replaceChildren(link);return
 }
 pending={slot,anchor,file,returning}
 pump()
}
async function flush(){
 const f=current?.frame
 if(!f)return true
 f.inert=true
 const result=await new Promise(ok=>{
  const seq=crypto.randomUUID()
  function finish(v){clearTimeout(t);removeEventListener('message',ack);ok(v)}
  function ack(e){if(e.source===f.contentWindow&&e.origin==='null'&&e.data?.type==='exitReady'&&e.data.seq===seq)finish(e.data.ok===true)}
  const t=setTimeout(()=>finish(false),5000)
  addEventListener('message',ack)
  f.contentWindow.postMessage({type:'prepareExit',seq},'*')
 })
 await writes
 if(!result||failed){f.inert=false;return false}
 return true
}
async function pump(){
 clearTimeout(timer)
 if(!pending||working||failed||document.hidden)return
 working=true;controls()
 const target=pending,{slot,anchor,file}=target
 try{
  let assets=null
  {
   const io=durableSlot(db,slot)
   const channel=installChannel({...identity,slot,...io,authorizedFetch:auth.authorizedFetch})
   const x=await io.read()
   if(target!==pending)return
   if(!x.installed){
    if(!navigator.onLine){say('Offline. Waiting for a connection.');return}
    if(!auth.isConnected()){say('Tap Connect to download this app.');return}
    say('Requesting encrypted app from PC…')
    const result=await channel.step()
    if(identity.confirm&&result!=='installed'){
     const partial=await io.read()
     if(partial.waiting?.length)await identity.confirm()
    }
    if(target!==pending)return
    if(result!=='installed'){
     if(target===pending){
      say('Waiting for PC · '+((await io.read()).waiting||[]).length+' parts verified')
      timer=setTimeout(pump,result==='waiting for PC'?10000:500)
     }
     return
    }
   }
   assets=await adjustMobile(slot,await channel.open());if(identity.confirm)await identity.confirm()
   if(!Object.hasOwn(assets,file))throw Error('Missing page')
  }
  if(target!==pending)return
  exiting=true;controls()
  if(!await flush()){say('Keep this screen open. Could not confirm edits.');return}
  const next={slot,anchor,file,assets}
  next.store=await loadState(db,identity,slot)
  recoveryControls(next)
  let viewAssets=assets
  try{viewAssets=workoutAssets(slot,assets,next.store.workout)}catch{next.workoutError=true}
  next.frame=mount(host,viewAssets,next.store.state,anchor,file)
  say('Opened from this device')
  if(target.returning==='refresh'){}else if(target.returning)trail.pop()
  else if(current&&!(current.slot==='10'&&slot==='10'&&current.file==='index.html'&&anchor&&anchor===current.anchor&&((file==='uber.html'&&anchor.startsWith('uber:'))||(file==='door.html'&&anchor.startsWith('door:')))))trail.push([current.slot,current.anchor,current.file])
  current=next;pending=null;showFileHistory(next)
  edits.textContent=assets?'Checking local changes…':'';scheduleState()
 }catch{
  if(target!==pending)return
  if(current?.frame)current.frame.inert=false
  say(auth.isConnected()?'Transfer or storage check failed. Tap Resume to retry.':'Check local storage or reconnect to Drive.')
 }finally{
  working=false;exiting=false;controls()
  if(pending&&target!==pending)pump()
 }
}
addEventListener('message',e=>{
 const m=e.data
 if(!current?.frame||e.source!==current.frame.contentWindow||e.origin!=='null'||!m||failed)return
 if(m.type==='fault'){say('Control warning: '+(['Resource','SecurityError','QuotaExceededError','TypeError','ReferenceError','SyntaxError','NotAllowedError'].includes(m.name)?m.name:'Script')+(Number.isSafeInteger(m.line)&&m.line>0?' at line '+m.line:''));return}
 if(m.type==='write'&&typeof m.k==='string'&&(m.v===null||typeof m.v==='string')){
  const target=current,store=target.store

  writes=writes.then(async()=>{if(!failed)return store.write(m.k,m.v)}).then(changed=>{
   if(changed&&!failed&&current===target&&!target.paused){target.editSeq=(target.editSeq||0)+1;edits.textContent='Changes queued for PC';scheduleState()}
  }).catch(()=>{failed=true;controls();edits.textContent='Save failed or conflicted. Keep this screen open.'})
  return
 }
 if(exiting||!allowed(current.slot,m,current.assets))return
 navigate(m.type==='page'?current.slot:m.slot,m.anchor||'',m.type==='page'?m.file:'index.html')
})
let googleLoading=false,connecting=false
function googleReady(){return !!window.google?.accounts?.oauth2}
function loadSuiteGoogle(){
 if(!navigator.onLine||googleReady()||googleLoading)return
 const s=document.createElement('script')
 googleLoading=true
 controls()
 let settled=false
 function finish(){
  if(settled)return
  settled=true
  clearTimeout(timer)
  googleLoading=false
  if(!googleReady()){s.remove();say('Google sign-in unavailable. Tap Retry Google when online.')}
  controls()
 }
 const timer=setTimeout(finish,15000)
 s.id='gsi';s.src='https://accounts.google.com/gsi/client'
 s.onload=finish;s.onerror=finish
 document.head.append(s)
}
function refreshSignIn(){
 if(db&&navigator.onLine&&!auth.isConnected()&&!document.hidden)loadSuiteGoogle()
 controls()
}
addEventListener('online',refreshSignIn)
addEventListener('offline',()=>controls())
document.addEventListener('visibilitychange',refreshSignIn)
drive.onclick=async()=>{
 if(connecting||googleLoading||!db||failed||auth.isConnected())return
 if(!googleReady()){loadSuiteGoogle();return}
 connecting=true;controls()
 try{
  await auth.connect()
  try{await connectFolder(identity)}catch{auth.disconnect();say('Cannot verify the private app folder. Check Drive and reconnect.');return}
  say(current||pending?'Connected. Checking for PC changes.':'Connected. Opening app…')
  pump();scheduleState()
 }catch{say('Drive connection cancelled or unavailable.')}
 finally{connecting=false;controls()}
}
retry.onclick=()=>pending?pump():scheduleState(0)
back.onclick=()=>{if(!pending&&trail.length)navigate(...trail.at(-1),true)}
async function startApp(){
 if(window!==top||!window.isSecureContext||!navigator.locks)throw Error('Unsupported')
 if(location.pathname.split('/').pop()!=='a'+single+'.html')throw Error()
 packageRequest(single,[])
 identity=await standaloneIdentity()
 if(!identity.session)throw Error()
 const id=await crypto.subtle.digest('SHA-256',enc.encode(identity.folderId+(identity.session||'')))
 db=await database(('life-single-store-'+single+'-')+Array.from(new Uint8Array(id)).join('-'),true)
 refreshSignIn();say('Checking this device...')
 addEventListener('online',pump)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){controls();pump()}})
 navigate(single)
}
const single=document.body.dataset.start
async function standaloneIdentity(){
 const saved=await database('life-single-v1-'+single,true)
 const io=durableSlot(saved,'connection')
 const existing=await io.read()
 if(existing.key){
  if(existing.key.extractable||existing.key.algorithm?.name!=='AES-GCM'||!/^[\w-]+$/.test(existing.folderId))throw Error('Bad identity')
  if(!existing.session)throw Error('Missing individual session')
  saved.close()
  return existing
 }
 return new Promise(resolve=>{
  say('This app needs its own connection.')
  const panel=host.querySelector('section')
  panel.querySelector('p').textContent='Paste the app code shown by your PC. Keep the code private.'
  const input=document.createElement('input')
  input.spellcheck=false;input.autocapitalize='off';input.type='password';input.autocomplete='off';input.placeholder='App code';input.setAttribute('aria-label','App code')
  input.style.cssText='width:100%;padding:12px;font-size:16px;margin:16px 0'
  const submit=document.createElement('button')
  submit.textContent='Connect this app'
  panel.append(input,submit)
  loadSuiteGoogle()
  let prepared=null,revision=0,busy=false
  input.oninput=async()=>{
   const ticket=++revision
   prepared=null
   if(input.value.trim().length!==52)return
   try{
    const code=input.value.trim()
    if(!/^[a-zA-Z0-9_-]{52}$/.test(code)){say('Check the 52-character app code.');return}
    const raw=Uint8Array.from(atob(code.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',raw.slice(0,33)))
    if(ticket!==revision)return
    if(String(raw[0])!==single||!raw.slice(33).every((v,i)=>hash[i]===v)){say('Wrong app or incomplete code.');return}
    prepared={code,raw,hash}
    say('Code checked. Tap Connect this app.')
   }catch{say('Could not check this code on this device.')}
  }
  submit.onclick=async()=>{
   if(busy)return
   if(!prepared||prepared.code!==input.value.trim()){
    say('Check the 52-character app code.')
    await input.oninput()
    return
   }
   if(!window.google?.accounts?.oauth2){loadSuiteGoogle();say('Wait for Google, then try again.');return}
   const {raw,hash}=prepared
   let problem='Google sign-in did not complete. Tap Connect this app to retry.'
   busy=true;submit.disabled=true;input.disabled=true
   try{
    if(!auth.isConnected())await auth.connect()
    problem='Cannot verify the private app folder. Check Drive and reconnect.'
    const f={id:await resolveOwn(auth.authorizedFetch)}
    const key=await crypto.subtle.importKey('raw',raw.slice(1,33),'AES-GCM',false,['encrypt','decrypt'])
    const pair={key,folderId:f.id,driveId:f.id}
    pair.confirm=async()=>{await io.commit(existing,{key,folderId:f.id,driveId:f.id,session:pair.session});delete pair.confirm;saved.close()};pair.session=Array.from(hash.slice(0,16)).join("-")
    raw.fill(0);input.value='';panel.remove();resolve(pair)
   }catch{say(problem)}
   finally{busy=false;input.disabled=false;submit.disabled=false}
  }
 })
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./service.js').catch(()=>say('Offline installation unavailable.'))


startApp().catch(()=>say('Unable to open this app. Existing data is unchanged.'))

async function showPaused(target){
 const safe=target.slot==='3'&&await target.store.reviewInitial()
 if(current!==target)return
 target.paused=true
 edits.textContent='Both versions kept. Sync paused for review.'
 if(!safe)return
 const action=document.createElement('button')
 action.textContent='Review settings'
 action.onclick=async()=>{
  if(current!==target||working||checking||exiting||failed)return
  if(!confirm('Every saved phone CSV is identical to a Windows copy. Load Windows files and shared settings? Phone-only data stays here. Both previous states remain in local encrypted storage.'))return
  action.disabled=true;exiting=true;controls()
  let ok=false
  try{ok=await flush()&&await target.store.reviewInitial(true)}
  catch{ok=false}
  finally{exiting=false;controls()}
  if(!ok){target.frame.inert=false;action.disabled=false;say('Could not verify both copies. Sync still paused.');return}
  navigate(target.slot,target.anchor,target.file,'refresh')
 }
 edits.append(' ',action)
}

// Keep the history controls outside the untrusted app frame. No network access.
function showFileHistory(next){
 const doc=document
 const triggerId='suite-file-history',panelId=triggerId+'-dialog'
 doc.getElementById(panelId)?.remove()
 doc.getElementById(triggerId)?.remove()
 if(next?.slot!=='3'||typeof next.store?.history!=='function')return
 const bar=doc.querySelector('header')
 if(!bar)return
 function add(parent,tag,text,css){
  const node=doc.createElement(tag)
  if(text!==undefined)node.textContent=text
  if(css)node.style.cssText=css
  parent.append(node)
  return node
 }
 const open=add(bar,'button','History')
 open.type='button';open.id=triggerId
 open.setAttribute('aria-label','History of Windows CSV files')
 open.setAttribute('aria-haspopup','dialog')
 open.onclick=async()=>{
  if(!open.isConnected||doc.getElementById(panelId))return
  const dlg=add(doc.body,'dialog',undefined,'width:min(94vw,48rem);max-width:none;max-height:84dvh;overflow:auto;color:#f8f1e7;background:#102b29;border:1px solid #55746e;border-radius:18px;padding:16px')
  dlg.id=panelId;dlg.setAttribute('aria-labelledby',panelId+'-title')
  const top=add(dlg,'div',undefined,'display:flex;align-items:center;justify-content:space-between;gap:8px')
  add(top,'h2','Windows CSV history','font:24px Georgia;margin:0').id=panelId+'-title'
  const close=add(top,'button','Close')
  close.type='button'
  let seq=0
  dlg.onclose=()=>{seq++;dlg.remove();if(open.isConnected)open.focus()}
  close.onclick=()=>dlg.close()
  add(dlg,'p','Read-only snapshots from your PC. Times are UTC.','margin:12px 0')
  const status=add(dlg,'div','Checking saved history…','font-size:14px;color:#ffda9e')
  status.setAttribute('role','status')
  function picker(label){
   const field=add(dlg,'label',label,'display:grid;gap:4px;margin:12px 0;font-size:14px')
   const select=add(field,'select',undefined,'max-width:100%;width:100%;min-width:0')
   select.disabled=true
   return select
  }
  const versions=picker('Version'),files=picker('File')
  const pre=add(dlg,'pre','','white-space:pre;overflow:auto;overscroll-behavior:contain;max-height:40dvh;tab-size:4;font:14px/1.5 ui-monospace,monospace;color:#163633;background:#faf7ef;border-radius:10px;padding:12px;margin:12px 0 0;user-select:text;-webkit-user-select:text')
  pre.tabIndex=0;pre.hidden=true
  pre.setAttribute('aria-label','File contents')
  dlg.showModal();close.focus()
  try{
   const snapshot=await next.store.history()
   if(!dlg.isConnected||!dlg.open)return
   if(!snapshot||Array.isArray(snapshot.entries)&&!snapshot.entries.length){
    status.textContent='No Windows snapshots on this device yet.'
    return
   }
   const entries=snapshot.entries
   if(!Array.isArray(entries)||!entries.every(e=>typeof e?.name==='string'&&typeof e.ref==='string'&&/^[a-f0-9]{64}$/i.test(e.ref)))throw Error()
   for(const [i,e] of entries.entries())add(versions,'option',e.name).value=String(i)
   versions.disabled=false;versions.selectedIndex=0
   versions.onchange=async()=>{
    const id=++seq
    const active=()=>dlg.isConnected&&dlg.open&&seq===id
    files.disabled=true;files.onchange=null;files.replaceChildren()
    pre.hidden=true;pre.textContent='';status.textContent='Checking this version…'
    try{
     const ref=entries[versions.selectedIndex].ref
     const b64=snapshot.files[ref]
     if(typeof b64!=='string'||!b64.length||b64.length>5500000)throw Error()
     const gz=Uint8Array.from(atob(b64),c=>c.charCodeAt(0))
     const reader=new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
     let count=0
     const chunks=[]
     while(true){
      const {value,done}=await reader.read()
      if(done)break
      count+=value.byteLength
      if(count>4000000||!active()){await reader.cancel();throw Error()}
      chunks.push(value)
     }
     const raw=await new Blob(chunks).arrayBuffer()
     const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('')
     if(hash!==ref.toLowerCase())throw Error()
     const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))
     if(!data||typeof data!=='object'||Array.isArray(data)||!Object.values(data).every(v=>typeof v==='string'))throw Error()
     if(!active())return
     const names=Object.keys(data)
     if(!names.length){status.textContent='No files in this version.';return}
     for(const [i,name] of names.entries())add(files,'option',name).value=String(i)
     files.selectedIndex=0;files.disabled=false
     files.onchange=()=>{
      if(!active())return
      const text=data[names[files.selectedIndex]]
      pre.textContent=text;pre.hidden=!text.length;pre.scrollLeft=pre.scrollTop=0
      status.textContent=text.length?names.length+(names.length===1?' file':' files')+' in this version.':'This file is empty.'
     }
     files.onchange()
    }catch{if(active())status.textContent='Could not verify this version. Try another snapshot.'}
   }
   await versions.onchange()
  }catch{if(dlg.isConnected&&dlg.open)status.textContent='Could not open saved history.'}
 }
}

;(()=>{
 const bar=document.querySelector('header'),host=document.querySelector('#host')
 const style=document.createElement('style')
 style.textContent=`
 #appTitle{font-size:16px;flex:1;padding-left:8px}
 #appSync{padding-inline:14px}
 body.appCompact header>:is(#drive,#retry),body.appCompact>p:is(#status,#edits){display:none}
 `
 document.head.append(style)
 const title=document.createElement('strong'),toggle=document.createElement('button')
 title.id='appTitle';title.textContent=document.title
 toggle.id='appSync';toggle.setAttribute('aria-controls','drive retry status edits')
 bar.prepend(title);bar.append(toggle)
 let expanded=false
 function update(){
 const ready=!!host.querySelector('iframe')
 const message=['status','edits'].map(id=>document.getElementById(id)?.textContent||'').join(' ')
 const warning=/conflict|review|failed|paused|error|could not|unable|both versions/i.test(message)
 const compact=ready&&!expanded&&!warning
 document.body.classList.toggle('appCompact',compact)
 toggle.hidden=!ready||warning
 toggle.textContent=compact?(/queued|connect to|offline/i.test(message)?'Sync •':'Sync'):'Close'
 toggle.setAttribute('aria-expanded',String(!compact))
 }
 toggle.onclick=()=>{expanded=!expanded;update()}
 const watch=new MutationObserver(update)
 for(const item of [host,document.querySelector('#status'),document.querySelector('#edits')])watch.observe(item,{childList:true,subtree:true,characterData:true})
 update()
})()

const legacyMode=/^#copy-\d+-[a-f0-9-]{36}$/.test(location.hash)?location.hash.slice(1):''
async function oldRead(file,code,slot){
 if(!file||!/^[\w-]{32}$/.test(code))throw Error()
 const prefix=new DataView(await file.slice(0,11).arrayBuffer())
 if(dec.decode(new Uint8Array(prefix.buffer,0,7))!=='PHONE01')throw Error()
 const start=11+prefix.getUint32(7)
 if(start>65536)throw Error()
 const index=JSON.parse(await file.slice(11,start).text())
 if(!Object.hasOwn(index,slot))return null
 const [offset,len]=index[slot]
 if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(len)||offset<0||len<28||start+offset+len>file.size)throw Error()
 const body=new Uint8Array(await file.slice(start+offset,start+offset+len).arrayBuffer())
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(code.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt'])
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:body.slice(0,12),additionalData:enc.encode('phone-copy-v1/'+slot)},key,body.slice(12))
 const {data,date}=JSON.parse(dec.decode(raw)),s=data.state
 if(!s||typeof s!=='object'||Array.isArray(s)||!Object.keys(s).every(k=>k.length<=2048&&typeof s[k]==='string')||!Number.isSafeInteger(date))throw Error()
 return {state:s,history:data.history,source:data,date}
}
async function oldWrite(io,pair,slot,copy,promote=false){
 const row=await io.read()
 if(row.body||row.revision!==0||Object.keys(row).length!==1)throw Error()
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const data={state:copy.state,history:copy.history,recovery:copy.source,revision:1,base:'',generation:1,dirty:promote}
 const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('suite-state-v2/'+pair.folderId+'/'+slot)},pair.key,enc.encode(JSON.stringify(data)))
 await io.commit(row,{format:2,iv,body})
}
function recoveryControls(next){
 document.getElementById('oldButton')?.remove()
 const button=document.createElement('button')
 button.id='oldButton';button.textContent=legacyMode?'Recovery · offline':'Recover phone save'
 if(!legacyMode){
  const css=document.createElement('style')
  css.textContent='body.appCompact #oldButton{display:none}'
  if(!document.getElementById('oldCSS')){css.id='oldCSS';document.head.append(css)}
 }
 document.querySelector('header').append(button)
 button.onclick=async()=>{
  const dlg=document.createElement('dialog')
  dlg.style.cssText='max-width:min(95vw,420px);background:#143735;color:white;border:0;border-radius:16px;font:16px system-ui'
  document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.showModal()
  function add(tag,text,fn){
   const node=document.createElement(tag);node.textContent=text;node.style.cssText='display:block;margin:12px 0;max-width:100%;font-size:16px'
   if(fn)node.onclick=fn
   dlg.append(node);return node
  }
  add('button','Close',()=>dlg.close())
  const msg=add('p',legacyMode?'This copy stays on this device. Your regular save is separate.':'Use the encrypted file and code from LIFE. Imports open separately and stay offline.')
  async function switchTo(id,promote=false){
   if(failed||working||exiting||checking||pending||next!==current){msg.textContent='Wait for saving or sync to finish and try again.';return}
   exiting=true
   try{
    if(!await flush())throw Error()
    if(promote){
     await navigator.locks.request('suite-sync-'+single,()=>navigator.locks.request('suite-edit-'+single,async()=>{
      if(await current.store.status()!=='current'&&await current.store.status()!=='pending')throw Error()
      await oldWrite(durableSlot(db,'state-'+single),identity,single,{state:current.store.state,history:await current.store.history()},true)
     }))
    }
    history.replaceState(null,'',location.pathname+location.search+(id?'#'+id:''))
    location.reload()
   }catch{exiting=false;next.frame.inert=false;msg.textContent='Could not switch safely. Both copies are kept.'}
  }
  try{
   if(legacyMode){
    add('button','Return to regular save',()=>switchTo(''))
    const regular=await durableSlot(db,'state-'+single).read()
    if(!regular.revision&&!regular.body)add('button','Use as first regular save',()=>{
     if(confirm('Use this copy as your first regular save? It can sync to the PC. The offline copy will remain.'))switchTo('',true)
    })
    else add('p','A regular save already exists. No automatic merge or replacement.')
    return
   }
   const file=add('input','');file.type='file';file.setAttribute('aria-label','Encrypted phone saves')
   const code=add('input','');code.placeholder='Paste recovery code';code.type='password';code.autocomplete='off'
   const action=add('button','Import offline copy',async()=>{
    action.disabled=true
    try{
     const copy=await oldRead(file.files[0],code.value.trim(),single)
     if(!copy){msg.textContent='No save for this app in that file.';action.disabled=false;return}
     const id='copy-'+Date.now()+'-'+crypto.randomUUID()
     await oldWrite(durableSlot(db,id),identity,single,copy)
     code.value='';msg.textContent='Saved separately. Backup created '+new Date(copy.date).toLocaleString()+'.'
     action.remove();file.remove();code.remove()
     add('button','Open imported copy',()=>switchTo(id))
    }catch{msg.textContent='Check the file, recovery code and available space. Your regular save is unchanged.';action.disabled=false}
   })
   const keys=await new Promise((ok,no)=>{
    const q=db.transaction('packages').objectStore('packages').getAllKeys(IDBKeyRange.bound('pcopy-','pcopy-\uffff'))
    q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)
   })
   for(const key of keys.reverse())if(/^pcopy-\d+-[a-f0-9-]{36}$/.test(key))add('button','Imported '+new Date(Number(key.split('-')[1])).toLocaleString(),()=>switchTo(key.slice(1)))
  }catch{msg.textContent='Unable to check saved copies on this device.'}
 }
}

function workoutAssets(slot,assets,feed){
 if(!feed||!['4','32'].includes(slot))return assets
 if(feed.v!==1)throw Error('Unknown workout data')
 const f=slot==='4'?'runtime.js':'widget.js'
 const [prefix,code]=assets[f].split(',')
 let src=dec.decode(Uint8Array.from(atob(code),c=>c.charCodeAt(0)))
 if(slot==='4'){
  if(!Array.isArray(feed.edits))throw Error()
  const added=feed.added||[]
  if(!Array.isArray(added)||added.length>50||added.some(r=>!Array.isArray(r)||r.length!==11||r.some(v=>typeof v!=='string'||/[<>]/.test(v))))throw Error()
  if(!feed.edits.length&&!added.length)return assets
  const target='d3.csvParseRows(source.csv).slice(1)'
  if(src.split(target).length!==2)throw Error()
  for(const [i,j,v] of feed.edits)if(!Number.isInteger(i)||i<0||i>=10989||!Number.isInteger(j)||j<0||j>10||typeof v!=='string'||/[<>]/.test(v))throw Error()
  const fn=(rows,recent,edits,added)=>{
   const names=['Date','Exercise','Weight','Reps','RPE','Variation','Equipment','Location','Gym','Program','Day']
   for(const [i,j,v] of edits){
    rows[i][j]=v
    if(i<recent.length)recent[i][names[j]]=v
   }
   if(added.length){
    recent.unshift(...added.map(r=>Object.fromEntries(names.map((n,i)=>[n,r[i]]))))
    rows.unshift(...added)
   }
   return rows
  }
  src=src.replace(target,()=> '('+fn.toString()+')('+target+',source.recent_sets,'+JSON.stringify(feed.edits)+','+JSON.stringify(added)+')')
 }else{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(feed.day)||!Array.isArray(feed.items)||!feed.items.length)throw Error()
  for(const [n,sets] of feed.items)if(typeof n!=='string'||/[<>]/.test(n)||!Array.isArray(sets)||!sets.every(pair=>pair.length===2&&pair.every(Number.isFinite)))throw Error()
  const pos=src.indexOf('const SESSION = '),end=src.indexOf('const SETS = ',pos)
  if(pos<0||end<pos)throw Error()
  src=src.slice(0,pos)+'const SESSION = '+JSON.stringify({title:'Legs + Core',from:'From '+feed.day,items:feed.items})+';\n'+src.slice(end)
 }
 let bin=''
 const raw=enc.encode(src)
 for(let j=0;j<raw.length;j+=10000)bin+=String.fromCharCode(...raw.subarray(j,j+10000))
 return {...assets,[f]:prefix+','+btoa(bin)}
}

const PHONE_PATCHES={"0":{"index.html":["ffa3dcb593c40b154edab5737676768a61346cebf71523fd459c9240f2809347","01680d583202e6b224bd5fcf5f14285f4565294f89ffe7fa74886724da620cb0",[[48201,48201,"}\n"],[47672,47792," else if(a==='reset')ask('Replace your programs, sets and weights with demo data?',[{ph:'Type RESET to confirm',req:1}],([answer])=>{\n  const input=$('modal').querySelector('input');\n  const fail=text=>{input.setCustomValidity(text);input.reportValidity();input.oninput=()=>input.setCustomValidity('');return false};\n  if(answer!=='RESET')return fail('Type RESET or choose cancel.');\n  try{\n   if(pendingLocal.size)return fail('Unsaved changes. Resolve them before resetting.');\n   const raw=localStorage.getItem('bew-v1');\n   const current=JSON.stringify(S);\n   if(raw!==null&&JSON.stringify(JSON.parse(raw))!==current)return fail('Saved data changed. Reopen before resetting.');\n   const backup=raw===null?current:raw;\n   const key='bew-before-reset-'+Date.now();\n   if(localStorage.getItem(key)!==null)return fail('Retry to preserve the earlier backup.');\n   localStorage.setItem(key,backup);\n   if(localStorage.getItem(key)!==backup)return fail('Backup unavailable. Reset stopped.');\n   const fresh=JSON.stringify(SEED);\n   if(localStorage.getItem('bew-v1')!==raw)return fail('Saved data changed. Reopen before resetting.');\n   localStorage.setItem('bew-v1',fresh);\n   S=JSON.parse(fresh);\n  }catch{return fail('Local save failed. Reset stopped.')}\n  closeM();toast('Demo data restored');go({v:'programs'});\n  return false; // Already committed. Skip the shared modal's second save.\n },'Reset')\n"],[46005,46039," if(a==='back'){\n const parent=S.programs.find(x=>x.w.includes(V.w));\n if(parent&&(parent.id!==S.active||S.collapsed)){S.active=parent.id;S.collapsed=false;save()}\n go({v:'workouts'})\n }"],[18482,18548,"function validWorkoutSnapshot(s) {\n const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);\n const id = x => typeof x === 'string' && /^[a-zA-Z0-9_-]+$/.test(x);\n const date = x => typeof x === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(x) &&\n   Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;\n const fields = (o, keys) => keys.every(k => o[k] == null || typeof o[k] === 'string');\n if (!record(s) || !Array.isArray(s.programs) || !s.programs.length ||\n     !record(s.workouts) || !Array.isArray(s.logs) || !Array.isArray(s.weights)) return false;\n const programs = new Set(), exercises = new Set();\n for (const p of s.programs) {\n   if (!record(p) || !id(p.id) || programs.has(p.id) || typeof p.name !== 'string' ||\n       !fields(p,['sub']) || !Array.isArray(p.w) ||\n       !p.w.every(k => id(k) && Object.prototype.hasOwnProperty.call(s.workouts,k))) return false;\n   programs.add(p.id);\n }\n if (s.active != null && !programs.has(s.active)) return false;\n for (const [key,w] of Object.entries(s.workouts)) {\n   if (!id(key) || !record(w) || typeof w.name !== 'string' ||\n       !fields(w,['sub','cr']) || !Array.isArray(w.ex)) return false;\n   for (const e of w.ex) {\n     if (!record(e) || !id(e.id) || exercises.has(e.id) || typeof e.name !== 'string' ||\n         !fields(e,['brand','equip','v','m','k','cue'])) return false;\n     exercises.add(e.id);\n   }\n }\n // Older log entries may reference exercises no longer in the library.\n return s.logs.every(l => record(l) && date(l.d) && id(l.ex) &&\n     Number.isFinite(l.w) && l.w >= 0 && Number.isFinite(l.r) && l.r > 0) &&\n   s.weights.every(b => record(b) && date(b.d) && Number.isFinite(b.lbs) && b.lbs > 0);\n}\nlet storageReadable=true,storedSnapshot=null;\ntry {\n const raw=localStorage.getItem('bew-v1');\n if(raw!==null){\n   const saved=JSON.parse(raw);\n   if(!validWorkoutSnapshot(saved))throw Error('Invalid structure');\n   storedSnapshot=saved;\n }\n}catch{\n const notice=document.createElement('section');\n notice.role='alert';\n notice.style='position:fixed;inset:0;background:#fff;color:#222;padding:3em;z-index:2147483647;font:18px system-ui';\n notice.textContent='Saved data could not be read. Editing is paused to protect your previous data. Reopen the app after checking local storage or restoring a verified backup.';\n document.body.append(notice);\n for(const el of document.body.children)if(el!==notice)el.inert=true;\n storageReadable=false;\n}\nif(storageReadable){let S=storedSnapshot;\n"],[513,513,"<style data-fidelity>:root body .modal input{font-size:18px!important}</style>"]]]},"19":{"index.html":["6816560cd997935dce74edb634531b9b9cafb7cc3c02048762be52f2f3565821","6bcef62470ee4e25db5620cde40462a807caa5d066b9d2f16e8abf7a02bc8e67",[[487795,487795,"    tip.style.width = 'max-content';\n    tip.style.maxWidth = 'calc(100vw - 24px)';\n    tip.style.boxSizing = 'border-box';\n    const tw = tip.offsetWidth, th = tip.offsetHeight;\n    const tx = ev.clientX + 12 + tw <= document.documentElement.clientWidth - 4 ? ev.clientX + 12 : ev.clientX - 12 - tw;\n    const ty = ev.clientY + 12 + th <= document.documentElement.clientHeight - 4 ? ev.clientY + 12 : ev.clientY - 12 - th;\n    tip.style.left = Math.max(4, tx) + 'px';\n    tip.style.top = Math.max(4, ty) + 'px';\n"],[487624,487717,""]]]},"22":{"index.html":["142049b8dc7f8169a404c92ed4055701988bc50ed2cf8c96739f855fedd86c89","aa546723586608fe41516ed553f2a6b62fe49e8412aa31758ecc34e15689d44a",[[677,677,"<style>@media(max-width:760px){\n html:not(.pg) .wrap[data-tab] .views{display:flex!important}\n html:not(.pg) .wrap[data-tab] .views button[data-v]{display:inline-block!important}\n}\n</style>"],[669,669,"\n:root body .search input#q{font-size:14px!important}\n"],[112,112,",viewport-fit=cover"]]],"ws.html":["e7e8f2f32405d8bba68dc7e829535b6c2b166f7be80d5322e97c02f046263347","fae4180103adf7980a48a27dcb0cf364ce139953506a5d1f20579ea446010dcc",[[57740,58425,"seg.addEventListener(\"pointerdown\",e=>{if(e.button>0)return;seg.classList.add(\"pressing\");const sr=seg.getBoundingClientRect();drag={id:e.pointerId,x0:e.clientX,moved:false,sl:sr.left,sw:sr.width,hot:cur()};try{(e.target.closest(\"button\")||seg).setPointerCapture(e.pointerId)}catch(_){}});\nseg.addEventListener(\"pointermove\",e=>{const g=drag;if(!g||e.pointerId!==g.id)return;if(!g.moved&&Math.abs(e.clientX-g.x0)<6)return;g.moved=true;pill.style.visibility=\"visible\";pill.style.transition=\"scale .4s cubic-bezier(.2,1.7,.35,1),width .25s ease\";const pw=pill.offsetWidth;let x=e.clientX-g.sl-pw/2;const lo=4,hi=g.sw-pw-4,cap=pw*.2,rb=o=>cap*(1-Math.exp(-o/(cap*2.5)));if(x<lo)x=lo-rb(lo-x);else if(x>hi)x=hi+rb(x-hi);pill.style.translate=x+\"px 0\";\n"],[57205,57479,"const place=(b,anim)=>{pill.style.visibility=b?\"visible\":\"hidden\";if(!b)return;const sr=seg.getBoundingClientRect(),r=b.getBoundingClientRect();if(!anim)pill.style.transition=\"none\";pill.style.width=r.width+\"px\";pill.style.translate=(r.left-sr.left)+\"px 0\";if(!anim){void pill.offsetWidth;pill.style.transition=\"\"}};\n"]]]},"24":{"index.html":["e09bddc9f160dcc26382451ca6b491f15a9150913eab3d02c024b954581d7249","ca0bdcb2fad150b34400ed3282819edc2fdd04b374b78b29bf560686256a9942",[[1790005,1790060,"  let pref;try{pref=localStorage.getItem('sp-theme')}catch{}document.documentElement.dataset.theme=['auto','light','dark'].includes(pref)?pref:'auto';"],[1772892,1773179,"  const th=document.documentElement.dataset.theme||'auto'; const TH = { auto: ['\u25d0\\uFE0E', 'Auto'], light: ['\u2600\\uFE0E', 'Light'], dark: ['\u263e\\uFE0E', 'Dark'] }; const nextTh = { auto: 'light', light: 'dark', dark: 'auto' }[th];\n"]]]},"29":{"index.html":["4592345887043c646def76ed2fbbddd7477cc28188c1f7ce4821a5a1be71832b","426479269dc2eb217b969435f56aa2e51d536d22dc775414e318280be196853a",[[58409,59094,"seg.addEventListener(\"pointerdown\",e=>{if(e.button>0)return;seg.classList.add(\"pressing\");const sr=seg.getBoundingClientRect();drag={id:e.pointerId,x0:e.clientX,moved:false,sl:sr.left,sw:sr.width,hot:cur()};try{(e.target.closest(\"button\")||seg).setPointerCapture(e.pointerId)}catch(_){}});\nseg.addEventListener(\"pointermove\",e=>{const g=drag;if(!g||e.pointerId!==g.id)return;if(!g.moved&&Math.abs(e.clientX-g.x0)<6)return;g.moved=true;pill.style.visibility=\"visible\";pill.style.transition=\"scale .4s cubic-bezier(.2,1.7,.35,1),width .25s ease\";const pw=pill.offsetWidth;let x=e.clientX-g.sl-pw/2;const lo=4,hi=g.sw-pw-4,cap=pw*.2,rb=o=>cap*(1-Math.exp(-o/(cap*2.5)));if(x<lo)x=lo-rb(lo-x);else if(x>hi)x=hi+rb(x-hi);pill.style.translate=x+\"px 0\";\n"],[57874,58148,"const place=(b,anim)=>{pill.style.visibility=b?\"visible\":\"hidden\";if(!b)return;const sr=seg.getBoundingClientRect(),r=b.getBoundingClientRect();if(!anim)pill.style.transition=\"none\";pill.style.width=r.width+\"px\";pill.style.translate=(r.left-sr.left)+\"px 0\";if(!anim){void pill.offsetWidth;pill.style.transition=\"\"}};\n"]]]},"36":{"index.html":["67c9d5c445c12cdd4439dfc989383975e7c35f68a645eac4667678516d28727c","8291e3fab44eb64ad9bc5fb4d5b6a79592090553b8fa0dc1c5b515379037a232",[[31186,31306," else if(a==='reset')ask('Replace your programs, sets and weights with demo data?',[{ph:'Type RESET to confirm',req:1}],([answer])=>{\n  const input=$('modal').querySelector('input');\n  const fail=text=>{input.setCustomValidity(text);input.reportValidity();input.oninput=()=>input.setCustomValidity('');return false};\n  if(answer!=='RESET')return fail('Type RESET or choose cancel.');\n  try{\n   if(pendingLocal.size)return fail('Unsaved changes. Resolve them before resetting.');\n   const raw=localStorage.getItem('bew-v1');\n   const current=JSON.stringify(S);\n   if(raw!==null&&JSON.stringify(JSON.parse(raw))!==current)return fail('Saved data changed. Reopen before resetting.');\n   const backup=raw===null?current:raw;\n   const key='bew-before-reset-'+Date.now();\n   if(localStorage.getItem(key)!==null)return fail('Retry to preserve the earlier backup.');\n   localStorage.setItem(key,backup);\n   if(localStorage.getItem(key)!==backup)return fail('Backup unavailable. Reset stopped.');\n   const fresh=JSON.stringify(SEED);\n   if(localStorage.getItem('bew-v1')!==raw)return fail('Saved data changed. Reopen before resetting.');\n   localStorage.setItem('bew-v1',fresh);\n   S=JSON.parse(fresh);\n  }catch{return fail('Local save failed. Reset stopped.')}\n  closeM();toast('Demo data restored');go({v:'programs'});\n  return false; // Already committed. Skip the shared modal's second save.\n },'Reset')\n"],[1627,1627,"\n:root body .modal input{font-size:18px!important}\n"]]]},"18":{"index.html":["dcd81db3b1083f08f627381e71cf2b576ffbdb68bc5dd5d35fe1048662c201c3","dc6fcb3fc04812958a3a8939a0d959a7cce6b3ad1dfadf538dc44dff191311f4",[[6158,6158,"  if(!canEdit())return;\n"],[5944,5944,"  if(!Number.isSafeInteger(delta)||!Number.isSafeInteger(bal+delta)||!Number.isSafeInteger(bal+delta-S.start)){\n    err.textContent='Amount too large for an exact balance.';return;\n  }\n  if(!canEdit())return;\n"],[5228,5289,"  var num=whole(document.getElementById('num').value);\n"],[5050,5181,"  var res=document.getElementById('res').value, res=whole(res);\n function whole(v){return /^\\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):NaN}\n  var amt=whole(document.getElementById('amt').value);\n"],[4749,4936,"document.getElementById('bank').onchange=function(){if(!canEdit()){this.value=this.id===\"bank\"?S.start:S.stop;return;}if(!/^\\d+$/.test(this.value)||!Number.isSafeInteger(+this.value)){this.value=S.start;document.getElementById('err').textContent='Use a nonnegative whole number.';return}let projected=+this.value;for(const item of S.history){projected+=item.delta;if(!Number.isSafeInteger(projected)||!Number.isSafeInteger(projected-(+this.value))){this.value=S.start;document.getElementById('err').textContent='Amount too large for an exact balance.';return}}S.start=+this.value;save();render();};\ndocument.getElementById('stop').onchange=function(){if(!canEdit()){this.value=this.id===\"bank\"?S.start:S.stop;return;}if(!/^\\d+$/.test(this.value)||!Number.isSafeInteger(+this.value)){this.value=S.stop;document.getElementById('err').textContent='Use a nonnegative whole number.';return}S.stop=+this.value;save();render();};\n"],[4174,4375,"    tr.innerHTML='<td>'+n+'</td><td>'+h.bet+'</td><td>'+h.res+'</td><td class=\"'+(h.delta>0?'w':'l')+'\">'+(h.delta>0?'Win ':'Loss ')+(h.delta>0?'+':'')+money(h.delta)+'</td><td>'+money(rowBalance)+'</td>';\n    if(rowBalance!==h.bal)tr.lastElementChild.title='Originally recorded: '+money(h.bal);\n    rowBalance-=h.delta;\n"],[4054,4054,"  var rowBalance=bal;\n"],[2969,3143,"\nvar blocked=false;\nfunction warn(text){document.getElementById('err').textContent=text;}\nfunction canEdit(){if(blocked)warn('Stored session unavailable. Reload before editing.');return !blocked;}\nfunction save(){\n if(!canEdit())return;\n try{localStorage.setItem(KEY,JSON.stringify(S));}\n catch(e){warn('Not saved. Check available storage before closing.');}\n}\nfunction validSession(d){\n if(!d||!Number.isSafeInteger(d.start)||d.start<0||!Number.isSafeInteger(d.stop)||d.stop<0||!Array.isArray(d.history))return false;\n let b=d.start;\n for(const h of d.history){\n  if(!h||typeof h.bet!=='string'||! /^(Red|Black|Even|Odd|Number [0-9]+) \\$[0-9]+$/.test(h.bet)||\n     !Number.isSafeInteger(h.res)||h.res<0||h.res>36||!Number.isSafeInteger(h.delta)||!Number.isSafeInteger(h.bal))return false;\n  b+=h.delta;\n  if(!Number.isSafeInteger(b)||!Number.isSafeInteger(b-d.start))return false;\n }\n return true;\n}\nfunction load(){\n try{\n  const raw=localStorage.getItem(KEY);\n  if(raw===null)return;\n  let d;\n  try{d=JSON.parse(raw);}catch(e){}\n  if(validSession(d)){S=d;return;}\n  const backup=KEY+'.unreadable.'+Date.now();\n  if(localStorage.getItem(backup)!==null)throw Error();\n  localStorage.setItem(backup,raw);\n  if(localStorage.getItem(backup)!==raw)throw Error();\n  warn('Could not read this session. Original backed up as '+backup+'. New entries start a fresh session.');\n }catch(e){\n  blocked=true;\n  for(const id of ['bank','stop','spin','reset'])document.getElementById(id).disabled=true;\n  canEdit();\n }\n}\n"],[1473,1473,"<style data-fidelity>:root body input[id],:root body select[id]{font-size:15px!important}</style>"]]]},"1":{"index.html":["0fc0175633ab2f87d8854bf1a637202ff723e0352a4ef52657d1799f3b85a4c8","2b7f454027a31f76ca4bd3a28e1a8fae569b99c433d32a4223eec2f593e588f9",[[1522,1522,"<style data-fidelity>#hud{left:calc(12px + env(safe-area-inset-left,0px))}</style>"],[126,126,",viewport-fit=cover"]]]},"2":{"Biology.html":["714c0e3c77c45a622dc3f178112cd72c183ba7a3ba9012e417efc2aefdb597b5","22450c3795b93fbeb936da2c4d91740df8c541be463ba0eb4e65bfe6569e28df",[[1047011,1047011,"\n:root body .q input{font-size:16px!important}\n"]]],"Math.html":["4d005065f4e95802d11db0fb2d1c7609a97b99e1856aa3ca04d872c242aaead9","7672a6f1f970349d442e286c42c84ead843cf1734af94a7a5215968fb28665f3",[[1047011,1047011,"\n:root body .q input{font-size:16px!important}\n"]]]},"6":{"index.html":["0098bee465353a814691d47f85b5032a9cc189463e681b4d03dd5e1c8fc3216a","d1ad592d6368504cba5d04ca6635e3c4bd104b4ed6fec6653c74a853e5f6b2c8",[[112,112,",viewport-fit=cover"]]]},"8":{"index.html":["7d36877aca8543cf0e4dd0f51c094cb1bec0516d390ae39e4701621649bc39d4","b7f8e02ed55c6ad21bd2ccac4274c7c2109bb7d8884e7579ca3f737f4e077ddb",[[21178,21231,"Tap the note field and use the microphone on your keyboard if available."],[7963,7985,"Notes saved on this device"]]]},"14":{"index.html":["dd91b2a84feaad6ac0fd7ea1c7396ded84bedc81d2983a7d0c66c8f62943760d","6adfd02d1df2d51b5cfdc838b7341da23ca9e179ffb7362106135f8418ae2a42",[[4691,4691,"<style data-fidelity>#hud,#score{left:calc(16px + env(safe-area-inset-left,0px))}#hud,#depth{top:calc(14px + env(safe-area-inset-top,0px))}#score{bottom:calc(14px + env(safe-area-inset-bottom,0px))}#depth{right:calc(16px + env(safe-area-inset-right,0px))}</style>"],[128,128,",viewport-fit=cover"]]]},"17":{"index.html":["9b0909ecb6b2de288c9af18f837f8266b6efc69e692b2652ad9f2a1de622e6ff","efa6a183f5a4e1cf5e038eb9920d9394c960efe8b519c717b76b49a9d643fce4",[[112,112,",viewport-fit=cover"]]]},"30":{"index.html":["eb3ed0316ede7866a8e567adf6e05bbc12268f40f5e3e7681a8161442038aa05","bf1d5f996a481a263091c7f22a344e2a55cc96a49c7faeadc60d9e6a857057fa",[[3244,3760,"\nfunction readWidgetSnapshot(sized){\n try{\n  const raw=localStorage.getItem('widget');\n  const state=raw===null?null:JSON.parse(raw);\n  if(raw!==null&&(!state||typeof state!=='object'||Array.isArray(state)))return null;\n  if(state&&widget.initialState.log&&(!state.log||typeof state.log!=='object'||Array.isArray(state.log)))return null;\n  const size=sized?localStorage.getItem('size'):null;\n  return {state,size:['small','medium','large','extraLarge'].includes(size)?size:null};\n }catch{return null}\n}\nlet ctx,card,draw;\nconst snapshot=readWidgetSnapshot(false);\nif(!snapshot){\n const notice=document.createElement('p');\n notice.setAttribute('role','alert');\n notice.textContent='Saved data could not be opened. No changes were made. Reopen the app to retry.';\n document.querySelector('main').replaceChildren(notice);\n}else{\nctx={family:'extraLarge',state:snapshot.state||widget.initialState,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone};\ndraw=function(){ctx.family=innerWidth<280?'small':innerHeight<305?'medium':innerHeight<510?'large':'extraLarge';ctx.timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone;ctx.now=Date.now();document.body.style.background=col(GROUND);document.querySelector('main').replaceChildren(widget.render(ctx))}\ndraw();setInterval(draw,widget.refreshMinutes*60000);onfocus=draw;addEventListener('resize',draw)\n\n}\n"],[676,1335,"function box(tag,o={},kids=[]){let e=document.createElement(tag),p=o.padding,s=e.style;Object.assign(s,{display:'flex',flexDirection:'column',alignItems:o.align=='leading'?'flex-start':'center',justifyContent:o.frameAlign==='topLeading'?'flex-start':'center',gap:(o.spacing||0)+'px',fontSize:o.font+'px',fontWeight:({bold:700,semibold:600,regular:400})[o.weight],color:col(o.color),background:col(o.background),borderRadius:(o.cornerRadius||99)+'px',textTransform:o.textCase,width:o.width?o.width+'px':o.maxWidth?'100%':'auto',height:o.height+'px',padding:(p?.horizontal?'0 '+p.horizontal:p||0)+'px'});if(o.border)s.border='1px solid '+col(o.border.color);if(o.lineGap)s.setProperty(\"--linegap\",o.lineGap+\"px\");if(tag===\"span\")s.lineHeight=\"calc(1.2em + var(--linegap,0px))\";if(o.design===\"rounded\")s.fontFamily='ui-rounded,\"Arial Rounded MT Bold\",\"Segoe UI\",sans-serif';e.append(...kids.filter(Boolean));return e}\n"],[0,559,"<!doctype html><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><meta name=\"life-app\" content=\"30\"><script defer src=\"phone-touch.js\"></script><style>*{box-sizing:border-box}body{font:16px 'Segoe UI';margin:0;display:grid;place-items:center;min-height:100vh}button{background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer}button:hover{opacity:.78}a{text-decoration:none}main{width:min(100vw,450px);margin:auto}img{object-fit:contain;max-width:100%}span{display:grid;place-items:center}</style><main></main><script>\n"]]],"widget.js":["e5090d9dab8ac6cd4e12f94b96f93759d16a2d7a8b73c9a414bd0638a1ea516e","590fb57fa21947a57ddf6bfe72ae2c0136badb9a231f06e09fc1b5f45ee45bc8",[[2308,2443,"        Link(ART.url, t(\"View on Google Arts & Culture\", 15, \"semibold\", { color: ACCENT, height: 32, padding: { horizontal: 4 }, ...LEFT })));\n"],[1959,2274,"      body = VStack({ align: \"center\", spacing: tall ? 8 : 10, ...FULL, frameAlign: \"topLeading\" },\n        tall ? picture(302, 253) : picture(240, 201),\n        null,\n        t(ART.title, tall ? 24 : 20, \"bold\", { ...LEFT, lineLimit: 1, minScale: 0.7 }),\n        second(ART.artist, 14, LEFT),\n        tall ? second(ART.story, 14, { ...LEFT, lineLimit: 4 }) : null,\n"],[1730,1823,"          null,\n"],[1605,1636,"        picture(140, 117),\n"],[1494,1526,"        picture(122, 102));\n"],[1114,1283,"const picture = (w, h) => Image(ART.image, { mode: \"fill\", width: w, height: h, cornerRadius: 14, clip: \"roundedRectangle\", label: ART.title });\n"]]]}};
async function adjustMobile(slot,assets){
 const config=PHONE_PATCHES[slot]
 if(!config)return assets
 const out={...assets}
 const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
 for(const [file,[before,after,ops]] of Object.entries(config)){
  if(!Object.hasOwn(assets,file))return assets
  const [prefix,body]=assets[file].split(',')
  let data=enc.encode(dec.decode(Uint8Array.from(atob(body),v=>v.charCodeAt(0))).replace(/\r\n/g,'\n'))
  if(await hash(data)!==before)return assets
  for(const [start,end,replace] of ops){
   const insert=enc.encode(replace)
   const next=new Uint8Array(data.length-end+start+insert.length)
   next.set(data.subarray(0,start))
   next.set(insert,start)
   next.set(data.subarray(end),start+insert.length)
   data=next
  }
  if(await hash(data)!==after)return assets
  let binary=''
  for(let i=0;i<data.length;i+=16384)binary+=String.fromCharCode(...data.subarray(i,i+16384))
  out[file]=prefix+','+btoa(binary)
 }
 return out
}
