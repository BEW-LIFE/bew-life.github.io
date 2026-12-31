(()=>{
'use strict'
const id=document.querySelector('meta[name=life-app]')?.content||'11'
const sheet=document.createElement('style')
sheet.textContent=`
html{touch-action:pan-x pan-y;-webkit-text-size-adjust:100%;text-size-adjust:100%}
:root :is(input:not([type=range],[type=checkbox],[type=radio],[type=color]),textarea,select,[contenteditable=true]){font-size:max(16px,1em)!important}
@media(max-width:760px){
 body{max-width:100vw;min-width:0!important}
 :is(img,video){max-width:100%}
 :is(nav,aside,main,section,article,header,footer){min-width:0}
 :is(button,a,input,select,textarea){touch-action:manipulation}
 :is(pre,#tabs){max-width:100%;overflow-x:auto}
 #tabs>*{flex-shrink:0}
 #body table{display:block;max-width:100%;overflow:auto;overflow-wrap:normal}
 #body td,#body th{min-width:86px}
 #body img{height:auto}
 #strip button{min-height:44px}
 #strip #menu{flex:none}
 #cr .top{flex-wrap:nowrap;overflow:auto}
 #cr .tools{max-height:24dvh;overflow:auto}
 #cr .stream{min-height:100px}
 #cr .copy{overflow-wrap:anywhere}
 #cr #crlist{max-height:21dvh}
 #cr .workspace{min-height:0}
}
dialog#photoFocus[open]{position:fixed;inset:0;box-sizing:border-box;padding:0;border:none;margin:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:#090b0e;color:white;overflow:hidden;display:block;touch-action:none;overscroll-behavior:none}
#photoFocus::backdrop{background:black}
#photoFocus #zoomPlate{display:flex;align-items:center;justify-content:center;position:absolute;inset:0;touch-action:none}
#photoFocus #zoomPlate img{display:block;flex:none;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;pointer-events:none;border-radius:0;transform-origin:center}
#photoFocus .zoomKeys{position:absolute;top:calc(10px + env(safe-area-inset-top));right:12px;display:flex;gap:5px;background:#15191fde;padding:4px;border-radius:24px}
#photoFocus .zoomKeys button{display:block;min-height:44px;min-width:44px;color:white;background:none;font:16px system-ui;padding:8px 11px;border:0;margin:0;width:auto;cursor:pointer}
`
const rules={
 3:'body>button{box-sizing:border-box;max-width:calc(100vw - 24px)!important;white-space:normal!important;overflow-wrap:anywhere}#sktog{flex-wrap:wrap;justify-content:center}.bar{flex-wrap:wrap;gap:6px}',
 8:'html,body{overflow-x:clip}.app{max-width:100%;box-sizing:border-box}',
 22:'html body .chips{max-width:100%!important;overflow-x:auto!important;flex-wrap:nowrap!important;margin-inline:0!important;justify-content:flex-start!important;overscroll-behavior-x:contain}',
 32:'body>main{max-width:100%;overflow:auto}body>nav{max-width:100%;overflow:auto}main button{min-height:34px}main>div{max-width:100%}',
 
 5:'body{height:100dvh;flex-direction:column}body>aside{width:100%;padding:8px;max-height:65dvh}aside h1{font-size:20px;margin:4px}body>section{min-height:0}header{flex-wrap:wrap;padding:5px}header small{width:100%;max-width:none}nav button{min-height:44px}#docsMenu{width:100%;background:#163c39;color:white;text-align:left;min-height:44px}',
 10:'body{height:100dvh}body>aside{position:fixed;inset:0 0 0 auto;z-index:100;width:min(80vw,315px);box-shadow:-10px 0 22px #0006}header{flex-wrap:wrap;gap:3px}header b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}header #query{flex:auto;width:38%}#tabs{overflow:auto}#bar{padding-inline:4px}#bar #address{width:62px}#grid{overflow:auto;overscroll-behavior:contain}footer{white-space:normal;max-height:66px;overflow:auto}',
 2:'body>main>section:has(.info){display:grid;grid-template-columns:minmax(0,1fr)}body>main>section:has(.info)>button{width:100%;min-width:0}#main code{white-space:pre-wrap;overflow-wrap:anywhere}#main table{display:block;overflow:auto}#rail{max-width:88vw}',
 34:'header,footer{overflow-x:auto;max-width:96vw}header>*,footer>*{flex-shrink:0}#side{max-width:90vw}',
 11:'#cr .entry{min-width:0}#cr .top span{min-width:0;overflow-wrap:anywhere}#cr .tools>*{min-width:0}#cr .stream{overflow:auto}#cr .top button{flex-shrink:0}main article{max-width:100%}'
}
sheet.textContent+='@media(max-width:760px){'+(rules[id==='20'?10:id==='35'?32:id]||'')+'}'
document.head.append(sheet)
const prevent=e=>{if(e.cancelable)e.preventDefault()}
for(let type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,prevent,{passive:false,capture:true})
document.addEventListener('touchmove',e=>{if(e.touches.length>1)prevent(e)},{capture:true,passive:false})
function enlarge(src,initial){
 if(document.getElementById('photoFocus'))return
 const dialog=document.createElement('dialog');dialog.id='photoFocus';dialog.setAttribute('aria-label','Picture zoom')
 dialog.innerHTML='<div id="zoomPlate"><img alt=""></div><div class="zoomKeys"><button aria-label="Zoom out">−</button><button aria-label="Reset zoom">100%</button><button aria-label="Zoom in">+</button><button>Done</button></div>'
 const plate=dialog.firstChild,pic=plate.firstChild,keys=dialog.querySelectorAll('button')
 pic.src=src.currentSrc||src.src;pic.alt=src.alt||'Picture'
 let z=1,x=0,y=0,track
 function draw(){
  let X=Math.max(0,(z*pic.offsetWidth-plate.clientWidth)/2),Y=Math.max(0,(z*pic.offsetHeight-plate.clientHeight)/2)
  x=Math.max(-X,Math.min(x,X));y=Math.max(-Y,Math.min(y,Y))
  pic.style.transform='translate('+x+'px,'+y+'px) scale('+z+')';keys[1].textContent=Math.round(z*100)+'%'
 }
 function set(k){z=Math.min(6,Math.max(1,k));draw()}
 keys[0].onclick=()=>set(z/1.5);keys[1].onclick=()=>set(1);keys[2].onclick=()=>set(z*1.5);keys[3].onclick=()=>dialog.close()
 function point(e){let [a,b=a]=e.touches;return {x:(a.clientX+b.clientX-plate.clientWidth)/2,y:(a.clientY+b.clientY-plate.clientHeight)/2,d:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))}}
 function begin(e){track=e.touches.length?{p:point(e),x,y,z}:null}
 for(let t of ['touchstart','touchend','touchcancel'])plate.addEventListener(t,begin)
 function move(e){prevent(e);if(!track)return;let p=point(e),a=track.p;z=Math.max(1,Math.min(6,track.z*p.d/a.d));x=p.x+(track.x-a.x)*z/track.z;y=p.y+(track.y-a.y)*z/track.z;draw()}
 plate.addEventListener('touchmove',move,{passive:false})
 function detach(){src.removeEventListener('touchmove',move);src.removeEventListener('touchend',detach);src.removeEventListener('touchcancel',detach)}
 if(initial){begin(initial);src.addEventListener('touchmove',move,{passive:false});src.addEventListener('touchend',detach);src.addEventListener('touchcancel',detach)}
 
 dialog.onclose=()=>{detach();dialog.remove()};document.body.append(dialog);dialog.showModal();pic.onload=draw;draw()
}
function eligible(t){return t instanceof HTMLImageElement&&t.naturalWidth>0&&t.width>=56&&!t.closest('button,a,label,[role=button],[contenteditable=true],#welcome,#photoFocus,[onclick]')&&!t.onclick}
document.addEventListener('click',e=>{if(!e.defaultPrevented&&eligible(e.target)&&!['15','34'].includes(id))enlarge(e.target)})
document.addEventListener('touchstart',e=>{if(e.touches.length===2&&eligible(e.target)&&!e.target.closest('#world')){prevent(e);enlarge(e.target,e)}},{passive:false})
if(!matchMedia('(max-width:760px)').matches)return
let side=document.querySelector('body>aside')
if(side&&id==='5'){
 const toggle=document.createElement('button');toggle.id='docsMenu';toggle.textContent='☰   Documents';side.before(toggle)
 function open(v){side.style.display=v?'flex':'none';toggle.setAttribute('aria-expanded',String(v))}
 open(false);toggle.onclick=()=>open(side.style.display==='none')
 side.addEventListener('click',e=>{if(e.target.closest('button'))open(false)})
}
if(side&&['10','20'].includes(id)){
 side.style.display='none';side.addEventListener('click',e=>{if(e.target.closest('button'))side.style.display='none'})
 document.querySelector('main').addEventListener('click',e=>{if(!e.target.closest('#side'))side.style.display='none'})
}
})()
