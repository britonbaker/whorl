import {Vector3} from 'three'
// Fingertips given by hand or by eye tend to sit short of the end of the
// finger. From each one, follow the skin outward: what is joined to it and
// lies further out is the rest of that finger, and nothing else, if the point
// is on a finger at all.
const NAMES=['thumb','index','middle','ring','little']
export function settleTips(mesh,landmarks,include=()=>true,mmOf=()=>1){
  const g=mesh.geometry,P=g.attributes.position,vec=p=>p?.isVector3?p.clone():new Vector3(...p)
  const wrist=vec(landmarks.wrist),tips=landmarks.tips.map(vec),span=tips[2].distanceTo(wrist),notes=[]
  // Points that lie on one another are one point.
  const ids=new Int32Array(P.count).fill(-1),at=[],seen=new Map(),v=new Vector3(),fine=span*1e-4,unsure=new Set()
  for(let i=0;i<P.count;i++){
    if(!include(i))continue
    v.fromBufferAttribute(P,i);if(!Number.isFinite(v.x+v.y+v.z))continue
    const k=Math.round(v.x/fine)+','+Math.round(v.y/fine)+','+Math.round(v.z/fine);let n=seen.get(k)
    if(n===undefined){n=at.length;seen.set(k,n);at.push(v.clone())}
    ids[i]=n
  }
  const next=at.map(()=>[]),index=g.index,count=index?index.count:P.count
  for(let t=0;t+2<count;t+=3){
    const [a,b,c]=[0,1,2].map(k=>ids[index?index.getX(t+k):t+k]);if(a<0||b<0||c<0)continue
    next[a].push(b,c);next[b].push(a,c);next[c].push(a,b)
  }
  const mm=mmOf({...landmarks,tips}),done=tips.map((tip,n)=>{
    const name=tips.length===5?NAMES[n]:'number '+n,out=tip.clone().sub(wrist).normalize(),far=p=>v.subVectors(p,tip).dot(out)
    let start=-1,near=Infinity;at.forEach((p,i)=>{const d=p.distanceToSquared(tip);if(d<near){near=d;start=i}})
    if(start<0)return tip
    const from=Math.min(0,far(at[start]))-.01*span,got=new Uint8Array(at.length),queue=[start];got[start]=1;let end=start,wide=0
    for(let q=0;q<queue.length;q++){
      const p=at[queue[q]];if(far(p)>far(at[end]))end=queue[q]
      for(const m of next[queue[q]])if(!got[m]&&far(at[m])>from){got[m]=1;queue.push(m)}
    }
    const more=far(at[end]);if(more<.06*span)return tip
    const run=at[end].clone().sub(tip).normalize();for(const q of queue){v.subVectors(at[q],tip);wide=Math.max(wide,v.addScaledVector(run,-v.dot(run)).length())}
    if(wide>.17*span){unsure.add(n);notes.push(`The ${name} landmark does not look like the end of a finger. Check it: tips are the very ends of the fingers of an open hand.`);return tip}
    // The end of a finger, a little under the skin.
    const moved=at[end].clone().addScaledVector(out,-.01*span)
    notes.push(`The ${name} landmark was ${Math.round(moved.distanceTo(tip)/mm)} mm short of the end of the finger, and was moved there.`)
    return moved
  })
  if(!landmarks.toes)sharedFinger(done,at,next,span,unsure)
  return {landmarks:{...landmarks,tips:done},notes}
}
// Skin joins two fingertips only by way of the palm. A short way over the skin
// from one to the other means both points are on one finger.
function sharedFinger(tips,at,next,span,unsure){
  const reach=.35*span,nearest=tip=>{let best=-1,near=Infinity;at.forEach((p,i)=>{const d=p.distanceToSquared(tip);if(d<near){near=d;best=i}});return best}
  const ends=tips.map(nearest)
  for(let a=0;a<ends.length;a++){
    if(unsure.has(a))continue
    const way=new Map([[ends[a],0]]),queue=[ends[a]]
    for(let q=0;q<queue.length;q++){const i=queue[q],d=way.get(i);for(const m of next[i]){const e=d+at[i].distanceTo(at[m]);if(e<reach&&e<(way.get(m)??Infinity)){way.set(m,e);queue.push(m)}}}
    for(let b=a+1;b<ends.length;b++)if(!unsure.has(b)&&way.has(ends[b])){
      const name=n=>tips.length===5?NAMES[n]:'number '+n
      throw Error(`landmarks: the ${name(a)} and ${name(b)} tips are on the same finger. Give one point for each finger, at its very end, thumb first. Pick them from a picture of the palm. If two fingers really are joined, add exact: true.`)
    }
  }
}
