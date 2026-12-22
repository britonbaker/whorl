// Shared by the tests: the demo's synthetic right hand at a coarse mesh
// density, and a stand-in for another layer's shader hook.
import * as T from 'three'
import {buildHand,rig} from '../demo/hand.js'

let built
export function hand(){
  built??=buildHand({cells:96})
  return built
}
export const bind=()=>({side:'right',unitsPerMM:1,landmarks:hand().landmarks})
export function mesh({skinned=false}={}){
  const {geometry}=hand(),material=new T.MeshPhysicalMaterial()
  if(!skinned)return new T.Mesh(geometry.clone(),material)
  const m=new T.SkinnedMesh(geometry.clone(),material)
  m.pose=rig(m)
  return m
}

// What Three.js hands a material's onBeforeCompile.
export const shader=()=>({uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader})

// Another layer that follows the sharing rules in whorl-three's
// docs/layers.md: it chains, extends the cache key and edits the normal
// just before the lighting setup.
export function otherLayer(material,tag='other'){
  const prev=material.onBeforeCompile,key=material.customProgramCacheKey
  material.onBeforeCompile=function(s,r){
    prev.call(this,s,r)
    s.fragmentShader=s.fragmentShader.replace('#include <lights_physical_fragment>',`/*${tag}*/normal=mix(normal,nonPerturbedNormal,.5);\n#include <lights_physical_fragment>`)
  }
  material.customProgramCacheKey=function(){return key.call(this)+'/'+tag}
}

// A stand-in for the handle whorl-three's addRidges resolves to.
export function fakeWhorl(m,{contract=4,tile=560}={}){
  const calls=[]
  return {calls,contract,hand:undefined,palm:{size:tile,x:0,y:0},setPalmLayer(layer){calls.push(layer)},mesh:m}
}

export const sample=(layer,x,y)=>{
  const n=layer.size,i=Math.min(n-1,Math.max(0,Math.floor((x+50)*n/100))),j=Math.min(n-1,Math.max(0,Math.floor((y+10)*n/100)))
  return layer.height[j*n+i]
}
