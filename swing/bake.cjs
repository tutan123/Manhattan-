'use strict'
// node swing/bake.cjs. Rebuild the flight collision layer from the same
// centimetre survey used by CityGeometry, independently of its streaming LOD.
const fs=require('node:fs'),path=require('node:path')
const geo=global.CityGeo=require('../city/geo.js')
const plan=require('../data/city.json')
const vm=require('node:vm'),zlib=require('node:zlib')
const northWalls=require('./northWalls.cjs')
const lowerWalls=require('./lowerWalls.cjs')
let height
const {round,floor,min,max,abs}=Math
const size=48,words=[],refs=new Map(),bins=new Set()
const magic=0x31435753
let count=0,minI=Infinity,maxI=-Infinity,minJ=Infinity,maxJ=-Infinity
function outline(points,inner){
 const ring=[]
 for(const [a,b] of points){
   const x=round(a*100),z=round(b*100),p=ring.at(-1)
   if(!p||x!==p[0]||z!==p[1])ring.push([x,z])
 }
 if(ring.length>1&&ring[0][0]===ring.at(-1)[0]&&ring[0][1]===ring.at(-1)[1])ring.pop()
 let area=0
 for(let i=0,j=ring.length-1;i<ring.length;j=i++)area+=ring[j][0]*ring[i][1]-ring[i][0]*ring[j][1]
 if(abs(area)<2)return null
 if((area>0)!==inner)ring.reverse()
 return ring
}
function prism(id,lo,hi,shape,holes=[],foundation=false){
 const outer=outline(shape,false)
 if(!outer||hi-lo<.08)return
 const rings=[outer,...holes.map(r=>outline(r,true)).filter(Boolean)]
 const [x,z,X,Z]=geo.bbox(outer),w=X-x,h=Z-z
 if(!(Number.isInteger(+id)&&lo>=-64&&hi<591&&w<65536&&h<65536))throw Error('Bad bounds '+id)
 const offset=words.length
 // Offset format: BIN (negative for foundation), X/Z origin, packed width &
 // depth, packed bottom & top (+64 m), ring count, [length, points]...
 words.push(foundation?-id:+id,x,z,w|(h<<16),(round(100*lo)+6400)|((round(100*hi)+6400)<<16),rings.length)
 for(const ring of rings){
   words.push(ring.length)
   for(const [a,b] of ring){
     if(a<x||a>X||b<z||b>Z)throw Error('Courtyard extends beyond polygon '+id)
     words.push((a-x)|((b-z)<<16))
   }
 }
 count++;bins.add(+id)
 const i0=floor(x/(100*size)),j0=floor(z/(100*size)),i1=floor(X/(100*size)),j1=floor(Z/(100*size))
 minI=min(i0,minI);maxI=max(i1,maxI);minJ=min(j0,minJ);maxJ=max(j1,maxJ)
 for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
   const key=j*65536+i
   if(!refs.has(key))refs.set(key,[])
   refs.get(key).push(offset)
 }
}
function pairs(flat){
 const out=[]
 for(let i=0;i<flat.length;i+=2)out.push([flat[i]/100,flat[i+1]/100])
 return out
}
// These landmarks use custom envelopes instead of the survey mesh. Match
// their observation decks, setbacks and mast heights in local coordinates.
function box(w,d,x=0,z=0){
 return [[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]]
}
function disk(r,x=0,z=0){
 return Array.from({length:16},(_,i)=>[x+Math.cos(i*Math.PI/8)*r,z+Math.sin(i*Math.PI/8)*r])
}
function tower(id,b,base=height(b.x,b.z)){
 let bottom=0
 return (top,ring,lo=bottom)=>{
   prism(id,base+lo,base+top,ring.map(([u,v])=>{
     const [x,z]=geo.rotate(u,v,b.ry)
     return [b.x+x,b.z+z]
   }),[],!lo)
   bottom=top
 }
}
function empire(id){
 const poly=plan.places[id].p,b=geo.bounds(poly,28.97),base=height(b.x,b.z)
 const point=([u,v])=>{
   const [x,z]=geo.rotate(u+(b.w-128.43)/2,v+1.42,b.ry)
   return [b.x+x,b.z+z]
 }
 let last=22.3
 // The parcel includes a lower service wing on 33rd and an irregular
 // survey tail. Retail glazing is flush. Stone and the window orders
 // above it step back approximately a metre on three street fronts.
 const W=128.43,D=b.depth,X=(b.w-W)/2,west=X-W/2
 function podium(l,r,n,s,lo,hi){
   const ring=box(r-l,s-n,(l+r)/2,(n+s)/2).map(([u,v])=>{
     const [x,z]=geo.rotate(u,v,b.ry)
     return [b.x+x,b.z+z]
   })
   prism(id,base+lo,base+hi,ring,[],lo===0)
 }
 podium(west,b.w/2-.1,-D/2+.1,D/2-.1,0,5.18)
 podium(west,b.w/2-.99,-D/2+.99,D/2-.99,5.18,22)
 podium(west+.01,b.w/2-.85,-D/2+.86,D/2-.86,22,last)
 podium(-b.w/2,west,D*.0645,D*.4455-1.014,0,12.46)
 podium(-b.w/2,west,D*.4455-1.014,D*.4455,0,11.034)
 for(const [floor,sections] of [
   [21,[[20,32.1],[22.75,46.1],[12.75,41.15]]],
   [25,[[20,32.1],[22.75,46.1]]],
   [30,[[20,32.1],[18.2,41.15],[4.55,38.6]]],
   [72,[[20,32.1],[18.2,41.15]]],
   [81,[[20,32.1],[15.4,35.8]]],
   [85,[[42.4,32.1]]],[86,[[35.6,24]]]
 ]){
   const next=22.3+(320.04-22.3)*(floor-6)/80,half=[]
   let x=0
   for(let i=0;i<sections.length;i++){
     const [w,d]=sections[i]
     if(i)half.push([x,d/2])
     x+=w/(i?1:2);half.push([x,d/2])
   }
   const front=half.slice().reverse().map(([u,v])=>[-u,v]).concat(half)
   const rim=front.concat(front.slice().reverse().map(([u,v])=>[u,-v]))
   prism(id,base+last,base+next,rim.map(point))
   last=next
 }
 for(let i=0;i<4;i++){
   const next=last+(i?1.72:3.65)
   prism(id,base+last,base+next,box(26.3-i*3.6,19.1-i*1.94).map(point))
   last=next
 }
 for(const [top,r] of [[375.6,5.72],[385,5.12],[390.2,3.51],[393.1,1.76],[414.1,1.2],[417,.9],[432.4,.66],[440,.44],[1454*.3048,.2]]){
   prism(id,base+last,base+top,disk(r).map(point))
   last=top
 }
}
function chrysler(id){
 const poly=plan.places[id].p,b=geo.bounds(poly,29),floor=tower(id,b)
 const W=min(50.3,b.w-11.4)
 prism(id,height(b.x,b.z),height(b.x,b.z)+17.8,poly,[],true)
 let y=17.8
 for(const [top,w,d,c] of [[66.6,W,min(60.6,b.depth),(W-b.w)/2],[74.1,48.8,49,-4.1],[89.6,43.3,48.6,-2.05]]){
   const l=c-w/2,r=c+w/2,D=d/2,u=13.75,v=8.85
   floor(top,[[l,D],[r,D],[r,v],[u,v],[u,-v],[r,-v],[r,-D],[l,-D],[l,-v],[-u,-v],[-u,v],[l,v]],y)
   y=top
 }
 floor(100.8,box(38.1,43.4))
 floor(113.9,box(32.8,38))
 floor(214.7,box(27.5,32.65))
 // Receding barrel vaults and antenna.
 const r=13.77,s=10.5,w=6.16
 floor(241.8,[[-s,s],[-w,s],[-w,r],[w,r],[w,s],[s,s],[s,w],[r,w],[r,-w],[s,-w],[s,-s],[w,-s],[w,-r],[-w,-r],[-w,-s],[-s,-s],[-s,-w],[-r,-w],[-r,w],[-s,w]])
 for(const [top,a] of [[248.3,10.5],[255.5,9.45],[263,8.08],[270.5,6.73],[278.1,5.24],[285.8,3.74],[292.8,2.02]])floor(top,box(2*a,2*a))
 for(const [top,a] of [[294.4,1.1],[298.2,.75],[311.4,.45],[318.9,.15]])floor(top,disk(a))
}
function oneWorld(id){
 const floor=tower(id,geo.bounds(plan.places[id].p,29.2)),podium=186*.3048,deck=1368*.3048,peak=150*.3048/Math.SQRT2
 floor(podium,box(62,62))
 // Half-metre diagonal changes per band approximate the eight glass planes.
 for(let i=1;i<=36;i++){
   const t=(i-.5)/36,a=31*(1-t),b=a+t*peak
   floor(podium+(deck-podium)*i/36,[[a,b],[-a,b],[-b,a],[-b,-a],[-a,-b],[a,-b],[b,-a],[b,a]])
 }
 for(const [top,r] of [[452,1.94],[467.8,1.6],[482.6,1.42],[497.4,1.3],[512.1,1.17],[526.6,.92],[1776*.3048,.45]])floor(top,disk(r))
}
function vanderbilt(id){
 // Use the same Grand Central local frame and sidewalk datum as fortySecond.js.
 const ry=.06274657314
 const spot=(u,v)=>{const [a,b]=geo.rotate(u,v,ry);return [-83.56285855+a,-3912.32478862+b]}
 const [x,z]=spot(-110.16,29.817),floor=tower(id,{x,z,ry},height(...spot(-78,55)))
 floor(11.681,[[-32.57,-30.26],[-32.57,29.87],[-22,29.87],[1,25.473],[31.84,20.49],[31.84,1.43],[30.44,1.43],[30.44,-30.26]])
 const wide=[[-32.85,-30.26],[-32.85,29.829],[32.841,29.829],[32.841,1.43],[32.428,1.43],[32.428,-30.26]]
 const slim=[[-23.337,-20.241],[-23.337,19.088],[21.742,19.088],[21.742,1.43],[21.168,1.43],[21.168,-20.241]]
 floor(50.871,wide)
 for(let i=1;i<=24;i++){
   const t=(i-.5)/24
   floor(50.871+(303.64-50.871)*i/24,wide.map((p,j)=>p.map((u,k)=>u+(slim[j][k]-u)*t)))
 }
 function rect(x,z,w,d){return box(w,d,x+w/2,z+d/2)}
 floor(334.724,rect(-22.627,-19.854,43.642,38.361))
 floor(344.88,rect(-21.891,-19.062,42.02,32.02))
 floor(357.899,rect(3.74,-16.028,15.399,26.348))
 floor(369.013,rect(-20.98,-17.846,25.207,28.661),344.88)
 floor(379.665,rect(-17.769,-15.637,17.722,23.296))
 floor(392.475,rect(-13.884,-13.72,11.413,17.829))
 for(const [top,r] of [[404.843,1.053],[416.658,.679],[427.043,.374]])floor(top,disk(r,-7.623,-7.913))
}
// Match the walkable clearance beneath buildings spanning the High Line.
const clearances={1012203:15.7,1012223:14.9,1012541:14.1,1080359:14.9}
const replacements=new Map()
function area(ring){
 let v=0
 for(let i=0,j=ring.length-1;i<ring.length;j=i++)v+=ring[j][0]*ring[i][1]-ring[j][1]*ring[i][0]
 return abs(v)*.5
}
// A single cadastral lot can represent several disconnected towers,
// galleries and plazas, including outdoor public space. Use the same
// frames as the authored district, independent of camera range.
function precincts(env){
 for(const site of env.marks.places){
   const {name,b,Y}=site
   if(!['park432','steinway','towerVerre','cps220','hudson','marriottMarquis','duffy','central',
        'citicorp601','timesBuilding','metlife'].includes(name))continue
   const frame=name==='marriottMarquis'?{x:-1082.6030789169,z:-4058.152541758,ry:.062746573139162}:b
   function add(id,lo,hi,shape){
     const levels=replacements.get(id)||[]
     levels.push({base:Y+lo,top:Y+hi,shape:shape.map(([u,v])=>{
       const [x,z]=geo.rotate(u,v,frame.ry)
       return [frame.x+x,frame.z+z]
     }),foundation:!lo})
     replacements.set(id,levels)
   }
   const rect=(l,r,n,s)=>box(r-l,s-n,(r+l)/2,(n+s)/2)
   if(name==='citicorp601'){
     // The office tower is carried on four piers and a central core.
     // Keep the square beneath the tower accessible from Lexington.
     const id=1036474
     add(id,0,35.31,box(15.4,15.3,-34.4,-.41))
     for(const s of [-1,1]){
       add(id,0,35.15,box(6.94,6.04,-34.4,-.41+s*21))
       add(id,0,35.15,box(6.04,6.94,-34.4+s*21,-.41))
     }
     add(id,34.75,36.43,box(48.1,48.1,-34.4,-.41))
     add(id,36.43,230.95,box(48,48,-34.4,-.41))
     add(id,0,25.68,box(38.4,58,13.56,-.5))
     add(id,0,25.59,box(28.58,29.51,47.28,-14.31))
     add(id,0,9.46,box(18.27,15.79,-51.93,-21.28))
     // Both the tower and adjacent church have a full-width inclined
     // roof. The church faces the opposite way.
     for(const [x,z,w,d,low,high,sign] of [[-34.4,-.41,48,48,230.95,279,-1],[-51.93,-21.28,18.33,15.81,9.46,25.22,1]]){
     const n=Math.ceil((high-low)/.97)
       for(let i=0;i<n;i++){
         const span=d*(1-i/n)
         add(id,low+(high-low)*i/n,low+(high-low)*(i+1)/n,box(w,span,x,z+sign*(d-span)/2))
       }
     }
     continue
   }
   if(name==='timesBuilding'){
     const id=1087186
     add(id,0,20.36,box(72,54.74,23,-.32))
     add(id,0,8.92,box(47.52,44.1,-36.55,-.51))
     add(id,8.92,228,box(47.1,43.2,-36.55,-.51))
     for(const sign of [-1,1])add(id,8.87,227.91,box(18.17,7.48,-36.37,-.51+sign*25.04))
     add(id,228,240.57,box(16.91,21.15,-36.55,-.51))
     for(const [lo,hi,r] of [[239,255,1.69],[255,273,1.06],[273,293,.683],[293,308,.38],[308,318.8,.173]])
       add(id,lo,hi,disk(r,-36.55,-.51))
     continue
   }
   if(name==='metlife'){
     // The near-level train platform passes into the south end of the
     // plinth. Maintain the open centre to the actual 5.43 m soffit.
     const id=1085630
     for(const sign of [-1,1])add(id,0,5.434,box(29.816,110.41,sign*26.114,-.605))
     add(id,0,5.434,box(22.41,20.004,0,-45.808))
     add(id,5.434,9.617,box(82.044,110.41,0,-.605))
     add(id,9.617,42.456,box(90.342,107.31,0,-2.38))
     add(id,42.456,42.979,box(90.794,107.95,0,-2.38))
     add(id,42.979,244.887,[[-44.85,13.44],[-16.017,24.42],[16.017,24.42],[44.85,13.44],
       [44.85,-13.44],[16.017,-24.42],[-16.017,-24.42],[-44.85,-13.44]].map(([x,z])=>[x,z-9.84]))
     continue
   }
   if(name==='central'){
     // The near model replaces the municipal courtyard with the enclosed
     // concourse. Its barrel and southern copper roof have actual pitches.
     const id=1035381
     add(id,0,32.175,box(89.38,66.81,0,-10))
     add(id,0,33.155,box(85.98,18.38,.12,32.05))
     for(const s of [-1,1]){
       add(id,32.175,38.574,box(2.61,33.89,s*43.23,-10))
       for(let j=0;j<14;j++){
         const v=(j+.5)*1.18
         const top=v<4.08?38.795:v<11.35?37.31+(7.84-v)*Math.tan(.415):33.72+(14.74-v)*Math.tan(.51)
         if(top>32.25)add(id,32.175,top,box(87.4,1.18,0,-10+s*v))
       }
       for(let j=0;j<10;j++)add(id,33.155,34.78+(4.61-j)*Math.tan(.334),box(85.43,1,0,31+s*(j+.5)))
     }
   }
   if(name==='marriottMarquis'){
     const id=1024727
     const shell=[[-60.997,16.212],[-60.989,-.131],[-38.273,-.129],[-38.266,-16.18],[-31.246,-16.18],
       [-31.241,-29.304],[54.916,-29.304],[68.869,28.174],[59.181,28.157],[59.181,30.181],
       [-43.558,30.171],[-43.557,28.915],[-48.274,28.914],[-48.268,16.213]]
     add(id,0,32.143,shell)
     const shopA=Math.PI/2+Math.atan2(.2461,1)
     const [L,N]=geo.rotate(-32.417,1.816,shopA),[R,S]=geo.rotate(30.591,1.816,shopA)
     add(id,30.923,32.143,[[43,-29.991],[61.701+R-.517,S-.462+.542],[61.701+L-.66,N-.462-.631],[43,29.812]])
     const arc=Array.from({length:28},(_,j)=>[54.021+11.591*Math.sin(j*Math.PI/27),-.179-11.591*Math.cos(j*Math.PI/27)])
     add(id,32.143,39.916,[[34.353,-11.77],...arc,[34.353,11.412]])
     add(id,32.143,150.785,rect(-31.24,54.916,-29.304,-16.995))
     add(id,32.143,150.785,[[-48.258,16.095],[63.621,16.095],[63.621,28.11],[59.186,28.11],[59.186,30.172],[-48.258,30.172]])
     add(id,32.143,150.743,rect(-34.91,16.522,-16.995,16.095))
     add(id,32.143,64.001,rect(16.522,45.762,-16.995,16.095))
     add(id,64.001,65.318,box(18.371,6.326,30.616,-.327))
     add(id,99.764,101.914,box(4.613,33.121,18.752,-.412))
     add(id,150.743,169.083,disk(17.943,-5.219,-.197))
     add(id,169.083,175.9,disk(10.77,-5.219,-.197))
     add(id,175.9,176.486,box(6.667,6.119,-5.219,-.197))
   }
   if(name==='duffy'){
     // Follow the walk surface of the red steps, rather than capping the
     // entire sloping grandstand with one 4.89 m high horizontal plane.
     const right=21.79-14.66423806,left=z=>11.58+(z+9.55)*.241-14.66423806
     for(let step=1;step<=27;step++){
       const south=-9.55-(step-1)*.59,north=step===27?-26.7:south-.59
       const n=north+18.08058137,s=south+18.08058137
       add(1085637,0,.042+step*(4.89/27),[[left(north),n],[right,n],[right,s],[left(south),s]])
     }
   }
   if(name==='park432'){
     // 432 Park: the side lot is a 12.68 m delivery wing, not a second
     // 425 m tower. Preserve the passage through the birch court.
     const service=89*((425.5-1.64)/90)+.69
     add(1088817,0,service,box(28.4,28.4,-19.34,1.23))
     add(1088817,0,20.4,box(28.7,16.08,-20.1,-21.66))
     add(1035787,0,12.68,box(7.67,44.4,-37.97,-8.43))
     add(1088817,0,30.46,box(22.2,19.7,30.52,20.29))
     for(const s of [-1,1]){
       add(1088817,service,425.5,box(28.4,.89,-19.34,1.23+s*13.755))
       add(1088817,service,425.5,box(.89,26.62,-19.34+s*13.755,1.23))
     }
   }
   if(name==='steinway'){
     const id=1023728
     add(id,0,59.2,box(18.06,23.26,5.9,-6.09))
     add(id,0,16.8,box(11.12,24.92,9.52,17.89))
     add(id,0,47.78,box(19.48,25.52,-5.6,17.68))
     add(id,47.78,59.72,box(15.91,18.89,-5.6,15.51))
     add(id,0,16.8,rect(-15.16,-3.13,-20.97,4.92))
     for(const p of site.p.walls.slice(1))add(id,0,16.8,p)
     let y=59.2
     for(const [top,d] of [[223.8,23.26],[255.8,21.81],[282.5,20.16],[307.8,18.46],[328.6,16.78],
       [348.6,15.11],[366.5,13.44],[381.7,11.79],[394,10.1],[406.3,8.42],[416,6.76],[424.6,5.06],[431.1,3.41],[435.3,1.73]]){
       add(id,y,top,box(18.06,d,5.9,-17.72+d/2))
       y=top
     }
   }
   if(name==='towerVerre'){
     add(1090777,0,8.145,[[-19.41,30.56],[7.112,30.56],[7.112,-.084],[19.401,-.084],[19.401,-7.313],[11.649,-7.313],[11.649,-12.27],[19.39,-12.27],[19.39,-30.58],[-13.41,-30.58],[-13.41,.18],[-19.41,.18]])
     for(const [l,r,n,s,top,peak] of [[-19.41,-13.41,.18,30.56,186,14],[-13.41,-6.492,-30.58,30.56,289,-3],[-6.492,7.112,-30.58,30.56,320,-5],[7.112,11.649,-30.58,-.084,274,-9],[11.649,19.39,-30.58,-12.27,195,-19]]){
       for(let j=0;j<32;j++){
         const t=(j+.5)/32,f=.49*t+.51*t**2.23
         add(1090777,8.145+(top-8.145)*j/32,8.145+(top-8.145)*(j+1)/32,
           rect(l,r,n+(peak-.393-n)*f,s+(peak+.393-s)*f))
       }
     }
   }
   if(name==='cps220'){
     add(1090184,0,57.91,rect(7.87,29.89,-30.08,-6.48))
     add(1090184,57.91,68.92,rect(9.09,28.52,-28.09,-7.11))
     let lo=0
     for(const [hi,l,r,z,Z] of [[29.86,-30.14,9.42,.076,30.03],[61,-30.14,9.42,4.1,28.91],[107,-30.14,9.42,7.03,26.98],[226.61,-30.14,9.42,8.15,25.08],[263.2,-28.1,7.48,8.15,25.08],[275,-24.76,4.58,8.15,25.08],[286.14,-22.17,1.77,8.15,25.08]]){
       add(1090184,lo,hi,rect(l,r,z,Z));lo=hi
     }
     add(1090184,lo,290.26,box(18.53,12.809,-10.18,16.56))
   }
   if(name==='hudson'){
     function ruled(id,low,hi,p,q){
       const steps=Math.ceil((hi-low)/12)
       for(let i=0;i<steps;i++){
         const t=(i+.5)/steps
         add(id,low+i*(hi-low)/steps,low+(i+1)*(hi-low)/steps,p.map((a,j)=>a.map((v,k)=>v+(q[j][k]-v)*t)))
       }
     }
     const north=1088961,south=1089323
     // Four triangular roof panels above each tower. Clip the actual
     // sloped surface into contours so the ridge and recessed truss
     // floor both remain reachable. No volume crosses an exterior edge.
     function crown(id,h,[a,b,c,d],e){
       for(const tri of [[a,b,d],[c,b,e],[c,d,e],[b,d,e]]){
         const low=min(...tri.map(t=>t[1])),high=max(...tri.map(t=>t[1])),n=Math.ceil((high-low)/1.45)
         if(low>h+.09)add(id,h,low,tri.map(([u,,v])=>[u,v]))
         for(let j=0;j<n;j++){
           const y=low+(high-low)*(j+.5)/n,outline=[]
           for(let k=0;k<3;k++){
             const [x,p,z]=tri[k],[X,q,Z]=tri[(k+1)%3]
             if(p>=y)outline.push([x,z])
             if((p<y)!==(q<y)){
               const t=(y-p)/(q-p)
               outline.push([x+t*(X-x),z+t*(Z-z)])
             }
           }
           add(id,max(h,low+(high-low)*j/n),low+(high-low)*(j+1)/n,outline)
         }
       }
     }
     add(north,0,43.5,[[55.7,-103.2],[164,-105.5],[163,55.85],[56.1,55.6],[51.6,52.8],[54.5,39.7],[45.8,40]])
     ruled(north,43.5,106,[[56,-102],[162,-105],[162,-47],[54,-46]],[[59,-102],[162,-105],[162,-47],[57,-46]])
     ruled(north,106,251,[[86,-102],[161,-104],[161,-46],[84,-46]],[[95,-102],[157,-104],[157,-50],[94,-50]])
     const cap=rect(105,154,-103,-61.5)
     ruled(north,251,345,[[99,-102],[157,-104],[157,-57],[98,-57]],cap)
     add(north,345,354,cap)
     crown(north,354,[[105,367.8,-61.5],[105,371.9,-103],[154,359.1,-103],[154,395,-61.5]],[133.3,354,-80.5])
     add(north,339.2,344.73,[[154.104,-95.795],[177.943,-54.08],[125.016,-54.08],[125.016,-61.381],[154.104,-61.381]])
     add(south,0,14,site.p.walls[0])
     add(south,14,69,rect(72,146,56,108))
     ruled(south,69,119,rect(75,145,56,107),rect(78,144,56,105))
     ruled(south,119,238,rect(88,144,56,105),rect(92,141,58,102))
     crown(south,238,[[141,252,58],[141,257,102],[92,239,102],[92,273,58]],[117,237.8,81])
     let low=0
     for(const [top,x,z,X,Z] of [[54,-77,-105,-30,-49],[84,-76,-104,-33,-54],[135,-74,-101,-35,-57],[199,-73,-98,-36,-60],[232,-71,-97,-38,-61],[263,-70,-96,-39,-64],[282,-68,-95,-40,-65],[305,-67,-94,-40,-66]]){
       add(1091590,low,top,[[x,z+4],[x+4,z],[X-4,z],[X,z+4],[X,Z-4],[X-4,Z],[x+4,Z],[x,Z-4]])
       low=top
     }
     add(1089411,0,33.3,rect(-47.48,-7.71,50.75,89.63))
     for(let i=0;i<12;i++){
       const s=((i+.5)/12)**1.59
       add(1089411,i*23,(i+1)*23,Array.from({length:24},(_,j)=>{
         const a=Math.PI*j/12,scale=1-.143*Math.cos(4*a)
         return [Math.sin(a),Math.cos(a)].map((v,m)=>(m?70.23:-62.78)+
           (1-s)*Math.sign(v)*abs(v)**.217*(m?23.16:14.37)+s*v*scale*(m?18.33:16.12))
       }))
     }
   }
 }
 for(const [id,{sections,screen,top,podium,height:h,n,pitch}] of env.browser.OneHighLine){
   const row=env.k.cityRows.get(String(id)),shape=pairs(row[10]),[x,z,X,Z]=geo.bbox(shape),base=height((x+X)/2,(z+Z)/2)
   const levels=[{shape,base,top:base+podium,foundation:true}]
   for(let j=0;j<n;j++)levels.push({base:base+podium+j*pitch,top:base+podium+(j+1)*pitch,shape:sections[j].map((p,k)=>p.map((v,l)=>(v+sections[j+1][k][l])/2))})
   levels.push({shape:screen,base:base+top,top:base+h})
   replacements.set(id,levels)
 }
}
// The survey encodes the maximum elevation across these civic blocks.
// Use the actual construction volumes for their individual wings and
// entrances. Keep ceilings clear under porticoes and elevated additions.
function civic(lot,site,plates){
 const {id,base}=lot,{Y,b,name}=site
 const levels=[]
 const frame=([u,v])=>{const [x,z]=geo.rotate(u,v,b.ry);return [x+b.x,z+b.z]}
 function put(p,lo=p.lo,top=p.top){
   const foundation=lo<=Y+.1
   levels.push({...p,base:foundation?min(base,lo):lo,foundation,top})
 }
 function add(shape,lo,hi){put({shape:shape.map(frame)},Y+lo,Y+hi)}
 // Hipped roofs have vertical gables and a smaller level terrace.
 function hip(x,z,w,d,y,h,taper){
   const n=Math.ceil(h/1.23)
   for(let i=0;i<n;i++){
     const t=1-i*(1-taper)/n
     add(box(w*t,d*t,x,z),y+h*i/n,y+h*(i+1)/n)
   }
 }
 if(name==='met'){
   for(const p of plates){
     if(p.mode==='solid'&&p.area>1000)put(p,Y)
     else if(p.mode==='box'&&p.area>90&&p.top-p.lo>.12){
       // Ribbed skylights on the two gallery ranges.
       const glass=abs(p.area-54.26*60.87)<.01||abs(p.area-26.84*19.12)<.01
       put(p,p.lo,p.top+(glass?.88:0))
     }
   }
 }else if(name==='amnh'){
   // Two BINs share a campus. Assign each physical wing once, even
   // where a lecture hall bridges the administrative lot boundary.
   function same(shape){
     const [l,t,r,d]=geo.bbox(shape)
     return (id===1090575)===geo.contains(b.members[1090575],(l+r)/2,(t+d)/2)
   }
   for(const p of plates){
     if(p.mode!=='box'||p.area<38||p.top-p.lo<.115||!same(p.shape))continue
     put(p)
   }
   const spans=[[-65.1,-.71,38.76,43.473,31.97,8.97,.432],[-24.41,12.53,32.19,63.29,26.709,8.52,.47],
     [18.926,36.73,23.64,53.48,26.709,6.4,.48],[20.1,86,38.12,28.46,39.67,3.81,.42],
     [-31.725,79.919,46.987,29.471,28.98,1.917,.858],[72.161,79.919,47.779,29.471,28.102,1.917,.858]]
   for(const s of [-1,1]){
     spans.push([-61.37,-.71+s*49.64,33.75,53.4,28.99,7.21,.728],[-68.328,-.71+s*89.54,27.912,23.635,31.01,6.79,.56])
   }
   for(const args of spans)if(same([frame(args)]))hip(...args)
 }else if(id===1089784){
   // Bryant Park Grill's actual public terrace.
   put({shape:lot.shape},Y,Y+6.429)
 }else if(id===1034194){
   // NYPL. The rear reading room spans the central stacks. The street
   // entrance projects out of the actual shell only above the steps.
   for(const p of plates){
     // The limestone piers are much smaller in plan than the canopy.
     // Retain their measured shapes and leave the three archways clear.
     if(p.mode==='box'&&[15.53,2.63,12.13,12.089].some(h=>abs(p.top-p.lo-h)<.001)){
       const [x,z,X,Z]=geo.bbox(p.shape)
       const [u,v]=geo.rotate((x+X)/2-b.x,(z+Z)/2-b.z,-b.ry)
       if(abs(u)<15&&v>39&&v<43){put(p);continue}
     }
     if(p.mode!=='box'||p.area<140||p.top-p.lo<.085)continue
     if(p.area>2500&&p.top>Y+33)put(p,p.area<2800?Y:Y+24.34)
     else put(p)
   }
   for(const x of [2.934,4.55,10.851])for(const s of [-1,1]){
     add(box(1.419,1.595,s*x,43.342),4.608,6.479)
     add(disk(.518,s*x,43.342),6.479,16.673)
   }
   add(box(96.143,27.889,0,-30),34.387,34.641)
   for(let i=0;i<4;i++){
     const u=(i+.5)*.25
     add(box(95.98-27.64*u,27.64*(1-u),0,-30),34.524+.8765*i,34.524+.8765*(i+1))
     add(box(24.4*(1-u),22.464,0,-5.37),33.21+.82*i,33.21+.82*(i+1))
   }
 }else if(id===1084820){
   // Farley. The three east galleries start above the pedestrian route.
   // The main hall between them is crowned with four pillow vaults.
   for(const p of plates){
     if(p.mode!=='box'||p.area<40)continue
     const [l,t,r,d]=geo.bbox(p.shape)
     const [u]=geo.rotate((l+r)/2-b.x,(t+d)/2-b.z,-b.ry)
     if(u> -121||abs(p.top-Y-18.398)<.002)continue
     if(p.area<200&&p.top<Y+18)continue
     const bridge=abs(p.top-Y-28.392)<.01&&p.area<2000
     const portal=abs(p.top-Y-29.202)<.01&&abs(p.area-15.692*18.694)<.01
     put(p,portal?Y+4.712:bridge?Y+5.23:p.lo)
   }
   // Ground-floor masonry along the service edges. Leave the two
   // corner routes open below the actual 5.23 m soffit.
   const block=(u,v,U,V)=>add(box(V-v,abs(U-u),-123.45+(v+V)/2,-.65-(u+U)/2),0,5.23)
   block(-43.72,-22.08,43.72,-6.745)
   for(const sign of [-1,1]){
     block(sign*38.5,-95.42,sign*56.95,-57.1)
     block(sign*38.5,-45.12,sign*47.45,-21.95)
     block(sign*43.72,-22.14,sign*47.45,.65)
     block(sign*55.57,-57.3,sign*56.95,-18)
     block(sign*55.57,-18.1,sign*59.11,.65)
   }
   add(box(74.3,77.1,-182.21,-.65),19.99,20.341)
   for(let j=-1.5;j<=1.5;j++)for(let i=0;i<7;i++){
     const f=(i+.5)/7,R=Math.sqrt(1-f),shape=[]
     // Cross section of (1-u²)(1-v²)=f in the hall coordinates.
     for(const sign of [-1,1])for(let q=0;q<10;q++){
       const v=R*Math.cos(q*Math.PI/10)*sign,u=sign*Math.sqrt(max(0,1-f/(1-v*v)))
       shape.push([-174.566+v*28.838,-.65-j*18.12-u*9.04])
     }
     add(shape,20.341+i*7.69/7,20.341+(i+1)*7.69/7)
   }
 }else if(id===1081150){
   // St. Patrick's nave and transept have separate crossing ridges. Keep
   // the lower copper aisles outside the high slate roof.
   for(const p of plates)if(p.mode==='box'&&p.area>24&&p.top-p.lo>1)put(p)
   add(box(16.12,8.85,0,54.13),0,31.75)
   add(box(10.62,17.08,0,-45.02),0,18.05)
   for(let i=0;i<9;i++){
     const t=1-(i+.5)/9
     add(box(16.26*t,90.28,0,13.36),31.74+10.15*i/9,31.74+10.15*(i+1)/9)
     add(box(45.84,16.28*t),31.77+10.15*i/9,31.77+10.15*(i+1)/9)
   }
   for(let i=0;i<5;i++)add(box(10.62*(1-(i+.5)/5),17.08,0,-45.02),18.05+5.52*i/5,18.05+5.52*(i+1)/5)
   for(let i=0;i<3;i++){
     const t=1-(i+.5)/3,lo=15.26+1.21*i
     add(box(45.82,16.26+14.4*t),lo,lo+1.21)
     add(box(16.12+21.54*t,33.75,0,32.195),lo,lo+1.21)
     add(box(16.12+20.66*t,20.96,0,-25.78),lo,lo+1.21)
   }
   for(const side of [-1,1]){
     const oct=r=>Array.from({length:8},(_,i)=>{
       const a=(i+.5)*Math.PI/4
       return [side*12.48+r*Math.cos(a),53.7+r*Math.sin(a)]
     })
     add(oct(5.18),41.45,57.91)
     for(let i=0;i<9;i++)add(oct(5.18-4.9*(i+.5)/9),57.91+i*39.8/9,57.91+(i+1)*39.8/9)
   }
 }else if(id===1076262){
   // Rockefeller Plaza's ground-floor cutaways remain represented by
   // the structural boxes. The tower walls themselves are shader panels.
   for(const p of plates)if(p.mode==='box'&&p.area>100&&p.top<=Y+7.72&&p.top-p.lo>.45)put(p)
   // Individual elevator banks, with the transverse public halls open.
   const door=-4.186,axis=-5.474
   let start=15.801
   for(const gap of [21.88,32.99,44.1,55.21,66.32,74.546]){
     const stop=gap-2.194
     add(box(stop-start,16.384,door-(start+stop)/2,axis),.013,4.335)
     start=gap+2.194
   }
   add(box(.798,16.246,door-16.211,axis),-.041,7.72)
   // Metallic lintel above the public doors.
   add(box(.117,7.376,-5.069,axis),3.66,7.72)
   const wings=[[-50.55,-5.72,89.25,57.18,7.72,32.89],[-120.46,-6.21,50.44,56.88,7.72,39.27],
     [-156.28,-1.77,21.06,52.71,7.72,64.62],[-53.91,-5.46,99.31,31.81,32.89,127.36],
     [-54.68,-5.46,95.12,29.68,127.36,161.68],[-54.03,-5.46,89.43,27.56,161.68,195.98],
     [-52.98,-5.46,81.19,25.32,195.98,230.24],[-52,-5.46,73.68,23.81,230.24,245.52]]
   for(const [x,z,w,d,lo,hi] of wings)add(box(w,d,x,z),lo,hi)
   for(const p of plates)if(p.mode==='box'&&p.area>100&&p.top>Y+245.53)
     put(p,Y+(p.top>Y+251?250.81:245.52))
 }else if(name==='plaza'){
   for(const p of plates){
     if(p.mode!=='box'||p.area<25||p.top-p.lo<.08)continue
     const [l,t,r,d]=geo.bbox(p.shape)
     const [u]=geo.rotate((l+r)/2-b.x,(t+d)/2-b.z,-b.ry)
     if((id===1035253)!==(u<0))continue
     put(p)
   }
   if(id===1035253){
     const caps=[[-.45,-24.27,79.28,16.68,58.09,11.24,4.64,5.13],
       [-1.28,23.32,82.64,18.19,58.07,11.12,4.23,5.63],[35.44,0,19.76,60,58.04,11.48,4.32,3.51]]
     for(const s of [-1,1])caps.push([36.29,18.97*s,17.78,17.13,58.01,15.16,5.07,6.21],
       [21.43,24.38*s,15.69,16.26,58.01,12.8,5.37,5.61],[-30.11,24.19*s,18.82,16.57,58.01,11.98,4.73,5.91])
     for(const [x,z,w,d,y,h,a,c] of caps){
       const n=Math.ceil(h/1.45)
       for(let i=0;i<n;i++){
         const t=(i+.5)/n
         const shape=box(w-2*a*t,d-2*c*t,x,z).map(([u,v])=>{
           const [X,Z]=geo.rotate(u,v,.0152)
           return [X-92.94,Z-15.43]
         })
         add(shape,y+h*i/n,y+h*(i+1)/n)
       }
     }
   }
 }else if(id===1081213||id===1042460){
   for(const p of plates){
     if(p.area<34)continue
     const [l,t,r,d]=geo.bbox(p.shape)
     if(!geo.contains(lot.shape,(l+r)/2,(t+d)/2))continue
     if(p.mode==='solid')put(p,base)
     if((p.mode==='box'||p.mode==='slope')&&p.top-p.lo>.09){
       put(p)
       if(p.lo<base+1)levels.at(-1).foundation=true
     }
   }
   // The Armory's long gable stands above a low full-lot extrusion.
   if(id===1042460){
     const hall=levels.find(p=>abs(p.area-60.684*31.919)<.01)
     if(hall){
       const [a,c]=hall.shape,ux=(c[0]-a[0])/60.684,uz=(c[1]-a[1])/60.684
       for(let j=0;j<8;j++){
         const shape=box(60.782*(1-(j+.5)/8),87.136,30.428,-43.59).map(([u,v])=>
           [a[0]+ux*u-uz*v,a[1]+uz*u+ux*v])
         put({shape},hall.lo+1.15*j,hall.lo+1.15*(j+1))
       }
       for(const p of levels)if(p.mode==='solid')p.foundation=true
     }
   }
 }else if(id===1087217){
   // Winter Garden. The retail blocks flank a long vaulted pedestrian
   // hall, clear at ground level. Its frame is separate from the marina.
   for(const p of plates)if(p.mode==='cap'&&p.area>200){
     put(p,base)
     levels.at(-1).foundation=true
   }
   for(let i=0;i<12;i++){
     const half=14.08*Math.sqrt(1-((i+.5)/12)**2)
     const shape=box(63.72,half*2,31.86,0).map(([u,v])=>{
       const [r,t]=geo.rotate(u,v,-.343)
       const [x,z]=geo.rotate(r+24.57,t-44.81,.40657643578204494)
       return [x-460.48992557531784,z+1578.5373999995102]
     })
     put({shape},23.065+13.854*i/12,23.065+13.854*(i+1)/12)
   }
 }else if(name==='marshall'||name==='countyCourt'){
   for(const p of plates){
     if(p.mode==='shape'&&p.area>55)put(p,Y)
     if(p.mode==='box'&&p.area>35&&p.top<Y+30&&p.top-p.lo>.13)put(p)
   }
   if(name==='marshall'){
     add(box(31.667,31.667,-1.234,-25.01),30.246,130.82)
     add(box(33.595,33.595,-1.234,-25.01),130.82,132.216)
     add(box(27.6,27.6,-1.234,-25.01),132.216,148.521)
     hip(-1.234,-25.01,28.4,28.4,148.521,18.457,6.912/28.4)
     add(box(7.74,7.74,-1.234,-25.01),166.978,174.076)
     hip(-1.234,-25.01,7.66,7.66,174.076,3.742,.27/7.66)
   }else{
     // Raised pediment above the column row. Both pitches converge at
     // the recessed central entrance, leaving the porch clear beneath.
     for(let i=0;i<6;i++)
       add(box(42.95*(1-(i+.5)/6),13.923,0,-5.766),28.051+i*1.13,28.051+(i+1)*1.13)
     // Each open light court lies between two radial galleries.
     for(let i=0;i<6;i++){
       const a=(i+.5)*Math.PI/3
       add(box(6.282,19,0,24).map(([u,v])=>{const [x,z]=geo.rotate(u,v,a);return [x,z-55.8]}),1.8,29.234)
     }
     let low=1.92
     for(const [r,h] of [[17.31,32.56],[16.3,33.72],[13.48,34.79],[10.8,35.87],[9.5,37.51],[8.43,38.49],[5.51,39.65]]){
       add(disk(r,0,-55.8),low,h);low=h
     }
   }
 }else if(name==='waldorf'||id===1001674||id===1087646||id===1012541){
   // The twin hotel crowns, two federal office bars and modern art
   // galleries each use structural boxes in place of surveyed setbacks.
   for(const p of plates){
     if(p.mode!=='box'||p.area<52||p.top-p.lo<.08)continue
     const [l,t,r,d]=geo.bbox(p.shape),x=(l+r)/2,z=(t+d)/2
     if(name!=='waldorf'&&!geo.contains(lot.shape,x,z))continue
     if(id===1087646&&geo.contains(b.members[1034537],x,z))continue
     if(id===1012541){
       // Keep the High Line passage clear under the market.
       if(p.top>Y+14.2)put(p,max(Y+14.1,p.lo))
       continue
     }
     put(p)
   }
   if(id===1087646){
     // MoMA's full geometry has a deep setback above the garden. It
     // replaces the medium-range west box with independent roof slabs.
     add(box(55.716,51.29,-11.979,-19.028),31.479,35.924)
     add(box(9.801,9.735,-34.831,11.373),31.479,35.927)
     add(box(25.858,9.742,2.901,11.373),35.13,35.925)
     add(box(12.81,30.134,-45.713,1.167),31.479,32.519)
     add(box(22.998,26.585,26.943,-31.423),32.68,32.853)
   }
   if(id===1012541&&levels.some(p=>p.area>14000))return levels
 }else if(id===1059836||id===1086560){
   const p=plates.find(p=>p.mode==='cap'&&abs(p.area-lot.area)<lot.area*.015)
   if(p)put(p,Y)
   if(id===1059836)for(const q of plates)if(q.mode==='box'&&q.area>100&&q.area<170&&q.top-q.lo>20)put(q)
 }else if(id===1087298){
   const slab=plates.find(p=>p.mode==='box'&&abs(p.area-33.134*7.811)<.01)
   if(slab){
     put({shape:lot.shape},base,slab.lo)
     put(slab)
     levels[0].foundation=true
   }
 }
 if(levels.some(p=>p.foundation))return levels
}
// Principal corridors whose medium LOD uses façades and separately
// drawn lids. Keep plate-based extraction for the straight masses.
function avenues(lot,site,plates){
 const {id,base}=lot,{Y,b}=site,levels=[]
 const put=(p,lo=p.lo,foundation=lo<=base+.15)=>levels.push({...p,base:lo,foundation})
 const frame=([u,v])=>{const [x,z]=geo.rotate(u,v,b.ry);return [x+b.x,z+b.z]}
 const add=(shape,lo,hi,solid=!lo)=>put({shape:shape.map(frame),top:Y+hi},Y+lo,solid)
 const boxes=plates.filter(p=>p.mode==='box')
 if(id===1035071){
   // 9 West 57th. The side walls are straight but both ribbon faces
   // sweep inward over the first 72 m before becoming vertical.
   const depth=y=>14.87+9.87*Math.pow(max(0,1-y/72),2.27)
   add(box(76.8,depth(8)*2),0,8)
   for(let j=0;j<17;j++)add(box(76.8,depth(8+(j+.5)*64/17)*2),8+j*64/17,8+(j+1)*64/17)
   add(box(76.8,29.74),72,210)
 }else if(id===1036185){
   // Helmsley spans Park Avenue. Its central piers and separate
   // pedestrian tunnels do not extend across the two carriageways.
   for(const p of boxes)if(p.area>175&&p.top-p.lo>.1)put(p)
   for(const side of [-1,1]){
     const x=6.16+side*11.545
     // Sections are less than the controller's step-up limit.
     for(let i=0;i<34;i++){
       const z=60.162*((i+.5)/34-.5),h=2.571+z*.0971
       add(box(8.521,60.162/34,x,z),h-1.376,h,false)
     }
   }
   const oct=r=>Array.from({length:8},(_,i)=>{
     const a=(i+.5)*Math.PI/4
     return [6.16+r*Math.cos(a),-2.061+1.137*r*Math.sin(a)]
   })
   for(let i=0;i<12;i++)add(oct(18.613-12.173*(i+.5)/12),142.327+13.822*i/12,142.327+13.822*(i+1)/12)
   for(const [r,lo,hi] of [[6.58,156.1,156.88],[4.32,156.84,162.09],[2.915,162.09,166.22],[1.91,166.22,167.04]])
     add(disk(r,6.16,-2.061),lo,hi)
 }else if(id===1087268){
   // Bank of America Tower, incl. its east and west returns. The side
   // faces taper toward the seven-sided cap. The west arcade is a
   // separate elevated volume and must remain traversable underneath.
   const spot=([x,z])=>{
     const [u,v]=geo.rotate(x,z,.06274657314)
     return [u-83.56285855,v-3912.32478862]
   }
   const grade=height(...spot([-659,60.77]))
   const slab=[[-759.931,-.408],[-759.931,57.167],[-759.207,60.708],[-640.257,61.401],[-639.881,.253]]
   const lo=[[-714,1.3],[-714,58],[-686,60],[-640.64,60],[-640.52,59.721],[-641,.37],[-669,2.008]]
   const mid=[[-714,2],[-714,57.7],[-685,60],[-640.72,60],[-640.53,59.721],[-641,.37],[-672,2.008]]
   const hi=[[-703.41,12.83],[-705.816,50.475],[-691.326,56.383],[-673.3,56.718],[-646.528,23.17],[-646.5,.57],[-660.191,2.008]]
   put({shape:slab.map(spot),top:grade+45.064},base,true)
   put({shape:box(9.55,57.49,-764.497,28.373).map(spot),top:29.69},25.247,false)
   put({shape:lo.map(spot),top:grade+104.54},grade+45.064)
   for(let j=0;j<35;j++){
     const f=(j+.5)/35
     const shape=mid.map(([u,v],i)=>spot([u+(hi[i][0]-u)*f,v+(hi[i][1]-v)*f]))
     put({shape,top:grade+104.54+166.701*(j+1)/35},grade+104.54+166.701*j/35)
   }
   // The sloped glass windscreen wraps the open roof on seven sides.
   // Only the thin windscreen and top tube rise above the observation
   // surface. Keep the full flat deck around the antenna accessible.
   for(let i=0;i<hi.length;i++){
     const [x,z]=hi[i],[u,v]=hi[(i+1)%hi.length],dx=u-x,dz=v-z
     const steps=max(1,Math.ceil(abs(dz)*.574/.56))
     const r=.154/Math.hypot(dx,dz)
     for(let j=0;j<steps;j++){
       const a=j/steps,b=(j+1)/steps
       const y=280.95+(z+dz*(a+b)/2-24)*.574+.276
       if(y<=271.32)continue
       const ring=[[a,1],[b,1],[b,-1],[a,-1]].map(([t,s])=>spot([x+dx*t+dz*r*s,z+dz*t-dx*r*s]))
       put({shape:ring,top:grade+y},grade+271.24)
     }
   }
   for(const [u,v,r,low,high] of [[-662,22,1.096,271,312],[-662,22,.62,312,343],[-662,22,.369,343,365.76],[-688,28,.347,271,290]])
     put({shape:disk(r,u,v).map(spot),top:grade+high},grade+low)
 }else if(id===1035762){
   // St. Regis. The rear light courts are real notches all the way
   // up the wall. The exterior panels meet five separate roof lids.
   for(const [x,X,z] of [[16.918,31.032,-8.046],[31.032,49.443,-15.338],[49.443,55.731,-3.468],
       [55.731,61.823,-.026],[61.823,91.969,-11.651]])
     add(box(X-x,z+30.744,(x+X)/2,(z-30.744)/2),0,77.6245)
   for(const p of boxes)if(p.top>Y+78&&p.area>24)put(p)
 }else if(id===1081154){
   // The offices on the opposite end of the 54th Street site step
   // back a full bay at every level above the street wall.
   for(const p of boxes){
     if(p.area<220||p.top-p.lo<.1)continue
     const [l,t,r,d]=geo.bbox(p.shape)
     if(geo.contains(lot.shape,(l+r)/2,(t+d)/2))put(p)
   }
 }else if(id===1035727){
   // 520 Madison occupies only the east half of its parcel. The
   // elevated tennis deck and podium are independent of the curtain.
   const local=([x,z])=>{
     const [u,v]=geo.rotate(x,z,b.ry)
     return [-452.697024641+u,-4814.912552031+v]
   }
   const rect=(l,r,t,d)=>box(r-l,d-t,(l+r)/2,(t+d)/2).map(local)
   for(const [l,r,t,d] of [[69.892,88.42,53.571,79.176],[79.899,88.462,79.124,81.56],[88.408,112.252,51.734,106.859],
        [112.248,119.164,48.99,106.694],[119.15,141.786,52.373,106.515]])
     put({shape:rect(l,r,t,d),top:Y+(r<=88.5?8.656:8.358)},base,true)
   for(let i=0;i<12;i++){
     const t=1-(i+.5)/12,f=t*t*(1.436-.436*t)
     const shape=rect(88.594,135.911+5.913*f,60.358-8.607*f,97.858+8.778*f)
     put({shape,top:Y+8.358+45.242*(i+1)/12},Y+8.358+45.242*i/12)
   }
   for(const [r,t,low,high] of [[135.911,60.358,53.6,161.9],[119.91,60.548,161.9,169.721],[112.613,60.669,169.721,176.712]])
     put({shape:rect(88.594,r,t,97.858),top:Y+high},Y+low)
   for(const p of boxes)if(p.top>Y+162&&p.top-p.lo>.25)put(p)
 }else if(id===1040809){
   const rows=plates.filter(p=>p.mode==='cap'&&p.area>530).sort((a,b)=>a.top-b.top)
   const first=boxes.find(p=>p.area>2450&&p.top-p.lo>3&&p.top<Y+13)
   if(!first||rows.length!==7)return
   put({...first,top:Y+16.3})
   for(const p of rows)put(p,levels.at(-1).top)
   const cap=boxes.find(p=>p.top>Y+156&&p.area>70)
   if(cap){
     const [x,z,X,Z]=geo.bbox(cap.shape),cx=(x+X)*.5,cz=(z+Z)*.5
     for(let i=0;i<7;i++){
       const t=(i+.5)/7
       const shape=rows[6].shape.map(([a,c])=>{
         const [u,v]=geo.rotate(a-cx,c-cz,-b.ry)
         const [w,d]=geo.rotate(u*(1-.419*t),v*(1-.783*t),b.ry)
         return [w+cx,d+cz]
       })
       put({shape,top:Y+147.7+8.003*(i+1)/7},levels.at(-1).top)
     }
     put(cap,Y+155.703)
   }
 }else if(id===1082706){
   // St John, in the cathedral frame. Keep its public aisle open and
   // separate the nave, tower pair, crossing, choir and radial chapels.
   const cathedral=(shape,lo,hi)=>add(shape.map(([u,v])=>[u-100,v-34]),39.57+lo,39.57+hi,lo<0)
   const slab=(x,X,w,lo,hi)=>cathedral(box(X-x,2*w,(x+X)/2,0),lo,hi)
   function ridge(x,X,width,lo,h){
     const n=Math.ceil(h/1.25)
     for(let i=0;i<n;i++)slab(x,X,width*(1-(i+.5)/n),lo+h*i/n,lo+h*(i+1)/n)
   }
   slab(18.34,36.616,29.576,-3.6,0)
   slab(36.616,108.744,21.953,-3.6,0)
   slab(108.744,143.017,17.593,-3.6,0)
   slab(143.017,165,13.164,-3.6,0)
   slab(22.51,110.913,9.55,17.28,40.639)
   ridge(22.51,110.913,10.317,40.639,12.866)
   for(const s of [-1,1]){
     cathedral(box(14.387,14.954,30.549,22.835*s),-2.24,41.875)
     if(s>0)cathedral(box(14.093,14.221,29.802,22.835),41.875,51.23)
     cathedral(box(74.58,1.689,72.68,21.779*s),-6.81,17.561)
     cathedral(box(35.639,1.776,125.872,17.413*s),-5.86,39.32)
     cathedral(box(22.611,1.261,154.127,12.973*s),-6.09,36.725)
     for(let i=0;i<3;i++){
       const w=13.72*(1-i/3)
       cathedral(box(74.427,w,72.68,(8.46+w/2)*s),15.5+i*1.21,16.71+i*1.21)
     }
   }
   for(const p of boxes)if(p.area>1000&&p.area<1200&&p.top>78&&p.top<80)put(p)
   slab(108.052,143.69,17.41,35.9,38.341)
   for(let i=0;i<10;i++){
     const r=17.864*Math.sqrt(1-((i+.5)/10)**2)
     cathedral(disk(r,125.872,0),38.341+1.0718*i,38.341+1.0718*(i+1))
   }
   slab(142.109,165.449,13.973,33.3,35.462)
   ridge(142.109,165.449,13.973,35.462,8.332)
   const apse=t=>Array.from({length:10},(_,i)=>{
     const a=(i/9-.5)*Math.PI
     return [164.749+15.266*t*Math.cos(a),12.372*t*Math.sin(a)]
   })
   cathedral(apse(1),-6,0)
   cathedral(apse(1).concat(apse(.919).reverse()),0,35.51)
   for(let i=0;i<7;i++)cathedral(apse(1-(i+.5)/7),35.51+8.348*i/7,35.51+8.348*(i+1)/7)
   for(let i=0;i<7;i++){
     const a=(i-3)*Math.PI/7,x=164+26.891*Math.cos(a),z=26.213*Math.sin(a),h=[18,15,16,21,15,15,17][i]
     const oct=r=>disk(r,x,z).filter((_,j)=>!(j%2))
     cathedral(oct(7.427),-8,h)
     for(let j=0;j<5;j++)cathedral(oct(8.116-7.805*(j+.5)/5),h+j*1.2946,h+(j+1)*1.2946)
   }
 }else if(site.name==='stjohn'&&[1089328,1082828,1089329,1086189,1086190].includes(id)){
   const buildings={
     1089328:[[50.614,134.589,43.314,19.027,23.167,7.799,0],[26.107,135.171,6.219,6.027,8.017,1.761,0]],
     1082828:[[110.903,133.19,37.618,11.971,17.984,4.114,0],[125.647,132.223,18.985,9.167,18.334,4.073,1]],
     1089329:[[127.686,38.968,18.865,27.761,16.734,0,0],[102.112,39.026,10.294,19.869,14.161,0,0],[112.877,38.773,12.343,9.535,12.275,0,0]],
     1086189:[[142.434,85.127,37.393,13.212,21.657,4.623,1],[166.865,94.844,36.088,9.437,18.619,3.562,0]],
     1086190:[[199.119,62.081,40.921,12.734,20.731,4.672,1],[194.209,44.407,22.21,9.381,20.735,4.729,0],[201.061,78.852,22.411,9.216,20.741,4.387,0]]
   }
   for(const [x,z,w,d,h,r,turn] of buildings[id]){
     const g=height(...frame([x-100,z-34])),eave=g+h-r
     const rect=(W,D)=>box(turn?D:W,turn?W:D,x-100,z-34)
     add(rect(w,d),g-3.342,eave+(r?0:.309),true)
     const n=Math.ceil(r/1.2)
     for(let i=0;i<n;i++)add(rect(w+.662,(d+.97)*(1-(i+.5)/n)),eave+r*i/n,eave+r*(i+1)/n)
   }
 }else if(site.name==='ccnyQuad'){
   const o=geo.bounds(b.members[id],29)
   const h=height(o.x,o.z)+[23.9,16.51,17.63,16.7][id-1084082]
   put({shape:b.members[id],top:h},base,true)
   const gables=id===1084082?[[6.67,0,22.43,58.62,6.6,0],[-10,0,18.4,19.36,3.19,Math.PI/2]]:
     id===1084083?[[-9.94,.13,15.18,58.48,3.81,0],[13.89,-.08,15.72,58.5,3.81,0]]:
       [[0,0,id===1084084?20.5:17,44,4.12,Math.PI/2]]
   for(const [x,z,w,d,r,a] of gables){
     const n=Math.ceil(r/1.15)
     for(let j=0;j<n;j++){
       const shape=box(w*(1-(j+.5)/n),d).map(([u,v])=>{
         const [U,V]=geo.rotate(u,v,a),[X,Z]=geo.rotate(x+U,z+V,o.ry)
         return [o.x+X,o.z+Z]
       })
       put({shape,top:h+r*(j+1)/n},h+r*j/n)
     }
   }
 }else if(id===1084077){
   for(const p of plates)if(p.mode==='cap'&&p.area>225)put(p,base,true)
   for(const p of boxes)if(p.area>70&&p.top-p.lo>1)put(p)
   // The curved inner and outer walls each have six pairs of eave
   // vertices. Their midpoints are the ridge of each slate wing.
   for(const p of plates)if(p.mode==='cap'&&p.area>1000){
     const right=p.shape.length===29
     if(!right&&p.shape.length!==27)throw Error('Changed Shepard wing')
     const outer=right?[1,3,5,7,9,11,13]:[0,26,24,22,20,19,18]
     const inner=right?[0,27,25,23,21,19,18]:[1,3,5,7,9,11,13]
     for(let i=0;i<3;i++){
       const edge=(a,b)=>a.map((j,k)=>p.shape[j].map((v,m)=>v+(p.shape[b[k]][m]-v)*(i+.5)/6))
       const shape=edge(outer,inner).concat(edge(inner,outer).reverse())
       put({shape,top:55.96+3.2*(i+1)/3},55.94+3.2*i/3)
     }
     const [a,c]=[14,17]
     const x=(p.shape[a][0]+p.shape[c][0])/2,z=(p.shape[a][1]+p.shape[c][1])/2
     for(let i=0;i<4;i++){
       const shape=box(15*(1-(i+.5)/4),30).map(([u,v])=>{
         const [X,Z]=geo.rotate(u,v,b.ry+(right?-1:1)*Math.PI/4)
         return [x+X,z+Z]
       })
       put({shape,top:55.96+1.19*(i+1)},55.94+1.19*i)
     }
   }
   add(box(28.92,52.329,.265,-45.731),29.8,64.16,true)
   for(let i=0;i<5;i++)add(box(28.92*(1-(i+.5)/5),52.329,.265,-45.731),64.16+i*1.122,64.16+(i+1)*1.122)
   for(const s of [-1,1]){
     add(box(6.04,20.961,s*12.38,-10.48),45.947,58.5)
     add(box(1.824,20.961,s*14.49,-10.48),30.06,45.947,true)
     add(box(1.376,21.08,s*10.006,-10.52),29.972,45.947,true)
   }
 }else if(id===1081210||id===1086184){
   const foot=plates.find(p=>p.mode===(id===1086184?'shape':'solid')&&abs(p.area-lot.area)<.01*lot.area)
   if(!foot)return
   put(foot,base,true)
   if(id===1081210){
     const hall=boxes.find(p=>abs(p.area-26.182*49.529)<.01)
     if(!hall)return
     for(const p of boxes)if(p.area>275&&p.top>=foot.top&&p.lo>=foot.top-1)put(p)
     const [a,c]=hall.shape,ux=(c[0]-a[0])/26.182,uz=(c[1]-a[1])/26.182
     for(let i=0;i<4;i++){
       const shape=box(21.529*(1-(i+.5)/4),61.138,13.091,20.4175).map(([u,v])=>
         [a[0]+u*ux-v*uz,a[1]+uz*u+ux*v])
       put({shape,top:foot.top+2.471+4.049*(i+1)/4},foot.top+2.471+4.049*i/4)
     }
   }
 }else if(id===1045270){
   // Bridgemarket is below the Queensboro approach. Keep the two
   // through doors clear beneath the load-bearing roof.
   for(const p of boxes)if(p.area>240&&p.area<560&&abs(p.top-29.828)<.01)put(p,p.lo,true)
   const wall=(x,w,z,d,lo,hi)=>add(box(w,d,x-49.3,z),lo,hi,lo<13)
   wall(26.16,52.32,-3.98,35.12,10,16.516)
   wall(60.21,15.78,-3.98,35.12,10,15.706)
   wall(43.6,17.38,-3.98,35.28,16.5,26.99)
   wall(64.014,6.163,-3.664,35.327,15.7,29.83)
   for(const z of [-21.54,13.58]){
     wall(1.308,2.616,z,.841,15.7,27.2)
     wall(29.212,46.216,z,.841,15.7,27.2)
     if(z<0)wall(61.04,17.44,z,.841,15.7,27.2)
     else for(const [x,w] of [[53.74,2.84],[63.977,11.566]])wall(x,w,z,.841,15.7,27.2)
   }
   for(let j=0;j<8;j++){
     const u=(j+.5)*9-36,top=28.981+u*.054
     wall(33.744+u,9,-3.806,36.117,top-1.096,top)
   }
 }else if(id===1040747){
   for(const p of plates)if(p.id===id&&p.mode==='plate')put(p)
 }else if(id===1036219||id===1036232){
   for(const p of boxes){
     if(p.area<75)continue
     const [l,t,r,d]=geo.bbox(p.shape)
     if(geo.contains(lot.shape,(l+r)/2,(t+d)/2))put(p)
   }
 }else if(id===1090506){
   // Queensboro Oval tennis dome on the independent site grade.
   add(box(75.877,53.433,90.878,3.796),8.277,12.443,true)
   for(let i=0;i<14;i++){
     const d=53.558*Math.sqrt(1-((i+.5)/14)**2)
     add(box(75.856,d,90.878,3.796),12.205+15.98*i/14,12.205+15.98*(i+1)/14)
   }
 }else if(id===1012256||id===1012255||id===1085935){
   // Piers 59, 60 and 61. Keep the existing raised promenade open.
   const deck=boxes.find(p=>abs(p.top-p.lo-2.933)<.001&&p.area>500)
   if(!deck)return
   const [a,c]=deck.shape
   const span=Math.hypot(c[0]-a[0],c[1]-a[1]),ux=(c[0]-a[0])/span,uz=(c[1]-a[1])/span
   const datum=deck.top-22.0815
   for(const p of boxes)if(p.area>70&&p.top-p.lo>.12)put(p,p.lo,p.lo<datum+.08)
   for(let i=0;i<3;i++){
     const half=18.126-14.533*(i+.5)/3
     const shape=box(span+.266,2*half,span/2,3.589).map(([x,z])=>[a[0]+ux*x-uz*z,a[1]+uz*x+ux*z])
     put({shape,top:datum+17.857+3.077*(i+1)/3},datum+17.777+3.077*i/3)
   }
 }
 if(levels.some(p=>p.foundation))return levels
}
// Some landmarks enclose separate, differently stepped towers in one BIN.
// A terrace on the annex does not cut the tower short.
function compound(lot,site,plates){
 const {id,base}=lot
 if(/^(?:link|canopy)\d+$/.test(site.name))return require('./eastWalls.cjs').link(site,lot,plates,height)
 if(id===1035464&&site.name==='madisonCore'){
   // 320 Park uses a shallow podium lid, followed by glazed volumes.
   // The game draws these with rectangular top plates and plane walls.
   const foot=plates.find(p=>p.mode==='shape'&&abs(p.area-lot.area)<1)
   const caps=plates.filter(p=>{
     if(p.mode!=='box'||p.area<45||p.top-p.lo>.11)return false
     const [l,b,r,t]=geo.bbox(p.shape)
     return geo.contains(lot.shape,(l+r)/2,(b+t)/2)&&p.top>foot?.top
   }).sort((a,b)=>a.top-b.top)
   if(foot&&caps.length===9)return [{...foot,base,foundation:true},...caps.map((p,i)=>({...p,base:i?caps[i-1].top:foot.top}))]
 }
 if(site.name==='pennWalk'&&(id===1013561||id===1013547)){
   // The New Yorker and 5 Penn Plaza have setbacks nearly coincident
   // with the survey, but the near-detail kit constructs every storey
   // using a solid, independently translated box. Follow each stack.
   const tops=id===1013561?[25.674,73.927,87.419,100.083,111.979,123.889,140.079,146.973]:
     [28.21,105.994,114.056,116.87]
   const tiers=tops.map(top=>plates.find(p=>{
     if(p.mode!=='box'||abs(p.top-top)>.003||p.area<300||p.top-p.lo<1)return false
     const [l,b,r,t]=geo.bbox(p.shape)
     return geo.contains(lot.shape,(l+r)/2,(b+t)/2)
   }))
   if(tiers.every(Boolean))return tiers.map((p,i)=>({...p,base:i?tiers[i-1].top:base,foundation:!i}))
 }
 if(id===1001018&&site.name==='fortyWall'){
   // The western annex and the U-shaped shaft start together above
   // the podium. Their caps differ in height by 2.11 m, so stacking
   // them in sequence made most of the first office tier hollow.
   const caps=plates.filter(p=>p.mode==='cap'&&p.area>400).sort((a,b)=>a.top-b.top)
   if(caps.length===11&&abs(caps[0].top-site.Y-26.42)<.02&&abs(caps[2].top-caps[1].top-2.11)<.02)
     return caps.map((p,i)=>({...p,base:i?caps[i===2?0:i-1].top:base,foundation:i===0}))
 }
 if(['solow','helmsley','fortySecond','stRegis','fifthEast54','fifthPierre','sutton','hotelAlley',
     'chelseaPier59','chelseaPier60','chelseaPier61','stjohn','ccnyQuad','ccnyShepard','madisonNorth38','hudsonSquare81'].includes(site.name)){
   const avenue=avenues(lot,site,plates)
   if(avenue)return avenue
 }
 if(['met','amnh','library','marshall','countyCourt','waldorf','federalPlaza','moma','chelseaMarket','westBroadway','kipsBay11',
     'penn','rockefeller','plaza','madisonNorth22','madisonNorth43','batteryCity','patrick'].includes(site.name)){
   const levels=civic(lot,site,plates)
   if(levels)return levels
 }
 if(site.name==='penn'&&id===1090090){
   // The small pavilion is below the cantilevered office block. Its
   // surveyed envelope includes air between the canopy and soffit.
   const roof=plates.find(p=>p.mode==='cap'&&p.top<site.Y+6&&p.area>300)
   if(roof)return [{...roof,base,foundation:true}]
 }
 if(id===1082908&&site.name==='penn'){
   // The visible topmost annulus is only the arena parapet. Fill its
   // opening with the shallow concentric cable roof and tension ring.
   const rim=plates.find(p=>p.mode==='cap'&&p.holes.length===1&&p.shape.length>=48)
   if(!rim)return
   const [l,b,r,t]=geo.bbox(rim.shape),x=(l+r)*.5,z=(b+t)*.5,Y=site.Y
   const circle=radius=>rim.shape.map(([X,Z])=>[x+(X-x)*radius/64.92,z+(Z-z)*radius/64.92])
   // Keep the bowl hollow below the roof. The lower drum is made of
   // panels; the east and west entrances are separate from the arena.
   const levels=[
     {shape:circle(64.57),holes:[circle(63.74)],base,top:Y+38.69,foundation:true},
     {shape:rim.shape,base:Y+38.48,top:Y+38.69}
   ]
   const peak=radius=>Y+38.69+6.27*(radius/61.57)**2
   levels.push({shape:circle(8.08),base:Y+38.69,top:Y+39.411})
   let inner=8
   for(let i=1;i<=34;i++){
     const outer=Math.sqrt(8**2+(61.57**2-8**2)*i/34)
     levels.push({shape:circle(outer),holes:[circle(inner)],base:Y+38.69,top:peak((inner+outer)*.5)})
     inner=outer
   }
   levels.push({...rim,base:Y+38.69})
   // Four access towers, Eighth Avenue headhouse and flanking vestibules.
   for(const p of plates){
     if(p.mode!=='box'||p.area<48)continue
     const [a,c,d,e]=geo.bbox(p.shape)
     if(Math.hypot((a+d)*.5-x,(c+e)*.5-z)>86)continue
     levels.push({...p,base:p.lo,foundation:p.lo<=Y+.05})
   }
   return levels
 }
 if(site.name==='fultonMarket'){
   const roof=plates.find(p=>p.mode==='cap'&&p.area>2000)
   if(!roof)return
   const levels=[{...roof,base,foundation:true}]
   for(const p of plates.filter(p=>p.mode==='box'&&p.area>200).sort((a,b)=>a.lo-b.lo)){
     if(abs(p.lo-levels.at(-1).top)<.36)levels.push({...p,base:levels.at(-1).top})
   }
   return levels
 }
 if(site.name==='lincoln'&&(id===1081023||id===1028831)){
   // Both side halls share the same construction method. The capped
   // rectangle sits inside its notched survey setback by up to a metre.
   const boxes=plates.filter(p=>{
     if(p.mode!=='box'||p.area<25)return false
     const [x,z,X,Z]=geo.bbox(p.shape)
     return geo.contains(lot.shape,(x+X)*.5,(z+Z)*.5)
   })
   const deck=boxes.find(p=>p.area>.85*lot.area&&p.top-p.lo<.25)
   if(!deck)return
   const levels=[]
   if(id===1028831){
     // Koch Theater. The west and east bays flank a glazed foyer.
     // Its clear portico is spanned by a balcony and the main roof.
     const {x,z,ry}=site.b,Y=site.Y+1.57
     function slab(u,v,w,d,lo,hi){
       const shape=box(w,d,u,v).map(([a,b])=>{
         const [dx,dz]=geo.rotate(a,b,ry)
         return [x+dx,z+dz]
       })
       levels.push({base:lo,top:hi,shape,foundation:lo===base})
     }
     slab(0,(31.677+104.72)/2,59.14,104.72-31.677,base,deck.top)
     slab(0,(25.6+31.677)/2,59.14,31.677-25.6,Y+19.714,deck.top)
     slab(0,28.79,59.14,6.3,Y+4.415,Y+5.221)
     for(let j=-4;j<=4;j++)slab(j*7.22,26.35,1.31,1.465,base,Y+19.714)
   }else levels.push({base,top:deck.top,shape:lot.shape,foundation:true})
   for(const p of boxes.sort((a,b)=>a.lo-b.lo)){
     if(p.lo<deck.top-.3||p.top-p.lo<.5)continue
     const lid=boxes.find(q=>q.top>p.top&&q.top<p.top+.25&&abs(p.area-q.area)<p.area*.01)
     const seat=levels.find(r=>abs(p.lo-r.top)<.4)
     levels.push({...p,base:seat?.top??p.lo,top:lid?.top??p.top})
   }
   return levels
 }
 if(id===1019119){
   // The church nave uses four thin walls and a deep cap. Recover its
   // local frame from the transformed nave and keep the side chapels
   // and rectory separate from the copper bell tower.
   const nave=plates.find(p=>p.mode==='box'&&abs(p.top-p.lo-1.965)<.001&&abs(p.area-18.072*35.981)<.01)
   if(!nave)return
   const [p,q]=nave.shape,ux=(q[0]-p[0])/18.072,uz=(q[1]-p[1])/18.072
   const shape=(x,z,w,d)=>box(w,d,x+9.036,z+17.973+35.981/2).map(([u,v])=>
      [p[0]+u*ux-v*uz,p[1]+u*uz+v*ux])
   const Y=nave.top-16.1185
   const levels=[{shape:nave.shape,base,top:nave.top,foundation:true}]
   for(const [x,z,w,d,h] of [[-11.271,-4.611,4.51,7.224,14.3185],[-12.387,-22.179,6.801,21.787,16.0255],
      [10.394,-16.376,3.217,9.935,14.6685]]){
     levels.push({shape:shape(x,z,w,d),base,top:Y+h,foundation:true})
   }
   levels.push({shape:shape(-.671,-18.593,14.39,21.684),base:nave.top,top:Y+25.4785})
   levels.push({shape:shape(-12.145,-24.397,7.273,7.145),base:Y+15.6805,top:Y+33.08})
   for(let i=0;i<7;i++){
     const w=7.748-(i+.5)*7.626/7
     levels.push({shape:shape(-12.145,-24.397,w,w),base:levels.at(-1).top,top:Y+33.08+(i+1)*4.375/7})
   }
   return levels
 }
 if(site.name==='leonard56'){
   const levels=[],boxes=plates.filter(p=>p.mode==='box')
   const y=site.Y
   // The tower uses a glazed volume per floor, a larger slab above it,
   // and an alternating balcony and bay extension. Read the transformed
   // shapes so the shifting footprint remains intact at every storey.
   for(const p of boxes){
     const h=p.top-p.lo
     if(p.area>700&&abs(h-.092)<.002)levels.push({...p,base,foundation:true})
     else if(p.area>340&&abs(h-.38)<.002||p.area>160&&p.top>y+250){
       const wall=boxes.find(w=>w.area>330&&w.top<=p.top&&abs(w.top-p.top+.229)<.01)
       levels.push({...p,base:wall?wall.lo-.045:p.lo-.045})
     }else if(p.area>16&&abs(h-.092)<.002)levels.push({...p,base:p.top-3.695})
     else if(p.area>20&&abs(h-.33)<.002)levels.push({...p,base:p.lo})
   }
   if(levels.filter(p=>p.area>340).length!==62)throw Error('Incomplete Leonard slab extraction')
   return levels
 }
 if(!['morgan','bankers'].includes(site.name))return
 const levels=[]
 const rows=plates.filter(p=>p.mode==='cap'&&p.area>150||
      p.mode==='box'&&p.area>22&&p.top-p.lo>2).sort((a,b)=>a.top-b.top)
 for(const p of rows){
   if(p.mode==='box'){
     levels.push({...p,base:p.lo})
     continue
   }
   const [x,z,X,Z]=geo.bbox(p.shape)
   const cx=(x+X)*.5,cz=(z+Z)*.5
   let bottom=base
   for(const q of levels){
     if(q.top>=p.top-.02||q.top<bottom)continue
     const inside=p.shape.filter(([u,v])=>geo.contains(q.shape,u*.83+cx*.17,v*.83+cz*.17)).length
     if(inside>=p.shape.length*.5)bottom=q.top
   }
   levels.push({...p,base:bottom,foundation:bottom===base})
 }
 return levels
}
// Bind a roof emitted in a landmark's local frame to its survey BIN. Named
// membranes are explicit; for anonymous geometry require substantial overlap
// with a member lot. Never promote street-level detail to a tower.
function authored({site,plates},get){
 const lots=[]
 for(const key of site.p.bins){
   const id=+key,row=get(id)
   if(!row||clearances[id]&&id!==1012541||[1015862,1036156,1088469,1090825].includes(id))continue
   const shape=pairs(row[10]),[l,b,r,t]=geo.bbox(shape),base=height((l+r)/2,(b+t)/2)
   lots.push({id,shape,l,b,r,t,base,area:area(shape),h:row[1]/100,caps:[],boxes:[]})
 }
 for(const p of plates){
   const [l,b,r,t]=geo.bbox(p.shape),s=p.area=area(p.shape),x=(l+r)/2,z=(b+t)/2
   if(!(s>3.5&&s<=(r-l)*(t-b)*1.001&&p.top<590&&p.shape.length>=3))continue
   if(p.holes.some(ring=>ring.some(([x,z])=>x<l-.001||x>r+.001||z<b-.001||z>t+.001)))continue
   let best=.62,match
   for(const a of lots){
     if(l>=a.r||r<=a.l||b>=a.t||t<=a.b||p.top<a.base+2.6)continue
     if(p.id===a.id){match=a;break}
     if(p.id||s>a.area*(p.mode==='box'?1.46:1.23)||s<min(a.area*.035,21))continue
     const overlap=(min(r,a.r)-max(l,a.l))*(min(t,a.t)-max(b,a.b))/((r-l)*(t-b))
     if(overlap<.67)continue
     let hits=0
     for(const [u,v] of p.shape)if(geo.contains(a.shape,x+(u-x)*.73,z+(v-z)*.73))hits++
     const score=(overlap+2*hits/p.shape.length)/3
     if(score>best){best=score;match=a}
   }
   if(match)(p.mode==='box'?match.boxes:match.caps).push(p)
 }
 for(const a of lots){
   const {id,caps,boxes,base}=a
   const multilevel=compound(a,site,plates)
   if(multilevel){replacements.set(id,multilevel);continue}
   if(/^madisonNorth/.test(site.name)){
     // The same facade generator emits a matched top / underside pair
     // per setback. Attach the stepped levels to their measured podium.
     const lids=caps.filter(p=>p.mode==='setback').sort((a,b)=>a.top-b.top)
     const foot=caps.find(p=>p.mode==='solid'&&abs(p.area-a.area)<.012*a.area&&abs(p.top-lids[0]?.lo)<.065)
     if(foot&&lids.length&&lids.every((p,j)=>j===0||abs(p.lo-lids[j-1].top)<.065)){
       const levels=[{...foot,base,foundation:true}]
       for(const p of lids)levels.push({...p,base:p.lo})
       for(const p of boxes)if(p.area>45&&p.top-p.lo>1.15&&p.lo>foot.top-.5&&levels.some(q=>abs(q.top-p.lo)<.36))
         levels.push({...p,base:p.lo})
       replacements.set(id,levels)
       continue
     }
   }
   if(site.name==='wbCollegeWalk'){
     // The campus halls use separate roof and cornice slabs. Extend the
     // matching masonry footprint up to them rather than leaving narrow
     // inaccessible gaps inside the parapet.
     const spans=boxes.filter(p=>p.area>a.area*.82&&p.area<a.area*1.17&&p.top>=base+a.h*.84)
     if(spans.length>=2){
       const top=max(...spans.map(p=>p.top))
       const levels=[{base,shape:a.shape,top,foundation:true}]
       const upper=boxes.filter(p=>p.top>top+.4&&p.area>a.area*.25).sort((a,b)=>b.top-a.top)
       if(upper.length)levels.push({...upper[0],base:top})
       replacements.set(id,levels);continue
     }
   }
   if(site.name==='bergdorf'||site.name==='fifthAtrium'){
     const levels=[],floor=(shape,lo,top,foundation=false)=>levels.push({shape,base:lo,top,foundation,holes:[]})
     const {x,z,ry}=site.b
     const frame=([u,v])=>{const [a,b]=geo.rotate(u,v,ry);return [x+a,z+b]}
     if(site.name==='bergdorf'){
       // Angled mansards over the two ends of the block. The shared
       // middle roof carries a separate cluster of mechanical houses.
       const y=site.Y
       floor(a.shape,base,y+30.138,true)
       const [l,b,r,t,inset,h]=id===1081141?[-55.102,-30.064,-13.735,-18.576,2.456,41.994]:
          [-52.19,19.162,-13.735,30.763,2.267,40.922]
       for(let n=0;n<=5;n++){
         const size=n*2*inset/5
         const roof=box(r-l-size,t-b-size,(r+l)/2,(b+t)/2).map(frame)
         floor(roof,levels.at(-1).top,y+33.741+n*(h-33.741)/5)
       }
       if(id===1081142)for(const p of plates)if(p.top>y+31&&p.top-p.lo>1&&p.lo>y+29.7)
         floor(p.shape,p.lo,p.top)
     }else{
       floor(a.shape,base,site.Y+.277+25.901,true)
       for(const p of boxes)if(p.top-p.lo>1)floor(p.shape,levels[0].top,p.top)
     }
     replacements.set(id,levels)
     continue
   }
   if(id===1036049){
     // The corner shop is encased in six individually stepped shells.
     let low=base
     const levels=boxes.filter(p=>p.area>200&&p.top-p.lo>3).sort((a,b)=>a.top-b.top).map(p=>{
       const level={...p,base:low,foundation:low===base}
       low=p.top+.065
       level.top=low
       return level
     })
     if(levels.length>=5)replacements.set(id,levels)
     continue
   }
   const explicit=caps.filter(p=>p.id===id)
   let rows=explicit.length?explicit:caps.filter(p=>p.area>=min(20,.17*a.area))
   // McAlpin and similar podiums have an untagged broad ground shell
   // beneath explicitly surveyed shafts. Fill below the lowest cap
   // instead of leaving the airshaft roofs floating above the pavement.
   if(explicit.length){
     const low=min(...explicit.map(p=>p.top))
     const foot=caps.filter(p=>!p.id&&p.mode==='cap'&&p.top<low-.5&&
       abs(p.area-a.area)<a.area*.03&&p.area>explicit[0].area*1.04).sort((a,b)=>a.top-b.top)[0]
     if(foot)rows=[foot,...explicit]
   }
   // The lower podium can be a shape/extrusion while the storeys above
   // are authored as boxes. Join successive supported tiers before testing
   // the overall building height, preserving their true plan offsets.
   if(!explicit.length&&rows.length&&rows.some(p=>p.area>a.area*.65)){
     const linked=[]
     for(const p of boxes.slice().sort((a,b)=>a.lo-b.lo)){
       if(p.area<max(16,a.area*.035)||p.top-p.lo<.68)continue
       const [x,z,X,Z]=geo.bbox(p.shape),cx=(x+X)*.5,cz=(z+Z)*.5
       const prev=rows.concat(linked).find(q=>abs(q.top-p.lo)<.21&&geo.contains(q.shape,cx,cz))
       if(!prev||p.top<prev.top+.42)continue
       const lid=boxes.find(q=>q!==p&&abs(q.top-p.top)<.17&&q.top-q.lo<.3&&
          abs(q.area-p.area)<p.area*.04&&geo.contains(q.shape,cx,cz))
       linked.push({...p,top:max(p.top,lid?.top||p.top),source:p})
     }
     rows=rows.concat(linked)
   }
   // In skylineTowers a 92 mm slab is the lid of every glazed volume.
   // The wall may be shader geometry rather than a literal box.
   const lids=boxes.filter(p=>abs(p.top-p.lo-.092)<.001&&p.area>.12*a.area)
   if(!rows.length&&lids.length>=2)rows=lids
   if(!rows.length)rows=boxes.filter(p=>p.area>a.area*.6&&p.top-p.lo>2)
   // A single major cap is enough for a flat roof. Avoid replacing a
   // stepped building from an incomplete set of detail pieces.
   const shell=rows.length===1&&rows[0].mode==='solid'&&abs(rows[0].area-a.area)<.02*a.area
   if(!rows.length||!rows.some(p=>p.area>=a.area*(explicit.length?.65:.7))||
       max(...rows.map(p=>p.top))<base+a.h*(shell?.55:explicit.length?.67:.82))continue
   const ordered=rows.slice().sort((a,b)=>a.top-b.top)
   if(ordered[0].area<a.area*.70&&!ordered.some(p=>abs(p.top-ordered[0].top)<.06&&p.area>=a.area*.7)){
     const full=ordered.find(p=>p.area>=a.area*.7)
     if(!full)continue
     if(full.top>=ordered[0].top+.08)ordered.unshift({top:ordered[0].top-.1,shape:a.shape,area:a.area})
   }
   const levels=[]
   let previous=base,last=base
   for(const p of ordered){
     if(p.top>last+.06){previous=last;last=p.top}
     // A decorative lid may coincide with the last few centimetres of a
     // much taller shaft. Do not mistake its own underside for a soffit.
     levels.push({...p,base:previous,foundation:previous===base})
   }
   if(id===1035794){
     // Real garden boxes at the three exposed levels of 725 Fifth. Keep
     // the narrow trunk solid, but the moving canopy is passable.
     for(const p of plates)if(abs(p.top-p.lo-.541)<.001&&abs(area(p.shape)-4.143)<.01){
       const [l,b,r,t]=geo.bbox(p.shape),x=(l+r)/2,z=(b+t)/2
       const deck=levels.find(q=>abs(q.top-p.lo)<.1)
       if(!deck)continue
       levels.push({shape:p.shape,base:deck.top,top:deck.top+.64})
       levels.push({shape:disk(.115,x,z),base:deck.top+.64,top:deck.top+4.15})
     }
   }
   if(id===1085493){
     // The hotel glass starts at the winter garden, *beside* the
     // service block. The roof over that block isn't the glass base.
     // Restore the actual undersides of the overlapping horizontal
     // volumes instead of sorting the extra canopies into this stack.
     for(const p of levels){
       const y=p.top-site.Y
       if(abs(y-137.903)<.002)p.base=site.Y+36.541
       if(abs(y-137.886)<.002)p.base=site.Y+137.886
       if(abs(y-36.604)<.002)p.base=site.Y+30.162
       if(abs(y-30.17)<.002)p.base=site.Y+29.568
       if(abs(y-36.637)<.001||abs(y-36.639)<.001)p.base=p.lo
     }
     // The TSX equipment house rises above both low roof slabs. Its walls
     // and top are individual boxes, separate from the main shaft.
     for(const p of boxes)if(abs(p.top-site.Y-146.282)<.01)
       levels.push({...p,base:site.Y+141.347,foundation:false})
   }
   // The landmark builders construct motor rooms and other solid rooftop
   // boxes separately, with their own metric bases. Keep only supported ones.
   for(const p of boxes.sort((a,b)=>a.lo-b.lo)){
     if(p.area<6||p.top-p.lo<1.35||rows.some(q=>q===p||q.source===p))continue
     const [l,b,r,t]=geo.bbox(p.shape),x=(l+r)/2,z=(b+t)/2
     const under=levels.find(q=>abs(q.top-p.lo)<.53&&geo.contains(q.shape,x,z))
     if(under)levels.push({...p,base:under.top,foundation:false})
   }
   if(!replacements.has(id))replacements.set(id,levels)
 }
}
// The superseding rows, landmark transforms and anonymous roof geometry
// come from the exact package used by swing/serve.cjs. Run this off-line.
function districts(survey){
 const env=init()
 height=env.k.height
 precincts(env)
 const {buffer,done,fail}=capture(env,o=>!/^(?:uptownLots|garmentWest|christopherStreet-|chelseaWest|eastRiverSouth|wbStreets)/.test(o.name))
 if(fail.length)throw Error('District extraction incomplete: '+JSON.stringify(fail))
 for(const o of buffer)authored(o,id=>survey.get(id))
 console.log({districts:done.length,partial:fail.length,rebuilt:replacements.size})
 return {adjusted:env.k.cityRows,skins:env.browser.CityEnvelopes,buffer}
}
function lot(row,citySurvey,skins){
 const [id,raw,schedule,,,floors,store,,,,outline,,voids,,,,survey]=row
 const type=skins?.get(+id)?.[0]??schedule
 if(id===1015862)return empire(id)
 if(id===1036156)return chrysler(id)
 if(id===1088469)return oneWorld(id)
 if(id===1090825)return vanderbilt(id)
 const levels=replacements.get(id)
 if(levels){
   for(const p of levels)if(northWalls.keepLevel(id,p)&&lowerWalls.keepLevel(id,p))
     prism(id,p.base,p.top,p.shape,p.holes,p.foundation)
   return
 }
 const shape=pairs(outline),holes=voids.map(pairs)
 const [x0,z0,x1,z1]=geo.bbox(shape),cx=(x0+x1)/2,cz=(z0+z1)/2,base=height(cx,cz)
 const h=raw/100,clearance=clearances[id]||0
 function stage(lo,hi,ring,voids=[]){
   const from=base+max(lo,clearance),top=base+hi,foundation=!lo&&!clearance
   if(lowerWalls.keepLevel(id,{base:from,top,shape:ring,foundation}))
     prism(id,from,top,ring,voids,foundation)
 }
 if(survey?.length){
   const bottom=min(...survey.map(r=>r[0]))
   stage(0,bottom/100,shape,holes)
   for(const [end,p,hole,start] of survey)if(end>bottom&&start)
     stage(start/100,end/100,pairs(p),hole.map(pairs))
   return
 }
 // CitySurvey keeps unsurveyed tiers vertical. Only CityGeometry uses
 // proportional heuristics for high rises without measured setbacks.
 if(citySurvey||h<=52||min(x1-x0,z1-z0)<=25||floors<=12||holes.length||type<4||type>7||!geo.contains(shape,cx,cz)){
   stage(0,h,shape,holes);return
 }
 const steps=type===4?[[.345,.84],[.58,.7],[.79,.57],[.955,.42]]:type===7?[[.204,.72]]:[[.226,.82],[.906,.72]]
 let y=0,ratio=1,lastFloor=0
 for(const [fraction,scale] of [...steps,[1,1]]){
   const f=fraction===1?floors:min(floors-1,max(1,round(floors*fraction)))
   if(f<=lastFloor)continue
   const top=f===floors?h:store/100+(h-store/100)*(f-1)/(floors-1)
   stage(y,top,shape.map(([x,z])=>[cx+(x-cx)*ratio,cz+(z-cz)*ratio]))
   y=top;ratio=scale;lastFloor=f
 }
}
const root=path.resolve(__dirname,'..'),dist=path.resolve(process.argv[2]||'../Manhattan-Web/dist')
const read=q=>fs.readFileSync(path.join(dist,q))
const manifest=plan,soho=require('../data/soho.json')
const T=require(path.join(dist,'three.js'))
const src=read('map-pages.js').toString().trim().split('})(').pop()
const ix=JSON.parse(src.slice(0,-1)),pages={},tile=([p,o,n])=>(pages[p]??=read('data/map-'+p+'.bin')).subarray(o,o+n)
const empty=()=>{}
// Load the same ordered scripts and transforms as the shipped viewer.
function init(){
 const browser={THREE:T,CityGeo:geo,URLSearchParams,location:{search:'?noPageStore=1'},performance,console,atob,
   addEventListener:empty,document:{addEventListener:empty},navigator:{},setTimeout:empty,Landmarks:{}}
 browser.window=browser
 const evalJS=(name,code=read(name).toString())=>vm.runInContext(code,browser,{filename:name})
 vm.createContext(browser)
 evalJS('kit.js')
 const rows=JSON.parse(zlib.inflateSync(read('data/city-rows.bin')))
 browser.CityRows=new Map(rows.map(row=>[String(row[0]),row]))
 browser.CityRowIds=manifest.rowPacks
 for(const file of JSON.parse(read('main.js').toString().match(/const modules=(\[.*?\])\r?\n/)[1])){
   evalJS(file)
 }
 const height=browser.CityElevation(read('data/relief.bin'))
 const k=browser.makeKit(T,new T.Scene(),soho.hero)
 Object.assign(k,{height,survey:soho,cityRows:browser.CityRows,eye:new T.Vector3(),eco:false,camera:new T.PerspectiveCamera(),quality:'ultra',roofTones:{get:c=>c}})
 const marks=browser.CityLandmarks(k,manifest)
 browser.CityRoofDetail=undefined
 browser.CitySkyline(k,null,marks.skip,read('data/silhouette.bin').buffer,marks)
 return {k,browser,marks}
}
// Keep drawing code that computes geometry and UV cells. Painting the
// texture pixels is deliberately skipped. All distances below are metres.
function capture({k,browser,marks},filter=()=>true,lod=1){
 let plates,site,inclines,loose
 const noop=empty,buffer=[]
 const ctx=new Proxy({getTransform:()=>({a:1,b:0,c:0,d:1,e:0,f:0}),measureText:s=>({width:String(s).length*5}),getImageData:()=>({data:new Uint8ClampedArray(32)}),createImageData:()=>({data:new Uint8ClampedArray(32)}),createLinearGradient:()=>ctx,createRadialGradient:()=>ctx,createPattern:()=>ctx},{get:(t,key)=>key in t?t[key]:noop})
 const canvas=(width,height)=>({width,height,getContext(){ctx.canvas=this;return ctx}})
 browser.document.createElement=()=>canvas(1,1)
 browser.Path2D=class{constructor(){return ctx}}
 k.tex=(w,h,fn)=>{
   // Registration callbacks also set up sign and ornament UV rectangles.
   const c=canvas(w,h),code=String(fn)
   if(fn&&(code.length<1500||/jobs\.push|paint=|steps\.push|cells|tiles|glyphs|boxes|tile\.set|rect\[/.test(code))){
     try{fn(c.getContext(),w,h)}catch{/* Canvas artwork has no collision. */}
   }
   return new T.CanvasTexture(c)
 }
 k.box=(x,y,z,w,h,d,m,ry=0,rx=0,rz=0)=>{
   // The Frick's gallery has a long shed roof plus the two sides of
   // the glass lantern. Their thickness alone does not describe a
   // walkable terrace. Project successive bands of each upper face.
   if(site.name==='madisonNorth22'&&(rx||rz)&&w*d>145&&min(w,d)>5&&h<.3){
     const q=(u,v)=>new T.Vector3(u,h/2,v).applyEuler(new T.Euler(rx,ry,rz)).add(new T.Vector3(x,y,z))
     const lo=q(-w/2,-d/2),hi=q(w/2,d/2),n=Math.ceil(abs(hi.y-lo.y)/1.1)
     for(let i=0;i<n;i++){
       const ring=box(rz?w/n:w,rx?d/n:d,rz?w*((i+.5)/n-.5):0,rx?d*((i+.5)/n-.5):0).map(([u,v])=>q(u,v))
       const top=(ring[0].y+ring[2].y)*.5
       plate(ring.map(v=>[v.x,v.z]),top,0,null,top-min(lo.y,hi.y)+.12,'slope')
     }
     return
   }
   if(w<1.5||d<1.5||rx||rz||h<=0)return
   const ring=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([u,v])=>{const [a,b]=geo.rotate(u,v,ry);return [a+x,b+z]})
   plate(ring,y+h/2,0,null,h,'box')
 }
 k.section=(x,y,z,w,h,d,m,mask,ry,rx,rz)=>k.box(x,y,z,w,h,d,m,ry,rx,rz)
 k.section.plane=k.plane=(x,y,z,w,h,m,ry,rx)=>{
   if(Math.abs(rx+Math.PI/2)<.001&&w>3&&h>3)k.box(x,y-.01,z,w,.02,h,m,ry)
   else if(/^madisonNorth/.test(site.name)&&abs(rx-Math.PI/2)<.001&&w*h>75){
     const p=plates.at(-1),t=k.frame().elements,lo=t[13]+(y-.034)*t[5]
     if(p?.mode!=='box'||abs(p.top-p.lo-.02)>.001||p.top<lo+.2||abs(area(p.shape)-(w+.007)*(h+.007))>.01)return
     const [l,b,r,d]=geo.bbox(p.shape)
     if(abs((l+r)*.5-(t[0]*x+t[8]*z+t[12]))+abs((b+d)*.5-(t[2]*x+t[10]*z+t[14]))>.01)return
     p.mode='setback';p.lo=lo
   }
 }
 k.sphere=k.rod=k.flush=noop
 k.shared.cityAssets={walls:new T.MeshBasicMaterial(),roof:new T.MeshBasicMaterial(),roofs:{tile:noop,dispose:noop}}
 function plate(ring,y,id,opts,h=0,mode='plate',m=k.frame()){
   const a=m.elements,top=a[13]+y*a[5]
   const world=r=>r.map(([x,z])=>[a[0]*x+a[8]*z+a[12],a[2]*x+a[10]*z+a[14]])
   if(!Number.isFinite(top)||top<3||!ring?.length)return false
   const shape=world(ring),holes=(opts?.holes||[]).map(world),[l,b,r,t]=geo.bbox(shape)
   if(!(Math.min(r-l,t-b)>1.2)||top<k.height((l+r)/2,(b+t)/2)+2.6)return true
   plates.push({id:+id||0,top,shape,holes,lo:top-h,mode,site:site.name})
   return true
 }
 browser.CityLandmarkRoofs=()=>({plate,panel:()=>true,reserve:noop,finish:noop,box(x,z,w,d,lo,hi,c,id,opts){
   const l=x-w/2,r=x+w/2,b=z-d/2,t=z+d/2
   return plate([[l,b],[l,t],[r,t],[r,b]],hi,id,opts,hi-lo)
 }})
 const f=new T.Matrix4(),identity=new T.Matrix4()
 // Some neighbourhoods draw a 2-D shape rotated into the horizontal
 // plane, some extrude it, others emit individual triangles. Gather all
 // upward-facing triangles at a common *world* height, cancel interior
 // edges and reassemble outer loops and their courtyards.
 let caps,batch
 const pt=(x,z)=>round(x*1000)+','+round(z*1000)
 function face(x,z,X,Z,u,v,y,kind){
   const size=(X-x)*(v-z)-(Z-z)*(u-x)
   if(abs(size)<.001||y<3||y>590)return
   if(size>0&&kind==='solid')return
   // Keep neighbouring extrusions separate even when their roofs meet
   // perfectly. Only loose buffer triangles can span multiple draw calls.
   const key=kind+round(y*1000)+'/'+(kind==='cap'?0:batch)
   let set=caps.get(key)
   if(!set)caps.set(key,set={edges:new Map(),kind,y})
   const {edges}=set
   function edge(a,b,c,d){
     const from=pt(a,b),to=pt(c,d)
     if(from===to||edges.delete(to+'/'+from))return
     edges.set(from+'/'+to,{p:[a,b],from,to})
   }
   if(size>0){edge(x,z,u,v);edge(u,v,X,Z);edge(X,Z,x,z)}
   else{edge(x,z,X,Z);edge(X,Z,u,v);edge(u,v,x,z)}
 }
 function outlines(){
   for(const {edges,y,kind} of caps.values()){
     const next=new Map(),outers=[],holes=[]
     for(const e of edges.values()){
       if(!next.has(e.from))next.set(e.from,[])
       next.get(e.from).push(e)
     }
     for(const start of edges.values()){
       if(start.used)continue
       let e=start,sum=0
       const p=[]
       while(e&&!e.used){
         e.used=true;p.push(e.p)
         if(e.to===start.from)break
         e=next.get(e.to)?.find(o=>!o.used)
       }
       if(p.length<3||e?.to!==start.from)continue
       for(let i=0,j=p.length-1;i<p.length;j=i++)sum+=p[j][0]*p[i][1]-p[j][1]*p[i][0]
       if(sum>1)holes.push(p)
       else if(sum< -7)outers.push(p)
     }
     for(const ring of outers){
       const inner=holes.filter(h=>geo.contains(ring,...h[0]))
       plate(ring,y,0,{holes:inner},0,kind,identity)
     }
   }
 }
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
 k.add=(g,m,mat)=>{
   const p=g?.attributes?.position
   if(!p||p.count<3||p.count>320000||m?.opacity<.22)return
   const t=mat?f.multiplyMatrices(k.frame(),mat):k.frame()
   // Some districts pass a unit cube and transform directly to add()
   // instead of using the kit's box(). Retain the true face depth and
   // reject non-horizontal surfaces before planar stitching.
   if(g.type==='BoxGeometry'&&/^(stRegis|fifthEast54|stjohn|ccnyQuad|ccnyShepard|fifthPierre|sutton)$/.test(site.name)){
     const {width:w,height:h,depth:d}=g.parameters,r=t.elements
     if(abs(r[1])+abs(r[9])>.0001||r[5]<=0||w*d*Math.hypot(r[0],r[2])*Math.hypot(r[8],r[10])<20)return
     plate(box(w,d),h*.5,0,null,h*r[5],'box',t)
     return
   }
   const kind=g.type==='ExtrudeGeometry'?'solid':g.type==='ShapeGeometry'?'shape':'cap'
   // Round shafts, finials and horizontal bands of masonry are allowed to
   // overlap. Their end caps describe trim, not independent floor tiers.
   if(kind==='cap'&&g.type!=='PlaneGeometry'&&g.type!=='BufferGeometry')return
   batch++
   const I=g.index?.array,N=min(g.drawRange.start+g.drawRange.count,I?I.length:p.count)
   for(let j=g.drawRange.start;j+2<N;j+=3){
     a.fromBufferAttribute(p,I?I[j]:j).applyMatrix4(t)
     b.fromBufferAttribute(p,I?I[j+1]:j+1).applyMatrix4(t)
     c.fromBufferAttribute(p,I?I[j+2]:j+2).applyMatrix4(t)
     if(abs(a.y-c.y)>.003||abs(a.y-b.y)>.003){
       // Inclined roadway and promenade decks. Skip steep roofs/facades,
       // and leave horizontal faces to the polygon stitcher above.
       const d=(b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z)
       if((d>100||d< -100&&m?.side===T.DoubleSide)&&kind==='cap'){
         const dx=(b.y-a.y)*(c.z-a.z)-(c.y-a.y)*(b.z-a.z)
         const dz=(b.y-a.y)*(c.x-a.x)-(c.y-a.y)*(b.x-a.x)
         if(dx*dx+dz*dz<d*d*.029&&min(a.y,b.y,c.y)>2)
           inclines.push([a.toArray(),b.toArray(),c.toArray()])
       }
       continue
     }
     if(a.y>2&&(b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z)>150)
       loose.push({y:a.y,shape:[[a.x,a.z],[b.x,b.z],[c.x,c.z]]})
     face(a.x,a.z,b.x,b.z,c.x,c.z,a.y,kind)
   }
 }
 const done=[],fail=[]
 const sites=marks.places.filter(o=>o.p.bins?.length&&filter(o))
 for(site of sites){
    plates=[];inclines=[];loose=[];caps=new Map();batch=0
    try{
      k.group(0,site.Y,0,0,()=>site.p.build(k,site.b,lod))
      // Several neighbourhoods provide batched trim + roof meshes directly
      // in world space rather than passing them to k.add.
      k.parent.updateMatrixWorld(true)
      k.parent.traverseVisible(o=>{
        if(o.isMesh&&!o.isInstancedMesh&&!o.isSkinnedMesh&&o.material?.visible)
          k.add(o.geometry,o.material,o.matrixWorld)
      })
      outlines();done.push(site.name)
    }
    catch(e){fail.push([site.name,e.message,e.stack.split('\n')[1]])}
    k.parent.clear()
    buffer.push({site,plates,inclines,loose})
 }
 return {buffer,done,fail}
}

module.exports={init,capture,ix,tile,read}
// Standalone upper volumes above already authored masses. These are
// deliberately separate from the survey so arcades, light wells and
// cutouts remain open underneath.
// 665 Fifth was between buildings in the survey. Fifth North draws its
// own rounded shop and six pleated glass tiers. This auxiliary structure
// has no surveyed BIN. Retain the district owner's collision key used by
// its earlier isolated deck plates, without inventing a city record.
function atelier({site,plates}){
 const {b}=site,shop=b.members.atelier665,id=+b.id
 const lids=plates.filter(p=>p.mode==='box'&&abs(p.top-p.lo-.382)<.001&&area(p.shape)>420)
   .sort((a,b)=>a.top-b.top)
 const canopy=plates.find(p=>p.mode==='box'&&abs(p.top-p.lo-.372)<.001&&area(p.shape)>900)
 if(lids.length!==6||!canopy||!shop?.length||!bins.has(id))throw Error('Missing Fifth / 53rd corner')
 prism(id,site.Y-2,canopy.lo,shop,[],true)
 // Contact the continuous outer plane of the folded panes. The near
 // pose sampler still sees each individual angled pane and metal fin.
 prism(id,canopy.lo,lids[0].top+.0965,canopy.shape)
 for(let j=1;j<lids.length;j++)prism(id,lids[j-1].top+.0965,lids[j].top+.0965,lids[j].shape)
 // Glazed rail along the eastern edge of the first terrace, drawn in
 // watchmaker() just inside the cornice. The transverse step stays open.
 const [,t,r,s]=geo.bbox(lids[0].shape.map(([x,z])=>geo.rotate(x-b.x,z-b.z,-b.ry)))
 const rail=box(.062,s-t-1.708,r-.877,(t+s)*.5).map(([u,v])=>{
   const [x,z]=geo.rotate(u,v,b.ry)
   return [b.x+x,b.z+z]
 })
 prism(id,lids[0].top+.0965,lids[0].top+1.341,rail)
}
function crowns(buffer){
 const site=name=>buffer.find(entry=>entry.site.name===name)
 atelier(site('fifth52'))
 // International Building. The thin planes of the north return and
 // the tall upper wall cap the service wing, above the vestibules.
 const atlas=site('atlas')
 for(const p of atlas.plates){
   if(p.mode!=='box')continue
   const y=p.top-atlas.site.Y
   if(abs(y-23.508)<.002&&abs(area(p.shape)-282.39)<1)prism(1083860,atlas.site.Y+7.756,p.top,p.shape)
   if(abs(y-145.4)<.002&&abs(area(p.shape)-1425.43)<1)prism(1083860,atlas.site.Y+23.438,p.top,p.shape)
 }
 // US Custom House. Preserve the central court and the complete street
 // level. Only the raked perimeter expands beyond the existing deck.
 const port=([x,z])=>{
   const [a,b]=geo.rotate(x,z,-2.5860483558163923)
   return [205.045+a,2264.59+b]
 }
 const low=[[-30.86,-1.037],[-28.936,.007],[28.91,.017],[31.336,-1.087],[43.275,-88.148],
   [17.522,-88.44],[16.75,-85.12],[-17.033,-85.026],[-17.163,-88.557],[-42.97,-88.901]]
 const court=[[-12.323,-20.442],[12.323,-20.442],[18.001,-72.244],[-18.001,-72.244]].map(port)
 for(let i=0;i<9;i++){
   const f=(i+.5)/9,ring=low.map(([x,z])=>port([x*(1-.08*f),(z+43)*(1-.052*f)-43]))
   prism(1000042,35.748+i*4.292/9,35.748+(i+1)*4.292/9,ring,[court])
 }
 const castle=site('wbCastle')
 // The residential high-rise shares a BIN with the lower stone court.
 // Its two stacks of roof plates are already in the kit's world frame.
 for(const stack of [[23.412,95.691,101.461,105.469,108.962,110.7],[23.284,82.752,92.431,98.842,101.915]]){
   for(let i=1;i<stack.length;i++){
     const p=castle.plates.find(p=>p.mode==='plate'&&abs(p.top-stack[i])<.01)
     if(p)prism(1081578,stack[i-1],p.top,p.shape,p.holes)
   }
 }
 // One57's folded roof and rounded lip enclose space over the final
 // flat terrace. Use short horizontal sections of the actual profile.
 const {Y,b}=site('one57').site
 function blade(l,r,t,d,h){
   prism(1088565,Y+292.65,Y+h,box(r-l,d-t,(l+r)/2,(d+t)/2).map(([u,v])=>{
     const [x,z]=geo.rotate(u,v,b.ry)
     return [b.x+x,b.z+z]
   }))
 }
 for(let i=0;i<12;i++){
   const t=i/12,f=(i+.5)/12
   blade(-21.59,-3.68,-10.25+t*20.5,-10.25+(i+1)*20.5/12,306.1-f*5.84)
   blade(-21.59,6.1,10.25+7.61*t,10.25+7.61*(i+1)/12,292.65+7.61*Math.sqrt(1-f*f))
 }
 // The assembled survey stops below the New York Life gilded pyramid.
 // Follow the eight facets and radius changes from goldRoof().
 const ring=r=>Array.from({length:8},(_,j)=>{
   const a=(j+.5)*Math.PI/4
   return geo.rotate(80.48+r*Math.sin(a),-2599.46+r*Math.cos(a),.062)
 })
 const datum=11.23
 for(const [l,r,h,H,n] of [[18.646,18.457,153.991,155.16,1],[18.086,17.666,155.16,159.36,1],
      [17.666,1.199,159.36,184.842,34],[1.199,.117,184.842,188.06,3]]){
   for(let i=0;i<n;i++)prism(1016880,datum+h+(H-h)*i/n,datum+h+(H-h)*(i+1)/n,ring(l+(r-l)*(i+.5)/n))
 }
}
function lofts(){
 const base=height(0,0)
 for(const b of [...soho.hero,...soho.lots]){
   // The closer Greene Street kit uses full rectangular roofs rather
   // than the distant survey shell. Keep both returns at corner lots.
   const frame=([u,v])=>{
     const [x,z]=geo.rotate(u,v,b.ry)
     return [b.x+x,b.z+z]
   }
   const over=b.end?.48:0,front=b.cutCorner?1.13:.24
   const ring=box(b.w-.008-over,b.depth-front,-(b.end||0)*over/2,-(b.depth+front)/2).map(frame)
   const top=base+b.h+.046
   prism(b.id,base,top,ring,[],true)
   if(b.zone==='core'&&b.num===72){
     let low=top
     for(let i=0;i<2;i++){
       const hi=base+b.h+3.196+3.14*i
       prism(b.id,low,hi,box(b.w-3.9,10.31,0,-12-2*i).map(frame))
       low=hi
     }
   }
 }
}
// Broad exterior surfaces which aren't massing boxes: plaza bridges, hotel
// canopies, shop marquees, open-air terraces and ledges. Evaluate the
// actual solid meshes on the CPU. Keep the authored height of each box,
// never a column of solid space from the cantilever to the street.
function decks(city,buffer){
 const env=init(),{k,marks,browser}=env
 const core={...k},roofs=browser.CityLandmarkRoofs
 capture(env,()=>false)
 Object.assign(k,core,{tex:k.tex,world:{marks}})
 browser.CityLandmarkRoofs=roofs
 browser.CentralTracks=null // the below-grade platforms have no exposed roofs
 const groups=['central','metlife','marriottMarquis','millerBroadway','tsxBroadway','twoTimesSquare',
   'socony','chrysler','fifth56','fifth57','oneworld','empire','wtcVesey','fifthAtrium',
   'midtownSouth30','chelseaWest93','chelseaWest113','garmentWest144','lincoln']
 const scratch=[],v0=new T.Vector3(),v1=new T.Vector3(),v2=new T.Vector3()
 const labels=new Set(),stats={}
 // Record the kit primitives before material batching loses box thickness.
 // Require a matching rendered top, centroid and area to promote a face.
 const solids=new Map()
 let matched=0,merged=0
 for(const method of ['box','section']){
   k[method]=function(x,y,z,w,h,d,m,...angles){
     const a=k.frame().elements,j=method==='section'?1:0
     if(w*d>=7.99&&min(w,d)>=.7&&h>0&&!angles[j+1]&&!angles[j+2]&&
       abs(a[1])+abs(a[9])<.00001&&a[5]>.99){
       const top=a[13]+(y+h/2)*a[5],key=round(top*100)
       if(!solids.has(key))solids.set(key,[])
       solids.get(key).push({x:a[0]*x+a[8]*z+a[12],z:a[2]*x+a[10]*z+a[14],top,area:w*d,depth:h*a[5]})
     }
     return core[method](x,y,z,w,h,d,m,...angles)
   }
 }
 k.section.plane=k.plane
 function depth(x,y,z,points){
   if(points.length===4){
     const A=area(points),key=round(y*100)
     for(let i=key-1;i<=key+1;i++)for(const q of solids.get(i)||[]){
       if(abs(q.x-x)<.003&&abs(q.z-z)<.003&&abs(q.top-y)<.003&&abs(q.area-A)<.001*A+.01){
         matched++
         return max(.085,q.depth)
       }
     }
   }
   return .18
 }
 function owner(site,x,y,z){
   // An awning's centre can sit outside every lot. Prefer the closest
   // wall at that height rather than a site's default building number.
   let best=Infinity,id=+site.b.id
   for(const p of city.near(x,z,8,scratch)){
     if(!site.b.members[p.id])continue
     let d=0
     if(!geo.contains(p.ring,x,z)){
       d=Infinity
       for(let i=0,j=p.ring.length-1;i<p.ring.length;j=i++)d=min(d,geo.closest(p.ring[i],p.ring[j],x,z)[2])
     }
     d+=max(0,p.base-y,y-p.top)**2
     if(d<best){id=+p.id;best=d}
   }
   return id
 }
 function covered(x,y,z){
   for(const p of city.near(x,z,0,scratch)){
     if(p.top<y-.22||!geo.contains(p.ring,x,z)||p.holes.some(h=>geo.contains(h,x,z)))continue
     if(p.foundation||p.base<y+.18)return true
   }
   return false
 }
 function pointKey([x,z]){return round(x*100)+','+round(z*100)}
 // Every authored neighbourhood may have independent surfaces outside
 // the massing (annexes, glass bridges, portico roofs and pier decks).
 // Keep only substantial exposed areas, testing against the complete
 // island so covered and underground floors are never added.
 function supports(){
   const start=count,keys=new Set(),supplement={}
   let accepted
   function submit(site,shape,holes,base,top){
     const [l,b,r,t]=geo.bbox(shape),x=(l+r)*.5,z=(b+t)*.5
     if(!(top>height(x,z)+3&&top<580&&r-l<650&&t-b<650&&min(r-l,t-b)>.7&&top-base>=.08))return
     const key=[l,b,r,t,top,...shape[0]].map(u=>round(u*100)).join(',')
     if(keys.has(key))return
     function missing(X,Z){
       return geo.contains(shape,X,Z)&&!holes.some(h=>geo.contains(h,X,Z))&&city.roof(X,Z)<top-.68&&
         !accepted.some(p=>abs(p.top-top)<.04&&geo.contains(p.shape,X,Z)&&!p.holes.some(h=>geo.contains(h,X,Z)))
     }
     if(!missing(x,z)&&!shape.some(([X,Z])=>missing(.78*X+.22*x,.78*Z+.22*z)))return
     const id=owner(site,x,top,z)
     if(!bins.has(id))return
     keys.add(key)
     if(shape.length!==3)accepted.push({shape,top,holes})
     prism(id,base,top,shape,holes)
   }
   for(const {site,plates,inclines,loose} of buffer){
     const before=count
     if(groups.includes(site.name))continue
     accepted=[]
     const covers=plates.filter(p=>p.mode==='plate'&&p.area>100)
     for(const p of plates){
       if(p.area<100||p.mode==='plate')continue
       const depth=p.top-p.lo
       if(p.mode==='box'&&depth<.08)continue
       // Long thin masonry strips are decorative, not independent floors.
       if(p.mode==='box'&&depth<1&&p.area<2.9*max(...p.shape.map(([x,z],i)=>{
         const [u,v]=p.shape[(i+1)%p.shape.length]
         return Math.hypot(x-u,z-v)
       })))continue
       if(p.mode==='cap'&&covers.some(q=>q.top>p.top&&p.area>q.area*.8&&p.area<q.area*1.2&&
         p.shape.every(([x,z])=>q.shape.some(([u,v])=>abs(x-u)+abs(z-v)<.5))))continue
       const base=depth?p.lo:p.top-.18
       submit(site,p.shape,p.holes,base,p.top)
     }
     // Some triangulators use T junctions or share vertices between
     // neighbouring lots. Keep any visibly unsupported large triangles
     // whose exterior contour could not be recovered.
     for(const {y,shape} of loose){
       if(covers.some(q=>q.top>y&&geo.contains(q.shape,shape.reduce((a,p)=>a+p[0]/3,0),shape.reduce((a,p)=>a+p[1]/3,0))))continue
       submit(site,shape,[],y-.18,y)
     }
     accepted=[]
     for(const tri of inclines){
       const y0=min(...tri.map(p=>p[1])),y1=max(...tri.map(p=>p[1]))
       if(y1-y0>18)continue
       const n=Math.ceil((y1-y0)/.18)
       for(let i=0;i<n;i++){
         const bot=y0+(y1-y0)*(i/n),hi=y0+(y1-y0)*((i+1)/n)
         const strip=clip(clip(tri,bot,true),hi+.00001,false).map(([x,y,z])=>[x,z])
         if(strip.length<3||area(strip)<.5)continue
         const y=(bot+hi)*.5
         submit(site,strip,[],y-.24,y)
         accepted.length=0
       }
     }
     if(count>before)supplement[site.name]=count-before
   }
   console.log('Additional broad supports',count-start,Object.keys(supplement).length,'sites',
     Object.entries(supplement).sort((a,b)=>b[1]-a[1]).slice(0,10))
 }
 function clip(points,y,above){
   const result=[]
   for(let j=points.length-1,i=0;i<points.length;j=i++){
     const a=points[j],b=points[i]
     if((a[1]<y)!==(b[1]<y)){
       const t=(y-a[1])/(b[1]-a[1])
       result.push([a[0]+(b[0]-a[0])*t,y,a[2]+(b[2]-a[2])*t])
     }
     if((b[1]>=y)===above)result.push(b)
   }
   return result
 }
 supports()
 function collect(o,faces){
   if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||!o.material?.visible||o.material.opacity<.22)return
   const g=o.geometry,P=g.attributes.position,I=g.index?.array
   const lo=g.drawRange.start,hi=min(lo+g.drawRange.count,I?I.length:P.count)
   for(let j=lo;j+2<hi;j+=3){
     v0.fromBufferAttribute(P,I?I[j]:j).applyMatrix4(o.matrixWorld)
     v1.fromBufferAttribute(P,I?I[j+1]:j+1).applyMatrix4(o.matrixWorld)
     if(abs(v1.y-v0.y)>.04)continue
     v2.fromBufferAttribute(P,I?I[j+2]:j+2).applyMatrix4(o.matrixWorld)
     if(abs(v2.y-v0.y)>.04)continue
     const det=(v1.z-v0.z)*(v2.x-v0.x)-(v1.x-v0.x)*(v2.z-v0.z)
     if(abs(det)<8||det<0&&o.material.side!==T.DoubleSide)continue
     // A long wall cornice can have substantial area but be too narrow
     // for the capsule to stand on. Leave these to the facade sampler.
     if(abs(det)<.72*max(v0.distanceTo(v1),v1.distanceTo(v2),v2.distanceTo(v0)))continue
     const x=(v0.x+v1.x+v2.x)/3,z=(v0.z+v1.z+v2.z)/3,y=(v0.y+v1.y+v2.y)/3
     if(y<height(x,z)+2.4||y>580)continue
     const points=[[v0.x,v0.z],[v1.x,v1.z],[v2.x,v2.z]]
     if(det<0)points.reverse()
     const keys=points.map(pointKey),key=round(y*100)+'/'+keys.slice().sort().join('/')
     if(labels.has(key))continue
     labels.add(key)
     faces.push({x,y,z,points,keys})
   }
 }
 const screens=require('./screens.cjs')
 // Add *only* wide, near-detail roof returns to these otherwise complete
 // survey groups. Keep the ordinary supports and omit narrow masonry
 // strips, signs and street-level props.
 const returns=['pennWalk','wbCollegeWalk','hudsonSquare162','hudsonSquare96','garmentWest7',
   'madisonCore','wbSteam','eastSide71','chelseaWest116','eastRiverSouth109','atlas','mw115C','dakota']
 for(const name of [...groups,'duffyLights','twentyTimesSquare',...returns,'garmentWest36']){
   const site=marks.places.find(o=>o.name===name)
   solids.clear()
   // The CPU-only texture stub has no painted storefront pad geometry.
   // Skip the missing signs while collecting the library roof.
   if(name==='garmentWest36')k.add=(g,...args)=>g&&core.add(g,...args)
   const g=screens(k,site,city,prism,()=>
     k.inGroup(name,()=>k.group(0,site.Y,0,0,()=>site.p.build(k,site.b,0))))
   if(name==='garmentWest36')k.add=core.add
   if(name==='duffyLights'||name==='twentyTimesSquare'){k.scene.clear();continue}
   g.updateMatrixWorld(true)
   if(name==='garmentWest36'){
     // The Stavros Niarchos Foundation Library has an asymmetric folded
     // roof. Only select the actual large planes in the rooftop frame.
     // Build short, vertically filled sections down to the solid penthouse,
     // never to the street or into the public terrace.
     const frame=([x,z])=>{
       const [u,v]=geo.rotate(x,z,.06542)
       return [u-362.75,v-3647.11]
     }
     prism(1017602,55.09,59.79,box(39.26,21.71,25.403,16.416).map(frame))
     prism(1017602,59.79,60.23,box(40.457,22.648,25.403,16.416).map(frame))
     g.traverseVisible(o=>{
       if(!o.isMesh||!o.material.visible)return
       const g=o.geometry,P=g.attributes.position,I=g.index?.array
       for(let i=0;i+2<(I?.length??P.count);i+=3){
         const tri=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(P,I?I[i+j]:i+j).applyMatrix4(o.matrixWorld).toArray())
         if(tri.some(([x,y,z])=>{
           const [a,b]=geo.rotate(x+362.75,z+3647.11,-.06542)
           return y<60.21||y>72.16||a<5.23||a>45.56||b<5.1||b>27.72
         }))continue
         const y0=min(...tri.map(p=>p[1])),y1=max(...tri.map(p=>p[1]))
         if(y1-y0<.5||area(tri.map(([x,y,z])=>[x,z]))<3)continue
         const n=Math.ceil((y1-y0)/.72)
         for(let j=0;j<n;j++){
           const lo=y0+(y1-y0)*j/n,hi=y0+(y1-y0)*(j+1)/n
           const strip=clip(clip(tri,lo,true),hi+.00001,false).map(([x,y,z])=>[x,z])
           if(strip.length>=3&&area(strip)>.035)prism(1017602,60.22,(lo+hi)/2,strip)
         }
       }
     })
     k.scene.clear()
     continue
   }
   const faces=[],edges=new Map()
   g.traverseVisible(o=>collect(o,faces))
   const before=count
   // Rejoin triangle pairs on their longest edge. Avoid fake wall
   // contacts and diagonal anchor normals across the centre of a rectangle.
   for(const f of faces){
     const {points:p,keys}=f
     let j=0,maxLength=0
     for(let i=0;i<3;i++){
       const u=p[i],v=p[(i+1)%3],d=(u[0]-v[0])**2+(u[1]-v[1])**2
       if(d>maxLength){maxLength=d;j=i}
     }
     const a=keys[j],b=keys[(j+1)%3],k=round(f.y*100)+'/'
     const other=edges.get(k+b+'/'+a)
     if(other){
       other.f.points.splice(other.j+1,0,p[(j+2)%3])
       edges.delete(k+b+'/'+a)
       f.skip=true
     }else edges.set(k+a+'/'+b,{f,j})
   }
   const exterior=[]
   for(const {x,y,z,points,skip} of faces){
     if(skip||covered(x,y,z)&&points.every(([u,v])=>covered(u*.985+x*.015,y,v*.985+z*.015)))continue
     if(returns.includes(name)){
       const span=max(...points.map(([u,v],i)=>{
          const [U,V]=points[(i+1)%points.length]
          return Math.hypot(u-U,v-V)
       }))
       if(area(points)<max(100,span*1.25)||y<height(x,z)+6)continue
     }
     const X=points.reduce((s,[u])=>s+u,0)/points.length,Z=points.reduce((s,[,v])=>s+v,0)/points.length
     const id=owner(site,X,y,Z),base=y-depth(X,y,Z,points)
     // 5 Penn Plaza's intermediate bands overlap the uninterrupted
     // masonry below the setback. Only the top cornice is a roof.
     if(id===1013547&&name==='pennWalk'&&y<105.9)continue
     if(!bins.has(id))throw Error('Unmapped roof '+name)
     // A metal soffit and the canopy above can be two overlapping boxes.
     // Keep a single climb contact across the join if all corners agree.
     const old=exterior.find(p=>p.id===id&&p.base<=y+.01&&p.top>=base-.01&&
       p.points.length===points.length&&points.every(([u,v])=>p.points.some(([a,b])=>(u-a)**2+(v-b)**2<.0064)))
     if(old){
       old.base=min(base,old.base);old.top=max(y,old.top);merged++
     }else exterior.push({id,base,top:y,points})
   }
   for(const p of exterior)prism(p.id,p.base,p.top,p.points)
   stats[name]=count-before
   k.scene.clear()
 }
 console.log('Exterior plates',stats,{matched,merged})
}
if(require.main===module){
const survey=new Map()
for(const page of Object.values(ix))for(const row of JSON.parse(zlib.gunzipSync(tile(page))).b||[])survey.set(+row[0],row)
const {adjusted,skins,buffer}=districts(survey)
const generic=new Set(plan.rowPacks.christopherStreet)
for(const row of [...survey.values()].sort((a,b)=>a[0]-b[0])){
 const id=String(row[0]),district=adjusted.get(id)
 lot(district||row,district&&!generic.has(id),skins)
}
lofts()
crowns(buffer)
// Add walls from the separate facade kits before searching for broad
// terrace surfaces. Use one pre-infill index so ownership or support
// lookups cannot depend on the order in which districts are processed.
const wallContext={buffer,prism,height,geo,box,disk,bins,T,area,city:require('./city.js')({height},pack())}
for(const walls of [
 northWalls,require('./timesWalls.cjs'),require('./eastWalls.cjs'),
 lowerWalls,require('./sohoWalls.cjs'),require('./harlemWalls.cjs'),require('./westWalls.cjs'),
 require('./islandWalls.cjs'),require('./upperWestWalls.cjs')
])walls(wallContext)
decks(require('./city.js')({height},pack()),buffer)
const result=pack()
// The source still lists the demolished East 24th Street crossing.
// No geometry, anchor or blocker belongs to that record.
if(bins.size!==45166||bins.has(1795006)||count<70000)throw Error('Incomplete collision bake: '+bins.size)
const output=path.resolve(process.argv[3]||'../blocks-rebuilt.bin')
fs.writeFileSync(output,result,{flag:'wx'})
console.log({buildings:bins.size,prisms:count,bytes:result.byteLength,extent:[minI,minJ,maxI,maxJ]})
}
function pack(){
const w=maxI-minI+1,h=maxJ-minJ+1
const directory=[],references=[]
for(let j=minJ;j<=maxJ;j++)for(let i=minI;i<=maxI;i++){
 directory.push(references.length)
 const cell=refs.get(j*65536+i)
 if(cell)references.push(...cell)
}
directory.push(references.length)
const header=[magic,size,minI,minJ,w,h,count,bins.size,directory.length,references.length,words.length,0]
const result=new Int32Array(header.length+directory.length+references.length+words.length)
let offset=0
for(const a of [header,directory,references,words]){result.set(a,offset);offset+=a.length}
return result
}
