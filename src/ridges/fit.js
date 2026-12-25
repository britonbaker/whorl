import {Vector3} from 'three'
import {padShape,chartAt,leanAt,LEAN,span,PALM_CELLS} from './pads.js'
import {ramp} from './volume.js'
import {partNamed} from './parts.js'
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
// Along a finger's middle segment, in segments below its last joint: where
// the palm chart starts, where the pad chart starts to go, and where only the
// palm chart is left.
const HAND_OVER=[-.3,-.36,-.66]
const point=p=>p?.isVector3?p.clone():new Vector3(...p)

// Positions are in mesh-local bind space. The normal points out of the palm.
export function fitHand(geometry,landmarks,unitsPerMM=.001,include=()=>true,part='hand'){
  const shape=partNamed(part)
  const {position,normal}=geometry.attributes
  if(!normal||!position||!(unitsPerMM>0))throw TypeError('Expected positions, normals and positive unitsPerMM')
  const scale=p=>point(p).divideScalar(unitsPerMM)
  // Every point and normal once, as plain numbers: asked of the mesh one at a time, for every finger again, they took most of the time.
  const count=position.count,mm=1/unitsPerMM,PTS=new Float64Array(3*count),NRM=new Float64Array(3*count),v3=new Vector3()
  for(let i=0,k=0;i<count;i++,k+=3){v3.fromBufferAttribute(position,i);PTS[k]=v3.x*mm;PTS[k+1]=v3.y*mm;PTS[k+2]=v3.z*mm;v3.fromBufferAttribute(normal,i);NRM[k]=v3.x;NRM[k+1]=v3.y;NRM[k+2]=v3.z}
  const wrist=scale(landmarks.wrist),face=point(landmarks.normal).normalize()
  const chains=landmarks.fingers.map(f=>f.map(scale))
  const last=chains.length-1-Number(!!landmarks.secondThumb)
  if(last<2||chains.length>8)throw RangeError('Expected two to seven fingers plus the primary thumb')
  // A thumb stands apart and is left out of the span. Toes are all in a row.
  const first=shape.opposed?1:0,G=shape.region
  const across=chains[last][0].clone().sub(chains[first][0]).projectOnPlane(face)
  const mid=chains[first][0].clone().lerp(chains[last][0],.5)
  const forward=mid.clone().sub(wrist).projectOnPlane(face)
  let width,palm
  if(shape.axis==='root'){
    // A long pad: trust the line from the root to the middle of the digit
    // bases, and measure the span square to it.
    palm=forward.length()/shape.reach
    forward.normalize()
    width=across.projectOnPlane(forward).length()/shape.span
    across.normalize()
  }else{
    // A hand: trust the line through the knuckles.
    width=across.length()/shape.span
    across.normalize()
    palm=forward.projectOnPlane(across).length()/shape.reach
    forward.normalize()
  }
  if(![width,palm].every(v=>v>.25&&v<4)||face.lengthSq()<.9)
    throw RangeError('Check palm normal, rest landmarks and unit scale')
  const profile={...(landmarks.secondThumb?{secondThumb:true}:{}),part,width,palm,size:185*palm,depth:width,wrist:Math.sqrt(width),digits:[],anatomy:{pads:1,knuckles:1}}
  function padSide(out,from,axis,length){
    const side=axis.clone().cross(out),ring=[]
    for(let i=0;i<position.count;i++){
      if(!include(i))continue
      const qx=PTS[3*i]-from.x,qy=PTS[3*i+1]-from.y,qz=PTS[3*i+2]-from.z,t=qx*axis.x+qy*axis.y+qz*axis.z
      if(t<.45*length||t>.95*length)continue
      const x=qx*side.x+qy*side.y+qz*side.z,y=qx*out.x+qy*out.y+qz*out.z
      if(x*x+y*y<256*width)ring.push([x,y])
    }
    if(ring.length<18)return
    let best=Infinity,wide=0,turn=0
    for(let a=-90;a<90;a+=3){
      const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);let lo=Infinity,hi=-Infinity
      for(const [x,y] of ring){const r=x*s+y*c;lo=Math.min(lo,r);hi=Math.max(hi,r)}
      const w=hi-lo;wide=Math.max(wide,w)
      if(Math.abs(a)<=36&&w<best){best=w;turn=a}
    }
    // A round thumb says nothing; leave it where thumbs usually look.
    if(best<.94*wide)out.applyAxisAngle(axis,-turn*Math.PI/180)
  }
  const digits=[],pads=chains.map(([base,pip,dip,end],index)=>{
    const d=!shape.opposed?Math.round(4*index/last):index>last||index===0?0:1+Math.round(3*(index-1)/(last-1))
    const lone=shape.opposed&&!d
    const slot=index<5?index:index+1
    const shaft=dip.distanceTo(pip)
    if(shaft<3)throw RangeError('Coincident joints')
    const s=clamp(shaft/shape.shaft[d],.55,1.65)
    let R=shape.radius[d]*Math.sqrt(s)
    const axis=(end??dip).clone().sub(end?dip:pip).normalize()
    const outward=face.clone().projectOnPlane(axis).normalize()
    // A thumb is turned: its pad looks across the palm at the fingers, not
    // the way the palm looks. The end of a thumb is flatter from nail to pad
    // than from side to side, so its thin way through says exactly where.
    if(lone)padSide(outward.copy(across).multiplyScalar(index>last?-1:1).addScaledVector(face,.15).projectOnPlane(axis).normalize(),
      dip,axis,end?dip.distanceTo(end):shape.pad[d]*s)
    const lateral=axis.clone().cross(outward)
    // Fit the cross section instead of assuming a long finger is also wide.
    let ring=[];const near=[],q=new Vector3()
    for(let i=0;i<position.count;i++){
      if(!include(i))continue
      const qx=PTS[3*i]-dip.x,qy=PTS[3*i+1]-dip.y,qz=PTS[3*i+2]-dip.z,z=qx*axis.x+qy*axis.y+qz*axis.z
      if(z<0||z>shaft*.45)continue
      const x=qx*lateral.x+qy*lateral.y+qz*lateral.z,y=qx*outward.x+qy*outward.y+qz*outward.z
      const far=Math.hypot(x,y);if(far<14*R)ring.push([x,y])
      if(far<40*R)near.push([x,y,far])
    }
    // No skin where a person's finger would have it: a drawn character's is
    // fatter than that. Take the skin nearest its line instead.
    // Ask the pad's side, as the roots of a nail or claw lie inside the other.
    near.sort((a,b)=>a[2]-b[2]);const front=near.filter(v=>v[1]>Math.abs(v[0])),first=front[Math.floor(.1*front.length)]?.[2]??0
    if(front.length>=6&&first>11*R)ring=near.filter(v=>v[2]<1.4*first)
    if(ring.length>=18){
      const extent=j=>{
        const values=ring.map(v=>v[j]).sort((a,b)=>a-b)
        const lo=values[Math.floor(.08*values.length)],hi=values[Math.floor(.92*values.length)]
        return [(hi+lo)/2,(hi-lo)/2]
      }
      const [x,rx]=extent(0),[y,ry]=extent(1)
      if(rx>3&&ry>3){
        let most=1.42*R,off=3
        // Thicker than any person's: a drawn character's finger, or a
        // neighbour caught in the ring. The middle of the finger from nail
        // to pad holds no neighbour, so it says which.
        if((rx+ry)/15.4>most){
          const deep=ring.filter(v=>Math.abs(v[0]-clamp(x,-3,3))<2.5*R).map(v=>v[1]),thick=deep.length>5?(Math.max(...deep)-Math.min(...deep))/2:0
          most=clamp(thick/7.7,most,3.2*R);off=Math.max(3,3*most/(1.42*R))
        }
        R=clamp((rx+ry)/15.4,.8*R,most)
        dip.addScaledVector(lateral,clamp(x,-off,off)).addScaledVector(outward,clamp(y,-off,off))
      }
    }
    const len=end?Math.max(5,dip.distanceTo(end)-5*R):shape.pad[d]*s
    profile.digits.push(s)
    const b={d,slot,R,len,frames:[{length:shaft},{}]}
    let p=padShape(b,profile)
    // A real fingertip may reach further than its joints suggest, and prints
    // go right over the top to the nail. Measure where this one ends.
    let top=0
    for(let i=0;i<position.count;i++){
      if(!include(i))continue
      const qx=PTS[3*i]-dip.x,qy=PTS[3*i+1]-dip.y,qz=PTS[3*i+2]-dip.z,t=qx*axis.x+qy*axis.y+qz*axis.z
      if(t>top&&t<len+16*R&&Math.hypot(qx*lateral.x+qy*lateral.y+qz*lateral.z,qx*outward.x+qy*outward.y+qz*outward.z)<5*R)top=t
    }
    if(top>len){
      b.len=clamp(len+top-(p.end+p.cap),.85*len,1.5*len)
      p=padShape(b,profile)
    }
    // The ridges close over the top of a finger just under the nail, not at
    // the middle of its end. That is where the skin along the middle has
    // turned some 40 degrees past facing straight ahead: find how far back
    // it lies, in thicknesses of the finger. A shape with no such place
    // keeps the usual.
    let turned=0,much=0;const under=[],round=[]
    for(let i=0;i<position.count;i++){
      if(!include(i))continue
      const qx=PTS[3*i]-dip.x,qy=PTS[3*i+1]-dip.y,qz=PTS[3*i+2]-dip.z
      if(qx*axis.x+qy*axis.y+qz*axis.z<.75*top)continue
      const x=qx*lateral.x+qy*lateral.y+qz*lateral.z,y=qx*outward.x+qy*outward.y+qz*outward.z
      if(Math.abs(x)>8*R||y>0||y<-8.5*R)continue
      q.set(NRM[3*i],NRM[3*i+1],NRM[3*i+2])
      const up=q.dot(outward)
      // One broken point in a model must not spoil the average for the finger.
      if(!Number.isFinite(x+y+up))continue
      round.push([x,y,up]);if(y<-1.2*R&&up>.3)under.push([i,x,y,up])
      if(Math.abs(x)>1.2*R)continue
      const w=Math.exp(-(((Math.atan2(-q.dot(outward),q.dot(axis))-.7)/.17)**2))
      turned+=w*y;much+=w
    }
    // A tip that swells out like a bulb has its pad at the middle of the
    // bulb, not at the usual place along the finger. People's only taper.
    const deep=(from,to)=>{
      let lo=0,hi=0
      for(let i=0;i<position.count;i++){
        if(!include(i))continue
        const qx=PTS[3*i]-dip.x,qy=PTS[3*i+1]-dip.y,qz=PTS[3*i+2]-dip.z,t=qx*axis.x+qy*axis.y+qz*axis.z;if(t<from||t>to)continue
        const y=qx*outward.x+qy*outward.y+qz*outward.z;if(Math.abs(qx*lateral.x+qy*lateral.y+qz*lateral.z)>2.5*R||Math.abs(y)>14*R)continue
        lo=Math.min(lo,y);hi=Math.max(hi,y)
      }
      return hi-lo
    }
    const neck=deep(-.35*shaft,-.2*shaft);let all=0,sum=0
    const bulb=deep(.3*b.len,.7*b.len)
    // Deeper than the finger is thick, or thickest past its end, is not a
    // tip but what lies beside it.
    if(neck>0&&bulb>1.25*neck&&bulb<26*R)for(let k=0;k<16;k++){
      const t=(k+.5)/16*top,w=Math.max(0,deep(t-top/32,t+top/32)-1.1*neck);all+=w;sum+=w*t
    }
    if(all>0&&sum/all<.9*b.len)b.heart=sum/all
    // At most 2.2 times the usual. Further back than that (about 7.9) the
    // planes that cut the cap ring round a point in front of where the ridges
    // close, and a ring mark shows on open skin (slice, in pads.js).
    b.lean=much>.5?clamp((p.h-turned/much)/R+.3,LEAN,2.2*LEAN):LEAN
    p=padShape(b,profile)
    digits.push(b)
    return {slot,d,lone,under:under.filter(([,x,y,up])=>round.some(o=>o[1]>y+.2&&Math.abs(o[0]-x)<1&&o[2]<up-.4)),dip,axis,outward,lateral,chain:[base,pip,dip],line:[base,pip,dip,dip.clone().addScaledVector(axis,p.len)],p}
  })
  const offset=mid.clone().sub(wrist).dot(across)
  // The lower finger segments ride on the palm chart. Give the ridge
  // grower each finger's line on that chart so it can run ridges across it.
  const flat=p=>{const q=p.clone().sub(wrist);return [(q.dot(across)-offset)/width,q.dot(forward)/palm]}
  // Long fingers carry the palm's ridges further up than people's do, so
  // that these still reach the place where the fingertip's take over.
  const high=Math.max(...pads.filter(f=>!f.lone).map(f=>flat(f.dip.clone().addScaledVector(f.axis,-.3*f.p.shaft))[1]))+2
  if(high>shape.box[3]&&high<2*shape.box[3])profile.reach=Math.ceil(high)
  profile.shafts=pads.filter(f=>!f.lone).map(f=>f.chain.map(flat))
  // How far a point is from a digit's line. `away` is left pointing from
  // the line to the point.
  const away=new Vector3(),lines=new Map()
  const reach=(p,chain)=>{
    let l=lines.get(chain)
    if(!l){l=[];for(let s=0;s<chain.length-1;s++){const a=chain[s],b=chain[s+1],x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;l.push(a.x,a.y,a.z,x,y,z,x*x+y*y+z*z)}lines.set(chain,l)}
    let best=Infinity
    for(let k=0;k<l.length;k+=7){
      const bx=l[k+3],by=l[k+4],bz=l[k+5];let x=p.x-l[k],y=p.y-l[k+1],z=p.z-l[k+2]
      const t=clamp((x*bx+y*by+z*bz)/l[k+6],0,1);x+=bx*-t;y+=by*-t;z+=bz*-t
      const far=Math.sqrt(x*x+y*y+z*z)
      if(far<best){best=far;away.x=x;away.y=y;away.z=z}
    }
    return best
  }
  // A nail that is part of the mesh gives itself away by its underside:
  // behind the finger's line, and facing the pad again where the skin before
  // it had already turned away. Leave out what is on a finger alongside.
  for(const pad of pads)pad.under=pad.under.filter(([i])=>{
    const at=new Vector3().fromBufferAttribute(position,i).divideScalar(unitsPerMM),far=reach(at,pad.line)-7.5*pad.p.R
    return pads.every(o=>o===pad||reach(at,o.line)-7.5*o.p.R>far)
  })
  // A rig with a finger missing can name another in its place. Two prints on
  // one finger would tear each other up: the first one has it.
  chains.forEach((c,i)=>{pads[i].twin=chains.slice(0,i).some(o=>o[1].distanceTo(c[1])<.5&&o[2].distanceTo(c[2])<.5)})
  const v=new Vector3(),n=new Vector3(),q=new Vector3(),uv=[],samples=[],links=[],tips=[],rims=[],slopes=[],skin=[],both=new Map()
  // How much of the palm chart lies on a point: [u, v, weight]. `down` is
  // where, in segments below the last joint, a finger's part of it starts
  // and where it is whole.
  const NOTHING=[0,0,0]
  const onPalm=(v,n)=>{
    q.copy(v).sub(wrist)
    const x=(q.dot(across)-offset)/width,y=q.dot(forward)/palm
    // A cupped thumb mound can project well beyond the centre plane.
    // Ease the front cutoff on the thumb side, keeping the dorsal guard.
    const lift=G.lift??[0,0,0,0,0,0]
    const mound=G.lift?ramp(lift[0],lift[1],landmarks.secondThumb?Math.abs(x):-x)*ramp(lift[2],lift[3],y):0
    const z=q.dot(face)/width,facing=n.dot(face)
    // Whatever is multiplied by nothing need not be worked out.
    const ends=ramp(G.root[0],G.root[1],y),behind=ramp(G.back[0],G.back[1],z),before=ramp(G.front[0]+lift[4]*mound,G.front[1]+lift[5]*mound,z)
    if(ends===0||behind===0||before===0)return NOTHING
    const turned=ramp(-.05,.62,facing)
    // Fingers: within reach of a finger's line, up to its pad chart.
    let finger=0
    if(y>G.digits[0]&&turned>0)for(const {lone,dip,axis,chain,p} of pads){
      if(lone)continue
      const t=q.copy(v).sub(dip).dot(axis)
      // The joint centres lie toward the back of the finger, and the
      // lowest segment is the thickest: allow for both.
      const much=ramp(HAND_OVER[0]*p.shaft,HAND_OVER[2]*p.shaft,t);if(much>finger)finger=Math.max(finger,ramp(19,14,reach(v,chain)/p.R)*much)
    }
    // The palm proper has its edges and the back of the hand to stop it,
    // so a steep slope inside it, as on the thumb mound, still counts.
    // A finger is round and has only its facing to end the chart. The
    // shader wears the ridges down across that band, so it is a wide one.
    const region=Math.max(ramp(G.side[0],G.side[1],Math.abs(x))*ramp(G.top[0],G.top[1],y)*ramp(.02,.22,facing),
      finger*ramp(G.digits[1],G.digits[2],y)*turned)
    // Z is measured from the wrist joint, which sits well inside the arm:
    // the pads of the palm stand some way in front of it.
    return [.5+x*.01,.1+y*.01,ends*region*behind*before]
  }
  for(let i=0;i<position.count;i++){
    if(!include(i))continue
    v.set(PTS[3*i],PTS[3*i+1],PTS[3*i+2])
    if(v.distanceToSquared(wrist)>(palm*G.far)**2)continue
    n.set(NRM[3*i],NRM[3*i+1],NRM[3*i+2]).normalize()
    // Skin belongs to the digit whose surface it lies nearest: the distance
    // to the digit's line, less its thickness. Where digits touch, that is
    // a close call, and the skin's facing settles it: skin faces straight
    // away from the line of its own digit, and across or toward the line of
    // its neighbour. Count each bit of turning away as millimetres further
    // off. Only the owner's pad chart may take the skin: short fat digits
    // packed in a row would otherwise print on each other.
    let owner,nearest=Infinity
    for(const pad of pads){
      if(pad.twin)continue
      const far=reach(v,pad.line)
      const r=far-7.5*pad.p.R+6*(1-(far>1e-6?n.dot(away)/far:1))
      if(r<nearest){nearest=r;owner=pad}
    }
    let best=Infinity,sample
    for(const pad of pads){
      if(pad!==owner)continue
      const {slot,lone,under,dip,axis,outward,lateral,p}=pad
      q.copy(v).sub(dip)
      const t=q.dot(axis),x=q.dot(lateral),y=q.dot(outward)
      const dist=Math.hypot(x,y,Math.max(0,t-p.len))/p.R
      if(t<-1.6*p.shaft||dist>1.6*G.girth[0]||dist>=best)continue
      // A finger's pad chart hands over to the palm chart around the middle
      // of the segment, and both are there while it does. The thumb has
      // nothing below it: its ridges sink away toward its base.
      const mask=(lone?ramp(-.96*p.shaft,-.45*p.shaft,t):ramp(HAND_OVER[2]*p.shaft,HAND_OVER[1]*p.shaft,t))*ramp(-.3,.3,n.dot(outward)+(t>0?.8*Math.max(0,n.dot(axis)):0))*ramp(G.girth[0],G.girth[1],dist)
      // Lean the chart back as it nears the tip, to close just under the nail.
      const back=p.lean*leanAt(p,t)
      chartAt(uv,0,p,1.56*x/p.R,-1.56*(y+back)/p.R,113+t*(t<0?51/p.shaft:31/p.len),mask)
      // Skin past the edge of the print has a place on its chart as well, so
      // that a triangle across the edge runs true between its corners.
      rims.push([i,slot,uv[0],uv[1]])
      // All of a pad chart's columns meet at one point on the end of the
      // finger. There a triangle cannot run between its corners' chart
      // coordinates, so it gets flat ones, centred on that point, as well.
      if(uv[1]>.5){const a=(uv[0]-.5)*span,r=1-uv[1];tips.push([i,r*Math.sin(a),r*Math.cos(a)])}
      if(!mask||t<(lone?-.96:HAND_OVER[2])*p.shaft||dist>G.girth[0]||y<(t>.6*p.len?Math.min(-5.5,p.h-p.lean*p.R-1):-2.6))continue
      // On a nail, or under one.
      if(y<0&&t>.5*p.len&&under.some(u=>y<u[2]+.15&&Math.abs(x-u[1])<1))continue
      sample=[i,slot,...uv];best=dist
    }
    const [pu,pv,m]=onPalm(v,n)
    if(m)slopes.push([i,n.dot(across),n.dot(forward)])
    if(!sample&&m)sample=[i,5,pu,pv,m]
    else if(sample&&!owner.lone&&m){links.push([i,pu,pv,m]);both.set(i,[sample[1],sample[2],sample[3],pu,pv])}
    if(sample)samples.push(sample)
    // The print chart stops at the pad. Continue the tissue around the
    // dorsal side and the proximal phalanges without painting them.
    q.copy(v).sub(wrist)
    const along=q.dot(forward)/palm
    const S=G.skin
    const edge=ramp(S[0],S[1],along)*ramp(S[2],S[3],along)*ramp(S[4],S[5],Math.abs(q.dot(across))/width)
      *ramp(S[6],S[7],Math.abs(q.dot(face))/width)
    if(sample||edge>0)skin.push(sample?[...sample.slice(0,4),Math.max(sample[4],edge)]:[i,n.dot(face)>0?0:-1,.5,.5,edge])
  }
  // Where a finger's own chart and the palm's lie on the same skin, say
  // which point of the one is which of the other, at every cell of the
  // palm's ridge grid, so the palm can carry the finger's ridges on.
  const [X0,Y0,X1]=shape.box,cell=100/PALM_CELLS,cols=Math.round((X1-X0)/cell)+1,join=new Map()
  const index=geometry.index,corners=index?index.count:position.count
  for(let t=0;t<corners;t+=3){
    const c=[0,1,2].map(j=>both.get(index?index.getX(t+j):t+j))
    if(!c[0]||!c[1]||!c[2]||c[0][0]!==c[1][0]||c[0][0]!==c[2][0])continue
    const g=c.map(p=>[(p[3]*100-50-X0)/cell,(p[4]*100-10-Y0)/cell]),area=(g[1][0]-g[0][0])*(g[2][1]-g[0][1])-(g[2][0]-g[0][0])*(g[1][1]-g[0][1])
    if(Math.abs(area)<1e-9)continue
    for(let y=Math.ceil(Math.min(g[0][1],g[1][1],g[2][1]));y<=Math.max(g[0][1],g[1][1],g[2][1]);y++)for(let x=Math.ceil(Math.min(g[0][0],g[1][0],g[2][0]));x<=Math.max(g[0][0],g[1][0],g[2][0]);x++){
      const w1=((x-g[0][0])*(g[2][1]-g[0][1])-(g[2][0]-g[0][0])*(y-g[0][1]))/area,w2=((g[1][0]-g[0][0])*(y-g[0][1])-(x-g[0][0])*(g[1][1]-g[0][1]))/area,w0=1-w1-w2
      if(w0<-1e-6||w1<-1e-6||w2<-1e-6||x<1||x>=cols-1||y<1)continue
      const k=y*cols+x;join.set(k,[k,c[0][0],w0*c[0][1]+w1*c[1][1]+w2*c[2][1],w0*c[0][2]+w1*c[1][2]+w2*c[2][2]])
    }
  }
  profile.join=[...join.values()]
  if(!samples.length)throw Error('No palm-facing vertices. Check landmarks and palm normal.')
  // The palm chart, in mesh-local units, for layers that share this fit.
  const back=v=>v.clone().multiplyScalar(unitsPerMM).toArray()
  const frame={wrist:back(wrist),across:across.toArray(),forward:forward.toArray(),normal:face.toArray(),
    width,length:palm,offset}
  // The end of each digit, for whatever is drawn there: its last joint, the way it runs, the way its pad looks, and how
  // thick it is next to a person's. under: how many points lie on the underside of a nail that is part of the mesh.
  const ends=pads.filter(f=>!f.twin).map(({d,dip,axis,outward,p,under})=>({digit:d,under:under.length,dip:back(dip),axis:axis.toArray(),outward:outward.toArray(),R:p.R}))
  return {samples,links,tips,rims,slopes,profile,digits,skin,frame,ends}
}

// The palm chart is a canonical 100 by 100 palm. X runs across the hand,
// negative toward the thumb; Y runs from the wrist (0) toward the fingers.
// 60 units span the index to little knuckles, 75 reach from the wrist to
// that knuckle line. Z is millimetres out of the palm, scaled like X.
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
