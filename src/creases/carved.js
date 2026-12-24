import {carvedProfile} from './joints.js'

// Creases a mesh already carries in its shape.
//
// A sculpted hand often has its folds cut into the geometry: the main
// lines of the palm, the lesser ones, the creases at every finger joint.
// Drawing a second set of lines over those would put two sets of creases
// on one palm that do not line up. Instead this finds the carved valleys
// and says, for every vertex, how far it lies from the nearest one, so
// that another layer's ridges can part along them.
//
// How a valley is found. Average the skin around a vertex with a small
// Gaussian, and the vertex lies below the average by about its mean
// curvature times the Gaussian's variance: a palm's hollow, a finger's
// roundness. Do it at twice the width and that part grows four times,
// while a narrow carved groove barely changes, because most of what is
// averaged lies outside it either way. So the first minus a quarter of
// the second leaves the grooves and cancels the shape of the hand. The
// Gaussian is built from repeated passes of a small one measured on the
// mesh, area weighted, so it does not care how the mesh is cut up.
//
// The line itself is where that measure peaks across the groove: the
// way across is the main axis of how the measure changes nearby, and the
// peak is where its slope that way changes sign, found inside each
// triangle to a fraction of an edge.

// Below this (mm, of the measure above) a valley is not traced at all.
const TRACE=.01
// A traced line counts once it is this deep somewhere along it (mm), or
// this long (mm) and half that deep.
const KEEP=[.05,1.5,.025]
// How strongly a line asks ridges to part, by its depth as drawn (the
// measure above, tapered toward the line's ends and times carvedDepth):
// nothing below ASK[0], so ridges run over a fine wrinkle the way they do
// on a palm, and all of it from ASK[1]. On the sculpted hand this was set
// on, the main lines measure 0.06 to 0.15, lesser lines 0.03 to 0.05 and
// the fine wrinkles, more than half of all that is traced, under 0.03.
export const ASK=[.025,.07]
// A line fades out toward each end over this distance (mm) along it.
const TAPER=3
// A digit's flexion crease is a crease whatever its depth in the mesh;
// sculpts cut them shallow and wide, so they measure like a palm's lesser
// lines (0.02 to 0.05 on the hand this was set on). It asks as a line of
// at least this depth: in full down to carvedDepth 0.5, then fading.
const FLEXION=2*ASK[1]
// The Gaussian's sigma for one pass (mm). A mesh coarser than SPACING
// (median edge, mm) cannot carry a groove narrow enough to find, and is
// taken to carry none.
const SIGMA=.7,SPACING=1.1
// Two pieces of line whose ends lie closer than this (mm), one pointing
// at the other, are one line broken where another crosses it.
const BRIDGE=1.6
// Depth is averaged along a line over this distance (mm) each way, so a
// line that wavers in depth asks evenly.
const EVEN=1.5
// A mesh carries creases of its own once this much carved line (mm,
// depth weighted) lies where ridges grow: on the palm, and across the
// folding side of the digits. A carved hand has many hundreds; a smooth
// one has a few short valleys where digits meet, and nail folds on the
// back, which do not count.
export const ENOUGH=80

const ramp=(lo,hi,v)=>{const t=Math.min(1,Math.max(0,(v-lo)/(hi-lo)));return t*t*(3-2*t)}
// How much of a full ask a line this deep makes, 0 to 1. The shader
// works it out again from carvedDepth.
export const carvedAsk=depth=>ramp(ASK[0],ASK[1],depth)
// How much a line this deep counts toward a mesh having creases.
const weight=depth=>Math.min(1,depth/KEEP[0])

// Find the carved valleys of a mesh. Positions are read at rest, in mesh
// units; unitsPerMM converts. include(i), if given, leaves vertices out.
// Returns the lines as segments in millimetres, mesh space:
//   {segments: Float32Array [x0,y0,z0, x1,y1,z1, ...], depth: Float32Array
//    (one per segment, mm), length (mm, depth weighted), spacing (median
//    edge, mm)}
// How much of that is enough to follow depends on where it lies: see
// carvedOnSkin.
export function findCarved(geometry,{unitsPerMM=.001,include}={}){
  const position=geometry.attributes.position,normal=geometry.attributes.normal,count=position.count
  const index=geometry.index?geometry.index.array:Uint32Array.from({length:count},(_,i)=>i)
  // Only the vertices this mesh draws: a glTF mesh of several materials
  // shares one vertex list among its parts.
  const drawn=new Uint8Array(count)
  for(let t=0;t<index.length;t++)drawn[index[t]]=1
  // Weld split vertices, so the mesh can be walked across seams: an open
  // hash on positions rounded to a micrometre.
  const rep=new Int32Array(count),P=new Float32Array(3*count),Q=new Int32Array(3*count)
  let size=1;while(size<2*count)size*=2
  const slot=new Int32Array(size).fill(-1)
  for(let i=0;i<count;i++){
    if(!drawn[i]){rep[i]=i;continue}
    const x=position.getX(i)/unitsPerMM,y=position.getY(i)/unitsPerMM,z=position.getZ(i)/unitsPerMM
    P[3*i]=x;P[3*i+1]=y;P[3*i+2]=z
    const a=Math.round(x*1e3),b=Math.round(y*1e3),c=Math.round(z*1e3)
    Q[3*i]=a;Q[3*i+1]=b;Q[3*i+2]=c
    let h=(Math.imul(a,73856093)^Math.imul(b,19349663)^Math.imul(c,83492791))&(size-1)
    for(;;){
      const j=slot[h]
      if(j<0){slot[h]=i;rep[i]=i;break}
      if(Q[3*j]===a&&Q[3*j+1]===b&&Q[3*j+2]===c){rep[i]=j;break}
      h=(h+1)&(size-1)
    }
  }
  // Normals: the mesh's own, or, with none, from its faces (the geometry
  // is left as it is).
  const N=new Float32Array(3*count)
  if(normal)for(let i=0;i<count;i++){if(!drawn[i])continue;const r=3*rep[i];N[r]+=normal.getX(i);N[r+1]+=normal.getY(i);N[r+2]+=normal.getZ(i)}
  // The triangles on the skin in question, by welded vertex.
  const tris=[],area=new Float32Array(count),edges=[]
  for(let t=0;t+2<index.length;t+=3){
    const a0=index[t],b0=index[t+1],c0=index[t+2]
    if(include&&!(include(a0)&&include(b0)&&include(c0)))continue
    const a=rep[a0],b=rep[b0],c=rep[c0]
    if(a===b||b===c||a===c)continue
    const ux=P[3*b]-P[3*a],uy=P[3*b+1]-P[3*a+1],uz=P[3*b+2]-P[3*a+2],vx=P[3*c]-P[3*a],vy=P[3*c+1]-P[3*a+1],vz=P[3*c+2]-P[3*a+2]
    const cx=uy*vz-uz*vy,cy=uz*vx-ux*vz,cz=ux*vy-uy*vx,A=Math.hypot(cx,cy,cz)/6
    if(!(A>0))continue
    if(!normal)for(const v of [a,b,c]){N[3*v]+=cx;N[3*v+1]+=cy;N[3*v+2]+=cz}
    area[a]+=A;area[b]+=A;area[c]+=A
    tris.push(a,b,c)
  }
  for(let t=0,step=Math.max(3,3*Math.floor(tris.length/3/2e4));t<tris.length;t+=step)edges.push(Math.hypot(P[3*tris[t+1]]-P[3*tris[t]],P[3*tris[t+1]+1]-P[3*tris[t]+1],P[3*tris[t+1]+2]-P[3*tris[t]+2]))
  for(let i=0;i<count;i++)if(rep[i]===i){const l=Math.hypot(N[3*i],N[3*i+1],N[3*i+2])||1;N[3*i]/=l;N[3*i+1]/=l;N[3*i+2]/=l}
  const none={segments:new Float32Array(0),depth:new Float32Array(0),taper:new Float32Array(0),length:0,spacing:0,soft:null}
  if(!tris.length)return none
  const spacing=edges.sort((x,y)=>x-y)[edges.length>>1]
  if(!(spacing<=SPACING))return {...none,spacing}
  // Walking order: every welded vertex and the ones it shares an edge with.
  const start=new Int32Array(count+1)
  for(let t=0;t<tris.length;t+=3)for(let e=0;e<3;e++){start[tris[t+e]+1]+=2}
  for(let i=0;i<count;i++)start[i+1]+=start[i]
  const adj=new Int32Array(start[count]),fill=start.slice(0,count)
  for(let t=0;t<tris.length;t+=3)for(let e=0;e<3;e++){const a=tris[t+e],b=tris[t+(e+1)%3],c=tris[t+(e+2)%3];adj[fill[a]++]=b;adj[fill[a]++]=c}
  // A small Gaussian, sigma s, cut at 2.5 s, found by walking the mesh.
  // Two passes make sigma about 1 mm and eight about 2 mm.
  const s=SIGMA,cut2=6.25*s*s,used=Math.max(1,Math.round(1/(s*s)))
  const off=new Int32Array(count+1),stamp=new Int32Array(count).fill(-1),queue=new Int32Array(count)
  let list=new Int32Array(Math.min(count,tris.length)*40),wts=new Float32Array(list.length),n=0
  for(let i=0;i<count;i++){
    off[i]=n
    if(start[i]===start[i+1])continue
    let head=0,tail=0;queue[tail++]=i;stamp[i]=i
    const x=P[3*i],y=P[3*i+1],z=P[3*i+2]
    while(head<tail){
      const j=queue[head++],dx=P[3*j]-x,dy=P[3*j+1]-y,dz=P[3*j+2]-z
      if(n>=list.length){const l=new Int32Array(2*list.length);l.set(list);list=l;const w=new Float32Array(2*wts.length);w.set(wts);wts=w}
      list[n]=j;wts[n]=area[j]*Math.exp(-(dx*dx+dy*dy+dz*dz)/(2*s*s));n++
      for(let e=start[j];e<start[j+1];e++){
        const k=adj[e]
        if(stamp[k]===i)continue
        stamp[k]=i
        const ex=P[3*k]-x,ey=P[3*k+1]-y,ez=P[3*k+2]-z
        if(ex*ex+ey*ey+ez*ez<=cut2)queue[tail++]=k
      }
    }
  }
  off[count]=n
  let cur=P.slice(),next=new Float32Array(3*count),near=null
  for(let pass=1;pass<=4*used;pass++){
    for(let i=0;i<count;i++){
      const a=off[i],b=off[i+1]
      if(a===b){next[3*i]=cur[3*i];next[3*i+1]=cur[3*i+1];next[3*i+2]=cur[3*i+2];continue}
      let x=0,y=0,z=0,w=0
      for(let e=a;e<b;e++){const j=list[e],k=wts[e];x+=k*cur[3*j];y+=k*cur[3*j+1];z+=k*cur[3*j+2];w+=k}
      next[3*i]=x/w;next[3*i+1]=y/w;next[3*i+2]=z/w
    }
    ;[cur,next]=[next,cur]
    if(pass===used)near=cur.slice()
  }
  const c=new Float32Array(count)
  for(let i=0;i<count;i++){
    if(off[i]===off[i+1])continue
    let d1=0,d2=0
    for(let k=0;k<3;k++){d1+=(near[3*i+k]-P[3*i+k])*N[3*i+k];d2+=(cur[3*i+k]-P[3*i+k])*N[3*i+k]}
    c[i]=d1-d2/4
  }
  // The slope of that measure in each vertex's tangent plane, from the
  // vertices it shares an edge with.
  const G=new Float32Array(3*count)
  for(let i=0;i<count;i++){
    if(start[i]===start[i+1])continue
    const nx=N[3*i],ny=N[3*i+1],nz=N[3*i+2]
    let tx=Math.abs(nx)<.9?1:0,ty=tx?0:1,tz=0
    const dn=tx*nx+ty*ny;tx-=dn*nx;ty-=dn*ny;tz-=dn*nz
    const tl=Math.hypot(tx,ty,tz);tx/=tl;ty/=tl;tz/=tl
    const ux=ny*tz-nz*ty,uy=nz*tx-nx*tz,uz=nx*ty-ny*tx
    let a11=0,a12=0,a22=0,b1=0,b2=0
    for(let e=start[i];e<start[i+1];e++){
      const j=adj[e],dx=P[3*j]-P[3*i],dy=P[3*j+1]-P[3*i+1],dz=P[3*j+2]-P[3*i+2]
      const u=dx*tx+dy*ty+dz*tz,v=dx*ux+dy*uy+dz*uz,dc=c[j]-c[i]
      a11+=u*u;a12+=u*v;a22+=v*v;b1+=u*dc;b2+=v*dc
    }
    const det=a11*a22-a12*a12
    if(!(Math.abs(det)>1e-12))continue
    const g1=(a22*b1-a12*b2)/det,g2=(a11*b2-a12*b1)/det
    G[3*i]=g1*tx+g2*ux;G[3*i+1]=g1*ty+g2*uy;G[3*i+2]=g1*tz+g2*uz
  }
  // The way across: main axis of the slopes nearby. S: the slope that way.
  const E=new Float32Array(3*count),S=new Float32Array(count)
  for(let i=0;i<count;i++){
    if(off[i]===off[i+1]||c[i]<TRACE*.5)continue
    let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0
    for(let e=off[i];e<off[i+1];e++){
      const j=list[e],w=wts[e],gx=G[3*j],gy=G[3*j+1],gz=G[3*j+2]
      xx+=w*gx*gx;xy+=w*gx*gy;xz+=w*gx*gz;yy+=w*gy*gy;yz+=w*gy*gz;zz+=w*gz*gz
    }
    let vx=G[3*i]+1e-9,vy=G[3*i+1],vz=G[3*i+2]
    for(let k=0;k<12;k++){
      const ax=xx*vx+xy*vy+xz*vz,ay=xy*vx+yy*vy+yz*vz,az=xz*vx+yz*vy+zz*vz,l=Math.hypot(ax,ay,az)||1
      vx=ax/l;vy=ay/l;vz=az/l
    }
    E[3*i]=vx;E[3*i+1]=vy;E[3*i+2]=vz
    S[i]=vx*G[3*i]+vy*G[3*i+1]+vz*G[3*i+2]
  }
  // Inside each triangle, the way across of its corners made to agree,
  // the line runs where S passes through zero falling.
  const points=new Map(),pts=[],segs=[]
  for(let t=0;t<tris.length;t+=3){
    const v0=tris[t],v1=tris[t+1],v2=tris[t+2]
    if(c[v0]<TRACE&&c[v1]<TRACE&&c[v2]<TRACE)continue
    // The corner deepest in the valley sets which way is across.
    const v=[v0,v1,v2],r=c[v0]>=c[v1]&&c[v0]>=c[v2]?v0:c[v1]>=c[v2]?v1:v2,ex=E[3*r],ey=E[3*r+1],ez=E[3*r+2]
    const sv=v.map(k=>(E[3*k]*ex+E[3*k+1]*ey+E[3*k+2]*ez<0?-1:1)*S[k])
    const hit=[]
    for(let m=0;m<3;m++){
      const a=v[m],b=v[(m+1)%3],sa=sv[m],sb=sv[(m+1)%3]
      if(!(sa*sb<0))continue
      const run=(P[3*b]-P[3*a])*ex+(P[3*b+1]-P[3*a+1])*ey+(P[3*b+2]-P[3*a+2])*ez
      if((sb-sa)*run>=0)continue
      const u=sa/(sa-sb),depth=c[a]+u*(c[b]-c[a])
      if(depth<TRACE)continue
      const lo=Math.min(a,b),hi=Math.max(a,b),key=lo*count+hi
      let p=points.get(key)
      if(p===undefined){
        const w=a<b?u:1-u
        p=pts.length;points.set(key,p)
        pts.push([P[3*lo]+w*(P[3*hi]-P[3*lo]),P[3*lo+1]+w*(P[3*hi+1]-P[3*lo+1]),P[3*lo+2]+w*(P[3*hi+2]-P[3*lo+2]),depth])
      }
      hit.push(p)
    }
    if(hit.length===2)segs.push(hit[0],hit[1])
  }
  // Join the pieces into lines. A piece that ends pointing at another
  // close by is bridged to it: lines break where another crosses them.
  const parent=Int32Array.from({length:pts.length},(_,i)=>i)
  const root=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i}
  const join=(a,b)=>{a=root(a);b=root(b);if(a!==b)parent[a]=b}
  const degree=new Int32Array(pts.length),other=new Int32Array(pts.length).fill(-1)
  for(let k=0;k<segs.length;k+=2){join(segs[k],segs[k+1]);degree[segs[k]]++;degree[segs[k+1]]++;other[segs[k]]=segs[k+1];other[segs[k+1]]=segs[k]}
  const cell=BRIDGE,grid=new Map(),at=p=>`${Math.floor(pts[p][0]/cell)},${Math.floor(pts[p][1]/cell)},${Math.floor(pts[p][2]/cell)}`
  for(let p=0;p<pts.length;p++){const id=at(p);let l=grid.get(id);if(!l)grid.set(id,l=[]);l.push(p)}
  for(let p=0;p<pts.length;p++){
    if(degree[p]!==1)continue
    const a=pts[p],b=pts[other[p]],tl=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
    if(!(tl>0))continue
    const tx=(a[0]-b[0])/tl,ty=(a[1]-b[1])/tl,tz=(a[2]-b[2])/tl
    const gx=Math.floor(a[0]/cell),gy=Math.floor(a[1]/cell),gz=Math.floor(a[2]/cell)
    let best=-1,score=Infinity
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
      for(const r of grid.get(`${gx+i},${gy+j},${gz+k}`)??[]){
        if(r===p||r===other[p])continue
        const q=pts[r],dx=q[0]-a[0],dy=q[1]-a[1],dz=q[2]-a[2],d=Math.hypot(dx,dy,dz)
        if(!(d>0)||d>BRIDGE)continue
        // Ahead of the end, within 35 degrees, and not back along its own line.
        if((dx*tx+dy*ty+dz*tz)/d<.82)continue
        if(root(r)===root(p)&&d<.5*BRIDGE)continue
        if(d<score){score=d;best=r}
      }
    }
    if(best>=0){segs.push(p,best);join(p,best)}
  }
  const len=new Float64Array(pts.length),peak=new Float64Array(pts.length)
  const seg=k=>{const a=pts[segs[k]],b=pts[segs[k+1]];return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])}
  for(let k=0;k<segs.length;k+=2){const r=root(segs[k]);len[r]+=seg(k);peak[r]=Math.max(peak[r],pts[segs[k]][3],pts[segs[k+1]][3])}
  const keep=r=>peak[r]>=KEEP[0]||(len[r]>=KEEP[1]&&peak[r]>=KEEP[2])
  // Depth averaged along each line, over the points of that line nearby.
  const even=new Float32Array(pts.length)
  for(let p=0;p<pts.length;p++){
    if(!keep(root(p)))continue
    const a=pts[p],r=root(p),gx=Math.floor(a[0]/cell),gy=Math.floor(a[1]/cell),gz=Math.floor(a[2]/cell)
    let sum=0,w=0
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
      for(const q of grid.get(`${gx+i},${gy+j},${gz+k}`)??[]){
        if(root(q)!==r)continue
        const b=pts[q],d2=(b[0]-a[0])**2+(b[1]-a[1])**2+(b[2]-a[2])**2
        if(d2>EVEN*EVEN)continue
        const k2=1-d2/(EVEN*EVEN);sum+=k2*b[3];w+=k2
      }
    }
    even[p]=sum/w
  }
  // A traced line steps a little from one triangle to the next. Ease
  // each point toward its two neighbours along the line, a few times;
  // ends and forks stay put.
  const ends=Array.from({length:pts.length},()=>[])
  for(let k=0;k<segs.length;k+=2){ends[segs[k]].push(segs[k+1]);ends[segs[k+1]].push(segs[k])}
  for(let it=0;it<3;it++){
    const moved=pts.map((a,p)=>{
      const e=ends[p]
      if(e.length!==2)return a
      const b=pts[e[0]],c=pts[e[1]]
      return [.5*a[0]+.25*(b[0]+c[0]),.5*a[1]+.25*(b[1]+c[1]),.5*a[2]+.25*(b[2]+c[2]),a[3]]
    })
    for(let p=0;p<pts.length;p++)pts[p]=moved[p]
  }
  // How far each point lies from the nearest end of its line, along the
  // line, up to TAPER: a crease fades out toward its ends, and so does
  // the parting it asks for.
  const fromEnd=new Float32Array(pts.length).fill(TAPER),todo=[]
  for(let p=0;p<pts.length;p++)if(ends[p].length===1&&keep(root(p))){fromEnd[p]=0;todo.push(p)}
  while(todo.length){
    const p=todo.pop(),a=pts[p]
    for(const q of ends[p]){
      const b=pts[q],d=fromEnd[p]+Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
      if(d<fromEnd[q]){fromEnd[q]=d;todo.push(q)}
    }
  }
  const out=[],depth=[],taper=[]
  let length=0
  for(let k=0;k<segs.length;k+=2){
    if(!keep(root(segs[k])))continue
    const a=pts[segs[k]],b=pts[segs[k+1]],d=.5*(even[segs[k]]+even[segs[k+1]])
    out.push(a[0],a[1],a[2],b[0],b[1],b[2]);depth.push(d)
    taper.push(ramp(0,TAPER,.5*(fromEnd[segs[k]]+fromEnd[segs[k+1]])))
    length+=seg(k)*weight(d)
  }
  // The skin with its carved lines smoothed away: the normal of the
  // surface averaged over about 2 mm, for every vertex drawn.
  const soft=new Float32Array(3*count)
  for(let t=0;t<tris.length;t+=3){
    const a=tris[t],b=tris[t+1],c=tris[t+2]
    const ux=cur[3*b]-cur[3*a],uy=cur[3*b+1]-cur[3*a+1],uz=cur[3*b+2]-cur[3*a+2],vx=cur[3*c]-cur[3*a],vy=cur[3*c+1]-cur[3*a+1],vz=cur[3*c+2]-cur[3*a+2]
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
    for(const v of [a,b,c]){soft[3*v]+=nx;soft[3*v+1]+=ny;soft[3*v+2]+=nz}
  }
  for(let i=0;i<count;i++){
    const r=3*rep[i],l=Math.hypot(soft[r],soft[r+1],soft[r+2])
    if(!drawn[i]||!(l>0))continue
    if(rep[i]===i){soft[r]/=l;soft[r+1]/=l;soft[r+2]/=l}
  }
  for(let i=0;i<count;i++)if(rep[i]!==i){const r=3*rep[i];soft[3*i]=soft[r];soft[3*i+1]=soft[r+1];soft[3*i+2]=soft[r+2]}
  return {segments:Float32Array.from(out),depth:Float32Array.from(depth),taper:Float32Array.from(taper),length,spacing,soft}
}

// For every vertex of the mesh, what the carved lines nearby ask of it.
//
// field, two numbers a vertex: the distance (mm) to the line that asks
// most here and that line's depth, tapered toward its ends. Only lines
// deep enough to part ridges at all count (see ASK); a vertex with none
// within reach gets reach and 0. Linear across a triangle, the distance
// is exact wherever the line is straight and a little long right at it,
// which a soft ask does not notice. Which line asks most is judged at
// carvedDepth depth, so where two lines meet, the deeper one keeps its
// parting and a fine line beside it does not cut into it. A line that
// found.flexion marks (see carvedFlexion) counts as at least FLEXION deep.
//
// bend, three numbers a vertex, or null: how far the vertex normal turns
// to become the normal of the skin with its carved lines smoothed away
// (see findCarved), near any traced line, on the side of the hand that
// faces along face. Elsewhere zero. Added to the normal at a share, it
// makes the carved lines read shallower without moving the surface.
export function carvedField(geometry,found,{unitsPerMM=.001,include,reach=3,depth=1,face=null}={}){
  const position=geometry.attributes.position,normal=geometry.attributes.normal,count=position.count
  const field=new Float32Array(2*count)
  for(let i=0;i<count;i++)field[2*i]=reach
  const {segments:L,depth:D,taper,soft}=found,m=D.length
  const bend=soft&&normal&&m?new Float32Array(3*count):null
  if(!m)return {field,bend}
  const drawn=new Uint8Array(count),index=geometry.index?.array
  if(index)for(let t=0;t<index.length;t++)drawn[index[t]]=1;else drawn.fill(1)
  // Cells of reach mm; a key from three cell numbers, each well inside 2^20.
  const cell=reach,grid=new Map(),key=(x,y,z)=>((x+524288)*1048576+(y+524288))*1048576+(z+524288)
  for(let k=0;k<m;k++){
    const x=.5*(L[6*k]+L[6*k+3]),y=.5*(L[6*k+1]+L[6*k+4]),z=.5*(L[6*k+2]+L[6*k+5])
    const id=key(Math.floor(x/cell),Math.floor(y/cell),Math.floor(z/cell))
    let l=grid.get(id);if(!l)grid.set(id,l=[]);l.push(k)
  }
  // A digit's flexion crease asks as a deep line however shallow it was
  // cut: the ridges always end at one.
  const deep=Float32Array.from(D,(d,k)=>(found.flexion?.[k]===2?0:Math.max(d,found.flexion?.[k]?FLEXION:0))*(taper?.[k]??1))
  const ask=Float32Array.from(deep,d=>carvedAsk(d*depth)),parts=Uint8Array.from(deep,d=>carvedAsk(d)>0?1:0)
  const [fx,fy,fz]=face??[0,0,0]
  for(let i=0;i<count;i++){
    if(!drawn[i]||include&&!include(i))continue
    const x=position.getX(i)/unitsPerMM,y=position.getY(i)/unitsPerMM,z=position.getZ(i)/unitsPerMM
    const gx=Math.floor(x/cell),gy=Math.floor(y/cell),gz=Math.floor(z/cell)
    let any=reach*reach,near=reach*reach,nearDeep=0,best=0,bestD=0,bestDeep=0
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){
      const l=grid.get(key(gx+a,gy+b,gz+c))
      if(!l)continue
      for(const k of l){
        const ax=L[6*k],ay=L[6*k+1],az=L[6*k+2],ux=L[6*k+3]-ax,uy=L[6*k+4]-ay,uz=L[6*k+5]-az
        const wx=x-ax,wy=y-ay,wz=z-az,uu=ux*ux+uy*uy+uz*uz
        const t=uu>0?Math.min(1,Math.max(0,(wx*ux+wy*uy+wz*uz)/uu)):0
        const dx=wx-t*ux,dy=wy-t*uy,dz=wz-t*uz,d2=dx*dx+dy*dy+dz*dz
        if(d2<any)any=d2
        if(!parts[k])continue
        if(d2<near){near=d2;nearDeep=deep[k]}
        if(ask[k]>0){
          const d=Math.sqrt(d2),v=carvedProfile(d,ask[k])
          if(v>best){best=v;bestD=d;bestDeep=deep[k]}
        }
      }
    }
    if(best>0){field[2*i]=bestD;field[2*i+1]=bestDeep}
    else if(nearDeep>0){field[2*i]=Math.sqrt(near);field[2*i+1]=nearDeep}
    if(bend&&any<reach*reach){
      const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i),nl=Math.hypot(nx,ny,nz)||1
      const side=face?ramp(-.35,-.05,(nx*fx+ny*fy+nz*fz)/nl):1,w=(1-ramp(1.5,reach,Math.sqrt(any)))*side
      if(w>0)for(let k=0;k<3;k++)bend[3*i+k]=w*(soft[3*i+k]-[nx,ny,nz][k]/nl)
    }
  }
  return {field,bend}
}

// Which side of a joint a carved line lies across: 1 its folding side,
// -1 its back, 0 neither. Joint and line in the same frame (mm): a the
// line's middle, d its direction times its length.
function acrossJoint(j,mid,d,len){
  const dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2],o=[mid[0]-j.at[0],mid[1]-j.at[1],mid[2]-j.at[2]]
  const along=dot(o,j.axis)
  if(Math.abs(along)>j.range)return 0
  const side=dot(o,j.up),lat=Math.sqrt(Math.max(0,dot(o,o)-along*along-side*side))
  if(Math.hypot(side,lat)>1.6*j.radius)return 0
  // The flanks are left out: webs between digits are valleys too.
  if(lat>.85*j.radius)return 0
  // A crease runs round the digit, not along it.
  if(Math.abs(dot(d,j.axis))/len>.6)return 0
  return side>=0?1:-1
}
const eachSegment=(found,toFrame,visit)=>{
  const {segments:L,depth}=found
  for(let k=0;k<depth.length;k++){
    const a=toFrame(L[6*k],L[6*k+1],L[6*k+2]),b=toFrame(L[6*k+3],L[6*k+4],L[6*k+5])
    const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],len=Math.hypot(...d)
    if(len>0)visit(k,[.5*(a[0]+b[0]),.5*(a[1]+b[1]),.5*(a[2]+b[2])],d,len)
  }
}

// How much carved line lies across each joint, on its folding side and
// on its back, depth weighted (mm). Joints and lines in the same frame,
// millimetres: joints as placeJoints returns them, the lines moved into
// that frame by toFrame(x, y, z) -> [x, y, z].
export function carvedAtJoints(found,joints,toFrame){
  const out=joints.map(()=>({front:0,back:0}))
  eachSegment(found,toFrame,(k,mid,d,len)=>joints.forEach((j,n)=>{
    const side=acrossJoint(j,mid,d,len),w=len*weight(found.depth[k])
    if(side>0)out[n].front+=w;else if(side<0)out[n].back+=w
  }))
  return out
}

// Which carved lines are the flexion creases of a digit: across the
// folding side of a joint other than the wrist. One a line; two where the
// mesh carries too little of the joint's crease, so that one is drawn: the
// ridges part along that one, and not along the trace beside it as well.
export function carvedFlexion(found,joints,toFrame){
  const out=new Uint8Array(found.depth.length),fold=joints.filter(j=>j.style!=='wrist')
  eachSegment(found,toFrame,(k,mid,d,len)=>{const j=fold.find(j=>acrossJoint(j,mid,d,len)>0);if(j)out[k]=j.carved&&!j.carved.front?2:1})
  return out
}

// Moves mesh-space millimetres into a hand's palm frame (millimetres
// along across, forward and the palm normal from the wrist).
export function palmFrameOf(hand){
  const {palm,unitsPerMM}=hand,[wx,wy,wz]=palm.wrist.map(v=>v/unitsPerMM),{across:a,forward:b,normal:n}=palm
  return (x,y,z)=>{x-=wx;y-=wy;z-=wz;return [x*a[0]+y*a[1]+z*a[2],x*b[0]+y*b[1]+z*b[2],x*n[0]+y*n[1]+z*n[2]]}
}

// How much carved line lies on the palm, between the wrist and the
// finger bases, on the palm's own face: depth weighted, mm.
export function carvedOnPalm(found,hand){
  const {segments:L,depth}=found,{palm}=hand,toFrame=palmFrameOf(hand)
  let sum=0
  for(let k=0;k<depth.length;k++){
    const [u,v,w]=toFrame(.5*(L[6*k]+L[6*k+3]),.5*(L[6*k+1]+L[6*k+4]),.5*(L[6*k+2]+L[6*k+5]))
    const x=(u-palm.offset)/palm.width,y=v/palm.length,z=w/palm.width
    if(Math.abs(x)>40||y<0||y>80||z<-12)continue
    sum+=Math.hypot(L[6*k+3]-L[6*k],L[6*k+4]-L[6*k+1],L[6*k+5]-L[6*k+2])*weight(depth[k])
  }
  return sum
}

// Where the carved lines lie on a hand or foot, depth weighted (mm): on
// the palm (zero off a hand), across each joint on its folding side and
// its back, and on skin with ridges all told (palm and joint fronts, the
// wrist left out). joints as placeJoints returns them.
export function carvedOnSkin(found,hand,joints,{palmar=true}={}){
  const palm=palmar?carvedOnPalm(found,hand):0
  const across=carvedAtJoints(found,joints,palmFrameOf(hand))
  const ridged=palm+across.reduce((sum,a,n)=>sum+(joints[n].style==='wrist'?0:a.front),0)
  return {palm,joints:across,ridged,enough:ridged>=ENOUGH}
}
