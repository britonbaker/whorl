import test from 'node:test'
import assert from 'node:assert/strict'
import {PARTS} from '../../src/ridges/parts.js'
import {palmField} from '../../src/ridges/pads.js'
import {prepare} from '../../src/ridges/pack.js'
import {fitHand,fromTips,footLandmarks,partFor} from '../../src/ridges/index.js'
import {BoxGeometry,BufferAttribute,BufferGeometry,CapsuleGeometry,PlaneGeometry} from 'three'
import {landmarks,sheet} from './fixture.mjs'

const TAU=2*Math.PI
const pitch=field=>{
  const lengths=[]
  for(let k=0;k<field.data.length;k+=4)if(field.data[k+1]||field.data[k+2])lengths.push(TAU/Math.hypot(field.data[k+1],field.data[k+2])*100/140)
  return lengths.sort((a,b)=>a-b)[lengths.length>>1]
}

test('a second part is one more entry: its sizes, pitch and flow reach the fit and the prints',t=>{
  // Not a foot, only a stand-in with a foot's kind of differences: a
  // wider, longer pad, coarser ridges on it, and ridges straight across.
  PARTS.test={...PARTS.hand,span:40,reach:50,padPitch:.8,flow:()=>0,
    pitch:PARTS.hand.pitch.map(p=>1.5*p),odds:PARTS.hand.odds.map(()=>[1,0,0])}
  t.after(()=>delete PARTS.test)
  const marks=fromTips(landmarks,'right')
  const hand=fitHand(sheet(),marks,1),other=fitHand(sheet(),marks,1,undefined,'test')
  assert.equal(hand.profile.part,'hand')
  assert.equal(other.profile.part,'test')
  // The same mesh measures as a bigger pad on a chart with a shorter span.
  assert(Math.abs(other.profile.width/hand.profile.width-1.5)<1e-9)
  assert(Math.abs(other.profile.palm/hand.profile.palm-1.5)<1e-9)
  // Ridge pitch on the pad, and its direction.
  const plain=palmField('right',{}),flat=palmField('right',{part:'test'})
  assert(Math.abs(pitch(flat)/pitch(plain)-.8/.52)<.05,`${pitch(flat)} against ${pitch(plain)}`)
  let across=0,count=0
  for(let k=0;k<flat.data.length;k+=4)if(flat.data[k+1]||flat.data[k+2]){count++;if(Math.abs(flat.data[k+2])>3*Math.abs(flat.data[k+1]))across++}
  assert(across>.9*count)
  // Digit pitch and the seed's choice of pattern follow the part too.
  const grown=fit=>prepare({side:'right',profile:{...fit.profile,printSeed:5},digits:fit.digits}).info
  const a=grown(hand),b=grown(other)
  assert(b.every(o=>o.family==='whorl'))
  assert(Math.abs(b[1].pitch/a[1].pitch-1.5)<1e-9)
})

test('an unknown part is refused by name',()=>{
  assert.throws(()=>fitHand(sheet(),fromTips(landmarks,'right'),1,undefined,'paw'),/Unknown part "paw"/)
  assert.throws(()=>palmField('right',{part:'paw'}),RangeError)
})

// A flat sole: the heel at the origin, five toe bases across the far end.
const sole=()=>new PlaneGeometry(150,300,60,120).translate(0,135,0)
const toeBases=[[-36,200],[-18,204],[0,202],[16,196],[32,186]]
const footMarks={wrist:[0,0,0],normal:[0,0,1],
  fingers:toeBases.map(([x,y],d)=>[[x,y,0],[x,y+(d?9:15),0],[x,y+(d?21:30),0]])}

test('a foot: toes in a row, a frame from the heel, prints from heel to toes',()=>{
  const fit=fitHand(sole(),footMarks,1,undefined,'foot')
  assert.equal(fit.profile.part,'foot')
  // No toe stands apart: each has its own row of the tables, and each
  // carries ridges below its pad.
  assert.deepEqual(fit.digits.map(b=>b.d),[0,1,2,3,4])
  assert.equal(fit.profile.shafts.length,5)
  // The chart runs from the heel to the middle of the first and last toe
  // bases, not square to the slanted line through them.
  const mid=[-2,193],length=Math.hypot(...mid)
  assert(Math.abs(fit.frame.forward[0]-mid[0]/length)<1e-9&&Math.abs(fit.frame.forward[1]-mid[1]/length)<1e-9)
  assert(Math.abs(fit.frame.length-length/PARTS.foot.reach)<1e-9)
  assert(Math.abs(fit.frame.offset)<1e-9)
  // Sole prints at the heel, through the arch and under the toe bases,
  // and a pad chart on every toe.
  const soleAt=y=>fit.samples.some(s=>s[1]===5&&s[4]>.9&&Math.abs((s[3]-.1)*100*fit.frame.length-y)<4)
  for(const y of [12,90,150,188])assert(soleAt(y),'no sole prints '+y+' mm from the heel')
  assert.deepEqual([...new Set(fit.samples.map(s=>s[1]))].sort(),[0,1,2,3,4,5])
  const grown=prepare({side:'right',profile:fit.profile,digits:fit.digits})
  assert.equal(grown.info.length,5)
  // The sole's grid covers its own box, which is longer than a palm's.
  const [x0,y0,x1,y1]=PARTS.foot.box
  assert.equal(grown.palm.width,Math.round((x1-x0)*1.4)+1)
  assert.equal(grown.palm.height,Math.round((y1-y0)*1.4)+1)
  assert(grown.palm.height>palmField('right',{}).height)
})

test('where a flow turns right round, the ridges carry on without a twist',()=>{
  // Ridges circle the eddy under the ball of the big toe, so somewhere the
  // flow comes back pointing the other way. The line is the same; only the
  // sign of the stored phase turns. Read with the wrong sign, the cells
  // along that line were given a twist to make their corners meet, which
  // bent the ridges there (24 of 36 cells before the fix, 5 after).
  const f=palmField('right',{part:'foot'})
  let line=0,twisted=0
  for(let y=0;y<f.height-1;y++)for(let x=0;x<f.width-1;x++){
    const k=y*f.width+x,U=f.data[4*k+1],V=f.data[4*k+2]
    const turned=l=>U*f.data[4*l+1]+V*f.data[4*l+2]<0
    if(!turned(k+1)&&!turned(k+f.width))continue
    line++
    if(Math.abs(f.data[4*k+3])>2)twisted++
  }
  assert(line>20,'the foot flow no longer turns round: '+line)
  assert(twisted<line/3,twisted+' of '+line+' cells twisted')
})

// A solid stand-in for a foot, in millimetres: Y up, toes toward +Z, the
// sole on the floor. A block with a domed, sloping top, and five toes
// lying side by side in front of it, close enough to touch.
const TOES=[[-34,11,38],[-14,8,34],[2,7.5,30],[16,7,26],[29,6.5,22]]
function solidFoot(){
  const body=new BoxGeometry(90,60,230,18,12,46).translate(0,30,65)
  const p=body.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    p.setY(i,y*Math.sqrt(Math.max(.04,1-(x/46)**2))*(1-.55*(z+50)/230))
  }
  body.computeVertexNormals()
  const parts=[body.toNonIndexed(),...TOES.map(([x,r,length])=>
    new CapsuleGeometry(r,length-2*r,6,20,8).rotateX(Math.PI/2).translate(x,r,175+length/2).toNonIndexed())]
  const pick=name=>new BufferAttribute(Float32Array.from(parts.flatMap(g=>[...g.attributes[name].array])),3)
  return new BufferGeometry().setAttribute('position',pick('position')).setAttribute('normal',pick('normal'))
}
// What a skeleton gives: the ankle, and two joints per toe that sit near
// the top of the toe, as rig joints do.
const footJoints={ankle:[0,70,0],toes:TOES.map(([x,r,length])=>[[x,1.6*r,178],[x,1.5*r,178+.45*length]])}

test('a foot from its joints alone: the sole, the heel and each toe pad are found from the skin',()=>{
  const foot=solidFoot()
  const marks=footLandmarks(foot,{...footJoints,unitsPerMM:1})
  // Out of the sole, not out of the top of the foot.
  assert(marks.normal.y<-.99,'sole normal '+marks.normal.toArray())
  // The back of the heel, on the floor.
  assert(Math.abs(marks.wrist.x)<4&&Math.abs(marks.wrist.y)<3&&Math.abs(marks.wrist.z+50)<3,'heel '+marks.wrist.toArray())
  marks.fingers.forEach((chain,d)=>{
    const [x,r,length]=TOES[d],dip=chain[2]
    assert.equal(chain.length,3)
    // The pad's joint sits in the middle of the toe, not up at the rig joint.
    assert(Math.abs(dip.x-x)<1.5&&Math.abs(dip.y-r)<2,'toe '+d+' pad joint '+dip.toArray())
    // The pad lies along the floor and points out of the foot.
    const heading=dip.clone().sub(chain[1]).normalize()
    assert(heading.z>.9&&Math.abs(heading.y)<.3,'toe '+d+' heading '+heading.toArray())
    assert(dip.z>178&&dip.z<175+length)
  })
  // Nothing said it was a foot.
  assert.equal(partFor(marks),'foot')
  assert.equal(partFor(fromTips(landmarks,'right')),'hand')
  assert.equal(partFor(footMarks),'foot')
  assert.throws(()=>footLandmarks(foot,{ankle:[0,70,0],toes:footJoints.toes.slice(0,4)}),/five toes/)
})

test('toes that touch keep their own prints: skin goes to the digit it belongs to',()=>{
  const foot=solidFoot()
  const marks=footLandmarks(foot,{...footJoints,unitsPerMM:1})
  const fit=fitHand(foot,marks,1,undefined,partFor(marks))
  const p=foot.attributes.position
  const drawn=[0,0,0,0,0]
  for(const [i,slot,,,weight] of fit.samples){
    if(slot===5)continue
    const [x,r]=TOES[slot]
    // A pad chart only ever lands on its own toe.
    assert(p.getZ(i)>175&&Math.abs(p.getX(i)-x)<=r+.01,'toe '+slot+' chart on skin at x '+p.getX(i).toFixed(1)+' z '+p.getZ(i).toFixed(1))
    if(weight>.9)drawn[slot]++
  }
  // And every toe carries one, big toe to little toe.
  drawn.forEach((count,d)=>assert(count>30,'toe '+d+' has '+count+' pad vertices'))
  // Under each toe pad, across its whole width, the print is drawn.
  TOES.forEach(([x,r,length],d)=>{
    const under=fit.samples.filter(([i,slot,,,w])=>slot===d&&w>.5&&p.getY(i)<.5*r)
    const xs=under.map(([i])=>p.getX(i))
    assert(Math.min(...xs)<x-.6*r&&Math.max(...xs)>x+.6*r,'toe '+d+' pad is not covered side to side')
  })
})

test('a hand eases its ridges at the outer base of the thumb only',()=>{
  const {at,size,ease}=PARTS.hand.rest
  const kept=(u,v)=>1-ease*Math.exp(-(((u-at[0])/size[0])**2+((v-at[1])/size[1])**2))
  assert(ease<1&&kept(at[0],at[1])<.45)
  // The middle of the palm, the outer heel and the pads below the fingers.
  for(const [u,v] of [[6,40],[30,25],[-15,70],[25,70]])assert(kept(u,v)>.88,u+','+v)
})

test('a sole eases its ridges in the inner arch',()=>{
  const {at,size,ease}=PARTS.foot.rest
  const [x0,y0,x1,y1]=PARTS.foot.box
  // On the big toe's side of the sole, between the heel and the ball.
  assert(at[0]<0&&at[0]-size[0]>x0,'the eased place is not on the inner side')
  assert(at[1]>.2*y1&&at[1]+size[1]<128,'the eased place reaches the heel or the ball')
  // Shallower, never bare: skin there still has ridges.
  assert(ease>0&&ease<.8)
  // The heel and the ball of the big toe keep their full height.
  const kept=(u,v)=>1-ease*Math.exp(-(((u-at[0])/size[0])**2+((v-at[1])/size[1])**2))
  assert(kept(0,8)>.95,'the heel is eased: '+kept(0,8))
  assert(kept(-24,128)>.95,'the ball is eased: '+kept(-24,128))
  assert(kept(at[0],at[1])<.6)
})
