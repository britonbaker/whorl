import test from 'node:test'
import assert from 'node:assert/strict'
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
  // Rows of varyings: three of four parts, and one for the two single numbers.
  const v=[...head.matchAll(/varying (\w+) \w+;/g)].map(m=>m[1]).sort();assert.deepEqual(v,['float','float','vec4','vec4','vec4'])
})
const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js'),{MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js'),{describeHand}=await import('../../src/skin/hand.js'),{layChart}=await import('../../src/skin/chart.js')
globalThis.self??=globalThis
for(const name of ['n_b0','n_h1','stub','long']){
  const file=new URL('../stage/hands/'+name+'.glb',import.meta.url)
  test('the net lies evenly over '+name,{skip:!existsSync(file)},async()=>{
    const b=readFileSync(file),{scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')
    let mesh;scene.traverse(o=>{if(o.isSkinnedMesh)mesh=o});const g=mesh.geometry,r=layChart({position:Float32Array.from({length:3*g.attributes.position.count},(_,i)=>g.attributes.position.getComponent(Math.floor(i/3),i%3)),index:g.index.array},describeHand(mesh,{side:'right'}),{seed:1})
    assert.ok(r.chart.every(Number.isFinite)&&r.field.every(Number.isFinite))
    // Share of its intended area: no part folded over, crushed or blown up.
    for(const [low,p10,mid,p90,high] of r.area){assert.ok(low>.1&&p10>.6&&mid>.85&&mid<1.15&&p90<1.35&&high<1.6,JSON.stringify(r.area))}
  })
}
