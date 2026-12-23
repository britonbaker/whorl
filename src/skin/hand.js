import {Vector3} from 'three'
import {fromTips,detectHand,rigLandmarks} from './landmarks.js'

const point=p=>p?.isVector3?p.clone():new Vector3(...p)
const list=v=>v.isVector3?v.toArray():[...v]

// The palm chart frame. Same arithmetic as fitHand in whorl-three, so a
// hand fitted here and a hand fitted there agree to rounding error. The
// test suite checks the two against each other.
export function palmFrame(landmarks,unitsPerMM=.001){
  if(!(unitsPerMM>0))throw TypeError('Expected positive unitsPerMM')
  const scale=p=>point(p).divideScalar(unitsPerMM)
  const wrist=scale(landmarks.wrist),face=point(landmarks.normal).normalize()
  const chains=landmarks.fingers.map(f=>f.map(scale))
  const last=chains.length-1-Number(!!landmarks.secondThumb)
  if(last<2||chains.length>8)throw RangeError('Expected two to seven fingers plus the primary thumb')
  const across=chains[last][0].clone().sub(chains[1][0]).projectOnPlane(face)
  const mid=chains[1][0].clone().lerp(chains[last][0],.5)
  const width=across.length()/60
  across.normalize()
  const forward=mid.clone().sub(wrist).projectOnPlane(face).projectOnPlane(across)
  const length=forward.length()/75
  forward.normalize()
  if(![width,length].every(v=>v>.25&&v<4)||face.lengthSq()<.9)
    throw RangeError('Check palm normal, rest landmarks and unit scale')
  return {wrist:wrist.multiplyScalar(unitsPerMM).toArray(),across:across.toArray(),forward:forward.toArray(),
    normal:face.toArray(),width,length,offset:mid.sub(scale(landmarks.wrist)).dot(across)}
}

// Mesh units to a millimetre, from the length of the hand: metres,
// centimetres, millimetres or inches if it is near life size in one of them,
// and otherwise whatever makes it so. As whorl's character code does it.
export function unitsFor(marks){
  const [,b,c]=marks.fingers[Math.min(2,marks.fingers.length-1)].map(point),long=(point(marks.wrist).distanceTo(b)+b.distanceTo(c))/160
  for(const u of [.001,.1,1,.0393701])if(Math.abs(Math.log(long/u))<.4)return u
  return long
}

// Build the shared hand description (docs/layers.md in whorl-three,
// contract version 1) without binding ridges.
export function describeHand(mesh,{side='right',unitsPerMM,landmarks,include}={}){
  if(!['left','right'].includes(side))throw Error('side must be left or right')
  const g=mesh.geometry
  const marks=landmarks?.tips?fromTips(landmarks,side):landmarks?.fingers?landmarks:
    mesh.skeleton&&!landmarks?rigLandmarks(mesh,side):detectHand(g,side,{...landmarks,include})
  unitsPerMM??=unitsFor(marks)
  return {side,unitsPerMM,palm:palmFrame(marks,unitsPerMM),landmarks:{wrist:list(marks.wrist),normal:list(marks.normal),
    fingers:marks.fingers.map(f=>f.map(list)),secondThumb:!!marks.secondThumb}}
}

// Mesh space to chart space and back. Same as palmCoords and palmPoint
// in whorl-three.
export function palmCoords(hand,p){
  const {wrist,across,forward,normal,width,length,offset}=hand.palm
  const q=point(p).sub(point(wrist)).divideScalar(hand.unitsPerMM)
  return [(q.dot(point(across))-offset)/width,q.dot(point(forward))/length,q.dot(point(normal))/width]
}
export function palmPoint(hand,[x,y,z=0]){
  const {wrist,across,forward,normal,width,length,offset}=hand.palm
  return point(wrist).addScaledVector(point(across),(x*width+offset)*hand.unitsPerMM)
    .addScaledVector(point(forward),y*length*hand.unitsPerMM)
    .addScaledVector(point(normal),z*width*hand.unitsPerMM)
}
export {fromTips,detectHand,rigLandmarks}
