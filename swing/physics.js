'use strict'
// Chest-space cable solver. Metres, seconds and Y up. All mutable state is
// per rider. The caller owns the fixed clock, launches, contacts and re-hooks.
;(()=>{
 const {max,min,hypot,sqrt,atan2,sin,cos,exp}=Math
 const clamp=(v,lo,hi)=>max(lo,min(hi,v))
 const gravity=25

 function attach(s,a){
   const x=a.x-s.x,y=a.y-s.y,z=a.z-s.z,d=hypot(x,y,z)
   if(!Number.isFinite(d)||d<2)return false
   s.anchor=a
   s.kick=null
   s.length=d
   s.swingRadius=d
   s.swingTime=0
   s.wantRelease=false
   s.tension=0
   s.grounded=false
   const v=hypot(s.vx,s.vz),h=hypot(x,z)
   s.hookFx=v>.5?s.vx/v:h>.01?x/h:0
   s.hookFz=v>.5?s.vz/v:h>.01?z/h:-1
   s.hookRise=y
   return true
 }

 function release(s,boost=false){
   s.kick=null
   if(!s.anchor)return false
   // A deliberate kick is strongest coming out of the bottom of the arc.
   // Tapping a slack cable or repeatedly switching targets adds no energy.
   const v=hypot(s.vx,s.vz)
   if(boost&&s.swingTime>.24&&v>3){
      const pump=clamp((s.swingTime-.24)*4,0,1)*s.tension*clamp((s.vy+6)/13,0,1)
      // The spring unloads as the feet extend. Integrate its velocity
      // contribution over a short stroke, beginning on the release tick.
      if(pump>0)s.kick={age:0,forward:pump*clamp((50-v)*.32,0,3.2),
        up:pump*clamp((32-s.vy)*.4,0,6.2)}
   }
   s.anchor=null
   s.length=s.tension=0
   s.wantRelease=false
   return true
 }

 // Follow a circular arc tangent to the new street. The remaining
 // depth of a quarter circle is radius * (1 - sin(turn)). Blend into
 // a damped exit before that depth reaches zero. This changes yaw
 // only, with normal gravity, contact resolution and cable tension.
 function bendRate(b,s,fx,fz,v){
   const depth=b.goal-(s.x-b.x)*b.fx-(s.z-b.z)*b.fz
   const along=fx*b.fx+fz*b.fz,across=fx*b.rx+fz*b.rz
   const theta=atan2(across,along)
   const onset=clamp((theta-.84)/.57,0,1)
   const seek=atan2(along,across)-clamp(depth/max(6,v*.44),-.23,.23)
   const room=depth-b.radius*max(0,1-across)
   const enter=clamp((33-depth)/7,.4,1)*clamp(1-room*.32,.032,1)*v*(1-across)/max(.15,depth)
   const k=onset*onset*(3-2*onset)
   return b.sign*clamp((1-k)*enter+k*seek*8,-1.6,min(2.7,110/max(20,v)))
 }
 function step(s,input,dt){
   if(!(dt>0))return
   const a=s.anchor,assist=clamp(input.assist??1,0,1)
   const dive=!!input.dive,reel=!!input.reel,boost=!!input.boost
   const floor=Number.isFinite(input.floor)?input.floor:0
   let clearance=1.15+1.1+assist*(dive?.6:2.35)
   const dx=input.dx||0,dz=input.dz||0,stick=min(1,hypot(dx,dz))
   // Ease the acceleration through the apex. There is no second impulse
   // or change to the game clock. A dive immediately restores full weight.
   const u=a?0:s.autoStyle?s.autoPhase:s.trick!=null?s.trick/(s.trickSpan||.72):0
   const lift=u>0&&u<1?(s.lift||0)*4*u*(1-u):0
   let vx=s.vx,vz=s.vz,vy=s.vy-gravity*dt*(dive?(a?1.45:2.15):1-lift)
   let speed=hypot(vx,vz)
   let fx,fz
   if(speed>.2){
     fx=vx/speed;fz=vz/speed
   }else if(stick>.01){
     fx=dx/hypot(dx,dz);fz=dz/hypot(dx,dz)
   }else{
     const f=hypot(input.fx||0,input.fz||0)
     fx=f>.01?(input.fx||0)/f:s.hookFx??0
     fz=f>.01?(input.fz||0)/f:s.hookFz??-1
   }
   // On an unsteered straight run, remove small yaw errors from repeatedly
   // hooking one side. Looking around still leaves momentum untouched.
   const settle=stick<=.01&&assist>0&&(input.lookAge??1)>.65&&
     fx*input.fx+fz*input.fz>.963
   if(s.bend||stick>.01||settle){
     // Rotate existing momentum. Adding forward thrust in world X/Z here
     // would make every corner feel like braking.
     const ux=settle?input.fx:dx,uz=settle?input.fz:dz
     const delta=atan2(fx*uz-fz*ux,fx*ux+fz*uz)
     const cap=(settle?.76:(a?1.7+assist*.65:1.27+assist*.52)*stick)*dt
     const yaw=s.bend?dt*bendRate(s.bend,s,fx,fz,speed):clamp(delta*(1-exp(-(settle?3.5*assist:5.8)*dt)),-cap,cap)
     const c=cos(yaw),t=sin(yaw),x=fx*c-fz*t
     fz=fz*c+fx*t;fx=x
   }
   if(a){
     s.swingTime+=dt
     // Build speed under the line and coast through the uphill portion.
     const cruise=(boost?49:37)+(dive?5:0)
     speed+=dt*min(max(cruise-speed,0)*.78,(boost?20:10)*(.7+.3*stick))
   }else if(stick>.01){
     speed+=dt*clamp((19-speed)*.86,0,6)*stick
   }
   if(s.kick){
     if(a||dive||s.grounded||s.wall||s.zip||s.climb||s.trick!=null)s.kick=null
     else{
       const k=s.kick,t=k.age,u=min(1,t+dt/.1)
       // Integrate the stroke over this step, tapering to zero force.
       const w=u*(1+u*(1-u))-t*(1+t*(1-t))
       vy+=w*k.up
       speed+=w*k.forward
       k.age=u
       if(u>=1)s.kick=null
     }
   }
   vx=fx*speed;vz=fz*speed
   if(a){
     const x=a.x-s.x,y=a.y-s.y,z=a.z-s.z
     const d=max(.01,hypot(x,y,z))
     const nx=x/d,ny=y/d,nz=z/d
     const ahead=fx*x+fz*z,side=fx*z-fz*x
     if(a.skim&&!dive){
       // Feed the line back through the winch around the low point.
       // Keep the same load ceiling and emergency stopping distance.
       // A turn can leave the strip checked for traffic on pickup.
       const lane=a.skim>0?(fx*s.hookFx+fz*s.hookFz-.97)*40:1
       const u=clamp(min(lane,(ahead+8)/16),0,1)
       clearance-=assist*a.skim*u*u*(3-2*u)
     }
     const h=max(4,a.y-floor-clearance)
     // Predict clearance in the vertical travel plane, allowing some
     // sideways drift towards the facade. Winch down on low approaches.
     const safe=hypot(h,side*(.42+.47*assist))
     if(reel)s.swingRadius=max(6,s.swingRadius-16*dt)
     else if(a.takeIn&&!dive&&!s.winding){
       // Take up slack at less than the manual reel speed. The same
       // one-sided constraint and load cap do all the work.
       const take=clamp((s.swingTime-.02)/.18,0,1)*clamp((s.y-floor-3)*.25,0,1)
       s.swingRadius=max(6,s.swingRadius-11*a.takeIn*dt*take)
     }
     const rest=min(s.swingRadius,safe)
     const close=nx*vx+ny*vy+nz*vz
     const tangential2=max(0,vx*vx+vy*vy+vz*vz-close*close)
     const payout=clamp((s.y-floor-8)*.5,0,10)
     const target=clamp((d-rest)*1.85,-payout,reel?27:19)
     // Estimate time to the first of the two normal release limits.
     // A dive leaves on a flatter tangent than a boosted swing.
     const launchSlope=dive?.32:reel?.39:boost?.54:.465
     const curve=tangential2/d+gravity*max(0,ny)
     const crossed=(s.x-a.x)*s.hookFx+(s.z-a.z)*s.hookFz
     const along=max(6,vx*s.hookFx+vz*s.hookFz)
     const left=.5*dt+min((ahead+max(6,y*launchSlope))/max(6,speed+launchSlope*vy),
       (max(18,s.hookRise*.75)-crossed)/along)
     // Draw in briefly on the rise, then ease off before the hand
     // opens. The radial speed correction vanishes at both ends.
     const slack=clamp(1-left/.055,0,1)*clamp((vy-8)/4,0,1)
     const fraction=1-.9*slack*slack*(3-2*slack)
     const u=clamp(1-left/.18,0,1)
     const drawIn=.9*curve*.18*u*u*(1-u)*clamp((vy-3)/6,0,1)
     const needed=target+drawIn-close+tangential2*dt/(2*d)
     const peak=(100+assist*40)*clamp(s.swingTime*10+.2,.2,1)
     // An assisted steering impulse counters the transverse cable force.
     // Renormalise in the radial direction so the rope still holds.
     // Holding straight ahead still means following the avenue. Only
     // relax the cross-pull correction when actually changing course.
     // Otherwise a long flight amplifies a small sideways tug on pickup.
     const steering=s.bend?0:stick*clamp(1-(input.forward||0)+Math.abs(input.steer||0),0,1)
     const lateral=side/d*assist*(.91*steering+(2-assist)*(1-steering))
     // A low manual trick starts with a short pull against this real
     // anchor. Use the regular line direction, lateral steering and
     // load cap. Never set the rider's vertical velocity on release.
     let draw=0
     if(s.winding?.line===a&&ny>.12){
       const strength=clamp((s.time-s.winding.at+.008)*21,0,1)
       draw=min(max(0,10-vy)/ny,peak*dt*strength)
       s.swingRadius=min(s.swingRadius,d)
     }
     const response=max(.28,1-lateral*side/d)
     // Anticipate the load from gravity and centripetal acceleration.
     // Ease into it over 50 ms as the radial velocity approaches target.
     const buffer=curve*dt*(1-u)+min(0,needed)*(1-exp(-dt/.05))
     const impulse=max(draw,clamp(max(needed,buffer)/response,0,peak*dt*fraction))
     vx+=(nx+fz*lateral)*impulse
     vy+=ny*impulse
     vz+=(nz-fx*lateral)*impulse
     // The street assist works as a short compression stroke. Begin
     // absorbing the drop while there's still room to round the arc.
     let catchUp=0
     if(y>0&&assist>0){
       const gap=s.y-floor
       const spring=30.25*(clearance-gap)-8*s.vy
       // A very late catch needs the remaining stopping distance. The
       // half-step correction bounds the braking impulse by fall speed,
       // even if the rider is already inside the clearance margin.
       const down=max(0,-s.vy)
       const stop=down?down*down/(2*max(0,gap-1.45)+down*dt):0
       const brake=(stop+40)*clamp((stop-35)/30,0,1)-40
       catchUp=assist*max(0,s.vy+max(spring,brake)*dt-vy)
       vy+=catchUp
     }
     const load=clamp((impulse+catchUp)/(60*dt)+max(close,0)*.006,0,1)
     s.tension+=(load-s.tension)*(1-exp(-18*dt))
     // An oblique grab during a deep dive can leave the whole line behind
     // the rider, braking the last few metres per second to a dead hang.
     // Release with enough momentum to cross the gap to the next anchor.
     const stall=assist>0&&!reel&&s.swingTime>.81&&ahead<0&&
       vy<0&&vy> -15&&hypot(vx,vz)<10&&s.tension>.42
     if(s.swingTime>.22&&(
       (ahead< -max(6,y*launchSlope)&&vy>9)||ahead< -max(11,y*.7)||
       crossed>max(18,s.hookRise*.75)||y<2||d<5||stall||s.swingTime>3.25
     ))s.wantRelease=true
   }
   // Preserve velocity on release, with progressive drag at high speed.
   const v=hypot(vx,vz),drag=1/(1+dt*(.017+max(0,v-(boost?53:45))*.048))
   // Come out of a dive without instantly losing 21 m/s on key-up.
   if(!dive&&vy< -65)vy=min(-65,vy+dt*48)
   s.vx=vx*drag;s.vz=vz*drag;s.vy=clamp(vy,-86,54)
   s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt
   if(a)s.length=hypot(a.x-s.x,a.y-s.y,a.z-s.z)
 }
 window.SwingPhysics={attach,release,step,gravity}
})()
