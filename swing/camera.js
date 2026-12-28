// Swing rig. Positions are metres; s is the point at the performer's chest.
;(()=>{
'use strict'
const {sin,cos,tan,exp,min,max,hypot,atan2,abs,PI}=Math
const clamp=(n,a,b)=>max(a,min(n,b))
const mix=(a,b,t)=>a+(b-a)*t
function smooth(a,b,x){
 const t=clamp((x-a)/(b-a),0,1)
 return t*t*(3-2*t)
}
// Exact critically damped motion over one frame. Retain the speed of
// the lens when a falling rider catches a line or cancels a dive.
function spring(rate){
 let x=0,v=0
 return (target,dt,snap)=>{
   if(snap){v=0;x=target;return x}
   const delta=x-target,b=v+rate*delta,f=exp(-rate*dt)
   x=target+(delta+b*dt)*f
   v=(v-rate*b*dt)*f
   return x
 }
}

window.SwingCamera=function SwingCamera(k,hit){
 const cam=k.camera
 const diveFrame=spring(14),fallFrame=spring(10),swingDepth=spring(8.2)
 const from={x:0,y:0,z:0},to={x:0,y:0,z:0}
 let active=false,savedFov=cam.fov,distance=0,shoulder=0,depth=0
 let air=0,pace=0,bias=0,bank=0,lean=0,side=0,field=0,lift=0,dive=0
 let vx=0,vy=0,vz=0,wasGrounded=false,land=0
 let limit=1,dx=0,dy=0,dz=0
 let rush=0,focus=0,slide=0,rise=0,plunge=0,dolly=0
 let crest=0,peek=0,clearance=0,carry=0
 let grip=0,crawl=0,upWall=0,avoidX=0,avoidY=0,avoidZ=0
 let wallX=0,wallZ=0,wallTop=0
 let floorCheck,roofX=0,roofZ=0,roofY=0
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||location.search.includes('noRush')
 const skyline=!reduced&&!location.search.includes('noLift')

 // A facade can be several stacked prisms. Only look over a rim if
 // there is actually space to stand behind it. Search at most a second
 // or so ahead and reuse the result while travelling on the same face.
 function roofAhead(s,w,snap){
   if(!hit?.clear||!Number.isFinite(w.top))return w.top
   const offset=(w.distance??.34)+.34
   const x=s.x-offset*w.x,z=s.z-offset*w.z
   if(!snap&&floorCheck===w.top&&abs(s.y-roofY)<4&&hypot(x-roofX,z-roofZ)<.65)return wallTop
   roofX=x;roofZ=z;roofY=s.y;floorCheck=w.top
   const room=y=>hit.clear(x,y+1.16,z,.33,1.15,.9)
   let lo=w.top,hi=s.y+20
   if(lo>hi||room(lo))return lo
   if(!room(hi))return Infinity
   for(let i=0;i<8;i++){
     const mid=(lo+hi)*.5
     if(room(mid))hi=mid
     else lo=mid
   }
   return hi
 }

 // At street height, test the lens boom against the live traffic in each
 // car's coordinate system. The boom can pass over a roof or under a deck.
 function vehicle(x,z,fx,fz,l,r,speed,base,kind){
   if(kind==='cycle')return
   const h=kind==='bus'||kind==='trailer'?3.63:l>3.3?2.68:1.93
   if(base+h<from.y+min(0,dy)||base-.16>from.y+max(0,dy))return
   const a=x-from.x,b=z-from.z
   const u=a*fx+b*fz,v=b*fx-a*fz
   const du=dx*fx+dz*fz,dv=dz*fx-dx*fz
   l+=.19;r+=.19
   if(abs(u)>l+abs(du)*limit||abs(v)>r+abs(dv)*limit)return
   let near=0,far=limit
   if(abs(du)>.00001){
     const s=du>0?l:-l
     near=max(near,(u-s)/du);far=min(far,(u+s)/du)
   }
   if(abs(dv)>.00001){
     const s=dv>0?r:-r
     near=max(near,(v-s)/dv);far=min(far,(v+s)/dv)
   }
   if(abs(dy)>.00001){
     const lo=(base-.16-from.y)/dy,hi=(base+h-from.y)/dy
     near=max(near,min(lo,hi));far=min(far,max(lo,hi))
   }
   if(near>0&&near<far)limit=near
 }
 function reset(){
   if(active&&cam.fov!==savedFov){
     cam.fov=savedFov;cam.updateProjectionMatrix()
   }
   if(active)k.lens?.smooth?.reset()
   active=false;distance=slide=rise=plunge=crest=peek=clearance=carry=dolly=0
   grip=crawl=upWall=avoidX=avoidY=avoidZ=0
 }
 function update(s,input,dt=0,snap=false){
   if(!active){savedFov=cam.fov;active=true;snap=true}
   if(abs(s.x-from.x)+abs(s.z-from.z)+abs(s.y-from.y)>34)snap=true
   const h=clamp(dt,0,.1)
   const ease=rate=>snap?1:1-exp(-h*rate)
   const yaw=input.yaw??atan2(input.fx||0,-(input.fz??-1)),sy=sin(yaw),cy=cos(yaw)
   const flat=hypot(s.vx,s.vz),speed=hypot(flat,s.vy)
   const auto=smooth(.07,.78,input.lookAge??1)
   const height=Number.isFinite(s.floor)?s.y-s.floor-1.15:s.grounded?0:100
   const forward=(s.vx*sy-s.vz*cy)/max(1,flat)
   const climb=s.climb,lip=s.mantle,face=climb||lip
   const up=climb?.up??s.vy,along=climb?.along??0
   const ascend=smooth(.12,7,up),descend=smooth(.12,5,-up)
   const travel=clamp(along/6,-1,1)
   if(face){
     // A leap to the opposite wall changes the support, not the view.
     // Interpolating antiparallel normals would steer the boom into the
     // far wall until tiny rounding errors picked an orbit direction.
     const turn=grip<.1||wallX*face.x+wallZ*face.z<-.65?1:ease(17)
     const x=mix(wallX,face.x,turn),z=mix(wallZ,face.z,turn)
     const len=max(.001,hypot(x,z))
     wallX=x/len;wallZ=z/len
     wallTop=lip?lip.top:roofAhead(s,climb,snap)
   }else floorCheck=undefined
   const facing=face?cy*wallZ-sy*wallX:0
   grip=mix(grip,face?1:0,ease(face?10:4))
   // Bring the hands and footholds closer during a deliberate crawl.
   // Open out again as the runner accelerates or looks along the wall.
   const gait=hypot(up,along)
   const detail=climb?(.53+.47*smooth(.12,1.4,gait))*(1-smooth(2.6,8.2,gait))*
     (.44+.56*smooth(.1,.7,facing))*(1-.73*smooth(.27,.89,abs(input.pitch||0))):0
   crawl=mix(crawl,detail,ease(detail>crawl?6.4:8))
   // Derive bank from lateral acceleration. Turning the mouse while
   // stationary, or just orbiting a moving character, never rolls the view.
   let corner=0
   if(!snap&&h>0&&flat>4&&vx*vx+vz*vz>16){
     const rate=atan2(vx*s.vz-vz*s.vx,vx*s.vx+vz*s.vz)/h
     corner=clamp(rate*flat/32,-1,1)*smooth(4,17,flat)*smooth(.16,.85,forward)
   }
   if(snap)land=0
   else if(s.grounded&&!wasGrounded)land=smooth(4,28,-vy)
   else land*=exp(-11*h)
   wasGrounded=s.grounded;vx=s.vx;vy=s.vy;vz=s.vz
   air=mix(air,s.grounded?0:1,ease(s.grounded?7:10))
   pace=mix(pace,smooth(3,47,speed),ease(5.8))
   // When the tether actually loads, shift the rider away from the
   // occupied side of the screen. A slack line has no camera influence.
   if(s.anchor&&s.tension>0){
     const across=(s.anchor.x-s.x)*cy+(s.anchor.z-s.z)*sy
     const pull=clamp(across/max(10,(s.length||0)*.38),-1,1)
     corner=clamp(corner+.51*pull*s.tension*auto*smooth(3,18,flat),-1,1)
   }
   lean=mix(lean,face?0:corner,ease(10))
   bank=mix(bank,(reduced?-.034:-.099)*lean*air*(.44+.56*auto),ease(9))
   // Anticipate the bottom of a dive and level out before the landing.
   // Pitch control always overrides this automatic part of the framing.
   const fall=max(0,-s.vy)
   const clear=smooth(.35,4+.32*fall,height)
   const arc=atan2(s.vy,max(flat,15))
   // Carry a loaded line's motion into free flight, even when it was
   // released by hand. Regrabbing slack does not interrupt the climb.
   const open=!s.grounded&&!s.wall&&!s.zip&&!input.dive&&!face
   const onLine=open&&s.anchor&&input.swing
   const pull=onLine&&s.pull?.anchor===s.anchor?s.pull:null
   const loaded=onLine?max(smooth(.12,.84,s.tension||0),smooth(10,57,pull?.load||0)):0
   carry=snap||!skyline||!open?0:max(loaded,carry-h)
   const sailing=smooth(0,.62,carry)
   const flight=open&&(s.autoStyle||s.trick!=null)
   const riding=onLine||flight||carry>0
   const airborne=onLine||flight?1:sailing
   const aligned=smooth(.38,.92,forward)
   const followView=auto*aligned*(1-smooth(.08,.74,abs(input.steer||0)))
   // Keep the avenue in sight through a short drop.
   // A steep fall still needs the full view of the street below.
   const glide=skyline&&riding?aligned*smooth(9,23,flat)*(1-smooth(.52,1.05,-arc))*airborne:0
   const tilt=arc>0?.39*arc:(.79-.38*glide)*arc*clear
   // Close in over one shoulder as the body goes headfirst. Keep the
   // landing visible past the feet even on a near-vertical descent.
   const diving=input.dive&&!s.grounded&&!s.anchor&&!s.zip&&!s.wall&&!face
   const nearDive=diving?clear:0
   dive=reduced?mix(dive,nearDive,ease(diving?8:12)):diveFrame(nearDive,h,snap)
   // A tiny mouse correction halfway down a dive must not kick the
   // horizon up. Ease out the automatic tilt only for a deliberate look.
   const manual=(1-auto)*smooth(.025,.39,abs((input.pitch??0)-.02))
   let desired=(1-manual)*air*(tilt-.18*dive)
   if(face){
     // Start looking over the ledge about one stride before reaching it.
     // Fast runs need more lead distance than a slow hand-over-hand climb.
     const room=Number.isFinite(wallTop)?wallTop-s.y:100
     const ridge=lip?1:1-smooth(.4,max(2.4,up*.99),room)
     const look=smooth(.16,.89,facing)
     // On an extended climb, open a sightline along the glass to the
     // skyline. Leave enough time to settle back over the planted hand.
     const tower=climb?.haul&& !reduced?smooth(.41,1.57,climb.haul.age)*smooth(16,48,room)*auto:0
     const high=.33+.43*ascend-.61*descend-.08*abs(travel)+.452*tower*ascend
     const aim=lip?.down?-.28-.18*Math.sin(Math.PI*lip.t):mix(.15,mix(high,.015,ridge),look)
     // A deliberate pitch should reveal the whole wall above or below.
     const pitchIntent=smooth(.04,1.16,abs(input.pitch??0))
     desired=mix(aim,.18,pitchIntent)
     upWall=mix(upWall,look*(ascend-descend)*(1-ridge),ease(9))
   }else upWall=mix(upWall,0,ease(8))
   const rate=skyline&&riding&&auto>.9?1.31:2.7-1.35*manual
   const maxPitchStep=h*mix(rate,reduced?1.0:1.23,face?1:smooth(.004,.1,grip))
   const lastBias=bias
   bias=snap?desired:bias+clamp((desired-bias)*ease(7.3),-maxPitchStep,maxPitchStep)
   // Look up as the loaded line rounds the bottom. Carry the view through
   // release, then let vertical speed bring the avenue back before the catch.
   // Never use the performer's rotation to drive the camera.
   if(snap)crest=peek=clearance=0
   else if(skyline){
     const age=input.lookAge??2
     // Keep the takeoff clearance through flight. A low skip should not
     // acquire a second upward sweep just because it gains altitude.
     if(onLine)clearance=smooth(1.5,8,height)
     else if(!s.autoStyle&&!carry)clearance=0
     const track=open?smooth(.7,1.3,age)*smooth(.7,.96,forward)*clearance*
       (1-smooth(.04,.45,abs(input.steer||0)))*(1-smooth(.1,.36,abs(input.pitch||0))):0
     const climb=onLine?smooth(.24,.62,s.swingTime||0)*loaded*smooth(-5,9,s.vy):
       min(smooth(-2,9,s.vy),s.autoStyle?1-smooth(.16,.61,s.autoPhase||0):sailing)
     crest=mix(crest,.218*track*climb,ease(14))
     // Limit only the additional motion. A fresh look has immediate control
     // without a snap down equal to the whole remaining pitch offset.
     const room=max(0,1.34*h-max(0,bias-lastBias))
     const settle=.85*h*smooth(.08,.37,age)
     peek+=clamp((crest-peek)*ease(10),-settle,min(.95*h,room)*auto)
   }
   const pitch=clamp((input.pitch??0)-.115-.065*air+bias+peek,-1.39,1.24)
   const narrow=clamp(1.45-cam.aspect,0,1)
   const pressure=smooth(21,49,speed)*air
   // Bring the athlete slightly closer through the takeoff and apex.
   // Ease out before the catch. Keep the horizon independent of spins.
   const phase=s.autoStyle?s.autoPhase??0:s.trick!=null?s.trick/(s.trickSpan||.72):1
   const accent=s.anchor?smooth(2,12,s.vy)*smooth(.3,.65,s.swingTime??0):
     max(1-smooth(.53,.93,phase),sailing*smooth(-1,9,s.vy))
   focus=mix(focus,reduced?0:accent*auto*air*smooth(3,12,height),ease(7))
   // Dolly in the camera plane, leaving the aim ray and horizon alone.
   // Give the free shoulder room as the body opens. Ease back before
   // the opposite hand catches.
   const follow=reduced||!open?0:followView*smooth(4,15,height)
   const flip=s.autoStyle==='back'||s.autoStyle==='front'
   // Hold the reach near centre. The figure drops through the frame
   // as the line takes the weight, then leads the camera back up.
   const down=smooth(0,25,-s.vy)
   const compression=loaded*(.52+.48*smooth(12,90,pull?.load||0))
   const drive=(pull?.drive||0)*smooth(-5,3,s.vy)
   const upward=max(drive,(flight?1:sailing)*smooth(-4,11,s.vy))
   const sink=compression*(1-upward)
   const shallow=1-smooth(.61,1.07,-arc)
   const reach=airborne*(1-loaded)*(1-upward)*shallow
   const heave=skyline&&riding?(.044*down+.16*sink*(1-.26*down)-.143*reach-(.425+.135*smooth(2,18,s.vy))*upward)
     *(1-.346*narrow)*(1-smooth(.18,.53,abs(input.pitch||0))):0
   const shift=s.autoStyle?smooth(0,.35,phase)*(1-smooth(.41,.83,phase))*(flip?1:.51):0
   const room=smooth(.7,3.3,height)
   const targetRise=followView*room*heave
   rise=snap?targetRise:rise+clamp((targetRise-rise)*ease(8.2),-h*1.62,h*1.1)
   // Ease back before the next grip. Closing the gap takes time,
   // so the lens is still advancing as the body rounds the bottom.
   // Follow the actual load and drive independently of the trick.
   const chase=skyline&&riding?followView*room*smooth(12,28,flat)*shallow*(1-.43*narrow):0
   const pullIn=loaded*(1-smooth(.14,.96,drive))
   const offset=swingDepth(chase*(.26*airborne-1.2*pullIn),h,snap)
   const approach=follow*airborne+.95*followView*room*sink
   dolly=mix(dolly,skyline&&riding?approach*pace*(1-.48*narrow):0,ease(5.8))
   slide=mix(slide,follow*shift*(s.side<0?1:-1),ease(10))
   plunge=fallFrame(follow*clamp(s.plunge||0,0,1)*clear*(1-.54*narrow),h,snap)
   const impulse=s.zip?1:s.anchor?smooth(0,.18,s.swingTime)*smooth(.71,.18,s.swingTime):0
   rush=mix(rush,reduced?0:min(1,pressure*(.65+.3*dive+.26*impulse)+.26*impulse),ease(9))
   k.lens?.swingFlow?.value.set(.5+.11*lean,.51+clamp(s.vy/200,-.16,.10),rush)
   const target=59+1.35*air+11.2*pace+6.4*rush+2.1*dive+(input.boost?1:0)+16*narrow
   field=mix(field,target,ease(7.5))
   const fov=min(field,89)
   if(abs(cam.fov-fov)>.0001){cam.fov=fov;cam.updateProjectionMatrix()}

   // Frame in camera axes to keep a clean silhouette even on a steep dive.
   // The boom pivots with input immediately. Only the framing eases, so a
   // fast turn cannot fling the camera through a neighbouring building.
   // A headfirst dive foreshortens the silhouette. Cancel the speed
   // pullback during freefall so the suit stays readable over rooftops.
   const d=(3.26+.33*air+1.23*pace+.71*rush-.82*dive-.64*focus-.335*dolly+offset-(.21+1.5*pace)*plunge+
     .24*grip-.91*crawl*(1-.36*narrow))*(1-.13*narrow)
   const width=tan(fov*PI/360)
   const drag=air*.11+(1-air)*.29+.91*dive+.96*plunge+.99*slide+
     (reduced?0:.67*travel*auto*smooth(.1,.87,facing))
   // Moving the lens along the boom must preserve the previous
   // screen position before the shoulder and lift follow their targets.
   if(!snap&&skyline&&!s.grounded&&!s.wall&&!face&&!s.alley&&depth>0){
     side*=d/depth;lift*=d/depth
   }
   depth=d
   // Leave room beside the loaded shoulder. Follow the eased approach
   // so a dive into a regrab cannot switch the extra lean on in one frame.
   const swingLean=.42*smooth(0,.9,-offset)
   side=mix(side,(drag+(.46+swingLean)*lean)*(1-.45*narrow),ease(9))
   if(s.alley){
     // Frame both walls from the middle, so that the performer crosses
     // the picture instead of dragging the lens through the other wall.
     const a=s.alley
     const center=(a.x-s.x)*cy+(a.z-s.z)*sy
     side=mix(side,center*(narrow>.4?.49:.78),ease(42))
   }
   lift=mix(lift,d*width*(.137+.018*air-.046*dive+rise-.125*plunge+.10*peek+
     .10*upWall-.043*grip)-.22*land,ease(17))
   const cp=cos(pitch),sp=sin(pitch)
   const back=d*cp+lift*sp
   dx=-sy*back+cy*side
   dy=-d*sp+lift*cp
   dz=cy*back+sy*side
   // Aiming high from street level moves the pivot to the shoulder.
   // This preserves a view past the torso when the road limits the boom.
   const low=1-smooth(.1,3,height)
   shoulder=mix(shoulder,.36*low*smooth(.12,.61,pitch),ease(16))
   from.x=s.x;from.y=s.y+shoulder;from.z=s.z
   if(lip&&s.y<lip.top+.24&&hit?.clear&&!hit.clear(from.x,from.y,from.z,.22,.22,.22))
     from.y=max(from.y,lip.top+.24)
   // While looking along a wall the normal orbit would pass behind it.
   // Slide along the outside face instead. Looking directly out over the
   // street pivots out from the shoulder without redirecting user yaw.
   const keep=snap?0:exp(-h*12)
   if(grip>.01){
     // On a roof descent the camera starts inland above the standing
     // player. Allow the orbit over the clear deck until it has swung
     // past their shoulder. An early push would hide them for a beat.
     const turn=lip?.down?1-smooth(.38,.738,lip.t):1
     const guard=face?turn*smooth(0,.8,grip):grip*(2-grip)
     const away=smooth(.06,.92,sy*wallX-cy*wallZ)
     const spacing=mix(.78-.35*narrow,1.21,away)
     const gap=(s.alley?min(spacing,s.alley.width*.54):spacing)-dx*wallX-dz*wallZ
     const push=guard*(gap>=.3?gap:max(0,gap+.3)**2/1.2)
     dx+=push*wallX;dz+=push*wallZ
     dy=mix(dy,.27,away*guard)
     // When jumping away, take the boom over the shoulder rather than
     // retracting straight through the suit to get behind the runner.
     if(!face)dy+=4.7*guard*(1-guard)*away
     // A steep manual look can leave the lens below the roof line.
     // Raise it outside the lip before the chest traverses the edge.
     if(pitch>.05&&Number.isFinite(wallTop)){
       const rim=1-smooth(.36,max(2.6,up*.68),wallTop-s.y)
       dy+=rim*guard*smooth(.05,.28,pitch)*max(0,min(.14,wallTop+.26-from.y)-dy)
     }
   }
   avoidX*=keep;avoidY*=keep;avoidZ*=keep
   dx+=avoidX;dy+=avoidY;dz+=avoidZ
   // Hold the roof plane while planted on a ledge. A grazing ray can
   // otherwise alternate between the top face and open air every frame.
   if(s.grounded&&Number.isFinite(s.floor))dy=max(dy,s.floor+.24-from.y)
   to.x=s.x+dx;to.y=from.y+dy;to.z=s.z+dz
   let full=hypot(dx,dy,dz)
   let clip=hit?.clipCamera?.(from,to)??to
   // A waist-high rail can cut the segment at chest height even
   // with a clear view of the shoulders from the intended camera.
   // Retry above it, keeping the original lens position and aim.
   if(s.grounded&&s.onRoof&&dy>.22&&(clip.nx||clip.nz)&&hypot(clip.x-from.x,clip.z-from.z)<1.62){
     const raise=.33
     from.y+=raise
     const high=hit.clipCamera(from,to)
     if(hypot(high.x-from.x,high.z-from.z)>hypot(clip.x-from.x,clip.z-from.z)+.18){
       dy-=raise;full=hypot(dx,dy,dz);clip=high
     }else from.y-=raise
   }
   // In an inside corner or under a roof rim the other face can still
   // obstruct the boom. Remove only the blocked component and sweep
   // the entire replacement segment, retaining the last safe fallback.
   if(clip.nx||clip.ny||clip.nz){
     for(let n=0;n<2;n++){
       const {nx,ny,nz}=clip
       const depth=(clip.x-to.x)*nx+(clip.y-to.y)*ny+(clip.z-to.z)*nz
       if(!(depth>.0001))break
       const x=dx+nx*(depth+.014),y=dy+ny*(depth+.014),z=dz+nz*(depth+.014)
       const len=hypot(x,y,z)
       if(len<.88||x*dx+y*dy+z*dz<.48*len*full)break
       to.x=from.x+x;to.y=from.y+y;to.z=from.z+z
       const test=hit.clipCamera(from,to)
       if(hypot(test.x-from.x,test.y-from.y,test.z-from.z)<hypot(clip.x-from.x,clip.y-from.y,clip.z-from.z))break
       avoidX+=x-dx;avoidY+=y-dy;avoidZ+=z-dz
       dx=x;dy=y;dz=z;full=len;clip=test
     }
   }
   full=max(.0001,full)
   limit=clamp(hypot(clip.x-from.x,clip.y-from.y,clip.z-from.z)/full,0,1)
   if(height+min(0,dy)<4)k.world?.motion?.v?.nearCars?.(s.x,s.z,full+.55,vehicle)
   // Retract immediately and extend only along the new unobstructed ray.
   // Interpolating old and new world positions would cut through corners.
   const allowed=limit*full
   // Leave close quarters promptly once there is clearance for the
   // shoulders. Keep the normal pullback beyond that first metre.
   const shoulderSpace=min(distance+h*20,mix(distance,min(1.28,allowed),ease(26)))
   const next=min(allowed,max(shoulderSpace,mix(distance,allowed,ease(6.4))))
   if(!snap&&abs(distance-next)>1.35)k.lens?.smooth?.reset()
   distance=next
   const fraction=distance/full
   cam.position.set(from.x+dx*fraction,from.y+dy*fraction,from.z+dz*fraction)
   cam.rotation.set(pitch,-yaw,bank,'YXZ')
   cam.updateMatrixWorld()
   return distance
 }
 return {update,reset,get distance(){return distance}}
}
})()
