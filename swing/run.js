'use strict'
;(()=>{
if(!window.isSwing)return
if(typeof module==='object'&&module.exports){
 require('./overhang.js');require('./climb.js');require('./wallpose.js');require('./mantle.js');require('./clearance.js')
}
const {sin,cos,min,max,hypot,atan2,exp}=Math,clamp=(v,a,b)=>max(a,min(b,v)),angle=t=>atan2(sin(t),cos(t))
const spots={fifth:[-462.5,-4999.275,3.07907,43],midtown:[-347,-3133,-.063,24],empire:[-409.51,-3131.66,2.4,0,336.40],times:[-1000.85,-4133,-.055,31],street:[-447.985,-4950.086,3.07907,1.15]}
const practice={wall:[-451.82,-4964.5,1.5063,1.15],roof:[-441.08,-4974.75,-1.6353,1.15],
 alley:[-394.5922,-5068.0464,-.061703,1.15],
 lights:[-990.90454,-4166.68675,1.50805,1.15],
 glass:[-432.57383,-4677.22841,1.6335429,1.15]}
const starts={...spots,...practice}
function origin(place){
 if(typeof place==='string'&&Object.hasOwn(starts,place))return starts[place]
 if(place&&Number.isFinite(place.x)&&Number.isFinite(place.z))return {
   x:place.x,z:place.z,y:place.y,floor:place.floor,yaw:place.yaw,pitch:place.pitch,
   grounded:!!place.grounded,onRoof:!!place.onRoof
 }
 return null
}
let start,city
window.swingBoot=(k,nav,where=location.hash.split('/')[1])=>{
 start=origin(where)||spots.fifth
 city=SwingCity(k)
 // A link defines a city load centre. In-place switches keep the current
 // navigator, camera and input until the model and collision index are ready.
 if(Array.isArray(start)){
   const [x,z,yaw,h,Y]=start
   nav.fly(x,z,Y??city.ground(x,z)+h,yaw,-.12,68)
 }
 return city.ready
}
window.swingStart=async(k,nav,preflight=false,where)=>{
 await city.ready
 if(where!=null)start=origin(where)||start
 const hit=SwingHit(city),aim=SwingAim(city),body=SwingBody(k),cam=SwingCamera(k,hit)
 const groundMove=SwingGround(),climb=SwingClimb(city,hit),pose=SwingPose(body,climb.deck)
 const clearance=SwingClearance(body,city,hit)
 // Decode the short cues in parallel with the suit. Neither the scene
 // nor the input listeners change until the model has finished loading.
 const audio=SwingAudio(k)
 const fit=location.search.includes('basicRig')?null:await SwingSkin(k,body).catch(console.warn)
 const integrated=!!k.kestrel
 let parked=false
 const scene=k.scene,phys=SwingPhysics,fx=SwingEffects(k),hud=SwingHUD(k)
 const wrist=new k.T.Vector3(),s={},input={assist:1,lookAge:2,pad:false,hidden:false}
 const el=k.renderer.domElement,keys=new Set(),prev={},step=1/120
 let acc=0,left=false,right=false,jump=false,flip=false,zip=false,held=false,cool=0,retry=0,arm=1,zipAim=null,scan=0
 let lastButtons=[],snap=true,abandoned=false,bufferedFlip=null,shownLine=null,lower=false,ignoreDrop=false
 let driftX=0,driftY=0
 const projected={},probe={},from={}
 // Plan the takeoff when we catch the line. The legs need to lead the
 // rotation before the line comes off. Vary the sequence across hands.
 const sequence=[0,1,3,2,1,0,3,1,2,3,0,2]
 const flights=['back','twist','front','flare']
 scene.add(body.root)
 const api=window.swing={s,input,frame,reset,city,cam,body,hit,aim,pose,fx,spots,practice,climb,fit,park,resume,clear,get parked(){return parked}}
 const style=document.createElement('style')
 style.textContent='#hud,#dot,#dock,#pad,#alt,#hint,#ride,#reticle,#help,#crosshair,#drive-help{display:none!important}'
 document.head.append(style)

 function reset(place){
   if(parked)return
   if(place!=null)start=origin(place)||start
   const here=!Array.isArray(start)
   const [x,z,yaw,h,Y]=here?[start.x,start.z,Number.isFinite(start.yaw)?start.yaw:0,1.15]:start
   const ground=start===practice.roof?city.roof(x,z):city.ground(x,z)
   const floor=here&&Number.isFinite(start.floor)?start.floor:Y?Y-1.15:ground
   const y=here?start.grounded||!Number.isFinite(start.y)?floor+1.15:start.y:Y??ground+h
   const pitch=here&&Number.isFinite(start.pitch)?clamp(start.pitch,-1.25,1.17):Y?-.27:-.09
   for(const key of Object.keys(s))delete s[key]
   Object.assign(s,{x,z,y,vx:0,vy:0,vz:0,yaw,time:0,side:1,anchor:null,zip:null,trick:null,length:0,grounded:here?start.grounded:!!Y||start===spots.street,floor,wall:null,tension:0,landTime:8,launchTime:8,impact:0,swingTime:0,waiting:true})
   Object.assign(input,{yaw,pitch,lookAge:2,fx:sin(yaw),fz:-cos(yaw),dx:0,dz:0})
   driftX=driftY=0
   acc=cool=retry=scan=0;zipAim=null;arm=1;abandoned=held=jump=flip=zip=left=right=false
   s.hookCount=0;s.autoStyle=null;s.autoPhase=0;s.lift=0
   s.climb=s.mantle=null;s.offUntil=s.roofUntil=0;s.wallRun=false
   s.grounded=s.grounded||Object.values(practice).includes(start)
   s.alleyStart=start===practice.alley
   s.onRoof=s.grounded&&(ground<s.floor-.45||here&&start.onRoof)||start===practice.roof
   s.nearWall=false;s.swingLatch=false;lower=ignoreDrop=false
   s.nextLine=null;s.previewAt=s.catchWeight=s.plunge=s.freeAge=0;bufferedFlip=null
   s.tight=s.probeAt=s.guardUntil=0
   keys.clear();pose.reset();fx.reset();cam.reset();snap=true;shownLine=null;k.shadowDirty=true
 }
 function clear(){
   driftX=driftY=0
   abandoned=true;s.winding=null;s.plantCast=null;bufferedFlip=null;keys.clear()
   left=right=jump=flip=zip=lower=ignoreDrop=false
 }
 // Keep one warmed rig across mode changes. No event handlers, drawables,
 // live cable or camera effects from this mode should affect normal play.
 function clearModeInput(){
   clear();held=false;lastButtons=[]
   Object.assign(input,{dx:0,dz:0,steer:0,forward:0,dive:false,boost:false,reel:false,
     swing:false,zipHeld:false,walk:false,locked:false,pad:false})
 }
 function park(){
   if(parked)return
   parked=true
   clearModeInput()
   body.root.visible=false
   body.root.removeFromParent()
   style.remove?.()
   hud.park?.(true);fx.park?.(true);audio.park?.(true)
   cam.reset()
   k.lens?.swingFlow?.value?.set(.5,.5,0)
   k.shadowDirty=true
 }
 function resume(where){
   if(parked){
     parked=false
     scene.add(body.root)
     document.head.append(style)
     hud.park?.(false);fx.park?.(false);audio.park?.(false)
   }
   preflight=false
   clearModeInput()
   reset(where)
   frame(1/60,true)
   hud.reset?.()
   return api
 }
 const no=()=>parked||preflight||k.menu?.open||k.directory?.open||k.photo?.active||
   integrated&&(!k.kestrel.active||k.kestrel.busy||window.CityHome?.open||k.arrival?.active||k.driveHelp?.open||document.hidden)
 const on=(n,fn)=>window.addEventListener(n,e=>{if(!parked)fn(e)},true)
 const block=e=>{e.stopImmediatePropagation();e.preventDefault()}
 const controls=new Set('KeyW KeyA KeyS KeyD KeyR KeyE KeyF KeyV KeyB KeyT KeyG KeyU KeyC KeyH KeyQ KeyP KeyZ Space ShiftLeft ShiftRight ControlLeft ControlRight ArrowUp ArrowDown ArrowLeft ArrowRight Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0'.split(' '))
 if(integrated)for(const code of ['KeyG','KeyU','KeyH'])controls.delete(code)
 on('keydown',e=>{
   if(no()||!controls.has(e.code)||e.altKey||e.metaKey||e.ctrlKey&&e.code==='KeyR')return
   block(e);if(e.repeat||!e.isTrusted&&e.code!=='KeyH')return
   input.pad=false;keys.add(e.code);audio.unlock()
   if(e.code==='Space')jump=true
   if(e.code==='ShiftLeft'||e.code==='ShiftRight')lower=true
   if(e.code==='KeyE'){
     // Save a quick key chord even if both keys come up before the next draw.
     flip={x:Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')),
       reverse:keys.has('KeyS')||keys.has('ArrowDown')}
   }
   if(e.code==='KeyR')reset()
   if(e.code==='KeyH'){
     input.hidden=!input.hidden
     const map=document.getElementById?.('minimap')
     if(map)map.style.visibility=input.hidden?'hidden':''
   }
   if(e.code.startsWith('Digit')){
     const spot=Object.keys(starts)[(Number(e.code.slice(-1))||10)-1]
     // Give the host a chance to stage its destination tiles under cover.
     if(integrated){clear();k.kestrel.enter(spot)}
     else reset(spot)
   }
 })
 on('keyup',e=>{keys.delete(e.code);if(!no()&&controls.has(e.code))block(e)})
 on('blur',clear)
 on('contextmenu',e=>{if(!no())block(e)})

 on('mousedown',e=>{
   if(no()||e.target!==el&&!document.pointerLockElement)return
   input.pad=false
   if(e.button===0)left=true
   if(e.button===2){right=true;zip=true}
   if(!document.pointerLockElement)el.requestPointerLock?.()?.catch?.(()=>{})
   audio.unlock()
 })
 on('mouseup',e=>{if(!e.button)left=false;if(e.button===2)right=false})
 on('mousemove',e=>{
   if(no()||!document.pointerLockElement&&!left&&!right)return
   e.stopImmediatePropagation()
   if(!e.movementX&&!e.movementY)return
   // Apply every pixel to the view. Do not drop a bank or switch catch
   // timing for a wobble under the finger holding the swing button.
   driftX+=e.movementX;driftY+=e.movementY
   if(!left||right||s.grounded||s.climb||s.mantle||s.zip||s.wall||input.lookAge<.29||hypot(driftX,driftY)>=2.65){
     input.lookAge=driftX=driftY=0
   }
   input.pad=false;input.yaw+=e.movementX*.00245;input.pitch=clamp(input.pitch-e.movementY*.00225,-1.25,1.17)
 })
 document.addEventListener('pointerlockchange',()=>{if(!parked&&!document.pointerLockElement)clear()})
 if(integrated)document.addEventListener('visibilitychange',()=>{if(!parked&&document.hidden)clear()})
 // Only the standalone player reads the hardware directly. Manhattan's
 // controller service handles calibration, held buttons, UI focus and taps
 // that begin and end between simulation frames.
 const padButtons=new Array(8).fill(false)
 function sample(dt){
   if(driftX||driftY){const k=exp(-dt*5);driftX*=k;driftY*=k}
   input.lookAge+=dt;input.locked=!!document.pointerLockElement
   let now=padButtons,rx=0,ry=0,lx=0,ly=0
   const service=k.kestrelPad
   if(integrated){
     if(service?.connected){
       rx=service.rx;ry=service.ry;lx=service.lx;ly=service.ly
       for(let i=0;i<8;i++)now[i]=service.down(i)
     }else now.fill(false)
     input.pad=!!service?.active
   }else{
     const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected),buttons=pad?.buttons||[]
     now=buttons.map(b=>b.pressed||b.value>.25)
     const axis=i=>{const a=pad?.axes[i]||0;return Math.sign(a)*max(0,(Math.abs(a)-.16)/.84)}
     rx=axis(2);ry=axis(3);lx=axis(0);ly=axis(1)
     if(rx||ry||lx||ly||now.some(Boolean))input.pad=true
   }
   const edge=i=>integrated?service?.connected&&service.take(i):now[i]&&!lastButtons[i]
   if(rx||ry){input.lookAge=0;input.yaw+=rx*dt*3.1;input.pitch=clamp(input.pitch-ry*dt*2.6,-1.25,1.17)}
   if(edge(3))reset()
   if(edge(0))jump=true
   if(edge(1))lower=true
   if(edge(2))flip=true
   if(edge(6))zip=true
   if(!integrated)lastButtons=now

   const key=(a,b)=>+(keys.has(a)||keys.has(b))
   const x=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')+lx,z=key('KeyW','ArrowUp')-key('KeyS','ArrowDown')-ly
   const face=s.climb||s.mantle
   s.alley=climb.alley(s,input)
   const leaving=s.departAt!=null&&s.time-s.departAt<.71&&!face&&!s.grounded
   if(leaving&&input.lookAge<dt+.001)s.departAt=null
   if(s.alley){
     const cap=dt*(face?3.65:6)
     input.yaw+=clamp(angle(s.alley.yaw-input.yaw)*(1-exp(-dt*9)),-cap,cap)
     input.pitch+=(-.038-input.pitch)*(1-exp(-dt*1.8))
   }else if(leaving&&s.departAt!=null){
     // Keep the street in view around a wall kick. A small look input
     // cancels the tracking arc without changing the launch momentum.
     const u=clamp((s.time-s.departAt)/.71,0,1)
     input.yaw=s.departYaw+s.departTurn*u*u*(3-2*u)
   }else if(face?.down&&!face.manual){
     if(input.lookAge<=dt+.001)face.manual=true
     else{
       const u=clamp(face.age/.992,0,1)
       input.yaw=face.yaw+face.turn*u*u*(3-2*u)
       input.pitch+=(-.16-input.pitch)*(1-exp(-dt*4))
     }
   }else if(input.lookAge>(face?.46:1)&&!s.waiting){
    if(face){
      const flank=face.bridge?0:(face.run||0)*atan2((face.along||0)*.81,5+Math.abs(face.up||0)*.65)
      const cap=dt*(2.6+1.28*Math.abs(flank))
      input.yaw+=clamp(angle(atan2(-face.x,face.z)+flank-input.yaw)*(1-exp(-dt*6.8)),-cap,cap)*clamp((input.lookAge-.46)/.34,0,1)
    }
    else if(s.bend&&!s.grounded&&x*s.bend.sign>=0&&Math.abs(z)<.18){
      // Ease into a three-quarter view of the rider while turning, then
      // catch up with the new heading after the stick returns to centre.
      const b=s.bend,heading=atan2(s.vx,-s.vz),start=atan2(b.fx,-b.fz)
      const turn=angle(heading-start),u=clamp((s.time-b.at-.13)/.56,0,1)
      const target=x?start+turn*.47*u*u*(3-2*u):heading
      const delta=angle(target-input.yaw)
      const w=x?6.9:5.3,k=exp(-w*dt),t=b.pan-w*delta
      input.yaw+=delta+(t*dt-delta)*k
      b.pan=(b.pan-w*t*dt)*k
    }
    else if(!s.grounded&&hypot(s.vx,s.vz)>8&&!x&&z>=0)input.yaw+=angle(atan2(s.vx,-s.vz)-input.yaw)*(1-exp(-dt*2.2))
    input.pitch+=(-.038-input.pitch)*(1-exp(-dt*1.8))
   }
   const steerYaw=s.alley&&!face&&s.pushOff?s.pushOff.from+s.pushOff.turn:
     leaving&&s.departAt!=null?s.departYaw+s.departTurn:input.yaw
   const fx=input.fx=sin(steerYaw),fz=input.fz=-cos(steerYaw),r=max(1,hypot(x,z))
   input.dx=(z*fx-x*fz)/r;input.dz=(z*fz+x*fx)/r
   const dropHeld=!!(key('ShiftLeft','ShiftRight')||now[1])
   if(!dropHeld)ignoreDrop=false
   input.dive=dropHeld&&!ignoreDrop
   input.boost=!!(keys.has('KeyQ')||now[4]);input.reel=!!(keys.has('KeyF')||now[5])
   input.zipHeld=!!(right||now[6])
   input.steer=x;input.forward=z;input.walk=keys.has('KeyC')
   if(!left&&!now[7])s.swingLatch=false
   input.swing=!!(left||now[7])&&!s.swingLatch
   if(input.swing!==held){
     cool=retry=0;held=input.swing
     if(held)s.holdAt=s.time
     if(held&&s.grounded&&!s.wall&&!s.zip&&!s.climb&&!s.mantle&&!zip&&!flip&&!jump&&!input.dive&&
        !x&&!z&&s.landTime>.26&&hypot(s.vx,s.vz)<.55){
       // Only a still, planted start needs to load up. Look ahead with the
       // actual takeoff velocity so the right shoulder leads the push.
       const sight=pickLine({...s,vx:20*input.fx,vz:20*input.fz,vy:19})
       s.plantCast={at:s.time,hand:sight?.side||arm}
     }
     if(!held){
       if(s.plantCast&&s.grounded&&!abandoned&&!jump&&!zip&&!flip&&!input.dive)launch(true)
       s.plantCast=null
       // A quick tap and release still requests the turn. Don't add a
       // second pump on the same tick or force a late low-altitude hold.
       if(s.winding&&s.winding.line===s.anchor&&!jump&&!zip&&!input.dive&&!flip&&!s.wall&&!s.grounded)
         flip=s.winding
       s.winding=null
       const line=s.anchor
       if(phys.release(s,!abandoned&&!flip&&!jump&&!zip&&!input.dive)&&s.kick)followRelease(line)
     }
   }
   abandoned=false
 }
 function launch(cast=held){
   const w=s.wall,sp=hypot(s.vx,s.vz)
   s.kickAt=cast&&s.grounded&&!w?s.time:null
   s.plantCast=null
   if(w){
     s.vx+=w.x*14;s.vz+=w.z*14;s.vy=18
   }else if(cast){
     const r=max(20,sp)
     s.vx=input.fx*r;s.vz=input.fz*r;s.vy=19
   }else{
     // Keep the momentum of the last footfall. An idle jump should
     // not launch the runner forward or redirect a strafing stride.
     if(sp<.3){s.vx=3*input.dx;s.vz=3*input.dz}
     s.vy=sp<.3?10.5:13
   }
   s.wall=null;s.grounded=false;s.launchTime=0;s.trick=null;s.airKick=true
 }
 // Test the actual moving, oriented traffic boxes. Start a vault before
 // reaching the bumper and let the roof support the next footfall.
 let support=0,vault=0
 function traffic(x,z,fx,fz,l,r,speed,base,kind){
   if(kind==='cycle'||!Number.isFinite(base)||base>s.y+.45)return
   const h=kind==='bus'||kind==='trailer'?3.37:l>2.74?2.33:l>2.36?1.67:1.44
   const along=(s.x-x)*fx+(s.z-z)*fz,across=(s.z-z)*fx-(s.x-x)*fz
   const a=Math.abs(along),b=Math.abs(across)
   if(a<l+.1&&b<r+.09){
     const end=clamp((a/l-.45)*2,0,1)
     support=max(support,base+h-(h<2?.54*end:0))
   }
   if(!s.grounded||s.y-1.15>base+h-.34||hypot(s.vx,s.vz)<3||input.dive)return
   const t=h>2?.31:.24
   const u=along+(s.vx*fx+s.vz*fz-speed)*t,v=across+(s.vz*fx-s.vx*fz)*t
   if(Math.abs(u)<l+.28&&Math.abs(v)<r+.18&&Math.abs(u)+Math.abs(v)<a+b+.01)
     vault=max(vault,h)
 }
 // On a long, descending handoff, pay out a little more line only
 // when free fall would take us through street level before the anchor.
 // Check moving traffic at the low point once per eligible catch.
 function streetMargin(a){
   if(s.hookCount<4||a.takeIn||input.assist<.99||input.lookAge<.45||input.boost||input.reel||
      input.forward<0||Math.abs(input.steer)>.2||s.vy>=0)return
   const speed=hypot(s.vx,s.vz),room=s.y-input.floor
   if(speed<30||room<=14||a.y-s.y<12)return
   const fx=s.hookFx,fz=s.hookFz,lead=(a.x-s.x)*fx+(a.z-s.z)*fz
   const t=lead/speed,fall=t*(phys.gravity*.5*t-s.vy)-room
   if(t<=0||t>1.5||fall<=3)return
   let extra=1.1*min(1,(fall-3)/6)*min(1,(room-14)*.5)
   const x=s.x+fx*lead,z=s.z+fz*lead
   k.world?.motion?.v?.nearCars?.(x,z,21+20*t,(u,v,dx,dz,l,r,pace,base,kind)=>{
     if(kind==='cycle'||base>s.y)return
     const px=u-x+dx*pace*t,pz=v-z+dz*pace*t,cross=Math.abs(dx*fz-dz*fx)
     if(Math.abs(px*fx+pz*fz)>16+l+pace*.5||
        Math.abs(px*fz-pz*fx)>2.4+r+(l+pace*.5)*cross)return
     // A coach or box truck needs more than the usual street margin.
     const tall=kind==='bus'||kind==='trailer'||l>3.3
     extra=min(extra,tall?-.9:l>2.74?0:.8)
   })
   a.skim=extra
 }
 function vehicles(was){
   if(s.y-input.floor>6||s.wall)return
   const cars=k.world?.motion?.v,own=integrated&&k.parkedCar
   if(!cars?.nearCars&&!own)return
   support=-Infinity;vault=0
   cars?.nearCars?.(s.x,s.z,7,traffic)
   // The player's parked vehicle remains in the scene but is separate
   // from the traffic index. Vault it just like a parked street vehicle.
   if(own?.parked&&Math.abs(own.x-s.x)<7&&Math.abs(own.z-s.z)<7)
     traffic(own.x,own.z,own.fx,own.fz,own.halfLength,own.halfWidth,0,own.y,'parked')
   if(support>s.floor){
     s.floor=support
     if(s.y<=support+1.15+(was?.18:0)&&s.vy<=0){
       if(!was)s.impact=max(s.impact,-s.vy)
       s.grounded=true;s.vy=0;s.y=support+1.15
     }
   }
   if(vault&&s.grounded&&!s.anchor&&!s.zip&&!held){
     s.vy=Math.sqrt(50*(vault+.62));s.grounded=false;s.launchTime=0;s.vault=.66
   }
 }
 function endFlight(){
   s.autoStyle=null;s.autoPhase=0;s.lift=0;s.carryDown=0;s.freeTurn=false;bufferedFlip=null
   s.previewAt=s.catchWeight=0;s.nextLine=null
 }
 // A hard bank can put the rider's extended limbs directly into a facade.
 // Look 300 ms ahead along a copy of the free solver. Draw the limbs in
 // before contact without redirecting the player or moving the anchor.
 function watchCorner(){
   const trick=!!s.autoStyle||s.trick!=null
   const wind=trick&&hypot(s.vx,s.vz)>9
   const lateral=wind?Math.abs(s.vx*input.dz-s.vz*input.dx):0
   if(wind&&s.time>=s.probeAt&&(lateral>4||Math.abs(input.steer)>.1||input.lookAge<.65||s.tight>.05)){
     s.probeAt=s.time+.075
     probe.x=s.x;probe.y=s.y;probe.z=s.z
     probe.vx=s.vx;probe.vy=s.vy;probe.vz=s.vz
     probe.autoStyle=s.autoStyle;probe.lift=s.lift
     probe.trick=s.trick;probe.trickSpan=s.trickSpan
     probe.autoPhase=s.autoPhase;probe.bend=s.bend
     let remaining=s.autoStyle?s.airSpan*(1-s.autoPhase):s.trickSpan-s.trick
     for(let j=0;j<4&&remaining>0;j++){
       from.x=probe.x;from.y=probe.y;from.z=probe.z
       for(let n=0;n<3&&remaining>0;n++){
         const dt=min(.025,remaining)
         if(probe.autoStyle)probe.autoPhase+=dt/s.airSpan
         else probe.trick+=dt
         phys.step(probe,input,dt);remaining-=dt
       }
       const p=hit.clipCamera(from,probe,1.25)
       if(hypot(p.x-probe.x,p.y-probe.y,p.z-probe.z)>.001){
         s.guardUntil=s.time+.17
         break
       }
     }
   }
   if(!trick)s.guardUntil=0
   s.tight=clamp(s.tight+(s.time<s.guardUntil?6.8:-5)*step,0,1)
 }
 // Preview and actual catch use the same approach. Only a completed
 // automatic flight can hand its previous swing time to targeting.
 function pickLine(actor,chain=!!s.autoStyle){
   const b=s.bend
   const sight=b?{...input,fx:b.rx,fz:b.rz}:input
   return aim.pick(actor,sight,arm,false,chain&&s.trick==null?s.swingTime:0)
 }
 // Predict the side of the pickup, not just the opposite of the last
 // wrist. A corner or a set-back facade can mean two right grabs in a row.
 // The real catch still checks visibility from its actual position.
 // The aim solver reserves an anchor while its range is still closing.
 // An automatic chain can spend almost a second on a ballistic path
 // before taking any weight. Keep that time for the fall, then lead
 // the first load by the travel of the cast and a shoulder extension.
 const trial={}
 function reachDelay(p,a){
   if(!a||a.takeIn||input.reel||input.boost||input.dive||s.tight||input.assist<.96||
      p.y-input.floor<12||p.vy< -19||hypot(p.vx,p.vz)<19)return 0
   trial.x=p.x;trial.y=p.y;trial.z=p.z;trial.vx=p.vx;trial.vy=p.vy;trial.vz=p.vz
   trial.bend=s.bend
   if(!phys.attach(trial,a))return 0
   const interval=1/30
   for(let j=0;j<29;j++){
     const vy=trial.vy
     phys.step(trial,input,interval)
     if(trial.vy>vy+(3-phys.gravity)*interval||trial.wantRelease)break
   }
   const slack=clamp((trial.swingTime-.688)/.222,0,1)
   return .474*slack*slack*(3-2*slack)
 }
 function anticipate(left){
   const free=!s.anchor&&!s.zip&&!s.wall&&!s.grounded&&!s.autoStyle&&s.trick==null
   s.freeAge=free?s.freeAge+step:0
   const clear=clamp((s.y-s.floor-6+min(0,s.vy)*.3)/18,0,1)
   const falling=free?clamp((s.freeAge-.26)/.62,0,1)*clamp((3-s.vy)/10,0,1)*clear:0
   s.plunge=falling*falling*(3-2*falling)
   const drop=free&&s.vy< -24&&s.freeAge>.36
   if(!held||input.dive||s.anchor||s.zip||s.wall||s.grounded||!drop&&(left>.41||left<=0)){
     s.nextLine=null;s.previewAt=s.catchWeight=0
     return
   }
   // Over a long drop the recovery starts when a building first comes
   // into reach downrange. The retry timer must not delay a real pickup.
   if(drop)left=.38
   if(s.time>=s.previewAt){
     // At the end of the arc the lift profile goes back to zero. Estimate
     // its integral over the remaining segment to lead a falling target.
     const span=drop?0:s.autoStyle?s.airSpan:s.trickSpan
     const u=span?clamp(left/span,0,1):0
     const g=phys.gravity*(1-s.lift*u*(2-4*u/3))
     const displacementG=phys.gravity*(1-s.lift*u*(8/3-2*u))
     projected.x=s.x+s.vx*left;projected.z=s.z+s.vz*left
     projected.y=s.y+left*max(-65,s.vy-.5*displacementG*left)
     projected.vx=s.vx;projected.vz=s.vz;projected.vy=max(-65,s.vy-g*left)
     s.nextLine=pickLine(projected)
     s.reachDelay=s.autoStyle?reachDelay(projected,s.nextLine):0
     s.previewAt=s.time+(drop?.095:.173)
   }
   if(drop){
     s.catchWeight=clamp(s.catchWeight+step*(s.nextLine?2.22:-5),0,1)
     return
   }
   const reach=clamp(1-left/.315,0,1)
   s.catchWeight=s.nextLine?reach*reach*(3-2*reach):0
 }
 // Use the same choice for the windup and the real takeoff. Only the
 // latter advances the scissor sequence.
 function aerial(vy,airtime){
   const cartwheel=s.pattern===3&&(input.boost||Math.abs(input.steer)>.45||vy>15&&s.lastScissor==='flare')
   if(airtime<.87)return 'flare'
   if(cartwheel)return 'roll'
   // Only a steep pull with space above it can carry a wheel from
   // the split. A broad, two-handed pull can open into a free rise.
   if(s.pattern===3&&s.pull?.anchor?.takeIn>.54&&s.swingTime<1.12&&vy>16&&airtime>1.08)return 'risingTurn'
   if(!input.boost&&s.pattern===0&&s.hookCount%12===6)return 'loft'
   return flights[s.pattern]
 }
 // Letting go just before a loaded launch should not reverse the
 // turning hips to face upright. Follow the committed motion only if
 // the ballistic path leaves room. Never defer the next cast or add lift.
 function followRelease(line){
   const kind=s.windup,p=s.pull
   if(!kind||!line||p?.anchor!==line||p.left>.176||p.kick<.62||s.vy<7||
      s.wall||s.grounded||s.tight||s.bend||s.zip||s.trick!=null||
      s.swingTime<.4||hypot(s.vx,s.vz)<18||kind==='loft'||kind==='flare')return
   const h=s.y-max(input.floor,s.floor)-5.65-.05*s.kick.up
   const v=s.vy+s.kick.up,g=phys.gravity
   const available=(v+Math.sqrt(max(0,v*v+2*g*h)))/g
   const span=min(available,.88+v*.034,kind==='risingTurn'?1.26:1.5)
   if(span<1.1||h<.19)return
   s.freeTurn=true;s.airStart=s.time;s.airSpan=span;s.autoPhase=0
   s.autoStyle=kind;s.carryDown=s.lift=0
 }
 function flyOff(){
   const speed=hypot(s.vx,s.vz),height=s.y-max(s.floor,input.floor)
   const carry=s.anchor.takeIn||0
   // A high back tuck is already inverted at release. Finish that
   // rotation before considering the new travelling exit.
   const bank=s.bend&&s.pattern!==0&&s.time-s.bend.at>.113&&s.time-s.bend.at<1.03&&
     s.swingTime>.35&&s.vy> -2.3&&height>10&&speed>23&&
     (!s.bend.off||s.time-s.bend.off<.17)
   const powered=held&&!input.dive&&!s.wall&&s.swingTime>.39&&speed>15&&s.vy>6&&height>6.7
   phys.release(s,false)
   cool=.5
   if(bank){
     // Only use the time available above the next low pickup. Bank
     // through a shallow release as well as the top of a full swing.
     const room=height-9.2
     s.lift=.24
     const g=phys.gravity*(1-s.lift*2/3)
     s.airSpan=min(1.74,(s.vy+14.66)/g,(s.vy+Math.sqrt(s.vy*s.vy+2*g*room))/g)
     if(s.airSpan>.65){
       s.autoStyle='bank';s.bankSide=s.bend.sign;s.carryDown=0
       s.airStart=s.time;s.autoPhase=0;cool=s.airSpan
       return
     }
     s.lift=0
   }
   if(!powered)return
   // Pick a safe flight window from the actual upward velocity. A high
   // launch has room to open out, a skim stays compact. The 4u(1-u)
   // profile in physics.js has mean 2/3 over the complete flight.
   const room=clamp((height-6)/14,0,1)
   s.lift=.22+.2*room
   const g=phys.gravity*(1-s.lift*2/3)
   const airtime=(s.vy+9+4*room)/g
   // Leave a breath between full rotations. Alternate the scissor-kick
   // exits on a straight run, but let steering and boost commit to a roll.
   s.autoStyle=aerial(s.vy,airtime)
   if(s.pattern===3)s.lastScissor=s.autoStyle==='risingTurn'?'flare':s.autoStyle
   const limit=s.autoStyle==='flare'||s.autoStyle==='risingTurn'?.82+.18*room:1.15+.34*room+(s.pattern===0?.08:0)
   // After a strong short pull, allow the crest to pass before the
   // next cast. Keep the same bound from actual takeoff speed.
   s.airSpan=min(limit+carry*clamp((s.vy+3)/g-limit,0,.36),airtime)
   if(s.autoStyle==='risingTurn'){
     // Give the vertical extension time to open even after a low pull.
     // Use only the airtime available from the actual upward impulse.
     s.airSpan=min(airtime,max(s.airSpan,1.225))
     if(s.airSpan<1.07)s.autoStyle='flare'
   }
   // After a broad turn there can be room to trade the assisted
   // float for a faster fall into the next short pull. Keep the
   // rotation time. Only reduce lift, never add a downward impulse.
   s.carryDown=0
   if(s.autoStyle==='twist'&&sequence[s.hookCount%sequence.length]===3&&
      s.swingTime>1.33&&s.vy>11&&speed>32&&speed<44&&!s.tight&&
      !input.boost&&!input.reel&&input.forward>=0&&Math.abs(input.steer)<.16&&
      input.assist>.95&&input.lookAge>.65){
     const t=s.airSpan,free=height+t*(s.vy-.5*phys.gravity*t)
     const fall=phys.gravity*t-s.vy
     const room=clamp((free-10)*.55,0,1)*clamp((26-free)*.25,0,1)
     s.carryDown=room*clamp((22.5-fall)*.65,0,1)*clamp((fall-13)*.3,0,1)
     s.lift*=1-.843*s.carryDown
   }
   s.airStart=s.time;s.autoPhase=0;cool=s.airSpan
 }
 // Look for the next cross street in the direction the stick is held.
 // Project the walls on that side of the avenue onto the incoming axis.
 // Consider an opening only when both edges exist and the full block is clear.
 function crossStreet(sign,v){
   const {fx,fz}=input,{x,z}=s,rx=-sign*fz,rz=sign*fx
   const y=min(s.y,input.floor+9),bands=[]
   for(const p of city.near(x+fx*21+rx*52,z+fz*21+rz*52,70)){
     if(p.top<y-2||!p.foundation&&p.base>y+1)continue
     let lo=Infinity,hi=-Infinity,near=Infinity,far=-Infinity
     for(const pt of p.ring){
       const u=(pt[0]-x)*fx+(pt[1]-z)*fz,w=(pt[0]-x)*rx+(pt[1]-z)*rz
       lo=min(lo,u);hi=max(hi,u);near=min(near,w);far=max(far,w)
     }
     if(far>1&&near<104&&lo<65&&hi> -15)bands.push({lo,hi,near})
   }
   bands.sort((a,b)=>a.lo-b.lo)
   let edge=-Infinity,inside=Infinity
   for(const p of bands){
     const width=p.lo-edge,mid=.5*(edge+p.lo)
     if(width>8&&width<34&&mid>max(6,v*.18)&&mid<min(37,v*.94)&&p.lo>v*.38+2.4){
       // Leave a shoulder of space between the inside wall and the
       // tangent arc. Start more gently when close to the sidewalk.
       // The camera still trails on the original avenue at the apex.
       // Clear the inside corner with the boom as well as the wrist.
       const tight=clamp((11-inside)/6,0,1)
       const goal=max(mid+min(1.34,width*.12)*tight,v*.39)
       const along=max(1,goal-edge-4.8*tight),wide=min(inside,goal)
       const sum=along+wide-1.5
       const radius=sum+Math.sqrt(max(0,sum*sum-along*along-wide*wide+2.25))
       return {x,z,fx,fz,rx,rz,sign,at:s.time,goal,radius,pan:0}
     }
     if(p.hi>edge+4)inside=p.near
     else if(p.hi>edge-4)inside=min(inside,p.near)
     edge=max(edge,p.hi)
   }
   return null
 }
 function bankInput(){
   const side=input.steer,sign=Math.abs(side)>.78?Math.sign(side):0
   const down=s.leanKey!==sign
   s.leanKey=sign
   if(!held||s.wall||s.grounded||s.climb||s.mantle||s.trick!=null||s.zip||s.winding||
      jump||flip||zip||input.zipHeld||input.dive||input.reel||input.boost||input.lookAge<.6||
      input.assist<.95||Math.abs(input.forward)>.18){
     s.bend=null;return
   }
   const b=s.bend
   if(b){
     // A small tap still steers freely. Only coast through a committed
     // turn, while still holding swing, and let any countersteer win.
     if(side*b.sign<0)s.bend=null
     else if(Math.abs(side)<.4){
       const t=s.time-b.at,progress=(s.vx*b.rx+s.vz*b.rz)/max(1,hypot(s.vx,s.vz))
       if(progress<(t>.69?.37:t>.55?.57:.835))s.bend=null
       else if(!b.off)b.off=s.time
       else if(s.time-b.off>2.52)s.bend=null
     }else if(b.off)s.bend=null
   }
   if(s.bend||!down||!sign||!s.anchor&&!s.autoStyle||s.y-s.floor<3.45)return
   const v=hypot(s.vx,s.vz)
   if(v>22&&s.vx*input.fx+s.vz*input.fz>.991*v){
     s.bend=crossStreet(sign,v)
     if(s.bend)s.previewAt=0
   }
 }
 function deflect(was){
   if(!s.wall||s.wallImpact<=4||s.grounded||was||s.pushOff||s.zip||input.dive)return
   const {x,z}=s.wall,{fx,fz,dx,dz}=input
   // Return part of a hard strafe impact outwards. Redirect some of
   // the loss along the intended tangent without accelerating on every
   // contact tick or interrupting a deliberate run up the wall.
   if(Math.abs(input.steer)>.52&&Math.abs(input.forward)<.28&&
       -(dx*x+dz*z)<.42&&fx*x+fz*z>.73){
     const along=s.vx*z-s.vz*x,out=min(10,s.wallImpact*.56)
     const bank=.55*min(24,s.wallImpact)*(dx*z-dz*x)
     const carry=Math.sign(bank)*(hypot(along,bank)-Math.abs(along))
     s.vx+=out*x+carry*z;s.vz+=out*z-carry*x
     return
   }
   // A line in front can take us around an inside corner even after a
   // direct hit, if the camera and cable agree on the exit direction.
   if(s.anchor&&s.wallImpact>7&&!input.reel&&hypot(s.vx,s.vz)<1.2){
     const u=s.anchor.x-s.x,v=s.anchor.z-s.z
     const flank=(u*z-v*x)/max(1,hypot(u,v))
     if(flank*(fx*z-fz*x)>.48){
       const kick=min(16,.67*s.wallImpact),out=.41*kick,along=kick*flank
       s.vx+=out*x+along*z;s.vz+=out*z-along*x
     }
   }
 }
 function zipStep(p,t,dt,age,ease){
   const x=t.x-p.x,y=t.y-p.y,z=t.z-p.z,d=max(.01,hypot(x,y,z))
   const load=ease ? .16+.84*min(1,(age+dt*.5)/.085) : 1
   const f=min(1,dt*22*load)
   const v=clamp(25+d,26,61)/d
   p.vx+=(x*v-p.vx)*f;p.vy+=(y*v-p.vy)*f;p.vz+=(z*v-p.vz)*f
   p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt
   return d
 }
 // A flying turn needs room to carry its incoming momentum. Test the
 // softer pull once at click time against the selected grip. A low
 // skim or an obstructed turn keeps the original direct approach.
 function easeZip(t,limit){
   if(s.grounded||s.climb||s.wall||!s.hookCount||s.y-s.floor<2.5)return false
   const p={x:s.x,y:s.y,z:s.z,vx:s.vx,vy:s.vy,vz:s.vz}
   const previous={}
   for(let age=0;age+step<=limit;age+=step){
     previous.x=p.x;previous.y=p.y;previous.z=p.z
     const d=zipStep(p,t,step,age,true)
     hit.resolve(p,previous,input,step)
     if(p.grounded||d<.22)return false
     if(p.wall)return p.wall.key===t.key&&p.wall.top-p.floor>.46&&p.y-p.floor>1.36&&
       (!t.roof||hypot(p.x-t.x,p.y-t.y,p.z-t.z)<.77)
   }
   return false
 }
 function solve(dt){
   const {dx,dz,fx,fz,dive}=input
   const mag=hypot(dx,dz)
   if(s.waiting){
     if(!(held||jump||zip||mag||flip||dive||lower))return
     s.waiting=false
     if(!s.grounded){s.vx=22*fx;s.vz=22*fz;s.vy=-5}
   }
   s.time+=dt;s.launchTime+=dt;s.landTime+=dt
   if(s.plantCast&&(!held||!s.grounded||s.climb||s.mantle||s.wall||jump||zip||flip||mag||dive||input.boost||input.reel))s.plantCast=null
   if(s.winding){
     if(!held||s.anchor!==s.winding.line||s.grounded||s.wall||dive||jump||zip)s.winding=null
     else if(flip){
       // A second tap can steer the pending turn without resetting its clock.
       s.winding.x=flip.x||input.steer
       s.winding.reverse=!!flip.reverse||input.forward<-.35
       flip=false
     }
   }
   if(s.pushOff&&(s.time-s.pushOff.at>.86||s.grounded||s.wall&&!s.pushOff.span||s.zip||dive||flip||s.trick!=null))s.pushOff=null
   if(s.vault)s.vault=max(0,s.vault-dt)
   prev.x=s.x;prev.y=s.y;prev.z=s.z
   input.floor=city.ground(s.x,s.z);cool-=dt;retry-=dt
   bankInput()
   const across=s.crossing
   if(across&&(!s.grounded||!input.zipHeld||jump||dive||flip||zip||held||input.walk||
      input.forward<-.1||Math.abs(input.steer)>.18||s.time>across.until||
      hypot(s.x-across.ox,s.z-across.oz)>across.limit))s.crossing=null
   if(lower){
     lower=false
     if(!jump&&!zip&&!held&&s.onRoof&&climb.lower(s,input)){
       ignoreDrop=true;input.dive=false;flip=false
     }
   }
   if(s.mantle){
     const down=s.mantle.down
     climb.step(s,input,dt)
     // Remember a jump near the top for the first supported step.
     if(s.mantle&&(down?s.mantle.t>.26:s.mantle.t<.69))jump=false
     return
   }
   if(s.climb){
     const cast=held&&!s.swingLatch
     if(jump||dive||cast||flip){
       const face=s.climb
       climb.release(s,dive?'drop':cast?'swing':'jump')
       if(!dive&&(cast||!s.pushOff?.span&&!flip&&input.lookAge>.68&&Math.abs(input.steer)<.15)){
         const out=atan2(s.vx,-s.vz)
         s.departAt=s.time;s.departYaw=input.yaw;s.departTurn=angle(out-input.yaw)
         if(Math.abs(s.departTurn)>2.98)
           s.departTurn=s.pushOff.sign*Math.PI+angle(s.departTurn-s.pushOff.sign*Math.PI)
         input.fx=sin(out);input.fz=-cos(out)
       }
       jump=false;cool=cast?.09:.21
     }else if(!zip||climb.haul(s,input)){
       zip=false
       climb.step(s,input,dt)
       s.onRoof=s.grounded&&s.floor>input.floor+.46
       return
     }
   }
   let carryLine=false
   if(s.trick!=null&&dive){s.trick=null;endFlight();cool=.24}
   if(s.autoStyle){
     s.autoPhase=(s.time-s.airStart)/s.airSpan
     if(s.autoPhase>=1||dive||s.wall||s.grounded||s.y-max(input.floor,s.floor)<5){
       carryLine=!s.freeTurn&&s.autoPhase>=1&&!dive&&!s.grounded&&!s.wall&&!flip
       if(carryLine&&bufferedFlip)flip=bufferedFlip
       endFlight();cool=dive?.24:0
     }else if(flip&&!s.freeTurn&&s.autoPhase>.12&&s.autoStyle!=='flare'&&s.autoStyle!=='loft'){
       // Preserve the rotation already under way. A deliberate trick
       // chains off it instead of snapping upright halfway around.
       bufferedFlip={x:flip.x||input.steer,reverse:!!flip.reverse||input.forward<-.35,queued:true}
       flip=false
     }
   }

   if(zip){
     const target=aim.pick(s,{...input,pitch:k.camera.rotation.x},arm,true)
     if(target){
       let side=target.side||arm
       if((s.autoStyle||s.trick!=null)&&pose.aimScore&&pose.aimScore(target,-side)>pose.aimScore(target,side)+.14)side=-side
       s.zipLimit=.78+hypot(target.x-s.x,target.y-s.y,target.z-s.z)/57
       const ease=easeZip(target,s.zipLimit)
       endFlight();phys.release(s);s.zip={...target,side,ease};s.side=side;s.zipTime=0;s.trick=null;s.grounded=false
       if(!target.roof&&s.y-s.floor<1.17&&target.y>=s.y-.4)s.vy=max(s.vy,4.75)
       s.climb=null;s.wall=null;s.offUntil=0
     }
     zip=false
     if(s.climb){climb.step(s,input,dt);return}
   }
   if(jump){
     if(s.anchor||s.zip){phys.release(s,true);s.zip=null;s.vy=max(s.vy+7,13);cool=.4}
     else if(s.grounded||s.wall)launch()
     else if(s.airKick!==false&&s.launchTime>.45&&s.vy<4){s.vy=10;s.launchTime=0;s.airKick=false}
     jump=false
   }
   if(held&&s.grounded&&!s.zip&&(!s.plantCast||s.time-s.plantCast.at>=.097))launch()
   if(held&&!s.grounded&&!flip&&!s.anchor&&!s.zip&&s.trick==null&&retry<=0&&(cool<=0||!dive&&s.vy<(s.autoStyle?-15-7.75*(s.carryDown||0):-6)||s.y-input.floor<7&&s.vy<0)){
     const a=pickLine(s,carryLine||!!s.autoStyle&&!s.freeTurn)
     if(a&&phys.attach(s,a)){
       if(carryLine)streetMargin(a)
       // A continuous hold coming off a tall roof can find its first
       // usable anchor far below the lip. Treat that freefall like the
       // gap between two swings. A deliberate throw is still instant.
       const roofFall=s.freeAge>.56&&s.time-s.holdAt>.56&&s.vy< -7&&s.y-s.floor>30
       s.reachDelay=carryLine||roofFall?reachDelay(s,a):0
       // The near shoulder can be on the far side of the street while
       // inverted. Use the open wrist without changing the next target.
       const hand=a.side||arm
       if(s.autoStyle&&s.autoPhase<.84&&pose.castReady&&!pose.castReady(a,hand)){
         const near=pose.aimScore(a,hand),across=pose.aimScore(a,-hand)
         if(across>near+.22&&pose.castReady(a,-hand)||near<-.21&&across>near)a.side=-hand
       }
       endFlight()
       s.pattern=sequence[s.hookCount++%sequence.length]
       s.side=a.side||hand;arm=-hand;s.trick=null;s.airKick=true
     }else retry=.065
   }
   // A descent must not turn into an upward launch just because a
   // trick was pressed. In low arcs wind up on the live line until
   // the real pull leaves room for a somersault and another catch.
   if((flip||s.winding)&&s.anchor&&held&&!dive&&!jump&&!zip&&!s.wall&&!s.grounded){
     const room=s.y-max(s.floor,input.floor),span=.855,g=phys.gravity
     const end=room+span*(s.vy-.5*g*span)
     const allowance=2.82+.14*max(0,g*span-s.vy)
     if(s.vy<9.5&&end<allowance&&(!s.winding||s.time-s.winding.at<.42)){
       if(!s.winding)s.winding={line:s.anchor,at:s.time,x:flip.x||input.steer,
         reverse:!!flip.reverse||input.forward<-.35,queued:true}
       flip=false
     }else if(s.winding){flip=s.winding;s.winding=null}
   }
   if(flip&&!s.grounded&&!s.zip&&s.trick==null){
     endFlight()
     const fromLine=phys.release(s,false)
     // E while skimming glass should peel away into the trick, not
     // cancel it on the next contact tick. Turn some of the existing
     // speed outwards without adding energy or changing the lift.
     const w=s.wall
     if(w&&!dive&&s.y-s.floor>4){
       const side=s.vx*w.z-s.vz*w.x
       if(Math.abs(side)>8&&Math.abs(s.vx*w.x+s.vz*w.z)<1.6){
         const push=min(8,.38*Math.abs(side)),along=Math.sign(side)*Math.sqrt(side*side-push*push)
         s.vx=push*w.x+along*w.z;s.vz=push*w.z-along*w.x
         s.offUntil=s.time+.12
       }
     }
     const steer=flip.queued?flip.x:flip.x||input.steer
     s.rollDir=Math.abs(steer)>.36?Math.sign(steer):0
     s.reverse=!!flip.reverse||!flip.queued&&input.forward<-.35
     // Only a loaded line can provide a launch. A flip in a free fall
     // carries the existing velocity, even when chained repeatedly.
     s.lift=.34*clamp(s.vy/14,0,1)*clamp((s.y-s.floor-4)/10,0,1)
     s.trickSpan=clamp(.84+.021*s.vy+(s.rollDir?-.06:0),.69,1.34)
     if(fromLine){
       // The normal entry is rather short when already descending.
       // Give the limbs time to follow through and leave enough travel
       // for the actual end-of-trick ground margin below.
       const g=phys.gravity*(1-s.lift*2/3),v=s.vy-.14*g
       const room=s.y-max(s.floor,input.floor)-2.7+.14*s.vy
       const usable=(v+Math.sqrt(max(0,v*v+2*g*room)))/g
       const desired=s.rollDir?.86:.94
       s.trickSpan=clamp(max(desired,s.trickSpan),.69,max(.69,usable-.01))
     }
     cool=s.trickSpan;s.trick=0
   }
   flip=false
   if(s.trick!=null&&((s.trick+=dt)>=s.trickSpan||s.vy<0&&s.y-input.floor<2.5-s.vy*.14)){
      s.trick=null;s.lift=0;cool=0
   }
   const was=s.grounded,zipTarget=s.zip
   s.wallRun=false
   if(s.zip){
     const d=zipStep(s,s.zip,dt,s.zipTime,s.zip.ease)
     if((s.zipTime+=dt)>s.zipLimit||d<.22){s.zip=null;s.vy=max(5,s.vy*.46);cool=.2}
   }else if(s.grounded){
     groundMove(s,s.crossing||input,dt)
     climb.guard(s,prev,s.crossing||input)
   }else{
     const incomingY=s.vy
     // The Empire roof is set back from Fifth. A hands-off launch needs
     // to clear the setbacks first, then ease into the avenue below.
     if(start===spots.empire&&s.time>3.4&&s.time<8&&held&&input.lookAge>s.time&&!input.steer&&!dive&&dx*fx+dz*fz>=0){
       const t=min(1,(s.time-3.4)/1.4),a=2.4+.67907*t*t*(3-2*t)
       input.dx=sin(a);input.dz=-cos(a)
       phys.step(s,input,dt)
       input.dx=dx;input.dz=dz
     }else phys.step(s,input,dt)
     if(s.anchor)SwingHang.pull?.(s,input,dt,(s.vy-incomingY)/dt+phys.gravity*(dive?1.45:1))
   }

   hit.resolve(s,prev,input,dt)
   s.onRoof=s.grounded&&s.floor>input.floor+.46
   if(s.wall&&s.crossing&&s.wall.id!==s.crossing.id)s.crossing=null
   if(s.wall&&climb.catchWall(s,s.crossing||input,zipTarget)){
     if(s.crossing){climb.haul(s,input);s.crossing=null}
     phys.release(s);endFlight()
     if(held){s.swingLatch=true;held=input.swing=false}
     return
   }
   deflect(was)
   vehicles(was)
   // A projecting ledge can pin an upward wall run under its soffit.
   // If the player is still asking for a swing, kick off into clear air.
   s.blocked=held&&s.wall&&hypot(s.x-prev.x,s.y-prev.y,s.z-prev.z)<dt*2?(s.blocked||0)+dt:0
   if(s.blocked>.24){
     phys.release(s);s.zip=null;launch();s.blocked=0;cool=.32
   }
   if(s.wall&&s.zip){s.zip=null;s.vy=13}
   if(s.wall&&s.trick!=null){s.trick=null;endFlight();cool=.18}
   if(s.autoStyle&&(s.grounded||s.wall))endFlight()
   // Never hold back a manual action or an unexpectedly early load.
   if(s.reachDelay>0){
     if(!s.anchor&&!s.nextLine||!held)s.reachDelay=0
     else if(s.anchor&&s.swingTime<s.reachDelay&&
       (s.winding||dive||input.reel||input.boost||s.tension>.34||s.pull?.load>6))s.reachDelay=s.swingTime
   }
   if(!was&&s.grounded){s.landTime=0;s.trick=null;phys.release(s);s.zip=null}
   if(s.wantRelease&&s.anchor){
     if(s.winding){
       // Preserve a direction already committed to on the last tick.
       flip=s.winding;s.winding=null
       phys.release(s,false)
     }else flyOff()
   }
   anticipate(s.trick!=null?s.trickSpan-s.trick:cool)
   if(s.autoStyle||s.trick!=null||s.tight)watchCorner()
   if(hypot(s.vx,s.vz)>(s.grounded?.12:.8))s.yaw+=angle(atan2(s.vx,-s.vz)-s.yaw)*(1-exp(-dt*14))
 }
 // A 144 Hz display can draw two views of one 120 Hz step. Advance
 // only the presentation over the unspent fraction. Test the entire
 // short movement with an expanded cylinder. Keep the current sample
 // near a landing, wall or roof rather than drawing through a surface.
 function present(f){
   if(f<1e-7||snap||s.waiting||s.wall||s.climb||s.grounded||s.mantle||s.zip||s.y-s.floor<2.45)return
   const dx=s.vx*f,dy=s.vy*f,dz=s.vz*f
   const r=.34+hypot(dx,dz)*.5
   if(!hit.clear(s.x+.5*dx,s.y,s.z+.5*dz,r,1.15-min(0,dy),.64+max(0,dy)))return
   s.x+=dx;s.y+=dy;s.z+=dz;s.time+=f
   if(s.anchor)s.swingTime+=f
   if(s.autoStyle)s.autoPhase=min(1,s.autoPhase+f/s.airSpan)
   if(s.trick!=null)s.trick=min(s.trickSpan,s.trick+f)
 }
 function renderMotion(dt){
   const distance=cam.update(s,input,dt,snap)
   body.root.visible=!(distance<.83)
   clearance.restore()
   // Preview the actual opening leg of the *next* swing. Leave the
   // sequence counter untouched until the next successful attachment.
   s.nextPattern=sequence[s.hookCount%sequence.length]
   s.windup=null
   if(s.anchor&&held&&!s.winding&&!input.dive&&s.pull?.anchor===s.anchor&&s.pull.left<(s.pattern===3?.54:.32)){
     const acceleration=max(0,s.pull.load-phys.gravity)
     const vy=s.vy+acceleration*max(0,s.pull.left)
     const height=s.y-max(s.floor,input.floor)
     // The tuck starts while the line rounds the bottom. A fast
     // crossing can be low yet accelerating up hard enough to clear.
     const sweep=s.pattern===3&&s.anchor.takeIn>.54&&acceleration>31&&
       height-min(0,s.vy)**2/(1.52*acceleration)>3.88&&!s.tight
     if((height>6.7||sweep)&&vy>6&&s.swingTime>.24&&hypot(s.vx,s.vz)>15)
       s.windup=aerial(vy,(vy+11)/(phys.gravity*.78))
   }
   pose.update(s,input,dt,snap)
   clearance(s,dt,snap)
   api.fit?.update?.(s,dt)
   pose.hand(s.side,wrist)
   // Keep input and simulation immediate. Only the visible strand waits
   // for the hand to clear the body, and never retract it mid-pull.
   const tow=s.climb?.tow,line=tow||s.zip||s.anchor
   if(tow&&tow.age>=.091)shownLine=tow
   const ready=s.zip?s.zipTime:s.swingTime-(s.anchor&&s.reachDelay||0)
   if(!line||line!==shownLine&&ready>=0&&(ready>=.15||!pose.castReady||pose.castReady(line,s.side)))shownLine=line
   s.aiming=!!line&&shownLine!==line
   fx.update(s,input,dt,wrist)
   s.casting=s.aiming||fx.payingOut
   nav.followSwing(s.x,s.z,s.y+(integrated?.505:.5),input.yaw,input.pitch)
 }
 function frame(dt,rehearsal=false){
   if(parked)return
   if(integrated){
     if(!rehearsal&&no()){clear();return}
     input.hidden=!!document.body?.classList?.contains('clear')
     if(rehearsal)input.pad=!!k.kestrelPad?.active
   }
   dt=min(.085,dt)
   if(!rehearsal)sample(dt)
   acc+=dt
   let impact=0
   while(acc>=step){solve(step);impact=max(impact,s.impact||0);acc-=step}
   s.impact=impact
   if(s.grounded&&(!s.proximityAt||s.time>=s.proximityAt)){
     s.nearWall=climb.approach(s,input)
     s.lipInfo=climb.ledge(s,input)
     s.lip=!!s.lipInfo
     s.proximityAt=s.time+(hypot(s.vx,s.vz)>6?.036:.105)
   }else if(!s.grounded||s.mantle){s.nearWall=s.lip=false;s.lipInfo=null}
   climb.skin(s,dt,s.crossing||input)
   const {x,y,z,time,swingTime,autoPhase,trick}=s
   try{
     present(acc)
     renderMotion(dt)
   }finally{
     // Targeting, audio events and the next fixed step see physics time.
     s.x=x;s.y=y;s.z=z;s.time=time;s.swingTime=swingTime;s.autoPhase=autoPhase;s.trick=trick
   }
   if(s.zip||s.anchor&&input.lookAge>.58||s.climb&&(s.alley||s.climb.haul||
       -s.climb.x*input.fx-s.climb.z*input.fz>=.58&&input.pitch>=-.44)){zipAim=null;scan=0}
   else if((scan-=dt)<=0||snap||zipAim?.roof&&!s.waiting&&!s.grounded){
     zipAim=aim.pick(s,{...input,pitch:k.camera.rotation.x},arm,true);scan=.075
   }
   hud.update(s,input,dt,zipAim)
   if(!rehearsal)audio.update(s,input,dt)
   snap=false
 }
 reset()
 frame(1/60,integrated)
 if(preflight){
   // Stage the real skinned suit and the dynamic line before the renderer
   // collects its shader variants. No gameplay inputs or audio are simulated.
   const trial={...s,anchor:{x:s.x+8,y:s.y+11,z:s.z-7,side:1},tension:1}
   fx.update(trial,input,1/30,wrist)
   api.rehearse=n=>{
     if(parked||n>=96)return
     // Let the normal compass and flight controls paint behind the loading
     // screen, including the controller legends. Both layers can then
     // switch without the first raster happening in midair.
     if(integrated&&(n===0||n===34))style.media=n===0?'not all':'all'
     // The city loader keeps this sequence under cover. Exercise moving
     // shadows, both hands, the speed readout and line retraction.
     held=input.swing=true
     frame(.03333,true)
     if(n===95)api.finishBoot()
   }
   api.finishBoot=()=>{
     if(parked)return
     if(integrated)style.media='all'
     held=input.swing=false
     reset();frame(1/60,true);hud.reset?.()
   }
   api.acceptInput=()=>{preflight=false}
 }
 return api
}
})()
