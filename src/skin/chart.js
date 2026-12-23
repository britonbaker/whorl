import {Vec} from './vec.js'
// Lay the net over a hand. The skin is two soft sheets, like the two halves
// of a glove: one covers the back and laps round the sides, the other covers
// the palm side. Each sheet's edge lies in the middle of the other, so
// nothing is ever drawn at an edge. Within a sheet the net's lines turn with
// the limb, and the net is stretched as little as that allows.

// Smooth noise through space, -1 to 1, a millimetre or so to a step.
function drift(x,y,z,s){
  const h=(i,j,k)=>{let n=Math.imul(i,374761393)^Math.imul(j,668265263)^Math.imul(k,1274126177)^Math.imul(s,2246822519);n=Math.imul(n^n>>>13,1274126177);return ((n^n>>>16)>>>0)/2147483648-1}
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),e=t=>t*t*(3-2*t),u=e(x-i),v=e(y-j),w=e(z-k),m=(a,b,t)=>a+(b-a)*t
  return m(m(m(h(i,j,k),h(i+1,j,k),u),m(h(i,j+1,k),h(i+1,j+1,k),u),v),m(m(h(i,j,k+1),h(i+1,j,k+1),u),m(h(i,j+1,k+1),h(i+1,j+1,k+1),u),v),w)
}
const vec=p=>new Vec(...p)
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}

// Points joined by position, so a split in the mesh is not an edge.
function weld(g,mm){
  const p=g.position,n=p.length/3,index=g.index??Uint32Array.from({length:n},(_,i)=>i),ids=new Map(),of=new Int32Array(n).fill(-1),P=[],show=g.show,sound=i=>Number.isFinite(p[3*i]+p[3*i+1]+p[3*i+2])
  // Only triangles that show some skin, and none with a broken corner.
  const used=[];for(let t=0;t+2<index.length;t+=3){const c=[index[t],index[t+1],index[t+2]];if(c.every(sound)&&(!show||c.some(i=>show[i]>0)))used.push(...c)}
  for(const i of used)if(of[i]<0){const x=p[3*i],y=p[3*i+1],z=p[3*i+2],k=x.toFixed(7)+','+y.toFixed(7)+','+z.toFixed(7);if(!ids.has(k)){ids.set(k,P.length/3);P.push(x/mm,y/mm,z/mm)}of[i]=ids.get(k)}
  const T=[];for(let t=0;t<used.length;t+=3){const a=of[used[t]],b=of[used[t+1]],c=of[used[t+2]];if(a!==b&&b!==c&&a!==c)T.push(a,b,c)}
  return {P:Float64Array.from(P),T:Uint32Array.from(T),of,n:P.length/3}
}

// Distance over the skin from a set of points, going out edge by edge.
function spread(n,links,from,visit){
  const D=new Float64Array(n).fill(Infinity),step=.5,buckets=[]
  const push=(i,d)=>{if(d<D[i]){D[i]=d;(buckets[Math.floor(d/step)]??=[]).push(i)}}
  for(const i of from)push(i,0)
  const done=new Uint8Array(n)
  for(let q=0;q<buckets.length;q++)for(let e=0;e<(buckets[q]?.length??0);e++){
    const i=buckets[q][e];if(done[i])continue;done[i]=1
    for(let k=links.start[i];k<links.start[i+1];k++){const j=links.to[k],d=D[i]+links.long[k];if(!done[j]&&d<D[j]){visit?.(j,i);push(j,d)}}
  }
  return D
}

// g: {position, index}, plain arrays. hand: the shared description.
export function layChart(g,hand,{seed=0,age=.35,fade=0}={}){
  const mm=hand.unitsPerMM,{P,T,of,n}=weld(g,mm),m=T.length/3;if(m<20)throw Error('there is no surface around the hand joints')
  const at=i=>new Vec(P[3*i],P[3*i+1],P[3*i+2])
  // The limb's own directions, from the joints.
  const L=hand.landmarks,pt=p=>vec(p).divideScalar(mm),wrist=pt(L.wrist),face=vec(hand.palm.normal),across=vec(hand.palm.across),forward=vec(hand.palm.forward)
  const bones=[],knuckles=[]
  L.fingers.forEach((f,d)=>{
    const c=f.map(pt),thumb=d===0||(L.secondThumb&&d===L.fingers.length-1),pad=thumb?face.clone().multiplyScalar(.45).addScaledVector(across,d?-.9:.9):face
    if(c.length<4)c.push(c[2].clone().addScaledVector(c[2].clone().sub(c[1]).normalize(),22))
    for(let k=0;k<3;k++){const a=c[k],b=c[k+1],run=b.clone().sub(a).normalize(),back=thumb?pad.clone().projectOnPlane(run).negate():across.clone().cross(run);if(!thumb&&back.dot(face)>0&&run.dot(forward)>.3)back.negate();bones.push({a,b,run,back:back.normalize(),finger:1,end:k===2?d:-1})}
    bones.push({a:wrist,b:c[0],run:c[0].clone().sub(wrist).normalize(),back:thumb?face.clone().negate().lerp(pad.clone().negate(),.4).normalize():face.clone().negate(),finger:0})
    for(let k=thumb?1:0;k<3;k++)knuckles.push({at:c[k],behind:k?bones.at(-5+k).run:bones.at(-1).run,before:k?c[k].distanceTo(c[k-1]):c[0].distanceTo(wrist),after:c[k+1].distanceTo(c[k]),run:bones.at(-4+Math.min(k,2)).run,kind:thumb?(k===2?1:0):k,size:k===0?11:k===1?8.5:6.5,back:bones.at(-4+Math.min(k,2)).back})
  })
  bones.push({a:wrist.clone().addScaledVector(forward,-900),b:wrist,run:forward.clone(),back:face.clone().negate(),finger:0})

  // Between two knuckles, and between the thumb and the first, loose skin gathers in longer creases.
  const gaps=[],base=L.fingers.map(f=>pt(f[f.length>3?1:0])),heads=L.fingers.map((f,d)=>d===0||(L.secondThumb&&d===L.fingers.length-1)?base[d]:pt(f[0]))
  for(let d=0;d+1<heads.length;d++){const thumb=d===0||(L.secondThumb&&d===heads.length-2),far=heads[d].distanceTo(heads[d+1]);gaps.push({at:heads[d].clone().lerp(heads[d+1],thumb?.45:.5).addScaledVector(forward,thumb?-2:-5),wide:thumb?.5*far:.42*far,long:thumb?24:16,much:thumb?.45:1})}

  // Which way each point faces, and its neighbours.
  const N=new Float64Array(3*n),a=new Vec(),b=new Vec(),c=new Vec(),q=new Vec(),count=new Uint32Array(n+1)
  for(let t=0;t<m;t++){const [i,j,k]=T.subarray(3*t,3*t+3);a.fromArray(P,3*i);b.fromArray(P,3*j).sub(a);c.fromArray(P,3*k).sub(a);b.cross(c);for(const v of [i,j,k]){N[3*v]+=b.x;N[3*v+1]+=b.y;N[3*v+2]+=b.z;count[v]+=2}}
  for(let i=0;i<n;i++){a.fromArray(N,3*i).normalize().toArray(N,3*i)}
  const start=new Uint32Array(n+1);for(let i=0;i<n;i++)start[i+1]=start[i]+count[i]
  const to=new Uint32Array(start[n]),long=new Float64Array(start[n]),fill=start.slice()
  for(let t=0;t<m;t++)for(let k=0;k<3;k++){const i=T[3*t+k];for(const o of [1,2]){const j=T[3*t+(k+o)%3];to[fill[i]]=j;long[fill[i]++]=Math.hypot(P[3*i]-P[3*j],P[3*i+1]-P[3*j+1],P[3*i+2]-P[3*j+2])}}
  const links={start,to,long}
  // Which separate part each point belongs to.
  const piece=new Int32Array(n).fill(-1);for(let i=0,c=0;i<n;i++)if(piece[i]<0){const todo=[i];piece[i]=c;while(todo.length){const v=todo.pop();for(let k=start[v];k<start[v+1];k++)if(piece[to[k]]<0){piece[to[k]]=c;todo.push(to[k])}}c++}
  // How far in from the open edge at the wrist, where the hand was cut from an arm.
  let inward=null
  if(fade>0){
    const once=new Map();for(let t=0;t<m;t++)for(let k=0;k<3;k++){const i=T[3*t+k],j=T[3*t+(k+1)%3],e=i<j?i*n+j:j*n+i;once.set(e,(once.get(e)??0)+1)}
    const rim=new Set();for(const [e,c] of once)if(c===1)for(const i of [Math.floor(e/n),e%n])if(at(i).sub(wrist).dot(forward)<15)rim.add(i)
    if(rim.size)inward=spread(n,links,[...rim])
  }

  const FB=new Float64Array(3*n),FP=new Float64Array(3*n),up=new Float32Array(n),finger=new Float32Array(n),knuckle=new Float32Array(n),gap=new Float32Array(n),last=new Int8Array(n).fill(-1),dir=new Vec(),back=new Vec()
  for(let i=0;i<n;i++){
    q.fromArray(P,3*i);dir.set(0,0,0);back.set(0,0,0);let all=0,fing=0,most=0
    for(const s of bones){const len=s.b.distanceTo(s.a),t=Math.min(1,Math.max(0,a.copy(q).sub(s.a).dot(s.run)/len)),d=a.copy(s.a).addScaledVector(s.run,t*len).distanceToSquared(q),w=1/(d+9)**3;dir.addScaledVector(s.run,w);back.addScaledVector(s.back,w);all+=w;fing+=w*s.finger;if(w>most){most=w;last[i]=s.end??-1}}
    finger[i]=fing/all;b.fromArray(N,3*i);up[i]=b.dot(back.normalize())
    // Over the end of a finger each sheet keeps going the way it was: the back's down over the tip, the palm side's up over it.
    dir.normalize();const lean=Math.max(0,dir.dot(b));a.copy(dir).addScaledVector(back,-1.2*lean).projectOnPlane(b).normalize().toArray(FB,3*i);a.copy(dir).addScaledVector(back,1.2*lean).projectOnPlane(b).normalize().toArray(FP,3*i)
    let k=0;for(const j of knuckles){const l=a.copy(q).sub(j.at).dot(j.run),r=a.addScaledVector(j.run,-l).length();k=Math.max(k,Math.exp(-((l/j.size)**2))*smooth(2.4*j.size,1.5*j.size,r))}
    knuckle[i]=k*smooth(-.1,.45,up[i])
    let w=0;for(const g of gaps){const l=a.copy(q).sub(g.at).dot(forward),r=a.addScaledVector(forward,-l).dot(across);w=Math.max(w,g.much*Math.exp(-((l/g.long)**2)-(r/g.wide)**2))}
    gap[i]=w*smooth(-.1,.45,up[i])*(1-.6*finger[i])*(1-knuckle[i])
  }
  // The very ends of the digits, from under the nail's free edge round to the
  // pad, have ridges or nothing: no fine skin. A point is there if it faces
  // the way the digit points, near its end, or lies in its last few millimetres.
  // Where a nail would lie it comes back slowly, so a hand without nails shows no edge.
  const tip=new Float32Array(n)
  for(const s of bones)if(s.end>=0){
    let end=-Infinity,wide=0,some=0;const own=[];for(let i=0;i<n;i++)if(last[i]===s.end)own.push([i,a.fromArray(P,3*i).sub(s.b).dot(s.run),a.projectOnPlane(s.run).length()])
    for(const o of own)end=Math.max(end,o[1])
    for(const [,l,r] of own)if(end-l>4&&end-l<14){wide+=r;some++}
    // Seven millimetres is an ordinary fingertip's half width; a cartoon one is thicker.
    const size=some?Math.min(3,Math.max(.7,wide/some/7)):1,from=Math.max(6,Math.min(15,.8*s.a.distanceTo(s.b)/size))
    for(const [i,l] of own){const e=(end-l)/size,lean=a.fromArray(N,3*i).dot(s.run);tip[i]=Math.max(smooth(.1,.45,lean)*smooth(12,8,e),smooth(5,2.5,e),Math.min(1,Math.max(0,(from-e)/(from-3)))*smooth(.35,.8,up[i]))}
  }
  // 0 in the middle of the back to 1 in the middle of the palm side.
  const pick=ok=>{const s=[];for(let i=0;i<n;i++)if(ok(up[i]))s.push(i);return s},dB=spread(n,links,pick(u=>u>.6)),dP=spread(n,links,pick(u=>u<-.6)),side=new Float32Array(n)
  for(let i=0;i<n;i++)side[i]=Number.isFinite(dB[i]+dP[i])?dB[i]/(dB[i]+dP[i]||1):up[i]<0?1:0

  // How closely the net is packed: coarse on the knuckles, long across the fingers.
  const old=Math.max(0,(age-.35)/.65),young=Math.max(0,1-age/.35),pack=1+.16*young-.2*old,across_=i=>pack*(1-.2*finger[i])*(1-.36*knuckle[i]*(1-.6*finger[i])),along=i=>pack*(1+.25*finger[i])*(1-.36*knuckle[i]*(1-.6*finger[i]))
  const sheet=(own,shown,turn,F)=>{
    const has=new Uint8Array(n);for(let i=0;i<n;i++)has[i]=own(side[i])?1:0
    // A flat place for every point, to begin with: walk out over the skin, turning with the limb.
    const X=new Float64Array(n),Y=new Float64Array(n),run=new Vec(),wide=new Vec(),near=new Vec(),step=(i,x,y,z,s)=>{near.fromArray(N,3*i);run.fromArray(F,3*i);wide.copy(run).cross(near);return s?(wide.x*x+wide.y*y+wide.z*z)*across_(i):(run.x*x+run.y*y+run.z*z)*along(i)}
    const walk=(j,i)=>{const x=P[3*j]-P[3*i],y=P[3*j+1]-P[3*i+1],z=P[3*j+2]-P[3*i+2];X[j]=X[i]+.5*(step(i,x,y,z,1)+step(j,x,y,z,1));Y[j]=Y[i]+.5*(step(i,x,y,z,0)+step(j,x,y,z,0))}
    // From the middle of the hand; and where a hand is built of separate parts, from the middle of each.
    const mid=wrist.clone().addScaledVector(forward,45).addScaledVector(face,turn*12),first=new Map();for(let i=0;i<n;i++)if(has[i]){const d=a.fromArray(P,3*i).distanceToSquared(mid),f=first.get(piece[i]);if(!f||d<f.d)first.set(piece[i],{i,d})}
    let main=null;for(const f of first.values())if(!main||f.d<main.d)main=f
    for(const f of first.values())if(f!==main){a.fromArray(P,3*f.i).sub(b.fromArray(P,3*main.i));X[f.i]=-turn*a.dot(across);Y[f.i]=a.dot(forward)}
    spread(n,links,[...first.values()].map(f=>f.i),walk)
    // Then even it out. Every triangle has a shape it would like; settle them all at once.
    const tri=[],W=[];for(let t=0;t<m;t++){const i=T[3*t],j=T[3*t+1],k=T[3*t+2];if(has[i]&&has[j]&&has[k])tri.push(t)}
    const M=tri.length,E=new Float64Array(M*6),cot=new Float64Array(M*3),goal=new Float64Array(M*4),diag=new Float64Array(n)
    tri.forEach((t,r)=>{
      const v=[0,1,2].map(k=>T[3*t+k]),A=at(v[0]),e1=at(v[1]).sub(A),e2=at(v[2]).sub(A),nn=e1.clone().cross(e2),area=nn.length();nn.normalize()
      const f=new Vec();let sx=0,sy=0;for(const i of v){f.add(a.fromArray(F,3*i));sx+=across_(i)/3;sy+=along(i)/3}f.projectOnPlane(nn).normalize();const w=f.clone().cross(nn)
      // Triangle corners in its own flat frame: x across the limb, y along it.
      E.set([0,0,e1.dot(w),e1.dot(f),e2.dot(w),e2.dot(f)],6*r);goal.set([sx,sy,0,0],4*r)
      const e=[e2.clone().sub(e1),e2,e1];for(let k=0;k<3;k++){const p=[[e1,e2],[e1.clone().negate(),e2.clone().sub(e1)],[e2.clone().negate(),e1.clone().sub(e2)]][k];cot[3*r+k]=Math.min(8,Math.max(.03,p[0].dot(p[1])/Math.max(1e-9,area)))}
      for(let k=0;k<3;k++){diag[v[(k+1)%3]]+=cot[3*r+k];diag[v[(k+2)%3]]+=cot[3*r+k]}
    })
    const hold=1e-4,times=(x,o)=>{for(let i=0;i<n;i++)o[i]=hold*x[i];for(let r=0;r<M;r++){const t=3*tri[r],i=T[t],j=T[t+1],k=T[t+2],u=cot[3*r]*(x[j]-x[k]),v=cot[3*r+1]*(x[k]-x[i]),w=cot[3*r+2]*(x[i]-x[j]);o[j]+=u-w;o[k]+=v-u;o[i]+=w-v}}
    const settle=(x,rhs,turns)=>{const R=new Float64Array(n),Z=new Float64Array(n),D=new Float64Array(n),Q=new Float64Array(n);times(x,Q);let rz=0;for(let i=0;i<n;i++){R[i]=has[i]?rhs[i]-Q[i]:0;Z[i]=R[i]/(diag[i]+hold);D[i]=Z[i];rz+=R[i]*Z[i]}
      for(let s=0;s<turns&&rz>1e-9;s++){times(D,Q);let dq=0;for(let i=0;i<n;i++)dq+=D[i]*Q[i];const al=rz/dq;let nz=0;for(let i=0;i<n;i++)if(has[i]){x[i]+=al*D[i];R[i]-=al*Q[i];Z[i]=R[i]/(diag[i]+hold);nz+=R[i]*Z[i]}const be=nz/rz;rz=nz;for(let i=0;i<n;i++)D[i]=Z[i]+be*D[i]}}
    for(let s=0;s<4;s++){
      const bx=new Float64Array(n),by=new Float64Array(n);for(let i=0;i<n;i++)if(has[i]){bx[i]=hold*X[i];by[i]=hold*Y[i]}
      for(let r=0;r<M;r++){
        const t=3*tri[r],v=[T[t],T[t+1],T[t+2]],o=6*r,ax=E[o+2],ay=E[o+3],cx=E[o+4],cy=E[o+5],D=ax*cy-cx*ay||1e-9
        const X1=X[v[1]]-X[v[0]],X2=X[v[2]]-X[v[0]],Y1=Y[v[1]]-Y[v[0]],Y2=Y[v[2]]-Y[v[0]],xx=(X1*cy-X2*ay)/D,xy=(X2*ax-X1*cx)/D,yx=(Y1*cy-Y2*ay)/D,yy=(Y2*ax-Y1*cx)/D
        // Lines should cross the limb squarely, but may lean where squarely everywhere would crush the net.
        const lean=(s?.65:0)*Math.atan2(yx-xy,xx+yy),co=Math.cos(lean),si=Math.sin(lean),sx=goal[4*r],sy=goal[4*r+1]
        for(let k=0;k<3;k++){const i=(k+1)%3,j=(k+2)%3,dx=E[o+2*i]-E[o+2*j],dy=E[o+2*i+1]-E[o+2*j+1],w=cot[3*r+k],gx=w*sx*(co*dx-si*dy),gy=w*sy*(si*dx+co*dy);bx[v[i]]+=gx;bx[v[j]]-=gx;by[v[i]]+=gy;by[v[j]]-=gy}
      }
      settle(X,bx,s?60:120);settle(Y,by,s?60:120)
    }
    // Past the edge of the sheet carry on in the same way, for meshes with big triangles.
    const inside=[];for(let i=0;i<n;i++)if(has[i])inside.push(i);spread(n,links,inside,walk)
    let worst=[];for(let r=0;r<M;r+=3){const t=3*tri[r],o=6*r,D=E[o+2]*E[o+5]-E[o+4]*E[o+3],X1=X[T[t+1]]-X[T[t]],X2=X[T[t+2]]-X[T[t]],Y1=Y[T[t+1]]-Y[T[t]],Y2=Y[T[t+2]]-Y[T[t]];
      // Only where this sheet is drawn: past the middle of the sides the other one takes over.
      if(![0,1,2].every(k=>shown(side[T[t+k]])))continue
      worst.push((X1*Y2-X2*Y1)/D/(goal[4*r]*goal[4*r+1]))}
    worst.sort((a,b)=>a-b);return {X,Y,area:[.01,.1,.5,.9,.99].map(k=>+worst[Math.floor(k*(worst.length-1))]?.toFixed(2))}
  }
  const A=sheet(s=>s<.86,s=>s<.66,-1,FB),B=sheet(s=>s>.14,s=>s>.34,1,FP),total=g.position.length/3,chart=new Float32Array(4*total),field=new Float32Array(4*total)
  for(let i=0;i<total;i++){const w=of[i];if(w<0){field[4*i+3]=-2;continue}
    // Two less than its noise where no skin shows; the shader ends the skin between.
    const shown=(g.show?g.show[i]:1)*(inward?smooth(0,fade,inward[w]):1)
    // Skin is never laid out by ruler: let the rows wander a little.
    const n=(s,f)=>drift(P[3*w]/f,P[3*w+1]/f,P[3*w+2]/f,seed+s),x=n(1,5)+1.4*n(2,14),y=.8*n(3,5)+1.6*n(4,14)
    chart.set([A.X[w]+x,A.Y[w]+y,B.X[w]+x,B.Y[w]+y],4*i);// The second part is above nothing on a knuckle, below it between two.
    field.set([side[w],knuckle[w]-gap[w],finger[w]+tip[w],.5+.5*(.72*n(11,19)+.28*n(12,7))-2*(1-shown)],4*i)}
  if(!chart.every(Number.isFinite)||!field.every(Number.isFinite))throw Error('the skin could not be laid over this shape')
  const flat=v=>v.toArray()
  return {chart,field,knuckles:knuckles.map(j=>({...j,at:flat(j.at),run:flat(j.run),behind:flat(j.behind),back:flat(j.back),side:flat(j.run.clone().cross(j.back))})),area:[A.area,B.area]}
}
