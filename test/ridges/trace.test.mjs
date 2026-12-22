import test from 'node:test'
import assert from 'node:assert/strict'
import {traceDigit} from '../../src/ridges/trace.js'
test('a traced print passes every stage in order, from noise to order',()=>{
  const seen=[],order=(a,b,W)=>{let s=0,n=0;for(let k=0;k<a.length-1;k++)if((k+1)%W){s+=Math.abs(a[k]*a[k+1]+b[k]*b[k+1]);n++}return s/n}
  let first,last
  const info=traceDigit({digit:1,pattern:'whorl',seed:7,resolution:1},(stage,d)=>{
    if(seen.at(-1)!==stage)seen.push(stage)
    if(stage==='relax'){last=order(d.a,d.b,d.W);first??=last}
    if(stage==='pores')assert.equal(d.pixels.length,d.width*d.height)
  })
  assert.deepEqual(seen,['flow','relax','endings','ridges','pores'])
  assert.equal(info.family,'whorl');assert.notEqual(first,last)
})
test('watching changes nothing',()=>{
  const o={digit:2,pattern:'loop',seed:3,resolution:1}
  assert.equal(traceDigit(o).signature,traceDigit(o,()=>{}).signature)
})
