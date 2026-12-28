'use strict'
// The renderer draws multiple shafts on a common podium, sometimes with a
// much shorter service wing. Sorting caps by elevation alone puts the tall
// shafts on top of that wing, leaving a hole below their actual walls.
// Reuse the drawn outline (including bevels, curves and courtyards) for each
// missing span. Heights are relative to the model's own frame, not terrain.
module.exports=function timesWalls({buffer,prism,geo,box}){
 const sites=new Map(buffer.map(entry=>[entry.site.name,entry]))
 function span(name,id,mode,lid,base,top,expected=1){
   const {site,plates}=sites.get(name)
   const match=plates.filter(p=>p.mode===mode&&Math.abs(p.top-site.Y-lid)<.0049)
   if(match.length!==expected)throw Error('Unexpected Times Square plate count at '+name+' '+lid+': '+match.length)
   for(const p of match)prism(id,site.Y+base,site.Y+top,p.shape,p.holes)
 }
 // duffyEast: chamfered main shaft next to the shorter north wing.
 span('broadway1540',1076844,'cap',168.21,19.08,131.96)
 span('broadway1540',1076844,'cap',172.67,18.92,172.67)
 // times: flat and rounded wings rise side by side from the same setback.
 span('threeTimes',1024686,'shape',148.16,32.27,140.04)
 span('threeTimes',1024686,'shape',148.17,32.27,140.04)
 span('broadway1500',1022610,'shape',25.51,5.49,21.93)
 span('broadway1500',1022610,'shape',122.55,25.51,122.44)
 // fortySecond: the smaller stair enclosures are beside these façades.
 span('newsCourt',1022678,'cap',48.46,35.86,44.56)
 span('newsCourt',1022678,'cap',74.46,48.46,70.36)
 span('newsCourt',1022678,'cap',197.76,74.46,78.26)
 span('newsCourt',1022678,'cap',78.26,44.56,74.46)
 span('newsCourt',1022678,'cap',70.36,44.56,48.46)
 // Astor's two lower wings and tower start above the arcade.
 span('astor',1024714,'shape',38.51,22.23,37.86)
 span('astor',1024714,'shape',209.89,22.23,38.51)
 // The theatre complex has two independent lids at the same elevation.
 span('theatreTowers',1088760,'cap',83.32,70.02,74.67,2)
 // Paramount's brick tower has a setback beneath each projecting coping.
 span('paramount',1024706,'shape',42.70,31.70,42.70)
 let base=31.70
 for(const lid of [67.18,74.10,81.17,88.21,95.28,102.38,109.11]){
   span('paramount',1024706,'shape',lid,base,lid)
   base=lid
 }
 // The remaining sites have accessible interiors or cantilevers. Map their
 // individual walls in the same local frames as the district renderer.
 function facade(name,id,origin=sites.get(name).site.b){
   const y=sites.get(name).site.Y
   const world=([u,v])=>{
     const [x,z]=geo.rotate(u,v,origin.ry)
     return [origin.x+x,origin.z+z]
   }
   function block(x,z,w,d,base,top,angle=0){
     const ring=box(w,d).map(([a,b])=>{
       const [u,v]=geo.rotate(a,b,angle)
       return world([x+u,z+v])
     })
     prism(id,y+base,y+top,ring)
   }
   function panel([x,z],[X,Z],thickness,base,top,offset=0){
     const width=Math.hypot(X-x,Z-z),angle=Math.atan2(z-Z,X-x)
     block((x+X)*.5+offset*Math.sin(angle),(z+Z)*.5+offset*Math.cos(angle),width+.01,thickness,base,top,angle)
   }
   return {block,panel}
 }
 // duffyAstor: west fly loft only. Leave the open arcade and entries alone.
 const loft=facade('astor',1024714)
 loft.block(-41.778,.95,.212,52.62,.014,22.224)
 loft.block(-37.65,27.154,8.469,.212,.014,22.224)
 loft.block(-37.642,-25.254,8.484,.212,.014,22.224)
 loft.block(-37.642,.95,8.484,52.62,22.044,22.224)
 // duffyMarquis: floating LED box and both bent returns, above the shops.
 const marquis=facade('marriottMarquis',1024727,{x:-1082.6030789169,z:-4058.152541758,ry:.062746573139162})
 const billboard=u=>{
   const [x,z]=geo.rotate(u,1.816,Math.PI/2+Math.atan2(.2461,1))
   return [61.701+x,-.462+z]
 }
 const left=billboard(-32.417),right=billboard(30.591)
 const tail=(100.279-63.008)*.5
 marquis.panel([left[0]-tail-1.4,left[1]],left,1.185,7.02,32.01,-.678)
 marquis.panel(left,right,1.185,6.986,32.047,-.678)
 marquis.panel(right,[right[0]-tail+1.4,right[1]],1.185,7.02,32.01,-.678)
 // Set-back partitions behind both sides of the Broadway Lounge.
 for(const sign of [-1,1])marquis.block(.639,-.197+sign*16.167,87.928,.286,38.1955,63.2925)
 // duffySkywalk: stack of screens suspended over 42nd, exterior glass
 // elevator shaft and gallery shell. Keep the car, landing and well open.
 const one=facade('times',1022581)
 one.block(-5.01,-22.031,16.78,1.60,8.237,71.667)
 for(const sign of [-1,1])one.block(-5.01+sign*5.3,-20.34,4.42,3.5,9.143,70.826)
 const angle=Math.atan2(42.55,-11.06)
 const at=(u,v)=>{
   const [x,z]=geo.rotate(u,v,angle)
   return [3.85+x,-.035+z]
 }
 const lift=-4.72
 one.block(...at(lift,2.764),4.65,.10,.05,81.096,angle)
 for(const sign of [-1,1])one.block(...at(lift+sign*2.302,1.398),.09,2.452,.05,81.096,angle)
 const shoulder=[at(lift+2.238,0),[3.85-4.88*11.06/42.55,-4.915],[-8.31-16.395*.23/24.78,-4.915],
   [-8.54,3.47],[-9.39,3.47],[-9.39,21.16],[9.38,21.24],at(lift-2.238,0)]
 for(let i=1;i<shoulder.length;i++)one.panel(shoulder[i-1],shoulder[i],.12,68.02,76.113)
 // duffyRetail: thin exterior above retail, the service partitions and
 // the ride theatre. Do not extrude a solid 4,028 m² block through diners,
 // staircases, stock rooms and shops.
 const retail=facade('bowtie',1022624,{x:-969.243814,z:-4016.545213,ry:.062520576})
 const hull=[[77.093,0],[77.084,30.676],[66.342,30.676],[66.332,60.859],
   [16.393,60.859],[8.367,51.07],[.516,3.15],[2.926,0]]
 for(let i=0;i<hull.length;i++)retail.panel(hull[i],hull[(i+1)%hull.length],i===6?.58:.34,4.18,15.16)
 for(const [x,z,w,d] of [[57.724,20.556,38.129,.473],[52.884,35.995,.421,30.938],
   [64.524,45.731,1.941,29.896],[35.643,51.192,20.321,.452]])
   retail.block(x,z,w,d,4.18,15.1)
 const gift=34.211*Math.cos(.162398233),navy=51.751*Math.cos(.162398233)
 retail.block(34.052,(gift+navy)/2,.172,navy-gift+.076,4.18,14.98)
 retail.block(46.816,(navy+60.859)/2,.172,60.859-navy+.076,4.18,10.24)
 retail.block(19.83,gift+.094,28.58,.146,4.18,14.96)
 retail.block(27.62,navy+.094,38.51,.146,4.18,10.23)
 retail.block(32.227,33.137,12.349,.319,4.18,12.27)
 retail.block(32.227,18.332,12.53,.321,4.18,12.09)
 for(const sign of [-1,1])retail.block(32.227+sign*6.107,25.734,.203,15.196,4.18,12.304)
 // Bow Tie restaurant and the five freestanding display panels. Thin
 // frames leave daylight and the route across the roof behind the boards.
 const north=13.942*Math.cos(.162398233)-.083
 retail.block(16.896,north-.041,29.159,.218,4.495,15.188)
 retail.block(31.537,north*.5,.263,north,4.501,15.124)
 const tilt=.162398233
 for(const [u,v,w,h,y,d] of [[19.262,-.302,38.1,22.25,26.892,.746],[45.565,-.369,12.319,18.917,25.363,.641]]){
   const [x,z]=geo.rotate(u,v+d*.5,tilt-Math.PI/2)
   retail.block(x,z,w+.096,d,y-(h+.117)*.5,y+(h+.117)*.5,tilt-Math.PI/2)
 }
 const diagonal=Math.atan2(-9.789,8.026)
 const [dx,dz]=geo.rotate(0,-.3205,diagonal)
 retail.block(12.198+dx,56.197+dz,12.553,.641,15.782,34.841,diagonal)
 for(const x of [23.135,36.547])retail.block(x,60.8815,13.30,.641,15.7975,34.8785)
 // duffyEast: separate rooftop screens flanking the turquoise prow.
 const bertelsmann=facade('broadway1540',1076844,{x:-973.655,z:-4034.324,ry:Math.atan2(4.145,54.382)})
 bertelsmann.panel([1.206,-52.216],[1.206,-28.133],.431,21.8925,35.6055,-.264)
 const curve=[[2.846,-19.813],[2.846,-4.135],[2.981,-3.601],[3.307,-3.293],[3.895,-3.154],[4.979,-3.154]]
 for(let i=1;i<curve.length;i++)bertelsmann.panel(curve[i-1],curve[i],.431,22.6445,39.2345,-.264)
 const northShop=facade('broadway1540',1022653,{x:-973.655,z:-4034.324,ry:Math.atan2(4.145,54.382)})
 northShop.panel([18.827,-62.545],[-.731,-62.545],.431,6.0795,15.9865,-.264)
 northShop.panel([-.747,-62.471],[-.747,-54.896],.431,8.1015,17.7985,-.264)
 // 1500's upper cabinet stands away from the bronze curtain wall. The
 // near model turns it twice, first along Broadway and then along its rack.
 const studio=facade('broadway1500',1022610)
 const along=Math.atan2(-42.94,7.16)
 const corner=(u,v)=>{
   const [x,z]=geo.rotate(u,v,along)
   return [x-24.02,z-30.49]
 }
 studio.panel(corner(.295,-4.674),corner(26.716,.772),.485,29.3105,41.2155,-.3075)
 // theatres.pressTop: the two steep, lead-covered attic wings span from
 // the top of the stone base to the ridge. Leave their central recess open.
 const theatre=facade('theatreTowers',1088760)
 for(const [x,w] of [[-8.259,45.29],[51.331,24.1]]){
   theatre.block(x+w/2,66.613,w,7.498,70.02,74.867)
   for(let j=0;j<24;j++){
     const depth=7.590-7.117*(j+.5)/24
     theatre.block(x+w/2,62.916+depth/2,w,depth,74.867+17.831*j/24,74.867+17.831*(j+1)/24)
   }
 }
 const blade=facade('threeTimes',1024686)
 const bladeAngle=Math.PI*.75
 for(const [v,w,d,lo,hi] of [[-1.63,5.554,2.68,39.375,91.405],[-2.276,5.512,1.043,31.8425,39.3195],[.156,5.54,.49,39.721,91.243]]){
   const [x,z]=geo.rotate(0,v,bladeAngle)
   blade.block(24.45+x,-29.495+z,w,d,lo,hi,bladeAngle)
 }
 // Seven Times Square. Follow the sloping crown with narrow strips.
 // The plant yard between the three folded fins is open to the sky.
 const seven=facade('sevenTimes',1086069)
 const path=[[-20.8,29.18],[20.94,29.08],[5.23,-29.2],[-20.94,-29.12]]
 const heights=[221.6,206.367,221.6]
 for(let i=0;i<3;i++){
   const j=(i+1)%3,a=heights[i],b=heights[j],n=i===2?1:32
   const point=u=>path[i].map((v,k)=>v+(path[j][k]-v)*u)
   for(let k=0;k<n;k++)seven.panel(point(k/n),point((k+1)/n),.234,205.157,a+(b-a)*(k+.5)/n,-.117)
 }
 const northAngle=Math.atan2(path[2][1]-path[3][1],path[3][0]-path[2][0])
 const [sx,sz]=geo.rotate(.344,2.14,northAngle)
 seven.block(-7.855+sx,-29.16+sz,16.163,1.40,160.231,171.509,northAngle)
 // Knickerbocker. Preserve the interior suite, step down to the rear
 // court and approximate the copper mansard with successive inset bands.
 const knick=facade('knickerbocker',1022579)
 const body=[[-28.26,-29.7],[-19.39,0],[28.27,0],[28.27,-29.7]]
 const ridge=[[-24.319,-26.316],[-16.148,-.462],[27.761,-.462],[27.761,-26.316]]
 for(let i=0;i<4;i++)knick.panel(body[i],body[(i+1)%4],.41,25.72,45.86,-.205)
 for(let j=0;j<14;j++){
   const layer=body.map((p,i)=>p.map((v,k)=>v+(ridge[i][k]-v)*(j+.5)/14))
   for(let i=0;i<4;i++)knick.panel(layer[i],layer[(i+1)%4],.43,45.86+11.47*j/14,45.86+11.47*(j+1)/14)
 }
 span('knickerbocker',1022579,'shape',57.34,57.16,57.34)
 span('knickerbocker',1022579,'shape',34.04,25.72,34.04)
 span('knickerbocker',1022579,'shape',28.91,25.72,28.91)
}
