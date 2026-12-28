'use strict'
// Ducked traverse below a projecting tier. Build the route only on a real
// ceiling collision, then feed every metre through the same character sweep.
window.SwingOverhang=function(city,hit){
 const {abs,min,max,hypot}=Math
 const R=.34,head=.64,turn=.48,reach=12
 const nearby=[],layers=[],n={}
 const ease=v=>(v=max(0,min(1,v)),v*v*(3-2*v))

 // Survey tiers can meet a few millimetres out of register on *both*
 // sides of a re-entrant corner. A single normal points straight along
 // the other wall. Find the small clearance needed against all faces.
 // Keep the ordinary sweeps even on a step smaller than one shoe.
 function seam(s,c,input,dt,move,find){
   let x=s.x,z=s.z
   const rows=city.near(x,z,R+.045,layers)
   for(let i=0;i<4;i++){
     let moved=false
     for(const p of rows){
       if(p.top<s.y-1.15||!p.foundation&&p.base>s.y+head+.22)continue
       const gap=R-hit.surface(p,x,z,n)
       if(gap<=1e-7)continue
       if(gap>.036)return false
       x+=n.x*(gap+.0008);z+=n.z*(gap+.0008);moved=true
     }
     if(!moved)break
   }
   const d=hypot(x-s.x,z-s.z)
   if(!d||d>.039||!hit.clear(x,s.y,z,R,1.15,head+.22)||
     !find({x,y:s.y+.22,z},c,R+.035))return false
   const y=s.y
   move(s,input,dt,x,y,z)
   move(s,input,dt,s.x,y+min(.14,c.up*dt),s.z)
   const w=find(s,c,R+.04)
   if(!w)return false
   Object.assign(c,w);c.floor=s.floor;s.wall=c
   return true
 }

 function route(s,c,find){
   for(const p of city.near(s.x,s.z,R,nearby)){
     if(p.foundation||abs(p.base-s.y-head)>.001)continue
     const gap=R-hit.surface(p,s.x,s.z,n)
     if(gap<1e-7||gap>reach)continue
     // Follow the current outward normal to the first body-wide exit.
     // Signed distance bounds how far we can advance under this same slab.
     const normalAt=d=>hit.surface(p,s.x+c.x*d,s.z+c.z*d,n)
     let lo=0,hi=gap,d=normalAt(hi)
     for(let i=0;i<48&&d<R+.001&&hi<reach;i++){
       lo=hi;hi=min(reach,hi+max(.025,R+.001-d))
       d=normalAt(hi)
     }
     if(d<R+.001)continue
     for(let i=0;i<14;i++){
       const t=(lo+hi)*.5
       if(normalAt(t)<R+.001)lo=t
       else hi=t
     }
     normalAt(hi)
     const straight=n.x*c.x+n.z*c.z>=.86
     // A decorative cornice can have several shallow stacked mouldings
     // within the same handhold. Stay underneath until the turn clears
     // all of them. Never extend into a gap beyond arm's reach.
     let x=s.x+c.x*hi,z=s.z+c.z*hi,lift
     // Some roof edges finish in a downturned metal fascia.
     // Duck a hand's breadth only when it touches the main slab.
     let base=p.base
     for(const layer of city.near(x,z,R,layers)){
       if(layer.foundation||layer.base>=base||layer.top<p.base-.01||p.base-layer.base>.21)continue
       if(hit.surface(layer,x,z,n)<R-1e-7)base=layer.base
     }
     const dip=p.base-base,y=s.y-dip
     if(dip&&!hit.clear(s.x,y,s.z))continue
     for(let i=0;i<=48;i++){
       // Stop the turn beneath the next step. Reaching another facade
       // needs enough shoulder room to re-establish a wall contact.
       lift=turn
       for(const layer of city.near(x,z,R,layers)){
         if(layer.base<=base||layer.base>=base+lift||layer.foundation)continue
         if(hit.surface(layer,x,z,n)<R-1e-7)lift=layer.base-base
       }
       if(lift>=.21&&hit.clear(x,y,z,R,1.15,head+lift)){
         const end=find({x,y:y+lift,z},c,R+.015)
         if(end&&(straight||end.x*c.x+end.z*c.z>=.86))break
       }
       lift=0
       if(i===48)break
       // Stay in contact with a contiguous row of trim. Additional
       // horizontal reach is legal only under an actual adjacent plate
       // close enough overhead for the trailing hand to remain attached.
       const qx=x-c.x*R,qz=z-c.z*R
       let step=0
       for(const layer of city.near(qx,qz,.02,layers)){
         if(layer.base<base-.001||layer.base>base+.26||layer.foundation)continue
         // The distance from the trailing hand to the nearest edge
         // guarantees overhead support for at least this much travel.
         // A shop awning can span metres behind a 15 cm trim strip.
         const inside=-hit.surface(layer,qx,qz,n)
         if(inside>-.015)step=max(step,.01,inside)
       }
       if(!step||hi+step>reach)break
       hi+=step;x=s.x+c.x*hi;z=s.z+c.z*hi
     }
     if(hi>reach||!lift)continue
     // Reject a blocked crawl before leaving the lower handholds. Three
     // overlapping cylinder casts cover foot to crown. The actual moves
     // below still sweep the full capsule and enforce every contact.
     let open=true
     for(const offset of [-.81,-.25,.30]){
       const band=y+offset
       const q=hit.clipCamera({x:s.x,y:band,z:s.z},{x,y:band,z},R-1e-5)
       if(hypot(q.x-x,q.z-z)>.0001){open=false;break}
     }
     if(!open)continue
     return {x:s.x,y,z:s.z,endX:x,endZ:z,base,dip,length:hi,turn:lift,across:0,rise:0,
       lower:{x:c.x,z:c.z,key:c.key,id:c.id,base:c.base,top:c.top,distance:c.distance},
       weight:0,t:0}
   }
 }

 return function overhang(s,c,input,dt,move,find){
   const forward=input.forward||0
   let b=c.bridge
   // The outer face remains reversible from above. Reuse the route only
   // while still aligned with the same handholds, never after rounding
   // another corner or traversing to a different part of the facade.
   const prior=c.returnLip
   if(!b&&prior&&forward<-.1&&c.up<0&&s.y<=prior.y+prior.turn&&s.y>=prior.y+.075&&
      c.key===prior.upperKey&&hypot(s.x-prior.endX,s.z-prior.endZ)<.015){
     b=c.bridge=prior;c.returnLip=b.previous||null
     b.rise=s.y-b.y
     Object.assign(c,b.lower)
   }
   if(!b){
     if(forward<.1||c.up<.1||s.vy>.001||s.grounded)return false
     if(seam(s,c,input,dt,move,find))return true
     b=route(s,c,find)
     if(!b)return false
     if(prior&&c.key===prior.upperKey&&abs(s.y-prior.y-prior.turn)<.15&&
        hypot(s.x-prior.endX,s.z-prior.endZ)<.015)b.previous=prior
     c.bridge=b
   }
   // Stop on release. Backing up retraces the exact path. Do not cut a
   // diagonal through the lip, even when crossing it in a single tick.
   const rate=input.walk?1.52:2.45+(input.boost?2.8:1.6)*c.run
   const step=b!==prior&&abs(forward)>.06?dt*rate*max(-1,min(1,forward)):0
   if(b.dip>1e-6){
     // Finish ducking before crossing. Release holds and reversing
     // leaves the player on the original wall at the current height.
     if(step<0)c.bridge=null
     if(step>0){
       s.vx=s.vz=0;s.vy=-min(step,b.dip)/dt
       move(s,input,dt,s.x,max(b.y,s.y-step),s.z)
       b.dip=s.y-b.y
     }else s.vx=s.vy=s.vz=0
     c.along=c.up=0;s.wall=c
     return true
   }
   let across=b.across,rise=b.rise
   if(rise>0||step>0&&across>=b.length)rise=max(0,min(b.turn,rise+step))
   else across=max(0,min(b.length,across+step))
   const x=b.x+c.x*across,y=b.y+rise,z=b.z+c.z*across
   const last=b.across+b.rise
   s.vx=(x-s.x)/dt;s.vy=(y-s.y)/dt;s.vz=(z-s.z)/dt
   move(s,input,dt,x,y,z)
   b.across=min(b.length,max(0,(s.x-b.x)*c.x+(s.z-b.z)*c.z))
   b.rise=min(b.turn,max(0,s.y-b.y))
   if(b.length-b.across<1e-7)b.across=b.length
   if(b.rise<1e-7)b.rise=0
   const distance=b.across+b.rise
   b.t=distance/(b.length+b.turn)
   b.weight=ease(b.across/.45)*(1-ease(b.rise/b.turn))
   c.up=(distance-last)/dt;c.along=0;c.floor=s.floor;c.distance=R
   if(b.rise>=b.turn-1e-7){
     const w=find(s,c,R+.015)
     if(w){Object.assign(c,w);b.upperKey=w.key;c.returnLip=b;c.bridge=null}
   }else if(step<0&&distance<1e-7){
     Object.assign(c,b.lower);c.bridge=null
   }
   s.wall=c
   return true
 }
}
