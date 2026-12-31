'use strict';
const entries=[
 {day:'12',title:'First light',versions:[
  ['06:18','The tide was out. I walked to the end of the pier.'],
  ['07:05','At the end of the pier, someone had left a blue enamel cup upside down on a post.\n\nI sat beside it until the first ferry crossed the bay.']]},
 {day:'13',title:'A borrowed map',versions:[
  ['12:40','The bookshop owner drew a path to the north cove on my receipt.'],
  ['16:20','At the bookshop I asked for a map. The owner turned over my receipt and drew a crooked line to the north cove.\n\n“Keep the water on your left,” she said. It worked.']]},
 {day:'14',title:'Pocket of shells',versions:[
  ['18:32','Three empty shells clicked together in my coat pocket all the way up the hill.\n\nI put them back at the high-water line before catching the last bus.']]}
];
const by=id=>document.getElementById(id);
let historyMode=false,prior;
function element(tag,css,text){
 const el=document.createElement(tag);el.className=css;el.textContent=text;return el;
}
function showEntry(item,i,button){
 prior=button;
 by('stamp').textContent='JUNE '+item.day+'　/　'+item.versions[i][0]+'　/　VERSION '+(i+1);
 by('title').textContent=item.title;
 by('body').textContent=item.versions[i][1];
 by('list').hidden=true;by('detail').hidden=false;
 by('title').focus({preventScroll:true});by('detail').scrollIntoView({block:'nearest'});
}
function render(history){
 historyMode=history;
 by('journal').setAttribute('aria-pressed',String(!history));
 by('history').setAttribute('aria-pressed',String(history));
 by('list').hidden=false;by('detail').hidden=true;by('list').replaceChildren();
 for(const item of entries){
  item.versions.forEach(([time],i)=>{
   const current=i===item.versions.length-1;
   if(!history&&!current)return;
   const button=element('button','entry','');
   const date=element('span','date',item.day);
   date.append(element('small','','JUN'));
   const copy=element('span','copy','');
   const label=history?'Version '+(i+1)+(current?' · Current':' · Earlier'):(i===0?'1 version':(i+1)+' versions');
   copy.append(element('strong','',item.title),element('small','',time+' · '+label));
   const arrow=element('span','arrow','›');arrow.setAttribute('aria-hidden','true');
   button.append(date,copy,arrow);button.onclick=()=>showEntry(item,i,button);by('list').append(button);
  });
 }
}
by('journal').onclick=()=>render(false);by('history').onclick=()=>render(true);
by('back').onclick=()=>{by('detail').hidden=true;by('list').hidden=false;prior?.focus()};
render(false);
by('mode').textContent=(navigator.standalone===true||matchMedia('(display-mode: standalone)').matches)?'Home Screen':'Browser';
async function check(){
 const status=by('cache');
 if(!isSecureContext||!navigator.serviceWorker){status.textContent='Offline access unavailable';return}
 const timer=setTimeout(()=>{status.textContent='Offline access unconfirmed. Reopen online.'},12000);
 try{
  const scope=new URL('./',location.href).href;
  const reg=await navigator.serviceWorker.register('./sw.js',{scope:'./'});
  if(reg.scope!==scope)throw Error();
  const ready=await navigator.serviceWorker.ready;
  if(ready.scope!==scope||!ready.active)throw Error();
  const link=new MessageChannel();
  const result=await new Promise((resolve,reject)=>{
   const t=setTimeout(()=>reject(Error()),5000);
   link.port1.onmessage=e=>{clearTimeout(t);resolve(e.data)};
   ready.active.postMessage('check',[link.port2]);
  });
  link.port1.close();if(result!=='cached')throw Error();
  status.textContent='Sample saved for offline reading';
 }catch{status.textContent='Offline access unconfirmed. Reopen online.'}
 finally{clearTimeout(timer)}
}
check();

if (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches) {
  const stopZoom = e => { if(e.cancelable) e.preventDefault(); };
  for(const name of ['gesturestart','gesturechange']) document.addEventListener(name,stopZoom,{passive:false});
  document.addEventListener('touchmove',e=>{if(e.touches.length>1)stopZoom(e);},{passive:false});
}
