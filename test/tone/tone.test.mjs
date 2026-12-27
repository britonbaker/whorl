import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Color,Mesh,MeshStandardMaterial,PlaneGeometry} from 'three'
import {addTone,edgeDistance,palmLightness,lightness,palmThinning,thin,nailColor} from '../../src/tone/index.js'
import {FIT,palmColor} from '../../src/tone/model.js'
const lin=h=>new Color(h).toArray()
const hex=c=>'#'+new Color(...c).getHexString()
test('the fit is the published pairs',()=>assert.ok(Math.abs(FIT.base-46.506)<.01&&Math.abs(FIT.slope-.2621)<.001))
test('a dark hand has a clearly paler palm, a light hand does not',()=>{
  assert.ok(Math.abs(palmLightness(35)-51.76)<.02);assert.equal(palmLightness(75),75);assert.equal(palmThinning(lin('#f0c6ad')),0)
})
test('the warmer palm follows the back in the package and in the sun on the site',()=>{
  for(const [back,palm] of [['#33201a','#746253'],['#432a1f','#796554'],['#5a3626','#7f6956'],['#dcab8d','#dcab8d']]){
    for(const pull of [.62,.85])assert.equal(hex(palmColor(lin(back),1,pull)),palm)
  }
  assert.equal(hex(palmColor(lin('#a06a48'))),'#b3866b')
  assert.equal(hex(nailColor(lin('#5a3626'))),'#916050')
  assert.equal(hex(nailColor(lin('#dcab8d'))),'#de9c89')
})
test('smooth changes of skin lightness and palm contrast across the correction',()=>{
  for(let i=1;i<=850;i++){
    const L=i/10,d=palmLightness(L)-palmLightness(L-.1)
    assert.ok(d>=0&&d<=.101,L)
    if(L>=44)assert.equal(palmLightness(L),Math.max(L,FIT.base+L*FIT.slope))
  }
  for(const h of ['#432a1f','#5a3626','#74462f','#a06a48','#dcab8d']){
    const back=lin(h),L=lightness(back)
    assert.deepEqual(palmColor(back,0),back)
    for(const scale of [.25,.5,1,1.5,2]){
      const palm=palmColor(back,scale)
      assert.ok(Math.abs(lightness(palm)-(L+scale*(palmLightness(L)-L)))<.01,h)
    }
  }
})
test('explicit palm colors survive retinting and null restores the automatic tone',()=>{
  const mesh=new Mesh(new PlaneGeometry(),new MeshStandardMaterial())
  const t=addTone(mesh,{color:'#5a3626',volar:[1,1,1,1]})
  assert.equal(t.palm,'#7f6956')
  t.set(null,1,'#947a71');t.set('#74462f')
  assert.equal(t.palm,'#947a71')
  t.set('#5a3626',1,null);assert.equal(t.palm,'#7f6956')
  t.set(null,0);assert.equal(t.palm,t.back)
  t.dispose()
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
