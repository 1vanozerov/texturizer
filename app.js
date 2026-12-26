'use strict'
const $=id=>document.getElementById(id),view=$('view'),ctx=view.getContext('2d'),canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b)),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),pt=(x,y)=>({x,y})
const images=[]
let current=-1,mode="edit",photo,pixels,W,H,scale,ox,oy,vw,vh,items=[],active,draft,drag,hover,space=false,historyStack=[],seq=0,busy=false
function valid(p){
 let sign
 for(let i=0;i<4;i++){
 let a=p[i],b=p[(i+1)%4],c=p[(i+2)%4],d=(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)
 if(Math.abs(d)<.01||sign&&Math.sign(d)!=sign)return false
 sign=Math.sign(d)
 }return true
}
function projection({p:[a,b,c,d],bend:[t,r,s,l]}){
 const dx=b.x-c.x,dy=b.y-c.y,ex=d.x-c.x,ey=d.y-c.y,
 k=a.x-b.x+c.x-d.x,m=a.y-b.y+c.y-d.y,det=dx*ey-dy*ex,
 g=(k*ey-m*ex)/det,h=(m*dx-k*dy)/det,
 A=b.x*(1+g)-a.x,B=d.x*(1+h)-a.x,C=b.y*(1+g)-a.y,D=d.y*(1+h)-a.y
 return (u,v,out={})=>{
 let z=1/(1+g*u+h*v),f=4*u*(1-u),j=4*v*(1-v)
 out.x=(a.x+A*u+B*v)*z+f*((1-v)*t.x+v*s.x)+j*((1-u)*l.x+u*r.x)
 out.y=(a.y+C*u+D*v)*z+f*((1-v)*t.y+v*s.y)+j*((1-u)*l.y+u*r.y)
 return out
 }
}
function sourceRender(q,target,limit=Infinity){
 const {pixels,W,H}=images[q.src]
 const ratio=Math.min(1,limit/Math.max(q.w,q.h)),w=target.width=Math.max(1,Math.round(q.w*ratio)),h=target.height=Math.max(1,Math.round(q.h*ratio))
 const cx=target.getContext('2d'),im=cx.createImageData(w,h),data=im.data,map=projection(q),o={}
 for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
 map((x+.5)/w,(y+.5)/h,o)
 if(o.x<0||o.y<0||o.x>W||o.y>H)continue
 if(q.nearest){
 const j=4*(Math.min(W-1,Math.floor(o.x))+W*Math.min(H-1,Math.floor(o.y)))
 for(let n=0;n<4;n++)data[i+n]=pixels[j+n]
 continue
 }
 let X=clamp(o.x-.5,0,W-1),Y=clamp(o.y-.5,0,H-1),a=X|0,b=Y|0,u=X-a,v=Y-b,
 j=4*(a+b*W),k=a<W-1?4:0,l=b<H-1?4*W:0
 for(let n=0;n<4;n++,j++)data[i+n]=(pixels[j]*(1-u)+pixels[j+k]*u)*(1-v)+(pixels[j+l]*(1-u)+pixels[j+l+k]*u)*v
 }
 cx.putImageData(im,0,0)
}
const straight=()=>Array.from({length:4},()=>pt(0,0))
function measure(q){
 if(!q.auto)return
 let e=q.p.map((a,i)=>dist(a,q.p[(i+1)%4])),w=Math.max(e[0],e[2]),h=Math.max(e[1],e[3]),f=Math.min(1,8192/Math.max(w,h),Math.sqrt(32e6/(w*h)))
 q.w=Math.max(1,Math.floor(w*f));q.h=Math.max(1,Math.floor(h*f))
}
function snapshot(){
 $('undoSource').hidden=true
 historyStack.push(structuredClone({items,index:items.indexOf(active),current}))
 if(historyStack.length>60)historyStack.shift()
}
function create(p){
 let q={src:current,nearest:true,p,bend:straight(),auto:true,name:'texture_'+String(++seq).padStart(2,'0')}
 q.uid=seq;q.order=[0,1,2,3];measure(q);items.push(q);active=q;draft=null
}
function message(s=''){$('error').hidden=!s;$('error').textContent=s}
function refresh(){
 queueMicrotask(()=>{if(typeof scheduleWorkspace==='function')scheduleWorkspace()})
 message();draw()
 let q=active
 $('count').querySelector('b').textContent=items.length
 $('number').textContent=q?'Region '+String(items.indexOf(q)+1).padStart(2,'0'):''
 $('format').disabled=!q
 for(let el of document.querySelectorAll('aside button,aside input,aside select'))el.disabled=!q||busy
 for(let id of ['atlas','all'])$(id).disabled=!items.length||busy
 $('fxTab').disabled=!q
 $('sendDither').disabled=!q
 if(q){$('filter').value=q.nearest?'nearest':'bilinear';syncFx(q)}
 else if(mode==='fx')switchMode('edit')
 $('preview').width=1;$('preview').height=1
 if(q)render(q,$('preview'),1280)
 for(let id of ['w','h','name'])$(id).value=q?.[id]??''
 $('auto').checked=!!q?.auto
 $('list').replaceChildren()
 items.forEach((v,i)=>{
 let b=document.createElement('button'),c=canvas(1,1),span=document.createElement('span'),size=document.createElement('small')
 render(v,c,128);span.textContent='Region '+(i+1);size.textContent=v.w+' × '+v.h
 span.append(document.createElement('br'),size);b.append(c,span);b.className=v===q?'selected':''
 b.onclick=()=>{if(v.src!==current)useSource(v.src);active=v;draft=null;$('hand').classList.remove('on');refresh()};$('list').append(b)
 })
 $('list').querySelector('.selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
}
const screenPt=p=>pt(ox+p.x*scale,oy+p.y*scale),mid=[[.5,0],[1,.5],[.5,1],[0,.5]]
function outline(q,grid){
 const map=projection(q),path=new Path2D()
 function line(u,v){let a=screenPt(map(u,v));path.lineTo(a.x,a.y)}
 for(let i=0;i<4;i++)for(let n=0;n<32;n++){
 let t=n/32;line([t,1,1-t,0][i],[0,t,1,1-t][i])
 }
 path.closePath()
 if(grid){
 ctx.strokeStyle='#fffce599';ctx.lineWidth=1
 for(let i=1;i<6;i++)for(let j of [0,1]){
 ctx.beginPath()
 for(let n=0;n<=32;n++){let a=screenPt(j?map(i/6,n/32):map(n/32,i/6));ctx.lineTo(a.x,a.y)}ctx.stroke()
 }
 }return path
}
function draw(){
 if(!photo)return
 ctx.clearRect(0,0,vw,vh);ctx.imageSmoothingEnabled=scale<1;ctx.drawImage(photo,ox,oy,W*scale,H*scale)
 paintRegionOverlays()
 const accent='#e5e3dc'
 function dot(a,diamond=false){
 const x=Math.round(a.x),y=Math.round(a.y)
 ctx.fillStyle='#0c1016'
 ctx.fillRect(x-6,y-6,12,12)
 ctx.fillStyle=diamond?'#c5a5ff':accent
 if(diamond){
 for(let i=0;i<5;i++){
 const w=5-Math.abs(i-2)*2
 ctx.fillRect(x-w,y-5+i*2,w*2,2)
 }
 }else ctx.fillRect(x-4,y-4,8,8)
 }
 for(let q of [...items.filter(v=>v!==active&&v.src===current),...(active?[active]:[])]){
 let sel=q===active&&!draft,path=outline(q,sel&&$('grid').classList.contains('on'))
 ctx.strokeStyle='#0007';ctx.lineWidth=4;ctx.stroke(path);ctx.strokeStyle=q===active?accent:'#fffd';ctx.lineWidth=2;ctx.stroke(path)
 if(items.length>1){
 const a=screenPt(projection(q)(.5,.5))
 ctx.save();ctx.font='20px Pixel';ctx.textAlign='center';ctx.textBaseline='middle'
 ctx.fillStyle='#10151cf0';ctx.fillRect(Math.round(a.x)-12,Math.round(a.y)-12,24,24)
 ctx.fillStyle=q===active?accent:'#fff';ctx.fillText(items.indexOf(q)+1,a.x,a.y);ctx.restore()
 }
 if(sel){let map=projection(q);mid.forEach(m=>dot(screenPt(map(...m)),true));q.p.forEach(p=>dot(screenPt(p)))}
 }
 if(draft?.length){
 ctx.save()
 const points=draft.map(screenPt)
 ctx.beginPath()
 for(const a of points)ctx.lineTo(a.x,a.y)
 ctx.lineWidth=4;ctx.strokeStyle='#101218';ctx.stroke()
 ctx.lineWidth=2;ctx.strokeStyle=accent;ctx.stroke()
 if(hover&&!hand()){
 const end=screenPt(local(hover)),last=points.at(-1)
 ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(end.x,end.y)
 if(points.length===3){
 ctx.lineTo(points[0].x,points[0].y)
 if(!valid([...draft,local(hover)]))ctx.strokeStyle='#ff9595'
 }
 ctx.setLineDash([6,4]);ctx.stroke()
 }
 ctx.font='18px Pixel';ctx.textAlign='center';ctx.textBaseline='middle'
 points.forEach((a,i)=>{
 dot(a)
 const x=clamp(Math.round(a.x)+16,10,vw-10),y=clamp(Math.round(a.y)-15,10,vh-10)
 ctx.fillStyle='#101218';ctx.fillRect(x-9,y-9,18,18)
 ctx.fillStyle=accent;ctx.fillText(String(i+1),x,y)
 })
 ctx.restore()
 }
 updateGuide()
 $('zoom').textContent=Math.round(scale*100)+'%'
}
function fit(){scale=Math.min((vw-54)/W,(vh-88)/H);scale=Math.max(.001,scale);ox=(vw-W*scale)/2;oy=(vh-H*scale)/2-10;draw()}
function resize(){
 vw=$('stage').clientWidth;vh=$('stage').clientHeight
 if(!vw||!vh)return
 view.width=Math.round(vw*devicePixelRatio);view.height=Math.round(vh*devicePixelRatio)
 ctx.setTransform(view.width/vw,0,0,view.height/vh,0,0)
 if(photo)fit()
}
function zoom(f,x=vw/2,y=vh/2){let z=clamp(scale*f,.001,64);ox=x-(x-ox)*z/scale;oy=y-(y-oy)*z/scale;scale=z;draw()}
view.onwheel=e=>{if(!photo)return;e.preventDefault();zoom(Math.exp(-e.deltaY*.002),e.offsetX,e.offsetY)}
const local=a=>pt(clamp((a.x-ox)/scale,0,W),clamp((a.y-oy)/scale,0,H))
function hand(){return space||$('hand').classList.contains('on')}
const cornerNames=['top left','top right','bottom right','bottom left']
function updateGuide(){
 const pan=$('hand').classList.contains('on'),count=draft?.length||0
 $('stepCount').textContent=pan?'Pan':draft?(count+1)+' / 4':active?'Edit':'Start'
 const hint=pan?'Drag the image · Click Pan to return':draft?'Click '+cornerNames[count]+' corner':active?'Drag corners to adjust perspective':'Click top left corner to start'
 if($('instruction').textContent!==hint)$('instruction').textContent=hint
 $('undoPoint').hidden=!count||pan
 $('cancelPoint').hidden=!draft||pan||(!count&&!active)
 $('add').hidden=!!draft&&!pan
 $('tip').textContent=pan?'Pan':draft?'Four corners clockwise · Esc cancels':active?'Click empty space to start another region · N to overlap':'N · New region'
 view.style.cursor=hand()?'grab':'crosshair'
}
function startRegion(){
 draft=[];hover=null;message();$('hand').classList.remove('on');draw()
}
function cancelRegion(){
 draft=active?null:[];hover=null;message();$('hand').classList.remove('on');draw()
}
function markCorner(a,p){
 if(a.x<ox||a.y<oy||a.x>ox+W*scale||a.y>oy+H*scale)return
 if(!draft)draft=[]
 if(draft.some(v=>dist(v,p)<.01)){message('Choose a different corner');return}
 if(draft.length===3&&!valid([...draft,p])){message('Corners must follow the outline · Undo point to correct');return}
 message();draft.push(p);hover=null
 if(draft.length===4){snapshot();create(draft);refresh()}else draw()
}
$('undoPoint').onclick=()=>{draft?.pop();hover=null;message();draw()}
$('cancelPoint').onclick=cancelRegion
view.onpointerleave=()=>{hover=null;if(draft?.length)draw()}
view.onpointerdown=e=>{
 if(!photo||drag||busy)return
 view.setPointerCapture(e.pointerId)
 let a=pt(e.offsetX,e.offsetY),p=local(a)
 if(hand()||e.button===1){drag={type:'pan',a,ox,oy};return}
 if(e.button!==0)return
 if(draft||!active){markCorner(a,p);return}
 let map=projection(active),points=active.p.concat(mid.map(m=>map(...m))),idx=-1,best=13
 points.forEach((b,i)=>{let d=dist(screenPt(b),a);if(d<best){best=d;idx=i}})
 if(idx<0){
 let q=[active,...items.filter(q=>q.src===current).reverse()].find(q=>ctx.isPointInPath(outline(q),a.x*view.width/vw,a.y*view.height/vh))
 if(!q){markCorner(a,p);return}
 if(q!==active){active=q;refresh()}
 }
 drag={idx,p,q:structuredClone(active)}
}
view.onpointermove=e=>{
 hover=pt(e.offsetX,e.offsetY)
 view.style.cursor=hand()?'grab':'crosshair'
 if(!drag){if(draft?.length)draw();return}
 if(drag.type==='pan'){ox=drag.ox+hover.x-drag.a.x;oy=drag.oy+hover.y-drag.a.y;draw();return}
 let {idx,p,q}=drag,b=local(hover),x=b.x-p.x,y=b.y-p.y
 if(!drag.changed){snapshot();drag.changed=true}
 if(idx<0){
 x=clamp(x,-Math.min(...q.p.map(a=>a.x)),W-Math.max(...q.p.map(a=>a.x)))
 y=clamp(y,-Math.min(...q.p.map(a=>a.y)),H-Math.max(...q.p.map(a=>a.y)))
 active.p=q.p.map(a=>pt(a.x+x,a.y+y))
 }else if(idx<4){
 let t=q.p.slice();t[idx]=b;if(valid(t))active.p=t
 }else{let t=q.bend[idx-4];active.bend[idx-4]=pt(t.x+x,t.y+y)}
 measure(active);draw()
 const factor=Math.min(1,480/Math.max(active.w,active.h))
 render({...active,w:Math.max(1,Math.round(active.w*factor)),h:Math.max(1,Math.round(active.h*factor))},$('preview'),480)
}
view.onpointercancel=view.onpointerup=()=>{const changed=drag?.changed;drag=null;if(changed)refresh()}
$('zoom').onclick=()=>{zoom(1/scale);ox=Math.round(ox);oy=Math.round(oy);draw()}
$('fit').onclick=fit;$('minus').onclick=()=>zoom(.8);$('plus').onclick=()=>zoom(1.25)
for(let id of ['grid','hand'])$(id).onclick=()=>{$(id).classList.toggle('on');draw()}
$('add').onclick=startRegion
function edit(fn){if(!active||busy)return;snapshot();fn(active);refresh()}
$('del').onclick=()=>edit(q=>{items.splice(items.indexOf(q),1);active=items.filter(v=>v.src===current).at(-1);if(!active)draft=[]})
$('dup').onclick=()=>edit(q=>{active=structuredClone(q);active.name+='_'+(++seq);active.uid=seq;duplicateDrawing(q,active);items.push(active)})
$('flat').onclick=()=>edit(q=>q.bend=straight())
for(let id of ['left','right'])$(id).onclick=()=>edit(q=>{
 for(let arr of [q.p,q.bend,q.order])id==='left'?arr.push(arr.shift()):arr.unshift(arr.pop())
 ;[q.w,q.h]=[q.h,q.w]
})
for(const [id,corners,edges] of [['flipX',[1,0,3,2],[0,3,2,1]],['flipY',[3,2,1,0],[2,1,0,3]]]){
 $(id).onclick=()=>edit(q=>{
 q.order=corners.map(i=>q.order[i])
 q.p=corners.map(i=>q.p[i])
 q.bend=edges.map(i=>q.bend[i])
 })
}
$('auto').onchange=()=>edit(q=>{q.auto=$('auto').checked;measure(q)})
for(let id of ['w','h'])$(id).onchange=()=>edit(q=>{
 q.auto=false;q[id]=clamp(Math.round(+$(id).value),1,8192)
})
$('name').onchange=()=>edit(q=>q.name=$('name').value.trim()||'texture')
$('help').onclick=()=>$(mode==='draw'?'artGuide':'guide').showModal()
function useSource(i){
 current=i
 const image=images[i]
 photo=image.c;pixels=image.pixels;W=image.W;H=image.H
 $('sources').value=i
 active=items.filter(q=>q.src===i).at(-1)
 draft=active?null:[];drag=null;hover=null
 $('hand').classList.remove('on');$('fileName').textContent=image.title;$('info').textContent=W+' × '+H+' px'
 resize()
}
function load(c,title){
 const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data
 const i=images.push({c,title,pixels:data,W:c.width,H:c.height})-1
 $('sources').add(new Option((i+1)+' · '+title,i))
 document.body.classList.remove('empty');controls(true)
 useSource(i);switchMode('edit',false);refresh()
}
function rebuildSources(){
 cache.clear();tileCache.clear()
 $('sources').replaceChildren(...images.map(({title},i)=>new Option((i+1)+' · '+title,i)))
 document.body.classList.toggle('empty',!images.length)
 if(!images.length||!photo)controls(!!images.length)
}
$('removeSource').onclick=()=>{
 if(!photo||busy||drag)return
 snapshot()
 const saved=historyStack.at(-1)
 saved.removed=images.splice(current,1)[0]
 saved.draft=draft
 let bytes=0
 for(let i=historyStack.length-1;i>=0;i--){
 bytes+=(historyStack[i].removed?.pixels.byteLength||0)*2
 if(bytes>128*1024*1024&&i<historyStack.length-1){historyStack.splice(0,i+1);break}
 }
 items=items.filter(q=>q.src!==current)
 for(const q of items)if(q.src>current)q.src--
 rebuildSources()
 if(images.length)useSource(Math.min(current,images.length-1))
 else{
 current=-1;photo=pixels=active=draft=hover=null;W=H=0
 $('info').textContent=$('fileName').textContent=''
 $('tip').textContent='Ready'
 ctx.clearRect(0,0,vw,vh)
 }
 refresh()
 $('undoSource').hidden=false
}
function undoExtract(){
 if(!historyStack.length||drag||busy)return
 const saved=historyStack.pop()
 if(saved.removed){
 images.splice(saved.current,0,saved.removed)
 rebuildSources()
 }
 items=saved.items
 useSource(saved.current)
 active=items[saved.index]
 draft=saved.draft??(active?null:[])
 $('undoSource').hidden=!historyStack.at(-1)?.removed
 refresh()
}
$('undoSource').onclick=()=>{if(historyStack.at(-1)?.removed)undoExtract()}
$('sources').onchange=()=>{useSource(+$('sources').value);refresh()}
$('whole').onclick=()=>{snapshot();create([pt(0,0),pt(W,0),pt(W,H),pt(0,H)]);refresh()}
async function readFiles(files){
 for(const file of Array.from(files))await read(file)
}
async function read(file){
 if(!file||busy||document.querySelector('dialog[open]'))return
 let url=URL.createObjectURL(file)
 try{
 let im=new Image();im.src=url;await im.decode()
 if(!im.naturalWidth||im.naturalWidth*im.naturalHeight>64e6)throw Error()

 let c=canvas(im.naturalWidth,im.naturalHeight);c.getContext('2d').drawImage(im,0,0);load(c,file.name)
 }catch{message('Cannot open image. Try PNG or JPEG up to 64 MP.')}
 finally{URL.revokeObjectURL(url)}
}
$('open').onclick=()=>$('file').click()
$('file').onchange=e=>{readFiles(e.target.files);e.target.value=''}
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();if(mode==="draw")return;readFiles(e.dataTransfer.files)}
window.onpaste=e=>{if(mode!=="draw"&&e.clipboardData.files.length)read(e.clipboardData.files[0])}
window.onkeydown=e=>{
 if(mode==="draw"||mode==="gen"||drag||busy||document.querySelector('dialog[open]')||['INPUT','SELECT'].includes(e.target.tagName))return
 if(!photo){
 if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'&&historyStack.at(-1)?.removed){e.preventDefault();undoExtract()}
 return
 }
 if(e.code==='Space'){e.preventDefault();space=true;return}
 if(e.key==='Escape'){
 if($('hand').classList.contains('on')){$('hand').classList.remove('on');draw()}
 else cancelRegion()
 return
 }
 if(e.ctrlKey||e.metaKey){
 if(e.code==='KeyZ'&&draft?.length){e.preventDefault();draft.pop();message();draw();return}
 if(e.code==='KeyZ'&&historyStack.length){e.preventDefault();undoExtract()}
 return
 }
 if(mode==='edit'&&e.code==='KeyN'&&!draft?.length){startRegion();return}
 if(draft&&e.key==='Backspace'){e.preventDefault();$('undoPoint').click();return}
 if(mode==='edit'&&draft?.length)return
 let id={KeyH:'flipX',KeyV:'flipY',KeyC:'copy',KeyD:'dup',Delete:'del',Backspace:'del',ArrowLeft:'left',ArrowRight:'right'}[e.code]
 if(id){e.preventDefault();$(id).click()}
}
window.onkeyup=e=>{if(e.code==='Space')space=false}
window.onblur=()=>space=false
function encode(q,type){
 if(q.w*q.h>32e6)throw Error('Output exceeds 32 MP.')
 if(typeof OffscreenCanvas!=="undefined" && OffscreenCanvas.prototype.convertToBlob){
 let surface=new OffscreenCanvas(1,1);render(q,surface)
 return surface.convertToBlob({type,quality:.96}).then(blob=>{if(blob.type!==type)throw Error("Unsupported format. Use PNG.");return blob})
 }
 let c=canvas(1,1);render(q,c)
 return new Promise((resolve,reject)=>c.toBlob(blob=>{
 c.width=1
 if(blob?.type===type)resolve(blob)
 else reject(Error('Unsupported format or size. Try a smaller PNG.'))
 },type,.96))
}
function download(blob,name){
 let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
for(let id of ['save','all','copy'])$(id).onclick=async()=>{
 if((!active&&id!=='all')||busy)return
 busy=true;let status=''
 try{
 let fmt=$('format').value.toLowerCase(),type='image/'+fmt,ext=fmt==='jpeg'?'jpg':fmt
 let filename=q=>q.name.replace(/[\\/:*?"<>|]/g,'_')+'.'+ext
 if(id==='copy'){
 await navigator.clipboard.write([new ClipboardItem({'image/png':encode(active,'image/png')})]);status='Copied'
 }else if(id==='save')download(await encode(active,type),filename(active))
 else{
 const files={}
 for(let [i,q] of items.entries()){
 message('Packing ZIP  '+(i+1)+' / '+items.length)
 files[(i+1)+'_'+filename(q)]=new Uint8Array(await (await encode(q,type)).arrayBuffer())
 }
 download(new Blob([fflate.zipSync(files,{level:0})],{type:'application/zip'}),'textures.zip')
 }
 }catch(e){status=id==='copy'?'Clipboard unavailable. Save the file instead.':e.message}
 finally{busy=false;message(status)}
}
function controls(ready){
 for(const id of ['add','hand','grid','fit'])$(id).disabled=!ready
 for(const id of ['plus','minus','zoom'])$(id).disabled=!ready
 $('grid').classList.toggle('on',ready)
}
$('browse').onclick=()=>$('open').click()
$('drop').onclick=$('browse').onclick
$('paste').onclick=async()=>{
 try{
 for(const item of await navigator.clipboard.read()){
 const type=item.types.find(t=>t.startsWith('image/'))
 if(type){await read(new File([await item.getType(type)],'Clipboard',{type}));return}
 }
 message('No image in clipboard')
 }catch{message('Use Ctrl / ⌘ + V to paste')}
}
controls(false)
new ResizeObserver(resize).observe($('stage'))
window.addEventListener('resize',resize)

$('preview').onclick=$('expand').onclick=()=>{
 if(!active)return
 $('dimensions').textContent=active.name+'  /  '+active.w+' × '+active.h
 $('large').showModal()
 render(active,$('big'),Math.min(4096,Math.ceil(Math.max(innerWidth,innerHeight)*devicePixelRatio)))
}
$('large').onclose=()=>$('big').width=1
function autoAtlas(){
 const pad=clamp(Math.round(+$('pad').value),0,128)
 const regions=items.filter((q,i)=>$('choices').children[i].firstChild.checked).map(q=>atlasEntry(q,pad))
 if(!regions.length)throw Error('Select a region')
 const cols=clamp(Math.round(+$('columns').value),1,regions.length)
 const gap=clamp(Math.round(+$('gap').value),0,1024)
 $('columns').disabled=$('layout').value==='Auto Pack'
 if($('columns').disabled)return packRegions(regions,gap)
 const widths=Array(cols).fill(0),heights=Array(Math.ceil(regions.length/cols)).fill(0)
 regions.forEach((q,i)=>{
 const col=i%cols,row=Math.floor(i/cols)
 widths[col]=Math.max(widths[col],q.w)
 heights[row]=Math.max(heights[row],q.h)
 })
 function offsets(sizes){
 let position=0
 return sizes.map(n=>{const start=position;position+=n+gap;return start})
 }
 const xs=offsets(widths),ys=offsets(heights)
 const w=xs.at(-1)+widths.at(-1),h=ys.at(-1)+heights.at(-1)
 return {w,h,parts:regions.map((q,i)=>({q,x:xs[i%cols],y:ys[Math.floor(i/cols)]}))}
}
function drawAtlas(target,layout,limit=Infinity){
 const {w,h,parts}=layout,scale=Math.min(1,limit/Math.max(w,h))
 const pixel=n=>Math.round(n*scale)
 target.width=Math.max(1,pixel(w));target.height=Math.max(1,pixel(h))
 const context=target.getContext('2d'),tile=canvas(1,1)
 for(const {q,x,y} of parts){
 const tw=pixel(x+q.w)-pixel(x),th=pixel(y+q.h)-pixel(y)
 if(!tw||!th)continue
 atlasTile(q,tw,th,tile)
 context.drawImage(tile,pixel(x),pixel(y))
 }
 tile.width=1
}
let atlasState,atlasDrag,atlasHistory=[],tileCache=new Map()
let selectedTexture=null,previousAtlas=null,turns=new Map(),shownTile=null
function atlasEntry(inner,pad,turn=turns.get(inner)||0){
 const w=(turn%2?inner.h:inner.w)+2*pad,h=(turn%2?inner.w:inner.h)+2*pad
 return {inner,pad,turn,w,h}
}
function selectedPart(){
 return atlasState?.parts.find(p=>p.q.inner===selectedTexture)
}
function showSelected(){
 if(!selectedPart())selectedTexture=atlasState?.parts[0]?.q.inner||null
 const part=selectedPart(),q=part?.q
 $('atlasCount').textContent=(atlasState?.parts.length||0)+' / '+items.length
 $('sheetEmpty').hidden=!!atlasState
 for(const id of ['turnLeft','turnRight','removeTile','atlasW','atlasH'])$(id).disabled=!q
 $('selectedInfo').textContent=q?q.inner.name:'Preview'
 $('tileSize').textContent=q?(q.w-2*q.pad)+' × '+(q.h-2*q.pad)+' px · '+q.turn*90+'°':''
 for(const [i,row] of Array.from($('choices').children).entries()){
 row.classList.toggle('chosen',items[i]===selectedTexture)
 row.firstChild.checked=!!atlasState?.parts.some(p=>p.q.inner===items[i])
 const turn=turns.get(items[i])||0
 if(Number(row.dataset.turn)!==turn){
 const entry=atlasEntry(items[i],0),scale=Math.min(1,128/Math.max(entry.w,entry.h))
 atlasTile(entry,Math.max(1,Math.round(entry.w*scale)),Math.max(1,Math.round(entry.h*scale)),row.querySelector('canvas'))
 row.querySelector('small').textContent=entry.w+' × '+entry.h
 row.dataset.turn=turn
 }
 }
 if(shownTile===q)return
 shownTile=q
 const c=$('atlasPreview')
 c.width=1;c.height=1
 if(q){
 const w=q.w-2*q.pad,h=q.h-2*q.pad,k=Math.min(1,720/Math.max(w,h))
 atlasTile({...q,pad:0},Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k)),c)
 }
}
function selectTile(inner){
 selectedTexture=inner
 showSelected()
 const row=$('choices').querySelector('.chosen')
 if(row){
 const list=$('choices')
 if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop
 else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight
 }
}
function rotateTile(delta){
 const part=selectedPart()
 if(!part||atlasDrag||busy)return
 rememberAtlas()
 const {inner,pad,turn}=part.q
 turns.set(inner,(turn+delta+4)%4)
 const q=atlasEntry(inner,pad),others=atlasState.parts.filter(p=>p!==part)
 const gap=clamp(Math.round(+$('gap').value),0,1024)
 if(!others.length&&atlasState.w===part.q.w&&atlasState.h===part.q.h){
 atlasState.w=q.w;atlasState.h=q.h
 }
 const w=atlasState.w,h=atlasState.h
 const xs=new Set([part.x,0,Math.max(0,w-q.w)]),ys=new Set([part.y,0,Math.max(0,h-q.h)])
 for(const p of others){
 xs.add(p.x+p.q.w+gap);xs.add(p.x-q.w-gap)
 ys.add(p.y+p.q.h+gap);ys.add(p.y-q.h-gap)
 }
 let best=null,score=Infinity
 for(const x of xs)for(const y of ys){
 if(x<0||y<0)continue
 const area=Math.max(w,x+q.w)*Math.max(h,y+q.h)
 const cost=(area-w*h)*100000+Math.abs(x-part.x)+Math.abs(y-part.y)
 if(cost>=score)continue
 if(others.some(p=>x<p.x+p.q.w+gap&&x+q.w+gap>p.x&&y<p.y+p.q.h+gap&&y+q.h+gap>p.y))continue
 best={x,y};score=cost
 }
 Object.assign(part,best,{q})
 atlasState.w=Math.max(w,part.x+q.w);atlasState.h=Math.max(h,part.y+q.h)
 tileCache.clear();paintAtlas()
}
function removeTexture(inner){
 if(!atlasState||atlasDrag||busy)return
 rememberAtlas()
 const parts=atlasState.parts
 const i=parts.findIndex(p=>p.q.inner===inner)
 if(i<0)return
 parts.splice(i,1)
 if(!parts.length)atlasState=null
 if(inner===selectedTexture)selectedTexture=parts[Math.min(i,parts.length-1)]?.q.inner||null
 tileCache.clear();paintAtlas()
}
$('turnLeft').onclick=()=>rotateTile(-1)
$('turnRight').onclick=()=>rotateTile(1)
$('removeTile').onclick=()=>removeTexture(selectedTexture)
const sheetCanvas=$('sheetView')
function updateAtlas(){
 atlasHistory=[]
 atlasDrag=null
 tileCache.clear()
 try{atlasState=autoAtlas()}catch{atlasState=null}
 paintAtlas()
}
function rememberAtlas(){
 atlasHistory.push({selectedTexture,turns:new Map(turns),...atlasState,parts:atlasState.parts.map(part=>({...part}))})
 if(atlasHistory.length>40)atlasHistory.shift()
}
function paintAtlas(){
 const state=atlasState
 if(!atlasDrag)showSelected()
 $('back').disabled=!atlasHistory.length
 $('exportSheet').disabled=true
 $('atlasW').value=state?.w??''
 $('atlasH').value=state?.h??''
 $('position').textContent=state?'Drag to move · Alt for freehand':''
 if(!state){
 sheetCanvas.width=1
 $('sheetSize').textContent=''
 return
 }
 const {w,h,parts}=state
 const scale=Math.min(1,1800/Math.max(w,h))
 const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale))
 if(sheetCanvas.width!==width||sheetCanvas.height!==height){
 sheetCanvas.width=width;sheetCanvas.height=height;tileCache.clear()
 }
 const cx=sheetCanvas.getContext('2d')
 cx.clearRect(0,0,width,height)
 const pixel=n=>Math.round(n*scale)
 const drawPart=({x,y,q})=>{
 if(!tileCache.has(q)){
 const tile=canvas(1,1)
 atlasTile(q,Math.max(1,pixel(q.w)),Math.max(1,pixel(q.h)),tile)
 tileCache.set(q,tile)
 }
 cx.drawImage(tileCache.get(q),pixel(x),pixel(y),pixel(x+q.w)-pixel(x),pixel(y+q.h)-pixel(y))
 }
 for(const part of parts)if(part!==atlasDrag?.part)drawPart(part)
 const pen=Math.max(1,2*scale/sheetTransform().zoom)
 cx.lineWidth=pen;cx.strokeStyle='#e5e3dc88';cx.strokeRect(0,0,width,height)
 if(!atlasDrag&&selectedPart()){
 const {x,y,q}=selectedPart()
 cx.lineWidth=pen*2;cx.strokeStyle='#13131b'
 cx.strokeRect(x*scale+pen,y*scale+pen,Math.max(0,q.w*scale-pen*2),Math.max(0,q.h*scale-pen*2))
 cx.lineWidth=pen;cx.strokeStyle='#c4a5ff'
 cx.strokeRect(x*scale+pen,y*scale+pen,Math.max(0,q.w*scale-pen*2),Math.max(0,q.h*scale-pen*2))
 }
 if(atlasDrag){
 const {part,swap,blocked,guides}=atlasDrag
 const {x,y,q}=part
 cx.globalAlpha=.88;drawPart(part);cx.globalAlpha=1
 cx.strokeStyle=blocked?'#ff808c':'#c4a5ff'
 cx.strokeRect(x*scale,y*scale,q.w*scale,q.h*scale)
 for(const [axis,n] of guides){
 cx.beginPath()
 if(axis==='x'){cx.moveTo(n*scale,0);cx.lineTo(n*scale,height)}
 else{cx.moveTo(0,n*scale);cx.lineTo(width,n*scale)}
 cx.stroke()
 }
 $('position').textContent='X '+x+'   Y '+y+(blocked?' · Overlap':swap?' · Swap':'')
 }
 const invalid=w*h>32e6||Math.max(w,h)>16384
 $('sheetSize').textContent=w+' × '+h+' px'+(invalid?' · Max 32 MP / 16384 px':'')
 $('exportSheet').disabled=invalid||!!atlasDrag||busy
}
function sheetTransform(){
 const r=sheetCanvas.getBoundingClientRect()
 const zoom=Math.min(r.width/atlasState.w,r.height/atlasState.h)
 return {zoom,x:r.left+(r.width-atlasState.w*zoom)/2,y:r.top+(r.height-atlasState.h*zoom)/2}
}
function overlaps(a,b){
 return a.x<b.x+b.q.w&&a.x+a.q.w>b.x&&a.y<b.y+b.q.h&&a.y+a.q.h>b.y
}
sheetCanvas.onpointerdown=e=>{
 if(document.activeElement.tagName==="INPUT")document.activeElement.blur()
 if(!atlasState||atlasDrag||busy||e.button!==0)return
 const {zoom,x,y}=sheetTransform(),u=(e.clientX-x)/zoom,v=(e.clientY-y)/zoom
 const part=atlasState.parts.find(p=>u>=p.x&&u<p.x+p.q.w&&v>=p.y&&v<p.y+p.q.h)
 if(!part)return
 selectTile(part.q.inner)
 sheetCanvas.setPointerCapture(e.pointerId)
 atlasDrag={part,start:{...part},zoom,px:e.clientX,py:e.clientY,guides:[],id:e.pointerId}
 paintAtlas()
}
sheetCanvas.onpointermove=e=>{
 const d=atlasDrag
 if(!d||d.id!==e.pointerId)return
 if(!d.moved&&Math.hypot(e.clientX-d.px,e.clientY-d.py)<3)return
 d.moved=true
 const {part,start,zoom}=d
 const others=atlasState.parts.filter(p=>p!==part)
 const gap=clamp(Math.round(+$('gap').value),0,1024)
 const step=clamp(Math.round(+$('step').value),1,1024)
 d.guides=[]
 function coordinate(axis,size,delta){
 const extent=atlasState[size],length=part.q[size],max=extent-length
 const value=clamp(start[axis]+delta/zoom,0,max)
 if(!$('snap').checked||e.altKey)return Math.round(value)
 const targets=[0,max]
 for(const p of others){
 const a=p[axis],b=a+p.q[size]
 targets.push(a,b-length,b+gap,a-length-gap)
 }
 const nearest=targets.filter(t=>t>=0&&t<=max).reduce((a,b)=>Math.abs(a-value)<=Math.abs(b-value)?a:b)
 if(Math.abs(nearest-value)*zoom<=9){
 d.guides.push([axis,nearest],[axis,nearest+length])
 return nearest
 }
 return clamp(Math.round(value/step)*step,0,max)
 }
 part.x=coordinate('x','w',e.clientX-d.px)
 part.y=coordinate('y','h',e.clientY-d.py)
 const hits=others.filter(p=>overlaps(part,p))
 d.blocked=hits.length>0;d.swap=null
 if(hits.length===1){
 const dest=hits[0],moved={...part,x:dest.x,y:dest.y},other={...dest,x:start.x,y:start.y}
 const fits=p=>p.x+p.q.w<=atlasState.w&&p.y+p.q.h<=atlasState.h&&!others.some(t=>t!==dest&&overlaps(p,t))
 if(Math.abs(part.x-dest.x)<=Math.max(10/zoom,dest.q.w*.25)&&Math.abs(part.y-dest.y)<=Math.max(10/zoom,dest.q.h*.25)&&fits(moved)&&fits(other)&&!overlaps(moved,other)){
 d.swap=dest;d.blocked=false;part.x=dest.x;part.y=dest.y;d.guides=[]
 }
 }
 paintAtlas()
}
function finishAtlas(cancel){
 if(!atlasDrag)return
 const {part,start,blocked,swap}=atlasDrag
 const {x,y}=part
 Object.assign(part,start)
 if(!cancel&&!blocked&&(x!==start.x||y!==start.y)){
 rememberAtlas()
 if(swap){swap.x=start.x;swap.y=start.y}
 part.x=x;part.y=y
 }
 atlasDrag=null;paintAtlas()
}
sheetCanvas.onpointerup=e=>{if(atlasDrag?.id===e.pointerId)finishAtlas(false)}
sheetCanvas.onlostpointercapture=sheetCanvas.onpointercancel=()=>finishAtlas(true)
$('sheet').onclose=()=>{
 finishAtlas(true);tileCache.clear()
 if(atlasState)previousAtlas={state:atlasState,selectedTexture,turns:new Map(turns),settings:['columns','gap','layout','pad'].map(id=>[id,$(id).value])}
}
$('pack').onclick=updateAtlas
$('back').onclick=()=>{if(!atlasDrag&&atlasHistory.length){const saved=atlasHistory.pop();selectedTexture=saved.selectedTexture;turns=saved.turns;atlasState={w:saved.w,h:saved.h,parts:saved.parts};tileCache.clear();paintAtlas()}}
$('sheet').onkeydown=e=>{
 if(!atlasDrag&&(!['INPUT','SELECT'].includes(e.target.tagName)||e.target.type==='checkbox')){
 const id={ArrowLeft:'turnLeft',ArrowRight:'turnRight',Delete:'removeTile',Backspace:'removeTile'}[e.code]
 if(id){e.preventDefault();$(id).click();return}
 }
 if(e.key==='Escape'&&atlasDrag){e.preventDefault();finishAtlas(true)}
 if((e.metaKey||e.ctrlKey)&&e.code==='KeyZ'&&e.target.tagName!=='INPUT'){e.preventDefault();$('back').click()}
}
for(const [id,axis,size] of [['atlasW','x','w'],['atlasH','y','h']]){
 $(id).onchange=()=>{
 if(!atlasState)return
 const min=Math.max(...atlasState.parts.map(p=>p[axis]+p.q[size]))
 const value=clamp(Math.round(+$(id).value),min,Math.max(min,16384))
 if(value!==atlasState[size]){rememberAtlas();atlasState[size]=value}
 paintAtlas()
 }
}
$('atlas').onclick=()=>{
 if(!items.length||busy)return
 if(!previousAtlas?.state.parts.every(({q})=>items.includes(q.inner)&&q.w===atlasEntry(q.inner,q.pad,q.turn).w&&q.h===atlasEntry(q.inner,q.pad,q.turn).h))previousAtlas=null
 $('restoreAtlas').hidden=!previousAtlas
 atlasState=null;atlasHistory=[];selectedTexture=null;turns=new Map();shownTile=null
 $('choices').replaceChildren()
 items.forEach((q,i)=>{
 const row=document.createElement('div'),check=document.createElement('input'),b=document.createElement('button'),thumb=canvas(1,1),caption=document.createElement('span'),size=document.createElement('small')
 check.type='checkbox';check.setAttribute('aria-label','Include '+q.name)
 row.dataset.turn=0;render(q,thumb,128)
 caption.textContent=q.name;size.textContent=q.w+' × '+q.h
 caption.append(document.createElement('br'),size)
 b.append(thumb,caption);b.title=q.name
 b.onclick=()=>{
 if(!check.checked){check.checked=true;selectedTexture=q;updateAtlas()}
 else{selectTile(q);paintAtlas()}
 }
 check.onchange=()=>{
 if(!check.checked)removeTexture(q)
 else{selectedTexture=q;updateAtlas()}
 }
 row.append(check,b);$('choices').append(row)
 })
 $('columns').max=items.length
 $('columns').value=Math.ceil(Math.sqrt(items.length))
 $('sheet').showModal()
 updateAtlas()
}
$('restoreAtlas').onclick=()=>{
 if(!previousAtlas)return
 const prev=previousAtlas
 for(const [id,value] of prev.settings)$(id).value=value
 $('columns').disabled=$('layout').value==='Auto Pack'
 atlasState={...prev.state,parts:prev.state.parts.map(p=>({...p}))}
 turns=new Map(prev.turns);selectedTexture=prev.selectedTexture
 atlasHistory=[];tileCache.clear();paintAtlas()
}
for(const id of ['columns','gap','pad']){
 const field=$(id)
 field.oninput=()=>{if(field.value)updateAtlas()}
 field.onchange=()=>{field.value=clamp(Math.round(+field.value),+field.min,+field.max);updateAtlas()}
}
$('layout').onchange=updateAtlas
for(const id of ['selectAll','selectNone'])$(id).onclick=()=>{
 for(const box of $('choices').querySelectorAll('input'))box.checked=id==='selectAll'
 updateAtlas()
}
$('exportSheet').onclick=async()=>{
 if(busy||!atlasState)return
 busy=true
 $('exportSheet').disabled=true
 try{
 const layout=atlasState,result=canvas(1,1)
 if(layout.w*layout.h>32e6||Math.max(layout.w,layout.h)>16384)throw Error('Atlas too large')
 drawAtlas(result,layout)
 const blob=await new Promise(resolve=>result.toBlob(resolve,'image/png'))
 if(!blob)throw Error('Reduce atlas size')
 download(blob,'atlas.png')
 result.width=1
 $('sheet').close()
 }catch(e){$('sheetSize').textContent=e.message}
 finally{busy=false;$('exportSheet').disabled=false}
}
