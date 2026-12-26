import {Matrix4,Vector3} from 'three'
// Fingers on a rig whose names are not one of the usual sets. A name only has
// to say which side and which finger; the joints are taken in the order they
// hang from one another. Numbered fingers (Finger0 to Finger4 in 3ds Max and
// Source, finger1 to finger5 in MakeHuman) count from the thumb.
const NAMED=[/thumb/,/index|pointer|forefinger/,/middle|^mid$/,/^(hand)?ring$/,/pinky|pinkie|little|^small$/]
const words=name=>(name??'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().match(/[a-z]+|\d+/g)??[]
const sideOf=w=>w.some(t=>/left/.test(t))?'left':w.some(t=>/right/.test(t))?'right':w.includes('l')?'left':w.includes('r')?'right':null
const SKIP=/^(tip|end|nub|twist|roll|helper|ik|pole|target|ctrl|control|metacarpal|meta|carpal|palm|cmc|toe|foot)$/
const inBind=(mesh,bone)=>new Vector3().setFromMatrixPosition(new Matrix4().copy(mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bone)]).invert()).applyMatrix4(new Matrix4().copy(mesh.bindMatrix).invert())

// {hand, arm, own, chains, sided}, thumb first, or null when there is no thumb with two fingers.
export function readRig(skeleton,side){
  const all=[...new Set(skeleton.bones)].map(bone=>{const w=words(bone.name);return {bone,w,side:sideOf(w)}})
  const sided=all.some(b=>b.side),mine=all.filter(b=>sided?b.side===side:true)
  const number=b=>{const i=b.w.indexOf('finger');return i>=0&&/^\d/.test(b.w[i+1]??'')?+b.w[i+1][0]:null}
  const from=mine.some(b=>number(b)===0)?0:1,groups=[[],[],[],[],[]]
  for(const b of mine){
    // The thumb's metacarpal is a joint that bends; the others are inside the palm.
    const thumb=b.w.some(t=>NAMED[0].test(t))
    if(b.w.some(t=>SKIP.test(t)&&!(thumb&&/^(metacarpal|meta|cmc)$/.test(t))))continue
    let f=NAMED.findIndex(n=>b.w.some(t=>n.test(t)));if(f<0){const n=number(b);f=n==null?-1:n-from}
    if(f>=0&&f<5)groups[f].push(b.bone)
  }
  const depth=b=>{let n=0;for(let p=b.parent;p;p=p.parent)n++;return n},under=(b,a)=>{for(let p=b;p;p=p.parent)if(p===a)return true;return false}
  const each=groups.map(g=>{
    g.sort((a,b)=>depth(a)-depth(b))
    const chain=[];for(const b of g)if(!chain.length||under(b,chain.at(-1)))chain.push(b)
    return chain.slice(0,3)
  }),which=[0,1,2,3,4].filter(i=>each[i].length>1),chains=which.map(i=>each[i])
  if(which[0]!==0||chains.length<3)return null
  let hand=chains[0][0].parent
  while(hand&&!chains.every(c=>under(c[0],hand)))hand=hand.parent
  if(!hand?.isBone||!skeleton.bones.includes(hand))return null
  const own=new Set();hand.traverse(b=>{if(b.isBone)own.add(b)})
  // Fingers hanging straight from the body are not a hand.
  if(own.size>60)return null
  return {hand,own,arm:hand.parent?.isBone?hand.parent:null,chains,which,sided}
}

// Which hand a rig is when its bones do not say. Fingers bend toward the palm
// and the thumb stands in front of it, so the bones lean to one side of the
// plane the knuckles and the wrist lie in. null when they lie flat.
export function rigSide(mesh,side){
  const joints=rigJoints(mesh,side);if(!joints)return null
  const {wrist,fingers}=joints,[thumb,...rest]=fingers,first=rest[0][0],last=rest.at(-1)[0]
  const along=first.clone().lerp(last,.5).sub(wrist),size=along.length()
  // Fingers up and the palm toward you, a right hand's index is on your right.
  const palm=first.clone().sub(last).cross(along).normalize()
  let lean=thumb[2].clone().sub(first).dot(palm)/size
  for(const [a,b,c] of rest)lean+=c.clone().sub(b).normalize().sub(b.clone().sub(a).normalize()).dot(palm)
  return Math.abs(lean)<.05?null:lean>0?'right':'left'
}

// The same, as places in the mesh's own bind space: {wrist, fingers, sided}.
export function rigJoints(mesh,side){
  const rig=readRig(mesh.skeleton,side);if(!rig)return null
  const {skinIndex:I,skinWeight:W,position:P}=mesh.geometry.attributes,q=new Vector3()
  const fingers=rig.chains.map(c=>{
    const at=c.map(b=>inBind(mesh,b))
    if(at.length>2)return at
    // Two bones to a finger: the last joint is about halfway from the second to the tip.
    const way=at[1].clone().sub(at[0]).normalize(),past=new Set();let reach=0
    c[1].traverse(b=>{const n=mesh.skeleton.bones.indexOf(b);if(n>=0)past.add(n)})
    for(let i=0;i<P.count;i++)for(let k=0;k<4;k++)if(past.has(I.getComponent(i,k))&&W.getComponent(i,k)>.5){const t=q.fromBufferAttribute(P,i).sub(at[1]).dot(way);if(t>reach)reach=t}
    if(!reach)reach=at[0].distanceTo(at[1])
    return [...at,at[1].clone().addScaledVector(way,.5*reach)]
  })
  return {wrist:inBind(mesh,rig.hand),fingers,which:rig.which,sided:rig.sided}
}
