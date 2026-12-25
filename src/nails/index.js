import {Color,Vector2,Vector3,Vector4} from 'three'
import {nailColor} from '../tone/model.js'
import {LOOK} from './look.js'
// Fingernails, drawn on the hand: a curved plate with soft folds of skin round it, the pink bed, a half moon, a thin
// cuticle and a pale free edge. Shading only, worked out for every pixel from where it is on the hand, so it is sharp on a
// mesh of any fineness and adds nothing to one.
//
//   const nails=addNails(mesh,{whorl})
//   nails.polish('#8c1c2e')
//
// Call it last, after the ridges, creases, tone and skin: it draws over them.

// Half the width round the curve and the length of each nail on a person's hand, in millimeters, thumb first. A finger that
// is thicker or thinner gets nails to match.
const SIZE=[[7.3,13.6],[5.6,11.4],[5.9,12.1],[5.5,11.4],[4.5,9.4]]
const vec=a=>new Vector3(...a)
// Some hands come with nails that are pieces of their own, lying on the finger. Those are found by that, and shaded where they are.
//   near: the points by a fingertip, from the last joint's middle: [i, along, out from it, across, up], in millimeters
function loose(geometry,near,wide){
  const p=geometry.attributes.position,ix=geometry.index,count=ix?ix.count:p.count,here=new Int32Array(p.count).fill(-1),spot=new Map(),up=[]
  // Points in the same place are one point, however often the file has them.
  for(const o of near){const k=[p.getX(o[0]),p.getY(o[0]),p.getZ(o[0])].map(Math.fround).join();let j=spot.get(k);if(j===undefined){spot.set(k,j=up.length);up.push(j)}here[o[0]]=j}
  const top=i=>{while(up[i]!==i)i=up[i]=up[up[i]];return i},open=new Set()
  for(let t=0;t<count;t+=3){
    const a=here[ix?ix.getX(t):t],b=here[ix?ix.getX(t+1):t+1],c=here[ix?ix.getX(t+2):t+2];if(a<0&&b<0&&c<0)continue
    const got=[a,b,c].filter(j=>j>=0)
    for(const j of got)up[top(j)]=top(got[0]);if(got.length<3)open.add(got[0])
  }
  // What goes on past the fingertip is the finger itself, or its neighbor.
  const body=new Set([...open].map(top)),parts=new Map();for(const o of near){const k=top(here[o[0]]);if(!body.has(k))parts.set(k,[...parts.get(k)??[],o])}
  return [...parts.values()].filter(a=>{const x=a.map(o=>o[3]),w=Math.max(...x)-Math.min(...x);return a.length>11&&w>.6*wide&&w<2.4*wide&&a.reduce((n,o)=>n+o[4],0)/a.length>.4*wide}).sort((a,b)=>b.length-a.length)[0]
}
const most=(a,k)=>a.sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(k*a.length))]
// Where each nail goes: how thick the finger is there, and where it ends.
export function placeNails(geometry,{pads,unitsPerMM}){
  const p=geometry.attributes.position,normal=geometry.attributes.normal,q=new Vector3(),v=new Vector3(),n=new Vector3()
  return pads.map(({digit,dip,axis,outward,R,under})=>{
    const [half,long]=SIZE[digit],at=vec(dip).divideScalar(unitsPerMM),run=vec(axis),up=vec(outward).negate(),side=new Vector3()
    let end=0,wide=0
    const each=f=>{for(let i=0;i<p.count;i++){q.fromBufferAttribute(p,i).divideScalar(unitsPerMM).sub(at);const a=q.dot(run);if(a<-20*R||a>60*R)continue;v.copy(q).addScaledVector(run,-a);f(a,v.length(),i)}}
    // A joint seldom lies in the middle of its finger, and it is the middle the nail goes round: where the skin is as far
    // off on one side as on the other, at two places along it. Only skin that faces the way it lies from there counts, as a
    // neighbor's does not.
    const across=(from,to)=>{const x=[],y=[];each((a,r,i)=>{const e=end-a;if(e>from*R&&e<to*R&&r<13*R&&(!normal||n.fromBufferAttribute(normal,i).dot(v)>.6*r)){x.push(v.dot(side));y.push(v.dot(up))}});
      // Only a stretch with skin all the way round says where its middle is.
      if(!(x.some((s,i)=>s>Math.abs(y[i]))&&x.some((s,i)=>-s>Math.abs(y[i]))&&y.some((s,i)=>s>Math.abs(x[i]))&&y.some((s,i)=>-s>Math.abs(x[i]))))return
      const [l,h,d,u]=[x,y].flatMap(c=>[most(c,.03),most(c,.97)]);return {wide:(h-l)/2,off:[(l+h)/2,(d+u)/2]}}
    for(let k=0;k<4;k++){
      up.addScaledVector(run,-up.dot(run)).normalize();side.copy(run).cross(up);end=0;each((a,r)=>{if(r<6*R)end=Math.max(end,a)})
      const tip=across(2,8),root=across(10,20);if(!tip)break
      wide=tip.wide;if(k===3)break
      const lean=root?[0,1].map(c=>(tip.off[c]-root.off[c])/(10*R)):[0,0]
      at.addScaledVector(side,tip.off[0]).addScaledVector(up,tip.off[1]);const hold=at.clone().addScaledVector(run,end-5*R)
      run.addScaledVector(side,Math.max(-.3,Math.min(.3,lean[0]))).addScaledVector(up,Math.max(-.3,Math.min(.3,lean[1]))).normalize();at.copy(hold).addScaledVector(run,5*R-end)
    }
    if(!wide)wide=7.7*R
    const near=[];each((a,r,i)=>{if(r<1.9*wide&&a>end-3.4*wide&&a<end+2*wide)near.push([i,a,r,v.dot(side),v.dot(up)])})
    const plate=loose(geometry,near,wide)
    if(plate){
      const turn=o=>Math.atan2(o[3],o[4]),mid=(most(plate.map(turn),.02)+most(plate.map(turn),.98))/2,hi=most(plate.map(o=>o[1]),.995),lo=most(plate.map(o=>o[1]),.005),around=most(plate.map(o=>Math.abs(turn(o)-mid)*o[2]),.99)
      const scale=(around+.2)/half;return {digit,own:plate.map(o=>o[0]),end:at.addScaledVector(run,hi+.2),axis:run,up:up.applyAxisAngle(run,mid),half,long:(hi-lo+.4)/scale,scale}
    }
    // A nail or a claw that has grown together with the finger already is one.
    if(under>1)return null
    const scale=Math.min(4,Math.max(.4,wide*.72/half));return {digit,own:null,end:at.addScaledVector(run,end-1.9*scale),axis:run,up,half,long,scale}
  }).filter(f=>f?.end.toArray().every(Number.isFinite))
}
const declare=count=>`#define NAILS ${count}
uniform vec3 nailEnd[NAILS],nailRun[NAILS],nailUp[NAILS],nailBed;uniform vec4 nailSize[NAILS],nailPolish;uniform vec2 nailOwn;uniform float nailGrowth;
// Across and along the nearest nail, how large it is in millimeters, which finger it is on, how much larger that is
// than a person's, and whether the mesh has it already.
vec2 nailAt=vec2(4.,-3.),nailBox=vec2(5.5,11.);float nailWho=1.,nailScale=1.,nailMade=0.;vec3 nailTint;
${LOOK}
void nailFind(vec3 at){
  float best=1.;
  for(int i=0;i<NAILS;i++){
    vec4 size=nailSize[i];vec3 o=(at-nailEnd[i])/size.w;float a=dot(o,nailRun[i]);vec3 c=o-a*nailRun[i];
    float r=length(c),off=max(max(a-5.,-a-size.y-14.),0.),far=(r+4.*off)/17.;
    if(far<best){best=far;nailAt=vec2(atan(dot(c,cross(nailRun[i],nailUp[i])),dot(c,nailUp[i]))*max(5.,r)/size.x,a/size.y+1.);nailBox=size.xy;nailWho=mod(size.z,10.);nailMade=step(9.5,size.z);nailScale=size.w;}
  }
}
`
const early=`#include <normal_fragment_maps>
nailFind(vSkinRest/ridgeMM);
#ifdef SKIN_BARE
  // A nail has no skin on it.
  skinBare*=mix(1.,nailMade>.5?1.-step(1.5,vRidgeCoverage):smoothstep(-.2,.12,nailRim(nailAt,nailBox)),nailGrowth);
#endif`
const late=`{
  vec3 wasColor=diffuseColor.rgb,wasNormal=normal;float wasRough=roughnessFactor;
  vec2 q=nailAt,size=nailBox;
  float d=nailRim(q,size),spread=fwidth(d),aa=clamp(spread,.13,.6),plate=1.-smoothstep(-aa,aa,d);
  // A nail that is a piece of its own is nail all over, and the skin about it none.
  if(nailMade>.5){plate=step(1.5,vRidgeCoverage);d=mix(max(d,.6),min(d,0.),plate);}
  float tip=smoothstep(.84,1.,q.y),root=1.-smoothstep(.1,.45,q.y),roll=max(d,0.);
  // Soft folds of skin roll up to the nail at its sides and root. The nail arches from side to side and stands off the skin
  // at its end. The step is given a few pixels to rise in: any steeper and its light breaks up into dots.
  float wide=max(.3,3.*spread),raised=1.-smoothstep(-wide,wide,d);
  // The folds are broad, and no two stretches of one stand equally high: an even one looks like a frame.
  float uneven=.8+.7*nailNoise(vec2(q.x*size.x*.45+nailWho*5.+nailOwn.x*17.,q.y*size.y*.38));
  float fold=(.24+.12*root)*uneven*(1.-tip)*exp(-roll*roll/(5.-2.*root))*(1.-raised),arch=raised*(.62*(1.-q.x*q.x)+.1*(1.-(q.y-.5)*(q.y-.5)*4.))*(1.-.55*tip);
  float unit=ridgeMM*vRidgeScale*nailScale,height=unit*(fold+arch)*(1.-nailMade);
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition),bx=cross(dy,normal),by=cross(normal,dx);
  float det=dot(dx,bx),px=max(length(dx),length(dy))/unit,near=1.-smoothstep(.05,.16,px);vec2 rise=vec2(dFdx(height),dFdy(height));
  vec2 mm=q*size,mx=dFdx(mm),my=dFdy(mm);
  if(d<9.&&nailGrowth>0.){
    vec3 plain=normalize(mix(normal,normalize(vNormal),plate));bool solid=abs(det)>1.e-10*unit*unit;normal=plain;
    if(solid){vec3 bent=near*(rise.x*bx+rise.y*by)/det;normal=normalize(plain-bent*min(1.,.8/max(1.e-4,length(bent))));}
    if(plate>0.){
      // Under a painted skin the bed goes by the paint.
      nailTint=nailBed.r<0.?diffuseColor.rgb*vec3(.72,.56,.56):nailBed;
      vec2 slope;float rough;vec3 bed=nailLook(diffuseColor.rgb,q,mm,nailWho,d,.905-.045*q.x*q.x,px,rough,slope);
      if(solid){vec3 g=unit*plate*(dot(slope,mx)*bx+dot(slope,my)*by)/det;normal=normalize(normal-g*min(1.,.4/max(1.e-4,length(g))));}
      diffuseColor.rgb=mix(diffuseColor.rgb,bed,plate);roughnessFactor=mix(roughnessFactor,rough,plate);
    }
    // Soft shade where skin meets nail, here and there more than elsewhere. Dark skin gathers pigment round the root.
    float dark=1.-smoothstep(.03,.16,dot(diffuseColor.rgb,vec3(.21,.72,.07)));
    diffuseColor.rgb*=mix(vec3(1.),vec3(1.,.93,.91),(1.-dark)*(1.-plate)*(1.-tip)*uneven*exp(-roll*roll/3.));
    diffuseColor.rgb*=1.-.5*dark*(1.-plate)*root*exp(-roll*roll/6.);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.82,.68,.64),(1.-tip)*min(1.,uneven)*exp(-pow((d+.05)/.3,2.)));
    diffuseColor.rgb*=1.-.4*tip*(1.-plate)*exp(-roll*roll/.3);
    #ifdef SKIN_DETAIL
      // The bed is lit through the finger, as the skin round it is. Polish stops that.
      float lit=max(skinOn,skinGrowth);skinOn=mix(skinOn,lit*(1.-.85*nailPolish.w*plate),nailGrowth);skinThick=mix(skinThick,.8*skinThick,plate*nailGrowth);
    #endif
    diffuseColor.rgb=mix(wasColor,diffuseColor.rgb,nailGrowth);normal=normalize(mix(wasNormal,normal,nailGrowth));roughnessFactor=mix(wasRough,roughnessFactor,nailGrowth);
  }
}
#include <lights_physical_fragment>`
//   polish: a color to paint them. shine: 0 dull, 1 as nails are, 2 buffed. color: that of the bed, worked out from the
//   skin when left out. seed: no two hands have quite the same nails.
export function addNails(mesh,{whorl,tone,polish=null,shine=1,color,seed=0}={}){
  const {geometry:g,material:m}=mesh,hand=whorl?.hand
  if(!hand?.pads)throw Error('Bind the ridges first, and pass what addRidges gave back as whorl')
  if(hand.part!=='hand')throw Error('Nails are for hands')
  if(!m?.isMeshStandardMaterial)throw Error('Use a mesh with a Standard or Physical material')
  const level=(name,v,most)=>{if(!(v>=0&&v<=most))throw RangeError(`nails: {${name}} must be 0 to ${most}`);return v}
  if(!Number.isInteger(seed)||seed<0)throw RangeError('seed is a whole number')
  const places=placeNails(g,hand),tint={value:new Color()},coat={value:new Vector4()},own={value:new Vector2(seed*.6180339887%1,level('shine',shine,2))},grown={value:1}
  const uniforms={nailEnd:{value:places.map(f=>f.end)},nailRun:{value:places.map(f=>f.axis)},nailUp:{value:places.map(f=>f.up)},nailSize:{value:places.map(f=>new Vector4(f.half,f.long,f.digit+(f.own?10:0),f.scale))},nailBed:tint,nailPolish:coat,nailOwn:own,nailGrowth:grown}
  const nails={places,skipped:places.length?null:'it has nails or claws of its own, grown into the mesh',
    // Paint them, or take it off again with null. much: 1 covers, less lets the nail show through.
    polish(next,much=1){if(next==null)coat.value.w=0;else{const c=new Color(next);coat.value.set(c.r,c.g,c.b,level('polish',much,1))}},
    get shine(){return own.value.y},set shine(v){own.value.y=level('shine',v,2)},
    get color(){return tint.value.r<0?null:'#'+tint.value.getHexString()},
    // The bed's color. Without one it follows the skin's.
    set color(v){if(v!=null)tint.value.set(v);else if(m.map)tint.value.setRGB(-1,-1,-1);else if(tone)tint.value.set(tone.nail);else tint.value.setRGB(...nailColor(m.color.toArray()).map(c=>Math.min(1,c)))},
    get growth(){return grown.value},set growth(v){grown.value=level('growth',v,1)},
    dispose(){if(g.attributes.ridgeCoverage===cover)mark(-2);if(m.onBeforeCompile===hook)m.onBeforeCompile=prev;if(m.customProgramCacheKey===cache)m.customProgramCacheKey=key;m.needsUpdate=true}
  }
  nails.color=color;nails.polish(polish)
  // Which points are nail, told in what the ridges never look at: a coverage of more than one is as good as one to them.
  const cover=g.attributes.ridgeCoverage,made=places.flatMap(f=>f.own??[]),mark=by=>{for(const i of made)cover.setW(i,cover.getW(i)+by);if(made.length)cover.needsUpdate=true}
  mark(2)
  const prev=m.onBeforeCompile,key=m.customProgramCacheKey,cache=()=>key.call(m)+'/whorl-nails-1-'+places.length
  function hook(s,r){
    prev.call(this,s,r);Object.assign(s.uniforms,uniforms)
    s.fragmentShader=declare(places.length)+s.fragmentShader.replace('#include <normal_fragment_maps>',early).replace('#include <lights_physical_fragment>',late)
  }
  if(places.length){m.onBeforeCompile=hook;m.customProgramCacheKey=cache;m.needsUpdate=true}
  return nails
}
