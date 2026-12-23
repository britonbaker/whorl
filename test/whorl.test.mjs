import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,MeshBasicMaterial,MeshStandardMaterial,MeshToonMaterial,ShaderLib} from 'three'
import {addWhorl} from '../src/index.js'
import {prepare} from '../src/ridges/pack.js'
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
test('one call lays all four layers, and takes them all off',async t=>{
  const log=workers(t),mesh=hand(),was=Object.keys(mesh.geometry.attributes).sort(),hook=mesh.material.onBeforeCompile,w=await addWhorl(mesh,where),h=w.hands[0]
  assert.deepEqual(log,[]);assert(h.ridges&&h.creases&&h.tone&&h.skin&&!h.skin.skipped);w.update(.016)
  w.dispose();clean(mesh,was);assert.equal(mesh.material.onBeforeCompile,hook)
})
test('growth takes creases and skin with it, and gives back what was set',async t=>{
  workers(t);const w=await addWhorl(hand(),{...where,skin:{freckles:.4}}),s=w.hands[0].skin
  w.growth=.5;assert.equal(s.depth,.5);assert.equal(w.hands[0].creases.growth,.5);assert.equal(s.freckles,.2);w.growth=0;assert.equal(s.depth,0);assert.equal(s.pores,0)
  w.growth=1;assert.equal(s.depth,1);assert.equal(s.freckles,.4);s.freckles=.8;w.growth=.5;assert.equal(s.freckles,.4);w.dispose()
})
test('stylized is bolder and plainer, and an option given by name wins',async t=>{
  workers(t);const a=await addWhorl(hand(),{...where,style:'stylized'}),b=await addWhorl(hand(),{...where,style:'stylized',skin:{age:.8},ridges:{ridgeSpacing:1}})
  assert.equal(a.hands[0].skin,null);assert.match(a.hands[0].ridges.print,/-s170/);assert.equal(b.hands[0].skin.age,.8);assert.doesNotMatch(b.hands[0].ridges.print,/-s/)
  a.dispose();b.dispose();await assert.rejects(addWhorl(hand(),{...where,style:'cartoon'}),/style must be/)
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
  const plain=await addWhorl(mesh,where);assert.equal(plain.hands[0].skin,null);assert.match(plain.hands[0].ridges.print,/-s170/)
  const f=draw(),at=x=>{assert.equal(f.split(x).length,2,x);return f.indexOf(x)}
  // Roughness is declared before the layers change it, and nothing of the standard material is left.
  assert(at('float roughnessFactor=1.;')<at('ridgeGrowth<1.')&&at('ridgeGrowth<1.')<at('#include <lights_toon_fragment>'));assert(!f.includes('<lights_physical_fragment>'));assert(!m.isMeshStandardMaterial)
  plain.dispose();assert.equal(m.onBeforeCompile,hook);assert.equal(m.customProgramCacheKey(),key);assert.equal(draw(),ShaderLib.toon.fragmentShader)
  const real=await addWhorl(mesh,{...where,style:'real'});assert.equal(real.hands[0].skin.skipped??null,null);assert.match(draw(),/skinBare/);real.dispose()
  await assert.rejects(addWhorl(hand(new MeshBasicMaterial()),where),/MeshToonMaterial/)
})
