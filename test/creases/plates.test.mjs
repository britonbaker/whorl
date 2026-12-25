// Nail plates that are pieces of their own get no creases (src/creases/plates.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,BufferAttribute,BufferGeometry,CylinderGeometry,Mesh,MeshPhysicalMaterial,PlaneGeometry,TorusGeometry} from 'three'
import {addCreases,describeHand} from '../../src/creases/index.js'
import {checkOptions} from '../../src/options.js'
import {landmarks,sheet} from '../ridges/fixture.mjs'
import {hand,bind,mesh,shader,fakeWhorl} from './fixture.mjs'
import {chains} from './hand.js'

const compile=m=>{const s=shader();m.material.onBeforeCompile(s,null);return s}
const alone={...bind(),layer:null}
// The search itself, loaded by the tests that ask it directly, so that the others run against a package without it too.
const search=async()=>(await import('../../src/creases/plates.js')).findPlates
// The fixture hand with loose pieces after its own vertices: none of their points is joined to the skin.
function withPieces(...pieces){
  const g=hand().geometry,first=g.attributes.position.count,position=[...g.attributes.position.array],normal=[...g.attributes.normal.array],index=[...g.index.array]
  for(const p of pieces){
    const from=position.length/3
    position.push(...p.attributes.position.array);normal.push(...p.attributes.normal.array);index.push(...Array.from(p.index.array,i=>i+from))
  }
  const out=new BufferGeometry()
  out.setAttribute('position',new BufferAttribute(new Float32Array(position),3))
  out.setAttribute('normal',new BufferAttribute(new Float32Array(normal),3))
  out.setIndex(index)
  return {mesh:new Mesh(out,new MeshPhysicalMaterial()),first,own:Array.from({length:position.length/3-first},(_,k)=>first+k)}
}
// A piece made along Y, laid along a digit's last segment, with its middle so many millimeters (at) past the last
// joint. The palm faces +Z, so what is at -Z lies on the back of the digit.
function along(piece,digit,at){
  const [,,joint,tip]=chains[digit].joints,run=[tip[0]-joint[0],tip[1]-joint[1]],length=Math.hypot(...run)
  return piece.rotateZ(-Math.atan2(run[0],run[1])).translate(joint[0]+at*run[0]/length,joint[1]+at*run[1]/length,joint[2])
}
// A curved sheet on the back of the index finger, a millimeter off the skin, lying over the last joint: from 3 mm
// before it to 11 mm past it.
const plate=()=>along(new CylinderGeometry(9.6,9.6,14,12,4,true,Math.PI-.7,1.4),1,4)
// The vertex shader's rule for whether a joint crease can reach a vertex, before its weight is asked: within the
// joint's range along the digit and 1.75 radii of its line.
const RULE='vCreaseJointW=max(vCreaseJointW,step(abs(v),creaseJointAxis[i].w)*step(length(q-v*axis),1.75*creaseJointAt[i].w));'
function reached(creases,geometry,i){
  const {palm,unitsPerMM}=creases.hand,p=geometry.attributes.position
  const q=[p.getX(i),p.getY(i),p.getZ(i)].map((v,k)=>(v-palm.wrist[k])/unitsPerMM)
  const at=[palm.across,palm.forward,palm.normal].map(axis=>q[0]*axis[0]+q[1]*axis[1]+q[2]*axis[2])
  return creases.joints.some(j=>{
    const d=at.map((v,k)=>v-j.at[k]),v=d[0]*j.axis[0]+d[1]*j.axis[1]+d[2]*j.axis[2]
    return Math.abs(v)<=j.range&&Math.hypot(...d.map((x,k)=>x-v*j.axis[k]))<=1.75*j.radius
  })
}
// FNV-1a over the bytes of an attribute's array.
const fnv=a=>{const b=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let h=2166136261;for(let i=0;i<b.length;i++)h=Math.imul(h^b[i],16777619);return (h>>>0).toString(16).padStart(8,'0')}

test('a nail plate lying over a finger joint gets no creases',()=>{
  const {mesh:m,first,own}=withPieces(plate()),g=m.geometry
  const creases=addCreases(m,alone),rest=g.attributes.creaseRest
  // The plate lies where a joint's creases are drawn.
  const over=own.filter(i=>reached(creases,g,i))
  assert.ok(over.length>=own.length/4,`${over.length} of ${own.length} plate vertices lie in reach of a joint crease`)
  // Only a weight below zero keeps the joint creases off a vertex. It keeps the palm lines off as well.
  const v=compile(m).vertexShader
  assert.ok(v.includes(RULE)&&v.includes('vCreaseJointW*=step(0.,creaseRest.w);')&&v.includes('max(0.,creaseRest.w));'))
  for(const i of own)assert.ok(rest.getW(i)<0,`plate vertex ${i} has weight ${rest.getW(i)}`)
  assert.deepEqual(creases.plates,[own])
  // The skin is as it is on the hand without the plate, and so are the joints: nothing is measured off a nail.
  const bare=mesh(),plain=addCreases(bare,alone),was=bare.geometry.attributes.creaseRest
  for(let i=0;i<first;i++)assert.equal(rest.getW(i),was.getW(i))
  assert.deepEqual(creases.joints,plain.joints)
  assert.deepEqual(plain.plates,[])
  creases.dispose();plain.dispose()
})

test('five plates, each a closed slab, are found one by one',()=>{
  // On the back of every digit, thumb included. A slab is six faces that share their corners only by position.
  const slabs=chains.map((c,d)=>along(new BoxGeometry(11,13,.8).translate(0,0,-c.radii[2]/1.1-1.5),d,8))
  const {mesh:m,first,own}=withPieces(...slabs),creases=addCreases(m,alone),rest=m.geometry.attributes.creaseRest
  assert.deepEqual(creases.plates,[0,1,2,3,4].map(d=>own.slice(24*d,24*d+24)))
  for(let i=0;i<rest.count;i++)assert.equal(rest.getW(i)<0,i>=first)
  creases.dispose()
  // A plate meshed finer than the whole hand is a plate all the same: size in points decides nothing.
  const fine=withPieces(along(new PlaneGeometry(10,12,100,100).rotateY(Math.PI).translate(0,0,-chains[1].radii[2]/1.1-1.5),1,8))
  assert.ok(fine.own.length>fine.first)
  const dense=addCreases(fine.mesh,alone)
  assert.deepEqual(dense.plates,[fine.own])
  dense.dispose()
})

test('the plate is found from the hand a whorl handle describes, and from landmarks without tips',async()=>{
  const {mesh:m,own}=withPieces(plate()),g=m.geometry,whorl=fakeWhorl(m,{contract:5}),findPlates=await search()
  whorl.hand=describeHand(m,bind())
  const creases=addCreases(m,{whorl,layer:null}),rest=g.attributes.creaseRest
  assert.deepEqual(creases.plates,[own])
  for(const i of own)assert.ok(rest.getW(i)<0)
  creases.dispose()
  // A skeleton gives three joints for each finger and no tip: the last segment is then taken as long as the one before it.
  const joints={...whorl.hand,landmarks:{...whorl.hand.landmarks,fingers:whorl.hand.landmarks.fingers.map(f=>f.slice(0,3))}}
  assert.deepEqual(findPlates(g,joints),[own])
  // The wrist is only where the counting starts: digits are enough.
  assert.deepEqual(findPlates(g,{unitsPerMM:1,landmarks:{fingers:whorl.hand.landmarks.fingers}}),[own])
  // No landmarks, nothing to judge a piece by. And a piece that include leaves out is not looked at.
  assert.deepEqual(findPlates(g,{unitsPerMM:1,palm:whorl.hand.palm}),[])
  assert.deepEqual(findPlates(g,whorl.hand,i=>!own.includes(i)),[])
})

test('without a fingertip the last segment runs on past the last joint',async()=>{
  // Joints from a skeleton: three to a finger. A flat nail from 9 mm past the index finger's last joint to 38 mm past it lies
  // within reach only if the segment runs outward from that joint.
  const findPlates=await search(),described=describeHand(mesh(),bind()),joints={...described,landmarks:{...described.landmarks,fingers:described.landmarks.fingers.map(f=>f.slice(0,3))}}
  const long=withPieces(along(new PlaneGeometry(11,29,4,12).rotateY(Math.PI).translate(0,0,-chains[1].radii[2]/1.1-1.5),1,23.5))
  assert.deepEqual(findPlates(long.mesh.geometry,joints),[long.own])
})

test('a mesh without an index, and a plate that shares a point with the skin',async()=>{
  const {mesh:m,first,own}=withPieces(plate()),g=m.geometry,findPlates=await search()
  // Without an index every triangle has three points of its own, joined only by where they lie. The plate's come last.
  const loose=new Mesh(g.toNonIndexed(),new MeshPhysicalMaterial()),all=loose.geometry.attributes.position.count,count=plate().index.count
  const last=Array.from({length:count},(_,k)=>all-count+k),creases=addCreases(loose,alone),rest=loose.geometry.attributes.creaseRest
  assert.deepEqual(creases.plates,[last])
  for(let i=0;i<all;i++)assert.equal(rest.getW(i)<0,i>=all-count)
  creases.dispose()
  // A plate with a point in the same place as a point of the skin is part of the skin's piece, and is not found. A
  // hundredth of a millimeter beside it, it is a piece of its own.
  const described=describeHand(m,bind()),p=g.attributes.position,gap=i=>Math.hypot(p.getX(i)-p.getX(own[0]),p.getY(i)-p.getY(own[0]),p.getZ(i)-p.getZ(own[0]))
  let near=0
  for(let i=1;i<first;i++)if(gap(i)<gap(near))near=i
  const [x,y,z]=[p.getX(near),p.getY(near),p.getZ(near)]
  p.setXYZ(own[0],x+.01,y,z)
  assert.deepEqual(findPlates(g,described),[own])
  p.setXYZ(own[0],x,y,z)
  assert.deepEqual(findPlates(g,described),[])
})

test('include and the search work together',()=>{
  // The forearm left out by include, the plate by the search: both end below zero, and nothing else does.
  const {mesh:m,first,own}=withPieces(plate()),p=m.geometry.attributes.position
  const creases=addCreases(m,{...alone,include:i=>p.getY(i)>-10}),rest=m.geometry.attributes.creaseRest
  assert.deepEqual(creases.plates,[own])
  let arm=0
  for(let i=0;i<rest.count;i++){assert.equal(rest.getW(i)<0,i>=first||p.getY(i)<=-10);if(i<first&&p.getY(i)<=-10)arm++}
  assert.ok(arm>100,`${arm} forearm vertices`)
  creases.dispose()
  // A plate that include leaves out already is not listed, and stays left out.
  const cut=withPieces(plate()),less=addCreases(cut.mesh,{...alone,include:i=>i<cut.first})
  assert.deepEqual(less.plates,[])
  for(const i of cut.own)assert.ok(cut.mesh.geometry.attributes.creaseRest.getW(i)<0)
  less.dispose()
})

test('plates: false leaves the plate as it was, with a weight that lets a joint crease through',()=>{
  const {mesh:m,own}=withPieces(plate()),g=m.geometry
  const creases=addCreases(m,{...alone,plates:false}),rest=g.attributes.creaseRest
  assert.deepEqual(creases.plates,[])
  for(const i of own)assert.equal(rest.getW(i),0)
  assert.ok(own.some(i=>reached(creases,g,i)))
  creases.dispose()
})

test('a groove in a nail plate is not followed as a sculpted crease',()=>{
  // A plate meshed finely enough to carry a groove, with one cut across it, 0.2 mm deep. The hand under it is too
  // coarse to carry any.
  const grooved=()=>{
    const g=new PlaneGeometry(10,12,100,100),p=g.attributes.position
    for(let i=0;i<p.count;i++)p.setZ(i,-.2*Math.exp(-(p.getY(i)**2)/.245))
    g.computeVertexNormals()
    return along(g.rotateY(Math.PI).translate(0,0,-chains[1].radii[2]/1.1-1.5),1,8)
  }
  const {mesh:m,own}=withPieces(grooved()),creases=addCreases(m,{...alone,carved:true})
  assert.deepEqual(creases.plates,[own])
  assert.equal(creases.carved,null)
  assert.ok(!m.geometry.hasAttribute('creaseCarve')&&!m.geometry.hasAttribute('creaseSoft'))
  creases.dispose()
  // With plates: false the groove is found, and the plate's vertices carry it.
  const {mesh:off,own:same}=withPieces(grooved()),plain=addCreases(off,{...alone,carved:true,plates:false}),carve=off.geometry.attributes.creaseCarve
  assert.ok(plain.carved?.segments>0,JSON.stringify(plain.carved))
  assert.ok(same.filter(i=>carve.getY(i)>0).length>1000)
  plain.dispose()
})

test('plates can be a function that names the vertices of a nail',()=>{
  // On the mesh with the plate, in place of the search.
  const {mesh:m,own}=withPieces(plate()),half=own.filter((_,k)=>k%2===0)
  const some=addCreases(m,{...alone,plates:i=>half.includes(i)}),rest=m.geometry.attributes.creaseRest
  assert.deepEqual(some.plates,[half])
  for(const i of own)assert.equal(rest.getW(i)<0,half.includes(i))
  some.dispose()
  // On a hand in one piece: a patch on the back of the index fingertip, as a nail modeled into the skin would be.
  const one=mesh(),p=one.geometry.attributes.position,[,,joint,tip]=chains[1].joints,mid=[0,1].map(k=>.5*(joint[k]+tip[k]))
  const nail=i=>p.getZ(i)<-5&&Math.hypot(p.getX(i)-mid[0],p.getY(i)-mid[1])<5.5,named=[]
  for(let i=0;i<p.count;i++)if(nail(i))named.push(i)
  assert.ok(named.length>10,`${named.length} vertices named`)
  const creases=addCreases(one,{...alone,plates:nail}),bare=mesh(),plain=addCreases(bare,alone)
  const got=one.geometry.attributes.creaseRest,was=bare.geometry.attributes.creaseRest
  assert.deepEqual(creases.plates,[named])
  for(let i=0;i<p.count;i++)if(nail(i))assert.ok(got.getW(i)<0);else assert.equal(got.getW(i),was.getW(i))
  // Naming nothing changes nothing.
  const none=mesh(),empty=addCreases(none,{...alone,plates:()=>false})
  assert.deepEqual(empty.plates,[])
  assert.deepEqual(none.geometry.attributes.creaseRest.array,was.array)
  creases.dispose();plain.dispose();empty.dispose()
  for(const bad of ['auto',1,null,[]])assert.throws(()=>addCreases(mesh(),{...alone,plates:bad}),TypeError)
})

test('a hand in one piece is left exactly as it was',()=>{
  // The sheet hand: its attribute was hashed before the package looked for plates.
  const flat=new Mesh(sheet(),new MeshPhysicalMaterial()),a=addCreases(flat,{side:'left',unitsPerMM:1,landmarks,layer:null})
  assert.equal(fnv(flat.geometry.attributes.creaseRest.array),'fb21785a')
  a.dispose()
  // The fixture hand, as a mesh and skinned: attribute, joints and shader are those of plates: false, which does not look.
  for(const skinned of [false,true]){
    const m=mesh({skinned}),off=mesh({skinned}),b=addCreases(m,alone),c=addCreases(off,{...alone,plates:false})
    assert.deepEqual(m.geometry.attributes.creaseRest.array,off.geometry.attributes.creaseRest.array)
    for(let i=0;i<m.geometry.attributes.creaseRest.count;i++)assert.ok(m.geometry.attributes.creaseRest.getW(i)>=0)
    assert.deepEqual(b.joints,c.joints)
    const s=compile(m),t=compile(off)
    assert.equal(s.vertexShader,t.vertexShader);assert.equal(s.fragmentShader,t.fragmentShader)
    b.dispose();c.dispose()
  }
})

test('other loose pieces stay skin',async()=>{
  const [knuckle,joint]=chains[1].joints,tip=chains[1].joints[3],findPlates=await search()
  const pieces=()=>({
    // The middle finger's last segment as a closed piece of its own. Its end caps share their rims with its wall only
    // by position, and on its own each cap would be a flat sheet at a fingertip.
    segment:along(new CylinderGeometry(10,9.4,24,12,2,false),2,13),
    // A ring at the root of the index finger: thin and flat, but nowhere near the end of a digit.
    ring:new TorusGeometry(12,1.2,6,20).rotateX(Math.PI/2).translate(.5*(knuckle[0]+joint[0]),.5*(knuckle[1]+joint[1]),0),
    // A flat patch on the back of the hand, and a sleeve round the forearm.
    patch:new PlaneGeometry(16,16,3,3).rotateY(Math.PI).translate(0,45,-16),
    sleeve:new CylinderGeometry(31,31,40,20,2,true).translate(0,-45,-3),
    // A shell round the back half of the little fingertip: a sheet, but it wraps too far to be flat.
    shell:along(new CylinderGeometry(9,9,18,12,3,true,Math.PI/2,Math.PI),4,9),
    // A bead on the back of the ring fingertip: small enough, but as thick as it is wide.
    bead:along(new BoxGeometry(3.4,3.4,3.4).translate(0,0,-11),3,12),
    // A stray triangle at the index fingertip: flat, but far too small for a nail.
    crumb:new BufferGeometry().setAttribute('position',new BufferAttribute(new Float32Array([0,0,0,1.5,0,0,0,1.5,0].map((v,k)=>v+[tip[0],tip[1]-6,-10][k%3])),3))
      .setAttribute('normal',new BufferAttribute(new Float32Array([0,0,-1,0,0,-1,0,0,-1]),3)).setIndex([0,2,1])
  })
  // All of them on one hand: none is taken, and the mesh is as with plates: false.
  const {mesh:m,own}=withPieces(...Object.values(pieces())),{mesh:off}=withPieces(...Object.values(pieces()))
  const creases=addCreases(m,alone),plain=addCreases(off,{...alone,plates:false}),rest=m.geometry.attributes.creaseRest
  assert.deepEqual(creases.plates,[])
  for(const i of own)assert.ok(rest.getW(i)>=0)
  assert.deepEqual(rest.array,off.geometry.attributes.creaseRest.array)
  assert.deepEqual(creases.joints,plain.joints)
  creases.dispose();plain.dispose()
  // Each on its own beside a plate: the plate is taken and the piece is not.
  const count=plate().attributes.position.count
  for(const [name,piece] of Object.entries(pieces())){
    const {mesh:both,own:added}=withPieces(plate(),piece)
    assert.deepEqual(findPlates(both.geometry,describeHand(both,bind())),[added.slice(0,count)],name)
  }
})

test('how long, how curved, how thick and how narrow a nail may be',async()=>{
  const findPlates=await search(),described=describeHand(mesh(),bind()),[,,joint,tip]=chains[1].joints,length=Math.hypot(tip[0]-joint[0],tip[1]-joint[1],tip[2]-joint[2]),back=-chains[1].radii[2]/1.1-1.5
  const taken=piece=>findPlates(withPieces(piece).mesh.geometry,described).length===1
  assert.equal(Math.round(length),23)
  // A flat nail on the back of the index finger, whose last segment is 23 mm long: from 9 mm past the last joint to
  // so far past the fingertip.
  const flat=past=>along(new PlaneGeometry(11,length+past-9,4,12).rotateY(Math.PI).translate(0,0,back),1,(9+length+past)/2)
  assert.ok(taken(flat(20))&&!taken(flat(22)))
  // A curved one, wrapping so many degrees round the finger.
  const curved=degrees=>along(new CylinderGeometry(9.6,9.6,14,16,4,true,Math.PI-degrees*Math.PI/360,degrees*Math.PI/180),1,12)
  assert.ok(taken(curved(120))&&!taken(curved(140)))
  // A closed one, so many millimeters wide and thick: no thicker than 3 mm, and then a good deal wider than thick.
  const slab=(wide,thick)=>along(new BoxGeometry(wide,13,thick).translate(0,0,back-thick/2),1,12)
  assert.ok(taken(slab(11,3))&&!taken(slab(11,4)))
  assert.ok(taken(slab(7,3))&&!taken(slab(5,3)))
  // A flat one a fifth as wide as the segment is long is wide enough. A seventh is not.
  const narrow=wide=>along(new PlaneGeometry(wide,12,4,6).rotateY(Math.PI).translate(0,0,back),1,12)
  assert.ok(taken(narrow(length/5))&&!taken(narrow(length/7)))
})

test('addWhorl takes the option under creases',()=>{
  checkOptions({creases:{plates:false}});checkOptions({creases:{plates:i=>i>9}})
  assert.throws(()=>checkOptions({plates:false}),/creases: \{plates\}/)
})
