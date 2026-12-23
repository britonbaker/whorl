import {BufferAttribute,DataTexture,FloatType,Vector2,Vector3,Vector4,LinearFilter,LinearMipmapLinearFilter,NearestFilter,RepeatWrapping,RGBAFormat,ShaderChunk} from 'three'
import {fitHand,palmCoords,palmPoint} from './fit.js'
import {fromTips,detectHand,rigLandmarks,footLandmarks} from './landmarks.js'
import {grainTile} from './grain.js'
import {packPalm,palmTile,readLayer} from './pack.js'
import {printId,parsePrint,SPACINGS,spacingFor} from './print.js'
import {PARTS,partFor} from './parts.js'
import {span} from './pads.js'
export {fitHand,palmCoords,palmPoint,fromTips,detectHand,rigLandmarks,footLandmarks,readLayer,printId,parsePrint,SPACINGS,PARTS,partFor}

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
// One attribute for every chart. Weight UVs before interpolation so a
// triangle bordering an uncharted vertex fades in place.
function encode(attr,i,id,u,v,mask,rows){
  if(!mask)return attr.setXYZW(i,0,0,0,0)
  const palm=id===5
  // The palm chart runs on past its tile, up the fingers. The shader
  // reads the tile only inside it.
  const x=(id%3+(palm?u:clamp(u,.008,.992)))/3
  const y=(Math.floor(id/3)+(palm?v*560/640:clamp(v,.008,.992)))/rows
  attr.setXYZW(i,x*mask,y*mask,mask,(palm?-1:1)*mask)
}

function map(bytes,w,h){
  const t=new DataTexture(bytes,w,h)
  t.generateMipmaps=true
  t.minFilter=LinearMipmapLinearFilter
  t.magFilter=LinearFilter
  t.needsUpdate=true
  return t
}

function microMap(){
  const tile=grainTile(),g=new Float32Array(512*512),bytes=new Uint8Array(512*512*4)
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const band=(a,b)=>tile[((a*y+b*x)&511)*512+((a*x-b*y)&511)]
    g[y*512+x]=.65*band(1,0)+.26*band(2,1)+.09*band(5,3)
  }
  let dye=71921
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const i=y*512+x
    bytes[i*4]=128+.5*(g[512*y+((x+1)&511)]-g[512*y+((x-1)&511)])
    bytes[i*4+1]=128+.5*(g[((y+1)&511)*512+x]-g[((y-1)&511)*512+x])
    bytes[i*4+2]=g[i];bytes[i*4+3]=(dye=Math.imul(1664525,dye)+1013904223>>>0)>>>24
  }
  const t=map(bytes,512,512)
  t.wrapS=t.wrapT=RepeatWrapping
  return t
}

// All derivatives precede divergent branches. UVs stay on the bind mesh.
// Only the closest pixels sample a second periodic microstructure field.
const fragment=`
whorlRidgeDelta=vec3(0.);whorlFold=0.;whorlCrest=.5;
{
  bool palm=vRidge.w<0.;
  vec2 size=vec2(textureSize(ridgeAtlas,0));
  // Two charts can lie on one point: a digit's pad, and the palm, which
  // runs on up the fingers. Halfway along a finger one hands over to the
  // other, and there both are drawn.
  // vRidgeLink carries the palm's from every corner that has it, so one
  // triangle that leaves a digit's chart still reads the palm's whole.
  vec3 onPalm=vRidgeLink;
  vec2 uvD=vRidge.xy/max(vRidge.z,.0001);
  {
    // Over the end of a finger, where the chart's columns meet: go by the
    // flat coordinates centred there, which every triangle can cross.
    vec2 many=vec2(3.,size.y/size.x*3.*7./8.),in_=uvD*many,at=floor(in_),flat_=vRidgeLink.xy/max(vRidge.z,.0001);
    float near=palm||vRidgeLink.z>0.||dot(flat_,flat_)<1.e-12?0.:smoothstep(.7,.8,in_.y-at.y);
    if(near>0.)uvD=mix(uvD,(at+clamp(vec2(atan(flat_.x,flat_.y)/RIDGE_SPAN+.5,1.-length(flat_)),.002,.998))/many,near);
  }
  vec2 uvP=onPalm.xy/max(onPalm.z,.0001);
  vec2 sxD=dFdx(uvD)*size,syD=dFdy(uvD)*size,sxP=dFdx(uvP)*size,syP=dFdy(uvP)*size;
  vec2 uv=palm?uvP:uvD,sx=palm?sxP:sxD,sy=palm?syP:syD;
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  // How much surface one pixel covers. A digit's ridges fade by size on
  // screen, in millimetres: a small digit's tile is denser than a large
  // one's, so texels would fade a toe's print long before a finger's.
  // 8.25 is a finger tile's texels per millimetre. The pad still goes by
  // texels, which is what its layer relief is drawn in.
  float texelsP=max(length(sxP),length(syP))/ridgeScale;
  float footD=max(8.25*max(length(dx),length(dy))/(ridgeMM*vRidgeScale),.25*max(length(sxD),length(syD))/ridgeScale);
  float footprint=palm?texelsP:footD;
  // A triangle with corners on both the pad chart and a digit chart has
  // no chart of its own: its coordinates run from one tile to the other.
  // There the signed weight cancels where the plain weight does not.
  float whole=smoothstep(.9,.995,abs(vRidge.w)/max(vRidge.z,.0001));
  float area=smoothstep(0.,.8,vRidgeCoverage);
  roughnessFactor=mix(roughnessFactor,max(.52,roughnessFactor),area*ridgeFinish);
  // Stable material-space variation at three scales. Avoid screen noise.
  vec3 restMM=vSkinRest/ridgeMM;
  vec2 plane=restMM.xy+restMM.z*vec2(.57,-.78);
  float mottling=texture2D(ridgeCells,plane/3900.).a-.5;
  float vessels=texture2D(ridgeCells,(plane.yx+restMM.xz*.38)/740.).a-.5;
  float specks=texture2D(ridgeCells,(plane+restMM.yz*.32)/117.).a-.5;
  float warmth=.52*mottling+.29*vessels+.15*specks;
  float onD=palm?0.:vRidge.w*whole,onP=vRidgeLink.z*(1.-smoothstep(.005,.1,vRidgeAlone/max(vRidgeLink.z+vRidgeAlone,.0001)));
  // Pads are pinker than the hollow of the palm. Fingers are pads all along.
  float cushion=mix(smoothstep(.14,.9,abs(uvP.x*3.-2.5)*2.),.58,smoothstep(ridgeDigits.x,ridgeDigits.y,(uvP.y*size.y/size.x*3.-8./7.)*100.-10.));
  float flush=min(1.,1.5*max(0.,onD+onP))*(onD*.58+onP*cushion)/max(.001,onD+onP);
  diffuseColor.rgb*=1.+area*ridgeFinish*(vec3(.13,-.23,-.27)*warmth+
    vec3(.086,-.1,-.126)*flush+.079*specks+.055*vessels);
  roughnessFactor=clamp(roughnessFactor+area*ridgeFinish*(.071*specks+.038*mottling-.05*flush),.05,1.);
  float fadeD=1.-smoothstep(2.,5.,footD),fadeP=1.-smoothstep(3.,10.,texelsP);
  float fade=max(min(1.,2.5*onD)*fadeD,min(1.,2.5*onP)*fadeP);
  // Ridges start in the middle of each pad and spread until they meet.
  float swell=1.;
  if(ridgeGrowth<1.){
    float tileX=size.x/3.;
    vec2 at=uv*size/tileX;
    vec2 middle=palm?vec2(2.5,8./7.+.62):vec2(floor(at.x)+.5,floor(at.y*7./8.)*8./7.+.8);
    float away=length((at-middle)*(palm?vec2(1.):vec2(1.,.85)))/(palm?.95:.8)+.35*(mottling+vessels);
    swell=smoothstep(0.,.32,ridgeGrowth*1.5-away);
    fade*=swell;onD*=swell;onP*=swell;
  }
  if(fade>.001){
    // Ridges are never all one height. Broad patches stand a little taller
    // or lower, and the slim middle of a finger carries them lower than the
    // pad and the palm do.
    float patchy=clamp(1.+.5*mottling+.8*vessels,.45,1.35);
    // Ridges thin out toward a fold. On the palm the fold can come from
    // the layer slot; anywhere, from a layer that raised whorlValley. The
    // nearer the fold, the less of each ridge still stands: first its
    // flanks go, then its top, so a ridge narrows and sinks before it
    // ends. The skin's own variation shifts where, so neighbouring ridges
    // end at different places and not on one line. The edge of the printed
    // skin wears them down the same way.
    float uneven=1.1*vessels+.5*specks;
    float tile=size.x/3.;
    vec2 chart=(uvP*size-vec2(2.*tile,tile*8./7.))/tile,held=clamp(chart,.008,.992);
    float layer=palm?float(chart==clamp(chart,0.,1.)):0.;
    vec4 relief=textureGrad(ridgeAtlas,(held*tile+vec2(2.*tile,tile*8./7.))/size,sxP/size,syP/size);
    vec4 texel=textureGrad(ridgeAtlas,uvD,sxD/size,syD/size);
    float valley=max(relief.r*layer,clamp(whorlValley,0.,1.));
    float folded=clamp(1.3*valley+smoothstep(0.,.2,valley)*uneven,0.,1.);
    // Where both charts are, each ridge belongs to one of them.
    float ours=onP<=0.?1.:onD<=0.?0.:smoothstep(-.3,.3,onD-onP+1.4*vessels);
    // Two half covers make a whole one: neither chart's ridges wear thin there.
    float cover=min(1.,max(0.,onD)+max(0.,onP));
    float crest=.5;
    vec2 climb=vec2(0.);
    vec2 slope=vec2(0.);
    if(onD>0.){
      float row=fract(uvD.y*size.y/(tile*8./7.));
      float worn=whorlWorn(folded,cover,uneven);
      slope=(texel.ba*255.-128.)/127.;
      slope*=abs(slope)*.11;
      float stand=ours*whorlStand(worn,texel.r)*patchy*mix(.6,1.,smoothstep(.36,.6,row))*fadeD;
      slope*=stand;
      crest+=(texel.r-.5)*min(1.,stand);
      climb+=vec2(dot(slope,sxD),dot(slope,syD));
    }
    if(onP>0.){
      float worn=whorlWorn(folded,cover,uneven),share=1.-ours;
      // Palm ridges come from a coarse phase grid, so they stay sharp at
      // any zoom. The atlas tile holds only another layer's relief.
      vec2 cells=vec2(textureSize(ridgePalm,0))-1.;
      float k=ridgePalmBox.z*100./tile;
      vec2 p=clamp((chart*100.-vec2(50.,10.)-ridgePalmBox.xy)*ridgePalmBox.z,vec2(0.),cells-.001);
      ivec2 c=ivec2(p);
      vec2 f=p-vec2(c);
      vec4 q=texelFetch(ridgePalm,c,0);
      bool blend=q.x>3.14159265;
      vec3 r=blend?ridgePalmBlend(c,f,ivec2(cells)-1):ridgePalmCell(c,f);
      // Near a ridge ending, its own exact field (see findEndings).
      vec4 ends=texelFetch(ridgeEndAt,c,0);
      if(ends.x>.5){
        vec4 e=ridgeEnding(p,int(ends.x)-1,r);
        if(ends.y>.5)e+=ridgeEnding(p,int(ends.y)-1,r);
        if(ends.z>.5)e+=ridgeEnding(p,int(ends.z)-1,r);
        if(ends.w>.5)e+=ridgeEnding(p,int(ends.w)-1,r);
        if(e.a>0.)r+=e.rgb/max(1.,e.a);
      }
      // Fade before the ridges alias, and flatten them inside folds.
      vec2 turn=q.yz*k;
      float cycles=length(vec2(dot(turn,sxP),dot(turn,syP)))/6.2831853;
      float sharp=(1.-smoothstep(.2,.45,cycles))*fadeP*share*whorlStand(worn,r.x);
      // Skin that carries little weight has shallower ridges: the inner
      // arch of a sole, the outer base of a thumb. A part says where.
      vec2 rest=(chart*100.-vec2(50.,10.)-ridgeRest.xy)*ridgeRest.zw;
      sharp*=1.-ridgeEase*exp(-dot(rest,rest));
      // And they sink toward the wrist, not evenly.
      float high=chart.y*100.-10.;
      float low=1.-smoothstep(ridgeTaper.y,ridgeTaper.x,high+22.*(mottling+.6*vessels));
      sharp*=1.-low*(1.-clamp(ridgeTaper.z+.42*smoothstep(-.35,.5,vessels+.4*mottling),0.,1.));
      sharp*=patchy*mix(1.,.6,smoothstep(ridgeDigits.x,ridgeDigits.y,high));
      crest+=(r.x-.5)*min(1.,sharp);
      vec2 lean=ridgePalmHeight*sharp*r.yz*k;
      // Another layer's relief, which is not ours to wear down.
      vec2 drawn=(relief.ba*255.-128.)/127.;
      lean+=drawn*abs(drawn)*.11*layer*-min(0.,vRidge.w)*fadeP;
      climb+=vec2(dot(lean,sxP),dot(lean,syP));
    }
    float fine=1.-smoothstep(.14,.6,footprint);
    float grain=0.;
    if(fine>.001){
      float freq=(palm?16.:7.)/ridgeScale;
      vec3 micro=textureGrad(ridgeCells,uv*size*freq/512.,sx*freq/512.,sy*freq/512.).rgb;
      grain=fine*(micro.b-.53);
      vec2 speck=fade*fine*(micro.rg*255.-128.)/127.*freq*.0034*(.48+.52*crest);
      climb=climb*(1.+.52*grain)+vec2(dot(speck,sx),dot(speck,sy));
    }
    whorlFold=valley*fade;whorlCrest=crest;
    // A fold only flattens the ridges. Its colour belongs to the layer that
    // drew it: tinting it here made every crease read as a cut.
    // The outer skin lets light through, and a ridge is more of it: light
    // that comes back out through a ridge has gone further and lost more,
    // blue first and red last. So seen straight on a ridge is a little
    // darker and warmer than the furrow beside it. From the side the light
    // on its flanks says more. Even about the middle, so skin seen from too
    // far off for ridges keeps its color.
    float onto=clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.);
    diffuseColor.rgb*=(1.+fade*.11*grain)*exp(-ridgeThick*onto*onto*vec3(.14,.25,.35)*(crest-.5));
    roughnessFactor=clamp(roughnessFactor+.083*(.5-crest)+fade*.16*grain,.05,1.);
    // Ridged skin has no other fine relief. Pores or noise in the mesh's
    // own normal map would cut every ridge highlight into dashes, so ease
    // that detail out wherever the ridges themselves are drawn.
    normal=normalize(mix(normal,nonPerturbedNormal,ridgeSmooth*fade));
    vec3 bx=cross(dy,normal),by=cross(normal,dx);
    float det=dot(dx,bx);
    if(abs(det)>1.e-16){
      vec3 bare=normal;
      normal=normalize(normal-ridgeMM*vRidgeScale*(climb.x*bx+climb.y*by)/det);
      // Seen edge on, relief can turn a normal away from the viewer, and
      // the highlight there blows up into sparks. Turn it back.
      vec3 eye=normalize(vViewPosition);
      normal=normalize(normal+eye*max(0.,.08-dot(normal,eye)));
      // Kept for the diffuse light, which sees less of the ridges; see whorlDiffuse.
      whorlRidgeDelta=normal-bare;
    }
  }
}`

// Declared ahead of main. One palm grid cell gives the crest height, 0 to 1,
// and its gradient per cell. Near a ridge ending the four nearest cells are
// blended so the ridge tapers. See findTrouble in pads.js.
const declarations=`
#define RIDGE_SPAN ${span.toFixed(4)}
uniform sampler2D ridgeAtlas,ridgeCells;
uniform highp sampler2D ridgePalm;
uniform float ridgeMM,ridgeScale,ridgeFinish,ridgeSmooth;
uniform vec3 ridgePalmBox;
uniform vec4 ridgeRest;
uniform float ridgeEase,ridgeGrowth;
uniform vec3 ridgeTaper;
uniform highp sampler2D ridgeEndAt,ridgeEnds;
// Light enters skin and spreads under it, red furthest, for about a
// millimetre before it leaves: more than a ridge is wide. So the diffuse
// light sees the ridges only faintly and their furrows fill with warm
// light, while the gloss on top still follows every ridge. whorlDiffuse
// swaps the direct diffuse light for one lit by the normal with part of
// the ridges taken back out, per channel. Relief from other layers stays.
uniform float ridgeScatter,ridgeThick;
vec3 whorlRidgeDelta;
vec3 whorlDiffuse(vec3 irradiance,float dotNL,vec3 n,vec3 l,vec3 color){
  if(ridgeScatter<=0.||dot(whorlRidgeDelta,whorlRidgeDelta)<1.e-12)return irradiance;
  vec3 s=ridgeScatter*vec3(.85,.6,.45);
  vec3 nl=vec3(dot(normalize(n-s.r*whorlRidgeDelta),l),dot(normalize(n-s.g*whorlRidgeDelta),l),dot(normalize(n-s.b*whorlRidgeDelta),l));
  return max(irradiance+(clamp(nl,0.,1.)-dotNL)*color,0.);
}
const float ridgePalmHeight=.043;
uniform vec2 ridgeDigits;
// How worn the ridges are, 0 to 1, from the fold they cross and how much of
// their chart covers this skin; and how much of a ridge still stands there.
float whorlWorn(float folded,float cover,float uneven){
  float bare=1.-clamp(cover,0.,1.);
  bare=clamp(bare+smoothstep(0.,.3,bare)*.8*uneven,0.,1.);
  return 1.-(1.-folded)*(1.-max(bare,smoothstep(.12,0.,cover)));
}
float whorlStand(float worn,float crest){
  float wear=1.15*worn-.15;
  return (1.-smoothstep(.35,1.,worn))*smoothstep(wear-.12,wear+.12,crest);
}
vec3 ridgePalmCell(ivec2 c,vec2 f){
  vec4 q=texelFetch(ridgePalm,c,0);
  float phase=q.x+f.y*q.z+(q.y+f.y*q.w)*f.x;
  // The same crest shaping as the digit tiles: broad tops, narrow furrows.
  float c0=.5+.5*cos(phase),steep=1.+.37*(6.*c0*(1.-c0)-1.);
  return vec3(c0+.37*(c0*c0*(3.-2.*c0)-c0),-.5*steep*sin(phase)*vec2(q.y+f.y*q.w,q.z+q.w*f.x));
}
vec3 ridgePalmBlend(ivec2 c,vec2 f,ivec2 last){
  vec2 s=2.*abs(f-.5),w=.5*s*s*(3.-2.*s);
  ivec2 e=clamp(c+ivec2(f.x<.5?-1:1,f.y<.5?-1:1),ivec2(0),last)-c;
  vec3 a=ridgePalmCell(c,f),b=ridgePalmCell(c+ivec2(e.x,0),f-vec2(e.x,0));
  vec3 d=ridgePalmCell(c+ivec2(0,e.y),f-vec2(0,e.y)),g=ridgePalmCell(c+e,f-vec2(e));
  vec3 r=mix(mix(a,b,w.x),mix(d,g,w.x),w.y);
  r.yz+=6.*s*(1.-s)*vec2(e)*vec2(mix(b.x-a.x,g.x-d.x,w.y),mix(d.x-a.x,g.x-b.x,w.x));
  return r;
}
// One ridge ending's exact field at palm cell point p, as the change it
// makes to r (crest, gradient) and its weight. Same as endingAt in pads.js.
vec4 ridgeEnding(vec2 p,int n,vec3 r){
  vec4 t0=texelFetch(ridgeEnds,ivec2(0,n),0),t1=texelFetch(ridgeEnds,ivec2(1,n),0);
  float pitch=t0.w,eps=.15*pitch,phase=t0.x+dot(t0.yz,p),amp=1.,d=1e9;
  vec2 grad=t0.yz,gn=normalize(t0.yz);
  for(int i=0;i<2;i++){
    if(float(i)>=t1.z)break;
    vec4 q=texelFetch(ridgeEnds,ivec2(2+i,n),0);
    vec2 v=p-q.xy;
    float r2=dot(v,v);
    phase+=q.z*atan(v.y,v.x);
    grad+=q.z*vec2(-v.y,v.x)/(r2+eps*eps);
    d=min(d,sqrt(r2));
    if(q.w>.5){
      vec2 e=q.z*vec2(gn.y,-gn.x);
      float a=dot(v,e),b=(v.x*e.y-v.y*e.x)/(.3*pitch);
      amp*=1.-(1.-smoothstep(0.,.9*pitch,a))*smoothstep(-.5*pitch,-.1*pitch,a)*exp(-b*b);
    }
  }
  float w=1.-smoothstep(t1.x,t1.y,d);
  if(w<=0.)return vec4(0.);
  float c0=.5+.5*cos(phase),steep=1.+.37*(6.*c0*(1.-c0)-1.);
  float crest=c0+.37*(c0*c0*(3.-2.*c0)-c0),k=1.+1.5*(1.-amp);
  vec2 slope=-.5*steep*sin(phase)*grad*amp*k*pow(max(crest,1e-4),k-1.);
  return vec4(w*(vec3(amp*pow(max(crest,0.),k),slope)-r),w);
}
// For other layers on this material (docs/layers.md). How folded the skin
// is at this fragment, 0 to 1. A layer raises it in main, ahead of the
// ridge block, and the ridges that cross the fold flatten: on a finger
// joint, a toe, the palm, anywhere the prints are drawn.
#define WHORL_VALLEY 1
float whorlValley=0.;
// What the ridge block found, for a layer that colours the skin after it:
// how folded the skin is here, 0 to 1, whichever layer folded it, and how
// high on a ridge, 0 in a furrow to 1 on a crest (.5 where there are none).
#define WHORL_FOLD 1
float whorlFold=0.,whorlCrest=.5;
// How much of the palm slot's relief
// is drawn at this fragment, 0 to 1: coverage times the fade
// with distance. Takes derivatives, so call it outside any branch.
#define WHORL_PALM_SHARE 1
float whorlPalmShare(){
  vec2 uv=vRidge.xy/max(vRidge.z,.0001),size=vec2(textureSize(ridgeAtlas,0));
  float foot=max(length(dFdx(uv)*size),length(dFdy(uv)*size))/ridgeScale,tile=size.x/3.;
  vec2 chart=(uv*size-vec2(2.*tile,tile*8./7.))/tile;
  return vRidge.w<0.&&chart==clamp(chart,0.,1.)?-vRidge.w*smoothstep(.9,.995,-vRidge.w/max(vRidge.z,.0001))*(1.-smoothstep(3.,10.,foot)):0.;
}
`

const list=v=>v.isVector3?v.toArray():[...v]
const binds=new WeakMap()

// The learned landmark solver (the whorl-solve package), if it can be
// loaded here. A bare name is left for the runtime to resolve: Node and
// pages with an import map find it; elsewhere pass it as the solve option.
async function solver(){
  const name='whorl-solve'
  try{return (await import(/* @vite-ignore */ name)).solve}catch{return null}
}

// Bind once. Returns after the maps are grown; nothing runs per frame.
// With no landmarks and no recognised rig, the landmarks, the part and the
// side are solved from the mesh itself: pass whorl-solve's solve function
// as `solve`, or have the package where a bare import can find it.
export async function addRidges(mesh,{side,unitsPerMM=.001,landmarks,include,
  resolution=1,finish=.85,smooth=1,scatter=.6,thickness=1,print,patterns,ridgeSpacing,printSeed,palmLayer=null,part,solve}={}){
  const {geometry:g,material:m}=mesh
  // A print ID fills in whatever was not given outright.
  const named=print==null?{}:parsePrint(print)
  patterns??=named.patterns;ridgeSpacing??=named.ridgeSpacing??1;printSeed??=named.printSeed??0
  if(!g?.attributes.position||!m?.isMeshStandardMaterial||g.hasAttribute('ridgeChart')||g.hasAttribute('ridgeCoverage')||
    side!=null&&!['left','right'].includes(side)||![1,2].includes(resolution)||!Number.isFinite(finish)||finish<0||finish>1||!Number.isFinite(smooth)||smooth<0||smooth>1||!Number.isFinite(scatter)||scatter<0||scatter>1||!(thickness>=0&&thickness<=2))
    throw Error('Use an unbound Three.js mesh, Standard or Physical material and valid settings')
  readLayer(palmLayer,8)
  if(!g.attributes.normal)g.computeVertexNormals()
  let marks=null,solved=null
  if(landmarks)marks=landmarks.tips?fromTips(landmarks,side??'right'):landmarks.fingers?landmarks:
    landmarks.toes?footLandmarks(g,{...landmarks,include,unitsPerMM}):detectHand(g,side??'right',{...landmarks,include})
  else{
    // A rig's own joints are exact. Without one the solver finds them.
    let unnamed=null
    if(mesh.skeleton)try{marks=rigLandmarks(mesh,side??'right')}catch(e){unnamed=e}
    // A rig whose bone names say no side cannot tell a left hand from a
    // right one; the solver can, when it is there and no side was given.
    if(marks&&!marks.sided&&side==null){
      solve??=await solver()
      if(solve){
        solved=await solve(g,{unitsPerMM,include})
        side=solved.side;part??=solved.part
        marks=rigLandmarks(mesh,side)
      }
    }
    if(!marks){
      solve??=await solver()
      if(solve){
        solved=await solve(g,{unitsPerMM,include})
        const at=p=>new Vector3(...p),L=solved.landmarks
        marks={wrist:at(L.wrist),normal:at(L.normal),fingers:L.fingers.map(f=>f.map(at))}
        side??=solved.side;part??=solved.part
      }else if(unnamed)throw unnamed
      else marks=detectHand(g,side??'right',{include})
    }
  }
  side??='right'
  // Hand or foot: read it from the landmarks unless the caller says.
  part??=partFor(marks)
  const easy=PARTS[part]?.rest,sink=PARTS[part]?.taper,growth={value:1}
  const {samples,links,tips,skin,profile,digits,frame}=fitHand(g,marks,unitsPerMM,include,part)
  // A named spacing becomes a number here, so the print ID records it.
  ridgeSpacing=spacingFor(ridgeSpacing,Math.sqrt(profile.width*profile.palm))
  Object.assign(profile,{patterns,ridgeSpacing,printSeed})
  const worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
  let result
  try{
    result=await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=e=>reject(Error(e.message||'Could not load ridge worker'))
      worker.postMessage({side,profile,digits,resolution,palmLayer})
    })
  }finally{worker.terminate()}
  if(g.hasAttribute('ridgeChart')||mesh.geometry!==g||mesh.material!==m)throw Error('Mesh changed during fit')
  const {packed,palm,width,height,info}=result
  const atlas=map(packed,width,height),cells=microMap()
  const palmMap=new DataTexture(palm.data,palm.width,palm.height,RGBAFormat,FloatType)
  palmMap.minFilter=palmMap.magFilter=NearestFilter
  palmMap.needsUpdate=true
  const endAt=new DataTexture(palm.endAt,palm.width,palm.height,RGBAFormat,FloatType)
  const ends=new DataTexture(palm.ends,4,palm.ends.length/16,RGBAFormat,FloatType)
  for(const t of [endAt,ends]){t.minFilter=t.magFilter=NearestFilter;t.needsUpdate=true}
  const chart=new BufferAttribute(new Float32Array(g.attributes.position.count*4),4)
  const coverage=new BufferAttribute(new Float32Array(chart.count*4),4)
  const rest=g.attributes.position,rows=digits.length>5?3:2
  for(const [i,,,,weight] of skin)coverage.setXYZW(i,rest.getX(i),rest.getY(i),rest.getZ(i),weight)
  for(const [i,id,u,v,w] of samples)encode(chart,i,id,u,v,w,rows)
  // The palm chart where it runs under a finger's own.
  const link=new BufferAttribute(new Float32Array(chart.count*3),3)
  for(const [i,u,v,w] of links)link.setXYZ(i,(2+u)/3*w,(1+v*560/640)/rows*w,w)
  for(const [i,x,y] of tips)link.setXYZ(i,x,y,0)
  g.setAttribute('ridgeLink',link);g.setAttribute('ridgeChart',chart);g.setAttribute('ridgeCoverage',coverage)
  // Three.js keeps one program, and the uniforms compiled with it, per
  // key on each material. Count binds so a second bind on the same
  // material never inherits the first one's disposed textures, and read
  // the host's key when asked so its later changes still show through.
  const prev=m.onBeforeCompile,key=m.customProgramCacheKey
  const turn=(binds.get(m)??0)+1
  binds.set(m,turn)
  const cache=()=>key.call(m)+'/whorl-6/'+turn
  function hook(shader,renderer){
    prev.call(this,shader,renderer)
    Object.assign(shader.uniforms,{ridgeAtlas:{value:atlas},ridgeCells:{value:cells},ridgePalm:{value:palmMap},ridgeEndAt:{value:endAt},ridgeEnds:{value:ends},
      ridgeMM:{value:unitsPerMM},ridgeScale:{value:resolution},ridgeFinish:{value:finish},ridgeSmooth:{value:smooth},ridgeScatter:{value:scatter},ridgeThick:{value:thickness},ridgePalmBox:{value:new Vector3(...palm.box)},
      ridgeRest:{value:easy?new Vector4(easy.at[0],easy.at[1],1/easy.size[0],1/easy.size[1]):new Vector4(0,0,1,1)},ridgeEase:{value:easy?easy.ease:0},
      ridgeTaper:{value:sink?new Vector3(sink.from,sink.to,sink.keep):new Vector3(-100,-200,1)},ridgeGrowth:growth,
      ridgeDigits:{value:new Vector2(...PARTS[part].region.digits.slice(1))}})
    // A rigged file often keeps its scale in the skeleton and not in the mesh, so ask the skin itself how large it is drawn.
    const vary='varying vec3 vSkinRest,vRidgeLink; varying vec4 vRidge; varying float vRidgeCoverage,vRidgeScale,vRidgeAlone;\n'
    shader.vertexShader=vary+'attribute vec4 ridgeChart,ridgeCoverage; attribute vec3 ridgeLink;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvSkinRest=ridgeCoverage.xyz;vRidge=ridgeChart;vRidgeLink=ridgeLink+(ridgeChart.w<0.?ridgeChart.xyz:vec3(0.));vRidgeAlone=ridgeChart.w>0.&&ridgeLink.z<=0.?ridgeChart.w:0.;vRidgeCoverage=ridgeCoverage.w;\n#ifdef USE_SKINNING\n{mat3 s_=mat3(modelMatrix*skinMatrix);vRidgeScale=max(length(s_[0]),max(length(s_[1]),length(s_[2])));}\n#else\nvRidgeScale=length(modelMatrix[0].xyz);\n#endif\n')
    // The direct diffuse term, inlined so its light can see less of the
    // ridges. A host that inlined it already keeps its own changes.
    let text=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',ShaderChunk.lights_physical_pars_fragment)
    // What the light is multiplied by differs between Three.js versions (a
    // rougher diffuse since r187), so only the light itself is replaced.
    const diffuse='reflectedLight.directDiffuse += irradiance * '
    if(text.split(diffuse).length===2)text=text.replace(diffuse,
      'reflectedLight.directDiffuse += whorlDiffuse( irradiance, dotNL, geometryNormal, directLight.direction, directLight.color ) * ')
    shader.fragmentShader=vary+declarations+
      (text.includes('#include <lights_physical_fragment>')?
        text.replace('#include <lights_physical_fragment>',fragment+'\n#include <lights_physical_fragment>'):
        text.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+fragment))
  }
  m.onBeforeCompile=hook;m.customProgramCacheKey=cache;m.needsUpdate=true
  let disposed=false
  function dispose(){
    if(disposed)return
    disposed=true
    m.removeEventListener('dispose',dispose)
    if(m.onBeforeCompile===hook)m.onBeforeCompile=prev
    if(m.customProgramCacheKey===cache)m.customProgramCacheKey=key
    if(g.attributes.ridgeChart===chart){g.deleteAttribute('ridgeChart');g.deleteAttribute('ridgeLink');g.deleteAttribute('ridgeCoverage')}
    atlas.dispose();cells.dispose();palmMap.dispose();endAt.dispose();ends.dispose();m.needsUpdate=true
  }
  m.addEventListener('dispose',dispose)
  // Everything another layer needs to line up with this fit. Plain data.
  const hand={part,side,unitsPerMM,palm:frame,landmarks:{wrist:list(marks.wrist),normal:list(marks.normal),
    fingers:marks.fingers.map(f=>f.map(list)),secondThumb:!!marks.secondThumb},
    solved:solved?{confidence:solved.confidence}:null}
  // Replace the palm relief in place. Pass null to clear it. No regrow.
  function setPalmLayer(layer){
    if(disposed)throw Error('Ridges were disposed')
    packPalm(packed,width,layer)
    atlas.needsUpdate=true
  }
  return {contract:5,
    // How far the ridges have grown, 0 bare skin to 1 whole. Set it each
    // frame to show them rising; nothing is rebuilt.
    get growth(){return growth.value},
    set growth(v){if(!(v>=0&&v<=1))throw RangeError('growth must be between zero and one');growth.value=v},
    print:printId({printSeed,ridgeSpacing,patterns}),info,hand,palm:{size:palmTile(width).tile,x:[-50,50],y:[-10,90]},setPalmLayer,dispose}
}
