import {Vector3} from 'three'

// Flexion creases wrapped around joints: finger and thumb joints, finger
// roots, the wrist. Whorl has no slot for these, and they change with
// pose, so they are drawn procedurally in this package's own shader.
//
// Nothing below the hand section knows it is drawing a hand. A joint is a
// point, the way its digit runs, the side that folds, a radius and a
// style. Any list of them works: toes, an ankle, a tail.

// The most joints one mesh can carry. Each costs four vec4 uniforms.
export const JOINTS=32

// What wraps around a joint.
//
// lines: one entry per crease line: distance along the digit from the
//   joint (mm, positive toward the tip), depth (mm), bank width (mm), bow,
//   and how far the line breaks up along its length (0 to 1: how much
//   of its depth comes and goes). All for a digit of 8.5 mm radius; the
//   shader scales them to the digit. Depth over bank width sets how
//   steep the skin is beside the line. Each bank is rounded and ends 0.95
//   of the bank width out, so the groove itself drops about a third of
//   the depth (see round).
// gain:  how many times deeper the lines get as the joint closes fully.
// wrap:  how far round the digit the lines reach, in radians from the
//   middle of the folding side: full strength to wrap[0], gone by wrap[1].
// side:  how far out to the side of the digit's middle the lines may be
//   drawn, in radii: full strength to side[0], gone by side[1]. Narrow it
//   for digits that lie against each other, so that a crease does not
//   land on the flank of the next one.
// back:  rows of slack-skin wrinkles over the back of the joint, each
//   side of its middle row (0 for none).
// taper: how the ridges of another layer are asked to thin out toward
//   each line, as [core, near, far, reach, faint]. The ask is 1 over core
//   mm across the line, the groove itself, and falls away on each side
//   with no kink: fast over about near mm, so little skin is left bare,
//   then slowly over about far mm, so the next few ridges come out
//   thinner, and it is nothing reach mm out. A faint line, under 0.3 mm
//   deep, asks faint of that, over 0.82 of the widths. This is what a
//   host that thins its ridges along a ramp is given (whorl-three from
//   layer contract 5).
// part:  what a host that cuts its ridges on a line is given instead
//   (whorl-three at contract 4), as [width, edge, depth, from]: a strip
//   clear of ridges over width mm across the line (a faint line clears
//   0.82 of it), with a soft edge of edge mm on each side. Neither
//   follows the width of the drawn line. In both cases how strongly a
//   line asks follows how deep it is drawn at this point, after the depth
//   option, pose and breaks: nothing until it is from mm deep, which is
//   about where a line starts to show among the ridges, and all of the
//   ask once it is depth mm deep, smoothly between. A line too shallow to
//   see asks nothing, so the ridges never part along it into a bare
//   stripe; when its joint closes and it deepens, it starts to ask. With
//   no from (0), the ask grows straight from nothing at no depth.
// cleft: the fine line at the bottom of each crease, as a multiple of
//   its usual depth (0 for none).
// round: false for lines in thin, loose skin, whose banks are not
//   rounded off but trail away in long soft tails, as deep as the depth
//   says.
// girth, shift: used by digitCreases. The digit's radius at this joint
//   as a multiple of its first guess, and how far the crease sits back
//   toward the joint before it, as a fraction of the segment.
// reach: used for pose. How far either side of the joint the two skin
//   points sit that measure how far it has closed (mm at size 1). The
//   default is 1.15 times the radius.
//
// The wrist is not a finger joint. Its skin is thin and loose, and at rest
// its creases are a fraction as deep as a fold of the palm: the one nearest
// the palm reads, the others are barely there, and none runs unbroken from
// side to side. They come up when the wrist bends.
//
// A finger crease is a soft line, not a cut: every line of a digit comes
// and goes a little along its length, a main line least, a faint one most,
// and its cleft is shallow and made of strokes of uneven depth.
export const STYLES={
  tip:{lines:[[0,.5,1.2,.016,.35],[2.2,.14,.65,.01,.5]],girth:.9,shift:.07,back:1},
  middle:{lines:[[-1.35,.56,1.25,.007,.3],[1.35,.47,1.15,.001,.4],[-3.9,.11,.6,.012,.5]],back:3},
  base:{lines:[[0,.58,1.45,-.012,.3],[-2.7,.2,.85,-.016,.5]],girth:1.12},
  thumb:{lines:[[-1.4,.46,1.2,.006,.35],[1.5,.36,1.05,.002,.4]],girth:1.15,back:2},
  // The fold under the bulb of a toe: one clear line, a faint one behind it.
  // Toes lie against each other, so neither reaches far round the side.
  toe:{lines:[[0,.5,1.15,.014,.35],[-2.1,.12,.6,.01,.5]],wrap:[.6,1.15],side:[.92,1.2],back:1},
  // Where a toe meets the ball of the foot.
  ball:{lines:[[0,.58,1.45,-.012,.3],[-2.7,.2,.85,-.016,.5]],girth:1.12,wrap:[.65,1.25],side:[.95,1.25]},
  wrist:{lines:[[2.5,.17,.75,-.005,.45],[-5,.07,.6,-.004,.7],[-12,.045,.55,-.003,.8]],gain:4,wrap:[.75,1.35],reach:12,part:[.22,.29,.3],taper:[.22,.17,.17,.6,1],cleft:0,round:false,end:[0,1.4]}
}
const GAIN=1.5,WRAP=[.8,1.7],SIDE=[1.05,1.5],PART=[1.1,.3,.085,.04],TAPER=[.24,.2,.85,2.6,.8]
// How much of a soft ask falls away fast, beside the line. The rest is the long tail.
const SHARE=.6
// For a host that cuts its ridges on a line: two lines of one joint whose
// clear strips would leave only a sliver of ridges between them share one
// strip. Further apart than this (mm, with a soft change), three ridges
// or more stand between them. A soft ask needs no such rule: each line
// keeps its narrow core and the ridges between come out thinner.
const MERGE=[2.8,3.2]

const vec=p=>p?.isVector3?p.clone():new Vector3(...p)
const dir=(a,b)=>b.clone().sub(a).normalize()

// Where two neighbouring digits part. Walk out from between their
// knuckles along the line that bisects them: skin that does not face
// sideways lies on that line as far as the web and no further. Returns
// the point where it stops, or null when the mesh does not say.
function web(geometry,unitsPerMM,include,face,a,b){
  const position=geometry.attributes.position,normals=geometry.attributes.normal,q=new Vector3(),n=new Vector3()
  const mid=a[0].clone().lerp(b[0],.5),along=dir(a[0],a[1]).add(dir(b[0],b[1])).normalize()
  const lateral=along.clone().cross(face).normalize(),reach=.2*a[0].distanceTo(b[0]),step=1.5
  const span=1.1*Math.max(a[0].distanceTo(a[1]),b[0].distanceTo(b[1])),hit=new Uint8Array(Math.ceil(span/step))
  for(let i=0;i<position.count;i++){
    if(include&&!include(i))continue
    q.fromBufferAttribute(position,i).divideScalar(unitsPerMM).sub(mid)
    const k=Math.floor(q.dot(along)/step)
    if(k<0||k>=hit.length||Math.abs(q.dot(lateral))>reach)continue
    // Skin on that line that faces sideways is the flank of a digit.
    if(Math.abs(n.fromBufferAttribute(normals,i).normalize().dot(lateral))<.5)hit[k]=1
  }
  if(!hit[0]&&!hit[1])return null
  let k=1
  while(k<hit.length-1&&(hit[k]||hit[k+1]))k++
  return mid.addScaledVector(along,k*step)
}

// Creases for any list of digits: fingers, toes, whatever is jointed.
//
//   digits: [{joints: [knuckle, joint, joint, ...], tip?, root?, styles?}]
//
// joints are points in mesh space, rest pose, from where the digit leaves
// the body outward. Every joint after the first gets a crease wrapped
// round it. tip only tells which way the last segment runs. root asks
// for a crease at the root of the digit, ahead of its knuckle: a fraction
// of the first segment, or 'web' to put it level with the webs to its
// neighbours in the list (measured off the geometry when one is given,
// half way otherwise). span is how near the knuckle and how near the next
// joint a crease at the web may sit, as fractions of the first segment
// ([0.3, 0.72] unless given), and rootStyle its style ('base'). styles names the style of each joint after the
// first, as a name or {style, girth, shift}; the default is 'middle' for
// all but the last and 'tip' for the last.
//
// face is the way the folding side of the digits looks (the palm normal,
// the sole normal). Returns joint descriptions for the joints option of
// addCreases, or for placeJoints.
export function digitCreases(digits,{face,unitsPerMM=.001,geometry,include,styles=STYLES}={}){
  if(!Array.isArray(digits)||!face)throw TypeError('Expected a list of digits and the way their folding side faces')
  const mm=p=>vec(p).divideScalar(unitsPerMM),out=[]
  face=vec(face).normalize()
  const chains=digits.map(d=>{
    if(!Array.isArray(d?.joints)||d.joints.length<2)throw TypeError('A digit is {joints: [knuckle, joint, ...]} with two points or more')
    return d.joints.map(mm)
  })
  const webbed=i=>digits[i]?.root==='web'
  const webs=chains.map((chain,i)=>geometry?.attributes.normal&&webbed(i)&&webbed(i+1)?web(geometry,unitsPerMM,include,face,chain,chains[i+1]):null)
  const add=(style,at,axis,radius,seed,hinge)=>out.push({style,at:at.multiplyScalar(unitsPerMM).toArray(),axis:axis.toArray(),
    up:face.clone().projectOnPlane(axis).normalize().toArray(),radius,seed,...(hinge?{hinge}:{})})
  digits.forEach((d,i)=>{
    const chain=chains[i],last=chain.length-1,length=chain[0].distanceTo(chain[1])
    const along=chain.slice(1).map((p,k)=>dir(chain[k],p))
    if(d.tip)along.push(dir(chain[last],mm(d.tip)))
    const guess=Math.max(4,.21*length),seed=7*(d.seed??i)
    if(d.root!==undefined&&d.root!==false){
      // The crease at the root of a digit sits at the web. A digit with a
      // web on each side takes the level between them.
      const near=[webs[i-1],webs[i]].filter(Boolean).map(w=>w.clone().sub(chain[0]).dot(along[0]))
      const [lo,hi]=d.span??[.3,.72]
      const root=typeof d.root==='number'?d.root:near.length?Math.min(hi,Math.max(lo,(near.reduce((x,y)=>x+y)/near.length+.2*guess)/length)):.5*(lo+hi)
      const kind=d.rootStyle??'base'
      if(!styles[kind])throw RangeError(`No crease style called ${kind}`)
      add(kind,chain[0].clone().lerp(chain[1],root),along[0].clone(),(styles[kind].girth??1)*guess,seed,root*length)
    }
    for(let k=1;k<=last;k++){
      const given=d.styles?.[k-1]??(k===last?'tip':'middle'),entry=typeof given==='string'?{style:given}:given
      const style=styles[entry.style]
      if(!style)throw RangeError(`No crease style called ${entry.style}`)
      const shift=entry.shift??style.shift??0,girth=entry.girth??style.girth??1
      add(entry.style,chain[k].clone().lerp(chain[k-1],shift),along[k-1].clone().add(along[k]??along[k-1]).normalize(),girth*guess,seed+k)
    }
  })
  return out
}

// The joints of a hand: every finger and thumb joint, the finger roots
// and the wrist.
export function handJoints(geometry,hand,include){
  const {unitsPerMM,landmarks,palm}=hand
  const last=landmarks.fingers.length-1-Number(!!landmarks.secondThumb)
  const digits=landmarks.fingers.map((chain,i)=>i===0||i>last
    ?{joints:chain.slice(0,3),tip:chain[3],styles:['thumb',{style:'tip',girth:1,shift:0}]}
    :{joints:chain.slice(0,3),tip:chain[3],root:'web'})
  const forward=new Vector3(...palm.forward)
  return [...digitCreases(digits,{face:landmarks.normal,unitsPerMM,geometry,include}),
    {style:'wrist',at:vec(landmarks.wrist).addScaledVector(forward,-4*palm.length*unitsPerMM).toArray(),axis:palm.forward,
      radius:28*palm.width,seed:97,range:19*palm.length,size:Math.sqrt(palm.width*palm.length)}]
}

// The creases of a foot. A toe folds in two places on the sole side:
// under its bulb, between the pad and the rest of the toe, and where it
// meets the ball of the foot. The big toe bends once and gets the same
// two. No wrist: a heel does not fold.
//
// Each toe is [base joint, a middle point, the joint before the pad], as
// whorl-three describes a foot. The fold under the bulb lies half way
// between the last two, which is where the pad's print gives way to the
// sole's. The other sits at the webs, like the crease at a finger's root.
export function footJoints(geometry,hand,include){
  const {unitsPerMM,landmarks}=hand
  const digits=landmarks.fingers.map(chain=>{
    const [base,middle,last]=chain.map(vec)
    // A toe's base joint lies deep in the foot, well behind its webs.
    return {joints:[base,middle.lerp(last??middle,.5)],tip:last,root:'web',rootStyle:'ball',span:[.45,.82],styles:['toe']}
  })
  return digitCreases(digits,{face:landmarks.normal,unitsPerMM,geometry,include})
}

// Fit joint descriptions to a mesh. Each is
//
//   {style, at, axis, up?, radius, seed?, range?, size?, hinge?}
//
// at: the joint, mesh space, rest pose. axis: the way the digit runs
// there. up: the side that folds (the frame's normal if left out).
// radius: the digit's radius in mm, a first guess that is then measured
// off the mesh where it can be. range: how far along the digit the
// creases may reach (mm). size: scale of the lines (the radius over 8.5
// by default). hinge: how far behind the crease its hinge lies (mm).
//
// The frame is hand.palm, or any {wrist: origin, across, forward, normal}
// with unit axes. Returns the joints in that frame, in millimetres, with
// kind as an index into the returned styles.
export function placeJoints(geometry,hand,list,{include,styles=STYLES}={}){
  if(list.length>JOINTS)throw RangeError(`A mesh takes at most ${JOINTS} joint creases`)
  const {unitsPerMM,palm}=hand,mm=p=>vec(p).divideScalar(unitsPerMM)
  const face=new Vector3(...palm.normal),used=[]
  const joints=list.map((j,index)=>{
    const style=styles[j.style]
    if(!style||!Array.isArray(style.lines))throw RangeError(`No crease style called ${j.style}`)
    if(!(j.radius>0))throw RangeError('A joint needs a radius in millimetres')
    if(!used.includes(j.style))used.push(j.style)
    const axis=vec(j.axis).normalize()
    return {style:j.style,kind:used.indexOf(j.style),at:mm(j.at),axis,up:(j.up?vec(j.up):face.clone()).projectOnPlane(axis).normalize(),
      radius:j.radius,seed:j.seed??index,range:j.range,fixed:j.range!==undefined,size:j.size,hinge:j.hinge??0}
  })
  // Measure each digit where its joint is: the median distance of nearby
  // vertices from the axis.
  const position=geometry.attributes.position,q=new Vector3()
  for(const j of joints){
    const found=[]
    for(let i=0;i<position.count;i++){
      if(include&&!include(i))continue
      q.fromBufferAttribute(position,i).divideScalar(unitsPerMM).sub(j.at)
      const v=q.dot(j.axis)
      if(Math.abs(v)>.35*j.radius)continue
      const r=q.addScaledVector(j.axis,-v).length()
      if(r<1.9*j.radius)found.push(r)
    }
    if(found.length>=8)j.radius=Math.min(1.3*j.radius,Math.max(.75*j.radius,found.sort((x,y)=>x-y)[found.length>>1]))
    j.range??=1.15*j.radius+3.5
    // Crease size follows the digit unless the joint says otherwise.
    j.size??=j.radius/8.5
    const reach=styles[j.style].reach
    j.reach=reach?reach*j.size:1.15*j.radius
  }
  // Keep the reach of two joints on one digit from overlapping.
  for(const a of joints)for(const b of joints){
    if(a===b||a.fixed||b.fixed)continue
    const gap=a.at.distanceTo(b.at)
    if(gap<a.range+b.range&&Math.abs(b.at.clone().sub(a.at).dot(a.axis))>.8*gap)a.range=Math.min(a.range,.5*gap)
  }
  // Hand the frames over in the palm frame (millimetres from its origin
  // along across, forward and normal), which the shader already has.
  const across=new Vector3(...palm.across),forward=new Vector3(...palm.forward),origin=mm(palm.wrist)
  const local=v=>[v.dot(across),v.dot(forward),v.dot(face)]
  return {styles:used.map(name=>styles[name]),
    joints:joints.map(j=>({style:j.style,kind:j.kind,at:local(j.at.sub(origin)),axis:local(j.axis),up:local(j.up),radius:j.radius,seed:j.seed,range:j.range,size:j.size,hinge:j.hinge,reach:j.reach}))}
}

// One crease line. s is the distance from its centre in mm, ds how that
// changes per pixel. Adds the height gradient and the fold shading.
// Widths grow with the pixel footprint so a distant line fades out
// instead of crawling.
//
// creaseCleft is the line at the bottom of a crease: a narrow groove made
// of short straight strokes, each a few millimetres long, set a little to
// one side of the last and overlapping it. Two runs of strokes half a
// stroke apart, so where one tapers out the other is there. Each stroke
// has its own depth, from almost nothing to a quarter more than the
// cleft's, so the line comes and goes the way a fold in skin does instead
// of running from side to side like a cut. It is what makes a crease read
// as a line in the skin once the ridges have parted around it. It fades
// as the line gets thinner than a pixel.
export const jointDeclGLSL=`
#define CLEFT .035
// A flexion line. Each bank is rounded: steepest beside the line, easing
// off to level skin at its outer edge, BANK times w out, with no kink
// there. RISE sets the slope beside the line, as a multiple of d/w. The
// skin beside it stays level: a crease dips into the surface and nothing
// rises beside it.
#define BANK .95
#define RISE 1.4
void creaseLine(float s,vec2 ds,float d,float w,inout vec2 grad,inout float fold){
  float fw=length(ds),e=sqrt(.0144+.36*fw*fw),line=.13*w+.1;
  w+=.4*fw;
  float r=sqrt(s*s+e*e),k=max(0.,1.-r/(BANK*w)),g=RISE*d/w*k*k*k;
  grad+=g*s/r*ds;
  float soft=line+.5*fw,q=s*s/(soft*soft);
  fold+=min(1.,d/.7)*line/soft*(.8*exp(-q)+.2*exp(-q/9.));
}
// A line in thin, loose skin: a groove with long soft tails, and level
// skin beside it.
void creaseWrinkle(float s,vec2 ds,float d,float w,inout vec2 grad,inout float fold){
  float fw=length(ds),e=sqrt(.0144+.36*fw*fw),line=.13*w+.1;
  w+=.4*fw;
  float r=sqrt(s*s+e*e),g=d*exp(-(r-e)/w);
  grad+=g/w*s/r*ds;
  float soft=line+.5*fw,k=s*s/(soft*soft);
  fold+=min(1.,d/.7)*line/soft*(.8*exp(-k)+.2*exp(-k/9.));
}
// How deep the cleft is in a crease d mm deep: CLEFT in a main line drawn
// a quarter of a millimetre deep or more, so it still reads as a line in
// a shallow crease, and about half of that in a faint one. It is about
// 0.3 mm across: shallow and soft-edged, so it reads as a fold and not as
// a slit.
float creaseCleftDepth(float d){return CLEFT*sqrt(min(1.,d/.25))*min(1.,d/.05);}
void creaseCleft(float s,vec2 ds,float arc,vec2 darc,float d,float size,float seed,inout vec2 grad){
  float len=3.1*size;
  for(int k=0;k<2;k++){
    float fk=float(k),u=arc/len+.37*seed+.5*fk,n=floor(u),t=u-n;
    float h1=fract(sin(n*12.9898+seed*7.233+fk*3.7)*43758.5453),h2=fract(sin(n*39.346+seed*11.135+fk*5.1)*24634.6345);
    float tilt=.11*(h2-.5);
    float sc=s-size*.12*(h1-.5)-tilt*(t-.5)*len;
    vec2 dsc=ds-tilt*darc;
    float fw=length(dsc),w=.14+.45*fw,e=.025+.3*fw,r=sqrt(sc*sc+e*e);
    float dd=d*(.15+1.1*h1)*smoothstep(0.,.3,t)*smoothstep(0.,.3,1.-t)*.14/w;
    grad+=dd/w*exp(-(r-e)/w)*sc/r*dsc;
  }
}`

const f=n=>(n=+n.toFixed(5),Number.isInteger(n)?n+'.':String(n))

// How strongly a line the mesh carries in its own shape asks another
// layer's ridges to part, by distance d (mm) from the line, fw the change
// of d across a pixel, k how strongly the line asks (0 to 1, from its
// depth as drawn: see ASK in carved.js).
//
// The ask grows with the line, in height as much as in width, so the
// ridges go into every line as deep as it is: over a lesser line they
// only thin, a little narrower and lower; at a main line they sink to a
// bare core about a quarter of a millimetre wide. The shoulders are soft,
// and wider at a deeper line: half a millimetre out the ask has fallen
// to about a third, and it ends a millimetre or so out.
export const CARVED=[.26,.22,.18,1,.5]
// The same in JavaScript, with no pixel width, to choose between lines.
export function carvedProfile(d,k){
  const [core,soft,softK,reach,reachK]=CARVED,thin=.6+.4*k,peak=k*(.6+.4*k)
  const x=Math.max(0,d-.5*core*thin),t=Math.min(1,x/((reach+reachK*k)*thin)),v=x/((soft+softK*k)*thin)
  return peak*(1-t*t)*(1-t*t)*Math.exp(-v*v)
}
export const carvedAskGLSL=(()=>{
  const [core,soft,softK,reach,reachK]=CARVED,[width,edge]=PART
  return `
float creaseCarvedAsk(float d,float fw,float k){
  float thin=.6+.4*k,peak=k*(.6+.4*k);
  if(creaseTaper>.5){
    float x=max(0.,d-${f(.5*core)}*thin),t=min(1.,x/((${f(reach)}+${f(reachK)}*k)*thin+fw)),v=x/((${f(soft)}+${f(softK)}*k)*thin+fw);
    return peak*(1.-t*t)*(1.-t*t)*exp(-v*v);
  }
  float hw=${f(.25*core)}*thin+${f(.5*.6*width)}*thin;
  return peak*(1.-smoothstep(hw,hw+${f(edge)}+fw,d));
}`})()
const pick=(styles,body)=>styles.map((style,i)=>`${i?'else ':''}if(kind<${f(i+.5)}){${body(style)}}`).join('\n        ')

// The lines of one style. Each draws its groove and its cleft and asks
// the ridges of another layer to give way. sN is the distance from line
// N, cN how complete its ask is here.
const lines=style=>{
  const [width,edge,full,from=0]=style.part??PART,[core,near,far,reach,faint=1]=style.taper??TAPER,cleft=style.cleft??1,all=style.lines
  // Neighbours along the digit, to join the strips of two that run close.
  const order=all.map((_,n)=>n).sort((a,b)=>all[a][0]-all[b][0])
  return `
      float ${all.map((_,n)=>`s${n},c${n}`).join(',')};
      ${all.map(([off,depth,bank,bow,broken=0],n)=>{
        const thin=depth<.3?.82:1,half=.5*width*thin
        return `{
        float ph=seed*1.7+${f(n*2.1)},tilt=.045*sin(seed*3.1+${f(n)});
        float a1=.31*arc/size+ph,a2=.83*arc/size+2.3*ph;
        float s=q.z-(${f(off)}*size+${f(bow)}*arc*arc/size+tilt*arc+size*(.26*sin(a1)+.07*sin(a2)));
        vec2 ds=dv-(${f(2*bow)}*arc/size+tilt+.0806*cos(a1)+.0581*cos(a2))*darc;
        float d=${f(depth)}*deep${broken?`*(${f(1-broken)}+${f(broken)}*smoothstep(-.5,.5,sin(.21*arc/size+4.*ph)+.4*sin(.47*arc/size+7.*ph)))`:''};
        ${style.round===false?'creaseWrinkle':'creaseLine'}(s,ds,d,${f(bank)}*size*wide,grad,fold);${cleft?`
        creaseCleft(s,ds,arc,darc,${f(cleft)}*creaseCleftDepth(d)*slim,size,seed+${f(5.3*n)},grad);`:''}
        s${n}=s;c${n}=${from>0?`smoothstep(${f(from)},${f(full)},d)`:`min(1.,d/${f(full)})`}*tail;
        if(creaseTaper>.5){
          // Soft shoulders: the groove itself, then a long ramp for the
          // ridges to thin out along, level at both ends. Where the
          // shoulders of two lines overlap, the larger one counts.
          float x=max(0.,abs(s)-${f(.5*core*thin)}*slim),fw=length(ds),t=min(1.,x/(${f(reach*thin)}*slim+fw)),v=x/(${f(near*thin)}*slim+fw),u=x/(${f(far*thin)}*slim+fw);
          part=max(part,${f(depth<.3?faint:1)}*c${n}*(1.-t*t)*(1.-t*t)*(${f(SHARE)}/(1.+v*v)+${f(1-SHARE)}/(1.+u*u)));
        }else{
          // A clear strip. Its edge wanders, so the ridges do not all stop on one line.
          float rag=${f(Math.min(1,half/.55))}*size*slim*(.2*sin(1.6*arc/size+1.3*seed+${f(n)})+.1*sin(4.3*arc/size+2.9*seed));
          part=max(part,c${n}*(1.-smoothstep(${f(half)}*slim,${f(half+edge)}*slim+length(ds),abs(s+rag))));
        }
      }`}).join('\n      ')}
      ${style.end?(([n,soft])=>`{
        // The ridged skin ends at this line: past it, toward the root of
        // the digit, the ridges are asked away; before it they sink into
        // the line over a short soft ramp.
        float x=clamp(s${n}/${f(soft)}/size,0.,1.);
        part=max(part,min(1.,1.5*w)*(1.-x*x)*(1.-x*x));
      }`)(style.end):''}
      if(creaseTaper<.5){
      ${order.slice(1).map((j,k)=>{
        const i=order[k]
        // Their spacing here, or on the whole if that is closer: two lines that
        // are near neighbours share a strip all the way round.
        return `part=max(part,min(c${i},c${j})*(1.-smoothstep(${f(MERGE[0])},${f(MERGE[1])},min(s${i}-s${j},${f(all[j][0]-all[i][0])}*size)))*step(0.,s${i})*step(0.,-s${j}));`}).join('\n      ')}
      }
    `
}

// The joint loop, for the styles in use. It runs inside the fragment
// block of material.js. Every joint within reach adds its own lines, so
// there is no seam where two joints meet.
export const jointGLSL=(styles,count)=>`
  if(vCreaseJointW>.001&&creaseShare.w>0.&&creaseGrowth>0.){
    vec3 at=vec3(creaseXY.x*creaseFrame.y+creaseFrame.w,creaseXY.y*creaseFrame.z,vCreasePalm.z*creaseFrame.y);
    vec3 atX=vec3(creaseDX.x*creaseFrame.y,creaseDX.y*creaseFrame.z,creaseZX*creaseFrame.y);
    vec3 atY=vec3(creaseDY.x*creaseFrame.y,creaseDY.y*creaseFrame.z,creaseZY*creaseFrame.y);
    float folds=0.,shut=0.;
    for(int i=0;i<${count};i++){
      if(i>=creaseJointCount)break;
      vec3 axis=creaseJointAxis[i].xyz,up=creaseJointUp[i].xyz,lat=cross(up,axis),o=at-creaseJointAt[i].xyz;
      // Lateral, folding-side and distal millimetres from the joint.
      vec3 q=vec3(dot(o,lat),dot(o,up),dot(o,axis));
      float radius=creaseJointAt[i].w,range=creaseJointAxis[i].w,kind=creaseJointUp[i].w;
      float near=(1.-smoothstep(.62*range,range,abs(q.z)))*(1.-smoothstep(1.3,1.75,length(q.xy)/radius))*creaseShare.w;
      if(near<.001)continue;
      vec3 jx=vec3(dot(atX,lat),dot(atX,up),dot(atX,axis)),jy=vec3(dot(atY,lat),dot(atY,up),dot(atY,axis));
      float seed=creaseJointInfo[i].x,load=creaseJointInfo[i].y,size=creaseJointInfo[i].z;
      // Where the mesh carries this joint's creases in its own shape, none
      // are drawn: 1 on the folding side, 2 on the back, 3 both.
      float carved=creaseJointInfo[i].w,front=1.-step(.5,mod(carved,2.)),back=1.-step(1.5,carved);
      // Angle around the digit, 0 at the middle of the side in view.
      float rr=max(1.e-4,dot(q.xy,q.xy)),sgn=q.y<0.?-1.:1.;
      float phi=atan(q.x,abs(q.y)),arc=phi*radius;
      vec2 darc=radius*vec2(abs(q.y)*jx.x-q.x*sgn*jx.y,abs(q.y)*jy.x-q.x*sgn*jy.y)/rr;
      vec2 dv=vec2(jx.z,jy.z);
      vec2 grad=vec2(0.);
      float fold=0.,part=0.,gain=${f(GAIN)},rows=0.;
      vec2 wrap=vec2(${WRAP.map(f)}),side=vec2(${SIDE.map(f)});
        ${pick(styles,s=>`gain=${f(s.gain??GAIN)};wrap=vec2(${(s.wrap??WRAP).map(f)});side=vec2(${(s.side??SIDE).map(f)});rows=${f(s.back??0)};`)}
      // Folding side: flexion creases. They deepen and widen as the joint closes.
      // tail: how much of a crease still runs here, 1 across the folding
      // side, falling to 0 where it ends round the side of the digit. Its
      // depth falls with tail, its width, its cleft and the width of its
      // ask of the ridges with the square root, and the ask itself with
      // tail too, so a crease thins out to nothing instead of stopping as
      // a blunt stub, however deep a closed joint draws it.
      float tail=smoothstep(-.25,.25,q.y/radius)*(1.-smoothstep(wrap.x,wrap.y,abs(phi)))*(1.-smoothstep(side.x,side.y,abs(q.x)/radius)),slim=sqrt(tail);
      float w=near*front*tail;
      if(w>.001){
        float deep=w*size*(1.+gain*load),wide=(1.+.35*load)*slim;
        ${pick(styles,lines)}
        folds+=min(1.,fold)*min(1.,2.*w);
        shut+=min(1.,fold)*min(1.,2.*w)*clamp(load,0.,1.);
        creasePart=max(creasePart,creaseGrowth*part);
      }
      // Back of the digit: slack skin over the knuckle, gathered into
      // short arcs that close around it. It pulls flat as the joint bends.
      w=near*back*creaseKnuckle*(1.-smoothstep(-.7,-.15,q.y/radius))*(1.-smoothstep(.45,1.1,abs(phi)));
      if(w>.001&&rows>.5){
        float slack=w*size*(1.-.85*clamp(load,0.,1.));
        fold=0.;
        for(int j=-3;j<=3;j++){
          float fj=float(j);
          if(abs(fj)>rows)continue;
          // Two loose numbers per line, so no two knuckles match.
          float h1=sin(seed*2.4+fj*3.8),h2=sin(seed*5.1+fj*7.3),a1=.5*arc/size+6.*h1,a2=1.3*arc/size+9.*h2;
          float bend=fj*(.009+.004*h2);
          float s=q.z-size*(fj*1.3+.35*h1+.22*sin(a1)+.1*sin(a2))+bend*arc*arc/size;
          vec2 ds=dv-(.11*cos(a1)+.13*cos(a2)-2.*bend*arc/size)*darc;
          float reach=(.9-.1*abs(fj))*(1.+.2*h2),ends=1.-smoothstep(.5*reach,reach,abs(phi-.15*h1));
          creaseWrinkle(s,ds,(.17-.025*abs(fj))*(1.+.25*h2)*slack*ends,.42*size,grad,fold);
        }
        folds+=.3*min(1.,fold)*min(1.,2.*w);
      }
      creaseG+=creaseGrowth*grad;
    }
    creaseV=1.-(1.-creaseV)*(1.-creaseGrowth*min(1.,folds));
    creaseShut=max(creaseShut,creaseGrowth*min(1.,shut));
  }`
