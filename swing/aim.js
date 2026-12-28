'use strict'
// Choose a real, visible grapple point on the city collision mesh. The mesh
// includes setbacks and does not depend on the current visual detail level.
window.SwingAim=function(city){
 const {abs,min,max,sqrt}=Math
 const clamp=(x,a,b)=>min(b,max(a,x))
 const nearby=[]
 const hit=window.SwingHit?.(city)
 let zipLock=null
 // Match the mantle's body cylinder at the edge and both landing depths.
 // A visible cornice may be too thin to stand on, or have a tier above it.
 function deck(b,u,v,nx,nz){
   const top=b.top
   for(const depth of [.6,1.1]){
     const x=u-nx*depth,z=v-nz*depth
     if(hit.surface(b,x,z)>-.35||city.roof(x,z)>top+.01||
       !hit.clear(x,top+1.15,z,.35,1.15,1.05))return false
   }
   return hit.clear(u,top+1.15,v,.35,1.15,1.05)
 }
 // Switching from a fast swing retains velocity while the zip pulls the
 // body onto its line. Predict the first 26 ticks at run.js's fixed 120Hz,
 // sweeping three short chords. After that the remaining course is straight.
 function approach(s,u,yGoal,v,nx,nz){
   let x=s.x,y=s.y,z=s.z,vx=s.vx||0,vy=s.vy||0,vz=s.vz||0
   if(s.wall||s.climb||vx*vx+vy*vy+vz*vz<25)return s
   let from=s
   for(let i=1;i<=26;i++){
     const dx=u-x,dy=yGoal-y,dz=v-z,d=sqrt(dx*dx+dy*dy+dz*dz)
     const speed=clamp(25+d,26,61)/d
     vx+=(dx*speed-vx)*(22/120)
     vy+=(dy*speed-vy)*(22/120)
     vz+=(dz*speed-vz)*(22/120)
     if((x+vx/120-u)*nx+(z+vz/120-v)*nz<.42)break
     x+=vx/120;y+=vy/120;z+=vz/120
     if(i===5||i===18||i===26){
       const p={x,y,z,vx,vy,vz}
       hit.resolve(p,from,null,0)
       if(p.wall||p.grounded||abs(p.x-x)+abs(p.y-y)+abs(p.z-z)>.01)return null
       from=p
     }
   }
   return from
 }
 function landable(s,b,u,v,nx,nz){
   if(!deck(b,u,v,nx,nz))return false
   const from=approach(s,u,b.top-.14,v,nx,nz)
   if(!from)return false
   const gap=(from.x-u)*nx+(from.z-v)*nz
   if(gap<.34)return false
   // At a glancing angle the cylinder meets the facade to the side
   // of the cable. Check that actual grip, too, before promising a roof.
   const f=.365/gap,x=u+(from.x-u)*f,z=v+(from.z-v)*f
   const y=b.top-.14+(from.y-b.top+.14)*f
   const bx=x-.365*nx,bz=z-.365*nz
   // Don't offer a higher tier when the first grab would straddle its
   // underside and catch the lower wall instead.
   if((!b.foundation&&y-b.base<1.15)||!deck(b,bx,bz,nx,nz)||
     !hit.clear(bx+nx*.34,y,bz+nz*.34,.34,1.15,b.top+2.2-y))return false
   // The cable might fit past an intermediate setback or a corner while
   // the rider cannot. Sweep to the outside of the lip before advertising it.
   const probe={x,y,z,vx:0,vy:0,vz:0}
   hit.resolve(probe,from,null,0)
   if(probe.wall?.key!==b.key||abs(probe.x-x)+abs(probe.y-y)+abs(probe.z-z)>.01)return false
   // The wall catch has a slightly larger reach than the physical body.
   // A marginally clear corner would divert the zip onto another building.
   if(s.wall||s.climb){
     // A tangential launch would immediately catch the starting wall.
     const w=s.wall||s.climb
     return (u-s.x)*w.x+(v-s.z)*w.z>.08*Math.hypot(u-s.x,v-s.z)
   }
   // The ankles can trigger a catch on the rim of a lower tier even
   // with a clear chest path. Skip this extra probe at street height.
   if(from.y>city.ground(from.x,from.z)+1.3){
     const low=hit.clipCamera({x:from.x,y:from.y-.78,z:from.z},{x,y:y-.78,z},.385)
     if((low.x-u)*nx+(low.z-v)*nz>.39)return false
   }
   const first=hit.clipCamera(from,probe,.385)
   return abs((first.x-u)*nx+(first.z-v)*nz-.385)<.005
 }
 // Does the line enter a solid part of this ring? The line is first clipped
 // against the tier's vertical interval. Starting inside the polygon also
 // matters when the line enters through the top of a lower roof.
 function crosses(ring,x,z,dx,dz,start,end){
   let inside=false
   const u=x+dx*start,v=z+dz*start
   for(let j=ring.length-1,i=0;i<ring.length;j=i++){
     const a=ring[j],b=ring[i],ex=b[0]-a[0],ez=b[1]-a[1]
     if((a[1]>v)!==(b[1]>v)&&u<a[0]+ex*(v-a[1])/ez)inside=!inside
     const det=dx*ez-dz*ex
     if(abs(det)<1e-8)continue
     const ax=a[0]-x,az=a[1]-z
     const t=(ax*ez-az*ex)/det
     if(t<=start||t>=end)continue
     const f=(ax*dz-az*dx)/det
     if(f>=0&&f<=1)return 2
   }
   return +inside
 }
 function clear(lots,x,y,z,dx,dy,dz){
   const x0=min(x,x+dx),x1=max(x,x+dx),z0=min(z,z+dz),z1=max(z,z+dz)
   const y0=min(y,y+dy),y1=max(y,y+dy)
   for(let i=0;i<lots.length;i++){
     const b=lots[i]
     if(x0>b.x1||x1<b.x0||z0>b.z1||z1<b.z0||y0>=b.top||y1<=b.base)continue
     let l=.0001,h=.9999
     if(abs(dy)>.00001){
       const t=(b.base-y)/dy,r=(b.top-y)/dy
       l=max(l,min(t,r));h=min(h,max(t,r))
       if(h<=l)continue
     }
     const hit=crosses(b.ring,x,z,dx,dz,l,h)
     if(!hit)continue
     if(hit===2||!b.holes?.length)return false
     let inHole=false
     for(const hole of b.holes){
       const q=crosses(hole,x,z,dx,dz,l,h)
       if(q===2)return false
       if(q)inHole=true
     }
     if(!inHole)return false
   }
   return true
 }
 function pick(s,input,side=1,zip=false,previousArc=0){
   const {x,y,z}=s,vx=s.vx||0,vz=s.vz||0,vy=s.vy||0
   const speed=sqrt(vx*vx+vz*vz),assist=clamp(input.assist??1,0,1)
   let fx=input.fx||0,fz=input.fz||0
   if(!fx&&!fz){fx=input.dx||vx;fz=input.dz||vz}
   let norm=sqrt(fx*fx+fz*fz)
   if(norm<.001){fx=0;fz=-1;norm=1}
   fx/=norm;fz/=norm
   if(!zip){
     // Look into an intentional turn without flicking backwards on a
     // direction change. Zips follow the crosshair instead of momentum.
     const carry=assist*.28/max(14,speed)
     fx+=vx*carry+(input.dx||0)*.52
     fz+=vz*carry+(input.dz||0)*.52
     norm=sqrt(fx*fx+fz*fz)
     fx/=norm;fz/=norm
   }
   const loft=clamp(y-city.ground(x,z),0,180)
   const lean=clamp(input.pitch||0,-1.35,1.35)
   // A fast descent after a broad arc can load a nearer line. Keep
   // the original search radius and the usual visibility/clearance
   // scores. Ignore this preference on manual casts or during a turn.
   const quick=zip||!previousArc||input.dive||input.reel||assist<.65||input.lookAge<.45||
     abs(input.steer||0)>.2||input.forward<0||vx*fx+vz*fz<speed*.96?0:
     clamp((previousArc-1.15)*3.8,0,1)*clamp((speed-32)*.4,0,1)*
     clamp((-vy-6.8)*.5,0,1)*clamp((22-loft)*.33,0,1)*clamp((loft-11)*.35,0,1)
   const rise0=clamp(26+speed*.11+max(0,16-loft)+clamp(vy*.34,-7,11)+lean*13,16,62)
   const lead0=zip?42:clamp(20+.64*speed+max(0,vy)*.17,21,65)
   const rise=rise0+(24-rise0)*quick
   const lead=lead0+(18-lead0)*quick
   const shoulder=zip?0:clamp(9+speed*.19,10,19)
   const reach=clamp(lead0*1.9+18+loft*.16,76,146)
   const pitch=Math.tan(lean)
   const hand=side<0?-1:1
   let winner=null,best=Infinity
   const lots=city.near(x,z,reach+2,nearby)
   let targetTier,targetNx,targetNz
   function consider(b,u,v,nx,nz,held=false,lipOnly=false){
     if(b.moving)return
     const dx=u-x,dz=v-z,d2=dx*dx+dz*dz
     if(d2>reach*reach||d2<.49)return
     const f=fx*dx+fz*dz,r=fx*dz-fz*dx,a=abs(r)
     if(f<(zip?.4:1.5)||a>(zip?1.05:1.75)*f+(zip?2:7))return
     const d=sqrt(d2),ceiling=b.top-.14
     let yy,score
     if(zip){
       // Use angular error here. Projecting the crosshair onto the wall
       // makes steep, close-up shots miss even when looking nearly straight
       // up. Widen the cone as pitch approaches the camera's upper limit.
       const rise=ceiling-y,off=a/d
       if(hit&&lean>.035&&rise>-.8&&off<.43&&dx*nx+dz*nz<-.17*d&&d2+rise*rise<=reach*reach*1.25){
         const err=Math.atan2(rise,d)-lean
         if(err>-.22&&err<min(.46,.09+.44*lean)){
           const lip=9*off*off*max(.4,d2/(d2+rise*rise))+3.4*err*err
             +.000045*(sqrt(d2+rise*rise)-38)**2-.9-(held&&zipLock.roof ? .13 : 0)
           if(lip<best&&clear(lots,x,y,z,dx,rise,dz)&&landable(s,b,u,v,nx,nz)){
             best=lip;targetTier=b;targetNx=nx;targetNz=nz
             winner={x:u,y:ceiling,z:v,id:b.id,key:b.key,side:a<1?hand:r<0?-1:1,top:b.top,nx,nz,roof:true}
             return
           }
         }
       }
       if(lipOnly||held&&zipLock.roof)return
       const target=y+d*pitch
       yy=held?zipLock.y:clamp(target,b.base+1.1,ceiling)
       // The resting street camera looks slightly down. Aiming at
       // shin height would ground the pull on its very first step.
       // Start on a clear handhold and show the same point in the HUD.
       if(s.grounded&&!s.onRoof){
         // A cable aimed through an uphill street can put the boots on
         // the asphalt before the wall. Raise the grip for the grade.
         if(ceiling<y+.25)return
         yy=max(yy,y+1.62+.065*min(d,40))
         if(d>8&&12*off*off<best+.13){
           const steps=min(12,Math.ceil(d/6))
           for(let i=1;i<=steps;i++){
             const t=i/steps
             const slope=city.ground(x+dx*t,z+dz*t)+1.155-y
             if(slope>0)yy=max(yy,y+slope/t+.29)
           }
         }
         yy=min(ceiling,yy)
       }
       if(ceiling-yy<4)yy=ceiling
       const slip=(yy-target)/d
       score=12*off*off+4*slip*slip+.00022*(d-lead)**2
       if(yy<y-6&&lean>-.15)score+=1.7
       if(held)score-=.13
     }else{
       yy=clamp(y+rise,b.base+.7,ceiling)
       const h=yy-y
       if(h<max(2.8,-vy*.18)||h>90)return
       // Lead the hands along the avenue. A roof edge is preferable to a
       // frontal wall in the runner's path, even at similar distances.
       const low=max(0,rise-h)
       score=.0024*(f-lead)**2+.0036*(a-shoulder)**2
           +.0015*low*low+.002*max(0,h-rise)**2
           +.007*max(0,12-h)**2+.016*max(0,8-a)**2
           +.6*max(0,-nx*fx-nz*fz)**2
       if(quick)score+=quick*(.02*max(0,19-h)**2+.01*max(0,14-f)**2)
       if(r*hand<0)score+=.75
       if(s.anchor?.id===b.id&&abs(s.anchor.x-u)+abs(s.anchor.z-v)<10)score+=4
       if(f<lead*.45)score+=.08*(lead*.45-f)
     }
     const dy=yy-y
     if(score>=best||d2+dy*dy>reach*reach*1.25||!clear(lots,x,y,z,dx,dy,dz))return
     if(zip&&hit?.firstGrip){
       const from=approach(s,u,yy,v,nx,nz)
       if(!from||hit.firstGrip(from,u,yy,v)?.id!==b.id)return
     }
     if(!zip){
       // Penalize an imminent head-on collision. Test the arc on the way
       // down as well as the cable: both must be useful along the street.
       const t=min(f*.84,max(10,speed*.86)),sink=sqrt(d2+dy*dy)-dy
       if(!clear(lots,x,y,z,fx*t-fz*r*.13,-min(max(0,loft-2),sink*.8),fz*t+fx*r*.13))score+=2.2
       if(score>=best)return
       // Rejecting only hidden targets at launch can send a cable through
       // a projecting corner halfway through the swing. Favor frontages
       // that stay visible from the bottom of the arc AND on the upswing.
       const drift=r*(.03+.15*(1-assist))
       const down=min(max(0,loft-3),sink)
       const xx=fx*f-fz*drift,zz=fz*f+fx*drift
       const exit=clamp(dy*.43,5,15)
       if(!clear(lots,x+xx,y-down,z+zz,dx-xx,dy+down,dz-zz))score+=2.7
       else if(!clear(lots,x+xx+fx*exit,y-down+2,z+zz+fz*exit,dx-xx-fx*exit,dy+down-2,dz-zz-fz*exit))score+=1.7
       if(score>=best)return
     }
     best=score
     targetTier=b;targetNx=nx;targetNz=nz
     winner={x:u,y:yy,z:v,id:b.id,side:a<1?hand:r<0?-1:1}
     // A distant fallback or a low cornice has little room to reel in.
     if(quick)winner.takeIn=quick*clamp((33-f)/9,0,1)*clamp((dy-9)/9,0,1)
     if(zip){winner.key=b.key;winner.top=b.top}
   }
   // Keep the preview attached to its physical surface between 10 Hz
   // samples. A real camera turn, a teleport or loss of sight breaks lock
   // immediately. A freshly aimed swing never inherits the zip target.
   if(zip&&zipLock){
     const q=zipLock
     if(q.fx*fx+q.fz*fz>.998&&abs(lean-q.lean)<.059&&
       (x-q.ox)**2+(z-q.oz)**2+(y-q.oy)**2<196){
       consider(q.tier,q.x,q.z,q.nx,q.nz,true)
       // The click is processed before the next integration step. Once
       // revalidated, keep the exact amber mark shown at this position.
       if(q.roof&&winner?.roof&&q.ox===x&&q.oy===y&&q.oz===z)return winner
     }
   }
   const held=winner
   function scan(b,p){
     for(let j=p.length-1,i=0;i<p.length;j=i++){
       const a=p[j],q=p[i],ex=q[0]-a[0],ez=q[1]-a[1]
       const l2=ex*ex+ez*ez
       if(l2<.25)continue
       const ax=a[0]-x,az=a[1]-z,len=sqrt(l2)
       // The bake reverses courtyard outlines, so the facing test works
       // the same on both sides of a building.
       if(ax*ez-az*ex<.035*len)continue
       const f=fx*ax+fz*az,r=fx*az-fz*ax
       const ef=fx*ex+fz*ez,er=fx*ez-fz*ex
       if(max(f,f+ef)<.4||min(f,f+ef)>reach)continue
       const offset=(r+er*.5<0?-1:1)*shoulder
       const edge=min(.25,.37/len)
       const t=clamp(zip&&abs(er)>.01?-r/er:((lead-f)*ef+(offset-r)*er)/l2,edge,1-edge)
       const nx=-ez/len,nz=ex/len
       consider(b,a[0]+ex*t,a[1]+ez*t,nx,nz)
       if(zip&&lean>.035&&len>5&&best>-.6){
         // Keep the landing near the reticle when a rooftop structure
         // blocks only the exact centre of an otherwise usable parapet.
         const step=2.3/len
         if(t-step>edge)consider(b,a[0]+ex*(t-step),a[1]+ez*(t-step),nx,nz,false,true)
         if(t+step<1-edge)consider(b,a[0]+ex*(t+step),a[1]+ez*(t+step),nx,nz,false,true)
       }
       if(zip&&len>18){
         // Crosshair can graze a long facade without intersecting it.
         // Also try a point at a comfortable travel distance, pulled
         // closer in plan when looking almost straight up or down.
         const m=clamp((max(15,lead*Math.cos(lean))*ef-ax*ex-az*ez)/l2,edge,1-edge)
         if(abs(m-t)*len>5)consider(b,a[0]+ex*m,a[1]+ez*m,nx,nz)
       }
       // An obscured midpoint can still have a clear corner.
       if((t-edge)*len>5)consider(b,a[0]+ex*edge,a[1]+ez*edge,nx,nz)
       if((1-edge-t)*len>5)consider(b,q[0]-ex*edge,q[1]-ez*edge,nx,nz)
     }
   }
   for(let k=0;k<lots.length;k++){
     const b=lots[k]
     if(!b.ring?.length||b.top-b.base<1.3||(!zip&&b.top<y+2.9))continue
     const cx=clamp(x,b.x0,b.x1)-x,cz=clamp(z,b.z0,b.z1)-z
     if(cx*cx+cz*cz>reach*reach)continue
     scan(b,b.ring)
     if(b.holes?.length)for(const p of b.holes)scan(b,p)
   }
   if(zip){
     if(!winner)zipLock=null
     else if(winner!==held||winner.roof!==zipLock.roof)
       zipLock={x:winner.x,y:winner.y,z:winner.z,nx:targetNx,nz:targetNz,roof:winner.roof,fx,fz,lean,ox:x,oy:y,oz:z,tier:targetTier}
     else{zipLock.ox=x;zipLock.oy=y;zipLock.oz=z}
   }
   return winner
 }
 return {pick}
}
