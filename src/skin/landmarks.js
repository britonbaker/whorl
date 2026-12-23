import {Box3,Matrix4,Vector3} from 'three'

const point=p=>p?.isVector3?p.clone():new Vector3(...p)
const normalFor=(wrist,tips,side)=>tips[2].clone().sub(wrist)
  .cross(tips[4].clone().sub(tips[1])).normalize().multiplyScalar(side==='right'?1:-1)

// Six points on an open hand are enough for a starting fit, even on a
// triangulated scan. Override the inferred palm direction on mirrored meshes.
export function fromTips({wrist,tips,normal,secondThumb=false},side='right'){
  if(!tips||tips.length<(secondThumb?4:3)||tips.length>8||!wrist)
    throw Error('Supply wrist and three to eight tips in order, starting with the primary thumb')
  const last=tips.length-1-Number(secondThumb)
  wrist=point(wrist);tips=tips.map(point)
  const face=normal?point(normal).normalize():normalFor(wrist,[tips[0],tips[1],tips[2],tips[3],tips[last]],side)
  const middle=tips[2].clone().sub(wrist).projectOnPlane(face)
  const span=middle.length()
  const across=tips[last].clone().sub(tips[1]).projectOnPlane(face).normalize()
  const forward=middle.projectOnPlane(across).normalize()
  if(!span||!forward.lengthSq()||!face.lengthSq())throw Error('Invalid open-hand landmarks')
  const fingers=tips.map((end,i)=>{
    const opposite=i>last,slot=opposite||i===0?0:Math.round(3*(i-1)/(last-1))+1
    const lateral=opposite?.21:i===0?-.21:last===4?[-.21,-.17,-.052,.064,.17][i]:-.17+.34*(i-1)/(last-1)
    const base=wrist.clone().addScaledVector(forward,span*[.2,.45,.47,.445,.395][slot])
      .addScaledVector(across,span*lateral)
    const lerp=t=>base.clone().lerp(end,t)
    return [base,lerp(i&&!opposite ? .42 : .46),lerp(.73),end]
  })
  return {wrist,normal:face,fingers,secondThumb}
}

// Read the rest skeleton with no dependency on topology or controller IDs.
export function rigLandmarks(mesh,side){
  mesh.updateWorldMatrix(true,true)
  const tag=side[0],bones=mesh.skeleton.bones
  const find=aliases=>{
    const bone=bones.find(b=>aliases.some(a=>b.name.toLowerCase().replace(/[^a-z0-9]/g,'').endsWith(a)))
    if(!bone)throw Error('Missing '+aliases[0]+'. Supply wrist and five tips or explicit joint chains.')
    return mesh.isSkinnedMesh?new Vector3().setFromMatrixPosition(new Matrix4().copy(mesh.skeleton.boneInverses[bones.indexOf(bone)]).invert()).applyMatrix4(new Matrix4().copy(mesh.bindMatrix).invert()):mesh.worldToLocal(bone.getWorldPosition(new Vector3()))
  }
  const wrist=find([side+'hand','hand'+tag,side+'wrist'])
  const joint=(name,d,j)=>{
    const level=(d?['proximal','intermediate','distal']:['metacarpal','proximal','distal'])[j-1]
    const vrm=d===4?'little':name
    return find([side+'hand'+name+j,name+'0'+j+tag,side+vrm+level,side+'hand'+vrm+j])
  }
  // A cartoon hand may lack a finger, or a finger its last joint. Go on where
  // a thumb and two fingers are left, with that joint put where it would be.
  let missing=null
  const fingers=['thumb','index','middle','ring','pinky'].flatMap((name,d)=>{
    try{
      const a=joint(name,d,1),b=joint(name,d,2);let c
      try{c=joint(name,d,3)}catch{c=b.clone().addScaledVector(b.clone().sub(a),.7)}
      return [[a,b,c]]
    }catch(e){missing??=e;if(!d)throw e;return []}
  })
  if(fingers.length<3)throw missing
  const base=fingers.map(f=>f[0]);while(base.length<5)base.push(base.at(-1))
  return {wrist,fingers,normal:normalFor(wrist,base,side)}
}

// An isolated hand with an open wrist can supply its own landmarks.
// Weld UV splits for traversal only. Find five branches of the surface by
// multi-source geodesic distance, rejecting ambiguous or fused fingers.
export function detectHand(geometry,side='right',{wrist,include=()=>true,normal}={}){
  const pos=geometry.attributes.position,idx=geometry.index
  const nodes=[],lookup=new Map(),ids=new Int32Array(pos.count).fill(-1)
  const bounds=new Box3(),selected=[],tmp=new Vector3()
  for(let i=0;i<pos.count;i++)if(include(i)){
    selected.push(i)
    bounds.expandByPoint(tmp.fromBufferAttribute(pos,i))
  }
  const eps=bounds.getSize(tmp).length()*1e-6
  if(!eps)throw Error('Empty hand selection')
  for(const i of selected){
    const p=new Vector3().fromBufferAttribute(pos,i)
    const key=p.toArray().map(v=>Math.round(v/eps)).join('/')
    if(!lookup.has(key)){
      lookup.set(key,nodes.length)
      nodes.push({index:nodes.length,p,adj:new Map(),dist:Infinity,prev:-1})
    }
    ids[i]=lookup.get(key)
  }
  const at=i=>ids[idx?idx.getX(i):i]
  for(let t=0;t<(idx?.count??pos.count);t+=3){
    const tri=[at(t),at(t+1),at(t+2)]
    if(tri.includes(-1))continue
    for(let i=0;i<3;i++){
      const a=tri[i],b=tri[(i+1)%3]
      if(a===b)continue
      for(const [u,v] of [[a,b],[b,a]])nodes[u].adj.set(v,(nodes[u].adj.get(v)??0)+1)
    }
  }
  const fail=()=>{throw Error('Ambiguous hand. Select just one open hand or supply wrist and five tips.')}
  if(!nodes.length)fail()
  const boundary=nodes.filter(n=>[...n.adj.values()].includes(1))
  if(!wrist){
    if(boundary.length<3)fail()
    wrist=boundary.reduce((p,n)=>p.add(n.p),new Vector3()).divideScalar(boundary.length)
    if(boundary.some(n=>n.p.distanceTo(wrist)>eps*340000))fail()
  }else wrist=point(wrist)
  // Queue-based shortest-path relaxation. Updating a path only decreases
  // distances; newly added finger paths act as extra sources.
  function propagate(queue){
    for(let head=0;head<queue.length;head++){
      const i=queue[head],n=nodes[i]
      n.queued=false
      for(const j of n.adj.keys()){
        const m=nodes[j],d=n.dist+n.p.distanceTo(m.p)
        if(d>=m.dist)continue
        m.dist=d;m.prev=i
        if(!m.queued){queue.push(j);m.queued=true}
      }
    }
  }
  const roots=[]
  nodes.forEach((n,i)=>{
    const dist=n.p.distanceTo(wrist)
    if(dist<eps*180000&&n.adj.size){roots.push(i);n.dist=dist}
  })
  if(!roots.length)fail()
  propagate(roots)
  const far=()=>nodes.reduce((a,n)=>Number.isFinite(n.dist)&&n.dist>(a?.dist??-1)?n:a,null)
  const length=far().dist
  const tips=[]
  for(let k=0;k<5;k++){
    let n=far()
    if(n.dist<length*.17)fail()
    tips.push(n.p.clone())
    const path=[]
    while(n&&n.dist>0){
      n.dist=0
      path.push(n.index)
      n=n.prev<0?null:nodes[n.prev]
    }
    propagate(path)
  }
  const axis=tips.reduce((p,t)=>p.add(t.clone().sub(wrist).normalize()),new Vector3()).normalize()
  const cos=t=>t.clone().sub(wrist).normalize().dot(axis)
  tips.sort((a,b)=>cos(a)-cos(b))
  const thumb=tips.shift()
  if(cos(thumb)>.94)fail()
  const lateral=thumb.clone().sub(wrist).projectOnPlane(axis).normalize()
  tips.sort((a,b)=>b.dot(lateral)-a.dot(lateral))
  tips.unshift(thumb)
  if(tips.some((a,i)=>tips.some((b,j)=>i!==j&&a.distanceTo(b)<length*.074)))fail()
  return fromTips({wrist,tips,normal},side)
}
