import test from 'node:test'
import assert from 'node:assert/strict'
import {Bone,BoxGeometry,BufferAttribute,BufferGeometry,Group,InstancedMesh,Mesh,MeshStandardMaterial,PerspectiveCamera,ShaderLib,Skeleton,SkinnedMesh,Vector3} from 'three'
import {addWhorl} from '../src/index.js'
import {readRig} from '../src/ridges/rig.js'
import {forAge} from '../src/options.js'
import {settleTips} from '../src/tips.js'
import {prepare} from '../src/ridges/pack.js'
import {growNet} from '../src/skin/net.js'
import {layChart} from '../src/skin/chart.js'
import {landmarks,sheet} from './ridges/fixture.mjs'
let net
function workers(t){
  const old=globalThis.Worker,warn=console.warn,log=[]
  t.after(()=>{globalThis.Worker=old;console.warn=warn});console.warn=m=>log.push(m)
  globalThis.Worker=class{
    postMessage(d){queueMicrotask(()=>this.onmessage({data:d.net!==undefined?{...(net??=growNet(1,256))}:d.skin?layChart(d.skin,d.hand,{seed:d.seed,age:d.age}):prepare(d)}))}
    terminate(){}
  }
  return log
}
const hand=(m=new MeshStandardMaterial({color:'#a56a49'}))=>new Mesh(sheet(),m),where={unitsPerMM:1,landmarks:{...landmarks,exact:true},print:'W-0421'}
const says=(options,text)=>assert.rejects(addWhorl(hand(),{...where,...options}),e=>{assert.match(e.message,text);return true})

test('a setting in the wrong place says where it goes',async()=>{
  await says({freckles:.4},/skin: \{freckles\}/);await says({ridgeSpacing:1.2},/ridges: \{ridgeSpacing\}/);await says({colour:'red'},/mean color\?/)
  await says({skin:{wrinkles:1}},/age/);await says({skin:{frekles:1}},/skin: \{freckles\}/);await says({creases:{strength:1}},/creases: \{depth\}/);await says({ridges:5},/ridges is an object/)
  await says({age:.8},/years/);await says({skin:{age:78}},/pass age: 78/);await says({color:'skin'},/not a color/);await says({side:'Right'},/'left' or 'right'/)
})
test('what is not a character says so',async()=>{
  for(const [x,text] of [[null,/not null/],[undefined,/not undefined/],[Promise.resolve(),/await it/],[new Group(),/no meshes/],[new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),2),/InstancedMesh/]])await assert.rejects(addWhorl(x),text)
})
test('landmarks say which hand it is, and are checked against the mesh',async t=>{
  workers(t);const w=await addWhorl(hand(),{...where,creases:false,skin:false});assert.equal(w.hands[0].side,'left');w.dispose()
  await says({side:'right'},/left hand, but side is 'right'/)
  await says({landmarks:{...landmarks,normal:[0,1,0]}},/straight out of the palm/)
  await says({landmarks:{...landmarks,wrist:[0,0,0],tips:landmarks.tips.map(p=>p.map(v=>v*9))}},/not on the mesh/)
  // The same points in the scene, on a mesh that has been moved, turned and shrunk.
  const mesh=hand();mesh.position.set(4,5,6);mesh.rotation.set(.3,.5,.7);mesh.scale.setScalar(.01);mesh.updateMatrixWorld(true)
  const at=p=>new Vector3(...p).applyMatrix4(mesh.matrixWorld),far=await addWhorl(mesh,{...where,creases:false,skin:false,landmarks:{space:'world',exact:true,wrist:at(landmarks.wrist),tips:landmarks.tips.map(at),normal:new Vector3(...landmarks.normal).transformDirection(mesh.matrixWorld)}})
  assert.equal(far.hands[0].side,'left');assert(new Vector3(...far.hands[0].ridges.hand.landmarks.fingers[2].at(-1)).distanceTo(new Vector3(...landmarks.tips[2]))<1e-3);far.dispose()
})
test('hands that share a geometry and material each get their own, and give them back',async t=>{
  workers(t);const a=hand(),b=new Mesh(a.geometry,a.material),g=a.geometry,m=a.material,mark=()=>{};m.onBeforeCompile=mark
  const [x,y]=await Promise.all([addWhorl(a,{...where,print:'W-0001'}),addWhorl(b,{...where,print:'W-0002'})])
  assert.equal(a.geometry,g);assert.notEqual(b.geometry,g);assert.notEqual(b.material,m);assert.notDeepEqual([x.print],[y.print])
  y.dispose();assert.equal(b.geometry,g);assert.equal(b.material,m);assert(g.hasAttribute('ridgeChart'))
  x.dispose();assert(!g.hasAttribute('ridgeChart'));assert.equal(m.onBeforeCompile,mark)
  const again=await addWhorl(a,where);await assert.rejects(addWhorl(a,where),/already has Whorl/);again.dispose()
})
test('a material with no room left for textures keeps its own look',async t=>{
  const log=workers(t),mesh=hand(),w=await addWhorl(mesh,where),h=w.hands[0]
  const draw=maxTextures=>{const s={uniforms:{},vertexShader:ShaderLib.physical.vertexShader,fragmentShader:ShaderLib.physical.fragmentShader};mesh.material.onBeforeCompile(s,{capabilities:{maxTextures,maxVaryings:30}});return s.fragmentShader}
  assert.match(draw(16),/ridgeAtlas/);assert(!w.notes.some(n=>/left the/.test(n)))
  assert.equal(draw(6),ShaderLib.physical.fragmentShader);assert.match(h.skipped,/left the left hand as it was/);assert(w.notes.length>0&&log.length>0);w.dispose()
})
test('no prints leaves the palm lines, and age changes every layer',async t=>{
  workers(t);const none=await addWhorl(hand(),{...where,ridges:false}),h=none.hands[0];assert.equal(h.ridges.height,0);assert(h.creases.layer);none.growth=.5;assert.equal(h.ridges.height,0);none.dispose()
  const old=await addWhorl(hand(),{...where,age:80,skin:{dryness:.9}}),child=await addWhorl(hand(),{...where,age:6}),o=old.hands[0],c=child.hands[0]
  assert(o.skin.age>.9&&o.skin.dryness===.9&&o.ridges.height<1);assert(c.skin.age<.1&&/-s07/.test(c.ridges.print));old.dispose();child.dispose()
  let last=-1;for(let y=1;y<=110;y++){const a=forAge(y).skin.age;assert(a>=last&&a<=1);last=a}
})
test('at and aim find the pads, the palm and the back',async t=>{
  workers(t);const mesh=hand();mesh.position.set(1,2,3);mesh.scale.setScalar(.001);const w=await addWhorl(mesh,{...where,creases:false,skin:false}),h=w.hands[0]
  for(const [i,n] of ['thumb','index','middle','ring','little'].entries()){
    const a=h.at(n),tip=new Vector3(...landmarks.tips[i]).multiplyScalar(.001).add(mesh.position);assert(a.position.distanceTo(tip)<.02,n);assert(a.normal.z>.99);assert(Math.abs(a.mm-.001)<1e-6)
  }
  const cam=new PerspectiveCamera(30,1,.1,10),a=h.aim(cam,'index');cam.updateMatrixWorld();const seen=a.position.clone().project(cam);assert(Math.hypot(seen.x,seen.y)<1e-6&&seen.z>-1&&seen.z<1)
  assert.throws(()=>h.at('toe'),/Expected 'thumb'/);w.dispose()
})
test('a hand that has just moved is looked for where it is now',async t=>{
  workers(t);const g=sheet(),n=g.attributes.position.count,bone=new Bone(),root=new Group()
  g.setAttribute('skinIndex',new BufferAttribute(new Uint16Array(4*n),4));g.setAttribute('skinWeight',new BufferAttribute(Float32Array.from({length:4*n},(_,i)=>i%4?0:1),4))
  const mesh=new SkinnedMesh(g,new MeshStandardMaterial());root.add(bone,mesh);root.updateMatrixWorld(true);mesh.bind(new Skeleton([bone]))
  const w=await addWhorl(mesh,{...where,creases:false,skin:false}),h=w.hands[0],was=h.at('index').position
  bone.position.set(500,0,0);root.position.y=40
  const now=h.at('index').position;assert(now.distanceTo(was.clone().add(new Vector3(500,40,0)))<1e-6);w.dispose()
})
test('a landmark short of the fingertip is moved to the end of the finger',()=>{
  // Five separate fingers on a palm, as one joined sheet.
  const p=[],index=[],id=new Map(),at=(x,y)=>{const k=x+','+y;if(!id.has(k)){id.set(k,p.length/3);p.push(x*4,y*4,0)}return id.get(k)},ends=[40,44,46,45,40]
  for(let x=0;x<25;x++)for(let y=0;y<46;y++){const f=Math.floor(x/5);if(y>=22&&(x%5===4||y>=ends[f]))continue;const [a,b,c,d]=[at(x,y),at(x+1,y),at(x+1,y+1),at(x,y+1)];index.push(a,b,c,a,c,d)}
  const g=new BufferGeometry();g.setAttribute('position',new BufferAttribute(new Float32Array(p),3));g.setIndex(index)
  const mesh=new Mesh(g),true_=ends.map((y,f)=>[(5*f+2)*4,y*4,0]),l={wrist:[48,0,0],normal:[0,0,1]}
  assert.deepEqual(settleTips(mesh,{...l,tips:true_}).notes,[])
  const short=settleTips(mesh,{...l,tips:true_.map(([x,y])=>[x,y-35,0])});assert.equal(short.notes.length,5);assert.match(short.notes[1],/index landmark was \d+ mm short/)
  short.landmarks.tips.forEach((t,i)=>assert(Math.abs(t.y-true_[i][1])<6&&Math.abs(t.x-true_[i][0])<12,String(i)))
  assert.match(settleTips(mesh,{...l,tips:true_.map(([x])=>[x,70,0])}).notes[2],/does not look like the end/)
  // Two points on one finger, side by side or one above the other.
  for(const extra of [[true_[1][0]+8,160,0],[true_[1][0],140,0]])assert.throws(()=>settleTips(mesh,{...l,tips:true_.with(2,extra)}),/index and middle tips are on the same finger/)
})
// One hand and its forearm, with fingers named by `name(finger, joint)`.
function rig(hand,name,{fingers=5,joints=3,side=x=>x,other}={}){
  const bone=(n,p)=>{const b=new Bone();b.name=n;p?.add(b);return b},body=bone('hips'),arm=bone(side('forearm'),body),wrist=bone(hand,arm)
  for(let f=0;f<fingers;f++){let up=wrist;for(let j=0;j<joints;j++)up=bone(name(f,j),up)}
  if(other)bone(other,body)
  const bones=[];body.traverse(b=>bones.push(b));return {bones}
}
const F=['thumb','index','middle','ring','pinky'],C=['Thumb','Index','Mid','Ring','Pinky']
test('fingers are read from the rigs people have',()=>{
  const rigs={
    biped:['right',rig('Bip001_R_Hand',(f,j)=>`Bip001_R_Finger${f}${j||''}`,{other:'Bip001_L_Hand'})],
    source:['left',rig('ValveBiped.Bip01_L_Hand',(f,j)=>`ValveBiped.Bip01_L_Finger${f}${j||''}`)],
    makehuman:['left',rig('wristL',(f,j)=>`finger${f+1}-${j+1}L`)],
    character_creator:['right',rig('CC_Base_R_Hand',(f,j)=>`CC_Base_R_${C[f]}${j+1}`)],
    daz:['left',rig('lHand',(f,j)=>`l${C[f]}${j+1}`)],
    maya:['right',rig('R_wrist_jnt',(f,j)=>`R_${F[f]}_0${j+1}_jnt`)],
    smplx:['left',rig('left_wrist',(f,j)=>`left_${F[f]}${j+1}`)],
    numbered:['right',rig('mixamorigRightHand_028',(f,j)=>`mixamorigRightHand${f===2?'Middle':C[f]}${j+1}_0${30+4*f+j}`)],
    webxr:['left',rig('left_wrist',(f,j)=>`left_${F[f]}${f?'-finger':''}-${['metacarpal','phalanx-proximal','phalanx-intermediate','phalanx-distal','tip'][j]}`,{joints:5})]
  }
  for(const [name,[side,skeleton]] of Object.entries(rigs)){
    const r=readRig(skeleton,side);assert(r,name);assert.equal(r.chains.length,5,name);assert(r.chains.every(c=>c.length===3),name);assert.equal(r.which.join(),'0,1,2,3,4');assert.match(r.hand.name,/hand|wrist/i,name)
    if(name==='webxr')assert.match(r.chains[1][0].name,/proximal/)
    if(name!=='biped')assert.equal(readRig(skeleton,side==='left'?'right':'left'),null,name)
  }
  const cartoon=readRig(rig('Hand_L',(f,j)=>`${C[f]}${j+1}_L`,{fingers:4,joints:2}),'left');assert.equal(cartoon.chains.length,4);assert.deepEqual(cartoon.which,[0,1,2,3])
  assert.equal(readRig(rig('foot_l',(f,j)=>`toe_${F[f]}_${j}_l`),'left'),null);assert.equal(readRig(rig('Hand_L',(f,j)=>`bone_${f}_${j}`),'left'),null)
})
