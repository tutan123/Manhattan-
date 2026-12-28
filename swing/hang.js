'use strict'
// Cable choreography. Local forward is -Z. Angles are absolute targets
// for the pose filter, except that the loaded hand is solved in world space.
;(()=>{
const {atan2,exp,hypot,max,min}=Math
const clamp=(x,a=0,b=1)=>min(b,max(a,x))
const mix=(a,b,t)=>a+(b-a)*t
function ease(a,b,v){
  const t=clamp((v-a)/(b-a))
  return t*t*(3-2*t)
}
// Release shapes. Read pairs in cable side / free side order. The first
// leg begins to rise while the other is still streaming behind the body.
//            lean roll   yaw   tilt  twist  curl  arm   out   flex
//            thigh knee splay toe   (same for the second leg)
const launches=[
  [ .91,-.13, .18, .13, .24,-.44, 1.29,.79,1.04,
    1.92,1.68,.42,-.23, 1.89,.43,.31,-.52],
  [ .48,-.62,-.52,-.16, .86,-.29,-.63,1.51,.25,
    1.88, .68,.32,-.46, -.24,1.31,.46,-.30],
  [ .65, .21, .13,-.20,-.50,-.49, .86,.71,1.30,
    1.87,2.13,.52,-.17, 2.02,1.86,.49,-.24],
  [ .73, .41, .35, .09,-.65,-.27,1.86,.91, .54,
     .36, .35,.19,-.59, 1.91,.57,.42,-.37]
]
// Keys use a common geometric clock. 0 = catch, ~.72 = vertical, 1 =
// launch. Keep the shoulder ahead of the hips and the hand behind them.
// The last key of each track is filled from the outgoing aerial pose.
function track(rows) {
  const v=rows.map((r,i)=>{
    const a=rows[i-1],b=rows[i+1],slope=new Float64Array(r.length)
    if(a&&b)for(let j=1;j<r.length;j++){
      const left=(r[j]-a[j])/(r[0]-a[0]),right=(b[j]-r[j])/(b[0]-r[0])
      if(left*right>0)slope[j]=2*left*right/(left+right)
    }
    return slope
  })
  return function evaluate(p,out){
    let i=0
    while(i+2<rows.length&&p>rows[i+1][0])i++
    const a=rows[i],b=rows[i+1],dt=b[0]-a[0],x=clamp((p-a[0])/dt),y=1-x
    const blend=x*x*(1+2*y),left=x*y*y*dt,right=-y*x*x*dt
    for(let j=1;j<a.length;j++)out[j]=mix(a[j],b[j],blend)+left*v[i][j]+right*v[i+1][j]
  }
}
// Different shoulders and legs initiate each release. Entries fade in
// during the descent and decay to zero at the adjoining flight keys.
// Body values offset lean, roll, hip rotation, twist and spine curl.
// The two leg offsets are thigh, knee and spread (free, then loaded).
const styles=[
  {body:[.23,.04,.06,-.30,.20],arm:[-.09,.16,.14],legs:[[-.30,.08,-.12],[.09,0,0]]},
  {body:[.16,.13,-.33,.79,.18],arm:[.19,-.11,.15],legs:[[-.16,.57,.18],[.26,-.18,.12]]},
  {body:[.31,.23,.32,.43,.36],arm:[.15,.22,.32],legs:[[-.22,.03,.14],[.31,.80,.21]]},
  {body:[.22,.20,-.34,.36,.05],arm:[.03,.06,.10],legs:[[0,0,0],[0,0,0]]}
]
const tracks=launches.map((shape,p)=>{
  const reverse=p===1||p===3,side=reverse?-1:1
  // Catch, yield to the pull, stretch, open the ribs over the loaded hip,
  // then drive from the pelvis into a compact launch. The arm straightens
  // as the spine arches. The helmet keeps looking into the next street.
  // u, lean, bank, hips, tilt, twist, bend, side bend, head, elbow
  const body=track([
    [0,-.94,.17,.15,.04,-.68,-.09,-.16,.55,.43],
    [.13,-.70,.02,.34,-.14,-.83,-.34,-.25,.64,.27],
    [.30,-.60,-.05,.13,-.24,-.51,.27,-.15,.45,.16],
    [.47,-.43,-.05,-.34*side,-.13,.46*side,.42,-.08,.10,.11],
    [.61,-.13,.14,-.38*side,.11,.68*side,.21,.16,-.18,.085],
    // The pelvis carries the weight through vertical before either
    // knee reaches its high point. The four exits follow distinct arcs.
    ...([
      [[.741,.17,.08,.07,.13,-.15,-.08,-.06,-.19,.14],
       [.872,.71,.14,.34,.19,-.39,-.45,-.21,-.38,.34],
       [1,1.13,-.12,.15,.13,.26,-.54,.03,-.59,.58]],
      [[.714,.18,-.12,-.10,.03,.13,-.09,-.16,-.12,.19],
       [.829,.28,-.19,-.47,-.09,.52,-.35,-.27,-.26,.22],
       [.919,.60,-.49,-.71,-.21,.93,-.41,-.21,-.44,.47],
       [1,.615,-.807,-.52,-.16,.86,-.29,-.06,-.45,.53]],
      [[.733,.32,.33,.05,.23,-.29,-.26,.11,-.12,.17],
       [.852,.54,.42,.40,.09,-.66,-.51,-.06,-.26,.54],
       [1,.10,.21,.13,-.18,-.04,-.41,.09,-.30,.56]],
      [[.746,.28,-.06,.29,.01,-.29,-.17,.09,-.19,.17],
       [.884,.63,.25,.47,-.04,-.78,-.41,.28,-.45,.37],
       [1,.77,.41,.35,.09,-.65,-.27,.09,-.54,.52]]
    ])[p]
  ])
  // Free shoulder, upper-arm twist and spread, elbow, wrist. Its arc
  // narrows in the slipstream, opens to counter the scissoring knees.
  const arm=track([
    [0,-.60,.13,1.29,.54,.07],
    ...([
      [
        [.14,-.44,.12,.54,.58,.16],
        [.33,-.22,.15,.25,.44,-.09],
        [.48,-.88,-.29,.53,.42,-.23],
        [.64,-.41,.14,.34,.69,-.08]
      ],[
        [.14,-.09,.12,.14,.36,.16],
        [.29,-.36,.15,.23,.22,-.09],
        [.45,-.68,-.18,.36,.74,-.18],
        [.62,-.30,.31,.44,.80,-.11]
      ],[
        [.16,-.46,.31,.46,.66,.07],
        [.32,-.81,-.12,.32,.56,-.19],
        [.51,-.72,-.13,.92,.61,.03],
        [.63,-.39,.37,.88,.67,.21]
      ],[
        [.12,-.81,.25,.88,.49,.12],
        [.29,-.49,.02,.44,.72,-.05],
        [.48,.09,-.25,.52,.72,-.19],
        [.64,.43,-.21,.88,.44,-.16]
      ]
    ])[p],
    [.76,p===1?-.42:.34,.20,p===1?.39:.65,p===1?.52:1.07,.17],
    [.89,shape[6]*.62,.27,p===2?1.62:1.24,shape[8]+.24,.28],
    [1,shape[6],.13,shape[7]+(p===2?.69:0),shape[8],.08]
  ])
  // Thigh, knee, outside edge, ankle pitch and heel roll. Lead heel
  // follows the other knee by a beat to avoid a synchronized frog kick.
  const legs=[false,true].map(active=>{
    const k=active?9:13,long=active!==reverse
    const recovery=long?[
      [0,-.18,1.03,.31,-.36,.00],
      [.16,-.37,.55,.13,-.46,.13],
      [.34,-.31,.23,.04,-.57,.08],
      [.47,-.21,.49,.11,-.64,-.04]
    ]:[
      [0,1.06,1.36,.47,-.36,.00],
      [.16,1.21,1.75,.38,-.42,-.17],
      [.34,1.39,2.12,.39,-.31,-.23],
      [.51,1.37,1.68,.40,-.37,-.15]
    ]
    // The wing flare follows a cross-body kick. Carry the lifted heel
    // out of the corkscrew, then scissor in two beats under the line.
    // Without the delay both shins line up with the chase camera.
    const wing=active?[
      [0,-.22,.51,.21,-.48,.04],
      [.19,-.38,.21,.07,-.56,.08],
      [.40,-.12,.15,.06,-.68,-.07],
      [.62,-.14,.31,.13,-.63,-.11],
      [.73,.32,1.18,.40,-.42,-.12]
    ]:[
      [0,1.24,2.06,.54,-.27,-.10],
      [.16,1.51,2.23,.66,-.31,-.20],
      [.325,1.41,2.06,.38,-.26,-.29],
      [.461,.38,1.54,.21,-.46,-.14],
      [.582,-.17,.38,.11,-.62,-.04],
      [.689,.97,1.87,.34,-.35,-.02],
      [.77,1.74,1.84,.43,-.41,.06]
    ]
    // One long line on the descent. The first knee rises on loading,
    // the other sweeps low and catches it as the cable unloads.
    const finish=[
      active?[[.685,-.12,.39,.12,-.70,-.09],[.803,.49,1.12,.31,-.49,-.21],
              [.931,1.56,1.55,.55,-.20,.03],[1,2.02,1.46,.43,-.18,.07]]:
             [[.682,-.13,.30,.055,-.7,-.16],[.833,.91,.93,.27,-.51,.12],
              [.927,1.88,.78,.38,-.56,.16],[1,2.18,.38,.25,-.61,.06]],
      active?[[.693,.61,1.06,.24,-.48,-.12],[.813,1.23,2.10,.41,-.25,-.26],
              [.916,1.77,1.38,.34,-.42,.03],[1,1.95,.38,.29,-.65,.09]]:
             [[.682,.13,.36,.08,-.74,.14],[.804,-.31,.47,.17,-.67,.12],
              [.904,-.10,1.74,.33,-.41,.16],[1,-.24,2,.38,-.35,0]],
      active?[[.695,.42,.89,.15,-.61,-.13],[.849,1.39,1.12,.42,-.44,-.17],
              [.927,1.91,1.82,.56,-.22,.03],[1,1.90,2.23,.47,-.19,.09]]:
             [[.679,.07,.35,.19,-.64,.14],[.8,1.25,.96,.33,-.43,.07],
              [.898,2.02,.66,.38,-.61,-.12],[1,1.57,1.29,.39,-.42,.05]],
      active?[[.81,.83,1.57,.54,-.22,-.17],[.926,.72,.76,.52,-.46,.04],[1,.36,.35,.19,-.59,0]]:
             [[.85,1.69,1.29,.44,-.41,.13],[.95,2.03,.42,.39,-.62,.16],[1,1.91,.57,.42,-.37,0]]
    ][p]
    const pickup=p===3?wing:recovery
    return track([...pickup,...finish])
  })
  return {body,arm,legs}
})
window.SwingHang=function(){
  let previous=null,press=0,bank=0,startAngle=0,u=0,lastPhase=0,offset=0,reach=0,stuck=0
  const b=new Float64Array(10),arm=new Float64Array(6),leg=new Float64Array(6)
  return function hang(o,s,input,dt,reset,pattern,lead,arc,load){
    const a=s.anchor
    o.stack=o.stackLift=0
    if(!a||s.zip){previous=null;return}
    const h=hypot(s.vx,s.vz),t=s.swingTime??0
    const fresh=reset||a!==previous
    previous=a
    const side=((a.z-s.z)*s.vx-(a.x-s.x)*s.vz)/max(h,1)
    const bankTarget=clamp(-.72*atan2(side,max(a.y-s.y,1))-.26*(input.steer||0),-.74,.74)
    bank=mix(fresh?bankTarget:bank,bankTarget,1-exp(-dt*8))
    press=mix(fresh?load:press,load,1-exp(-dt*11))
    const impact=clamp(load-press)
    const p=pattern&3,clip=tracks[p]
    // The geometric clock moves with the actual line. Blend in time
    // remaining to keep long slack catches from hanging on a single key.
    const slope=input.dive?.32:input.reel?.39:input.boost?.54:.465
    if(fresh){
      startAngle=clamp(arc+.02,.32,1.54)
      // A changing offset across the fixed hook sequence. Use the
      // same offset across limbs and fade it before the release pose.
      offset=Math.sin((s.hookCount||1)*2.40)
      reach=Math.cos((s.hookCount||1)*2.40)
      lastPhase=stuck=0
    }
    const ahead=((a.x-s.x)*s.vx+(a.z-s.z)*s.vz)/max(h,1)
    const past=t/max(.001,t+max(0,ahead)/max(h,10))
    // Start the leg drive just ahead of vertical. The old split packed
    // both the knee exchange and the kick into the last third of the arc.
    const descend=.70*mix(clamp(1-arc/startAngle),past,.58)
    const rise=.30*clamp(-arc/atan2(slope,1))
    const target=clamp(min(t*2,descend+rise))
    const middle=ease(.09,.50,target)*ease(1,.50,target)
    const next=target+middle*(.032+.014*offset)
    // Damp only discontinuities from sudden steering or a boost change.
    const rate=(target-lastPhase)/max(.001,dt)
    lastPhase=target
    stuck=rate<.13?stuck+dt:max(0,min(.38,stuck)-dt*1.8)
    // If the line stops travelling (e.g. a wall catch), keep pressure
    // moving through the upper body, then draw the knees up half a beat
    // behind. These accents stay local, without advancing into a flip.
    const resist=ease(.06,.33,stuck)
    const pull=resist*Math.sin(6.8*t)
    const lift=resist*Math.cos(6.8*t)
    u=fresh?next:clamp(next,u-dt*.56,u+dt*1.68)
    const live=ease(.08,.27,u)*ease(1,.79,u)
    const near=ease(.06,.34,u)*ease(.78,.51,u)
    const speed=ease(12,36,h),style=styles[p],posture=style.body
    // Stagger the recovery, with the pelvis winding against the ribs.
    // The descent offsets vanish once the launch keys take over.
    const wind=ease(.05,.27,u)*ease(.69,.39,u)
    const windStep=wind*Math.sin(12*u+.8*offset)
    const follow=wind*Math.cos(12*u+.8*offset)
    // A second hand reaches for the same line during selected catches.
    // Pull the elbows down on loading, then let the far hand peel away
    // before the legs kick through. No locked two-arm pose at launch.
    if((p===0||p===2&&s.hookCount%3!==0)&&!input.dive&&!s.wall){
      const grasp=t-(s.reachDelay||0)
      o.stack=p===2?ease(.049,.229,u)*ease(.897,.688,u)*ease(.057,.322,grasp):ease(.103,.364,u)*ease(.124,.38,grasp)
      o.stackLift=.03*follow-.043*impact+.018*ease(.41,.61,u)+.019*lift-(p===0?.014:.074)*ease(.64,.92,u)
    }
    const armClock=u+.038*wind*(offset-.1)
    clip.body(u,b)
    clip.arm(armClock,arm)
    // The pickup pulse follows actual tension, independent of the keys.
    // Let the elbow yield, the loaded shoulder rise and the chest rebound.
    o.spinX=o.spinZ=0
    // Throw the unweighted side out when the rope tightens. Vary the
    // depth with projected speed and feed the turn into the release.
    const draw=ease(.12,.46,u)*ease(.88,.54,u)
    const torque=ease(.45,.69,u)*ease(.99,.72,u)
    const drag=draw*(.21+.47*speed)
    o.turn=lead*(p===1||p===3?-1:1)*(.31*drag-.194*torque)
    if(p===1)o.turn-=lead*.39*ease(.58,.82,u)*ease(1,.852,u)
    if(p===2)o.turn+=lead*.16*ease(.846,1,u)
    const swingBack=ease(.19,.47,u)*ease(.72,.49,u)
    o.lean=b[1]+live*(posture[0]+.10*(1-speed))-.16*impact+.07*follow+.14*pull
    o.roll=lead*(b[2]+live*posture[1])+bank*ease(.99,.67,u)+lead*(.09*windStep+.14*pull)
    o.hips=lead*(b[3]+live*posture[2]+.18*windStep)
    o.tilt=lead*(b[4]-.11*follow-.12*pull)
    o.twist=lead*(b[5]+live*posture[3]-.22*windStep+.14*pull+.10*lift)
    o.bend=b[6]-live*posture[4]-.26*impact-.14*follow-.22*pull
    o.bankChest=lead*(b[7]-.18*impact-.12*windStep+.18*o.stack)
    const weight=press*ease(.85,.59,u)
    o.lean+=.085*weight-.11*o.stack
    o.roll+=.16*lead*draw*(.55+.45*offset)-.21*lead*torque
    o.twist+=lead*(p===1?-.24:.21)*draw
    o.bend+=.145*drag-.144*torque
    o.tilt+=.145*lead*torque
    // Stretch into the diagonal of the actual line before winding up.
    // The shoulder rides high on the loaded side. At the bottom the
    // hands part and the opposite knee takes the weight of the turn.
    const stretch=ease(.258,.479,u)*ease(.812,.628,u)
    const long=o.stack*stretch
    o.roll=mix(o.roll,bank*1.08-lead*.03,.72*long)
    o.lean=mix(o.lean,-arc+.097,.52*long)
    o.bankChest=mix(o.bankChest,-.036*lead,.79*long)
    o.bend=mix(o.bend,.146-.169*torque,.84*long)
    o.twist-=lead*.27*long
    o.head=b[8]+.16*impact+.11*follow
    o.flex=max(.08,b[9]+.14*impact+.15*(1-press)*live+.12*wind*(1+reach)+resist*.24+.24*pull-.16*lift)
    o.flex=mix(o.flex,.085+.21*impact,.71*draw)
    const pwr=s.pull?.anchor===a?s.pull:null
    const mass=pwr?ease(1,48,pwr.load):0
    const draft=mass*(1-ease(.07,.87,pwr?.drive||0))
    const kick=pwr?.kick||0
    const heelLag=(pwr?.sweep||0)*draft
    // On a high throw the free leg has time to pass the planted one.
    // Charge that exchange while weightless. Arrest it at the actual
    // tug, then let the ankle and pelvis swing back at different rates.
    const travel=t-(s.reachDelay||0)
    const pullAge=pwr?.time||0
    const longCast=p===0&&pwr?ease(.425,.872,travel-pullAge)*ease(1.38,.94,travel-pullAge)*
      ease(.63,.24,pullAge)*ease(.52,.025,pwr.drive)*o.stack:0
    const reap=longCast*ease(.55,.85,travel)*ease(.48,.095,pullAge)
    const cross=longCast*ease(.02,.275,pullAge)
    if(longCast){
      o.hips+=lead*(.45*reap-.35*cross)
      o.twist-=lead*(.38*reap-.23*cross)
      o.tilt-=lead*(.15*reap-.11*cross)
      o.lean-=.18*reap-.16*cross
      o.bend+=.084*reap-.073*cross
    }
    if(pwr){
      // Resist the first tug with the hips. Let the hand reach up the
      // line while the boots are still travelling down the old tangent.
      o.lean-=draft*pwr.lag*.77
      o.roll=mix(o.roll,pwr.tilt+.06*lead,draft*(p===1?.34:.62))
      o.bend+=.27*draft*pwr.lag
      o.tilt+=lead*.14*heelLag
      o.flex=mix(o.flex,.085,.85*draft)
      if(p===0){
        // Align the two-handed pull with the actual lateral force. The
        // hips run slightly inside the shoulder and carry past the line.
        const drawIn=mass*o.stack
        o.bend+=.11*o.stack*draft
        o.roll=mix(o.roll,pwr.tilt+.085*lead,drawIn*.94)
        o.tilt=mix(o.tilt,.04*lead,drawIn*.94)
        o.hips=mix(o.hips,-lead*(.035+.33*kick),drawIn*.95)
        o.twist=mix(o.twist,lead*(.17+.27*kick),drawIn*.72)
        o.bankChest=mix(o.bankChest,lead*.01,drawIn*.68)
        o.turn=mix(o.turn,lead*.064,drawIn*.84)
        o.lean+=.53*kick
        o.turn+=.19*lead*kick
        o.bend+=.095*kick
      }
    }
    const drawBack=ease(.122,.39,u)*ease(.675,.454,u)
    const sweep=drawBack*(.48+.52*ease(4,20,-s.vy))
    const wide=p===1&&s.hookCount%12===5
    if(p===3){
      o.twist+=lead*.42*sweep
      o.lean-=.13*sweep
      o.roll+=lead*(.12*sweep+.20*kick)
    }
    if(wide){
      // Load the inside hip for the low, flat turnover. Wind early,
      // carry the arm back and bring the heel through on the exit.
      o.turn+=lead*(.46*drawBack-.31*kick)
      o.lean+=.27*drawBack-.26*kick
      o.hips-=lead*.45*drawBack
      o.twist+=lead*.69*drawBack
    }
    // A requested turn on a low arc loads the line before letting go.
    // Answer the input immediately. Let the free shoulder and knee
    // fold under the cable as the extra force comes in.
    const windup=s.winding?.line===a?1-exp(-16*(s.time-s.winding.at+dt)):0
    if(windup){
      const dir=s.winding.reverse?1:-1
      o.flex=mix(o.flex,.59,windup)
      o.bend=mix(o.bend,-.46,windup)
      o.lean+=.46*dir*windup
      o.twist+=lead*.27*windup
      o.roll-=.25*s.winding.x*windup
    }
    // When the line holds through the double tuck, the recovery kick
    // reverses the knees' stagger. Open the knees to let the heels pass.
    const tuckRoom=p===2?.16*resist*ease(.78,.98,u):0
    for(let i=0;i<2;i++){
      const l=o.limbs[i],side=i*2-1,k=side===lead?1:0
      const stance=style.legs[k]
      const drivePhase=(p===0?.44:.17)*(1-u)*kick
      clip.legs[k](u+(k?-.04:.033)*wind+drivePhase,leg)
      l.hip=leg[1]+near*stance[0]+(k?.25:-.18)*follow+.15*pull+(k?-.16:.18)*lift
      l.knee=clamp(leg[2]+near*stance[1]+(k?.32:-.25)*windStep+.26*pull,.09,2.44)
      l.spread=leg[3]+near*stance[2]+.03*wind*(1+offset)+tuckRoom
      l.toe=leg[4]+(k?-.12:.13)*windStep
      l.heel=side*leg[5]
      l.ax=arm[1]+near*style.arm[0]+.17*windStep+.16*pull-.24*lift-(p===0?.14:0)*wind
      l.ay=side*arm[2]
      l.az=side*(arm[3]+near*style.arm[1]+.1*wind*(1+reach)+.17*pull+(p===0?.19:p===2?.18:0)*wind)
      l.elbow=arm[4]+live*style.arm[2]+.18*follow+.10*wind+(p===0?.22:0)*wind
      // Counter-sweep the free arm relative to the knee, leaving
      // space for the forearm to cross the chest as the grip closes.
      l.ax-=.49*drag
      if(p===2){
        const swing=ease(.87,1,u)
        l.ax-=.68*swing;l.elbow-=.48*swing
      }
      l.az+=side*(.28*drag+.19*torque+(p===3?.37:0)*ease(.59,.755,u)*ease(1,.899,u))
      l.elbow=mix(l.elbow,.21+.47*impact,draw*.52)
      l.wrist=arm[5]-.21*draw+.16*torque
      // Trail a straight leg behind the shoulder during the long pull.
      // In a fast pass the ankle unfolds earlier than the other knee.
      const trailer=(p===1||p===2)?!k:k
      if(trailer){
        l.hip+=heelLag-.18*draw
        l.knee=mix(l.knee,.13+.12*press,draw*.64)
        l.toe-=.12*drag
        if(p===0){
          const catchUp=ease(.32,.48,u)*ease(.68,.53,u)
          l.hip+=.25*catchUp
          l.knee+=.95*catchUp
        }
      }else{
        const drive=swingBack*speed
        l.hip+=.17*torque-.16*drive+.52*heelLag
        l.spread=max(.065,l.spread-.107*drive)
        l.knee=max(.11,l.knee-.16*drive)
        if(p===0){
          const drop=ease(.25,.55,u)*ease(.73,.58,u)
          l.hip=mix(l.hip,-.31,drop)
          l.knee=mix(l.knee,.21,drop)
          l.spread=mix(l.spread,.108,drop)
          l.toe-=.11*drop
        }
      }
      if(p===3&&!k){
        // The slipstream draws the arm back as the line comes taut.
        // Open out to counter the rising knee on the uphill side.
        l.ax=mix(l.ax,-1.27,sweep)
        l.az=mix(l.az,side*.29,sweep)
        l.elbow=mix(l.elbow,.61,sweep)
      }
      if(p===1&&wide){
        if(k){
          l.hip-=.54*drawBack
          l.knee=mix(l.knee,.34,.8*drawBack)
          l.spread+=.16*drawBack
        }else{
          l.hip+=.91*drawBack
          l.knee+=1.33*drawBack
          l.elbow+=.67*sweep
          l.az+=side*.38*drawBack
          l.knee-=.88*kick
        }
      }
      if(p===2&&k){
        l.hip-=.44*drawBack
        l.knee+=.53*drawBack
        l.spread-=.13*drawBack
      }
      if(reap||cross){
        if(k){
          l.hip=mix(l.hip,.55+.35*mass,reap)
          l.knee=mix(l.knee,1.61+.31*mass,reap)
          l.spread+=.24*reap
          l.toe-=.19*reap
          l.hip-=.31*cross
          l.knee+=.29*cross
        }else{
          l.hip-=.31*reap
          l.hip+=1.02*cross
          l.knee+=1.06*cross
          l.spread+=.29*cross
          l.toe-=.17*cross
        }
      }
      if(p===0&&k){
        // As the outside boot spears up, gather the other heel under it.
        const fold=ease(.78,1,u)*kick
        l.spread=mix(l.spread,.086,kick)
        l.knee=mix(l.knee,.72,fold)
        l.hip=mix(l.hip,2.06,fold)
      }
      if(p===0&&!k){
        l.knee=mix(l.knee,.16,kick)
        // Let the glove clear the shin before finishing the pike.
        l.hip=mix(l.hip,1.66+.53*ease(.866,1.018,u),kick)
        l.az+=side*.35*kick
        l.spread=mix(l.spread,.095,kick)
        l.toe-=.085*kick
      }
      if(windup){
        l.hip=mix(l.hip,k?1.27:.62,windup)
        l.knee=mix(l.knee,k?1.72:1.49,windup)
        l.spread=mix(l.spread,k?.28:.45,windup)
        if(!k){
          l.ax=mix(l.ax,.81,windup)
          l.az=mix(l.az,side*1.29,windup)
          l.elbow=mix(l.elbow,.91,windup)
        }
      }
      // Keep the final load and wind offsets inside the joint limits.
      l.knee=clamp(l.knee,.06,2.44)
      l.elbow=clamp(l.elbow,.065,2.32)
    }
    return o
  }
}
// The controller calls this on the same fixed tick as the cable
// constraint. Measure the actual vertical impulse, removing gravity.
// This passive two-link pendulum only drives the rig. Neither its
// inertia nor animation frame rate can change the trajectory.
window.SwingHang.pull=function(s,input,dt,weight){
  const a=s.anchor,h=max(1,hypot(s.vx,s.vz))
  const x=a.x-s.x,z=a.z-s.z,y=max(1,a.y-s.y)
  const along=(x*s.vx+z*s.vz)/h
  const across=(z*s.vx-x*s.vz)/h
  const pitch=-atan2(along,y)
  const p=s.pull||(s.pull={})
  if(p.anchor!==a||s.swingTime<=dt){
    p.anchor=a;p.load=p.time=p.down=p.drive=p.kick=0
    p.hips=pitch;p.feet=pitch-.08;p.hipV=p.footV=0
    p.tilt=-atan2(across,hypot(y,along));p.rollV=0
  }
  const g=clamp(weight,0,125)
  p.down=max(p.down,-s.vy)
  if(g>8||p.time>0)p.time+=dt
  p.load=mix(p.load,g,1-exp(-dt*24))
  // The force passes through the raised shoulder. The pelvis follows
  // its changing direction, then the feet follow the loaded pelvis.
  const k=19+1.32*p.load,d=1.23*Math.sqrt(k)
  p.hipV+=dt*(k*Math.sin(pitch-p.hips)-d*p.hipV)
  p.hips+=p.hipV*dt
  p.footV+=dt*(k*.81*Math.sin(p.hips-p.feet)-d*.76*p.footV)
  p.feet+=p.footV*dt
  const side=-atan2(across,hypot(y,along))
  p.rollV+=dt*(k*Math.sin(side-p.tilt)-d*p.rollV)
  p.tilt+=p.rollV*dt
  p.lag=clamp(pitch-p.hips,-.32,.52)
  p.sweep=clamp(p.feet-p.hips,-.54,.32)
  // Time to the line's takeoff angle, in the current plane of travel.
  // A fast pass has to start lifting sooner than a long, shallow one.
  const slope=input.dive?.32:input.reel?.39:input.boost?.54:.465
  const left=(along+max(6,y*slope))/max(6,h+slope*s.vy)
  const intent=ease(6,21,p.down)*.48+.52*ease(12,39,h)
  const drive=ease(.55,.095,left)*ease(1,25,p.load)*ease(.03,.24,p.time)
  p.left=max(0,left)
  p.drive=mix(p.drive,drive,1-exp(-dt*29))
  p.kick=p.drive*(.5+.63*intent)
}
})()

