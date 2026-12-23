import test from 'node:test'
import assert from 'node:assert/strict'
import {BufferGeometry,CapsuleGeometry,Float32BufferAttribute,Matrix4,Quaternion,Vector3} from 'three'
import {fitHand,fromTips} from '../../src/ridges/index.js'
import {landmarks} from './fixture.mjs'
// Fingers as plain round rods along each finger's own joints.
function rods(marks,radius){
  const pos=[],nor=[],own=[],v=new Vector3(),m=new Matrix4(),q=new Quaternion()
  marks.fingers.forEach((f,d)=>{
    const [a,,c]=f.map(p=>new Vector3(...p)),axis=c.clone().sub(a),long=axis.length()+14;axis.normalize()
    const g=new CapsuleGeometry(radius,long,12,32,60).toNonIndexed();q.setFromUnitVectors(new Vector3(0,1,0),axis);m.compose(a.clone().addScaledVector(axis,long/2),q,new Vector3(1,1,1))
    for(let i=0;i<g.attributes.position.count;i++){v.fromBufferAttribute(g.attributes.position,i).applyMatrix4(m);pos.push(...v);v.fromBufferAttribute(g.attributes.normal,i).applyQuaternion(q);nor.push(...v);own.push(d)}
  })
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('normal',new Float32BufferAttribute(nor,3));return {g,own}
}
for(const radius of [8,14,23])test(`fingers ${radius} mm in radius all get a print of their own`,()=>{
  const all=fromTips(landmarks,'right'),marks={...all,fingers:[all.fingers[0],all.fingers[1],all.fingers[4]]}
  const {g}=rods(marks,radius),{digits,samples}=fitHand(g,marks,1)
  for(const s of [1,2]){
    const n=samples.filter(q=>q[1]===s&&q[4]>.9).length
    assert(n>100,`finger ${s}: ${n} points`)
    assert(Math.abs(digits[s].R*7.7/radius-1)<.25,`finger ${s}: measured ${digits[s].R*7.7}`)
  }
})
