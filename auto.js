import {fresh,edit,receive,resolve} from './auto-state.js'
import {makeAuto,verifyAck} from './auto-codec.js'
import {createDriveAuth} from './auto-auth.js'
import {sendAuto} from './auto-drive.js'
const $=id=>document.getElementById(id), choices=[...document.querySelectorAll('section button')]
const auth=createDriveAuth({clientId:'864870917649-c434hham1e8egakuv26jbij1jvae0rel.apps.googleusercontent.com'})
let session,connecting=false,db,active=false,read,reading,until=0,ready=false
function status(t){$('status').textContent=t}
function draw(s){
 $('pc').textContent=s.last?'PC · '+s.pc+' · v'+s.rev+' · '+new Date(s.last).toLocaleTimeString():'PC has not confirmed a version yet.'
 $('conflict').hidden=!s.conflict
 $('both').textContent='Phone: '+s.local+' · PC: '+s.pc+'. Both saved. Choose which to use.'
 for(const b of choices){b.disabled=!!s.conflict;b.setAttribute('aria-pressed',String(s.local===b.textContent))}
 document.querySelector('ol').replaceChildren(...s.history.slice().reverse().map(h=>{const el=document.createElement('li');el.textContent=new Date(h.at).toLocaleString()+' · '+h.t;return el}))
}
function update(fn){
 return new Promise((ok,no)=>{
 const tx=db.transaction('walk','readwrite'),store=tx.objectStore('walk'),req=store.get('state')
 let s
 req.onsuccess=()=>{s=req.result||fresh();if(fn){try{fn(s);store.put(s,'state')}catch{tx.abort()}}}
 tx.oncomplete=()=>{if(fn)draw(s);ok(s)};tx.onabort=()=>no(Error('Storage failure'))
 })
}
function disconnected(s){
 $('connect').disabled=!ready||!navigator.onLine
 $('connect').textContent='Connect Google Drive'
 status((s.dirty||s.job?'Saved here · Pending. ':'')+(navigator.onLine?'Connect to start automatic sync.':'Offline. Changes stay here.'))
}
async function tick(){
 if(connecting||!db||active||document.hidden)return
 active=true
 const current=session
 try{
 let s=await update()
 if(connecting||current!==session)return
 if(!auth.isConnected()||!navigator.onLine||Date.now()>until){
  if(Date.now()>until){session?.abort();auth.disconnect()}
  read=null;disconnected(s);return
 }
 $('connect').textContent='Pause sync'
 if(s.conflict){status('Two versions need review');return}
 if(!s.job){
  if(!s.dirty&&Date.now()-s.last<300000){status('Confirmed · Sync active');return}
  const sentValue=s.dirty?s.local:null
  const j={...await makeAuto(s.rev,sentValue),sentValue,seq:s.seq}
  s=await update(x=>{if(x.job||x.seq!==j.seq||x.rev!==s.rev)throw Error();x.job=j})
 }
 const j=s.job
 if(!read||reading!==j.id){
  status('Sending encrypted test…')
  const reader=await sendAuto(auth.takeToken(),j,async next=>{await update(x=>{if(x.job?.id!==j.id)throw Error();x.job=next})},current.signal)
  current.signal.throwIfAborted();read=reader
  reading=j.id
 }
 status('Waiting for the PC…')
 const ack=await read();current.signal.throwIfAborted()
 if(!ack)return
 const r=await verifyAck(j,ack)
 current.signal.throwIfAborted();s=await update(x=>receive(x,j.id,r))
 read=null
 status(s.conflict?'Two versions need review':s.dirty?'Newer edit queued':'Confirmed · Sync active')
 }catch(e){
  if(current!==session||current?.signal.aborted)return
  read=null
  if(/401|403/.test(e.message))auth.disconnect()
  status('Unconfirmed · Retrying. Keep this window open.')
 }finally{active=false}
}
async function change(fn){
 try{const s=await update(fn);status(s.dirty?'Saved here · Pending':'Saved here');tick()}catch{status('Could not save. Check device storage.')}
}
function loadGoogle(){
 if(ready||!navigator.onLine)return
 const script=document.createElement('script')
 script.src='https://accounts.google.com/gsi/client'
 script.onload=()=>{ready=true;$('connect').disabled=false}
 script.onerror=()=>status('Sign-in unavailable. Local edits still work.')
 document.head.append(script)
}
async function start(){
 if(location.origin!=='https://bew-life.github.io'||window.top!==window)throw Error()
 db=await new Promise((ok,no)=>{const r=indexedDB.open('life-walk-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('walk');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
 const initial=await update();draw(initial);disconnected(initial)
 for(const b of choices)b.onclick=()=>change(s=>edit(s,b.textContent))
 $('mine').onclick=()=>change(s=>resolve(s,true));$('theirs').onclick=()=>change(s=>resolve(s,false))
 $('connect').onclick=async()=>{
  if(auth.isConnected()){session?.abort();session=null;until=0;auth.disconnect();read=null;disconnected(await update());return}
  $('connect').disabled=true
  connecting=true;status('Waiting for Google sign-in…')
  try{await auth.connect();session=new AbortController();until=Date.now()+30*60000;connecting=false;tick()}
  catch{status('Sign-in did not complete. Tap to retry.')}
  finally{connecting=false;$('connect').disabled=false}
 }
 loadGoogle()
 addEventListener('online',()=>{loadGoogle();tick()});addEventListener('offline',tick)
 document.addEventListener('visibilitychange',tick);setInterval(tick,5000)
 navigator.serviceWorker.register('./sw.js').then(async reg=>{
  if(reg.waiting)$('offline').textContent='Close other LIFE windows and reopen for offline mode.'
  const cached=await caches.match(new URL('./auto.html',location.href))
  if(cached)$('offline').textContent='Test page cached on this device.'
 }).catch(()=>{$('offline').textContent='Offline launch unconfirmed.'})
}
navigator.locks.request('life-walk-v1',{ifAvailable:true},async lock=>{
 if(!lock)return status('Close the other LIFE test window and reload.')
 await start();await new Promise(()=>{})
}).catch(()=>status('Cannot open local storage.'))
