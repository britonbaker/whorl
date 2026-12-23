// Reading a hand from a skinned character's skeleton.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {addCreases,rigLandmarks,describeHand} from '../../src/creases/index.js'
import {hand,shader} from './fixture.mjs'

const NAMES=['Thumb','Index','Middle','Ring','Pinky']

// A character laid out the way Mixamo files load: a scaled, turned
// armature holding the skinned mesh and the bones, joints named
// mixamorig:RightHandIndex1 and so on. The fixture's hand is the mesh, in
// millimetres, and its joints are where the bones sit at bind time.
function character(){
  const {geometry,landmarks}=hand()
  const armature=new T.Group()
  armature.scale.setScalar(.01);armature.rotation.x=-Math.PI/2;armature.position.set(.2,1.1,-.3)
  const mesh=new T.SkinnedMesh(geometry.clone(),new T.MeshPhysicalMaterial())
  const bone=(name,at,parent,from=[0,0,0])=>{
    const b=Object.assign(new T.Bone(),{name})
    b.position.set(at[0]-from[0],at[1]-from[1],at[2]-from[2])
    parent.add(b)
    return b
  }
  const hips=bone('mixamorig:Hips',[0,0,0],armature),wrist=landmarks.wrist
  const handBone=bone('mixamorig:RightHand',wrist,hips)
  const fingers=landmarks.fingers.map((chain,f)=>{
    let parent=handBone,from=wrist
    return [1,2,3].map(j=>{parent=bone(`mixamorig:RightHand${NAMES[f]}${j}`,chain[j-1],parent,from);from=chain[j-1];return parent})
  })
  armature.add(mesh)
  armature.updateMatrixWorld(true)
  const bones=[];hips.traverse(b=>bones.push(b))
  mesh.bind(new T.Skeleton(bones))
  return {mesh,armature,handBone,fingers,rest:{wrist,fingers:landmarks.fingers.map(c=>c.slice(0,3))}}
}
const near=(a,b,tol=1e-6)=>a.distanceTo(new T.Vector3(...b))<tol

test('a skeleton is read at its bind pose, whatever pose it is in and wherever the character stands',()=>{
  const {mesh,armature,handBone,fingers,rest}=character()
  const check=label=>{
    const marks=rigLandmarks(mesh,'right')
    assert.ok(near(marks.wrist,rest.wrist),`${label}: wrist`)
    marks.fingers.forEach((chain,f)=>chain.forEach((p,j)=>assert.ok(near(p,rest.fingers[f][j]),`${label}: ${NAMES[f]}${j+1}`)))
  }
  check('at bind')
  // Most files load in a pose that is not their bind pose: a T-pose, a
  // relaxed hand, the first frame of a clip. The bones move; the skin's
  // own space does not.
  fingers.forEach(chain=>chain.forEach((b,j)=>b.rotateZ(.3+.2*j)))
  handBone.rotateX(.4);handBone.position.y+=7
  armature.position.set(-1,0,2);armature.scale.setScalar(.013);armature.rotation.y=.8
  armature.updateMatrixWorld(true)
  check('posed and moved')
  // The hand described from it is the one at bind time too.
  const posed=describeHand(mesh,{side:'right',unitsPerMM:1})
  for(const b of [handBone,...fingers.flat()])b.quaternion.identity()
  armature.updateMatrixWorld(true)
  assert.deepEqual(describeHand(mesh,{side:'right',unitsPerMM:1}).palm,posed.palm)
})

test('a skinned hand measures its scale through its skin, where a skeleton often carries it',()=>{
  const {mesh}=character()
  addCreases(mesh,{side:'right',unitsPerMM:1,landmarks:hand().landmarks,size:128})
  const s=shader();mesh.material.onBeforeCompile(s,null)
  const v=s.vertexShader,skin=v.indexOf('#ifdef USE_SKINNING\n  {mat3 s_=mat3(modelMatrix*skinMatrix);vCreaseScale=max(length(s_[0]),max(length(s_[1]),length(s_[2])));}\n  #else\n  vCreaseScale=length(modelMatrix[0].xyz);\n  #endif')
  assert.ok(skin>0,'the skinned branch')
  // skinMatrix is declared by three's skinning chunk, which has to come first.
  assert.ok(v.indexOf('#include <skinnormal_vertex>')>=0&&v.indexOf('#include <skinnormal_vertex>')<skin)
})
