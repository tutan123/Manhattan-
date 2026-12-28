'use strict'
// A handful of drawn extrusions don't follow their survey setbacks. Use
// the captured contours, including their recesses, rather than the lot.
module.exports=function sohoWalls({buffer,prism,geo,box,city}){
 const names=new Map(buffer.map(o=>[o.site.name,o]))
 const close=(a,b)=>Math.abs(a-b)<.005
 function lid(name,mode,top,vertices){
   const rows=names.get(name).plates.filter(p=>p.mode===mode&&close(p.top,top)&&p.shape.length===vertices)
   if(rows.length!==1)throw Error('Expected one '+name+' '+mode+' at '+top)
   return rows[0]
 }
 function shell(id,p,from,to=p.top,foundation=false){
   prism(id,from,to,p.shape,p.holes,foundation)
 }
 // Local box as drawn by k.box. A room transform can turn an individual
 // partition without changing the facade's angle.
 function panels(name,y,room=(x,z)=>[x,z],id=names.get(name).site.b.id){
   const {x,z,ry}=names.get(name).site.b
   return (u,v,w,d,lo,hi)=>prism(+id,y+lo,y+hi,box(w,d,u,v).map(pt=>{
     const [a,b]=geo.rotate(...room(...pt),ry)
     return [x+a,z+b]
   }))
 }
 function face(id,[x,z],[u,v],lo,hi,w,d,along,out){
   prism(id,lo,hi,box(w,d,along,out).map(([a,b])=>{
     const [dx,dz]=geo.rotate(a,b,Math.atan2(z-v,u-x))
     return [(x+u)/2+dx,(z+v)/2+dz]
   }))
 }
 // Greenwich's courtyard returns run vertically all the way to the lid.
 // Start at the top of the existing foundation, above any shop cuts.
 for(const [name,id,n] of [['greenwich10',1009272,12],['greenwich15',1009095,16],['greenwich27',1008892,14]]){
   const [x,z]=names.get(name).site.b.members[id][0]
   const base=city.near(x,z,2).find(p=>+p.id===id&&p.foundation)
   if(!base)throw Error('Missing foundation '+id)
   const p=names.get(name).plates.find(p=>p.mode==='solid'&&p.shape.length===n&&
     p.shape.some(([u,v])=>Math.hypot(u-x,v-z)<.01))
   if(!p)throw Error('Missing Greenwich shell '+id)
   shell(id,p,base.top)
 }
 // Herald's west wing, stair tower and paired piers have independent
 // starting levels. Only fill the missing portions of their drawn tiers.
 const Y=names.get('herald').site.Y
 for(const [lo,hi,top,n] of [[52.1,57,61.1,15],[61.1,62.9,68.7,14],[52.1,61.1,62.9,4]]){
   shell(1015219,lid('herald','plate',Y+top,n),Y+lo,Y+hi)
 }
 const piers=names.get('herald').plates.filter(p=>p.id===1015219&&close(p.top,Y+89.8)&&p.shape.length===4)
 if(piers.length!==2)throw Error('Missing Herald stair piers')
 for(const p of piers)shell(1015219,p,Y+61.1,Y+85.5)
 // A two-sided mounted sign stands proud of the smaller Herald roof.
 // Its steel-backed faces extend above the roof, not the whole parcel.
 const cornerRoof=names.get('herald').plates.find(p=>p.id===1015220)
 for(const i of [2,1]){
   const a=cornerRoof.shape[i],b=cornerRoof.shape[i-1],shift=i===2?.422:-.422
   const w=Math.hypot(b[0]-a[0],b[1]-a[1])+.924
   face(1015220,a,b,Y+11.437,Y+27.271,w,.421,shift,.332)
   face(1015220,a,b,Y+27.2775,Y+29.1985,w-.053,.341,shift,.248)
 }
 // Grand West's eastern return wraps the existing 462 Broadway loft.
 // The solid differs from the offset roof membrane at the party wall.
 const grand=names.get('grandWest').site.Y
 shell(1079877,lid('grandWest','solid',grand+30.154,6),grand-.163,undefined,true)
 // At the Strand the public floors continue up through Rare Books.
 // Below the opaque upper storeys only the brick service wing, rear and
 // angled party wall close the room. Leave the stairs and shopfront open.
 const strand=names.get('strand').site.Y+.099
 const body=lid('strand','cap',strand+44.938,4)
 const wall=panels('strand',strand)
 shell(1009208,body,14.441+strand)
 wall(-8.529,-42.186,5.67,7.513,-4.53,45.351)
 wall(4.631,-45.783,32.172,.227,-4.649,45.47)
 wall(-8.518,-38.316,6.061,.185,-4.649,45.47)
 wall(-11.46,-42.104,.207,7.479,-4.649,45.47)
 const corner=panels('strand',strand,(u,v)=>{
   const [x,z]=geo.rotate(u,v,-.451)
   return [x+21.691,z-45.358]
 })
 corner(0,0,1.979,.242,-4.649,45.47)
 // Broadway and 12th Street glazing above the public entrances.
 wall(0,-.107,14.224,.3,6.049,14.511)
 const side=panels('strand',strand,(u,v)=>{
   const [x,z]=geo.rotate(u,v,Math.atan2(1,.344817417))
   return [x+7.112,z]
 })
 const span=Math.hypot(45.021,15.524)
 side(span/2,-.107,span,.3,6.049,14.511)
 const party=panels('strand',strand,(u,v)=>{
   const [x,z]=geo.rotate(u,v,-Math.atan(.0396251))
   return [x-7.112,z]
 })
 party(.139,-19.11,.242,38.283,-4.649,45.47)
 // 530–538 Broadway. The north volume returns around the southern
 // shops to Spring Street. The openings on Broadway stay unobstructed.
 const north=names.get('sohoShvo').plates.find(p=>p.mode==='solid'&&p.shape.length===10)
 const shvo=north.top-45.519+.146
 shell(1007561,north,shvo+9.021)
 const rear=panels('sohoShvo',shvo,undefined,1007561)
 rear(-12.061,-33.107,.236,6.657,-.594,9.178)
 rear(2.943,-36.397,30.316,.247,-.459,9.312)
 // Bowditch's cafe, bakery and shop span different grades. Below the
 // extruded upper building, retain the actual narrow partitions so both
 // entrances from Spring Street and the Broadway stair stay clear.
 const bow=names.get('sohoBowditch').plates.find(p=>p.mode==='solid'&&p.shape.length===6)
 const grade=bow.top-43.666+.144
 shell(1007238,bow,grade+9.152)
 const shop=panels('sohoBowditch',grade)
 shop(9.672,-29.436,3.271,.179,-.75,9.152)
 shop(11.152,-43.853,.335,28.657,-.565,9.152)
 shop(.001,-36.319,18.732,.296,.994,9.152)
 shop(.238,-58.101,20.937,.165,1.0495,9.152)
 shop(7.821,-18.332,.386,36.116,.051,9.115)
 shop(-7.943,-21.773,.203,28.728,.051,9.115)
 const brasserie=panels('sohoBowditch',grade+2.351,(u,v)=>{
   const [x,z]=geo.rotate(u,v,-Math.PI/2+Math.atan(.0443529))
   return [x-8.183-.0443529*46.99,z-46.99]
 })
 brasserie(-2.02,-14.608,17.074,.284,-.085,3.913)
 brasserie(-10.557,-7.376,.198,14.621,-.004,3.846)
 brasserie(6.384,-7.438,.249,14.863,-.458,3.844)

 // 555, 543 and 557 Broadway have separate front and rear loft records.
 // The actual upper stories continue over the seam. At shop level
 // carry only the two side walls through it, leaving the aisle open.
 for(const [name,id,roof,low,offset,half,thick,lo,hi,skew] of [
   ['sohoRouss',1007576,42.614-.067,6.065,.38,14.531,.381,-.1775,6.2595,.75],
   ['sohoCrocs',1007579,38.832-.229-.059,5.035,.375,3.673,.179,-.1855,5.2075,.75],
   ['sohoScholastic',1088114,40.538-.067,9.183,.35,7.742,.322,-.2825,9.2985,.7]
 ]){
   const {plates}=names.get(name)
   const lid=plates.find(p=>p.mode==='solid'&&p.shape.length===4)
   const y=lid.top-roof
   shell(id,lid,y+low)
   const align=-Math.atan(skew/65.072)
   const edges=panels(name,y,(u,v)=>{
     const [x,z]=geo.rotate(u,v,align)
     return [x+offset,z-65.072/2]
   },id)
   for(const s of [-1,1])edges(s*half,0,thick,5.5,lo,hi)
 }
 // The Singer loft turns onto Prince Street. Preserve its notched
 // corner and both retail doors below the continuous upper floors.
 const singer=names.get('sohoSinger').plates.find(p=>p.mode==='solid'&&p.shape.length===8)
 shell(1007574,singer,singer.top-(47.299-.171)+4.537)
 // The Gramercy frontage bridges a recess in each parcel. The masonry
 // screen is thin and has windows. Keep the light well behind it open.
 const gram=names.get('gramercy17')
 for(const [id,a,b,w,h] of [[1017954,14,20,6.618,45.946],[1017953,26,35,5.197,36.549]]){
   const p=gram.site.b.members[id], [x,z]=p[a]
   const top=gram.plates.find(q=>q.mode==='cap'&&q.shape.length===p.length&&
     q.shape.some(([X,Z])=>Math.hypot(x-X,z-Z)<.01)).top
   face(id,p[a],p[b],top-h,top,w,.296,0,-.118)
 }
 // The Eataly rooftop structure and both belfries are solid boxes.
 const market=lid('madisonSquare','box',names.get('madisonSquare').site.Y+66.1,4)
 shell(1015583,market,market.lo)
 for(const [name,id,h] of [['midtownSouth18',1080559,31.335],['greenwich31',1008717,35.597]]){
   const towers=names.get(name).plates.filter(p=>p.mode==='box'&&close(p.top-p.lo,h))
   if(towers.length!==1)throw Error('Missing bell tower '+id)
   shell(id,towers[0],towers[0].lo)
 }
 // Former bank on Second Avenue. The mansard tapers beneath the cap.
 // Use the cap's actual axis and four bands of the original taper.
 const bank=lid('secondAve11','box',35.393,4)
 const [[x,z],[u,v],[X,Z]]=bank.shape
 const angle=Math.atan2(z-v,u-x)
 const y=bank.top-23.892
 for(let i=0;i<4;i++){
   const t=(i+.5)/4
   const ring=box(13.978*(1-.177*t),23.542*(1-.094*t),0,-.005)
   prism(1006656,y+18.958+i*4.726/4,y+18.958+(i+1)*4.726/4,ring.map(pt=>{
     const [dx,dz]=geo.rotate(...pt,angle)
     return [(x+X)/2+dx,(z+Z)/2+dz]
   }))
 }
}
