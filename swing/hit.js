'use strict'
// Sweep a vertical cylinder through actual building tiers. The hero's origin is
// at the chest, exactly 1.15m above the ground. All positions in world metres.
window.SwingHit=function(city){
 const feet=1.15,head=.64,radius=.34,skin=.002,epsilon=1e-7
 const {min,max,sqrt,hypot,abs}=Math
 const scratch=[],probe=[]
 let lots
 function gather(x,z,r){
   scratch.length=0
   lots=city.near(x,z,r,scratch)||scratch
 }
 function ground(x,z){
   const h=city.ground(x,z)
   return Number.isFinite(h)?h:0
 }
 // The floor survey is sloped, but each building's height datum is taken at
 // its centre. Seal the lowest tier into the earth to prevent a fast dive
 // slipping beneath a facade and popping back up through its foundations.
 // Higher tiers keep their actual bottom for traversable overhangs.
 function bottom(p){return p.foundation?-Infinity:p.base??-Infinity}
 function close(p,x,z,r){
   return !(x+r<p.x0||x-r>p.x1||z+r<p.z0||z-r>p.z1)
 }
 // Signed horizontal clearance to a footprint, including courtyard walls.
 // Preserve the normal for depenetration and persistent wall contact.
 let ux,uz
 function distance(p,x,z){
   let inside=false,d=Infinity
   for(let j=-1;j<(p.holes?.length||0);j++){
     const ring=j<0?p.ring:p.holes[j]
     for(let i=0,k=ring.length-1;i<ring.length;k=i++){
       const a=ring[k],b=ring[i],ex=b[0]-a[0],ez=b[1]-a[1]
       const ax=x-a[0],az=z-a[1],l=ex*ex+ez*ez
       if(l<1e-12)continue
       if((a[1]>z)!==(b[1]>z)&&ax<az*ex/ez)inside=!inside
       const f=max(0,min(1,(ex*ax+ez*az)/l))
       const u=ax-ex*f,v=az-ez*f,h=u*u+v*v
       if(h<d){
         d=h
         // Indexed exterior rings wind clockwise; courtyard rings wind
         // counterclockwise. On the line itself this picks the free side.
         if(h<1e-20){ux=-ez/sqrt(l);uz=ex/sqrt(l)}
         else{ux=u;uz=v}
       }
     }
   }
   if(d<1e-20)return 0
   d=(inside?-1:1)*sqrt(d)
   ux/=d;uz/=d
   return d
 }
 function surface(p,x,z,out){
   const d=distance(p,x,z)
   if(out){out.x=ux;out.z=uz}
   return d
 }
 // Exact contact on any face is legal. Ignore the terrain here, so callers
 // can test a prospective mantle or wall transfer independently of grade.
 function free(rows,x,y,z,r,down,up){
   for(const p of rows){
     if(y-down>=p.top-epsilon||y+up<=bottom(p)+epsilon||!close(p,x,z,r))continue
     if(distance(p,x,z)<r-epsilon)return false
   }
   return true
 }
 function clear(x,y,z,r=radius,down=feet,up=head){
   probe.length=0
   return free(city.near(x,z,r,probe)||probe,x,y,z,r,down,up)
 }
 // Earliest hit on this segment. Scratch is private to each traversal
 // controller, so camera and actor need no per-edge allocations.
 let time,nx,ny,nz,obstacle
 function hit(t,x,y,z){
   time=max(0,t);nx=x;ny=y;nz=z
 }
 function cast(x,y,z,dx,dy,dz,r,down,up,camera,roofTie=false){
   time=Infinity
   const x0=min(x,x+dx)-r,x1=max(x,x+dx)+r
   const z0=min(z,z+dz)-r,z1=max(z,z+dz)+r
   const speed2=dx*dx+dz*dz
   for(const p of lots){
     if(x0>p.x1||x1<p.x0||z0>p.z1||z1<p.z0)continue
     const top=p.top+down,base=bottom(p)-up
     if(min(y,y+dy)>top+epsilon||max(y,y+dy)<base-epsilon)continue
     if(camera&&y>base&&y<top&&close(p,x,z,r)){
       const d=distance(p,x,z)
       if(d<r-epsilon){
         if(min(y-base,top-y)<r-d)hit(0,0,y-base<top-y?-1:1,0)
         else hit(0,ux,0,uz)
         return
       }
     }
     if(y>=top-epsilon||y<=base+epsilon){
       const sign=y>=top-epsilon?1:-1
       if(sign*dy>=0)continue
       const t=max(0,((sign===1?top:base)-y)/dy)
       if(t>1||t>=time)continue
       const d=distance(p,x+dx*t,z+dz*t)
       // At an exact roof-edge tie, falling inwards meets the horizontal
       // surface first. Without this, a tiny grounded gravity step sends a
       // player into wall mode just as they start walking onto the roof.
       if(d<r-epsilon||(roofTie&&sign>0&&d<=r+epsilon&&ux*dx+uz*dz<=0)){
         hit(t,0,sign,0)
         obstacle=p
         continue
       }
     }
     if(speed2<1e-15)continue
     // The offset of a polygon edge is a line segment plus round endcaps.
     // Test both orientations, so inner rings and concave corners work too.
     for(let j=-1;j<(p.holes?.length||0);j++){
       const ring=j<0?p.ring:p.holes[j]
       for(let i=0,k=ring.length-1;i<ring.length;k=i++){
         const a=ring[k],b=ring[i]
         if(x0>max(a[0],b[0])||x1<min(a[0],b[0])||
            z0>max(a[1],b[1])||z1<min(a[1],b[1]))continue
         const ex=b[0]-a[0],ez=b[1]-a[1],l=ex*ex+ez*ez
         if(l<1e-12)continue
         const ax=x-a[0],az=z-a[1]
         const cross=ex*dz-ez*dx
         if(abs(cross)>1e-10){
           const len=sqrt(l),sign=cross<0?1:-1
           const t=(r*len*sign-(ex*az-ez*ax))/cross
           // Test the contact tolerance in metres, not fractions of a step.
           // This matters when the next step is almost parallel to a wall.
           if(t*abs(cross)>=-epsilon*len&&t<=1&&t<time){
             const along=(ax+dx*t)*ex+(az+dz*t)*ez,h=y+dy*t
             if(along>=0&&along<=l&&h>=base-epsilon&&h<=top+epsilon){
               hit(t,-sign*ez/len,0,sign*ex/len)
               obstacle=p
             }
           }
         }
         const proj=ax*dx+az*dz
         // After sliding along a round endcap the remaining tangent
         // has zero approach speed. At large map coordinates rounding
         // can leave a tiny negative dot and spend every remaining
         // sweep on the same zero-time vertex instead of advancing.
         if(proj>=-1e-12)continue
         const c=ax*ax+az*az-r*r,disc=proj*proj-speed2*c
         if(disc<=0)continue
         const t=max(0,c/(sqrt(disc)-proj))
         if(c>=-epsilon&&t<=1&&t<time){
           const h=y+dy*t
           if(h>=base-epsilon&&h<=top+epsilon){
             const rx=ax+dx*t,rz=az+dz*t,len=hypot(rx,rz)
             hit(t,rx/len,0,rz/len)
             obstacle=p
           }
         }
       }
     }
   }
 }
 function wall(p,x,z,d){return {x,z,id:p.id,key:p.key,top:p.top,base:p.base,distance:d}}
 // A bad transfer into a crack narrower than the cylinder can alternate
 // between two opposing pushes. Prefer a nearby open end of that crack
 // over ejecting the player onto a distant rooftop. Rare recovery only.
 function escape(x,y,z){
   let ey=y
   for(let i=0;i<lots.length;i++){
     const last=ey
     for(const p of lots){
       if(ey>=p.top+feet-epsilon||ey<=bottom(p)-head+epsilon||
          !close(p,x,z,radius)||distance(p,x,z)>=radius-epsilon)continue
       ey=p.top+feet
     }
     if(ey===last)break
   }
   let best=ey-y,ex=x,ez=z
   for(const p of lots){
     if(y>=p.top+feet-epsilon||y<=bottom(p)-head+epsilon)continue
     for(let k=-1;k<(p.holes?.length||0);k++){
       const ring=k<0?p.ring:p.holes[k]
       for(let i=0,j=ring.length-1;i<ring.length;j=i++){
         const a=ring[j],b=ring[i],u=b[0]-a[0],v=b[1]-a[1],l=u*u+v*v
         if(l<1e-12)continue
         const t=max(0,min(1,((x-a[0])*u+(z-a[1])*v)/l)),r=(radius+skin)/sqrt(l)
         const qx=a[0]+u*t-v*r,qz=a[1]+v*t+u*r
         if(hypot(qx-x,qz-z)>=best)continue
         const qy=max(y,ground(qx,qz)+feet),d=hypot(qx-x,qy-y,qz-z)
         if(d<best&&clear(qx,qy,qz)){ex=qx;ey=qy;ez=qz;best=d}
       }
     }
   }
   return {x:ex,y:ey,z:ez}
 }
 function resolve(s,prev,input,dt){
   let x=prev.x,y=prev.y,z=prev.z
   let dx=s.x-x,dy=s.y-y,dz=s.z-z
   y=max(y,ground(x,z)+feet)
   const wasGrounded=!!s.grounded,previous=s.wall
   let impactX=0,impactZ=0
   const roofTie=wasGrounded||!previous
   s.grounded=false;s.wall=null;s.wallImpact=0;s.impact=0
   const reach=hypot(dx,dz)+radius+1
   gather(x,z,reach)
   // A transfer, or a newly available block, can leave the start point
   // inside a solid. Solve to a tighter tolerance than the sweep uses:
   // clearing one face in a concave corner can re-enter its neighbour.
   const corrections=8
   for(let pass=0;pass<corrections;pass++){
     let moved=false
     for(const p of lots){
       if(!close(p,x,z,radius)||y>=p.top+feet-epsilon||y<=bottom(p)-head+epsilon)continue
       const gap=radius-distance(p,x,z)
       if(gap<=1e-9)continue
       const above=p.top+feet-y,below=y+head-bottom(p)
       if(below<gap&&below<above&&y-below-feet>=ground(x,z)-epsilon)y-=below
       else if(above<gap||above<.08)y+=above
       else{x+=ux*gap;z+=uz*gap;y=max(y,ground(x,z)+feet)}
       moved=true
     }
     if(!moved)break
     gather(x,z,reach)
     if(pass===corrections-1&&!free(lots,x,y,z,radius,feet,head)){
       const q=escape(x,y,z)
       x=q.x;y=q.y;z=q.z
       gather(x,z,reach)
     }
   }
   const startX=x,startY=y,startZ=z
   let lastX=0,lastZ=0
   // Spend the remaining movement along each contact plane. A wall hit
   // in the middle of a swing keeps the vertical and lateral momentum.
   for(let i=0;i<5;i++){
     if(dx*dx+dy*dy+dz*dz<1e-16)break
     cast(x,y,z,dx,dy,dz,radius,feet,head,false,roofTie)
     if(time>1){x+=dx;y+=dy;z+=dz;break}
     if(time>1e-8||ny)lastX=lastZ=0
     // Stop at the exact plane. A skin displacement can cross the opposite
     // face of a narrow alley or push us through a roof under an overhang.
     x+=dx*time;y+=dy*time;z+=dz*time
     if(ny&&previous&&!wasGrounded){
       // Two surveyed tiers of one facade can disagree by centimetres.
       // On an established climb, follow the new plane only if it faces
       // the same way and the lateral correction is itself unobstructed.
       const gap=radius-distance(obstacle,x,z)
       if(gap>epsilon&&gap<=.045+epsilon&&ux*previous.x+uz*previous.z>.98){
         const t=time,sign=ny,sx=ux*gap,sz=uz*gap
         cast(x,y,z,sx,0,sz,radius,feet,head,false)
         if(time>=1&&free(lots,x+sx,y,z+sz,radius,feet,head)){
           x+=sx;z+=sz;dx*=1-t;dy*=1-t;dz*=1-t
           continue
         }
         hit(t,0,sign,0)
       }
     }
     if(!ny&&wasGrounded&&s.vy<=0&&time<1){
       // Continuous flat roofs often differ by a few surveyed centimetres.
       // Only step up with free headroom for the entire vertical transfer.
       const rise=obstacle.top+feet-y
       if(rise>epsilon&&rise<=.20&&free(lots,x,y,z,radius,feet,head+rise)){
         y+=rise;dx*=1-time;dz*=1-time;dy=0;s.vy=0;lastX=lastZ=0
         continue
       }
     }
     const vn=min(0,s.vx*nx+s.vy*ny+s.vz*nz)
     if(ny===1&&!wasGrounded)s.impact=max(s.impact,-vn)
     if(!ny&&-vn>s.wallImpact){
       s.wallImpact=-vn;impactX=nx;impactZ=nz
     }
     s.vx-=nx*vn;s.vy-=ny*vn;s.vz-=nz*vn
     const dn=dx*nx+dy*ny+dz*nz
     dx=(dx-dn*nx)*(1-time);dy=(dy-dn*ny)*(1-time);dz=(dz-dn*nz)*(1-time)
     // At two simultaneous contacts, sliding on one wall can drive us
     // straight back into the other. Only their vertical intersection is
     // available then. Keep the climb/fall and sweep it for a roof or lip.
     if(nx*lastX+nz*lastZ<0&&dx*lastX+dz*lastZ< -1e-12){
       dx=dz=0
       if(s.vx*lastX+s.vz*lastZ<0)s.vx=s.vz=0
     }
     lastX=nx;lastZ=nz
   }
   // Following an uphill street can push the head into a low soffit even
   // when the original sweep passed underneath it. Keep the last valid
   // point on the grade instead of teleporting through the ceiling.
   let terrain=ground(x,z)
   if(y<terrain+feet&&!free(lots,x,terrain+feet,z,radius,feet,head)){
     const ex=x-startX,ez=z-startZ
     let lo=0,hi=1
     for(let i=0;i<12;i++){
       const t=(lo+hi)*.5,qx=startX+ex*t,qz=startZ+ez*t
       const qy=max(startY+(y-startY)*t,ground(qx,qz)+feet)
       if(free(lots,qx,qy,qz,radius,feet,head))lo=t
       else hi=t
     }
     x=startX+ex*lo;z=startZ+ez*lo;terrain=ground(x,z)
     y=max(startY+(y-startY)*lo,terrain+feet)
   }
   // A roof is support only when feet clear its top. This keeps the
   // ground valid under overhangs. Do not promote the roof of a taller
   // neighbouring tower just because a radius touches its edge.
   let floor=terrain,nearest=radius+.045,contact=null
   for(const p of lots){
     if(!close(p,x,z,radius+.045)||p.top<floor-epsilon)continue
     if(y-feet>=p.top-epsilon){
       const d=distance(p,x,z)
       if(d<radius-epsilon||(roofTie&&d<=radius+epsilon&&abs(y-feet-p.top)<epsilon))
         floor=max(floor,p.top)
     }else if(y+head>bottom(p)+epsilon){
       const d=distance(p,x,z)
       if(d>radius+.045||s.vx*ux+s.vz*uz>=.5)continue
       // At an aligned vertical seam prefer the tier at chest height.
       // Break remaining near-ties by facing normal and previous tier key.
       const same=previous&&previous.x*ux+previous.z*uz>.98
       const aligned=same&&previous.id===p.id
       const chest=y>=bottom(p)&&y<p.top
       // Sliding past a return wall must not steal an incoming catch.
       // Prefer the face that actually arrested air travel at a corner.
       const caught=s.pushOff&&!wasGrounded&&s.wallImpact>3&&d<radius+.006&&impactX*ux+impactZ*uz>.92
       const score=d-(caught?.06:0)-(chest?(aligned?.047:.002):0)-(same?.001:0)-(same&&p.key===previous.key?.0005:0)
       if(score<nearest){
         nearest=score;contact=wall(p,ux,uz,d)
       }
     }
   }
   if(y-feet<=floor+(wasGrounded?.20:.006)&&s.vy<=0){
     if(!wasGrounded)s.impact=max(s.impact,-s.vy)
     s.vy=0;s.grounded=true;y=floor+feet
   }else if(y<floor+feet)y=floor+feet
   s.wall=contact;s.floor=floor;s.x=x;s.y=y;s.z=z
   return s
 }
 // The zip line itself may fit past a corner that the rider catches.
 // Use the same side reach as contact acquisition at the end of resolve.
 function firstGrip(from,x,y,z){
   const dx=x-from.x,dy=y-from.y,dz=z-from.z,r=radius+.045
   gather(from.x+dx*.5,from.z+dz*.5,hypot(dx,dz)*.5+r+.04)
   cast(from.x,from.y,from.z,dx,dy,dz,r,feet,head,false)
   if(time>1||ny)return null
   return obstacle
 }
 function clipCamera(from,to,r=.22){
   const {x,y,z}=from,dx=to.x-x,dy=to.y-y,dz=to.z-z
   const len=hypot(dx,dz)
   gather(x+dx*.5,z+dz*.5,len*.5+r+.04)
   cast(x,y,z,dx,dy,dz,r,r,r,true)
   let t=min(1,time),onGround=false
   const above=q=>y+dy*q>=ground(x+dx*q,z+dz*q)+r
   if(!above(0)){t=0;onGround=true}
   const steps=max(1,min(64,Math.ceil(len*t)))
   for(let i=1;i<=steps;i++){
     let b=i*t/steps
     if(above(b))continue
     let a=(i-1)*t/steps
     for(let j=0;j<11;j++){
       const m=(a+b)*.5
       if(above(m))a=m;else b=m
     }
     t=a;onGround=true;break
   }
   const face=!onGround&&time<=1
   return {x:x+t*dx,y:y+t*dy,z:z+t*dz,nx:face?nx:0,ny:onGround?1:face?ny:0,nz:face?nz:0}
 }
 return {resolve,clipCamera,surface,clear,firstGrip}
}
