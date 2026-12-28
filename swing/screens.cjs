'use strict'
// Only used by the offline collision bake. The animated displays have
// substantial vertical faces but almost no horizontal top area. Capture
// their actual steel cabinets in the same transform as the visible glass.
module.exports=function screens(k,site,city,prism,build){
 const theatre=site.name==='tsxBroadway',west=site.name==='duffyLights'
 const edition=site.name==='twentyTimesSquare'
 if(!theatre&&!west&&!edition&&site.name!=='twoTimesSquare')return build()
 const {abs,hypot}=Math,panels=[],rows=[],original=k.box
 const nearby=[],CityGeo=require('../city/geo.js')
 // The Duffy light stacks are a separate landmark with no BIN. Associate
 // each stack with the building directly behind it for traversal/anchors.
 function owner(q){
   if(!west)return +site.p.bins[0]
   const [x,z]=q
   let id,dist=Infinity
   for(const p of city.near(x,z,12,nearby)){
     if(p.top<22)continue
     if(CityGeo.contains(p.ring,x,z))return +p.id
     for(let i=0,j=p.ring.length-1;i<p.ring.length;j=i++){
       const d=CityGeo.closest(p.ring[i],p.ring[j],x,z)[2]
       if(d<dist){dist=d;id=+p.id}
     }
   }
   if(!id)throw Error('Unattached display at '+q)
   return id
 }
 function capture(x,y,z,w,h,d,mat,ry,rx,rz){
   const rail=theatre&&y===36.368&&d===.053&&z===-.363
   if(ry||rx||rz||!rail&&h<1.7)return
   const a=k.frame().elements
   if(abs(a[1])+abs(a[9])>.00001||a[5]<.99)return
   const bottom=a[13]+(y-h/2)*a[5],top=bottom+h*a[5]
   const point=(u,v)=>[a[12]+(u+x)*a[0]+v*a[8],a[14]+(u+x)*a[2]+v*a[10]]
   const screen=theatre?z===-.431&&d===.652:edition?z===-.379&&d===.691:z===-.31&&d===.56
   if(screen||rail){
     // Width includes the edging overlap, and the image itself lies
     // at zero depth, just forward of the cabinet's bolted back box.
     const half=(w-(rail?.044:theatre?.019:edition?.135:.06))*.5,back=z-d/2
     const front=rail?z+d/2:0
     const id=owner(point(0,back)),p=point(-half,front),q=point(half,front)
     // The top cabinet starts one centimetre lower than the lintel
     // behind it after quantisation. Meet the underside so a performer
     // crawling out of the stage can carry the grip over its edge.
     const base=rail?site.Y+35.309:theatre&&abs(bottom-site.Y-15.395)<.002?site.Y+15.404:bottom
     const last=panels.at(-1),end=last?.front.at(-1)
     if(last&&last.id===id&&abs(last.base-base)<.001&&abs(last.top-top)<.001&&
        hypot(p[0]-end[0],p[1]-end[1])<(rail?.045:.003)){
       end[0]=(end[0]+p[0])/2;end[1]=(end[1]+p[1])/2
       const mid=last.rear.at(-1),start=point(-half,back)
       mid[0]=(mid[0]+start[0])/2;mid[1]=(mid[1]+start[1])/2
       last.front.push(q);last.rear.push(point(half,back))
     }else panels.push({id,base,top,front:[p,q],rear:[point(-half,back),point(half,back)]})
     return
   }
   // Projecting vertical signs on both sides of 47th. The backing box
   // is inset from the lettering and the panels on the two sides.
   const blade=edition&&w===.869&&d===6.188||theatre&&(h===24.955||h===23.931)
   const retail=edition&&h===28.387&&d===1.093
   if(!theatre&&!blade&&!retail)return
   // The hotel above the sign has a much smaller footprint than the
   // structure below. Pick up the tall actual shell solids, the stage
   // back and both returns. Do not close the opening or fill the street.
   const shell=d>30&&d<31&&w>3.8&&h>19&&bottom>site.Y+6&&top<site.Y+36
   const stage=d===8.424&&w===.458||d===.225&&w===10.651
   if(!(shell||stage||blade||retail))return
   const rim=blade?.145:0
   const left=-w/2-rim,right=w/2+rim,f=z-d/2,b=z+d/2+rim
   rows.push([+site.p.bins[0],bottom,top,[point(left,f),point(right,f),point(right,b),point(left,b)]])
 }
 k.box=function(...args){capture(...args);return original(...args)}
 let group
 try{group=build()}finally{k.box=original}
 if(!panels.length)throw Error('No measured screens on '+site.name)
 // Join the curved corner into a continuous contact face. In particular,
 // avoid exposing the short end of each 30 cm sector to a wall runner.
 for(const p of panels)rows.push([p.id,p.base,p.top,p.front.concat(p.rear.reverse())])
 for(const row of rows)prism(...row)
 return group
}
