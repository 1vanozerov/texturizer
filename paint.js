const art=$('art'),board=$('board'),paper=$('paper'),docs=[]
const baseColors=['#191c25','#363b4b','#555d70','#9295a6','#c4c2c1','#e5e3dc','#ffffff','#51293c','#a1405c','#e46b72','#f5a675','#f9de8d','#785944','#bd8054','#294449','#37735d','#70ae76','#a2d882','#7cd9cb','#29537e','#4a85bd','#90c0e8','#634c93','#c4a5ff']
let selection=null,artClip=null
let doc,tool='Pencil',stroke,panKey=false,selected=5,swatchSet=baseColors.slice(),savedPalettes={}
try{savedPalettes=JSON.parse(localStorage.getItem('pixelPalettes')||'{}')}catch{}
function rgbHex(v){return '#'+Array.from(v).slice(0,3).map(n=>n.toString(16).padStart(2,'0')).join('')}
function ink(color){$('hex').value=$('ink').value=color}
function currentLayer(){return doc.layers[doc.index]}
function copySurface(c){
 const out=canvas(c.width,c.height)
 out.getContext('2d').drawImage(c,0,0)
 return out
}
function paintLayer(name,c=canvas(doc.w,doc.h)){return {name,c,visible:true,opacity:100,blend:'source-over',locked:false,alphaLock:false}}
function composite(target,layers){
 const g=target.getContext('2d')
 g.clearRect(0,0,target.width,target.height)
 g.save()
 for(const l of layers)if(l.visible){
 g.globalAlpha=l.opacity/100
 g.globalCompositeOperation=l.blend||'source-over'
 g.drawImage(l.c,0,0)
 }
 g.restore()
}
function drawArt(){composite(art,doc.layers)}
function saveState(){
 return {selection,revision:doc.revision,layers:doc.layers.map(l=>({...l})),index:doc.index}
}
function record(){
 doc.past.push(saveState())
 doc.revision=++revisionCounter;tabStatus()
 if(doc.past.length>Math.max(2,Math.min(64,Math.floor(24000000/(doc.w*doc.h)))))doc.past.shift()
 doc.future=[]
}
function restoreArt(from,to){
 if(stroke||!doc[from].length)return
 doc[to].push(saveState())
 Object.assign(doc,doc[from].pop());selection=doc.selection;drawSelection();tabStatus();updateLayers()
}
function writable(){
 record()
 const l=currentLayer()
 l.sourceBase=false
 l.c=copySurface(l.c)
 return l.c.getContext('2d',{willReadFrequently:true})
}
const blendNames=new Map([
 ['source-over','Normal'],['multiply','Multiply'],['darken','Darken'],['color-burn','Color Burn'],
 ['screen','Screen'],['lighten','Lighten'],['lighter','Add'],['color-dodge','Color Dodge'],
 ['overlay','Overlay'],['soft-light','Soft Light'],['hard-light','Hard Light'],['difference','Difference'],
 ['exclusion','Exclusion'],['hue','Hue'],['saturation','Saturation'],['color','Color'],['luminosity','Luminosity']
])
for(const [id,title] of blendNames)$('blendLayer').add(new Option(title,id))
const stackList=$('layerList'),stackMenu=$('layerMenu')
let layerDrag=null,solo=null
function uniqueLayerName(name){
 const taken=new Set(doc.layers.map(l=>l.name))
 let candidate=name
 for(let n=2;taken.has(candidate);n++)candidate=name+' '+n
 return candidate
}
function moveLayer(from,to){
 if(stroke||to===from||to<0||to>=doc.layers.length||doc.layers[from].locked)return
 record()
 const [l]=doc.layers.splice(from,1)
 doc.layers.splice(to,0,l);doc.index=to
 updateLayers()
}
function toggleVisibility(i,only){
 const l=doc.layers[i]
 record()
 if(only){
 const prior=solo&&solo.layers.length===doc.layers.length&&solo.layers.every((v,k)=>v===doc.layers[k])?solo:null
 if(prior?.target===l){
 doc.layers.forEach((v,k)=>v.visible=prior.visible[k]);solo=null
 }else{
 solo={layers:doc.layers.slice(),visible:prior?.visible||doc.layers.map(v=>v.visible),target:l}
 doc.layers.forEach(v=>v.visible=v===l)
 }
 }else{solo=null;l.visible=!l.visible}
 updateLayers(false)
}
function updateLayerControls(){
 const l=currentLayer(),below=doc.layers[doc.index-1]
 $('layerCount').textContent=doc.layers.length
 $('blendLayer').value=l.blend
 $('alphaLayer').value=$('opacityNumber').value=l.opacity
 $('lockAlpha').classList.toggle('on',l.alphaLock)
 $('lockAlpha').setAttribute('aria-pressed',String(l.alphaLock))
 for(const id of ['blendLayer','alphaLayer','opacityNumber','lockAlpha'])$(id).disabled=l.locked
 $('undoArt').disabled=!doc.past.length;$('redoArt').disabled=!doc.future.length
 $('deleteLayer').disabled=l.locked||doc.layers.length===1
 $('downLayer').disabled=l.locked||!below
 $('mergeLayer').disabled=l.locked||!below||below.locked||!below.visible||!l.visible
 $('upLayer').disabled=l.locked||doc.index===doc.layers.length-1
}
function selectLayer(i){
 doc.index=i
 for(const r of stackList.children)r.classList.toggle('activeLayer',+r.dataset.index===i)
 updateLayerControls()
 message()
}
function renameInPlace(i){
 const row=stackList.querySelector('[data-index="'+i+'"]')
 const name=row?.querySelector('.layerName')
 if(!name)return
 const l=doc.layers[i],field=document.createElement('input')
 field.value=l.name;field.maxLength=100;field.className='layerInput'
 field.setAttribute('aria-label','Layer name')
 row.draggable=false
 name.replaceWith(field)
 field.onkeydown=e=>{
 e.stopPropagation()
 if(e.key==='Escape'){field.value=l.name;field.blur()}
 if(e.key==='Enter'){e.preventDefault();field.blur()}
 }
 field.onblur=()=>{
 if(field.value.trim()&&field.value.trim()!==l.name&&doc.layers.includes(l)){
 record();l.name=field.value.trim();name.textContent=l.name;updateLayerControls()
 }
 field.replaceWith(name);row.draggable=!l.locked
 }
 field.focus();field.select()
}
function layerButton(label,kind,state){
 const button=document.createElement('button')
 button.className=kind
 button.setAttribute('aria-label',label)
 button.setAttribute('aria-pressed',String(state))
 button.title=label+(kind==='visibility'?' · Alt-click to isolate':'')
 const path=kind==='visibility'?'<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>'+(!state?'<path d="M3 3L21 21"/>':''):'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="'+(state?'M8 10V7a4 4 0 0 1 8 0v3':'M8 10V7a4 4 0 0 1 8 0')+'M12 14v3"/>'
 button.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">'+path+'</svg>'
 return button
}
function updateLayers(reveal=true){
 queueMicrotask(()=>{if(typeof scheduleWorkspace==='function')scheduleWorkspace()})
 drawArt()
 const scroll=stackList.scrollTop
 stackList.replaceChildren()
 for(let i=doc.layers.length-1;i>=0;i--){
 const l=doc.layers[i],row=document.createElement('div'),detail=document.createElement('div')
 const thumb=canvas(88,68),g=thumb.getContext('2d')
 const s=Math.min(88/doc.w,68/doc.h)
 g.imageSmoothingEnabled=false
 g.drawImage(l.c,Math.round((88-doc.w*s)/2),Math.round((68-doc.h*s)/2),Math.max(1,Math.round(doc.w*s)),Math.max(1,Math.round(doc.h*s)))
 const name=document.createElement('span'),sub=document.createElement('small')
 name.className='layerName';name.textContent=l.name;name.title='Double-click to rename'
 sub.textContent=blendNames.get(l.blend)+' · '+l.opacity+'%'+(l.alphaLock?' · α':'')
 detail.append(name,sub)
 const eye=layerButton((l.visible?'Hide ':'Show ')+l.name,'visibility',l.visible)
 const lock=layerButton((l.locked?'Unlock ':'Lock ')+l.name,'layerLock',l.locked)
 eye.onclick=e=>toggleVisibility(i,e.altKey)
 lock.onclick=()=>{record();l.locked=!l.locked;updateLayers(false)}
 row.className='layerRow'+(doc.index===i?' activeLayer':'')+(l.visible?'':' hiddenLayer')
 row.dataset.index=i;row.draggable=!l.locked
 row.append(eye,thumb,detail,lock)
 row.onclick=e=>{if(!e.target.closest('button,input'))selectLayer(i)}
 row.ondblclick=e=>{if(!e.target.closest('button,input')){selectLayer(i);renameInPlace(i)}}
 row.oncontextmenu=e=>{
 if(e.target.closest('input'))return
 e.preventDefault();selectLayer(i)
 for(const b of stackMenu.children)if(b.id!==b.dataset.action)b.disabled=$(b.dataset.action).disabled
 stackMenu.hidden=false
 stackMenu.style.left=clamp(e.clientX,0,innerWidth-stackMenu.offsetWidth-6)+'px'
 stackMenu.style.top=clamp(e.clientY,0,innerHeight-stackMenu.offsetHeight-6)+'px'
 }
 row.ondragstart=e=>{
 if(l.locked||stroke||row.querySelector('input')){e.preventDefault();return}
 selectLayer(i)
 layerDrag={index:i,document:doc}
 e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',l.name)
 }
 row.ondragover=e=>{
 if(layerDrag?.document!==doc)return
 e.preventDefault();e.dataTransfer.dropEffect='move'
 const r=row.getBoundingClientRect()
 const before=e.clientY<r.top+r.height/2
 row.classList.toggle('insertAbove',before);row.classList.toggle('insertBelow',!before)
 }
 row.ondragleave=e=>{if(!row.contains(e.relatedTarget))row.classList.remove('insertAbove','insertBelow')}
 row.ondrop=e=>{
 if(layerDrag?.document!==doc)return
 e.preventDefault();e.stopPropagation()
 const from=layerDrag.index,r=row.getBoundingClientRect()
 const position=i+(e.clientY<r.top+r.height/2?1:0)
 layerDrag=null
 row.classList.remove('insertAbove','insertBelow')
 moveLayer(from,position-(from<position?1:0))
 }
 row.ondragend=()=>{layerDrag=null;for(const child of stackList.children)child.classList.remove('insertAbove','insertBelow')}
 stackList.append(row)
 }
 updateLayerControls()
 stackList.scrollTop=scroll
 if(reveal){
 const r=stackList.querySelector('.activeLayer')
 if(r.offsetTop<stackList.scrollTop)stackList.scrollTop=r.offsetTop
 else if(r.offsetTop+r.offsetHeight>stackList.scrollTop+stackList.clientHeight)stackList.scrollTop=r.offsetTop+r.offsetHeight-stackList.clientHeight
 }
}
$('blendLayer').onchange=e=>{record();currentLayer().blend=e.target.value;e.target.blur();updateLayers()}
$('lockAlpha').onclick=()=>{record();currentLayer().alphaLock=!currentLayer().alphaLock;updateLayers()}
$('alphaLayer').oninput=e=>{
 const l=currentLayer(),value=l.opacity
 $('opacityNumber').value=l.opacity=+e.target.value
 drawArt();l.opacity=value
}
for(const id of ['alphaLayer','opacityNumber'])$(id).onchange=e=>{
 const opacity=clamp(Math.round(+e.target.value),0,100)
 if(opacity!==currentLayer().opacity){record();currentLayer().opacity=opacity}
 e.target.blur();updateLayers()
}
$('foldPalette').onclick=()=>{
 const hidden=$('paletteBody').hidden=!$('paletteBody').hidden
 $('foldPalette').textContent=hidden?'Expand':'Collapse'
 $('foldPalette').setAttribute('aria-expanded',String(!hidden))
}
stackMenu.addEventListener('click',e=>{
 const action=e.target.dataset.action
 if(!action)return
 stackMenu.hidden=true
 if(action!==e.target.id)$(action).click()
})
document.addEventListener('pointerdown',e=>{if(!stackMenu.contains(e.target))stackMenu.hidden=true})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!stackMenu.hidden){stackMenu.hidden=true;e.stopPropagation()}},true)

function applyZoom(){
 const z=doc.z
 paper.style.width=doc.w*z+'px';paper.style.height=doc.h*z+'px'
 paper.style.left=Math.round(doc.x)+'px';paper.style.top=Math.round(doc.y)+'px'
 $('pixelLines').style.backgroundSize=z+'px '+z+'px'
 $('pixelLines').hidden=!$('showGrid').checked||z<5
 drawSelection()
 $('actual').textContent=Math.round(z*100)+'%'
 previewBrush()
}
function zoomArt(scale,x=board.clientWidth/2,y=board.clientHeight/2){
 const z=clamp(scale,.01,128)
 doc.x=x-(x-doc.x)*z/doc.z;doc.y=y-(y-doc.y)*z/doc.z;doc.z=z;applyZoom()
}
function fitArt(){
 if(!doc||!board.clientWidth||!board.clientHeight)return
 const f=Math.min((board.clientWidth-30)/doc.w,(board.clientHeight-30)/doc.h)
 doc.z=f>=1?Math.min(128,Math.floor(f)):Math.max(.01,f)
 doc.x=(board.clientWidth-doc.w*doc.z)/2;doc.y=(board.clientHeight-doc.h*doc.z)/2;applyZoom()
}
function selectArt(i){
 if(stroke||!docs[i])return
 if(doc!==docs[i]){
 if(doc)doc.selection=selection
 doc=docs[i];selection=doc.selection||null
 }
 syncDrawingBase(doc)
 $('fxTab').disabled=false
 drawTabs()
 art.width=doc.w;art.height=doc.h
 if(!doc.z)fitArt();else applyZoom()
 $('info').textContent=doc.w+' × '+doc.h+' px'
 updateLayers()
}
function newArt(name,w,h,c=null,layers=null,index=null){
 if(w*h>32e6)throw Error('Canvas exceeds 32 MP')
 const set=layers||(c?[paintLayer('Base',c),paintLayer('Paint',canvas(w,h))]:[paintLayer('Layer 1',canvas(w,h))])
 const base=name
 for(let k=2;docs.some(d=>d.name===name);k++)name=base+' ('+k+')'
 const i=docs.push({name,w,h,revision:0,saved:0,layers:set,index:index??set.length-1,past:[],future:[]})-1
 selectArt(i)
}
function regionArt(){
 if(!active&&!photo)return
 if(active&&active.w*active.h>32e6)throw Error('Output exceeds 32 MP.')
 if(!active){
 if(W*H>32e6)throw Error('Output exceeds 32 MP.')
 $('whole').click()
 }
 const linked=linkedDrawings.get(active.uid)
 if(linked){
 if(!docs.includes(linked))docs.push(linked)
 selectArt(docs.indexOf(linked));return
 }
 const c=canvas(1,1)
 sourceRender(active,c)
 newArt(active.name,c.width,c.height,c)
 doc.layers[0].sourceBase=true;doc.layers[0].geometry=geometryKey(active)
 linkDrawing(doc,active)
}
function enterPaint(){
 $('fromRegion').disabled=!active&&!photo
 if((active&&active.w*active.h<=32e6)||(!active&&photo&&!draft?.length&&W*H<=32e6))regionArt()
 else if(doc)selectArt(docs.indexOf(doc))
 else newArt('texture',128,128)
}
$('retouch').onclick=$('paintRegion').onclick=()=>{
 if(!active)return
 if(active.w*active.h>32e6){message('Output exceeds 32 MP.');return}
 switchMode('draw')
}
let revisionCounter=0,movingTab=null
const strip=$('documents')
function tabStatus(){
 const current=strip.querySelector('[aria-selected=true]')
 if(current)current.classList.toggle('dirty',doc.saved!==doc.revision)
}
function closeArt(d){
 if(stroke)return
 if(!items.some(q=>q.uid===d.uid)&&d.saved!==d.revision&&!confirm('Close “'+d.name+'” without saving your changes?'))return
 const i=docs.indexOf(d)
 docs.splice(i,1)
 if(!docs.length){doc=null;selection=null;newArt('texture',128,128)}
 else if(d===doc)selectArt(Math.min(i,docs.length-1))
 else drawTabs()
}
function drawTabs(){
 const prev=strip.scrollLeft
 strip.replaceChildren()
 docs.forEach((d,i)=>{
 const wrap=document.createElement('div'),b=document.createElement('button'),close=document.createElement('button')
 wrap.className='docTab'+(d===doc?' current':'')
 b.setAttribute('role','tab')
 b.setAttribute('aria-selected',String(d===doc))
 b.tabIndex=d===doc?0:-1
 b.textContent=d.name;b.title=d.name+' · '+d.w+' × '+d.h+' px'
 b.classList.toggle('dirty',d.saved!==d.revision)
 b.onclick=()=>selectArt(i)
 b.onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
 e.preventDefault()
 selectArt(e.key==='Home'?0:e.key==='End'?docs.length-1:(i+docs.length+(e.key==='ArrowRight'?1:-1))%docs.length)
 strip.querySelector('[aria-selected=true]').focus()
 }
 close.textContent='×';close.title='Close '+d.name;close.setAttribute('aria-label',close.title)
 close.onclick=()=>closeArt(d)
 wrap.onauxclick=e=>{if(e.button===1)closeArt(d)}
 wrap.draggable=true
 wrap.ondragstart=e=>{movingTab=d;e.dataTransfer.setData('text/plain',d.name);e.dataTransfer.effectAllowed='move'}
 wrap.ondragover=e=>{if(movingTab){e.preventDefault();wrap.classList.add('dropTarget')}}
 wrap.ondragleave=()=>wrap.classList.remove('dropTarget')
 wrap.ondragend=()=>{movingTab=null;wrap.classList.remove('dropTarget')}
 wrap.ondrop=e=>{
 if(!movingTab)return
 e.preventDefault();e.stopPropagation()
 docs.splice(docs.indexOf(movingTab),1);docs.splice(i,0,movingTab)
 movingTab=null;drawTabs()
 }
 wrap.append(b,close);strip.append(wrap)
 })
 strip.scrollLeft=prev
 const current=strip.querySelector('.current')
 if(current.offsetLeft<strip.scrollLeft)strip.scrollLeft=current.offsetLeft
 else if(current.offsetLeft+current.offsetWidth>strip.scrollLeft+strip.clientWidth)strip.scrollLeft=current.offsetLeft+current.offsetWidth-strip.clientWidth
}
strip.onwheel=e=>{
 if(strip.scrollWidth>strip.clientWidth){e.preventDefault();strip.scrollLeft+=e.deltaX||e.deltaY}
}
$('plusArt').onclick=()=>$('blank').click()

$('blank').onclick=()=>$('newDialog').showModal()
$('cancelArt').onclick=()=>$('newDialog').close()
$('newForm').onsubmit=e=>{
 e.preventDefault()
 const w=+$('artW').value,h=+$('artH').value
 if(w*h>32e6){$('artW').setCustomValidity('Max 32 MP');$('artW').reportValidity();return}
 newArt($('artName').value.trim()||'texture',w,h);$('newDialog').close()
}
$('newForm').oninput=()=>$('artW').setCustomValidity('')
$('fromRegion').onclick=()=>{try{regionArt()}catch(e){message(e.message)}}
$('fromMap').onclick=()=>newArt(genFile().slice(0,-4),genTile.width,genTile.height,copySurface(genTile))
$('fitArt').onclick=fitArt
$('actual').onclick=()=>zoomArt(1)
$('artPlus').onclick=()=>zoomArt(doc.z<1?Math.min(1,doc.z*2):doc.z+1)
$('artMinus').onclick=()=>zoomArt(doc.z<=1?doc.z/2:doc.z-1)
$('showGrid').onchange=applyZoom
$('undoArt').onclick=()=>restoreArt('past','future')
$('redoArt').onclick=()=>restoreArt('future','past')
$('newLayer').onclick=()=>{record();doc.layers.splice(++doc.index,0,paintLayer(uniqueLayerName('Layer '+(doc.layers.length+1))));updateLayers()}
$('copyLayer').onclick=()=>{record();const l=currentLayer();doc.layers.splice(++doc.index,0,{...l,sourceBase:false,locked:false,name:uniqueLayerName(l.name+' copy')});updateLayers()}
$('deleteLayer').onclick=()=>{record();doc.layers.splice(doc.index,1);doc.index=Math.max(0,doc.index-1);updateLayers()}
for(const [id,d] of [['upLayer',1],['downLayer',-1]])$(id).onclick=()=>{
 moveLayer(doc.index,doc.index+d)
}
$('mergeLayer').onclick=()=>{
 record();const pair=doc.layers.splice(doc.index-1,2),merged=paintLayer(pair[0].name)
 composite(merged.c,pair);doc.layers.splice(--doc.index,0,merged);updateLayers()
}

const hotkeys={b:'Pencil',e:'Eraser',i:'Pick',g:'Fill',l:'Line',r:'Rectangle',o:'Ellipse',s:'Select',q:'Lasso',w:'Wand',m:'Move',h:'Pan'}
const brushGhost=$('brushGhost')
let optionHeld=false,holdI=false,pickPointer=null,brushPoint=null
function showPicker(held){
 optionHeld=held
 const picking=held||holdI||pickPointer!==null
 if(!picking&&stroke?.tool==='Pick'){
 const {id,start,gesture,secondary}=stroke
 if(gesture)sampleInk(start,secondary)
 stroke=null
 if(board.hasPointerCapture(id))board.releasePointerCapture(id)
 }
 board.classList.toggle('picking',picking)
 for(const el of $('toolList').children)el.classList.toggle('selected',el.textContent===(picking?'Pick':tool))
 previewBrush()
}
function resetPicker(){
 holdI=false;pickPointer=null;brushPoint=null
 showPicker(false)
}
function brushWidth(){return clamp(Math.round(+$('brush').value),1,128)}
function previewBrush(){
 const size=stroke?.size||brushWidth()
 if($('brushSize').textContent!==size+' px')$('brushSize').textContent=size+' px'
 const visible=mode==='draw'&&doc&&brushPoint&&!panKey&&!board.classList.contains('picking')&&
 ['Pencil','Eraser','Line','Rectangle','Ellipse'].includes(tool)&&(!stroke||stroke.size)&&currentLayer().visible&&!currentLayer().locked
 const p=visible&&atPixel(brushPoint)
 if(!p||p.x<0||p.y<0||p.x>=doc.w||p.y>=doc.h){
 brushGhost.hidden=true;board.classList.remove('brushing');return
 }
 const w=board.clientWidth,h=board.clientHeight,z=doc.z,r=Math.floor(size/2)
 if(brushGhost.width!==w||brushGhost.height!==h){brushGhost.width=w;brushGhost.height=h}
 brushGhost.hidden=false
 board.classList.toggle('brushing',z>=4)
 const g=brushGhost.getContext('2d')
 g.clearRect(0,0,w,h)
 g.save()
 g.translate(Math.round(doc.x),Math.round(doc.y))
 g.fillStyle=stroke?.color||$('ink').value
 const erase=tool==='Eraser'
 const mask=stroke?.mask??+$('brushMask').value
 const layer=currentLayer()
 const alpha=layer.alphaLock
 g.globalAlpha=erase ? .3 : layer.opacity/100
 if(erase)g.fillStyle='#ffffff'
 const x=p.x-r,y=p.y-r
 if(!stroke&&!alpha&&!selection&&mask===1&&!$('wrap').checked&&!$('symX').checked&&!$('symY').checked){
 const x0=Math.max(0,x),y0=Math.max(0,y)
 g.fillRect(x0*z,y0*z,(Math.min(x+size,doc.w)-x0)*z,(Math.min(y+size,doc.h)-y0)*z)
 }else if(!stroke&&!(erase&&layer.alphaLock)){
 visitBrush(p.x,p.y,size,mask,(i,j)=>{
 if(selection&&!insidePixels(selection,i,j))return
 g.fillRect(i*z,j*z,z,z)
 })
 if(alpha){
 g.globalAlpha=1;g.globalCompositeOperation='destination-in'
 g.imageSmoothingEnabled=false
 g.drawImage(layer.c,0,0,doc.w*z,doc.h*z)
 g.globalCompositeOperation='source-over'
 }
 }
 g.globalAlpha=1
 const left=Math.round(x*z),top=Math.round(y*z),span=Math.max(1,Math.round(size*z))
 g.strokeStyle='#101218';g.lineWidth=3
 g.strokeRect(left-1.5,top-1.5,span+3,span+3)
 g.strokeStyle='#fff';g.lineWidth=1
 g.strokeRect(left-1.5,top-1.5,span+3,span+3)
 g.restore()
}
function trackBrush(e){
 brushPoint=e.pointerType==='touch'?null:{clientX:e.clientX,clientY:e.clientY}
 previewBrush()
}
board.onpointerenter=trackBrush
board.onpointerleave=()=>{brushPoint=null;previewBrush()}
$('tools').addEventListener('input',previewBrush)
$('tools').addEventListener('change',previewBrush)
function sampleInk(p,secondary){
 if(p.x<0||p.y<0||p.x>=doc.w||p.y>=doc.h)return
 const rgba=art.getContext('2d').getImageData(p.x,p.y,1,1).data
 if(!rgba[3])return
 if(secondary)$('ink2').value=rgbHex(rgba)
 else ink(rgbHex(rgba))
}
function chooseTool(name){
 tool=name==='Pick'?'Pencil':name
 $('wandOptions').hidden=name!=='Wand'
 if(doc)drawSelection()
 showPicker(optionHeld)
 board.style.cursor=name==='Pan'?'grab':name==='Move'?'move':'crosshair'
}
for(const [key,name] of Object.entries(hotkeys)){
 const b=document.createElement('button');b.textContent=name;b.title=name==='Pick'?'I · Hold Option / Alt':key.toUpperCase();b.onclick=()=>chooseTool(name)
 if(name==='Pick'){
 b.onclick=null;b.title='Hold and drag to sample · Option / Alt / I'
 b.onpointerdown=e=>{
 if(stroke)return
 pickPointer=e.pointerId;b.setPointerCapture(pickPointer);showPicker(optionHeld)
 }
 b.onpointermove=e=>{if(pickPointer===e.pointerId)sampleInk(atPixel(e),false)}
 b.onlostpointercapture=b.onpointercancel=b.onpointerup=e=>{
 if(pickPointer!==e.pointerId)return
 if(e.type==='pointerup')sampleInk(atPixel(e),false)
 pickPointer=null;showPicker(optionHeld)
 }
 }
 $('toolList').append(b)
}
chooseTool(tool)
function atPixel(e){
 const r=paper.getBoundingClientRect()
 return pt(Math.floor((e.clientX-r.left)/doc.z),Math.floor((e.clientY-r.top)/doc.z))
}
function runLine(a,b,stamp){
 let x=a.x,y=a.y,dx=Math.abs(b.x-x),dy=-Math.abs(b.y-y),sx=x<b.x?1:-1,sy=y<b.y?1:-1,err=dx+dy
 while(true){
 stamp(x,y)
 if(x===b.x&&y===b.y)return
 const d=err*2
 if(d>=dy){err+=dy;x+=sx}
 if(d<=dx){err+=dx;y+=sy}
 }
}
function visitBrush(x,y,size,mask,mark){
 const {w,h}=doc,r=Math.floor(size/2)
 const wrap=$('wrap').checked,mx=$('symX').checked,my=$('symY').checked
 function visit(i,j){
 if(wrap){i=(i%w+w)%w;j=(j%h+h)%h}
 if(i<0||j<0||i>=w||j>=h||mask<1&&bayer(i,j,4)>=mask)return
 mark(i,j)
 }
 for(let i=x-r;i<x-r+size;i++)for(let j=y-r;j<y-r+size;j++){
 visit(i,j)
 if(mx)visit(w-1-i,j)
 if(my)visit(i,h-1-j)
 if(mx&&my)visit(w-1-i,h-1-j)
 }
}
function stamp(x,y){
 const {g,size,mask,tool:t}=stroke
 if(currentLayer().alphaLock)g.globalCompositeOperation='source-atop'
 const r=Math.floor(size/2)
 if(mask===1&&!$('wrap').checked&&!$('symX').checked&&!$('symY').checked){
 if(t==='Eraser')g.clearRect(x-r,y-r,size,size)
 else g.fillRect(x-r,y-r,size,size)
 return
 }
 visitBrush(x,y,size,mask,(i,j)=>{
 if(t==='Eraser')g.clearRect(i,j,1,1)
 else g.fillRect(i,j,1,1)
 })
}
function bucket(p){
 const {g,color}=stroke,{w,h}=doc
 if(selection&&!insidePixels(selection,p.x,p.y))return
 const im=g.getImageData(0,0,w,h),a=new Uint32Array(im.data.buffer)
 const seed=p.y*w+p.x,old=a[seed],rgba=new Uint8Array([...color.slice(1).match(/../g).map(s=>parseInt(s,16)),255])
 if(currentLayer().alphaLock){if(!im.data[4*seed+3])return;rgba[3]=im.data[4*seed+3]}
 const value=new Uint32Array(rgba.buffer)[0]
 if(old===value)return
 const todo=new Int32Array(w*h)
 let len=0
 function push(k){
 if(selection&&!insidePixels(selection,k%w,Math.floor(k/w)))return
 if(a[k]===old){a[k]=value;todo[len++]=k}}
 push(seed)
 while(len){
 const k=todo[--len]
 if(k%w)push(k-1)
 if(k%w<w-1)push(k+1)
 if(k>=w)push(k-w)
 if(k<w*(h-1))push(k+w)
 }
 g.putImageData(im,0,0)
}
function perfectStamp(x,y){
 const {g,old,pen}=stroke,{a,b,marked}=pen
 if(b&&x===b.x&&y===b.y)return
 if(a&&Math.abs(x-a.x)===1&&Math.abs(y-a.y)===1&&Math.abs(b.x-a.x)+Math.abs(b.y-a.y)===1&&Math.abs(x-b.x)+Math.abs(y-b.y)===1){
 g.save();g.globalCompositeOperation='source-over'
 for(const k of pen.fresh){
 const u=k%doc.w,v=Math.floor(k/doc.w)
 g.clearRect(u,v,1,1);g.drawImage(old,u,v,1,1,u,v,1,1);marked.delete(k)
 }
 g.restore()
 }else pen.a=b
 pen.b=pt(x,y);pen.fresh=[]
 const xs=$('symX').checked?[x,doc.w-1-x]:[x],ys=$('symY').checked?[y,doc.h-1-y]:[y]
 for(let u of xs)for(let v of ys){
 u=(u%doc.w+doc.w)%doc.w;v=(v%doc.h+doc.h)%doc.h
 const k=v*doc.w+u
 if(!marked.has(k)){marked.add(k);pen.fresh.push(k)}
 }
 stamp(x,y)
}
function trace(p){
 const {g,tool:t,start:a,old}=stroke
 if(t==='Pencil'||t==='Eraser'){
 runLine(stroke.last,p,stroke.pen?perfectStamp:stamp);stroke.last=p
 }else if(t==='Fill')bucket(p)
 else{
 g.globalCompositeOperation='source-over'
 g.clearRect(0,0,doc.w,doc.h)
 g.drawImage(old,0,0)
 if(t==='Line')runLine(a,p,stamp)
 else{
 const x0=Math.min(a.x,p.x),x1=Math.max(a.x,p.x),y0=Math.min(a.y,p.y),y1=Math.max(a.y,p.y)
 const filled=$('solid').checked
 if(t==='Rectangle'){
 for(let y=y0;y<=y1;y++){
 if(filled||y===y0||y===y1)runLine(pt(x0,y),pt(x1,y),stamp)
 else{stamp(x0,y);stamp(x1,y)}
 }
 }else{
 const cx=(x0+x1)/2,cy=(y0+y1)/2,rx=(x1-x0)/2,ry=(y1-y0)/2
 for(let y=y0;y<=y1;y++){
 const d=rx*Math.sqrt(Math.max(0,1-((y-cy)/(ry||1))**2))
 const left=Math.round(cx-d),right=Math.round(cx+d)
 if(filled)runLine(pt(left,y),pt(right,y),stamp)
 else{stamp(left,y);stamp(right,y)}
 }
 for(let x=x0;x<=x1;x++){
 const d=ry*Math.sqrt(Math.max(0,1-((x-cx)/(rx||1))**2))
 stamp(x,Math.round(cy-d));stamp(x,Math.round(cy+d))
 }
 }
 }
 }
 drawArt()
}
board.oncontextmenu=e=>e.preventDefault()
board.onwheel=e=>{
 e.preventDefault()
 if(stroke)return
 const r=board.getBoundingClientRect()
 zoomArt(e.deltaY<0?(doc.z>=1?doc.z+1:Math.min(1,doc.z*2)):(doc.z<=1?doc.z/2:doc.z-1),e.clientX-r.left,e.clientY-r.top)
}
board.onpointerdown=e=>{
 if(stroke)return
 const p=atPixel(e)
 if(optionHeld!==(!e.shiftKey&&e.altKey))showPicker(e.altKey&&!e.shiftKey)
 const pick=optionHeld||holdI
 if(panKey||e.button===1||tool==='Pan'&&!pick){
 board.setPointerCapture(e.pointerId)
 stroke={tool:'Pan',dx:doc.x-e.clientX,dy:doc.y-e.clientY,id:e.pointerId}
 return
 }
 if(!pick&&e.target.dataset.corner){beginPixelMove(p,e,e.target.dataset.corner);return}
 if(p.x<0||p.y<0||p.x>=doc.w||p.y>=doc.h)return
 if(pick){
 board.setPointerCapture(e.pointerId)
 const gesture=optionHeld&&!holdI&&(tool==='Move'||pixelSelector())
 stroke={tool:'Pick',id:e.pointerId,start:p,gesture,secondary:e.button===2}
 if(!gesture)sampleInk(p,stroke.secondary)
 return
 }
 if(tool==='Move'){beginPixelMove(p,e);return}
 if(pixelSelector()){
 const how=e.shiftKey?(e.altKey?'and':'add'):e.altKey?'sub':$('selectMode').value
 if(selection&&insidePixels(selection,p.x,p.y)&&!e.shiftKey&&$('selectMode').value==='new'){
 beginPixelMove(p,e);return
 }
 if(tool==='Wand'){combinePixels(wandPixels(p),how,selection);return}
 board.setPointerCapture(e.pointerId)
 stroke={id:e.pointerId,tool,start:p,points:[p],before:selection,how}
 previewPixels(p);return
 }
 if(currentLayer().locked){message('Unlock this layer to edit');return}
 if(currentLayer().alphaLock&&tool==='Eraser'){message('Disable Lock alpha to erase');return}
 if(!currentLayer().visible){message('Enable the layer first');return}
 message()
 board.setPointerCapture(e.pointerId)
 const old=currentLayer().c,g=writable()
 if(selection&&tool!=='Fill'){g.save();clipPixels(g,selection)}
 const color=g.fillStyle=e.button===2?$('ink2').value:$('ink').value
 stroke={tool,id:e.pointerId,start:p,last:p,old,g,color,size:brushWidth(),mask:+$('brushMask').value}
 if(tool==='Pencil'&&stroke.size===1&&$('perfectPen').checked)stroke.pen={marked:new Set()}
 trace(p)
}
board.onpointermove=e=>{
 if(optionHeld&&!e.altKey)showPicker(false)
 trackBrush(e)
 const p=atPixel(e)
 $('coords').textContent=p.x+', '+p.y
 if(!stroke&&pixelSelector())board.style.cursor=selection&&insidePixels(selection,p.x,p.y)&&!e.shiftKey&&$('selectMode').value==='new'?'move':'crosshair'
 if(!stroke||stroke.id!==e.pointerId)return
 if(stroke.tool==='Pick'){
 const {gesture,start,secondary}=stroke
 if(!gesture){sampleInk(p,secondary);return}
 if(start.x===p.x&&start.y===p.y)return
 stroke=null
 if(tool==='Move'||selection&&insidePixels(selection,start.x,start.y)&&$('selectMode').value==='new'){
 if(!beginPixelMove(start,{pointerId:e.pointerId,altKey:true}))return
 }else if(tool==='Wand'){
 combinePixels(wandPixels(start),'sub',selection);return
 }else{
 stroke={tool,id:e.pointerId,start,points:[start],before:selection,how:'sub'}
 previewPixels(start)
 }
 showPicker(false)
 }
 if(stroke.tool==='Move'){dragPixels(p,e.shiftKey);return}
 if(stroke.points){previewPixels(p);return}
 if(stroke.tool==='Pan'){doc.x=stroke.dx+e.clientX;doc.y=stroke.dy+e.clientY;applyZoom()}
 else if(stroke.tool!=='Fill'){
 if(!$('wrap').checked){p.x=clamp(p.x,0,doc.w-1);p.y=clamp(p.y,0,doc.h-1)}
 else{p.x=clamp(p.x,-doc.w,2*doc.w);p.y=clamp(p.y,-doc.h,2*doc.h)}
 trace(p)
 }
}
board.onpointerup=board.onlostpointercapture=board.onpointercancel=e=>{
 if(stroke?.id!==e.pointerId)return
 if(stroke.tool==='Pick'){
 if(e.type==='pointerup')sampleInk(atPixel(e),stroke.secondary)
 stroke=null
 return
 }
 if(stroke.points||stroke.tool==='Move'){
 if(e.type==='pointerup'){
 if(stroke.points)previewPixels(atPixel(e))
 else dragPixels(atPixel(e),e.shiftKey)
 }
 finishPixels(e.type!=='pointerup');showPicker(e.altKey&&!e.shiftKey);return
 }
 stroke.g?.restore();stroke=null;updateLayers()
}
board.addEventListener('pointerup',previewBrush)
board.addEventListener('pointerdown',previewBrush)
function paletteView(){
 queueMicrotask(()=>{if(typeof scheduleWorkspace==='function')scheduleWorkspace()})
 selected=clamp(selected,0,swatchSet.length-1)
 $('colorGrid').replaceChildren()
 swatchSet.forEach((v,i)=>{
 const b=document.createElement('button')
 b.style.background=v;b.title=v;b.classList.toggle('picked',i===selected)
 b.onclick=()=>{selected=i;ink(v);paletteView()}
 b.oncontextmenu=e=>{e.preventDefault();$('ink2').value=v}
 $('colorGrid').append(b)
 })
 $('rmColor').disabled=swatchSet.length<2
 $('putColor').disabled=swatchSet.length>=256
}
function palettes(){
 const list=$('paletteList')
 list.replaceChildren(new Option('Custom',''),new Option('Studio','base'))
 for(const name of Object.keys(schemes))list.add(new Option(name,'preset:'+name))
 for(const name of Object.keys(savedPalettes))list.add(new Option(name,'saved:'+name))
 list.value='base'
}
function useColors(arr){
 if(!Array.isArray(arr)||!arr.length||!arr.every(s=>typeof s==='string'&&/^#[a-f0-9]{6}$/i.test(s)))throw Error('Invalid palette')
 swatchSet=arr.slice(0,256)
 selected=0;ink(swatchSet[0]);paletteView()
}
$('paletteList').onchange=()=>{
 const id=$('paletteList').value
 if(id)useColors(id==='base'?baseColors:id.startsWith('saved:')?savedPalettes[id.slice(6)]:schemes[id.slice(7)])
}
$('ink').oninput=()=>$('hex').value=$('ink').value
$('hex').onchange=()=>{
 const v=$('hex').value.replace('#','')
 ink(/^[0-9a-f]{6}$/i.test(v)?'#'+v:$('ink').value)
}
$('swapColors').onclick=()=>{const c=$('ink').value;ink($('ink2').value);$('ink2').value=c}
for(const id of ['putColor','setColor','rmColor'])$(id).onclick=()=>{
 if(id==='putColor'){swatchSet.push($('ink').value);selected=swatchSet.length-1}
 if(id==='setColor')swatchSet[selected]=$('ink').value
 if(id==='rmColor')swatchSet.splice(selected,1)
 $('paletteList').value='';paletteView()
}
function extractColors(c){
 const v=colorTable(c.getContext('2d').getImageData(0,0,c.width,c.height).data,256).map(rgbHex)
 if(!v.length){message('No visible pixels');return}
 $('paletteList').value='';useColors(v)
}
$('getColors').onclick=()=>extractColors(art)
$('keepColors').onclick=()=>{$('palName').value=doc.name;$('paletteDialog').showModal()}
$('cancelPal').onclick=()=>$('paletteDialog').close()
$('paletteForm').onsubmit=e=>{
 e.preventDefault()
 const name=$('palName').value.trim()
 if(!name)return
 if(Object.hasOwn(savedPalettes,name)&&!confirm('Replace palette '+name+'?'))return
 savedPalettes={...savedPalettes,[name]:swatchSet.slice()}
 try{localStorage.setItem('pixelPalettes',JSON.stringify(savedPalettes));message()}
 catch{message('Session only. Export a palette file to keep it.')}
 palettes();$('paletteList').value='saved:'+name;$('paletteDialog').close()
}
$('outColors').onclick=()=>{
 const ext=$('palType').value.toLowerCase(),name=doc.name+'_palette.'+ext
 if(ext==='png'){
 const c=canvas(swatchSet.length,1),g=c.getContext('2d')
 swatchSet.forEach((s,i)=>{g.fillStyle=s;g.fillRect(i,0,1,1)})
 c.toBlob(b=>download(b,name));return
 }
 let data=JSON.stringify(swatchSet)
 if(ext==='hex')data=swatchSet.map(c=>c.slice(1)).join('\n')
 if(ext==='gpl')data='GIMP Palette\nName: Palette\nColumns: 8\n'+swatchSet.map(s=>s.slice(1).match(/../g).map(a=>parseInt(a,16)).join(' ')+' '+s).join('\n')
 download(new Blob([data],{type:'text/plain'}),name)
}
async function artImage(src){
 const im=new Image()
 im.src=src;await im.decode()
 if(!im.naturalWidth||im.naturalWidth*im.naturalHeight>32e6)throw Error('Max 32 MP')
 const c=canvas(im.naturalWidth,im.naturalHeight);c.getContext('2d').drawImage(im,0,0)
 return c
}
async function fileImage(file){
 const url=URL.createObjectURL(file)
 try{return await artImage(url)}finally{URL.revokeObjectURL(url)}
}
$('readColors').onclick=()=>$('colorFile').click()
$('colorFile').onchange=async e=>{
 const f=e.target.files[0];e.target.value=''
 if(!f)return
 try{
 if(f.type==='image/png'){
 const c=await fileImage(f)
 if(c.height===1&&c.width<=256){
 const data=c.getContext('2d').getImageData(0,0,c.width,1).data
 useColors(Array.from({length:c.width},(_,i)=>rgbHex(data.slice(4*i,4*i+3))));$('paletteList').value=''
 }else extractColors(c)
 return
 }
 const s=await f.text()
 let arr
 if(s.startsWith('GIMP Palette'))arr=s.split(/\r?\n/).map(line=>line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)/)).filter(Boolean).map(m=>rgbHex(m.slice(1,4).map(Number)))
 else if(s.trim().startsWith('['))arr=JSON.parse(s)
 else arr=(s.match(/\b[a-f\d]{6}\b/ig)||[]).map(v=>'#'+v)
 useColors(arr);$('paletteList').value=''
 }catch{message('Cannot open palette')}
}
$('project').onclick=()=>{
 const data={version:1,name:doc.name,index:doc.index,palette:swatchSet,layers:doc.layers.map(({c,...l})=>({...l,image:c.toDataURL()}))}
 download(new Blob([JSON.stringify(data)],{type:'application/json'}),doc.name+'.pixel.json')
 doc.saved=doc.revision;tabStatus()
}
async function openDrawing(file){
 if(!file)return
 try{
 if(file.name.endsWith('.json')){
 const data=JSON.parse(await file.text())
 if(data.version!==1||!data.layers?.length||typeof data.name!=='string')throw Error()
 const layers=[]
 for(const l of data.layers){
 if(!l.image.startsWith('data:image/png;base64,')||typeof l.name!=='string'||!Number.isFinite(l.opacity))throw Error()
 const c=await artImage(l.image)
 if(layers.length&&(c.width!==layers[0].c.width||c.height!==layers[0].c.height))throw Error()
 layers.push({...paintLayer(l.name,c),opacity:clamp(l.opacity,0,100),visible:!!l.visible,locked:!!l.locked,alphaLock:!!l.alphaLock,blend:blendNames.has(l.blend)?l.blend:"source-over"})
 }
 useColors(data.palette);$('paletteList').value=''
 newArt(data.name,layers[0].c.width,layers[0].c.height,null,layers,clamp(data.index|0,0,layers.length-1))
 }else{
 const c=await fileImage(file)
 newArt(file.name.replace(/\.[^.]*$/,''),c.width,c.height,c)
 }
 doc.imported=true
 }catch{message('Cannot open drawing. Use an image up to 32 MP or a pixel project.')}
}
$('openPaint').onclick=()=>$('artFile').click()
async function openDrawings(files){for(const file of Array.from(files))await openDrawing(file)}
$('artFile').onchange=e=>{openDrawings(e.target.files);e.target.value=''}
$('artPNG').onclick=()=>{
 const name=doc.name+'.png'
 art.toBlob(blob=>blob?download(blob,name):message('Cannot export PNG'))
}
$('toEditor').onclick=()=>{
 const c=copySurface(art)
 load(c,doc.name+'.png');snapshot();create([pt(0,0),pt(W,0),pt(W,H),pt(0,H)])
 active.name=doc.name+'_'+seq
 if(!doc.uid)linkDrawing(doc,active)
 refresh()
}
window.addEventListener('keydown',e=>{
 if(mode==='draw'&&!stroke&&!document.querySelector('dialog[open]')&&e.key==='Alt'){
 e.preventDefault()
 showPicker(!e.shiftKey);return
 }
 if(optionHeld&&e.key==='Shift')showPicker(false)
 if(stroke&&e.code==='Escape'&&(stroke.points||stroke.tool==='Move')){finishPixels(true);return}
 if(mode!=='draw'||stroke||document.querySelector('dialog[open]')||['INPUT','SELECT'].includes(e.target.tagName))return
 const k=e.code.slice(3).toLowerCase()
 if(e.ctrlKey||e.metaKey){
 if(k==='j'&&selection){e.preventDefault();splitPixels(e.shiftKey);return}
 if(k==='d'||k==='i'&&e.shiftKey){e.preventDefault();$(k==='d'?'deselect':'invertPixels').click();return}
 const action={KeyJ:'copyLayer',KeyE:'mergeLayer',BracketLeft:'downLayer',BracketRight:'upLayer'}[e.code]
 if(action){e.preventDefault();$(action).click();return}
 if(k==='a'){e.preventDefault();$('allPixels').click()}
 if(k==='c'||k==='x'||k==='v'&&artClip){e.preventDefault();$(k==='c'?'copyArt':k==='x'?'cutArt':'pasteArt').click()}
 if(k==='z'||k==='y'){e.preventDefault();$(e.shiftKey||k==='y'?'redoArt':'undoArt').click()}
 if(k==='s'){e.preventDefault();$('project').click()}
 return
 }
 const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.code]
 if(delta&&(selection||tool==='Move')){
 e.preventDefault()
 if(beginPixelMove(pt(0,0),e)){
 const n=e.shiftKey?10:1
 dragPixels(pt(delta[0]*n,delta[1]*n));finishPixels(false)
 }
 return
 }
 if(e.code==='Escape')$('deselect').click()
 if(e.code==='Delete'||e.code==='Backspace'){e.preventDefault();clearSelection()}
 if(e.code==='Space'){e.preventDefault();panKey=true;previewBrush()}
 if(k==='i'){holdI=true;showPicker(optionHeld);return}
 if(hotkeys[k])chooseTool(hotkeys[k])
 if(k==='x')$('swapColors').click()
 if(e.code==='BracketLeft'||e.code==='BracketRight')$('brush').value=clamp(+$('brush').value+(e.code==='BracketLeft'?-1:1),1,128)
 if(k==='x'||e.code.startsWith('Bracket'))previewBrush()
})
window.addEventListener('keyup',e=>{
 if(e.code==='Space'){panKey=false;previewBrush()}
 if(e.code==='KeyI'){holdI=false;showPicker(optionHeld)}
 if(e.key==='Alt'||e.code==='AltLeft'||e.code==='AltRight')showPicker(false)
 else if(e.key==='Shift')showPicker(mode==='draw'&&e.altKey&&!stroke)
})
window.addEventListener('blur',()=>{panKey=false;resetPicker()})
document.addEventListener('visibilitychange',()=>{if(document.hidden)resetPicker()})
window.addEventListener('drop',e=>{if(mode==='draw'&&e.dataTransfer.files.length)openDrawings(e.dataTransfer.files)})
window.addEventListener('paste',e=>{if(mode==='draw')openDrawing(e.clipboardData.files[0])})
new ResizeObserver(()=>{if(mode==='draw'&&doc&&!doc.z)fitArt()}).observe(board)
palettes();paletteView()
function pixelSelector(){return ['Select','Lasso','Wand'].includes(tool)}
function pixelBounds(){return {x:0,y:0,w:doc.w,h:doc.h}}
function insidePixels(a,x,y){
 x-=a.x;y-=a.y
 return x>=0&&y>=0&&x<a.w&&y<a.h&&(!a.mask||a.mask[y*a.w+x]===1)
}
function trimPixels(mask,w,h,x=0,y=0){
 let left=w,right=-1,top=h,bottom=-1,count=0
 for(let i=0;i<mask.length;i++)if(mask[i]){
 const u=i%w,v=Math.floor(i/w)
 left=Math.min(u,left);right=Math.max(u,right);top=Math.min(top,v);bottom=v;count++
 }
 if(!count)return null
 const a={x:x+left,y:y+top,w:right-left+1,h:bottom-top+1}
 if(count<a.w*a.h){
 if(a.w===w&&a.h===h)a.mask=mask
 else{
 a.mask=new Uint8Array(a.w*a.h)
 for(let j=0;j<a.h;j++)a.mask.set(mask.subarray((top+j)*w+left,(top+j)*w+right+1),j*a.w)
 }
 }
 return a
}
function combinePixels(next,how,prev){
 if(how==='new'||!prev&&how==='add')selection=next
 else{
 const mask=new Uint8Array(doc.w*doc.h)
 for(let y=0,k=0;y<doc.h;y++)for(let x=0;x<doc.w;x++,k++){
 const a=prev&&insidePixels(prev,x,y),b=next&&insidePixels(next,x,y)
 mask[k]=how==='add'?a||b:how==='and'?a&&b:a&&!b
 }
 selection=trimPixels(mask,doc.w,doc.h)
 }
 drawSelection()
}
function wandPixels(p){
 const {w,h}=doc,data=currentLayer().c.getContext('2d').getImageData(0,0,w,h).data
 const seed=p.y*w+p.x,t=clamp(+$('wandRange').value,0,255),mask=new Uint8Array(w*h)
 function matches(i){
 for(let c=0;c<4;c++)if(Math.abs(data[i*4+c]-data[seed*4+c])>t)return false
 return true
 }
 if($('adjacent').checked){
 const stack=new Int32Array(w*h)
 let len=0
 function visit(i){if(!mask[i]&&matches(i)){mask[i]=1;stack[len++]=i}}
 visit(seed)
 while(len){
 const i=stack[--len]
 if(i%w)visit(i-1)
 if(i%w<w-1)visit(i+1)
 if(i>=w)visit(i-w)
 if(i<w*h-w)visit(i+w)
 }
 }else for(let i=0;i<w*h;i++)mask[i]=matches(i)
 return trimPixels(mask,w,h)
}
function lassoPixels(points,a){
 const {x,y,w,h}=a,mask=new Uint8Array(w*h)
 const g=canvas(w,h).getContext('2d')
 for(const p of points)g.lineTo(p.x-x+.5,p.y-y+.5)
 g.fill('evenodd')
 const pixels=g.getImageData(0,0,w,h).data
 for(let i=0;i<mask.length;i++)mask[i]=pixels[i*4+3]>=128
 points.forEach((p,i)=>runLine(p,points[(i+1)%points.length],(u,v)=>mask[(v-y)*w+u-x]=1))
 return trimPixels(mask,w,h,x,y)
}
function previewPixels(p){
 const {start,points}=stroke
 p=pt(clamp(p.x,0,doc.w-1),clamp(p.y,0,doc.h-1))
 const last=points[points.length-1]
 if(stroke.tool==='Lasso'&&(last.x!==p.x||last.y!==p.y))points.push(p)
 const a=points.length>1?selection:{x:start.x,y:start.y,w:1,h:1}
 const x=Math.min(a.x,p.x),y=Math.min(a.y,p.y)
 selection={x,y,w:Math.max(a.x+a.w,p.x+1)-x,h:Math.max(a.y+a.h,p.y+1)-y}
 drawSelection()
}
function pixelRuns(a,fn){
 const {mask,w,h}=a
 for(let y=0;y<h;y++)for(let x=0;x<w;){
 if(!mask[y*w+x]){x++;continue}
 const start=x++
 while(x<w&&mask[y*w+x])x++
 fn(start,y,x-start)
 }
}
function clipPixels(g,a){
 g.beginPath()
 if(a.mask)pixelRuns(a,(x,y,w)=>g.rect(x+a.x,y+a.y,w,1))
 else g.rect(a.x,a.y,a.w,a.h)
 g.clip()
}
const pixelContours=new WeakMap()
function pixelOutline(a){
 const {x,y,w,h,mask}=a
 if(stroke?.tool==='Lasso')return 'M'+stroke.points.map(p=>(p.x-x+.5)+' '+(p.y-y+.5)).join('L')+'Z'
 if(!mask)return 'M0 0H'+w+'V'+h+'H0Z'
 if(pixelContours.has(mask))return pixelContours.get(mask)
 let d=''
 for(const horizontal of [true,false]){
 const m=horizontal?w:h,n=horizontal?h:w
 for(let j=0;j<=n;j++){
 let start=-1
 for(let i=0;i<=m;i++){
 const k=horizontal?j*w+i:i*w+j
 const edge=i<m&&((j<n?mask[k]:0)!==(j?mask[k-(horizontal?w:1)]:0))
 if(edge&&start<0)start=i
 if(!edge&&start>=0){
 d+=horizontal?'M'+start+' '+j+'H'+i:'M'+j+' '+start+'V'+i
 start=-1
 }
 }
 }
 }
 pixelContours.set(mask,d)
 return d
}
function drawSelection(){
 const box=$('selection')
 box.hidden=!selection
 for(const id of ['deselect','copyPixels','cutPixels'])$(id).disabled=!selection
 box.querySelectorAll('i').forEach(el=>el.remove())
 if(!selection)return
 const {x,y,w,h}=selection,z=doc.z
 Object.assign(box.style,{left:x*z+'px',top:y*z+'px',width:w*z+'px',height:h*z+'px'})
 $('coords').textContent=w+' × '+h
 $('edges').setAttribute('viewBox','0 0 '+w+' '+h)
 const d=pixelOutline(selection)
 for(const path of $('edges').children)if(path.getAttribute('d')!==d)path.setAttribute('d',d)
 if(tool==='Move')for(const corner of ['nw','ne','sw','se']){
 const el=document.createElement('i')
 el.dataset.corner=corner
 Object.assign(el.style,{left:corner[1]==='w'?'-4px':'calc(100% + 4px)',top:corner[0]==='n'?'-4px':'calc(100% + 4px)',cursor:corner+'-resize'})
 box.append(el)
 }
}
function editPixels(){
 if(currentLayer().locked||currentLayer().alphaLock||!currentLayer().visible){message('Show layer and unlock pixels first');return false}
 message();return true
}
function erasePixels(g,a){
 g.save();clipPixels(g,a);g.clearRect(a.x,a.y,a.w,a.h);g.restore()
}
function extractPixels(a){
 const c=canvas(a.w,a.h),g=c.getContext('2d')
 g.translate(-a.x,-a.y);clipPixels(g,a);g.drawImage(currentLayer().c,0,0)
 return c
}
function clearSelection(){
 if(stroke||!editPixels())return
 erasePixels(writable(),selection||pixelBounds());updateLayers()
}
function splitPixels(cut){
 if(stroke||!selection||cut&&!editPixels())return
 const a=selection,l=paintLayer(uniqueLayerName(currentLayer().name+(cut?' cut':' copy')))
 l.c.getContext('2d').drawImage(extractPixels(a),a.x,a.y)
 if(cut)erasePixels(writable(),a)
 else record()
 doc.layers.splice(++doc.index,0,l)
 chooseTool('Move');updateLayers()
}
function beginPixelMove(p,e,corner){
 if(stroke||!editPixels())return false
 const before=selection,a=before||pixelBounds(),old=currentLayer().c
 const remove=!e.altKey||corner
 const base=remove?(before?copySurface(old):null):old
 if(remove&&before)erasePixels(base.getContext('2d'),a)
 stroke={tool:'Move',id:e.pointerId,start:p,old,base,before,a,corner,piece:before?extractPixels(a):old,preview:canvas(doc.w,doc.h)}
 if(e.pointerId!=null)board.setPointerCapture(e.pointerId)
 return true
}
function dragPixels(p,shift){
 const {start,corner,a,preview,base,piece,old,before}=stroke
 let dx=p.x-start.x,dy=p.y-start.y
 let {x,y,w,h,mask}=a
 if(corner){
 const west=corner[1]==='w',north=corner[0]==='n'
 w=clamp(w+(west?-dx:dx),1,west?x+w:doc.w-x)
 h=clamp(h+(north?-dy:dy),1,north?y+h:doc.h-y)
 if(west)x+=a.w-w
 if(north)y+=a.h-h
 }else{
 if(shift){if(Math.abs(dx)>=Math.abs(dy))dy=0;else dx=0}
 x+=dx;y+=dy
 if(before){x=clamp(x,0,doc.w-w);y=clamp(y,0,doc.h-h)}
 }
 stroke.changed=x!==a.x||y!==a.y||w!==a.w||h!==a.h
 if(!stroke.changed){currentLayer().c=old;selection=before}
 else{
 const g=preview.getContext('2d')
 g.clearRect(0,0,doc.w,doc.h);if(base)g.drawImage(base,0,0)
 if(corner&&mask){
 const resized=new Uint8Array(w*h),source=piece.getContext('2d').getImageData(0,0,a.w,a.h).data
 const scaled=g.createImageData(w,h),out=new Uint32Array(scaled.data.buffer),input=new Uint32Array(source.buffer)
 for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k++){
 const pos=Math.floor((j+.5)*a.h/h)*a.w+Math.floor((i+.5)*a.w/w)
 resized[k]=mask[pos];out[k]=input[pos]
 }
 const c=canvas(w,h)
 c.getContext('2d').putImageData(scaled,0,0);g.drawImage(c,x,y)
 selection=trimPixels(resized,w,h,x,y)
 if(!selection){stroke.changed=false;selection=before}
 }else{
 g.imageSmoothingEnabled=false;g.drawImage(piece,x,y,w,h)
 selection=before?{x,y,w,h,mask}:null
 }
 currentLayer().c=stroke.changed?preview:old
 }
 drawArt();drawSelection()
}
function finishPixels(cancel){
 const s=stroke,next=selection
 stroke=null;selection=s.before
 if(s.points){
 if(!cancel)combinePixels(s.tool==='Lasso'?lassoPixels(s.points,next):next,s.how,s.before)
 else drawSelection()
 return
 }
 currentLayer().c=s.old
 if(!cancel&&s.changed){record();currentLayer().sourceBase=false;currentLayer().c=s.preview;selection=next}
 drawSelection();updateLayers()
}
function transformPixels(op){
 if(stroke||!editPixels())return
 const a=selection||pixelBounds(),turn=op==='turn',w=turn?a.h:a.w,h=turn?a.w:a.h
 if(w>doc.w||h>doc.h){message('Rotated pixels would exceed the canvas');return}
 const x=clamp(a.x+Math.floor((a.w-w)/2),0,doc.w-w),y=clamp(a.y+Math.floor((a.h-h)/2),0,doc.h-h)
 const piece=extractPixels(a),mask=a.mask&&new Uint8Array(w*h)
 if(mask)for(let j=0;j<a.h;j++)for(let i=0;i<a.w;i++){
 const k=turn?i*w+w-1-j:op==='x'?j*w+w-1-i:(h-1-j)*w+i
 mask[k]=a.mask[j*a.w+i]
 }
 const g=writable()
 erasePixels(g,a);g.save()
 if(turn)g.setTransform(0,1,-1,0,x+w,y)
 else if(op==='x')g.setTransform(-1,0,0,1,x+w,y)
 else g.setTransform(1,0,0,-1,x,y+h)
 g.drawImage(piece,0,0);g.restore()
 if(selection)selection={x,y,w,h,mask}
 drawSelection();updateLayers()
}
$('allPixels').onclick=()=>{selection=pixelBounds();drawSelection()}
$('invertPixels').onclick=()=>combinePixels(selection,'sub',pixelBounds())
$('copyPixels').onclick=()=>splitPixels(false)
$('cutPixels').onclick=()=>splitPixels(true)
$('flipPixelsX').onclick=()=>transformPixels('x')
$('flipPixelsY').onclick=()=>transformPixels('y')
$('turnPixels').onclick=()=>transformPixels('turn')
$('deselect').onclick=()=>{selection=null;drawSelection()}
$('copyArt').onclick=()=>{
 const a=selection||pixelBounds()
 artClip={c:extractPixels(a),x:a.x,y:a.y}
 $('pasteArt').disabled=false
 message()
}
$('cutArt').onclick=()=>{if(editPixels()){$('copyArt').click();clearSelection()}}
$('pasteArt').onclick=()=>{
 if(!artClip)return
 const {c,x,y}=artClip
 const l=paintLayer('Pasted')
 l.c.getContext('2d').drawImage(c,selection?.x??clamp(x,0,Math.max(0,doc.w-c.width)),selection?.y??clamp(y,0,Math.max(0,doc.h-c.height)))
 $('deselect').click();record();doc.layers.splice(++doc.index,0,l)
 chooseTool('Move');updateLayers();message()
}
$('renameLayer').onclick=()=>renameInPlace(doc.index)
