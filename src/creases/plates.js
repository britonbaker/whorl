// Nail plates that are pieces of their own.
//
// Some hands come with nails that are separate pieces lying on the
// fingers: points of the same mesh that no triangle joins to the skin. A
// nail does not fold, so no crease may be drawn on one. Nothing in a mesh
// says which of its pieces are nails, so a piece is judged by where it
// lies and by its shape, and only what passes is left without creases.
// Everything else is skin, as before: a finger that is a piece of its own
// keeps its creases, and so does a sleeve.
//
// A piece is all the points that triangles join, points in the same place
// counting as one. A mesh in one piece is left alone. In a mesh of several,
// a piece is taken for a nail plate when
//
// - it lies at the end of a digit: no point of it is further from the
//   digit's last segment than NEAR times the length of that segment, and
// - it is a thin sheet the size of a nail. Its points spread along three
//   main axes (root mean square): the least is through the sheet, the
//   middle one across it. Through, they keep within THIN times the
//   segment's length and within FLAT times their spread across. Across,
//   they spread WIDE times the segment's length or more, which on an even
//   mesh is a sheet about a fifth as wide as the segment is long.
//
// The last segment runs from the digit's last joint to its tip, or as far
// again as the segment before it where the landmarks give no tip. On the
// hands these numbers were set on, nail plates measure 0.23 to 0.45 for
// NEAR, 0.025 to 0.04 for THIN, 0.16 to 0.27 for FLAT and 0.11 to 0.18 for
// WIDE. The last segment of a finger that is a piece of its own lies as
// near and is as wide, but it is round: 0.13 to 0.19 for THIN and 0.76 to
// 0.92 for FLAT. It stays skin. The skin of a whole hand measures 3.8 to
// 14 for NEAR.
export const NEAR=1,THIN=.08,FLAT=.5,WIDE=.06

// The nail plates of a mesh: one list of vertex numbers for each. hand is
// the shared hand description, with its landmarks; without them none is
// found. include(i), if given, leaves vertices out.
export function findPlates(geometry,hand,include){
  const position=geometry.attributes.position,chains=hand.landmarks?.fingers
  if(!position||!chains?.length)return []
  const n=position.count,index=geometry.index,count=index?index.count:n,mm=hand.unitsPerMM
  // Which piece each vertex is in: -1 until a triangle uses it.
  const up=new Int32Array(n).fill(-1),top=i=>{while(up[i]!==i)i=up[i]=up[up[i]];return i}
  let pieces=0
  const join=(a,b)=>{a=top(a);b=top(b);if(a!==b){up[b]=a;pieces--}}
  const use=i=>{if(up[i]<0){up[i]=i;pieces++}}
  for(let t=0;t+2<count;t+=3){
    const a=index?index.getX(t):t,b=index?index.getX(t+1):t+1,c=index?index.getX(t+2):t+2
    if(include&&!(include(a)&&include(b)&&include(c)))continue
    use(a);use(b);use(c);join(a,b);join(a,c)
  }
  // A mesh in one piece has no loose plate. Most hands end here.
  if(pieces<2)return []
  // Points in the same place are one point, however often the file has
  // them: an open hash on millimeters from the wrist, rounded to a
  // micrometer. The wrist is only where the counting starts, so a hand
  // described without one does as well.
  const [wx,wy,wz]=hand.landmarks.wrist??hand.palm?.wrist??[0,0,0],at=new Float64Array(3*n),cell=new Int32Array(3*n)
  const mask=(1<<Math.ceil(Math.log2(2*n)))-1,first=new Int32Array(mask+1).fill(-1)
  for(let i=0;i<n;i++){
    if(up[i]<0)continue
    at[3*i]=(position.getX(i)-wx)/mm;at[3*i+1]=(position.getY(i)-wy)/mm;at[3*i+2]=(position.getZ(i)-wz)/mm
    for(let k=3*i;k<3*i+3;k++)cell[k]=Math.round(1e3*at[k])
    const x=cell[3*i],y=cell[3*i+1],z=cell[3*i+2]
    for(let h=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791))&mask;;h=h+1&mask){
      const j=first[h]
      if(j<0){first[h]=i;break}
      if(cell[3*j]===x&&cell[3*j+1]===y&&cell[3*j+2]===z){join(j,i);break}
    }
  }
  if(pieces<2)return []
  // The last segment of every digit: where it starts, the way it runs and
  // how long it is. From the last joint to the tip, or as far again as the
  // segment before it.
  const ends=chains.map(chain=>{
    const p=chain.map(([x,y,z])=>[(x-wx)/mm,(y-wy)/mm,(z-wz)/mm]),tip=p.length>3
    const from=p[tip?2:p.length-1],other=p[tip?3:p.length-2]
    if(!other)return null
    const run=from.map((v,k)=>tip?other[k]-v:v-other[k]),length=Math.hypot(...run)
    return length>0?[...from,...run,length]:null
  }).filter(Boolean)
  // Every piece: how many points it has, their sum, the sum of their
  // products, and how far its furthest point is from each last segment.
  const slot=new Int32Array(n).fill(-1),sums=[],far=[],near=[]
  for(let i=0;i<n;i++){
    if(up[i]<0)continue
    const r=top(i)
    if(slot[r]<0){slot[r]=sums.length;sums.push(new Float64Array(10));far.push(new Float64Array(ends.length));near.push(true)}
    // A piece that has strayed from every digit is no plate, and the skin
    // of a hand soon has: the rest of it is passed over.
    const s=slot[r]
    if(!near[s])continue
    const x=at[3*i],y=at[3*i+1],z=at[3*i+2],m=sums[s],f=far[s]
    m[0]++;m[1]+=x;m[2]+=y;m[3]+=z;m[4]+=x*x;m[5]+=y*y;m[6]+=z*z;m[7]+=x*y;m[8]+=x*z;m[9]+=y*z
    near[s]=false
    for(let d=0;d<ends.length;d++){
      const e=ends[d],qx=x-e[0],qy=y-e[1],qz=z-e[2],t=Math.min(1,Math.max(0,(qx*e[3]+qy*e[4]+qz*e[5])/(e[6]*e[6])))
      f[d]=Math.max(f[d],Math.hypot(qx-t*e[3],qy-t*e[4],qz-t*e[5]))
      if(f[d]<=NEAR*e[6])near[s]=true
    }
  }
  const out=sums.map((m,s)=>{
    if(!near[s])return null
    // The spread along the main axes of the piece, least last: the roots
    // of the eigenvalues of the covariance of its points.
    const k=m[0],cx=m[1]/k,cy=m[2]/k,cz=m[3]/k
    const [,across,through]=spread(m[4]/k-cx*cx,m[5]/k-cy*cy,m[6]/k-cz*cz,m[7]/k-cx*cy,m[8]/k-cx*cz,m[9]/k-cy*cz)
    return through<FLAT*across&&ends.some((e,d)=>far[s][d]<=NEAR*e[6]&&through<THIN*e[6]&&across>=WIDE*e[6])?[]:null
  })
  for(let i=0;i<n;i++)if(up[i]>=0)out[slot[top(i)]]?.push(i)
  return out.filter(Boolean)
}

// The square roots of the eigenvalues of the symmetric matrix
// [[a,d,e],[d,b,f],[e,f,c]], largest first.
function spread(a,b,c,d,e,f){
  const q=(a+b+c)/3,p=Math.sqrt(((a-q)**2+(b-q)**2+(c-q)**2+2*(d*d+e*e+f*f))/6),root=v=>Math.sqrt(Math.max(0,v))
  if(!(p>0))return [root(q),root(q),root(q)]
  const x=(a-q)/p,y=(b-q)/p,z=(c-q)/p,u=d/p,v=e/p,w=f/p
  const turn=Math.acos(Math.min(1,Math.max(-1,(x*(y*z-w*w)-u*(u*z-w*v)+v*(u*w-y*v))/2)))/3
  const most=q+2*p*Math.cos(turn),least=q+2*p*Math.cos(turn+2*Math.PI/3)
  return [root(most),root(3*q-most-least),root(least)]
}
