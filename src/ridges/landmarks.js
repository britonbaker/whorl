import {Box3,Matrix4,Vector3} from 'three'
import {rigJoints} from './rig.js'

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
// The joints are taken where they were when the skin was bound, in the space
// its points are stored in, so the pose it is in now does not matter and
// neither does the scale the file gave its skeleton.
export function rigLandmarks(mesh,side){
  try{return usualRig(mesh,side)}catch(e){
    // Other names, a finger short, or two bones to a finger.
    const read=mesh.isSkinnedMesh?rigJoints(mesh,side):null;if(!read)throw e
    const base=read.fingers.map(f=>f[0]),last=base.length-1
    return {...read,normal:normalFor(read.wrist,[base[0],base[1],base[Math.min(2,last)],null,base[last]],side)}
  }
}
function usualRig(mesh,side){
  mesh.updateWorldMatrix(true,true)
  const tag=side[0],bones=mesh.skeleton.bones
  const plain=b=>(b.name??'').toLowerCase().replace(/[^a-z0-9]/g,'')
  // A rig of one hand often names no side (hand, index_proximal). Unsided
  // names are tried only when no bone names a side, so on a rig with two
  // hands they can never pick the other hand's bone.
  const sided=bones.some(b=>/left|right/i.test(b.name)||/[._\- ][lr]([._\- ]|$)/i.test(b.name))
  // Each name in turn, so a sided name wins over a looser one.
  const find=aliases=>{
    for(const a of aliases){
      const bone=bones.find(b=>plain(b).endsWith(a))
      if(bone)return mesh.isSkinnedMesh?new Vector3().setFromMatrixPosition(new Matrix4().copy(mesh.skeleton.boneInverses[bones.indexOf(bone)]).invert()).applyMatrix4(new Matrix4().copy(mesh.bindMatrix).invert()):mesh.worldToLocal(bone.getWorldPosition(new Vector3()))
    }
    throw Error('Missing '+aliases[0]+'. Supply wrist and five tips or explicit joint chains.')
  }
  const wrist=find([side+'hand','hand'+tag,side+'wrist',tag+'hand',...sided?[]:['hand','wrist']])
  const fingers=['thumb','index','middle','ring','pinky'].map((name,d)=>[1,2,3].map(j=>{
    const level=(d?['proximal','intermediate','distal']:['metacarpal','proximal','distal'])[j-1]
    const vrm=d===4?'little':name
    const loose=sided?[]:[...new Set([name,vrm])].flatMap(n=>[n+level,...d&&j===2?[n+'middle']:[],n+j,n+'0'+j])
    return find([side+'hand'+name+j,name+'0'+j+tag,side+vrm+level,side+'hand'+vrm+j,tag+name+j,tag+vrm+j,...loose])
  }))
  // sided: whether the bone names said which hand; if not, side was a guess
  return {wrist,fingers,normal:normalFor(wrist,fingers.map(f=>f[0]),side),sided}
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

// A foot from the joints a skeleton usually has: the ankle, and two joints
// per toe (its base and the next one along), big toe first. Everything
// else comes from the mesh: which way the sole faces, the back of the
// heel, where each toe ends, and where its last joint and its pad's own
// direction are. Skeletons run toe joints along the top of the toe and
// often leave the last one out; the pad chart wants its joint in the
// middle of the toe, pointing the way the pad points.
//
// `include` should keep to this foot. Returns landmarks for
// addRidges(mesh, {landmarks}): the root is the back of the heel at the
// level of the sole.
export function footLandmarks(geometry,{ankle,toes,normal,include=()=>true,unitsPerMM=.001}={}){
  if(!ankle||!toes||toes.length<5)throw Error('Supply the ankle and two joints for each of five toes, big toe first')
  const pos=geometry.attributes.position,norm=geometry.attributes.normal
  const mm=unitsPerMM,v=new Vector3(),n=new Vector3()
  ankle=point(ankle)
  const joints=toes.map(t=>t.map(point))
  const first=joints[0][0],last=joints.at(-1)[0],mid=first.clone().lerp(last,.5)
  const reach=mid.distanceTo(ankle)
  const near=[]
  for(let i=0;i<pos.count;i++)if(include(i)&&v.fromBufferAttribute(pos,i).distanceTo(ankle)<1.7*reach)near.push(i)
  if(near.length<50)throw Error('No foot around the ankle. Check include and the joints.')
  // Out of the sole. Start square to the row of toes and to the line from
  // the ankle, which is the slope of the instep and can face either way.
  // From each side, follow the skin normals that agree until they settle:
  // one side settles on the sole, the other on the top of the foot. The
  // sole is the one the foot stands on, with far more skin lying against
  // a flat plane.
  let face
  if(normal)face=point(normal).normalize()
  else{
    if(!norm)throw Error('The foot needs vertex normals, or pass normal')
    const settle=guess=>{
      const dir=guess.clone(),sum=new Vector3()
      for(let round=0;round<4;round++){
        sum.set(0,0,0)
        for(const i of near)if(n.fromBufferAttribute(norm,i).dot(dir)>.7)sum.add(n)
        if(sum.lengthSq()>1e-12)dir.copy(sum).normalize()
      }
      let top=-Infinity,count=0
      for(const i of near)top=Math.max(top,v.fromBufferAttribute(pos,i).dot(dir))
      for(const i of near)if(v.fromBufferAttribute(pos,i).dot(dir)>top-8*mm)count++
      return {dir,count}
    }
    const guess=last.clone().sub(first).cross(mid.clone().sub(ankle)).normalize()
    const one=settle(guess),other=settle(guess.clone().negate())
    face=(one.count>=other.count?one:other).dir
  }
  const forward=mid.clone().sub(ankle).projectOnPlane(face).normalize()
  // The level of the sole and the back of the heel.
  const heights=near.map(i=>v.fromBufferAttribute(pos,i).dot(face)).sort((a,b)=>a-b)
  const level=heights[Math.floor(.985*heights.length)]
  let rear=Infinity
  for(const i of near){
    v.fromBufferAttribute(pos,i)
    if(v.dot(face)<level-45*mm)continue
    rear=Math.min(rear,v.sub(ankle).dot(forward))
  }
  // The heel is rarely straight behind the ankle joint: take the middle of
  // the skin at the very back, then set it on the sole.
  const back=new Vector3()
  let count=0
  for(const i of near){
    v.fromBufferAttribute(pos,i)
    if(v.dot(face)<level-45*mm||v.clone().sub(ankle).dot(forward)>rear+12*mm)continue
    back.add(v);count++
  }
  const wrist=back.divideScalar(count)
  wrist.addScaledVector(forward,rear-wrist.clone().sub(ankle).dot(forward)).addScaledVector(face,level-wrist.dot(face))
  // Each toe. Keep to the skin nearer this toe's line than its neighbours',
  // seen from below: a skeleton's joints sit near the top of a toe, and the
  // pad is the skin furthest from them.
  const fingers=joints.map(([a,b],d)=>{
    const axis=b.clone().sub(a).normalize(),side=axis.clone().cross(face).normalize()
    let room=Infinity
    for(const k of [d-1,d+1])if(joints[k])room=Math.min(room,Math.abs(joints[k][1].clone().sub(b).dot(side)))
    room=.52*room
    const own=[]
    for(const i of near){
      v.fromBufferAttribute(pos,i).sub(b)
      if(v.dot(axis)>-3*mm&&Math.abs(v.dot(side))<room&&Math.abs(v.dot(face))<3*room)own.push(i)
    }
    if(own.length<12)throw Error('No skin around toe '+d+'. Check its joints.')
    // The middle of the toe's cross-section at a station along the line.
    const centre=(s,half=3*mm)=>{
      const lo=new Vector3(Infinity,Infinity,Infinity),hi=lo.clone().negate()
      for(const i of own){
        v.fromBufferAttribute(pos,i)
        if(Math.abs(v.clone().sub(b).dot(axis)-s)<=half){lo.min(v);hi.max(v)}
      }
      return hi.x>=lo.x?lo.add(hi).multiplyScalar(.5):b.clone().addScaledVector(axis,s)
    }
    let end=0
    for(const i of own)end=Math.max(end,v.fromBufferAttribute(pos,i).sub(b).dot(axis))
    // The big toe bends once: its pad starts at its second joint. A lesser
    // toe's pad is the last 13 mm or a little over half of what lies past
    // the second joint, whichever is longer.
    const pulp=d?Math.min(Math.max(end-4*mm,5*mm),Math.max(.55*end,13*mm)):end
    const at=end-pulp,dip=centre(at)
    // Which way the pad points. Sideways, follow the skin: a little toe
    // often turns in where its bones do not. Up and down, keep the bones'
    // pitch: the top of a toe slopes to its tip while its pad lies flat,
    // so the middle of the skin dives where the pad does not.
    const heading=centre(at+.5*pulp).sub(dip).projectOnPlane(face)
    if(heading.lengthSq()<1e-12||heading.dot(axis)<=0)heading.copy(axis).projectOnPlane(face)
    heading.normalize().multiplyScalar(Math.sqrt(Math.max(.05,1-axis.dot(face)**2))).addScaledVector(face,axis.dot(face)).normalize()
    const shaft=d?Math.max(6*mm,at):.5*a.distanceTo(b)
    return [a,dip.clone().addScaledVector(heading,-shaft),dip]
  })
  return {wrist,normal:face,fingers}
}
