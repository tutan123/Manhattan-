'use strict'
// Kestrel borrows the existing city mix so that street sounds and traversal
// share the same gesture, output level, pause policy and peak limiter.
window.SwingAudio=function(k){
 const {sin,abs,hypot,min,max}=Math
 let seed=175519
 function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const clamp=x=>max(0,min(1,x)),unit=x=>max(-1,min(1,x)),jitter=()=>.92+random()*.16
 let mix,ctx,bed,windBus,field,baffle,strand,air,rumble,silk,rush,wake,shoulder,exciter,noise,ended=false
 let previous,armed=false,parked=false,windAt=-1,shotAt=-1,landAt=-1,loadAt=-1,stepAt=-1
 let phase=0,side=1,gripAt=-1,line,swishAt=-1,bend=0,releaseAt=-1
 const voices=new Set()
 // Predecode under the loading screen so the first click can launch
 // immediately. An offline decoder has no speaker or playback graph.
 const clips={},last={}
 if((window.isSwing||k.kestrel)&&typeof fetch==='function'&&/^https?:$/.test(location.protocol)&&
    !new URLSearchParams(location.search).has('proceduralSound')){
   let offline
   async function read(id){
     try{
       const response=await fetch('swing/sound/'+id+'.ogg')
       if(!response.ok||ended)return
       const data=await response.arrayBuffer()
       const decoder=k.swingMix?.ctx||(offline??=new OfflineAudioContext(1,1,48000))
       const buffer=await decoder.decodeAudioData(data)
       if(!ended)clips[id]=buffer
     }catch{} // Every gesture can still sound using the local noise table.
   }
   for(const id of ['cast1','cast2','grip1','release1','swish1','swish2'])read(id)
 }
 function gain(dest,v=0){
   const g=ctx.createGain()
   g.gain.value=v;g.connect(dest)
   return g
 }
 function pan(dest,pos=0){
   const n=ctx.createStereoPanner()
   n.pan.value=pos;n.connect(dest)
   return n
 }
 function filter(hz,q){
   const f=ctx.createBiquadFilter()
   f.type='bandpass';f.frequency.value=hz;f.Q.value=q
   return f
 }
 function band(dest,hz,q){
   const f=filter(hz,q),g=gain(dest)
   exciter.connect(f).connect(g)
   return {level:g.gain,hz:f.frequency}
 }
 // A short pull through the wrist guide. Move three narrow bands
 // through a piece of noise and let the fibres stop at different
 // times. Precompute both takes so the launch costs a single voice.
 const pulls=[]
 function pullSound(index){
   const rate=24000,n=2376,b=ctx.createBuffer(1,n,rate)
   const x=b.getChannelData(0),a=noise.getChannelData(index)
   let peak=0
   for(let band=0;band<3;band++){
     let low=0,v=0
     const start=band===0?0:band===1?97:369
     const length=(band===0?546:band===1?1016:1530)+index*120
     for(let k=0;k<length;k++){
       const at=start+k,t=k/length
       const hz=band===0?370+925*(1-t)**4:
         band===1?545+2150*t+290*sin(t*6.5+index):1980+1570*sin(3.9*t+.3)+178*sin(17*t+index)
       const f=2*sin(Math.PI*hz/rate)
       const q=band===0?.16:band===1?.059:.17
       low+=f*v
       v+=f*(a[at+8821*band]-low-q*v)
       const gain=band===0?.71*(1-t)**1.5:band===1?.56*sin(Math.PI*t):.27*(1-t)
       x[at]+=gain*min(1,k/21)*v
     }
   }
   for(let i=0;i<n;i++)peak=max(peak,abs(x[i]))
   if(peak)for(let i=0;i<n;i++)x[i]/=peak
   return b
 }
 function init(){
   mix=k.swingMix;ctx=mix.ctx
   // Close sounds share the city's short facade reflections. Keep the
   // stereo slipstream dry, so a fast dive never washes out the details.
   bed=gain(mix.room||mix.dry)
   windBus=gain(mix.dry)
   baffle=filter(2700,.65)
   baffle.type='lowpass'
   baffle.connect(windBus)
   field=pan(baffle)
   shoulder=pan(baffle)
   strand=pan(windBus)
   // A single stereo noise table, reused in short random slices for
   // transients. Filtering and continuous velocity changes run on the DSP.
   if(!noise){
     noise=ctx.createBuffer(2,96000,24000)
     for(let ch=0;ch<2;ch++){
       const b=noise.getChannelData(ch)
       let n=seed
       for(let i=0;i<b.length;i++){
         n=Math.imul(n,1664525)+1013904223|0
         b[i]=n/2147483648
       }
       seed=n>>>0
     }
     pulls.push(pullSound(0),pullSound(1))
   }
   exciter=ctx.createBufferSource()
   exciter.buffer=noise;exciter.loop=true
   rumble=band(field,105,1.08)
   rush=band(field,361,.94)
   wake=band(shoulder,320,1.36)
   air=band(field,1080,.81)
   silk=band(strand,1450,4.1)
   exciter.start()
 }
 function play(v,g,p,t,duration,pos,end,f,offset=0){
   if(end!==pos){
     p.pan.setValueAtTime(pos,t)
     p.pan.linearRampToValueAtTime(end,t+duration*.68)
   }
   voices.add(v)
   v.onended=()=>{
     v.disconnect();f?.disconnect()
     g.disconnect();p.disconnect();voices.delete(v)
   }
   if(offset)v.start(t,offset)
   else if(v.buffer===noise)v.start(t,random()*(noise.duration-duration))
   else v.start(t)
   v.stop(t+duration+.002)
 }
 function sample(name,amp,pos,rate,end=pos,attack=0,cutoff=0){
   let id=name+'1'
   const alt=name+'2',prev=last[name]
   if(clips[alt]){
     // A slower weight pass and a faster tuck can share a recording.
     // Break the alternation there so each wrist gets both variations.
     const swap=prev&&(name==='cast'||abs(prev.rate-rate)<.16)
     if(!clips[id]||(swap?prev.id===id:random()>.5))id=alt
   }
   const b=clips[id]
   if(!b||voices.size>=20)return false
   last[name]={id,rate}
   const tone=name==='cast'?filter(3700,.48):name==='grip'?filter(940,.52):
     cutoff?filter(cutoff,.3):null
   if(tone){
     if(name!=='grip')tone.type='lowpass'
     tone.connect(bed)
   }
   const v=ctx.createBufferSource(),p=pan(tone||bed,pos),g=gain(p,amp)
   const t=ctx.currentTime,offset=name==='grip'?.014+.042*random():name==='cast'?.053*line.flick**2:0
   let duration=(b.duration-offset)/rate
   v.buffer=b;v.playbackRate.value=rate;v.connect(g)
   if(name==='cast'){
     // Preserve the first dry cuff movement, but let the quieter braid
     // behind the snap travel all the way out as the line straightens.
     const a=g.gain,w=(1-4.55*offset)/rate,lead=line.range,slope=line.slope,flick=line.flick
     a.setValueAtTime(0,t)
     a.linearRampToValueAtTime(amp*(.35+.36*line.fall+.46*flick),t+.006*w)
     a.linearRampToValueAtTime(amp*(.103+.265*flick),t+.043*w)
     a.linearRampToValueAtTime(amp*(.08+.35*flick),t+.079*w)
     a.linearRampToValueAtTime(amp*(.69+.31*slope+.48*flick),t+.123*w)
     a.linearRampToValueAtTime(amp*(id==='cast2'?1.81:1.65)*(1.02-.58*flick),t+.183*w)
     a.linearRampToValueAtTime(amp*(1.25-1.1*flick),t+.314*w)
     tone.frequency.setValueAtTime(1210+2130*flick,t)
     tone.frequency.linearRampToValueAtTime(3660+6210*flick,t+.119*w)
     tone.frequency.exponentialRampToValueAtTime(5760-3990*flick,t+.304*w)
     v.playbackRate.setValueAtTime(rate,t+.076*w)
     v.playbackRate.linearRampToValueAtTime(rate*(.86+.61*flick),t+.158*w)
     v.playbackRate.linearRampToValueAtTime(rate*(1.18-.51*lead),t+.336*w)
     duration*=1.27
   }else if(name==='grip'){
     tone.frequency.setValueAtTime(1360*rate,t)
     tone.frequency.exponentialRampToValueAtTime(328,t+.226)
   }
   if(attack){
     g.gain.setValueAtTime(0,t)
     g.gain.linearRampToValueAtTime(amp,t+attack)
   }
   if(name==='swish'){
     v.playbackRate.setValueAtTime(1.17*rate,t)
     v.playbackRate.linearRampToValueAtTime(.91*rate,t+.67*duration)
   }
   play(v,g,p,t,duration+.012,pos,end,tone,offset)
   return true
 }
 // A short falling pulse adds weight to a boot impact or a launcher bolt.
 // Other transients are shaped noise with individually swept pass bands.
 function hit(hz,to,q,amp,duration,pos,delay=0,attack=.003,end=pos){
   if(voices.size>=20||amp<.0005)return
   const t=ctx.currentTime+delay,p=pan(bed,pos),g=gain(p)
   const v=q?ctx.createBufferSource():ctx.createOscillator()
   const f=q?filter(hz,q):v
   if(q){
     v.buffer=noise;f.channelCountMode='explicit';f.channelCount=1
     v.connect(f)
   }
   f.frequency.setValueAtTime(hz,t)
   f.frequency.exponentialRampToValueAtTime(to,t+duration*(q?.91:.56))
   f.connect(g)
   g.gain.setValueAtTime(0,t)
   g.gain.linearRampToValueAtTime(amp,t+attack)
   if(attack>.034)g.gain.linearRampToValueAtTime(.25*amp,t+attack+.52*(duration-attack))
   g.gain.exponentialRampToValueAtTime(.00005,t+duration)
   play(v,g,p,t,duration,pos,end,q?f:null)
 }
 function foley(name,count,amp,pos,rate,delay=0){
   const b=mix.bank
   return b?.hit(b.choose(name,count),amp,pos,rate,delay,bed)
 }
 function cloth(v,p,rate=jitter(),delay=0){
   if(foley('cloth',4,.016*v,p,rate,delay))return
   hit(1130*rate,520*rate,1.1,.138*v,.188,p,delay,.047)
   hit(2390*rate,1290*rate,1.3,.067*v,.151,p*.65,delay+.026,.032)
 }
 // Friction travels away from the hand. A steep, short cast zips up in
 // pitch. A long reach stretches out into a softer, falling strand.
 function payout(p,r){
   if(voices.size>=20)return
   const v=ctx.createBufferSource(),point=pan(bed,p),g=gain(point),t=ctx.currentTime
   const f=filter(730,2.59),d=.069+line.travel*1.13-.032*line.flick,rate=line.flick
   const peak=2250+2180*rate,amp=.275+.135*line.fall+.11*(1-line.flick)
   f.channelCountMode='explicit';f.channelCount=1
   v.buffer=noise;v.connect(f).connect(g)
   f.frequency.setValueAtTime((1190-610*rate)*r,t)
   f.frequency.exponentialRampToValueAtTime(peak,t+d*.69)
   f.frequency.exponentialRampToValueAtTime(730+1350*rate,t+d*1.37)
   g.gain.setValueAtTime(0,t)
   g.gain.linearRampToValueAtTime(amp*.65,t+d*.22)
   g.gain.linearRampToValueAtTime(amp,t+d*.49)
   g.gain.linearRampToValueAtTime(amp*.34,t+d*.89)
   g.gain.exponentialRampToValueAtTime(.00005,t+d*1.51)
   play(v,g,point,t,d*1.51,p,line.pos,f)
 }
 function fire(a,s,i,zip){
   const p=side*.39
   const x=a.x-s.x,z=a.z-s.z,d=hypot(x,a.y-s.y,z)||32
   const across=((i.fx||0)*z-(i.fz||0)*x)/max(8,d*.52)
   line.pos=.68*unit(across)+side*.13
   line.range=clamp(d/83)
   line.travel=max(.048,min(.123,d/650))
   line.slope=clamp(((a.y-s.y)/d-.35)*3.3)
   line.fall=clamp(-s.vy/15)
   // Kick at the wrist. Follow the braid out towards the anchor, which
   // can be on the other side of the street after a hard turn.
   // Short, steep grabs break sharply. A long cast has more time
   // for the fibres to flutter and a slower pitch decline.
   line.flick=zip?1:clamp((49-d)*.052+.41*line.slope+.15*line.fall+.17*abs(bend))
   const r=jitter()*(zip?1.28:.718+.41*line.flick+.29*line.fall)
   const amp=zip?.39:s.hookCount>1?.346+.04*abs(bend):.41
   if(!sample('cast',amp,p,r,line.pos)){
     hit(1800*r,1140*r,1.1,.265,.089,p)
     hit(3860*r,1230*r,1.1,.28,.295,p,.044,.074,line.pos)
   }
   if(voices.size<20){
     const v=ctx.createBufferSource(),point=pan(bed,p)
     const dry=.138+.205*line.flick+.051*line.fall
     const g=gain(point,dry),t=ctx.currentTime
     v.buffer=pulls[line.flick>.64?0:1]
     v.playbackRate.value=.58+.39*r+.12*line.slope
     v.connect(g)
     play(v,g,point,t,.159,p,p*.77+.23*line.pos)
   }
   hit(720*r,280*r,1.13,.163+.09*line.flick,.102,p,.002,.007)
   hit(5100*r,1700*r,2.3,.11+.052*line.flick,.064,p,.004,.003,line.pos)
   payout(p,r)
   if(zip)hit(306*r,117*r,.91,.32,.215,0,.011,.028)
 }
 function latch(){
   const r=jitter()*(1.13-.26*line.range),p=line.pos,v=1-.44*line.range
   hit(1170*r,470*r,.91,.245*v,.119,p,0,.007)
   hit(2970*r,1310*r,1.64,.184*v,.104,p,.006,.013)
   // A compact reflection from the far wall arrives after contact.
   hit(2700*r,710*r,1.02,.212*v,.11,-p*.63,.049+.121*line.range,.006)
 }
 function takeWeight(s,speed,pull){
   const fall=clamp((pull?.down||-s.vy)/40),stress=clamp((pull?.load||0)/64)
   const v=line.zip?.76:.21+.22*clamp(speed/41)+.43*fall+.14*stress
   const p=side*.25,r=jitter()*(line.zip?1.08:1.12-.54*v)
   // On shallow swings the shoulder loads before the tail of the
   // launch dies away. Let a little more grain through at the wrist.
   const quick=line.zip?0:clamp((.47-line.age)/.27)
   line.press=clamp(fall*1.24-.21+.39*quick)
   line.damp=clamp(.7*(s.clasp||0)+.3*(1-line.press))
   // Ride the friction after first contact as it stretches down the arm.
   if(!sample('grip',(.315+.365*line.press)*v,p,r,p*.47,.03-.022*line.press)){
     hit(573*r,205,1.07,.37*v,.29,p,0,.031)
     hit(1640*r,910*r,2.1,.24*v,.21,p,.011,.054)
   }
   hit((1440+1150*quick)*r,(440+510*quick)*r,1.58,(.26+.37*quick)*v,.183,p,.015,.017)
   hit(172*r+63,93,.79,(.41+.26*line.press)*v,.39,0,.011,.093)
   // The line rings briefly in response to the sharp change in load.
   // The second glove deadens the action as it closes.
   const ring=.16*v*(1-.67*line.damp)
   hit((1440+900*stress)*r,580-220*quick,8.5,ring,.194,p,.022,.009,-p*.2)
   hit((3090-930*quick)*r,1420,4.4,ring*.76,.137,p,.036,.028)
   cloth(.92*v,-p,.97*r,.044)
 }
 function release(tension,transfer){
   const v=(.34+.66*tension)*(transfer?.58:1),p=side*.35,r=jitter()*(1.11-.2*tension)
   const flick=line?.flick??.5
   if(!sample('release',.194*v,p,r*(.85+.34*flick),p*1.86,.097-.051*flick,1350+1130*tension+430*flick)){
     hit(1580*r,560*r,1.4,.24*v,.234,p,0,.05)
     hit(620*r,1840*r,1.1,.28*v,.203,p,.017,.039,p*1.86)
   }
   if(!transfer){
     releaseAt=ctx.currentTime
     if(tension>.55)cloth(.81*v,-p,.97*r,.042)
   }
 }
 function sweep(v,p,rate){
   const r=rate*jitter()
   swishAt=ctx.currentTime
   if(!sample('swish',v*.262,p,r,-p,.127/r,1300+1620*v)){
     hit(440*r,142*r,.84,.67*v,.55/r,p,0,.16/r,-p)
     hit(1130*r,450*r,1.1,.23*v,.39/r,p,.026,.104/r,-p)
   }
 }
 function touchdown(force){
   const v=clamp((force-1.6)/22),r=jitter()
   if(!foley(force>7?'hardLand':'softLand',2,.054+.064*v,0,r*(1-.22*v)))
     hit(920,235,1,.22+.52*v,.24,0)
   hit(122*r,48,0,.048+.207*v,.21+v*.19,0,.002,.008)
   if(v>.18){
     if(!foley('scuff',3,.033*v,.16,.92*r,.058))hit(1690,610,.81,.20*v,.38,.13,.04,.028)
     foley('cloth',4,.021*v,-.17,.8*r,.105)
   }
 }
 function boot(wall,v,p,r){
   if(!foley(wall?'stone':'concrete',4,.048*v,p,r)){
     hit(719*r,247,.92,.3*v,.167,p)
     hit(130*r,65,0,.061*v,.13,p)
   }
 }
 function glove(v,p,delay=0){
   const r=jitter()
   hit(1820*r,430*r,.89,.22*v,.121,p,delay,.005)
   hit(325*r,109,0,.032*v,.078,p,delay)
 }
 function footsteps(s,wall,dt,now){
   const speed=wall?(wall.speed??hypot(s.vx,s.vy,s.vz)):hypot(s.vx,s.vz)
   const prev=phase,run=clamp(wall ? wall.run??speed/7 : (speed-1.8)/8.2)
   // Track the pose even during a stop. Resetting to zero there invents
   // a left footfall on resume. On walls each boot precedes the opposite
   // palm by .018 cycles. The two contacts read as one weighted beat.
   if(wall?.wallPhase!=null)phase=(wall.wallPhase+.018)%1
   else if(s.gaitCycle!=null)phase=s.gaitCycle
   else if(speed>.15)phase=(phase+min(2.65,.64+speed*.255)*min(dt,.12))%1
   if(!(wall?previous?.wall:previous?.ground)||speed<.15||now<stepAt||(prev<.5)===(phase<.5))return
   stepAt=now+(wall ? .095 : .118)
   const p=phase<.5?.135:-.135,r=jitter()
   if(wall){
     boot(true,.32+.34*run,-p,r*(1.16+.07*run))
     if(run<.98)glove(.58*(1-run),p*1.5,.031-.015*run)
   }else{
     const v=.36+.23*clamp(speed/2)+.41*run
     boot(false,v,p,r*(.975+.086*run))
     if(p>0)foley('cloth',4,.014*v,-p,.96*r,.042)
   }
 }
 function contacts(s,ground,wall,dt,now){
   const m=s.mantle,prev=previous
   if(m){
     // Catch the lip, drag the sleeve over it, then load the first boot.
     // Key these off motion, so interrupting a pull cancels later beats.
     if(!prev)return
     if(m.down){
       if(prev.mantle==null)boot(false,.44,.09,1.04*jitter())
       if(prev.mantle>.68&&m.t<=.68)foley('cloth',4,.016,.08,jitter())
       if(prev.mantle>.52&&m.t<=.52){glove(.65,.1);glove(.5,-.13,.047);gripAt=now+.17}
       return
     }
     if(prev.mantle==null&&now>=gripAt){
       glove(.92,-.13);glove(.57,.15,.038);gripAt=now+.14
     }
     if((prev.mantle??0)<.29&&m.t>=.29)foley('cloth',4,.018,.07,.99*jitter())
     if((prev.mantle??0)<.76&&m.t>=.76){
       boot(false,.73,.105,.94*jitter());stepAt=now+.14
     }
     return
   }
   if(wall&&prev&&!prev.wall&&now>=gripAt){
     const force=clamp(-(prev.vx*wall.x+prev.vz*wall.z)/19)
     glove(.85+.43*force,.12)
     boot(true,.48+.44*force,-.11,1.06*jitter())
     gripAt=now+.14;stepAt=now+.105
   }else if(prev?.wall&&!wall&&!ground&&s.launchTime<.15&&s.vx*prev.nx+s.vz*prev.nz>4){
     hit(172*jitter(),65,0,.08,.15,0)
     if(!foley('scuff',3,.037,-.11,1.21*jitter()))hit(1620,480,.86,.22,.2,-.11)
     foley('cloth',4,.018,.15,1.15*jitter(),.02)
   }else if(ground&&prev&&!prev.ground&&prev.mantle==null&&now-landAt>.16){
     const force=max(s.impact||0,-prev.vy)
     if(force>1.6){touchdown(force);landAt=now;stepAt=now+.14}
   }else if(prev?.ground&&!ground&&!wall&&s.vy>3){
     hit(205,74,0,.087,.146,0)
     foley('swish',2,.028,.04,1.08*jitter())
   }
   if(ground||wall)footsteps(s,wall,dt,now)
 }
 // The visual line waits for the hand to clear the body. Distinguish
 // the distant ferrule landing from the later load at the shoulder.
 function cable(a,s,i,dt,now,speed,load,pull,near){
   const zip=!!(s.zip||s.climb?.tow),hand=(a?.side||s.side||1)<0?-1:1
   const changed=a?(!line||hand!==side||a.x!==line.x||a.z!==line.z||a.y!==line.y||
     zip!==line.zip||s.hookCount!==line.hook):!!line
   if(changed){
     if(previous&&line?.cast&&now-shotAt>.062)release(previous.load,!!a)
     line=null
     if(a){
       const age=s.climb?.tow?.age??(zip?s.zipTime:s.swingTime)??0
       const resumed=!previous&&age>.092
       side=hand
       line={x:a.x,y:a.y,z:a.z,hook:s.hookCount,zip,age:resumed?age:0,cast:resumed,
         latched:resumed,loaded:resumed&&load>.4,passed:resumed&&s.vy>=0,clasped:resumed&&s.clasp>.8}
       if(!resumed&&(s.aiming??s.casting)&&now-shotAt>.1)cloth(.8,side*.23,1.26*jitter())
     }
   }
   if(!a)return changed
   if(!line.cast&&!(s.aiming??s.casting)&&now-shotAt>.104){
     line.cast=true;shotAt=now
     fire(a,s,i,zip)
   }
   if(!line.cast)return changed
   line.age+=min(.08,dt)
   if(!line.latched&&line.age>=line.travel){line.latched=true;latch()}
   if(!line.clasped&&s.clasp>.82){
     line.clasped=true
     glove(.57,-side*.117);cloth(.66,-side*.26,1.11*jitter())
     hit(1580,570,1.51,.158,.124,-side*.14,.024,.008)
   }
   const force=pull?.load||0
   if(!line.loaded&&line.latched&&line.age>.124&&(load>.54||force>29)&&now-loadAt>.31){
     takeWeight(s,speed,pull);line.loaded=true;loadAt=now
   }
   if(s.winding&&!previous?.winding){
     cloth(1.3,-side*.24,1.06*jitter())
     hit(470,202,1.12,.29,.22,side*.19,0,.052)
   }
   // Lead the bottom of the arc by the attack of the passing sound.
   // A straight haul or a release on slack line never gets this beat.
   if(!zip&&line.loaded&&!line.passed&&now-loadAt>.102&&speed>19&&
      (pull?.down>3||previous?.vy<0)&&(s.vy>=-max(3,(force-25)*.16)||pull?.left<.52)){
     line.passed=true
     const drop=clamp(((pull?.down||0)-14)/21)
     const v=.36*clamp((speed-25)/26)+.4*near+.63*drop+.43*abs(bend)
     if(v>.51&&now-swishAt>.95)
       sweep(min(1.14,v),-side*(.35+.28*near),.75+.19*near-.15*drop)
   }
   return changed
 }
 // Keep the accent tied to the animated tuck. If a dive, a zip or a
 // landing interrupts a trick there is no queued rotation to play later.
 function flight(s,i,now,speed){
   const manual=Number.isFinite(s.trick)
   const style=manual?(s.rollDir?'roll':s.reverse?'back':'front'):s.autoStyle
   if(line||s.grounded||s.climb||s.mantle||s.wall)return 0
   const span=(manual?s.trickSpan:s.airSpan)||1
   const u=style?clamp(manual?s.trick/span:s.autoPhase||0):0
   if(!previous)return u
   const strength=clamp(speed/45)
   if(style){
     const roll=style==='roll'||style==='risingTurn',twist=style==='twist',flare=style==='flare'||style==='loft'
     const sign=manual&&roll?Math.sign(s.rollDir):side
     const crest=twist?.45:style==='risingTurn'?.26:roll?.34:flare?.41:style==='back'?.235:.32
     const rate=min(1.53,max(.8,(style==='bank'?.97:twist?1.39:1.205)/Math.sqrt(span)))
     const attack=max(.074,crest-.18/(rate*span))
     if(style==='bank'&&previous.turn<.174&&u>=.174&&now-swishAt>.59)
       sweep(.69*strength,-Math.sign(bend||sign)*.72,rate)
     if(previous.turn<attack&&u>=attack&&now-swishAt>(manual?.48:.9)&&
        (manual||roll||twist||!flare&&span>1.46||style==='back'&&span>1.27&&s.hookCount===1))
       sweep((.36+.4*strength)*(manual?1.1:twist?.92:.69),sign*(roll||twist?.59:.29),rate)
     if(previous.turn<.704&&u>=.704&&span>1&&(manual||roll))cloth(.69*strength,-sign*.32)
   }
   if(s.catchWeight>.38&&previous.reach<=.38){
     const hand=s.nextLine?.side||-side
     cloth((hand===side?.37:.61)+.19*strength,hand*.37,1.21*jitter())
   }
   if((i.dive&&!previous.dive||s.plunge>.27&&previous.drop<=.27)&&speed>15&&now-swishAt>.76){
     cloth(.82,-side*.26)
     sweep(.34+.23*strength,side*.24,1.13)
   }
   return u
 }
 function gate(g,now){
   // A menu or camera cut can stop ticking without a final update.
   g.cancelScheduledValues(now)
   g.setTargetAtTime(1,now,.012)
   g.setTargetAtTime(0,now+.26,.054)
 }
 function power(s,i,now,speed,load,pull,near,turn){
   const wind=clamp((speed-5)/43),fall=clamp(-s.vy/47)
   const bank=((i.fx||0)*s.vz-(i.fz||0)*s.vx)/max(1,speed)
   const gust=1+sin(now*4.4)*.088+sin(now*17.3)*.068+sin(now*8.2)*.083
   const eddy=sin(now*3.7+1.4*sin(now*1.6))
   const stress=clamp((pull?.load||0)/90),drive=clamp(pull?.drive||0)
   const stressWind=load*(.63+.37*stress)
   const apex=!line&&!s.grounded&&!s.wall?clamp(1-abs(s.vy)/13):0
   const skim=near*wind**2
   // The filter tracks the actual direction of travel through vertical,
   // then closes as the boots pass and the rider floats out over the rise.
   const vertical=unit(s.vy/19+.15*drive)
   const pressure=clamp((pull?.time||0)/.27)*(1-vertical*vertical)
   const arc=pressure*(.57+.36*clamp((pull?.down||0)/30)+.24*near)
   const spin=turn?sin(turn*Math.PI)**2*(s.autoStyle==='flare'?.19:s.trick!=null?.78:.43):0
   const direction=turn?2*turn-1:vertical
   const wave=clamp(.73*arc+spin+.71*abs(bend))
   const force=wind**1.37*gust*(.87+(.17+.13*eddy)*fall-.1*stress-.08*arc-.57*apex-.1*drive+.169*near)
   const flutter=sin(now*29.31+5*sin(now*5.18))
   field.pan.setTargetAtTime(unit(bank*.43+bend*.28+.13*eddy*fall),now,.128)
   const hand=turn&&s.rollDir&&s.trick!=null?Math.sign(s.rollDir):side
   shoulder.pan.setTargetAtTime(unit(direction*hand*.65+bend*.41),now,.086)
   const open=now-releaseAt
   const cloth=!line&&!s.grounded&&!s.wall?clamp(open/.13)*clamp((.61-open)/.36):0
   strand.pan.setTargetAtTime(cloth?hand*unit(.39-1.38*turn):side*.42,now,.067)
   exciter.playbackRate.setTargetAtTime(.66+.32*wind+.095*gust-.09*wave*direction,now,.11)
   baffle.frequency.setTargetAtTime(1160+wind*920+skim*1240+fall*(310+670*eddy)-620*vertical,now,.106)
   rumble.hz.setTargetAtTime(72+wind*42+fall*(19+13*eddy)-13*vertical,now,.115)
   rumble.level.setTargetAtTime(.398*force*(1+.22*fall+.12*skim),now,.116)
   rush.hz.setTargetAtTime(247+wind*141+skim*112+fall*(46+54*eddy)-114*vertical,now,.098)
   rush.level.setTargetAtTime((.115+.088*skim+.052*fall)*force,now,.098)
   wake.hz.setTargetAtTime((360+94*wind+77*near+140*spin)*(1-.56*direction),now,.083)
   wake.level.setTargetAtTime((.222*wind+.078)*wave*gust,now,.088)
   air.hz.setTargetAtTime(675+wind*520+fall*345+(i.dive?370:0)+119*flutter-280*vertical,now,.087)
   air.level.setTargetAtTime((.041+.027*skim+.015*flutter)*force,now,.078)
   const damp=line?.damp||0,press=line?.press||0
   const takeup=line?.loaded?clamp(1-(now-loadAt)/(.27+.14*press)):0
   const fibre=640+690*stressWind+378*wind+372*drive+(i.reel?290:0)+415*press
     +takeup*(171*flutter-254-583*press)
   const fluttering=cloth*(.061+.043*spin+.026*flutter)
   silk.hz.setTargetAtTime(cloth?1880+510*spin+221*flutter:fibre,now,.061)
   const strain=(.053*stressWind+.103*takeup*(1+.41*flutter))*(1-.38*damp)*(s.winding||i.reel?1.41:1)
   silk.level.setTargetAtTime((fluttering+strain)*wind*gust,now,.051)
   gate(bed.gain,now);gate(windBus.gain,now)
 }
 function silence(now){
   for(const bus of [bed,windBus]){
     bus.gain.cancelScheduledValues(now)
     bus.gain.setTargetAtTime(0,now,.009)
   }
   for(const v of voices)v.stop(now+.025)
   armed=false;releaseAt=-1;bend=0
 }
 function unlock(){
   if(ended||parked)return
   k.wakeSound?.()
   if(!ctx&&k.swingMix?.ctx)init()
 }
 function update(s,i={},dt=1/60){
   if(ended||parked||!k.swingMix?.ctx)return
   if(!ctx)init()
   const now=ctx.currentTime
   if(!mix.active()||ctx.state!=='running'||k.photo?.active||k.arrival?.active||k.menu?.open||k.directory?.open||document.hidden){
     if(armed)silence(now)
     return
   }
   const a=s.climb?.tow||s.zip?.target||s.zip||s.anchor,ground=!!s.grounded,speed=hypot(s.vx,s.vy,s.vz)
   if(!Number.isFinite(speed))return
   const load=s.zip||s.climb?.tow?1:s.anchor?clamp(s.tension||0):0
   const near=clamp((19-(s.y-(s.floor??s.y-19)))/16)
   const pull=s.anchor&&s.pull?.anchor===s.anchor?s.pull:null
   if(armed&&(s.time<previous?.time||now-windAt>.53))silence(now)
   if(!armed){
     armed=true;previous=null;windAt=-1;phase=s.gaitCycle??0
     // A mute or pause may have spanned a contact. Do not replay it.
     if(line&&a&&line.x===a.x&&line.y===a.y&&line.z===a.z){
       line.latched=line.cast=true
       line.loaded ||= load>.4
       line.passed ||= s.vy>=0
       line.clasped ||= s.clasp>.8
     }
   }
   const turnRate=previous&&speed>15?(previous.vx*s.vz-previous.vz*s.vx)/
     max(1,(s.vx*s.vx+s.vz*s.vz)*dt*1.85):0
   bend+=((s.wall||ground?0:unit(turnRate))-bend)*min(1,dt*9)
   const changed=cable(a,s,i,dt,now,speed,load,pull,near)
   const turn=flight(s,i,now,speed)
   const wall=!ground&&!s.mantle&&(s.climb||s.wallRun&&s.wall)
   contacts(s,ground,wall,dt,now)
   if(windAt<0||now-windAt>.026||changed){
     power(s,i,now,speed,load,pull,near,turn);windAt=now
   }
   previous??={}
   previous.time=s.time;previous.turn=turn;previous.load=load
   previous.winding=!!s.winding;previous.dive=!!i.dive
   previous.reach=s.catchWeight||0;previous.drop=s.plunge||0
   previous.ground=ground&&!s.mantle
   previous.vx=s.vx;previous.vy=s.vy;previous.vz=s.vz
   previous.wall=!!wall;previous.nx=wall?.x;previous.nz=wall?.z;previous.mantle=s.mantle?.t
 }
 function park(on){
   if(ended||parked===!!on)return
   parked=!!on
   if(!parked)return
   previous=line=null
   phase=bend=0;side=1
   windAt=shotAt=landAt=loadAt=stepAt=gripAt=swishAt=releaseAt=-1
   if(!ctx)return
   // Stop only this traversal graph. The city owns the context, mixer
   // and limiters. Keep decoded clips and the prepared noise for re-entry.
   // Capture these nodes so a fast second toggle cannot tear down a new
   // graph when the old fade ends, including delayed city foley in bed.
   const t=ctx.currentTime
   silence(t)
   voices.clear()
   const retired=[exciter,bed,windBus,baffle,field,shoulder,strand]
   const disconnect=()=>{for(const node of retired)node.disconnect()}
   if(ctx.state==='running')exciter.onended=disconnect
   else disconnect()
   exciter.stop(t+.049)
   ctx=mix=null
 }
 function dispose(){
   park(true);ended=true
 }
 return {unlock,update,park,dispose}
}
