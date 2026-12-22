import test from 'node:test'
import assert from 'node:assert/strict'
import {addCreases,palmCreases} from '../../src/creases/index.js'
import {bind,mesh,shader} from './fixture.mjs'

const layer=palmCreases({size:256})
function bound(){
  const m=mesh({skinned:true})
  m.pose()
  const creases=addCreases(m,{...bind(),layer})
  const s=shader();m.material.onBeforeCompile(s,null)
  return {m,creases,uniforms:s.uniforms}
}

test('a flat hand loads nothing',()=>{
  const {creases,uniforms}=bound()
  creases.update()
  assert.ok(creases.loads.joints.every(v=>v===0))
  assert.deepEqual(creases.loads.folds,[0,0,0])
  assert.deepEqual(uniforms.creaseFlex.value.toArray(),[0,0,0,0])
})

test('closing the fingers loads their creases and the folds of the palm',()=>{
  const {m,creases,uniforms}=bound()
  m.pose({curl:1})
  creases.update()
  const {joints,folds}=creases.loads
  creases.joints.forEach((j,i)=>{
    if(j.style==='wrist')assert.ok(joints[i]<.05,'the wrist did not move')
    else assert.ok(joints[i]>.3,`joint ${i} of style ${j.style} at ${joints[i].toFixed(2)}`)
    assert.equal(uniforms.creaseJointInfo.value[i].y,joints[i])
  })
  // The fold under the fingers closes with them.
  assert.ok(folds[0]>.1,`distal fold at ${folds[0].toFixed(2)}`)
  assert.equal(uniforms.creaseFlex.value.w,1)
  assert.ok(uniforms.creaseFlex.value.x>0)
  // Half way is less than all the way.
  m.pose({curl:.5})
  creases.update()
  creases.loads.joints.forEach((v,i)=>assert.ok(v<=joints[i]+1e-9))
  m.pose()
  creases.update()
  assert.ok(creases.loads.joints.every(v=>v===0)&&uniforms.creaseFlex.value.w===0,'and it all comes back')
})

test('bending the wrist loads the wrist creases alone',()=>{
  const {m,creases}=bound()
  m.pose({wrist:1})
  creases.update()
  creases.joints.forEach((j,i)=>{
    if(j.style==='wrist')assert.ok(creases.loads.joints[i]>.5)
    else assert.ok(creases.loads.joints[i]<.05)
  })
})

test('given a time step, skin closes fast and lets go slowly',()=>{
  const {m,creases}=bound()
  const pip=creases.joints.findIndex(j=>j.style==='middle')
  m.pose({curl:1})
  creases.update()
  const full=creases.loads.joints[pip]
  m.pose()
  creases.update()
  m.pose({curl:1})
  creases.update(.04)
  const closing=creases.loads.joints[pip]
  assert.ok(closing>.5*full&&closing<full)
  for(let i=0;i<60;i++)creases.update(.04)
  assert.ok(Math.abs(creases.loads.joints[pip]-full)<1e-3)
  m.pose()
  creases.update(.04)
  assert.ok(creases.loads.joints[pip]>full-closing,'slower to open than it was to close')
  assert.throws(()=>creases.update(-1))
})

test('a mesh that is not skinned can be updated too',()=>{
  const m=mesh()
  const creases=addCreases(m,{...bind(),layer})
  creases.update()
  assert.ok(creases.loads.joints.every(v=>v===0))
})
