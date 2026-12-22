import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Color,Mesh,MeshStandardMaterial,PlaneGeometry} from 'three'
import {addTone,edgeDistance,palmLightness,lightness,palmThinning,thin,nailColor} from '../../src/tone/index.js'
import {FIT} from '../../src/tone/model.js'
const lin=h=>new Color(h).toArray()
test('the fit is the published pairs',()=>assert.ok(Math.abs(FIT.base-46.506)<.01&&Math.abs(FIT.slope-.2621)<.001))
test('a dark hand has a clearly paler palm, a light hand does not',()=>{
  assert.ok(palmLightness(35)-35>18);assert.equal(palmLightness(75),75);assert.equal(palmThinning(lin('#f0c6ad')),0)
})
test('the palm reaches the measured lightness, in the hue of a real palm',()=>{
  for(const hex of ['#3a231b','#5a3827','#7f4d36']){
    const back=lin(hex),palm=thin(back,palmThinning(back))
    assert.ok(Math.abs(lightness(palm)-palmLightness(lightness(back)))<.01,hex)
    assert.ok(palm[0]/palm[1]>1.5&&palm[0]/palm[1]<2.3,hex);assert.ok(palm[1]/palm[2]>1.2&&palm[1]/palm[2]<1.9,hex)
  }
})
test('distance runs both ways from the edge, across a UV seam',()=>{
  const g=new BoxGeometry(.04,.04,.04,20,20,20),p=g.attributes.position
  const d=edgeDistance(g,Uint8Array.from({length:p.count},(_,i)=>p.getX(i)>.0199?1:0),.001)
  let out=0;for(let i=0;i<p.count;i++)if(p.getX(i)<.0199&&d[i]<-1&&d[i]>-39)out++
  assert.ok(out>200)
  const mid=[...Array(p.count).keys()].find(i=>p.getX(i)>.0199&&Math.abs(p.getY(i))<1e-6&&Math.abs(p.getZ(i))<1e-6)
  assert.ok(d[mid]>17&&d[mid]<22,d[mid])
})
test('binds, retones and leaves the mesh as it was',()=>{
  const g=new PlaneGeometry(.1,.1,20,20),m=new MeshStandardMaterial(),mesh=new Mesh(g,m),before=m.onBeforeCompile
  const t=addTone(mesh,{color:'#5a3827',volar:Float32Array.from({length:g.attributes.position.count},(_,i)=>g.attributes.position.getX(i)>0?1:0)})
  assert.equal(t.back,'#5a3827');assert.notEqual(t.palm,t.back)
  const s={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <lights_physical_fragment>'}
  m.onBeforeCompile(s)
  assert.match(s.fragmentShader,/whorlFold/);assert.ok(s.uniforms.toneGain.value.x>0&&s.uniforms.toneAmount.value.x>.5)
  t.set('#f0c6ad');assert.equal(s.uniforms.toneGain.value.x,0);assert.equal(s.uniforms.toneAmount.value.x,0)
  t.dispose();assert.equal(m.onBeforeCompile,before);assert.ok(!g.hasAttribute('tonePigment'))
})
test('a nail is paler than dark skin, darker than its palm, and pinker than light skin',()=>{
  const d=lin('#3a231b'),n=nailColor(d),l=lin('#f0c6ad'),p=nailColor(l)
  assert.ok(lightness(n)>lightness(d)+10&&lightness(n)<palmLightness(lightness(d)))
  assert.ok(p[0]/p[1]>l[0]/l[1])
})
test('bad input is refused',()=>{
  const mesh=new Mesh(new PlaneGeometry(),new MeshStandardMaterial())
  assert.throws(()=>addTone(mesh),/volar/);assert.throws(()=>addTone(mesh,{contrast:3}),RangeError);assert.throws(()=>addTone(mesh,{creases:-1}),RangeError)
})
