// Palm creases as relief on the palm chart. No Three.js here, so this file
// can run in a worker or in Node.
//
// The chart is 100 by 100 units: X from -50 (thumb side) to 50, Y from -10
// (below the wrist) to 90 (finger bases). See whorl-three docs/layers.md.
//
// A palm has a clear hierarchy, and the generator keeps to it:
//   1. Four folds: distal transverse, proximal transverse, thenar, and a
//      longitudinal one up the lower palm that meets the thenar fold at
//      the wrist. Each is a broad shallow trough with a braid of furrows
//      in it.
//   2. A handful of secondary creases, a quarter as deep.
//   3. Short fine lines beside the folds and where two folds meet. Barely
//      there: they show close up and disappear at arm's length.
//   4. A net of thin, shallow creases on the outer base of the thumb and
//      the heel of the hand, where the ridges are shallow.
//
// A fold is not a hinge line. The skin folds a little differently every
// time the hand closes, so what is left is the sum of all those folds:
// one sweeping, gently curved furrow from a distance, and close up a
// braid of short furrows that run along it, overlap end to end, sit a
// little to one side or the other, part and join, and send off a few
// short branches at a shallow angle. Where the skin always folds the same
// way the braid is tight, deep and nearly one line. Where it folds
// differently from grip to grip (the ends of a fold, the middle of the
// palm, around the thumb mound) it is wider, shallower and looser.

const TAU=Math.PI*2
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const sstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}

function rng(seed){
  let a=seed>>>0
  return ()=>{
    a=a+0x6D2B79F5|0
    let t=Math.imul(a^a>>>15,1|a)
    t=t+Math.imul(t^t>>>7,61|t)^t
    return ((t^t>>>14)>>>0)/4294967296
  }
}
// Smooth, band-limited noise in one variable. Roughly -1 to 1.
function wobble(rand,octaves=3){
  const waves=Array.from({length:octaves},(_,i)=>[rand()*TAU,(.75+.5*rand())*2.1**i,.55**i])
  const norm=waves.reduce((s,w)=>s+w[2],0)
  return t=>waves.reduce((s,[p,f,a])=>s+a*Math.sin(TAU*f*t+p),0)/norm
}

// Catmull-Rom through the control points, resampled at even arc length.
// Each sample carries its unit normal and its position t along the path.
function spline(ctrl,step=.4){
  const dense=[],P=i=>ctrl[clamp(i,0,ctrl.length-1)]
  for(let i=0;i<ctrl.length-1;i++){
    const [a,b,c,d]=[P(i-1),P(i),P(i+1),P(i+2)]
    for(let k=0;k<24;k++){
      const t=k/24,t2=t*t,t3=t2*t
      dense.push([0,1].map(j=>.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t2+(3*b[j]-a[j]-3*c[j]+d[j])*t3)))
    }
  }
  dense.push(ctrl[ctrl.length-1])
  return resample(dense,step)
}
function resample(line,step){
  const acc=[0]
  for(let i=1;i<line.length;i++)acc.push(acc[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]))
  const L=acc[acc.length-1],n=Math.max(2,Math.round(L/step)),out=[]
  for(let k=0,i=0;k<=n;k++){
    const s=L*k/n
    while(i<acc.length-2&&acc[i+1]<s)i++
    const f=(s-acc[i])/Math.max(1e-9,acc[i+1]-acc[i])
    out.push({x:line[i][0]+f*(line[i+1][0]-line[i][0]),y:line[i][1]+f*(line[i+1][1]-line[i][1]),t:k/n})
  }
  for(let k=0;k<out.length;k++){
    const a=out[Math.max(0,k-1)],b=out[Math.min(n,k+1)],l=Math.hypot(b.x-a.x,b.y-a.y)||1
    out[k].nx=-(b.y-a.y)/l;out[k].ny=(b.x-a.x)/l
  }
  out.span=L
  return out
}

// The raster target. Three levels of groove so that a hairline is not
// swallowed by the bank of a major fold it crosses. canvas and stroke are
// exported for the tests only: the package's interface is src/index.js.
export function canvas(N){
  const size=N*N
  // Line widths follow the texel, so a line is as crisp as the map can
  // hold and no crisper: about 0.3 chart units for the hairline of a fold
  // at 1024, twice that at 560.
  const texel=100/N
  return {N,scale:N/100,hair:clamp(5*texel,.42,.8),thin:clamp(3*texel,.26,.6),fine:clamp(1.4*texel,.12,.3),keen:sstep(560,1120,N),groove:[0,1,2].map(()=>new Float32Array(size)),valley:new Float32Array(size),owner:new Float32Array(size),
    near:new Float32Array(size).fill(Infinity),par:new Float32Array(size)}
}

// Draw one crease. pts: [{x, y, d, w, k?}] with d the depth in mm, w the
// bank width in chart units at that point and k, if given, how much of
// the valley mask it lays down there (0 to 1). The cross-section is
//   -d * exp(-r/w), r the distance from the centre line,
// which is cusped: each bank steepens all the way into the fold, as skin
// does where it rolls in, instead of bottoming out like a routed groove.
// e rounds the cusp. tone scales the valley mask, line its width.
//
// Each texel reads depth and width from the nearest point of the path.
// That is smooth as long as the path does not bend more tightly than the
// reach of its banks (5.5 widths), which the paths below never do.
export function stroke(c,pts,{level=0,e=.16,tone=1,line=.13,mark=0,id=0}={}){
  if(pts.length<2)return
  const {N,scale,near,par}=c,inv=1/scale,reach=5.5
  let X0=N,X1=-1,Y0=N,Y1=-1
  for(let i=0;i<pts.length-1;i++){
    const a=pts[i],b=pts[i+1]
    const ax=(a.x+50)*scale-.5,ay=(a.y+10)*scale-.5,bx=(b.x+50)*scale-.5,by=(b.y+10)*scale-.5
    const dx=bx-ax,dy=by-ay,ll=dx*dx+dy*dy||1e-9,R=(reach*Math.max(a.w,b.w)+e)*scale
    const x0=Math.max(0,Math.floor(Math.min(ax,bx)-R)),x1=Math.min(N-1,Math.ceil(Math.max(ax,bx)+R))
    const y0=Math.max(0,Math.floor(Math.min(ay,by)-R)),y1=Math.min(N-1,Math.ceil(Math.max(ay,by)+R))
    if(x0>x1||y0>y1)continue
    X0=Math.min(X0,x0);X1=Math.max(X1,x1);Y0=Math.min(Y0,y0);Y1=Math.max(Y1,y1)
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=clamp(((x-ax)*dx+(y-ay)*dy)/ll,0,1),ex=x-ax-u*dx,ey=y-ay-u*dy,d2=ex*ex+ey*ey,q=y*N+x
      if(d2<near[q]){near[q]=d2;par[q]=i+u}
    }
  }
  const groove=c.groove[level],last=pts.length-1
  // The line's depth where it is deepest. Its valley mask is measured
  // against that, so it keeps its strength along the body of the line and
  // follows the drawn depth to nothing where the line runs out: the mask
  // narrows with the square root of the depth left and weakens with it,
  // and no bare smudge outlasts the groove at the end of a long line.
  const deepest=pts.reduce((m,p)=>Math.max(m,p.d),0)
  for(let y=Y0;y<=Y1;y++)for(let x=X0;x<=X1;x++){
    const q=y*N+x,d2=near[q]
    if(d2===Infinity)continue
    near[q]=Infinity
    const i=Math.min(last-1,Math.floor(par[q])),f=par[q]-i,a=pts[i],b=pts[i+1]
    const d=a.d+f*(b.d-a.d),w=a.w+f*(b.w-a.w),sm=Math.sqrt(d2)*inv,share=a.k===undefined?1:a.k+f*(b.k-a.k)
    if(d<=0||sm>=reach*w)continue
    const g=d*Math.exp(-(Math.sqrt(sm*sm+e*e)-e)/w)*(1-sstep(.75*reach*w,reach*w,sm))
    groove[q]+=g*g*g
    if(id)c.owner[q]+=id*g*g*g
    // mark sets how firmly a line registers whatever its depth: a hairline
    // is shallow, but it still parts the ridges it crosses.
    const left=Math.min(1,d/deepest),k=sm/((line*w+.1)*Math.sqrt(left))
    const v=share*tone*Math.min(1,Math.max(d/.7,mark*Math.min(1,deepest/.02)*left))*(.8*Math.exp(-k*k)+.2*Math.exp(-k*k/9))
    c.valley[q]=1-(1-c.valley[q])*(1-Math.min(1,v))
  }
}

// A point at arc length s along a resampled path.
function along(path,s){
  const n=path.length-1,f=clamp(s/path.span,0,1)*n,i=Math.min(n-1,Math.floor(f)),u=f-i,a=path[i],b=path[i+1]
  return {x:a.x+u*(b.x-a.x),y:a.y+u*(b.y-a.y),nx:a.nx+u*(b.nx-a.nx),ny:a.ny+u*(b.ny-a.ny),t:f/n}
}

// A braid of short furrows along a smooth path. Each strand follows the
// path, so it bends as the path bends, with a bow of its own; it sits a
// little to one side, fades in and out over its ends, and overlaps the
// strands before and after it. About half the strands leave the one
// before them like a branch and about half run into the next, so the
// braid parts and joins. depth(t) gives millimetres along the path.
// vary(t), 0 to 1, says how differently the skin folds there from one
// grip to the next: near 0 the strands are long and lie on one line, near
// 1 they are short, spread to either side and joined by a second rank of
// lighter strands. feathers is the chance that a strand sends off a
// short branch at a shallow angle. keep(t), 0 to 1, scales how firmly the
// braid parts the ridges along the path, where its depth alone would not.
function braid(c,rand,path,{depth,vary=()=>.5,bank=.6,spread=.5,run=[4.5,13],rank=1,feathers=.3,level=1,e=.06,mark=1,tone=1,line=.2,keep=()=>1}){
  const L=path.span,ds=.3,strands=[]
  if(!(L>1))return
  let s=-2*rand(),side=rand()<.5?-1:1
  while(s<L){
    const v=clamp(vary(clamp((s+2)/L,0,1)),0,1)
    let len=(run[1]+(run[0]-run[1])*v)*(.7+.6*rand())
    if(L-s-len<.6*run[0])len=L-s+1
    if(rand()<.75)side=-side
    const amp=spread*(.3+.7*v)
    strands.push({a:s,b:s+len,v,ext:clamp(.3*len,1.8,3.2)*(.8+.4*rand()),off:side*amp*(.3+.7*rand()),lean:(rand()-.5)*.1*(.15+.85*v),
      bow:(rand()-.5)*1.1*amp,gain:.85+.3*rand(),wide:.88+.24*rand(),split:rand()<.5,join:rand()<.3})
    s+=len
  }
  // A strand's own track: its offset from the path at arc length s.
  const own=(k,s)=>{
    const q=strands[k],x=clamp(s,q.a-q.ext,q.b+q.ext),u=(x-q.a+q.ext)/(q.b-q.a+2*q.ext)
    return q.off+q.lean*(x-.5*(q.a+q.b))+q.bow*Math.sin(Math.PI*u)
  }
  const track=(k,s)=>{
    const q=strands[k]
    let o=own(k,s)
    if(q.split&&k>0){const m=sstep(q.a-q.ext,q.a+q.ext,s);o=own(k-1,s)+m*(o-own(k-1,s))}
    if(q.join&&k<strands.length-1){const m=sstep(q.b+q.ext,q.b-q.ext,s);o=own(k+1,s)+m*(o-own(k+1,s))}
    return o
  }
  strands.forEach((q,k)=>{
    const from=Math.max(0,q.a-q.ext),to=Math.min(L,q.b+q.ext),n=Math.max(2,Math.ceil((to-from)/ds)),pts=[]
    for(let i=0;i<=n;i++){
      const s=from+(to-from)*i/n,p=along(path,s),o=track(k,s)
      // A strand runs out to a point: shallower and narrower over a
      // length several times its width, so its end is no step.
      const fade=(k?sstep(q.a-q.ext,q.a+.4*q.ext,s):1)*(k<strands.length-1?sstep(q.b+q.ext,q.b-.4*q.ext,s):1)
      pts.push({x:p.x+p.nx*o,y:p.y+p.ny*o,d:depth(p.t)*q.gain*fade**1.3,w:bank*q.wide*(.45+.55*fade),k:keep(p.t)})
    }
    stroke(c,pts,{level,e,mark,tone,line})
    if(rand()<feathers*(.25+.75*q.v)){
      // A feather: leaves the strand at a shallow angle, bends a little
      // and dies out.
      const s=clamp(q.a+(q.b-q.a)*rand(),0,L),p=along(path,s),o=track(k,s),deep=.5*depth(p.t)*q.gain
      const way=rand()<.5?-1:1,out=rand()<.5?-1:1,angle=.2+.3*rand(),bend=(rand()-.35)*.5,reach=2+3.5*rand()
      let x=p.x+p.nx*o,y=p.y+p.ny*o
      const heading=Math.atan2(-p.nx,p.ny)+(way<0?Math.PI:0),keeps=keep(p.t),twig=[{x,y,d:deep,w:.7*bank,k:keeps}]
      for(let i=1;i<=7;i++){
        const u=i/7,a=heading+out*way*angle*(1+bend*u)
        x+=Math.cos(a)*reach/7;y+=Math.sin(a)*reach/7
        twig.push({x,y,d:deep*(1-u)**.9,w:bank*(.7-.25*u),k:keeps})
      }
      if(deep>1e-4)stroke(c,twig,{level,e,mark:.35*mark,tone,line})
    }
  })
  // The second rank: lighter strands further out, running at a small
  // angle to the path, where the skin folds differently from grip to grip.
  if(rank>0)for(let s=3*rand();s<L-2;){
    const v=clamp(vary(clamp(s/L,0,1)),0,1),len=Math.min(L-s,(3.6+3.6*rand())*(1.25-.3*v))
    if(rand()<rank*(.3+.7*sstep(.2,.7,v))){
      const way=rand()<.5?-1:1,off=way*spread*(1.2+1.5*rand())*(.6+.4*v),lean=(rand()-.5)*.22,bow=(rand()-.5)*.5*spread
      const gain=.32+.3*rand(),n=Math.max(3,Math.ceil(len/ds)),pts=[]
      for(let i=0;i<=n;i++){
        const u=i/n,p=along(path,s+len*u),o=off+lean*len*(u-.5)+bow*Math.sin(Math.PI*u)
        pts.push({x:p.x+p.nx*o,y:p.y+p.ny*o,d:depth(p.t)*gain*(sstep(0,.45,u)*sstep(0,.45,1-u))**1.2,w:bank*(.4+.32*sstep(0,.45,u)*sstep(0,.45,1-u)),k:keep(p.t)})
      }
      stroke(c,pts,{level,e,mark:.3*mark,tone,line})
    }
    s+=len*(.45+.8*rand())
  }
}

// One of the folds of the palm. A broad trough along a smooth path gives
// the fold its shape: one bank lit, the other shaded. The line you see in
// it is a braid of furrows laid along the same path. The tail ends in a
// few finer branches. A fold given wrist runs out into the first wrist
// crease: trough, furrows and the ridges' parting all fade together from
// chart Y wrist[1] down to nothing at wrist[0].
// gaps: [[t, width]] where the fold breaks off, t along it and width in
// chart units.
function fold(c,rand,id,ctrl,{depth,bank,hair=1,round=.45,head=.12,tail=.3,fray=2,drift=1,vary=()=>.5,wrist=null,gaps=null}){
  const path=spline(ctrl,.55),L=path.span
  const slow=wobble(rand,2),breathe=wobble(rand,2),mood=wobble(rand,2)
  for(const p of path){
    // The path itself only sways: no kinks.
    const off=drift*Math.sin(Math.PI*p.t)**.5*.6*slow(p.t*L/38)
    p.x+=p.nx*off;p.y+=p.ny*off
    p.env=sstep(0,head,p.t)**.8*sstep(0,tail,1-p.t)**.9*(1+.16*breathe(p.t*L/22))
    if(gaps)for(const [g,w] of gaps)p.env*=1-.96*Math.exp(-(((p.t-g)*L/w)**2))
    p.vary=clamp(vary(p.t)+.14*mood(p.t*L/19),0,1)
    p.end=wrist?sstep(wrist[0],wrist[1],p.y):1
  }
  const read=key=>t=>{
    const f=clamp(t,0,1)*(path.length-1),i=Math.min(path.length-2,Math.floor(f))
    return path[i][key]+(f-i)*(path[i+1][key]-path[i][key])
  }
  const env=read('env'),loose=read('vary'),end=read('end')
  // Wider and shallower where the skin does not always fold on one line.
  stroke(c,path.map(p=>({x:p.x,y:p.y,d:SINK*depth*p.env*p.end**2*(1-.12*p.vary),k:p.end,w:NARROW*bank*(.62+.38*p.env)*(1+.22*p.vary)})),{level:0,e:NARROW*round,id,tone:TROUGH[0],line:TROUGH[1]/NARROW})
  // The furrows in the fold are clefts: narrow, with walls about as steep
  // as the map can hold at this size. Steep walls are what make a fold
  // read on skin that faces the light, where the gentle banks of the
  // trough hardly shade at all. The trough is round at the bottom to
  // leave the slope there to the clefts.
  // On skin with no ridges a cleft that deep looks cut, so it eases off
  // faster than the rest as the fine setting comes down.
  const deep=hair*(.34+.12*c.keen)*depth/.8*c.detail**1.6
  braid(c,rand,path,{depth:t=>deep*env(t)**.6*end(t)*(1-.28*loose(t)),keep:end,vary:loose,bank:c.hair,spread:.6,run:[5,10],feathers:.55*c.detail,e:.05,line:LINE})
  for(let k=0;k<fray;k++){
    const from=1-tail*(.55+.5*rand()),side=k%2?-1:1,reach=(1.6+2.2*rand())*side
    const twig=path.filter(p=>p.t>=from).map(p=>{
      const u=(p.t-from)/(1-from)
      return [p.x+p.nx*reach*u**1.7,p.y+p.ny*reach*u**1.7]
    })
    if(twig.length<3)continue
    const branch=resample(twig,.5)
    braid(c,rand,branch,{depth:t=>c.detail*depth*(.13*sstep(0,.25,t)*(1-t)**.5+.025),vary:()=>.5,bank:1.3*c.thin,spread:.3,run:[3,7],rank:0,feathers:0,mark:.7,e:.08,line:LINE})
  }
  return path
}
// How far the valley mask of a furrow reaches, in bank widths, and the
// strength and reach of a trough's. These set how close ridges run to a
// fold before they thin.
// A fold's trough is drawn NARROW of the width it is given and SINK of the
// depth, so a fold is a line in the surface, about as deep from the level
// skin as it used to be from the raised bank beside it. Its parting of the
// ridges keeps its width.
const LINE=.16,TROUGH=[.13,.3],NARROW=.7,SINK=.62
// Where the folds that reach the wrist run out, in chart Y: whole a few
// millimetres up the palm, faint where they meet the first wrist crease
// (about Y -1.5: the wrist joint sits 4 units below the wrist landmark
// and its first line about 2.5 above that) and gone a little past it, so
// they reach the crease wherever its wobble puts it. Past the crease the
// skin has no ridges to soften a fold, and one that ran on at depth
// would end there in a cut.
export const WRIST_END=[-3.5,3.5]

// A lesser crease: one light braid, optionally broken once.
function crease(c,rand,ctrl,{depth,bank=c.thin,level=1,drift=.5,broken=0,tone=1,mark=.55}){
  const path=spline(ctrl,.5),L=path.span,slow=wobble(rand,2),breathe=wobble(rand,2)
  const hole=broken&&rand()<broken?.3+.4*rand():-1
  for(const p of path){
    const off=drift*Math.sin(Math.PI*p.t)**.5*slow(p.t*L/20)
    p.x+=p.nx*off;p.y+=p.ny*off
  }
  const env=t=>Math.max(0,Math.sin(Math.PI*t)**.55*(1+.25*breathe(t*L/11))*(hole<0?1:1-.9*Math.exp(-(((t-hole)*L/2.2)**2))))
  braid(c,rand,path,{depth:t=>depth*env(t),vary:()=>.45,bank,spread:.32,run:[3.5,8],rank:.5,feathers:.12,level,e:.07,tone,mark,line:LINE})
  return path
}

// Whose palm it is. Palms differ from person to person far more than
// a little jitter: where the heart line ends and how it curves, how
// steeply the head line falls and how far it runs, whether it leaves the
// life line or starts apart from it, how wide the life line swings round
// the thumb mound, whether there is a line up the middle of the palm at
// all, and how busy the lesser lines are. A seed draws one person's
// palm from those; both hands of one seed are the same person's, each
// drawn with its own small differences.
//
// Seed 0 is the reference palm, drawn as it was before seeds varied the
// anatomy: heart line curving up into the web between index and middle
// fingers, head line leaving the life line and running long and gently
// down, a middling swing, a clear line up the middle from the wrist.
//
// rare: true lets a seed draw the rarer forms too, at about the rates
// they are met: one transverse fold where heart and head lines merge
// (about 1.5% of hands) and a Sydney line, a head line that runs right
// across to the far edge of the palm (reported from a few percent to
// about one hand in ten; 6% here). Off, no seed draws them.
const REFERENCE=Object.freeze({reference:true,form:'usual',
  heart:{end:'web',curve:1,rise:0,deep:1},head:{slope:1,reach:35,start:'joined',gap:0,deep:1},life:{swing:1,deep:1},
  fate:{kind:'strong',from:'wrist'},busy:1,chain:1,root:0,extra:{sun:false,mercury:false,girdle:false}})
const pick=(u,table)=>{for(const [name,w] of table){if(u<w)return name;u-=w}return table.at(-1)[0]}
export function palmTraits(seed=0,{rare=false}={}){
  if(typeof rare!=='boolean')throw TypeError('rare is true or false')
  if(!seed)return REFERENCE
  // A stream of its own, so a person's palm does not depend on the side
  // or the size it is drawn at, and every draw is made whatever the
  // others were: turning rare on changes only the hands that draw a rare
  // form.
  const r=rng((Math.imul(seed*1e3|0,2246822519)^0x6a09e667)>>>0),mid=()=>.5*(r()+r())
  const end=pick(r(),[['web',.3],['between',.3],['middle',.25],['index',.15]])
  const heart={end,curve:.5+r(),rise:7*(r()-.5)}
  const head={slope:.45+1.05*mid(),reach:2+40*mid(),start:r()<.25?'separate':'joined',gap:2.5+3.5*r()}
  const life={swing:.68+.6*mid()}
  const fate={kind:pick(r(),[['strong',.3],['faint',.3],['broken',.2],['absent',.2]]),from:pick(r(),[['wrist',.55],['palm',.25],['heel',.2]]),
    top:45+27*r(),lean:7*(r()-.5),keen:r(),low:14+14*r(),breaks:[.3+.4*r(),r()<.4?.15+.7*r():-1]}
  const busy=.45+1.25*r()**1.2
  const extra={sun:r()<.22*busy,mercury:r()<.25*busy,girdle:r()<.15*busy&&end!=='web'}
  const u=r(),form=!rare?'usual':u<.015?'single':u<.075?'sydney':'usual'
  if(form==='sydney'){head.reach=46.5;head.slope=Math.min(head.slope,.95)}
  // Each main line as deep as this person's is, and the lines as clean
  // or as chained (broken into short overlapping furrows) as theirs are.
  // Where the life and head lines leave the edge of the palm, higher
  // toward the index finger or lower.
  heart.deep=.65+.6*r();head.deep=.65+.6*r();life.deep=.72+.5*r()
  const chain=.55+1.05*r(),root=6*(r()-.5)
  return {reference:false,form,heart,head,life,fate,busy,chain,root,extra}
}

// Ends of the heart line, after it has crossed under the ring finger:
// [x, y, how much of the sweep it takes].
const HEART_ENDS={
  // Curving up into the web between the index and middle fingers.
  web:[[4,67,.3],[-8,73,1],[-15,78.5,1]],
  // Ending between the index and middle fingers, without climbing.
  between:[[4,66.3,.3],[-9,69.3,1],[-20,72.5,1]],
  // Ending under the middle finger.
  middle:[[5,65.8,.3],[-6,69.5,1]],
  // Running on under the index finger, nearly straight.
  index:[[4,65.3,.3],[-10,66.8,.6],[-24,68.8,1],[-34,71.5,1]]}
// Bend a line more or less: scale how far its inner points lie off the
// chord between its ends. Eased, the change fades out toward both ends, so
// the line leaves them in the direction it always did.
function bend(pts,k,eased=false){
  const [ax,ay]=pts[0],[bx,by]=pts.at(-1),dx=bx-ax,dy=by-ay,ll=dx*dx+dy*dy
  return pts.map(([x,y],i)=>{
    if(i===0||i===pts.length-1)return [x,y]
    const u=((x-ax)*dx+(y-ay)*dy)/ll,cx=ax+u*dx,cy=ay+u*dy
    const s=eased?1+(k-1)*Math.sin(Math.PI*Math.min(1,Math.max(0,u))):k
    return [cx+s*(x-cx),cy+s*(y-cy)]
  })
}
// Cut a line where it reaches x, or carry it on that far along its last
// direction.
function reachX(pts,x){
  const out=[pts[0]]
  for(let i=1;i<pts.length;i++){
    const [ax,ay]=pts[i-1],[bx,by]=pts[i]
    if(bx>=x){const u=(x-ax)/(bx-ax);if(u>.25)out.push([x,ay+u*(by-ay)]);else out[out.length-1]=[x,ay+u*(by-ay)];return out}
    out.push(pts[i])
  }
  const [ax,ay]=pts.at(-2),[bx,by]=pts.at(-1)
  out.push([x,by+(x-bx)*(by-ay)/(bx-ax)])
  return out
}
// Where a line up the middle of the palm runs, x at a given y, for a lean.
const fateX=(y,lean)=>{
  const pts=[[12,-1.5+.1*lean],[23,3+.35*lean],[35,6.5+.6*lean],[47,8.5+.85*lean],[60,9.5+lean],[75,10+1.1*lean]]
  if(y<=pts[0][0])return pts[0][1]
  for(let i=1;i<pts.length;i++)if(y<=pts[i][0]){const [a,u]=pts[i-1],[b,v]=pts[i];return u+(v-u)*(y-a)/(b-a)}
  return pts.at(-1)[1]
}

export function palmCreases({side='right',size=1024,width=1,length=1,depth=1,fine=1,seed=0,slope,rare=false}={}){
  if(!Number.isInteger(size)||size<64||size>4096)throw RangeError('size must be an integer from 64 to 4096')
  if(!(depth>=0&&depth<=2)||!(fine>=0&&fine<=2))throw RangeError('depth and fine must be between zero and two')
  if(!['left','right'].includes(side))throw Error('side must be left or right')
  if(slope!==undefined&&!(slope>0))throw RangeError('slope is the steepest step allowed, in millimetres per texel')
  if(!(width>.25&&width<4&&length>.25&&length<4))throw RangeError('width and length are the palm frame scales, near one')
  const who=palmTraits(seed,{rare}),ref=who.reference
  const c=canvas(size),rand=rng((seed*2654435761^(side==='left'?0x9e3779b9:0x51ed270b))>>>0)
  const jig=a=>(rand()-.5)*2*a
  // Hairlines, frays and lesser creases all ease off with the fine lines.
  c.detail=.3+.7*Math.min(1,fine)
  // Deeper folds on a bigger hand. Widths follow the chart by themselves.
  const mm=depth*Math.sqrt(width*length)

  // 1. The folds. Thumb side is negative X. Each says where along it the
  // skin folds the same way every time (vary near 0) and where it does
  // not (near 1).
  const lift=jig(1.5),sweep=jig(2),root=[-37+jig(1),60.5+jig(1.2)+(ref?0:who.root)]
  // Where the head and life lines leave the edge of the palm is the
  // person's too; the lines carry that along for a while and then let it go.
  const carry=x=>who.root*(1-sstep(root[0],10,x)),down=y=>who.root*sstep(38,58,y)
  // How chained the lines are: their braids looser and more broken up.
  const chained=ref?(v=>v):(v=>t=>Math.min(1,who.chain*v(t)))
  // Steady under the ring and little fingers, loose at the edge of the
  // hand and where it runs out toward the index finger.
  const heartVary=t=>1-.82*sstep(.06,.3,t)*sstep(.95,.6,t)
  // The heart line starts at the little-finger edge and ends where this
  // person's ends.
  let heartLine=[[47,65.5+lift],[40,64.3+lift],[30,63+lift],[17,63.5+lift],[4,67+lift+.3*sweep],[-8,73+lift+sweep],[-15,78.5+lift+sweep]]
  if(!ref){
    const {end,curve,rise}=who.heart
    heartLine=bend([[47,65.5],[40,64.3],[30,63],[17,63.5],...HEART_ENDS[end].map(([x,y,k])=>[x,y+k*sweep])],curve).map(([x,y])=>[x,y+lift+rise])
  }
  // The head line leaves the life line, or starts a few millimetres above
  // it, and falls across the palm as steeply and as far as it does.
  let headLine=[[root[0]-7,root[1]+1.6],root,[-27,57.6],[-13,54+.5*sweep],[2,50+sweep],[16,44+sweep],[27,38.5+1.4*sweep],[35,34+1.6*sweep]]
  if(!ref){
    // Started apart from the thenar fold, it sits higher at first and eases
    // down onto its course across the palm.
    const {slope:k,reach,start,gap}=who.head,apart=start==='separate'?x=>gap*sstep(-5,root[0],x):()=>0
    headLine=reachX(headLine.map(([x,y],i)=>[x+(i===1&&start==='separate'?1.5:0),(i>1?root[1]-who.root+k*(y-root[1]+who.root)+carry(x):y)+apart(x)]),reach)
  }
  const single=who.form==='single'
  let distal,proximal
  if(single){
    // One fold across the palm where heart and head lines would be: it
    // leaves the life line like a head line and runs nearly straight to
    // the far edge, a little bowed.
    const k=who.head.slope
    const line=bend([[root[0]-7,root[1]+1.6],root,...[[-26,59.8],[-12,59.3],[3,59.4],[18,60.2],[32,61.4-4*(k-1)],[46.5,62.8-8*(k-1)]].map(([x,y])=>[x,y+carry(x)])].map(([x,y])=>[x,y+.4*lift]),.6+.4*who.heart.curve)
    distal=proximal=fold(c,rand,1,line,{depth:.84*who.head.deep*mm,bank:2.1,hair:1.05,head:.06,tail:.22,fray:1,vary:chained(t=>.25+.55*(1-sstep(0,.1,t))+.35*sstep(.3,.55,t))})
  }else{
    distal=fold(c,rand,1,heartLine,{depth:.8*who.heart.deep*mm,bank:2.1,hair:.9,head:.07,tail:.36,fray:2,vary:chained(heartVary)})
    proximal=fold(c,rand,2,headLine,
      // Steady where it leaves the thenar fold, looser across the middle of
      // the palm and loosest at its tail.
      {depth:.8*who.head.deep*mm,bank:1.95,hair:1.1,head:.06,tail:.34,fray:2,vary:chained(t=>.22+.6*(1-sstep(0,.1,t))+.45*sstep(.25,.5,t)+.25*sstep(.65,.95,t))})
  }
  // The thenar fold runs all the way to the wrist, and out into its first
  // crease. How wide it swings round the thumb mound is the person's.
  let foot=[-6.5+jig(1),2.5+jig(1.5)]
  let lifeLine=[[root[0]-7.4,root[1]+1.2],[root[0]-.6,root[1]-.5],[-27.5,56.6],[-15,51.5],[-5+.5*sweep,43],[.5+sweep,32],[-.5+sweep,21],[-3.8,11],foot,[foot[0]-1.5,-3.5],[foot[0]-2.5,-9]]
  // The swing is how far the line bows out from the chord between where
  // it leaves the edge of the palm and where it meets the wrist.
  if(!ref)lifeLine=lifeLine.map(([x,y],i)=>i>1?[x,y+down(y)]:[x,y])
  if(!ref&&who.life.swing!==1)lifeLine=[lifeLine[0],...bend(lifeLine.slice(1,9),who.life.swing,true),...lifeLine.slice(9)]
  const thenar=fold(c,rand,3,lifeLine,
    // Steady at the top, looser around the thumb mound and at the wrist.
    {depth:.86*who.life.deep*mm,bank:2.1,hair:1.2,head:.06,tail:.27,fray:0,wrist:WRIST_END,vary:chained(t=>.2+.55*(1-sstep(0,.1,t))+.5*sstep(.28,.55,t)+.12*sstep(.75,.95,t))})
  // A longitudinal fold up the lower palm. On the reference palm it leaves
  // the thenar fold at the wrist in a narrow V, rising out of the first
  // wrist crease with it, is about as clear as the others in its lower
  // half (and nearly as deep), and thins out once it has crossed the
  // proximal fold. How far it leans and how far up it carries change from
  // hand to hand. Other people have it faint, broken, starting in the
  // middle of the palm or on the heel of the hand, or not at all.
  const lean=jig(3.5),top=60+10*rand(),keen=.8+.35*rand()
  const fateVary=t=>.6+.3*(1-sstep(0,.2,t))+.3*sstep(.35,.7,t)
  let longitudinal=null
  if(ref)longitudinal=fold(c,rand,3,[[foot[0]+.2,foot[1]-5],[foot[0]+1.2,foot[1]+1.5],[-1.5+.1*lean,12],[3+.35*lean,23],[6.5+.6*lean,35],[8.5+.85*lean,47],[9.5+lean,.5*(47+top)],[10+1.1*lean,top]],
    {depth:.58*keen*mm,bank:1.8,hair:1.2,head:.2,tail:.62,fray:1,drift:1.3,wrist:WRIST_END,vary:fateVary})
  else if(who.fate.kind!=='absent'){
    const f=who.fate,l=f.lean+.3*lean,up=f.top+.3*(top-65)
    const rise=[12,23,35,47,.5*(47+up),up].filter(y=>y<up-4).concat([up])
    let line
    // From the wrist it leaves the life line in a V that opens upward,
    // however wide that swings.
    const life=thenar.filter(p=>p.t>.45),lifeX=y=>life.reduce((a,p)=>Math.abs(p.y-y)<Math.abs(a.y-y)?p:a).x
    const y0=foot[1]-5,clear=Math.max(0,...[12,18,24,30].map(y=>lifeX(y)+1.5+.3*(y-foot[1])-fateX(y,l)))
    const course=y=>fateX(y,l)+(foot[0]+.2-fateX(y0,l))*(1-sstep(y0,y0+21,y))+clear*sstep(y0,y0+19,y)*sstep(52,20,y)
    const steps=[y0,foot[1]+1.5];for(let y=foot[1]+7;y<up-3;y+=5.5)steps.push(y);steps.push(up)
    if(f.from==='wrist')line=steps.map(y=>[course(y),y])
    else if(f.from==='palm')line=[[fateX(f.low,l),f.low],...rise.filter(y=>y>f.low+5).map(y=>[fateX(y,l),y])]
    // From the heel of the hand on the little-finger side, curving in.
    else{
      const out=24+.3*l-fateX(8,l),heel=y=>fateX(y,l)+out*(1-Math.min(1,(y-8)/50))**2
      line=[8];for(let y=13.5;y<up-3;y+=5.5)line.push(y);line.push(up);line=line.map(y=>[heel(y),y])
    }
    const strength={strong:1+.15*f.keen,faint:.32+.18*f.keen,broken:.8+.2*f.keen}[f.kind]
    const gaps=f.kind==='broken'?f.breaks.filter(t=>t>0).map(t=>[t,3.5]):null
    if(line.length>2)longitudinal=fold(c,rand,3,line,{depth:.58*strength*mm,bank:1.8,hair:1.2,head:f.from==='wrist'?.2:.12,tail:.62,fray:1,drift:1.3,wrist:WRIST_END,gaps,vary:chained(fateVary)})
  }

  // 2. Secondary creases.
  const minor=(pts,o)=>crease(c,rand,pts,{depth:.14*mm*c.detail,...o,...(o.depth?{depth:.7*o.depth*mm*c.detail}:{})})
  // How many there are is the person's: some palms are nearly clean
  // between the folds, others busy.
  const busy=who.busy,some=p=>rand()<Math.min(.97,Math.max(.05,p))
  // Arcs inside the thenar fold, following it at a distance.
  const arcs=ref?[[6+jig(1),.3,.72,.11],[11.5+jig(1.5),.38,.8,.08]]
    :[[6,.3,.72,.11],[11.5,.38,.8,.08],[16,.42,.8,.06]].slice(0,Math.round(Math.min(3,Math.max(0,1.7*busy+rand()-.6)))).map(([a,...b])=>[a+jig(1.2),...b])
  for(const [inset,from,to,d] of arcs){
    const arc=thenar.filter(p=>p.t>=from&&p.t<=to).filter((_,i)=>i%6===0).map(p=>{
      const l=Math.hypot(p.x+40,p.y-34)
      return [p.x-(p.x+40)*inset/l,p.y-(p.y-34)*inset/l]
    })
    if(arc.length>2)minor(arc,{depth:d,drift:.45,broken:.7})
  }
  // Short folds across the heel of the hand, on the little-finger side.
  const heel=ref?[21+jig(2),31+jig(2),52+jig(1.5)]:[14,21,31,41,52].filter(()=>some(.5*busy)).map(y=>y+jig(2))
  for(const y of heel)
    minor([[41,y+2.4+jig(1)],[36,y+.4+jig(.6)],[30,y-.9+jig(.8)],[23+jig(2),y-1+jig(1.4)]],{depth:.14+.05*rand(),bank:.8,drift:.22,mark:.35})
  // Where the thumb web folds.
  for(const k of ref?[0,1,2]:[0,1,2,3].filter(k=>!k||some(.62*busy)))
    minor([[-41,51-6*k+jig(1)],[-35,49-5.5*k+jig(1)],[-29+jig(2),49.5-5*k+jig(1)]],{depth:.13-.025*k,bank:1.4*c.thin,drift:.4})
  // Short lines between the fingers, running down from the webs.
  for(const x of ref?[-20,-.5,19]:[-20,-.5,19].filter(()=>some(.3+.45*busy)))
    minor([[x+jig(1.5),80],[x+jig(1),74],[x+jig(2.5),67+jig(2)]],{depth:.13,bank:1.3*c.thin,drift:.4,mark:.45})
  // Lines some people have and others do not: a short one up under the
  // ring finger, an oblique one across the heel of the hand toward the
  // little finger, and an arc above the heart line under the middle and
  // ring fingers.
  if(who.extra.sun)minor([[8+jig(3),50+jig(4)],[9+jig(2),60],[10+jig(2),70+jig(3)]],{depth:.16,drift:.35,broken:.4})
  if(who.extra.mercury)minor([[10+jig(3),14+jig(4)],[17,30+jig(2)],[24,44+jig(2)],[30+jig(2),58+jig(3)]],{depth:.13,drift:.5,broken:.7})
  if(who.extra.girdle)minor([[-20+jig(2),79],[-8,75.5+jig(1)],[6,75.5+jig(1)],[18+jig(2),79]],{depth:.11,drift:.4,broken:.8,mark:.4})

  // 3. Fine lines. Short and a little bowed. They gather beside the folds
  // and most of all where two folds come together, because that is skin
  // that folds in more than one direction; the open pads carry only a
  // few. Beside a fold they run in loose families set by the fold: two
  // that cross it at a slant, one to each side, and a third that keeps it
  // company. Out on the pads they slant across the grain of the skin,
  // which fans out from the base of the thumb on the thumb mound and runs
  // up the hand everywhere else.
  const p1=rand()*TAU,p2=rand()*TAU,p3=rand()*TAU
  const swirl=(x,y)=>.16*Math.sin(.085*x+.06*y+p1)+.1*Math.sin(.19*y-.15*x+p2)
  const patch=(x,y)=>.72+.28*Math.sin(.11*x-.07*y+p3)*Math.sin(.06*x+.13*y+p1)
  const inside=(x,y)=>sstep(47,40,Math.abs(x))*sstep(-3,4,y)*sstep(86,78,y)
  const thenarward=(x,y)=>1-sstep(24,40,Math.hypot(x+40,y-34))
  const grain=(x,y)=>{
    const a=2*Math.atan2(y-30,x+46),b=2*Math.atan2(y+50,x+4),w=thenarward(x,y)
    return .5*Math.atan2(w*Math.sin(a)+(1-w)*Math.sin(b),w*Math.cos(a)+(1-w)*Math.cos(b))+swirl(x,y)
  }
  // The folds as sparse points, left out where a fold has all but faded.
  const guides=[...new Set([distal,proximal,thenar,longitudinal])].filter(Boolean).map(path=>path.filter((p,i)=>i%3===0&&p.env>.25))
  const nearest=(x,y)=>guides.map(points=>{
    let best=Infinity,at=points[0]
    for(const p of points){const d=(p.x-x)**2+(p.y-y)**2;if(d<best){best=d;at=p}}
    return {d:Math.sqrt(best),p:at}
  }).sort((a,b)=>a.d-b.d)
  const slant=[.52+.2*rand(),-(.5+.24*rand())]
  const want=Math.round(230*Math.min(1.5,fine)*busy)
  for(let made=0,tries=0;made<want&&tries<60*want;tries++){
    const x=-46+92*rand(),y=-2+86*rand(),show=inside(x,y)
    if(show<.05)continue
    const [one,two]=nearest(x,y)
    const beside=Math.exp(-(((one.d-2.6)/2.6)**2)),meet=sstep(10,3,one.d)*sstep(13,4,two.d)
    if(rand()*1.6>(.1+.55*beside+.95*meet)*patch(x,y))continue
    made++
    // Which fold this line answers to, and which family it is in.
    const lead=rand()<.5*meet?two:one,open=sstep(7,12,lead.d),kind=rand()
    const along=Math.atan2(-lead.p.nx,lead.p.ny)
    const fan=grain(x,y)+slant[kind<.5?0:1]
    const near=kind<.4?along+slant[0]:kind<.76?along+slant[1]:along
    // Blend as doubled angles: a line has a direction, not a heading.
    const a=.5*Math.atan2((1-open)*Math.sin(2*near)+open*Math.sin(2*fan),(1-open)*Math.cos(2*near)+open*Math.cos(2*fan))+jig(.24)
    const ux=Math.cos(a),uy=Math.sin(a),company=kind>=.76&&open<.5
    const len=(company?3+4.5*rand():2.4+4.6*rand()**1.4),bow=(rand()<.5?-1:1)*(.012+.04*rand())*len
    const strong=rand()<.06,region=.75+.25*thenarward(x,y)
    const d=(strong?.065+.03*rand():.028+.022*rand())*mm*(.25+.75*Math.min(1,fine))*show*region*patch(x,y)
    const w=c.fine*(strong?1.25:1)
    stroke(c,[0,.14,.3,.5,.7,.86,1].map(u=>({x:x+ux*(u-.5)*len-uy*bow*4*u*(1-u),y:y+uy*(u-.5)*len+ux*bow*4*u*(1-u),d:d*sstep(0,.3,u+.01)*sstep(0,.3,1.01-u),w})),
      {level:2,e:.03,tone:1,line:.3,mark:strong?.4:.26})
  }

  // 4. The outer base of the thumb and the heel of the hand. Their ridges
  // are shallow (whorl-three eases them there), but the skin is no
  // smoother for it: it carries a net of thin, shallow creases, short and
  // irregular, crossing at a slant on the thumb mound and running mostly
  // across the hand at the heel. They are drawn from a stream of their
  // own, so nothing else on the palm moves for them.
  const sr=rng((seed*2246822519^(side==='left'?0x27d4eb2f:0x165667b1)^0x5bd1e995)>>>0),sj=a=>(sr()-.5)*2*a
  const mound=(x,y)=>Math.exp(-(((x+34)/23)**2+((y-27)/28)**2)),base=(x,y)=>sstep(21,7,y)*(.5+.5*sstep(32,-18,x))
  const shallow=(x,y)=>Math.max(mound(x,y),base(x,y))*inside(x,y)
  const many=Math.round(300*Math.min(1.5,fine)*(.75+.25*busy))
  for(let made=0,tries=0;made<many&&tries<40*many;tries++){
    const x=-48+88*sr(),y=-3+63*sr(),there=shallow(x,y)
    if(sr()>there)continue
    made++
    // Mound or heel, and which of its families.
    const m=mound(x,y),onMound=sr()<m/(m+base(x,y)+1e-6),fam=sr()
    const a=onMound?grain(x,y)+(fam<.5?.6+.25*sr():-(.6+.25*sr()))+sj(.15)
      :fam<.65?sj(.2)+.1*Math.sin(.07*x):(fam<.83?.6:-.6)+sj(.25)
    const ux=Math.cos(a),uy=Math.sin(a),len=2.5+5*sr()**1.2,n=Math.round(5+len)
    // A little wavy and crooked, uneven along its length, and now and
    // then broken.
    const wave=(.08+.14*sr())*(sr()<.5?-1:1),turns=.5+sr(),ph=sr()*TAU,gap=len>4.5&&sr()<.35?2+Math.floor((n-4)*sr()):-1
    const d=(.038+.03*sr())*mm*(.25+.75*Math.min(1,fine))*(.45+.55*there)
    let off=0
    const pts=[]
    for(let i=0;i<n;i++){
      const u=i/(n-1),side=wave*Math.sin(ph+TAU*turns*u)+(off+=sj(.06)),px=x+ux*(u-.5)*len-uy*side,py=y+uy*(u-.5)*len+ux*side
      // Faded out where it runs off the shallow skin.
      pts.push({x:px,y:py,d:d*(i===gap?.08:.6+.4*sr())*sstep(0,.2,u+.01)*sstep(0,.2,1.01-u)*sstep(.01,.1,shallow(px,py)),w:c.fine})
    }
    stroke(c,pts,{level:2,e:.03,tone:.6,line:.3,mark:.14})
  }

  // Compose. Grooves within a level merge rather than stack. The skin
  // beside a fold stays level: a fold dips into the surface, and nothing
  // rises beside it.
  const N=size,height=new Float32Array(N*N),valley=c.valley
  const major=c.groove[0].map(Math.cbrt)
  // The troughs on their own, and which fold each texel belongs to
  // (1 distal, 2 proximal, 3 thenar and longitudinal). The shader deepens
  // each with pose.
  const relief=new Float32Array(N*N),owner=new Float32Array(N*N),lines=new Float32Array(N*N),net=new Float32Array(N*N)
  for(let y=0;y<N;y++){
    const Y=100*(y+.5)/N-10,wy=sstep(-9,-5,Y)*sstep(88,80,Y)
    for(let x=0;x<N;x++){
      const X=100*(x+.5)/N-50,q=y*N+x,window=wy*sstep(48,41,Math.abs(X))
      relief[q]=-window*major[q]
      owner[q]=c.groove[0][q]>1e-9?c.owner[q]/c.groove[0][q]:2
      lines[q]=window*Math.cbrt(c.groove[1][q]);net[q]=window*Math.cbrt(c.groove[2][q])
      valley[q]*=window
    }
  }
  const build=(all,sharp)=>{for(let q=0;q<N*N;q++)height[q]=all*(relief[q]-sharp*(lines[q]+net[q]))}
  const steepest=()=>{
    let most=0
    for(let y=1;y<N-1;y++)for(let x=1;x<N-1;x++){
      const q=y*N+x
      most=Math.max(most,Math.abs(height[q+1]-height[q-1]),Math.abs(height[q+N]-height[q-N]))
    }
    return .5*most
  }
  build(1,1)
  // A host that stores slope per texel clips what is steeper than it can
  // hold (whorl-three: 0.11 mm per texel). Given that budget, ease the
  // hairlines and the fine net until the map fits, and only then the
  // whole relief.
  if(slope&&steepest()>slope){
    build(1,0)
    // Folds too steep on their own are made shallower, with a little room
    // left for the line in them.
    const base=steepest(),all=base>.85*slope?.85*slope/base:1
    let lo=0,hi=1
    for(let i=0;i<7;i++){const k=.5*(lo+hi);build(all,k);if(steepest()>slope)hi=k;else lo=k}
    build(all,lo)
  }
  // Stations along each fold, for measuring how far the skin has closed
  // across it: [x, y, nx, ny] in chart units.
  const stations=[distal,proximal,thenar].map(path=>[.3,.5,.7].map(t=>{
    const p=path[Math.round(t*(path.length-1))]
    return [p.x,p.y,p.nx,p.ny]
  }))
  // Where each fold runs, as [x, y] every few chart units.
  const trace=path=>path.filter((_,i)=>i%4===0||i===path.length-1).map(p=>[p.x,p.y])
  const paths={distal:trace(distal),proximal:trace(proximal),thenar:trace(thenar),longitudinal:longitudinal?trace(longitudinal):[]}
  return {size,height,valley,folds:{relief,owner,stations,paths,traits:who}}
}
