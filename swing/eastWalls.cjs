'use strict'

// A forecourt canopy is supported by narrow posts. Derive all three
// sections from the builder's registered island axes, including grade.
function canopy(site,plates,height){
 const roof=plates.find(p=>p.mode==='solid'),{x,z,ry}=site.b
 const c=Math.cos(ry),s=Math.sin(ry)
 const levels=[{...roof,base:roof.top-.767,foundation:false}]
 for(const island of site.p.walls){
   const [a,b,d,e]=island.map(([u,v])=>[x+c*u+s*v,z-s*u+c*v])
   const X=(a[0]+d[0])/2,Z=(a[1]+d[1])/2,y=height(X,Z)
   const w=[(e[0]-a[0])/2.882,(e[1]-a[1])/2.882]
   const h=[(b[0]-a[0])/1.04,(b[1]-a[1])/1.04]
   function add(base,top,width,depth,foundation=false){
     const shape=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>[
       X+w[0]*width*u/2+h[0]*depth*v/2,Z+w[1]*width*u/2+h[1]*depth*v/2
     ])
     levels.push({base,top,shape,holes:[],foundation})
   }
   add(y-.325,y+.131,2.886,1.023,true)
   add(y+.131,y+1.708,2.549,.658)
   add(y+1.708,roof.top-.767,.558,.502)
 }
 return levels
}

// districts/links.js draws suspended spans with three extruded plates
// (girder, enclosure, lid), or just the girder for an open walkway.
// Capture provides the upper face of each extrusion. Never infer a
// foundation from the lowest of these faces.
function link(site,{id,base},plates,height=()=>base){
 if(site.name==='canopy'+id)return canopy(site,plates,height)
 if(site.name!=='link'+id)return
 if(id===1795006)return [] // Demolished East 24th Street span.
 const open=id===1795013||id===1795020||id===1795027
 const girder=open?.573:id>=1795033&&id<=1795035?.646:.551
 const surfaces=new Map()
 for(const p of plates)if(p.mode==='solid'){
   // The split footprint at 1795038 has two faces at each elevation.
   const y=Math.round(p.top*1000)
   if(!surfaces.has(y))surfaces.set(y,[])
   surfaces.get(y).push(p)
 }
 const rows=[...surfaces.values()].sort((a,b)=>a[0].top-b[0].top)
 const depth=open?1:3,spans=id===1795009?2:1
 if(rows.length!==spans*depth)throw Error('Check suspended decks '+id)
 const levels=[]
 for(let i=0;i<rows.length;i+=depth){
   const base=rows[i][0].top-girder
   for(const p of rows[i+depth-1])levels.push({...p,base,foundation:false})
 }
 return levels
}

// These curtain walls are planes. The survey's smaller shafts and the
// horizontal lids from the district kits leave open space between them.
// Reuse the actual transformed lids, stopping at each change of footprint.
module.exports=function eastWalls({buffer,prism,geo,area,city,box}){
 const sites=new Map(buffer.map(o=>[o.site.name,o.plates]))
 const frame=name=>buffer.find(o=>o.site.name===name).site
 const world=({x,z,ry})=>([u,v])=>{
   const [a,b]=geo.rotate(u,v,ry)
   return [x+a,z+b]
 }
 function lids(name,mode,squareMetres){
   return sites.get(name).filter(p=>p.mode===mode&&p.top-p.lo<.11&&Math.abs(area(p.shape)-squareMetres)<1)
 }
 function one(name,mode,squareMetres){
   const matches=lids(name,mode,squareMetres)
   if(matches.length!==1)throw Error('Check '+name+' wall lid '+squareMetres)
   return matches[0]
 }
 function stack(id,...caps){
   const [l,b,r,t]=geo.bbox(caps[0].shape)
   // Only fill above the existing solid podium. Do not cover a lobby,
   // a street entrance or the open space next to a narrower setback.
   let base=city.near((l+r)/2,(b+t)/2).find(q=>+q.id===id&&q.foundation)?.top
   for(const p of caps){
     if(!(base<p.top))throw Error('Check upper wall stack '+id)
     prism(id,base,p.top,p.shape,p.holes)
     base=p.top
   }
 }
 // 245, 277, 299 and 345 Park. At 277 the missing section belongs to
 // the irregular outer podium, below the first glazed setback.
 stack(1036205,one('parkline','box',3861),one('parkline','box',3582))
 stack(1076268,one('parkline','shape',6792),one('parkline','box',5048))
 stack(1036223,one('parkline','box',274))
 stack(1036460,one('parkLex','box',2947))
 // 100 East 53rd's pleated glass shaft is offset from the core.
 stack(1090179,one('fivethree','shape',660))
 // Chrysler's east party wall slopes in plan at the north wing.
 stack(1036156,one('chrysler','cap',220))
 // Keep the two staggered blades of One Manhattan Square distinct.
 const wings=lids('manhattanSquare','box',709)
 if(wings.length!==2)throw Error('Check Manhattan Square wings')
 for(const p of wings)stack(1089771,p)

 // The Baccarat shaft starts inside the lower wing and projects past
 // its south edge all the way down to the second floor of that wing.
 const glass=sites.get('baccarat').find(p=>p.mode==='box'&&p.top-p.lo>160&&Math.abs(area(p.shape)-703)<1)
 prism(1089376,glass.lo,glass.top,glass.shape)
 // The Seagram mechanical screen follows the stepped tower, above the
 // survey roof. Stop at the underside of the two existing bronze lids.
 const spine=one('seagram','shape',1376)
 prism(1036465,spine.top,frame('seagram').Y+161.171,spine.shape)
 // The ribs above 425 Park are too thin for box capture. Each has an
 // exposed upright and a shorter blade. Leave both slots flyable.
 const park=frame('park425'),fin=world(park.b)
 for(const z of [-18.61,0,18.61]){
   prism(1036505,park.Y+219.04,park.Y+262.2,box(4.13,1.06,16.6,z).map(fin))
   prism(1036505,park.Y+219.04,park.Y+262.2,box(8.16,.91,10.62,z).map(fin))
 }
 // The two American Copper towers lean on different axes and fold
 // back at the skybridge. Track their moving outer edges in bands
 // with at most 0.5 m horizontal error. The bridge remains separate.
 function copper(id,w,d,h,dx,dz,capX,capZ){
   const cap=sites.get('eastSide71').find(p=>p.mode==='box'&&
     Math.abs(area(p.shape)-(w+.126)*(d+.14))<.01&&Math.abs(p.top-p.lo-.263)<.001)
   const [l,b,r,t]=geo.bbox(cap.shape),ry=frame('eastSide71').b.ry
   const local=world({x:(l+r)/2,z:(b+t)/2,ry}),floor=cap.top-h-.0065
   for(const [low,hi,a,end] of [[7.56,89,0,1],[89,h,1,.05]]){
     const n=Math.ceil(Math.hypot(dx,dz)*Math.abs(a-end))
     for(let i=0;i<n;i++){
       const f=a+(end-a)*(i+.5)/n,y=j=>floor+low+(hi-low)*j/n
       prism(id,y(i),y(i+1),box(w,d,f*dx-capX,f*dz-capZ).map(local))
     }
   }
 }
 copper(1089237,54.25,18.29,164.59,10.48,0,.52,0)
 copper(1090718,45.47,20.32,143.26,0,-5.81,0,-.29)
 // The deck pass can discard this span as a duplicate of the two wings.
 // It actually sits lower than the separate survey link 1795044.
 const bridge=sites.get('eastSide71').find(p=>p.mode==='box'&&
   Math.abs(area(p.shape)-8.209*16.213)<.01&&Math.abs(p.top-p.lo-9.664)<.001)
 prism(1089237,bridge.lo-.133,bridge.top+.164,bridge.shape)

 // UN General Assembly. The limestone side walls narrow towards the
 // dais and follow a falling roof. Only add the part above the survey.
 const ga=frame('unAssembly'),un=world(ga.b)
 const seat=([x,d])=>un([x-34.334+8.38883,d-184.22+104.429718])
 const half=d=>23.751+.001061*(d-95.05)**2
 const roof=d=>{
   const u=1-d/116.12
   return ga.Y+16.873+11.617*u+1.47*u*u
 }
 const [x,z]=seat([0,0]),base=city.near(x,z).find(p=>+p.id===1083872&&p.foundation).top
 for(let d=0;roof(d+2)>base+.08;d+=4){
   const l=half(d),r=half(d+4)
   prism(1083872,base,roof(d+2),[[-l,d],[l,d],[r,d+4],[-r,d+4]].map(seat))
 }
 // Round drum and the shallow dome above the chamber.
 const top=ga.Y+25.734
 const circle=r=>Array.from({length:24},(_,j)=>{
   const a=j*Math.PI/12
   return seat([r*Math.cos(a),53.681+r*Math.sin(a)])
 })
 prism(1083872,top-4.6835,top,circle(14.721))
 for(let j=0;j<6;j++){
   const f=(j+.5)/6
   prism(1083872,top+j*5.252/6,top+(j+1)*5.252/6,circle(14.721*Math.sqrt(1-f*f)))
 }
}
module.exports.link=link
