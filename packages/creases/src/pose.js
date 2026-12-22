import {Vector3} from 'three'

// Flexion from the mesh itself, with no knowledge of the rig. Each crease
// gets a pair of skin points, one on either side of it. As the joint
// closes, the two come together; how far is the load on that crease.
// The pairs are found once, in the bind pose. update() reads where they
// are now, through morph targets and skinning, and sets shader uniforms.
export function bindPose(mesh,hand,joints,layer,uniforms,mask){
  const {geometry:g}=mesh,{palm,unitsPerMM}=hand,rest=g.attributes.position
  const wrist=new Vector3(...palm.wrist),across=new Vector3(...palm.across),forward=new Vector3(...palm.forward),normal=new Vector3(...palm.normal)
  // Every vertex in the palm frame, in millimetres.
  const at=new Float32Array(rest.count*3),v=new Vector3(),u=new Vector3()
  for(let i=0;i<rest.count;i++){
    v.fromBufferAttribute(rest,i).sub(wrist).divideScalar(unitsPerMM)
    at[3*i]=v.dot(across);at[3*i+1]=v.dot(forward);at[3*i+2]=v.dot(normal)
  }
  function nearest(x,y,z,ok){
    let best=-1,d=Infinity
    for(let i=0;i<rest.count;i++){
      if(mask[i]<0||!ok(i))continue
      const e=(at[3*i]-x)**2+(at[3*i+1]-y)**2+(z===null?0:(at[3*i+2]-z)**2)
      if(e<d){d=e;best=i}
    }
    return best
  }
  const span=(a,b)=>v.fromBufferAttribute(rest,a).distanceTo(u.fromBufferAttribute(rest,b))
  const pairs=[]
  joints.forEach((j,index)=>{
    // Two points on the folding side of the digit, either side of the joint.
    const reach=j.reach
    const side=i=>(at[3*i]-j.at[0])*j.up[0]+(at[3*i+1]-j.at[1])*j.up[1]+(at[3*i+2]-j.at[2])*j.up[2]>.4*j.radius
    // The crease at the root of a finger lies ahead of the knuckle that
    // closes it, so its near point sits back on the palm.
    const ends=[-reach-j.hinge,reach].map(s=>nearest(...[0,1,2].map(k=>j.at[k]+s*j.axis[k]+j.radius*j.up[k]),side))
    if(ends[0]>=0&&ends[1]>=0&&ends[0]!==ends[1])pairs.push({a:ends[0],b:ends[1],rest:span(...ends),joint:index,full:j.hinge?.45:.7,load:0})
  })
  const stations=layer?.folds?.stations??[]
  stations.forEach((fold,k)=>fold.forEach(([x,y,nx,ny])=>{
    // Seven chart units to either side of the fold, on the palm.
    const ends=[-1,1].map(s=>nearest((x+7*s*nx)*palm.width+palm.offset,(y+7*s*ny)*palm.length,null,i=>mask[i]>.2))
    if(ends[0]>=0&&ends[1]>=0&&ends[0]!==ends[1])pairs.push({a:ends[0],b:ends[1],rest:span(...ends),fold:k,full:.22,load:0})
  }))
  const flex=[0,0,0]
  function update(dt){
    if(dt!==undefined&&!(dt>=0))throw RangeError('Expected elapsed seconds')
    const sum=[0,0,0],count=[0,0,0]
    for(const p of pairs){
      mesh.getVertexPosition(p.a,v);mesh.getVertexPosition(p.b,u)
      // The first half percent is rounding in the skinning, not flexion.
      const target=p.rest>0?Math.min(1,Math.max(0,(1-v.distanceTo(u)/p.rest-.005)/p.full)):0
      // Given a time step, skin closes quickly and takes a moment to let go.
      p.load=dt===undefined?target:p.load+(target-p.load)*-Math.expm1(-dt/(target>p.load?.04:.16))
      if(p.joint!==undefined)uniforms.creaseJointInfo.value[p.joint].y=p.load
      else{sum[p.fold]+=p.load;count[p.fold]++}
    }
    for(let k=0;k<3;k++)flex[k]=count[k]?sum[k]/count[k]:0
    // A closed fold runs to a little over twice its resting depth.
    uniforms.creaseFlex.value.set(1.3*flex[0],1.3*flex[1],1.3*flex[2],flex[0]+flex[1]+flex[2]>0?1:0)
  }
  return {update,pairs,get loads(){return {joints:joints.map((_,i)=>pairs.find(p=>p.joint===i)?.load??0),folds:[...flex]}}}
}
