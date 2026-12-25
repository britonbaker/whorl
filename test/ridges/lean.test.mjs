import test from 'node:test'
import assert from 'node:assert/strict'
import {BufferGeometry,CapsuleGeometry,Float32BufferAttribute,Matrix4,Quaternion,Vector3} from 'three'
import {fitHand,fromTips} from '../../src/ridges/index.js'
import {LEAN} from '../../src/ridges/pads.js'
import {landmarks} from './fixture.mjs'
// How far back over the tip a finger's ridges may close, at most.
const LIMIT=2.2*LEAN
// Where round ends close, thumb to little finger.
const ROUND=[6.0565,5.8468,5.8268,5.8668,5.8068]
// Fingers as plain rods along each finger's own joints. Each end is round, or pressed flat to the share of its roundness given for that finger.
function rods(marks,radius,blunt=[]){
  const pos=[],nor=[],v=new Vector3(),m=new Matrix4(),q=new Quaternion()
  marks.fingers.forEach((f,d)=>{
    const [a,,c]=f.map(p=>new Vector3(...p)),axis=c.clone().sub(a),long=axis.length()+14,k=blunt[d]??1;axis.normalize()
    const g=new CapsuleGeometry(radius,long,12,32,60).toNonIndexed(),P=g.attributes.position,N=g.attributes.normal;q.setFromUnitVectors(new Vector3(0,1,0),axis);m.compose(a.clone().addScaledVector(axis,long/2),q,new Vector3(1,1,1))
    for(let i=0;i<P.count;i++){
      v.fromBufferAttribute(P,i);const past=v.y-long/2;if(past>0)v.y=long/2+k*past;pos.push(...v.applyMatrix4(m))
      v.fromBufferAttribute(N,i);if(past>0)v.set(v.x,v.y/k,v.z).normalize();nor.push(...v.applyQuaternion(q))
    }
  })
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('normal',new Float32BufferAttribute(nor,3));return g
}
test('a blunt fingertip closes its ridges further back than twice the usual, as far as its limit, and a round one keeps its place',()=>{
  const all=fromTips(landmarks,'right'),leans=g=>fitHand(g,all,1).digits.map(d=>d.lean)
  // Round ends close well inside the limit, where they did while the limit was twice the usual (to a fiftieth: another three may build its capsule a little differently).
  const round=leans(rods(all,8))
  round.forEach((x,d)=>assert(Math.abs(x-ROUND[d])<.02,`round, digit ${d}: ${x}`))
  // The index finger's end a little blunt, the middle finger's nearly flat, the others round as before.
  const blunt=leans(rods(all,8,[1,.45,.1]))
  // By its shape the index closes at 7.64 thicknesses: past twice the usual (7.2) and inside the limit, so it gets its own place.
  assert(blunt[1]>2*LEAN+.2&&blunt[1]<LIMIT-.1,`a little blunt: ${blunt[1]}`)
  // The middle finger's shape asks for 8.72, more than the limit allows, so it is held there.
  assert(Math.abs(blunt[2]-LIMIT)<1e-9,`nearly flat: ${blunt[2]}`)
  for(const d of [0,3,4])assert.equal(blunt[d],round[d])
})
