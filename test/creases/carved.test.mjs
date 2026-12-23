import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {addCreases,describeHand,findCarved} from '../../src/creases/index.js'
import {carvedField,carvedAtJoints,carvedFlexion,carvedAsk,ASK} from '../../src/creases/carved.js'
import {jointGLSL,STYLES} from '../../src/creases/joints.js'
import {bind,mesh,shader,fakeWhorl} from './fixture.mjs'

// A sheet of points at(u, v) -> [x, y, z] (mm) over a grid, two triangles
// a cell, facing along at's u by v.
function sheet(us,vs,at,{flip=false,wrap=false}={}){
  const n=us.length,m=vs.length,pos=new Float32Array(3*n*m),index=[]
  us.forEach((u,i)=>vs.forEach((v,j)=>pos.set(at(u,v),3*(i*m+j))))
  const id=(i,j)=>(i%n)*m+j
  for(let i=0;i<(wrap?n:n-1);i++)for(let j=0;j<m-1;j++){
    const a=id(i,j),b=id(i+1,j),c=id(i,j+1),d=id(i+1,j+1)
    if(flip)index.push(a,c,b,b,c,d);else index.push(a,b,c,b,d,c)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(pos,3))
  g.setIndex(index)
  return g
}
const steps=(a,b,h)=>Array.from({length:Math.round((b-a)/h)+1},(_,i)=>a+i*h)
// A sculpted crease: a narrow valley this deep (mm) along a line.
const groove=(d,depth=.2,width=.35)=>depth*Math.exp(-d*d/(2*width*width))
const middles=found=>Array.from({length:found.depth.length},(_,k)=>{
  const L=found.segments.subarray(6*k,6*k+6)
  return {x:.5*(L[0]+L[3]),y:.5*(L[1]+L[4]),z:.5*(L[2]+L[5]),len:Math.hypot(L[3]-L[0],L[4]-L[1],L[5]-L[2]),depth:found.depth[k]}
})
const total=list=>list.reduce((s,p)=>s+p.len,0)

// A palm's hollow, 40 mm across, with a groove along x = 5 or without.
const hollow=(h,cut)=>sheet(steps(-20,20,h),steps(-20,20,h),(x,y)=>[x,y,(x*x+y*y)/120-(cut?groove(x-5):0)])

test('finds a carved groove and not the shape around it',()=>{
  const found=findCarved(hollow(.4,true),{unitsPerMM:1})
  assert.ok(Math.abs(found.spacing-.4)<.1,`spacing ${found.spacing}`)
  const at=middles(found),on=at.filter(p=>Math.abs(p.x-5)<.3)
  assert.ok(total(on)>30,`${total(on).toFixed(1)} mm of 40 traced along the groove`)
  assert.ok(total(on)>.95*total(at),`${(total(at)-total(on)).toFixed(1)} mm traced off it`)
  // About half the groove's depth survives the measure.
  const deep=on.reduce((s,p)=>s+p.depth*p.len,0)/total(on)
  assert.ok(deep>.05&&deep<.2,`depth ${deep}`)
  assert.ok(found.length>25)
  // The hollow alone carries nothing.
  assert.equal(findCarved(hollow(.4,false),{unitsPerMM:1}).depth.length,0)
})

test('finds a crease round a finger and nothing on a plain one',()=>{
  // A digit 9 mm in radius, 40 mm long, a groove round it halfway.
  const ring=cut=>sheet(steps(0,2*Math.PI-.04,.04),steps(0,40,.4),(a,z)=>{
    const r=9-(cut?groove(z-20):0)
    return [r*Math.cos(a),r*Math.sin(a),z]
  },{wrap:true})
  const found=findCarved(ring(true),{unitsPerMM:1}),at=middles(found)
  const on=at.filter(p=>Math.abs(p.z-20)<.3)
  assert.ok(total(on)>.9*2*Math.PI*9,`${total(on).toFixed(1)} mm round the finger`)
  assert.ok(total(on)>.95*total(at))
  assert.equal(findCarved(ring(false),{unitsPerMM:1}).depth.length,0)
  // Seen from a joint there: as much on its folding side as on its back,
  // and none of it counts at a joint whose axis runs along the line.
  const joint={at:[0,0,20],axis:[0,0,1],up:[1,0,0],radius:9,range:4}
  const [round,along]=carvedAtJoints(found,[joint,{...joint,axis:[1,0,0],up:[0,0,1]}],(x,y,z)=>[x,y,z])
  assert.ok(round.front>12&&Math.abs(round.front-round.back)<.2*round.front,JSON.stringify(round))
  assert.equal(along.front+along.back,0)
  // The line on its folding side is a flexion crease; none at a wrist.
  const id=(x,y,z)=>[x,y,z],flex=carvedFlexion(found,[joint],id)
  const marked=[...flex.keys()].filter(k=>flex[k])
  assert.ok(marked.length>10)
  assert.ok(marked.every(k=>found.segments[6*k]+found.segments[6*k+3]>=0))
  assert.ok(carvedFlexion(found,[{...joint,style:'wrist'}],id).every(v=>v===0))
})

test('a mesh too coarse to carry a narrow groove is taken to carry none',()=>{
  const g=sheet(steps(-20,20,1.5),steps(-20,20,1.5),(x,y)=>[x,y,-groove(x,.5,.8)])
  const found=findCarved(g,{unitsPerMM:1})
  assert.equal(found.depth.length,0)
  assert.ok(Math.abs(found.spacing-1.5)<.3)
})

test('reads mesh units, leaves vertices out on request and leaves the geometry alone',()=>{
  const g=hollow(.4,true),pos=g.attributes.position
  // The same groove in metres.
  const metres=g.clone();metres.scale(.001,.001,.001)
  const a=findCarved(g,{unitsPerMM:1}),b=findCarved(metres,{unitsPerMM:.001})
  assert.ok(Math.abs(a.length-b.length)<.02*a.length,`${a.length} and ${b.length}`)
  // Only the lower half.
  const half=findCarved(g,{unitsPerMM:1,include:i=>pos.getY(i)<0})
  assert.ok(middles(half).every(p=>p.y<.5))
  assert.ok(half.length>.35*a.length&&half.length<.6*a.length)
  assert.deepEqual(Object.keys(g.attributes),['position'])
})

test('the field says how far each vertex lies from a line and how deep it is',()=>{
  const g=hollow(.4,true),pos=g.attributes.position
  const found=findCarved(g,{unitsPerMM:1}),{field,bend}=carvedField(g,found,{unitsPerMM:1})
  assert.equal(field.length,2*pos.count)
  // No normals on this geometry, so nothing to bend.
  assert.equal(bend,null)
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),d=field[2*i],k=field[2*i+1]
    if(Math.abs(y)>16)continue
    if(Math.abs(x-5)<.05){assert.ok(d<.15,`${d} at the groove`);assert.ok(k>.05&&k<.2,`depth ${k}`)}
    else if(Math.abs(x-5)>3.2){assert.equal(d,3);assert.equal(k,0)}
    else if(Math.abs(x-5)<2.5)assert.ok(Math.abs(d-Math.abs(x-5))<.15,`${d} at ${x-5} from it`)
  }
  // Left-out vertices are left at reach.
  const some=carvedField(g,found,{unitsPerMM:1,include:i=>pos.getY(i)<0}).field
  for(let i=0;i<pos.count;i++)if(pos.getY(i)>0){assert.equal(some[2*i],3);assert.equal(some[2*i+1],0)}
})

test('a fine wrinkle asks for no parting, a lesser line for some, a main line for all of it',()=>{
  assert.equal(carvedAsk(.02),0)
  assert.equal(carvedAsk(ASK[0]),0)
  const lesser=carvedAsk(.04)
  assert.ok(lesser>.1&&lesser<.5,`${lesser}`)
  assert.equal(carvedAsk(ASK[1]),1)
  assert.equal(carvedAsk(.15),1)
})

test('a parting fades out toward the ends of its line',()=>{
  // A groove from y = -10 to 10, its depth easing in over a millimetre at each end.
  const g=sheet(steps(-20,20,.4),steps(-20,20,.4),(x,y)=>[x,y,(x*x+y*y)/120-groove(x-5)*Math.min(1,Math.max(0,10-Math.abs(y)))])
  const pos=g.attributes.position,{field}=carvedField(g,findCarved(g,{unitsPerMM:1}),{unitsPerMM:1})
  const at=(x,y)=>{let best=0,b=Infinity;for(let i=0;i<pos.count;i++){const d=Math.hypot(pos.getX(i)-x,pos.getY(i)-y);if(d<b){b=d;best=i}}return field[2*best+1]}
  const middle=at(5,0),end=at(5,8.6)
  assert.ok(middle>.05,`${middle}`)
  assert.ok(end<.6*middle,`${end} a millimetre and a half from the end, ${middle} in the middle`)
})

test('where a fine line crosses a main one, the main one keeps its parting',()=>{
  // A main line along x = 5 and a lesser one along y = 0, right through it,
  // on a flat sheet. Beside the crossing the lesser line is the nearer.
  const g=sheet(steps(-10,10,.4),steps(-10,10,.4),(x,y)=>[x,y,0]),pos=g.attributes.position
  // Lines as findCarved gives them: pieces under a millimetre long.
  const lines=(...all)=>{
    const segments=[],depth=[]
    for(const [a,b,d] of all)for(let k=0;k<40;k++){
      const p=t=>a.map((v,c)=>v+(b[c]-v)*t)
      segments.push(...p(k/40),...p((k+1)/40));depth.push(d)
    }
    return {segments:Float32Array.from(segments),depth:Float32Array.from(depth),taper:new Float32Array(depth.length).fill(1)}
  }
  const found=lines([[5,-10,0],[5,10,0],.1],[[-10,0,0],[10,0,0],.035])
  const {field}=carvedField(g,found,{unitsPerMM:1})
  let n=0
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i)
    if(Math.abs(y)<.05&&Math.abs(x-5)<.5){n++;assert.ok(Math.abs(field[2*i+1]-.1)<1e-6,`${field[2*i+1]} at ${x}`);assert.ok(Math.abs(field[2*i]-Math.abs(x-5))<1e-5)}
    // Far from the main line, the lesser one is all there is.
    if(Math.abs(y)<.05&&Math.abs(x-5)>4){assert.ok(Math.abs(field[2*i+1]-.035)<1e-6);assert.ok(field[2*i]<1e-5)}
  }
  assert.ok(n>=2)
  // A digit's flexion crease asks as a deep line, however shallow it was cut.
  const flexed={...lines([[-10,0,0],[10,0,0],.03]),flexion:new Uint8Array(40).fill(1)},{field:fold}=carvedField(g,flexed,{unitsPerMM:1})
  for(let i=0;i<pos.count;i++)if(Math.abs(pos.getY(i))<.05)assert.ok(Math.abs(fold[2*i+1]-2*ASK[1])<1e-6)
  // A fine wrinkle (too shallow to part ridges) is not in the field at all.
  const {field:only}=carvedField(g,lines([[5,-10,0],[5,10,0],.1],[[-10,0,0],[10,0,0],.02]),{unitsPerMM:1})
  for(let i=0;i<pos.count;i++)if(Math.abs(pos.getX(i)-5)>4&&Math.abs(pos.getY(i))<.05)assert.equal(only[2*i+1],0)
})

test('the bend turns the normal to the skin without the groove, on the side the palm faces',()=>{
  const g=hollow(.4,true);g.computeVertexNormals()
  const pos=g.attributes.position,nor=g.attributes.normal,found=findCarved(g,{unitsPerMM:1})
  const {bend}=carvedField(g,found,{unitsPerMM:1,face:[0,0,1]})
  let before=0,after=0
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i)
    if(Math.abs(y)>16)continue
    const n=[nor.getX(i),nor.getY(i),nor.getZ(i)],b=[bend[3*i],bend[3*i+1],bend[3*i+2]]
    if(Math.abs(x-5)>3.2){assert.deepEqual(b,[0,0,0]);continue}
    if(Math.abs(x-5)>1)continue
    // The hollow's own normal, and how far from it the normal turns.
    const bowl=new T.Vector3(-x/60,-y/60,1).normalize(),angle=v=>new T.Vector3(...v).normalize().angleTo(bowl)*180/Math.PI
    before=Math.max(before,angle(n));after=Math.max(after,angle(n.map((v,k)=>v+b[k])))
  }
  assert.ok(before>10,`the groove turns the normal ${before} degrees`)
  assert.ok(after<3,`${after} degrees after the bend`)
  // The back of a hand is left alone.
  const {bend:back}=carvedField(g,found,{unitsPerMM:1,face:[0,0,-1]})
  assert.ok(back.every(v=>v===0))
})

// A palm in the demo hand's frame, every half millimetre, with or without
// three carved folds in it: a sculpted palm, without the rest of the hand.
const hand=describeHand(mesh(),bind())
function palmSheet(cut){
  const {wrist,across,forward,normal,width,length,offset}=hand.palm
  const lines=[[[-38,60],[38,62]],[[-38,46],[30,34]],[[24,16],[2,70]]].map(l=>l.map(([x,y])=>[x*width+offset,y*length]))
  const near=(u,v)=>Math.min(...lines.map(([[ax,ay],[bx,by]])=>{
    const ux=bx-ax,uy=by-ay,t=Math.min(1,Math.max(0,((u-ax)*ux+(v-ay)*uy)/(ux*ux+uy*uy)))
    return Math.hypot(u-ax-t*ux,v-ay-t*uy)
  }))
  const at=(u,v)=>{
    const w=cut?-groove(near(u,v)):0
    return [0,1,2].map(k=>wrist[k]+across[k]*u+forward[k]*v+normal[k]*w)
  }
  const a=new T.Vector3(...across),f=new T.Vector3(...forward)
  const flip=a.cross(f).dot(new T.Vector3(...normal))<0
  return new T.Mesh(sheet(steps(offset-45*width,offset+45*width,.5),steps(-5*length,85*length,.5),at,{flip}),new T.MeshPhysicalMaterial())
}
const compile=m=>{const s=shader();m.material.onBeforeCompile(s,null);return s}

test('a palm with carved folds gets no folds drawn, only a parting along its own',()=>{
  const m=palmSheet(true),whorl=fakeWhorl(m,{contract:5})
  const creases=addCreases(m,{whorl,hand,joints:false})
  assert.ok(creases.carved,'found the carved folds')
  assert.ok(creases.carved.palm>150&&creases.carved.palmFolds,JSON.stringify(creases.carved))
  assert.equal(creases.layer,null)
  assert.deepEqual(whorl.calls,[null])
  const carve=m.geometry.attributes.creaseCarve
  assert.equal(carve.itemSize,2)
  let on=0
  for(let i=0;i<carve.count;i++)if(carve.getX(i)<.3&&carve.getY(i)>.05)on++
  assert.ok(on>400,`${on} vertices on a carved fold`)
  const s=compile(m)
  assert.ok(s.vertexShader.includes('attribute vec2 creaseCarve'))
  assert.ok(s.fragmentShader.includes('creaseCarvedAsk(creaseCD'))
  // The ask follows the depth as drawn.
  assert.ok(s.fragmentShader.includes('vCreaseCarve.y*creaseCarvedDepth'))
  // A carved fold asks for a parting and nothing else: no tone at rest.
  assert.equal(s.uniforms.creaseTone.value,0)
  // Drawn at half its depth by default, through the normal, before skinning.
  assert.equal(creases.carvedDepth,.5)
  assert.equal(m.geometry.attributes.creaseSoft.itemSize,3)
  const bent=s.vertexShader.indexOf('objectNormal=normalize(objectNormal+creaseCarved*(1.-creaseCarvedDepth)*creaseSoft)')
  assert.ok(bent>s.vertexShader.indexOf('#include <beginnormal_vertex>')&&bent<s.vertexShader.indexOf('#include <skinnormal_vertex>'))
  creases.carvedDepth=1
  assert.equal(s.uniforms.creaseCarvedDepth.value,1)
  assert.throws(()=>{creases.carvedDepth=1.5},RangeError)
  creases.dispose()
  assert.ok(!m.geometry.hasAttribute('creaseCarve'))
  assert.ok(!m.geometry.hasAttribute('creaseSoft'))
  assert.equal(s.uniforms.creaseCarved.value,0)
  assert.throws(()=>addCreases(palmSheet(true),{hand,joints:false,carvedDepth:-.1}),RangeError)
})

test('carved: false draws folds as before, and a smooth palm is left to them',()=>{
  const m=palmSheet(true)
  const off=addCreases(m,{hand,joints:false,carved:false,size:256})
  assert.equal(off.carved,null)
  assert.ok(off.layer?.height,'folds drawn')
  assert.ok(!m.geometry.hasAttribute('creaseCarve'))
  off.dispose()
  const smooth=palmSheet(false)
  for(const carved of ['auto',true]){
    const c=addCreases(smooth,{hand,joints:false,carved,size:256})
    assert.equal(c.carved,null,carved)
    assert.ok(c.layer?.height)
    assert.ok(!smooth.geometry.hasAttribute('creaseCarve'))
    c.dispose()
  }
  assert.throws(()=>addCreases(smooth,{hand,carved:'yes'}),TypeError)
})

test('the demo hand, too coarse to carry creases, binds as it always has',()=>{
  const m=mesh(),creases=addCreases(m,{...bind(),size:256})
  assert.equal(creases.carved,null)
  assert.ok(!m.geometry.hasAttribute('creaseCarve'))
  assert.ok(creases.joints.every(j=>!j.carved))
  assert.ok(!compile(m).fragmentShader.includes('creaseCarvedAsk'))
  creases.dispose()
})

test('the ridged skin of a palm ends at the first wrist crease',()=>{
  // Past the line nearest the palm the ridges are asked away; before it
  // they sink into it. No other style ends the ridged skin.
  assert.deepEqual(STYLES.wrist.end,[0,1.4])
  const ends=name=>+jointGLSL([STYLES[name]],1).match(/lineEnd\[1\]=float\[1\]\(([\d.]+)\)/)[1]
  assert.ok(jointGLSL([STYLES.wrist],1).includes('if(n==0&&lineEnd[which]>0.){float y=clamp(s/lineEnd[which]/size,0.,1.);part=max(part,min(1.,1.5*w)*(1.-y*y)*(1.-y*y));}'))
  assert.equal(ends('wrist'),1.4)
  for(const name of ['tip','middle','base','thumb','toe','ball'])assert.equal(ends(name),0,name)
})
