'use strict'
// islandParks.lot draws each of these non-historic buildings as one
// extrusion. The municipal upper tiers retreat behind the actual walls
// and sometimes leave only isolated rooftop equipment above the podium.
module.exports=function islandWalls({buffer,prism,geo,height,city}){
 // Decimetres in the district's register. Keep special layouts (including
 // the historic courtyards, stadium, and every pass-through) separate.
 const wings={
   isleOctagon:{1040750:347},
   isleMotorgate:{1083204:440},
   isleMainStreet:{1084695:543,1084702:543,1089341:543},
   isleWards:{1085876:809,1088082:668},
   isleMeadow:{1088087:128},
   isleEastFields:{1088075:149},
   isleWaterWorks:{1088044:113}
 }
 for(const {site} of buffer){
   const parts=wings[site.name]
   if(!parts)continue
   for(const [id,dm] of Object.entries(parts)){
     const ring=site.b.members[id]
     const [l,n,r,s]=geo.bbox(ring),x=(l+r)/2,z=(n+s)/2
     const podium=city.near(x,z,0).find(p=>p.id===id&&p.foundation)
     if(!podium||site.p.ignoreBins?.includes(id))throw Error('Island podium mismatch '+id)
     // Match the actual irregular return on every wing, including the
     // narrow air courts. Do not project these levels into the street.
     const top=height(x,z)+dm*.1
     if(top>podium.top+.08)prism(+id,podium.top,top,ring)
   }
 }
}
