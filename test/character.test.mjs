import test from 'node:test'
import assert from 'node:assert/strict'
import {Bone,BufferAttribute,Group,MeshStandardMaterial,PlaneGeometry,Skeleton,SkinnedMesh} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {findHands,rigLandmarks,fromTips} from '../src/index.js'
import {unitsFor} from '../src/character.js'
import {landmarks} from './ridges/fixture.mjs'
// A body in centimetres whose skeleton sits under a scaled group, as Mixamo exports: a chest and two flat hands in one mesh.
function body(){
  const bones=[],bone=(name,x,y,z,parent)=>{const b=new Bone();b.name=name;b.userData.at=[x,y,z];b.position.set(x,y,z);if(parent){b.position.x-=parent.userData.at[0];b.position.y-=parent.userData.at[1];parent.add(b)}bones.push(b);return b}
  const hips=bone('mixamorigHips',0,0,0),parts=[new PlaneGeometry(30,40,8,8)],who=[()=>0]
  for(const [side,s] of [['Left',1],['Right',-1]]){
    const arm=bone(`mixamorig${side}ForeArm`,40*s,-20,0,hips),hand=bone(`mixamorig${side}Hand`,40*s,0,0,arm),marks=fromTips({...landmarks,tips:landmarks.tips.map(([x,y])=>[-s*x/10,y/10,0])},side.toLowerCase())
    marks.fingers.forEach((f,d)=>{let up=hand;f.slice(0,3).forEach((p,j)=>{up=bone(`mixamorig${side}Hand${['Thumb','Index','Middle','Ring','Pinky'][d]}${j+1}`,40*s+p.x,p.y,0,up)})})
    parts.push(new PlaneGeometry(18,19,40,40).translate(40*s,9.5,0));const n=bones.indexOf(hand);who.push(()=>n)
  }
  parts.forEach((g,i)=>{const n=g.attributes.position.count;g.setAttribute('skinIndex',new BufferAttribute(Uint16Array.from({length:4*n},(_,k)=>k%4?0:who[i]()),4));g.setAttribute('skinWeight',new BufferAttribute(Float32Array.from({length:4*n},(_,k)=>k%4?0:1),4))})
  const mesh=new SkinnedMesh(mergeGeometries(parts),new MeshStandardMaterial());mesh.name='Body';hips.updateMatrixWorld(true);mesh.bind(new Skeleton(bones));const root=new Group();root.scale.setScalar(.01);root.add(hips,mesh);root.updateMatrixWorld(true);return {root,mesh,bones}
}
test('both hands of a one-mesh character are lifted out, and put back',()=>{
  const {root,mesh}=body(),was=mesh.geometry,tris=was.index.count,found=findHands(root)
  assert.deepEqual(found.map(f=>f.side),['left','right'])
  assert.equal(found.reduce((n,f)=>n+f.mesh.geometry.index.count,mesh.geometry.index.count),tris)
  for(const f of found){assert.equal(f.mesh.skeleton,mesh.skeleton);assert.notEqual(f.mesh.material,mesh.material);assert.equal(f.mesh.geometry.attributes.position.count,41*41);assert.equal(f.mesh.frustumCulled,false)}
  for(const f of [...found].reverse())f.undo()
  assert.equal(mesh.geometry,was);assert.equal(root.children.length,2)
})
test('the joints are read where the skin was bound, whatever the pose or the scale above it',()=>{
  const {root,mesh,bones}=body(),before=rigLandmarks(mesh,'right');for(const b of bones)b.rotation.z+=.3;root.position.set(3,1,2);root.updateMatrixWorld(true);const after=rigLandmarks(mesh,'right')
  assert.ok(before.wrist.distanceTo(after.wrist)<1e-6&&before.fingers[2][2].distanceTo(after.fingers[2][2])<1e-6)
  assert.ok(Math.abs(before.wrist.x+40)<1e-6);assert.equal(unitsFor(before),.1)
})
test('one side can be asked for, and a mesh with no fingers has no hands',()=>{
  assert.deepEqual(findHands(body().root,['left']).map(f=>f.side),['left'])
  const {root,bones}=body();for(const b of bones)b.name=b.name.replace(/Hand.+/,'Stump');assert.deepEqual(findHands(root),[])
})
test('one hand whose bones name no side is one hand, and the way it bends says which',()=>{
  for(const [side,s] of [['left',1],['right',-1]])for(const bend of [0,.4]){
    const marks=fromTips({...landmarks,normal:undefined,tips:landmarks.tips.map(([x,y])=>[-s*x/10,y/10,0])},side),bones=[]
    const bone=(name,at,parent)=>{const b=new Bone();b.name=name;b.userData.at=at;b.position.copy(at);if(parent){b.position.sub(parent.userData.at);parent.add(b)}bones.push(b);return b}
    const hand=bone('hand',marks.wrist.clone())
    marks.fingers.forEach((f,d)=>{let up=hand;f.slice(0,3).forEach((p,j)=>{up=bone(['thumb','index','middle','ring','pinky'][d]+'_'+(j+1),p.clone().addScaledVector(marks.normal,j*j*bend),up)})})
    const g=new PlaneGeometry(18,19,40,40).translate(0,9.5,0),n=g.attributes.position.count
    g.setAttribute('skinIndex',new BufferAttribute(new Uint16Array(4*n),4));g.setAttribute('skinWeight',new BufferAttribute(Float32Array.from({length:4*n},(_,k)=>k%4?0:1),4))
    const mesh=new SkinnedMesh(g,new MeshStandardMaterial()),root=new Group();root.add(hand,mesh);root.updateMatrixWorld(true);mesh.bind(new Skeleton(bones))
    // Lying flat it could be either: a right hand unless told.
    assert.deepEqual(findHands(root).map(h=>[h.side,h.guessed]),[[bend?side:'right',true]])
    assert.deepEqual(findHands(root,['left']).map(h=>h.side),['left'])
  }
})
test('a character has prints of its own, the same on every load',async()=>{
  const {ownPrint}=await import('../src/index.js'),id=o=>ownPrint(o)
  const a=body().root,b=body().root,c=body().root,d=body().root
  c.name='Ana';d.traverse(m=>{if(m.isMesh)m.geometry.attributes.position.setX(0,9)})
  assert.match(id(a),/^W-.{8}$/);assert.equal(id(a),id(b));assert.equal(new Set([a,c,d].map(id)).size,3)
  // Lifting the hands out does not make it someone else.
  findHands(a);assert.equal(id(a),id(b))
})
