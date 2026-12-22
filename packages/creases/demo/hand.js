// A synthetic right hand, built from a signed distance field and meshed
// with marching cubes. No external assets. Millimetres; the wrist is at
// the origin, fingers point along +Y and the palm faces +Z.
import * as T from 'three'
import {MarchingCubes} from 'three/addons/objects/MarchingCubes.js'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'

const rad=d=>d*Math.PI/180
const smin=(a,b,k)=>{const h=Math.max(0,1-Math.abs(a-b)/k);return Math.min(a,b)-.25*k*h*h}
const sstep=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}

// Finger chains: knuckle, two joints and the tip. Thumb first.
function finger(x,y,angle,length,ra,rb){
  const d=[Math.sin(rad(angle)),Math.cos(rad(angle)),0]
  const at=t=>[x+d[0]*length*t,y+d[1]*length*t,0]
  return {joints:[at(0),at(.46),at(.74),at(1)],radii:[ra,ra*.96,ra*.9,rb]}
}
export const chains=[
  {joints:[[30,18,3],[53,47,6],[67,72,7],[75,94,7]],radii:[14.5,12.6,11.6,10]},
  finger(32,78,8,90,10.2,8.5),
  finger(10.6,83,1.5,100,10.5,8.7),
  finger(-10.6,80,-5.5,93,9.9,8.2),
  finger(-30.5,71,-14,75,8.8,7.3)
]
export const landmarks={wrist:[0,0,0],normal:[0,0,1],fingers:chains.map(c=>c.joints)}

function capsule(x,y,z,a,b,ra,rb){
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
  const t=Math.min(1,Math.max(0,((x-a[0])*dx+(y-a[1])*dy+(z-a[2])*dz)/(dx*dx+dy*dy+dz*dz)))
  return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy,z-a[2]-t*dz)-ra-(rb-ra)*t
}
const ellipsoid=(x,y,z,c,r)=>(Math.hypot((x-c[0])/r[0],(y-c[1])/r[1],(z-c[2])/r[2])-1)*Math.min(r[0],r[1],r[2])
function slab(x,y,z,c,h,r){
  const qx=Math.abs(x-c[0])-h[0],qy=Math.abs(y-c[1])-h[1],qz=Math.abs(z-c[2])-h[2]
  return Math.hypot(Math.max(qx,0),Math.max(qy,0),Math.max(qz,0))+Math.min(Math.max(qx,qy,qz),0)-r
}

export function sdf(x,y,z){
  // Palm body, narrower toward the wrist, with a shallow central hollow.
  const taper=.8+.2*sstep(5,78,y)
  let d=slab(x/taper,y,z,[0,48,-4.5],[33,43,4.5],9.5)
  d=smin(d,capsule(x,y,z,[18,9,3],[38,43,5.5],14,12.5),13)          // thenar eminence
  d=smin(d,capsule(x,y,z,[-22,8,1.5],[-31,60,1],13,11.5),13)        // hypothenar
  d=smin(d,ellipsoid(x,y,z,[1,83-.004*x*x-.05*x,1],[42,13.5,11]),10) // pads under the fingers
  d=smin(d,capsule(x,y,z*1.5,[0,-80,-3],[0,2,-3],27,27.5)/1.5,16)   // forearm
  let f=1e9
  chains.forEach(({joints,radii},i)=>{
    for(let k=0;k<3;k++){
      // A little waist at each joint, so the pads between read as pads.
      const s=capsule(x,y,z*1.1,joints[k],joints[k+1],radii[k],radii[k+1])
      f=Math.min(f,s)
    }
  })
  // The thumb joins through a wide web; the fingers through short ones.
  const thumb=capsule(x,y,z*1.1,chains[0].joints[0],chains[0].joints[1],14.5,12.4)
  d=smin(d,thumb,16)
  return smin(d,f,6.5)
}

// side 'left' mirrors the hand; unitsPerMM rescales it (0.001 for metres).
export function buildHand({cells=176,span=264,side='right',unitsPerMM=1}={}){
  const mc=new MarchingCubes(cells,new T.MeshBasicMaterial(),false,false,400000)
  mc.isolation=0;mc.field.fill(-100)
  const centre=[26,68,0],at=i=>(i/cells-.5)*span
  const k0=Math.floor((.5-34/span)*cells),k1=Math.ceil((.5+34/span)*cells)
  for(let k=k0;k<k1;k++)for(let j=0;j<cells;j++)for(let i=0;i<cells;i++)
    mc.field[i+cells*(j+cells*k)]=-sdf(at(i)+centre[0],at(j)+centre[1],at(k)+centre[2])
  mc.update()
  // Three.js r188 indexes its marching cubes; before that they are a plain
  // list of triangles.
  const cubes=mc.geometry,raw=new T.BufferGeometry()
  if(cubes.index){
    raw.setAttribute('position',new T.BufferAttribute(cubes.attributes.position.array.slice(),3))
    raw.setIndex([...cubes.index.array.slice(0,cubes.drawRange.count)])
  }else raw.setAttribute('position',new T.BufferAttribute(cubes.attributes.position.array.slice(0,mc.count*3),3))
  const geometry=mergeVertices(raw.scale(span/2,span/2,span/2).translate(...centre),.02)
  const pos=geometry.attributes.position,normal=new T.BufferAttribute(new Float32Array(pos.count*3),3)
  const v=new T.Vector3(),e=.15
  for(let i=0;i<pos.count;i++){
    // Pull each vertex onto the surface, then take the field gradient.
    v.fromBufferAttribute(pos,i)
    for(let n=0;n<2;n++){
      const {x,y,z}=v,d=sdf(x,y,z)
      const gx=sdf(x+e,y,z)-sdf(x-e,y,z),gy=sdf(x,y+e,z)-sdf(x,y-e,z),gz=sdf(x,y,z+e)-sdf(x,y,z-e)
      const l=Math.hypot(gx,gy,gz)||1
      if(n===0)v.set(x-d*gx/l,y-d*gy/l,z-d*gz/l)
      else normal.setXYZ(i,gx/l,gy/l,gz/l)
    }
    pos.setXYZ(i,v.x,v.y,v.z)
  }
  geometry.setAttribute('normal',normal)
  skin(geometry)
  const flip=side==='left'?-1:1,place=p=>[flip*p[0]*unitsPerMM,p[1]*unitsPerMM,p[2]*unitsPerMM]
  if(flip<0){
    // Mirror through the plane of the middle finger (scale() mirrors the
    // normals with it) and turn the faces back out.
    geometry.scale(-1,1,1)
    const index=geometry.index.array
    for(let i=0;i<index.length;i+=3){const t=index[i+1];index[i+1]=index[i+2];index[i+2]=t}
  }
  geometry.scale(unitsPerMM,unitsPerMM,unitsPerMM)
  return {geometry,side,unitsPerMM,landmarks:{wrist:[0,0,0],normal:[0,0,1],fingers:chains.map(c=>c.joints.map(place))}}
}

// A plain rig for the demo: the hand is the root, the forearm hangs off
// the wrist, and each digit has three bones. Linear blend skinning, so
// the joints pinch more than a real hand; enough to drive the creases.
export const BONES=[{name:'hand',at:[0,0,0],parent:-1},{name:'forearm',at:[0,0,0],parent:0}]
chains.forEach(({joints},f)=>joints.slice(0,3).forEach((at,k)=>BONES.push({name:`digit${f}.${k}`,at,parent:k?BONES.length-1:0})))
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const unit=a=>{const l=Math.hypot(...a);return a.map(v=>v/l)}

function skin(geometry){
  const pos=geometry.attributes.position,index=new Uint16Array(pos.count*4),weight=new Float32Array(pos.count*4)
  const dirs=chains.map(({joints})=>[0,1,2].map(k=>unit(sub(joints[k+1],joints[k]))))
  for(let i=0;i<pos.count;i++){
    const p=[pos.getX(i),pos.getY(i),pos.getZ(i)],w=new Float32Array(BONES.length)
    // How much each digit claims this vertex, by distance from its bones.
    // A finger also takes the pad of palm below its knuckle; the thumb
    // takes the mound at its base.
    const claim=chains.map(({joints,radii},f)=>{
      let d=f?capsule(...p,joints[0].map((v,n)=>v-20*dirs[f][0][n]),joints[0],radii[0],radii[0]):capsule(...p,[18,9,3],[38,43,5.5],14,12.5)
      for(let k=0;k<3;k++)d=Math.min(d,capsule(...p,joints[k],joints[k+1],radii[k],radii[k+1]))
      return d
    })
    const near=claim.map(d=>Math.exp(-Math.max(0,d)/2)),total=near.reduce((a,b)=>a+b)
    let digits=0
    chains.forEach(({joints,radii},f)=>{
      const reach=(1-sstep(2,7,claim[f]))*near[f]/total
      if(reach<=0)return
      const along=k=>dot(sub(p,joints[k]),k?unit(dirs[f][k-1].map((v,n)=>v+dirs[f][k][n])):dirs[f][0])
      const w0=reach*(f?sstep(-22,8,along(0)):sstep(1,24,p[0]-3-26*sstep(36,60,p[1])))
      const w1=sstep(-.7*radii[1],.7*radii[1],along(1)),w2=sstep(-.7*radii[2],.7*radii[2],along(2))
      w[2+3*f]=w0*(1-w1);w[3+3*f]=w0*w1*(1-w2);w[4+3*f]=w0*w1*w2
      digits+=w0
    })
    const fore=1-sstep(-16,10,p[1])
    w[0]=(1-digits)*(1-fore);w[1]=(1-digits)*fore
    const top=[...w.keys()].sort((a,b)=>w[b]-w[a]).slice(0,4),sum=top.reduce((a,b)=>a+w[b],0)
    top.forEach((b,n)=>{index[4*i+n]=b;weight[4*i+n]=w[b]/sum})
  }
  geometry.setAttribute('skinIndex',new T.BufferAttribute(index,4))
  geometry.setAttribute('skinWeight',new T.BufferAttribute(weight,4))
}

// Bones and a pose function for one skinned mesh made from the geometry.
export function rig(mesh,{side='right',unitsPerMM=1}={}){
  const flip=side==='left'?-1:1,place=p=>[flip*p[0]*unitsPerMM,p[1]*unitsPerMM,p[2]*unitsPerMM]
  const bones=BONES.map(b=>Object.assign(new T.Bone(),{name:b.name}))
  BONES.forEach((b,i)=>{
    const from=b.parent<0?[0,0,0]:BONES[b.parent].at
    bones[i].position.set(...place(sub(b.at,from)))
    if(b.parent>=0)bones[b.parent].add(bones[i])
  })
  mesh.add(bones[0])
  mesh.bind(new T.Skeleton(bones))
  const face=new T.Vector3(0,0,1)
  // Every joint turns about the axis that carries its bone toward the palm.
  const hinge=chains.map(({joints})=>[0,1,2].map(k=>new T.Vector3(...unit(place(sub(joints[k+1],joints[k])))).cross(face).normalize()))
  // The thumb's first joint swings it across the palm instead.
  hinge[0][0].add(new T.Vector3(0,-1.2*flip,0)).normalize()
  const angles=[[30,38,62],[72,96,58],[76,98,60],[78,98,60],[80,96,58]]
  // curl and wrist run from 0 (flat) to 1 (closed).
  return function pose({curl=0,wrist=0}={}){
    chains.forEach((_,f)=>[0,1,2].forEach(k=>bones[2+3*f+k].quaternion.setFromAxisAngle(hinge[f][k],rad(angles[f][k]*curl))))
    bones[1].quaternion.setFromAxisAngle(new T.Vector3(-1,0,0),rad(58*wrist))
    mesh.updateMatrixWorld(true)
  }
}
