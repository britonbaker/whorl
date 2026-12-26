import {BufferAttribute,BufferGeometry,SkinnedMesh,Vector3} from 'three'
import {readRig,rigSide} from './ridges/rig.js'
// Hands on a whole character. Whorl draws on one hand at a time, each with a
// geometry and a material of its own, so a hand that is part of a bigger
// mesh is lifted out into its own skinned mesh on the same skeleton. Nothing
// moves and the look does not change.

const plain=b=>(b.name??'').toLowerCase().replace(/[^a-z0-9]/g,'')
const FINGER=/(thumb|index|middle|ring|pinky|little)/

// The bones of one hand: the wrist and everything below it, and the forearm above it.
const bonesOf=(skeleton,side)=>usualBones(skeleton,side)??readRig(skeleton,side)
function usualBones(skeleton,side){
  const s=side[0],names=[side+'hand','hand'+s,side+'wrist',s+'hand']
  let hand=null
  for(const n of names)if(hand??=skeleton.bones.find(b=>plain(b).endsWith(n)))break
  if(!hand)return null
  const own=new Set();hand.traverse(b=>{if(b.isBone)own.add(b)})
  // Some rigs hang the fingers elsewhere; go by their names as well.
  for(const b of skeleton.bones)if(FINGER.test(plain(b))&&(plain(b).includes(side)||plain(b).endsWith(s)||/[._\- ]r[._\- ]/i.test(b.name)===(s==='r')&&/[._\- ][lr][._\- ]/i.test(b.name)))own.add(b)
  if(![...own].some(b=>FINGER.test(plain(b))))return null
  return {hand,own,arm:hand.parent?.isBone?hand.parent:null}
}

// A mesh that is only this hand, with or without its forearm, can be used as it is.
function share(mesh,bones){
  const {skinIndex:I,skinWeight:W,position}=mesh.geometry.attributes,all=mesh.skeleton.bones,n=position.count
  const hand=new Float32Array(n),near=new Float32Array(n)
  for(let i=0;i<n;i++)for(let k=0;k<4;k++){
    const w=W.getComponent(i,k),b=all[I.getComponent(i,k)]
    if(bones.own.has(b)){hand[i]+=w;near[i]+=w}else if(b===bones.arm)near[i]+=w
  }
  return {hand,near}
}

const copy=(a,ids)=>{
  const size=a.itemSize,out=new BufferAttribute(new (a.array.constructor)(ids.length*size),size,a.normalized)
  for(let i=0;i<ids.length;i++)for(let c=0;c<size;c++)out.array[i*size+c]=a.isInterleavedBufferAttribute?a.data.array[ids[i]*a.data.stride+a.offset+c]:a.array[ids[i]*size+c]
  return out
}
// Three.js leaves a material's own shader edits behind when it clones one.
export function cloneMaterial(m,was=m){
  const c=m.clone()
  for(const k of ['onBeforeCompile','customProgramCacheKey'])if(Object.hasOwn(was,k)&&was[k])c[k]=was[k]
  return c
}
function lift(mesh,near,name){
  const g=mesh.geometry,n=g.attributes.position.count,index=g.index?g.index.array:Uint32Array.from({length:n},(_,i)=>i)
  const mine=[],rest=[],at=new Int32Array(n).fill(-1),ids=[]
  for(let t=0;t<index.length;t+=3){
    const c=[index[t],index[t+1],index[t+2]]
    if(c.every(i=>near[i]>.5))for(const i of c){if(at[i]<0){at[i]=ids.length;ids.push(i)}mine.push(at[i])}
    else rest.push(...c)
  }
  if(!mine.length)return null
  const own=new BufferGeometry(),left=g.clone()
  for(const k in g.attributes)own.setAttribute(k,copy(g.attributes[k],ids))
  for(const k in g.morphAttributes)own.morphAttributes[k]=g.morphAttributes[k].map(a=>copy(a,ids))
  own.morphTargetsRelative=g.morphTargetsRelative
  own.setIndex(mine);left.setIndex(rest)
  const hand=new SkinnedMesh(own,cloneMaterial(mesh.material))
  hand.name=name;hand.bindMode=mesh.bindMode
  // Three.js measures a skinned mesh once, in the pose it is first drawn in. A
  // body is big enough for that, but a hand soon moves out of its own bounds
  // and would vanish from close views, so it is always drawn.
  hand.frustumCulled=false
  hand.position.copy(mesh.position);hand.quaternion.copy(mesh.quaternion);hand.scale.copy(mesh.scale)
  hand.castShadow=mesh.castShadow;hand.receiveShadow=mesh.receiveShadow;hand.renderOrder=mesh.renderOrder;hand.layers.mask=mesh.layers.mask
  if(mesh.morphTargetInfluences){hand.morphTargetInfluences=mesh.morphTargetInfluences;hand.morphTargetDictionary=mesh.morphTargetDictionary}
  hand.bind(mesh.skeleton,mesh.bindMatrix)
  return {hand,left}
}

// Mesh units per millimetre. A hand in metres, centimetres, millimetres or
// inches is recognised by its length; anything else is taken as a hand of
// ordinary size drawn to another scale, so its ridges come out in proportion.
export function unitsFor(marks){
  const [,b,c]=marks.fingers[Math.min(2,marks.fingers.length-1)].map(p=>p.isVector3?p:new Vector3(...p)),wrist=marks.wrist.isVector3?marks.wrist:new Vector3(...marks.wrist)
  // Wrist to the last joint of the middle finger is about 160 mm.
  const long=(wrist.distanceTo(b)+b.distanceTo(c))/160
  for(const u of [.001,.1,1,.0393701])if(Math.abs(Math.log(long/u))<.4)return u
  return long
}

// Every hand under an object: [{side, mesh, undo}]. Hands inside a bigger mesh are lifted out.
export function findHands(object,sides=['left','right']){
  const found=[]
  object.updateWorldMatrix(true,true)
  // A rig of one hand often names no side: it is one hand, not both.
  const only=new Map()
  if(sides.length>1)object.traverse(mesh=>{
    if(mesh.isSkinnedMesh&&!sides.some(s=>usualBones(mesh.skeleton,s))&&readRig(mesh.skeleton,'right')?.sided===false)only.set(mesh,rigSide(mesh))
  })
  for(const side of sides){
    let best=null
    object.traverse(mesh=>{
      if(!mesh.isSkinnedMesh||!mesh.visible||Array.isArray(mesh.material)||mesh.geometry.hasAttribute('ridgeChart'))return
      if(only.has(mesh)&&(only.get(mesh)??'right')!==side)return
      const bones=bonesOf(mesh.skeleton,side);if(!bones)return
      const {hand,near}=share(mesh,bones);let on=0,close=0
      for(let i=0;i<hand.length;i++){if(hand[i]>.5)on++;if(near[i]>.5)close++}
      if(on>150&&(!best||on>best.on))best={mesh,near,on,close,total:hand.length}
    })
    if(!best)continue
    const {mesh,near,close,total}=best
    if(close>.97*total){found.push({side,mesh,guessed:only.has(mesh),undo(){}});continue}
    const made=lift(mesh,near,(mesh.name||'body')+'_'+side+'_hand');if(!made)continue
    const was=mesh.geometry
    mesh.geometry=made.left;(mesh.parent??object).add(made.hand);made.hand.updateWorldMatrix(true,false)
    found.push({side,mesh:made.hand,cut:true,undo(){made.hand.removeFromParent();made.hand.geometry.dispose();made.hand.material.dispose();mesh.geometry=was;made.left.dispose()}})
  }
  return found
}

// Why findHands came back with nothing, for whoever has to fix it.
export function whyNone(object,sides){
  const meshes=[],bones=new Set();object.traverse(o=>{if(o.isMesh)meshes.push(o);if(o.isBone)bones.add(o)})
  const points='Without finger bones, pass the hand mesh and six points on it: addWhorl(mesh, {landmarks: {wrist, tips: [thumb, index, middle, ring, little], normal}}).'
  if(!meshes.length)return 'there are no meshes in this object. Call addWhorl after the model has loaded, on gltf.scene.'
  if(meshes.some(m=>m.geometry.hasAttribute('ridgeChart')))return 'this character already has Whorl. Call dispose() on the first one before adding it again.'
  const skinned=meshes.filter(m=>m.isSkinnedMesh)
  if(!skinned.length)return 'no mesh here has a skeleton. '+points
  const able=skinned.filter(m=>sides.some(s=>bonesOf(m.skeleton,s)))
  if(!able.length){
    const names=[...bones].map(b=>b.name).filter(n=>/hand|wrist|thumb|finger|index|palm/i.test(n)).slice(0,6)
    return 'no thumb and two fingers could be read from the bone names'+(names.length?' (saw '+names.join(', ')+')':bones.size?' (none of the '+bones.size+' bones is named after a hand or finger)':'')+'. '+points
  }
  if(able.every(m=>!m.visible))return 'the mesh with the hands is hidden (visible = false).'
  if(able.every(m=>Array.isArray(m.material)))return 'the mesh with the hands has several materials. Give it one.'
  return 'the finger bones were found, but fewer than 150 points of '+able.map(m=>m.name||'the mesh').join(', ')+' follow them. The hand has too few points to draw on.'
}
