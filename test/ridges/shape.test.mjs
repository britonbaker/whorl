import test from 'node:test'
import assert from 'node:assert/strict'
import {atlas,grow} from '../../src/ridges/pads.js'
import {prepare,swapRelief} from '../../src/ridges/pack.js'

const digit={d:1,R:1,len:18.8,frames:[{length:29.6},{}]}
const hand={digits:[digit],side:'right'}
const profile={anatomy:{pads:1,knuckles:1},printSeed:2718}

test('drawn ridge shape changes the relief in place, keeping the same line boundaries',()=>{
  const map=atlas(1,2,Float32Array)
  const draw=(rings,pattern,shape)=>{
    const info=grow(map,{...hand,profile:{...profile,rings,patterns:['auto',pattern],shape}})
    // Read the index tile only, leaving the rest of the atlas out of the test.
    const {width,data}=map.image,tile=width/3,pixels=new Float32Array(tile*tile*8/7)
    for(let y=0;y<pixels.length/tile;y++)pixels.set(data.subarray(y*width+tile,y*width+2*tile),y*tile)
    return {pixels,info}
  }
  for(const [rings,pattern] of [[3,'loop'],[9,'whorl'],[12,'reverse'],[14,'arch']]){
    const a=draw(rings,pattern),b=draw(rings,pattern,'rounded'),again=draw(rings,pattern,'flat')
    assert.deepEqual(a.info,b.info)
    assert.deepEqual(again,a)
    let changed=0,flatCaps=0,roundCaps=0,moved=0
    for(let i=0;i<a.pixels.length;i++){
      const x=a.pixels[i]-127.5,y=b.pixels[i]-127.5
      assert.ok(Number.isFinite(y)&&Math.abs(y)<=119)
      if(x*y<0)moved++
      if(Math.abs(x-y)>5)changed++
      if(Math.abs(x)===119)flatCaps++
      if(Math.abs(y)===119)roundCaps++
    }
    assert.equal(moved,0)
    assert.ok(changed>10000)
    assert.ok(flatCaps>100&&roundCaps<flatCaps/20)
  }
})

test('interactive profile patches match a fresh render in both directions, including the palm tile',()=>{
  const digits=[{...digit,d:0,len:17.5},digit,{...digit,d:4,len:14.7,R:.83}]
  for(const [resolution,shape,other] of [[1,'flat','rounded'],[2,'rounded','flat']]){
    const field={side:'left',digits,resolution,profile:{...profile,rings:9,shape}}
    const grown=digits.map(d=>prepare({...field,alone:true,pairShapes:true,digits:[d]}))
    const {packed,width}=prepare({...field,grown}),before=packed.slice(),patches=grown.map(d=>d.patch)
    const different=prepare({...field,profile:{...field.profile,shape:other}}).packed
    assert.ok(patches.reduce((n,p)=>n+p.bytes.length,0)<packed.length/3)
    swapRelief(packed,width,patches)
    const mismatch=packed.findIndex((v,i)=>different[i]!==v)
    assert.equal(mismatch,-1,'first mismatch at byte '+mismatch)
    swapRelief(packed,width,patches)
    assert.ok(packed.every((v,i)=>before[i]===v))
  }
})

test('a stylized shape setting has no effect on grown fingerprints',()=>{
  const map=atlas(1,2,Float32Array)
  grow(map,{...hand,profile})
  const pixels=map.image.data.slice()
  map.needsUpdate=false
  grow(map,{...hand,profile:{...profile,shape:'rounded'}})
  assert.equal(map.needsUpdate,false)
  assert.deepEqual(map.image.data,pixels)
})
