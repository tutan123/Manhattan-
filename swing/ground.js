'use strict'
// Horizontal travel while supported. The collision pass owns walls and
// step heights. Keep the same downward probe as the rest of the solver.
;(()=>{
 const {abs,atan2,cos,exp,hypot,max,min,sin,sqrt}=Math
 const sat=n=>min(1,max(0,n))

 // Axes have already passed through the controller dead zone. Give
 // walking the first half of the stick, then roll smoothly into a run.
 function pace(m,walk,boost){
   const t=sat(2*m-1)
   return 4.2*(walk?min(m,.5):m)+(walk?0:boost?12.8:5.8)*t*t*(3-2*t)
 }

 window.SwingGround=function(){
   return function ground(s,input,dt){
     if(!(dt>0))return
     let x=input.dx||0,z=input.dz||0
     const stick=hypot(x,z)
     let goal=pace(min(1,stick),input.walk,input.boost)
     if(stick>0){x/=stick;z/=stick}
     // A foot pushing straight into a wall cannot accelerate. Preserve
     // the requested tangent rather than winding up a lean into the wall.
     if(s.wall){
       const inward=min(0,x*s.wall.x+z*s.wall.z)
       if(inward<0){
         x-=inward*s.wall.x;z-=inward*s.wall.z
         const tangent=hypot(x,z)
         if(tangent>1e-5){goal*=tangent;x/=tangent;z/=tangent}
         else goal=0
       }
     }
     const v=hypot(s.vx,s.vz)
     s.moveGoal=goal
     s.moveYaw=goal?atan2(x,-z):v?atan2(s.vx,-s.vz):s.yaw||0

     // A turn rolls the heading around the planted foot. Carry speed
     // through a shallow bend, check it on a cut, and plant to reverse.
     let turn=0,request=goal
     if(v>0){
       const fx=s.vx/v,fz=s.vz/v
       const dot=fx*x+fz*z
       if(!goal||dot<-.55){
         x=fx;z=fz;request=0
       }else{
         const error=atan2(fx*z-fz*x,dot)
         const limit=dt*(18-.53*min(v,17))
         turn=max(-limit,min(limit,error*(1-exp(-28*dt))))
         if(abs(error)<.001)turn=error
         else{
           const c=cos(turn),d=sin(turn)
           x=c*fx-d*fz;z=d*fx+c*fz
         }
         request*=1-.45*(1-dot)
       }
     }
     // A finite stop avoids the sliding tail of an exponential decay.
     // Taper acceleration over the last fraction of each speed change.
     const change=request-v
     const thrust=14+26*sat((goal-2.1)/7.9)+12*sat((goal-10)/7)
     // Reversing drives the foot down harder than simply letting go.
     const plant=goal>0&&!request
     const decel=(29+7.1*v+6*max(0,v-17))*(plant?1.52:1)
     const limit=change>0?thrust:decel
     const dv=dt*min(limit,sqrt(40*limit*abs(change)))
     const speed=abs(change)<=dv?request:v+(change>0?dv:-dv)
     s.vx=x*speed;s.vz=z*speed;s.vy=-3
     s.x+=s.vx*dt;s.z+=s.vz*dt;s.y+=s.vy*dt

     // Frame-rate independent pose cues. Positive cut means right.
     // A landing must not inherit effort from the previous takeoff.
     if(s.landTime<=dt)s.push=s.brake=s.cut=0
     const a=(speed-v)/dt
     const weight=1-exp(-dt*22)
     s.push=(s.push||0)*(1-weight)+weight*sat(a/34)
     s.brake=(s.brake||0)*(1-weight)+weight*sat(-a/58)
     s.cut=(s.cut||0)*(1-weight)+weight*max(-1,min(1,turn*v/(dt*93)))
   }
 }
})()
