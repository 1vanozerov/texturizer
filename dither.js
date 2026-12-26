const psxOffsets=[-4,0,-3,1,2,-2,3,-1,-3,1,-4,0,3,-1,2,-2]
const gameDithers=[
 ['PSX 4x4',4,4,64],
 ['Ordered 3x3',3,3,48],
 ['Screen Door',8,4,128],
 ['Bayer Shuffle',16,8,128],
 ['R2 Stipple',32,8,256],
 ['Scanlines',16,8,256],
 ['Column Fade',16,8,256],
 ['Shadow Weave',16,8,256],
 ['Diamond Dots',16,8,256],
 ['Square Dots',16,8,256],
 ['Offset Dots',32,16,256],
 ['Pixel Cross',16,8,256],
 ['Zigzag',16,8,256],
 ['Block Dissolve',32,8,256],
 ['Glitch Strips',64,16,256],
 ['Cell Dissolve',64,16,256],
 ['Smoke Fade',64,16,256],
 ['Dot Lattice',16,8,256]
]
const gameStart=32
const gameIDs=gameDithers.map((_,i)=>gameStart+i)
families[0].push(...gameIDs)
const randomDither=i=>[3,13,14,15,16].includes(i-gameStart)
function gameValues(id,n,seed,values){
 const k=id-gameStart,rand=randomStream(seed)
 const three=[0,7,3,6,5,2,4,1,8]
 const fract=v=>v-Math.floor(v)
 const phase=Array.from({length:n*n},rand)
 const cellSize=k===13?4:8
 if(k===15||k===16){
 procedural(k===15?14:13,n,seed,Math.max(2,n/8),4,values,paramsFor(k===15?14:13))
 }
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 const i=y*n+x,px=(x%8+.5)/8-.5,py=(y%8+.5)/8-.5
 const a=Math.abs(px),b=Math.abs(py),fine=bayer(x,y,8)
 const block=Math.floor(x/cellSize)+Math.floor(y/cellSize)*(n/cellSize)
 let v
 switch(k){
 case 0:v=(psxOffsets[(x%4)+4*(y%4)]+4.5)/8;break
 case 1:v=(three[x%3+3*(y%3)]+.5)/9;break
 case 2:v=(((x+y)&1)+bayer(x>>1,y,n))/2;break
 case 3:v=(bayer(x,y,4)*16-.5+phase[i])/16;break
 case 4:v=fract(.5+x*.7548776662+y*.569840291);break
 case 5:v=(bayer(y,0,4)*16+fine)/16;break
 case 6:v=(bayer(x,0,4)*16+fine)/16;break
 case 7:v=((x&2)^(y&2))?a+fine*.08:.5+b+fine*.08;break
 case 8:v=a+b+fine*.02;break
 case 9:v=2*Math.max(a,b)+fine*.06;break
 case 10:v=Math.hypot(fract((x+.5)/8+(Math.floor(y/8)%2)*.5)-.5,py)*1.4+fine*.01;break
 case 11:v=1.6*Math.min(a,b)+.5*Math.max(a,b)+fine*.04;break
 case 12:v=fract((y+.5)/8+a+fine*.025);break
 case 13:v=phase[block]*.92+.08*fine;break
 case 14:v=.6*phase[Math.floor(y/2)*n]+.36*phase[Math.floor(y/2)*n+Math.floor(x/8)]+.04*fine;break
 case 15:case 16:v=values[i]+fine*.06;break
 case 17:v=Math.min(Math.hypot(a,b),Math.hypot(.5-a,.5-b))*2+fine*.03;break
 }
 values[i]=v
 }
}
const ditherMaps=new Map()
const savedMasks=new Map()
function maskIndex(code){return code==='bayer'?0:code.startsWith('map-')?+code.slice(4):-1}
function thresholdMap(f){
 if(savedMasks.has(f.dither))return savedMasks.get(f.dither)
 const i=maskIndex(f.dither)
 if(i<0)return null
 const n=f.matrix,key=[i,n,f.noiseSeed,f.frequency,f.uniform].join('/')
 if(!ditherMaps.has(key)){
 const c=patternMap(i,n,f.noiseSeed,f.frequency,4,f.uniform,false)
 if(ditherMaps.size>=20)ditherMaps.delete(ditherMaps.keys().next().value)
 ditherMaps.set(key,{n,bytes:c.getContext('2d').getImageData(0,0,n,n).data})
 }
 return ditherMaps.get(key)
}
function maskValue(mask,x,y,f,psx=false){
 const n=mask.n
 const u=(Math.floor((x+f.phaseX)/f.pitch)%n+n)%n,v=(Math.floor((y+f.phaseY)/f.pitch)%n+n)%n
 const t=mask.bytes[(v*n+u)*4]/255-.5
 const d=clamp((f.reverse?-t:t)*f.maskContrast/100,-.5,.5)
 return psx?clamp(Math.floor(d*8),-4,3):d
}
function setupMask(f){
 const i=maskIndex(f.dither),m=thresholdMap(f)
 $('ditherControls').hidden=!f.dither
 $('patternControls').hidden=!m
 $('strength').max=f.dither==='fs'?100:200
 $('strengthOut').textContent=f.strength+'%'
 if(!m)return
 $('matrix').replaceChildren()
 if(i>=0)for(let k=methods[i][2];k<=methods[i][3];k*=2)$('matrix').add(new Option(k+' × '+k,k))
 $('matrix').parentElement.hidden=$('uniform').parentElement.hidden=i<0
 $('noiseSeed').parentElement.hidden=!randomDither(i)&&![1,2].includes(i)
 $('frequency').parentElement.hidden=![5,6].includes(i)
 const c=$('maskStrip'),g=c.getContext('2d'),im=g.createImageData(c.width,c.height)
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
 const j=4*(y*c.width+x)
 im.data.fill((maskValue(m,x,y,f)+.5)*255,j,j+3);im.data[j+3]=255
 }
 g.putImageData(im,0,0)
}
$('sendDither').onclick=()=>{
 if(!active)return
 const n=genTile.width,bytes=genTile.getContext('2d').getImageData(0,0,n,n).data
 for(let j=0;j<bytes.length;j+=4)bytes[j]=.2126*bytes[j]+.7152*bytes[j+1]+.0722*bytes[j+2]
 const id='custom-'+(savedMasks.size+1)
 savedMasks.set(id,{n,bytes})
 $('dither').add(new Option(methods[method][0]+' #'+savedMasks.size,id))
 edit(q=>{
 q.fx={...defaults,...q.fx,dither:id,strength:100,pitch:1,phaseX:0,phaseY:0,reverse:false,maskContrast:100}
 if(!q.fx.colors&&!q.fx.retro)q.fx.colors=32
 })
 switchMode('fx')
}
function previewMask(){
 const show=family===0&&$('colorMode').selectedIndex===0
 $('maskTools').hidden=!show
 const amount=+$('coverage').value
 $('coverageText').textContent=amount+'%'
 if(!show||!$('maskToggle').checked){
 tileView(genTile,$('pattern'),genTiled?3:1)
 return
 }
 const n=genTile.width,c=canvas(n,n),cx=c.getContext('2d')
 const im=genTile.getContext('2d').getImageData(0,0,n,n)
 for(let i=0;i<im.data.length;i+=4){
 const v=(im.data[i]+.5)/256<amount/100?255:0
 im.data.fill(v,i,i+3)
 }
 cx.putImageData(im,0,0)
 tileView(c,$('pattern'),genTiled?3:1)
}
