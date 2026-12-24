// Lays a hand flat, so its skin can be kept in ordinary textures. Every digit and the palm is cut along its sides, where
// the ridges end anyway, into a front and a back, and each piece is flattened with as little stretch as it allows.
// Plain arrays in and out; no Three.js.
//   position, normal, index: the mesh; hand: {landmarks:{wrist,normal,fingers}}, in the mesh's units; unitsPerMM
//   → {uv, index, from, perMM}: from[i] is the old point new point i came from; perMM: widths of the whole texture per millimeter
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=a=>Math.sqrt(dot(a,a)),unit=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l,a[2]/l]}
const flat=(a,n)=>unit(add(a,n,-dot(a,n)))

export function unwrap({position,normal,index,hand,unitsPerMM=.001,gap=.004,arm=.3,plainer=.72}){
  const {wrist,normal:palm,fingers}=hand.landmarks,T=index.length/3,mm=unitsPerMM
  // Points in the same place are one point here, however often the file has them.
  const same=new Map(),id=new Uint32Array(position.length/3),P=[]
  for(let i=0;i<id.length;i++){const k=[0,1,2].map(c=>Math.round(position[3*i+c]/mm*1000)).join();let j=same.get(k);if(j===undefined){same.set(k,j=P.length/3);P.push(position[3*i]/mm,position[3*i+1]/mm,position[3*i+2]/mm)}id[i]=j}
  const at=i=>[P[3*i],P[3*i+1],P[3*i+2]],F=new Uint32Array(3*T),mid=new Float64Array(3*T),N=new Float64Array(3*T),area=new Float64Array(T)
  for(let t=0;t<T;t++){for(let c=0;c<3;c++)F[3*t+c]=id[index[3*t+c]];const [a,b,c]=[at(F[3*t]),at(F[3*t+1]),at(F[3*t+2])],n=cross(sub(b,a),sub(c,a));area[t]=len(n)/2
    for(let k=0;k<3;k++){mid[3*t+k]=(a[k]+b[k]+c[k])/3;N[3*t+k]=(normal[3*index[3*t]+k]+normal[3*index[3*t+1]+k]+normal[3*index[3*t+2]+k])/3}}
  // Which triangles touch along an edge.
  const edge=new Map(),next=new Int32Array(3*T).fill(-1),V=P.length/3
  for(let t=0;t<T;t++)for(let c=0;c<3;c++){const a=F[3*t+c],b=F[3*t+(c+1)%3],k=a<b?a*V+b:b*V+a,o=edge.get(k);if(o===undefined)edge.set(k,3*t+c);else if(o>=0){next[3*t+c]=o/3|0;next[o]=t;edge.set(k,-1)}}
  // Normals evened out over a few neighbors, so that the cuts run smooth.
  for(let r=0;r<12;r++){const was=N.slice();for(let t=0;t<T;t++)for(let c=0;c<3;c++){const o=next[3*t+c];if(o>=0)for(let k=0;k<3;k++)N[3*t+k]+=was[3*o+k]}for(let t=0;t<T;t++){const l=Math.hypot(N[3*t],N[3*t+1],N[3*t+2])||1;for(let k=0;k<3;k++)N[3*t+k]/=l}}
  const M=t=>[mid[3*t],mid[3*t+1],mid[3*t+2]],NT=t=>[N[3*t],N[3*t+1],N[3*t+2]]
  // Digits are what lies past a plane a little above the web, reached from the tip. What lies below the wrist is arm.
  const part=new Int16Array(T).fill(-1),W=wrist.map(v=>v/mm),up=unit(palm),frames=[]
  const flood=(start,ok,label)=>{const todo=[start];part[start]=label;while(todo.length){const t=todo.pop();for(let c=0;c<3;c++){const o=next[3*t+c];if(o>=0&&part[o]<0&&ok(o)){part[o]=label;todo.push(o)}}}}
  // Loose shells, such as nail plates: each goes with the digit it lies on, and is a piece of its own.
  const shell=new Int32Array(T).fill(-1),shells=[];for(let s=0;s<T;s++)if(shell[s]<0){const me=shells.length,todo=[s];shell[s]=me;let n=0;while(todo.length){const t=todo.pop();n++;for(let c=0;c<3;c++){const o=next[3*t+c];if(o>=0&&shell[o]<0){shell[o]=me;todo.push(o)}}}shells.push(n)}
  const body=shells.indexOf(Math.max(...shells))
  // The bones of every digit, and of the palm below it, so that a digit takes only what is nearest to it.
  const bones=fingers.flatMap((f,d)=>{const J=f.map(p=>p.map(v=>v/mm));return [[W,J[0],-1],...J.slice(1).map((p,k)=>[J[k],p,d])]}),nearest=m=>{let l=Infinity,d=-1;for(const [a,b,o] of bones){const e=sub(b,a),h=Math.min(1,Math.max(0,dot(sub(m,a),e)/dot(e,e))),q=len(sub(m,add(a,e,h)));if(q<l){l=q;d=o}}return d}
  fingers.forEach((f,d)=>{
    const J=f.map(p=>p.map(v=>v/mm)),thumb=d===0||hand.landmarks.secondThumb&&d===fingers.length-1,axis=unit(sub(J[1],J[0])),from=add(J[0],sub(J[1],J[0]),thumb?.96:.62),end=J.at(-1)
    let best=-1,far=-Infinity;const way=unit(sub(end,J.at(-2)))
    for(let t=0;t<T;t++){if(shell[t]!==body)continue;const m=M(t),q=sub(m,end),l=dot(q,way);if(l>-2&&len(add(q,way,-l))<14&&len(q)<45&&l>far){far=l;best=t}}
    if(best<0||part[best]>=0)return
    flood(best,t=>{const m=M(t);return dot(sub(m,from),axis)>0&&nearest(m)===d},2+d);frames[2+d]={J,axis}
  })
  const reach=unit(sub(fingers[Math.min(2,fingers.length-1)][0].map(v=>v/mm),W)),low=add(W,reach,-12)
  for(let t=0;t<T;t++)if(part[t]<0)part[t]=shell[t]!==body?-2:dot(sub(M(t),low),reach)<0?0:1
  shells.forEach((n,k)=>{if(k===body)return;let c=[0,0,0],a=0;for(let t=0;t<T;t++)if(shell[t]===k){c=add(c,M(t),area[t]);a+=area[t]}const d=nearest(c.map(v=>v/a)),me=20+k;frames[me]=frames[2+d];for(let t=0;t<T;t++)if(shell[t]===k)part[t]=me})
  // Front and back of each: the front is where the print is. On the palm that is given; on a digit it follows from the palm's.
  const label=new Int16Array(T)
  const face=part_=>{const fr=frames[part_];if(!fr)return ()=>up
    // The palm's normal, turned with every joint; a thumb is turned about its own length as well, toward the fingers.
    const {J}=fr,dirs=[];let v=up,a=reach
    for(let s=0;s+1<J.length;s++){const b=unit(sub(J[s+1],J[s]));const x=cross(a,b),c=dot(a,b);v=c>-.99?unit(add(add(v.map(k=>k*c),cross(x,v)),x,dot(x,v)/(1+c))):v;v=flat(v,b);dirs.push(v);a=b}
    if(fr===frames[2]||hand.landmarks.secondThumb&&fr===frames[1+fingers.length]){const other=fingers[fr===frames[2]?1:fingers.length-2][1].map(k=>k/mm);const k=J.length-2;const b=unit(sub(J[k+1],J[k])),want=flat(sub(other,J[k]),b);for(let s=0;s<dirs.length;s++)dirs[s]=unit(add(dirs[s],want,.75))}
    return m=>{let s=0,l=Infinity;for(let k=0;k+1<J.length;k++){const e=sub(J[k+1],J[k]),h=Math.min(1,Math.max(0,dot(sub(m,J[k]),e)/dot(e,e))),d=len(sub(m,add(J[k],e,h)));if(d<l-.01){l=d;s=k}}return dirs[s]}}
  const faces=new Map();for(let t=0;t<T;t++){let f=faces.get(part[t]);if(!f)faces.set(part[t],f=face(part[t]));label[t]=2*part[t]+(dot(NT(t),f(M(t)))>-.12?0:1)}
  // Crumbs go to whoever they lie against.
  const pieces=()=>{const of=new Int32Array(T).fill(-1),list=[];for(let s=0;s<T;s++)if(of[s]<0){const me=list.length,todo=[s];of[s]=me;const p={label:label[s],tris:[],area:0};while(todo.length){const t=todo.pop();p.tris.push(t);p.area+=area[t];for(let c=0;c<3;c++){const o=next[3*t+c];if(o>=0&&of[o]<0&&label[o]===label[s]){of[o]=me;todo.push(o)}}}list.push(p)}return {of,list}}
  for(let round=0;round<6;round++){
    const {of,list}=pieces(),big=new Map();list.forEach((p,k)=>{if(!big.has(p.label)||list[big.get(p.label)].area<p.area)big.set(p.label,k)});let moved=false
    list.forEach((p,k)=>{if(big.get(p.label)===k)return;const near=new Map();for(const t of p.tris)for(let c=0;c<3;c++){const o=next[3*t+c];if(o>=0&&of[o]!==k)near.set(label[o],(near.get(label[o])??0)+1)}
      const to=[...near].sort((a,b)=>b[1]-a[1])[0];if(to){for(const t of p.tris)label[t]=to[0];moved=true}})
    if(!moved)break
  }
  const lay=(tris,label,deep=0)=>{
    const back=label&1,q=label>>1,fr=frames[q],n=unit(tris.reduce((s,t)=>add(s,NT(t),area[t]),[0,0,0])),along=flat(fr?sub(fr.J.at(-1),fr.J[0]):reach,n),k=q===0||q>=20&&!back?arm:back&&q<20?plainer:1
    const c={...flatten(tris,F,P,NT,n,along,fr?7:10),back,part:q,tris,k},over=deep<3?clash(c,next):[]
    if(!over.length)return [c]
    // Where a piece lies over itself, as webs between fingers can, what lies on top becomes pieces of its own.
    const out=new Set(over),kept=tris.filter(t=>!out.has(t)),more=[];while(out.size){const [s]=out,todo=[s],group=[];out.delete(s);while(todo.length){const t=todo.pop();group.push(t);for(let e=0;e<3;e++){const o=next[3*t+e];if(out.delete(o))todo.push(o)}}more.push(...lay(group,label,deep+1))}
    return [fewer(c,kept,F),...more]
  }
  const charts=pieces().list.filter(p=>p.tris.length).flatMap(p=>lay(p.tris,p.label))
  const perMM=pack(charts,gap)
  // Points that lie on a cut are there twice, once for each side.
  const uv=[],from=[],out=new Uint32Array(index.length),seen=new Map()
  charts.forEach((c,k)=>{for(const t of c.tris)for(let e=0;e<3;e++){const i=index[3*t+e],key=k*id.length+i;let j=seen.get(key);if(j===undefined){seen.set(key,j=from.length);from.push(i);const v=c.of.get(F[3*t+e]);uv.push(c.uv[2*v],c.uv[2*v+1])}out[3*t+e]=j}})
  return {uv:Float32Array.from(uv),index:out,from:Uint32Array.from(from),perMM,charts:charts.map(({part,back,tris,stretch,turned})=>({part,back,tris:tris.length,stretch,turned}))}
}

// One piece, flattened: first as if rolled off a cylinder, then with angles kept, then with lengths kept.
function flatten(tris,F,P,NT,n,along,R){
  const of=new Map(),side=cross(along,n);for(const t of tris)for(let c=0;c<3;c++)if(!of.has(F[3*t+c]))of.set(F[3*t+c],of.size)
  const V=of.size,x=new Float64Array(2*V),m=tris.length,I=new Uint32Array(3*m),nv=new Float64Array(3*V)
  tris.forEach((t,k)=>{const q=NT(t);for(let c=0;c<3;c++){const v=I[3*k+c]=of.get(F[3*t+c]);nv[3*v]+=q[0];nv[3*v+1]+=q[1];nv[3*v+2]+=q[2]}})
  for(const [g,v] of of){const p=[P[3*g],P[3*g+1],P[3*g+2]],q=unit([nv[3*v],nv[3*v+1],nv[3*v+2]]),a=dot(q,side),b=dot(q,along),c=dot(q,n),l=Math.hypot(a,b),w=Math.atan2(l,c),k=l>1e-6?R*(w-Math.sin(w))/l:0;x[2*v]=dot(p,side)+k*a;x[2*v+1]=dot(p,along)+k*b}
  // Each triangle laid in its own plane.
  const L=new Float64Array(6*m),cot=new Float64Array(3*m),A=new Float64Array(m)
  tris.forEach((t,k)=>{const [a,b,c]=[0,1,2].map(e=>{const g=F[3*t+e];return [P[3*g],P[3*g+1],P[3*g+2]]}),e=sub(b,a),f=sub(c,a),l=len(e)||1e-9,X=dot(e,f)/l,Y=len(cross(e,f))/l;L.set([0,0,l,0,X,Y],6*k);A[k]=l*Y/2
    for(let v=0;v<3;v++){const o=[0,1].map(d=>L[6*k+2*((v+1)%3)+d]-L[6*k+2*v+d]),r=[0,1].map(d=>L[6*k+2*((v+2)%3)+d]-L[6*k+2*v+d]);cot[3*k+v]=(o[0]*r[0]+o[1]*r[1])/Math.max(1e-6,Math.abs(o[0]*r[1]-o[1]*r[0]))}})
  // Rows of the matrix: how each point pulls on its neighbors.
  const rows=weights=>{const map=new Map();for(let k=0;k<m;k++)for(let v=0;v<3;v++){const a=I[3*k+(v+1)%3],b=I[3*k+(v+2)%3],key=a<b?a*V+b:b*V+a;map.set(key,(map.get(key)??0)+weights(cot[3*k+v]))}
    const E=map.size,a=new Uint32Array(E),b=new Uint32Array(E),w=new Float64Array(E),d=new Float64Array(V);let i=0;for(const [k,c] of map){a[i]=Math.floor(k/V);b[i]=k%V;w[i]=c;d[a[i]]+=c;d[b[i]]+=c;i++}return {a,b,w,d}}
  const pull=({a,b,w,d},p,o)=>{for(let v=0;v<V;v++){o[2*v]=d[v]*p[2*v];o[2*v+1]=d[v]*p[2*v+1]}for(let e=0;e<w.length;e++){const i=2*a[e],j=2*b[e],c=w[e];o[i]-=c*p[j];o[i+1]-=c*p[j+1];o[j]-=c*p[i];o[j+1]-=c*p[i+1]}}
  const solve=(mul,rhs,diag,hold,steps,tol)=>{const n2=2*V,r=new Float64Array(n2),z=new Float64Array(n2),p=new Float64Array(n2),q=new Float64Array(n2);mul(x,q);let rz=0,first=0
    for(let i=0;i<n2;i++){r[i]=hold[i>>1]?0:rhs[i]-q[i];z[i]=r[i]/diag[i>>1];p[i]=z[i];rz+=r[i]*z[i]}first=rz
    let s=0;for(;s<steps&&rz>tol*first&&rz>1e-14;s++){mul(p,q);let pq=0;for(let i=0;i<n2;i++){if(hold[i>>1])q[i]=0;pq+=p[i]*q[i]}if(!(pq>0))break;const al=rz/pq;let nz=0;for(let i=0;i<n2;i++){x[i]+=al*p[i];r[i]-=al*q[i];z[i]=r[i]/diag[i>>1];nz+=r[i]*z[i]}const be=nz/rz;rz=nz;for(let i=0;i<n2;i++)p[i]=z[i]+be*p[i]}return s}
  const zero=new Float64Array(2*V),hold=new Uint8Array(V)
  // Angles kept (least squares conformal maps, Lévy and others 2002): the pull of the edges, less the area. Two points held.
  const C=rows(c=>c/2);let lo=0,hi=0;for(let v=0;v<V;v++){if(x[2*v+1]<x[2*lo+1])lo=v;if(x[2*v+1]>x[2*hi+1])hi=v}hold[lo]=hold[hi]=1
  const diag=C.d.map(v=>Math.max(1e-4,v))
  solve((p,o)=>{pull(C,p,o);for(let k=0;k<m;k++)for(let v=0;v<3;v++){const i=2*I[3*k+v],j=2*I[3*k+(v+1)%3];o[i]-=.5*p[j+1];o[i+1]+=.5*p[j];o[j]+=.5*p[i+1];o[j+1]-=.5*p[i]}},zero,diag,hold,900,1e-8)
  // Lengths kept (as rigid as possible, Liu and others 2008): each triangle is turned to fit, then all are joined again.
  let S=0,U=0;const signed=k=>{const [a,b,c]=[I[3*k],I[3*k+1],I[3*k+2]];return ((x[2*b]-x[2*a])*(x[2*c+1]-x[2*a+1])-(x[2*b+1]-x[2*a+1])*(x[2*c]-x[2*a]))/2}
  for(let k=0;k<m;k++){S+=A[k];U+=signed(k)}const grow=Math.sqrt(S/Math.max(1e-9,Math.abs(U)));for(let i=0;i<x.length;i++)x[i]*=grow
  const D=rows(c=>Math.max(.02,Math.min(20,c))/2),dd=D.d.map(v=>Math.max(1e-6,v)),rhs=new Float64Array(2*V);hold.fill(0);hold[lo]=1;const before=x.slice();let bad=0;for(let k=0;k<m;k++)if(signed(k)<=0)bad++
  for(let r=0;r<8;r++){
    rhs.fill(0);for(let k=0;k<m;k++){let c=0,s=0;const w=[0,1,2].map(v=>Math.max(.02,Math.min(20,cot[3*k+v]))/2)
      for(let v=0;v<3;v++){const a=(v+1)%3,b=(v+2)%3,i=2*I[3*k+a],j=2*I[3*k+b],lx=L[6*k+2*a]-L[6*k+2*b],ly=L[6*k+2*a+1]-L[6*k+2*b+1],ux=x[i]-x[j],uy=x[i+1]-x[j+1];c+=w[v]*(ux*lx+uy*ly);s+=w[v]*(uy*lx-ux*ly)}
      const h=Math.hypot(c,s)||1;c/=h;s/=h
      for(let v=0;v<3;v++){const a=(v+1)%3,b=(v+2)%3,i=2*I[3*k+a],j=2*I[3*k+b],lx=L[6*k+2*a]-L[6*k+2*b],ly=L[6*k+2*a+1]-L[6*k+2*b+1],gx=w[v]*(c*lx-s*ly),gy=w[v]*(s*lx+c*ly);rhs[i]+=gx;rhs[i+1]+=gy;rhs[j]-=gx;rhs[j+1]-=gy}}
    solve((p,o)=>pull(D,p,o),rhs,dd,hold,80,1e-6)
  }
  let turned=0;for(let k=0;k<m;k++)if(signed(k)<=0)turned++;if(turned>bad+m*.002){x.set(before);turned=bad}
  let off=0;for(let k=0;k<m;k++)off+=A[k]*Math.abs(Math.log(Math.max(1e-3,signed(k)/Math.max(1e-9,A[k]))))
  return {of,uv:x,I,stretch:off/S,turned:turned/m}
}

// The triangles that lie over others of the same piece, counting outward from its middle. Looked at every fifth of a millimeter.
function clash({uv,I,tris},next){
  const m=tris.length,at=new Map(tris.map((t,k)=>[t,k]));let x=0,y=0;const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];for(let i=0;i<uv.length;i++){lo[i&1]=Math.min(lo[i&1],uv[i]);hi[i&1]=Math.max(hi[i&1],uv[i])}
  for(const v of I){x+=uv[2*v]/I.length;y+=uv[2*v+1]/I.length}
  let first=0,l=Infinity;for(let k=0;k<m;k++){const d=Math.hypot(uv[2*I[3*k]]-x,uv[2*I[3*k]+1]-y);if(d<l){l=d;first=k}}
  const S=5,w=Math.ceil((hi[0]-lo[0])*S)+1,h=Math.ceil((hi[1]-lo[1])*S)+1,laid=new Uint8Array(w*h),seen=new Uint8Array(m),todo=[first],over=[];seen[first]=1
  for(let i=0;i<todo.length;i++){
    const k=todo[i],p=[0,1,2].map(e=>[(uv[2*I[3*k+e]]-lo[0])*S,(uv[2*I[3*k+e]+1]-lo[1])*S]),[a,b,c]=p,A=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),mine=[];let hit=false
    if(Math.abs(A)>1e-9)for(let Y=Math.floor(Math.min(a[1],b[1],c[1]));Y<=Math.max(a[1],b[1],c[1]);Y++)for(let X=Math.floor(Math.min(a[0],b[0],c[0]));X<=Math.max(a[0],b[0],c[0]);X++){
      const px=X+.5,py=Y+.5,q=(u,v)=>((v[0]-u[0])*(py-u[1])-(v[1]-u[1])*(px-u[0]))/A;if(q(b,c)<=.002||q(c,a)<=.002||q(a,b)<=.002)continue;if(laid[Y*w+X])hit=true;mine.push(Y*w+X)}
    if(hit)over.push(tris[k]);else for(const j of mine)laid[j]=1
    for(let e=0;e<3;e++){const o=at.get(next[3*tris[k]+e]);if(o!==undefined&&!seen[o]){seen[o]=1;todo.push(o)}}
  }
  return over
}
// The same piece with fewer triangles.
function fewer(c,tris,F){const of=new Map(),uv=[],I=new Uint32Array(3*tris.length);tris.forEach((t,k)=>{for(let e=0;e<3;e++){const g=F[3*t+e];let v=of.get(g);if(v===undefined){of.set(g,v=of.size);const o=c.of.get(g);uv.push(c.uv[2*o],c.uv[2*o+1])}I[3*k+e]=v}});return {...c,tris,of,I,uv:Float64Array.from(uv)}}

// Puts the pieces beside one another in a square, as large as they fit. Tall ones first, each as low as it goes.
function pack(charts,gap){
  const G=512,pad=Math.max(1,Math.round(gap*G/2)),shapes=charts.map(c=>{let best=null
    for(const turn of [0,1]){const p=new Float64Array(c.uv.length);for(let i=0;i<p.length;i+=2){const X=c.uv[i]*c.k,Y=c.uv[i+1]*c.k;p[i]=turn?-Y:X;p[i+1]=turn?X:Y}
      let a=Infinity,b=Infinity,w=0,h=0;for(let i=0;i<p.length;i+=2){a=Math.min(a,p[i]);b=Math.min(b,p[i+1])}for(let i=0;i<p.length;i+=2){p[i]-=a;p[i+1]-=b;w=Math.max(w,p[i]);h=Math.max(h,p[i+1])}
      const s={p,w,h};if(!best||h>best[0].h)best=[s,...(best??[])];else best.push(s)}return {c,ways:best}})
  shapes.sort((a,b)=>b.ways[0].h-a.ways[0].h)
  const lay=(s,put)=>{const top=new Float64Array(G).fill(pad)
    for(const {c,ways} of shapes){let best=null
      for(const {p,w,h} of ways){const n=Math.ceil(w*s)+1+2*pad;if(n>G||h*s+2*pad>G)continue
        const lowAt=new Float64Array(n).fill(Infinity),highAt=new Float64Array(n).fill(-Infinity)
        for(let k=0;k<c.I.length;k+=3)for(let e=0;e<3;e++){const i=2*c.I[k+e],j=2*c.I[k+(e+1)%3];let x0=p[i]*s,y0=p[i+1]*s,x1=p[j]*s,y1=p[j+1]*s;if(x0>x1)[x0,y0,x1,y1]=[x1,y1,x0,y0]
          const from=Math.floor(x0),to=Math.floor(x1);for(let q=from;q<=to;q++){const f=x1-x0>1e-9?[Math.max(0,(q-x0)/(x1-x0)),Math.min(1,(q+1-x0)/(x1-x0))]:[0,1];for(const t of f){const y=y0+t*(y1-y0);for(let d=0;d<=2*pad;d++){if(y<lowAt[q+d])lowAt[q+d]=y;if(y>highAt[q+d])highAt[q+d]=y}}}}
        for(let x=0;x+n<=G;x++){let y=0;for(let q=0;q<n;q++)if(lowAt[q]<Infinity)y=Math.max(y,top[x+q]-lowAt[q]+pad);const end=y+h*s+pad;if(end<=G&&(!best||y+h*s<best.end))best={x,y,end:y+h*s,highAt,n,p}}}
      if(!best)return false
      for(let q=0;q<best.n;q++)if(best.highAt[q]>-Infinity)top[best.x+q]=Math.max(top[best.x+q],best.y+best.highAt[q]+pad)
      if(put)for(let i=0;i<best.p.length;i+=2){c.uv[i]=(best.p[i]*s+best.x+pad)/G;c.uv[i+1]=(best.p[i+1]*s+best.y)/G}}
    return true}
  let all=0;for(const {ways} of shapes)all+=ways[0].w*ways[0].h;let lo=.35*G/Math.sqrt(all),hi=1.3*G/Math.sqrt(all);while(!lay(lo))lo*=.7;for(let r=0;r<13;r++){const s=Math.sqrt(lo*hi);if(lay(s))lo=s;else hi=s}
  lay(lo,true);return lo/G
}
