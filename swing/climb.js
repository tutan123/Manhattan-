'use strict'
// Kestrel surface locomotion. World position remains a swept cylinder. A
// handhold is never permission to walk through a wall or over an overhang.
;(()=>{
const {sin,cos,abs,min,max,atan2,hypot,exp}=Math, R=.34,H=1.15
const clamp=(x,a=0,b=1)=>max(a,min(b,x))
const curve=x=>(x=clamp(x),x*x*(3-2*x))
const rise=(a,b,t)=>curve((t-a)/(b-a))
const mix=(a,b,t)=>a+(b-a)*t
const damp=(a,b,k,dt)=>mix(a,b,1-exp(-k*dt))
window.SwingClimb=function(city,hit){
 const nearby=[],n={},contact={},start={}
 const express={forward:1,steer:0,boost:true,walk:false}
 const overhang=window.SwingOverhang?.(city,hit)
 function move(s,input,dt,x,y,z){
   start.x=s.x;start.y=s.y;start.z=s.z
   s.x=x;s.y=y;s.z=z
   hit.resolve(s,start,input,dt)
 }
 // Secondary contact search is necessary on convex corners. At the end
 // of a lateral step the old tangent points away from the next face.
 function find(s,w,reach=R+.075){
   let best=Infinity,found=false
   const right=w.along>0?1:-1
   for(const p of city.near(s.x,s.z,reach,nearby)){
     // Retain an existing fingertip grip all the way to the collision
     // cylinder's upper limit. Be choosier when finding a new wall.
     if(p.top<=s.y-H+1e-7||!p.foundation&&p.base>s.y+(p.key===w.key?.64:.44))continue
     const d=hit.surface(p,s.x,s.z,n)
     if(d>reach||d<R-.001)continue
     const dot=n.x*w.x+n.z*w.z
     if(dot<-.28)continue
     const front=right*(n.x*w.z-n.z*w.x)
     // Concave corner. Turn onto the blocking face, rather than pushing
     // into it forever. Prefer the current wall in the absence of input.
     // A sideways hand adjustment beneath a sign is still a vertical
     // climb. Favour the wall ahead within one hand's reach so that
     // touching the edge of a marquee cannot turn W through 90°.
     const bypass=w.skirt||w.haul?.skirt
     const around=!bypass&&front<-.67&&abs(w.along)>.12&&d<R+.005
     const score=d+(bypass?.094:.03)*(1-dot)-(around?.08:0)-(dot>.995&&p.top>w.top?.001:0)
     if(score>=best)continue
     Object.assign(contact,{x:n.x,z:n.z,distance:d,top:p.top,base:p.base,id:p.id,key:p.key})
     best=score;found=true
   }
   return found?contact:null
 }
 // Height of a *local* landing, not the highest roof in the column.
 // A canopy overhead must neither pull us up nor block a low platform.
 function deck(x,z,height,margin=0,limit=.48){
   let floor=-Infinity
   for(const p of city.near(x,z,max(.03,.001-margin),nearby)){
     if(p.top>height+limit||p.top<=floor||hit.surface(p,x,z,n)>-margin)continue
     floor=p.top
   }
   return floor
 }
 function catchWall(s,input,zip){
   const w=s.wall
   if(!w||input.dive||s.climb||s.mantle||w.top-s.floor<.46)return false
   const into=-(w.x*input.dx+w.z*input.dz)
   // Contact acquisition extends 45 mm beyond the impact cylinder. A
   // jump can reach that band a tick before the solver removes speed.
   const impact=max(s.wallImpact||0,s.pushOff?-s.vx*w.x-s.vz*w.z:0)
   if(s.time<s.offUntil){
     // The cooldown prevents grabbing the wall we just kicked away
     // from. A real opposite face can be closer than a full jump.
     const kick=s.pushOff
     if(!kick||kick.cast||input.swing||s.time-kick.at<.095||impact<3||
       -w.x*sin(kick.from)+w.z*cos(kick.from)>-.69)return false
   }
   const x=w.x,z=w.z,side=s.vx*z-s.vz*x
   // A shallow approach still has useful velocity along the face.
   // Carry it into a banked run instead of bringing it to an abrupt halt.
   const flank=!zip&&!input.walk&&!s.grounded&&input.forward>.35&&
     abs(side)>8.6&&into>.08&&into<.68&&impact>1
   if(!zip){
     const deliberate=into>.38||into>.18&&input.walk||flank
     const incoming=!s.grounded&&!input.swing&&impact>5&&into>-.16
     if(!deliberate&&!incoming)return false
     if(!deliberate&&s.vy< -29)return false
   }
   const initial=clamp(s.vy,-4,input.boost?14:7)
   const moving=input.forward>.15||into>.28
   const up=flank?clamp(initial,0,3):moving?max(initial,min(input.boost?9:2.7,impact*.58)):min(0,initial)
   const along=flank?clamp(side,-25,25):abs(input.steer)>.12?clamp(side,-4,4):0
   s.climb={...w,age:0,travel:0,run:input.boost||flank?1:0,along,up,speed:hypot(along,up),floor:s.floor,
     approach:s.grounded&&!zip?s.wallReady||0:0,
     lane:flank?Math.sign(side):0,cruise:min(25,abs(side)),curving:0,
     fromZip:!!zip,crest:!!zip?.roof&&zip.id===w.id,effort:0,grip:!!input.swing}
   s.grounded=false;s.trick=null;s.zip=null;s.wallRun=true;s.airKick=true;s.vault=0
   s.pushOff=null;s.departAt=null;s.offUntil=0
   s.vx=z*along;s.vz=-x*along;s.vy=up;s.yaw=atan2(-x,z)
   s.plunge=s.freeAge=s.tight=0;s.lastWall=0;s.onRoof=false
   return true
 }
 function release(s,mode){
   const c=s.climb
   if(!c)return
   s.climb=null;s.wall=null;s.wallRun=false;s.grounded=false
   s.offUntil=s.time+(mode==='drop'?.26:.42)
   if(mode==='drop'){
     const out=3.2+min(1,abs(c.along)*.12)
     s.vx=c.x*out+c.z*c.along*.74;s.vz=c.z*out-c.x*c.along*.74
     s.vy=min(c.up,-3)
   }else{
     const push=mode==='swing'?16:10.8
     s.vx=c.x*push+c.z*c.along*.82
     s.vz=c.z*push-c.x*c.along*.82
     s.vy=mode==='swing'?17:13+clamp(c.up*.36,0,5)
     s.launchTime=0;s.airKick=true
     // The trailing foot is the pivot. A running transfer should
     // continue around that shoulder, not snap through the other side
     // when a vertical launch has two equally short paths to turn.
     const from=atan2(-c.x,c.z),angle=atan2(s.vx,-s.vz)-from
     let turn=atan2(sin(angle),cos(angle))
     if(abs(c.along)<.24)turn=(c.wallPhase>.5?1:-1)*Math.PI
     s.pushOff={at:s.time,from,turn,sign:Math.sign(turn),cast:mode==='swing'}
     if(s.alley&&mode==='jump'){
       s.pushOff.span=clamp(s.alley.width/push*.95,.187,.365)
     }
   }
 }
 // A deliberate second zip on a face pulls the rider to its first
 // usable terrace. Keep the actual wall solver in charge on setbacks.
 function haul(s,input){
   const c=s.climb
   if(!c)return false
   if(c.haul){c.tow=null;c.haul=null;c.lane=0;return true}
   if(!s.alley&&-c.x*input.fx-c.z*input.fz<.58||input.pitch<-.44)return false
   c.fromZip=false
   c.lane=0;c.crest=false
   c.haul={age:0,stuck:0,castAt:-1,arm:c.wallPhase>.5?1:-1}
   return true
 }
 // A tap climbs a single step of the skyline. Keeping the trigger
 // down can carry momentum over a terrace to the next recessed wall.
 // Stay on this building, and require a continuous, walkable deck.
 function nextFace(s,m,input){
   if(!input.zipHeld||!s.onRoof||(!m.wall.haul&&!m.wall.fromZip)||
      input.walk||input.dive||input.forward<-.1||abs(input.steer)>.18)return null
   const fx=-m.x,fz=-m.z
   if(!m.alley&&fx*input.fx+fz*input.fz<.71)return null
   const h=s.floor,x=s.x,z=s.z
   for(const p of city.near(x+fx*4,z+fz*4,4.6,edges)){
     if(p.id!==m.wall.id||p.top<h+1.7||!p.foundation&&p.base>h+.28)continue
     let dist=0
     for(let i=0;i<22;i++){
       const px=x+dist*fx,pz=z+dist*fz
       if(deck(px,pz,h,.045,.22)<h-.15)break
       const d=hit.surface(p,px,pz,n)
       if(d<R+.08){
         if(fx*n.x+fz*n.z<-.53)return {id:p.id,dx:fx,dz:fz,fx,fz,forward:1,
           steer:0,walk:false,boost:false,until:s.time+1.35,ox:x,oz:z,limit:dist+.14}
         break
       }
       if(!hit.clear(px,h+H+.19,pz,R,H,.73))break
       dist+=min(.42,d-R)
       if(dist>8.1)break
     }
   }
   return null
 }
 function draw(s,c,h,dt){
   h.age+=dt
   h.stuck=!c.bridge&&c.speed<.05&&h.age>.29?h.stuck+dt:0
   if(h.stuck>.31||h.age>28){c.haul=c.tow=null;return}
   if(c.tow&&(c.tow.y-s.y<.81||h.age-h.castAt>.73||c.bridge))c.tow=null
   if(!c.tow&&h.age>=h.castAt+.85&&!c.bridge&&c.top-s.y>3.25){
     const u=.24*h.arm,d=-(c.distance-.042)+(c.relief||0)
     const x=s.x+c.z*u+c.x*d,z=s.z-c.x*u+c.z*d,y=min(c.top-.19,s.y+20)
     const end=hit.clipCamera(s,{x,y,z},.023)
     if(end.y<s.y+2.1)return
     c.tow={x:end.x,y:end.y,z:end.z,side:h.arm,age:0}
     s.side=h.arm
     h.castAt=h.age;h.arm=-h.arm
   }
   if(c.tow)c.tow.age=h.age-h.castAt
 }
 // A handrail inside the lip requires a higher, longer vault. Require
 // the rail to be low and thin, then test the landing behind it.
 // A curved facade's narrow corner trim can point 35° away from
 // the rail. Project depth along the travel direction on those faces.
 const rims=[]
 function hurdle(s,c,input,bx,bz){
   for(const p of city.near(bx,bz,1.49,rims)){
     if(p.foundation||p.id!==c.id||abs(p.base-c.top)>.37||
        p.top-p.base<.48||p.top-p.base>1.35)continue
     const d=hit.surface(p,bx,bz,n)
     if(d<.41||d>1.42||n.x*c.x+n.z*c.z<.78)continue
     const dist=d/(n.x*c.x+n.z*c.z)
     const x=u=>bx-c.x*u,z=u=>bz-c.z*u
     if(hit.surface(p,x(dist+.29),z(dist+.29),n)<.08||n.x*c.x+n.z*c.z>-.71)continue
     const high=p.top+H+.56
     if(!hit.clear(s.x,s.y,s.z,R,H,high+.75-s.y))continue
     let depth=0,top
     for(let u=.07;u<3.65;u+=.14){
       if(!hit.clear(x(u),high,z(u),R,H+.44,.83))break
       if(u<dist+.67)continue
       const level=deck(x(u),z(u),p.base,-.38,.18)
       if(abs(level-p.base)>.16||!hit.clear(x(u),level+H+.012,z(u),.38,H,high+.76-level-H))break
       if(deck(x(u),z(u),p.base,.03,.18)<level-.005)continue
       if(deck(x(u),z(u),level,.36,.15)<level-.08)continue
       top=level;depth=u
       if(u>=dist+(input.walk?1.35:input.forward>.25?2.44:1.68))break
     }
     if(depth<dist+1.12)continue
     const span=input.walk?.91:.767
     s.mantle={x:c.x,z:c.z,bx,bz,depth,top,offset:0,span,t:0,age:0,fast:true,
       rail:{at:dist+.032,top:p.top},startY:s.y,startV:c.up,wall:c,startD:c.distance,
       side:c.wallPhase>.5?-1:1,coast:input.forward>.25?min(input.walk?2:10,4*(depth-dist)):0}
     s.climb=null;s.wallRun=false;s.wall=null;s.grounded=false
     return true
   }
   return false
 }
 // Stand on the first clear roof behind this particular lip. Check both
 // the landing and the arc above it. The subsequent sweep still catches
 // a narrow obstruction between these probes.
 function crest(s,c,input){
   const bx=s.x-c.x*c.distance,bz=s.z-c.z*c.distance
   const h=c.top,run=c.run>.58&&!input.walk
   if(hurdle(s,c,input,bx,bz))return true
   let room=0,level=h
   for(const d of [.09,.34,.62,.88,1.10,1.44,1.84,2.38,2.96,3.48]){
     const x=bx-c.x*d,z=bz-c.z*d
     const center=deck(x,z,h,.008)
     if(center<h-.09)break
     // A coping stone can sit just behind the outer edge. The feet
     // need to clear the entire bevel, not just the contact centre.
     const y=deck(x,z,h,-R+.0001)
     if(!hit.clear(x,y+H+.016,z,R,H,.97))break
     level=max(level,y)
     if(center<level-.003)continue
     room=d
     if(room>=1.1&&!run)break
   }
   const narrow=room===.09
   if(narrow){
     // Reach directly up a shallow setback when a taller face is
     // within arm's reach. A shoulder-wide shelf under the next wall
     // cannot take a regular forward step.
     const above=find({x:s.x,y:h+H+.10,z:s.z},c,.99)
     if(above&&above.top>h+.55&&above.x*c.x+above.z*c.z>.8)return false
     // A sign or parapet can be a single boot deep. Centre the stance
     // before its back edge, with solid bearing under both feet. A taller
     // cap past the landing need not lift us onto an unsupported corner.
     const x=bx-c.x*.16,z=bz-c.z*.16
     if(!hit.clear(x,h+H,z,R+.004,H,.97)||
        deck(x+c.z*.16,z-c.x*.16,h,.15,.003)<h-.003||
        deck(x-c.z*.16,z+c.x*.16,h,.15,.003)<h-.003)return false
     room=.16;level=h
   }
   if(!room||!hit.clear(s.x,s.y,s.z,R,H,max(.85,level+H+.868-s.y)))return false
   const fast=run&&room>=1.84
   if(!fast&&level-s.y>.39)return false
   const span=fast?.56:mix(.64,.49,c.run)
   const depth=fast?min(room,input.forward>.25?3.48:2.38):min(room,1.1)
   if(deck(bx-c.x*depth,bz-c.z*depth,level,.005,.003)<level-.003)return false
   // Both boots should fit. At a re-entrant corner a perfectly straight
   // pull can leave one shoe over open air. Bias the landing by up to
   // half a step if the whole swept path is on the same clear terrace.
   let offset=0
   const tx=bx-c.x*depth,tz=bz-c.z*depth
   if(!narrow&&deck(tx,tz,level,.39,.025)<level-.07){
     for(const shift of [.25,-.25,.46,-.46]){
       if(deck(tx+c.z*shift,tz-c.x*shift,level,.39,.025)<level-.07)continue
       let clear=true
       for(let u=.1;u<1.01;u+=.1){
         const x=bx+(c.z*shift-c.x*depth)*u,z=bz-(c.x*shift+c.z*depth)*u
         if(deck(x,z,level,.006,.025)<level-.07||!hit.clear(x,level+H+.01,z,.37,H,.98)){
           clear=false;break
         }
       }
       if(clear){offset=shift;break}
     }
   }
   s.mantle={x:c.x,z:c.z,top:level,bx,bz,depth,offset,span,t:0,age:0,fast,alley:!!s.alley,
     startY:s.y,startV:c.up,wall:c,startD:c.distance,side:c.wallPhase>.5?-1:1,
     coast:input.forward>.25?min(fast?11:3.4,input.walk?2.1:input.boost?17:10):0}
   s.climb=null;s.wallRun=false;s.wall=null;s.grounded=false
   return true
 }
 // Test the outside of the *standing* roof. A setback just below the
 // rim, another tower behind a party wall or a canopy without a back
 // must never be treated as a continuation of the supporting surface.
 const edges=[]
 function ledge(s,input){
   if(!s.onRoof||!s.grounded||s.mantle||s.climb||hypot(s.vx,s.vz)>3.4)return null
   const h=s.floor
   let lip=null,best=2
   for(const p of city.near(s.x,s.z,1.1,edges)){
     if(abs(h-p.top)>.015||!p.foundation&&p.base>h-1.42)continue
     const d=-hit.surface(p,s.x,s.z,n)
     if(d<-.012||d>1.04)continue
     const x=n.x,z=n.z,facing=x*input.fx+z*input.fz
     const score=d-.25*facing
     if(score>=best)continue
     const bx=s.x+x*d,bz=s.z+z*d
     const px=bx+x*R,pz=bz+z*R
     if(city.ground(px,pz)>h-1.86||!hit.clear(px,h-.52,pz,R,H+.18,2.42)||
        !hit.clear(px+x*.012,h-.52,pz+z*.012,R,H+.18,2.42))continue
     // Both hands must be able to rest on the same rim, including at
     // concave corners. Use the signed distance on the actual polygon.
     if(abs(hit.surface(p,bx+z*.235,bz-x*.235,n))>.048||
        abs(hit.surface(p,bx-z*.235,bz+x*.235,n))>.048)continue
     const depth=max(.48,d)
     if(deck(bx-x*depth,bz-z*depth,h,.04,.03)<h-.02||
        !hit.clear(bx-x*depth,h+H+.01,bz-z*depth,.4,H,.95)||
        !hit.clear(bx,h+H+.01,bz,.4,H,.95))continue
     lip={x,z,bx,bz,d,depth,top:h,id:p.id,key:p.key,base:p.base}
     best=score
   }
   return lip
 }
 function lower(s,input){
   const lip=ledge(s,input)
   if(!lip)return false
   const {x,z,bx,bz,top,depth}=lip
   const wall={...lip,distance:R,age:.7,travel:0,run:0,along:0,up:0,
     speed:0,floor:top-2.5,lane:0,cruise:0,curving:0,effort:0,grip:false}
   const turn=atan2(-x,z)-input.yaw
   s.mantle={x,z,bx,bz,top,depth,wall,down:true,offset:0,span:1.08,
     t:1,age:0,fast:false,startY:top-.434,startV:0,startD:R+.008,coast:0,
     yaw:input.yaw,turn:atan2(sin(turn),cos(turn)),side:sin(turn)<0?-1:1}
   s.vx=s.vy=s.vz=0;s.onRoof=s.grounded=false;s.wall=null;s.lip=false;s.lipInfo=null
   return true
 }
 function cross(s,input,dt){
   const m=s.mantle
   m.age+=dt
   const t=m.t=m.down?1-clamp((m.age-.214)/(m.span-.214)):min(1,m.age/m.span)
   // Finish the rise on the outside of the wall. Using the wall plane
   // as the pivot keeps the capsule out of the parapet on shallow ledges.
   const pivot=m.fast?.276:.47
   const u=clamp((t-pivot)/(1-pivot))
   // The leading foot travels past the edge first. Match forward
   // velocity at hand-off so landing doesn't reset the run-up.
   const v=clamp(m.coast*m.span*(1-pivot)/(m.depth+m.startD),0,1.65)
   const push=u*u*(3-2*u+v*(u-1))
   let gap=mix(m.startD,-m.depth,push)+(m.down?(m.depth-m.wall.d)*(1-rise(0,.32,m.age)):0)
   const riseTo=m.top+H-m.startY
   const launch=clamp(m.startV*m.span*pivot/riseTo,.22,1.63)
   const p=clamp(t/pivot)
   let y=m.startY+riseTo*p*(launch+(3-2*launch)*p+(launch-2)*p*p)
       +(m.fast?.57:.065)*sin(Math.PI*rise(.155,m.fast?.914:.79,t))
   if(m.rail){
     // Arrive over the bar at the apex. Match the outgoing running
     // speed after the knees have gone past the obstacle.
     const rail=m.rail.at,side=m.depth-rail,before=t<.54
     const k=before?clamp((t-.235)/.305):clamp((t-.54)/.46)
     const speed=min(6,1.75*(m.startD+rail)/(.305*m.span),2*side/(.46*m.span))
     gap=before?mix(m.startD,-rail,k*k*(3-2*k))+.305*m.span*speed*k*k*(1-k)
       :-rail-side*k*k*(3-2*k)-.46*m.span*k*(1-k)*(speed*(1-k)-m.coast*k)
     y+=(m.rail.top-m.top-.225)*rise(.096,.48,t)*(1-rise(.60,.97,t))
   }
   const across=m.offset*rise(.21,.87,t)
   const x=m.bx+m.x*gap+m.z*across,z=m.bz+m.z*gap-m.x*across
   if(m.down)s.grounded=false
   s.vx=(x-s.x)/dt;s.vz=(z-s.z)/dt;s.vy=(y-s.y)/dt
   move(s,input,dt,x,y,z)
   s.yaw=atan2(-m.x,m.z)
   if(m.down){
     if(t>0&&hypot(s.x-x,s.z-z,s.y-y)<.18)return
     s.mantle=null;s.vx=s.vy=s.vz=0
     if(t===0&&s.wall&&s.wall.x*m.x+s.wall.z*m.z>.96){
       s.climb=Object.assign(m.wall,s.wall,{floor:s.floor,fromLip:true})
       s.wall=s.climb;s.wallRun=true;s.grounded=s.onRoof=false;s.airKick=true
     }else s.onRoof=s.grounded&&s.floor>input.floor+.46
     return
   }
   if(t<1&&hypot(s.x-x,s.z-z,s.y-y)<.18)return
   s.mantle=null;s.offUntil=s.time+.04
   const running=input.forward>.25
   const speed=running?min(m.fast?11:3.4,input.walk?2.1:input.boost?17:10):0
   s.vx=-m.x*speed;s.vz=-m.z*speed;s.vy=0
   s.landTime=.03;s.impact=m.fast?9:5
   s.onRoof=s.grounded&&s.floor>input.floor+.5
   s.roofUntil=s.time+.23
   s.crossing=nextFace(s,m,input)
 }
 // Look a stride and a half along the wall. Spring over a sill, tuck
 // under a projecting sign. A fascia with room above it is a hurdle.
 function sidestep(s,c,dt){
   c.ramp=0
   if(abs(c.along)<.07||abs(c.up)>1.42||c.bridge)return 0
   const reach=clamp(.205*abs(c.along),.27,3.28)*Math.sign(c.along)
   const ax=c.z*reach,az=-c.x*reach
   let target=s.y
   for(const p of city.near(s.x+.5*ax,s.z+.5*az,abs(reach)*.5+.37,nearby)){
     if(p.key===c.key||p.top<=s.y-H-.055||p.base>=s.y+.701&&!p.foundation)continue
     const duck=!p.foundation&&p.base>s.y-.16&&p.base-.725>s.floor+H
     const rise=p.top+H-s.y
     if(!duck&&rise>1.44)continue
     if(hit.surface(p,s.x+ax,s.z+az,n)>=R-.001&&
        hit.surface(p,s.x+ax*.5,s.z+az*.5,n)>=R-.001)continue
     const toward=duck?p.base-.73:p.top+H+.071
     if(!hit.clear(s.x,toward,s.z,R,H,.65))continue
     target=duck?min(target,toward):max(target,toward)
   }
   if(target===s.y)return 0
   const speed=clamp(.66*abs(c.along),2.63,10.6)
   c.ramp=clamp((target-s.y)*17,-speed,speed)
   return c.ramp*dt
 }
 // A diagonal skybridge can have no outer wall directly above the
 // approach. Look left and right for a short shuffle under the span.
 // Require continuous support from the current wall and room overhead
 // to resume climbing. Never push out into air to bypass an obstruction.
 function aroundSpan(s,c,h,p){
   let mask=3
   for(let i=1;i<=15&&mask;i++)for(const side of [-1,1]){
     const bit=side>0?1:2
     if(!(mask&bit))continue
     const d=i*.18,x=s.x+side*c.z*d,z=s.z-side*c.x*d
     if(!hit.clear(x,s.y,z,R,H,.6399)||find({x,y:s.y,z},c,R+.015)?.key!==c.key){
       mask&=~bit
       continue
     }
     if(hit.surface(p,x,z)<R+.12||!hit.clear(x,s.y,z,R,H,1.67))continue
     h.skirt={side,x,z,y:s.y,until:h.age+.42+d/1.27,slide:true}
     if(c.haul)h.aligned=true
     return
   }
 }
 // At the end of a projecting slab the front of the next tier may
 // run across us. One sideways hand exchange can clear the corner.
 // Let go or steer to cancel. Keep the ordinary contact sweep.
 function stepAround(s,c,h){
   if(h.skirted&&abs(s.y-h.skirtY)>.4)h.skirted=false
   if(!c.bridge&&!h.skirted&&h.stuck>.055){
     h.skirted=true;h.skirtY=s.y
     for(const p of city.near(s.x,s.z,R,edges)){
       if(p.foundation||abs(p.base-s.y-.64)>.002||hit.surface(p,s.x,s.z,n)>=R)continue
       const dot=n.x*c.z-n.z*c.x
       if(abs(dot)<.38){
         aroundSpan(s,c,h,p)
         if(h.skirt)break
         continue
       }
       const side=Math.sign(dot)
       for(const d of [.14,.34,.57,.83,1.08]){
         const x=s.x+side*c.z*d,z=s.z-side*c.x*d
         if(hit.surface(p,x,z)<R+.072||!hit.clear(x,s.y,z,R,H,.97))continue
         h.skirt={side,y:s.y,until:h.age+.18+.43*d}
         if(c.haul)h.aligned=true
         break
       }
       if(h.skirt)break
     }
   }
   if(h.skirt){
     const b=h.skirt
     if(!c.bridge&&h.age<b.until&&s.y-b.y<.14){
       if(!b.slide)return .14*b.side
       b.left=((b.x-s.x)*c.z-(b.z-s.z)*c.x)*b.side
       if(b.left>.025)return b.side
     }
     h.skirt=null
   }
   return 0
 }
 // A straight line into the tip of a convex corner can leave each
 // hand facing a different wall. During a sustained pull, lean onto
 // the nearer flat face. The swept step still owns all displacement.
 function settle(s,c,h){
   const side=stepAround(s,c,h)
   if(side)return side
   if(h.aligned||h.age<.34||c.bridge||c.top-s.y<6.1)return 0
   if(h.age>1.52){h.aligned=true;return 0}
   if(h.adjustAt>s.time)return h.nudge
   h.adjustAt=s.time+.041
   const px=s.x-c.x*c.distance,pz=s.z-c.z*c.distance
   for(const p of city.near(px,pz,.57,edges)){
     if(p.key!==c.key)continue
     const l=hit.surface(p,px-c.z*.44,pz+c.x*.44,n)
     const r=hit.surface(p,px+c.z*.44,pz-c.x*.44,n)
     if(max(abs(l),abs(r))<.024){h.aligned=true;return 0}
     const side=h.nudge?Math.sign(h.nudge):abs(r)<abs(l)?1:-1
     if((side>0?r:l)<-.043){h.aligned=true;return 0}
     h.nudge=side*.093
     return h.nudge
   }
   return h.nudge=0
 }
 function step(s,input,dt){
   if(s.mantle){cross(s,input,dt);return}
   const c=s.climb
   c.age+=dt
   let v=clamp(input.forward,-1,1),u=clamp(input.steer,-1,1)
   // A glancing zip can arrive before the camera faces the wall.
   // Keep the pull available while it turns, only for this same hold.
   if(c.fromZip&&!c.crest){
     if(!input.zipHeld||input.walk||v<-.1||abs(u)>.19||c.age>2)c.fromZip=false
     else if(c.age>.174&&!c.haul)haul(s,input)
   }
   // Walking up to the stop often leaves W held. Wait for a neutral
   // or downward stick before allowing the same input to mantle back up.
   if(c.fromLip){
     if(v<.15||c.age>1.9)c.fromLip=false
     else v=0
   }
   if(c.haul){
     if(v<-.1||abs(u)>.21||input.walk)c.haul=c.tow=null
     else draw(s,c,c.haul,dt)
     if(c.haul){u=settle(s,c,c.haul);v=1}
   }
   if(c.lane){
     // Carry the glancing approach around a corner. Once a re-entrant
     // face stops that run, W must take us up the wall again.
     c.braked=c.speed<.25?(c.braked||0)+dt:0
     if(c.braked>.083||v<.18||input.walk||c.age>.19&&abs(u)>.22||c.age>.19&&
         input.lookAge<.26&&-input.fx*c.x-input.fz*c.z>.83)c.lane=0
     else{u=c.lane*v;v=0}
   }
   const pushing=v>.18&&abs(u)<.12&&!c.haul&&!c.bridge&&!c.lane&&c.age>.1
   c.stuck=pushing&&c.speed<.05?(c.stuck||0)+dt:0
   if(pushing&&v>.57){
     if(c.skirt||c.stuck>.055)u=stepAround(s,c,c)||u
   }else if(!c.haul){c.skirt=null;c.skirted=false}
   const mag=hypot(v,u),m=max(1,mag)
   // One deliberate step at a time with the walk modifier or a tilted
   // stick. Holding forward through the approach flows into a wall run.
   const fine=input.walk||mag<.79
   c.effort=!fine&&v>.58?c.effort+dt:0
   const hurry=mag>.01&&!input.walk
     ?input.boost||c.lane||c.haul?1:.87*rise(.49,1.09,c.effort):0
   c.run=damp(c.run,hurry,hurry>c.run?11:14,dt)
   const pace=c.haul?mix(4,22,rise(.065,.32,c.haul.age))*(1-.29*rise(5.5,.6,c.top-s.y)):
     c.lane?max(input.boost?18:12.5,c.cruise*exp(-c.age*.51)):input.boost?15:10.6
   const skirt=(c.haul||c).skirt
   let rate=mix(input.walk?1.52:2.46,pace,c.run)
   if(skirt?.slide){
     v=0
     rate=min(rate,6.1,max(.7,skirt.left*15))*m
   }
   const accel=mag<.08?32:17
   c.along=damp(c.along,rate*u/m,accel,dt)
   c.curving=max(0,c.curving-dt)
   if(c.curving>0)c.along=clamp(c.along,-4.6,4.6)
   if(v<-.1||abs(u)>.45||c.age>1.6)c.crest=false
   c.up=damp(c.up,c.crest?max(6,rate*v/m):rate*v/m,accel,dt)
   // Brake a head-first descent as the supporting surface comes into
   // reach. Leave time for the boot exchange at the base of the wall.
   if(c.up<-.1&&!c.bridge){
     const room=max(0,s.y-H-s.floor)
     c.up=max(c.up,-Math.sqrt(3.24+31*room))
   }
   if(abs(c.along)<.016)c.along=0
   if(abs(c.up)<.016)c.up=0
   const pull=clamp(c.distance-R+.012,.004,.095)
   const lx=s.x+c.z*c.along*dt-c.x*pull
   const lz=s.z-c.x*c.along*dt-c.z*pull
   if(skirt?.slide)c.ramp=0
   const ly=s.y+c.up*dt+(skirt?.slide?0:sidestep(s,c,dt))
   s.vx=c.z*c.along;s.vz=-c.x*c.along;s.vy=c.up+c.ramp;s.grounded=false
   const px=s.x,py=s.y,pz=s.z
   if(!c.bridge)move(s,input,dt,lx,ly,lz)
   if(!skirt?.slide&&overhang?.(s,c,c.haul?express:input,dt,move,find)){
     c.speed=hypot(s.x-px,s.y-py,s.z-pz)/dt;c.travel+=c.speed*dt
     s.yaw=atan2(-c.x,c.z);s.wallRun=true;s.grounded=false
     return
   }
   if(s.grounded&&v<=0){
     c.speed=0;s.climb=null;s.wallRun=false;s.landTime=.34;s.offUntil=s.time+.15
     s.vx=s.vy=s.vz=0;return
   }
   const w=find(s,c,max(R+.075,c.distance+.016))
   if(w){
     if(w.distance>R+.0001&&w.distance<R+.075){
       const extra=w.distance-R
       const x=s.x-w.x*extra,z=s.z-w.z*extra
       if(hit.clear(x,s.y,z)){s.x=x;s.z=z;w.distance=R}
     }
     if(w.x*c.x+w.z*c.z<.991)c.curving=.052
     Object.assign(c,w)
     // Don't alias the next query's scratch contact in controller state.
     s.wall=c
   }else{
     // A narrow setback can be too shallow to stand on. Find the next
     // face only when the entire body is above the lower surface.
     const lip=s.y-H>=c.top-.01
     const next=lip&&v>.1&&find(s,c,.99)
     if(next&&next.x*c.x+next.z*c.z>.8){
       const d=min(.065,next.distance-R),tx=s.x,tz=s.z
       move(s,input,dt,s.x-next.x*d,s.y,s.z-next.z*d)
       Object.assign(c,next);c.distance+=(s.x-tx)*c.x+(s.z-tz)*c.z;s.wall=c
     }else{
       s.climb=null;s.wallRun=false;s.offUntil=s.time+.13
       if(lip){s.vx=-c.x*3;s.vz=-c.z*3;s.vy=clamp(c.up,1,5)}
       return
     }
   }
   c.floor=s.floor
   c.speed=hypot(s.x-px,s.y-py,s.z-pz)/dt
   c.travel+=c.speed*dt
   s.yaw=atan2(-c.x,c.z);s.wallRun=true;s.grounded=false
   if(c.top-s.y<(c.run>.58?.81:.39)&&(v>.06||c.crest)){
     if(crest(s,c,input))return
     c.crest=false
   }
   if(c.speed<.03){c.along=0;c.up=0;s.vx=s.vz=s.vy=0}
 }
 // An intentional walk can approach a drop without the support cylinder
 // balancing in open air. A run or jump can still leave the roof.
 function crosses(s,prev,x,z,h){
   return deck(s.x+x,s.z+z,h)<h-.25&&deck(prev.x+x,prev.z+z,h)>=h-.25
 }
 function guard(s,prev,input){
   if(!s.onRoof||!s.grounded||(!input.walk&&s.time>=s.roofUntil&&
       hypot(input.dx,input.dz)>.55))return
   const dx=s.x-prev.x,dz=s.z-prev.z,d=hypot(dx,dz)
   if(d<1e-7)return
   // At a grazing angle the outside foot reaches the edge first.
   // Only block a new crossing so a player on a narrow rim can back out.
   const ax=.17*dx/d,az=.17*dz/d,h=s.floor
   if((deck(s.x+ax,s.z+az,h)<h-.25||crosses(s,prev,az,-ax,h)||
       crosses(s,prev,-az,ax,h))&&deck(prev.x,prev.z,h)>=h-.25){
     s.x=prev.x;s.z=prev.z;s.vx=0;s.vz=0;s.push=0
   }
 }
 function approach(s,input){
   s.front=null
   if(!s.grounded||!input)return false
   if(s.wall){s.front={...s.wall,sx:s.x,sz:s.z};return true}
   const x=s.x+input.fx*1.08,z=s.z+input.fz*1.08
   let nearest=2.52
   for(const p of city.near(x,z,1.45,nearby)){
     if(p.top<s.y-.44||!p.foundation&&p.base>s.y+.33)continue
     const d=hit.surface(p,s.x,s.z,n)
     if(d<nearest&&input.fx*n.x+input.fz*n.z<-.63){
       nearest=d
       s.front={x:n.x,z:n.z,id:p.id,distance:d,sx:s.x,sz:s.z}
     }
   }
   return !!s.front
 }
 // The structural hull is authoritative for locomotion. Sample fine
 // relief from the live mesh only for the contact pose. A streamed sign
 // or a disappearing window LOD must never shove the player sideways.
 let bx,bz,by,wx,wz,id
 function profile(lateral,vertical){
   return clamp(city.facade(id,bx+wz*lateral,by+vertical,bz-wx*lateral,wx,wz),-.17,1.62)
 }
 function skin(s,dt,input){
   s.skinX=s.skinZ=s.wallReady=0
   if(!city.facade)return
   if(s.mantle)return
   const c=s.climb
   // CPU façade sampling sees the rest mesh behind a moving panel.
   // The dynamic contact already follows the rendered hinge angle.
   if(c?.bridge||c?.key<0){c.relief=0;c.profile=null;return}
   const w=c||(s.grounded&&(s.wall||s.nearWall&&s.front))
   if(!w)return
   wx=w.x;wz=w.z;id=w.id;by=s.y
   const d=c||w===s.wall?w.distance:w.distance+wx*(s.x-w.sx)+wz*(s.z-w.sz)
   bx=s.x-d*wx;bz=s.z-d*wz
   const core=max(profile(0,0),profile(.17,.27),profile(-.17,.27),profile(0,-.27))
   if(!c){
     const into=max(0,-s.vx*wx-s.vz*wz)
     const willing=-(input?.dx||0)*wx-(input?.dz||0)*wz
     // Take the last half-step out of the stride before the knees
     // meet the glass. Lead with the hands over roughly 120 ms.
     const approaching=willing>.32&&into>1.1
       ?rise(max(.83,.37+.112*into),.34,d-max(0,core)):0
     s.wallReady=approaching
     const inset=max(0,core+.36-d)+approaching*(.224+.093*rise(2,15,into))
     s.skinX=wx*inset;s.skinZ=wz*inset
     return
   }
   const edge=max(profile(0,.58),profile(0,-.57),profile(.32,0),profile(-.32,0))
   const lead=clamp(c.up*.1,-1.35,1.35),across=clamp(c.along*.11,-1,1)
   const next=max(profile(across,lead),profile(across,lead+.43),profile(across,lead-.43))
   const raw=max(core,edge-.075,next-.16)
   c.raw=raw
   c.relief=c.relief==null?raw:max(core-.045,damp(c.relief,raw,raw>c.relief?32:14,dt))
   c.profile=profile
 }
 // Keep the same end of a narrow alley in view when alternating walls.
 // Measure the gap on the actual floor we are climbing, including raised
 // wings. Check both camera directions on entry and keep the clearer one.
 function alley(s,input){
   if(input.lookAge<.46)return null
   const c=s.climb,old=s.alley
   if(!c)return s.pushOff?.span&&s.time-s.pushOff.at<.62&&!s.grounded&&!s.zip&&!s.anchor?old:null
   if(c.bridge||abs(c.along)>5.5)return null
   if(s.time<c.alleyAt&&old?.key===c.key)return old
   if(s.time<c.alleyAt&&!old)return null
   c.alleyAt=s.time+.115
   const y=s.y+.16,from={x:s.x,y,z:s.z}
   const end=hit.clipCamera(from,{x:s.x+c.x*5.42,y,z:s.z+c.z*5.42},.32)
   const width=hypot(end.x-s.x,end.z-s.z)
   // Width is the remaining clearance after both body radii. Even
   // a slot under one metre wide benefits from the side view.
   if(width<.008||width>=5.41||end.nx*c.x+end.nz*c.z>-.84)return null
   const x=(s.x+end.x)*.5,z=(s.z+end.z)*.5
   let sign=old&&abs(old.nx*c.x+old.nz*c.z)>.88?Math.sign(old.fx*c.z-old.fz*c.x):0
   if(!sign){
     const room=d=>{
       const q=hit.clipCamera({x,y,z},{x:x-c.z*d,y:y+.3,z:z+c.x*d},.24)
       return hypot(q.x-x,q.z-z)
     }
     const a=room(4.5),b=room(-4.5)
     if(max(a,b)<1.66)return null
     sign=abs(a-b)>.51?Math.sign(a-b):c.z*input.fx>c.x*input.fz?1:-1
   }
   const fx=c.z*sign,fz=-c.x*sign
   return {x,z,width,nx:c.x,nz:c.z,fx,fz,yaw:atan2(fx,-fz),key:c.key}
 }
 return {catchWall,step,release,guard,approach,deck,skin,haul,ledge,lower,alley}
}
})()
