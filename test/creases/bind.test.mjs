import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {readFileSync} from 'node:fs'
import {addCreases,palmCreases,DEPTH} from '../../src/creases/index.js'
import {bind,mesh,shader,otherLayer,fakeWhorl} from './fixture.mjs'

const layer=palmCreases({size:256})
const compile=m=>{const s=shader();m.material.onBeforeCompile(s,null);return s}
const LIGHTS='#include <lights_physical_fragment>',BEGIN='#include <lights_fragment_begin>'
const f0=s=>s.fragmentShader

test('binding adds one attribute and patches the material',()=>{
  const m=mesh(),before=Object.keys(m.geometry.attributes).length
  const creases=addCreases(m,{...bind(),layer})
  assert.equal(Object.keys(m.geometry.attributes).length,before+1)
  const rest=m.geometry.attributes.creaseRest
  assert.equal(rest.itemSize,4)
  // Rest position, then how much of the palm chart applies at the vertex.
  let palm=0
  for(let i=0;i<rest.count;i++){
    assert.equal(rest.getX(i),m.geometry.attributes.position.getX(i))
    assert.ok(rest.getW(i)>=0&&rest.getW(i)<=1)
    if(rest.getW(i)>.5)palm++
  }
  assert.ok(palm>rest.count*.05&&palm<rest.count*.4,`${palm} of ${rest.count} vertices are palm`)
  const s=compile(m)
  assert.ok(s.vertexShader.includes('attribute vec4 creaseRest'))
  // Where the creases are is worked out straight after the surface normal.
  const maps='#include <normal_fragment_maps>'
  assert.ok(f0(s).indexOf('creaseSlope=creaseG;')>f0(s).indexOf(maps)&&f0(s).indexOf('creaseSlope=creaseG;')<f0(s).indexOf(LIGHTS))
  // Colour and roughness change ahead of the lighting setup, the normal after it.
  const f=s.fragmentShader,colour=f.indexOf('diffuseColor.rgb*='),relief=f.indexOf('normal=normalize(normal-creaseTilt')
  assert.ok(colour>0&&colour<f.indexOf(LIGHTS))
  assert.ok(relief>f.indexOf(LIGHTS)&&relief<f.indexOf(BEGIN))
  for(const name of ['creasePalm','creaseFolds','creaseFlex','creaseShare','creaseJointAt','creaseJointInfo'])assert.ok(s.uniforms[name],name)
  assert.equal(creases.layer,layer)
  creases.dispose()
})

test('every GLSL name it adds starts with crease or vCrease',()=>{
  const m=mesh(),plain=shader()
  const creases=addCreases(m,{...bind(),layer})
  const s=compile(m)
  const names=src=>new Set(src.match(/\b(?:uniform|varying|attribute)\s+[^;]+;/g)?.flatMap(d=>d.replace(/\[[^\]]*\]/g,'').split(/\s+/).slice(2).join('').replace(';','').split(','))??[])
  for(const kind of ['vertexShader','fragmentShader']){
    const had=names(plain[kind])
    for(const n of names(s[kind]))if(!had.has(n))assert.match(n,/^(crease|vCrease)/,n)
  }
  assert.ok(!/\bridge|vRidge|vSkinRest/.test(s.fragmentShader.slice(0,s.fragmentShader.indexOf('void main'))))
  creases.dispose()
})

test('the cache key extends the one before it and is new on every bind',()=>{
  const m=mesh()
  m.material.customProgramCacheKey=()=>'host'
  const a=addCreases(m,{...bind(),layer}),first=m.material.customProgramCacheKey()
  assert.match(first,/^host\/creases-1\//)
  a.dispose()
  assert.equal(m.material.customProgramCacheKey(),'host')
  const b=addCreases(m,{...bind(),layer})
  // A repeated key would hand the new bind the old program and its uniforms.
  assert.notEqual(m.material.customProgramCacheKey(),first)
  b.dispose()
})

test('dispose puts the material and geometry back',()=>{
  const m=mesh(),hook=m.material.onBeforeCompile,key=m.material.customProgramCacheKey
  const creases=addCreases(m,{...bind(),layer})
  assert.notEqual(m.material.onBeforeCompile,hook)
  creases.dispose()
  assert.equal(m.material.onBeforeCompile,hook)
  assert.equal(m.material.customProgramCacheKey,key)
  assert.ok(!m.geometry.hasAttribute('creaseRest'))
  creases.dispose()
  assert.throws(()=>creases.setLayer(layer))
  assert.throws(()=>creases.update())
  // And the mesh can be bound again.
  addCreases(m,{...bind(),layer}).dispose()
})

test('a mesh takes creases once, on a standard or physical material',()=>{
  const m=mesh()
  const creases=addCreases(m,{...bind(),layer})
  assert.throws(()=>addCreases(m,{...bind(),layer}))
  creases.dispose()
  assert.throws(()=>addCreases(new T.Mesh(m.geometry,new T.MeshBasicMaterial()),{...bind(),layer}))
  assert.throws(()=>addCreases(m,{...bind(),layer,depth:3}))
  assert.throws(()=>addCreases(m,{...bind(),layer,whorl:{}}))
  assert.ok(!m.geometry.hasAttribute('creaseRest'),'a refused bind leaves nothing behind')
})

for(const order of ['after','before'])test(`with another layer bound ${order==='after'?'first':'second'}, both hooks run and the relief lands last`,()=>{
  const m=mesh()
  let creases
  if(order==='after'){otherLayer(m.material);creases=addCreases(m,{...bind(),layer})}
  else{creases=addCreases(m,{...bind(),layer});otherLayer(m.material)}
  const f=compile(m).fragmentShader
  // The other layer flattens the normal where it sits. Ours must come later either way.
  assert.ok(f.indexOf('/*other*/')>0)
  assert.ok(f.indexOf('normal=normalize(normal-creaseTilt')>f.indexOf('/*other*/'))
  assert.ok(m.material.customProgramCacheKey().includes('/other'))
  assert.ok(m.material.customProgramCacheKey().includes('/creases-1/'))
  creases.dispose()
})

test('disposed out of order, the hook stays in the chain and draws nothing',()=>{
  const m=mesh()
  const creases=addCreases(m,{...bind(),layer})
  otherLayer(m.material)
  const outer=m.material.onBeforeCompile
  const s=compile(m)
  creases.dispose()
  assert.equal(m.material.onBeforeCompile,outer,'the later layer is left alone')
  assert.deepEqual(s.uniforms.creaseShare.value.toArray(),[0,0,0,0])
  assert.deepEqual(s.uniforms.creaseFlex.value.toArray(),[0,0,0,0])
  assert.equal(s.uniforms.creasePalm.value.image.width,1)
})

test('with a whorl handle the palm relief goes through its slot',()=>{
  const m=mesh(),whorl=fakeWhorl(m)
  whorl.hand={side:'right',unitsPerMM:1,landmarks:bind().landmarks,palm:addCreases(mesh(),{...bind(),layer}).hand.palm}
  const creases=addCreases(m,{whorl,layer})
  assert.deepEqual(whorl.calls,[layer])
  assert.equal(creases.hand,whorl.hand,'it uses the hand Whorl fitted')
  const share=compile(m).uniforms.creaseShare.value
  // No palm relief here, joints on at the default depth, and the palm
  // taken back at a distance.
  assert.deepEqual(share.toArray(),[0,1,1,DEPTH])
  const next=palmCreases({size:128,seed:3})
  creases.setLayer(next)
  assert.equal(whorl.calls[1],next)
  creases.setLayer(null)
  assert.equal(whorl.calls[2],null)
  creases.dispose()
  assert.equal(whorl.calls.at(-1),null,'the slot is cleared on dispose')
})

test('creases bound first can hand the palm to ridges bound later',()=>{
  const m=mesh()
  const creases=addCreases(m,{...bind(),layer})
  const share=compile(m).uniforms.creaseShare.value
  assert.deepEqual(share.toArray(),[1,1,0,DEPTH])
  const whorl=fakeWhorl(m)
  creases.attach(whorl)
  assert.deepEqual(whorl.calls,[layer])
  assert.deepEqual(share.toArray(),[0,1,1,DEPTH])
  creases.attach(null)
  assert.equal(whorl.calls.at(-1),null)
  assert.deepEqual(share.toArray(),[1,1,0,DEPTH])
  assert.throws(()=>creases.attach({}))
  creases.dispose()
})

test('it draws the share of the palm relief that Whorl does not',()=>{
  const m=mesh(),creases=addCreases(m,{...bind(),layer})
  const f=compile(m).fragmentShader
  // Whorl says how much it draws; with no Whorl in the program this hook draws it all.
  const guard=f.indexOf('#ifdef WHORL_PALM_SHARE'),call=f.indexOf('creaseHost*=whorlPalmShare();'),branch=f.indexOf('if(creaseW>.001){')
  assert.ok(guard>0&&call>guard&&f.indexOf('#endif',call)>call)
  // The function takes derivatives, so it is called outside any branch.
  assert.ok(call<branch)
  assert.ok(f.includes('creaseShare.x+creaseShare.z-creaseHost'))
  assert.equal(f.match(/whorlPalmShare/g).length,1)
  creases.dispose()
})

for(const order of ['after','before'])test(`ridges are told where the joint creases fold, with the ridge layer bound ${order==='after'?'first':'second'}`,()=>{
  const m=mesh()
  let creases
  // The stand-in sits where whorl-three does: at the lighting setup.
  if(order==='after'){otherLayer(m.material);creases=addCreases(m,{...bind(),layer})}
  else{creases=addCreases(m,{...bind(),layer});otherLayer(m.material)}
  const f=compile(m).fragmentShader
  const guard=f.indexOf('#ifdef WHORL_VALLEY'),write=f.indexOf('whorlValley=max(whorlValley,creasePart);')
  assert.ok(guard>0&&write>guard&&f.indexOf('#endif',write)>write)
  // The write has to run ahead of the ridge layer's block in either order.
  assert.ok(write>f.indexOf('#include <normal_fragment_maps>')&&write<f.indexOf('/*other*/'))
  assert.equal(f.match(/whorlValley/g).length,2)
  // Every flexion line raises it, and no wrinkle on the back of a digit does.
  assert.ok(f.match(/part=max\(part,c\d\*/g).length>=10)
  const back=f.slice(f.indexOf('float slack='),f.indexOf('creaseG+=grad;'))
  assert.ok(back.includes('creaseWrinkle(')&&!back.includes('creaseLine(')&&!back.includes('part'))
  creases.dispose()
})

test('a host at contract 5 gets the soft ask, an older one the clear strip, and no host neither',()=>{
  const taper=m=>compile(m).uniforms.creaseTaper.value
  const alone=mesh(),a=addCreases(alone,{...bind(),layer})
  assert.equal(taper(alone),0)
  // Ridges bound later: the ask follows the host it is handed to.
  a.attach(fakeWhorl(alone,{contract:5}))
  assert.equal(taper(alone),1)
  a.attach(fakeWhorl(alone,{contract:4}))
  assert.equal(taper(alone),0)
  a.attach(fakeWhorl(alone,{contract:6}))
  assert.equal(taper(alone),1)
  a.attach(null)
  assert.equal(taper(alone),0)
  a.dispose()
  for(const [contract,want] of [[4,0],[5,1]]){
    const m=mesh(),c=addCreases(m,{...bind(),whorl:fakeWhorl(m,{contract}),layer})
    assert.equal(taper(m),want)
    // One shader serves both: the switch is a uniform, so a change of host needs no new program.
    const f=compile(m).fragmentShader
    assert.ok(f.includes('creaseTaper>.5')&&f.includes('creaseTaper<.5')&&/uniform float [^;]*creaseTaper/.test(f))
    c.dispose()
  }
})

test('it needs layer contract 4 of whorl-three',()=>{
  const m=mesh()
  for(const contract of [null,1,2,3]){
    const old=fakeWhorl(m,{contract})
    old.hand=addCreases(mesh(),{...bind(),layer}).hand
    assert.throws(()=>addCreases(m,{whorl:old,layer}),/contract 4/)
    assert.equal(old.calls.length,0)
  }
  const creases=addCreases(m,{...bind(),layer})
  assert.throws(()=>creases.attach(fakeWhorl(m,{contract:3})),/contract 4/)
  creases.attach(fakeWhorl(m,{contract:5}))
  creases.dispose()
})

test('skin at rest keeps its colour and roughness',()=>{
  const m=mesh(),creases=addCreases(m,{...bind(),layer})
  const s=compile(m),f=s.fragmentShader
  // The only two changes to colour and roughness, and what scales them.
  assert.equal(s.uniforms.creaseTone.value,0)
  assert.equal(f.match(/diffuseColor\.rgb\*=/g).length,1)
  assert.match(f,/diffuseColor\.rgb\*=1\.-vec3\([^)]*\)\*creaseInk-creaseShade\*vec3\([^)]*\)\*creaseShut;/)
  assert.match(f,/float creaseInk=creaseTone\*/)
  assert.match(f,/roughnessFactor=clamp\(roughnessFactor\+[\d.]+\*creaseInk,/)
  assert.ok(!/roughnessFactor[^;]*creaseShut/.test(f))
  // creaseShut is fed by the pose alone: no flex, no occlusion.
  assert.deepEqual(s.uniforms.creaseFlex.value.toArray(),[0,0,0,0])
  for(const j of s.uniforms.creaseJointInfo.value)assert.equal(j.y,0)
  creases.dispose()
  const toned=addCreases(m,{...bind(),layer,tone:.3,shade:0})
  const u=compile(m).uniforms
  assert.equal(u.creaseTone.value,.3)
  assert.equal(u.creaseShade.value,0)
  toned.dispose()
  assert.throws(()=>addCreases(m,{...bind(),layer,tone:2}))
  assert.throws(()=>addCreases(m,{...bind(),layer,shade:-1}))
})

test('a palm made here follows its host',()=>{
  const m=mesh()
  const creases=addCreases(m,{...bind(),seed:2})
  const alone=creases.layer
  // On its own: 1024 texels, fine lines well under half strength.
  assert.equal(alone.size,1024)
  assert.deepEqual(alone.height,palmCreases({seed:2,fine:.4,depth:DEPTH,width:creases.hand.palm.width,length:creases.hand.palm.length}).height)
  const whorl=fakeWhorl(m,{tile:560})
  creases.attach(whorl)
  // Bound to ridges: the size of their palm tile, fine lines in full.
  assert.equal(creases.layer.size,560)
  assert.equal(whorl.calls.at(-1),creases.layer)
  const m2=mesh(),first=fakeWhorl(m2,{tile:560})
  first.hand=creases.hand
  const direct=addCreases(m2,{whorl:first,seed:2})
  assert.deepEqual(direct.layer.height,creases.layer.height,'either bind order gives the same palm')
  direct.dispose()
  creases.attach(null)
  assert.deepEqual(creases.layer.height,alone.height)
  // A layer you passed in is yours and is never remade.
  creases.setLayer(layer)
  creases.attach(whorl)
  assert.equal(creases.layer,layer)
  creases.dispose()
})

test('without a layer option it makes the palm for this hand',()=>{
  const m=mesh()
  const creases=addCreases(m,{...bind(),size:128,seed:4})
  assert.equal(creases.layer.size,128)
  assert.deepEqual(creases.layer.height,palmCreases({size:128,seed:4,fine:.4,depth:DEPTH,width:creases.hand.palm.width,length:creases.hand.palm.length}).height)
  creases.dispose()
  const bare=addCreases(m,{...bind(),layer:null,joints:false})
  assert.equal(bare.layer,null)
  assert.equal(bare.joints.length,0)
  bare.dispose()
})

test('creases are drawn at depth 0.19 unless told otherwise, and a depth given is used as given',()=>{
  assert.equal(DEPTH,.19)
  const m=mesh(),palm=(creases,depth)=>palmCreases({size:128,seed:4,fine:.4,depth,width:creases.hand.palm.width,length:creases.hand.palm.length}).height
  for(const [options,depth] of [[{},.19],[{depth:1},1],[{depth:.4},.4],[{depth:1.6},1.6],[{depth:0},0]]){
    const creases=addCreases(m,{...bind(),size:128,seed:4,...options})
    // Joint creases and the palm both follow it, the palm exactly as palmCreases makes it at that depth.
    assert.equal(compile(m).uniforms.creaseShare.value.w,depth)
    assert.deepEqual(creases.layer.height,palm(creases,depth))
    // A fold the pose has closed darkens at 0.4 of the full shade unless told otherwise.
    assert.equal(compile(m).uniforms.creaseShade.value,.4)
    creases.dispose()
  }
  assert.throws(()=>addCreases(m,{...bind(),depth:2.5}),RangeError)
})

test('a foot gets toe creases, and neither the palm fold map nor a wrist',()=>{
  const m=mesh(),whorl=fakeWhorl(m,{contract:5})
  // whorl-three says which part it fitted. The fixture's fingers stand in for toes.
  whorl.hand={...addCreases(mesh(),{...bind(),layer:null}).hand,part:'foot'}
  const creases=addCreases(m,{whorl})
  assert.equal(creases.layer,null,'a sole has no heart line')
  assert.deepEqual(whorl.calls,[null],'and nothing is put in the palm slot')
  assert.equal(creases.joints.length,10)
  assert.ok(creases.joints.every(j=>j.style==='toe'||j.style==='ball'),creases.joints.map(j=>j.style).join())
  const s=compile(m)
  assert.equal(s.uniforms.creaseJointCount.value,10)
  // Handed to another host, it still makes no palm.
  const next=fakeWhorl(m,{contract:5})
  creases.attach(next)
  assert.equal(creases.layer,null)
  assert.deepEqual(next.calls,[null])
  // A layer given by the caller is theirs to give.
  creases.setLayer(layer)
  assert.equal(next.calls.at(-1),layer)
  creases.dispose()
  // The same hand called a hand gets the palm and the wrist as before.
  const again=fakeWhorl(m,{contract:5})
  again.hand={...whorl.hand,part:'hand'}
  const hand=addCreases(m,{whorl:again})
  assert.equal(hand.layer.size,560)
  assert.ok(hand.joints.some(j=>j.style==='wrist'))
  assert.equal(hand.joints.length,15)
  hand.dispose()
})

test('growth scales everything drawn here, from no trace at 0 to the full look at 1, through one uniform',()=>{
  const m=mesh(),creases=addCreases(m,{...bind(),layer})
  const s=compile(m),f=s.fragmentShader,v=s.vertexShader,version=m.material.version,key=m.material.customProgramCacheKey()
  assert.equal(creases.growth,1)
  assert.equal(s.uniforms.creaseGrowth.value,1)
  for(const g of [0,.37,1]){creases.growth=g;assert.equal(s.uniforms.creaseGrowth.value,g);assert.equal(creases.growth,g)}
  for(const bad of [-.01,1.01,NaN,Infinity,'0.5',undefined])assert.throws(()=>{creases.growth=bad},RangeError)
  assert.equal(creases.growth,1)
  // Nothing recompiles: the same program, no new texture or varying.
  assert.equal(m.material.version,version)
  assert.equal(m.material.customProgramCacheKey(),key)
  assert.equal(compile(m).fragmentShader,f)
  assert.ok(!v.includes('creaseGrowth'))
  assert.equal(f.match(/uniform sampler2D crease[^;]*;/g).join(),'uniform sampler2D creasePalm,creaseFolds;')
  for(const src of [f,v])assert.equal(src.match(/varying [^;]*Crease[^;]*;/g).join(),'varying vec4 vCreasePalm;,varying float vCreaseScale,vCreaseJointW;')
  // Every part of what is drawn goes through it: the palm relief this hook
  // draws for itself (not what the host draws, which grows on its own),
  // the folds a pose deepens with their shade, the joint creases with
  // their relief, colour, shade and ask, and the ask of carved lines.
  for(const line of ['float creaseMine=(creaseShare.x+creaseShare.z-creaseHost)*creaseGrowth;','creaseV=creaseT.b*creaseW*creaseShare.y*creaseGrowth;',
    'float creaseMore=creaseGrowth*(','creaseShut=min(1.,creaseMore*creaseF.a)*creaseW;','if(vCreaseJointW>.001&&creaseShare.w>0.&&creaseGrowth>0.){',
    'creasePart=max(creasePart,creaseGrowth*part);','creaseG+=creaseGrowth*grad;','creaseV=1.-(1.-creaseV)*(1.-creaseGrowth*min(1.,folds));','creaseShut=max(creaseShut,creaseGrowth*min(1.,shut));'])
    assert.ok(f.includes(line),line)
  assert.deepEqual(f.match(/creaseG\+=[^;]*;/g).map(l=>l.slice(0,30)),['creaseG+=creaseW*creaseMine*ve','creaseG+=creaseW*creaseMore*ve','creaseG+=creaseGrowth*grad;'])
  for(const l of f.match(/creasePart=max\(creasePart,[^;]*;/g))assert.ok(l.includes('creaseGrowth'),l)
  assert.ok(readFileSync(new URL('../../src/creases/material.js',import.meta.url),'utf8').includes('creasePart=max(creasePart,creaseGrowth*creaseCarved*creaseCarvedAsk('))
  // With nothing drawn the normal is left exactly as it came.
  assert.ok(f.includes('if(abs(creaseDet)>1.e-16&&(creaseSlope.x!=0.||creaseSlope.y!=0.)){'))
  creases.dispose()
  assert.throws(()=>{creases.growth=.5},/disposed/)
})
