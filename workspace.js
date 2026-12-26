const linkedDrawings=new Map(),drawingCache=new WeakMap()
function drawingRevision(q){return linkedDrawings.get(q.uid)?.revision||0}
function linkDrawing(d,q){
 d.uid=q.uid;d.order=q.order.slice()
 linkedDrawings.set(q.uid,d)
}
function duplicateDrawing(q,copy){
 const d=linkedDrawings.get(q.uid)
 if(!d)return
 const twin={...d,name:copy.name,uid:copy.uid,layers:d.layers.map(l=>({...l})),past:[],future:[]}
 linkedDrawings.set(copy.uid,twin)
}
function focusDrawing(next){
 if(!doc)return
 const q=items.find(v=>v.uid===doc.uid)
 if(q){
 if(current!==q.src)useSource(q.src)
 active=q;draft=null
 }else if(next==='fx'||next==='edit'&&!doc.uid&&(doc.revision||doc.imported)){
 const c=canvas(doc.w,doc.h)
 composite(c,doc.layers)
 const i=images.push({c,title:doc.name+'.png',pixels:c.getContext('2d').getImageData(0,0,doc.w,doc.h).data,W:doc.w,H:doc.h})-1
 rebuildSources();useSource(i)
 create([pt(0,0),pt(W,0),pt(W,H),pt(0,H)])
 if(doc.uid)linkedDrawings.delete(doc.uid)
 active.name=doc.name;linkDrawing(doc,active)
 }
}
function orientedSurface(c,from,to,w,h){
 if(c.width===w&&c.height===h&&from.every((n,i)=>n===to[i]))return c
 const points=[[0,0],[w,0],[w,h],[0,h]]
 const [a,b,,d]=from.map(n=>points[to.indexOf(n)])
 const out=canvas(w,h),g=out.getContext('2d')
 g.imageSmoothingEnabled=false
 g.setTransform((b[0]-a[0])/c.width,(b[1]-a[1])/c.width,(d[0]-a[0])/c.height,(d[1]-a[1])/c.height,...a)
 g.drawImage(c,0,0)
 return out
}
function axesSwapped(d,q){
 const [a,b]=q.order.map(n=>d.order.indexOf(n))
 return (a===0||a===3)===(b===0||b===3)
}
function geometryKey(q){return JSON.stringify([q.p,q.bend,q.nearest,q.order])}
function syncDrawingBase(d){
 const q=items.find(v=>v.uid===d.uid)
 if(!q)return
 const key=geometryKey(q)
 const base=d.layers.find(l=>l.sourceBase)
 if(base&&base.geometry!==key){
 const vertical=axesSwapped(d,q)
 const c=canvas(1,1)
 sourceRender({...q,w:vertical?d.h:d.w,h:vertical?d.w:d.h},c)
 base.c=orientedSurface(c,q.order,d.order,d.w,d.h);base.geometry=key
 }
}
function regionSurface(q){
 const d=linkedDrawings.get(q.uid)
 if(!d||!d.revision&&d.layers.some(l=>l.sourceBase))return
 const key=JSON.stringify([d.revision,q.p,q.bend,q.order,q.nearest])
 let entry=drawingCache.get(d)
 if(!entry||entry.key!==key){
 syncDrawingBase(d)
 const c=canvas(d.w,d.h)
 composite(c,d.layers)
 const swap=axesSwapped(d,q)
 entry={key,c:orientedSurface(c,d.order,q.order,swap?d.h:d.w,swap?d.w:d.h)}
 drawingCache.set(d,entry)
 }
 return entry
}
function rawRender(q,target,limit=Infinity){
 const entry=drag?.changed&&active?.uid===q.uid?null:regionSurface(q)
 if(!entry)return sourceRender(q,target,limit)
 const f=Math.min(1,limit/Math.max(q.w,q.h))
 scaled(entry.c,target,Math.max(1,Math.round(q.w*f)),Math.max(1,Math.round(q.h*f)))
}
function paintRegionOverlays(){
 if(!linkedDrawings.size)return
 for(const q of [...items.filter(v=>v!==active),...(active?[active]:[])]){
 if(q.src!==current||drag?.changed&&q===active)continue
 const entry=regionSurface(q)
 if(!entry)continue
 const map=projection(q),path=outline(q,false)
 if(!entry.overlay){
 const points=[]
 let left=W,right=0,top=H,bottom=0
 const steps=32
 for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
 const u=i/steps,v=j/steps,p=map(u,v)
 points.push({...p,u,v})
 left=Math.min(left,p.x);right=Math.max(right,p.x)
 top=Math.min(top,p.y);bottom=Math.max(bottom,p.y)
 }
 left=Math.floor(left);top=Math.floor(top)
 const width=Math.ceil(right)-left,height=Math.ceil(bottom)-top
 const ratio=Math.min(1,2048/Math.max(width,height))
 const w=Math.ceil(width*ratio),h=Math.ceil(height*ratio)
 const c=canvas(w,h),g=c.getContext('2d'),out=g.createImageData(w,h)
 const src=entry.c,buf=new Uint32Array(src.getContext('2d').getImageData(0,0,src.width,src.height).data.buffer),dest=new Uint32Array(out.data.buffer)
 for(const p of points){p.x=(p.x-left)*w/width;p.y=(p.y-top)*h/height}
 function triangle(a,b,c){
 const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y,det=dx*ey-dy*ex
 if(!det)return
 const x0=Math.floor(Math.min(a.x,b.x,c.x)),x1=Math.ceil(Math.max(a.x,b.x,c.x))
 const y0=Math.floor(Math.min(a.y,b.y,c.y)),y1=Math.ceil(Math.max(a.y,b.y,c.y))
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
 const sx=x+.5-a.x,sy=y+.5-a.y,t=(sx*ey-sy*ex)/det,r=(sy*dx-sx*dy)/det
 if(t<-.00001||r<-.00001||t+r>1.00001)continue
 const u=a.u+t*(b.u-a.u)+r*(c.u-a.u),v=a.v+t*(b.v-a.v)+r*(c.v-a.v)
 dest[y*w+x]=buf[clamp(Math.floor(v*src.height),0,src.height-1)*src.width+clamp(Math.floor(u*src.width),0,src.width-1)]
 }
 }
 for(let j=0;j<steps;j++)for(let i=0;i<steps;i++){
 const k=j*(steps+1)+i,l=k+steps+1
 triangle(points[k],points[k+1],points[l])
 triangle(points[l],points[l+1],points[k+1])
 }
 g.putImageData(out,0,0)
 entry.overlay={c,left,top,width,height}
 }
 const {c,left,top,width,height}=entry.overlay
 ctx.save();ctx.clip(path);ctx.imageSmoothingEnabled=false
 ctx.clearRect(0,0,vw,vh)
 ctx.drawImage(c,ox+scale*left,oy+scale*top,width*scale,height*scale)
 ctx.restore()
 }
}
function atlasSnapshot(){
 const saved=$('sheet').open&&atlasState?{state:atlasState,selectedTexture,settings:['columns','gap','layout','pad'].map(id=>[id,$(id).value])}:previousAtlas
 if(!saved)return null
 const {w,h,parts}=saved.state
 return {w,h,selected:saved.selectedTexture?.uid,settings:saved.settings,parts:parts.map(({x,y,q})=>({x,y,uid:q.inner.uid,pad:q.pad,turn:q.turn,w:q.w,h:q.h}))}
}
function restoreLayout(saved){
 if(!saved)return
 const byId=id=>items.find(q=>q.uid===id)
 if(!saved.parts.every(p=>byId(p.uid)))return
 const parts=saved.parts.map(({x,y,uid,pad,turn,w,h})=>({x,y,q:{inner:byId(uid),pad,turn,w,h}}))
 previousAtlas={state:{w:saved.w,h:saved.h,parts},selectedTexture:byId(saved.selected),settings:saved.settings,turns:new Map(parts.map(p=>[p.q.inner,p.q.turn]))}
}
const sessionFields='#genPanel input[id],#genPanel select,#tools input,#tools select,#ink,#ink2,#paletteList,#palType,#selectMode,#format,#maskToggle,#coverage,#snap,#step,#gap,#pad,#layout'
function fieldValues(){
 return Object.fromEntries([...document.querySelectorAll(sessionFields)].map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]))
}
function workspaceSnapshot(asset){
 const allDocs=[...new Set([...docs,...items.map(q=>linkedDrawings.get(q.uid)).filter(Boolean)])]
 return {
 mode,seq,current,items,active:items.indexOf(active),draft,fxRepeat,grid:$('grid').classList.contains('on'),
 images:images.map(({title,c})=>({title,c:asset(c)})),
 drawings:allDocs.map(d=>{
 const area=d===doc?selection:d.selection
 return {name:d.name,w:d.w,h:d.h,uid:d.uid,imported:d.imported,order:d.order,x:d.x,y:d.y,z:d.z,revision:d.revision,saved:d.saved,index:d.index,
 selection:area&&{...area,mask:area.mask&&asset(area.mask)},
 layers:d.layers.map(({c,...l})=>({...l,c:asset(c)}))}
 }),
 open:docs.length,tab:docs.indexOf(doc),tool,swatchSet,selected,revisionCounter,fold:$('paletteBody').hidden,
 family,method,colors,genTiled,layer:layer&&{name:layer.name,c:asset(layer.c)},fields:fieldValues(),
 masks:[...savedMasks].map(([id,m])=>[id,m.n,asset(m.bytes),Array.from($('dither').options).find(o=>o.value===id).text]),
 atlas:atlasSnapshot()
 }
}
function restoreWorkspace(s,asset){
 seq=s.seq;revisionCounter=s.revisionCounter
 for(const im of s.images){
 const c=asset(im.c),W=c.width,H=c.height
 images.push({title:im.title,c,W,H,pixels:c.getContext('2d').getImageData(0,0,W,H).data})
 }
 for(const [id,n,key,label] of s.masks){
 savedMasks.set(id,{n,bytes:asset(key)})
 $('dither').add(new Option(label,id))
 }
 items=s.items
 for(const [i,d] of s.drawings.entries()){
 d.past=[];d.future=[]
 for(const l of d.layers)l.c=asset(l.c)
 if(d.selection?.mask)d.selection.mask=asset(d.selection.mask)
 if(i<s.open)docs.push(d)
 if(d.uid)linkedDrawings.set(d.uid,d)
 }
 doc=docs[s.tab];selection=doc?.selection||null
 colors=s.colors;setFamily(s.family);chooseMethod(s.method)
 layer=s.layer&&{name:s.layer.name,c:asset(s.layer.c)}
 $('mix').disabled=$('clearLayer').disabled=!layer
 genTiled=s.genTiled;$('genRepeat').classList.toggle('on',genTiled)
 for(const [id,value] of Object.entries(s.fields)){
 const el=$(id)
 if(!el)continue
 if(el.type==='checkbox')el.checked=value
 else el.value=value
 if(id.startsWith('param-')){parameters[id.slice(6)]=+value;el.nextElementSibling.textContent=value}
 }
 showColors();generate()
 selected=s.selected;swatchSet=s.swatchSet;paletteView();ink($('ink').value)
 if(s.fold)$('foldPalette').click()
 chooseTool(s.tool)
 fxRepeat=s.fxRepeat;$('tiles3').classList.toggle('on',fxRepeat)
 if(images.length){
 rebuildSources();useSource(s.current);active=items[s.active];draft=s.draft
 $('grid').classList.toggle('on',s.grid)
 }
 restoreLayout(s.atlas)
 refresh()
 if(s.mode==='draw'&&doc){
 mode='draw';document.body.dataset.mode='draw'
 $('editTab').classList.remove('on');$('drawTab').classList.add('on')
 $('fromRegion').disabled=!active&&!photo
 selectArt(s.tab)
 }else switchMode(s.mode)
}
const sessionAssets=new WeakMap(),sessionStatus=$('saveStatus')
let sessionDB,sessionReady=false,sessionVersion=0,sessionKeys=new Set(),sessionSignature='',sessionTimer,sessionLoading=true
function sessionMessage(text,failed=false){
 sessionStatus.textContent=text
 sessionStatus.classList.toggle('failed',failed)
}
function sessionFailure(error){
 console.error('Workspace',error)
 sessionMessage(error?.name==='ConstraintError'?'Changed in another tab · reload':error?.name==='QuotaExceededError'?'Storage full · not saved':'Autosave unavailable',true)
 sessionReady=false
}
function writeWorkspace(){
 if(!sessionReady||stroke||drag||atlasDrag)return
 clearTimeout(sessionTimer)
 let tx
 try{
 const live=new Set(items.map(q=>q.uid))
 for(const step of historyStack)for(const q of step.items)live.add(q.uid)
 for(const id of linkedDrawings.keys())if(!live.has(id))linkedDrawings.delete(id)
 const keys=new Set(),fresh=new Map()
 function asset(v){
 if(!sessionAssets.has(v))sessionAssets.set(v,crypto.randomUUID())
 const id=sessionAssets.get(v)
 keys.add(id)
 if(!sessionKeys.has(id))fresh.set(id,v)
 return id
 }
 const state=workspaceSnapshot(asset),signature=JSON.stringify(state)
 if(signature===sessionSignature)return
 const version=sessionVersion+1
 sessionMessage('Saving…')
 tx=sessionDB.transaction('workspace','readwrite')
 const store=tx.objectStore('workspace')
 tx.onabort=()=>{if(sessionReady)sessionFailure(tx.error)}
 store.add(true,version)
 tx.oncomplete=()=>{if(version===sessionVersion&&sessionReady)sessionMessage('Saved locally')}
 for(const [id,value] of fresh){
 if(value instanceof HTMLCanvasElement){
 const {width:w,height:h}=value
 const g=value.getContext('2d')
 const rows=Math.max(1,Math.floor(4194304/w)),chunks=[]
 for(let y=0;y<h;y+=rows){
 const key=id+':'+y
 store.put(g.getImageData(0,y,w,Math.min(rows,h-y)).data,key)
 chunks.push([key,y])
 }
 store.put({w,h,chunks},id)
 }else store.put(value,id)
 }
 for(const id of sessionKeys)if(!keys.has(id)){
 store.delete(IDBKeyRange.bound(id,id+';'))
 }
 store.put({state,version,keys:[...keys]},'session')
 tx.commit?.()
 sessionKeys=keys;sessionSignature=signature;sessionVersion=version
 }catch(e){if(tx)tx.abort();sessionFailure(e)}
}
function scheduleWorkspace(){
 if(!sessionReady)return
 clearTimeout(sessionTimer)
 sessionTimer=setTimeout(writeWorkspace,120)
}
function dbResult(req){
 return new Promise((resolve,reject)=>{
 req.onsuccess=()=>resolve(req.result)
 req.onerror=()=>reject(req.error)
 })
}
async function startWorkspace(){
 document.body.inert=true
 try{
 const req=indexedDB.open('texture-workspace:'+location.pathname.replace(/(Quadra|index)\.html$/i,''),1)
 req.onupgradeneeded=()=>req.result.createObjectStore('workspace')
 sessionDB=await dbResult(req)
 sessionDB.onversionchange=()=>{sessionDB.close();sessionFailure(new Error('Database changed'))}
 const store=sessionDB.transaction('workspace').objectStore('workspace')
 const saved=await dbResult(store.get('session'))
 if(saved){
 const assets=new Map()
 await Promise.all(saved.keys.map(async id=>{
 let value=await dbResult(store.get(id))
 if(!value)throw Error('Missing image')
 if(value.chunks){
 const {w,h,chunks}=value,c=canvas(w,h),g=c.getContext('2d')
 await Promise.all(chunks.map(async ([key,y])=>{
 const bytes=await dbResult(store.get(key))
 g.putImageData(new ImageData(bytes,w),0,y)
 }))
 value=c
 }
 assets.set(id,value);sessionAssets.set(value,id)
 }))
 sessionKeys=new Set(saved.keys);sessionVersion=saved.version
 sessionSignature=JSON.stringify(saved.state)
 restoreWorkspace(saved.state,id=>assets.get(id))
 sessionMessage('Saved locally')
 }else{
 sessionMessage('')
 sessionSignature=JSON.stringify(workspaceSnapshot(()=>null))
 }
 sessionReady=true
 if(saved)sessionSignature=JSON.stringify(workspaceSnapshot(v=>sessionAssets.get(v)))
 }catch(e){sessionFailure(e)}
 finally{sessionLoading=false;document.body.inert=false}
}
for(const type of ['click','pointerup','pointercancel','change','keyup','drop','paste','close','contextmenu']){
 window.addEventListener(type,writeWorkspace,type==='close')
}
for(const type of ['input','wheel'])window.addEventListener(type,scheduleWorkspace,true)
window.addEventListener('pagehide',writeWorkspace)
window.addEventListener('blur',writeWorkspace)
document.addEventListener('visibilitychange',()=>{if(document.hidden)writeWorkspace()})
startWorkspace()
