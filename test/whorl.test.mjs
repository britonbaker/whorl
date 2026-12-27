import test from 'node:test'
import assert from 'node:assert/strict'
import {BufferGeometry,CapsuleGeometry,CylinderGeometry,Float32BufferAttribute,Mesh,MeshBasicMaterial,MeshStandardMaterial,MeshToonMaterial,PlaneGeometry,ShaderLib,Texture} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {addWhorl,fromTips} from '../src/index.js'
import {prepare} from '../src/ridges/pack.js'
import {placeNails} from '../src/nails/index.js'
import {growNet} from '../src/skin/net.js'
import {layChart} from '../src/skin/chart.js'
import {landmarks,sheet} from './ridges/fixture.mjs'
// Both workers, run inline. The net is grown once: it is the same for every hand here.
let net
function workers(t,broken){
  const old=globalThis.Worker,warn=console.warn,log=[]
  t.after(()=>{globalThis.Worker=old;console.warn=warn});console.warn=m=>log.push(m)
  globalThis.Worker=class{
    postMessage(d){queueMicrotask(()=>{let data;try{data=d.net!==undefined?{...(net??=growNet(1,256))}:d.skin?(broken?{error:broken}:layChart(d.skin,d.hand,{seed:d.seed,age:d.age})):prepare(d)}catch(e){data={error:e.message}}this.onmessage({data})})}
    terminate(){}
  }
  return log
}
const hand=(m=new MeshStandardMaterial({color:'#a56a49'}))=>new Mesh(sheet(),m),where={side:'left',unitsPerMM:1,landmarks,print:'W-0421'}
const clean=(mesh,names)=>assert.deepEqual(Object.keys(mesh.geometry.attributes).sort(),names)
test('one call lays every layer, and takes them all off',async t=>{
  const log=workers(t),mesh=hand(),was=Object.keys(mesh.geometry.attributes).sort(),hook=mesh.material.onBeforeCompile,w=await addWhorl(mesh,where),h=w.hands[0]
  assert.deepEqual(log,[]);assert(h.ridges&&h.creases&&h.tone&&h.nails&&h.skin&&!h.skin.skipped);w.update(.016)
  w.dispose();clean(mesh,was);assert.equal(mesh.material.onBeforeCompile,hook)
})
test('studio generates one palm, keeps a custom map and restores the host',async t=>{
  workers(t)
  const mesh=hand(),host=mesh.material,was=[host.onBeforeCompile,host.roughness]
  const set={...where,style:'studio',creases:{carved:false,size:512}}
  const finish=await addWhorl(mesh,set),h=finish.hands[0],m=h.mesh.material
  const sh={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader}
  m.onBeforeCompile(sh)
  assert.equal(m.roughness,.57)
  assert.equal(sh.uniforms.filmTissue.value,.86)
  assert.equal(sh.fragmentShader.split('uniform float filmTissue;').length,2)
  const palm=h.creases.layer
  assert.equal(palm.size,512)
  assert.ok(palm.height.some(v=>v!==0))
  finish.dispose()
  assert.deepEqual([host.onBeforeCompile,host.roughness],was)
  const own=await addWhorl(mesh,{...set,creases:{layer:palm}})
  assert.equal(own.hands[0].creases.layer,palm)
  assert.equal(own.hands[0].mesh.material.roughness,was[1])
  own.dispose()
  const bare=await addWhorl(mesh,{...set,creases:false,skin:false,nails:false})
  assert.equal(bare.hands[0].creases,null)
  bare.dispose()
  await assert.rejects(addWhorl(mesh,{...set,creases:{palmDepth:NaN}}),/palmDepth/)
})
test('growth reaches every layer, and leaves the settings alone',async t=>{
  workers(t);const w=await addWhorl(hand(),{...where,skin:{freckles:.4}}),h=w.hands[0]
  for(const v of [.5,0,1]){w.growth=v;assert.deepEqual([w.growth,h.ridges.growth,h.creases.growth,h.skin.growth],[v,v,v,v]);assert.equal(h.skin.freckles,.4)}
  for(const [v,is] of [[-.02,0],[1.1,1]]){w.growth=v;assert.deepEqual([w.growth,h.creases.growth,h.skin.growth],[is,is,is])}
  for(const bad of [2,50,-1,NaN,'1'])assert.throws(()=>{w.growth=bad},RangeError);w.dispose()
})
test('stylized is wider and plainer, and an option given by name wins',async t=>{
  workers(t);const a=await addWhorl(hand(),{...where,style:'stylized'}),b=await addWhorl(hand(),{...where,style:'stylized',skin:{age:.8},ridges:{ridgeSpacing:1}})
  assert.equal(a.hands[0].skin.skipped??null,null);assert.doesNotMatch(a.hands[0].ridges.print,/-s/);assert.equal(b.hands[0].skin.age,.8);assert.doesNotMatch(b.hands[0].ridges.print,/-s/)
  a.dispose();b.dispose();await assert.rejects(addWhorl(hand(),{...where,style:'cartoon'}),/style must be/)
})
test('a drawn print is a few wide lines, and a spacing asked for grows real ridges instead',async t=>{
  workers(t);const drawn=await addWhorl(hand(),{...where,style:'stylized'}),grown=await addWhorl(hand(),{...where,style:'stylized',ridges:{ridgeSpacing:1.5}}),old=await addWhorl(hand(),{...where,style:'stylized',age:70})
  const bold=w=>{const s={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};w.hands[0].mesh.material.onBeforeCompile(s);return s.uniforms.ridgeBold.value}
  assert(bold(drawn)>0);assert(bold(old)>0);assert.equal(bold(grown),0);for(const w of [drawn,grown,old])w.dispose()
  await assert.rejects(addWhorl(hand(),{...where,ridges:{rings:2}}),/rings must be 3 to 14/)
})
test('stylized ridge shape reaches the worker and changes only the drawn relief',async t=>{
  workers(t)
  const print=async shape=>{
    const w=await addWhorl(hand(),{...where,style:'stylized',ridges:{rings:8,shape}})
    try{
      const h=w.hands[0],s={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader}
      h.mesh.material.onBeforeCompile(s)
      return {id:h.ridges.print,pitch:s.uniforms.ridgeBold.value,atlas:s.uniforms.ridgeAtlas.value.image.data}
    }finally{w.dispose()}
  }
  const a=await print('flat'),b=await print('rounded')
  assert.equal(a.id,b.id);assert.equal(a.pitch,b.pitch);assert.ok(a.pitch>0)
  assert.ok(a.atlas.some((v,i)=>i%4>=2&&v!==b.atlas[i]))
  await assert.rejects(print('pointed'),/ridges.shape must be/)
})
test('a hand the skin cannot be laid on keeps the rest, and says why',async t=>{
  const log=workers(t,'no room'),w=await addWhorl(hand(),where),h=w.hands[0];assert.match(h.skin.skipped,/no room/);assert(h.ridges&&h.creases&&h.tone);assert.equal(log.length,1);w.growth=.5;w.growth=1;w.update();w.dispose()
})
test('a bad setting is an error, and leaves the hand as it was',async t=>{
  workers(t);const mesh=hand(),was=Object.keys(mesh.geometry.attributes).sort();await assert.rejects(addWhorl(mesh,{...where,skin:{age:3}}),RangeError);clean(mesh,was)
})
test('a toon material takes every layer, stylized unless told otherwise',async t=>{
  workers(t);const mesh=hand(new MeshToonMaterial({color:'#a56a49'})),m=mesh.material,hook=m.onBeforeCompile,key=m.customProgramCacheKey()
  const draw=()=>{const s={uniforms:{},vertexShader:ShaderLib.toon.vertexShader,fragmentShader:ShaderLib.toon.fragmentShader};m.onBeforeCompile(s);return s.fragmentShader}
  const plain=await addWhorl(mesh,where);assert.equal(plain.hands[0].skin,null);assert.doesNotMatch(plain.hands[0].ridges.print,/-s/)
  const f=draw(),at=x=>{assert.equal(f.split(x).length,2,x);return f.indexOf(x)}
  // Roughness is declared before the layers change it, and nothing of the standard material is left.
  assert(at('float roughnessFactor=1.;')<at('ridgeGrowth<1.')&&at('ridgeGrowth<1.')<at('#include <lights_toon_fragment>'));assert(!f.includes('<lights_physical_fragment>'));assert(!m.isMeshStandardMaterial)
  plain.dispose();assert.equal(m.onBeforeCompile,hook);assert.equal(m.customProgramCacheKey(),key);assert.equal(draw(),ShaderLib.toon.fragmentShader)
  const real=await addWhorl(mesh,{...where,style:'real'});assert.equal(real.hands[0].skin.skipped??null,null);assert.match(draw(),/skinBare/);real.dispose()
  await assert.rejects(addWhorl(hand(new MeshBasicMaterial()),where),/MeshToonMaterial/)
})
test('nails go on every finger, can be painted, and come off again',async t=>{
  workers(t);const mesh=hand(),w=await addWhorl(mesh,where),n=w.hands[0].nails;assert.equal(n.skipped,null);assert.deepEqual(n.places.map(p=>p.digit),[0,1,2,3,4])
  const s={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};mesh.material.onBeforeCompile(s);assert.match(s.fragmentShader,/#define NAILS 5\n/)
  // Skin first, nails over it, and only then the light.
  const f=s.fragmentShader;assert(f.indexOf('float bare=clamp(skinBare')<f.indexOf('vec3 bed=nailLook(diffuseColor')&&f.indexOf('vec3 bed=nailLook(diffuseColor')<f.indexOf('#include <lights_physical_fragment>'))
  assert.equal(s.uniforms.nailPolish.value.w,0);n.polish('#ff0000');assert.deepEqual(s.uniforms.nailPolish.value.toArray(),[1,0,0,1]);n.polish('red',.5);assert.equal(s.uniforms.nailPolish.value.w,.5);n.polish(null);assert.equal(s.uniforms.nailPolish.value.w,0)
  n.shine=2;assert.equal(n.shine,2);assert.throws(()=>{n.shine=3},RangeError);w.growth=.5;assert.equal(n.growth,.5);w.dispose()
})
test('nails are left off a painted hand unless asked for, and where they are not wanted',async t=>{
  workers(t);const painted=()=>hand(new MeshStandardMaterial({map:new Texture()})),a=await addWhorl(painted(),where);assert.equal(a.hands[0].nails,null);assert(a.notes.some(n=>/nails: true/.test(n)));a.dispose()
  const b=await addWhorl(painted(),{...where,nails:true});assert.equal(b.hands[0].nails.color,null);assert(!b.notes.some(n=>/Nails/.test(n)));b.dispose()
  const c=await addWhorl(hand(),{...where,nails:false});assert.equal(c.hands[0].nails,null);c.dispose()
  await assert.rejects(addWhorl(hand(),{...where,nails:{shine:4}}),/nails: \{shine\} must be 0 to 2/);await assert.rejects(addWhorl(hand(),{...where,polish:'red'}),/Did you mean nails: \{polish\}/)
})
// A finger along Y, its pad toward Z, not quite where its joint says it is.
const finger=(off=0,plate=false)=>{
  const g=new CapsuleGeometry(8,40,12,32).translate(off,0,0),parts=[g];if(plate)parts.push(new CylinderGeometry(8.4,8.4,11,16,4,true,Math.PI-.7,1.4).translate(off,20,0))
  const p=[],n=[],ix=[];for(const q of parts){const at=p.length/3;p.push(...q.attributes.position.array);n.push(...q.attributes.normal.array);ix.push(...[...q.index.array].map(i=>i+at))}
  const o=new BufferGeometry();o.setAttribute('position',new Float32BufferAttribute(p,3));o.setAttribute('normal',new Float32BufferAttribute(n,3));o.setIndex(ix);return o
}
const pad={digit:1,dip:[0,4,0],axis:[0,1,0],outward:[0,0,1],R:1,under:0}
test('a nail sits on the back of its finger, in the middle of it, just short of the end',()=>{
  for(const off of [0,3,-3]){const [f]=placeNails(finger(off),{pads:[pad],unitsPerMM:1});assert(Math.abs(f.end.x-off)<.6,`${off}: ${f.end.x}`);assert(f.end.y>25&&f.end.y<27.5);assert(f.up.z<-.98);assert(f.axis.y>.98);assert.equal(f.own,null);assert(f.half*f.scale>4.5&&f.half*f.scale<6.5)}
  assert.deepEqual(placeNails(finger(),{pads:[{...pad,under:9}],unitsPerMM:1}),[])
})
test('a nail that is a piece of its own is found, and measured',()=>{
  const g=finger(1,true),[f]=placeNails(g,{pads:[pad],unitsPerMM:1});assert(f.own?.length>40);const first=g.attributes.position.count-f.own.length;assert(f.own.every(i=>i>=first))
  assert(Math.abs(f.end.y-25.7)<.4,f.end.y);assert(Math.abs(f.long*f.scale-11.4)<.6,f.long*f.scale);assert(Math.abs(f.half*f.scale-(.7*8.4+.2))<.5,f.half*f.scale)
})
test('a nail plate that is a piece of its own gets no creases, unless creases: {plates: false}',async t=>{
  // A small sheet of its own over the last joint of the index finger. exact keeps the fingertips where they are given.
  const log=workers(t),joint=fromTips(landmarks,'left').fingers[1][2],first=sheet().attributes.position.count,plate=[0,1,2,3,4,5,6,7,8].map(k=>first+k),given={...where,landmarks:{...landmarks,exact:true}}
  const plated=()=>new Mesh(mergeGeometries([sheet(),new PlaneGeometry(10,12,2,2).translate(joint.x,joint.y+3,-1)]),new MeshStandardMaterial({color:'#a56a49'}))
  const below=w=>{const rest=w.hands[0].mesh.geometry.attributes.creaseRest,out=[];for(let i=0;i<rest.count;i++)if(rest.getW(i)<0)out.push(i);return out}
  const a=await addWhorl(plated(),given);assert.deepEqual(below(a),plate);assert.deepEqual(a.hands[0].creases.plates,[plate]);assert.deepEqual([a.notes,log],[[],[]]);a.dispose()
  const b=await addWhorl(plated(),{...given,creases:{plates:false},tone:false,skin:false,nails:false});assert.deepEqual(b.hands[0].creases.plates,[]);assert.deepEqual(below(b),[]);b.dispose()
})
