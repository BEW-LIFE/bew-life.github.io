const publicKey='MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAjcDv6I8LDGIFgrKihI4/52QLlLypy/YqWl+bBnVXtBNJ2Sjtz1bc0JoyBszS433N9upBURcHSOi0tDhmDC+ObRQomgxvodBsEK51JD7RnLN5h9m0ZETmYjz9SOMZRi0E3JXkXoaLmZthXoQ8e/KsZmf7WoUU+o66x2TvqaiTsvtpYTWvcrtrnYmkTeahtEwdG99xbKenGLULZ+YjGhARhj9EADrBgDsRzLZI9rz8/+YOQIxpM6MInA5b5qhFdZPm7ICsuFf/s88opA2RSAdeQdI2keNiqI6cXb/OXrsMReFktldUzFNihYwtGc3MM8VTKTYr7HDOd3acpDNo7OvtSwIDAQAB'
const enc=new TextEncoder()
export async function makeAuto(base,value){
 if(!Number.isSafeInteger(base)||base<0||![null,'Morning','Noon','Evening'].includes(value))throw Error('Invalid selection')
 const id=crypto.randomUUID(),iv=crypto.getRandomValues(new Uint8Array(12))
 const pub=await crypto.subtle.importKey('spki',Uint8Array.from(atob(publicKey),c=>c.charCodeAt(0)),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt'])
 const raw=crypto.getRandomValues(new Uint8Array(32))
 const wrapped=await crypto.subtle.encrypt({name:'RSA-OAEP'},pub,raw)
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
 raw.fill(0)
 const tag=enc.encode('LIFEPRB2')
 const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:tag},key,enc.encode(JSON.stringify({id,base,value})))
 return {id,key,bytes:new Uint8Array(await new Blob([tag,wrapped,iv,body]).arrayBuffer())}
}
export async function verifyAck(job,ack){
 const tag=enc.encode('LIFEACK2')
 if(ack.length>4096||!tag.every((b,i)=>b===ack[i]))throw Error('Invalid response')
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:ack.slice(8,20),additionalData:tag},job.key,ack.slice(20))
 const obj=JSON.parse(new TextDecoder().decode(data))
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',job.bytes)),v=>v.toString(16).padStart(2,'0')).join('')
 if(obj.id!==job.id||obj.sha256!==hash)throw Error('Unmatched response')
 return obj
}

