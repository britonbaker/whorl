import test from 'node:test'
import assert from 'node:assert/strict'
import {padShape,chartAt,traceDigit,span} from '../../src/ridges/pads.js'

const index={d:1,R:1,len:18.8,frames:[{length:29.6},{}]}
const fit=gain=>({digits:[index],profile:{anatomy:{pads:1,knuckles:1},flow:{coreDensity:gain}}})

test('The visible tip crosses the former convergence point smoothly at several sizes',()=>{
 for(const R of [.71,1,1.42]){
  const p=padShape({...index,R,len:index.len*R},fit().profile)
  const chart=(x,y)=>{
   const t=p.end+Math.sqrt(p.cap**2-x*x-y*y),uv=[]
   chartAt(uv,0,p,(x+p.roll)*1.56/R,-(y+p.h)*1.56/R,113+t*31/p.len,1)
   return uv
  }
  const center=chart(0,0),r=.02*R,A=chart(-r,0),B=chart(r,0),C=chart(0,-r),D=chart(0,r)
  const across=(B[0]-A[0])*p.cap*span/(2*r)
  const along=(C[1]-D[1])*p.total/(2*r)
  // Coverage at the old pole must survive. Blurring or erasing a bald
  // spot there would not satisfy the continuity and slope checks.
  assert(center[2]>.99&&center[1]<.98)
  assert(across>1&&across<3&&along>.9&&along<1.1)
  assert(Math.abs(A[1]-B[1])<1e-5)
  assert(Math.abs(C[0]-D[0])<1e-5)
  assert.equal(chart(0,-.54*p.cap)[2],0)
 }
})

function measure(pattern,gain){
 const p=padShape(index,fit(gain).profile),inside=[],below=[],shaft=[]
 const info=traceDigit({fit:fit(gain),pattern,seed:32,resolution:1},(stage,data)=>{
  if(stage!=='flow'||!data.core)return
  const {fx,fy,dx,dy,shear,W,H,core}=data
  for(let j=1;j<H-1;j++)for(let i=1;i<W-1;i++){
   const k=i+j*W,x=span*(i/(W-1)-.5)*7*p.R-core.x
   const y=p.total*j/(H-1)-p.start-core.y
   const u=fx[k]/dx[k],v=(fy[k]-u*shear[k])/dy[k]
   const pitch=2*Math.PI/Math.hypot(u,v)
   if(Math.hypot(x,y)<2.7)inside.push(pitch)
   if(Math.abs(x)<3&&y< -7&&y> -12)below.push(pitch)
   if(y< -17)shaft.push(pitch)
  }
 })
 const median=a=>a.sort((a,b)=>a-b)[a.length>>1]
 return {core:median(inside),lower:median(below),shaft,signature:info.signature}
}
test('A tighter recurve keeps the shaft unchanged and does not add a core to arches',()=>{
 for(const pattern of ['whorl','loop','reverse']){
  const flat=measure(pattern,1),tight=measure(pattern,1.15)
  assert(tight.core<flat.core*.92)
  assert(tight.core<tight.lower*.9)
  assert.deepEqual(tight.shaft,flat.shaft)
  assert.notEqual(tight.signature,flat.signature)
 }
 assert.equal(measure('arch',1.24).signature,measure('arch',1).signature)
})
