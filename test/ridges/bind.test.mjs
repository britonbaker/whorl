import test from 'node:test'
import assert from 'node:assert/strict'
import {Bone,Mesh,MeshStandardMaterial,ShaderLib,Skeleton,Vector3} from 'three'
import {addRidges,palmCoords,palmPoint,fromTips} from '../../src/ridges/index.js'
import {prepare} from '../../src/ridges/pack.js'
import {landmarks,sheet,groove} from './fixture.mjs'

// Run the worker body inline. Node has no module workers of this kind.
function inlineWorker(t,log={}){
  const old=globalThis.Worker
  t.after(()=>{globalThis.Worker=old})
  globalThis.Worker=class{
    postMessage(field){log.field=field;queueMicrotask(()=>this.onmessage({data:prepare(field)}))}
    terminate(){log.stopped=true}
  }
  return log
}

test('binding adds no pose pass, keeps host hooks and releases its worker',async t=>{
  const log=inlineWorker(t)
  const mesh=new Mesh(sheet(),new MeshStandardMaterial())
  const previous=mesh.material.onBeforeCompile,key=mesh.material.customProgramCacheKey
  const fit=await addRidges(mesh,{unitsPerMM:1,landmarks})
  assert(log.stopped)
  assert(mesh.geometry.hasAttribute('ridgeChart'))
  assert.notEqual(mesh.material.onBeforeCompile,previous)
  assert.equal(fit.info.length,5)
  assert(!fit.update&&!fit.deform)
  await assert.rejects(addRidges(mesh,{unitsPerMM:1,landmarks}))
  fit.dispose()
  assert.equal(mesh.material.onBeforeCompile,previous)
  assert.equal(mesh.material.customProgramCacheKey,key)
  assert(!mesh.geometry.hasAttribute('ridgeChart'))
  assert.throws(()=>fit.setPalmLayer(null))
})

test('an earlier shader hook still runs and the program key changes',async t=>{
  inlineWorker(t)
  const material=new MeshStandardMaterial()
  let called=0
  material.onBeforeCompile=()=>{called++}
  const mesh=new Mesh(sheet(),material)
  const before=material.customProgramCacheKey()
  await addRidges(mesh,{unitsPerMM:1,landmarks})
  assert.notEqual(material.customProgramCacheKey(),before)
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <normal_fragment_maps>\n#include <lights_physical_fragment>'}
  material.onBeforeCompile(shader,null)
  assert.equal(called,1)
  assert(shader.uniforms.ridgeAtlas.value.isDataTexture)
  assert.equal(shader.uniforms.ridgePalm.value.image.width,197)
  assert(shader.fragmentShader.indexOf('vec3 ridgePalmCell')<shader.fragmentShader.indexOf('#include <normal_fragment_maps>'))
  assert(shader.fragmentShader.indexOf('ridgeAtlas,uv')<shader.fragmentShader.indexOf('#include <lights_physical_fragment>'))
  // The atlas contains both the dimple and its lip. A second pigment or
  // gloss mask would leave fixed dots when the key moves to the other side.
  const ridge=shader.fragmentShader.split('float pore=macroPad*texel.g;')[1]
  assert.ok(ridge,'missing pore mask')
  assert.match(ridge,/roughnessFactor=.*\bpore\b/)
  assert.doesNotMatch(ridge,/(?:diffuseColor\.rgb|whorlDull|glaze)[^;\n]*[=][^;\n]*(?:\bpore\b|texel\.g)/)
})

test('a second bind on the same material gets a new program key',async t=>{
  inlineWorker(t)
  const material=new MeshStandardMaterial()
  let host='a'
  material.customProgramCacheKey=()=>host
  const mesh=new Mesh(sheet(),material)
  const first=await addRidges(mesh,{unitsPerMM:1,landmarks})
  const one=material.customProgramCacheKey()
  // A host that changes its own key afterwards is still seen.
  host='b'
  assert.notEqual(material.customProgramCacheKey(),one)
  host='a'
  first.dispose()
  await addRidges(mesh,{unitsPerMM:1,landmarks})
  assert.notEqual(material.customProgramCacheKey(),one)
  // Two materials on their first bind can still share one program.
  const other=new MeshStandardMaterial()
  other.customProgramCacheKey=()=>'a'
  await addRidges(new Mesh(sheet(),other),{unitsPerMM:1,landmarks})
  assert.equal(other.customProgramCacheKey(),one)
})

test('the host normal detail is eased out before the ridges are added',async t=>{
  inlineWorker(t)
  const compile=async options=>{
    const mesh=new Mesh(sheet(),new MeshStandardMaterial())
    await addRidges(mesh,{unitsPerMM:1,landmarks,...options})
    const shader={uniforms:{},vertexShader:'',fragmentShader:'#include <lights_physical_fragment>'}
    mesh.material.onBeforeCompile(shader,null)
    return shader
  }
  const shader=await compile()
  assert.equal(shader.uniforms.ridgeSmooth.value,1)
  // Flatten first, then perturb: the ridge slope must survive the mix.
  const flatten=shader.fragmentShader.indexOf('mix(normal,nonPerturbedNormal,ridgeSmooth*fade)')
  assert(flatten>0&&flatten<shader.fragmentShader.indexOf('climb.x*bx'))
  assert.equal((await compile({smooth:0})).uniforms.ridgeSmooth.value,0)
  for(const smooth of [-.1,1.5,NaN])await assert.rejects(compile({smooth}))
})

test('direct diffuse light sees the ridges through the skin, softened per channel',async t=>{
  inlineWorker(t)
  const compile=async (options={},fragmentShader='#include <lights_physical_pars_fragment>\nvoid main(){\n#include <lights_physical_fragment>\n}')=>{
    const mesh=new Mesh(sheet(),new MeshStandardMaterial())
    await addRidges(mesh,{unitsPerMM:1,landmarks,...options})
    const shader={uniforms:{},vertexShader:'',fragmentShader}
    mesh.material.onBeforeCompile(shader,null)
    return shader
  }
  const shader=await compile(),text=shader.fragmentShader
  assert.equal(shader.uniforms.ridgeScatter.value,.6)
  // The physical lighting is inlined and its diffuse term goes through whorlDiffuse.
  assert(!text.includes('#include <lights_physical_pars_fragment>'))
  assert.match(text,/reflectedLight\.directDiffuse \+= whorlDiffuse\( irradiance, dotNL, geometryNormal, directLight\.direction, directLight\.color \)/)
  assert(!text.includes('reflectedLight.directDiffuse += irradiance * BRDF_Lambert'))
  // Specular still sees the full ridges.
  assert.match(text,/BRDF_GGX\w*\( directLight\.direction, geometryViewDir, geometryNormal, material \)/)
  // The ridge part of the normal is recorded after the ridges bend it, and cleared first.
  assert(text.indexOf('whorlRidgeDelta=vec3(0.);')<text.indexOf('whorlRidgeDelta=normal-bare;'))
  assert(text.indexOf('climb.x*bx')<text.indexOf('whorlRidgeDelta=normal-bare;'))
  assert.equal((await compile({scatter:0})).uniforms.ridgeScatter.value,0)
  for(const scatter of [-.1,1.5,NaN])await assert.rejects(compile({scatter}))
  // A host that inlined and changed the lighting keeps its change.
  const host=(await compile({},'vec3 irradiance = mix(vec3(dotNL),soft,.33) * directLight.color;\nreflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\nvoid main(){\n#include <lights_physical_fragment>\n}')).fragmentShader
  assert(host.includes('mix(vec3(dotNL),soft,.33)')&&host.includes('whorlDiffuse( irradiance'))
})

test('the handle describes the fit as plain data another layer can share',async t=>{
  inlineWorker(t)
  const mesh=new Mesh(sheet(),new MeshStandardMaterial())
  const {hand,palm}=await addRidges(mesh,{unitsPerMM:1,landmarks})
  assert.deepEqual(JSON.parse(JSON.stringify(hand)),hand)
  assert.equal(hand.side,'right')
  assert.equal(hand.landmarks.fingers.length,5)
  assert.deepEqual(palm,{size:560,x:[-50,50],y:[-10,90]})
  // The wrist is the chart origin along the hand, and the two maps invert.
  assert(Math.abs(palmCoords(hand,hand.palm.wrist)[1])<1e-9)
  const p=palmPoint(hand,[12,40,3]),back=palmCoords(hand,p)
  for(const [i,v] of [12,40,3].entries())assert(Math.abs(back[i]-v)<1e-9)
  // Thumb side is negative X; fingers are further along Y than the wrist.
  const thumb=palmCoords(hand,new Vector3(...landmarks.tips[0])),middle=palmCoords(hand,landmarks.tips[2])
  assert(thumb[0]<-30&&middle[1]>100)
})

test('a palm layer can be given at bind time or swapped later',async t=>{
  const log=inlineWorker(t)
  const mesh=new Mesh(sheet(),new MeshStandardMaterial())
  const layer=groove()
  const fit=await addRidges(mesh,{unitsPerMM:1,landmarks,palmLayer:layer})
  assert.equal(log.field.palmLayer,layer)
  const shader={uniforms:{},vertexShader:'',fragmentShader:'#include <lights_physical_fragment>'}
  mesh.material.onBeforeCompile(shader,null)
  // Contract 2: a fold flattens ridges and changes no colour or roughness.
  // Contract 3: other layers can ask how much of the slot is drawn.
  // Contract 4: a layer can flatten ridges anywhere by raising whorlValley.
  assert.equal(fit.contract,6)
  const text=shader.fragmentShader
  assert.match(text,/#define WHORL_VALLEY 1\nfloat whorlValley=0\.;/)
  assert.match(text,/#define WHORL_RIDGE_DELTA 1\nvec3 whorlRidgeDelta;/)
  assert(text.indexOf('float whorlValley=0.;')<text.indexOf('max(relief.r*layer,clamp(whorlValley,0.,1.))'))
  // It reaches the digit tiles as well as the palm.
  // Contract 5: ridges thin out toward a fold, flanks first, and the
  // skin's variation shifts where each one ends.
  assert.match(text,/float stand=ours\*whorlStand\(worn,texel\.r\)[^;]*;\n\s*slope\*=stand;/)
  assert.match(text,/smoothstep\(\.2,\.45,cycles\)\)\*fadeP\*share\*whorlStand\(worn,r\.x\);/)
  assert.match(shader.fragmentShader,/#define WHORL_PALM_SHARE 1\nfloat whorlPalmShare\(\)/)
  for(const line of shader.fragmentShader.split('\n'))
    if(/diffuseColor|roughnessFactor/.test(line))assert(!/valley/.test(line),line)
  assert.match(text,/float folded=clamp\(smoothstep\(\.3,\.95,valley\)\+\.6\*smoothstep\(\.25,\.6,valley\)\*uneven,0\.,1\.\);/)
  // A triangle whose corners lie on two digits has no coordinates of its own:
  // nothing is drawn there, at any zoom. And a digit's ridges fade by their
  // size on screen in millimetres, so a toe's dense tile does not fade early.
  assert.match(text,/whole=vRidgeSlot\.x<\.5\?0\.:1\.-smoothstep\(\.002,\.03,abs\(vRidgeSlot\.y-vRidgeSlot\.x\*vRidgeSlot\.x\)\);/)
  assert.match(text,/float onD=vRidgeDigit\*whole/)
  assert.match(text,/max\(8\.25\*max\(length\(dx\),length\(dy\)\)\/\(ridgeMM\*vRidgeScale\),\.25\*max\(length\(sxD\),length\(syD\)\)\/ridgeScale\)/)
  const atlas=shader.uniforms.ridgeAtlas.value,bound=atlas.image.data.slice(),version=atlas.version
  fit.setPalmLayer(null)
  assert(atlas.version>version)
  assert.notDeepEqual(atlas.image.data,bound)
  fit.setPalmLayer(layer)
  assert.deepEqual(atlas.image.data,bound)
  await assert.rejects(addRidges(new Mesh(sheet(),new MeshStandardMaterial()),
    {unitsPerMM:1,landmarks,palmLayer:{size:64,height:new Float32Array(3)}}),TypeError)
})

test('a print ID sets the seed, spacing and patterns, and comes back on the handle',async t=>{
  const log=inlineWorker(t)
  const bind=options=>addRidges(new Mesh(sheet(),new MeshStandardMaterial()),{unitsPerMM:1,landmarks,...options})
  assert.equal((await bind()).print,'W-0000')
  const named=await bind({print:'W-0421-s115-wlarl'})
  assert.equal(named.print,'W-0421-s115-wlarl')
  assert.equal(log.field.profile.printSeed,421)
  assert.equal(log.field.profile.ridgeSpacing,1.15)
  assert.deepEqual(log.field.profile.patterns,['whorl','loop','arch','reverse','loop'])
  // An option given outright wins over the ID.
  assert.equal((await bind({print:'W-0421-s115',printSeed:9})).print,'W-0009-s115')
  await assert.rejects(bind({print:'fingerprint'}),RangeError)
  const custom=await bind({print:'W-0421',flow:{coreDensity:1.22}})
  assert.equal(custom.print,'W-0421')
  assert.equal(log.field.profile.flow.coreDensity,1.22)
  for(const coreDensity of [.99,1.31,NaN,'1.2',Infinity])
    await assert.rejects(bind({flow:{coreDensity}}),RangeError)
})

test('ridge spacing can be given by name, and the print ID records the number',async t=>{
  const log=inlineWorker(t)
  const bind=options=>addRidges(new Mesh(sheet(),new MeshStandardMaterial()),{unitsPerMM:1,landmarks,...options})
  assert.equal((await bind({ridgeSpacing:'fine'})).print,'W-0000-s090')
  assert.equal(log.field.profile.ridgeSpacing,.9)
  assert.equal((await bind({ridgeSpacing:'average'})).print,'W-0000')
  assert.equal((await bind({print:'W-0421',ridgeSpacing:'broad'})).print,'W-0421-s110')
  // 'sized' follows the fitted hand: the same mesh at three quarters of
  // the size gets ridges three quarters as far apart.
  const full=(await bind({ridgeSpacing:'sized'})).print
  const small=await addRidges(new Mesh(sheet().scale(.75,.75,.75),new MeshStandardMaterial()),
    {unitsPerMM:1,landmarks:{...landmarks,wrist:landmarks.wrist.map(v=>.75*v),tips:landmarks.tips.map(p=>p.map(v=>.75*v))},ridgeSpacing:'sized'})
  const spacing=id=>+(/-s(\d+)/.exec(id)?.[1]??100)
  assert(Math.abs(spacing(small.print)/spacing(full)-.75)<.02,full+' against '+small.print)
  await assert.rejects(bind({ridgeSpacing:'huge'}),/Unknown ridge spacing "huge"/)
})

test('with no landmarks and no rig, the solver supplies them, the part and the side',async t=>{
  inlineWorker(t)
  const mesh=new Mesh(sheet(),new MeshStandardMaterial())
  const asked=[]
  const marks=fromTips(landmarks,'left')
  const solve=async(geometry,options)=>{
    asked.push({geometry,...options})
    return {part:'hand',side:'left',confidence:.97,landmarks:{wrist:marks.wrist.toArray(),normal:marks.normal.toArray(),fingers:marks.fingers.map(f=>f.map(p=>p.toArray()))}}
  }
  const include=()=>true
  const fit=await addRidges(mesh,{unitsPerMM:1,include,solve})
  assert.equal(asked.length,1)
  assert.equal(asked[0].geometry,mesh.geometry)
  assert.equal(asked[0].unitsPerMM,1)
  assert.equal(asked[0].include,include)
  assert.equal(fit.hand.side,'left')
  assert.equal(fit.hand.part,'hand')
  assert.equal(fit.hand.solved.confidence,.97)
  fit.dispose()
  // What the caller says outright wins over what was solved.
  const again=await addRidges(mesh,{unitsPerMM:1,side:'right',solve})
  assert.equal(again.hand.side,'right')
  again.dispose()
  // Given landmarks, nothing is solved.
  const given=await addRidges(mesh,{unitsPerMM:1,landmarks,solve})
  assert.equal(asked.length,2)
  assert.equal(given.hand.solved,null)
  given.dispose()
})

test('a one-hand rig with no side in its bone names is read, and the solver gives only the side',async t=>{
  inlineWorker(t)
  // The shared fixture's thumb lies where a left hand's would and it forces
  // the palm normal; bones carry no normal, so mirror it into a right hand.
  const marks=fromTips({wrist:landmarks.wrist,tips:landmarks.tips.map(([x,y,z])=>[-x,y,z])},'right')
  const names=[['thumb_metacarpal','thumb_proximal','thumb_distal'],...['index','middle','ring','little'].map(f=>[f+'_proximal',f+'_middle',f+'_distal'])]
  const bone=(name,p)=>{const b=new Bone();b.name=name;b.position.copy(p);return b}
  const bones=[bone('hand',marks.wrist),...marks.fingers.flatMap((f,d)=>f.slice(0,3).map((p,j)=>bone(names[d][j],p)))]
  const mesh=new Mesh(sheet(),new MeshStandardMaterial())
  mesh.skeleton=new Skeleton(bones)
  let asked=0
  const away=p=>p.toArray().map(v=>v+40)
  const solve=async()=>{asked++;return {part:'hand',side:'right',confidence:.9,
    landmarks:{wrist:away(marks.wrist),normal:marks.normal.toArray(),fingers:marks.fingers.map(f=>f.map(away))}}}
  const fit=await addRidges(mesh,{unitsPerMM:1,solve})
  assert.equal(asked,1)
  assert.equal(fit.hand.side,'right')
  assert.equal(fit.hand.solved.confidence,.9)
  // the joints are the bones', not the solver's
  assert.deepEqual(fit.hand.landmarks.fingers[2][1].map(Math.round),marks.fingers[2][1].toArray().map(Math.round))
  fit.dispose()
  // a side given outright asks nothing
  const told=await addRidges(mesh,{unitsPerMM:1,side:'right',solve})
  assert.equal(asked,1)
  told.dispose()
  // nor does a rig whose names say the side
  const sided=['RightHand',...['Thumb','Index','Middle','Ring','Pinky'].flatMap(f=>[1,2,3].map(j=>'RightHand'+f+j))]
  bones.forEach((b,i)=>{b.name=sided[i]})
  const named=await addRidges(mesh,{unitsPerMM:1,solve})
  assert.equal(asked,1)
  assert.equal(named.hand.solved,null)
  named.dispose()
})

test('the learned solver, when installed, binds a hand mesh it has never seen',async t=>{
  let solve
  try{({solve}=await import('whorl-solve'))}catch{return t.skip('whorl-solve is not installed')}
  inlineWorker(t)
  const {readFileSync}=await import('node:fs')
  const {createRequire}=await import('node:module')
  const dir=createRequire(import.meta.url).resolve('whorl-solve').replace(/src[\\/]solve\.js$/,'')
  const j=JSON.parse(readFileSync(dir+'test/fixtures/hand0.json','utf8'))
  const {BufferGeometry,BufferAttribute}=await import('three')
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(Float32Array.from(j.positions),3))
  g.setAttribute('normal',new BufferAttribute(Float32Array.from(j.normals),3))
  g.setIndex(j.index)
  const fit=await addRidges(new Mesh(g,new MeshStandardMaterial()),{unitsPerMM:j.unitsPerMM})
  assert.equal(fit.hand.part,'hand')
  assert.equal(fit.hand.side,j.side)
  assert(fit.hand.solved.confidence>.9)
  assert.equal(fit.info.length,5)
  fit.dispose()
})

test('a finger hands over from its pad chart to the palm chart with both drawn',async t=>{
  inlineWorker(t)
  const mesh=new Mesh(sheet(),new MeshStandardMaterial())
  const fit=await addRidges(mesh,{unitsPerMM:1,landmarks})
  const link=mesh.geometry.attributes.ridgeLink,chart=mesh.geometry.attributes.ridgeChart
  assert.equal(link.itemSize,3)
  let both=0
  for(let i=0;i<link.count;i++)if(link.getZ(i)>0){assert(chart.getW(i)>0,'a link only ever lies under a digit chart');both++}
  assert(both>0)
  fit.dispose()
  assert(!mesh.geometry.hasAttribute('ridgeLink'))
})

test('skin past the edge of a print has a place on its chart, so no triangle across the edge smears the ridges',async t=>{
  inlineWorker(t)
  const mesh=new Mesh(sheet(),new MeshStandardMaterial()),g=mesh.geometry
  const fit=await addRidges(mesh,{unitsPerMM:1,landmarks})
  const chart=g.attributes.ridgeChart,at=i=>g.index?g.index.getX(i):i
  let edges=0,bare=0
  for(let i=0;i<(g.index?.count??chart.count);i+=3){
    const c=[at(i),at(i+1),at(i+2)],on=c.filter(k=>chart.getW(k)>0)
    if(!on.length||on.length===3)continue
    edges++
    if(c.some(k=>chart.getZ(k)<1))bare++
  }
  assert(edges>20,`${edges} triangles cross an edge`)
  assert.equal(bare,0)
  // The palm's place is a plain sum of where the skin lies.
  const shader={uniforms:{},vertexShader:ShaderLib.physical.vertexShader,fragmentShader:ShaderLib.physical.fragmentShader}
  mesh.material.onBeforeCompile(shader)
  const {ridgePalmX:X,ridgePalmY:Y}=shader.uniforms,p=new Vector3().fromBufferAttribute(g.attributes.position,40),[x,y]=palmCoords(fit.hand,p)
  const sum=({value:v})=>v.x*p.x+v.y*p.y+v.z*p.z+v.w
  assert(Math.abs(sum(X)-(2+.5+.01*x)/3)<1e-6)
  assert(Math.abs(sum(Y)-(1+(.1+.01*y)*.875)/2)<1e-6)
  fit.dispose()
})

test('a broken point in the model leaves the rest of the print alone',async t=>{
  inlineWorker(t)
  const whole=sheet(),torn=sheet(),n=torn.attributes.position.count,hurt=new Set()
  // Facing the way skin does at the top of a rounded tip, which is what the
  // tip is measured from.
  for(const g of [whole,torn])for(let i=0;i<n;i++)g.attributes.normal.setXYZ(i,0,.765,-.644)
  // Every seventh point, so that each fingertip has some.
  for(let i=0;i<n;i+=7){hurt.add(i);torn.attributes.position.setXYZ(i,NaN,NaN,NaN)}
  const lay=async g=>{await addRidges(new Mesh(g,new MeshStandardMaterial()),{unitsPerMM:1,landmarks});return g.attributes}
  await lay(whole);const a=await lay(torn)
  for(const k of ['ridgeChart','ridgeCoverage'])for(let i=0;i<n;i++)if(!hurt.has(i))for(let c=0;c<a[k].itemSize;c++)assert(Number.isFinite(a[k].getComponent(i,c)),k+' at '+i)
})
