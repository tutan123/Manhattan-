'use strict'
// Complete the exterior masses whose LOD0 walls are planes. Horizontal
// plates retain their original world transform, not a survey bounding box.
module.exports=function northWalls({buffer,prism,height,geo,box,disk,bins,area}){
 const sites=new Map(buffer.map(o=>[o.site.name,o]))
 function at(name){
   const {site:{Y,b},plates}=sites.get(name)
   function world([u,v]){
     const [x,z]=geo.rotate(u,v,b.ry)
     return [b.x+x,b.z+z]
   }
   function add(id,lo,hi,shape,foundation=false){
     if(!bins.has(id))throw Error('Unexpected northern wall BIN '+id)
     prism(id,Y+lo,Y+hi,shape.map(world),[],foundation)
   }
   function plate(id,lo,hi,mode,minArea,maxArea=Infinity){
     const matches=plates.filter(q=>q.mode===mode&&Math.abs(q.top-Y-hi)<.025&&area(q.shape)>minArea&&area(q.shape)<maxArea)
     if(!matches.length)throw Error('Missing roof profile '+name+' '+hi)
     for(const q of matches)prism(id,lo==null?q.lo:Y+lo,q.top,q.shape,q.holes)
   }
   return {world,add,plate}
 }
 {
   const {add}=at('fifth262'),id=1091939
   // The skin, exposed spine and silver end wall enclose one shaft.
   // Follow their jogs without fabricating a solid across the arch above.
   add(id,7.04,239,[[-12.3,-7.535],[-7.22,-7.535],[-7.22,-7.4],[10.54,-7.4],
     [10.54,-7.515],[14.54,-7.515],[14.54,7.915],[10.54,7.915],[10.54,7.8],
     [-7.22,7.8],[-7.22,7.935],[-12.3,7.935]])
   for(const s of [-1,1])add(id,239,261,box(2.33,15.5,1+s*12,.2))
   // Approximate the brass arch with narrow horizontal slices. Use
   // both jambs, leaving the view through the open terrace unobstructed.
   for(let i=0;i<24;i++){
     const lo=250.31+i*10.79/24,hi=250.31+(i+1)*10.79/24
     const inner=10.81*Math.sqrt(1-((i+.5)/24)**2),w=10.84-inner
     for(const s of [-1,1])add(id,lo,hi,box(w,15.514,1+s*(inner+w/2),.2))
   }
 }
 {
   const {plate}=at('centralParkTower'),id=1090180
   // The western blade begins on the podium, while the salon projects
   // east only at the 88m tier. The adjacent Broadway front is skewed.
   plate(id,36.89,118.48,'shape',235)
   plate(id,87.96,177.4,'shape',1040)
   plate(id,0,46.27,'shape',150)
 }
 {
   const {plate,add}=at('dakota')
   // San Remo twins over the lower wings. The middle stays open.
   plate(1028714,87.89,121.29,'cap',280,300)
   // The neighbouring Art Deco stack has two independent setbacks.
   plate(1028636,85.57,120.1,'cap',450)
   plate(1028636,120.10,129.95,'cap',360)
   plate(1028636,64.21,123.17,'cap',460)
   // Mayfair's narrow rear stair tower and the Dakota's uninterrupted
   // west face. No change to the 72nd Street passage or courtyard.
   add(1028636,26.91,64.21,box(23.611,7.003,-112.939,-71.688))
   add(1028637,27.53,64.21,box(2.5,30.3,-74.25,-45.95))
 }
 {
   const {plate,add,world}=at('ansonia')
   // Beacon Hotel's slant-sided middle stage is separate from the
   // small mechanical box behind it at almost the same elevation.
   plate(1030727,47.83,68.86,'cap',800)
   const base=height(...world([-63.231,-118]))
   // The Ansonia has a continuous base, five open light courts above
   // it, and a mansard that rolls inward. The roof cap alone loses the
   // outer four metres of wall and folds at a triangulation seam.
   const plan=[[-126.08,-94.29],[-61.052,-95.18],[-58.229,-102.68],
     [-74.36,-151.329],[-79.713,-157.833],[-127.53,-157.134],[-128.427,-97.271]]
   const wall=[]
   for(let i=0;i<plan.length;i++){
     const [x,z]=plan[i],[X,Z]=plan[(i+1)%plan.length]
     const length=Math.hypot(X-x,Z-z),u=(X-x)/length,v=(Z-z)/length
     const point=(d,n=0)=>[x+u*d+v*n,z+v*d-u*n]
     wall.push([x,z])
     const courts=i===0?[[12.084,22.957,10.841],[38.114,48.844,11.813]]:
       i===2?[[length/2-5.613,length/2+5.614,17.972]]:
       i===4?[[10.567,18.61,9.916],[29.421,37.477,10.028]]:[]
     for(const [l,r,h] of courts){
       const s=i===2?.9:1.465
       wall.push(point(l),point(l+s,h),point(r-s,h),point(r))
     }
   }
   add(1030544,base+9.817,base+55.844,wall)
   const normals=wall.map(([x,z],i)=>{
     const [X,Z]=wall[(i+1)%wall.length],l=Math.hypot(X-x,Z-z)
     return [(Z-z)/l,(x-X)/l]
   })
   const offset=normals.map(([nx,nz],i)=>{
     const [px,pz]=normals[(i+wall.length-1)%wall.length]
     const t=3.913/Math.max(.651,1+px*nx+pz*nz)
     return [(px+nx)*t,(pz+nz)*t]
   })
   const profile=[[55.844,0],[58.921,.052],[62.327,.29],[64.811,.71],[65.89,1]]
   for(let i=1;i<profile.length;i++){
     const [lo,f]=profile[i-1],[hi,g]=profile[i],n=Math.ceil((g-f)*6)
     for(let j=0;j<n;j++){
       const t=f+(g-f)*(j+.5)/n
       const tier=wall.map(([x,z],k)=>[x+t*offset[k][0],z+t*offset[k][1]])
       add(1030544,base+lo+(hi-lo)*j/n,base+lo+(hi-lo)*(j+1)/n,tier)
     }
   }
   for(const [x,z] of [[-60.166,-99.217],[-77.585,-154.177]]){
     add(1030544,base-.1,base+55.94,disk(4.14,x,z),true)
   }
 }
 at('lenoxHill21').plate(1084781,null,86.80,'box',3500)
 at('madisonNorth26').plate(1042841,68.64,80.11,'solid',700)
 {
   const {add}=at('amnh')
   // Rose Center's glass curtain surrounds a real atrium. Keep the
   // interior, entry level, and elevated gallery free of solid fills.
   add(1090575,7.13,36.33,box(.20,44.82,90.846,7.12))
   add(1090575,3.988,37.092,box(.62,44.92,46.191,7.12))
   // Rear vestibule and steel back panel inside the Gilder doors.
   add(1083846,.915,5.353,box(17.111,1.33,17.91,-91.578))
   add(1083846,1.351,5.187,box(14.628,.262,17.91,-93.311))
   for(const s of [-1,1]){
     add(1090575,7.13,36.33,box(44.51,.2,68.513,7.12+s*22.31))
     add(1083846,-.6,33.35,disk(6.383,-83.19,-.71+s*101.47),true)
     add(1083846,-.6,31.35,disk(4.815,-84.019,-.71+s*21.3),true)
     // Follow the two separate flights of the horseshoe stair. Never
     // close the arch or place a flat shelf over the approach below.
     for(let i=0;i<12;i++){
       const f=(i+.5)/12
       add(1083846,0,9.23-6.891*f,box(.875,5.32,-94.706-10.5*f,-.71+s*(11.83+1.15*f)))
     }
   }
 }
 {
   const {add}=at('lincoln')
   // Opera house glass begins above the doors. The murals on the
   // interior walls are two short returns, not a lobby-wide barrier.
   add(1081022,6.09,31.07,box(.15,48.16,-62.985,0))
   for(const s of [-1,1])add(1081022,9.68,25.24,box(.431,9.567,-71.679,s*19.236))
 }
}

// The generic plate stack mistakes the underside of the projecting salon
// for a shaft extending down to the podium. Retain the narrower real trunk.
module.exports.keepLevel=(id,p)=>{
 if(+id===1090180&&Math.abs(p.top-112.47)<.03&&Math.abs(p.top-p.base-51.07)<.03)return false
 // The stepped shell above replaces only the old full-height roof cap.
 if(+id===1030544&&Math.abs(p.top-88.62)<.03&&Math.abs(p.base-32.55)<.03)return false
 return true
}
