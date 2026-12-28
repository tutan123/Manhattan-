'use strict'

// The high-detail West Side kits close some survey setbacks with real
// masonry. Only add their upper volumes. Keep entrances, stairs, the
// campus paths and the light wells outside the district walls intact.
module.exports=function upperWestWalls({buffer,prism,geo,area,city}){
 const sites=new Map(buffer.map(o=>[o.site.name,o]))
 function podium(id,shape){
   const [l,b,r,t]=geo.bbox(shape)
   const p=city.near((l+r)/2,(b+t)/2,32).find(p=>+p.id===id&&p.foundation)
   if(!p)throw Error('Check Upper West Side podium '+id)
   return p.top
 }
 // Use the same outer edges as the rendered apartment walls. In
 // particular, the cap triangulation on 82nd breaks at the light wells.
 for(const [name,id] of [['ls81D',1033753],['mw83D',1033823]]){
   const {site}=sites.get(name),{x,z,ry}=site.b
   const lot=site.p.lots.find(q=>q.r[0]===id)
   const frame=ring=>ring.map(([u,v])=>{
     const [a,b]=geo.rotate(u,v,ry)
     return [x+a,z+b]
   })
   const wall=frame(lot.p)
   prism(id,podium(id,wall),site.Y+lot.y+lot.H,wall,lot.hole.map(frame))
 }
 // Zabar's four gables share one upper floor across four lots. Its
 // L-shaped back wall starts above the open shop. The church's lower
 // roof also spans a small missing corner at the west end.
 for(const [id,m2] of [[1081046,804],[1032623,1084]]){
   const caps=sites.get('upperBroadway').plates.filter(p=>p.mode==='cap'&&Math.abs(area(p.shape)-m2)<.5)
   if(caps.length!==1)throw Error('Check Broadway cap '+id)
   const p=caps[0]
   prism(id,podium(id,p.shape),p.top,p.shape,p.holes)
 }
 // Columbia South's academic() uses solid brick boxes. Derive their
 // exact footprints from the transformed copperRoof or tower cornices
 // by removing only the overhang. The more recessed survey walls leave
 // large pockets in the centres of all five facades.
 const {plates}=sites.get('mw115C')
 for(const [id,w,d,H] of [
   [1082163,19.358,42.455,33.6], // Furnald
   [1084845,18.994,42.497,31.4], // Hartley
   [1082160,18.973,42.338,32.6], // Wallach
   [1083301,62.135,16.793,48.6], // John Jay
   [1082692,63.015,18.414,44.1]  // Carman
 ]){
   const tower=H>40,W=w+(tower?.2:.813),D=d+(tower?.2:.811)
   const caps=plates.filter(p=>p.mode==='box'&&Math.abs(area(p.shape)-W*D)<.01&&
     Math.abs(p.top-p.lo-(tower?.323:.396))<.001)
   if(caps.length!==1)throw Error('Check Columbia cornice '+id)
   const {shape:[a,b,,c],top}=caps[0]
   const u=(W-w)/(2*W),v=(D-d)/(2*D)
   const wall=[[u,v],[1-u,v],[1-u,1-v],[u,1-v]].map(([s,t])=>
     a.map((p,i)=>p+(b[i]-p)*s+(c[i]-p)*t))
   const eave=top-(tower?.0515:.173)
   // Carman has no stoops or doors on this kit. Its eastern corner
   // is missing even at grade, so include the solid stone plinth.
   const lo=id===1082692?eave-H-2.446:podium(id,wall)
   prism(id,lo,eave,wall)
 }
}
