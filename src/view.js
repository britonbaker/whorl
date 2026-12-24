import {Vector3} from 'three'
import {palmPoint} from './ridges/fit.js'
// Where things are on a hand as it is posed now, for a camera, a light or a check.
const NAMES=['thumb','index','middle','ring','little'],finger=(n,which)=>{
  const at=which.indexOf(NAMES.indexOf(n==='pinky'?'little':n))
  if(at<0)throw Error(NAMES.includes(n)||n==='pinky'?'This hand has no '+n+' finger':"Expected 'thumb', 'index', 'middle', 'ring', 'little', 'palm' or 'back', not "+JSON.stringify(n))
  return at
}
export function spots(mesh,ridges,which){
  const g=mesh.geometry,P=g.attributes.position,N=g.attributes.normal,C=g.attributes.ridgeChart,hand=ridges.hand,L=hand.landmarks,found=new Map(),u=hand.unitsPerMM
  const rows=L.fingers.length>5?3:2,v=new Vector3(),n=new Vector3(),vec=a=>new Vector3(...a)
  // The point to look at: the middle of a finger's pad, or of the palm or the back.
  function spot(name){
    if(found.has(name))return found.get(name)
    let best=Infinity,index=-1,out,along
    if(name==='palm'||name==='back'){
      out=vec(L.normal);if(name==='back')out.negate();along=vec(hand.palm.forward)
      const c=palmPoint(hand,[0,45])
      for(let i=0;i<P.count;i++){v.fromBufferAttribute(P,i).sub(c);const d=v.addScaledVector(out,-v.dot(out)).length()/u;if(d<best&&n.fromBufferAttribute(N,i).dot(out)>.3){best=d;index=i}}
    }else{
      const f=finger(name,which),slot=f<5?f:f+1,c=L.fingers[f].map(vec);along=c.at(-1).sub(c.at(-2)).normalize()
      for(let i=0;i<P.count;i++)if(C.getZ(i)===slot+1&&C.getW(i)>0){const x=C.getX(i)*3-slot%3-.5,y=C.getY(i)*rows-Math.floor(slot/3)-.7,d=x*x+y*y+.1*(1-C.getW(i));if(d<best){best=d;index=i}}
      // Too few points for a print of its own: the nearest skin past the last joint.
      if(index<0){const [b,d]=L.fingers[f].slice(1,3).map(vec),pad=d.clone().addScaledVector(d.clone().sub(b),.4),face=vec(L.normal);for(let i=0;i<P.count;i++){v.fromBufferAttribute(P,i).sub(pad);const near=v.length()/u;if(near<best&&near<25&&n.fromBufferAttribute(N,i).dot(face)>.2){best=near;index=i}}}
      if(index>=0)out=n.fromBufferAttribute(N,index).clone()
    }
    if(index<0)throw Error('No skin found at the '+name+' of this hand')
    const s={index,out:out.normalize(),along};found.set(name,s);return s
  }
  const moved=(i,by)=>{
    mesh.getVertexPosition(i,v)
    if(by){
      // Carried by the same bones as the point it starts from.
      v.fromBufferAttribute(P,i).add(by);if(mesh.isSkinnedMesh)mesh.applyBoneTransform(i,v)
      const w=v.applyMatrix4(mesh.matrixWorld).clone();v.fromBufferAttribute(P,i);if(mesh.isSkinnedMesh)mesh.applyBoneTransform(i,v)
      return w.sub(v.applyMatrix4(mesh.matrixWorld))
    }
    return v.applyMatrix4(mesh.matrixWorld).clone()
  }
  // Bones moved since the last frame was drawn have old matrices until they are asked.
  const bones=mesh.isSkinnedMesh?mesh.skeleton.bones:[],roots=bones.filter(b=>!bones.includes(b.parent))
  function pose(){
    for(const b of roots)b.updateWorldMatrix(true,true)
    mesh.updateWorldMatrix(true,false);if(mesh.isSkinnedMesh)mesh.updateMatrixWorld(true)
  }
  // A baked hand has its points in another order; these are the live one's.
  function at(name='palm'){const now=mesh.geometry;mesh.geometry=g;try{return find(name)}finally{mesh.geometry=now}}
  function find(name){
    const {index,out,along}=spot(name);pose()
    const normal=moved(index,out.clone().multiplyScalar(u)),up=moved(index,along.clone().multiplyScalar(u)),mm=normal.length()
    normal.normalize();up.addScaledVector(normal,-up.dot(normal)).normalize()
    return {position:moved(index),normal,up,mm}
  }
  // Put a camera straight in front of a spot, `width` millimetres of skin
  // across the view. The palm and the back show the whole hand unless told otherwise.
  function aim(camera,name='palm',{width}={}){
    const whole=(name==='palm'||name==='back')&&width==null;width??=whole?235*hand.palm.length:24
    const {position,normal,up,mm}=at(name)
    if(!camera?.isPerspectiveCamera)throw TypeError('aim needs a PerspectiveCamera')
    const half=Math.tan(camera.fov*Math.PI/360)*Math.min(1,camera.aspect)/camera.zoom,away=width*mm/2/half
    const target=position.clone();if(whole)target.addScaledVector(up,48*hand.palm.length*mm)
    const place=target.clone().addScaledVector(normal,away)
    if(camera.near>away/4){camera.near=away/20;camera.updateProjectionMatrix()}
    if(camera.parent){camera.parent.updateWorldMatrix(true,false);camera.position.copy(camera.parent.worldToLocal(place.clone()))}else camera.position.copy(place)
    camera.up.copy(up);camera.lookAt(target);camera.updateMatrixWorld(true)
    return {position,normal,up,mm}
  }
  return {at,aim}
}
