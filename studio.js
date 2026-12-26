const defaults={strength:100,matrix:4,pitch:1,noiseSeed:42,frequency:4,maskContrast:100,phaseX:0,phaseY:0,reverse:false,uniform:false,colors:0,dither:'',retro:false,block:1,cut:false,keyColor:'#00ff00',tolerance:16}
let original=false,picking=false,fxRepeat=false,fxPalette=[]
const cache=new Map()
function switchMode(next,follow=true){
 if(mode==='draw'&&next==='draw')return
 const leaving=mode==='draw'
 if(leaving){
 if(stroke)return
 resetPicker()
 if(follow)focusDrawing(next)
 $('info').textContent=photo?W+' × '+H+' px':''
 if(next==='fx'&&!active)next='edit'
 }
 mode=next
 document.body.dataset.mode=next
 for(const m of ['edit','fx','gen','draw'])$(m+'Tab').classList.toggle('on',m===mode)
 message();picking=false;original=false
 $('before').classList.remove('on')
 $('pick').classList.remove('on')
 if(mode==='draw'){enterPaint();return}
 if(leaving)refresh()
 else if(mode==='fx')syncFx(active)
 if(mode==='gen'){generate();return}
 if(mode==='edit'&&photo)resize()
}
for(const m of ['edit','fx','gen','draw'])$(m+'Tab').onclick=()=>switchMode(m)
$('filter').onchange=()=>edit(q=>q.nearest=$('filter').value==='nearest')
$('pot').onchange=()=>edit(q=>{
 const value=$('pot').value
 if(!value)return
 const power=v=>2**Math.round(Math.log2(v))
 q.auto=false
 q.w=value==='round'?power(q.w):+value
 q.h=value==='round'?power(q.h):+value
 if(q.w*q.h>32e6){if(q.w>=q.h)q.w/=2;else q.h/=2}
 $('pot').value=''
})
function bayer(x,y,size){
 let v=0
 for(let n=size;n>1;n>>=1){
 v=4*v+(((x^y)&1)*2+(y&1))
 x>>=1;y>>=1
 }
 return (v+.5)/(size*size)
}
function colorTable(data,limit){
 const hist=new Map()
 const stride=Math.max(1,Math.floor(data.length/400000))|1
 for(let i=0;i<data.length;i+=4*stride){
 if(!data[i+3])continue
 const r=data[i],g=data[i+1],b=data[i+2],key=r*65536+g*256+b
 const entry=hist.get(key)
 if(entry)entry[3]++
 else hist.set(key,[r,g,b,1])
 }
 if(!hist.size)return []
 if(hist.size<=limit)return [...hist.values()].map(v=>v.slice(0,3))
 function box(points){
 let low=[255,255,255],high=[0,0,0],count=0
 for(const p of points){
 count+=p[3]
 for(let i=0;i<3;i++){low[i]=Math.min(low[i],p[i]);high[i]=Math.max(high[i],p[i])}
 }
 const spans=high.map((v,i)=>v-low[i]),span=Math.max(...spans)
 return {points,count,axis:spans.indexOf(span),score:span*Math.sqrt(count)}
 }
 const boxes=[box([...hist.values()])]
 while(boxes.length<limit){
 boxes.sort((a,b)=>a.score-b.score)
 const {points,count,axis}=boxes.pop()
 points.sort((a,b)=>a[axis]-b[axis])
 let total=0,k=0
 while(k<points.length-1&&total<count/2)total+=points[k++][3]
 boxes.push(box(points.slice(0,k)),box(points.slice(k)))
 }
 return boxes.map(({points,count})=>[0,1,2].map(n=>Math.round(points.reduce((sum,p)=>sum+p[n]*p[3],0)/count)))
}
function processPixels(im,f){
 const {data:d,width:w,height:h}=im
 const key=parseInt(f.keyColor.slice(1),16),block=f.block
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const i=4*(y*w+x)
 if(block>1){
 const j=4*((y-y%block)*w+x-x%block)
 for(let k=0;k<4;k++)d[i+k]=d[j+k]
 }
 if(f.cut&&((d[i]-(key>>16))**2+(d[i+1]-(key>>8&255))**2+(d[i+2]-(key&255))**2<=3*f.tolerance**2))d[i+3]=0
 }
 const rgb5=v=>Math.round(Math.round(clamp(v,0,255)*31/255)*255/31)
 const palette=f.colors?colorTable(d,f.colors):[]
 if(f.retro)for(const p of palette)for(let k=0;k<3;k++)p[k]=rgb5(p[k])
 const lut=new Int16Array(32768).fill(-1)
 function match(r,g,b){
 const code=((r>>3)<<10)|((g>>3)<<5)|(b>>3)
 if(lut[code]<0){
 let best=Infinity
 for(let n=0;n<palette.length;n++){
 const p=palette[n],dist=(r-p[0])**2+(g-p[1])**2+(b-p[2])**2
 if(dist<best){best=dist;lut[code]=n}
 }
 }
 return palette[lut[code]]
 }
 const mask=thresholdMap(f),psx=f.dither==='map-'+gameStart&&f.retro&&!f.colors
 const fs=f.dither==='fs',stride=3*(w+2),err=new Float32Array(stride*2)
 const amplitude=f.colors?190/Math.cbrt(f.colors):255/31
 if(palette.length||f.retro||f.dither){
 const c=[0,0,0]
 for(let y=0;y<h;y++){
 const row=y%2*stride,next=stride-row
 err.fill(0,next,next+stride)
 for(let x=0;x<w;x++){
 const i=(y*w+x)*4,j=(x+1)*3
 if(!d[i+3])continue
 const offset=mask?maskValue(mask,x,y,f,psx)*f.strength/100*(psx?1:amplitude):0
 for(let k=0;k<3;k++)c[k]=clamp(d[i+k]+offset+err[row+j+k],0,255)
 const p=palette.length?match(...c):null
 for(let k=0;k<3;k++){
 const value=p?p[k]:psx?Math.round((c[k]>>3)*255/31):rgb5(c[k])
 d[i+k]=value
 if(fs){
 const delta=(c[k]-value)*Math.min(100,f.strength)/1600
 err[row+j+k+3]+=7*delta
 err[next+j+k-3]+=3*delta
 err[next+j+k]+=5*delta
 err[next+j+k+3]+=delta
 }
 }
 }
 }
 }
 return palette
}
function processed(q){
 const key=JSON.stringify(q)+":"+drawingRevision(q)
 if(cache.has(key))return cache.get(key)
 const c=canvas(1,1)
 rawRender(q,c)
 const g=c.getContext('2d',{willReadFrequently:true}),im=g.getImageData(0,0,c.width,c.height)
 const palette=processPixels(im,{...defaults,...q.fx})
 g.putImageData(im,0,0)
 const result={c,palette}
 let area=q.w*q.h
 for(const entry of cache.values())area+=entry.c.width*entry.c.height
 while(cache.size&&(cache.size>=10||area>12e6)){
 const first=cache.keys().next().value
 const old=cache.get(first).c
 area-=old.width*old.height
 cache.delete(first)
 }
 cache.set(key,result)
 return result
}
function scaled(c,target,w,h){
 target.width=w;target.height=h
 const g=target.getContext('2d')
 g.imageSmoothingEnabled=false
 g.drawImage(c,0,0,w,h)
}
function render(q,target,limit=Infinity){
 if(q.w*q.h>32e6&&!isFinite(limit))throw Error('Output exceeds 32 MP.')
 if(!q.fx||q.w*q.h>32e6)return rawRender(q,target,limit)
 const {c}=processed(q),s=Math.min(1,limit/Math.max(q.w,q.h))
 scaled(c,target,Math.max(1,Math.round(q.w*s)),Math.max(1,Math.round(q.h*s)))
}
function tileView(c,target,n,limit=3072){
 const s=Math.min(1,limit/n/Math.max(c.width,c.height))
 const w=Math.max(1,Math.round(c.width*s)),h=Math.max(1,Math.round(c.height*s))
 target.width=w*n;target.height=h*n
 const g=target.getContext('2d')
 g.imageSmoothingEnabled=false
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)g.drawImage(c,x*w,y*h,w,h)
}
$('repeat').onclick=()=>{
 $('expand').click()
 const temp=canvas(1,1)
 render(active,temp,1365)
 tileView(temp,$('big'),3,4096)
 $('dimensions').textContent=active.name+' · 3 × 3'
}
function previewFx(q){
 const c=canvas(1,1)
 if(original||picking)rawRender(q,c,2048)
 else render(q,c,2048)
 tileView(c,$('fxImage'),fxRepeat?3:1)
}
function syncFx(q){
 if(!q||mode!=='fx')return
 const f={...defaults,...q.fx}
 setupMask(f)
 for(const id of Object.keys(defaults)){
 const value=f[id]
 const el=$(id)
 if(el.type==='checkbox')el.checked=value
 else el.value=value
 }
 previewFx(q)
 const {c,palette}=q.w*q.h<=32e6?processed(q):{c:$('fxImage'),palette:[]}
 fxPalette=palette.length?palette:colorTable(c.getContext('2d').getImageData(0,0,c.width,c.height).data,256)
 fxPalette.sort((a,b)=>a[0]+2*a[1]+a[2]-b[0]-2*b[1]-b[2])
 const strip=$('swatches')
 strip.width=Math.max(1,fxPalette.length)
 const g=strip.getContext('2d')
 fxPalette.forEach((v,i)=>{g.fillStyle='rgb('+v.join(',')+')';g.fillRect(i,0,1,12)})
 $('palette').disabled=!fxPalette.length
 $('palette').textContent='Palette PNG · '+fxPalette.length
}
for(const id of Object.keys(defaults))$(id).onchange=()=>edit(q=>{
 const el=$(id)
 let value=el.type==='checkbox'?el.checked:typeof defaults[id]==='number'?+el.value:el.value
 if(el.type==='number')value=clamp(Math.round(value),+el.min,+el.max)
 q.fx={...defaults,...q.fx,[id]:value}
 if(id==='dither'){
 const i=maskIndex(value)
 Object.assign(q.fx,{matrix:value==='bayer'?4:methods[i]?.[1]||4,uniform:i>=gameStart+2||[4,6].includes(i),strength:100,pitch:1,phaseX:0,phaseY:0,reverse:false,maskContrast:100})
 }
 if(id==='dither'&&value==='map-'+gameStart&&!q.fx.colors)q.fx.retro=true
 if(id==='dither'&&value&&!q.fx.colors&&!q.fx.retro)q.fx.colors=32
 if((id==='retro'||id==='colors')&&!q.fx.colors&&!q.fx.retro)q.fx.dither=''
})
$('palette').onclick=()=>{
 const c=canvas(fxPalette.length,1)
 c.getContext('2d').drawImage($('swatches'),0,0,c.width,1)
 c.toBlob(blob=>download(blob,active.name+'_palette.png'))
}
$('resetFx').onclick=()=>edit(q=>delete q.fx)
$('before').onclick=()=>{original=!original;$('before').classList.toggle('on',original);previewFx(active)}
$('tiles3').onclick=()=>{fxRepeat=!fxRepeat;$('tiles3').classList.toggle('on',fxRepeat);previewFx(active)}
$('pick').onclick=()=>{picking=!picking;$('pick').classList.toggle('on',picking);previewFx(active)}
$('fxImage').onclick=e=>{
 if(!picking)return
 const c=$('fxImage'),s=Math.min(c.clientWidth/c.width,c.clientHeight/c.height)
 const x=Math.floor((e.offsetX-c.clientWidth/2)/s+c.width/2),y=Math.floor((e.offsetY-c.clientHeight/2)/s+c.height/2)
 if(x<0||y<0||x>=c.width||y>=c.height)return
 const rgb=c.getContext('2d').getImageData(x,y,1,1).data
 picking=false;$('pick').classList.remove('on')
 edit(q=>q.fx={...defaults,...q.fx,cut:true,keyColor:'#'+[...rgb.slice(0,3)].map(v=>v.toString(16).padStart(2,'0')).join('')})
}
function atlasTile(q,w,h,target){
 if(q.turn){
 const temp=canvas(1,1),odd=q.turn%2
 atlasTile({...q,turn:0,w:odd?q.h:q.w,h:odd?q.w:q.h},odd?h:w,odd?w:h,temp)
 target.width=w;target.height=h
 const g=target.getContext('2d')
 g.imageSmoothingEnabled=false
 if(q.turn===1)g.setTransform(0,1,-1,0,w,0)
 if(q.turn===2)g.setTransform(-1,0,0,-1,w,h)
 if(q.turn===3)g.setTransform(0,-1,1,0,0,h)
 g.drawImage(temp,0,0)
 return
 }
 const inner=q.inner||q
 const c=canvas(1,1)
 render(inner,c,Math.max(w,h))
 if(!q.pad){scaled(c,target,w,h);return}
 target.width=w;target.height=h
 const g=target.getContext('2d')
 g.imageSmoothingEnabled=false
 const dx=Math.min(Math.floor((w-1)/2),Math.round(q.pad*w/q.w)),dy=Math.min(Math.floor((h-1)/2),Math.round(q.pad*h/q.h))
 const xx=[0,dx,w-dx],yy=[0,dy,h-dy],ww=[dx,w-2*dx,dx],hh=[dy,h-2*dy,dy]
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){
 if(ww[i]&&hh[j])g.drawImage(c,i===2?c.width-1:0,j===2?c.height-1:0,i===1?c.width:1,j===1?c.height:1,xx[i],yy[j],ww[i],hh[j])
 }
}
function packRegions(regions,gap){
 const largest=Math.max(...regions.map(q=>q.w)),area=regions.reduce((s,q)=>s+(q.w+gap)*(q.h+gap),0)
 const widths=new Set([largest,regions.reduce((a,q)=>a+q.w+gap,0),...regions.slice(0,20).map(q=>q.w+largest+gap)])
 for(let k=.65;k<=1.85;k+=.1)widths.add(Math.max(largest,Math.ceil(Math.sqrt(area)*k)))
 let best,cost=Infinity
 for(const order of [(a,b)=>b.h-a.h,(a,b)=>b.w*b.h-a.w*a.h]){
 const sorted=regions.slice().sort(order)
 for(const width of widths){
 const slots=[{x:0,y:0,w:width+gap,h:Infinity}],parts=[]
 let w=0,h=0
 for(const q of sorted){
 const tw=q.w+gap,th=q.h+gap
 let index=-1
 slots.forEach((r,i)=>{if(r.w>=tw&&r.h>=th&&(index<0||r.y<slots[index].y||r.y===slots[index].y&&r.w<slots[index].w))index=i})
 const r=slots.splice(index,1)[0]
 parts.push({x:r.x,y:r.y,q})
 w=Math.max(w,r.x+q.w);h=Math.max(h,r.y+q.h)
 if(r.w>tw)slots.push({x:r.x+tw,y:r.y,w:r.w-tw,h:th})
 if(r.h>th)slots.push({x:r.x,y:r.y+th,w:r.w,h:r.h-th})
 }
 const score=w*h+.04*Math.max(w,h)**2+(Math.max(w,h)>16384?1e12:0)
 if(score<cost){best={w,h,parts};cost=score}
 }
 }
 return best
}
let fxFrame
for(const id of ['strength','maskContrast']){
 const input=$(id)
 input.oninput=()=>{
 cancelAnimationFrame(fxFrame)
 if(id==='strength')$('strengthOut').textContent=input.value+'%'
 const q=active,value=+input.value
 fxFrame=requestAnimationFrame(()=>{
 if(mode!=='fx'||active!==q||!q||original||picking)return
 const f={...defaults,...q.fx,[id]:value}
 const s=Math.min(1,1024/Math.max(q.w,q.h))
 const c=canvas(1,1)
 rawRender(q,c,1024)
 if(s<1){
 f.pitch=Math.max(.1,f.pitch*s)
 f.phaseX=Math.round(f.phaseX*s);f.phaseY=Math.round(f.phaseY*s)
 f.block=Math.max(1,Math.round(f.block*s))
 }
 const g=c.getContext('2d'),im=g.getImageData(0,0,c.width,c.height)
 processPixels(im,f);g.putImageData(im,0,0)
 tileView(c,$('fxImage'),fxRepeat?3:1)
 })
 }
 const commit=input.onchange
 input.onchange=()=>{cancelAnimationFrame(fxFrame);commit()}
}
