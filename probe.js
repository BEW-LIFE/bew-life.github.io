import {sendProbe} from './probe-drive.js'
import {makeProbe,verifyAck} from './probe-codec.js'
import {createDriveAuth} from './probe-auth.js'
const publicKey='MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAjcDv6I8LDGIFgrKihI4/52QLlLypy/YqWl+bBnVXtBNJ2Sjtz1bc0JoyBszS433N9upBURcHSOi0tDhmDC+ObRQomgxvodBsEK51JD7RnLN5h9m0ZETmYjz9SOMZRi0E3JXkXoaLmZthXoQ8e/KsZmf7WoUU+o66x2TvqaiTsvtpYTWvcrtrnYmkTeahtEwdG99xbKenGLULZ+YjGhARhj9EADrBgDsRzLZI9rz8/+YOQIxpM6MInA5b5qhFdZPm7ICsuFf/s88opA2RSAdeQdI2keNiqI6cXb/OXrsMReFktldUzFNihYwtGc3MM8VTKTYr7HDOd3acpDNo7OvtSwIDAQAB'
const auth=createDriveAuth({clientId:'864870917649-c434hham1e8egakuv26jbij1jvae0rel.apps.googleusercontent.com'})
const button=document.querySelector('#go'),status=document.querySelector('#state')
const database=new Promise((resolve,reject)=>{
 const r=indexedDB.open('life-fictional-probe-v1',1)
 r.onupgradeneeded=()=>r.result.createObjectStore('test')
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
})
async function record(value){
 const db=await database
 return new Promise((yes,no)=>{
  const t=db.transaction('test',value?'readwrite':'readonly'),s=t.objectStore('test')
  const r=value?s.put(value,publicKey):s.get(publicKey)
  t.oncomplete=()=>yes(r.result);t.onabort=()=>no(t.error)
 })
}
async function start(){
 if(location.origin!=='https://bew-life.github.io'||window.top!==window||!navigator.locks)throw Error()
 let job=await record()
 if(job?.done){status.textContent='PC confirmation verified. Transfer test complete.';button.hidden=true;return}
 if(job)button.textContent='Resume test with Google'
 status.textContent=job?'The same test is saved on this device.':'Ready. Sign in with your LIFE test account.'
 button.disabled=false
 button.onclick=async()=>{
  button.disabled=true
  try{
   status.textContent='Waiting for Google sign-in…'
   await auth.connect()
   await navigator.locks.request('life-probe-v1',{ifAvailable:true},async lock=>{
    if(!lock)throw Error()
    job=await record()
    if(job?.done)return
    if(!job){job=await makeProbe(publicKey);await record(job)}
    status.textContent='Sending encrypted sample…'
    const read=await sendProbe(auth.takeToken(),job,record)
    status.textContent='Sent. Waiting for PC confirmation…'
    for(let i=0;i<60;i++){
     const ack=await read()
     if(ack){
      await verifyAck(job,ack)
      await record({id:job.id,done:true})
      status.textContent='PC confirmation verified. Transfer test complete.'
      button.hidden=true;return
     }
     await new Promise(resolve=>setTimeout(resolve,5000))
    }
    status.textContent='No confirmation yet. Resume to check the same transfer.'
   })
  }catch{status.textContent='Transfer unconfirmed. Check your connection and retry from this browser.'}
  finally{auth.disconnect();button.disabled=false;button.textContent='Resume test with Google'}
 }
}
window.addEventListener('load',()=>start().catch(()=>{status.textContent='Test unavailable. Open in Chrome with storage enabled.'}))

