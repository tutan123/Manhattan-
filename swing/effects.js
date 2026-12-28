'use strict'
// Kestrel's silk line, contact flecks, drifting air and landing grit share
// a single depth-tested strip batch. All coordinates supplied here are metres.
window.SwingEffects=function SwingEffects(k){
 const {T,scene,camera}=k,V=T.Vector3,{sin,cos,min,max,PI}=Math
 const steps=k.eco?36:56,capacity=k.eco?24:56
 const clamp=x=>max(0,min(1,x)),ease=x=>{x=clamp(x);return x*x*(3-2*x)}
 // The outer fibres leave the load-bearing thread and rejoin it. Unequal
 // lengths and opposite lays keep the little eyes from repeating. Metres
 // from the glove, span, lift, phase, turn, gauge, subdivisions, fold.
 const splits=[
   [.016,.33,.021, .15, 5.2, .0030,14,.06],
   [.042,.30,.024, 2.3, 3.8, .0027,12,.05],
   [.085,.21,.038, 1.5,-3.6, .0023,12,.16],
   [.13, .13,.042,  .9, 3.1, .0018,13,.28],
   [.20, .26,.029, 4.8,-6.0, .0023,13,.06],
   [.21, .14,.032, 2.5,-3.1, .0020,10,.19],
   [.28, .64,.016,  .9, 5.8, .0024,15,.01],
   [.38, .31,.025, 3.2,-3.1, .0020, 9,.21],
   [.53, .20,.040, 1.7, 4.4, .0021,12,.23],
   [.75, .24,.034, 2.1,-3.6, .0025,11,.13],
   [.81, .15,.039, 4.3, 4.8, .0021,12,.25],
   [.86, .22,.026, 1.6, 4.3, .0024,10,.08],
   [.97,1.13,.013, 1.6, 5.5, .0026,15,.01],
   [1.22,.46,.026, 1.2,-3.5, .0026,10,.04],
   [1.42,.16,.031, 3.3, 4.8, .0020,10,.19],
   [1.90,.37,.037, 4.9, 4.6, .0029,12,.08],
   [2.02,.20,.048, 1.0,-3.9, .0021,12,.23],
   [2.06,.21,.037, 2.8,-4.9, .0026,12,.18],
   [2.48,1.46,.017, 2., 8.9, .0027,17,.01],
   [2.81,.26,.051, 4.6,-5.6, .0029,10,.24],
   [3.64,.63,.032,  .5, 5.7, .0030,12,.06],
   [3.98,.38,.042, 1.9,-3.2, .0026,10,.14],
   [5.24,.48,.044, 2.9, 5.2, .0027,10,.07],
   [7.10,.86,.034, 3.9,-5.1, .0030,12,.08]
 ]
 // Bake the short curls in the transverse plane. Only the changing
 // frame, slack and grip need to be evaluated while swinging.
 let fibrePairs=0,longest=8
 const curls=splits.map(([start,width,radius,spin,turn,gauge,segments,fold])=>{
   const n=k.eco?Math.ceil(segments*.60):segments
   longest=max(longest,n);fibrePairs+=n+1
   const shape=Array.from({length:n+1},(_,i)=>{
     const v=i/n,dome=4*v*(1-v),angle=spin+turn*v+.31*sin(7*v+spin)
     const lift=radius*sin(PI*v)*(.80+.20*cos(10*v+spin))
     return {u:v+fold*sin(2*PI*v),x:lift*cos(angle),y:lift*sin(angle),
       r:gauge*(.68+.32*dome),a:.50+.30*dome,shine:.79+.19*cos(spin+v*turn)}
   })
   return {start,width,n,shape}
 })
 const material=new T.ShaderMaterial({
   name:'Kestrel · pearl fibre',transparent:true,depthWrite:false,side:T.DoubleSide,
   uniforms:{pixels:{value:1080},sunAxis:{value:new V(-.395,1.18,.84).normalize()},day:{value:1}},
   vertexShader:`
    #include <common>
    #include <logdepthbuf_pars_vertex>
    attribute vec3 axis;
    attribute vec4 detail;
    uniform float pixels;
    uniform vec3 sunAxis;
    uniform float day;
    varying vec4 style;
    varying float part;
    void main(){
      vec3 p=(modelViewMatrix*vec4(position,1.)).xyz;
      vec3 t=mat3(modelViewMatrix)*axis;
      // Derivative of the projected tangent, including the foreshortening
      // term. Expand perpendicular to it in the view plane.
      float d=max(-p.z,.05);
      vec2 dir=t.xy*d+t.z*p.xy;
      vec2 n=vec2(-dir.y,dir.x)*inversesqrt(max(dot(dir,dir),1.e-12));
      float metric=2.*d/(pixels*projectionMatrix[1][1]);
      part=detail.z;
      float size=clamp(pixels/1080.,.80,1.9);
      float rad=abs(detail.x)/metric;
      float shine=detail.w;
      if(part<.5){
        // A minimum projected core, plus finer threads whose *coverage*
        // can fall below one pixel. No additive blending or bloom.
        if(part<-.5)rad=clamp(rad,.135*size,2.4);
        else rad=clamp(rad,.72*size,5.);
        vec3 h=mat3(viewMatrix)*sunAxis-normalize(p);
        float g=dot(t,h);
        float lobe=1.-clamp(g*g/max(1.e-10,dot(t,t)*dot(h,h)),0.,1.);
        shine*=mix(.50,1.,day)*(.88+.26*lobe*lobe*lobe*lobe);
      }else rad=clamp(rad,.52*size,26.);
      float edge=sign(detail.x)*(rad+(part<.5?2.:1.));
      p.xy+=n*edge*metric;
      gl_Position=projectionMatrix*vec4(p,1.);
      float a=detail.y*smoothstep(.18,.92,d);
      if(part>1.5&&part<2.5){
        // Air wisps only register at the edges of vision. Keep the hero,
        // target and aim area clear, even during a fast camera turn.
        vec2 uv=abs(gl_Position.xy)/d;
        a*=smoothstep(.42,.88,max(uv.x,uv.y))*smoothstep(2.,5.,d);
      }
      style=vec4(edge,rad,a,shine);
      #include <logdepthbuf_vertex>
    }`,
   fragmentShader:`
    #include <common>
    #include <logdepthbuf_pars_fragment>
    varying vec4 style;
    varying float part;
    // Integrate a narrow, symmetric pixel filter over a signed interval.
    // Two moving edges preserve subpixel area even at a glancing angle.
    float cover(float x,float r,float w){
      return smoothstep(-w,w,x+r)-smoothstep(-w,w,x-r);
    }
    void main(){
      #include <logdepthbuf_fragment>
      float x=style.x, r=style.y, a=style.z, f=style.w;
      float edge=abs(x), u=x/r;
      vec3 pigment;
      if(part<.5){
        float fine=1.-step(-.5,part);
        // Feather the bright core across adjacent samples to keep its
        // apparent width steady over the city, even without multisampling.
        float aa=mix(1.03,.81,fine);
        float fibre=cover(x,r,aa);
        float rim=cover(x,r+.91,aa)*(1.-fibre)*mix(.72,.15*smoothstep(.1,.58,r),fine);
        float relief=smoothstep(.65,2.,r);
        float crown=1.-smoothstep(.13,1.08,abs(u+.07));
        float glint=1.-smoothstep(.02,.52,abs(u+.24));
        vec3 silk=mix(vec3(.225,.28,.354),vec3(.94,.902,.832),
                      mix(.93,crown,relief))+
                  vec3(.51,.53,.54)*mix(.41,glint,relief);
        // The shadow side reads against the sky. Mix in coverage space
        // so a bright hair crossing a dark facade keeps the same width.
        pigment=mix(vec3(.021,.026,.033),silk*f,fibre/max(.0001,fibre+rim));
        a*=fibre+rim;
      }else{
        a*=1.-smoothstep(r-.65,r+.65,edge);
        float tip=max(0.,4.*f*(1.-f));
        a*=tip*(1.-smoothstep(.1,1.,abs(u)));
        pigment=part<1.5?vec3(1.28,1.22,1.12):
                part<2.5?vec3(.71,.83,.96):vec3(.50,.405,.311);
      }
      gl_FragColor=vec4(pigment,a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
 })
 material.forceSinglePass=true
 const geo=new T.BufferGeometry()
 // One live line and, on a handoff, one shorter-lived return. Reserve a
 // few points at each cuff for a second grip and the unweighted end.
 const pairs=2*(steps+1+fibrePairs+16)+capacity*2
 const indices=new T.BufferAttribute(new Uint16Array(6*pairs),1).setUsage(T.DynamicDrawUsage)
 geo.setIndex(indices)
 function buffer(key,n){
   const a=new T.BufferAttribute(new Float32Array(2*n*pairs),n).setUsage(T.DynamicDrawUsage)
   geo.setAttribute(key,a)
   return a
 }
 const pos=buffer('position',3),axis=buffer('axis',3),detail=buffer('detail',4)
 const buffers=[indices,pos,axis,detail],ranges=buffers.map(()=>({start:0,count:0}))
 const mesh=new T.Mesh(geo,material)
 mesh.name='Kestrel · line and slipstream'
 mesh.frustumCulled=false;mesh.raycast=()=>{};mesh.renderOrder=4;mesh.visible=false
 scene.add(mesh)
 let count=0,used=0,strandSteps=0,visible=true,parked=false,disposed=false
 function pair(p,t,r,a,kind,phase,link){
   const i=count
   pos.setXYZ(i,p.x,p.y,p.z);pos.setXYZ(i+1,p.x,p.y,p.z)
   axis.setXYZ(i,t.x,t.y,t.z);axis.setXYZ(i+1,t.x,t.y,t.z)
   detail.setXYZW(i,-r,a,kind,phase);detail.setXYZW(i+1,r,a,kind,phase)
   if(link){
     const ix=indices.array
     ix[used++]=i-2;ix[used++]=i-1;ix[used++]=i
     ix[used++]=i;ix[used++]=i-1;ix[used++]=i+1
   }
   count+=2
 }
 const rope=()=>({on:false,end:new V(),hand:new V(),bow:new V(),across:new V(),offset:new V(),
   side:1,age:0,travel:0,progress:0,twist:0,ripple:0,phase:0,clock:0,
   opening:0,clasp:0,load:0,pluck:-1})
 const freeOrigin=new V(),freeVelocity=new V(),freePull=new V()
 const line=rope(),tail=rope(),path=Array.from({length:steps+1},()=>new V())
 const us=path.map((_,i)=>i/steps*(.08+.92*i/steps))
 const loose=Array.from({length:longest+1},()=>new V())
 const delta=new V(),bend=new V(),normal=new V(),tangent=new V(),up=new V(0,1,0)
 const grip=new V(),other=new V(),draft=new V(),forward=new V(),tip=new V()
 const warp=new V(),weft=new V()
 const centre=new V(),last=new V(),velocity=new V(),hand=new V()
 let seed=825413,emitted=0,stock=0,prevGround=true,prevVy=0,started=false
 function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const sparks=Array.from({length:capacity},()=>({p:new V(),v:new V(),t:new V(),life:0}))
 function mote(kind,at,v,t,life,width,opacity){
   const q=sparks[stock++%capacity]
   q.p.copy(at);q.v.copy(v);q.t.copy(t);q.life=life;q.age=0
   q.kind=kind;q.width=width;q.opacity=opacity
 }
 // The controller supplies the loaded wrist directly. The second emitter
 // is only needed for a clasp or an interrupted cast onto the other hand.
 let left,rightGrip
 function emitter(side,out){
   if(left===undefined){
     const rig=scene.children.find(o=>o.name==='Kestrel')
     left=rig?.getObjectByName('emitterL')||null
     rightGrip=rig?.getObjectByName('emitterR')||null
   }
   const node=side<0?left:rightGrip
   if(!node)return false
   out.setFromMatrixPosition(node.matrixWorld)
   return true
 }
 // Keep all subdivisions on the actual rendered curve, including the
 // first and last vertex of each split. Distances are measured from the
 // hand so the braid doesn't swim up the thread as the span changes.
 function braid(c,span,opacity,energy,tension,phase){
   const open=(1.14+.53*energy+.19*(1-tension))*ease(span*2)
   const angle=c.twist+.16*sin(c.clock*4.3+c.twist)+energy*.53*sin(phase)
   const x=cos(angle)*open,y=sin(angle)*open
   warp.copy(c.across).multiplyScalar(x).addScaledVector(normal,y)
   weft.copy(normal).multiplyScalar(x).addScaledVector(c.across,-y)
   const spacing=1+.14*sin(c.twist)
   // During the first load, each little eye stretches and flattens
   // as the tension wave passes. Preserve its endpoints on the core.
   for(const curl of curls){
     const start=curl.start*spacing,width=curl.width*spacing,n=curl.n
     if(start>=span)break
     const extent=min(width,span-start)
     const fade=opacity*ease(extent/width*1.7)
     const damp=1-.29*tension*(c.pluck<0?0:ease((c.clock-c.pluck-start/52)*14))
     let j=0
     for(let i=0;i<=n;i++){
       // Small flecks fold back on themselves in the open sections of
       // the weave. Walk the chord backwards only inside a fold.
       const v=curl.shape[i],u=(start+v.u*extent)/span
       while(j<steps-1&&us[j+1]<u)j++
       while(j>0&&us[j]>u)j--
       loose[i].lerpVectors(path[j],path[j+1],(u-us[j])/(us[j+1]-us[j]))
         .addScaledVector(warp,v.x*damp).addScaledVector(weft,v.y*(2-damp))
     }
     for(let i=0;i<=n;i++){
       tangent.subVectors(loose[min(n,i+1)],loose[max(0,i-1)])
       const v=curl.shape[i]
       pair(loose[i],tangent,v.r,fade*v.a,-1,v.shine,i>0)
     }
   }
 }
 function cuff(c,opacity,clasp){
   grip.copy(c.hand)
   if(clasp>.83&&emitter(-c.side,other)){
     tangent.subVectors(other,c.hand)
     const along=-tangent.dot(forward)
     const gap=draft.copy(tangent).addScaledVector(forward,along).length()
     const close=ease((clasp-.83)/.14)*ease((.24-gap)/.15)*ease((along+.04)/.13)*ease((.34-along)/.12)
     if(close>.005){
       grip.lerp(other,close)
       pair(c.hand,tangent,.0088,opacity,0,1,false)
       pair(grip,tangent,.0083,opacity,0,.94,true)
     }
   }
   // A very short free end trails the fist. Leave along the load axis,
   // then turn down into the local air stream and taper to nothing.
   draft.copy(velocity).multiplyScalar(-.025);draft.y-=1.05;draft.normalize()
   const flick=.056*sin(15*c.clock+c.twist)+.028*c.side
   for(let i=0;i<=8;i++){
     const v=i/8
     loose[i].copy(grip).addScaledVector(forward,-.21*v*(1-.53*v))
       .addScaledVector(draft,.298*v*v).addScaledVector(c.across,flick*v*v)
   }
   for(let i=0;i<=8;i++){
     tangent.subVectors(loose[min(i+1,8)],loose[max(i-1,0)])
     const v=i/8
     pair(loose[i],tangent,.0074*(1-.67*v),opacity*(1-ease((v-.64)/.36)),-1,.97,i>0)
   }
 }
 function fibre(c,returning,tension,excess=0,clasp=0){
   delta.subVectors(c.end,c.hand)
   const len=delta.length(),f=c.progress,span=len*f
   if(span<.05)return
   if(!count)strandSteps=steps
   forward.copy(delta).multiplyScalar(1/len)
   // Transport the frame along the changing chord. A fresh cross with up
   // every frame would flip the twists at the bottom of a vertical swing.
   c.across.addScaledVector(forward,-c.across.dot(forward))
   if(c.across.lengthSq()<.0001){
     c.across.crossVectors(forward,up)
     if(c.across.lengthSq()<.0001)c.across.set(1,0,0)
   }
   c.across.normalize();normal.crossVectors(forward,c.across).normalize()
   const peel=returning&&c.peel
   const wake=peel?ease(c.age/.093):returning?ease((1-f)*4):1-ease((c.age-c.travel+.008)/.195)
   const energy=wake*ease(span/5)
   if(returning){
     clasp=c.clasp*(1-wake);tension=c.load*(1-wake)
   }else{
     if(c.pluck<0&&tension>.42)c.pluck=c.age
     c.clasp=clasp;c.load=tension;c.opening=energy
   }
   const opening=returning?energy+c.opening*(1-wake):energy
   // Keep just the unrecovered part of the slack. For a shallow
   // parabola the extra line length is approximately 8*sag²/(3L).
   const sag=excess>0?min(.058*span,2.1,.30*Math.sqrt(.375*excess*span))
     *ease(f)*(1-ease(tension)):0
   const lag=min(1,span/12)*(.0016+.0068*energy+.014*sag)
   bend.copy(velocity).multiplyScalar(-lag)
   bend.y-=min(span*.026,.19*energy+.095*(1-tension))+sag
   bend.addScaledVector(forward,-bend.dot(forward))
   if(!returning){
     c.bow.copy(bend)
     c.ripple=.33*energy*(1-.50*tension)
     c.phase=-c.age*24+c.twist
   }else bend.lerp(c.bow,1-wake)
   const ripple=returning?c.ripple*(1-wake)+.47*energy:c.ripple
   const phase=returning?c.phase+c.age*28:c.phase
   // The free tip rolls out of the cast, settles at the anchor and
   // springs back across the chord as soon as the load comes off.
   const lift=peel?0:returning?1.04*energy*ease(f*2):.46*sin(PI*f)*energy
   tip.copy(c.across).multiplyScalar(c.side*lift*cos(phase))
     .addScaledVector(normal,lift*.74*sin(phase))
   if(returning)tip.lerp(c.offset,1-wake)
   else c.offset.copy(tip)
   const opacity=peel?.94*(1-ease((c.age/c.travel-.17)/.83)):
     returning?(.985-.055*wake)*ease(f*1.46):.985
   const throwCurl=(.060*opening+(returning?.018*energy:0))*(1-.56*tension)
   for(let i=0;i<=steps;i++){
     const u=us[i],curve=4*u*(1-u),d=u*span
     const wave=ripple*curve*(.67+.61*u),a=phase+u*(12.9-3.6*u)
     path[i].copy(c.hand).addScaledVector(delta,u*f).addScaledVector(bend,curve)
       .addScaledVector(c.across,c.side*wave*sin(a)).addScaledVector(normal,.66*wave*cos(a))
       .addScaledVector(tip,u*u)
     if(c.pluck>=0&&c.clock-c.pluck<.52){
       // Take up the slack progressively instead of turning a moving
       // coil into a perfectly straight chord as the line goes taut.
       const at=c.clock-c.pluck,lag=d-at*52
       const pulse=(1-ease(Math.abs(lag)/(1.84+.14*d)))*(1-u)
       if(pulse>0){
         const drift=.063*pulse*ease(d/.64)*ease(at/.04)*(1-ease(at/.52))
         path[i].addScaledVector(c.across,drift*c.side*(1+.21*sin(2.7*lag)))
           .addScaledVector(normal,.59*drift*sin(lag*1.42))
       }
     }
     if(peel&&d<12){
       // Stretch runs up the released part of the line. The wall end
       // stays put. A travelling bend carries the slack out of the grip.
       const w=c.age*38-d,amp=.21*(1-u)*ease(d/.74)*ease(w/2)*(1-ease((w-1)/6))
       path[i].addScaledVector(c.across,c.side*amp*sin(w*1.42))
         .addScaledVector(normal,amp*.41*cos(w*1.42))
     }
     // One turn pays out near the fist. Its wavelength stays in metres
     // even when the far end of a long cast disappears out of frame.
     if(throwCurl>0&&d<2.5){
       const lift=throwCurl*ease(d/.58)*(1-ease((d-.42)/2.08))*ease((span-d)/.7)
       const turn=phase+3.17*d
       path[i].addScaledVector(c.across,c.side*lift*cos(turn)).addScaledVector(normal,lift*sin(turn))
     }
   }
   // The continuous, load-bearing ribbon always comes first. Denser
   // near-glove samples show the taper where the fibres gather.
   for(let i=0;i<=steps;i++){
     const u=us[i],d=u*span
     tangent.subVectors(path[min(i+1,steps)],path[max(i-1,0)])
     const knot=1-ease((d-.05)/.28)
     const root=1-ease((d-.18)/2.40)
     // The sample spacing grows down the line. Stop the fine variation
     // before it can alias into a travelling glint at long range.
     const lay=d<3?(1-ease((d-.42)/2.58))*cos(d*14+c.twist+sin(d*9)):0
     const r=.0059+.0014*root+.0034*knot+.00049*lay
     const shine=.98+.10*lay+.07*sin(d*(1+4.9*root)+c.twist)
     pair(path[i],tangent,r*(returning?1-.16*wake:1),opacity,0,shine,i>0)
   }
   braid(c,span,opacity,opening,tension,phase)
   cuff(c,opacity*ease(span*2),clasp)
 }
 function release(free,dt){
   if(!line.progress){line.on=false;return}
   tail.on=true;tail.hand.copy(line.hand);tail.side=line.side
   tail.across.copy(line.across);tail.bow.copy(line.bow)
   tail.offset.copy(line.offset);tail.clock=line.clock
   tail.pluck=line.pluck;tail.phase=line.phase;tail.twist=line.twist;tail.ripple=line.ripple
   tail.clasp=line.clasp;tail.load=line.load;tail.opening=line.opening
   tail.end.lerpVectors(line.hand,line.end,line.progress)
   tail.travel=.105+min(.082,tail.end.distanceTo(line.hand)*.0014)
   tail.age=0;line.on=false
   // Only a full, loaded throw sheds the strand behind the rider.
   // Reeling, interrupted casts and direct transfers keep the old
   // retractable line, including the second hand during a handoff.
   tail.peel=free&&line.progress===1&&line.load>.25&&line.age>.24
   if(tail.peel){
     freeOrigin.copy(line.hand)
     freeVelocity.copy(velocity)
     if(dt>.0001){
       draft.subVectors(hand,freeOrigin).multiplyScalar(1/dt).sub(velocity).clampLength(0,7)
       freeVelocity.addScaledVector(draft,.84)
     }
     freePull.subVectors(tail.end,freeOrigin).normalize()
     tail.travel=max(.216,min(.312,11.72/max(1,velocity.length())))
   }
 }
 const p=new V(),v=new V(),t=new V(),right=new V(),vertical=new V()
 function hit(at,landing,power){
   const n=landing?10:6
   for(let i=0;i<n;i++){
     const a=2*PI*(i+rand())/n
     v.set(cos(a),landing ? .13+rand()*.43 : rand()*2-1,sin(a)).multiplyScalar((.6+rand()*2)*power)
     t.copy(v).multiplyScalar(landing ? .07 : .046)
     mote(landing?3:1,at,v,t,landing ? .22+rand()*.14 : .105+rand()*.09,
       (landing ? .062 : .013)*power,landing ? .29 : .88)
   }
 }
 function wind(s,dt,dive){
   const speed=velocity.length()
   const power=ease((speed-22)/24)
   if(s.grounded||power<.008)return
   right.set(1,0,0).applyQuaternion(camera.quaternion)
   vertical.set(0,1,0).applyQuaternion(camera.quaternion)
   emitted+=dt*power*(dive?48:36)*(k.eco ? .6 : 1)
   while(emitted>=1){
     emitted--
     const a=rand()*PI*2,d=2.6+rand()*3.5
     p.copy(centre).addScaledVector(velocity,(5+8*rand())/speed)
      .addScaledVector(right,cos(a)*d*camera.aspect).addScaledVector(vertical,d*sin(a))
     v.set(0,.3,0);t.copy(velocity).multiplyScalar(.016+.029*rand())
     mote(2,p,v,t,(16+rand()*5)/speed,.009+rand()*.01,.18*power)
   }
 }
 function particles(dt){
   for(const q of sparks){
     if(q.life<=0)continue
     q.age+=dt
     if(q.age>=q.life){q.life=0;continue}
     const a=q.age/q.life
     if(q.kind!==2){
       q.v.y-=dt*(q.kind===1?6:2)
       q.v.multiplyScalar(1-min(1,dt*4))
     }
     q.p.addScaledVector(q.v,dt)
     const fade=q.kind===2?min(1,4*a,6*(1-a)):(1-a)**2
     const span=q.kind===2 ? .5 : .26+.55*a
     pair(p.copy(q.p).addScaledVector(q.t,-span),q.t,q.width,fade*q.opacity,q.kind,0,false)
     pair(p.copy(q.p).addScaledVector(q.t,span),q.t,q.width,fade*q.opacity,q.kind,1,true)
   }
 }
 function reset(){
   mesh.visible=started=line.on=tail.on=false
   emitted=stock=strandSteps=0
   for(const q of sparks)q.life=0
   geo.setDrawRange(0,0)
 }
 function park(on){
   if(disposed||parked===!!on)return
   parked=!!on
   // Preserve the independent visibility preference. No trail from the
   // last location should survive a return to walking or a later launch.
   if(parked)reset()
 }
 function update(s,input,dt,wrist){
   if(disposed||parked||!visible)return
   dt=min(.08,max(0,dt))
   centre.set(s.x,s.y,s.z);velocity.set(s.vx,s.vy,s.vz)
   if(started&&centre.distanceToSquared(last)>400)reset()
   count=used=strandSteps=0
   const uniform=material.uniforms
   uniform.pixels.value=k.renderer?.domElement?.height||1080
   if(k.sun?.target){
     uniform.sunAxis.value.subVectors(k.sun.position,k.sun.target.position).normalize()
     uniform.day.value=clamp(k.sun.intensity*.24)
   }
   const target=(s.aiming??s.casting)?null:s.climb?.tow??s.zip?.target??(Number.isFinite(s.zip?.x)?s.zip:s.anchor)
   const side=target?.side||s.side||1
   if(wrist&&Number.isFinite(wrist.x))hand.copy(wrist)
   else hand.set(s.x+side*.42,s.y+.63,s.z)
   if(line.on&&(!target||line.end.distanceToSquared(target)>.01||side!==line.side)){
     release(!target&&!input?.reel&&!s.wall&&!s.grounded&&!!(s.autoStyle||s.trick!=null||s.kick),dt)
   }
   if(target){
     if(!line.on){
       line.on=true;line.age=0;line.progress=0;line.side=side
       line.travel=max(.048,min(.123,hand.distanceTo(target)/650))
       line.across.set(0,0,0);line.pluck=-1
       line.twist=1.9*sin(target.x*.68+target.y*.31+target.z*.73)
     }
     line.hand.copy(hand);line.end.copy(target);line.age+=dt;line.clock=line.age
     if(line.progress<1&&line.age>=line.travel){
       hit(p.copy(target).lerp(hand,min(.3,.12/max(.1,hand.distanceTo(target)))),false,1)
     }
     line.progress=min(1,line.age/line.travel)
     const excess=s.anchor&&s.anchor===target?max(0,s.swingRadius-s.length):0
     if(line.progress>0)fibre(line,false,s.climb?.tow?1:clamp(s.tension||0),excess,s.anchor?s.clasp:0)
   }
   if(tail.on){
     tail.age+=dt;tail.clock+=dt
     const t=tail.age
     tail.progress=tail.peel?1:1-(t/tail.travel)**1.32
     if(t>=tail.travel||tail.progress<.008)tail.on=false
     else{
       if(tail.peel){
         // Preserve wrist speed, then let air drag separate the free
         // end from the body while tension pulls it towards the wall.
         const coast=.24*(1-Math.exp(-t/.24))
         tail.hand.copy(freeOrigin).addScaledVector(freeVelocity,coast)
           .addScaledVector(freePull,(t-coast)*(6+5*tail.load))
         tail.hand.y-=4.91*t*t
       }else if(tail.side===side)tail.hand.copy(hand)
       else if(!emitter(tail.side,tail.hand))tail.on=false
       if(tail.on)fibre(tail,true,0)
     }
   }
   if(started&&s.grounded&&!prevGround){
     const speed=max(-prevVy,s.impact||0)
     if(speed>6)hit(p.set(s.x,s.y-1.09,s.z),true,min(1.5,speed*.06))
   }
   wind(s,dt,input?.dive);particles(dt)
   last.copy(centre);prevGround=s.grounded;prevVy=s.vy;started=true
   mesh.visible=!!used;geo.setDrawRange(0,used)
   if(used)for(let i=0;i<buffers.length;i++){
     // Three clears updateRanges after an upload. Reuse these records;
     // a handful of landing motes should not upload two complete ropes.
     const b=buffers[i],range=ranges[i]
     range.count=i===0?used:count*b.itemSize
     b.updateRanges[0]=range;b.needsUpdate=true
   }
 }
 function dispose(){
   if(disposed)return
   disposed=true;reset();mesh.removeFromParent();geo.dispose();material.dispose()
 }
 return {update,dispose,reset,park,get strand(){return mesh},get strandSteps(){return strandSteps},
   get payingOut(){return line.on&&line.progress<1},
   get visible(){return visible&&!parked&&!disposed},set visible(on){visible=!!on;if(!on)reset()}}
}
