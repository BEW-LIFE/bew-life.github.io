export const values=['Morning','Noon','Evening']
export const fresh=()=>({rev:0,pc:'Morning',local:'Morning',dirty:false,history:[],seq:0,last:0})
function log(s,t){s.history.push({at:Date.now(),t})}
export function edit(s,v){
 if(!values.includes(v)||s.conflict)throw Error()
 s.local=v;s.seq++;s.dirty=true;log(s,'Phone · '+v)
}
export function receive(s,id,r){
 const j=s.job
 if(!j||j.id!==id||r.id!==id||!Number.isSafeInteger(r.revision)||r.revision<s.rev||!values.includes(r.value)||typeof r.conflict!=='boolean')throw Error()
 if(!r.conflict&&j.sentValue!==null&&j.sentValue!==r.value)throw Error()
 const newer=s.seq!==j.seq
 s.conflict=(r.conflict||(j.sentValue===null&&newer&&s.rev!==r.revision))&&s.local!==r.value
 s.dirty=(newer||s.conflict)&&s.local!==r.value
 s.pc=r.value;s.rev=r.revision;s.last=Date.now()
 if(!s.dirty)s.local=r.value
 log(s,'PC v'+s.rev+' · '+s.pc+(s.conflict?' · conflict':''))
 delete s.job
}
export function resolve(s,mine){
 if(!s.conflict)throw Error()
 s.conflict=false;s.dirty=mine;s.seq++
 if(!mine)s.local=s.pc
 log(s,'Selected · '+s.local)
}
