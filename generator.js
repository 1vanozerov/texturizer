const methods=[
 ['Bayer',8,2,256],
 ['Blue Noise',64,8,128],
 ['White Noise',64,4,512],
 ['Interleaved Gradient',64,4,512],
 ['Clustered Dot',16,4,256],
 ['Diagonal Lines',32,4,512],
 ['Crosshatch',32,4,512],
 ['Value Noise',128,8,512],
 ['Perlin fBm',128,8,512],
 ['Voronoi',128,8,512],
 ['Checkerboard',16,2,256]
]
methods.push(...extraNames.map(title=>[title,256,16,1024]))
methods.push(...gameDithers)
for(const i of [...gameIDs,1,2,3,4,5,6])$('dither').add(new Option(methods[i][0],'map-'+i))
$('maskToggle').onchange=previewMask
$('coverage').oninput=()=>{$('maskToggle').checked=true;previewMask()}
for(const i of [7,8,9,10])methods[i][3]=1024
let family=0,parameters={},colors=schemes.Twilight.slice()
let method=0,genTile,genTiled=false,layer=null
function randomStream(seed){
 let x=seed|0
 return ()=>{
 x=(x+0x6d2b79f5)|0
 let t=Math.imul(x^x>>>15,1|x)
 t=(t+Math.imul(t^t>>>7,61|t))^t
 return ((t^t>>>14)>>>0)/4294967296
 }
}
function blueRanks(n,rand){
 const len=n*n,occupied=new Uint8Array(len),density=new Float64Array(len),out=new Float64Array(len)
 const kernel=[]
 for(let j=-5;j<=5;j++)for(let i=-5;i<=5;i++)kernel.push([i,j,Math.exp(-(i*i+j*j)/4.5)])
 function change(k,v){
 occupied[k]=v>0?1:0
 const x=k%n,y=Math.floor(k/n)
 for(const [i,j,weight] of kernel)density[((x+i+n)%n)+((y+j+n)%n)*n]+=v*weight
 }
 function extreme(full){
 let best=-Infinity,id=0
 for(let k=0;k<len;k++)if(occupied[k]===full){
 const value=full?density[k]:-density[k]
 if(value>best){best=value;id=k}
 }
 return id
 }
 const start=Math.floor(len/10)
 for(let i=0;i<start;){
 const k=Math.floor(rand()*len)
 if(!occupied[k]){change(k,1);i++}
 }
 for(let i=0;i<start*4;i++){
 let k=extreme(1);change(k,-1)
 const v=extreme(0);change(v,1)
 if(k===v)break
 }
 const initial=occupied.slice(),base=density.slice()
 for(let i=start-1;i>=0;i--){
 const k=extreme(1);out[k]=(i+.5)/len;change(k,-1)
 }
 occupied.set(initial);density.set(base)
 for(let i=start;i<len;i++){
 const k=extreme(0);out[k]=(i+.5)/len;change(k,1)
 }
 return out
}
function patternMap(type,n,seed,cells,octaves,rank,invert,settings=paramsFor(type)){
 const rand=randomStream(seed),len=n*n,fract=v=>v-Math.floor(v),smooth=v=>v*v*v*(v*(v*6-15)+10)
 const mix=(a,b,t)=>a+(b-a)*t
 cells=clamp(cells,1,n)
 const values=type===1?blueRanks(n,rand):new Float64Array(len)
 if(type>=gameStart)gameValues(type,n,seed,values)
 else if([7,8,9].includes(type)||type>=11){
 procedural(type,n,seed,cells,octaves,values,settings)
 }else if(type!==1){
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 const i=y*n+x,u=(x+.5)/n,v=(y+.5)/n
 if(type===0)values[i]=bayer(x,y,n)
 if(type===2)values[i]=rand()
 if(type===3)values[i]=fract(52.9829189*fract(.06711056*x+.00583715*y))
 if(type===4)values[i]=.5-.25*(Math.cos(2*Math.PI*u)+Math.cos(2*Math.PI*v))
 if(type===5)values[i]=fract((u+v)*cells)
 if(type===6)values[i]=Math.min(fract((u+v)*cells),fract((u-v)*cells))
 if(type===10)values[i]=(Math.floor(u*cells)+Math.floor(v*cells))%2
 }
 }
 if(rank){
 const sorted=Uint32Array.from(values,(_,i)=>i).sort((a,b)=>values[a]-values[b])
 for(let i=0;i<len;){
 let j=i+1
 while(j<len&&values[sorted[i]]===values[sorted[j]])j++
 const value=(i+j)/(2*len)
 while(i<j)values[sorted[i++]]=value
 }
 }
 const c=canvas(n,n),g=c.getContext('2d'),im=g.createImageData(n,n)
 for(let i=0;i<len;i++){
 const v=clamp(Math.round(values[i]*255),0,255)
 im.data.fill(invert?255-v:v,4*i,4*i+3);im.data[i*4+3]=255
 }
 g.putImageData(im,0,0)
 return c
}
function genFile(){
 return (layer?'mix_':'')+methods[method][0].toLowerCase().replaceAll(' ','_')+'_'+genTile.width+'.png'
}
function generate(){
 queueMicrotask(()=>{if(typeof scheduleWorkspace==='function')scheduleWorkspace()})
 const n=+$('genSize').value
 const num=id=>{const el=$(id);return + (el.value=clamp(Math.floor(+el.value),+el.min,+el.max))}
 genTile=patternMap(method,n,num('seed'),num('cells'),num('octaves'),$('rank').checked,$('invert').checked,parameters)
 if(layer){
 const other=layer.c,base=other.getContext('2d').getImageData(0,0,other.width,other.height).data
 const g=genTile.getContext('2d'),im=g.getImageData(0,0,n,n),amount=+$('mix').value/100
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 const i=4*(y*n+x),j=4*((y%other.height)*other.width+x%other.width)
 const luma=.2126*base[j]+.7152*base[j+1]+.0722*base[j+2]
 im.data.fill(Math.round(im.data[i]*(1-amount)+luma*amount),i,i+3)
 }
 g.putImageData(im,0,0)
 $('layerInfo').textContent=layer.name+' · '+Math.round(100*amount)+'%'
 }
 colorize(genTile)
 previewMask()
 const showRamp=family===0&&$('colorMode').selectedIndex<2
 $('ramp').hidden=!showRamp
 if(showRamp){
 const ramp=$('ramp'),w=ramp.width=640,h=ramp.height=96,g=ramp.getContext('2d'),im=g.createImageData(w,h)
 const src=genTile.getContext('2d').getImageData(0,0,n,n).data
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const p=4*(y*w+x)
 im.data.fill(x/(w-1)>(src[4*((y%n)*n+x%n)]+.5)/256?255:0,p,p+3)
 im.data[p+3]=255
 }
 g.putImageData(im,0,0)
 }
 $('genInfo').textContent=methods[method][0]+' · '+n+' × '+n
}
function colorize(c,mode=$('colorMode').selectedIndex,contrast=+$('contrast').value/100,stops=colors,threshold=+$('threshold').value){
 if(mode===0&&contrast===1)return
 const g=c.getContext('2d'),im=g.getImageData(0,0,c.width,c.height)
 const palette=stops.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)))
 for(let i=0;i<im.data.length;i+=4){
 const v=clamp((im.data[i]-127.5)*contrast+127.5,0,255)
 if(mode<2){im.data.fill(mode===0?v:(v>=threshold?255:0),i,i+3);continue}
 const t=v/255*(palette.length-1)
 const a=mode===3?Math.min(palette.length-1,Math.floor(v*palette.length/256)):Math.floor(t)
 const b=Math.min(a+1,palette.length-1),f=mode===3?0:t-a
 for(let k=0;k<3;k++)im.data[i+k]=Math.round(palette[a][k]*(1-f)+palette[b][k]*f)
 }
 g.putImageData(im,0,0)
}
let pending
function schedule(){
 cancelAnimationFrame(pending)
 pending=requestAnimationFrame(()=>generate())
}
function showColors(){
 const mode=$('colorMode').selectedIndex
 $('threshold').parentElement.hidden=mode!==1
 $('colorTools').hidden=mode<2
 $('stops').replaceChildren()
 colors.forEach((value,i)=>{
 const el=document.createElement('input')
 el.type='color';el.value=value;el.setAttribute('aria-label','Color '+(i+1))
 el.oninput=()=>{colors[i]=el.value;schedule()}
 $('stops').append(el)
 })
}
function chooseMethod(i){
 method=i
 const [title,n,min,max]=methods[i]
 $('genTitle').textContent=title
 $('genSize').replaceChildren()
 for(let k=min;k<=max;k*=2)$('genSize').add(new Option(k+' × '+k,k))
 $('genSize').value=n
 const seeded=randomDither(i)||[1,2,7,8,9,11,12,13,14,15,16,17,18,19,20,21,22,23,30,31].includes(i)
 $('seed').parentElement.hidden=$('shuffle').hidden=!seeded
 $('cells').parentElement.hidden=i>=gameStart||[0,1,2,3,4,16].includes(i)
 $('cells').value=i===10?2:i>=20?6:4
 $('octaves').parentElement.hidden=!optionsFor(i).includes('gain')
 $('rank').checked=family===0&&([4,6].includes(i)||i>=gameStart+2)
 $('invert').checked=false
 $('contrast').value=100
 $('parameters').replaceChildren()
 parameters=paramsFor(i)
 for(const key of optionsFor(i)){
 const [name,min,max]=knobs[key],label=document.createElement('label'),el=document.createElement('input'),out=document.createElement('output')
 el.type='range';el.min=min;el.max=max;el.value=parameters[key];el.id='param-'+key
 out.textContent=el.value
 el.oninput=()=>{parameters[key]=+el.value;out.textContent=el.value;schedule()}
 label.append(name,el,out);$('parameters').append(label)
 }
 Array.from($('presets').children).forEach(b=>b.classList.toggle('selected',+b.dataset.method===i))
 $('genPanel').scrollTop=0
 generate()
}
function setFamily(index){
 family=index
 Array.from($('families').children).forEach((el,i)=>el.classList.toggle('on',i===index))
 $('presets').replaceChildren()
 $('colorMode').selectedIndex=index===2?3:0
 $('genSet').textContent=['Threshold pack ZIP','Noise pack ZIP','Pattern pack ZIP'][index]
 $('genPanel').querySelectorAll('.bar:not(:first-child),.bar:not(:first-child)+.hint').forEach(el=>el.hidden=index!==0)
 showColors()
 for(const i of families[index]){
 const [title,n]=methods[i],b=document.createElement('button')
 const size=Math.min(n,48)
 b.dataset.method=i
 const c=patternMap(i,size,42,i===10?2:4,4,i>=gameStart+2,false)
 if(index===0&&i>=gameStart)colorize(c,1,1,colors,110)
 if(index===2)colorize(c)
 b.append(c,document.createTextNode(title))
 b.onclick=()=>chooseMethod(i)
 $('presets').append(b)
 }
 chooseMethod(families[index][0])
}
Array.from($('families').children).forEach((b,i)=>b.onclick=()=>setFamily(i))
for(const name of Object.keys(schemes))$('scheme').add(new Option(name,name))
for(const el of document.querySelectorAll('#genPanel input,#genPanel select')){
 if(el.type==='range')el.oninput=schedule
 else el.onchange=generate
}
$('scheme').onchange=()=>{colors=schemes[$('scheme').value].slice();showColors();generate()}
$('colorMode').onchange=()=>{showColors();generate()}
$('shuffle').onclick=()=>{$('seed').value=Math.floor(Math.random()*4294967296);generate()}
$('genRepeat').onclick=()=>{genTiled=!genTiled;$('genRepeat').classList.toggle('on',genTiled);previewMask()}
$('genSave').onclick=()=>{
 const name=genFile()
 genTile.toBlob(blob=>download(blob,name))
}
$('genAdd').onclick=()=>{
 const c=genTile
 load(c,genFile());snapshot();create([pt(0,0),pt(W,0),pt(W,H),pt(0,H)])
 active.name=genFile().slice(0,-4)+'_'+seq;refresh()
}
$('genSet').onclick=async()=>{
 $('genSet').disabled=true
 const files={}
 try{
 const group=family,stops=colors.slice(),threshold=+$('threshold').value,mode=$('colorMode').selectedIndex
 const list=group===0?[...Array.from({length:11},(_,i)=>i),...gameIDs]:families[group]
 for(const i of list){
 const [name,n]=methods[i]
 for(const size of (i===0?[2,4,8,16,32]:i===gameStart||i===gameStart+1?[n,n*2,n*4]:[n/2,n,n*2])){
 const c=patternMap(i,size,42,i===10?2:i>=20?6:4,4,!group&&([4,6,7,8,9].includes(i)||i>=gameStart+2),false)
 if(group)colorize(c,mode,1,stops,threshold)
 const blob=await new Promise(r=>c.toBlob(r))
 files[name.replaceAll(' ','_')+'_'+size+'.png']=new Uint8Array(await blob.arrayBuffer())
 }
 }
 download(new Blob([fflate.zipSync(files,{level:0})],{type:'application/zip'}),['threshold_maps.zip','noise.zip','patterns.zip'][group])
 }finally{$('genSet').disabled=false}
}
$('stack').onclick=()=>{
 layer={c:genTile,name:(layer?'Mix':methods[method][0])+' '+genTile.width}
 $('mix').disabled=$('clearLayer').disabled=false
 generate()
}
$('clearLayer').onclick=()=>{
 layer=null
 $('mix').disabled=$('clearLayer').disabled=true
 $('layerInfo').textContent='Pin a map, then choose another.'
 generate()
}
setFamily(0)
refresh()
