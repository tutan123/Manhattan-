'use strict'
// Kestrel. Y up, -Z forward, chest at origin, soles at -1.15.
;(()=>{
window.SwingBody=function SwingBody(k){
 const T=k.T||window.THREE,root=new T.Group(),joints={},bones=[]
 root.name='Kestrel'
 function bone(name,parent,x,y,z=0){
   const b=new T.Bone()
   b.name=name;b.position.set(x,y,z);parent.add(b)
   b.userData.slot=bones.length;bones.push(b);joints[name]=b
   return b
 }
 const hips=bone('hips',root,0,-.21)
 const spine=bone('spine',hips,0,.075)
 const chest=bone('chest',spine,0,.075)
 const neck=bone('neck',chest,0,.366)
 const head=bone('head',neck,0,.09)
 for(const side of [-1,1]){
   const h=side>0?'R':'L'
   const arm=bone('upperArm'+h,chest,side*.193,.31)
   const fore=bone('forearm'+h,arm,0,-.31)
   const hand=bone('hand'+h,fore,0,-.275)
   joints['arm'+h]=arm;joints['fore'+h]=fore
   const grip=new T.Object3D()
   grip.name='emitter'+h;grip.position.y=-.075;hand.add(grip);joints[grip.name]=grip
   const thigh=bone('thigh'+h,hips,side*.105,-.035)
   const shin=bone('shin'+h,thigh,0,-.438)
   bone('foot'+h,shin,0,-.38)
 }
 root.updateMatrixWorld(true)
 const pi=Math.PI,{sin,cos,pow,abs,max,min}=Math
 const blend=(a,b,t)=>a+(b-a)*t,sat=x=>min(1,max(0,x))
 const ramp=t=>(t=sat(t),t*t*(3-2*t))
 const spow=(x,n)=>Math.sign(x)*pow(abs(x),n)
 const V=T.Vector3
 const positions=[],indices=[[],[],[]],weights=[],slots=[],colors=[],uv=[]
 const ink=0x1c2944,night=0x10182f,graphite=0x273552,slate=0x384763,smoke=0x53617a
 const scarlet=0xd72e22,clay=0xdc5317,amber=0xffaf3f,gleam=0xffda88,black=0x080e15
 const fabric=0,shell=1,lens=2
 const colorMap=new Map()
 function color(c){
   if(!colorMap.has(c))colorMap.set(c,new T.Color(c))
   return colorMap.get(c)
 }
 const seams=[]
 function grid(src,material,tint,m,n,point,rev=false,close=false){
   const b=src.bone,off=b.matrixWorld.elements,start=positions.length/3,out=indices[material],c=color(tint)
   // Keep the low-memory suit close to the fitted silhouette.
   const arm=b.name.startsWith('upperArm'),leg=b.name.startsWith('thigh')
   const width=b===chest?.89:arm?.84:leg?.88:1
   const depth=b===chest?.88:width
   const red=color(scarlet),wrap=b.name.startsWith('hand')||b.name.startsWith('foot')
   for(let j=0;j<=n;j++){
     const v=j/n
     for(let i=0;i<=m;i++){
       const u=i/m,p=point(u,v),x=p[0],y=p[1],z=p[2]
       positions.push(width*x+off[12],y+off[13],depth*z+off[14])
       const shade=p[3]??1
       const dye=(wrap||arm&&y<-.46||leg&&y<-.692)&&tint!==amber&&tint!==clay?red:c
       colors.push(dye.r*shade,dye.g*shade,dye.b*shade)
       const mix=src.mix?.(y,x,z),a=mix?.[0]||b,d=mix?.[1]||b,t=mix?.[2]||0
       slots.push(a.userData.slot,d.userData.slot,0,0)
       weights.push(1-t,t,0,0)
       uv.push(u,v)
       if(i<m&&j<n){
         const l=start+(m+1)*j+i,r=l+1,k=l+m+1
         if(rev)out.push(l,r,k,k,r,k+1)
         else out.push(l,k,r,k,k+1,r)
       }
     }
     if(close)seams.push(start+j*(m+1),start+j*(m+1)+m)
   }
 }
 // Horizontal tailoring sections run from bottom to top. Cubic
 // interpolation keeps cuffs and shoulder caps smooth under sidelight.
 function loft(bone,rows,mat,c,opts={}){
   const end=rows.length-1,src={bone,mix:opts.mix},exp=opts.exp||1
   function sample(a,y,d=0){
     let i=0
     while(i<end-1&&rows[i+1][0]<y)i++
     const A=rows[i],B=rows[i+1],prev=rows[max(0,i-1)],next=rows[min(end,i+2)]
     const dy=B[0]-A[0],t=sat((y-A[0])/dy)
     function f(k){
       const v=A[k]||0,w=B[k]||0
       const l=dy*(w-(prev[k]||0))/(B[0]-prev[0])
       const r=dy*((next[k]||0)-v)/(next[0]-A[0])
       return blend(v,w,ramp(t))+t*(1-t)*(l*(1-t)-r*t)
     }
     const rx=max(.0005,f(1))+d,rz=max(.0005,f(2))+d
     const x=spow(sin(a),exp),z=-spow(cos(a),exp)
     const p=[f(3)+rx*x,y,f(4)+rz*z]
     if(opts.shape)opts.shape(p,x,z,y,a)
     return p
   }
   src.p=sample
   const mul=opts.mul||2
   grid(src,mat,c,opts.n||24,mul*end,(u,v)=>{
     const q=v*end,i=min(end-1,Math.floor(q))
     return sample(u*pi*2,blend(rows[i][0],rows[i+1][0],q-i))
   },false,true)
   for(const cap of [0,end]){
     const [y,,,x=0,z=0]=rows[cap]
     grid(src,mat,c,opts.n||24,1,(u,v)=>{
       if(v===0)return [x,y,z]
       return sample(u*pi*2,y)
     },cap!==0,true)
   }
   return src
 }
 function panel(src,mat,c,a,b,lo,hi,offset=.002,m=12,n=3){
   grid(src,mat,c,m,n,(u,v)=>{
     const t=blend(a,b,u)
     const low=typeof lo==='function'?lo(u,t):lo,high=typeof hi==='function'?hi(u,t):hi
     return src.p(t,blend(low,high,v),typeof offset==='function'?offset(u,v):offset)
   },b<a)
 }
 function band(src,mat,c,lo,hi,offset=.002,m=24){panel(src,mat,c,0,2*pi,lo,hi,offset,m,2)}
 function capsule(b,mat,c,from,to,rx,rz=rx,count=10){
   const a=new V(...from),d=new V(...to).sub(a),len=d.length()
   d.normalize()
   const ax=new V().crossVectors(d,abs(d.z)<.92?new V(0,0,1):new V(1,0,0)).normalize()
   const az=new V().crossVectors(ax,d).normalize()
   grid({bone:b},mat,c,count,7,(u,v)=>{
     const f=(v-.5)*pi,l=(v<.5?0:len)+sin(f)*min(rx,rz)
     return a.clone().addScaledVector(d,l).addScaledVector(ax,sin(2*pi*u)*rx*cos(f)).addScaledVector(az,-cos(2*pi*u)*rz*cos(f)).toArray()
   },false,true)
 }
 const suit=loft(chest,[
   [-.269,.031,.045,0,.011],[-.235,.141,.092,0,.014],[-.187,.176,.119,0,.016],
   [-.143,.174,.114,0,.009],[-.075,.156,.099],[-.014,.149,.096,0,-.006],
   [.060,.15,.103,0,-.008],[.129,.174,.121,0,-.004],[.207,.199,.139,0,-.005],
   [.272,.221,.132],[.316,.218,.109],[.338,.187,.093],[.376,.082,.067],[.38,.038,.04]
 ],fabric,ink,{n:40,mul:4,exp:.90,mix:y=>y<-.075?[hips,spine,ramp((y+.16)/.085)]:[spine,chest,ramp((y+.075)/.158)],
 shape(p,x,z,y){
   const pec=sat(1-((y-.22)/.11)**2)
   p[2]+=pec*(z<0?-.014:.009)*sat(1-((abs(x)-.48)/.48)**2)
   p[3]=.86+.14*sat((y+.08)*4)
 }})
 for(const h of [-1,1]){
   const l=pi*h
   panel(suit,fabric,graphite,h*.73,h*2.41,(u)=>-.14+.12*u,.29,.0028,15,12)
   panel(suit,fabric,night,h*1.12,h*2.02,(u)=>-.163+.089*u,(u)=>.075+.085*u,.0046,10,10)
   for(let j=0;j<3;j++){
     const f=u=>.055+j*.031+.066*u
     panel(suit,shell,slate,h*.95,h*1.73,f,u=>f(u)+.006,.0068,9,1)
   }
   // Wing chevrons turn from collarbones to shoulder blades.
   for(const front of [false,true]){
     const a=front?0:l,b=front?h*1.48:h*1.66
     const wing=u=>(front?.147:.092)+(front?.139:.184)*Math.pow(sin(u*1.53),.84)
     panel(suit,shell,scarlet,a,b,u=>wing(u)+.046-.032*u,u=>.345-.038*u,.0058,18,10)
     panel(suit,shell,amber,a,b,u=>wing(u)-.026+.022*u,u=>wing(u)+.029-.019*u,.008,19,4)
     panel(suit,shell,clay,a,b,u=>wing(u)-.026+.022*u,u=>wing(u)-.015+.014*u,.0096,19,1)
     panel(suit,shell,graphite,a,b,u=>wing(u)+.048-.032*u,u=>wing(u)+.069-.049*u,.0085,18,2)
     if(!front){
       panel(suit,shell,graphite,a,b,u=>.223+.087*u,u=>.363-.063*u,.0082,18,9)
       panel(suit,shell,ink,a,h*2.43,u=>.253+.031*u,u=>.363-.024*u,.011,10,5)
       panel(suit,shell,clay,a,h*2.48,u=>.044+.142*u,u=>.070+.121*u,.006,12,2)
       panel(suit,shell,slate,a,h*2.43,u=>.261+.041*u,u=>.265+.041*u,.014,11,1)
       // Three fluted feather panels on each side of a matte spine.
       for(let i=0;i<3;i++){
         const low=u=>.009-.031*i+.089*u
         panel(suit,shell,i===2?ink:graphite,h*3.02,h*2.66,low,u=>low(u)+.022-.008*u,
             (u,v)=>.004+.0015*sin(v*pi),8,3)
       }
       panel(suit,shell,graphite,h*2.56,h*2.24,u=>-.072+.073*u,u=>.136+.044*u,.006,7,10)
       panel(suit,shell,slate,h*2.52,h*2.47,u=>-.049+.009*u,u=>.103+.009*u,.008,4,8)
     }else{
       panel(suit,shell,ink,a,h*.67,u=>.246+.052*u,u=>.367-.036*u,.010,11,5)
     }
   }
   for(let j=0;j<4;j++){
     const f=u=>.085-j*.039+.029*u
     panel(suit,fabric,graphite,h*.027,h*(.63+.018*j),f,u=>f(u)+.030-.006*u,
       (u,v)=>.002+.003*sin(pi*v)*sin(pi*u),9,4)
   }
 }
 // Raised ceramic housing and status lamp between the shoulders.
 panel(suit,shell,black,pi-.106,pi+.106,.256,.351,.015,8,9)
 panel(suit,shell,graphite,pi-.092,pi+.092,.267,.344,.017,8,7)
 panel(suit,lens,amber,pi-.042,pi+.042,.282,.327,.019,6,5)
 band(suit,shell,black,-.126,-.074,.008,40)
 band(suit,shell,slate,-.094,-.088,.009,40)
 for(let j=0;j<8;j++){
   const t=j*pi/4
   panel(suit,shell,graphite,t-.26,t+.26,-.119,-.078,(u,v)=>.01+.006*sin(pi*u)*sin(pi*v),8,4)
   panel(suit,shell,j%4?smoke:amber,t-.116,t+.116,-.107,-.098,.0175,6,1)
 }
 const collar=loft(neck,[[-.067,.101,.096],[.006,.082,.079],[.042,.074,.07],[.093,.065,.064],[.146,.063,.062]],fabric,night,{n:24})
 band(collar,shell,graphite,-.011,.015,.003)
 band(collar,shell,clay,.011,.016,.004)
 const mask=loft(head,[
   [-.044,.02,.035,0,-.052],[-.026,.059,.078,0,-.029],[.016,.079,.099,0,-.014],
   [.065,.09,.114,0,-.002],[.117,.094,.111,0,.004],[.157,.087,.099,0,.006],
   [.184,.07,.075,0,.006],[.202,.041,.049,0,.009],[.209,.001,.002,0,.01]
 ],shell,ink,{n:40,mul:4,exp:.92})
 const rise=t=>.064+.019*t*t
 panel(mask,shell,black,-1.71,1.71,(u,t)=>rise(t)-.017,(u,t)=>.128-.004*abs(t),.003,38,7)
 panel(mask,lens,clay,-1.60,1.60,(u,t)=>rise(t)-.005,(u,t)=>.115-.003*abs(t),.005,40,5)
 panel(mask,lens,amber,-1.51,1.51,(u,t)=>rise(t)+.003,(u,t)=>.111,.0068,42,4)
 panel(mask,lens,gleam,-1.28,1.28,(u,t)=>.102-.004*t*t,(u,t)=>.107-.003*t*t,.0078,35,1)
 for(const h of [-1,1]){
   panel(mask,shell,graphite,h*.085,h*1.54,u=>-.026+.049*u,u=>.048+.031*u,.003,16,6)
   panel(mask,shell,slate,h*.19,h*1.36,u=>-.003+.055*u,u=>.002+.056*u,.0046,14,1)
   panel(mask,shell,graphite,h*.16,h*2.92,u=>.148-.086*u,u=>.206-.018*u,.0028,20,9)
   panel(mask,shell,scarlet,h*1.32,h*2.99,u=>.149-.064*u,u=>.159-.049*u,.0046,18,3)
   panel(mask,shell,amber,h*1.49,h*3.14,u=>.137-.084*u,u=>.144-.076*u,.005,18,2)
   for(let i=0;i<3;i++){
     const slot=u=>.065-.053*u-i*.009
     panel(mask,shell,slate,h*2.02,h*2.97,slot,u=>slot(u)+.0045,.0038,12,2)
   }
   capsule(head,shell,night,[h*.091,.05,.01],[h*.091,.08,.018],.012,.024)
   capsule(head,shell,clay,[h*.099,.061,.005],[h*.099,.073,.011],.008,.011)
 }
 for(const h of [-1,1]){
   const s=h>0?'R':'L',arm=joints['upperArm'+s],fore=joints['forearm'+s],hand=joints['hand'+s]
   const thigh=joints['thigh'+s],shin=joints['shin'+s],foot=joints['foot'+s]
   const sleeve=loft(arm,[
     [-.625,.022,.028],[-.571,.034,.039],[-.515,.041,.046],[-.404,.054,.059,h*.003,-.009],
     [-.36,.053,.06,h*.004,-.004],[-.31,.045,.047,0,.009],[-.277,.046,.055,0,.006],
     [-.21,.058,.077,0,-.003],[-.145,.059,.076,0,-.006],[-.093,.061,.076],
     [-.041,.073,.085,-h*.008], [.008,.081,.081,-h*.012],[.051,.065,.068,-h*.016],[.079,.04,.039,-h*.021],[.09,.002,.002,-h*.021]
   ],fabric,graphite,{n:24,mul:3,mix:y=>y<-.47?[fore,hand,ramp((-y-.555)/.049)]:[arm,fore,ramp((-y-.265)/.086)]})
   panel(sleeve,shell,scarlet,h*.1,h*3.22,u=>-.076+.063*cos(2*u*pi),u=>.078,.0048,24,13)
   panel(sleeve,shell,graphite,h*.77,h*2.26,u=>-.074+.033*cos(2*u*pi),u=>-.064+.034*cos(2*u*pi),.007,12,3)
   panel(sleeve,shell,slate,h*1.08,h*1.96,u=>-.055+.015*cos(2*u*pi),u=>-.049+.015*cos(2*u*pi),.007,11,3)
   panel(sleeve,shell,amber,h*.05,h*3.24,u=>-.113+.06*cos(2*u*pi),u=>-.085+.066*cos(2*u*pi),.0055,23,4)
   panel(sleeve,fabric,night,h*.81,h*2.46,u=>-.263+.016*sin(u*pi),u=>-.16+.03*cos(2*u*pi),.003,12,7)
   panel(sleeve,shell,ink,h*1.82,h*4.40,-.359,-.276,.004,14,5)
   panel(sleeve,shell,slate,h*2.42,h*3.61,u=>-.316-.02*sin(pi*u),u=>-.304+.018*sin(pi*u),.006,10,5)
   band(sleeve,fabric,night,-.573,-.385,.004)
   panel(sleeve,shell,slate,h*.04,h*3.21,u=>-.56+.016*cos(2*u*pi),u=>-.409-.018*cos(2*u*pi),.008,19,7)
   for(let a=0;a<2;a++)panel(sleeve,shell,a?clay:amber,h*(1.16+.43*a),h*(1.38+.43*a),-.549,-.424,.0096,4,4)
   band(sleeve,shell,black,-.579,-.553,.006)
   band(sleeve,shell,amber,-.563,-.557,.008)
   const palm=loft(hand,[[-.116,.014,.03],[-.095,.024,.046],[-.055,.028,.048],[-.014,.027,.04],[.017,.028,.033]],fabric,night,{n:16,exp:.80})
   panel(palm,shell,graphite,h*.63,h*2.69,-.085,-.023,.0028,11,4)
   for(let i=0;i<4;i++){
     const z=(i-1.5)*.021,y=-.089+.004*abs(i-1),len=[.043,.048,.044,.034][i]
     const P=[.009*h,y,z],M=[.005*h,y-len,z*1.04],Q=[-.018*h,y-len-.021,z],R=[-.036*h,y-len-.01,z]
     capsule(hand,fabric,ink,P,M,.0108,.010,8)
     capsule(hand,fabric,ink,M,Q,.010,.0096,8)
     capsule(hand,fabric,night,Q,R,.009,.009,8)
     capsule(hand,shell,i===0?amber:slate,[.018*h,y+.005,z],[.018*h,y-.006,z],.007,.008,8)
   }
   capsule(hand,fabric,graphite,[-.009*h,-.041,-.027],[-.036*h,-.075,-.039],.018,.018)
   capsule(hand,fabric,ink,[-.036*h,-.075,-.039],[-.049*h,-.102,-.025],.014,.015)
   const leg=loft(thigh,[
     [-.859,.036,.04],[-.809,.043,.049],[-.727,.046,.054,0,.008],[-.626,.062,.072,-h*.004,.026],
     [-.564,.068,.076,-h*.003,.029],[-.502,.061,.061,0,.014],[-.441,.059,.069,0,-.008],
     [-.401,.062,.072,0,-.006],[-.338,.071,.083,0,-.005],[-.24,.086,.102,h*.004,-.01],
     [-.137,.091,.113,h*.001,-.007],[-.063,.091,.116,-h*.006,.003],[.006,.086,.12,-h*.009,.016],
     [.062,.067,.102,-h*.009,.01],[.089,.025,.047]
   ],fabric,ink,{n:28,mul:3,mix:y=>y<-.63?[shin,foot,ramp((-y-.76)/.088)]:[thigh,shin,ramp((-y-.377)/.125)]})
   panel(leg,fabric,graphite,h*.65,h*2.62,u=>-.398+.068*u,u=>-.045-.043*sin(pi*u),.0026,16,12)
   panel(leg,fabric,night,h*1.05,h*1.99,u=>-.354+.054*u,u=>-.122+.045*u,.0044,10,8)
   panel(leg,shell,slate,h*1.12,h*1.25,-.313,-.102,.0068,4,5)
   panel(leg,shell,clay,h*1.13,h*1.246,-.227,-.145,.008,4,4)
   panel(leg,fabric,graphite,h*2.32,h*2.66,u=>-.366+.038*u,u=>-.105-.12*u,.004,8,10)
   panel(leg,shell,slate,h*2.36,h*2.43,-.287,-.159,.007,4,9)
   panel(leg,shell,clay,h*2.37,h*2.44,-.201,-.171,.008,4,3)
   for(let i=0;i<3;i++){
     const f=u=>-.507+.022*i+.014*sin(u*pi)
     panel(leg,fabric,night,h*2.16,h*4.12,f,u=>f(u)+.011,.003,13,2)
   }
   panel(leg,shell,graphite,-.97,.97,u=>-.448-.038*sin(pi*u),u=>-.412+.04*sin(pi*u),.0056,16,8)
   panel(leg,shell,slate,-.64,.64,u=>-.428-.026*sin(pi*u),u=>-.415+.026*sin(pi*u),.0095,12,6)
   band(leg,shell,night,-.803,-.602,.0046)
   panel(leg,shell,graphite,h*.14,h*3.02,-.789,u=>-.604+.052*sin(pi*u),.007,18,8)
   panel(leg,shell,slate,-.39,.39,-.747,-.603,.0095,8,7)
   panel(leg,shell,amber,h*1.53,h*1.78,-.758,-.598,.0092,4,6)
   panel(leg,shell,clay,h*1.90,h*2.02,-.718,-.617,.0095,3,5)
   for(const j of [0,.028]){
     panel(leg,shell,j?slate:amber,pi-1,pi+1,u=>-.782+.018*abs(u*2-1)+j,u=>-.769+.018*abs(u*2-1)+j,.0116,14,2)
   }
   const shoe=loft(foot,[
     [-.087,.049,.129,0,-.062],[-.083,.055,.138,0,-.062],[-.066,.058,.142,0,-.062],
     [-.041,.057,.138,0,-.061],[-.021,.055,.125,0,-.048],[.011,.05,.084,0,-.023],
     [.046,.048,.063,0,-.004],[.073,.044,.054]
   ],shell,night,{n:24,exp:.79,shape(p,x,z,y){
     p[0]=p[0]*(1-.11*z)-.008*h*max(0,-z)
     if(z<-.51)p[1]+=.014*sat((-z-.51)*2)
   }})
   band(shoe,shell,slate,-.075,-.066,.0026)
   panel(shoe,shell,clay,h*.61,h*3.12,u=>-.058+.017*u,u=>-.049+.029*u,.0048,15,3)
   for(let j=0;j<5;j++){
     const z=.028-.038*j
     for(const side of [-1,1]){
       capsule(foot,fabric,j===0?clay:graphite,[.003*side,-.083,z-.018],[.035*side,-.083,z],.006,.008,8)
     }
   }
 }
 const g=new T.BufferGeometry(),face=[]
 indices.forEach((list,i)=>{
   g.addGroup(face.length,list.length,i)
   for(const v of list)face.push(v)
 })
 g.setIndex(face)
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute(slots,4))
 g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
 g.computeVertexNormals()
 const normal=g.getAttribute('normal'),v=new V(),q=new V()
 for(let i=0;i<seams.length;i+=2){
   const l=seams[i],r=seams[i+1]
   v.fromBufferAttribute(normal,l).add(q.fromBufferAttribute(normal,r)).normalize()
   normal.setXYZ(l,v.x,v.y,v.z);normal.setXYZ(r,v.x,v.y,v.z)
 }
 const mat=(name,roughness,metalness)=>new T.MeshStandardMaterial({name,roughness,metalness,vertexColors:true})
 const materials=[mat('Kestrel • knit',.68,.025),mat('Kestrel • ceramic',.41,.21),mat('Kestrel • sun shield',.23,.36)]
 materials[2].emissive.setRGB(.19,.035,.003)
 for(const m of materials)k.inMotion?.(m)
 // LiveShade tests the material slot for visibility before drawing the
 // shared depth mesh. Three's ordinary draws inspect individual groups.
 materials.visible=true
 const mesh=new T.SkinnedMesh(g,materials)
 mesh.name='Kestrel • pressure suit'
 mesh.bind(new T.Skeleton(bones))
 mesh.boundingSphere=new T.Sphere(new V(),1.75)
 mesh.frustumCulled=false
 mesh.castShadow=false;mesh.receiveShadow=true
 root.add(mesh)
 k.actorLight?.skin?.(mesh)
 function dispose(){
   k.actorLight?.removeSkin?.(mesh)
   root.removeFromParent()
   mesh.skeleton.dispose()
   g.dispose()
   materials.forEach(m=>m.dispose())
 }
 return {root,joints,mesh,dispose}
}
})()
