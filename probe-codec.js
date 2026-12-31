const enc=new TextEncoder()
export async function makeProbe(publicKey){
 const id=crypto.randomUUID(),iv=crypto.getRandomValues(new Uint8Array(12))
 const pub=await crypto.subtle.importKey('spki',Uint8Array.from(atob(publicKey),c=>c.charCodeAt(0)),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt'])
 const raw=crypto.getRandomValues(new Uint8Array(32))
 const wrapped=await crypto.subtle.encrypt({name:'RSA-OAEP'},pub,raw)
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
 raw.fill(0)
 const tag=enc.encode('LIFEPRB1')
 const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:tag},key,enc.encode(JSON.stringify({id,text:'A fictional walk by the sea.'})))
 return {id,key,bytes:new Uint8Array(await new Blob([tag,wrapped,iv,body]).arrayBuffer())}
}
export async function verifyAck(job,ack){
 const tag=enc.encode('LIFEACK1')
 if(ack.length>4096||!tag.every((b,i)=>b===ack[i]))throw Error('Invalid response')
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:ack.slice(8,20),additionalData:tag},job.key,ack.slice(20))
 const obj=JSON.parse(new TextDecoder().decode(data))
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',job.bytes)),v=>v.toString(16).padStart(2,'0')).join('')
 if(obj.id!==job.id||obj.sha256!==hash)throw Error('Unmatched response')
}
