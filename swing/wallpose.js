'use strict'
// Kestrel • Wall-local contact animation. The collision solver supplies
// travel, surface normal and clearance. No pose motion feeds back into it.
;(()=>{
const {sin,cos,exp,hypot,min,max,abs,atan2,acos,sqrt,PI}=Math, tau=PI*2
const clamp=(x,a=0,b=1)=>min(b,max(a,x))
const curve=x=>(x=clamp(x),x*x*(3-2*x))
const mix=(a,b,t)=>a+t*(b-a)
window.SwingWallPose=function({root,joints:j,mesh}){
 const V=root.position.constructor,Q=root.quaternion.constructor
 const axisX=new V(1,0,0),axisY=new V(0,1,0),axisZ=new V(0,0,1)
 const euler=root.rotation.clone(),mat=root.matrix.clone()
 const q=new Q(),yaw=new Q(),base=new Q(),hips=new Q(),chest=new Q()
 const orient=new Q(),joint=new Q(),end=new Q(),sprint=new Q()
 const tilt=new Q(),normal=new V(),rim=new V()
 const origin=new V(),pelvis=new V(),torso=new V(),socket=new V()
 const target=new V(),axis=new V(),pole=new V(),up=new V(),back=new V(),cross=new V()
 const limbs=[]
 for(const side of [-1,1]){
   const id=side===1?'R':'L'
   for(const arm of [true,false]){
     const a=j[(arm?'upperArm':'thigh')+id],b=j[(arm?'forearm':'shin')+id],c=j[(arm?'hand':'foot')+id]
     limbs.push({side,arm,a,b,c,A:b.position.length(),B:c.position.length(),hold:false,x:0,y:0})
   }
 }
 let weight,seeded=false,phase=0,roll=0,travel=0,age=0,moving=0,run=0,reverse=0,oldX=0,oldZ=0,drive=1
 let flank=0,sideRun=0
 function put(b,r){b.quaternion.slerp(r,weight)}
 function pose(b,x,y,z){
   q.setFromEuler(euler.set(x,y,z,'YXZ'))
   put(b,q)
   return q
 }
 // The first few frames are a blend from an airborne pose. Interpolating
 // joint angles is not equivalent to interpolating the contact positions.
 // Keep the extremities on this side of the glass during the catch, too.
 function catchClearance(s,w){
   root.updateWorldMatrix(true,true)
   const depth=(joint,radius,reach=0,boot=false)=>{
     const m=joint.matrixWorld.elements
     const axis=(boot?m[8]:m[4])*w.x+(boot?m[10]:m[6])*w.z
     return w.distance-(w.relief||0)+(m[12]-s.x)*w.x+(m[14]-s.z)*w.z-radius-
       max(reach*axis,boot?-.062*axis:0)
   }
   let d=min(depth(j.head,.15,-.055),depth(j.hips,.14),depth(j.chest,.14))
   for(const l of limbs){
     d=min(d,depth(l.a,.08),depth(l.b,l.arm?.064:.084),
       l.arm?depth(l.c,mesh?.visible===false?.057:.063,.14):depth(l.c,.089,.177,true))
   }
   if(d<0){root.position.x-=w.x*d;root.position.z-=w.z*d}
 }
 // A climbing surface has two bends below a projecting floor. The hands
 // move around a bend before the shoulders, then the boots follow. Work
 // in the vertical section through the wall, with (0,0) at the inside
 // corner and (0,length) at the rim. Convert the resulting hold back to
 // the torso frame so the usual arm/leg solver can carry the load.
 let pitch=0,sy=0,sz=0,co=1,si=0
 function bridgeHold(b,arm,y,z){
   const a=b.across,d=a-b.length+b.rise
   const first=curve((a+(arm?.33*y:-.25+.22*y))/(arm?.64:.47))
   const last=curve((d+(arm?.53+.33*y:.425+.165*y))/(arm?.56:.812))
     *curve((a+b.rise-.22)/.40)
   const roof=first*(1-last)
   const bend=roof*PI*.5
   const low=min(-.22,-.64+a+y)
   const ceiling=clamp(.34+a+y,min(.16,b.length*.5),b.length)
   const high=arm?mix(.038+.042*(y-.36),max(.03,-.64+b.rise+y),curve((d-.09)/.39)):-.64+b.rise+y
   let py=mix(mix(low,-z,first),high,last)
   let pz=mix(mix(z,ceiling,first),b.length+z,last)
   // Round the outside corner instead of cutting the chord through it.
   // Lead the hand past the rim before opening the palm onto the glass.
   if(arm){
     // At the outside turn both hands carry the weight. Bring them
     // nearer together and keep them on the rim as the heels come free.
     const grip=curve((d+.61)/.44)*(1-curve((d-.15)/.33))
     target.x=mix(target.x,.254*Math.sign(target.x),grip)
     pz+=sin(last*PI)*.055
     py=mix(min(mix(low,-z,first),-z-.16*cos(first*PI*.5)),high,curve((last-.35)/.65))
   }else py=min(py,-z-.179*cos(bend))
   const localY=(py-sy)*co+(pz-sz)*si
   const localZ=(pz-sz)*co-(py-sy)*si
   target.y=localY
   target.z=localZ+origin.z
   // Allow wrist extension over a sill and turn the sole before placing
   // the toe. Turn toward the actual surface rather than the rib cage.
   end.premultiply(q.setFromAxisAngle(axisX,bend-pitch))
 }
 // The same elbow circle can wrap a vertical wall or the ceiling. Slide
 // its pole toward the closest safe bend without breaking the handhold.
 function clearBridge(A,ca,sa,bridge,radius){
   const midY=socket.y+A*ca*axis.y,midZ=socket.z+A*ca*axis.z-origin.z
   const v=sz+si*midY+co*midZ,h=-sy-co*midY+si*midZ
   const r=A*sa
   if(r<1e-5)return
   const d=v+r*(si*pole.y+co*pole.z),e=h+r*(-co*pole.y+si*pole.z)
   if(d>radius&&(d>bridge.length+radius||e>radius))return
   let gap
   if(d<radius||d-bridge.length>e){
     normal.set(0,si,co)
     gap=radius+(d<radius?0:bridge.length)-v
   }else{
     normal.set(0,-co,si)
     gap=radius-h
   }
   normal.addScaledVector(axis,-normal.dot(axis))
   const length=normal.length()
   if(length<1e-5)return
   normal.multiplyScalar(1/length)
   rim.crossVectors(axis,normal)
   const g=clamp(gap/(r*length),-1,1)
   const k=sqrt(1-g*g)*(rim.dot(pole)<0?-1:1)
   pole.copy(normal).multiplyScalar(g).addScaledVector(rim,k)
 }
 // Solve in a frame with the wall at z=0 and the spine travelling along
 // +Y. Build the bend plane explicitly so an elbow below its hand won't
 // flip as it crosses shoulder height. Only the hinge flexes at the knee.
 function solve(l,parent,stroke,bridge,tug){
   const {a,b,c,A,B,arm}=l
   axis.subVectors(target,socket)
   // Shorten an over-reach along the wall. Radial clamping alone lifts
   // the palm or toe off the wall at the very end of a push.
   const limit=A+B-.003
   if(bridge){
     // Ease the last few centimetres of extension around the lip. A
     // hard clamp can snap the knee straight just as a foot peels off.
     const reach=axis.length(),soft=limit*(arm?.09:.14)
     if(reach>limit-soft)axis.multiplyScalar((limit-soft*exp((limit-soft-reach)/soft))/reach)
   }
   else if(axis.lengthSq()>limit*limit){
     const k=sqrt(max(0,limit*limit-axis.z**2)/(axis.x**2+axis.y**2+.000001))
     axis.x*=k;axis.y*=k
   }
   const d=clamp(axis.length(),abs(A-B)+.001,limit)
   axis.normalize()
   pole.addScaledVector(axis,-pole.dot(axis)).normalize()
   const ca=clamp((A*A+d*d-B*B)/(2*A*d),-1,1),sa=sqrt(max(0,1-ca*ca))
   // A pivot can trap the knee between the trailing foot and the glass.
   // Slide the elbow/knee around its IK circle to retain both limb lengths
   // and the loaded endpoint while leaving room for the suit itself.
   const clearance=(arm?.081:.094)-socket.z-A*ca*axis.z
   if(bridge)clearBridge(A,ca,sa,bridge,arm?.082:.094)
   else if(A*sa*pole.z<clearance){
     const r=hypot(axis.x,axis.y)
     if(r>1e-5){
       const h=clamp(clearance/(r*A*sa),-1,1)
       const turn=sqrt(1-h*h)/r*(pole.x*axis.y>pole.y*axis.x?1:-1)
       pole.set(-h*axis.x*axis.z/r+axis.y*turn,-h*axis.y*axis.z/r-axis.x*turn,h*r)
     }
   }
   up.copy(axis).multiplyScalar(-ca).addScaledVector(pole,-sa)
   back.copy(pole).multiplyScalar(ca).addScaledVector(axis,-sa)
   if(!arm)back.negate()
   cross.crossVectors(up,back)
   orient.setFromRotationMatrix(mat.makeBasis(cross,up,back)).normalize()
   q.copy(parent).invert().multiply(orient)
   joint.setFromAxisAngle(axisX,(arm?1:-1)*acos(clamp((d*d-A*A-B*B)/(2*A*B),-1,1)))
   orient.multiply(joint).invert().multiply(end)
   if(arm&&run>.33){
     // Once the feet have purchase the hands are free. Power through
     // the shoulder and let each elbow trail the opposite knee.
     const wave=stroke*l.side,free=curve((run-.33)/.62)*(1-tug)
     // A lateral bound carries the ribcage clear of the glass. The
     // upper arm carves a wider arc and the other reaches for balance.
     const high=flank*l.side<0?sideRun:0
     const pump=.02+.81*wave-sideRun*(.28-.14*wave)
     const spread=.245-.042*wave+sideRun*.078+high*(.17-.15*wave)
     q.slerp(sprint.setFromEuler(euler.set(pump,-.13*l.side-.17*flank,l.side*spread,'YXZ')),free)
     joint.slerp(sprint.setFromAxisAngle(axisX,1.36+.58*wave-sideRun*(.27-.18*wave)),free)
     orient.slerp(sprint.setFromEuler(euler.set(.19,-l.side*.18,-l.side*.088,'YXZ')),free)
   }
   put(a,q);put(b,joint);put(c,orient)
 }
 return function update(s,input,dt,reset,blend=1,w=s.climb){
   if(!w)return
   if(blend<=0){catchClearance(s,w);return}
   weight=clamp(blend)
   const snap=reset||!seeded||w.age<age||w.travel<travel||dt>.22||w.x*oldX+w.z*oldZ<.9
   const ease=rate=>snap?1:1-exp(-rate*max(0,dt))
   const t=s.time||0,velocity=hypot(w.along,w.up)
   const b=w.bridge
   if(snap){
     phase=.036;roll=reverse=0
     for(const l of limbs)l.hold=false
   }
   // Brief reversals back up on the last set of holds. A committed
   // reversal rolls over either shoulder and continues head-first.
   // The last stretch down is a backstep. Bring the boots underneath
   // the hips while the hands are still planted on the wall, before
   // the street or a lower roof takes the weight.
   const room=s.y-1.15-(w.floor??-Infinity)
   const turnAt=max(.73,-w.up*.72)
   const landing=w.up<-.08&&!b?curve((turnAt-room)/(.79*turnAt)):0
   const heading=b?0:atan2(w.along,w.up)*(1-landing)
   const diff=atan2(sin(heading-roll),cos(heading-roll))
   if(velocity<.12||abs(diff)<2.23)reverse=0
   else reverse+=dt
   if(velocity>.12&&(landing>.08||!reverse||reverse>.21))
     roll+=snap?diff:clamp(diff*ease(14),-dt*8.8,dt*8.8)
   moving=mix(moving,curve(velocity/.74),ease(15))
   run=mix(run,b?0:clamp(w.run)*curve(velocity/3)*(1-landing),ease(b?22:14))
   // Keep the loaded portion measured in metres even when the runner
   // bounds several metres in one cycle. Recovery takes the extra time.
   const stride=max(velocity/(b?3.18:2.93),mix(1.22,clamp(velocity/2.82,1.6,5.4),run))
   const contact=.633-.07*run,duty=contact/stride
   if(!snap)phase=(phase+max(0,w.travel-travel)/stride)%1
   seeded=true;travel=w.travel;age=w.age;oldX=w.x;oldZ=w.z
   const c=cos(roll),sn=sin(roll),u=s.x*w.z-s.z*w.x
   flank=b?0:sn*curve((run-.37)/.59)*curve((velocity-2.65)/5.35)
   sideRun=abs(flank)
   w.wallPhase=phase
   drive=mix(drive,velocity>.12?clamp((w.up*c+w.along*sn)/velocity,-1,1):1,ease(13))
   const beat=tau*(phase-.5*duty),swing=sin(beat),push=cos(beat)
   const inhale=sin(t*2.95),spring=.5-.5*cos(beat*2)
   const arc=moving*spring
   // Tension transfers between opposite hand and foot. Chest rotates
   // toward the next reach, pelvis counters, eyes already scanning ahead.
   const shift=.027*moving*push+.012*(1-moving)*sin(t*1.46)
   const depth=.318+.006*inhale+.042*arc+run*(.301+.041*arc+.22*(1-run))+sideRun*(.143+.037*arc)
   origin.set(shift,-.046-.015*moving*sin(beat*2),depth)
   const height=max(s.y,(w.floor??-Infinity)+1.11)
   const relief=w.relief||0,face=depth-w.distance+relief
   const lateral=shift*c+origin.y*sn
   let py=height+origin.y*c-shift*sn,pz=face
   yaw.setFromAxisAngle(axisY,atan2(w.x,w.z))
   if(b){
     const a=b.across,d=a-b.length+b.rise
     const flat=curve(a/.69)*(1-curve((d+.65)/1.13))
     pitch=.5*PI*(.87*flat+.13*b.weight)
     co=cos(pitch);si=sin(pitch)
     sy=mix(height-b.base,-depth,flat)-.071*sin(PI*curve((d+.83)/1.31))
     sz=.34+a+face*(1-flat)
     py=b.base+sy+(origin.y*c-shift*sn)*co
     pz=sz-.34-a+(origin.y*c-shift*sn)*si
     yaw.multiply(tilt.setFromAxisAngle(axisX,pitch))
   }
   root.position.lerp(target.set(s.x+lateral*w.z+pz*w.x,py,s.z-lateral*w.x+pz*w.z),weight)
   yaw.multiply(q.setFromAxisAngle(axisZ,-roll))
   base.setFromEuler(euler.set(-.27-.014*inhale+.178*run+sideRun*(.936-.081*spring),
     .106*flank,.217*flank,'ZXY'))
   put(root,yaw.multiply(base))
   const stroke=cos(tau*(phase+.11))
   // Feed one ankle into a flat sole plant as the ground takes over.
   // Keep the side through the step, even if the feet change order.
   const reachDown=!b&&w.up<-.04&&room<.91&&c>.35
   if(!reachDown)w.downSide=0
   else if(!w.downSide)w.downSide=stroke>0?1:-1
   const stepDown=reachDown?curve((.91-room)/.77)*curve((c-.35)/.58):0
   const wind=mix(mix(.74,-swing*drive,moving),stroke*drive,run)
   const bank=mix(.042,.067*push,moving)
   pelvis.copy(j.hips.position).applyQuaternion(base).add(origin)
   hips.copy(base).multiply(pose(j.hips,0,-.16*wind,-bank))
   torso.copy(j.spine.position).applyQuaternion(hips).add(pelvis)
   chest.copy(hips).multiply(pose(j.spine,.054-.10*run,.165*wind,.74*bank))
   torso.add(socket.copy(j.chest.position).applyQuaternion(chest))
   chest.multiply(pose(j.chest,.071+.032*inhale-.138*run,.187*wind,1.32*bank))
   const look=.72+.58*run+.04*inhale-.63*moving*max(0,-drive)-.68*sideRun
   const gaze=-.19*wind+.23*(1-moving)*sin(t*1.32)-.17*sn
   pose(j.neck,.44*look,.41*gaze,-.38*bank)
   pose(j.head,.56*look,.59*gaze,-.47*bank)
   for(const l of limbs){
     const {side,arm}=l,parent=arm?chest:hips
     socket.copy(l.a.position).applyQuaternion(parent).add(arm?torso:pelvis)
     const lead=arm?side:-side
     const p=(phase+(lead===1?0:.5)+(arm?0:.018))%1
     const f=clamp((p-duty)/(1-duty)),lift=sin(f*PI)**2
     // Constant world velocity through contact, matching tangents at
     // peel and catch. Bound the follow-through during a fast recovery.
     const over=min(.55,stride-contact)
     const reach=contact*(curve(f)-.5)-over*f*(1-f)*(1-2*f)
     const strideY=(p<duty?contact*.5-stride*p:reach)*drive
     let x=side*(arm?.34-.073*run:.194-.07*run)
     let y=(arm?.365:-.631+.092*run)+strideY
     x+=side*lift*(arm?.112+.101*run:.086-.065*run)
     y+=lift*run*(arm?-.18:-.19*cos(f*PI))
     if(!arm)y+=sideRun*(.128-.156*cos(PI*f)*lift)
     const idleX=side*(arm?side===1?.295:.337:side===1?.186:.246)
     const idleY=arm?side===1?.713:.334:side===1?-.941:-.368
     x=mix(idleX,x,moving);y=mix(idleY,y,moving)
     // Remember touchdown in wall coordinates. Even a turn or change of
     // speed must not drag an already loaded palm along the facade.
     const planted=!b&&p<=duty&&moving>.8&&abs(drive)>.8
     if(!l.hold&&planted){l.x=u+c*x+sn*y;l.y=s.y+c*y-sn*x}
     if(l.hold&&planted){
       const dx=l.x-u,dy=l.y-s.y
       const ex=c*dx-sn*dy-x,ey=c*dy+sn*dx-y
       const retention=1-curve((hypot(ex,ey)-.015)/.125)
       x+=ex*retention
       y+=ey*retention
     }
     l.hold=planted
     const grip=b&&arm?curve((b.across-b.length+b.rise+.58)/.41):0
     const peel=lift*moving*(b?.68*(1-grip):1)
     const fitted=mesh?.visible===false
     const z=arm?(fitted?.048:.063)+peel*.114+.39*run:(fitted?.087:.089)+peel*(.129+.309*run+.14*sideRun)
     // One contact can rest on a window mullion while the other three
     // are still planted on glass. Absorb the difference in the limb.
     const local=w.profile?clamp(w.profile(c*x+sn*y,c*y-sn*x)-relief,-.226,.282):0
     target.set(x,y,z+local*(1-.72*peel))
     if(arm){
       pole.set(side,-.51,.75+.41*peel)
       end.setFromAxisAngle(axisZ,-side*(.18+.32*peel))
         .multiply(q.setFromAxisAngle(axisX,PI)).multiply(joint.setFromAxisAngle(axisY,side*PI/2))
     }else{
       const extend=curve((-y-.55)/.42)*(1-run)+run
       pole.set(side*(1-.88*extend),.52+.48*extend,-.17+.45*peel-.59*extend)
       end.setFromAxisAngle(axisZ,-side*(.58+.22*peel)*(1-.9*run))
         .multiply(q.setFromAxisAngle(axisX,PI/2-(.59+.41*run)*peel))
       if(stepDown>0){
         const leading=side===w.downSide,k=stepDown*(leading?1:.73)
         target.x=mix(target.x,.151*side,k)
         target.y=mix(target.y,leading?-1.058:-.871,k)
         target.z=mix(target.z,depth+(leading?.062:.168),k)
         pole.lerp(axis.set(side*.25,.91,-.68),k)
         end.slerp(q.setFromAxisAngle(axisY,-side*.09),k)
       }
     }
     let tug=0
     if(arm&&!b&&w.tow?.side===side){
       const age=w.tow.age
       const heave=curve((age-.195)/.335)
       tug=curve(age/.135)*(1-curve((age-.475)/.245))*curve((w.tow.y-s.y-.84)/2.25)
       target.x=mix(target.x,side*(.253+.079*heave),tug)
       target.y=mix(target.y,.86-.709*heave,tug)
       target.z=mix(target.z,depth-.317+.135*heave,tug)
       pole.lerp(axis.set(side,.035,.83),tug)
     }
     if(b)bridgeHold(b,arm,y,z)
     solve(l,parent,stroke,b,tug)
   }
   // The hands already planted on top of a rim are allowed to reach
   // inland during the handover. The flat-wall guard cannot see the rim.
   if(weight<1&&!s.mantle?.down)catchClearance(s,w)
 }
}
})()
