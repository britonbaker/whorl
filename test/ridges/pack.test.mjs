import test from 'node:test'
import assert from 'node:assert/strict'
import {prepare,packPalm,palmTile,readLayer} from '../../src/ridges/pack.js'
import {BufferAttribute} from 'three'
import {LEAN,palmField,PALM_CELLS,PALM_BOX,findEndings,endingAt,settle} from '../../src/ridges/pads.js'
import {fitHand,fromTips} from '../../src/ridges/index.js'
import {landmarks,sheet,hash,groove} from './fixture.mjs'

const fit=(side,resolution=1)=>{
  const {profile,digits}=fitHand(sheet(),fromTips(landmarks,side),1)
  return {side,profile,digits,resolution}
}
const right=prepare(fit('right'))
const TAU=2*Math.PI

test('the print closes just under the nail, as far back as each fingertip goes',()=>{
  // An end for the middle finger: a row of points round it, `deep` mm from the finger's line to the nail.
  const marks=fromTips(landmarks,'right'),lean=deep=>{
    const g=sheet(),[dip,end]=marks.fingers[2].slice(-2),axis=end.clone().sub(dip).normalize(),up=marks.normal,p=[...g.attributes.position.array],n=[...g.attributes.normal.array]
    for(let i=0;deep&&i<=90;i++){const a=i/90*Math.PI/2,at=end.clone().addScaledVector(axis,4*Math.cos(a)).addScaledVector(up,-deep*Math.sin(a)),out=axis.clone().multiplyScalar(Math.cos(a)).addScaledVector(up,-Math.sin(a));p.push(...at);n.push(...out)}
    g.setAttribute('position',new BufferAttribute(new Float32Array(p),3));g.setAttribute('normal',new BufferAttribute(new Float32Array(n),3))
    return fitHand(g,marks,1).digits.map(d=>d.lean)
  }
  const flat=lean(0),near=lean(7),far=lean(10)
  assert.deepEqual(flat,Array(5).fill(LEAN),'nothing to go by: the usual')
  assert.ok(near[2]>LEAN&&far[2]>near[2]+1,`${near[2]} then ${far[2]}`)
  for(const d of [0,1,3,4])assert.equal(far[d],LEAN)
})

test('no print on a nail that is part of the mesh, nor any lost where there is none',()=>{
  const marks=fromTips(landmarks,'right'),printed=nail=>{
    const g=sheet(),[dip,end]=marks.fingers[2].slice(-2),axis=end.clone().sub(dip).normalize(),up=marks.normal,p=[...g.attributes.position.array],n=[...g.attributes.normal.array],own=[]
    const add=(along,deep,out)=>{p.push(...end.clone().addScaledVector(axis,along).addScaledVector(up,-deep));n.push(...out.normalize());return p.length/3-1}
    // The round end of the finger, then a nail standing out behind it: its underside and its rim.
    const skin=Array.from({length:61},(_,i)=>{const a=i/60*Math.PI/3;return add(4*Math.cos(a),5*Math.sin(a),axis.clone().multiplyScalar(Math.cos(a)).addScaledVector(up,-Math.sin(a)))})
    if(nail)for(let i=0;i<=20;i++){own.push(add(1+i*.1,4.6,up.clone()));own.push(add(3,4.6+.03*i,axis.clone()))}
    g.setAttribute('position',new BufferAttribute(new Float32Array(p),3));g.setAttribute('normal',new BufferAttribute(new Float32Array(n),3))
    const has=new Set(fitHand(g,marks,1).samples.filter(s=>s[1]===2&&s[4]>.05).map(s=>s[0]))
    return [skin.filter(i=>has.has(i)).length,own.filter(i=>has.has(i)).length]
  }
  const [bare]=printed(false),[skin,nail]=printed(true)
  assert.equal(nail,0);assert.ok(bare>30&&skin>=bare-3,`${skin} of ${bare} points of skin`)
})

test('digits grown one at a time make the same hand, to the byte',()=>{
  const field=fit('right'),grown=field.digits.map(d=>structuredClone(prepare({...field,digits:[d],rows:2,alone:true})))
  assert.deepEqual(prepare({...field,grown}),right)
})

test('close-up sweat openings follow the relief through the worker and stay off the palm',()=>{
  const field=fit('right',2)
  const grown=field.digits.map(d=>structuredClone(prepare({...field,digits:[d],rows:2,alone:true})))
  const {packed,width,info}=prepare({...field,grown})
  const tile=width/3, high=tile*8/7
  let n=0
  for(const {slot,at,pixels} of grown){
    assert.ok(at.openings.length>info[slot].pores)
    for(const value of at.openings){
      const j=value>>>8
      const x=slot%3*tile+j%tile,y=Math.floor(slot/3)*high+Math.floor(j/tile)
      const k=4*(y*width+x)
      assert.equal(packed[k+1], value&255)
      assert.equal(packed[k],pixels[j])
      n++
    }
  }
  let visible=0
  for(let i=1;i<packed.length;i+=4)if(packed[i])visible++
  assert.equal(visible,n)
  assert.deepEqual(prepare(field).packed,packed)
})

test('maps are deterministic and differ between hands',()=>{
  // The first commit of this repository proved the digit tiles byte-identical
  // to the Humanoit papillary source. They have since changed only where
  // ridge endings are tapered, and since then where each ending is drawn
  // with its own exact field. The thumb's tile also reaches further down.
  // In 0.7.1 the ridges were spaced evenly and a loop's ridges nested.
  // The cap now carries its seam beyond the nail and the flow is
  // tighter at the centre of each loop and whorl. Lock this output.
  assert.equal(right.width,1680)
  assert.equal(right.height,1280)
  assert.equal(right.info.length,5)
  const again=prepare(fit('right')),left=prepare(fit('left'))
  assert.equal(hash(again.packed,again.width),hash(right.packed,right.width))
  assert.notEqual(hash(left.packed,left.width),hash(right.packed,right.width))
  assert.deepEqual(right.info.map(i=>i.family),['loop','loop','whorl','arch','loop'])
  assert.deepEqual(right.info.map(i=>i.signature),SNAPSHOT)
})
const SNAPSHOT=['2b337cd1','c7540f2c','a436456b','e5703e47','e66d0b14']

test('every digit carries ridge slopes at the expected pitch',()=>{
  const tile=right.width/3,th=tile*8/7
  for(let slot=0;slot<5;slot++){
    let up=0,down=0
    const x0=slot%3*tile+130,y0=Math.floor(slot/3)*th+150
    for(let j=y0;j<y0+330;j++)for(let i=x0;i<x0+300;i++){
      const slope=right.packed[(j*right.width+i)*4+2]
      if(slope>133)up++
      if(slope<123)down++
    }
    assert(up>200&&down>200)
  }
  // As close together round the core as anywhere else, and a little wider low on the finger.
  for(const {p10,median,p90,pitch} of right.info)assert(median/pitch>.95&&median/pitch<1.15&&p10>.78*pitch&&p90<1.35*pitch,JSON.stringify({p10,median,p90,pitch}))
})

test('ridge endings taper instead of leaving a step at a grid cell edge',()=>{
  // Before the fix, pixel pairs straddling a cell edge jumped by more than
  // half the range 150 times as often as pairs inside a cell.
  const {packed,width}=prepare(fit('right',2))
  const tile=width/3,th=tile*8/7,K=tile/112
  let edge=0,edges=0,inner=0,inners=0
  for(let slot=0;slot<5;slot++){
    const x0=slot%3*tile,y0=Math.floor(slot/3)*th
    for(let y=1;y<th-1;y++)for(let x=1;x<tile-1;x++){
      const i=4*((y0+y)*width+x0+x)
      const dx=Math.abs(packed[i+4]-packed[i]),dy=Math.abs(packed[i+4*width]-packed[i])
      if(x%K===K-1){edges++;if(dx>130)edge++}else{inners++;if(dx>130)inner++}
      if(y%K===K-1){edges++;if(dy>130)edge++}else{inners++;if(dy>130)inner++}
    }
  }
  assert(edge/edges<=2*inner/inners+1e-5,`edge ${edge/edges} inner ${inner/inners}`)
})

test('the palm field is deterministic, differs between hands and has ridge pitch',()=>{
  const {palm}=right
  // 1.4 cells per chart unit, over a box that reaches up the fingers.
  assert.deepEqual([palm.width,palm.height],[197,225])
  assert.deepEqual(palm.box,[PALM_BOX[0],PALM_BOX[1],PALM_CELLS/100])
  assert.equal(palm.data.length,palm.width*palm.height*4)
  assert.deepEqual(palmField('right',{}).data,palmField('right',{}).data)
  assert.notDeepEqual(palmField('left',{}).data,palmField('right',{}).data)
  const lengths=[]
  for(let y=0;y<palm.height-1;y++)for(let x=0;x<palm.width-1;x++){
    const k=4*(y*palm.width+x)
    lengths.push(TAU/Math.hypot(palm.data[k+1],palm.data[k+2])*100/PALM_CELLS)
  }
  lengths.sort((a,b)=>a-b)
  const median=lengths[lengths.length>>1]
  assert(median>.47&&median<.57,`median ridge spacing ${median} mm`)
  const wide=palmField('right',{ridgeSpacing:1.5}).data,wider=[]
  for(let k=0;k<wide.length;k+=4)if(wide[k+1]||wide[k+2])wider.push(TAU/Math.hypot(wide[k+1],wide[k+2])*100/PALM_CELLS)
  wider.sort((a,b)=>a-b)
  assert(Math.abs(wider[wider.length>>1]/median-1.5)<.08)
})

// The shader's palm evaluation, mirrored here so its logic has a test.
function crest({data,width:size,height},x,y){
  const last=size-2,top=height-2
  const cell=(cx,cy,fx,fy)=>{
    const k=4*(cy*size+cx)
    return .5+.5*Math.cos(data[k]+fy*data[k+2]+(data[k+1]+fy*data[k+3])*fx)
  }
  const cx=Math.min(last,Math.floor(x)),cy=Math.min(top,Math.floor(y)),fx=x-cx,fy=y-cy
  const a=cell(cx,cy,fx,fy)
  if(data[4*(cy*size+cx)]<=Math.PI)return a
  const share=f=>{const s=2*Math.abs(f-.5);return .5*s*s*(3-2*s)}
  const ex=Math.min(last,Math.max(0,cx+(fx<.5?-1:1)))-cx,ey=Math.min(top,Math.max(0,cy+(fy<.5?-1:1)))-cy
  const b=cell(cx+ex,cy,fx-ex,fy),d=cell(cx,cy+ey,fx,fy-ey),g=cell(cx+ex,cy+ey,fx-ex,fy-ey)
  const wx=share(fx),wy=share(fy),lo=a+wx*(b-a),hi=d+wx*(g-d)
  return lo+wy*(hi-lo)
}
// The same with ridge endings drawn from their own fields, as the shader
// does it from the packed textures.
function ended(palm,x,y){
  let r=crest(palm,x,y)
  const c=Math.min(palm.height-2,Math.floor(y))*palm.width+Math.min(palm.width-2,Math.floor(x)),E=palm.ends
  let sum=0,weight=0
  const fields=[]
  for(const n of palm.endAt.subarray(4*c,4*c+4)){
    if(n<.5)continue
    const o=16*(n-1),cores=[]
    for(let i=0;i<E[o+6];i++){const q=E.subarray(o+8+4*i,o+12+4*i);cores.push({x:q[0],y:q[1],s:q[2],end:q[3]>.5,e:[0,0]})}
    const g=[E[o+1],E[o+2]],gl=Math.hypot(...g)
    for(const q of cores)q.e=[q.s*g[1]/gl,-q.s*g[0]/gl]
    const f=endingAt({B:E[o],g,pitch:E[o+3],rin:E[o+4],rout:E[o+5],cores},x,y)
    fields.push(f)
    if(f.w>0){sum+=f.w*(settle(.5+.5*Math.cos(f.phase),f)-r);weight+=f.w}
  }
  r+=sum/Math.max(1,weight)
  for(const f of fields)r+=(1-f.w)*(settle(r,f)-r)
  return r
}
test('palm ridges are continuous across every grid cell edge, including at ridge endings',()=>{
  const {palm}=right,e=1e-4
  let worst=0,marked=0
  const cells=palm.width*palm.height
  for(let k=0;k<cells;k++)if(palm.data[4*k]>Math.PI)marked++
  assert(marked>100&&marked<cells/3,`${marked} cells marked for blending`)
  for(let c=1;c<palm.width-1;c++)for(let s=0;s<(palm.height-1)*4;s++)
    worst=Math.max(worst,Math.abs(crest(palm,c-e,(s+.5)/4)-crest(palm,c+e,(s+.5)/4)))
  for(let c=1;c<palm.height-1;c++)for(let s=0;s<(palm.width-1)*4;s++)
    worst=Math.max(worst,Math.abs(crest(palm,(s+.5)/4,c-e)-crest(palm,(s+.5)/4,c+e)))
  assert(worst<.06,`largest step ${worst}`)
})

test('with its endings drawn, the palm stays continuous across every cell edge',()=>{
  const {palm}=right,e=1e-4
  assert(palm.endCount>100,`${palm.endCount} endings`)
  let worst=0
  for(let c=1;c<palm.width-1;c++)for(let s=0;s<(palm.height-1)*4;s++)
    worst=Math.max(worst,Math.abs(ended(palm,c-e,(s+.5)/4)-ended(palm,c+e,(s+.5)/4)))
  for(let c=1;c<palm.height-1;c++)for(let s=0;s<(palm.width-1)*4;s++)
    worst=Math.max(worst,Math.abs(ended(palm,(s+.5)/4,c-e)-ended(palm,(s+.5)/4,c+e)))
  assert(worst<.06,`largest step ${worst}`)
})

test('a ridge that runs out ends as a tapering ridge between two that run on',()=>{
  // One dislocation in straight ridges, read from cells the way the fields
  // are: phase at each node and its change to the next.
  const W=60,H=60,k=TAU/4.3,cx=30.2,cy=29.7
  const at=(x,y)=>k*x+Math.atan2(y-cy,x-cx)+.9
  const N=W*H,phi=new Float64Array(N),U=new Float64Array(N),V=new Float64Array(N),C=new Float64Array(N)
  const wrap=a=>a-TAU*Math.round(a/TAU)
  for(let y=0;y<H-1;y++)for(let x=0;x<W-1;x++){
    const i=y*W+x
    phi[i]=wrap(at(x,y));U[i]=k+wrap(at(x+1,y)-at(x,y)-k);V[i]=wrap(at(x,y+1)-at(x,y));C[i]=wrap(at(x+1,y+1)-at(x+1,y)-at(x,y+1)+at(x,y))
  }
  const fx=new Float32Array(N).fill(k),fy=new Float32Array(N)
  let ending=null
  for(let seed=1;seed<40&&!ending;seed++){
    const {units}=findEndings(W,H,{phi,U,V,C},fx,fy,seed)
    assert.equal(units.length,1)
    const [q]=units[0].cores
    assert(Math.hypot(q.x-cx,q.y-cy)<.5*4.3+.3,'moved by at most half a ridge')
    if(q.end)ending=units[0]
  }
  assert(ending,'some seeds give an ending')
  const [q]=ending.cores,p=ending.pitch,f=(a,b=0)=>endingAt(ending,q.x+a*q.e[0]+b*q.e[1],q.y+a*q.e[1]-b*q.e[0])
  // Along the ridge that ends: a crest, all but gone at the tip, rising
  // slowly and whole only two ridges on.
  assert(Math.cos(f(.6*p).phase)>.8&&Math.cos(f(2*p).phase)>.8)
  const height=a=>settle(.5+.5*Math.cos(f(a*p).phase),f(a*p))
  assert(f(0).amp<.1&&height(.5)<.45&&height(1)>.4&&height(1)<.85&&f(2.2*p).amp>.98)
  // The furrows that meet round the tip close up instead of leaving a pit.
  assert(f(0).lift>.2&&f(2.2*p).lift<.01)
  // Behind the tip the two furrows either side have become one.
  assert(Math.cos(f(-.8*p).phase)<-.5)
  // Beside it, half a ridge away on each side, the furrows; a ridge on,
  // its neighbours, at full height.
  assert(Math.cos(f(1.5*p,.5*p).phase)<-.5&&Math.cos(f(1.5*p,-.5*p).phase)<-.5)
  assert(f(1.5*p,p).amp>.98&&Math.cos(f(1.5*p,p).phase)>.5)
  // Far out the field is the one it replaced.
  assert.equal(f(ending.rout+.1).w,0)
})

test('with no layer the palm tile is neutral',()=>{
  const {tile,row,col}=palmTile(right.width)
  for(let y=0;y<tile;y+=7)for(let x=0;x<tile;x+=7){
    const o=4*((row+y)*right.width+col+x)
    assert.deepEqual([...right.packed.subarray(o,o+4)],[0,0,128,128])
  }
})

test('a palm layer changes only the palm tile, and can be swapped without regrowing',()=>{
  const layer=groove()
  const bound=prepare({...fit('right'),palmLayer:layer})
  const {tile,row,col}=palmTile(bound.width)
  const inside=(x,y)=>x>=col&&y>=row&&y<row+tile
  assert.equal(hash(bound.packed,bound.width,inside),hash(right.packed,right.width,inside))
  assert.notEqual(hash(bound.packed,bound.width),hash(right.packed,right.width))
  assert.deepEqual(bound.palm.data,right.palm.data)
  // Late: pack the same layer over an existing atlas.
  const late=right.packed.slice()
  packPalm(late,right.width,layer)
  assert.deepEqual(late,bound.packed)
  // And clearing it restores the plain palm exactly.
  packPalm(late,right.width,null)
  assert.deepEqual(late,right.packed)
})

test('layer relief reaches the atlas as a valley with opposing banks',()=>{
  const packed=right.packed.slice()
  packPalm(packed,right.width,groove(128,.3))
  const {tile,row,col}=palmTile(right.width)
  const at=(x,y,c)=>packed[4*((row+y)*right.width+col+x)+c]
  const x=tile>>1,mid=Math.round(tile*.6)
  assert(at(x,mid,0)>200)
  assert.equal(at(x,mid-60,0),0)
  let above=0,below=0
  for(let i=0;i<tile;i++){above+=at(i,mid-6,3)-128;below+=at(i,mid+6,3)-128}
  assert(above<-tile*10&&below>tile*10)
})

test('layers are resampled and validated',()=>{
  const small=readLayer(groove(256),560),large=readLayer(groove(1024),560)
  let worst=0
  for(let i=0;i<small.height.length;i++)worst=Math.max(worst,Math.abs(small.height[i]-large.height[i]))
  assert(worst<.01)
  assert.equal(readLayer(null,560),null)
  assert.throws(()=>readLayer({size:64,height:new Float32Array(10)},560),TypeError)
  assert.throws(()=>readLayer({size:64,height:new Array(4096).fill(0)},560),TypeError)
  assert.throws(()=>readLayer({size:4,height:new Float32Array(16)},560),RangeError)
  assert.throws(()=>readLayer({size:8,height:new Float32Array(64).fill(NaN)},8),RangeError)
})

test('ridges run across a finger above its base crease, and the palm below is unchanged in kind',()=>{
  // One finger pointing straight up the chart from its knuckle at Y 76.
  const shafts=[[[4,76],[4,120],[4,146]]]
  const plain=palmField('right',{}),fingers=palmField('right',{shafts})
  const at=(f,x,y)=>{
    const [x0,y0,k]=f.box,i=4*(Math.round((y-y0)*k)*f.width+Math.round((x-x0)*k))
    return [f.data[i+1],f.data[i+2]]
  }
  // Phase climbs along the finger, so the ridges lie across it.
  let across=0,count=0
  for(let y=104;y<140;y+=3)for(let x=0;x<=8;x+=2){
    const [u,v]=at(fingers,x,y)
    count++;if(Math.abs(v)>2.2*Math.abs(u))across++
  }
  assert(across>.85*count,`${across} of ${count} samples lie across the finger`)
  // Low on the palm the finger has no say.
  for(const [x,y] of [[0,20],[-25,35],[30,50]])assert.deepEqual(at(fingers,x,y).map(v=>+v.toFixed(2)),at(plain,x,y).map(v=>+v.toFixed(2)))
})
