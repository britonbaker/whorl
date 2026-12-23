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
test('two names for one finger give it one print, not two torn into each other',()=>{
  const all=fromTips(landmarks,'right'),marks={...all,fingers:[...all.fingers.slice(0,4),all.fingers[3]]}
  const {samples}=fitHand(rods(marks,8).g,marks,1),on=s=>samples.filter(q=>q[1]===s).length
  assert(on(3)>100);assert.equal(on(4),0)
})
test('on very long fingers the palm print reaches up to where the fingertip takes over',async()=>{
  const {palmField}=await import('../../src/ridges/pads.js'),all=fromTips(landmarks,'right')
  const long={...all,fingers:all.fingers.map((f,d)=>{const [a,b,c]=f.map(p=>new Vector3(...p)),s=d?1.6:1;return [a,a.clone().addScaledVector(b.clone().sub(a),s),a.clone().addScaledVector(c.clone().sub(a),s)]})}
  assert.equal(fitHand(rods(all,8).g,all,1).profile.reach,undefined)
  const {profile}=fitHand(rods(long,8).g,long,1);assert(profile.reach>150)
  const usual=palmField('right'),more=palmField('right',{...profile,join:[]});assert.equal(more.width,usual.width);assert(more.height>usual.height)
})
test('a fingertip like a bulb has its print at the middle of the bulb, and a plain one keeps the usual place',()=>{
  const all=fromTips(landmarks,'right'),{g}=rods(all,7),p=g.attributes.position,n=g.attributes.normal,f=all.fingers[2].map(q=>new Vector3(...q)),axis=f[2].clone().sub(f[1]).normalize(),v=new Vector3(),c=new Vector3()
  const plain=fitHand(g,all,1).digits[2];assert.equal(plain.heart,undefined)
  // Swell the middle finger's end about a point on its line.
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const t=v.clone().sub(f[2]).dot(axis);c.copy(f[2]).addScaledVector(axis,t);if(v.distanceTo(c)>7.5||t<0)continue;const k=1+.7*Math.exp(-(((t-.55*plain.len)/(.3*plain.len))**2));v.sub(c).multiplyScalar(k).add(c);p.setXYZ(i,...v)}
  const {heart,len}=fitHand(g,all,1).digits[2];assert(Math.abs(heart-.55*plain.len)<.15*len,`${heart} of ${len}`)
})
test('a coarse model with claw roots inside its thick fingers still gets its prints',()=>{
  const all=fromTips(landmarks,'right'),marks={...all,fingers:[all.fingers[0],all.fingers[1],all.fingers[4]]},{g}=rods(marks,23),pos=[...g.attributes.position.array],nor=[...g.attributes.normal.array],keep=[[],[]]
  // One triangle in six, and a claw's root behind each finger's line.
  for(let t=0;t<pos.length;t+=54)for(let i=0;i<9;i++){keep[0].push(pos[t+i]);keep[1].push(nor[t+i])}
  for(const f of marks.fingers){const c=new Vector3(...f[2]),axis=c.clone().sub(new Vector3(...f[1])).normalize();for(let i=0;i<90;i++){keep[0].push(...c.clone().addScaledVector(axis,.1*i).add(new Vector3(.02*i,0,-6)));keep[1].push(0,0,-1)}}
  const h=new BufferGeometry();h.setAttribute('position',new Float32BufferAttribute(keep[0],3));h.setAttribute('normal',new Float32BufferAttribute(keep[1],3))
  const {digits}=fitHand(h,marks,1);for(const d of [1,2])assert(Math.abs(digits[d].R*7.7/23-1)<.25,`finger ${d}: measured ${digits[d].R*7.7}`)
})
