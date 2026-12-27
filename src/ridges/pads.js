import {stream,PEOPLE} from './print.js'
import {tipShape} from './plate.js'
import {sweep,union,unit,ramp} from './volume.js'
import {partNamed} from './parts.js'

// Runs inside the map worker. No Three.js here.
// Material atlas, not a bitmap of a person's print. Each chart contains a
// straightened distal pad, its flanks, cap and part of the adjoining shaft.
// A pose moves the tissue with its print. Only a change of fit regrows it.
const W=113,H=129,N=W*H,TAU=2*Math.PI
export const span=4.66
const limit=1.56
// In a polar chart all columns end at one point. Carry that point
// around the cap and off the visible pad. The turn and its derivative
// are zero at the seam with the shaft. Units are radians.
const CAP_TURN=.53
// How far behind a digit's line its ridges close over the tip, in
// thicknesses: at least LEAN, more where the nail sits further back.
export const LEAN=3.6
export const leanAt=(p,t)=>ramp(.3*p.len,p.end+.8*p.cap,t)*p.R
export function padShape(b,profile){
 const {R,len,d}=b,pads=profile.anatomy.pads
 const part=partNamed(profile.part)
 const shaft=b.frames.at(-2).length,{cap,end,h,roll,width}=tipShape(d,R,len,pads,part.tip)
 const start=(part.opposed&&!d?.98:.78)*shaft,total=start+end+limit*cap
 return {d,R,len,turn:part.opposed?CAP_TURN:0,coreDensity:part.opposed?(profile.flow?.coreDensity??1.15):1,lean:b.lean??LEAN,...(b.heart?{heart:b.heart}:{}),cap,end,h,roll,width,start,total,shaft,pads,flow:profile.flow,pitch:part.pitch,along:part.along,knuckle:Math.sqrt(profile.anatomy.knuckles)}
}
export function chartAt(a,i,p,x,z,s,w){
 // x,z are dimensionless local coordinates. Put the cap pole at the
 // actual centre of the terminal sweep instead of the joint endpoint.
 const t=s<113?(s-113)*p.shaft/51:(s-113)*p.len/31
 const side=x*p.R/1.56-p.roll*ramp(0,p.end,t),front=-z*p.R/1.56-p.h*ramp(0,p.end,t)
 let ahead=Math.max(0,t-p.end),out=front
 if(ahead&&p.turn){
  const swing=p.turn*ahead*ahead/(side*side+front*front+ahead*ahead)
  const c=Math.cos(swing),s=Math.sin(swing)
  out=front*c+ahead*s
  ahead=ahead*c-front*s
 }
 const theta=Math.atan2(side,out),rad=Math.sqrt(side*side+out*out)
 const beta=Math.atan2(ahead,rad)
 const v=(p.start+Math.min(t,p.end)+beta*p.cap)/p.total
 // Not held inside the tile: skin just past the print's edge needs true
 // coordinates too, or a triangle across the edge smears the ridges.
 a[i]=theta/span+.5;a[i+1]=v
 a[i+2]=w*ramp(.012,.18,v)*(1-ramp(1.79+.3*ramp(.8,1.4,beta),2.26,Math.abs(theta)))
 if(p.turn)a[i+2]*=1-ramp(1.17,1.47,beta)
}

// Ray-intersect the same elliptical primitives as the distal SDF in an
// unflexed frame. The grid contracts on the dome. Measure both metric
// axes and shear in 3D rather than treating UV distance as millimetres.
function chart(p){
 const {R,shaft,cap,end,start,total,len,pads,knuckle}=p
 const v=(y,z=0)=>[0,y,z]
 const m=v(-.41*shaft),base=v(0),b=[.24*p.roll,.638*len,.94*R],c=[p.roll,end,p.h],axis=[1,0,0]
 const a0=sweep(v(-shaft),m,(p.d?8.61*knuckle*knuckle:9.56)*R,7.72*R,0,axis,.975)
 const a1=sweep(m,base,7.72*R,7.56*R*knuckle,1.8*R)
 const a2=sweep(base,b,7.46*R,6.91*R*pads,2.23*R,axis,1.043)
 const a3=sweep(b,c,6.94*R*pads,cap,1.6*R,axis,p.width)
 const xyz=new Float32Array(N*3)
 for(let j=0;j<H;j++){
  const t=total*j/(H-1)-start,u=Math.min(t,end),ang=(t-u)/cap
  const x0=p.roll*ramp(0,end,t),height=p.h*ramp(0,end,t)
  for(let i=0;i<W;i++){
   const angle=(i/(W-1)-.5)*span,x=Math.sin(angle)*Math.cos(ang),up=Math.sin(ang),out=Math.cos(angle)*Math.cos(ang)
   let y=up,z=out
   if(p.turn&&ang>0){
    // Inverse of chartAt. This fixed point contracts by at most CAP_TURN.
    for(let n=0;n<14;n++){
     const swing=p.turn*y*y,c=Math.cos(swing),s=Math.sin(swing)
     const next=up*c+out*s
     z=out*c-up*s
     if(Math.abs(next-y)<1e-8){y=next;break}
     y=next
    }
   }
   const z0=height-(p.lean-LEAN)*leanAt(p,u+cap*Math.max(0,y))
   let r=7*R
   for(let k=0;k<4;k++){
    const A=x0+r*x,B=u+r*y,C=z0+r*z
    let f=union(a0.distance(A,B,C),a1.distance(A,B,C),a1.join)
    f=union(f,a2.distance(A,B,C),a2.join)
    r-=union(f,a3.distance(A,B,C),a3.join)
   }
   const k=3*(i+j*W)
   xyz[k]=x0+r*x;xyz[k+1]=u+r*y;xyz[k+2]=z0+r*z
  }
 }
 return xyz
}
function metric(P,i,dx,dy){
 const k=3*i
 const x=(P[k+dx[1]]-P[k+dx[0]])*dx[2],y=(P[k+dx[1]+1]-P[k+dx[0]+1])*dx[2],z=(P[k+dx[1]+2]-P[k+dx[0]+2])*dx[2]
 const a=(P[k+dy[1]]-P[k+dy[0]])*dy[2],b=(P[k+dy[1]+1]-P[k+dy[0]+1])*dy[2],c=(P[k+dy[1]+2]-P[k+dy[0]+2])*dy[2]
 const u=Math.sqrt(x*x+y*y+z*z),h=(a*x+b*y+c*z)/u
 return [u,h,Math.sqrt(Math.max(.00001,a*a+b*b+c*c-h*h))]
}
const left=[0,3,1],right=[-3,0,1],middle=[-3,3,.5]
const lower=[0,3*W,1],upper=[-3*W,0,1],center=[-3*W,3*W,.5]
const blank=()=>new Float32Array(N)
const wave=Uint8Array.from({length:4096},(_,i)=>{
 const h=Math.cos(TAU*i/4096)
 return Math.round(128+119*h-8*Math.cos(TAU*i/2048)-5*Math.cos(TAU*i*3/4096))
})
// Sample sweat openings on ridge summits after phase relaxation. Use the
// surface metric for both exclusion radii and the small annular lip. Keep
// centres off the chart pole where one pixel spans almost no arc length.
function sweat(pixels,dx,dy,shear,id,K,openings){
 const TW=(W-1)*K,TH=(H-1)*K
 let seed=132847+id*174517,pores=0
 const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const occupied=new Uint8Array(pixels.length)
 for(let j=0;j<35400;j++){
  const x=5+Math.floor(next()*(TW-10)),y=5+Math.floor(next()*(TH-10)),o=x+y*TW
  if(occupied[o]||pixels[o]<234)continue
  const k=Math.floor(y/K)*W+Math.floor(x/K)
  const u=dx[k]/K,v=dy[k]/K,h=shear[k]/K
  if(u*K<.16||v*K<.16)continue
  const spacing=.32+next()*.24,diam=.087+next()*.06
  const rad=Math.min(17*K/5,Math.ceil(spacing/Math.min(u,v)*(1+Math.abs(h/v))))
  const depth=46+next()*64
  for(let b=-rad;b<=rad;b++)for(let a=-rad;a<=rad;a++){
   if(x+a<0||x+a>=TW||y+b<0||y+b>=TH)continue
   const r2=(a*u+b*h)**2+(b*v)**2
   if(r2>spacing*spacing)continue
   const i=o+b*TW+a
   occupied[i]=1
   const d=r2/(diam*diam)
   if(d>1.14)continue
   // Sparse coverage for the close-up shader, from the very same holes
   // as the relief. Store coverage in the low byte of each texel index.
   if(openings&&d<.5){
    const coverage=Math.round(255*(depth/110)*Math.exp(-8*d))
    if(coverage)openings.push(256*i+coverage)
   }
   const delta=18*Math.exp(-4*d)-depth*Math.exp(-13*d)
   pixels[i]=Math.max(0,Math.min(255,Math.round(pixels[i]+delta)))
  }
  pores++
 }
 return pores
}
// Phase is bilinear inside each grid cell. A ridge ending is a phase
// singularity: the cell that holds one cannot agree with every neighbour,
// and the mismatch used to show as a square step one cell long. Mark every
// cell that disagrees with a neighbour, and the ring of cells around it.
// Inside the marked cells the four nearest cells are blended, each
// extrapolated to the pixel, so the surface is continuous and ridges taper.
export function findTrouble(W,H,{phi,U,V,C}){
 const cw=W-1,ch=H-1
 const phase=(k,h,v)=>phi[k]+v*V[k]+(U[k]+v*C[k])*h
 const differ=(p,q)=>Math.abs(Math.cos(p)-Math.cos(q))>.1
 const kink=(k,l)=>Math.hypot(U[k]-U[l],V[k]-V[l])>.25*Math.hypot(U[k],V[k])
 const cut=new Uint8Array(W*H),trouble=new Uint8Array(W*H)
 for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){
  const k=y*W+x
  for(const f of [.25,.5,.75]){
   if(x<cw-1&&differ(phase(k,1,f),phase(k+1,0,f)))cut[k]=cut[k+1]=1
   if(y<ch-1&&differ(phase(k,f,1),phase(k+W,f,0)))cut[k]=cut[k+W]=1
  }
  // Two cells can meet cleanly on their edge and still turn at very
  // different rates, as beside a ridge ending. Blend those too.
  if(x<cw-1&&kink(k,k+1))cut[k]=cut[k+1]=1
  if(y<ch-1&&kink(k,k+W))cut[k]=cut[k+W]=1
 }
 for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){
  if(!cut[y*W+x])continue
  for(let j=Math.max(0,y-1);j<=Math.min(ch-1,y+1);j++)
   for(let i=Math.max(0,x-1);i<=Math.min(cw-1,x+1);i++)trouble[j*W+i]=1
 }
 return trouble
}
// Ridge endings. Where a ridge runs out, the phase winds once round a
// point (a dislocation). Drawn from the cells, that point shows as a hook
// into the next ridge, or a smudge. Real skin keeps its ridges evenly
// spaced round it: the two neighbours run on, and the ridge between them
// narrows and sinks to nothing. So near each one the field is replaced by
// the exact field of a dislocation, moved along the ridge spacing (by at
// most half a ridge, which leaves the field further out as it was) until
// the ridge, not the furrow, is the one that ends there. One in four is
// left a clean fork instead, as on a real print. Two endings close
// together, as at each end of a short ridge, share one field.
const ENDS=.75,wrap=a=>a-TAU*Math.round(a/TAU)
export function findEndings(W,H,{phi,U,V},fx,fy,seed=1){
 const same=(k,l)=>fx[k]*fx[l]+fy[k]*fy[l]>=0
 let raw=[]
 for(let y=2;y<H-3;y++)for(let x=2;x<W-3;x++){
  const k=y*W+x
  if(!same(k,k+1)||!same(k,k+W)||!same(k,k+W+1))continue
  const n=Math.round((U[k]+V[k+1]-U[k+W]-V[k])/TAU)
  if(n===1||n===-1)raw.push({x:x+.5,y:y+.5,s:n})
 }
 // A phase step read the wrong way round on one edge shows as two
 // opposite windings either side of it. Drop those.
 const gone=new Set()
 for(let i=0;i<raw.length;i++)for(let j=i+1;j<raw.length;j++){
  const a=raw[i],b=raw[j]
  if(a.s!==b.s&&!gone.has(i)&&!gone.has(j)&&Math.hypot(a.x-b.x,a.y-b.y)<1.01){gone.add(i);gone.add(j)}
 }
 raw=raw.filter((_,i)=>!gone.has(i))
 const theta=(x,y,c)=>Math.atan2(y-c.y,x-c.x)
 // The gradient the ridges would have without the endings, near each one.
 const smooth=(group,r0,r1)=>{
  const c=group[0],ref=Math.floor(c.y)*W+Math.floor(c.x)
  let gx=0,gy=0,m=0
  for(let y=Math.floor(c.y-r1-1);y<=c.y+r1+1;y++)for(let x=Math.floor(c.x-r1-1);x<=c.x+r1+1;x++){
   if(x<0||y<0||x>=W-1||y>=H-1)continue
   const k=y*W+x,d=Math.min(...group.map(q=>Math.hypot(x-q.x,y-q.y)))
   if(d<r0||d>r1||!same(ref,k))continue
   let u=U[k],v=V[k]
   for(const q of group){
    const ax=x+.5-q.x,ay=y-q.y,bx=x-q.x,by=y+.5-q.y
    u-=q.s*-ay/(ax*ax+ay*ay);v-=q.s*bx/(bx*bx+by*by)
   }
   gx+=u;gy+=v;m++
  }
  return m>3?[gx/m,gy/m]:null
 }
 // Pair each ending with its nearest if they are close: they share a field.
 const units=[],taken=new Set()
 const near=c=>{let b=-1,d=Infinity;raw.forEach((q,i)=>{const e=Math.hypot(q.x-c.x,q.y-c.y);if(q!==c&&e<d){d=e;b=i}});return [b,d]}
 raw.forEach((c,i)=>{
  if(taken.has(i))return
  const [j,d]=near(c)
  const g0=smooth([c],2,4.5)
  if(!g0)return
  const pitch=TAU/Math.hypot(...g0),rin=Math.max(1.8,1.6*pitch),rout=rin+2*pitch
  const pair=j>=0&&!taken.has(j)&&d<2*rout&&near(raw[j])[0]===i
  const group=pair?[c,raw[j]]:[c]
  taken.add(i);if(pair)taken.add(j)
  // Close neighbours bend the ridges between them. The nearer the next
  // ending, the smaller the patch that is redrawn.
  units.push({group,near:pair?Infinity:d,rin,rout})
 })
 const out=[]
 const fitted=(group,rin,rout,agree)=>{
  const g=smooth(group,rin,rout+1)
  if(!g)return null
  // The constant, from the field round the outside.
  const ref=Math.floor(group[0].y)*W+Math.floor(group[0].x)
  let re=0,im=0,m=0
  for(let y=Math.floor(Math.min(...group.map(q=>q.y))-rout);y<=Math.max(...group.map(q=>q.y))+rout;y++)
   for(let x=Math.floor(Math.min(...group.map(q=>q.x))-rout);x<=Math.max(...group.map(q=>q.x))+rout;x++){
    if(x<0||y<0||x>=W||y>=H)continue
    const k=y*W+x,d=Math.min(...group.map(q=>Math.hypot(x-q.x,y-q.y)))
    if(d<rin||d>rout||!same(ref,k))continue
    let a=phi[k]-g[0]*x-g[1]*y
    for(const q of group)a-=q.s*theta(x,y,q)
    re+=Math.cos(a);im+=Math.sin(a);m++
   }
  return m<4||Math.hypot(re,im)<agree*m?null:{group,g,B:Math.atan2(im,re),rin,rout}
 }
 // The largest patch the ridges round an ending agree on. A pair that does
 // not agree is tried again as two. Where endings crowd, redrawing one bends
 // the ridges between them: there the ridges keep their paths (a patch of no
 // size), and only taper, if what runs out is plainly a ridge or a furrow.
 const patch=(group,rin,rout,near)=>{
  if(rout<=near){const unit=fitted(group,rin,rout,.6);if(unit)return [unit]}
  if(.7*rout<=near){const unit=fitted(group,.7*rin,.7*rout,.85);if(unit)return [unit]}
  if(group.length>1)return group.flatMap(q=>patch([q],rin,rout,near))
  const [q]=group,g=smooth(group,1,3)
  if(!g)return []
  const l2=g[0]**2+g[1]**2,rise=[.6,1,1.4].reduce((sum,a)=>{
   const u=q.x+a*TAU*q.s*g[1]/l2,v=q.y-a*TAU*q.s*g[0]/l2,x=Math.floor(u),y=Math.floor(v)
   if(x<0||y<0||x>=W-1||y>=H-1)return sum
   const k=y*W+x;return sum+Math.cos(phi[k]+(u-x)*U[k]+(v-y)*V[k])/3
  },0)
  return Math.abs(rise)<.3?[]:[{group,g,B:0,rin:-2,rout:-1,end:rise>0}]
 }
 for(const {group,g,B,rin,rout,end:runs} of units.flatMap(u=>patch(u.group,u.rin,u.rout,u.near))){
  const gl=Math.hypot(...g),gn=[g[0]/gl,g[1]/gl],pitch=TAU/gl
  const cores=group.map(q=>{
   let h=Math.imul(Math.round(q.x*16)+73856093*seed,19349663)^Math.imul(Math.round(q.y*16),83492791)
   h=Math.imul(h^h>>>13,1274126177)
   const end=runs??((h^h>>>16)>>>0)/4294967296<ENDS
   const e=[q.s*gn[1],-q.s*gn[0]]
   return {x:q.x,y:q.y,s:q.s,end,e,te:Math.atan2(e[1],e[0])}
  })
  if(rout>0)for(let it=0;it<3;it++)for(const q of cores){
   let rest=0
   for(const o of cores)if(o!==q)rest+=o.s*theta(q.x,q.y,o)
   const q0=group[cores.indexOf(q)]
   const shift=wrap((q.end?0:Math.PI)-q.s*q.te-B-g[0]*q0.x-g[1]*q0.y-rest)/gl
   q.x=q0.x+shift*gn[0];q.y=q0.y+shift*gn[1]
  }
  out.push({B,g,gn,pitch,rin,rout,cores})
 }
 // Which endings' fields reach each cell: up to the nearest four. Where
 // more than one reaches, they are blended, so no seam shows between them.
 const at=new Int32Array(4*W*H).fill(-1),best=new Float32Array(4*W*H).fill(Infinity)
 out.forEach((unit,n)=>{
  const r=Math.max(unit.rout,2.1*unit.pitch)+.75,d=new Map()
  for(const q of unit.cores)
   for(let y=Math.max(0,Math.floor(q.y-r));y<=Math.min(H-2,q.y+r);y++)
    for(let x=Math.max(0,Math.floor(q.x-r));x<=Math.min(W-2,q.x+r);x++){
     const k=y*W+x,e=Math.hypot(x+.5-q.x,y+.5-q.y)
     if(e>r)continue
     // Past the patch, only the strip the taper lies on.
     const dx=x+.5-q.x,dy=y+.5-q.y,m=.71/unit.pitch,a=(dx*q.e[0]+dy*q.e[1])/unit.pitch,b=(dx*q.e[1]-dy*q.e[0])/unit.pitch
     if(e>unit.rout+.75&&(a<-1.3-m||a>2.1+m||Math.abs(b)>.95+m))continue
     if(e<(d.get(k)??Infinity))d.set(k,e)
    }
  for(const [k,e] of d){
   let i=4*k+3
   if(e>=best[i])continue
   for(;i>4*k&&e<best[i-1];i--){best[i]=best[i-1];at[i]=at[i-1]}
   best[i]=e;at[i]=n
  }
 })
 return {units:out,at}
}
// The ending's own field at a point in cell units: phase, its gradient,
// how much of the ridge stands (amp) and how much of this field to use (w).
export function endingAt(unit,u,t){
 const {B,g,pitch,rin,rout,cores}=unit,eps=.15*pitch
 let phase=B+g[0]*u+g[1]*t,gx=g[0],gy=g[1],amp=1,dip=1,lift=0,d=Infinity
 for(const q of cores){
  const dx=u-q.x,dy=t-q.y,r2=dx*dx+dy*dy
  phase+=q.s*Math.atan2(dy,dx)
  gx-=q.s*dy/(r2+eps*eps);gy+=q.s*dx/(r2+eps*eps)
  d=Math.min(d,Math.sqrt(r2))
  // Along the ridge from its end, and across it, in ridge spacings.
  const a=(dx*q.e[0]+dy*q.e[1])/pitch,b=(dx*q.e[1]-dy*q.e[0])/pitch
  if(q.end){
   amp*=1-(1-ramp(-.4,2.1,a))*ramp(-.6,-.1,a)*Math.exp(-((b/.38)**2))
   lift+=.25*Math.exp(-((b/.42)**2)-(((a-.1)/.8)**2))
  }else dip*=1-.5*(1-ramp(-.2,.9,a))*ramp(-.6,-.1,a)*Math.exp(-((b/.38)**2))
 }
 return {phase,gx,gy,amp,dip,lift,w:1-ramp(rin,rout,d)}
}
// The height near an ending, 0 to 1, from the plain ridge's height there. A
// ridge that runs out loses height and width together, over two
// ridge spacings, and the furrows that meet round its tip close to an
// ordinary depth instead of a pit. Where a ridge forks, it is the furrow
// between the branches that starts shallow and thin.
const thinned=(h,amp)=>amp*Math.pow(Math.max(0,h),1+1.5*(1-amp))
export const settle=(h,{amp,dip,lift})=>{const e=thinned(h,amp);return 1-thinned(1-e-lift*(1-e),dip)}

// Blend weight toward the neighbour, from 0 at the cell centre to one half
// at the shared edge, with zero slope at both ends.
const share=f=>{const s=2*Math.abs(f-.5);return .5*s*s*(3-2*s)}
const LO=Math.min(...wave),HI=Math.max(...wave)
function raster(out,W,H,K,cells,shade,ends){
 const {phi,U,V,C}=cells,TW=(W-1)*K,cw=W-1,ch=H-1
 const phase=(k,h,v)=>phi[k]+v*V[k]+(U[k]+v*C[k])*h
 const trouble=findTrouble(W,H,cells)
 for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){
  const k=y*W+x,blend=trouble[k]
  for(let j=0;j<K;j++){
   const v=(j+.5)/K,o=(y*K+j)*TW+x*K,t=y+v
   const base=phi[k]+v*V[k],step=U[k]+v*C[k]
   const ey=v<.5?(y>0?-1:0):(y<ch-1?1:0),wy=share(v)
   for(let i=0;i<K;i++){
    const h=(i+.5)/K,u=x+h
    let value=shade(base+step*h,u,t)
    if(blend){
     const ex=h<.5?(x>0?-1:0):(x<cw-1?1:0),wx=share(h)
     const side=ex?shade(phase(k+ex,h-ex,v),u,t):value
     const far=ey?shade(phase(k+ey*W,h,v-ey),u,t):value
     const corner=ex&&ey?shade(phase(k+ex+ey*W,h-ex,v-ey),u,t):ex?side:far
     const near=value+wx*(side-value)
     value=near+wy*(far+wx*(corner-far)-near)
    }
    if(ends&&ends.at[4*k]>=0){
     let sum=0,weight=0
     const fields=[],sunk=(v,f)=>LO+settle((v-LO)/(HI-LO),f)*(HI-LO)
     for(const n of ends.at.subarray(4*k,4*k+4)){
      if(n<0)continue
      const f=endingAt(ends.units[n],u,t)
      fields.push(f)
      if(f.w>0){sum+=f.w*(sunk(shade(f.phase,u,t),f)-value);weight+=f.w}
     }
     if(weight>0)value+=sum/Math.max(1,weight)
     // The taper runs on past the patch, over the ridges as they were.
     for(const f of fields)value+=(1-f.w)*(sunk(value,f)-value)
    }
    out[o+i]=Math.round(value)
   }
  }
 }
}
const cache=new Map()
// Opposite phase windings create a short extra ridge between two
// endpoints. Add the gradient before relaxation so nearby lines can turn.
function branchPairs(fx,fy,w,h,seed,count,r){
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 for(let i=0;i<count;i++){
  const x=(.15+.7*random())*w,y=(.18+.68*random())*h,k=Math.floor(x)+w*Math.floor(y)
  const length=r*(.23+.56*random())/Math.max(.001,Math.hypot(fx[k],fy[k]))
  const dx=fy[k]*length,dy=-fx[k]*length,sign=random()<.5?-1:1
  for(let v=Math.max(0,Math.floor(y-r));v<Math.min(y+r,h);v++)
   for(let u=Math.max(0,Math.floor(x-r));u<Math.min(x+r,w);u++){
    const a=u-x,b=v-y,weight=sign*(1-ramp(.65*r,r,Math.hypot(a,b)))
    const lo=weight/((a-dx)**2+(b-dy)**2+.32),hi=weight/((a+dx)**2+(b+dy)**2+.32)
    fx[v*w+u]+=(b+dy)*hi-(b-dy)*lo
    fy[v*w+u]+=(a-dx)*lo-(a+dx)*hi
   }
 }
}
// Slow waves that wander over the skin, a few to each person.
const waves=(random,n,size,lo,hi)=>{
 const w=Array.from({length:n},()=>{const a=TAU*random(),k=lo+(hi-lo)*random();return [k*Math.cos(a),k*Math.sin(a),TAU*random(),size*(.5+random())]})
 return (x,y)=>{let s=0;for(const [u,v,p,h] of w)s+=h*Math.sin(u*x+v*y+p);return s}
}
// Where ridges fan out, either new ones start or the spacing opens. Skin
// does some of both. Left alone, a flow alone decides where new ridges
// start: evenly spread, all pointing away from the core, much the same on
// everyone. So let the spacing take up what it can: find the smooth change
// of spacing s for which the field (1+s)f closes round each cell, held near
// zero by `stiff` (one over the distance in cells it may build up over).
function openSpacing(fx,fy,W,H,stiff,most){
 const N=W*H,row=[],at=[]
 const same=(k,l)=>fx[k]*fx[l]+fy[k]*fy[l]<0?-1:1
 for(let y=0;y<H-1;y++)for(let x=0;x<W-1;x++){
  const k=y*W+x,r=k+1,d=k+W,q=d+1,A=same(k,r),B=same(k,d),C=same(k,q)
  // Round a core or a delta the line comes back reversed: leave those.
  if(A*same(r,q)!==C||B*same(d,q)!==C)continue
  const f=.5/Math.max(.001,Math.hypot(fx[k],fy[k]))
  at.push(k)
  row.push(f*(fx[k]-fy[k]),f*A*(fx[r]+fy[r]),-f*B*(fx[d]+fy[d]),f*C*(fy[q]-fx[q]))
 }
 const M=at.length,near=[0,1,W,W+1],s=new Float64Array(N),r=s.slice(),z=s.slice(),e=new Float64Array(M),l2=stiff*stiff
 const turn=v=>{for(let i=0;i<M;i++){let c=0;for(let n=0;n<4;n++)c+=row[4*i+n]*v[at[i]+near[n]];e[i]=c}}
 const back=(out,sign)=>{for(let i=0;i<M;i++)for(let n=0;n<4;n++)out[at[i]+near[n]]+=sign*row[4*i+n]*e[i]}
 turn(s.map(()=>1));back(r,-1)
 const d=r.slice();let rr=r.reduce((t,v)=>t+v*v,0)
 for(let n=0;n<60&&rr>1e-9;n++){
  turn(d);z.fill(0);back(z,1);let dz=0
  for(let k=0;k<N;k++){z[k]+=l2*d[k];dz+=d[k]*z[k]}
  const a=rr/dz;let next=0
  for(let k=0;k<N;k++){s[k]+=a*d[k];r[k]-=a*z[k];next+=r[k]*r[k]}
  const b=next/rr;rr=next
  for(let k=0;k<N;k++)d[k]=r[k]+b*d[k]
 }
 // Over the pad as a whole the spacing stays what was asked for.
 const g=s.map(v=>1+most*Math.tanh(v/most)),pad=[];g.forEach((v,k)=>{const x=k%W/W,y=Math.floor(k/W)/H;if(x>.23&&x<.77&&y>.27&&y<.88)pad.push(v)})
 const mid=pad.sort((a,b)=>a-b)[pad.length>>1]
 for(let k=0;k<N;k++){fx[k]*=g[k]/mid;fy[k]*=g[k]/mid}
}
// Ridges that start in one place and stop in another, anywhere and either
// way round, `lo` to `hi` cells long. Their ends keep `apart` cells clear of
// each other: ends that crowd leave a smudge.
function scatterRidges(fx,fy,W,H,random,count,[x0,y0,x1,y1],lo,hi,apart){
 const ends=[],clear=(x,y)=>ends.every(e=>Math.hypot(e[0]-x,e[1]-y)>apart)
 for(let i=0,tries=0;i<count&&tries<count*8;tries++){
  const x=x0+(x1-x0)*random(),y=y0+(y1-y0)*random(),k=Math.floor(x)+W*Math.floor(y)
  const half=.5*lo*Math.pow(hi/lo,random())/Math.max(.001,Math.hypot(fx[k],fy[k])),sign=random()<.5?-1:1
  const dx=fy[k]*half,dy=-fx[k]*half,r=8+1.8*Math.hypot(dx,dy)
  if(!clear(x+dx,y+dy)||!clear(x-dx,y-dy))continue
  ends.push([x+dx,y+dy],[x-dx,y-dy]);i++
  for(let v=Math.max(0,Math.ceil(y-r));v<Math.min(y+r,H);v++)for(let u=Math.max(0,Math.ceil(x-r));u<Math.min(x+r,W);u++){
   const l=v*W+u,a=u-x,b=v-y,g=sign*(fx[k]*fx[l]+fy[k]*fy[l]<0?-1:1)*(1-ramp(.6*r,r,Math.hypot(a,b)))
   const p=g/((a-dx)**2+(b-dy)**2+.32),q=g/((a+dx)**2+(b+dy)**2+.32)
   fx[l]+=(b+dy)*q-(b-dy)*p
   fy[l]+=(a-dx)*p-(a+dx)*q
  }
 }
}
// Which way a ridge runs at a cell of the chart if it lies in the plane that
// holds the cell and a line straight across the finger at height y0, depth z0.
function slice(P,k,i,j,y0,z0){
 const at=(a,b)=>{const q=3*(Math.min(W-1,Math.max(0,a))+W*Math.min(H-1,Math.max(0,b)));return [P[q],P[q+1],P[q+2]]}
 const sub=(a,b)=>a.map((x,n)=>x-b[n]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
 const u=sub(at(i+1,j),at(i-1,j)),v=sub(at(i,j+1),at(i,j-1)),normal=cross(u,v),e=cross(normal,u)
 const run=cross(normal,[0,z0-P[3*k+2],P[3*k+1]-y0])
 const lu=Math.hypot(...u),le=Math.hypot(...e);if(!(lu>1e-6&&le>1e-9))return null
 const c=dot(run,u)/lu,s=dot(run,e)/le;return c<0?Math.atan2(-s,-c):Math.atan2(s,c)
}
// identity 0 is the reference hand, whose shape is written out here. Anyone
// else has a flow of their own: where the core lies and how it tilts, how
// far off the deltas are, how wide the ridges run and how they wander. Ridges
// end where the flow leaves no room for them, so people who shared a flow
// would share endings, and a fingerprint matcher would take them for one.
function solve(p,id,slope,K,pattern,spacing,identity,watch,extra=0){
 const TW=(W-1)*K,TH=(H-1)*K
 const P=chart(p),a=blank(),b=blank(),fx=blank(),fy=blank(),dx=blank(),dy=blank(),shear=blank()
 const random=identity?stream(identity,id,extra):null,vary=(lo,hi,was)=>random?lo+(hi-lo)*random():was
 const pitch=p.pitch[id]*spacing*(random?.94+.12*stream(identity,90)():1)*vary(.96,1.04,1)
 const auto=pattern==='auto',hand=id<5?1:-1
 const whorl=auto?[0,3,7].includes(id):pattern==='whorl'
 const arch=auto?[4,8].includes(id):pattern==='arch'
 const loop=!arch&&!whorl&&(p.d===1||!auto)
 const skew=vary(-1,1,Math.sin(id*27.9+.8))
 const cx=(p.d===1?hand*2.25:skew*.94+hand*.62)*p.R+vary(-1.2,1.2,0)*p.R,cy=(p.heart??(p.d===1?p.total*.735-p.start:p.len*(.59+.063*skew)))+vary(-.11,.11,0)*p.len*(p.heart?.5:1)
 const tilt=vary(-.3,.3,0),tc=Math.cos(tilt),ts=Math.sin(tilt)
 const A=[vary(.2,.85,.59),vary(.19,.33,.255),vary(.005,.016,.009)]
 const apart=vary(.35,2.1,1.14),way=vary(-1.1,1.1,0),ax=apart*Math.cos(way),ay=apart*Math.sin(way)
 const D=[vary(4.2,6.8,5.35),vary(4.1,7.2,5.4),vary(4.2,6.8,5.35),vary(4.1,7.2,5.4)]
 const L=[vary(-.1,.25,.07),vary(.35,.72,.56),vary(4.9,8.4,6.4),vary(3.9,7.8,5.9),vary(.25,.47,.36),vary(.32,.48,.4),vary(.35,.65,.5)]
 const {ends:many=1,wander:loose=1}=p.flow??{},wander=random&&waves(random,6,.075*loose,.12,.5),swell=random&&waves(random,5,.03,.15,.8)
 let seed=(53917+id*373891)>>>0
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const k=i+j*W,[u,h,v]=metric(P,k,i===0?left:i===W-1?right:middle,j===0?lower:j===H-1?upper:center)
  dx[k]=u;dy[k]=v;shear[k]=h
  const x=span*(i/(W-1)-.5)*7*p.R,t=p.total*j/(H-1)-p.start
  const X0=(x-cx)/p.R,Y0=(t-cy)/p.R,X=X0*tc+Y0*ts,Y=Y0*tc-X0*ts
  // Half-index core / delta pairs determine the unoriented tangent line.
  let angle=0
  if(arch)angle=-A[0]*Math.sin(X*A[1])*Math.exp(-Y*Y*A[2])
  else{
   const pair=sign=>Math.atan2(Y-(whorl?sign*ay:0),X-(whorl?sign*ax:0))-Math.atan2(Y+D[sign>0?1:3],X-sign*D[sign>0?0:2])
   angle=.5*(whorl?pair(1)+pair(-1):pair(id===1?-hand:hand))
  }
  if(loop){
   // A single core/delta pair. The anisotropic core draws out the
   // recurve. The opposite winding returns to horizontal at the shaft.
   const sign=hand*(pattern==='reverse'?-1:1)
   // The turn at the top is a hairpin that leans the way the loop opens, more than the ridges far round it do.
   const lean=sign*L[6],Xl=X*Math.cos(lean)+Y*Math.sin(lean),Yl=Y*Math.cos(lean)-X*Math.sin(lean)
   const x0=Xl+L[0]*sign*Yl,near=Math.exp(-.03*(X*X+Y*Y))
   const core=Math.atan2(Yl,x0*(1-L[1]*ramp(2,-3,Yl)))
   const delta=Math.atan2(Y+L[2],X+sign*L[3])
   const a=.5*(core-delta)-sign*L[4]*Math.exp(-.014*(X*X+Y*Y))
   angle=a+L[5]*Math.sin(2*a)*Math.exp(-.022*(X*X+Y*Y))+lean*(.5+.5*near)
  }
  angle+=tilt
  // Over the end the ridges do not close in rings around the cap's pole.
  // They run on from side to side, one behind the other, up to the nail:
  // cut the cap with planes that all hold one line across the finger, at
  // its back, and each ridge follows the plane it is in.
  let over=0
  if(t>p.end){
   const beta=(t-p.end)/p.cap,theta=span*(i/(W-1)-.5),up=Math.sin(beta),out=Math.cos(beta)*Math.cos(theta)+1.05
   over=Math.atan2(-up*Math.sin(theta),out*Math.cos(beta)+up*up*Math.cos(theta))
   // That is for a round end. One that reaches further back is cut the same way, but by its own shape.
   if(p.turn||p.lean>LEAN)over=slice(P,k,i,j,p.end,p.h-(p.lean-LEAN)*p.R-1.05*p.cap)??over
  }
  const onPad=ramp(-.33*p.len,.33*p.len,t)*(1-ramp(p.end,p.end+p.cap*1.25,t))
  let turn=.072*Math.sin(t*.29+id)+.10*hand+.055*skew
  turn+=.026*Math.sin(.91*x+.37*t+id)+.037*Math.sin(.44*x-.83*t)
  if(wander)turn+=wander(x,t)*onPad
  turn+=slope*(1-onPad)
  // Blend in doubled angles to avoid a seam at the branch cut.
  const w=onPad*(1-ramp(p.d===1?10:7,p.d===1?17:15,Math.abs(X)))
  angle=.5*Math.atan2(w*Math.sin(2*angle)+(1-w)*Math.sin(2*over),w*Math.cos(2*angle)+(1-w)*Math.cos(2*over))+turn
  // Correlated changes in spacing follow the chart, not individual
  // pixels. Integrate before relaxation to keep bifurcations connected.
  // Slight ones: ridges side by side on a real finger are close to one width.
  const drift=.01*Math.sin(.53*t+.27*x+id)+.0065*Math.sin(.86*x-.32*t+skew)
    +.0035*Math.sin(1.39*t+.75*x+id*2.3)
  // Concentrate the extra ridges around the recurve itself, before
  // relaxation. Index in the print's tilted frame so both orientations
  // of loop and off-centre whorls follow their own cores. A plain arch
  // has no core. The surrounding pad and shaft keep their own pitch.
  const radius=arch?Infinity:Math.hypot(X,Y*(whorl?1:.84))
  const below=arch?0:ramp(4,8,-Y0)*ramp(16,11,-Y0)*ramp(9,3,Math.abs(X0))
  const density=1+(p.coreDensity-1)*(ramp(6.4,1.65,radius)-.32*below)
  const f=density*TAU/(pitch*(p.along?.(t,p)??1))*(1+drift+(swell?.25*swell(x,t):.005*Math.sin(.7*x+1.12*t)))
  fx[k]=-Math.sin(angle)*f*u;fy[k]=(Math.cos(angle)*v-Math.sin(angle)*h)*f
  if(!random)seed=(Math.imul(seed,1664525)+1013904223)>>>0
  const noise=random?TAU*random():seed*(TAU/4294967296)
  a[k]=Math.cos(noise);b[k]=Math.sin(noise)
 }
 watch?.('flow',{fx,fy,a,b,dx,dy,shear,W,H,core:arch?null:{x:cx,y:cy}})
 const own=was=>random?Math.floor(4294967296*random()):was
 if(random){
  openSpacing(fx,fy,W,H,.03,.05)
  scatterRidges(fx,fy,W,H,random,Math.round(vary(.7,1.3)*95*many),[.15*W,.18*H,.85*W,.86*H],3,20,3)
 }else branchPairs(fx,fy,W,H,3482+id,9,9)
 relaxPhase(a,b,fx,fy,W,69,watch&&(n=>watch('relax',{n,a,b,W,H})))
 // Unwrap locally around each cell's predicted frequency. Evaluate at
 // subcell resolution so texture density never determines physical pitch.
 const pixels=new Uint8Array(TW*TH),values=[]
 let hash=2166136261
 const cells={phi:new Float64Array(N),U:new Float64Array(N),V:new Float64Array(N),C:new Float64Array(N)}
 for(let y=0;y<H-1;y++)for(let x=0;x<W-1;x++){
  const k=y*W+x,phi=Math.atan2(b[k],a[k])
  function unwrap(l,F){
   const dir=fx[k]*fx[l]+fy[k]*fy[l]<0?-1:1
   const phase=dir*Math.atan2(b[l],a[l])-phi
   return phase+TAU*Math.round((F-phase)/TAU)
  }
  const U=unwrap(k+1,fx[k]),V=unwrap(k+W,fy[k])
  const C=unwrap(k+W+1,U+V)-U-V
  if(x>W*.23&&x<W*.77&&y>H*.27&&y<H*.88){
   const h=U/dx[k],j=(V-h*shear[k])/dy[k]
   values.push(TAU/Math.hypot(h,j))
  }
  cells.phi[k]=phi;cells.U[k]=U;cells.V[k]=V;cells.C[k]=C
 }
 const ends=findEndings(W,H,cells,fx,fy,own(3+id)|0)
 watch?.('endings',{ends,W,H})
 raster(pixels,W,H,K,cells,(phase,u,t)=>{
  // Vary ridge width without moving its centre or breaking phase.
  const width=.055*Math.sin(.31*u+.48*t+id)+.029*Math.cos(.74*u-.28*t)
  const grain=.104*Math.sin(1.91*u+2.44*t+Math.sin(u*1.15-t))+.064*Math.cos(3.67*u-2.02*t+id)
  return wave[Math.floor((phase+grain+width*Math.sin(phase))*4096/TAU)&4095]
 },ends)
 watch?.('ridges',{pixels:pixels.slice(),width:TW,height:TH})
 const openings=K===10?[]:null
 const pores=sweat(pixels,dx,dy,shear,own(id),K,openings)
 watch?.('pores',{pixels,width:TW,height:TH})
 for(const value of pixels)hash=Math.imul(hash^value,16777619)
 values.sort((a,b)=>a-b)
 const percentile=f=>+values[Math.floor(f*values.length)].toFixed(4)
 return {pixels,field:{cells,ends,openings:openings&&Uint32Array.from(openings)},info:{digit:p.d,side:id<5?'left':'right',family:arch?'arch':whorl?'whorl':'loop',
  pitch,pores,p10:percentile(.1),median:percentile(.5),p90:percentile(.9),signature:(hash>>>0).toString(16)}}
}
// A print as somebody would draw it, for drawn characters: `rings` clean lines from the middle of the pad to its edge, all of one
// width, and bare skin around them. Not grown like a real one but a plain distance: to a point for a whorl, to a line for a loop.
// The number says how large it is drawn, so it reads from as far away as the character does.
const wide=(p,q,r)=>Math.pow(Math.pow(Math.abs(p),r)+Math.pow(Math.abs(q),r),1/r)
export const OF_LIFE=.47 // what a real ridge measures, in millimeters: a drawn one stands as much higher as it is wider
function drawn(p,id,K,pattern,rings,identity,extra,rounded,alternate){
 if(alternate)alternate.fill(127.5)
 const TW=(W-1)*K,TH=(H-1)*K,out=new Float32Array(TW*TH),random=identity?stream(identity,id,extra):null,vary=(lo,hi)=>lo+(hi-lo)*(random?random():.5),dice=stream(identity+1,id,extra+7)
 const hand=(id<5?1:-1)*(pattern==='reverse'?-1:1),kind=pattern==='auto'?([1,4,7,8].includes(id)?'loop':'whorl'):pattern==='reverse'?'loop':pattern
 // The pad, from just past the last fold to where the end turns over.
 // On a short fat finger that is hardly any room, so there it reaches further down, past the fold.
 const hi=p.end+.62*p.cap,ax=1.12*7*p.R,lo=Math.max(-.6*p.shaft,Math.min(.1*p.len,hi-1.8*ax)),cy=(lo+hi)/2,ay=(hi-lo)/2,pitch=Math.min(ax,ay)/rings
 const x0=vary(-.1,.1)*ax,y0=cy+vary(-.12,.1)*ay,tilt=vary(-.22,.22),c=Math.cos(tilt),s=Math.sin(tilt),long=vary(.76,.9)
 const way=-hand*vary(.75,1.1),dx=Math.sin(way),dy=-Math.cos(way),tall=vary(.5,.75)*ay,start=vary(.35,.65)
 // Nothing on skin is that even. The lines wander a little, swell and thin along their way, and here and there one stops or splits in two.
 const waves=(n,long)=>{const w=Array.from({length:n},()=>{const t=TAU*dice(),k=TAU/(pitch*long*(.7+.8*dice()));return [k*Math.cos(t),k*Math.sin(t),TAU*dice()]});return (x,y)=>{let v=0;for(const [a,b,c] of w)v+=Math.sin(a*x+b*y+c);return v/Math.sqrt(n/2)}}
 const sway=waves(5,9),shake=waves(6,2.6),swell=waves(6,3.4),fade=waves(5,5),breaks=[]
 // A break is a point the lines wind round once, so that one more of them leaves than came. In pairs, which cancel from afar.
 for(let i=0;i<Math.round(rings*.4);i++){const t=TAU*dice(),q=.3+.42*dice(),bx=q*ax*Math.cos(t),by=cy+q*ay*Math.sin(t),u=TAU*dice(),l=pitch*(2+2.5*dice());breaks.push([bx,by,1],[bx+l*Math.cos(u),by+l*Math.sin(u),-1])}
 for(let y=0;y<TH;y++)for(let x=0;x<TW;x++){
  const X=span*((x+.5)/TW-.5)*7*p.R,Y=p.total*(y+.5)/TH-p.start,far=wide(X/ax,(Y-cy)/ay,2.4)
  if(far>=1){out[y*TW+x]=127.5;continue}
  const a=(X-x0)*c+(Y-y0)*s,b=((Y-y0)*c-(X-x0)*s)
  let turns
  if(kind==='whorl')turns=Math.hypot(a,b*long)/pitch-hand*Math.atan2(b*long,a)/TAU       // one line that winds outward
  else if(kind==='arch')turns=(b-tall*Math.exp(-((a/(.55*ax))**2))+.35*tall)/pitch
  else{const along=Math.max(0,a*dx+b*dy);turns=Math.hypot(a-along*dx,b-along*dy)/pitch+start} // round the end of a line that leaves to one side
  turns+=.12*sway(X,Y)+.014*shake(X,Y)
  // The spiral and each split wind through a full turn about one point.
  // Ease relief down within a third of a line there so its normal stays finite.
  let near=kind==='whorl'?a*a+b*b*long*long:Infinity
  for(const [bx,by,way] of breaks){
   const dx=X-bx,dy=Y-by
   turns+=way*Math.atan2(dy,dx)/TAU
   if(rounded||alternate)near=Math.min(near,dx*dx+dy*dy)
  }
  const u=rounded||alternate?Math.min(1,Math.sqrt(near)/(.34*pitch)):1,tip=u*(2-u)
  const wave=Math.cos(TAU*turns),width=.15*swell(X,Y),edge=(1-ramp(.72,1,far+.06*sway(X,Y)))*(1-.3*ramp(.2,1.6,fade(X,Y)))
  // Width varies along a line. Moving its zero this way keeps the same boundaries
  // in both looks. The rounded wave reaches +/-1 at a point, never a plateau.
  // Six unit waves divided by sqrt(3) keep |width| below .52.
  const round=tip*(wave+width)/(1+wave*width)
  const flat=!rounded||alternate?Math.max(-1,Math.min(1,Math.tanh(1.5*(wave+width))/Math.tanh(1.5))):0
  out[y*TW+x]=127.5+119*edge*(rounded?round:flat)
  if(alternate)alternate[y*TW+x]=127.5+119*edge*(rounded?flat:round)
 }
 return {pixels:out,field:null,info:{digit:p.d,side:id<5?'left':'right',family:kind,pitch,pores:0,p10:pitch,median:pitch,p90:pitch,signature:kind+rings}}
}
export function atlas(resolution=1,rows=2,Kind=Uint8Array){
 if(resolution!==1&&resolution!==2)throw new RangeError('Print resolution must be 1 or 2')
 const TW=(W-1)*5*resolution,TH=(H-1)*5*resolution
 return {image:{data:new Kind(3*TW*rows*TH),width:3*TW,height:rows*TH},userData:{}}
}
// Which pattern each digit gets when none is asked for. Seed 0 keeps one
// fixed hand. Any other seed draws each digit's pattern at the part's
// odds (src/parts.js).
export function pickPattern(seed,id,odds=partNamed().odds,extra=0){
 const r=stream(seed,id+20,extra)(),[whorl,arch,reverse]=odds[id%5]
 return r<whorl?'whorl':r<whorl+arch?'arch':r<whorl+arch+reverse?'reverse':'loop'
}
// Grow one digit and hand over every step on the way, for showing how a
// print is made: watch(stage, data) gets 'flow' (the direction field and
// the random start), 'relax' once per pass, 'endings', 'ridges' and
// 'pores'. The arrays are live, so copy what you keep. digit is 0 to 4.
export function traceDigit({digit=1,pattern='loop',spacing=1,seed=0,resolution=2,fit},watch){
 // An adult finger of average size, unless given what fitHand found on a mesh.
 const hand=partNamed(),own=fit?.digits.find(b=>b.d===digit),profile=fit?.profile??{anatomy:{pads:1,knuckles:1}}
 const p=padShape(own??{d:digit,R:hand.radius[digit],len:hand.pad[digit],frames:[{length:hand.shaft[digit]},{}]},profile)
 return solve(p,digit+5,0,5*resolution,pattern,spacing,seed,watch).info
}
export function grow(texture,field){
 const TW=texture.image.width/3,TH=TW*8/7,K=TW/(W-1)
 const spacing=field.profile.ridgeSpacing??1,identity=field.profile.printSeed??0
 if(!Number.isFinite(spacing)||spacing<.7||spacing>2.5)throw RangeError('Ridge spacing must be 0.7 to 2.5')
 if(!Number.isInteger(identity)||identity<0||identity>=PEOPLE)throw RangeError('Print seed must be a whole number below '+PEOPLE)
 const info=[],keys=texture.userData.keys??=[],fields=texture.userData.fields={},dst=texture.image.data
 let dirty=false
 for(const digit of field.digits){
  const p=padShape(digit,field.profile),d=p.d,id=d+(field.side==='right'?5:0)
  const slot=digit.slot??d,index=slot>5?slot-1:slot
  if(slot===5||slot<0||!Number.isInteger(slot)||slot>=3*texture.image.height/TH)throw RangeError('Invalid digit tile')
  // Two digits of one kind, as on a hand with extra ones, still differ.
  const extra=slot===d?0:slot
  const line=field.profile.joints?.[2*index+1]
  const slope=line?line[1]*line[2]*field.profile.traceMix:0
  let pattern=field.profile.patterns?.[index]??'auto'
  if(!['auto','loop','reverse','arch','whorl'].includes(pattern))throw RangeError('Unsupported fingerprint pattern')
  if(pattern==='auto'&&identity>0){pattern=pickPattern(identity,id,partNamed(field.profile.part).odds,extra);if(field.profile.rings&&pattern==='arch')pattern='whorl'} // drawn, an arch reads as wrinkles
  const rounded=field.profile.rings&&field.profile.shape==='rounded'
  const key=(rounded?'rounded/':'')+pattern+'/'+p.turn+'/'+p.coreDensity+'/'+(p.flow?p.flow.ends+','+p.flow.wander:'')+'/'+(field.profile.rings??'')+'/'+[spacing,identity,extra,K,id,p.R,p.len,p.lean,p.shaft,p.pads,p.knuckle,slope,...(p.heart?[p.heart]:[])].map(v=>v.toFixed(5)).join('/')
  // A paired preview fills the second profile during this pass. Keep
  // these short-lived tiles out of the worker's single-profile cache.
  let item=field.alternate?null:cache.get(key)
  if(!item){
   item=field.profile.rings?drawn(p,id,K,pattern,field.profile.rings,identity,extra,rounded,field.alternate):solve(p,id,slope,K,pattern,spacing,identity,null,extra)
   if(!field.alternate){
    if(cache.size>=30)cache.delete(cache.keys().next().value)
    cache.set(key,item)
   }
  }
  info.push({...item.info,digit:index});fields[slot]=item.field
  if(keys[slot]===key)continue
  keys[slot]=key;dirty=true
  for(let r=0;r<TH;r++){
   const offset=(Math.floor(slot/3)*TH+r)*TW*3+slot%3*TW
   dst.set(item.pixels.subarray(r*TW,(r+1)*TW),offset)
  }
 }
 if(dirty)texture.needsUpdate=true
 return info
}


// Integrate the unoriented ridge field on either a fingertip or palm chart.
// Cells marked in `held` keep the phase they came with.
function relaxPhase(a,b,fx,fy,W,iterations,each,held){
 const N=a.length
 // Parallel transport complex phase through the measured metric. Conjugate
 // across sign reversals of the line field. Independent stripes then meet
 // through phase relaxation, with endings where phase cannot line up.
 const cos=new Float32Array(N*4),sin=cos.slice(),sign=new Int8Array(N*4)
 for(let k=0;k<N;k++)for(let e=0;e<4;e++){
  const l=k+[1,-1,W,-W][e]
  if(l<0||l>=N||e===0&&k%W===W-1||e===1&&k%W===0)continue
  const flip=fx[k]*fx[l]+fy[k]*fy[l]<0?-1:1,f=e<2?fx:fy
  const step=(e%2?1:-1)*.5*(f[k]+flip*f[l])
  cos[4*k+e]=Math.cos(step);sin[4*k+e]=Math.sin(step);sign[4*k+e]=flip
 }
 const offsets=[1,-1,W,-W]
 for(let n=0;n<iterations;n++){each?.(n);for(let r=0;r<N;r++){
  const k=n%2?r:N-r-1
  if(held?.[k])continue
  let c=a[k]*.18,s=b[k]*.18
  for(let e=0;e<4;e++){
   const q=4*k+e,F=sign[q]
   if(!F)continue
   const l=k+offsets[e],A=a[l],B=F*b[l]
   c+=A*cos[q]-B*sin[q];s+=A*sin[q]+B*cos[q]
  }
  const f=1/Math.sqrt(c*c+s*s+1e-10)
  a[k]=c*f;b[k]=s*f
 }}
}

// The phase of a digit's own print, and its gradient, at a point of its tile
// (0 to 1 each way), as it is drawn there.
function phaseOn({cells:{phi,U,V,C},ends},u,v){
 const x=Math.min(W-1.001,Math.max(0,u*(W-1))),y=Math.min(H-1.001,Math.max(0,v*(H-1))),i=Math.floor(x),j=Math.floor(y),k=j*W+i,h=x-i,g=y-j
 let phase=phi[k]+g*V[k]+(U[k]+g*C[k])*h,gx=U[k]+g*C[k],gy=V[k]+h*C[k]
 const n=ends.at[4*k]
 if(n>=0){const f=endingAt(ends.units[n],x,y);if(f.w>.5){const same=f.gx*gx+f.gy*gy<0?-1:1;phase=same*f.phase;gx=same*f.gx;gy=same*f.gy}}
 return [phase,gx*(W-1),gy*(H-1)]
}
// Halfway along a finger the fingertip's print hands over to the palm's.
// Let the palm take up the very lines the fingertip arrives with: hold the
// cells both of them cover to the fingertip's phase, and turn the flow
// below them round to it over a centimetre. `join` has, for each such cell,
// [cell, digit tile, u, v]; `fields` the solved digits by tile.
function takeUp(join,fields,a,b,fx,fy,W,H,reach){
 const held=new Uint8Array(W*H),at=new Map(join.map(j=>[j[0],j])),gx=new Float32Array(W*H),gy=gx.slice()
 for(const [k,slot,u,v] of join){
  if(!fields[slot])continue
  const near=s=>{const q=at.get(k+s);return q&&q[1]===slot?q:null}
  const step=s=>{const p=near(s),m=near(-s);return p&&m?[(p[2]-m[2])/2,(p[3]-m[3])/2]:p?[p[2]-u,p[3]-v]:m?[u-m[2],v-m[3]]:null}
  const dx=step(1),dy=step(W)
  if(!dx||!dy)continue
  let [phase,pu,pv]=phaseOn(fields[slot],u,v),x=pu*dx[0]+pv*dx[1],y=pu*dy[0]+pv*dy[1]
  if(x*fx[k]+y*fy[k]<0){phase=-phase;x=-x;y=-y}
  a[k]=Math.cos(phase);b[k]=Math.sin(phase);gx[k]=x;gy[k]=y;held[k]=1
 }
 // The nearest held cell to each, by two sweeps over the grid.
 const from=new Int32Array(W*H).fill(-1),far=k=>from[k]<0?Infinity:Math.hypot(k%W-from[k]%W,Math.floor(k/W)-Math.floor(from[k]/W))
 for(let k=0;k<W*H;k++)if(held[k])from[k]=k
 for(const way of [1,-1])for(let n=0;n<W*H;n++){
  const k=way>0?n:W*H-1-n,x=k%W
  if(held[k])continue
  let best=far(k)
  for(const s of [-1,-W,-W-1,-W+1]){const l=k+way*s;if(l<0||l>=W*H||Math.abs(l%W-x)>1||from[l]<0)continue;const o=from[k];from[k]=from[l];const d=far(k);if(d<best)best=d;else from[k]=o}
 }
 for(let k=0;k<W*H;k++){
  const q=from[k];if(q<0)continue
  const w=held[k]?1:1-ramp(0,reach,far(k));if(!w)continue
  const flip=gx[q]*fx[k]+gy[q]*fy[k]<0?-1:1
  fx[k]+=w*(flip*gx[q]-fx[k]);fy[k]+=w*(flip*gy[q]-fy[k])
 }
 return held
}

// The palm has distinct flow around the thumb pad, the outside heel and
// below each finger. Integrate phase on a coarse grid and hand the grid to
// the shader, which draws the ridges at any zoom. Four floats per cell:
// phase at the corner, its change along X and Y, and the twist. A cell that
// needs blending carries one extra whole turn of phase, which a cosine
// ignores and the shader reads as a flag.
// The grid reaches past the pad chart, far enough to carry the lower digit
// segments. Its box comes from the part (src/parts.js): for a hand, X -70
// to 70 and Y -10 to 150.
export const PALM_CELLS=140,PALM_BOX=partNamed().box
export function palmField(side,{width=1,palm=1,ridgeSpacing=1,printSeed=0,shafts=[],join=[],part,reach,wide:drawn=0}={},fields={}){
 const shape=partNamed(part);if(drawn)ridgeSpacing=drawn
 const step=100/PALM_CELLS,[X0,Y0,X1,top]=shape.box,Y1=reach??top
 const W=Math.round((X1-X0)/step)+1,H=Math.round((Y1-Y0)/step)+1,N=W*H
 const a=new Float32Array(N),b=a.slice(),fx=a.slice(),fy=a.slice()
 const hand=side==='left'?1:-1
 let seed=hand>0?48321:54973
 const random=printSeed?stream(printSeed,hand>0?40:41):null,wander=random&&waves(random,6,.045,.05,.22),swell=random&&waves(random,5,.025,.06,.4),person=random?.94+.12*stream(printSeed,90)():1,leans=shafts.map((_,f)=>random?.6*random()-.3:.15*Math.sin(1.7*f+hand))
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const k=y*W+x,u=x*step+X0,v=y*step+Y0
   let angle=shape.flow(u,v,hand)+(wander?wander(u,v):0),wide=shape.across?.(u,v)??1
   // Above its base crease a finger's ridges run across it, on a slight
   // lean that differs from finger to finger.
   for(let f=0;f<shafts.length;f++){
     const line=shafts[f]
     let best=Infinity,dir=0,along=0,run=0
     for(let s=0;s<line.length-1;s++){
       const [ax,ay]=line[s],ex=line[s+1][0]-ax,ey=line[s+1][1]-ay,len=Math.hypot(ex,ey)
       const t=Math.max(0,((u-ax)*ex+(v-ay)*ey)/(len*len)),on=s<line.length-2?Math.min(1,t):t
       const d=Math.hypot(u-ax-on*ex,v-ay-on*ey)
       if(d<best){best=d;dir=Math.atan2(ey,ex);along=run+on*len}
       run+=len
     }
     const w=ramp(15,9,best)*ramp(9,24,along)
     if(!w)continue
     const lean=leans[f]+.06*Math.sin(.21*along+f)
     const delta=dir-Math.PI/2+lean-angle
     angle+=w*(delta-Math.PI*Math.round(delta/Math.PI))
     if(shape.segments)wide+=w*(shape.segments-wide)
   }
   const freq=TAU*step/ridgeSpacing/(shape.padPitch*wide*person+.012*Math.sin(.18*u+.05*v+hand))*(1+(swell?swell(u,v):0))
   fx[k]=-freq*width*Math.sin(angle);fy[k]=freq*palm*Math.cos(angle)
   seed=random?4294967296*random():(Math.imul(seed,1664525)+1013904223)>>>0
   a[k]=Math.cos(seed*TAU/4294967296);b[k]=Math.sin(seed*TAU/4294967296)
 }
 branchPairs(fx,fy,W,H,random?Math.floor(4294967296*random()):hand>0?367:413,Math.round(85*N/141/141/(drawn?drawn*drawn:1)),3.3*(drawn||1)/step)
 const held=join.length?takeUp(join,fields,a,b,fx,fy,W,H,10/step):null
 relaxPhase(a,b,fx,fy,W,44,null,held)
 const cells={phi:new Float64Array(N),U:new Float64Array(N),V:new Float64Array(N),C:new Float64Array(N)}
 for(let y=0;y<H-1;y++)for(let x=0;x<W-1;x++){
   const k=y*W+x,phi=Math.atan2(b[k],a[k])
   // A flow that turns right round, as in an eddy, comes back pointing
   // the other way. The line is the same, so read that neighbour's phase
   // with its sign turned.
   const unwrap=(l,predicted)=>{
     const dir=fx[k]*fx[l]+fy[k]*fy[l]<0?-1:1
     const d=dir*Math.atan2(b[l],a[l])-phi
     return d+TAU*Math.round((predicted-d)/TAU)
   }
   const u=unwrap(k+1,fx[k]),v=unwrap(k+W,fy[k])
   cells.phi[k]=phi;cells.U[k]=u;cells.V[k]=v;cells.C[k]=unwrap(k+W+1,u+v)-u-v
 }
 // Ridge endings, for the shader: the nearest four per cell (index + 1,
 // 0 for none), and four texels per ending's field (see endingAt).
 const found=findEndings(W,H,cells,fx,fy,random?Math.floor(4294967296*random())|0:hand>0?11:17)
 const endAt=new Float32Array(N*4).map((_,i)=>found.at[i]+1),ends=new Float32Array(Math.max(1,found.units.length)*16)
 found.units.forEach((u,n)=>{
  ends.set([u.B,u.g[0],u.g[1],u.pitch,u.rin,u.rout,u.cores.length,0],16*n)
  u.cores.forEach((q,i)=>ends.set([q.x,q.y,q.s,q.end?1:0],16*n+8+4*i))
 })
 const trouble=findTrouble(W,H,cells),data=new Float32Array(N*4)
 for(let k=0;k<N;k++){
   data[4*k]=Math.max(-Math.PI,Math.min(Math.PI-1e-4,cells.phi[k]))+TAU*trouble[k]
   data[4*k+1]=cells.U[k];data[4*k+2]=cells.V[k];data[4*k+3]=cells.C[k]
 }
 return {data,width:W,height:H,box:[X0,Y0,1/step],endAt,ends,endCount:found.units.length}
}
