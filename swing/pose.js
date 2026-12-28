'use strict'
// Kestrel. Simulation owns the chest trajectory. The visible body hangs from
// a moving shoulder, coils about the pelvis and lands on planted feet.
;(()=>{
const {PI,abs,hypot,cos,sin,max,min,exp,atan2}=Math,tau=PI*2
const clamp=(v,a=0,b=1)=>max(a,min(b,v)),mix=(a,b,t)=>a+(b-a)*t
const curve=x=>{x=clamp(x);return x*x*(3-2*x)}
const smooth=(a,b,x)=>curve((x-a)/(b-a))
const delta=(a,b)=>atan2(sin(b-a),cos(b-a))
const transfer=window.SwingFlight
window.SwingPose=function(body,deck){
 const {root,joints:j}=body
 const hangPose=window.SwingHang(),flightPose=window.SwingFlight(),stridePose=window.SwingStride(deck)
 const wallPose=window.SwingWallPose?.(body),mantlePose=window.SwingMantle?.(body)
 const motion={limbs:[{},{}]},soar={limbs:[{},{}]}
 let freedom=0,offAt=0,driftTime=1
 const windup=transfer.windup(flightPose)
 const Vec=root.position.constructor,Quat=root.quaternion.constructor
 const euler=root.rotation.clone(),mat=root.matrix.clone(),q=new Quat(),inverse=new Quat(),freeArm=new Quat()
 const direction=new Vec(),pole=new Vec(),axis=new Vec(),down=new Vec(),outward=new Vec()
 const sides=[-1,1].map(side=>{
   const id=side===1?'R':'L'
   const arm=j['upperArm'+id]||j['arm'+id],fore=j['forearm'+id]||j['fore'+id]
   const wrist=j['hand'+id],tip=j['emitter'+id]
   const thigh=j['thigh'+id],shin=j['shin'+id],foot=j['foot'+id]
   return {side,arm,fore,wrist,tip,thigh,shin,foot,socket:arm.position.clone(),raise:0}
 })
 let seeded=false,lastX=0,lastY=0,lastZ=0,dir=0,bank=0,cycle=0,clock=0
 let ground=false,landing=2,impact=0,lead=1,relax=0,previous=null,drop=0,launch=0
 let snap=false,step=0,center=0,shift=0,gain=1,interrupted=0,priorStyle=null,priorPhase=0,lastManual=false
 let pivotLine=null,turnSign=1,turnTime=0,windClip=null,windPhase=0
 let pattern=-1,exit=0,exitPower=0,jumpSpan=0,runUp=0,exchange=false
 const alpha=f=>snap?1:1-exp(-step*f)
 // Integrate the shortest rotation in joint space. Keep angular
 // velocity on contact changes, so that a new cable does not brake
 // the previous leg swing or reverse both shoulders in a single tick.
 const rates=new Map(),errorQ=new Quat()
 let tick=0,flow=false,recast=0,reaching=0,bleed=1,trail=0,onset=0,soft=0,freeOut=2,openAir=0,searchHand=0
 function articulate(node,rate){
   let r=rates.get(node)
   if(!r){r={x:0,y:0,z:0,n:0};rates.set(node,r)}
   if(r.n!==tick-1)r.x=r.y=r.z=0
   r.n=tick
   const joint=node.quaternion,dt=step
   errorQ.copy(joint).invert().multiply(q)
   let x=errorQ.x,y=errorQ.y,z=errorQ.z
   const a=hypot(x,y,z)
   const length=2*atan2(a,abs(errorQ.w))
   const scale=(errorQ.w<0?-1:1)*(a>1e-7?length/a:2)
   x*=scale;y*=scale;z*=scale
   const limit=node===root?14.5:20
   // Exact critically damped response to a moving set of keyframes.
   // Relax the response briefly when taking the weight on a new hand.
   if(trail<=dt||!r.entry){
     const carry=1-smooth(.11,.78,length)
     const throwArm=recast&&node===sides[lead<0?0:1].arm
     r.entry=throwArm?12.1:soft<10?soft:soft+(node===root?14:9)*carry
   }
   const steady=rate*(node===root?1.36:1.56)*bleed
   const freq=onset>0?mix(min(steady,r.entry),steady,smooth(0,onset,trail)):steady
   const h=freq*dt,e=exp(-h)
   const u=1-(1+h)*e,v=dt*e
   let dx=x*u+r.x*v,dy=y*u+r.y*v,dz=z*u+r.z*v
   const t=freq*h*e,d=(1-h)*e
   r.x=t*x+d*r.x;r.y=t*y+d*r.y;r.z=t*z+d*r.z
   const fast=hypot(r.x,r.y,r.z)
   if(fast>limit){const k=limit/fast;r.x*=k;r.y*=k;r.z*=k}
   const len=hypot(dx,dy,dz)
   if(len>1e-8){
     const small=min(len,limit*dt)*.5,k=sin(small)/len
     joint.multiply(errorQ.set(dx*k,dy*k,dz*k,cos(small))).normalize()
   }
 }
 // A zip, dive or a last-moment change of hands can put the new target
 // almost half a turn away. Bound the angular speed, including on IK.
 function follow(node,rate){
   if(flow&&rate<=45){articulate(node,rate);return}
   let k=alpha(rate*gain)
   if(!snap&&rate<=45){
     const limit=(node===root?17:26)*step*(interrupted>0?.56+.44*smooth(.245,.055,interrupted):1)
     // Most targets are close. Only measure the arc for large changes.
     if(abs(q.dot(node.quaternion))<.99)
       k=min(k,limit/max(.00001,q.angleTo(node.quaternion)))
   }
   node.quaternion.slerp(q,k)
 }
 function pose(node,x,y=0,z=0,rate=21){
   q.setFromEuler(euler.set(x,y,z,'YXZ'))
   follow(node,rate)
 }
 // Hands share a single straight line through their grip centres, in
 // the chest frame. The free hand lands below the loaded one. Solve
 // to the knuckle rather than to the wrist so the cable meets the fist.
 const gripBase=new Vec(),gripVector=new Vec(),stackQ=new Quat(),stackPoint=new Vec()
 const fist=new Vec(),fistQ=new Quat(),fistAxis=new Vec(0,-1,0),elbowQ=new Quat()
 const hinge=new Vec(1,0,0),sweepQ=new Quat()
 function stack(l,high,stretch){
   const {wrist,fore,side,arm}=l
   stackPoint.copy(gripBase).addScaledVector(gripVector,high?.159-.011*stretch:0)
   // The fist closes across the line. Putting both hands in the same
   // direction as the cable would put one wrist inside the other palm.
   if(high)fist.set(-side*.78,.34,-.56).normalize()
   else fist.set(-side*.86,.40,-.33).normalize()
   stackPoint.addScaledVector(fist,-.075)
   const cross=lead*gripVector.x
   stackPoint.x+=side*((high?.014:.006)+.014*smooth(.31,-.15,cross)+.012*smooth(.084,-.216,cross))
   direction.subVectors(stackPoint,arm.position)
   const A=fore.position.length(),B=wrist.position.length()
   const d=clamp(direction.length(),.18,A+B-.004)
   direction.normalize()
   pole.set(side,-.37,high?.31:-.82)
   pole.addScaledVector(direction,-pole.dot(direction)).normalize()
   const c=clamp((A*A+d*d-B*B)/(2*A*d),-1,1),s=Math.sqrt(max(0,1-c*c))
   down.copy(direction).multiplyScalar(-c).addScaledVector(pole,-s)
   outward.copy(pole).multiplyScalar(c).addScaledVector(direction,-s)
   axis.crossVectors(down,outward)
   stackQ.setFromRotationMatrix(mat.makeBasis(axis,down,outward)).normalize()
   const flex=Math.acos(clamp((d*d-A*A-B*B)/(2*A*B),-1,1))
   inverse.copy(stackQ).multiply(elbowQ.setFromAxisAngle(hinge,flex)).invert()
   fistQ.setFromUnitVectors(fistAxis,fist.applyQuaternion(inverse))
   // Turn the palm around the solved grip axis. The emitter remains in
   // place while the line feeds across the knuckles of the closing fist.
   fistQ.multiply(elbowQ.setFromAxisAngle(fistAxis,-side*(high?0.43:0.76)))
   return flex
 }
 function gripWrist(b,x,y,z,w,rate){
   q.setFromEuler(euler.set(x,y,z,'YXZ'))
   if(w)q.slerp(fistQ,w)
   follow(b,rate)
 }
 // Two-link IK. Point the palm at the world attachment after rotating the
 // torso. Limit the inside reach so an overhead line clears the helmet.
 function reach(l,target,flex,load,blend=1,clasp=0){
   const {arm,fore,wrist,side}=l
   direction.copy(target).sub(arm.position).normalize()
   // Leave space outside the hip while the arm comes round the body.
   // As the chest faces the anchor, let the wrist settle onto the line.
   const outside=recast*(1-smooth(.05,.245,trail))*smooth(.15,-.42,direction.y)
   direction.x=side*max(.12+outside,side*direction.x)
   direction.y=max(-.4,direction.y)
   direction.normalize()
   pole.set(.72*side,-1,.22+load*.28)
   pole.addScaledVector(direction,-pole.dot(direction)).normalize()
   const a=wrist.position.length()+.075
   const upper=atan2(a*sin(flex),fore.position.length()+a*cos(flex))
   down.copy(direction).multiplyScalar(-cos(upper)).addScaledVector(pole,-sin(upper))
   outward.copy(pole).multiplyScalar(cos(upper)).addScaledVector(direction,-sin(upper))
   axis.crossVectors(down,outward)
   q.setFromRotationMatrix(mat.makeBasis(axis,down,outward)).normalize()
   if(blend<1)q.slerp(freeArm,1-blend)
   if(clasp>0)q.slerp(stackQ,clasp)
   follow(arm,32+13*clasp)
 }
 function hand(side,out=new Vec()){
   const l=sides[side<0?0:1]
   if(l.tip)return out.setFromMatrixPosition(l.tip.matrixWorld)
   return out.set(0,-.075,0).applyMatrix4(l.wrist.matrixWorld)
 }
 // Mid-flip the nearer wrist can be turned back into the suit. Score a
 // prospective cast in world space, after the current spine rotation.
 const ray=new Vec(),origin=new Vec(),probe=new Vec()
 function aimScore(target,side){
   hand(side,origin)
   ray.copy(target).sub(origin).normalize()
   probe.setFromMatrixPosition(sides[side<0?0:1].arm.matrixWorld)
   return probe.sub(origin).normalize().dot(ray)*-1
 }
 const guardPoints=[j.hips,j.chest,j.neck||j.head,j.head]
 function castReady(target,side){
   if(aimScore(target,side)<.045)return false
   for(const joint of guardPoints){
     probe.setFromMatrixPosition(joint.matrixWorld).sub(origin)
     probe.addScaledVector(ray,-max(0,probe.dot(ray)))
     if(probe.lengthSq()<.15*.15)return false
   }
   return true
 }
 const targetLocal=new Vec(),femur=new Vec(0,1,0),turnout=new Quat()
 // The solver locates the chest. During an aerial rotation the centre of
 // mass should stay on the parabola even when both legs whip past the face.
 // Measure a sparse mass distribution in the current articulated pose.
 const mass=new Vec(),offset=new Vec(),point=new Vec()
 const leave=new Vec()
 let fromFace=null,carry=0,centred=0
 function weigh(joint,share){
   mass.addScaledVector(point.setFromMatrixPosition(joint.matrixWorld).sub(root.position),share)
 }
 function balance(weight){
   mass.set(0,0,0)
   if(weight>0){
     // Approximate segment midpoints with their adjacent joints.
     // Shares add to one. Keep the same mass distribution while
     // attached, folding up into the release and opening in the air.
     weigh(j.hips,.164);weigh(j.spine||j.chest,.085);weigh(j.chest,.163)
     weigh(j.neck||j.head,.079);weigh(j.head,.073)
     for(const l of sides){
       weigh(l.thigh,.058);weigh(l.shin,.079);weigh(l.foot,.035)
       weigh(l.arm,.014);weigh(l.fore,.024);weigh(l.wrist,.008)
     }
     mass.y+=.112
     mass.multiplyScalar(-weight).clampLength(0,.36)
   }
   offset.lerp(mass,alpha(weight>0?57:25))
   if(offset.lengthSq()>1e-8){
     root.position.add(offset)
     root.updateWorldMatrix(true,true)
   }
 }
 // Animate the last part of a turn and the first pull on a single clock.
 // t = 0 is the catch, regardless of the length of the trick. The reaching
 // shoulder goes first, then the ribcage, the hips and finally the ankles.
 // A predicted hand can change if the player steers around a corner.
 function thread(o,s,input,phase,inAir,aim,side,pattern){
   const span=s.autoStyle?s.airSpan:s.trickSpan
   const t=inAir?-(1-phase)*(span||1.2):s.swingTime
   if(!(t>-.40&&t<.59)||!aim)return
   const incoming=inAir?s.nextPattern:pattern
   if(incoming==null)return
   const speed=max(1,hypot(s.vx,s.vz))
   const bank=clamp(-.72*atan2(((aim.z-s.z)*s.vx-(aim.x-s.x)*s.vz)/speed,
     max(aim.y-s.y+min(t,0)*s.vy,1))-.26*(input.steer||0),-.74,.74)
   const narrow=smooth(6,-17,s.vy)
   const broad=inAir&&s.autoStyle==='bank'
   const leadIn=inAir?(broad?smooth(.51,.779,phase):smooth(.64,.914,phase)):1
   const a=leadIn*smooth(-.393,broad?-.061:-.032,t)*smooth(.38,.031,t)
   const pass=smooth(-.207,.292,t),wind=smooth(-.344,.115,t)
   const kneeSide=incoming===1||incoming===2?side:-side
   const pitch=-1.07+.58*pass+.17*(1-narrow)
   const yaw=side*(.33*pass+.073)
   const roll=bank*(.58+.36*pass)+side*(.14-.24*pass)
   // The body rotation can be unwrapped past a full turn. Apply the
   // difference on that turn so that the recovery cannot rewind a flip.
   const unwind=inAir?a*(broad?smooth(.64,.92,phase):smooth(.805,.979,phase)):a
   o.lean+=unwind*(inAir&&o.spinX>0?.17*(1-narrow):delta(o.lean+o.spinX,pitch))
   o.roll+=unwind*delta(o.roll+o.spinZ,roll)
   if(inAir)o.turn+=delta(o.turn,0)*a*(broad?smooth(.64,.89,phase):smooth(.815,.970,phase))
   o.hips=mix(o.hips,yaw,a)
   o.tilt=mix(o.tilt,side*(.16-.36*pass),a)
   const reach=leadIn*smooth(-.39,-.095,t)*smooth(.36,.048,t)
   o.twist=mix(o.twist,-side*(.25+.62*wind-.11*pass),reach)
   o.bend=mix(o.bend,.23-.48*wind+.11*pass,reach)
   o.bankChest=mix(o.bankChest,side*(.12-.34*wind),reach)
   o.head=mix(o.head,.28+.40*wind-.13*pass,reach)

   // Carry the shape of the last turn into this shoulder. A rising
   // catch keeps the knees together until the free palm reaches up.
   // Coming off a back roll, hang a heel out for balance before the
   // arm straightens. A long dive trails both legs behind the hips.
   const next=inAir?s.hookCount+1:s.hookCount
   const deep=incoming===2&&next%3!==0,flat=incoming===1&&next%12===5
   const rollIn=incoming===1&&!flat,first=incoming===0&&next>1
   const gather=smooth(-.397,-.021,t)*smooth(.370,-.046,t)*leadIn
   const swing=smooth(-.163,.256,t)*smooth(.58,.223,t)*leadIn
   const kick=smooth(-.149,.217,t)*smooth(.56,.19,t)*leadIn
   if(deep){
     o.lean+=.31*gather+.06*swing
     o.roll-=side*.19*gather
     o.hips+=side*(.41*gather+.08*swing)
     o.tilt+=side*.12*gather
     o.twist+=side*(.22*gather+.29*swing)
     o.bend-=.29*gather+.125*swing
     o.head-=.19*gather
   }else if(rollIn){
     o.turn-=side*(.32*gather+.18*swing)
     o.hips+=side*(.33*gather+.155*swing)
     o.twist-=side*(.22*gather+.26*swing)
     o.lean+=.405*gather-.15*swing
     o.roll+=side*(.26*gather-.116*swing)
     o.bankChest+=side*.27*kick
     o.bend+=.18*swing-.10*gather
   }else if(flat){
     o.lean-=.31*gather
     o.roll+=side*(.33*gather+.155*swing)
     o.hips-=side*.38*gather
     o.twist+=side*.22*swing
     o.bankChest+=side*.13*swing
   }else if(first){
     o.lean+=.23*swing+.19*gather
     o.tilt-=side*.21*gather
     o.hips-=side*.415*gather
     o.twist+=side*.169*swing
   }
   const leg=leadIn*smooth(-.337,broad?-.082:-.072,t)*smooth(.421,.10,t)
   for(let i=0;i<2;i++){
     const l=o.limbs[i],sign=i?1:-1,high=kneeSide===sign
     const flex=smooth(-.205,0.087,t)*smooth(0.35,0.087,t)
     const bend=smooth(-.287,0.135,t)*smooth(0.35,0.135,t)
     // Keep one heel reaching while the other knee cuts across. Unfold
     // the trailing lower leg after the pelvis starts following the line.
     if(high){
       l.hip=mix(l.hip,1.47-.92*bend+.13*pass,leg)
       l.knee=mix(l.knee,2.11-1.19*flex+.1*pass,leg)
       l.spread=mix(l.spread,.66-.35*bend,leg)
       l.toe=mix(l.toe,-.24-.29*pass,leg)
     }else{
       l.hip=mix(l.hip,-.47+.26*pass+.10*flex,leg)
       l.knee=mix(l.knee,.16+.93*flex-.18*pass,leg)
       l.spread=mix(l.spread,.4-.31*pass,leg)
       l.toe=mix(l.toe,-.56+.19*bend,leg)
     }
     if(sign!==side){
       l.ax=mix(l.ax,-1.01+.78*pass,reach)
       l.az=mix(l.az,sign*(1.69-.92*pass-.22*wind),reach)
       l.ay=mix(l.ay,sign*(.31-.44*pass),reach)
       l.elbow=mix(l.elbow,.26+.38*wind-.32*pass,reach)
     }
     const hook=sign===side
     if(deep){
       l.hip=mix(l.hip,hook?1.18:1.59,gather)
       l.knee=mix(l.knee,hook?1.99:2.22,gather)
       l.spread=mix(l.spread,hook?.47:.43,gather)
       l.hip=mix(l.hip,hook?-.23:.35,kick)
       l.knee=mix(l.knee,hook?.34:1.69,swing)
       if(!hook){
         l.ax=mix(l.ax,.54,kick*.48)
         l.az=mix(l.az,sign*(1.29-.12*kick),.43*gather+.4*kick)
         l.elbow=mix(l.elbow,.58,gather)
         l.ay=mix(l.ay,sign*.49,kick*.64)
       }
     }else if(rollIn){
       if(hook){
         l.hip=mix(l.hip,1.91,gather)
         l.knee=mix(l.knee,2.18,gather)
         l.hip=mix(l.hip,-.37,swing)
         l.knee=mix(l.knee,.16,swing)
         l.spread=mix(l.spread,.118,swing)
       }else{
         l.hip=mix(l.hip,-.24,gather)
         l.knee=mix(l.knee,.22,gather)
         l.hip=mix(l.hip,.74,swing)
         l.knee=mix(l.knee,1.92,swing)
         l.spread=mix(l.spread,.27,swing)
         l.ax=mix(l.ax,-.15,gather)
         l.az=mix(l.az,sign*1.43,gather)
         l.ax=mix(l.ax,-1.1,kick*.76)
         l.az=mix(l.az,sign*.57,kick)
         l.elbow=mix(l.elbow,.8,gather)
       }
     }else if(flat){
       l.hip=mix(l.hip,hook?-.23:.25,gather)
       l.knee=mix(l.knee,hook?.13:.82,gather)
       l.spread=mix(l.spread,hook?.22:.14,gather)
       if(!hook){
         l.ax=mix(l.ax,-.93,swing*.42)
         l.az=mix(l.az,sign*.7,swing*.44)
       }
     }else if(first){
       l.hip=mix(l.hip,hook?.42:1.63,gather)
       l.knee=mix(l.knee,hook?1.53:2.18,gather)
       l.spread=mix(l.spread,hook?.27:.79,gather)
       if(!hook){
         l.ax=mix(l.ax,.16,gather*.48)
         l.az=mix(l.az,sign*1.23,gather*.6)
         l.elbow=mix(l.elbow,.69,kick*.58)
       }
     }
   }
   if(incoming===3&&aim.takeIn>.24&&!input.dive&&!input.reel){
     // Open one hip on the way down. The opposing heel overtakes it
     // as the line pulls through the shoulder, before the turn starts.
     const down=inAir?-s.vy:s.pull?.down||-s.vy
     const plunge=smooth(8,18,down)*smooth(.24,.63,aim.takeIn)
     const far=o.limbs[side>0?0:1],near=o.limbs[side>0?1:0]
     const load=plunge*smooth(-.277,-.01,t)*smooth(.38,.048,t)
     const reel=plunge*smooth(-.051,.31,t)*smooth(.582,.359,t)
     const clear=plunge*smooth(.062,.351,t)*smooth(.547,.353,t)
     const stretch=plunge*smooth(-.235,.07,t)*smooth(.474,.123,t)
     o.lean+=.48*stretch
     o.roll+=side*(.26*stretch+.109*reel)
     o.turn-=side*(.26*stretch+.37*reel)
     o.hips+=side*(.15*load-.51*reel)
     o.bend-=.14*load-.17*reel
     o.twist+=side*(.21*reel-.33*load)
     o.tilt+=side*(.12*reel-.18*load)
     far.hip=mix(far.hip,1.39,load)
     far.knee=mix(far.knee,1.89,load)
     far.spread=mix(far.spread,.53,load)
     far.knee=mix(far.knee,.28,clear)
     far.hip=mix(far.hip,.36,clear)
     far.spread=mix(far.spread,.27,clear)
     far.toe-=.24*clear
     near.hip=mix(near.hip,-.39,load)
     near.knee=mix(near.knee,.26,load)
     near.hip=mix(near.hip,.94,reel)
     near.knee=mix(near.knee,2.19,reel)
     near.spread=mix(near.spread,.22,reel)
     near.toe-=.17*load
     far.ax=mix(far.ax,-.15,stretch)
     far.elbow=mix(far.elbow,.73,stretch)
     far.az=mix(far.az,-side*.79,stretch)
   }
 }

 // The incoming hand balances the unloaded side before shooting.
 // The support arm and ankles lag the roll into the descent.
 function floatInto(o,t,lag,side,inAir,phase){
   const amt=smooth(0,.268,lag)
   const into=smooth(-.275,.025,t)
   const fall=smooth(-.096,lag+.09,t)
   const w=amt*into*(inAir?smooth(.724,.949,phase):1)
   const body=w*smooth(lag+.24,lag-.13,t)
   const feet=w*smooth(lag+.32,lag-.037,t)
   const hand=w*smooth(lag+.012,lag-.208,t)
   const flare=smooth(-.162,lag*.84,t)
   o.lean+=body*delta(o.lean+(inAir?o.spinX:0),-.47-.67*fall)
   o.roll+=body*delta(o.roll+(inAir?o.spinZ:0),side*(-.25+.53*flare))
   o.turn+=body*delta(o.turn,side*(.36-.54*fall))
   o.hips=mix(o.hips,side*(-.23+.57*flare),body)
   o.tilt=mix(o.tilt,side*(.16-.29*fall),body)
   o.twist=mix(o.twist,side*(.39-.94*flare),body)
   o.bend=mix(o.bend,.29-.57*fall,body)
   o.bankChest=mix(o.bankChest,side*(.27-.37*fall),body)
   o.head=mix(o.head,.16+.41*fall,body)
   for(let i=0;i<2;i++){
     const sign=i?1:-1,reach=sign===side,l=o.limbs[i]
     const cut=smooth(-.073,lag+(reach?.139:.028),t)
     l.hip=mix(l.hip,reach?1.08-1.44*cut:-.08+1.79*cut,feet)
     l.knee=mix(l.knee,reach?1.94-1.67*cut:.63+1.43*cut,feet)
     l.spread=mix(l.spread,reach?.62-.45*cut:.28+.41*cut,feet)
     l.toe=mix(l.toe,reach?-.19-.39*cut:-.47+.28*cut,feet)
     const arm=reach?hand:body
     l.ax=mix(l.ax,reach?-.52+1.11*flare:.29-1.22*fall,arm)
     l.az=mix(l.az,sign*(reach?1.94-.83*flare:1.26+.27*fall),arm)
     l.ay=mix(l.ay,sign*(.23-.32*fall),arm)
     l.elbow=mix(l.elbow,reach?.29+1.09*flare:.53-.18*fall,arm)
   }
 }
 function update(s,input={},dt=1/60,reset=false){
   step=clamp(dt,0,.12)
   tick++
   const h=hypot(s.vx,s.vz),speed=hypot(h,s.vy)
   const floor=!!s.grounded,wall=!!s.wallRun&&!!s.wall&&!floor
   const target=s.zip?.target??(Number.isFinite(s.zip?.x)?s.zip:s.anchor)
   const zip=!!(s.zip&&target),hang=!!s.anchor&&!zip
   const heading=h>(floor?.12:.7)?atan2(s.vx,-s.vz):floor&&seeded&&!reset?dir:(s.yaw??input.yaw??0)
   snap=reset||!seeded||dt>.32||hypot(lastX-s.x,lastY-s.y,lastZ-s.z)>max(6,step*(speed+18))
   if(snap){
     shift=exit=exitPower=freedom=clock=interrupted=priorPhase=0;priorStyle=null;pattern=-1
     dir=heading;bank=cycle=impact=drop=0;landing=2;ground=floor
     previous=null;jumpSpan=launch=relax=0;lead=(target?.side??s.side??1)<0?-1:1
     offset.set(0,0,0)
     fromFace=null;carry=0
   }
   clock+=step
   // On a banked wall run the torso can be half a metre outside the
   // tracking cylinder. Keep that separation as the feet push away.
   if(fromFace&&!s.climb&&!s.mantle&&!floor){
     const n=fromFace
     const d=clamp((root.position.x-lastX)*n.x+(root.position.z-lastZ)*n.z,0,1.96)
     leave.set(n.x*d,0,n.z*d)
     carry=.19+.19*max(0,d-.42)
   }
   fromFace=s.climb
   if(s.mantle||s.climb||floor)carry=0
   if(s.mantle&&mantlePose){
     dir=s.yaw;bank=0;ground=false;previous=null
     lastX=s.x;lastY=s.y;lastZ=s.z;offset.set(0,0,0)
     lead=s.mantle.side;impact=drop=launch=relax=exit=jumpSpan=freedom=0
     mantlePose(s,input)
     const m=s.mantle
     if(m.down&&wallPose&&m.t<.205){
       wallPose(s,input,step,true,1-smooth(.012,.205,m.t),m.wall)
       mantlePose.lipRoom(m,m.t)
       root.updateWorldMatrix(true,true)
     }
     return
   }
   if(floor&&!ground){
     landing=0;impact=clamp((s.impact||0)/23,.22,1);cycle=lead<0?.5:0
   }
   if(!floor&&ground){
     launch=.42
     // Transfer the push from the foot currently closest to contact.
     // With no run-up the leading foot is already forward in the idle.
     if(s.launchTime<.15&&s.vy>0&&!input.swing&&!s.vault&&!s.wall){
       jumpSpan=clamp(2*(s.vy/25+s.launchTime),.72,1.13)
       runUp=smooth(.6,11,h)
       if(h>.45)lead=cos(cycle*tau-.14)>0?1:-1
     }
   }
   if(target||floor||wall||s.vault||input.dive||s.trick!=null||s.autoStyle||s.airKick===false)jumpSpan=0
   const changed=previous!==target
   if(previous&&!target){
     // A rooftop push can follow a line release within one render tick.
     // Do not superimpose a release tuck on the first stride off a roof.
     relax=.42;exit=.69;exitPower=s.launchTime<.13?0:smooth(8,31,h)*smooth(-4,13,s.vy)
     // Preserve a strong upswing even when the player releases early.
     // Time the extension from the remaining impulse and vertical speed.
     const lift=s.vy+(s.kick?.up||0)*.74
     offAt=s.time
     freedom=s.pull?.anchor===previous&&s.launchTime>.16?
       smooth(9,26,h)*smooth(-5,8,lift)*smooth(.11,.45,s.swingTime):0
     driftTime=clamp(.68+.029*lift,.71,1.39)
   }
   if(hang&&previous!==target){
     pattern=s.pattern??(pattern+1)%4
     exchange=!!previous&&lead!==target.side
   }
   // A direct left/right transfer has no airborne spread between lines.
   // Let the heels pass each other before turning the knees back in.
   const pass=hang&&exchange?smooth(.155,.015,s.swingTime??0):0
   if(target||floor||s.wall||s.trick!=null||s.autoStyle||input.dive||jumpSpan||s.vault)exit=freedom=0
   const floatPhase=(s.time-offAt)/driftTime
   const loft=freedom*(1-smooth(.77,1,floatPhase))*smooth(1.5,3.7,s.y-s.floor)
   if(loft)flightPose(soar,'loft',floatPhase,lead)
   const release=1-exit/.69
   const coil=(1-loft)*exitPower*smooth(0,.28,release)*smooth(.75,.32,release)
   const flare=(1-loft)*exitPower*smooth(.28,.62,release)*smooth(1,.68,release)
   exit=max(0,exit-step)
   if(target)lead=(target.side??s.side??1)<0?-1:1
   previous=target;ground=floor;seeded=true
   lastX=s.x;lastY=s.y;lastZ=s.z
   const drift=delta(dir,heading)
   const load=hang?clamp(s.tension||0):0
   bank=mix(bank,clamp(drift*3.3,-1,1)*smooth(1,14,h),alpha(7))
   dir+=drift*alpha(floor?18:12)
   if(s.climb)dir=s.yaw
   // An outward wall jump uncoils over the supporting leg. Drive the
   // turn from contact time, independent of the chase camera orbit.
   const push=!floor&&!wall&&!zip&&!input.dive&&!s.autoStyle&&s.trick==null?s.pushOff:null
   const age=push?s.time-push.at:2
   const pushAge=age/(push?.span||(push?.cast?.235:.365))
   if(push&&pushAge<1.23){
     const start=push.from+push.turn*smooth(-.064,.902,pushAge)
     dir=start+delta(start,heading)*smooth(.63,1.20,pushAge)
     bank*=smooth(.52,1.15,pushAge)
   }
   const fall=smooth(0,24,-s.vy),rise=smooth(1,21,s.vy),rush=smooth(3,39,speed)
   const glide=target||floor||wall||s.trick!=null?0:fall*(1-drop)
   const landingKick=floor?impact*exp(-((landing-.082)**2)/.021):0
   const takeoff=max(clamp(launch/.42),clamp(1-(s.launchTime??8)/.42))*clamp(s.vy/6)
   const coast=target?0:clamp(relax/.42)
   // A held opening leap feeds the same wide, one-knee-up silhouette as a
   // release. The raised hand already has a graceful line to the next catch.
   const ready=!!s.waiting&&!floor&&!target
   const vault=target||floor||s.trick!=null?0:smooth(0,.24,s.vault||0)*smooth(.66,.52,s.vault||0)
   const reachOut=ready?1:(!floor&&!wall&&!target&&!input.dive&&s.trick==null ? .55*coast*(1-exitPower):0)
   const wind=sin(clock*4.2)*.047+sin(clock*8.7)*.023
   const inhale=sin(clock*3.1)
   const arc=hang?atan2((target.x-s.x)*sin(dir)-(target.z-s.z)*cos(dir),max(1,target.y-s.y)):0
   // The solver owns the trick clock. Render-rate changes cannot select a
   // different flourish or hold a grab after the next line has attached.
   const manual=Number.isFinite(s.trick)
   const style=manual?(s.rollDir?'roll':s.reverse?'back':'front'):s.autoStyle
   const flying=!!style&&!target&&!floor&&!wall
   const phaseAir=flying?(manual?s.trick/(s.trickSpan||.72):s.autoPhase):0
   // Let the heels and ribs coast into the cast. Ease the response
   // before the weight transfers so a faster display sees the same turn.
   bleed=style==='bank'&&flying?1-.54*smooth(.84,.995,phaseAir):1
   hangPose(motion,s,input,step,snap,pattern,lead,arc,load)
   const cast=hang&&s.windup
   // A scissor launch can lead with one wing, or open both shoulders.
   // Keep the same silhouette on both sides of the release.
   const kind=cast||style
   const clip=kind==='flare'&&pattern===3&&s.hookCount%12===3?'swoop':kind
   s.airClip=flying?(clip==='twist'&&s.hookCount%12===5?'butterfly':clip):null
   // Let an early manual release finish its windup. Blend the last
   // fraction of the loaded turn into the new clock across the apex.
   const advance=flying&&s.freeTurn?min(.176,max(0,s.pull.left))*(clip==='risingTurn'?1-smooth(.414,.784,phaseAir):.33*(1-smooth(0,.42,phaseAir))):0
   let sweep=manual?phaseAir:flying||cast?transfer.ramp(cast?-s.pull.left/(cast==='flare'?1:1.31):phaseAir-advance/1.31):0
   // An oblique throw can first become eligible for a trick near
   // release. Give the windup a few ticks to catch up with that arc.
   if(cast){
     if(cast!==windClip||snap||changed)windPhase=0
     windPhase=sweep=min(sweep,windPhase+step*.83)
   }
   windClip=cast
   // Load on the last pull dictates the rate of the pike. Drive the
   // legs early and pay that time back while the body is long and open.
   const whipUp=!manual&&flying&&clip==='back'?
     smooth(.44,1.04,s.pull?.kick||0)*smooth(.89,1.29,s.airSpan):0
   const checkTurn=flying&&!manual&&style==='twist'&&s.hookCount%12!==5?
     (s.carryDown||0)*smooth(1.21,1.393,s.airSpan):0
   // Take up the turn while the arms are folded and spend that time
   // again once the elbows swing out. Preserve both endpoint speeds.
   if(checkTurn){
     const drive=.103*smooth(.012,.307,phaseAir)-.018*smooth(.28,.459,phaseAir)
     sweep+=drive*checkTurn*(1-smooth(.671,1,phaseAir))
   }
   if(whipUp)sweep+=.091*whipUp*smooth(.005,.268,phaseAir)*(1-smooth(.269,.799,phaseAir))
   if(cast&&sweep>0)windup(motion,clip,sweep,lead,s.hookCount%12===5)
   if(flying)flightPose(motion,clip,sweep,clip==='bank'?s.bankSide:manual&&s.rollDir?Math.sign(s.rollDir):lead,
      !manual&&s.hookCount%12===5)
   if(flying&&manual&&style==='front'){
     // On a falling entry the chest is already tipped forward.
     // Preserve the dive rather than rocking back at the first key.
     motion.lean-=.75*(1-smooth(.014,.237,phaseAir))
   }
   if(flying&&!manual){
     // Keep the uncoiling direction of the previous throw. In particular
     // the forward somersault starts folding *before* the hand opens.
     const f=1-smooth(0,.215,phaseAir)
     if(style==='front'){
       motion.lean-=.55*f
       motion.turn+=.16*lead*f
       motion.twist+=.46*lead*f
       motion.bend+=.085*f
       const free=motion.limbs[lead===1?0:1]
       free.ax-=.68*f;free.elbow-=.48*f
       free.hip-=.46*f;free.knee-=.57*f
     }
     if(style==='back'){
       const preload=s.pull?.kick||0
       // Preserve rotation at release. As the knees tuck they speed
       // up the turn, as the boots extend overhead it slows again.
       const curl=1-smooth(.042,.369,phaseAir)
       motion.lean+=(.22+.53*preload)*curl
       const rise=1-smooth(0,.275,phaseAir)
       motion.turn+=lead*.18*preload*rise
       motion.roll-=lead*.18*preload*rise
       motion.hips-=lead*.42*preload*rise
       motion.lean+=.32*preload*smooth(.006,.159,phaseAir)*(1-smooth(.164,.42,phaseAir))
       motion.bend+=.275*preload*smooth(.037,.20,phaseAir)*(1-smooth(.204,.345,phaseAir))
       motion.bend+=.095*preload*f
       const leg=motion.limbs[lead===1?0:1]
       leg.knee-=.23*preload*f
       // Unfold the pike from the waist before the arm fans open.
       const open=1-smooth(.037,.24,phaseAir)
       leg.hip-=.104*preload*open
       leg.ax+=.68*preload*open
       leg.az-=.16*lead*preload*open
       leg.elbow-=.35*preload*open
       const inside=motion.limbs[lead===1?1:0]
       inside.spread-=.14*preload*f
       inside.hip-=.068*preload*f
       inside.knee=min(2.48,inside.knee+.31*preload*f)
       leg.spread-=.128*preload*f
       leg.az-=lead*.35*preload*f
       if(whipUp){
         const line=whipUp*smooth(.268,.446,sweep)*(1-smooth(.459,.673,sweep))
         // Pass the heels close over the shoulder. One hand reaches
         // down first. The other follows an arc past the ear.
         motion.bend-=.204*line
         motion.head-=.24*line
         const trail=smooth(.345,.605,sweep)
         inside.ax=mix(inside.ax,1.76+1.22*trail,line)
         inside.az=mix(inside.az,lead*(.67-.57*trail),line)
         inside.elbow=mix(inside.elbow,.61-.35*trail,line)
         leg.ax=mix(leg.ax,3.10,line)
         leg.az=mix(leg.az,-lead*.041,line)
         leg.elbow=mix(leg.elbow,.105,line)
         for(const l of motion.limbs){
           l.knee=mix(l.knee,.075,line)
           l.hip=mix(l.hip,-.036,line)
           l.spread=mix(l.spread,.021,line)
           l.toe=mix(l.toe,-.71,line)
         }
         // The outside heel finishes its kick as the opposite knee
         // starts to yield. Break the long line at the hip, then let
         // the trailing boot and the reaching arm follow on different beats.
         const yieldKnee=whipUp*smooth(.416,.591,sweep)*(1-smooth(.597,.723,sweep))
         const reach=whipUp*smooth(.326,.428,sweep)*(1-smooth(.483,.658,sweep))
         inside.hip+=.365*yieldKnee
         inside.knee+=.756*yieldKnee
         inside.spread+=.126*yieldKnee
         inside.toe+=.178*yieldKnee
         inside.ax+=.325*reach
         inside.az-=lead*.258*reach
         inside.elbow-=.198*reach
         leg.knee+=.207*yieldKnee
         leg.hip-=.136*yieldKnee
         leg.toe+=.105*yieldKnee
         motion.bend-=.198*yieldKnee
         motion.tilt+=lead*.095*yieldKnee
         // The shoulders lead the second fold. Reel in the knees on
         // separate beats before opening the leading arm for the catch.
         const seat=whipUp*smooth(.505,.665,sweep)*(1-smooth(.70,.851,sweep))
         const fold=whipUp*smooth(.527,.699,sweep)*(1-smooth(.729,.877,sweep))
         const curl=whipUp*smooth(.56,.714,sweep)*(1-smooth(.742,.88,sweep))
         motion.bend=mix(motion.bend,-.85,seat)
         motion.head=mix(motion.head,-.36,seat)
         motion.twist=mix(motion.twist,-.22*lead,seat)
         inside.hip=mix(inside.hip,1.98,fold)
         inside.knee=mix(inside.knee,2.27,fold)
         inside.spread=mix(inside.spread,.34,fold)
         leg.hip=mix(leg.hip,1.83,curl)
         leg.knee=mix(leg.knee,2.41,curl)
         leg.spread=mix(leg.spread,.31,curl)
         inside.ax=mix(inside.ax,.29,seat)
         inside.az=mix(inside.az,.715*lead,seat)
         inside.elbow=mix(inside.elbow,.85,seat)
         leg.ax=mix(leg.ax,.63,fold)
         leg.az=mix(leg.az,-1.08*lead,fold)
         leg.elbow=mix(leg.elbow,.78,fold)
       }
     }
     if(style==='twist'){
       const wide=s.hookCount%12===5
       motion.lean+=(wide?-.11:.15)*f
       motion.roll-=.189*lead*(1-smooth(.046,.224,phaseAir))
       if(wide)motion.turn-=lead*.31*f
       const leg=motion.limbs[lead===1?0:1]
       leg.knee+=(wide?-.21:.62)*f
     }
     if(style==='loft'){
       const power=s.pull?.kick||0
       motion.lean+=(.18+.45*power)*f
       motion.turn+=lead*.19*power*f
       motion.roll-=lead*.16*power*f
     }
     if(style==='risingTurn'||(style==='roll'||style==='flare')&&pattern===3)motion.roll+=.20*lead*f
   }
   // Once the line has started to turn the pelvis, keep that momentum
   // even if a different trick is requested or the grip changes early.
   let pivot=0,foldPivot=0
   if(snap||wall||floor)pivotLine=null
   if(cast==='risingTurn'&&pivotLine!==target&&s.pull.left>.287){
     pivotLine=target;turnSign=-lead;turnTime=-.491
   }
   const braced=pivotLine&&pivotLine===target&&hang&&s.pull?.anchor===target
   const wheel=flying&&clip==='risingTurn'
   if(pivotLine){
     if(braced)turnTime=clamp(-s.pull.left,turnTime,turnTime+step*1.85)
     else if(wheel)turnTime=phaseAir*s.airSpan-advance
     else turnTime+=step*(turnTime<-.126?-1:1)
     pivot=turnSign*tau*smooth(-.491,.332,turnTime)
     if(!braced&&(turnTime>=.332||turnTime<=-.491))pivotLine=null
   }
   if(braced||wheel){
     const seconds=braced?turnTime:phaseAir*s.airSpan-advance
     const weight=smooth(-.43,-.055,seconds)*(1-smooth(-.012,.395,seconds))
     const open=smooth(.25,.54,seconds)*(1-smooth(.605,.848,seconds))
     foldPivot=weight
     motion.twist+=lead*.035*weight
     motion.lean-=.72*weight
     motion.roll-=lead*.44*weight
     motion.bend-=.38*weight+.13*open
     motion.head+=.11*weight
     motion.bankChest-=lead*.14*weight
     if(braced)motion.flex=mix(motion.flex,.77,weight)
     const near=motion.limbs[lead===1?1:0],far=motion.limbs[lead===1?0:1]
     near.hip=mix(near.hip,2.03,weight)
     near.knee=mix(near.knee,2.31,weight)
     near.spread=mix(near.spread,.72,weight)
     far.hip=mix(far.hip,1.68,weight)
     far.knee=mix(far.knee,1.81,weight)
     far.spread=mix(far.spread,.47,weight)
     far.ax=mix(far.ax,.69,weight)
     far.elbow=mix(far.elbow,.38,weight)
     far.az=mix(far.az,-lead*(1.39+.53*smooth(-.035,-.291,seconds)),weight)
     for(const l of motion.limbs){
       l.hip=mix(l.hip,.025,open)
       l.knee=mix(l.knee,.092,open)
       l.spread=mix(l.spread,.04,open)
       l.toe=mix(l.toe,-.69,open)
     }
     near.ax=mix(near.ax,2.69,open)
     near.az=mix(near.az,lead*.34,open)
     near.elbow=mix(near.elbow,.61,open)
     far.ax=mix(far.ax,3.01,open)
     far.az=mix(far.az,-lead*.16,open)
     far.elbow=mix(far.elbow,.19,open)
     const fold=smooth(.532,.695,sweep)*(1-smooth(.744,.904,sweep))
     foldPivot+=fold*.44
     motion.bend-=.47*fold
     motion.head-=.29*fold
     near.hip=mix(near.hip,1.73,fold)
     near.knee=mix(near.knee,2.14,fold)
     near.spread=mix(near.spread,.51,fold)
     far.hip=mix(far.hip,2.02,fold)
     far.knee=mix(far.knee,2.16,fold)
     far.spread=mix(far.spread,.56,fold)
     near.ax=mix(near.ax,.56,fold)
     near.az=mix(near.az,lead*1.24,fold)
     near.elbow=mix(near.elbow,1.13,fold)
     far.ax=mix(far.ax,1.14,fold)
     far.az=mix(far.az,-lead*1.28,fold)
     far.elbow=mix(far.elbow,1.31,fold)
   }
   const choreo=hang||flying
   // Carry momentum through an interruption instead of hauling the body
   // upright while a hand is still on the far side of a rotation.
   if(snap||floor||wall)interrupted=0
   else if(priorStyle&&(!flying||style!==priorStyle||manual!==lastManual)&&(priorPhase<.93||manual!==lastManual&&manual))interrupted=.28
   // In a long fall the predicted grip can disappear behind a ledge,
   // switch hands, or be cancelled by the player. Keep the joint
   // velocities through the change, even when no cable is attached.
   const proposed=!target&&!wall&&!floor&&!flying&&input.swing&&!input.dive?s.nextLine?.side||0:0
   const retarget=proposed!==searchHand&&!target&&!flying
   searchHand=proposed
   // Releasing in the last part of a turn cancels the predicted
   // cast. Ease out of the reach with the current angular velocity.
   const hand=flying&&input.swing&&!input.dive?s.nextLine?.side||0:0
   const pullBack=flying&&reaching&&hand!==reaching
   reaching=hand
   const take=s.kickAt==null?1:s.time-s.kickAt
   const pushCast=hang&&take<.64&&s.swingTime+.017>=take
   if(snap||wall||floor){onset=trail=0;soft=94;recast=reaching=0}
   else if(changed||retarget||pullBack||priorStyle!==(flying?style:null)||flying&&manual!==lastManual){
     trail=0;onset=hang?0.302:flying?0.252:.21
     soft=hang&&priorPhase>.84?(s.reachDelay>.31?6:4.3):retarget?8:flying?13:11
     if(hang&&pattern===3&&target.takeIn>.24&&s.vy< -8){
       // Carry angular momentum through the approach instead of
       // accelerating every joint at once as the short line loads.
       onset=.395
     }
     if(flying&&s.freeTurn){soft=9.4;onset=.277}
     if(pullBack){soft=4.7;onset=.247}
     recast=hang&&priorStyle&&priorPhase<.84&&s.vy>-8&&s.y-s.floor>8?
       (priorStyle==='twist'||priorStyle==='roll'?.815:.277):0
     if(recast){
       // On a quick second press the line can already be in flight
       // with both heels overhead. Take up that turn through the slack.
       onset=.586;soft=3.92
     }
     if(style==='bank'&&flying){onset=.38;soft=5.1}
     if(hang&&priorStyle==='bank'){onset=.438;soft=3.15}
     if(pushCast&&take<.13){soft=24;onset=.17}
   }
   // Free fall can last for seconds. Keep the same angular velocities
   // all the way to the next catch, including a last-second dive cancel.
   flow=!snap&&!wall&&!floor&&step>0&&(flying||hang||searchHand||onset>0)
   trail+=step
   priorStyle=flying?style:null;priorPhase=phaseAir;lastManual=manual
   // Transfer tension through the old pose into the new shoulder over the
   // first tenth of a second. Preserve the fast response of the controls.
   gain=hang?.34+.66*smooth(.014,.115,s.swingTime||0)
     :manual?.58+.42*smooth(0,.1,s.trick)
     :!target&&!floor&&!wall&&!flying&&relax>0?.32+.68*smooth(.014,.13,.42-relax):1
   const preview=!target&&!floor&&!wall&&input.swing&&!input.dive&&s.nextLine
   const handoff=preview?preview.side:lead
   const link=!!(flying&&preview||hang)
   const lag=link&&s.reachDelay||0
   const span=manual?s.trickSpan:s.airSpan
   const mark=flying?(phaseAir-1)*span:s.swingTime
   const paid=lag?smooth(-.335,-.031,mark-lag):1
   const prepare=preview?s.catchWeight*paid:0
   s.drawWeight=hang?paid:prepare
   if(link){
     thread(motion,s,input,phaseAir,flying,preview||target,handoff,pattern)
     if(lag&&mark<lag+.32)floatInto(motion,mark,lag,handoff,flying,phaseAir)
     if(pushCast){
       // The planted side extends while the opposite knee drives up.
       // Lead with the wrist, open the chest, and let the heel trail.
       const kick=smooth(.63,.175,take),raise=smooth(.012,.28,take)
       const back=motion.limbs[lead>0?1:0],front=motion.limbs[lead>0?0:1]
       motion.lean=mix(motion.lean,-.32+.49*raise,kick)
       motion.bend=mix(motion.bend,.09+.21*raise,kick)
       motion.roll=mix(motion.roll,-lead*(.15+.24*raise),kick)
       motion.hips=mix(motion.hips,lead*(.33+.23*raise),kick)
       motion.tilt=mix(motion.tilt,-lead*.13,kick)
       motion.twist=mix(motion.twist,-lead*(.72-.28*raise),kick)
       motion.head=mix(motion.head,.43-.26*raise,kick)
       back.hip=mix(back.hip,-.52+.39*raise,kick)
       back.knee=mix(back.knee,.24+.47*raise,kick)
       back.toe=mix(back.toe,-.68,kick)
       back.spread=mix(back.spread,.12+.22*raise,kick)
       front.hip=mix(front.hip,1.58+.33*raise,kick)
       front.knee=mix(front.knee,1.97+.16*raise,kick)
       front.toe=mix(front.toe,-.27,kick)
       front.spread=mix(front.spread,.28+.20*raise,kick)
       front.ax=mix(front.ax,-1.24+.82*raise,kick)
       front.ay=mix(front.ay,lead*.13,kick)
       front.az=mix(front.az,-lead*(.55+.55*raise),kick)
       front.elbow=mix(front.elbow,.48+.36*raise,kick)
     }
   }
   // A steep descent into the next short catch has time for the
   // shoulders to open. The trailing knee follows the leading one
   // while the arms check the spin, then the casting hand peels away.
   if(checkTurn&&phaseAir>.49){
     const f=smooth(.512,.744,phaseAir)*checkTurn
     const t=(phaseAir-1)*s.airSpan
     const r=f*(1-smooth(-.303,-.052,t))
     const k=f*(1-smooth(-.328,-.016,t))
     const up=smooth(.604,.834,phaseAir)
     motion.lean+=delta(motion.lean,-.34+.23*up)*r
     motion.roll+=delta(motion.roll+motion.spinZ,lead*(.28-.43*up))*r
     motion.turn+=delta(motion.turn,-lead*(.34-.51*up))*r
     motion.hips=mix(motion.hips,lead*(.21-.37*up),r)
     motion.tilt=mix(motion.tilt,lead*(.10-.17*up),r)
     motion.bend=mix(motion.bend,-.31-.19*up,r)
     motion.bankChest=mix(motion.bankChest,lead*(-.13+.27*up),r)
     motion.twist=mix(motion.twist,lead*(-.38+.58*up),r)
     motion.head=mix(motion.head,.27+.25*up,r)
     for(let i=0;i<2;i++){
       const side=i?1:-1,l=motion.limbs[i],first=side===lead
       const knee=smooth(first?.524:.617,first?.707:.778,phaseAir)*k
       const arms=f*(1-smooth(side===handoff?-.32:-.265,-.047,t))
       l.hip=mix(l.hip,1.85+(first?.08:-.04)*up,knee)
       l.knee=mix(l.knee,2.42-.14*up,knee)
       l.spread=mix(l.spread,.92-.16*up,knee)
       l.toe=mix(l.toe,-.53,knee)
       l.ax=mix(l.ax,first?-.59+.84*up:1.54-1.18*up,arms)
       l.az=mix(l.az,side*(1.54+.32*up+(first?.11:-.07)),arms)
       l.ay=mix(l.ay,side*(.30-.47*up),arms)
       l.elbow=mix(l.elbow,.32+.28*up,arms)
     }
   }
   // Letting go during a rotation: open into a glide. Don't reach
   // for an absent anchor, then swap both arms on the next frame.
   if(snap||wall||floor||target||input.dive){freeOut=2;openAir=0}
   else if(flying)freeOut=(phaseAir-1)*(manual?s.trickSpan||.72:s.airSpan||1)
   else if(freeOut>-.16&&freeOut<.65)freeOut=max(0,freeOut)+step
   else freeOut=2
   const loose=freeOut<.65&&!preview&&freeOut>-.48
   openAir=mix(openAir,loose?1:0,alpha(loose?12:26))
   const fanOut=freeOut<.65?openAir*smooth(-.31,-.016,freeOut)*smooth(.62,.238,freeOut):0
   const billow=smooth(-.205,.252,freeOut)
   const carryArm=smooth(-.042,.37,freeOut)
   const sweepOut=smooth(-.15,.165,freeOut)*smooth(.534,.184,freeOut)
   const guard=choreo?curve(s.tight||0):0
   // A long drop has a different rhythm from the half-beat between
   // cables. Catch the air on the chest, roll a shoulder through it, then
   // narrow the silhouette as vertical speed builds. The feet trail last.
   const plunge=choreo?0:(s.plunge||0)*(1-loft)
   const fold=plunge?smooth(14,44,-s.vy):0
   const stream=plunge?smooth(31,64,-s.vy):0
   const turnIn=plunge?smooth(2.95,4.46,s.freeAge):0
   const settle=plunge?sin(s.freeAge*2.95):0
   const whip=pattern===1?1:pattern===2?-.78:.56
   // Stand the chest up before impact. A dive ending at the asphalt would
   // otherwise leave the boots overhead while the knees start absorbing it.
   const brace=!floor&&!target&&!wall&&s.vy<-.5&&Number.isFinite(s.floor)
     ?smooth(.27+.19*fall,.048,(s.y-1.15-s.floor)/-s.vy):0
   const dive=!floor&&!target&&!wall&&input.dive
   drop=mix(drop,dive?1-brace:0,alpha(dive?8:13))
   // An ordinary jump gets one continuous push, gather and leg exchange.
   // The clock is tied to the impulse, with the terrain probe still able
   // to take over early or let go on the far side of a ledge.
   const u=jumpSpan?clamp(s.launchTime/jumpSpan):0
   const jump=jumpSpan?smooth(1,.80,u):0
   // With no wall in range, finish the step above the roof, bank the
   // chest through the apex and separate the limbs into the plunge.
   const sail=s.kickAt!=null&&!choreo&&!floor&&!wall&&!target&&!input.dive&&
     !push&&!vault&&input.swing&&s.airKick!==false?
     smooth(.034,.302,take)*smooth(1.32,.731,take)*(1-plunge):0
   const openRoof=sail?smooth(.26,.91,take):0
   const drive=jump?smooth(0,.18,u)*smooth(.54,.21,u):0
   const foldUp=jump?smooth(.16,.49,u)*smooth(.8,.50,u):0
   const scissor=jump?smooth(.34,.72,u):0
   const fan=jump?smooth(.23,.61,u):0
   const spring=push?(1-smooth(.43,.837,age))*(hang?1-smooth(.008,.22,s.swingTime):1):0
   const strike=spring?smooth(.016,.152,age)*(1-smooth(.18,.437,age)):0
   const driftOut=spring?smooth(.135,.50,age):0
   const gatherIn=spring?smooth(.114,.328,age)*(1-smooth(.326,.637,age)):0
   const leftWall=wall?-(s.wall.x*cos(dir)+s.wall.z*sin(dir)):0
   const along=clamp(abs(leftWall))
   const gait=stridePose(s,input,step,snap,floor,landingKick,lead,bank,dir)
   if(floor)cycle=gait.cycle
   else if(wall)cycle=(cycle+step*2.22)%1
   s.gaitCycle=cycle
   const stride=cos(cycle*tau+.35)
   let lean,roll,bend,twist,hips,tilt,head
   if(floor){
     lean=gait.lean;roll=gait.roll;twist=gait.twist;hips=gait.hips;tilt=gait.tilt
     bend=gait.bend;head=gait.head;launch=relax=drop=0
   }else if(wall){
     lean=-.22;roll=leftWall*.59;hips=-.13*stride;tilt=.05*stride
     twist=.38*stride-.15*leftWall;bend=-.16;head=.14+.2*(1-along)
   }else if(choreo){
     lean=motion.lean;roll=motion.roll;bend=motion.bend
     hips=motion.hips;tilt=motion.tilt;twist=motion.twist;head=motion.head
   }else{
     lean=-.20-.19*rush-.45*fall+.37*rise+.21*coast
     if(zip)lean=clamp(-1.24+atan2(s.vy,h),-2.27,-.49)
     lean=mix(lean,-1.39-1.16*fall,drop)
     roll=-.36*bank-.055*lead+.05*wind+lead*.22*glide
     lean-=glide*(.28+.06*inhale)
     hips=lead*.08+wind
     tilt=0
     twist=lead*(zip?-.05:.21)*(1-drop)+.075*bank
     bend=zip?.12:mix(-.079+.046*fall,.17,drop)
     lean+=coil*(pattern===2?-.52:.36)-.29*flare
     roll+=lead*whip*(.63*coil-.22*flare)
     twist+=lead*(.44*flare-.66*coil)
     bend-=.4*coil
     lean-=.48*vault;roll+=lead*.5*vault;twist-=lead*.49*vault
     if(ready){
       lean=-.51+.032*inhale
       roll=lead*(-.24+.024*sin(clock*2.6))
       hips=.08*lead;tilt=0
       bend=-.075;twist=-.32*lead
     }
     head=clamp(-lean*.73-bend*.42,-.62,.70)
     if(loft){
       lean=mix(lean,soar.lean,loft);roll=mix(roll,soar.roll,loft)
       hips=mix(hips,soar.hips,loft);tilt=mix(tilt,soar.tilt,loft)
       twist=mix(twist,soar.twist,loft);bend=mix(bend,soar.bend,loft)
       head=mix(head,soar.head,loft)
     }
     if(sail){
       lean=mix(lean,-.18-.89*openRoof,sail)
       roll=mix(roll,lead*(-.29+.77*openRoof),sail)
       hips=mix(hips,lead*(.47-.87*openRoof),sail)
       tilt=mix(tilt,lead*(-.24+.38*openRoof),sail)
       twist=mix(twist,lead*(-.73+1.36*openRoof),sail)
       bend=mix(bend,.21-.60*openRoof,sail)
       head=mix(head,.21+.38*openRoof,sail)
     }
     if(plunge){
       lean=mix(lean,-1.29-1.66*fold-.36*stream+.14*turnIn+.12*settle,plunge)
       roll=mix(roll,lead*(.36-.91*fold+.22*stream+.18*turnIn)-.42*bank,plunge)
       hips=mix(hips,lead*(.38-.66*fold+.40*turnIn),plunge)
       tilt=mix(tilt,lead*(.15-.33*fold+.14*turnIn),plunge)
       twist=mix(twist,lead*(-.56+1.2*fold-.79*turnIn+.13*settle),plunge)
       bend=mix(bend,.26-.81*fold+.92*stream-.33*turnIn,plunge)
       head=mix(head,.53-.94*fold+.68*stream+.2*turnIn,plunge)
     }
     if(jump){
       lean=mix(lean,-.14*runUp+.11*drive-.23*foldUp-.16*scissor,jump)
       roll=mix(roll,lead*(.10*drive-.17*foldUp-.07*scissor)-.29*bank,jump)
       hips=mix(hips,lead*(-.18-.09*drive+.41*scissor),jump)
       tilt=mix(tilt,lead*(-.14*drive+.14*foldUp+.08*scissor),jump)
       twist=mix(twist,lead*(.39+.23*drive-.82*scissor-.31*foldUp)-.16*bank,jump)
       bend=mix(bend,-.14-.18*runUp+.21*drive-.27*foldUp+.11*scissor,jump)
       head=mix(head,.14+.08*drive+.18*foldUp-.17*scissor+.085*runUp,jump)
     }
   }
   if(fanOut){
     // Let the ribs roll under the high shoulder a beat before the
     // hips, then sweep the other arm forward into the ensuing fall.
     const arc=fanOut*smooth(-.181,.02,freeOut)
     lean+=arc*delta(lean+(flying?motion.spinX:0),-.75-.52*billow)
     roll+=arc*delta(roll+(flying?motion.spinZ:0),lead*(.32-.58*carryArm))
     hips=mix(hips,lead*(-.23+.52*carryArm),fanOut)
     tilt=mix(tilt,lead*(.17-.25*billow),fanOut)
     twist=mix(twist,lead*(.71-1.3*billow),fanOut)
     bend=mix(bend,.23+.16*sweepOut,fanOut)
     head=mix(head,.39+.23*billow-.18*carryArm,fanOut)
   }
   if(spring){
     const side=push.sign
     lean=mix(lean,.18+.29*strike-.77*driftOut,spring)
     roll=mix(roll,side*(.07+.19*strike+.29*gatherIn-.22*driftOut),spring)
     hips=mix(hips,side*(.08+.46*strike-.37*driftOut),spring)
     tilt=mix(tilt,side*(-.13-.13*strike+.31*gatherIn),spring)
     twist=mix(twist,side*(-.43-.42*strike+.26*gatherIn+.91*driftOut),spring)
     bend=mix(bend,-.15+.24*strike-.59*gatherIn+.21*driftOut,spring)
     head=mix(head,.15-.32*strike+.21*driftOut,spring)
   }
   if(brace&&!choreo){
     lean=mix(lean,0,brace)
     bend=mix(bend,-.22,brace)
     hips=mix(hips,.08*lead,brace)
     roll*=1-brace;tilt*=1-brace
     twist=mix(twist,-.18*lead,brace)
     head=mix(head,.16,brace)
   }
   if(guard){
     bend=mix(bend,-.62,guard)
     head=mix(head,-.27,guard)
     tilt+=.1*lead*guard
   }
   if(prepare&&!flying){
     // Turn the shoulder into the reach first. Keep the hips back until
     // the load actually transfers to avoid flipping the whole silhouette.
     const f=prepare
     twist=mix(twist,-.63*handoff,f*.83)
     bend=mix(bend,-.085,f*.73)
     hips=mix(hips,.26*handoff,f*.68)
     tilt=mix(tilt,-.08*handoff,f*.64)
     roll=mix(roll,-.055*handoff,f*.63)
     head=mix(head,.55,f)
     lean=mix(lean,-1.19,plunge*f)
   }
   // Filter the target orientation as a quaternion. The head compensates
   // only for local banking, never for the unwrapped rotation of a trick.
   if(flying){
     const turn=manual&&style==='front'?motion.turn*.65:motion.turn
     q.setFromEuler(euler.set(lean+motion.spinX,-dir+turn,roll+motion.spinZ,'YXZ'))
     if(!manual)transfer.carry(q,turnout,clip,sweep,lead,dir,s.hookCount%12===5,whipUp)
     follow(root,manual?12+31*smooth(0,.14,phaseAir):43)
   }
   else if(cast&&sweep>0){
     q.setFromEuler(euler.set(lean,-dir+motion.turn,roll,'YXZ'))
     transfer.carry(q,turnout,clip,sweep,lead,dir,s.hookCount%12===5)
     follow(root,24)
   }else pose(root,lean,-dir+(hang?motion.turn:loft?loft*soar.turn*(1-plunge):0),roll,hang?24:floor?39:19)
   center=mix(center,floor?gait.center:wall?.015:-.015,alpha(floor?180:21))
   shift=floor?gait.shift:shift*(1-alpha(21))
   const standoff=s.climb?s.climb.relief||0:wall?.35:0
   root.position.set(s.x+shift*cos(dir)+(wall?s.wall.x*standoff:0),s.y+center,s.z+shift*sin(dir)+(wall?s.wall.z*standoff:0))
   if(carry>0){
     carry=max(0,carry-step)
     root.position.addScaledVector(leave,curve(carry/(.19+.19*max(0,leave.length()-.42))))
   }
   pose(j.hips,0,hips+pivot+(flying?motion.axial||0:0),tilt,floor?180:flying?37:hang?24:21)
   const spine=j.spine?.parent===j.hips&&j.chest.parent===j.spine
   bend=clamp(bend,-.95,.49)
   const bankChest=choreo?motion.bankChest:floor?gait.bankChest:(loft?soar.bankChest*loft:0)+.055*bank+.22*plunge*lead*(1-2*fold)+jump*lead*(.20*drive-.17*scissor)
   // Stagger lumbar flexion, ribcage and gaze. In the air, let the head
   // lead the shoulders towards the next line instead of cancelling all
   // trunk rotation with the neck.
   if(spine)pose(j.spine,bend*.47,twist*.42,bankChest*.5,choreo?18:21)
   pose(j.chest,bend*(spine?.53:1),twist*(spine?.58:1),bankChest*(spine?.5:1),choreo?27:21)
   const gaze=floor?gait.gaze:clamp((-twist-hips)*(flying?.59:1)-.31*bank-(hang?.12*lead:0)-prepare*.24*handoff,-1.1,1.1)
   const nod=head+prepare*.085
   if(j.neck)pose(j.neck,nod*.48,gaze*.44,-roll*.18,choreo?26:21)
   pose(j.head,nod*(j.neck?.52:1),gaze*(j.neck?.56:1),-roll*.20,choreo?32:21)
   const aim=target||preview
   if(aim){
     j.chest.updateWorldMatrix(true,false)
     inverse.setFromRotationMatrix(j.chest.matrixWorld).invert()
     targetLocal.set(aim.x,aim.y,aim.z).sub(direction.setFromMatrixPosition(j.chest.matrixWorld)).applyQuaternion(inverse)
   }
   // A raised clavicle lengthens the reach without stretching either
   // arm. Let the loaded shoulder rise before the hips react. Return
   // the shoulder to rest through the release, including a missed catch.
   for(const l of sides){
     const high=l.side===handoff
     const up=hang?(high?.021+.04*load:(pattern===0?.023:.007)*motion.stack):flying&&high?.021*prepare:0
     l.raise=snap||floor||wall?0:mix(l.raise,up,alpha(up>l.raise?21:16))
     if(l.raise<1.e-5)l.raise=0
     l.arm.position.copy(l.socket)
     l.arm.position.y+=l.raise
     l.arm.position.x-=l.side*l.raise*.26
   }
   let clasp=0
   let longGrip=0
   if(hang&&motion.stack>0){
     gripVector.copy(targetLocal).normalize()
     clasp=motion.stack*smooth(.035,.788,gripVector.y)
     const raised=sides[lead>0?1:0].raise
     gripBase.set(lead*((pattern===0?.034:.082)+.84*raised)-clamp(gripVector.x,-.62,.62)*.049,
       (pattern===0?.72-.017*(s.pull?.drive||0):.712)+raised*1.08+motion.stackLift+.071*clamp(gripVector.z,-.65,0),(pattern===0?-.249:-.207)+.053*clamp(gripVector.z,-.65,.32))
     // Straighten the supporting elbow as the forearms take the load.
     // Hands slide together along the line, then separate on the kick.
     const force=s.pull?.anchor===s.anchor?s.pull:null
     const effort=smooth(.32,.93,load)*smooth(.66,.06,force?.drive||0)
     longGrip=pattern===0?effort*smooth(.91,.993,clasp):0
     gripBase.z+=.045*longGrip
     gripBase.y+=.032*longGrip
     gripBase.x+=lead*.011*longGrip
     gripVector.subVectors(targetLocal,gripBase).normalize()
   }
   s.clasp=clasp
   for(const l of sides){
     const {side,arm,fore,wrist,thigh,shin,foot}=l
     const active=side===lead
     const phase=(cycle+(side>0?0:.5))%1,wave=stride*side
     let hip,knee,toe,spread,ax,az,ay,elbow
     const detail=floor?gait.limbs[side===1?1:0]:choreo?motion.limbs[side===1?1:0]:null
     if(detail){
       hip=detail.hip;knee=detail.knee;toe=detail.toe;spread=detail.spread
       ax=detail.ax;ay=detail.ay;az=detail.az;elbow=detail.elbow
     }else if(wall){
       hip=.82+.79*wave; knee=1.18+.51*wave+.32*sin(phase*tau)
       toe=.27+.12*wave;spread=.14+.09*along
       ax=.37-1.12*wave;ay=side*.29;az=side*(.32+.39*along)
       elbow=1.02-.45*wave
     }else{
       const gather=active?0:1
       hip=active?-.24+.30*rise+.21*coast:1.08+.26*rise-.43*fall
       knee=active?.46+.18*fall:1.42+.36*rise
       if(zip){hip=.46*gather-.20;knee=.24+.60*gather}
       hip+=.1*wind*side+.38*takeoff*gather
       hip=mix(hip,-.08+gather*.34,drop)
       knee=mix(knee,.14+.41*gather,drop)
       spread=mix(.19+gather*.17,.09,drop)+.028*side*sin(clock*4.4)
       toe=-.39-.17*drop
       ax=active?.10+.63*rise+.75*coast:-.37-.19*rise
       ay=side*(active?.12:.28)
       az=side*(.72+.53*fall+.17*coast+side*.15*bank+wind)
       elbow=.47+.23*rise+.1*wind
       if(glide){
         // Wind catches the leading forearm. Fold the opposite leg
         // and sweep the other arm behind the shoulder for balance.
         ax=mix(ax,active?1.74+.13*inhale:-.91,glide)
         az=mix(az,side*(active?.87:.94+wind),glide)
         elbow=mix(elbow,active?.57:.34,glide)
         hip=mix(hip,active?-.12:.96+.11*inhale,glide)
         knee=mix(knee,active?.39:1.65+.12*inhale,glide)
         spread=mix(spread,active?.16:.47,glide)
       }
       if(coil+flare>0){
         const high=pattern===1?active:!active
         hip=mix(mix(hip,high?2.02:1.47,coil),high?1.55:-.38,flare)
         knee=mix(mix(knee,high?2.31:1.88,coil),high?1.72:.55,flare)
         spread=mix(spread,.62,coil)+.17*flare
         ax=mix(mix(ax,active?1.5:.66,coil),active?-.87:1.97,flare)
         elbow=mix(mix(elbow,1.19,coil),.31,flare)
         az=mix(mix(az,side*(active?.63:1.24),coil),side*1.32,flare)
       }
       ax=mix(ax,active?1.01:-1.12,takeoff)
       az=mix(az,.30*side,takeoff)
       elbow=mix(elbow,1.27,takeoff)
       ax=mix(ax,-.36+side*.11,drop)
       az=mix(az,side*(.31+.18*(1-fall)),drop)
       elbow=mix(elbow,.18,drop)
       if(sail){
         const out=smooth(.198,.721,take),heel=smooth(.36,.94,take)
         hip=mix(hip,active?-.53+1.46*heel:1.81-1.92*heel,sail)
         knee=mix(knee,active?.28+1.5*heel:2.14-1.88*heel,sail)
         spread=mix(spread,active?.19+.39*heel:.43-.25*heel,sail)
         toe=mix(toe,active?-.71+.54*out:-.36-.32*heel,sail)
         ax=mix(ax,active?1.61-2.37*out:-1.29+1.64*out,sail)
         az=mix(az,side*(active?.48+.78*out:1.16+.31*out),sail)
         ay=mix(ay,side*(.23-.43*out),sail)
         elbow=mix(elbow,active?1.21-.85*out:.46-.24*out,sail)
       }
       if(reachOut){
         hip=mix(hip,active?.074:1.69,reachOut)
         knee=mix(knee,active?.55:1.86,reachOut)
         spread=mix(spread,active?.17:.38,reachOut)
         ax=mix(ax,active?2.58+wind:-.72+wind,reachOut)
         ay=mix(ay,active?.14*side:-.22*side,reachOut)
         az=mix(az,side*(active?.68:1.15)+.04*inhale,reachOut)
         elbow=mix(elbow,active?.74+.052*inhale:.5,reachOut)
       }
       if(vault){
         hip=mix(hip,active?1.22:1.92,vault)
         knee=mix(knee,active?1.77:2.19,vault)
         spread=mix(spread,active?.22:.53,vault)
         ax=mix(ax,active?.58:-.78,vault)
         az=mix(az,side*(active?.21:1.12),vault)
         elbow=mix(elbow,.33,vault)
       }
       if(loft){
         const f=soar.limbs[side===1?1:0]
         ax=mix(ax,f.ax,loft);ay=mix(ay,f.ay,loft)
         az=mix(az,f.az,loft);elbow=mix(elbow,f.elbow,loft)
         hip=mix(hip,f.hip,loft);knee=mix(knee,f.knee,loft)
         toe=mix(toe,f.toe,loft);spread=mix(spread,f.spread,loft)
       }
       if(plunge){
         const delay=active?0:.23
         const sweep=smooth(.02+delay,.72+delay,fold)
         const draw=smooth(.16+delay,.87+delay,stream)
         const trim=turnIn*(1-prepare)
         const fan=smooth(.27,.8,fold)*(1-draw)
         const tuck=sweep*(1-draw)
         hip=mix(hip,(active?-.47:.36)+tuck*(active?1.8:.96)+draw*(active?.45:-.46)+.8*gather*trim,plunge)
         knee=mix(knee,(active?.33:1.28)+(active?1.53:.69)*tuck+draw*(active?-.21:-1.07)+trim*(active?.13:1.21),plunge)
         spread=mix(spread,.23+.22*gather+.16*tuck-draw*(.18+.18*gather)+.27*trim+.22*fan,plunge)
         toe=mix(toe,-.52+.21*tuck-.11*draw+.06*settle,plunge)
         ax=mix(ax,active?-.6+1.35*sweep-.92*stream-.31*trim:.54+1.97*sweep+.46*stream-1.1*trim,plunge)
         ay=mix(ay,side*(.21-.31*draw),plunge)
         az=mix(az,side*(1.53-.46*sweep-.88*draw+(active?1.30:.78)*trim+.48*fan+.08*settle),plunge)
         elbow=mix(elbow,.32+.39*tuck-.17*draw+.42*trim+.075*settle,plunge)
       }
       if(jump){
         const effort=.70+.30*runUp
         const kick=smooth(.23,.55,u)
         const open=smooth(.47,.76,u)
         const leg=active?-.32-.13*drive+1.42*kick+.44*foldUp-.42*open:
           .81+1.02*drive+.71*foldUp-1.15*scissor
         const flex=active?.27+.16*drive+1.38*kick+.31*foldUp-1.06*open:
           1.14+.87*drive+1.02*foldUp-.30*scissor
         hip=mix(hip,effort*leg+.12*(1-runUp),jump)
         knee=mix(knee,.23+effort*(flex-.23),jump)
         spread=mix(spread,.16+(active?.25:.39)*foldUp+.13*drive+.12*scissor,jump)
         toe=mix(toe,active?-.54-.15*drive+.58*open:-.17-.23*drive-.24*scissor,jump)
         const throwArm=active?.75+.82*drive-1.73*fan:-.75-.29*drive+1.31*fan
         ax=mix(ax,throwArm*effort,jump)
         az=mix(az,side*(.35+.19*drive+(active?.92:1.08)*fan+.11*foldUp),jump)
         ay=mix(ay,side*(active?.13-.34*fan:.07+.25*fan),jump)
         elbow=mix(elbow,active?1.45-.74*drive-.88*fan:.97-.27*drive-.38*fan,jump)
       }
       if(brace){
         // Set one foot under the chest while the other is trailing.
         // Anticipation happens after the dive so the feet get there
         // before contact instead of switching on the first floor frame.
         hip=mix(hip,active?.56:-.18,brace)
         knee=mix(knee,active?.57:1.17,brace)
         toe=mix(toe,active?.045:.16,brace)
         spread=mix(spread,active?.10:.14,brace)
         ax=mix(ax,active?-.92:.36,brace)
         az=mix(az,side*(active?.67:.54),brace)
         elbow=mix(elbow,active?.45:.84,brace)
       }
     }
     if(fanOut){
       const w=fanOut*(1-brace)
       ax=mix(ax,active?-.93+2.42*carryArm:2.19-3.04*billow,w)
       ay=mix(ay,side*(active?.15:.26-.23*billow),w)
       az=mix(az,side*(active?1.48-.62*carryArm:.63+.88*sweepOut+.34*billow),w)
       elbow=mix(elbow,active?.28+.38*carryArm:.41+.32*sweepOut,w)
       hip=mix(hip,active?-.32+.29*carryArm:.92+.56*sweepOut,w)
       knee=mix(knee,active?.95-.76*billow:1.34+.73*sweepOut,w)
       spread=mix(spread,active?.33-.18*billow:.48+.18*sweepOut,w)
       toe=mix(toe,active?-.62:-.28-.24*carryArm,w)
     }
     if(spring){
       const trail=side!==push.sign
       const open=smooth(.04,.234,age),fold=smooth(.195,.439,age)
       // Extend the ankle on push-off. Trail the heel
       // around while the other knee drives in front of the ribs.
       hip=mix(hip,trail?1.48-1.74*open+.31*fold:1.28+.69*strike+.29*gatherIn-.74*driftOut,spring)
       knee=mix(knee,trail?1.18-.95*open+.50*fold:1.68+.42*gatherIn-.38*driftOut,spring)
       toe=mix(toe,trail?.14-.74*open+.18*fold:-.13-.34*driftOut,spring)
       spread=mix(spread,trail?.19+.35*strike+.12*gatherIn:.45+.34*gatherIn-.20*driftOut,spring)
       const w=spring*(hang&&active?0:1)
       ax=mix(ax,trail?.68-1.52*open+.75*driftOut:1.17+.83*open-2.23*driftOut,w)
       ay=mix(ay,side*(.25-.19*strike),w)
       az=mix(az,side*(trail?.93+.64*open-.61*driftOut:1.04+.28*gatherIn+.10*driftOut),w)
       elbow=mix(elbow,trail?.52-.28*open+.34*fold:.9+.33*strike-.66*driftOut,w)
     }
     if(guard){
       hip=mix(hip,active?1.68:1.95,guard)
       knee=mix(knee,active?2.12:2.27,guard)
       spread=mix(spread,.36,guard)
       ax=mix(ax,active?.83:.32,guard)
       az=mix(az,side*.71,guard)
       elbow=mix(elbow,1.03,guard)
       toe=mix(toe,-.28,guard)
     }
     const pitch=detail?.wrist??(floor?.04+.11*wave:.076+plunge*(active?.26:-.25))
     if(floor&&s.wallReady){
       const w=s.wallReady
       ax=mix(ax,side>0?1.43:.91,w)
       ay=mix(ay,side*.19,w)
       az=mix(az,side*.64,w)
       elbow=mix(elbow,side>0?.57:.82,w)
     }
     // Rotate around the bent thigh itself. As the knee rolls away from
     // the body the heel should trail inwards, rather than kick outwards
     // as if the entire leg were one rigid segment.
     const folded=smooth(.92,1.97,knee)*smooth(.35,1.42,hip)
     spread+=.125*pass
     const rotate=folded*(1-.36*foldPivot)*smooth(.12,.5,spread)*(hang?.69*(1-pass):flying?.42:plunge*.26+.4*jump+.55*spring+.45*loft)
     if(rotate>.0001){
       q.setFromEuler(euler.set(hip,-side*.05,side*spread,'YXZ'))
       q.multiply(turnout.setFromAxisAngle(femur,-side*rotate))
       follow(thigh,flying?32:24)
     }else pose(thigh,hip,detail?.thighYaw??-side*.05,side*spread,floor?180:flying?32:24)
     pose(shin,-knee,0,0,floor?180:flying?32:24)
     if(floor){
       // Cancel the changing pelvis and knee angles at the planted
       // ankle. Solve the pitch in ground space so the toe can be the
       // pivot without dragging the outside of the boot across the road.
       q.setFromEuler(euler.set(toe,detail.footYaw,detail.heel,'YXZ'))
       if(detail.planted>0){
         inverse.copy(j.hips.quaternion).multiply(thigh.quaternion).multiply(shin.quaternion).invert()
         inverse.multiply(turnout.setFromEuler(euler.set(detail.pitch,detail.footYaw,0,'YXZ')))
         q.slerp(inverse,detail.planted)
       }
       follow(foot,230)
     }else pose(foot,toe,-side*.05,detail?.heel||0,flying?25:22)
     const grasp=target&&(active||zip)?paid:side===handoff?prepare:0
     const bendTo=clasp>0?stack(l,active,longGrip):0
     const gripRate=30+15*clasp
     if(grasp){
       if(grasp<1)freeArm.setFromEuler(euler.set(ax,ay,az,'YXZ'))
       const flex=hang?motion.flex:zip?.22:.37+.28*(1-prepare)
       reach(l,targetLocal,flex,load,grasp,clasp)
       pose(fore,mix(mix(elbow,flex,grasp),bendTo,clasp),0,0,gripRate)
       gripWrist(wrist,mix(pitch,-flex*.23,grasp),-side*.14,.05*side,clasp,gripRate)
     }else{
       if(prepare&&!flying){
         ax=mix(ax,-.75,prepare)
         az=mix(az,side*1.08,prepare)
         elbow=mix(elbow,.44,prepare)
       }
       if(clasp>0){
         // The shoulder can be almost half a turn from its braced
         // orientation. Guide the elbow around the front of the helmet
         // so changes in cable angle cannot swap sides of that turn.
         sweepQ.setFromEuler(euler.set(.76,side*.61,side*1.28,'YXZ'))
         q.setFromEuler(euler.set(ax,ay,az,'YXZ')).slerp(sweepQ,clasp)
         q.slerp(sweepQ.slerp(stackQ,clasp),clasp)
         follow(arm,32+13*clasp)
       }else pose(arm,ax,ay,az,floor?46:flying?30:21)
       pose(fore,mix(elbow,bendTo,clasp),0,side*.012*(1-clasp),floor?40:flying?27:clasp?gripRate:21)
       gripWrist(wrist,pitch,-side*.12,-side*.056,clasp,clasp?gripRate:21)
     }
   }
   if(s.climb&&wallPose){
     const leadIn=(s.climb.approach||0)*(s.climb.run>.7?.034:.065)
     wallPose(s,input,step,snap,smooth(0,.128,s.climb.age+leadIn))
     offset.set(0,0,0)
   }else if(floor&&s.skinX!=null){
     root.position.x+=s.skinX;root.position.z+=s.skinZ
   }
   interrupted=max(0,interrupted-step)
   landing+=step;launch=max(0,launch-step);relax=max(0,relax-step)
   root.updateWorldMatrix(true,true)
   // The solver supplies the flight path. Pulling the knees up must
   // not lift the whole suit off that path then drop it on release.
   if(snap||floor||wall)centred=0
   if(floor)offset.set(0,0,0)
   else{
     const room=(choreo||fanOut?1:loft)*smooth(1.5,4.2,s.y-(s.floor||0))*(1-guard)
     centred=mix(centred,room,alpha(room>centred?16:24))
     if(centred<.0001)centred=0
     if(centred||offset.lengthSq()>1e-8)balance(centred)
   }
   if(floor){
     // Correct residual toe penetration from leg damping and hip bank. Apply
     // to the visual root only; never disturb the physics contact or camera.
     let raise=0
     for(const l of sides){
       const m=l.foot.matrixWorld.elements
       const heel=m[13]-.087*m[5]-abs(m[1])*.049
       const support=heel+min(.071*m[9],-.154*m[9]-.015*abs(m[1]),-.184*m[9]+.005,-.207*m[9]+.012)
       raise=max(raise,s.y-1.15-support)
     }
     if(raise>0){
       root.position.y+=min(.065,raise)
       root.updateWorldMatrix(true,true)
     }
   }
 }
 return {update,hand,aimScore,castReady,reset(){seeded=false}}
}
})()


