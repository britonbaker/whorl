import {Vector3} from 'three'
// How far each joint has closed, read from the skin itself, so any rig will
// do. Two points on the back of each of the two bones say which way it runs;
// the angle between them, less the angle in the bind pose, is the bend.
export function readBends(mesh,hand,knuckles,show){
  const p=mesh.geometry.attributes.position,N=mesh.geometry.attributes.normal,mm=hand.unitsPerMM,v=new Vector3(),n=new Vector3(),v3=a=>new Vector3(...a)
  const joints=knuckles.map(j=>{
    const at=v3(j.at),back=v3(j.back)
    // One pair on the bone behind the joint, one on the bone ahead.
    const pair=(run,from,to)=>[from,to].map(s=>{let best=-1,least=Infinity;const goal=at.clone().addScaledVector(run,s).addScaledVector(back,7)
      for(let i=0;i<p.count;i++){if(show&&!show[i])continue;v.fromBufferAttribute(p,i).divideScalar(mm);const d=v.distanceToSquared(goal);if(d<least&&n.fromBufferAttribute(N,i).dot(back)>.35){least=d;best=i}}return best})
    const a=pair(v3(j.behind),-.7*j.before,-.3*j.before),b=pair(v3(j.run),.3*j.after,.7*j.after)
    return {pts:[...a,...b],ok:![...a,...b].includes(-1)&&a[0]!==a[1]&&b[0]!==b[1],back,rest:0}
  })
  const P=[0,1,2,3].map(()=>new Vector3()),A=new Vector3(),B=new Vector3()
  const angle=j=>{j.pts.forEach((i,k)=>mesh.getVertexPosition?mesh.getVertexPosition(i,P[k]):P[k].fromBufferAttribute(p,i));A.subVectors(P[1],P[0]);B.subVectors(P[3],P[2]);return A.angleTo(B)}
  // The bind pose, straight from the stored points.
  for(const j of joints)if(j.ok){j.pts.forEach((i,k)=>P[k].fromBufferAttribute(p,i));A.subVectors(P[1],P[0]);B.subVectors(P[3],P[2]);j.rest=A.angleTo(B)}
  // 0 as it was bound, 1 at about eighty degrees more.
  return ()=>joints.map(j=>j.ok?Math.min(1,Math.max(0,(angle(j)-j.rest)/1.4)):0)
}
