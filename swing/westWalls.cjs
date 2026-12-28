'use strict'
// Non-rendering collision additions for the west side. Measurements are
// in each district builder's local frame, including its vertical datum.
// Keep pedestrian openings and service aisles between the wall panels.
module.exports=function westWalls({buffer,prism,geo,box,bins,area}){
 const byName=new Map(buffer.map(entry=>[entry.site.name,entry]))
 const both=[-1,1]
 function frame(name,id,ox=0,oz=0,oy=0){
   if(!bins.has(id))throw Error('Missing district BIN '+id)
   const {site:{b,Y}}=byName.get(name)
   function put(points,lo,hi){
     prism(id,Y+oy+lo,Y+oy+hi,points.map(([u,v])=>{
       const [x,z]=geo.rotate(u-ox,v-oz,b.ry)
       return [x+b.x,z+b.z]
     }))
   }
   // Match kit.box(x,y,z,width,height,depth,material,yaw).
   function block(x,y,z,w,h,d,yaw=0){
     const points=box(w,d).map(([u,v])=>{
       const [a,b]=geo.rotate(u,v,yaw)
       return [x+a,z+b]
     })
     put(points,y-h*.5,y+h*.5)
   }
   block.range=(x,z,X,Z,lo,hi)=>put([[x,z],[X,z],[X,Z],[x,Z]],lo,hi)
   return block
 }

 // Chelsea Market. In chelseaMarket.factory only the narrow viaduct bay
 // has no second floor. The aisle between Ninth and Tenth runs BELOW it.
 const market=frame('chelseaMarket',1012541,395,1464)
 const X=439.35,Z=1251.46,end=X-195.75,exit=-5.38
 market.range(213.86,1219.92,X,1282.27,6.649,14.1)
 market.range(195.75,1219.92,X-2.477,Z-13.5,-.21,6.649)
 market.range(195.75,Z+13.5,X-2.477,1282.27,-.21,6.649)
 // Rotated aisle coordinates in marketPortal(), concourse() and
 // westEntrance(). The two east doorways and west exit are kept clear.
 const aisle=(u,d,w,len,lo,hi)=>market(X-d,(lo+hi)*.5,Z-u,len,hi-lo,w)
 for(const s of both)aisle(s*9.16,38.064,.36,71.41,0,6.574)
 for(const [l,r] of [[-30.762,exit-2.291],[exit+2.291,31.496]])
   aisle((l+r)*.5,end-.216,r-l,.477,-.161,6.476)
 aisle(exit,end-.241,4.582,.421,3.698,6.636)
 for(const [l,r] of [[-30.81,-4.716],[-2.81,-.852],[1.029,31.54]])
   aisle((l+r)*.5,.18,r-l,.42,0,6.649)
 aisle(0,.18,61.63,.42,2.65,6.649)
 for(const z of [1219.99,1282.2])market(X-1.2385,3.3245,z,2.477,6.649,.18)
 // Retail units beside the first arcade. An open shop has its back
 // wall 5.444 m behind the arch, not at the display line.
 aisle(3.752,3.033,.317,6.075,.0355,4.8705)
 for(const s of both){
   aisle(s*3.707,28.976,.248,9.108,0,4.076)
   for(const [a,b,depth] of [[6.001,12.327,3.529],[14.745,24.422,s<0?5.444:2.316],
     [33.53,43.401,s>0?5.444:2.316],[43.401,72.477,2.316]])
     aisle(s*(3.567+depth),(a+b)*.5,.346,b-a,-.012,4.286)
 }
 // Distances along the concourse. The stalls' back panels follow the
 // cooked-food kitchens, deep shop units and final vendors' booths.
 const rooms=[
   [72.477,0,3.57],[92.5,-.82,4.96],[102.7,.21,6.39],[121.6,.65,3.68],
   [151.8,-.67,6.35],[175.6,-3.4,4.28],[191.6,exit,3.66],[214.3,exit,3.59]
 ]
 for(let i=0;i<rooms.length;i++){
   const [a,u,w]=rooms[i],b=rooms[i+1]?.[0]??end-1.63
   const [,last,half]=rooms[i-1]||[0,0,3.56]
   const left=Math.max(last-half,u-w),right=Math.min(last+half,u+w)
   for(const [l,r] of [[-13.454,left],[right,13.454]])aisle((l+r)*.5,a,r-l,.397,0,6.393)
   for(const s of both){
     const wall=(d,e,depth,width=.183,h=4.375)=>aisle(u+s*(w+depth),(d+e)*.5,width,e-d,.01,h+.01)
     if(i===7)wall(a,b,4.339,.247,4.332)
     else if(s<0&&(i===1||i===2)){
       const d=i===1?a:111.2
       if(d>a)wall(a,d,2.048)
       wall(d,b,2.909,.211,4.071)
     }else if(i===3&&s>0){
       wall(a,130.43,4.056)
       wall(130.43,b,2.048)
     }else if(i===4&&s<0){
       wall(a,164.1,4.056)
       wall(164.1,b,2.048)
     }else wall(a,b,i===6?4.056:2.048)
   }
 }
 // The side above the market shops starts at the lower podium, beside
 // the smaller east wing. The survey had started it on that wing's roof.
 const annex=byName.get('chelseaMarket').plates.find(p=>p.mode==='box'&&
   Math.abs(p.top-p.lo-40.001)<.01&&Math.abs(area(p.shape)-716.572)<.1)
 if(!annex)throw Error('Chelsea Market east wing changed')
 prism(1087054,annex.lo,annex.top,annex.shape)

 // The High Line spur at W 16th. chelseaWest trims the three podium
 // contours at its local x=-1525.31. These are the resulting metre rings
 // in the survey frame, not the larger overhanging fourth tier. The upper
 // courtyard remains open. This district is excluded from capture().
 const returnWall=[[-1625.87,-1693.75],[-1559.86,-1696.99],[-1561.25,-1714.84],
   [-1624.8,-1709.8],[-1626.26,-1728.19],[-1599.74,-1730.32],[-1599.57,-1728.25],
   [-1583.11,-1729.55],[-1583.24,-1731.17],[-1562.68,-1732.8],[-1564.3,-1753.45],
   [-1624.26,-1748.68],[-1623.81,-1743.11],[-1636.4,-1742.11]]
 const bridge=1080359
 prism(bridge,3.38,9.84,[[-1633.36,-1693.28],[-1625.76,-1693.75],[-1559.84,-1696.98],
   [-1564.3,-1753.44],[-1624.26,-1748.68],[-1623.82,-1743.11],[-1636.4,-1742.11]])
 prism(bridge,9.84,11.64,[[-1633.56,-1696.46],[-1632.43,-1695.05],[-1626,-1695.53],...returnWall])
 prism(bridge,11.64,18.64,[[-1633.64,-1697.67],[-1626.19,-1698.27],...returnWall])

 // The custom street fronts in these two districts are also excluded
 // from capture(). These are world-space corners of the drawn boxes.
 // Only the Javits Crystal Palace glass spine, behind the 11th Avenue
 // canopy. The rest of the stepped roof and the railway below stay open.
 prism(1067973,5.393,46.565,[[-2060.919,-3233.474],[-2056.033,-3154.759],
   [-2055.161,-3154.813],[-2060.048,-3233.528]])
 // Rigid LED cabinets on the chamfer of 661 Eighth and the three sides
 // of the Broadway candy shop. Keep the air behind the rooftop boards.
 prism(1024946,22.96,42.815,[[-1281.887,-3776.823],[-1264.897,-3796.258],
   [-1264.395,-3795.767],[-1281.333,-3776.39]])
 prism(1087187,30.359,44.805,[[-1052.056,-4279.303],[-1039.251,-4269.576],
   [-1038.716,-4270.28],[-1051.522,-4280.007]])
 prism(1087187,30.134,48.289,[[-1019.715,-4288.11],[-1022.013,-4299.832],
   [-1022.489,-4299.739],[-1020.191,-4288.017]])
 prism(1087187,30.666,48.536,[[-1057.797,-4299.874],[-1055.784,-4289.127],
   [-1055.307,-4289.217],[-1057.321,-4299.963]])

 // Chelsea Pier 59. The golf clubhouse consists of two hollow shells
 // joined by a 3 m central opening. Keep the waterfront concourse and
 // the stair landings on both sides of the back wall traversable.
 const pier=frame('chelseaPier59',1012256,-131.65,-57.42,3.797)
 const c=-57.31
 pier.range(-66.857,-.09,-.02,.029,.025,13.717)
 for(const e of both){
   pier(-67.763,5.825,c+e*18.031,26.31,11.682,.416)
   pier(-73.973,13.781,c+e*18.031,13.813,4.396,.473)
   for(const x of [-80.652,-66.022])pier(x,7.721,c+e*9.728,.337,15.433,16.464)
   pier(-54.642,2.314,c+e*5.838,.359,4.646,8.443)
   pier(-60.321,2.087,c+e*3.857,10.947,4.13,.243)
   pier(-44.3945,15.987,c+e*18.161,88.789,3.404,.13)
 }
 pier(-66.055,9.555,c,.33,12.83,4.66)
 pier(-75.5455,7.695,-67.13,4.176,15.483,.243)
 for(let floor=0;floor<4;floor++){
   const y=3.914*floor
   pier(-73.728,y+1.718,-42.221,10.995,3.283,.542)
   for(const e of both)pier(-84.793,y+1.762,c+e*18.119,8.121,3.526,.227)
 }

 // Pier 86. These are the two glazed elevations of entrance86(), the
 // stepped return beside the east doors, and the suspended sign boxes.
 const entrance=frame('pier86',1089013,-148,-17,2.838)
 entrance(-39.841,4.944,-15.436,46.294,10.033,.352)
 entrance(-42.469,4.944,9.207,39.514,10.033,.352)
 entrance(-17.056,5.134,-2.511,.666,10.329,5.371)
 entrance(-17.056,5.134,-12.647,.672,10.329,5.931)
 entrance(-17.056,7.283,-7.401,.682,5.559,4.908)
 entrance(-22.67,4.971,2.597,.382,10.134,4.964)
 entrance(-22.67,6.061-2.838,7.142,.382,6.899,4.209)
 entrance(-19.836,4.938,.143,5.72,10.069,.368)
 for(const x of [-16.609,-63.744])entrance(x,6.626,-6.854,.295,4.037,16.591)

 // Hudson Square. Match only the specific roof shapes under which the
 // designer continued vertical walls. Keep the vent's lower middle roof
 // and the gap between the two mechanical wings at 375 Pearl.
 function tier(index,id,expected,lo,hi){
   const plates=byName.get('hudsonSquare'+index).plates
   for(const a of expected){
     const p=plates.find(p=>p.mode==='shape'&&Math.abs(p.top-hi)<.03&&Math.abs(area(p.shape)-a)<.2)
     if(!p||!bins.has(id))throw Error('Missing Hudson Square roof '+id+' / '+a)
     prism(id,lo,p.top,p.shape,p.holes)
   }
 }
 tier(48,1086554,[1252.11],7.12,53.97)
 tier(110,1008276,[154.11],12.83,20.42)
 tier(42,1010355,[194.18,236.47],15.21,37.2)
 tier(181,1001389,[519.65,150.59],165.94,177.24)

 // The Whitney's north service spine and two mechanical returns. Only
 // the near-detail boxes are used, leaving the cantilever plaza alone.
 const museum=frame('whitney',1089239)
 museum(-34.592,7.035,-23.473,74.987,15.682,6.248)
 museum(-39.842,19.583,-23.473,64.491,9.429,6.248)
 museum(-69.843,9.123,-21.73,21.485,19.239,4.228)
 museum(-44.921,19.637,-22.182,74.947,9.129,5.419)

 // The Shed's two end columns and the limestone shoulders of the shops
 // face the public square. There is no continuous wall between them.
 const shed=frame('hudson',1089411),mall=frame('hudson',1088961)
 const yaw=Math.atan2(-143.2,-9.9)
 for(const s of both){
   shed(-5.431,17.52,70.17+s*(43.86*.5-.716),1.55,32.42,1.428)
   const track=s<0?48.24:92.1
   for(const e of both)shed(-26.23+e*(42.22*.5-.718),18.147,track-s*.256,1.402,30.744,.691)
   // The narrow returns above the ends of the tracks, away from the
   // door cut and the two unobstructed wheel runs under the shell.
   shed(-6.628,4.59,track-s*1.416,3.016,8.97,.12)
   const [x,z]=geo.rotate(22.31+s*47.105,.624,yaw)
   mall(50.75+x,25.674,-31.6+z,2.536,35.712,1.497,yaw)
 }
 mall(162,74.75,-47,.537,62.5,.68)
 // The diagonal edge member at 30 Hudson travels 5.41 m over 94 m of
 // rise. Follow its slope in short offsets instead of boxing the taper.
 const angle=Math.atan2(-3,-4.5),n=16
 for(let i=0;i<n;i++){
   const t=(i+.5)/n
   mall(157-3*t,251+94*t,-57-4.5*t,.537,94/n,.68,angle)
 }
}
