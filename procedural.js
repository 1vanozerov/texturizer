const extraNames=['Ridged fBm','Billow','Domain Warp','Cell Edges','Cell ID','Gaussian','Marble','Wood Grain','Turbulence','Bricks','Hexagons','Polka Dots','Truchet','Basket Weave','Waves','Diamond Grid','Scales','Chevron','Plaid','Circuit Paths','Stars']
const families=[[0,1,2,3,4,5,6],[8,7,9,11,12,13,14,15,16,17,18,19,1,2],[20,21,22,23,24,25,26,27,28,29,30,31,10,5,6]]
const schemes={
 'Twilight':['#201b38','#744891','#e97686','#ffce83'],
 'Sea glass':['#081a32','#145677','#49b79d','#d5efd0'],
 'Lichen':['#192820','#456044','#a3ac5d','#fff3b0'],
 'Oxide':['#1f1b1b','#783b31','#cd774a','#ffe2ad'],
 'Glacier':['#141b31','#394973','#8fbbd8','#f0f8ff'],
 'Ink':['#14121c','#ede8da'],
 'Signal':['#12121c','#f65c39','#ffce49']
}
const knobs={
 gain:['Persistence',5,95,50],lac:['Lacunarity',2,4,2],warp:['Warp',0,200,65],
 jitter:['Jitter',0,100,90],width:['Width',1,99,36],veins:['Bands',1,32,8],
 offset:['Offset',0,100,50],variation:['Variation',0,100,48],height:['Height',1,100,35],
 count:['Points',3,10,5],sigma:['Deviation',1,100,36]
}
function optionsFor(i){
 const out=[]
 if([7,8,11,12,13,17,18,19].includes(i))out.push('gain','lac')
 if([13,17,18].includes(i))out.push('warp')
 if([17,18].includes(i))out.push('veins')
 if([9,14,15].includes(i))out.push('jitter')
 if(i===16)out.push('sigma')
 if([14,20,21,22,23,24,25,26,27,28,29,30,31].includes(i))out.push('width')
 if([20,22].includes(i))out.push('offset')
 if([20,21,22,23,31].includes(i))out.push('variation')
 if([25,28].includes(i))out.push('height')
 if(i===31)out.push('count')
 return out
}
function paramsFor(i){
 const p=Object.fromEntries(Object.entries(knobs).map(([key,v])=>[key,v[3]]))
 if([20,21,26,27].includes(i))p.width=10
 if([22,24,31].includes(i))p.width=76
 if([14,23,30].includes(i))p.width=23
 return p
}
function fieldFactory(seed){
 const rand=randomStream(seed)
 const table=Float64Array.from({length:65536},rand)
 const hash=(x,y,n,s=0)=>{
 const a=(x%n+n)%n,b=(y%n+n)%n
 let h=Math.imul(a,374761393)^Math.imul(b,668265263)^Math.imul(s,1597334677)
 h=Math.imul(h^(h>>>13),1274126177)
 return table[(h^(h>>>16))&65535]
 }
 const fade=t=>t*t*t*(t*(t*6-15)+10)
 const mix=(a,b,t)=>a+(b-a)*t
 const gradients=Float64Array.from({length:512},(_,i)=>Math.cos(i*Math.PI/128))
 function point(i,j,x,y,n,s,value){
 const v=hash(i,j,n,s)
 if(value)return 2*v-1
 const a=Math.floor(v*256)
 return 1.6*(gradients[a]*x+gradients[a+64]*y)
 }
 function noise(x,y,n,s,value=false){
 const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,t=fade(u)
 return mix(mix(point(i,j,u,v,n,s,value),point(i+1,j,u-1,v,n,s,value),t),mix(point(i,j+1,u,v-1,n,s,value),point(i+1,j+1,u-1,v-1,n,s,value),t),fade(v))
 }
 return {hash,noise,rand}
}
function procedural(type,n,seed,cells,octaves,values,p){
 const {hash,noise,rand}=fieldFactory(seed),tau=Math.PI*2
 const fract=a=>a-Math.floor(a)
 const width=p.width/100,offset=p.offset/100,gain=p.gain/100,jitter=p.jitter/100
 const tint=h=>1-p.variation/100*(1-h)
 function fbm(x,y,s){
 let v=0,total=0,amp=1,f=1
 for(let k=0;k<octaves&&cells*f<=n;k++){
 let t=noise(x*f,y*f,cells*f,s+k,type===7)
 if(type===11)t=(1-Math.abs(t))**2
 if(type===12||type===19)t=Math.abs(t)
 v+=amp*t;total+=amp;amp*=gain;f*=p.lac
 }
 return v/total
 }
 function cell(x,y){
 let a=10,b=10,id=0
 for(let j=Math.floor(y)-2;j<=Math.floor(y)+2;j++)for(let i=Math.floor(x)-2;i<=Math.floor(x)+2;i++){
 const dx=x-i-.5-(hash(i,j,cells)-.5)*jitter,dy=y-j-.5-(hash(i,j,cells,1)-.5)*jitter
 const d=dx*dx+dy*dy
 if(d<a){b=a;a=d;id=hash(i,j,cells,2)}
 else if(d<b)b=d
 }
 if(type===14)return 1-Math.min(1,(Math.sqrt(b)-Math.sqrt(a))/width)
 return type===15?id:Math.sqrt(a)
 }
 function evaluate(x,y){
 const i=Math.floor(x),j=Math.floor(y),u=fract(x),v=fract(y),a=u-.5,b=v-.5
 switch(type){
 case 7:case 8:return .5+.72*fbm(x,y,0)
 case 9:case 14:case 15:return cell(x,y)
 case 11:return fbm(x,y,0)
 case 12:return Math.abs(fbm(x,y,0)*2-1)
 case 13:{
 const f=p.warp/60
 return .5+.8*fbm(x+f*fbm(x,y,21),y+f*fbm(x,y,42),0)
 }
 case 16:return .5+p.sigma/200*Math.sqrt(-2*Math.log(1-rand()))*Math.cos(tau*rand())
 case 17:return .5+.5*Math.sin(tau*(p.veins*x/cells+p.warp/50*fbm(x,y,0)))
 case 18:return fract(p.veins*y/cells+p.warp/130*fbm(x,y,0))
 case 19:return fbm(x,y,0)*1.6
 case 20:{
 const row=Math.floor(2*y),z=x+(row%2)*offset
 return fract(z)<width/2||fract(2*y)<width?0:tint(hash(Math.floor(z)%cells,row,2*cells))
 }
 case 21:{
 let best=2,color=0
 for(let k=0;k<2;k++){
 const dx=fract(x+k*.5)-.5,dy=fract(y+k*.5)-.5
 const d=Math.max(2*Math.abs(dx),Math.abs(dx)+3*Math.abs(dy))
 if(d<best){best=d;color=hash(Math.floor(x+k*.5),Math.floor(y+k*.5),cells,k)}
 }
 return best<1-width?tint(color):0
 }
 case 22:{
 const row=Math.floor(y),z=x+offset*(row%2)
 return Math.hypot(fract(z)-.5,v-.5)<width*.5?tint(hash(Math.floor(z)%cells,row,cells)):0
 }
 case 23:case 30:{
 const t=hash(i,j,cells)<.5?u:1-u
 const d=type===23?Math.min(Math.hypot(t,v),Math.hypot(1-t,1-v)):Math.min(t+v,2-t-v)
 return Math.abs(d-.5)<width*.5?(type===23?tint(hash(i,j,cells,2)):1):0
 }
 case 24:{
 const l=fract(x*2)-.5,r=fract(y*2)-.5,over=(Math.floor(x*2)+Math.floor(y*2))%2
 if(Math.abs(l)>width/2&&Math.abs(r)>width/2)return 0
 return Math.abs(l)<width/2&&(over||Math.abs(r)>width/2) ? .92-Math.abs(l)*.45:.62-Math.abs(r)*.5
 }
 case 25:return Math.abs(fract(y+p.height/100*Math.sin(tau*x))-.5)<width/2?1:0
 case 26:return Math.min(Math.abs(fract(x+y)-.5),Math.abs(fract(x-y)-.5))<width/2?1:0
 case 27:{
 const z=fract(y*2+Math.sqrt(1-4*a*a)*.75)
 return z<width?0:.35+.65*z
 }
 case 28:return fract(y+Math.abs(a)*p.height/50)<width?1:0
 case 29:return (Math.abs(a)<width/2?.38:0)+(Math.abs(b)<width/2?.38:0)+(Math.abs(a)>.46?.12:0)+(Math.abs(b)>.46?.12:0)
 case 31:{
 const k=p.count,theta=Math.abs(fract((Math.atan2(b,a)+Math.PI/2)*k/tau+.5)-.5)*tau/k
 const radius=.49*width/(Math.cos(theta)+Math.sin(theta)*(1/.48-Math.cos(Math.PI/k))/Math.sin(Math.PI/k))
 return Math.hypot(a,b)<radius?tint(hash(i,j,cells)):0
 }
 }
 }
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)values[y*n+x]=evaluate((x+.5)*cells/n,(y+.5)*cells/n)
}
