'use strict'
// Ground locomotion for Kestrel. One turn of the phase clock contains two
// steps. Phase zero is the right heel strike. Local +X is right, -Z forward.
;(()=>{
const {abs,acos,asin,atan2,cos,exp,hypot,max,min,PI,sin,sqrt}=Math,TAU=2*PI
const clamp=(x,a=0,b=1)=>min(b,max(a,x))
const mix=(a,b,t)=>a+(b-a)*t
function ramp(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
// Interpolate at nonuniform times. The tangent must vanish at a reversal
// so the heels, hands and elbows never overshoot their authored extremes.
function path(rows,loop=false){
 const slopes=rows.map((p,i)=>{
   const a=rows[i-1]||(loop?rows.at(-2):null),b=rows[i+1]||(loop?rows[1]:null)
   const v=new Float64Array(p.length)
   if(a&&b)for(let k=1;k<p.length;k++){
     const l=(p[k]-a[k])/(p[0]-a[0]+(i?0:1))
     const r=(b[k]-p[k])/(b[0]-p[0]+(i===rows.length-1?1:0))
     if(l*r>0)v[k]=2*l*r/(l+r)
   }
   return v
 })
 return (t,out)=>{
   let i=0
   while(i+2<rows.length&&t>rows[i+1][0])i++
   const a=rows[i],b=rows[i+1],dt=b[0]-a[0],u=clamp((t-a[0])/dt),v=1-u
   for(let k=1;k<a.length;k++)out[k]=mix(a[k],b[k],u*u*(1+2*v))+dt*u*v*(v*slopes[i][k]-u*slopes[i+1][k])
 }
}
// Off-ground ankle travel, height above the standing ankle and absolute
// boot pitch. Push off on the ball of the foot, recover heel first, drive
// the knee, then bring the heel back underneath the body for footfall.
const walking=path([
 [0,-.34,.104,-.91],[.105,-.354,.176,-1.11],[.28,-.211,.134,-.72],
 [.47,.062,.074,-.18],[.724,.321,.074,.21],[.875,.407,.047,.34],[1,.36,.014,.25]
])
const running=path([
 [0,-.39,.104,-.97],[.115,-.533,.34,-1.51],[.246,-.518,.51,-1.79],
 [.365,-.349,.522,-1.47],[.527,.071,.411,-.53],[.679,.409,.371,.01],
 [.822,.503,.24,.19],[.92,.447,.108,.12],[1,.303,.003,.044]
])
// Upper arms, elbow fold, elbow spread, and delayed hand flick. Pass the
// hip with a long arm in a walk. Sprint from the shoulder and let the
// forearm close late, when the opposing knee has already started to rise.
const loose=path([
 [0,-.63,.37,.188,.115],[.16,-.38,.23,.126,.14],[.31,.045,.335,.098,.074],
 [.47,.339,.54,.096,-.091],[.595,.18,.62,.117,-.123],[.76,-.27,.53,.184,.013],
 [.91,-.673,.455,.207,.09],[1,-.63,.37,.188,.115]
],true)
const pump=path([
 [0,-.91,1.04,.28,.16],[.123,-.23,1.31,.21,.21],[.26,.51,1.51,.15,.095],
 [.398,1.09,1.64,.155,-.12],[.512,.72,1.81,.17,-.17],[.665,-.31,1.46,.23,-.065],
 [.805,-.85,1.06,.315,.05],[.912,-1.04,.82,.307,.118],[1,-.91,1.04,.28,.16]
],true)
const a=.438,b=.380 // femur and shin on both the fallback and fitted rig
function sole(phi){
 const q=sin(phi)
 return .087*cos(phi)+max(.063*q,-.137*q,-.19*q-.014)
}
window.SwingStride=function(deck){
 const limbs=[{},{}],out={limbs},walk=new Float64Array(5),run=new Float64Array(5)
 const feet=[-1,1].map(side=>({side,locked:false,u:1}))
 let cycle=0,clock=0,ground=false,pace=0,effort=0,speed=0,push=0,brake=0,cut=0
 let landed=1,force=0,plant=1,plantX=0,plantZ=0,carry=0
 let stopped=1,brace=1,lastX=0,lastZ=0
 let crest=false,fastCrest=false,coast=0
 let kickOff=1,pivotYaw=0,frontX=0,frontZ=0,turning=0,swap=1
 let rim=null,corner=null,blocked=false
 return function stride(s,input,dt,reset,floor,landingKick=0,lead=1,bank=0,dir){
   let h=hypot(s.vx,s.vz)
   const fresh=reset||!ground
   if(reset)clock=0
   clock+=dt
   ground=floor
   if(fresh||!s.onRoof)rim=corner=null
   if(!floor)return out
   // The guard may admit a few millimetres between blocked substeps.
   // Finish one stop instead of repeatedly restarting the walk in place.
   if(fresh||!s.onRoof||h>.83||!s.moveGoal)blocked=false
   else if((s.lipInfo||rim)&&speed>1&&s.moveGoal>1.35)blocked=true
   if(blocked)h=0
   let stepIn=0
   if(fresh){
     stopped=kickOff=1
     cycle=lead<0?.5:0
     speed=pace=h;effort=ramp(.07,.92,h);push=brake=cut=0
     for(const foot of feet)foot.locked=foot.first=false
     landed=reset||!landingKick?1:0
     // A pull-up finishes with the heel already down. Match the final
     // pose in mantle.js and count any travel since climb.js transferred
     // support (its ground clock starts at .03).
     crest=!landed&&s.onRoof&&s.roofUntil>s.time
     fastCrest=crest&&s.impact>7
     coast=h
     stepIn=crest?clamp((s.landTime||.03)-.03,0,dt):0
     force=landed||crest?0:clamp((s.impact||landingKick*32)/24,.22,1)
     plant=lead;plantX=(s.x||0)-s.vx*stepIn;plantZ=(s.z||0)-s.vz*stepIn
     carry=ramp(1,8,h)
   }else landed+=dt
   // The last step can end anywhere along the cycle. Catch on the lower
   // foot and preserve the lead instead of dragging both boots into idle.
   if(h<=.01&&speed>.01&&(landed>.35||crest)&&(effort>.16||speed>.09)&&(!s.moveGoal||s.onRoof)){
     stopped=0
     const left=feet[0],right=feet[1]
     brace=left.y<right.y?-1:1
     plant=left.f>right.f?-1:1
     for(const f of feet){
       f.stopX=f.xLocal+out.shift;f.stopF=f.f
       f.stopH=f.y;f.stopP=f.pitch
     }
   }else if(stopped<1)stopped+=dt*(h>.01?2.75:1)
   // A sideways start turns the shoulders before the hips have caught
   // up. Pivot on the heel already on the inside of the new direction.
   const bodyYaw=dir??s.yaw??0
   if(fresh)pivotYaw=bodyYaw
   if(kickOff<.45)kickOff+=dt
   if(!fresh&&speed<.01&&h>=.01&&effort<.045){
     kickOff=dt
     const side=(s.vx*cos(pivotYaw)+s.vz*sin(pivotYaw))/h
     const ahead=(s.vx*sin(pivotYaw)-s.vz*cos(pivotYaw))/h
     turning=ramp(.975,.65,ahead)
     swap=ahead<.65&&side*plant<-.65?-1:1
     plant*=swap
     frontX=lastX+.174*plant*cos(pivotYaw)+(.094*swap-.063)*sin(pivotYaw)
     frontZ=lastZ+.174*plant*sin(pivotYaw)-(.094*swap-.063)*cos(pivotYaw)
     // Start in support on the foot already ahead. A stronger push off
     // needs a shorter first stance while the arms gather momentum.
     cycle=(plant<0?.5:0)+mix(.169,.069,ramp(2.1,10,s.moveGoal||h))
     for(const f of feet){
       f.locked=f.first=f.side===plant
       f.u=0
       f.x=lastX+.174*f.side*cos(bodyYaw)+.094*swap*sin(bodyYaw)
       f.z=lastZ+.174*f.side*sin(bodyYaw)-.094*swap*cos(bodyYaw)
     }
   }
   // Match the root's damped yaw in pose.js during the first weight
   // transfer. Driving into a turn too early pushes the head off axis.
   const rot=atan2(sin(bodyYaw-pivotYaw),cos(bodyYaw-pivotYaw))
   pivotYaw+=clamp(rot*(1-exp(-39*dt)),-17*dt,17*dt)
   const accel=(h-speed)/max(.001,dt)
   speed=h
   const follow=1-exp(-20*dt)
   push=mix(push,s.push??clamp(accel/35),follow)
   brake=mix(brake,s.brake??clamp(-accel/55),follow)
   cut=mix(cut,clamp(.77*(s.cut||0)+.58*bank,-1,1),follow)
   pace=mix(pace,h,1-exp(-(h>pace?24:16)*dt))
   const checking=crest&&landed<.35&&h>.01&&h<.8&&s.moveGoal===0&&s.brake>.16
   if(!checking)effort=mix(effort,ramp(.05,.8,h),1-exp(-(h>.4?20:13)*dt))
   const v=clamp(pace,.64,17)
   const jog=ramp(2.05,4.7,v),sprint=ramp(9.8,16.6,v)
   // A feathered stick still needs a complete footfall. Split the low
   // speed between cadence and stride length, preserving their product.
   // Let the upper body relax separately as the steps get shorter.
   const goal=h>.01?s.moveGoal??h:0
   const small=ramp(.86,.73,max(goal,pace))*ramp(0,.08,min(goal,h))*ramp(.18,.92,pace/max(.1,h))
   const steps=mix(effort,1,small),shorten=small?mix(1,sqrt(min(1,h/.64)),small):1
   const ankle=mix(1,.18+.82*ramp(.085,.88,h),small),lift=.35+.65*ankle
   const strikeAngle=ankle*mix(.25,.044,jog),pushAngle=ankle*(-.91-.06*jog)
   const rate=v<2.1?.49+.36*v:1.246+.119*min(2.9,v-2.1)+.067*max(0,v-5)
   const travel=v/rate*shorten,stance=clamp(.89/travel,.116,.621)
   const length=travel*stance
   const strike=mix(.433,.351,jog)-.028*sprint
   if(crest&&fresh&&h>.32)cycle+=max(0,(length*strike-.023)/travel)+rate*stepIn
   if(!fresh)cycle=(cycle+dt*rate*steps*shorten)%1
   out.cycle=cycle
   const t=cycle*TAU,breath=sin(3.24*clock),weight=sin(clock*1.61+.18)
   const press=.5+.5*cos(2*t-mix(.44,1.02,jog))
   const step=sin(t+mix(.03,.73,jog))
   // Let the arms and chest drive the launch one beat ahead of the legs.
   const launch=ramp(1.2,5.9,goal-h)*ramp(2.1,9,goal)
   const armRun=mix(jog,1,.65*launch)
   // Start with a reach, then absorb the drop. Keep the torso a few
   // hundredths behind the planted ankle. A moving catch drives through to
   // a running step, while a stationary landing settles on a second boot.
   const opening=ramp(.153,.012,landed)
   const rolling=mix(carry,ramp(.56,7,h),ramp(.031,.168,landed))
   const chest=force*ramp(0,.084,landed)*ramp(.33,.091,landed)
   const load=crest?0:(.034+.151*force)*ramp(0,.060,landed)*ramp(.249,.065,landed)
   const catchArm=crest?ramp(.21,.013,landed):ramp(.291,.074,landed)
   const catchFoot=crest?0:ramp(mix(.40,.202,rolling),mix(.15,.065,rolling),landed)
   const hold=1-effort
   // Stay on the line of travel. Shorten the lateral transfer at speed,
   // where the support time is shorter and the feet are closer together.
   out.shift=(1-opening)*(hold*(.012+.013*weight)+effort*mix(.018,.007,jog)*step+.018*cut)+plant*.009*chest
   out.lean=out.roll=0
   const hips=out.hips=hold*.054+effort*(.10+.031*jog)*cos(t+.34+.21*jog)-.083*cut
   const tilt=out.tilt=hold*(.016+.013*weight)+effort*(.043-.018*jog)*sin(t+.15)-.055*cut
   // The hip turns with the leading leg and the chest counters. As the
   // trunk inclines this twist already lowers the leading shoulder, so let
   // the extra roll fade away. Save a deliberate bank for changes of course.
   out.twist=hold*(-.126+.044*weight)-effort*(.213+.083*jog+.035*sprint)*cos(t+.17+.43*jog)-(.158-.036*sprint)*cut
   out.bankChest=-(.206-.095*sprint)*cut-(.051-.029*jog-.024*sprint)*effort*sin(t+.35+.37*jog)+.032*weight*hold
   const aligned=h>.1&&dir!=null?ramp(.28,.984,(s.vx*sin(pivotYaw)-s.vz*cos(pivotYaw))/h):1
   out.bend=-.058+.011*breath-.025*effort-.196*jog-.267*sprint-(.285*push+.215*launch)*aligned+.177*brake-.044*press*effort
   out.bend-=.04*jog*sin(2*t-1.22)
   if(landed<.34){
     out.hips=mix(hips,(crest?-.07:.08)*plant,opening)
     out.tilt=tilt*(1-opening)
     out.bend=mix(out.bend,crest?-.31:-.22,opening)-.524*chest
     out.twist=mix(out.twist,(crest?-.34:-.18)*plant,opening)-.108*plant*chest
     out.bankChest=mix(out.bankChest,crest?.086*plant:0,opening)-.065*plant*chest
   }
   out.head=-.76*out.bend-.172*chest+.029*hold*breath-.022*effort*sin(2*t-.9)
   // The neck responds more slowly than the pelvis. Anticipate its turn
   // by a fraction of a step to keep the eyes trained ahead.
   const focus=(1-opening)*effort*(.019+.009*jog)*rate*sin(t+.174+.2*jog)
   out.gaze=clamp(-out.hips-out.twist-.43*cut+.048*hold*weight+focus,-.84,.84)
   let center=mix(-.021+.003*breath,-.013-.062*press+jog*(.005+.016*sprint-(.032+.018*sprint)*press),effort)-.041*brake-.028*push
   center=mix(center,fastCrest?-.141:crest?-.108:-.060,opening)-load
   // Press the supporting heel into the street before a standing cast.
   // Lower the hips before solving planted knees so the boots stay fixed.
   const plantCast=s.plantCast
   const coil=plantCast?ramp(0,.062,s.time-plantCast.at):0
   const pluck=plantCast?ramp(.05,.102,s.time-plantCast.at):0
   if(coil){
     const drive=plantCast.hand
     out.hips+=.157*drive*coil
     out.twist+=drive*(.35*coil-.57*pluck)
     out.bend-=.68*coil-.18*pluck
     out.bankChest+=drive*(.184*coil-.15*pluck)
     out.head+=.54*coil
     out.gaze-=drive*.125*coil
     center-=.19*coil-.177*pluck
   }
   const yaw=dir??(h>.1?atan2(s.vx,-s.vz):s.yaw||0)
   const dx=sin(yaw),dz=cos(yaw),cx=s.x||0,cz=s.z||0
   lastX=cx;lastZ=cz
   const cy=cos(out.hips),sy=sin(out.hips),ct=cos(out.tilt),st=sin(out.tilt)
   const advance=(cx-plantX)*dx-(cz-plantZ)*dz
   // Retain the last useful rim when the hands no longer have room to
   // grip it. On a corner check for a second edge along its tangent.
   // Only probe when the controller supplies a new ledge sample.
   if(rim&&hypot(cx-rim.bx,cz-rim.bz)>1.1)rim=corner=null
   if(s.onRoof&&s.lipInfo&&rim!==s.lipInfo){
     rim=s.lipInfo;corner=null
     if(deck){
       const sign=rim.x*dz+rim.z*dx>0?1:-1
       const x=sign*rim.z,z=-sign*rim.x
       const bx=rim.bx-.09*rim.x,bz=rim.bz-.09*rim.z
       let low=0,high=.96
       if(deck(bx+x*high,bz+z*high,s.floor)<s.floor-.15){
         for(let k=0;k<6;k++){
           const m=(low+high)*.5
           if(deck(bx+x*m,bz+z*m,s.floor)<s.floor-.15)high=m;else low=m
         }
         corner={x,z,bx:bx+x*low,bz:bz+z*low}
       }
     }
   }
   const edge=rim?ramp(4.6,2.3,h):0
   const nx=edge?rim.x*dz+rim.z*dx:0,nf=edge?rim.x*dx-rim.z*dz:0
   const room=edge?(rim.bx-cx)*rim.x+(rim.bz-cz)*rim.z-.014-.074*abs(nx)-max(.225*nf,-.08*nf):0
   const tx=corner?corner.x*dz+corner.z*dx:0,tf=corner?corner.x*dx-corner.z*dz:0
   const other=corner?(corner.bx-cx)*corner.x+(corner.bz-cz)*corner.z-.014-.074*abs(tx)-max(.225*tf,-.08*tf):0
   // Unload the trailing foot sooner in a cut, pivoting on the forefoot.
   const shear=jog*ramp(.25,.82,abs(s.cut||0))
   for(let i=0;i<2;i++){
     const foot=feet[i],side=foot.side,l=limbs[i]
     const u=(cycle+(i?0:.5))%1
     const wide=.094-.039*jog+.006*jog*(1-sprint)+.028*brake+.033*abs(cut)
     const entry=length*strike
     const support=u<stance,portion=u/stance
     let forward,x=side*wide,y,phi
     if(support){
       // A contact point is world-fixed. Limit the correction in a hard
       // direction change so the pelvis can rotate over the planted foot.
       forward=entry-u*travel
       if(foot.locked&&u>=foot.u){
         const wx=foot.x-cx,wz=foot.z-cz
         const follow=ramp(1,.72,portion)
         const along=foot.first?.32:.127,across=foot.first?.13:.068
         forward+=clamp(wx*dx-wz*dz-forward,-along,along)*follow
         x+=clamp(wx*dz+wz*dx-x,-across,across)*follow
         // Pivot out of a tight turn before the planted shin crosses
         // the other knee. Store the new support point for the next step.
         x=side*max(.052,x*side)
       }
       foot.x=cx+x*dz+forward*dx;foot.z=cz+x*dx-forward*dz
       phi=strikeAngle*ramp(.21,0,portion)+pushAngle*ramp(mix(.60,.54,jog)-.36*shear,1,portion)
       // Roll around the heel or forefoot instead of skating the boot.
       forward+=(phi>0?-.063:.18)*(1-cos(phi))-.087*sin(phi)
       y=sole(phi)
     }else{
       const z=(u-stance)/(1-stance)
       walking(z,walk);running(z,run)
       const reach=mix(length/.89,1,jog)
       forward=mix(walk[1],run[1],jog)*reach
       // Lower, faster recovery in a regular run. Save the high heel,
       // long knee drive and forward body angle for a true sprint.
       const relaxed=jog*(1-sprint)*(1-.64*push)
       forward-=.085*relaxed*ramp(.08,.45,z)*ramp(1,.78,z)
       y=.087+lift*mix(walk[2],run[2],jog)+(.014*sprint+.014*push-.182*relaxed)*sin(PI*z)**2
       phi=ankle*mix(walk[3],run[3],jog)
       // Match both endpoint positions *and* horizontal foot velocity.
       // Faster lanes need a shorter stance but a quicker backward sweep
       // on each side of the contact interval.
       const weight=travel*(1-stance)
       if(z<.115){
         const t=z/.115,k=(1-t)**2
         const f=entry-length+.18*(1-cos(pushAngle))-.087*sin(pushAngle)
         forward+=((f+mix(.34,.39,jog)*reach)*(1+2*t)-weight*z)*k
         y+=((sole(pushAngle)-.087-.104*lift)*(1+2*t)+(.42+.81*weight)*z)*k
       }
       if(z>.92){
         const t=(1-z)/.08,k=(1-t)**2
         const f=entry-.063*(1-cos(strikeAngle))-.087*sin(strikeAngle)
         forward+=((f-mix(.36,.303,jog)*reach)*(1+2*t)+weight*(1-z))*k
         y+=((sole(strikeAngle)-.087-lift*mix(.014,.003,jog))*(1+2*t)+weight*.47*(1-z))*k
       }
       x+=(side*(.025-.007*jog)+.024*cut)*sin(PI*z)
     }
     if(shear)y+=.055*shear*ramp(.23,.59,portion)*ramp(1.31,.84,portion)
     if(!support||h<=.01)foot.first=false
     foot.locked=support&&(steps>.35||foot.first)
     foot.u=u
     phi*=steps
     forward=mix(plant*side*.094,forward,foot.first?1:steps)
     x=mix(side*.174,x,effort)
     y=max(sole(phi),mix(.087,y,steps))
     if(kickOff<.30&&side===plant){
       // Keep the original heel fixed while the pelvis turns over it.
       // Let it peel away as soon as the other knee drives through.
       if(turning&&portion<.79){
         const fade=turning*ramp(.79,.43,portion)
         const toe=.103*ramp(.004,.023,kickOff)
         const rx=sin(pivotYaw),rz=cos(pivotYaw),wx=frontX-cx,wz=frontZ-cz
         const goalX=side*clamp(side*(wx*rz+wz*rx),.056,.242)
         const goalF=wx*rx-wz*rz+.063*cos(toe)-.087*sin(toe)
         x=mix(x,goalX,fade)
         forward=mix(forward,clamp(goalF,-.42,.41),fade)
         phi=mix(phi,toe,fade)
         y=max(sole(phi),mix(y,sole(toe),fade))
       }
       y+=.047*jog*ramp(.6,.94,portion)*ramp(1.35,.95,portion)
       y+=.027*turning*ramp(2.2,4.1,h)*ramp(.043,.087,kickOff)*ramp(.192,.132,kickOff)
     }
     if(kickOff<.135&&side!==plant){
       const t=kickOff/.135,rock=sin(PI*t),sweep=ramp(.023,.98,t)
       forward=mix(-.094*swap-.055*rock,forward,sweep)
       x=mix(side*.174,x,sweep)
       y=max(y,sole(phi)+.052*rock)
     }
     if(catchFoot){
       const loaded=side===plant
       const pivot=ramp(.101,.90,advance)
       const drive=ramp(.037,.177,landed)
       const settle=ramp(.122,.34,landed)
       const passage=ramp(.013,.135,landed)
       const unloaded=mix(-1.19,-.46,passage)
       // Faster than a sprint, land closer under the hip on the ball
       // of the boot. Roll over the toe from first contact and round
       // the stop in its backward sweep as it leaves the road.
       const fast=loaded&&s.hookCount&&!s.onRoof?ramp(18,36,coast):0
       const roll=1-clamp(1-advance/.9)**1.5
       const rock=mix(mix(.049,-1.08,pivot),mix(-.2,-1.45,roll),fast)
       const liftOff=.0375*fast*max(0,1-abs(advance-.89)/.15)**2
       const front=.208-.15*fast-clamp(advance,0,.89)+liftOff+.18*(1-cos(rock))-.087*sin(rock)
       const rear=mix(-.453,.33,drive)
       let still=loaded?.205-.055*settle:-.453+.214*ramp(0,.22,landed)
       let pitch=mix(loaded?.048*(1-settle):mix(-1.19,-.06,ramp(0,.195,landed)),loaded?rock:unloaded,rolling)
       let height=loaded?sole(pitch)+.136*max(drive,ramp(.736,1.16,advance))*rolling:
         mix(mix(.322,sole(pitch),ramp(0,.087,landed)),.322+.055*sin(PI*passage)-.174*drive,rolling)
       let width=loaded?.178:.135+.068*ramp(.013,.089,landed)
       const stationary=(1-carry)*ramp(1,.22,h)
       if(stationary){
         // In place, transfer weight to the trailing boot before the
         // lead boot gathers. Neither should slide back into idle.
         const step=loaded?ramp(.135,.30,landed):ramp(0,.126,landed)
         const plantPitch=loaded?.048*ramp(.073,0,landed):-1.19*(1-step)
         const gather=loaded?.04*sin(PI*step):(.322-sole(-1.19))*(1-step)
         still=mix(still,loaded?mix(.205,.094,step)-.087*sin(plantPitch):mix(-.453,-.094,step),stationary)
         pitch=mix(pitch,plantPitch,stationary)
         height=mix(height,sole(plantPitch)+gather,stationary)
         width=mix(width,mix(loaded?.178:.135,.174,step),stationary)
       }
       forward=mix(forward,mix(still,loaded?front:rear,rolling),catchFoot)
       x=mix(x,side*width,catchFoot)
       phi=mix(phi,pitch,catchFoot)
       y=max(sole(phi),mix(y,height,catchFoot))
     }
     if(crest&&landed<.34){
       // The mantle plants its lead foot 23 mm ahead of the body. Leave
       // that boot on deck until push-off while the other comes through.
       const loaded=side===plant
       const still=ramp(1,.1,max(h,coast)),walkOut=ramp(8,2.1,coast)
       const target=loaded?.023:mix(fastCrest?-.33:-.415,.39,walkOut*(1-still)*ramp(.006,.211,landed))
       const place=loaded?ramp(.12,.296,landed):ramp(.006,.142,landed)
       const recover=loaded?ramp(.131,.03,landed):ramp(mix(.122,.217,walkOut),mix(.005,.076,walkOut),landed)
       const transfer=mix(recover,1-place,still)
       const rest=loaded?.046*still*sin(PI*place)+.088*ramp(.55,.91,advance):.066
       const pitch=loaded?phi*(1-still):0
       const pivot=loaded?.18*(1-cos(pitch))-.087*sin(pitch)-min(.65,advance):0
       // Compensate for the residual root pitch as pose.js straightens.
       const residual=.078*exp(-39*(landed+dt))
       x=mix(x,side*.141,transfer)
       forward=mix(forward,target+pivot+residual,transfer)
       phi=mix(phi,pitch,transfer)
       y=max(sole(phi),mix(y,sole(pitch)+rest,transfer))
     }
     if(stopped<.35){
       // A short recovery step places the free boot, followed by the
       // loaded one. If movement resumes, release into the new gait.
       const loaded=side===brace
       const settle=ramp(0,.062,stopped+.63*dt)
       const place=loaded?ramp(.121,.259,stopped):ramp(0,.133,stopped)
       const blend=h>.01?ramp(.255,.075,stopped):ramp(.35,.225,stopped)
       const left=1-(loaded?settle:place)
       const pitch=foot.stopP*left
       const height=sole(pitch)+left*max(0,foot.stopH-sole(foot.stopP))+.049*sin(PI*place)
       x=mix(x,mix(foot.stopX,side*.174,place),blend)
       forward=mix(forward,mix(foot.stopF,side*plant*.094,place),blend)
       phi=mix(phi,pitch,blend)
       y=max(sole(phi),mix(y,height,blend))
     }
     if(edge){
       // Ease the swinging boot into the remaining footprint before it
       // lands. Keep the shin on its own side even on a diagonal approach.
       for(let j=0;j<(corner?2:1);j++){
         const lx=j?tx:nx,lf=j?tf:nf
         const over=lx*x+lf*forward-(j?other:room)
         if(over<=-.08)continue
         const trim=edge*(over>.08?over:(over+.08)**2/.32)
         const to=side*max(.064,side*(x-trim*lx))
         forward-=abs(lf)>.26?(trim-(x-to)*lx)/lf:trim*lf
         x=to
       }
     }
     if(pluck&&side!==plantCast.hand){
       // Lift the unloaded heel before its knee comes forward. Leave
       // the driving sole locked all the way to the last fixed step.
       phi-=.67*pluck
       forward+=.068*pluck
       y=max(y+.146*pluck,sole(phi))
     }
     foot.f=forward;foot.xLocal=x-out.shift;foot.y=y;foot.pitch=phi
     if(support||effort<.5||stopped<.35){
       const span=.105*side*ct+.035*st
       const lateral=foot.xLocal-cy*span,dist=forward-sy*span
       const top=sqrt(max(.35,.813*.813-dist*dist-lateral*lateral))
       center=min(center,top+y-.94+.035*ct-.105*side*st)
     }
     // The off arm trails the shoulder. A small lag on the left and
     // gentle clavicle sway keep the walk from looking mirror-rigid.
     // Forearm inertia and chest twist both lag the supporting ankle.
     // Begin the return before the opposite heel comes through.
     const armPhase=(u+armRun*(.038+.021*sprint))%1
     loose((1+u+(side<0?.015:-.009)+.011*weight)%1,walk);pump(armPhase,run)
     const cross=side*cut
     const swing=effort*(1+.16*push-.18*brake)
     // Drive back with the upper arm. On the way forward fold the elbow
     // and bring the fist towards the chest while the shoulder stays low.
     const drive=run[1]*(.731+.207*sprint)-(.221-.137*sprint)*ramp(0,1.06,run[1])
     const fold=run[2]+.253*ramp(.16,.71,run[1])
     l.ax=mix(-.115+.052*side+.027*breath,mix(walk[1]*.69,drive,armRun),swing)-.18*brake
     const inside=ramp(.10,.31,armPhase)*ramp(.627,.454,armPhase)
     const outside=ramp(.44,.61,armPhase)*ramp(.79,.72,armPhase)
     l.ay=side*(-.021+.073*armRun+.091*ramp(-.25,.75,l.ax)+.015*effort*(1-armRun)*sin(t-.28))
     l.ay+=side*armRun*((.093+.041*sprint)*inside-(.17+.22*max(0,-cross))*outside)
     // Clear the knee on the downstroke without flaring both elbows.
     const clear=(.021*abs(cut)+.053*sprint)*ramp(.48,.60,armPhase)*ramp(.84,.72,armPhase)
     const wing=run[3]+clear-(.153-.044*sprint)*ramp(-.22,-.82,l.ax)
     l.az=side*(mix(.161+.019*breath,mix(walk[3]*.38+.085,wing,armRun),effort)+.192*brake+.162*abs(cut)-.022*cross)
     l.elbow=mix(.273-.046*side,mix(walk[2]*.77,fold+(.576-.264*sprint)*ramp(.32,-.64,l.ax),armRun),effort)+.077*push+.119*brake
     l.wrist=effort*mix(walk[4],run[4],armRun)+.023*breath
     if(coil){
       const hand=side===plantCast.hand
       l.ax=mix(l.ax,hand?.39+.69*pluck:-1.31,coil)
       l.ay=mix(l.ay,side*(hand?.34:-.16),coil)
       l.az=mix(l.az,side*(hand?.52:.68),coil)
       l.elbow=mix(l.elbow,hand?1.76-.22*pluck:.65,coil)
     }
     if(catchArm){
       const loaded=side===plant
       const reach=crest?(loaded?-.86:.36):(loaded?-.76-.38*chest:.39+.54*chest)
       l.ax=mix(l.ax,reach,catchArm)
       l.az=mix(l.az,side*(crest?.86:loaded?.75+.19*chest:.52+.16*chest),catchArm)
       l.elbow=mix(l.elbow,crest?.86:loaded?.52+.32*chest:.48+.41*chest,catchArm)
     }
   }
   out.center=max(-.31,center)
   for(let i=0;i<2;i++){
     const f=feet[i],l=limbs[i],side=f.side
     // Remove the pelvis rotation before solving the leg. This lets the
     // chest and pelvis turn independently without pulling a planted foot.
     const px=f.xLocal*cy+f.f*sy,py=f.y-.94-out.center
     const x=ct*px+st*py-.105*side,y=-st*px+ct*py+.035,z=f.f*cy-f.xLocal*sy
     // Release the toe first. Turning an entire planted foot to clear
     // the knee skates the sole sideways during the push through it.
     const q=l.thighYaw=-out.hips-side*(.09-.064*jog+.101*jog*ramp(.20,.38,f.y))
     const lateral=x*cos(q)+z*sin(q),forward=z*cos(q)-x*sin(q)
     const knee=l.knee=acos(clamp((x*x+y*y+z*z-a*a-b*b)/(2*a*b),-.886,.987))
     const leg=a+b*cos(knee)
     const spread=l.spread=asin(clamp(side*lateral/max(.19,leg),-.39,.58))
     const hip=l.hip=atan2(forward,-y)+atan2(b*sin(knee),leg*cos(spread))
     l.pitch=f.pitch;l.planted=ramp(.37,.184,f.y)
     l.toe=clamp(f.pitch-hip+knee,-.84,.88)
     l.heel=clamp(-out.tilt-side*spread*cos(hip-knee),-.32,.32)
     l.footYaw=-side*(.043+.038*hold)
   }
   return out
 }
}
})()
