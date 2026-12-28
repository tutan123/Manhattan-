'use strict'
// Static independent sweep/anchor index. Keep the centimetre records packed
// and decode only the handful of prisms actually visited by the player.
;((host)=>{
function contains(ring,x,z){
 let inside=false
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const a=ring[i],b=ring[j]
   if((a[1]>z)!==(b[1]>z)&&x<a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]))inside=!inside
 }
 return inside
}
// Narrow-phase pose contacts on the streamed wall. Resolve individual
// glazing panels, ledges and projecting shop fronts without testing the
// entire district for every wrist and foot. Two small grids are reused
// across walls. Collision and anchors remain independent of visual LOD.
function facadeProbe(k){
 const {abs,min,max,floor,ceil}=Math
 const W=96,H=768,S=16,range=1.62
 const grid=()=>({depth:new Uint16Array(W*H),jobs:[],owner:null,group:null})
 let writing=grid(),ready=grid(),lastFrame=-1,lastId='',site=null
 // Project each triangle into the wall frame. Depth is in mm, 0 is
 // empty. Only rasterise triangles facing the vertical contact plane.
 function draw(g,x,y,z,u,v,w,a,b,c){
   if(min(x,u,a)>=W||max(x,u,a)<0||min(y,v,b)>=H||max(y,v,b)<0||
     min(z,w,c)>range||max(z,w,c)<-.48)return
   const X=u-x,Y=v-y,Z=w-z,A=a-x,B=b-y,C=c-z
   const det=X*B-Y*A
   if(abs(det)<.65)return
   const dzdx=(Z*B-C*Y)/det,dzdy=(X*C-A*Z)/det
   if(abs(dzdx)+abs(dzdy)>.14)return
   const x0=max(0,ceil(min(x,u,a))),x1=min(W-1,floor(max(x,u,a)))
   const y0=max(0,ceil(min(y,v,b))),y1=min(H-1,floor(max(y,v,b)))
   const dir=det<0?-1:1,du=-A*dir,dv=B*dir,eu=X*dir,ev=-Y*dir,area=abs(det)+1e-4
   for(let j=y0;j<=y1;j++){
     let s=(x0-x)*dv+(j-y)*du,t=(x0-x)*ev+(j-y)*eu
     let depth=500+1000*(z+dzdx*(x0-x)+dzdy*(j-y))
     for(let i=x0;i<=x1;i++,s+=dv,t+=ev,depth+=1000*dzdx){
       if(s<-.0001||t<-.0001||s+t>area)continue
       const p=j*W+i
       if(depth>g[p]&&depth<=500+range*1000)g[p]=depth+.5
     }
   }
 }
 function start(q,site,x,y,z,nx,nz){
   q.owner=site;q.group=site.group;q.nx=nx;q.nz=nz;q.x=x;q.y=y;q.z=z
   q.depth.fill(0);q.jobs.length=0;q.index=0
   q.group.traverseVisible(o=>{
     if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||!o.material?.visible||o.material.opacity<.22)return
     const geom=o.geometry,p=geom?.attributes.position
     if(!p||p.isInterleavedBufferAttribute||p.itemSize!==3)return
     const m=o.matrixWorld.elements,s=geom.boundingSphere
     if(s){
       const v=s.center,dx=m[0]*v.x+m[4]*v.y+m[8]*v.z+m[12]-x,dz=m[2]*v.x+m[6]*v.y+m[10]*v.z+m[14]-z
       const dy=m[1]*v.x+m[5]*v.y+m[9]*v.z+m[13]-y,r=s.radius*o.matrixWorld.getMaxScaleOnAxis()
       if(abs(dx*nx+dz*nz)>r+range||abs(dx*nz-dz*nx)>r+3||abs(dy)>r+24)return
     }
     // Fused local -> world -> contact projection. Kit output occasionally
     // has a local origin; treating all positions as world space misses it.
     const t=[]
     for(let i=0;i<16;i+=4){
       const dx=m[i]-(i===12?x:0),dz=m[i+2]-(i===12?z:0)
       t.push((dz*nx-dx*nz)*S+(i===12?W/2:0),m[i+1]*S+(i===12?H/2-y*S:0),dx*nx+dz*nz)
     }
     const idx=geom.index?.array,j=geom.drawRange.start
     q.jobs.push({p:p.array,idx,t,j,end:min(j+geom.drawRange.count,idx?idx.length:p.count)})
   })
   // Signs and trims are often small, isolated meshes. Admit them before
   // the district-wide stone and brick batches.
   q.jobs.sort((a,b)=>a.end-b.end)
 }
 function scan(q,endTime){
   while(q.index<q.jobs.length){
     const job=q.jobs[q.index],{p,idx,t,end}=job
     const [a,b,c,d,e,f,h,i,j,u,v,w]=t
     while(job.j+2<end){
       const stop=min(job.j+384,end)
       for(let m=job.j;m+2<stop;m+=3){
         const I=3*(idx?idx[m]:m),J=3*(idx?idx[m+1]:m+1),K=3*(idx?idx[m+2]:m+2)
         const x=p[I],y=p[I+1],z=p[I+2],r=p[J],s=p[J+1],l=p[J+2],X=p[K],Y=p[K+1],Z=p[K+2]
         const y1=b*x+e*y+i*z+v,y2=b*r+e*s+i*l+v,y3=b*X+e*Y+i*Z+v
         if(min(y1,y2,y3)>=H||max(y1,y2,y3)<0)continue
         const x1=a*x+d*y+h*z+u,x2=a*r+d*s+h*l+u,x3=a*X+d*Y+h*Z+u
         if(min(x1,x2,x3)>=W||max(x1,x2,x3)<0)continue
         draw(q.depth,x1,y1,c*x+f*y+j*z+w,x2,y2,c*r+f*s+j*l+w,x3,y3,c*X+f*Y+j*Z+w)
       }
       job.j=stop
       if(performance.now()>=endTime)return false
     }
     q.index++
   }
   q.jobs.length=0
   return true
 }
 function fits(q,x,y,z,nx,nz,pad){
   if(q.owner!==site||q.group!==site.group||nx*q.nx+nz*q.nz<.999)return false
   const dx=x-q.x,dz=z-q.z
   return abs(dx*q.nx+dz*q.nz)<.25&&abs(dz*q.nx-dx*q.nz)<3-pad&&abs(y-q.y)<24-pad*4
 }
 return function facade(id,x,y,z,nx,nz){
   const places=k.world?.marks?.places
   if(!id||!places)return 0
   id=String(id)
   if(id!==lastId){
     site=places.find(o=>o.b.id===id||o.b.members[id])
     lastId=id
   }
   if(!site?.group?.visible)return 0
   const frame=k.renderer?.info?.render?.frame??floor(performance.now()/8)
   if(frame!==lastFrame&&!fits(ready,x,y,z,nx,nz,1.1)){
     lastFrame=frame
     const deadline=performance.now()+.88
     if(!fits(writing,x,y,z,nx,nz,.4))start(writing,site,x,y,z,nx,nz)
     if(scan(writing,deadline)){
       const tmp=ready;ready=writing;writing=tmp
       writing.owner=null;writing.group=null
     }
   }
   const q=fits(ready,x,y,z,nx,nz,.13)?ready:fits(writing,x,y,z,nx,nz,.13)?writing:null
   if(!q)return 0
   const dx=x-q.x,dz=z-q.z
   const U=Math.round((dz*q.nx-dx*q.nz)*S+W/2),V=Math.round((y-q.y)*S+H/2)
   let depth=0
   for(let j=V-2;j<=V+2;j++){
     const p=j*W+U
     depth=max(depth,q.depth[p-1],q.depth[p],q.depth[p+1])
   }
   return depth?(depth-500)*.001-(dx*q.nx+dz*q.nz):0
 }
}
// The TSX display opens onto a real stage. Follow both moving panels
// using the clock and hinge motion in duffy.js / tsxProgram. Their steel
// frame, returns and the stage behind them are in the static index.
function stageDoors(k){
 const X=-983.171963,Z=-4156.283152,u=.062705407,v=.998032080
 const leaves=[-1,1].map(side=>({side,id:'1085493',key:side===1?-2:-1,
   base:24.887,top:31.12,moving:true,holes:[],ring:[[0,0],[0,0],[0,0],[0,0]]}))
 let last=-1
 const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
 function sync(t){
   const a=1.558*ease((t-18)/15)*(1-ease((t-53)/15))
   if(a===last)return
   last=a
   const co=Math.cos(a),si=Math.sin(a)
   for(const p of leaves){
     // Local X runs along the face. Each leaf turns inward about the
     // outside edge. Keep both rings clockwise at every opening angle.
     const hinge=p.side*4.796,s=-p.side*si
     p.x0=p.z0=Infinity;p.x1=p.z1=-Infinity
     for(let i=0;i<4;i++){
       const left=i===0||i===3
       const x=left===(p.side<0)?p.side*.028:-p.side*4.778,z=i<2?-.007:-.437
       const along=hinge+co*x+s*z,out=co*z-s*x
       const q=p.ring[i],px=q[0]=X+u*along-v*out,pz=q[1]=Z+v*along+u*out
       p.x0=Math.min(p.x0,px);p.x1=Math.max(p.x1,px)
       p.z0=Math.min(p.z0,pz);p.z1=Math.max(p.z1,pz)
     }
   }
 }
 return function add(x,z,r,out){
   sync(((k.time?.value||0)+8)%88)
   for(const p of leaves)
     if(x+r>=p.x0&&x-r<=p.x1&&z+r>=p.z0&&z-r<=p.z1)out.push(p)
 }
}
function SwingCity(k={},bytes){
 let data,records,refs,size,minI,minJ,w,h,calls=0,lastSweep=0
 const cache=new Map(),scratch=[],stage=stageDoors(k)
 function setup(bytes){
   const a=data=ArrayBuffer.isView(bytes)?new Int32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4):new Int32Array(bytes)
   if(a[0]!==0x31435753||a.length!==12+a[8]+a[9]+a[10]||a[8]!==a[4]*a[5]+1)throw Error('Invalid swing/blocks.bin')
   size=a[1];minI=a[2];minJ=a[3];w=a[4];h=a[5];refs=12+a[8];records=refs+a[9]
   city.count=a[6];city.buildings=a[7];city.loaded=true
   return city
 }
 function decode(i){
   const a=data,x=a[i+1],z=a[i+2],bounds=a[i+3],heights=a[i+4],n=a[i+5]
   let p=i+6,holes=[],ring
   for(let j=0;j<n;j++){
     const length=a[p++],r=new Array(length)
     for(let u=0;u<length;u++){
       const v=a[p++]
       r[u]=[(x+(v&65535))/100,(z+(v>>>16))/100]
     }
     if(j===0)ring=r
     else holes.push(r)
   }
   const b={id:String(Math.abs(a[i])),foundation:a[i]<0,key:i,x0:x/100,z0:z/100,x1:(x+(bounds&65535))/100,z1:(z+(bounds>>>16))/100,
     base:((heights&65535)-6400)/100,top:((heights>>>16)-6400)/100,ring,holes,seen:0}
   cache.set(i,b)
   return b
 }
 // Inclusive square query, in metres. A supplied array is cleared on entry.
 function near(x,z,r=0,out=[]){
   out.length=0
   if(!data)return out
   const n=++calls
   const i0=Math.max(0,Math.floor((x-r)/size)-minI),i1=Math.min(w-1,Math.floor((x+r)/size)-minI)
   const j0=Math.max(0,Math.floor((z-r)/size)-minJ),j1=Math.min(h-1,Math.floor((z+r)/size)-minJ)
   if(i0>i1||j0>j1)return out
   for(let j=j0;j<=j1;j++){
     const last=refs+data[12+j*w+i1+1]
     for(let t=refs+data[12+j*w+i0];t<last;t++){
       const i=records+data[t]
       const b=cache.get(i)||decode(i)
       if(b.seen===n)continue
       b.seen=n
       if(x+r>=b.x0&&x-r<=b.x1&&z+r>=b.z0&&z-r<=b.z1)out.push(b)
     }
   }
   if(x+r>-984&&x-r< -977&&z+r> -4162&&z-r< -4150)stage(x,z,r,out)
   if(cache.size>8192&&n-lastSweep>=128){
     lastSweep=n
     for(const [i,b] of cache){
       if(b.seen<n-128)cache.delete(i)
       if(cache.size<=6144)break
     }
   }
   return out
 }
 function ground(x,z){
   const h=k.height?.(x,z)??0
   const y=k.world?.measure?.(x,z)
   return h+(Number.isFinite(y)&&y>=-.3?y:0)
 }
 function roof(x,z){
   let y=ground(x,z)
   for(const b of near(x,z,0,scratch)){
     if(b.top<=y||!contains(b.ring,x,z))continue
     let hole=false
     for(const ring of b.holes)if(contains(ring,x,z)){hole=true;break}
     if(!hole)y=b.top
   }
   return y
 }
 const city={near,ground,roof,facade:facadeProbe(k),count:0,buildings:0,loaded:false,ready:null}
 city.ready=bytes?Promise.resolve(setup(bytes)):fetch('swing/blocks.bin').then(response=>{
   if(!response.ok)throw Error('Swing geometry HTTP '+response.status)
   return response.arrayBuffer()
 }).then(setup)
 return city
}
host.SwingCity=SwingCity
if(typeof module==='object'&&module.exports)module.exports=SwingCity
})(typeof window==='undefined'?globalThis:window)
