'use strict'
// Kestrel. The swept cylinder protects the player's path, but a spread
// arm or trailing boot can reach well past it. Correct only the displayed
// skeleton. Restore it before the next animation step so that IK, inertia,
// and wall catches never integrate the previous frame's correction.
;(()=>{
const {min,max,abs,asin,exp}=Math
const sat=x=>max(-1,min(1,x))
window.SwingClearance=function({root,joints:j},city,hit){
 if(!j)return Object.assign(()=>{},{restore(){}})
 const V=root.position.constructor,Q=root.quaternion.constructor
 const planes=Array.from({length:3},()=>({n:new V()})),rows=[],normal={}
 const point=new V(),joint=new V(),offset=new V(),axis=new V(),dir=new V()
 const target=new Q(),parent=new Q(),turn=new Q(),rest=new Q(),candidate=new Q()
 const heading=new V(),lateral=new V(),forward=new V(0,0,-1),limbs=[],core=[]
 let active=0,dirty=false,swinging=false
 function probe(node,y,z,r){return {node,y,z,r,pos:new V()}}
 core.push(probe(j.head,.055,0,.144),probe(j.neck,0,0,.084),probe(j.chest,.12,0,.145),probe(j.hips,0,0,.112))
 for(const id of ['L','R']){
   const wrist=j['hand'+id],boot=j['foot'+id]
   for(const arm of [true,false]){
     const start=j[(arm?'upperArm':'thigh')+id]
     const pads=arm?[probe(j['forearm'+id],0,0,.066),probe(wrist,-.036,-.004,.064),
       probe(wrist,-.092,0,.068),probe(wrist,-.166,0,.046)]:
       [probe(j['shin'+id],0,0,.078),probe(boot,-.042,.023,.072),probe(boot,-.05,-.126,.072),
        probe(boot,-.045,-.174,.052)]
     core.push(probe(start,0,0,arm?.078:.096))
     limbs.push({start,pads,arm,restore:new Q(),correction:new Q(),changed:false,
       normal:new V(),capsules:[],checks:[],id})
   }
 }
 // A free elbow can pass a wall without passing through the opposite
 // leg. Capsule separation gives us the remaining degree of freedom:
 // rotate about the wall normal at the socket, keeping the wall gap.
 const trunk=[],bones=[],tmp=new V(),pivot=new V(),swivel=new Q()
 function marker(node,x=0,y=0,z=0){
   const m={node,x,y,z,at:new V(),rest:new V()}
   bones.push(m)
   return m
 }
 function capsule(list,a,b,r,thigh=false){list.push({a,b,r,thigh})}
 capsule(trunk,marker(j.hips,-.072),marker(j.hips,.072),.103)
 capsule(trunk,marker(j.spine),marker(j.chest,0,.11),.11)
 capsule(trunk,marker(j.chest,-.081,.216),marker(j.chest,.081,.216),.125)
 capsule(trunk,marker(j.head,0,.018),marker(j.head,0,.132),.10)
 for(const l of limbs){
   const {arm,id,start,capsules}=l
   const mid=j[(arm?'forearm':'shin')+id],tip=j[(arm?'hand':'foot')+id]
   if(!arm) capsule(capsules,marker(start),marker(mid),.084,true)
   capsule(capsules,marker(mid),marker(tip),arm?.052:.066)
   if(arm) capsule(capsules,marker(tip),marker(tip,0,-.13),.045)
   else capsule(capsules,marker(tip,0,-.04,.026),marker(tip,0,-.045,-.157),.057)
 }
 for(const l of limbs)for(const a of l.capsules){
   for(const b of trunk)if(!a.thigh)l.checks.push({a,b})
   for(const p of limbs)if(l!==p)for(const b of p.capsules){
     if(!a.thigh||!b.thigh)l.checks.push({a,b,later:!l.arm&&p.arm?p:null})
   }
 }
 const lineA=new V(),lineB=new V()
 function gap(a,b){
   lineA.subVectors(a.b.at,a.a.at)
   lineB.subVectors(b.b.at,b.a.at)
   tmp.subVectors(a.a.at,b.a.at)
   const aa=lineA.lengthSq(),bb=lineB.lengthSq(),ab=lineA.dot(lineB)
   const x=tmp.dot(lineA),y=tmp.dot(lineB),det=aa*bb-ab*ab
   let u=det>1e-10?max(0,min(1,(ab*y-bb*x)/det)):0
   let v=(u*ab+y)/bb
   if(v<0||v>1){
     v=v<0?0:1
     u=max(0,min(1,(v*ab-x)/aa))
   }
   return tmp.addScaledVector(lineA,u).addScaledVector(lineB,-v).length()-a.r-b.r
 }
 function separation(l){
   let nearest=1
   for(const pair of l.checks)if(!pair.later?.changed)nearest=min(nearest,gap(pair.a,pair.b))
   return nearest
 }
 function test(l,angle){
   swivel.setFromAxisAngle(l.normal,angle)
   for(const c of l.capsules){
     c.a.at.subVectors(c.a.rest,pivot).applyQuaternion(swivel).add(pivot)
     c.b.at.subVectors(c.b.rest,pivot).applyQuaternion(swivel).add(pivot)
   }
   return separation(l)
 }
 function separate(l){
   if(!l.changed)return
   let best=0,safe=separation(l)
   if(safe>.015)return
   pivot.setFromMatrixPosition(l.start.matrixWorld)
   for(let k=1;k<=16&&safe<.015;k++){
     for(let side=1;side>=-1;side-=2){
       const angle=.0675*k*side,d=test(l,angle)
       if(d>safe){safe=d;best=angle}
     }
   }
   test(l,best)
   if(!best)return
   // Remember the chosen path around the knee in the same filter as
   // the wall bend. Otherwise the nearest side can flip on the next tick.
   l.correction.premultiply(swivel)
   l.start.parent.getWorldQuaternion(parent)
   l.start.quaternion.premultiply(turn.copy(parent).invert().multiply(swivel).multiply(parent))
   l.start.updateWorldMatrix(false,true)
   measure(l.pads)
 }
 function avoidCrossings(){
   for(const m of bones){
     m.at.set(m.x,m.y,m.z).applyMatrix4(m.node.matrixWorld)
     m.rest.copy(m.at)
   }
   // Establish the leg silhouette first. The hands can then slide past
   // the final positions of the knees instead of chasing a moving target.
   separate(limbs[1]);separate(limbs[3])
   separate(limbs[0]);separate(limbs[2])
 }
 function restore(){
   if(!dirty)return
   for(const l of limbs)if(l.changed)l.start.quaternion.copy(l.restore)
   dirty=false
 }
 function measure(pads){
   for(const p of pads){
     p.pos.set(0,p.y,p.z).applyMatrix4(p.node.matrixWorld).sub(root.position)
   }
 }
 // One nearest plane per facing direction. Reuse the same footprint
 // lookup and signed-distance convention as the movement sweep.
 function gather(s){
   active=0
   const r=root.position,m=s.mantle
   // As the trailing hand leaves a rim, look a few ticks ahead to
   // anticipate a return wall whose nearest corner is still off to the
   // side. The planted feet and the roof itself belong to the mantle IK.
   const x=m?m.bx-m.x*m.depth+m.z*m.offset:r.x
   const z=m?m.bz-m.z*m.depth-m.x*m.offset:r.z
   // At speed, a straight flight can close the whole limb clearance
   // within two frames. Look into the arc while on a line, during
   // a trick and briefly after release. Never move a planted foot.
   const free=s.hookCount>0&&s.freeAge>0&&s.freeAge<.52
   swinging=!m&&!s.grounded&&(s.anchor||s.autoStyle||s.trick!=null||free)
   const reach=swinging?min(2.65,.083*Math.hypot(s.vx,s.vz)):0
   const radius=1.42+reach
   for(const p of city.near(x,z,radius,rows)){
     if(m&&p.top<=m.top+.01)continue
     let lo=p.foundation?-Infinity:p.base-r.y,hi=p.top-r.y
     if(lo>1.22||hi< -1.26)continue
     let d=hit.surface(p,x,z,normal)
     let nx=normal.x,nz=normal.z,ny=0
     // A projecting canopy above a rising zip can catch the forearm
     // even when both wrist and shoulder have cleared the thin slab.
     if(lo>.27&&d<.28){
       nx=nz=0;ny=-1;d=lo;lo=-Infinity;hi=Infinity
     }else{
       lo-=.13;hi+=.13
     }
     if(d<.02||d>radius)continue
     const approach=min(0,nx*s.vx+ny*s.vy+nz*s.vz)
     const lead=swinging?min(2.65,-.083*approach):0
     const prediction=m||s.grounded?0:swinging?min(lead,max(0,d-.36)*lead/(.64+lead)):
       min(.63,-.024*approach,max(0,d-.36))
     if(d-prediction>1.18)continue
     let index=active
     for(let i=0;i<active;i++){
       const {n}=planes[i]
       if(nx*n.x+ny*n.y+nz*n.z>.998&&lo<=planes[i].hi&&hi>=planes[i].lo){index=i;break}
     }
     if(index===planes.length)continue
     const f=planes[index]
     if(index===active){active++;f.lo=lo;f.hi=hi}
     else{f.lo=min(f.lo,lo);f.hi=max(f.hi,hi);if(f.d<=d)continue}
     f.n.set(nx,ny,nz);f.d=d
     f.early=m?d+max(0,.93-m.t)*2.6-.008:d-prediction
     // A concave tier can have a second face directly ahead, hidden
     // from the nearest-point query at the centre of the runner.
     if(s.grounded&&!m&&active<planes.length&&d<.85&&
        abs(nx*heading.x+nz*heading.z)<.45&&s.vx*s.vx+s.vz*s.vz>16){
       const ax=.64*heading.x,az=.64*heading.z
       const ahead=hit.surface(p,x+ax,z+az,normal)
       const corner=ahead-ax*normal.x-az*normal.z
       if(ahead<.17&&corner>.32&&normal.x*nx+normal.z*nz<.68){
         const g=planes[active++]
         g.n.set(normal.x,0,normal.z)
         g.d=g.early=corner;g.lo=lo;g.hi=hi
       }
     }
   }
 }
 // Rotate a limb about its socket, preserving elbow or knee flexion.
 // The furthest pad selects the bend. Near a direct reach, bias the
 // tangent aft so a tiny change of heading can't flip the arm 180°.
 function drawIn(l,s,dt,snap){
   // Start from the previous bend, with a short release. A new shortest
   // path each tick would reverse abruptly as the palm passes the normal.
   const q=l.correction
   target.copy(q).slerp(rest,1-exp(-19*dt))
   candidate.copy(target)
   let strongest=0
   if(active&&(l.arm||!s.mantle&&(!s.grounded||raisedBoot(l,s)))){
     joint.setFromMatrixPosition(l.start.matrixWorld).sub(root.position)
     for(let i=0;i<active;i++){
       const f=planes[i],n=f.n
       const available=f.early+n.dot(joint)
       for(const pad of l.pads){
         const p=pad.pos
         if(p.y-pad.r>=f.hi||p.y+pad.r<=f.lo)continue
         point.subVectors(p,joint).applyQuaternion(candidate)
         const depth=pad.r+.009-available-n.dot(point)
         if(depth<=strongest)continue
         const length=point.length()
         if(length<.075)continue
         const dot=point.dot(n)
         const angle=asin(sat((pad.r+.009-available)/length))-asin(sat(dot/length))
         if(!(angle>.001))continue
         axis.crossVectors(point,n)
         const width=axis.length()
         if(!l.arm&&pad!==l.pads[0]&&width<.24){
           // A tucked foot reaching directly into a corner must fan
           // out from its own hip rather than crossing the other leg.
           dir.copy(lateral).multiplyScalar(l.id==='L'?-.28:.28)
           axis.addScaledVector(dir.cross(n),1-width/.24)
         }else if(width<.115){
           dir.copy(heading).multiplyScalar(-.13).addScaledVector(point,1)
           if(abs(heading.dot(n))>.83)dir.y-=.15
           axis.lerp(dir.cross(n),1-width/.115)
         }
         if(axis.lengthSq()<1e-8)axis.set(n.z||n.y,0,-n.x)
         target.setFromAxisAngle(axis.normalize(),angle).multiply(candidate)
         const limit=l.arm?1.46:1.28
         const a=rest.angleTo(target)
         if(a>limit)target.slerp(rest,1-limit/a)
         l.normal.copy(n)
         strongest=depth
       }
     }
   }
   if(snap)q.copy(target)
   else{
     const k=strongest>0?1-exp(-(s.mantle?31:swinging?105:145)*dt):1
     const step=q.angleTo(target)
     q.slerp(target,step>0?min(k,dt*(swinging?26:39)/step):1)
   }
   if(abs(q.w)>.999998){l.changed=false;q.identity();return}
   l.start.parent.getWorldQuaternion(parent)
   turn.copy(parent).invert().multiply(q).multiply(parent)
   l.restore.copy(l.start.quaternion)
   l.start.quaternion.premultiply(turn)
   l.start.updateWorldMatrix(false,true)
   measure(l.pads)
   dirty=l.changed=true
 }
 // Only shorten the airborne half of a sprint stride into a wall.
 // Do not move a contact foot while the runner pushes off.
 function raisedBoot(l,s){
   if(s.vx*s.vx+s.vz*s.vz<100)return false
   for(const p of l.pads)if(root.position.y+p.pos.y-p.r<s.floor+.015)return false
   return true
 }
 function support(f,pads,d){
   for(const p of pads){
     if(p.pos.y-p.r>=f.hi||p.pos.y+p.r<=f.lo)continue
     d=max(d,p.r-f.d-f.n.dot(p.pos))
   }
   return d
 }
 function update(s,dt,snap=false){
   const skip=s.climb||s.mantle&&(s.mantle.down||s.mantle.t<.72)
   if(snap||skip||dt>.2){
     for(const l of limbs){l.correction.identity();l.changed=false}
     dirty=false;offset.set(0,0,0)
     if(skip)return
   }
   heading.copy(forward).applyQuaternion(root.quaternion)
   gather(s)
   if(active){
     lateral.setFromMatrixColumn(j.hips.matrixWorld,0)
     measure(core)
   }
   for(const l of limbs){
     if(!active&&!l.changed)continue
     if(active)measure(l.pads)
     drawIn(l,s,dt,snap)
   }
   if(dirty)avoidCrossings()
   if(s.mantle)return
   // Resolve residual clearance as a small visual lean. Ease it back
   // gradually when the facade recedes. The capsule is never displaced.
   offset.multiplyScalar(exp(-17*dt))
   for(let i=0;i<active;i++){
     const f=planes[i]
     let d=support(f,core,-1)
     for(const l of limbs)d=support(f,l.pads,d)
     const push=d-f.n.dot(offset)
     if(push>0)offset.addScaledVector(f.n,push)
   }
   if(offset.lengthSq()<1e-8){offset.set(0,0,0);return}
   // Never drive the soles through terrain while ducking a canopy.
   offset.y=max(offset.y,s.grounded?0:min(0,(s.floor??-Infinity)+1.15-root.position.y))
   offset.clampLength(0,s.grounded?.085:.2)
   root.position.add(offset)
   root.updateWorldMatrix(false,true)
 }
 update.restore=restore
 return update
}
})()
