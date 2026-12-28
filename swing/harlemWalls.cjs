'use strict'
// Match the near-detail shells in Upper Manhattan. These shapes are
// independent of the order in which the roof extractor visits the lots.
module.exports=function harlemWalls({buffer,prism,geo,box,city,height}){
 const {abs,hypot,atan2}=Math
 for(const {site,plates} of buffer){
   const {name,b}=site
   const frame=([u,v])=>{
     const [x,z]=geo.rotate(u,v,b.ry)
     return [x+b.x,z+b.z]
   }
   const rect=(id,x,z,w,d,lo,hi)=>prism(id,lo,hi,box(w,d,x,z).map(frame))
   if(name==='marbleHill54'){
     // Both Baker Field stands are drawn by baker(1082789). Register to
     // the same west building edge and sample the same pitch datum as the
     // drawing kit. The tread depth is below the generic box threshold.
     const vertices=b.members[1082789]
     const cm=row=>row.map(n=>Math.round(n*100)*.01)
     const [x,z]=cm(vertices[0]),[X,Z]=cm(vertices[3])
     const a=atan2(z-Z,X-x),cx=(x+X)/2,cz=(z+Z)/2
     const field=([u,v])=>{
       const [dx,dz]=geo.rotate(u,v,a)
       return [cx+dx,cz+dz]
     }
     const level=height(...field([21,-111.372]))
     for(const side of [-1,1]){
       const start=-111.372+side*66.143
       const datum=Math.max(level,height(...field([21,start])))
       for(let row=0;row<13;row++){
         const ring=box(94.14,1.411,21,start+side*1.39*row).map(field)
         prism(1082789,datum-8.1105,datum+.2085+.664*row,ring)
       }
     }
   }
   if(name==='harlemRiverMetropolitan'){
     // metropolitan(). The eight hospital wings all spring from the
     // same podium. A height sort mistook them for one tapering tower.
     const wings=plates.filter(p=>p.mode==='box'&&abs(p.lo-8.883)<.001&&p.top>23)
     if(wings.length!==8)throw Error('Metropolitan Hospital wing kit changed')
     for(const p of wings){
       const [x,z]=p.shape[0]
       const cap=city.near(x,z,.1,[]).find(q=>+q.id===1083929&&abs(q.top-p.top)<.01)
       if(!cap)throw Error('Metropolitan Hospital missing cap '+p.top)
       if(cap.base>8.9)prism(1083929,8.89,cap.base,p.shape)
     }
   }
   if(name==='harlemRiverTerrace1'){
     // The symmetrical wings of 1199 Plaza have identical heights.
     // The southern one is already present. Restore its northern twin.
     const north=plates.find(p=>p.mode==='box'&&abs(p.top-87.35)<.001&&
       p.shape.every(([x,z])=>geo.rotate(x-b.x,z-b.z,-b.ry)[1]<0))
     if(!north)throw Error('1199 Plaza north wing kit changed')
     prism(1083953,north.lo,north.top,north.shape)
   }
   // The El Barrio, West Harlem and Inwood kits extrude these survey
   // footprints straight up, including the recesses in their rear walls.
   const shell=name==='elBarrioblock2_5'?[1088165,31.57]:
     name==='elBarrioblock4_10'?[1075642,40.97]:
     name==='harlemWestblock1_5'?[1059313,30.989]:
     name==='harlemWestMetro'?[1057928,23.037]:
     name==='harlemWestPhilip'?[1058818,23.766]:
     name==='inwoodNorth83'?[1082059,25.835]:null
   if(shell){
     const [id,top]=shell,[x,z]=b.members[id][0]
     const base=city.near(x,z,.5,[]).find(q=>+q.id===id&&q.foundation)
     if(!base)throw Error('Missing footprint '+id)
     prism(id,base.top,top,b.members[id],base.holes)
   }
   if(name==='stjohn'){
     // St John the Divine. Local origin at Amsterdam on the nave axis.
     // The central passage through the west doors, crossing and choir
     // stays open. Only use solids present in the close-detail kit.
     const part=(x,z,w,d,lo,hi)=>rect(1082706,x-100,z-34,w,d,39.57+lo,39.57+hi)
     part(122.626,-32.322,37.131,29.486,-6.416,38.864)
     part(23.751,0,2.578,7.281,5.4065,41.6835)
     for(const side of [-1,1]){
       part(23.74,16.662*side,2.546,26.106,-4.1755,41.3555)
       for(const x of [22.441,36.771])for(const z of [16.242,29.428])
         part(x,z*side,2.948,2.947,-2.9325,(side>0?55.912:41.775)+.2105)
       part(72.68,side*9.082,86.283,.931,17.484,41)
       for(const x of [109.134,142.446])part(x,side*12.814,4.797,7.891,-5.937,40.185)
       part(108.744,20.196*side,1.717,5.533,-4.977,38.757)
       part(142.711,15.104*side,2.231,5.189,-5.7465,38.7865)
       for(const x of [107.928,143.299]){
         part(x,side*13.632,1.862,8.866,20.932,38.816)
         for(const t of [-1,1])part(x+t*3.747,side*13.106,.125,8.41,-.113,32.201)
       }
       // Tall wooden screen behind each choir stall.
       part(159.032,side*8.44,20.702,.203,.0485,4.4055)
       // Raked spandrel at the eastern end of the choir. Step the
       // underside only, leaving the tall pointed opening below it.
       for(let i=0;i<10;i++){
         const t=(i+.5)/10
         part(164.51,side*12.479*t,.344,1.2479,35.949-t*8.323,37.863)
       }
     }
     // Amsterdam storefronts. The pastry shop has a real walkable
     // interior at street level and a recessed upper bay over it.
     rect(1056909,-135.626,68.842,6.814,7.643,38.056,55.641)
     rect(1056908,-149.443,98.031,20.956,28.971,30.907,67.32)
     rect(1056908,-131.978,98.031,13.963,28.971,30.907,67.32)
   }
   if(name==='cloisters'){
     // north() and the Postern. Keep the service yard and the stair
     // between the parallel masonry walls empty.
     const line=[[-25,-26.2],[-25.21,-53.713],[-10.113,-69.665],[13.52,-69.665],[29.148,-41.86]]
     for(let i=1;i<line.length;i++){
       const [x,z]=line[i-1],[u,v]=line[i],a=atan2(z-v,u-x)
       const ring=box(hypot(u-x,v-z)+.68,.813).map(([p,q])=>{
         const [dx,dz]=geo.rotate(p,q,a)
         return frame([(x+u)/2+dx,(z+v)/2+dz])
       })
       prism(1064383,site.Y-13,site.Y+1.35,ring)
     }
     rect(1064383,28.685,-30.661,.89,22.51,site.Y-13,site.Y+8.591)
     rect(1064383,32.55,-26.166,.901,31.61,site.Y-13,site.Y+8.673)
   }
   if(name==='harlemEast'){
     // Harlem–125th Street station hall. The through walk below the
     // railway and both stair wells must remain clear.
     for(const side of [-1,1]){
       rect(1798091,9.02*side,-28.07,.43,27.13,6.508,12.688)
       rect(1798091,9.015*side,-43.35,.458,54.9,6.8005,12.4935)
       rect(1798091,5.6*side,-14.884,7.24,.57,6.902,12.382)
       for(const x of [4.093,6.273]){
         rect(1798091,x*side,-30.37,.143,14.278,6.927,13.173)
         rect(1798091,x*side,-32.157,.164,17.952,12.734,15.374)
       }
     }
     rect(1798091,0,-14.833,4.039,.456,9.6535,12.4785)
   }
 }
}
