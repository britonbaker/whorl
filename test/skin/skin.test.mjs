import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {existsSync,readFileSync} from 'node:fs'
import {seedOf} from '../../src/skin/seed.js'
import {growNet} from '../../src/skin/net.js'
const small=s=>growNet(s,256).bytes
test('a seed can be any whole number up to 2^53, or a string',()=>{
  const all=[0,1,9999,10000,2**32,2**32+1,2**53-1,32**8-1,'0','W-5150-1','ab','ba'].map(seedOf)
  assert.equal(new Set(all).size,all.length)
  for(const bad of [-1,1.5,2**53,NaN])assert.throws(()=>seedOf(bad),RangeError)
})
test('the net repeats from its seed and differs between seeds',()=>{
  const a=small(2**40+7);assert.deepEqual(a,small(2**40+7));assert.notDeepEqual(a,small(2**40+8))
})
test('the net has no seam where it repeats',()=>{
  // The step across the join must be one of the steps found inside, in both directions.
  const n=256,b=small(3),v=(i,j)=>b[4*((j%n)*n+i%n)]
  for(const step of [(k,i)=>Math.abs(v(k,i)-v(k+1,i)),(k,i)=>Math.abs(v(i,k)-v(i,k+1))]){
    const all=Array.from({length:n},(_,k)=>{let s=0;for(let i=0;i<n;i++)s+=step(k,i);return s}),join=all.pop();all.sort((a,b)=>a-b)
    assert.ok(join<=all[Math.floor(.99*all.length)],`${join} against ${all[127]} to ${all.at(-1)}`)
  }
})
test('the shader keeps what other code relies on, within its limits',()=>{
  const t=readFileSync(new URL('../../src/skin/index.js',import.meta.url),'utf8'),head=t.slice(t.indexOf('const declarations='),t.indexOf('const fragment='))
  assert.equal(t.split('float bare=clamp(skinBare,0.,1.)*').length,2)
  assert.equal([...head.matchAll(/uniform sampler/g)].length,1);assert.match(head,/uniform sampler2D skinNet;/)
  // A triangle with corners at two joints has blended joint numbers, so it must draw no folds or spots of either.
  assert.match(t,/float joint=fwidth\(vSkinJoint\.z\)<2\.e-4\?vSkinJoint\.w:0\.;/);assert.equal(t.split("vSkinJoint.w").length,3)
  // whorlDull is only known to newer ridges.
  assert.ok(t.includes("text.includes('whorlDull')?"))
  // Rows of varyings: three of four parts, and one for the single numbers. A row holds four of those.
  const v=[...head.matchAll(/varying (\w+) \w+;/g)].map(m=>m[1]).sort();assert.deepEqual(v,['float','float','float','vec4','vec4','vec4'])
})
const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js'),{MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js'),{describeHand}=await import('../../src/skin/hand.js'),{layChart}=await import('../../src/skin/chart.js')
globalThis.self??=globalThis
for(const name of ['n_b0','n_h1','stub','long']){
  const file=new URL('../stage/hands/'+name+'.glb',import.meta.url)
  test('the net lies evenly over '+name,{skip:!existsSync(file)},async()=>{
    const b=readFileSync(file),{scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')
    let mesh;scene.traverse(o=>{if(o.isSkinnedMesh)mesh=o});const g=mesh.geometry,r=layChart({position:Float32Array.from({length:3*g.attributes.position.count},(_,i)=>g.attributes.position.getComponent(Math.floor(i/3),i%3)),index:g.index.array},describeHand(mesh,{side:'right'}),{seed:1})
    assert.ok(r.chart.every(Number.isFinite)&&r.field.every(Number.isFinite))
    // No fine skin on the end of any digit; all of it behind the nail and on the hand.
    const hand=describeHand(mesh,{side:'right'}),P=g.attributes.position,q=new Vector3(),u=new Vector3(),nor=g.attributes.normal
    hand.landmarks.fingers.forEach((f,d)=>{
      const [b,c]=f.slice(-2).map(p=>new Vector3(...p)),run=c.clone().sub(b).normalize(),near=[];for(let i=0;i<P.count;i++){q.fromBufferAttribute(P,i).sub(c);const l=q.dot(run),off=q.addScaledVector(run,-l).length();if(off<.011&&l>-.03)near.push([i,l*1000])}
      const end=Math.max(...near.map(o=>o[1]));let ends=0,behind=0
      for(const [i,l] of near){const lean=u.fromBufferAttribute(nor,i).normalize().dot(run),z=r.field[4*i+2];if(end-l<2||(lean>.6&&end-l<6)){assert.ok(z>1.8,`${name} digit ${d}, ${(end-l).toFixed(1)} mm from its end: ${z}`);ends++}else if(end-l>22){assert.ok(z<=1.001,`${name} digit ${d}, ${(end-l).toFixed(1)} mm behind its end: ${z}`);behind++}}
      assert.ok(ends>5&&behind>5,`${ends} ${behind}`)
    })
    // Share of its intended area: no part folded over, crushed or blown up.
    for(const [low,p10,mid,p90,high] of r.area){assert.ok(low>.1&&p10>.6&&mid>.85&&mid<1.15&&p90<1.35&&high<1.6,JSON.stringify(r.area))}
  })
}
const {fromTips,rigLandmarks}=await import('../../src/skin/landmarks.js'),{unitsFor}=await import('../../src/skin/hand.js'),T=await import('three')
// A ball of a palm with a bar for each digit, every one a separate part.
function cartoon(fingers,unit=1,radius=11,rows=8){
  const p=[],index=[],F=[],ball=(c,r)=>{const g=new T.SphereGeometry(1,10,rows).scale(...r).translate(...c),o=p.length/3;p.push(...g.attributes.position.array);index.push(...[...g.index.array].map(i=>i+o))}
  ball([0,48,0],[46,48,20])
  for(let d=0;d<=fingers;d++){const x=d?-30+60*(d-1)/(fingers-1):-32,y=d?84:30,run=d?[0,1]:[-.7,.7];F.push([0,.45,.75,1].map(t=>[(x+run[0]*60*t)*unit,(y+run[1]*60*t)*unit,0]));ball([x+run[0]*30,y+run[1]*30,0],d?[radius,36,radius]:[24,24,11])}
  return {g:{position:Float32Array.from(p,v=>v*unit),index:Uint32Array.from(index)},marks:{wrist:[0,0,0],normal:[0,0,-1],fingers:F}}
}
const {describeHand:describe}=await import('../../src/skin/hand.js')
test('fine texture tapers progressively around the entire fingertip at different widths',()=>{
  for(const radius of [5,8,12]){
    const {g,marks}=cartoon(3,1,radius,64),hand=describe({geometry:null},{landmarks:marks})
    const {field}=layChart(g,hand),rings=new Map()
    // Sample the middle finger in rings from the end to just behind the last joint.
    for(const i of new Set(g.index)){
      const y=g.position[3*i+1]
      if(y<127||Math.abs(g.position[3*i])>14)continue
      if(!rings.has(y))rings.set(y,[])
      rings.get(y).push(Math.max(0,field[4*i+2]-1))
    }
    const profile=[...rings].sort(([a],[b])=>b-a).map(([,values])=>{
      assert.ok(Math.max(...values)-Math.min(...values)<.05,'sides should taper with the back')
      return Math.max(...values)
    })
    assert.ok(profile[0]>.98&&profile.at(-1)<.01)
    assert.ok(profile.filter(x=>x>.05&&x<.95).length>=5,'no sharp band at the edge')
    assert.ok(profile.every((x,i)=>!i||x<=profile[i-1]+.001),'no second band of fine lines')
  }
})
for(const [fingers,unit] of [[2,1],[3,.001],[4,.0393701],[3,41]])test(`a cartoon hand of ${fingers} fingers, ${unit} units to a mm, takes skin`,()=>{
  const {g,marks}=cartoon(fingers,unit),hand=describe({geometry:null},{landmarks:marks}),r=layChart(g,hand)
  assert.ok(Math.abs(Math.log(hand.unitsPerMM/unit))<.45);assert.ok(r.chart.every(Number.isFinite)&&r.field.every(Number.isFinite))
  for(const a of r.area)assert.ok(a[2]>.6&&a[2]<1.4,JSON.stringify(r.area))
})
test('broken points are left out, and no surface at all is an error with a reason',()=>{
  const {g,marks}=cartoon(3),hand=describe({geometry:null},{landmarks:marks});g.position[30]=NaN
  const r=layChart(g,hand);assert.ok(r.chart.every(Number.isFinite)&&r.field[4*10+3]===-2)
  assert.throws(()=>layChart({...g,position:g.position.map(()=>NaN)},hand),/no surface/)
  assert.throws(()=>layChart({...g,show:new Float32Array(g.position.length/3)},hand),/no surface/)
})
test('skin ends where it is told to',()=>{
  const {g,marks}=cartoon(3),hand=describe({geometry:null},{landmarks:marks}),n=g.position.length/3,show=Float32Array.from({length:n},(_,i)=>g.position[3*i+1]>60?1:0),r=layChart({...g,show},hand)
  for(const i of new Set(g.index))assert.ok(show[i]?r.field[4*i+3]>=0:r.field[4*i+3]<=-1)
})
test('a rig may lack its little finger and last joints',()=>{
  const bones=[],add=(n,x,y)=>{const b=new T.Bone();b.name=n;b.position.set(x,y,0);b.updateMatrixWorld(true);bones.push(b)};add('RightHand',0,0)
  for(const [n,x] of [['Thumb',-30],['Index',-20],['Middle',0],['Ring',20]])for(const k of [1,2])add('RightHand'+n+k,x,(n==='Thumb'?20:80)+25*k)
  const mesh=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial());mesh.bind(new T.Skeleton(bones))
  const m=rigLandmarks(mesh,'right');assert.equal(m.fingers.length,4);assert.ok(m.fingers.every(f=>f.length===3));describe(mesh,{side:'right'})
})
const {addSkin}=await import('../../src/skin/index.js')
test('growth is a live number from 0 to 1, needs no new shader, and scales all there is',async()=>{
  const {g,marks}=cartoon(3),b=new T.BufferGeometry();b.setAttribute('position',new T.BufferAttribute(g.position,3));b.setIndex(new T.BufferAttribute(g.index,1))
  const mesh=new T.Mesh(b,new T.MeshStandardMaterial()),skin=await addSkin(mesh,{landmarks:marks});assert.equal(skin.skipped,null)
  const s={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};mesh.material.onBeforeCompile(s)
  const {version}=mesh.material,key=mesh.material.customProgramCacheKey();assert.equal(skin.growth,1);assert.equal(s.uniforms.skinGrowth.value,1)
  skin.growth=.25;assert.equal(skin.growth,.25);assert.equal(s.uniforms.skinGrowth.value,.25)
  for(const bad of [-.1,1.1,NaN,'1',null])assert.throws(()=>{skin.growth=bad},RangeError)
  assert.equal(skin.growth,.25);assert.equal(mesh.material.version,version);assert.equal(mesh.material.customProgramCacheKey(),key)
  // Everything the shader draws hangs on this one line, blood color too, and stops where it is nothing.
  assert.match(s.fragmentShader,/float bare=clamp\(skinBare,0\.,1\.\)\*skinGrowth;/);assert.match(s.fragmentShader,/float cover=bare;/);assert.match(s.fragmentShader,/flesh=bare\*/);assert.match(s.fragmentShader,/if\(max\(cover,flesh\)>\.002\)\{/)
  skin.dispose();assert.ok(!b.hasAttribute('skinChart'))
})
test('a hand that cannot have skin is left alone, with the reason',async()=>{
  const warn=console.warn;let said='';console.warn=t=>said+=t
  try{
    const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshToonMaterial()),skin=await addSkin(mesh);assert.match(skin.skipped,/MeshToonMaterial/);assert.match(said,/MeshToonMaterial/)
    skin.growth=.5;skin.age=.9;skin.update();assert.throws(()=>{skin.growth=2},RangeError);assert.throws(()=>{skin.age=2},RangeError);skin.dispose();assert.ok(!mesh.geometry.hasAttribute('skinChart'))
    await assert.rejects(addSkin(mesh,{age:3}),RangeError)
  }finally{console.warn=warn}
})
test('presets are starting points, and light under the skin can be changed at any time',async()=>{
  const hand=()=>{const {g,marks}=cartoon(3),b=new T.BufferGeometry();b.setAttribute('position',new T.BufferAttribute(g.position,3));b.setIndex(new T.BufferAttribute(g.index,1));return [new T.Mesh(b,new T.MeshStandardMaterial()),marks]}
  const text=[]
  for(const preset of ['closeup','character','crowd','cartoon']){
    const [mesh,landmarks]=hand(),skin=await addSkin(mesh,{landmarks,preset,age:.2});assert.equal(skin.skipped,null);assert.equal(skin.age,.2)
    const s={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};mesh.material.onBeforeCompile(s);text.push(s.fragmentShader)
    // Each light adds its share once, and the terms are really in the shader.
    assert.equal(s.fragmentShader.split('skinUnder( directLight').length,2);assert.equal(s.fragmentShader.split('skinFilm( geometryNormal').length,2)
    assert.equal(s.fragmentShader.includes('skinRow'),/closeup|character/.test(preset))
    skin.glow=0;assert.equal(s.uniforms.skinLook2.value.x,0);skin.shine=0;assert.equal(s.uniforms.skinLook2.value.y,0);skin.dispose()
  }
  assert.ok(text[0].startsWith('#define SKIN_DETAIL 2')&&text[1].startsWith('#define SKIN_DETAIL 1')&&text[2].startsWith('#define SKIN_DETAIL 0'))
  const [mesh,landmarks]=hand();await assert.rejects(addSkin(mesh,{landmarks,preset:'hero'}),RangeError)
})
