import {seedOf,random} from './seed.js'
// The fine lines of the skin, grown as they lie on a real hand: pores
// scattered evenly, and lines from each pore to its neighbours, so the skin
// between them is a net of triangles. Lines that run across (along x) join
// up from pore to pore; the slanting ones between them are shallower.
//
// The piece repeats without a seam. Four channels, each 0 to 1:
// lines across, slanting lines, finest lines with the pores, and how each
// little face between the lines is tilted (half is level) and flecked, which makes it glint.

// Evenly scattered points on a square of side L that wraps round.
function scatter(L,gap,rnd,turns=5){
  const cols=Math.round(L/gap),rows=2*Math.round(L/(gap*Math.sqrt(3))),n=cols*rows,P=new Float64Array(2*n)
  for(let j=0,i=0;j<rows;j++)for(let k=0;k<cols;k++,i++){P[2*i]=(k+(j%2)/2+.8*(rnd()-.5))*L/cols;P[2*i+1]=(j+.8*(rnd()-.5))*L/rows}
  const wrap=d=>d-L*Math.round(d/L)
  for(let t=0;t<turns;t++){
    const near=neighbours(P,L,1.05*gap)
    for(let i=0;i<n;i++){let x=0,y=0;for(const j of near(i)){const dx=wrap(P[2*i]-P[2*j]),dy=wrap(P[2*i+1]-P[2*j+1]),d=Math.hypot(dx,dy)||1e-6,f=(1.05*gap-d)/d*.22;x+=f*dx;y+=f*dy}P[2*i]+=x;P[2*i+1]+=y}
  }
  for(let i=0;i<2*n;i++)P[i]=((P[i]%L)+L)%L
  return P
}
function neighbours(P,L,reach){
  const m=Math.max(3,Math.floor(L/reach)),bins=Array.from({length:m*m},()=>[]),of=v=>((Math.floor(v/L*m)%m)+m)%m
  for(let i=0;i<P.length/2;i++)bins[of(P[2*i+1])*m+of(P[2*i])].push(i)
  const wrap=d=>d-L*Math.round(d/L)
  return i=>{const a=of(P[2*i]),b=of(P[2*i+1]),out=[];for(let v=-1;v<2;v++)for(let u=-1;u<2;u++)for(const j of bins[(b+v+m)%m*m+(a+u+m)%m])if(j!==i&&Math.hypot(wrap(P[2*i]-P[2*j]),wrap(P[2*i+1]-P[2*j+1]))<reach)out.push(j);return out}
}
// Which points are joined: the Delaunay net, found round each point.
function join(P,L,gap){
  const wrap=d=>d-L*Math.round(d/L),near=neighbours(P,L,2.6*gap),edges=[],triangles=[]
  for(let i=0;i<P.length/2;i++){
    const q=near(i).map(j=>[j,wrap(P[2*j]-P[2*i]),wrap(P[2*j+1]-P[2*i+1])]),mine=new Set()
    for(let a=0;a<q.length;a++)for(let b=a+1;b<q.length;b++){
      const [,ax,ay]=q[a],[,bx,by]=q[b],D=2*(ax*by-ay*bx);if(Math.abs(D)<1e-9)continue
      const A=ax*ax+ay*ay,B=bx*bx+by*by,x=(by*A-ay*B)/D,y=(ax*B-bx*A)/D,r=x*x+y*y
      if(r>(1.3*gap)**2)continue
      let empty=true;for(let c=0;c<q.length&&empty;c++)if(c!==a&&c!==b&&(q[c][1]-x)**2+(q[c][2]-y)**2<r-1e-9)empty=false
      if(empty){mine.add(a);mine.add(b);if(q[a][0]>i&&q[b][0]>i)triangles.push([i,ax,ay,bx,by])}
    }
    for(const a of mine)if(q[a][0]>i)edges.push([i,...q[a]])
  }
  return {edges,triangles}
}

export const NET={mm:40.96,gap:.74}
export function growNet(seed=0,size=1024){
  const L=NET.mm,rnd=random(seedOf(seed)),out=new Float32Array(size*size*4),px=size/L
  // A line, a little bowed, its depth easing along it.
  function draw(channel,x,y,dx,dy,deep,wide,bow,soft=7){
    const d=Math.hypot(dx,dy),nx=-dy/d,ny=dx/d,pad=wide*soft+Math.abs(bow)
    const x0=Math.floor((Math.min(x,x+dx)-pad)*px),x1=Math.ceil((Math.max(x,x+dx)+pad)*px),y0=Math.floor((Math.min(y,y+dy)-pad)*px),y1=Math.ceil((Math.max(y,y+dy)+pad)*px)
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
      const u=(i+.5)/px-x,v=(j+.5)/px-y,t=(u*dx+v*dy)/(d*d),s=Math.min(1,Math.max(0,t)),off=u*nx+v*ny-4*bow*s*(1-s),e=Math.hypot(off,(t-s)*d)/wide
      if(e>soft)continue
      // A fine line in a shallow valley: enough slope beside it that it is no cut, enough flat between that the skin is no pebble.
      const c=deep*(soft>3?.68*Math.exp(-e*e*1.2)+.32*Math.exp(-e*e/7):Math.exp(-e*e*1.3)),k=4*(((j%size)+size)%size*size+((i%size)+size)%size)+channel
      out[k]=Math.max(out[k],c)+.06*Math.min(out[k],c)
    }
  }
  function tilt(fine){
    for(let k=3;k<out.length;k+=4)out[k]=.5
    for(const [i,ax,ay,bx,by] of triangles){
      const D=ax*by-ay*bx,x=P[2*i],y=P[2*i+1],way=6.2832*rnd(),s=.75*Math.sqrt(rnd()),gx=s*Math.cos(way),gy=s*Math.sin(way),x0=Math.floor((x+Math.min(0,ax,bx))*px),x1=Math.ceil((x+Math.max(0,ax,bx))*px),y0=Math.floor((y+Math.min(0,ay,by))*px),y1=Math.ceil((y+Math.max(0,ay,by))*px)
      for(let j=y0;j<=y1;j++)for(let k=x0;k<=x1;k++){const u=(k+.5)/px-x,v=(j+.5)/px-y,a=(u*by-v*bx)/D,b=(v*ax-u*ay)/D;if(a<0||b<0||a+b>1)continue
        // Level again at its edges, so faces meet in the lines and not at a step.
        const in_=Math.min(1,7*Math.min(a,b,1-a-b)),cx=(ax+bx)/3,cy=(ay+by)/3
        out[4*(((j%size)+size)%size*size+((k%size)+size)%size)+3]=.5+in_*(gx*(u-cx)+gy*(v-cy)-1.1*Math.max(0,fine(((k%size)+size)%size,((j%size)+size)%size)-.52))}
    }
  }
  const P=scatter(L,NET.gap,rnd),n=P.length/2,{edges:E,triangles}=join(P,L,NET.gap),best=Array.from({length:2*n},()=>[-1,0])
  // Each pore passes the line on to the neighbour that lies most nearly straight across, on either side.
  E.forEach(([a,b,dx,dy],e)=>{const d=Math.hypot(dx,dy),c=Math.abs(dx)/d;if(c<.75)return;const s=dx>0?1:0;if(c>best[2*a+s][1])best[2*a+s]=[e,c];if(c>best[2*b+1-s][1])best[2*b+1-s]=[e,c]})
  const across=new Set(best.map(b=>b[0])),swell=(x,y)=>.5+.25*Math.sin(6.2832*(x/L*2+Math.sin(6.2832*y/L)*.3))+.25*Math.sin(6.2832*(y/L*3-x/L))
  E.forEach(([a,,dx,dy],e)=>{
    const x=P[2*a],y=P[2*a+1],r=rnd(),bow=(rnd()-.5)*.04
    // Some are missing, and none is as deep as the next, or the net would read as rows of bricks.
    if(across.has(e)){if(r>.03)draw(0,x,y,dx,dy,.3+.45*r+.2*swell(x,y),.046+.02*r,.6*bow)}
    else if(r>.06)draw(1,x,y,dx,dy,.3+.6*r,.042+.018*r,.6*bow)
  })
  // Finer lines split each triangle: from a point inside it to its corners and sides.
  for(const [i,ax,ay,bx,by] of triangles){
    const u=.33+.2*(rnd()-.5),v=.33+.2*(rnd()-.5),x=P[2*i]+u*ax+v*bx,y=P[2*i+1]+u*ay+v*by,to=[[0,0],[ax,ay],[bx,by],[ax/2,ay/2],[bx/2,by/2],[(ax+bx)/2,(ay+by)/2]]
    for(const [p,q] of to)if(rnd()>.42)draw(2,x,y,P[2*i]+p-x,P[2*i+1]+q-y,.15+.4*rnd(),.034+.014*rnd(),(rnd()-.5)*.08,2.5)
  }
  // And the outermost skin is never smooth: a grain a tenth of a millimetre across.
  const grain=(f,s)=>{const q=random(seedOf(seed)+s),h=Float32Array.from({length:f*f},q);return (x,y)=>{const a=x/size*f,b=y/size*f,i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,U=u*u*(3-2*u),V=v*v*(3-2*v),g=(m,n)=>h[(n%f)*f+m%f];return (g(i,j)*(1-U)+g(i+1,j)*U)*(1-V)+(g(i,j+1)*(1-U)+g(i+1,j+1)*U)*V}}
  const fine=grain(373,1),soft=grain(151,2);for(let j=0;j<size;j++)for(let i=0;i<size;i++)out[4*(j*size+i)+2]+=.2*fine(i,j)+.12*soft(i,j)
  // Every corner has a small pore. About one in nine grows a hair, and sits in a wider dimple.
  for(let i=0;i<n;i++){const r=rnd(),hair=rnd()<.11;draw(2,P[2*i]-.01,P[2*i+1],.02,.02,hair?.95+.3*r:.4+.35*r,hair?.12+.05*r:.05+.03*r,0,2.5)}
  tilt(fine)
  const bytes=new Uint8Array(size*size*4);for(let i=0;i<out.length;i++)bytes[i]=255*Math.min(1,out[i])
  return {bytes,size}
}
