import test from 'node:test'
import assert from 'node:assert/strict'
import {fitHand,fromTips} from '../../src/ridges/index.js'
import {landmarks,sheet} from './fixture.mjs'
test('a hand with three fingers and a thumb gets a print on each, and one with a single finger is refused',()=>{
  const all=fromTips(landmarks,'right'),keep=n=>({...all,fingers:all.fingers.slice(0,n)})
  const {digits,samples}=fitHand(sheet(),keep(4),1)
  assert.deepEqual(digits.map(d=>d.slot),[0,1,2,3])
  // The fixture is a flat sheet, and a thumb pad does not face its way.
  for(const s of [1,2,3])assert(samples.some(q=>q[1]===s))
  assert.throws(()=>fitHand(sheet(),keep(2),1),RangeError)
})
test('where a finger hands over to the palm, the palm carries the same ridges on',async()=>{
  const {prepare}=await import('../../src/ridges/pack.js'),{profile,digits}=fitHand(sheet(),fromTips(landmarks,'right'),1)
  assert(profile.join.length>100)
  const own=prepare({side:'right',profile,digits,resolution:1}),apart=prepare({side:'right',profile:{...profile,join:[]},digits,resolution:1}),tile=own.width/3
  // How well the crest heights of the two agree at the shared points.
  const agree=q=>{let xy=0,xx=0,yy=0;for(const [k,slot,u,v] of profile.join){const c=slot%3,r=Math.floor(slot/3),x=Math.min(tile-1,Math.floor(u*tile)),y=Math.floor(v*tile*8/7);const a=q.packed[4*((r*tile*8/7+y)*q.width+c*tile+x)]/255-.5,b=.5*Math.cos(q.palm.data[4*k]);xy+=a*b;xx+=a*a;yy+=b*b}return xy/Math.sqrt(xx*yy)}
  assert(agree(own)>.8,'joined '+agree(own));assert(Math.abs(agree(apart))<.3,'apart '+agree(apart))
})
test('a ridge is drawn darker than its furrow, blue most, and the strength is checked',async()=>{
  const {readFileSync}=await import('node:fs'),s=readFileSync(new URL('../../src/ridges/index.js',import.meta.url),'utf8'),[r,g,b]=/onto\*onto\*vec3\(([^)]+)\)\*\(crest-\.5\)/.exec(s)[1].split(',').map(Number)
  assert(r>0&&g>r&&b>g)
  const {addRidges}=await import('../../src/ridges/index.js'),{Mesh,MeshStandardMaterial}=await import('three')
  await assert.rejects(addRidges(new Mesh(sheet(),new MeshStandardMaterial()),{unitsPerMM:1,landmarks,thickness:3}),/thickness must be/)
})
