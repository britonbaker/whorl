// The contract with whorl-three (its docs/layers.md, version 5), checked
// against the real package rather than a copy of its rules.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {readLayer,fitHand,fromTips as whorlTips,palmCoords as whorlCoords,palmPoint as whorlPoint} from '../../src/ridges/index.js'
import {legacyPalmLayer} from './legacy/index.js'
import {addCreases,palmCreases,describeHand,palmFrame,palmCoords,palmPoint,fromTips,HOST_SLOPE,DEPTH} from '../../src/creases/index.js'
import {hand,bind,mesh,fakeWhorl} from './fixture.mjs'

// Whorl stores slope per texel and clips at this many millimetres.
const SLOPE=.11

function steepest({height},tile){
  let steep=0
  for(let y=0;y<tile;y++)for(let x=0;x<tile;x++)steep=Math.max(steep,
    Math.abs(.5*(height[y*tile+Math.min(tile-1,x+1)]-height[y*tile+Math.max(0,x-1)])),
    Math.abs(.5*(height[Math.min(tile-1,y+1)*tile+x]-height[Math.max(0,y-1)*tile+x])))
  return steep
}
// The palm addCreases sends to a Whorl whose palm tile is this size.
function sent(tile,options={}){
  const whorl=fakeWhorl(null,{tile}),m=mesh()
  whorl.hand=describeHand(m,bind())
  const creases=addCreases(m,{whorl,joints:false,...options})
  const layer=creases.layer
  assert.equal(whorl.calls.at(-1),layer)
  creases.dispose()
  return layer
}

for(const tile of [560,1120])test(`whorl-three accepts the palm layer at tile ${tile}, inside its slope limit`,()=>acceptedAt(tile,{depth:1},.5))
for(const tile of [560,1120])test(`whorl-three accepts the palm layer at the default depth at tile ${tile}`,()=>acceptedAt(tile,{},.5*DEPTH))
function acceptedAt(tile,options,deep){
  const layer=sent(tile,options)
  // Made at the tile size, it goes in texel for texel.
  assert.equal(layer.size,tile)
  const fit=readLayer(layer,tile)
  assert.equal(fit.height.length,tile*tile)
  assert.equal(fit.valley.length,tile*tile)
  const steep=steepest(fit,tile)
  assert.ok(steep<SLOPE,`steepest ${steep.toFixed(4)} mm per texel, limit ${SLOPE}`)
  // Nothing is lost on the way in: the folds keep their depth and the mask its range.
  let low=0,source=0,mark=0
  for(const h of fit.height)low=Math.min(low,h)
  for(const h of layer.height)source=Math.min(source,h)
  for(const v of fit.valley){assert.ok(v>=0&&v<=1);mark=Math.max(mark,v)}
  assert.ok(low/source>.9&&low/source<=1.0001,`depth kept: ${low} of ${source}`)
  assert.ok(low<-deep,`folds are ${low} mm deep`)
  assert.ok(mark>.9)
}

test('every seed, a bigger hand and the deepest setting stay inside the limit at both tiles',()=>{
  for(const tile of [560,1120]){
    for(const seed of [1,2,3,4,5]){
      const layer=palmCreases({size:tile,seed,slope:HOST_SLOPE})
      assert.ok(steepest(readLayer(layer,tile),tile)<SLOPE,`seed ${seed} at tile ${tile}`)
    }
    const big=palmCreases({size:tile,width:1.2,length:1.2,slope:HOST_SLOPE})
    assert.ok(steepest(readLayer(big,tile),tile)<SLOPE,`a hand 1.2 times the size at tile ${tile}`)
    const deep=sent(tile,{depth:2})
    assert.ok(steepest(readLayer(deep,tile),tile)<SLOPE,`depth 2 at tile ${tile}`)
  }
})

test('a palm asked for at another size is accepted too',()=>{
  for(const size of [256,2048])for(const tile of [560,1120]){
    const layer=sent(tile,{size})
    assert.equal(layer.size,size)
    assert.ok(steepest(readLayer(layer,tile),tile)<SLOPE,`size ${size} at tile ${tile}`)
  }
})

test('whorl-three accepts the old crease layer',()=>{
  const old=legacyPalmLayer()
  for(const tile of [560,1120]){
    const fit=readLayer(old,tile)
    assert.equal(fit.height.length,tile*tile)
    assert.ok(fit.height.every(Number.isFinite))
  }
})

test('the hand described here is the hand whorl-three fits',()=>{
  const {geometry,landmarks}=hand()
  const theirs=fitHand(geometry,landmarks,1).frame,ours=describeHand(mesh(),bind())
  for(const k of ['wrist','across','forward','normal'])ours.palm[k].forEach((v,i)=>assert.ok(Math.abs(v-theirs[k][i])<1e-9,k))
  for(const k of ['width','length','offset'])assert.ok(Math.abs(ours.palm[k]-theirs[k])<1e-9,k)
  assert.deepEqual(palmFrame(landmarks,1),ours.palm)
  // And points map between mesh and chart the same way in both packages.
  const both={...ours,palm:theirs}
  for(const p of [[12,40,9],[-30,70,4],[25,5,-3]]){
    const a=palmCoords(ours,p),b=whorlCoords(both,new Vector3(...p))
    a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-9))
    const back=palmPoint(ours,a),theirBack=whorlPoint(both,a)
    assert.ok(back.distanceTo(new Vector3(...p))<1e-9&&back.distanceTo(theirBack)<1e-9)
  }
})

test('a hand with a thumb and two or three fingers is taken, as whorl-three takes it',()=>{
  const {geometry,landmarks}=hand(),{wrist,normal,fingers}=landmarks,close=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-9)
  for(const keep of [[0,1,4],[0,1,2,4],[0,2,3]]){
    const marks={wrist,normal,fingers:keep.map(i=>fingers[i])},name=keep.join()
    // Joint chains: the same palm frame in both packages.
    const theirs=fitHand(geometry,marks,1).frame,ours=describeHand(mesh(),{side:'right',unitsPerMM:1,landmarks:marks})
    for(const k of ['wrist','across','forward','normal'])assert.ok(close(ours.palm[k],theirs[k]),`${name}: ${k}`)
    for(const k of ['width','length','offset'])assert.ok(Math.abs(ours.palm[k]-theirs[k])<1e-9,`${name}: ${k}`)
    // Tips alone: the same joints guessed from them.
    const tips={wrist,tips:marks.fingers.map(f=>f.at(-1))},a=fromTips(tips,'right'),b=whorlTips(tips,'right')
    a.fingers.forEach((f,i)=>f.forEach((p,j)=>assert.ok(p.distanceTo(b.fingers[i][j])<1e-9,`${name}: tips`)))
    const fromOurs=describeHand(mesh(),{side:'right',unitsPerMM:1,landmarks:tips}).palm,fromTheirs=fitHand(geometry,b,1).frame
    for(const k of ['wrist','across','forward','normal'])assert.ok(close(fromOurs[k],fromTheirs[k]),`${name}: tips ${k}`)
    for(const k of ['width','length','offset'])assert.ok(Math.abs(fromOurs[k]-fromTheirs[k])<1e-9,`${name}: tips ${k}`)
    // Creases bind: the thumb's two, and three on every finger, root
    // included, and the wrist.
    const creases=addCreases(mesh(),{side:'right',unitsPerMM:1,landmarks:marks,size:128})
    assert.equal(creases.joints.length,2+3*(keep.length-1)+1,name)
    creases.dispose()
  }
  // A thumb and one finger is too few for either.
  const two={wrist,normal,fingers:[fingers[0],fingers[1]]}
  assert.throws(()=>describeHand(mesh(),{side:'right',unitsPerMM:1,landmarks:two}),RangeError)
  assert.throws(()=>fitHand(geometry,two,1),RangeError)
  assert.throws(()=>fromTips({wrist,tips:[fingers[0].at(-1),fingers[1].at(-1)]}))
})

test('the description has the shape the contract gives the shared hand',()=>{
  const h=describeHand(mesh(),bind())
  assert.deepEqual(Object.keys(h).sort(),['landmarks','palm','side','unitsPerMM'])
  assert.deepEqual(Object.keys(h.palm).sort(),['across','forward','length','normal','offset','width','wrist'])
  assert.equal(h.landmarks.fingers.length,5)
  assert.equal(h.landmarks.secondThumb,false)
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(h))),JSON.stringify(h),'plain data')
})
