'use strict'
// Optional skinned suit built with fit.py. The fallback skeleton stays alive
// so swapping the mesh mid-swing never resets the current pose.
;(()=>{
const available=!window.CityAssets?.missing?.includes('swing/fitmesh.bin')
// Tailor once in the original A-pose. The arm tapers about its own axis,
// so fingers, elbows, shoulders and the cable keep their full reach.
function tailor(g,m,joints){
  const {position,normal,skinIndex,skinWeight}=g.attributes
  const mix=(a,b,t)=>a+(b-a)*t
  function smooth(a,b,x){
    const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
    return t*t*(3-2*t)
  }
  const sleeve=m.bind.map(b=>+(/^(upperArm|forearm|hand|knuckle|fingers|scapula)/.test(b[0])))
  const axes=['L','R'].map(id=>{
    const [,a,b,,r]=m.bind.find(p=>p[0]==='upperArm'+id)
    return {w:Math.abs(a),h:b,dx:Math.abs(Math.sin(r)),dy:Math.cos(r),
      shift:Math.abs(joints['upperArm'+id].position.x)-Math.abs(a)}
  })
  for(let i=0;i<position.count;i++){
    const side=position.getX(i)<0?-1:1
    const x=Math.abs(position.getX(i)),y=position.getY(i),z=position.getZ(i)
    let weight=0
    for(let n=i*4;n<i*4+4;n++)weight+=sleeve[skinIndex.array[n]]*skinWeight.array[n]/255
    const neck=smooth(.255,.42,y),face=smooth(.34,.42,y)
    let width=mix(.885,.86,smooth(-.27,.015,y))
    width=mix(width,.877,smooth(.03,.24,y))
    width=mix(width,.99,neck)
    const leg=smooth(-.28,-.47,y),boot=smooth(-.91,-1.055,y)
    let depth=mix(.873,.99,face)
    depth=mix(depth,.865+.11*boot,leg)
    let px=mix(width*x,.105+(x-.105)*(.846+.074*boot),leg)
    let py=y
    if(weight>0){
      const {w,h,dx,dy,shift}=axes[side<0?0:1]
      const u=(x-w)*dx+(h-y)*dy,v=(x-w)*dy+(y-h)*dx
      const slim=.185-.087*smooth(.43,.61,u)
      px=mix(px,x+shift-v*dy*slim,weight)
      py-=v*dx*slim*weight
      depth=mix(depth,1-slim,weight)
      width=mix(width,1-slim*dy*dy,weight)
    }
    position.setXYZ(i,px*side,py,z*depth)
    const nx=normal.getX(i)/width,ny=normal.getY(i),nz=normal.getZ(i)/depth
    const d=Math.hypot(nx,ny,nz)||1
    normal.setXYZ(i,nx/d,ny/d,nz/d)
  }
  for(let i=0;i<m.bind.length;i++)if(sleeve[i]){
    const b=m.bind[i],side=Math.sign(b[1])
    b[1]+=side*axes[side<0?0:1].shift
  }
}
// Print the wing marks in bind space so they follow the garment's motion
// and seams. Vertex texture coordinates and the source GLB stay untouched.
function wings(material,markLimbs){
  material.customProgramCacheKey=()=>markLimbs?'kestrel-inlay-4/limbs':'kestrel-inlay-4'
  material.onBeforeCompile=shader=>{
    // CityMotionCoverage inserts its -5 flag directly after opaque_fragment.
    // Codes 144, 160, 170 and 186 fit above the -5.75 rigid-object
    // threshold. A 4x MSAA mix of two codes is never another code.
    if(markLimbs)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      #include <opaque_fragment>
      if(gl_FragColor.a< -4.99 && ((xk>.30 && yk<-.19) || yk<-.965)){
        float partK=144.+16.*step(0.,kestrelP.x)+26.*step(yk,-.965);
        gl_FragColor.a=-5.-partK/256.;
      }
    `)
    shader.vertexShader='varying vec3 kestrelP;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nkestrelP=position;')
    shader.fragmentShader='varying vec3 kestrelP;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float xk=abs(kestrelP.x), yk=kestrelP.y;
      // Keep the original weave and seam relief. Dye the shoulder yoke,
      // mask flares, wraps and trailing boot edges in the same flight red.
      float zk=kestrelP.z;
      vec3 clothK=diffuseColor.rgb;
      float lightK=dot(clothK,vec3(.27,.62,.11));
      float whiteK=smoothstep(.145,.42,clothK.g);
      float trimK=smoothstep(.095,.29,clothK.r-clothK.g);
      float inkK=clamp(.47+8.*lightK,.45,1.52);
      vec3 baseK=vec3(.017,.032,.075)*inkK+clothK*.43;
      vec3 redK=vec3(.68,.027,.016);
      float rimK=max(.001,fwidth(yk));
      float cuffK=smoothstep(.257,.273,xk)*smoothstep(-.49,-.41,yk);
      float seamK=yk+.154+(xk-.405)*.63+.49*zk;
      float sleeveK=cuffK*(1.-smoothstep(-rimK,rimK,seamK));
      float heelLineK=yk+.936-.89*zk-.38*(xk-.10);
      float gaiterK=1.-smoothstep(-rimK,rimK,heelLineK);
      float fieldK=max(sleeveK,gaiterK);
      float pipeK=(1.-smoothstep(.003,.003+rimK,min(abs(seamK-.017)+1.-cuffK,abs(heelLineK-.018))));
      diffuseColor.rgb=mix(baseK,redK*inkK*.83,fieldK);
      diffuseColor.rgb=mix(diffuseColor.rgb,redK*(.56+.54*lightK),whiteK);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.48,.092)*(.52+lightK),max(trimK,pipeK));
      float visorK=trimK*smoothstep(.37,.41,yk);
      totalEmissiveRadiance+=vec3(.62,.27,.041)*visorK+vec3(.032,.001,.0)*max(fieldK,whiteK);
      float vk=clamp((xk-.012)*6.76,0.,1.);
      float uk=.133+vk*(.166-.065*vk);
      float dk=.078+vk*(.235-.078*vk);
      float ik=min(min(uk-yk,yk-dk),min(xk-.012+.046*(yk-.10),.158-xk));
      float edgeK=max(.001,fwidth(ik)*.6);
      float emblemK=smoothstep(-edgeK,edgeK,ik)*smoothstep(.018,.063,kestrelP.z);
      vec3 inlayK=vec3(1.,.53,.115)*(.78+2.9*min(.19,diffuseColor.r));
      diffuseColor.rgb=mix(diffuseColor.rgb,inlayK,emblemK);
      totalEmissiveRadiance+=vec3(.095,.019,.002)*emblemK;
      // A matte, grooved sole and a narrow heel tab keep a black boot
      // readable when it folds up in the shadow of the opposite leg.
      float midK=abs(xk-.105+.06*min(zk,0.));
      float footK=max(.001,fwidth(yk)*.66);
      float soleK=1.-smoothstep(-1.124-footK,-1.124+footK,yk);
      float padK=1.-smoothstep(-1.144-footK,-1.144+footK,yk);
      float treadK=sin((zk-.52*midK)*163.);
      float ribK=smoothstep(-.21,.32,treadK)*padK;
      vec3 rubberK=vec3(.064,.075,.091)*(.83+.17*ribK-.53*padK);
      diffuseColor.rgb=mix(diffuseColor.rgb,rubberK,soleK*.84);
      float tabK=.010-abs(yk+1.072-.64*midK);
      float heelK=smoothstep(-footK,footK,tabK)*smoothstep(.025,.045,zk);
      float grooveK=1.-smoothstep(.012,.019,abs(zk+.046-.52*midK));
      float markK=heelK+.87*padK*grooveK*(1.-smoothstep(.030,.046,midK));
      diffuseColor.rgb=mix(diffuseColor.rgb,inlayK,markK);
      totalEmissiveRadiance+=vec3(.062,.012,.002)*markK;
    `).replace('#include <opaque_fragment>',`
      // The weave glances towards the sky at a grazing angle. Sample
      // the indirect light already computed on this side of the limb
      // so the reflection dies out in shadow and dark interiors.
      float grazingK=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      float skyK=.5+.5*inverseTransformDirection(normal,viewMatrix).y;
      float fillK=clamp(dot(reflectedLight.indirectDiffuse/(diffuseColor.rgb+.012),vec3(.25,.55,.20)),0.,1.);
      float sheenK=(.047+1.045*grazingK*(.24+.76*grazingK))*(.42+.58*skyK);
      vec3 fiberK=mix(vec3(.51,.66,.96),vec3(.98,.48,.32),max(fieldK,whiteK));
      // A warmer highlight appears on the sun-facing folds.
      vec3 glintK=reflectedLight.directDiffuse/(diffuseColor.rgb+.11);
      glintK=clamp(glintK,0.,1.)*vec3(.23,.16,.11);
      outgoingLight+=sheenK*((.136+.55*fillK)*fiberK+glintK)*(1.-.67*soleK);
      #include <opaque_fragment>
    `)
  }
}
// Secondary joints live only on the fitted model. The same authored wrists
// and end effectors still drive the tether and the IK solver.
function controls(T,joints){
  const bones={...joints},extra=[],sides=[]
  for(const side of [-1,1]){
    const id=side<0?'L':'R',arm=joints['upperArm'+id],hand=joints['hand'+id]
    function bone(name,parent,pos){
      const b=new T.Bone()
      b.name=name+id;b.position.copy(pos)
      bones[b.name]=b;extra.push(b)
      parent.add(b)
      return b
    }
    const shoulder=bone('scapula',arm.parent,arm.position)
    const knuckle=bone('knuckle',hand,new T.Vector3(0,-.074,0))
    const fingers=bone('fingers',knuckle,new T.Vector3(0,-.046,0))
    const thumb=bone('thumb',hand,knuckle.position)
    const edge=bone('edge',hand,knuckle.position)
    const outer=bone('outer',edge,fingers.position)
    const shin=joints['shin'+id]
    const cap=bone('kneecap',shin.parent,shin.position)
    sides.push({side,arm,shoulder,knuckle,fingers,thumb,edge,outer,shin,cap,curl:.15,grip:0,fan:0})
  }
  const dir=new T.Vector3()
  let lastTime=-1
  function update(s,dt){
    const pending=s.anchor&&s.swingTime+.027<s.reachDelay
    const active=s.climb?.tow||s.zip||(!pending&&s.anchor)
    const airborne=!s.grounded&&!s.zip&&!s.climb&&!s.wall&&!s.mantle
    const pace=s.grounded?Math.hypot(s.vx,s.vz):0
    const groundGrip=.22+.59*Math.min(1,Math.max(0,(pace-2)/5))+.10*Math.min(1,Math.max(0,(pace-10)/7))
    // The game reuses s and rewinds its clock on restart or travel.
    const rate=lastTime<0||s.time<lastTime?1:1-Math.exp(-Math.max(.001,dt)*24)
    lastTime=s.time??0
    for(const q of sides){
      const {side,arm,shoulder,knuckle,fingers,thumb,edge,outer,shin,cap}=q
      dir.set(0,-1,0).applyQuaternion(arm.quaternion)
      // Relax the free hand as the arm drops.
      const close=s.zip||active&&side===(active.side??s.side??1)
      const free=.12+.09*Math.max(0,-dir.y)
      // Open the reaching hand, then start closing around the grip just
      // before the line appears so the fingers are loaded at first pull.
      const reach=pending&&s.side===side?s.drawWeight:s.nextLine?.side===side?s.drawWeight??s.catchWeight??0:0
      const open=Math.sin(reach*Math.PI)
      const fingersReady=free*(1-open*.76)+.44*reach**6
      // The support hand is still crossing the body at half clasp.
      // Fan the fingertips first, then cinch them on the last approach.
      let clasp=airborne&&s.anchor&&!close?s.clasp||0:0
      // At the ends of the two-handed pull, the wrist can lag behind
      // the pose. Keep the support fingers open until the hands meet.
      if(clasp&&joints.emitterL&&joints.emitterR){
        const a=joints.emitterL.matrixWorld.elements,b=joints.emitterR.matrixWorld.elements
        const span=Math.hypot(a[12]-b[12],a[13]-b[13],a[14]-b[14])
        const far=Math.min(1,Math.max(0,(span-.164)/.16))
        clasp*=1-.11*far*far*(3-2*far)
      }
      const fan=airborne&&!close?(clasp?Math.sin(Math.PI*clasp):open):0
      const grip=airborne&&s.anchor?(close?1:clasp**3):0
      const amount=close?1:s.grounded?groundGrip:Math.max(fingersReady*(1-.65*fan),grip)
      const catchRate=clasp?rate*(2-rate):rate
      q.curl+=(amount-q.curl)*catchRate
      q.grip=airborne?q.grip+(grip-q.grip)*catchRate:0
      q.fan=airborne?q.fan+(fan-q.fan)*catchRate:0
      // Above horizontal the deltoid follows the shoulder. At full
      // reach ease its lift so the collar blends into the raised sleeve.
      // The arm and both emitters stay on their solved paths.
      const rise=Math.acos(Math.min(1,Math.max(-1,-dir.y)))-.477
      const lift=Math.max(0,rise-.81)
      const overhead=Math.max(0,lift-.5)*Math.min(1,q.grip+q.fan)
      shoulder.rotation.z=side*(rise*.40-lift*.12)
      shoulder.position.copy(arm.position)
      shoulder.position.x+=side*.009*overhead
      shoulder.position.y+=Math.max(0,rise)*.011+lift*.013-.016*overhead
      shoulder.scale.y=1+lift*.30-.22*overhead
      // Rotate the two edges of the hand about the first knuckles.
      // The thumb crosses the index finger as the little finger tucks in.
      const flex=-side*(1.19+.29*q.curl)*q.curl
      const fold=(1.28+.45*q.curl)*q.curl
      knuckle.rotation.set(.15*q.fan,0,flex,'ZXY')
      edge.rotation.set(-.22*q.fan,0,flex,'ZXY')
      knuckle.position.y=-.074-.004*q.fan
      edge.position.y=-.074-.005*q.fan
      fingers.rotation.z=-side*(fold+.24*q.grip)
      outer.rotation.z=-side*(fold+.43*q.grip)
      outer.position.y=-.046+.008*q.grip
      thumb.rotation.set(0,side*(.17*q.grip-.18*q.fan),flex*(1-q.grip))
      thumb.position.x=-side*(.021*q.grip+.019*q.fan)
      thumb.position.z=.019*q.grip
      cap.quaternion.identity().slerp(shin.quaternion,.5)
      cap.updateWorldMatrix(true,false)
      shoulder.updateWorldMatrix(true,false)
      knuckle.updateWorldMatrix(true,true)
      thumb.updateWorldMatrix(false,false)
      edge.updateWorldMatrix(false,true)
    }
  }
  return {bones,update,dispose(){for(const b of extra)b.removeFromParent()}}
}
// Split the two existing glove influences once at load, using free slots
// and preserving the exact byte sums. Matching bind frames leave the
// resting shape intact. The six followers fit the same bone texture.
function gloves(g,bind,joints,bones,inverse){
  const {position,skinIndex,skinWeight}=g.attributes
  const idx=skinIndex.array,w=skinWeight.array
  for(const id of ['L','R']){
    const k=bind.findIndex(b=>b[0]==='knuckle'+id)
    const f=bind.findIndex(b=>b[0]==='fingers'+id)
    if(k<0||f<0)continue
    const thumb=bones.length,edge=thumb+1,outer=thumb+2
    bones.push(joints['thumb'+id],joints['edge'+id],joints['outer'+id])
    inverse.push(inverse[k].clone(),inverse[k].clone(),inverse[f].clone())
    const [,x,y,,a]=bind[k],c=Math.cos(a),s=Math.abs(Math.sin(a))
    for(let i=0;i<idx.length;i+=4){
      for(let j=i;j<i+4&&w[j];j++){
        if(idx[j]!==k&&idx[j]!==f)continue
        const v=i/4,z=position.getZ(v)
        // The thumb projects diagonally from the wrist and ends just
        // past the first joint. Exclude the index below that crease.
        const dx=Math.abs(position.getX(v))-Math.abs(x),dy=position.getY(v)-y
        const inset=-z-dx*c-dy*s,along=dx*s-dy*c
        const wrap=idx[j]===k?Math.min(inset-.056,.019-along)/.008:0
        const t=wrap>0?wrap:(z+.031)/.062
        if(t<=0)continue
        const helper=wrap>0?thumb:idx[j]===k?edge:outer
        const part=Math.round(w[j]*Math.min(1,t))
        if(part===w[j])idx[j]=helper
        else if(part&&!w[i+3]){
          const slot=w[i+2]?i+3:i+2
          idx[slot]=helper
          w[slot]=part
          w[j]-=part
        }
      }
    }
  }
}
// Two-way linear skinning flattens the kneecap in deep tucks. A third
// influence at half flexion carries the front of the knee around the bend.
// Reuse an empty slot on the runtime copy, preserving the byte weight sum.
function kneecaps(g,bind,joints,bones,inverse){
  const {position,skinIndex,skinWeight}=g.attributes
  const idx=skinIndex.array,w=skinWeight.array
  for(const side of ['L','R']){
    const thigh=bind.findIndex(b=>b[0]==='thigh'+side)
    const shin=bind.findIndex(b=>b[0]==='shin'+side)
    if(thigh<0||shin<0)continue
    const cap=bones.length
    bones.push(joints['kneecap'+side])
    inverse.push(inverse[shin].clone())
    for(let i=0;i<idx.length;i+=4){
      if(w[i+2]||!w[i+1])continue
      if(!(idx[i]===thigh&&idx[i+1]===shin||idx[i]===shin&&idx[i+1]===thigh))continue
      const front=Math.min(1,Math.max(0,.4-position.getZ(i/4)*10))
      const share=Math.round(w[i]*w[i+1]/255*front)
      if(!share)continue
      idx[i+2]=cap
      w[i+2]=share*2
      w[i]-=share
      w[i+1]-=share
    }
  }
}
function unpack(T,bytes,joints){
  const h=new DataView(bytes)
  if(h.getUint32(0,false)!==0x4b534b31)throw Error('Unknown suit format')
  const n=h.getUint32(4,true)
  let p=8
  function array(A,size){
    const result=new A(bytes,p,size)
    p=(p+size*A.BYTES_PER_ELEMENT+3)&~3
    return result
  }
  const m=JSON.parse(new TextDecoder().decode(array(Uint8Array,n)))
  const bones=[],inverse=[]
  const g=new T.BufferGeometry()
  const attr=(name,A,size,normalized=false)=>g.setAttribute(name,new T.BufferAttribute(array(A,m.count*size),size,normalized))
  attr('position',Float32Array,3)
  attr('normal',Int16Array,3,true)
  attr('uv',m.floatUV?Float32Array:Uint16Array,2,!m.floatUV)
  attr('skinIndex',Uint8Array,4)
  attr('skinWeight',Uint8Array,4,true)
  tailor(g,m,joints)
  for(const [name,x,y,z,angle] of m.bind){
    if(!joints[name])throw Error('Missing swing joint '+name)
    bones.push(joints[name])
    inverse.push(new T.Matrix4().makeRotationZ(angle).setPosition(x,y,z).invert())
  }
  kneecaps(g,m.bind,joints,bones,inverse)
  gloves(g,m.bind,joints,bones,inverse)
  if(m.vertexColors)attr('color',Uint8Array,3,true)
  g.setIndex(new T.BufferAttribute(array(m.count>65535?Uint32Array:Uint16Array,m.indices),1))
  if(m.materials.length>1)for(const group of m.groups)g.addGroup(...group)
  const images=m.images.map(([size,type])=>new Blob([array(Uint8Array,size)],{type}))
  if(p!==bytes.byteLength)throw Error('Incomplete suit buffer')
  return {g,m,bones,inverse,images}
}
async function load(k,body){
  if(!load.ready)return null
  const response=await fetch('swing/fitmesh.bin')
  if(!response.ok)throw Error('Swing suit HTTP '+response.status)
  const T=k.T||window.THREE
  const data=await response.arrayBuffer(),rig=controls(T,body.joints)
  let parsed
  try{parsed=unpack(T,data,rig.bones)}catch(e){rig.dispose();throw e}
  const {g,m,bones,inverse,images}=parsed
  const textures=[],materials=[]
  let mesh,skeleton,attached=false,disposed=false
  function dispose(){
    if(disposed)return
    disposed=true
    if(attached)body.mesh.visible=true
    if(mesh)k.actorLight?.removeSkin?.(mesh)
    rig.dispose()
    attached=false
    mesh?.removeFromParent()
    skeleton?.dispose()
    g.dispose()
    for(const a of materials)a.dispose()
    for(const t of textures){t.dispose();t.image.close()}
  }

  try{
    const results=await Promise.allSettled(images.map(im=>createImageBitmap(im,{premultiplyAlpha:'none',colorSpaceConversion:'none'})))
    for(let i=0;i<results.length;i++){
      const img=results[i]
      if(img.status!=='fulfilled')continue
      const t=new T.Texture(img.value)
      t.name='Kestrel fabric '+i;t.flipY=false;t.anisotropy=4
      if(m.materials.some(mat=>mat.map===i))t.colorSpace=T.SRGBColorSpace
      if(m.floatUV)t.wrapS=t.wrapT=T.RepeatWrapping
      t.needsUpdate=true
      textures.push(t)
    }
    if(textures.length!==results.length)throw Error('Texture decode failed')
    for(const a of m.materials){
      const packed=textures[a.mr]
      const material=new T.MeshStandardMaterial({
        color:new T.Color().fromArray(a.tint),map:textures[a.map]||null,
        normalMap:textures[a.normal]||null,normalScale:new T.Vector2(.72,-.72),
        roughness:a.roughness,metalness:a.metalness,
        roughnessMap:packed||null,metalnessMap:packed||null,vertexColors:m.vertexColors,
        side:a.double?T.DoubleSide:T.FrontSide
      })
      material.name='Kestrel • composite'
      materials.push(material)
      wings(material,!!(k.inMotion&&k.lens?.limbShutter))
      k.inMotion?.(material)
    }
    skeleton=new T.Skeleton(bones,inverse)
    mesh=new T.SkinnedMesh(g,materials.length===1?materials[0]:materials)
    mesh.bind(skeleton,new T.Matrix4())
    mesh.name='Kestrel • fitted suit'
    mesh.frustumCulled=false
    mesh.castShadow=body.mesh.castShadow;mesh.receiveShadow=body.mesh.receiveShadow
    mesh.renderOrder=body.mesh.renderOrder
    if(Array.isArray(mesh.material))mesh.material.visible=true
    k.actorLight?.skin?.(mesh)
    body.root.add(mesh)
    body.mesh.visible=false
    attached=true
    const suit={mesh,dispose,update:rig.update}
    if(k.inMotion&&k.lens?.limbShutter){
      // Pose time follows displayed animation even above the physics rate.
      suit.poseTime=0
      suit.update=(s,dt)=>{rig.update(s,dt);suit.poseTime+=dt}
    }
    return suit
  }catch(e){dispose();throw e}
}
load.ready=available
window.SwingSkin=load
})()
