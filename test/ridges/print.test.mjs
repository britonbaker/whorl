import test from 'node:test'
import assert from 'node:assert/strict'
import {printId,parsePrint,printFor,PEOPLE,stream,SPACINGS,spacingFor} from '../../src/ridges/print.js'

test('named ridge spacings stay inside what a print ID can hold',()=>{
  for(const [name,value] of Object.entries(SPACINGS)){
    assert(value>=.7&&value<=2.5,name)
    assert.equal(spacingFor(name),value)
    assert.equal(parsePrint(printId({ridgeSpacing:value})).ridgeSpacing,value)
  }
  assert.equal(spacingFor(1.37),1.37)
  assert.equal(spacingFor('sized',.5),.7)
  assert.equal(spacingFor('sized',2),1.3)
  assert.throws(()=>spacingFor('dense'),RangeError)
})
import {pickPattern} from '../../src/ridges/pads.js'
import {prepare} from '../../src/ridges/pack.js'
import {fitHand,fromTips} from '../../src/ridges/index.js'
import {landmarks,sheet} from './fixture.mjs'

test('a print ID round-trips and says only what is not the default',()=>{
  assert.equal(printId(),'W-0000')
  assert.equal(printId({printSeed:421}),'W-0421')
  assert.equal(printId({printSeed:421,ridgeSpacing:1.15}),'W-0421-s115')
  assert.equal(printId({printSeed:7,patterns:['whorl','loop','arch','reverse','loop']}),'W-0007-wlarl')
  assert.equal(printId({printSeed:7,patterns:['auto','auto','auto','auto','auto']}),'W-0007')
  for(const id of ['W-0000','W-0421','W-9999-s070','W-0421-s115-wlarl','W-0003-xxwxx','W-7K3FQ2M9','W-ZZZZZZZZ-s115-wlarl'])assert.equal(printId(parsePrint(id)),id)
  assert.deepEqual(parsePrint(' w-42 '),{printSeed:42,ridgeSpacing:1})
  for(const bad of ['','0421','W-12345','W-7K3FQ2MU','W-0421-s300','W-0421-zzzzz','W-0421-wlarlwlarl'])assert.throws(()=>parsePrint(bad),RangeError,bad)
  assert.throws(()=>printId({printSeed:1.5}),RangeError)
  assert.throws(()=>printId({printSeed:PEOPLE}),RangeError)
  assert.equal(parsePrint('w-ooooo9ol').printSeed,parsePrint('W-00000901').printSeed)
  assert.equal(parsePrint('W-ZZZZZZZZ').printSeed,PEOPLE-1)
  // A name is a person: the same one each time, and no two alike.
  assert.equal(printFor('player-42'),printFor('player-42'))
  assert.equal(new Set(Array.from({length:20000},(_,i)=>printFor('player-'+i))).size,20000)
  assert.match(printFor('Zoë 🙂'),/^W-[0-9A-HJKMNP-TV-Z]{8}$/)
  // People whose IDs differ only past the first 32 bits still differ.
  assert.notEqual(stream(5)(),stream(5+2**32)())
  assert.throws(()=>printId({patterns:['spiral']}),RangeError)
})

test('a seed chooses each digit\'s pattern, at odds that keep loops most common',()=>{
  assert.equal(pickPattern(421,6),pickPattern(421,6))
  const tally={loop:0,reverse:0,whorl:0,arch:0}
  for(let seed=1;seed<=2000;seed++)for(let id=0;id<10;id++)tally[pickPattern(seed,id)]++
  const share=k=>tally[k]/20000
  assert(share('loop')>.5&&share('loop')<.7,`loops ${share('loop')}`)
  assert(share('whorl')>.2&&share('whorl')<.36,`whorls ${share('whorl')}`)
  assert(share('arch')>.02&&share('arch')<.09,`arches ${share('arch')}`)
  // Different people really do differ in kind, not only in detail.
  const hands=new Set()
  for(let seed=1;seed<=40;seed++)hands.add([5,6,7,8,9].map(id=>pickPattern(seed,id)).join())
  assert(hands.size>15,`${hands.size} distinct right hands in 40`)
})

test('seed 0 keeps its fixed hand and other seeds use their own patterns',()=>{
  const fit=()=>fitHand(sheet(),fromTips(landmarks,'right'),1)
  const families=printSeed=>{
    const {profile,digits}=fit()
    return prepare({side:'right',profile:{...profile,printSeed},digits}).info.map(o=>o.family)
  }
  assert.deepEqual(families(0),['loop','loop','whorl','arch','loop'])
  const picked=[5,6,7,8,9].map(id=>pickPattern(3,id)).map(p=>p==='reverse'?'loop':p)
  assert.deepEqual(families(3),picked)
})
