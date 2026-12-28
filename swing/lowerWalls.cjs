'use strict'
// Offline additions for custom Lower Manhattan meshes. The thin horizontal
// plates retained by the roof pass don't always include the walls below.
module.exports=function lowerWalls({buffer,prism,height,geo,box}){
 for(const {site:{name,b,Y},plates} of buffer){
   // A small number of rendered elements are narrower than the roof
   // capture threshold. Express their actual boxes in the same local frame.
   function layer(id,lo,hi,shape,foundation=false){
     const ring=shape.map(([u,v])=>{
       const [p,q]=geo.rotate(u,v,b.ry)
       return [b.x+p,b.z+q]
     })
     prism(id,Y+lo,Y+hi,ring,[],foundation)
   }
   function part(id,x,y,z,w,h,d,a=0){
     layer(id,y-h/2,y+h/2,box(w,d).map(([u,v])=>{
       const [i,j]=geo.rotate(u,v,a)
       return [x+i,z+j]
     }))
   }
   if(name==='criminalCourt'){
     // centreSouth.criminal: continuous base, then three narrow front
     // wings and one rear wing. Preserve both open courts above level 3.
     const ground=height(b.x-26,b.z-1)
     for(const p of plates){
       if(p.mode==='shape'){
         const h=p.top-ground
         const lo=h<13?-3:h<85?12.146:h-5.901
         prism(1079000,ground+lo,p.top,p.shape,p.holes,lo<0)
       }else if(p.mode==='box'&&(Math.abs(p.lo-ground-68.111)<.01||Math.abs(p.top-p.lo-15.385)<.01))
         prism(1079000,p.lo,p.top,p.shape)
     }
   }else if(name==='william130'){
     // skylineTerraces.william: only the William St leg continues above
     // the two intersecting shops. No tower over the Fulton St roof.
     layer(1090562,-1.84,25.11,box(29.35,22.48,-2.32,12.04),true)
     layer(1090562,-1.96,25.07,box(16.53,24.61,4.18,-11.33),true)
     part(1090562,-2.32,(25.11+199.99)/2,12.04,29.4,199.99-25.11,22.44)
     part(1090562,-2.32,(199.99+235.69)/2,12.04,29.32,235.69-199.99,22.24)
   }else if(name==='oneWall'){
     // wall.oneWall: the limestone tower and Exchange Place annex step
     // back independently. Follow each exact bevel from its own drawing.
     for(const levels of [[14.32,81.11,96.84,112.94,128.12,143.33,191.68,198.31],
                          [13.72,40.11,113.42,133.27,141.57]]){
       for(let i=1;i<levels.length;i++){
         const p=plates.find(q=>q.mode==='cap'&&Math.abs(q.top-Y-levels[i])<.01)
         if(p)prism(1000815,Y+levels[i-1],p.top,p.shape,p.holes)
       }
     }
   }else if(name==='woolworth'){
     // civic.woolworth: open western light court, then three stepped
     // shafts flush with Broadway. The old concentric tiers floated well
     // west of the real tower, even over the top of the light court.
     const id=1087167
     const p=plates.find(q=>q.mode==='shape'&&Math.abs(q.top-Y-111.39)<.01)
     if(!p)throw Error('Missing Woolworth roof')
     prism(id,Y+16.976,p.top,p.shape,p.holes)
     for(const [lo,hi,w,d] of [[111.37,177.42,25.71,26.26],[177.42,198.56,21.16,21.73],[198.56,213.5,20.95,18.84]])
       layer(id,lo,hi,box(w,d,29.27-w/2,0))
     // Square copper hip and the octagonal lantern, sampled in short
     // horizontal bands so neither side has an invisible vertical wall.
     const profile=[[213.42,13.81],[228.82,6.88],[229.41,5.72],[232.41,5.35],[237.42,1.92],[239.16,.41],[241.4,.021]]
     for(let j=1;j<profile.length;j++){
       const [lo,r]=profile[j-1],[hi,R]=profile[j],n=Math.ceil((hi-lo)/1.6)
       for(let i=0;i<n;i++){
         const radius=r+(R-r)*(i+.5)/n,w=radius*Math.SQRT2
         const ring=j===1?box(w,w,18.77,0):Array.from({length:8},(_,a)=>
           [18.77+radius*Math.cos(a*Math.PI/4),radius*Math.sin(a*Math.PI/4)])
         layer(id,lo+(hi-lo)*i/n,lo+(hi-lo)*(i+1)/n,ring)
       }
     }
     // woolworth.court bridges two levels of the notch. The low block
     // leaves the Broadway, Barclay and Park Place passages connected.
     const block=(x0,x1,z0,z1,lo,hi)=>layer(id,lo,hi,box(x1-x0,z1-z0,(x1+x0)/2,(z0+z1)/2))
     block(-29.23,29.24,-21.87,21.87,-2,-.241)
     block(-29.23,29.24,-18.173,18.173,-.241,.926)
     block(-29.23,-26.926,-6.1,5.83,.926,6.431)
     part(id,-22.071,6.26,-.101,14.283,.341,11.797)
     part(id,-7.605,13.175,-.097,14.664,.415,11.764)
     part(id,-14.889,9.689,-.132,.373,7.02,11.771)
     block(21,29.24,-2.66,2.66,4.45,16.976)
     // The three flights have two sets of thirteen risers separated
     // by a landing. A single sloped bounding box would seal each stair.
     const flight=(run,landing,tread)=>{
       const d=(run-landing)/26
       for(let i=0;i<26;i++){
         const start=i*d+(i<13?0:landing)
         tread(start,start+d+(i===12?landing:0),.926+4.572*(i+1)/26)
       }
     }
     flight(9.673,1.147,(l,r,h)=>block(-2.127-r,-2.127-l,-1.875,1.875,.926,h))
     part(id,-13.213,.926+4.572-.191,0,2.828,.382,7.681)
     for(const s of [-1,1]){
       const side=(x0,x1,z0,z1,lo,hi)=>block(x0,x1,s>0?z0:-z1,s>0?z1:-z0,lo,hi)
       side(-29.23,-.31,s>0?5.83:6.1,21.87,-.241,16.976)
       side(-.31,7.431,3.42,21.87,-.241,16.976)
       side(12.397,21.018,12.847,21.87,-.241,16.976)
       side(21.018,29.24,1.923,21.87,-.241,16.976)
       side(7.431,12.397,15,21.87,4.8,16.976)
       part(id,-21.047,.926+2.054,s*3.914,13.21,4.773,.291)
       for(const [a,b] of [[-.177,7.431],[12.397,17.996]])
         part(id,(a+b)/2,.926+4.198,s*2.755,b-a,8.619,.396)
       for(const t of [-1,1])part(id,19.571+1.211*t,.926+4.103,s*6.333,.287,8.357,8.032)
       flight(8.032,.602,(l,r,h)=>side(18.503,20.639,l+2.317,r+2.317,.926,h))
       part(id,16.664,5.377,s*11.4375,8.534,.242,2.819)
       part(id,9.914,.926+4.572-.124,s*9.408,4.966,.248,11.242)
       const sill=s>0?-.241:.427,n=s>0?7:3
       if(sill>0)side(7.431,12.397,18.173,21.87,-.241,sill)
       for(let i=0;i<n;i++)
         side(7.431,12.397,21.81-3.637*(i+1)/n,21.81-3.637*i/n,sill,sill+(.926-sill)*(i+1)/n)
     }
   }else if(name==='federalPlaza'){
     // foley.javits: covered link and two small annexes beyond the
     // Court of International Trade. Use the three separate footprints.
     for(const [x,z,w,d,h] of [[18.27,22.64,13.106,4.246,15.216],[81.403,31.94,14.248,6.321,10.48],[83.98,40.269,9.021,10.827,9.18]])
       layer(1079223,-4,h,box(w,d,x,z),true)
   }else if(name==='tweed'){
     // civic.tweedPortico: the portico deck, never a fill to the pediment.
     part(1079146,0,2.25,-27.36+2.537,17.1,4.62,5.074)
     for(let i=0;i<26;i++){
       const z=-35.19+(i+.5)*7.83/26
       layer(1079146,-.24,4.56*(i+1)/26,box(15.94,7.83/26,0,z))
     }
   }else if(name==='batteryCity'){
     // batteryCity.pavilion: glass cheeks only, never the monumental stair.
     for(const p of plates)if(p.mode==='box'&&Math.abs(p.top-p.lo-16.501)<.01)
       prism(1087217,p.lo,p.top,p.shape)
   }else if(name==='seaport'){
     // seaport.stageHouse: Pier 17 has an open stage with a screen,
     // backdrop and side towers. Leave the deck and performance space open.
     const stage=(x,y,z,w,h,d)=>part(1090548,12.914-z,21.303+y,20.713+x,d,h,w)
     stage(0,5.486,-9.906,21.61,8.333,.39)
     stage(0,4.558,-7.948,15.966,5.849,.331)
     stage(0,9.422,.925,21.973,3.125,.501)
     for(const s of [-1,1]){
       stage(s*10.177,4.238,-4.947,1.336,8.442,9.792)
       stage(s*13.038,5.081,.08,5.284,3.453,.28)
     }
   }else if(name==='marshall'){
     for(const s of [-1,1])part(1001677,s*19.834,1.145,5.3625,2.12,5.832,8.275)
     // foley.marshal: protruding stone piers at the four corners of the
     // already solid tower. Do not widen the whole courthouse.
     for(let i=0;i<4;i++)for(const s of [-1,1]){
       const a=i*Math.PI/2,[x,z]=geo.rotate(s*15.17,31.667/2+.279,a)
       part(1001677,x-1.234,80.58,z-25.01,1.374,99.326,.734,a)
     }
   }else if(name==='bowlingGreen'){
     // wallSouth.wings uses this simplified survey. The last edge has
     // a separate marble wall flanking each side of the visitor entry.
     for(const s of [-1,1]){
       const a=-2.5860483558163923,[x,z]=geo.rotate(s*16.32,-.433,a)
       part(1000042,205.045+x-b.x,4.82+14.352,2264.59+z-b.z,25.326,33.975,.853,a)
     }
     const edge=[[180.43,2279.87],[181.01,2281.16],[179.02,2282.05],[184.97,2295.43],
       [186.13,2294.91],[209.86,2348.32],[208.86,2348.76],[214.64,2362.38],
       [236.81,2349.07],[235.47,2345.95],[264.58,2328.08],[266.25,2331.23],
       [288.68,2317.74],[279.22,2305.91],[277.95,2306.74],[240.52,2261.27],
       [241.41,2260.46],[232.15,2249.27],[230.21,2250.53],[229.66,2249.31]]
     // wallSouth.customHouse: separate the basement from the public
     // vestibule, transverse hall and elliptical rotunda. The internal
     // route opens through the front rather than forming a closed hole.
     const port=([u,v])=>{
       const [x,z]=geo.rotate(u,v,-2.5860483558163923)
       return [205.045+x,2264.59+z]
     }
     const wing=[[-3.352,0],[-3.352,-10.155],[-23.165,-10.155],[-23.165,-19.591],[-2.46,-19.591],[-2.46,-25.84]]
     const oval=Array.from({length:37},(_,i)=>{
       const a=(i+2)*Math.PI/20
       return [-12.954*Math.sin(a),-46.16+20.574*Math.cos(a)]
     })
     const outline=edge.concat(wing.concat(oval,wing.slice().reverse().map(([u,v])=>[-u,v])).map(port))
     prism(1000042,3.23,10.10,edge,[],true)
     prism(1000042,10.10,21.467,outline)
     for(let i=0;i<32;i++){
       const z=11.627-.34*(i+.5),w=i<7?19.082:i<20?10.799:6.481
       prism(1000042,3.75,4.82+5.28*(i+.5)/32,box(w,.341,0,z).map(port))
     }
     prism(1000042,4.79,10.092,box(6.687,1.221,0,.274).map(port))
     for(let i=1;i<edge.length;i++){
       const [x,z]=edge[i-1],[u,v]=edge[i],a=Math.atan2(z-v,u-x)
       const ring=box(Math.hypot(u-x,v-z)+.213,.802,0,-.395).map(([l,r])=>{
         const [dx,dz]=geo.rotate(l,r,a)
         return [(x+u)/2+dx,(z+v)/2+dz]
       })
       prism(1000042,4.82+13.866-34.649/2,4.82+13.866+34.649/2,ring)
     }
   }
 }
}
// Drop only the measured surrogate tiers. Retain the authored roofs and
// the Custom House's gallery cap and all its mechanical equipment.
module.exports.keepLevel=(id,p)=>{
 const at=y=>Math.abs(p.top-y)<.015
 if(+id===1090562)return !(p.shape.length===6&&(at(54.47)||at(236.04)))
 if(+id===1087167)return !(p.shape.length===8&&(at(93.29)||at(149.67)||at(199)||at(237.76)||at(248.33)))
 return !(+id===1000042&&p.foundation&&p.shape.length===20&&at(21.467))
}
