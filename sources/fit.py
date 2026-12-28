"""Fit a static Y-up A- or T-pose GLB to SwingBody. Python 3 + numpy."""
from pathlib import Path
import json, argparse, struct, math
import numpy as np

def unit(v):
    return v / np.maximum(1e-12,np.linalg.norm(v,axis=-1,keepdims=True))

def frame(direction):
    y=-unit(direction)
    x=unit(np.cross(y,[0,0,1]))
    return np.column_stack((x,y,np.cross(x,y)))

def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

def read_glb(path):
    raw=path.read_bytes()
    magic,ver,size,n,kind=struct.unpack_from('<4sIII4s',raw)
    assert magic==b'glTF' and ver==2 and size==len(raw) and kind==b'JSON'
    gl=json.loads(raw[20:20+n])
    data=memoryview(raw)[28+n:]
    def view(i):
        v=gl['bufferViews'][i]
        p=v.get('byteOffset',0)
        assert v['buffer']==0
        return data[p:p+v['byteLength']]
    def get(i):
        a=gl['accessors'][i]
        j=a['bufferView']
        dt=np.dtype({5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1',5120:'i1',5122:'<i2'}[a['componentType']])
        w={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        stride=gl['bufferViews'][j].get('byteStride',dt.itemsize*w)
        x=np.ndarray((a['count'],w),dt,view(j),a.get('byteOffset',0),(stride,dt.itemsize))
        return np.maximum(-1,x.astype(float)/np.iinfo(dt).max) if a.get('normalized') else x
    images=[];tex={};mats=[];mat_ids={}
    def texture(slot):
        if not slot:return -1
        i=gl['textures'][slot['index']]['source']
        if i not in tex:
            img=gl['images'][i];tex[i]=len(images)
            images.append((bytes(view(img['bufferView'])),img['mimeType']))
        return tex[i]
    def material(i):
        if i not in mat_ids:
            m=gl['materials'][i] if i>=0 else {}
            p=m.get('pbrMetallicRoughness',{})
            mr=texture(p.get('metallicRoughnessTexture'))
            mat_ids[i]=len(mats)
            mats.append(dict(tint=p.get('baseColorFactor',[1]*4)[:3],double=m.get('doubleSided',False),
                map=texture(p.get('baseColorTexture')),mr=mr,normal=texture(m.get('normalTexture')),
                roughness=float(np.clip(p.get('roughnessFactor',1 if mr>=0 else .72),.45,1)),
                metalness=float(np.clip(p.get('metallicFactor',1 if mr>=0 else .09),0,.75 if mr>=0 else .21))))
        return mat_ids[i]
    points=[];faces=[];uv=[];rgb=[];groups=[]
    def visit(i,parent):
        n=gl['nodes'][i]
        x,y,z,w=n.get('rotation',[0,0,0,1])
        m=np.eye(4)
        m[:3,:3]=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
                           [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
                           [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])*n.get('scale',[1,1,1])
        m[:3,3]=n.get('translation',[0,0,0])
        m=parent@(np.array(n['matrix']).reshape(4,4).T if 'matrix' in n else m)
        if 'mesh' in n:
            for p in gl['meshes'][n['mesh']]['primitives']:
                if p.get('mode',4)!=4:continue
                a=p['attributes']
                v=get(a['POSITION'])@m[:3,:3].T+m[:3,3]
                f=get(p['indices']).astype('i4').reshape(-1,3) if 'indices' in p else np.arange(len(v)).reshape(-1,3)
                if np.linalg.det(m[:3,:3])<0:f=f[:,::-1]
                groups.append([sum(map(len,faces))*3,len(f)*3,material(p.get('material',-1))])
                faces.append(f+sum(map(len,points)))
                points.append(v)
                uv.append(get(a['TEXCOORD_0']) if 'TEXCOORD_0' in a else np.zeros((len(v),2)))
                rgb.append(get(a['COLOR_0'])[:,:3] if 'COLOR_0' in a else np.ones((len(v),3)))
        for j in n.get('children',[]):visit(j,m)
    for i in gl['scenes'][gl.get('scene',0)]['nodes']:visit(i,np.eye(4))
    return np.vstack(points),np.vstack(faces),np.vstack(uv),np.vstack(rgb),groups,mats,images

def canonical(p,face):
    a=math.radians({'+z':180,'-z':0,'-x':-90,'+x':90}[face])
    p=p@np.array([[math.cos(a),0,-math.sin(a)],[0,1,0],[math.sin(a),0,math.cos(a)]])
    p*=1.753/np.ptp(p[:,1])
    p[:,1]-=p[:,1].min()+1.15
    head=p[(p[:,1]>.41)&(p[:,1]<.52)]
    p[:,0]-=np.quantile(head[:,0],[.01,.99]).mean()
    pelvis=p[(np.abs(p[:,0])<.14)&(np.abs(p[:,1]+.21)<.05)]
    p[:,2]-=np.quantile(pelvis[:,2],[.01,.99]).mean()
    return p

def middle(points,seed,axis=1,width=.023):
    cloud=points[abs(points[:,axis]-seed[axis])<width]
    if len(cloud)<5:return np.array(seed,float)
    p=np.quantile(cloud,[.01,.99],axis=0).mean(axis=0)
    p[axis]=seed[axis]
    return p

def report(p):
    for y in np.arange(.575,-1.155,-.05):
        q=p[abs(p[:,1]-y)<.025]
        if not len(q):continue
        xs=np.sort(q[:,0])
        limits=np.where(np.diff(xs)>.025)[0]
        print('%6.3f'%y,' '.join('[%5.3f..%5.3f]'%(x.min(),x.max()) for x in np.split(xs,limits+1)), 'z %.3f..%.3f'% (q[:,2].min(),q[:,2].max()))

def estimate(p):
    x,y,z=p.T
    mid=p[(abs(x)<.184)&(y>-.44)]
    cr=mid[(abs(mid[:,0])<.017)&(mid[:,1]<-.08)]
    hip=(np.clip(cr[:,1].min(),-.32,-.18) if len(cr) else -.26)+.04
    joints={}
    for name,h in [('hips',hip+.035),('spine',hip+.11),('chest',hip+.185),('neck',.313),('head',.395)]:
        joints[name]=middle(mid,[0,h,0])
    joints['neck'][2]=.005
    joints['head'][2]=.0
    for side in [-1,1]:
        k='L' if side<0 else 'R'
        leg=p[(x*side>.005)&(x*side<.29)]
        toe=middle(leg,[side*.15,-1.064,0],width=.016)
        toe[2]=middle(leg,[side*.15,-1.015,0])[2]
        knee=middle(leg,[side*.125,hip+.458*(-1.064-hip),0])
        fem=middle(leg,[side*.100,hip-.1,0])
        fem[1]=hip;fem[0]*=.91
        joints['thigh'+k],joints['shin'+k],joints['foot'+k]=fem,knee,toe
        arm=p[(x*side>.262)&(y>-.485)&(y<.4)]
        if len(arm)<20:raise ValueError('Expected a separated A or T pose')
        shoulder=np.array([side*.20,.248,joints['neck'][2]])
        v=arm-shoulder
        d=unit(np.median(v[np.linalg.norm(v,axis=1)>.32],axis=0))
        length=np.quantile(v@d,.995)
        def section(t):
            a=arm[np.abs(v@d-length*t)<.036]
            return np.quantile(a,[.035,.965],axis=0).mean(axis=0) if len(a)>5 else shoulder+length*t*d
        joints.update({'upperArm'+k:shoulder,'forearm'+k:section(.405),'hand'+k:section(.775)})
    return joints

def fit(p,faces,j):
    x,y,z=p.T
    names=[];bind=[];weights=[];dest=[]
    def register(b,goal,weight,child=None,length=None,angle=0.):
        names.append(b)
        bind.append([b,*goal,angle])
        weights.append(weight)
        local=p-j[b]
        if child:
            v=j[child]-j[b]
            rot=frame(np.array([0.,1.,0.]) if b in ('chest','hips','spine','neck')
                      else np.array([math.sin(angle),-math.cos(angle),0]))
            local=local@frame(v)@np.diag([1,length/np.linalg.norm(v),1])@rot.T
        dest.append(local+goal)

    # The shoulder seam follows the armpit, not the nearest long bone.
    # The lateral separator rises away from the waist to keep fingers clear.
    sep=.182+.104*smooth(.09,-.20,y)+.012*smooth(.17,.32,y)
    width=.027+.085*smooth(.103,.31,y)+.035*smooth(.05,-.17,y)
    arm=smooth(sep-width,sep+width,abs(x))*smooth(-.54,-.41,y)
    lap=j['thighR'][1]
    leg=smooth(lap+.086,lap-.062,y+.036*np.exp(-(x/.06)**2))*(1-arm)
    trunk=np.maximum(0,1-arm-leg)
    spine=smooth(j['hips'][1]-.018,j['spine'][1]+.041,y)
    chest=smooth(j['spine'][1]-.01,.064,y)
    neck=smooth(.27,.365,y)*smooth(.145,.066,abs(x))
    head=smooth(.336,.403,y)
    head=np.minimum(head,neck+smooth(.36,.4,y))
    register('hips',[0,-.21,0],trunk*(1-spine),'spine',.075)
    register('spine',[0,-.135,0],trunk*spine*(1-chest),'chest',.075)
    register('chest',[0,-.06,0],trunk*spine*chest*(1-np.maximum(head,neck)),'neck',.366)
    register('neck',[0,.306,0],trunk*neck*(1-head),'head',.09)
    register('head',[0,.396,0],trunk*head)
    for side in [-1,1]:
        k='L' if side<0 else 'R'
        b='upperArm'+k;c='forearm'+k;d='hand'+k
        a=math.atan2(j[d][0]-j[b][0],j[b][1]-j[d][1])
        axis=np.array([math.sin(a),-math.cos(a),0])
        shoulder=np.array([side*.22,.25,0])
        elbow=smooth(-.069,.069,(p-j[c])@axis)
        wrist=smooth(-.045,.045,(p-j[d])@axis)
        part=arm*(x*side>0)
        register(b,shoulder,part*(1-elbow),c,.31,a)
        register(c,shoulder+.31*axis,part*elbow*(1-wrist),d,.275,a)
        register(d,shoulder+.585*axis,part*wrist,angle=a)
        # Relax fingers along the line through the metacarpals.
        local=p-j[d]
        handdir=unit(np.mean(local[(part>.9)&(local@axis>.105)],axis=0)) if np.any((part>.9)&(local@axis>.105)) else axis
        dest[-1]=local@frame(handdir)@frame(axis).T+shoulder+.585*axis
        b='thigh'+k;c='shin'+k;d='foot'+k
        knee=smooth(j[c][1]+.089,j[c][1]-.089,y)
        ankle=smooth(j[d][1]+.062,j[d][1]-.038,y)
        part=leg*smooth(-.032,.032,x*side)
        register(b,[side*.105,-.245,0],part*(1-knee),c,.438)
        register(c,[side*.105,-.683,0],part*knee*(1-ankle),d,.38)
        register(d,[side*.105,-1.063,0],part*ankle)
    # Keep bind shape independent from extra joint splits. Add two rows
    # of finger hinges and a floating shoulder follower for each arm.
    for side in [-1,1]:
        k='L' if side<0 else 'R'
        i=names.index('hand'+k)
        _,*coords,a=bind[i]
        axis=np.array([math.sin(a),-math.cos(a),0])
        dist=(dest[i]-coords)@axis
        grip=weights[i]*smooth(.051,.091,dist)
        tip=grip*smooth(.094,.143,dist)
        weights[i]=weights[i]-grip
        for label,length,q in [('knuckle',.074,grip-tip),('fingers',.120,tip)]:
            bind.append([label+k,*(coords+axis*length),a])
            dest.append(dest[i]);weights.append(q)
        b=names.index('upperArm'+k)
        c=names.index('chest')
        mix=np.minimum(weights[b],weights[c])*.76
        weights[b]=weights[b]-mix
        weights[c]=weights[c]-mix
        weights.append(mix*2)
        bind.append(['scapula'+k,side*.22,.25,0,0])
        dest.append((dest[b]+dest[c])*.5)
    # Weld UV seams while diffusing weights across the topology.
    _,index=np.unique(np.rint(p*1e5).astype('i4'),axis=0,return_inverse=True)
    index=index.ravel()
    weights=np.array(weights)
    weights/=weights.sum(axis=0)
    merged=np.zeros((len(weights),int(index.max()+1)))
    for i,w in enumerate(weights):
        merged[i]=np.bincount(index,w)/np.bincount(index)
    q=index[faces]
    a,b=np.hstack([q.ravel(),q[:,[1,2,0]].ravel()]),np.hstack([q[:,[1,2,0]].ravel(),q.ravel()])
    degree=np.maximum(1,np.bincount(a,minlength=merged.shape[1]))
    for _ in range(4):
        for i,w in enumerate(merged):
            merged[i]=.58*w+.42*np.bincount(a,w[b],minlength=len(w))/degree
    weights=merged[:,index].T
    slots=np.argsort(-weights,axis=1)[:,:4]
    v=np.take_along_axis(weights,slots,axis=1)
    v/=v.sum(axis=1)[:,None]
    weights=np.rint(v*255).astype(int)
    weights[:,0]+=255-weights.sum(axis=1)
    assert np.all(weights>=0) and weights.max()<=255
    fitted=(np.array(dest)[slots,np.arange(len(p))[:,None]]*weights[:,:,None]).sum(axis=1)/255
    # Rebuild smooth normals from the transformed surface, including atlas borders.
    a,b,c=fitted[faces].transpose(1,0,2)
    n=unit(np.cross(b-a,c-a))
    total=np.zeros((merged.shape[1],3))
    for col in q.T:
        np.add.at(total,col,n)
    normals=unit(total[index])
    assert np.isfinite(fitted).all()
    return fitted,normals,slots,weights,bind

def pack(out,fitted,normals,slots,weights,bind,f,uv,clr,groups,mats,images):
    has_rgb=bool(np.min(clr)<.999)
    float_uv=bool(np.min(uv)<-.0001 or np.max(uv)>1.0001)
    meta=dict(count=len(fitted),indices=f.size,bind=bind,groups=groups,materials=mats,
              vertexColors=has_rgb,floatUV=float_uv,images=[[len(raw),typ] for raw,typ in images])
    header=json.dumps(meta,separators=(',',':'),allow_nan=False).encode()
    chunks=[struct.pack('<4sI',b'KSK1',len(header)),header,fitted.astype('<f4').tobytes(),
        np.rint(normals*32767).astype('<i2').tobytes(),
        (uv.astype('<f4') if float_uv else np.rint(np.clip(uv,0,1)*65535).astype('<u2')).tobytes(),
        slots.astype('u1').tobytes(),weights.astype('u1').tobytes()]
    if has_rgb:chunks.append(np.rint(np.clip(clr,0,1)*255).astype('u1').tobytes())
    chunks.append(f.astype('<u4' if len(fitted)>65535 else '<u2').tobytes())
    chunks.extend(raw for raw,typ in images)
    tmp=out.with_suffix('.partial')
    tmp.write_bytes(b''.join(b+b'\0'*(-len(b)%4) for b in chunks))
    tmp.replace(out)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('glb',type=Path)
    parser.add_argument('--face',choices=['+z','-z','+x','-x'],default='+z')
    parser.add_argument('--report',action='store_true')
    parser.add_argument('--out',type=Path,default=Path(__file__).with_name('fitmesh.bin'))
    args=parser.parse_args()
    p,f,uv,clr,g,m,img=read_glb(args.glb)
    p=canonical(p,args.face)
    joints=estimate(p)
    if args.report:
        report(p)
        for name,j in joints.items():print(name,j.round(4))
    else:
        pack(args.out,*fit(p,f,joints),f,uv,clr,g,m,img)
        print('Kestrel suit',len(p),'vertices',len(f),'triangles',args.out.stat().st_size,'bytes')
