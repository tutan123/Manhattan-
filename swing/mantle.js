'use strict'
// A planted palm carries the body over a roof rim. Work in metres in a
// wall-relative frame, +Z out of the wall and +Y up from the roof plane.
;(()=>{
const {abs,min,max,sin,cos,PI,atan2,sqrt,acos}=Math
const clamp=(x,a=0,b=1)=>min(b,max(a,x))
const mix=(a,b,t)=>a+(b-a)*t
function curve(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
window.SwingMantle=function({root,joints:j}){
 const Q=root.quaternion.constructor,V=root.position.constructor
 const q=new Q(),gripQ=new Q(),e=root.rotation.clone(),mat=root.matrix.clone()
 const z=new V(),y=new V(),x=new V(),a=new V(),pole=new V(),w=new V()
 const saved=new Map(),prevPos=new V()
 const parts=[root,j.hips,j.spine,j.chest,j.neck,j.head]
 const arms=[],legs=[]
 for(const side of [-1,1]){
   const r=side<0?'L':'R'
   for(const arm of [true,false]){
     const limb=arm?[j['upperArm'+r],j['forearm'+r],j['hand'+r]]:[j['thigh'+r],j['shin'+r],j['foot'+r]]
     parts.push(...limb)
     ;(arm?arms:legs).push({side,nodes:limb})
   }
 }
 for(const part of parts)saved.set(part,new Q())
 let prev=null,blend
 function rot(node,p,h=0,b=0){
   q.setFromEuler(e.set(p,h,b,'YXZ'))
   node.quaternion.copy(saved.get(node)).slerp(q,blend)
 }
 function plant(arm,m,t,weight){
   const {side,nodes:[u,f,h]}=arm
   u.updateWorldMatrix(true,false)
   const parent=u.parent.getWorldQuaternion(q).invert()
   const across=side*.238
   const reach=curve(.076,.205,t)
   const grip=mix(-.225,.093+.060*side*m.side,reach)
   a.set(m.bx+m.z*across-m.x*grip,m.top+.047+.078*(1-reach),m.bz-m.x*across-m.z*grip)
   a.sub(w.setFromMatrixPosition(u.matrixWorld)).applyQuaternion(parent)
   const A=f.position.length(),B=h.position.length()
   const d=clamp(a.length(),abs(A-B)+.001,A+B-.003)
   a.normalize()
   pole.set(m.z*side*.9+m.x,.1,-m.x*side*.9+m.z).applyQuaternion(parent)
   pole.addScaledVector(a,-a.dot(pole)).normalize()
   const c=clamp((A*A+d*d-B*B)/(2*A*d),-1,1),s=sqrt(max(0,1-c*c))
   y.copy(a).multiplyScalar(-c).addScaledVector(pole,-s)
   z.copy(pole).multiplyScalar(c).addScaledVector(a,-s)
   x.crossVectors(y,z)
   u.quaternion.slerp(q.setFromRotationMatrix(mat.makeBasis(x,y,z)).normalize(),weight)
   f.quaternion.slerp(q.setFromEuler(e.set(acos(clamp((d*d-A*A-B*B)/(2*A*B),-1,1)),0,0)),weight)
   f.updateWorldMatrix(true,false)
   f.getWorldQuaternion(q).invert()
   const palm=q.multiply(gripQ.setFromEuler(e.set(PI/2,atan2(m.x,m.z),side*1.46,'YXZ')))
   h.quaternion.slerp(palm,weight)
 }
 // Resolve a loaded ankle in the roof plane. Hinge the knee towards the
 // toe, using its outside edge when the pelvis is low over the parapet.
 function sole(leg,m,depth,lift,weight){
   const {side,nodes:[u,f,h]}=leg
   u.updateWorldMatrix(true,false)
   const parent=u.parent.getWorldQuaternion(q).invert()
   const across=side*.141+(m.offset||0)*curve(.21,.87,m.t)
   a.set(m.bx+m.z*across-m.x*depth,m.top+.093+lift,m.bz-m.x*across-m.z*depth)
   a.sub(w.setFromMatrixPosition(u.matrixWorld)).applyQuaternion(parent)
   const A=f.position.length(),B=h.position.length()
   const d=clamp(a.length(),abs(A-B)+.001,A+B-.003)
   a.normalize()
   pole.set(m.z*side*.41-m.x,.22,-m.x*side*.41-m.z).applyQuaternion(parent)
   pole.addScaledVector(a,-a.dot(pole)).normalize()
   const c=clamp((A*A+d*d-B*B)/(2*A*d),-1,1),s=sqrt(max(0,1-c*c))
   y.copy(a).multiplyScalar(-c).addScaledVector(pole,-s)
   z.copy(pole).multiplyScalar(-c).addScaledVector(a,s)
   x.crossVectors(y,z)
   u.quaternion.slerp(q.setFromRotationMatrix(mat.makeBasis(x,y,z)).normalize(),weight)
   f.quaternion.slerp(q.setFromEuler(e.set(-acos(clamp((d*d-A*A-B*B)/(2*A*B),-1,1)),0,0)),weight)
   f.updateWorldMatrix(true,false)
   f.getWorldQuaternion(q).invert()
   h.quaternion.slerp(q.multiply(gripQ.setFromEuler(e.set(0,atan2(m.x,m.z)-side*.095,0,'YXZ'))),weight)
 }
 // The ending pose of a zip is different on each wall. Keep the old
 // boot outside the lip as it rotates from sole-on-glass to sole-down.
 const boot=[[.07,-.082,.039],[.044,.011,.046],[-.094,-.086,.065],[-.1,.004,.063],
   [-.168,-.084,.059],[-.192,-.034,.04],[-.207,-.074,.035]]
 function lipRoom(m,u){
   if(u>.457)return
   let move=0
   for(const l of legs){
     const node=l.nodes[2]
     node.updateWorldMatrix(true,false)
     const b=node.matrixWorld.elements
     const x=b[0]*m.x+b[2]*m.z,y=b[4]*m.x+b[6]*m.z,z=b[8]*m.x+b[10]*m.z
     const d=(b[12]-m.bx)*m.x+(b[14]-m.bz)*m.z
     for(const [f,h,r] of boot){
       const high=b[13]-m.top+b[9]*f+b[5]*h-abs(b[1])*r
       if(high>.09)continue
       const gap=d+y*h+z*f-abs(x)*r
       move=max(move,(.008-gap)*curve(.09,.005,high))
     }
   }
   // At high speed the camera can cross a whole contact interval in a
   // single frame. Carry the raised wrist around the lip, too.
   if(m.fast&&u<.225)for(const l of arms){
     const h=l.nodes[2]
     h.updateWorldMatrix(true,false)
     const b=h.matrixWorld.elements
     const d=(b[12]-m.bx)*m.x+(b[14]-m.bz)*m.z
     const normal=b[4]*m.x+b[6]*m.z
     for(let i=0;i<=3;i++){
       const v=i*.047
       const high=b[13]-m.top-b[5]*v
       move=max(move,(.069-d+v*normal)*curve(.128,.045,high))
     }
   }
   move*=curve(.457,.328,u)
   if(move>0){root.position.x+=m.x*move;root.position.z+=m.z*move}
 }
 function update(s,input){
   const m=s.mantle,u=m.t,side=m.side
   if(m!==prev){
     for(const b of parts)saved.get(b).copy(b.quaternion)
     prevPos.copy(root.position)
     prev=m
   }
   const turn=m.down?curve(0,.37,m.age):1
   blend=m.down?turn:curve(0,m.fast?.34:.308,u)
   const drive=curve(.01,.41,u),sail=curve(.19,.57,u)*curve(.94,.59,u)
   const kick=curve(.17,.45,u)*curve(.8,.48,u)
   const over=curve(.32,.73,u),land=curve(.64,.965,u),fast=m.fast?1:0
   const dip=curve(.62,.84,u)*curve(1.16,.84,u)
   const pitch=-.22-.17*kick+.19*fast*kick+.13*land
   const yaw=atan2(m.x,m.z)
   rot(root,pitch,yaw,side*(.075-.17*over+.11*land))
   const gap=m.fast?(s.x-m.bx)*m.x+(s.z-m.bz)*m.z+.30*(1-drive)+.131*curve(0,.102,u)*curve(.25,.147,u)
     :mix(m.startD+.075,-m.depth,curve(.35,1.055,u)/curve(.35,1.055,1))+.055*kick
   const height=m.fast?s.y-m.top-.046-.174*dip:
     mix(m.startY-m.top,.892,curve(-.054,.66,u))+.196*land-.079*dip
   const outside=gap+(m.wall?.relief||0)*(1-curve(.09,.49,u))
   const lateral=(m.offset||0)*curve(.21,.87,u)
   root.position.set(m.bx+m.x*outside+m.z*lateral,m.top+height,m.bz+m.z*outside-m.x*lateral)
   // Step back to load the heel, pivot, then let one boot find the
   // wall. The camera and collider stay independent of that planted foot.
   if(m.down)root.position.lerp(prevPos,1-turn)
   else if(!m.fast)root.position.lerp(prevPos,1-curve(0,.13,u))
   rot(j.hips,0,side*(.16+.15*kick-.23*land),-.105*side*kick)
   rot(j.spine,-.09-.15*kick-.12*dip,-side*.24,.12*side*kick)
   rot(j.chest,-.08-.21*kick-.13*dip,-side*(.26-.16*land),.086*side)
   rot(j.neck,.22+.16*kick,-.05*side)
   rot(j.head,.21+.11*kick,.08*side)
   for(const arm of arms){
     const lead=arm.side===side,id=arm.side
     const fan=curve(lead?.33:.455,.67,u)
     const push=fast*curve(.49,.23,u)
     rot(arm.nodes[0],mix(1.33,lead?-.86:.36,fan)+.85*push,id*.08,id*(.44+.42*fan+.61*sail+.18*sail*fast))
     rot(arm.nodes[1],.74-.43*sail+.12*land)
     rot(arm.nodes[2],.12)
   }
   for(const l of legs){
     const lead=l.side===side,id=l.side
     const lift=curve(lead?.04:.24,lead?.36:.57,u)
     const step=curve(lead?.604:.70,lead?.93:1,u)
     rot(l.nodes[0],mix(mix(lead?.77:-.13,lead?2.18:1.48,lift),lead?.65:-.14,step),-id*.12,id*(.22+.35*sail-.09*land))
     rot(l.nodes[1],-mix(mix(lead?1.48:.81,lead?2.15:2.22,lift),lead?.67:1.12,step))
     rot(l.nodes[2],mix(.63,-.27,lift)+step*(lead?.32:.48),-.1*id)
     if(lead){
       // Lift the toe above the corner before moving the foot inward.
       const reach=m.fast?curve(.625,.831,u):curve(.38,.555,u)
       const high=m.fast?.21*curve(.862,.65,u):
         .149*curve(.61,.461,u)+.09*sin(PI*curve(.747,.992,u))
       const depth=m.fast?min(m.depth+.023,max(.06,-gap+.445)):
          mix(min(.342,m.depth-.012),m.depth+.023,curve(.743,.97,u))-.591*curve(.544,.431,u)
       if(reach>0)sole(l,m,depth,high,reach*turn)
     }else{
       const support=curve(m.fast?.76:.59,m.fast?.899:.784,u)
       const hold=m.fast?max(.05,-gap-.33):min(max(.05,-gap+.107),m.depth*.62)
       if(support>0)sole(l,m,hold,m.fast?.129-.059*curve(.9,1,u):.14*curve(.816,.677,u)+.065*curve(.9,1,u),support*turn)
     }
   }
   lipRoom(m,u)
   // Raise a rotating boot just enough to let its toe sweep around the
   // planted heel. Applied only during the pivot on the top deck.
   if(m.down&&turn<1){
     let lift=0
     for(const {nodes} of legs){
       nodes[2].updateWorldMatrix(true,false)
       const b=nodes[2].matrixWorld.elements
       for(const [f,h,r] of boot)
         lift=max(lift,m.top+.002-b[13]-b[5]*h-b[9]*f+abs(b[1])*r)
     }
     root.position.y+=lift*curve(1,.88,turn)
   }
   if(!fast)for(const arm of arms){
     const lead=arm.side===side
     const weight=curve(0,.114,u)*curve(lead?.46:.59,lead?.25:.40,u)
     if(weight>0)plant(arm,m,u,weight)
   }
   root.updateWorldMatrix(true,true)
 }
 update.lipRoom=lipRoom
 return update
}
})()
