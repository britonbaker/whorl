import {BufferAttribute,DataTexture,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,ShaderChunk,Vector2,Vector4} from 'three'
import {describeHand} from './hand.js'
import {readBends} from './bend.js'
import {NET} from './net.js'
import {random,seedOf} from './seed.js'
export {seedOf}

// The slow work, off the main thread.
async function inWorker(job){
  const worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
  try{
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=e=>reject(Error(e.message||'Could not load skin worker'))
      worker.postMessage(job)
    })
  }finally{worker.terminate()}
}

const declarations=`
#define SKIN_BARE 1
// 0 to 1: how much of the fine skin shows here. Lower it for nails and the like.
float skinBare=1.;
uniform sampler2D skinNet;uniform float skinMM;uniform vec2 skinShift;uniform vec4 skinDeep;uniform float skinInk,skinFold;
// x how old past youth, y how dry (below zero is oily), z freckles, w age spots.
uniform vec4 skinLook;
// x veins, y patches without pigment, z redness, w how dark the pores are.
uniform vec4 skinMarks;uniform float skinShine;
float skinSoft(vec2 p){vec2 i=floor(p),f=p-i;f*=f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(12.99,78.23)),dot(i+vec2(1.,0.),vec2(12.99,78.23)),dot(i+vec2(0.,1.),vec2(12.99,78.23)),dot(i+1.,vec2(12.99,78.23))))*43758.55);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
varying vec4 vSkinChart;varying vec4 vSkinField;varying float vSkinScale;varying vec4 vSkinJoint;varying float vSkinBend;
vec3 skinDelta=vec3(0.);
// Spots of pigment about "cell" mm apart at their thickest. How dark, 0 to 1.
// Each has a soft, uneven edge and is mottled inside.
// rough: two sizes of noise, worked out once for all of them.
float skinSpots(vec2 p,float cell,float share,vec2 size,vec2 rough){
  p/=cell;vec2 i=floor(p-.5);float most=0.;
  for(int k=0;k<4;k++){vec2 c=i+vec2(k&1,k>>1);vec3 h=fract(c.xyx*vec3(.1031,.1030,.0973));h+=dot(h,h.yxz+33.33);h=fract((h.xxy+h.yzz)*h.zyx);
    if(fract(h.x*7.13+h.z*3.7)<share){float rad=mix(size.x,size.y,h.z*h.z)/cell,d=length((p-c-.5-.5*(h.xy-.5))*(1.+.35*(h.yx-.5)))/rad+.75*rough.x+.4*rough.y;
      most=max(most,(.25+.75*h.y*h.y)*(1.-smoothstep(.25,1.15,d)));}}
  return most*(1.+.5*rough.y);
}
// Light spreads under the skin for further than a fine line is wide, so the
// matte light hardly sees the lines, while the shine on top follows them.
vec3 skinDiffuse(vec3 irradiance,float dotNL,vec3 n,vec3 l,vec3 color){
  if(dot(skinDelta,skinDelta)<1.e-12)return irradiance;
  vec3 s=vec3(.6,.42,.32);
  return max(irradiance+(clamp(vec3(dot(normalize(n-s.r*skinDelta),l),dot(normalize(n-s.g*skinDelta),l),dot(normalize(n-s.b*skinDelta),l)),0.,1.)-dotNL)*color,0.);
}
// The folds over a joint that has been closed ten thousand times a year:
// arcs either side of it that bow outward and draw together at the sides,
// round a nearly smooth oval. at: along the finger and across it, mm.
// Gives the slope over that place and the depth, in mm.
vec3 skinFolds(vec2 at,float kind,float who,float n1,float n2,float foot){
  float tip=step(1.5,kind),gap=mix(1.55,1.25,tip),inner=mix(1.9,.5,tip),wide=mix(2.1,3.4,tip);
  vec2 p=at+vec2(.9*n1,1.4*n2);
  vec2 q=vec2(p.x,p.y/wide);float rho=max(.001,length(q));vec2 way=vec2(q.x,q.y/wide)/rho;
  float f=(rho-inner)/gap+.55*n2,i=floor(f);
  float id=i+(p.x>0.?17.:0.)+31.*kind,r=fract(sin(id*12.9898+who*7.233)*43758.5453),off=(f-i-.5-.3*(r-.5))*gap;
  // Strongest straight above and below the oval, gone by its sides, fewer and finer further out.
  float on=smoothstep(.25,.85,abs(q.x)/rho)*step(0.,i)*(1.-smoothstep(mix(3.2,1.6,tip),mix(5.4,3.4,tip),f))*(.35+.65*r)*(.75+1.2*n1);
  float w=mix(.3,.2,tip)+.12*r+.5*foot,g=exp(-off*off/(w*w));
  float deep=mix(.14,.06,tip)*max(0.,on)*.3/w;
  return vec3(deep*2.*off/(w*w)*g*way,deep*g);
}
// How deep the lines go, from the four kinds the net holds.
float skinCut(vec4 t,vec4 k){return dot(t,k);}
vec4 skinHere=vec4(0.);
// Slope of the skin over the screen for one sheet, and in z the depth of line.
// The same for the wide folds, which are smooth enough for three looks.
vec2 skinSlack(vec2 at,vec2 dx,vec2 dy,float foot,vec2 k){
  const float L=${NET.mm.toFixed(2)};float e=max(.05,.6*foot),lod=log2(max(1.,max(length(dx),length(dy))*${(1024/NET.mm).toFixed(1)}));
  float h=dot(textureLod(skinNet,at/L,lod).rg,k);
  vec2 s=-vec2(dot(textureLod(skinNet,(at+vec2(e,0.))/L,lod).rg,k)-h,dot(textureLod(skinNet,(at+vec2(0.,e))/L,lod).rg,k)-h)/e;
  return vec2(dot(s,dx),dot(s,dy));
}
vec3 skinSheet(vec2 at,vec2 dx,vec2 dy,float foot,vec4 k){
  const float L=${NET.mm.toFixed(2)};
  float e=max(.05,.6*foot);
  vec4 o=textureGrad(skinNet,at/L,dx/L,dy/L);
  skinHere=o;
  float h=dot(o.rgb,k.rgb),u=skinCut(textureGrad(skinNet,(at+vec2(e,0.))/L,dx/L,dy/L),k)-skinCut(textureGrad(skinNet,(at-vec2(e,0.))/L,dx/L,dy/L),k),v=skinCut(textureGrad(skinNet,(at+vec2(0.,e))/L,dx/L,dy/L),k)-skinCut(textureGrad(skinNet,(at-vec2(0.,e))/L,dx/L,dy/L),k);
  vec2 s=-.5*vec2(u,v)/e;
  return vec3(dot(s,dx),dot(s,dy),h);
}
`
const fragment=`{
  vec2 ax=dFdx(vSkinChart.xy),ay=dFdy(vSkinChart.xy),bx_=dFdx(vSkinChart.zw),by_=dFdy(vSkinChart.zw);
  vec2 jp=vSkinJoint.xy,jx=dFdx(jp),jy=dFdy(jp);
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  float foot=max(length(dx),length(dy))/(skinMM*vSkinScale);
  float bare=clamp(skinBare,0.,1.)*1.;
  #ifdef WHORL_VALLEY
    // Fine skin starts where the ridges wear thin.
    bare*=1.-smoothstep(.08,.55,vRidgeDigit+vRidgeLink.z);
  #endif
  // Relief fades out before it is too small to draw. Color does not.
  float cover=bare;bare*=1.-smoothstep(.5,1.6,foot);
  if(cover>.002){
    float old=skinLook.x,dry=max(0.,skinLook.y),oily=max(0.,-skinLook.y),big=vSkinField.y*(1.-vSkinField.z);
    float pale=smoothstep(.06,.4,dot(diffuseColor.rgb,vec3(.21,.72,.07)));
    // The two sheets meet on the sides of the hand, along a ragged line.
    float wander=skinSoft(vSkinChart.xy/7.)-.5,uneven=skinSoft(vSkinChart.xy/11.+40.),t=smoothstep(.47,.53,vSkinField.x+.25*wander);
    vec3 r=vec3(0.),fold=vec3(0.);
    if(bare>.002){
      // Softer from further off, and in pale skin, which light passes through more.
      vec4 k=skinDeep*(1.-.15*smoothstep(.035,.13,foot))*(1.-.22*pale);
      // Fingers are nearly smooth but for fine lines across. The big knuckles are blocky, and deep all over.
      k*=mix(vec4(1.),vec4(.62,.3,.9,.8),vSkinField.z)*mix(vec4(1.),vec4(1.25,1.25,1.,1.),vSkinField.y*vSkinField.z)*(1.+vec4(1.1,1.35,0.,.2)*big);
      // Skin drawn tight over a bent joint loses most of its lines.
      float tight=smoothstep(.08,.6,vSkinBend)*vSkinField.y*vSkinJoint.w;k*=1.-.72*tight;
      // Nowhere is it equally strong for long.
      k*=vec4(.6+.8*uneven,.55+.9*skinSoft(vSkinChart.xy/8.+9.),1.,1.);
      if(t<1.)r+=(1.-t)*skinSheet(vSkinChart.xy+skinShift,ax,ay,foot,k);
      if(t>0.)r+=t*skinSheet(vSkinChart.zw+skinShift.yx+17.,bx_,by_,foot,k);
      // Slack: with age the skin gathers in soft folds a few millimetres apart, over everything finer.
      // They are shape alone. Only the fine lines are darker inside.
      if(old>.01){float slack=.17*old*(1.-.7*tight)*(.4+1.2*uneven)*(1.-.15*vSkinField.z);vec2 wide=slack*vec2(1.,.5);const float S=.21;
        if(t<1.)r.xy+=(1.-t)*skinSlack((vSkinChart.xy+3.)*S,ax*S,ay*S,max(foot*S,.09),wide);
        if(t>0.)r.xy+=t*skinSlack((vSkinChart.zw+3.)*S,bx_*S,by_*S,max(foot*S,.09),wide);}
      if(vSkinJoint.w>.01&&vSkinField.y>.01){
        float who=floor(vSkinJoint.z/4.+.01),kind=floor(vSkinJoint.z-4.*who+.5);
        if(kind>.5){vec3 f=skinFolds(jp,kind,who,wander,skinSoft(jp/2.3+7.*who)-.5,foot)*smoothstep(0.,1.,vSkinJoint.w)*smoothstep(0.,.5,vSkinField.y)*skinFold*(1.-.88*smoothstep(.05,.85,vSkinBend));
        fold=bare*vec3(dot(f.xy,jx),dot(f.xy,jy),.35*f.z);}
      }
      r*=bare;
    }
    // Color, from the deepest up: blood, veins, pigment, then the dry outer skin.
    vec3 shift=vec3(0.);
    float back=(1.-smoothstep(.3,.46,vSkinField.x)),cloud=vSkinField.w-.5;
    shift+=skinMarks.z*pale*(1.35*vSkinField.y+1.1*cloud+.25*(uneven-.5))*vec3(.01,-.13,-.11);
    if(skinMarks.x>.01){
      // The net again, turned along the hand and drawn very large, makes a fair web of veins.
      float v=textureLod(skinNet,(vSkinChart.yx+vec2(210.,65.)+skinShift)/${(NET.mm*24).toFixed(1)},1.2).r;
      v=smoothstep(.12,.62,v)*(1.-vSkinField.z)*(1.-.8*vSkinField.y)*back*(.35+uneven);
      shift-=skinMarks.x*v*mix(vec3(.16,.13,.1),vec3(.24,.11,.02),pale);
    }
    float patches=0.;vec2 rough=vec2(0.);
    // Turned, so no edge follows the grid under the noise.
    if(skinMarks.y+skinLook.z+skinLook.w>.01)rough=vec2(skinSoft(mat2(.8,.6,-.6,.8)*vSkinChart.xy/.8),skinSoft(mat2(.6,.8,-.8,.6)*vSkinChart.xy/.24+31.))-.5;
    if(skinMarks.y>.01){
      // Patches with no pigment, often over the joints first.
vec2 q=mat2(.8,.6,-.6,.8)*vSkinChart.xy;
      float w=vSkinField.w+.16*vSkinField.y+.07*(skinSoft(q/3.1)-.5)+.05*(skinSoft(q.yx/1.2+5.)-.5),edge=mix(.86,.36,skinMarks.y);patches=smoothstep(edge-.016,edge+.016,w);
      // Near its edge a patch keeps dots of color, and has already lost some outside it.
      float rim=1.-smoothstep(.0,.1+.22*skinMarks.y,abs(w-edge));
      if(rim>.01){vec2 at=vSkinChart.xy+skinShift;
        if(w<edge+.03)patches=max(patches,smoothstep(.06,.5,skinSpots(at+190.,2.3,.5*rim,vec2(.5,1.5),rough)));
        if(w>edge-.03)patches*=1.-smoothstep(.06,.5,skinSpots(at+90.,2.6,.85*rim,vec2(.6,2.),rough));}
    }
    if(skinLook.z>.01){float f=skinSpots(vSkinChart.xy+skinShift,2.6,skinLook.z*(.35+.9*uneven),vec2(.4,1.15),.8*rough)*back;shift-=f*(.35+.65*skinLook.z)*mix(vec3(.3,.36,.4),vec3(.22,.5,.72),pale);}
    if(skinLook.w>.01){
      // Age spots crowd together in some places and leave others clear. The lines cut through them.
      float crowd=smoothstep(.3,.75,.6*uneven+.4*skinSoft(vSkinChart.yx/19.+3.)),f=skinSpots(vSkinChart.xy+skinShift+300.,5.6,skinLook.w*(.4+1.1*crowd),vec2(.7,3.6),rough)*back;
      f*=1.-.45*bare*smoothstep(.15,.7,max(skinHere.r,skinHere.g));
      shift-=f*(.45+.75*skinLook.w)*mix(vec3(.4,.48,.52),vec3(.34,.62,.8),pale);
    }
    vec3 base=diffuseColor.rgb;
    diffuseColor.rgb*=exp(cover*shift);
    if(patches>0.)diffuseColor.rgb=mix(diffuseColor.rgb,max(base,mix(base,mix(vec3(.6,.34,.25),vec3(.78,.49,.39),pale),.85)*(1.+vec3(.1,.35,.4)*cloud-vec3(0.,.12,.1)*(uneven+vSkinField.y-.4))),cover*patches);
    float inkPale=max(pale,patches),pore=smoothstep(.62,.95,skinHere.b)*bare;
    // Dry skin lifts in small pale flakes on the faces between its lines.
    float chalk=dry*bare*smoothstep(.35,.85,uneven)*smoothstep(.46,.3,skinHere.a);
    diffuseColor.rgb*=exp(-skinInk*(r.z+fold.z)*mix(vec3(.95,1.15,1.2),vec3(.1,.24,.24),inkPale)-skinMarks.w*pore*mix(vec3(.2,.24,.25),vec3(.05,.1,.11),inkPale));
    diffuseColor.rgb+=(.22*chalk+.03*dry*cover)*(vec3(.62,.58,.55)-diffuseColor.rgb)*step(diffuseColor.r,.62);
    // Shine: oily or thin old skin is glossier, dry skin is matte, and no two faces between the lines are quite alike.
    // Seen edge on, a single face is hidden by the ones beside it: no flecks there, and a softer shine.
    float lost=smoothstep(.08,.7,foot),facing=smoothstep(.25,.9,dot(normal,normalize(vViewPosition)));
    roughnessFactor=clamp(roughnessFactor+cover*(.08+.1*(1.-facing)-.3*skinShine+.12*dry-.17*oily-.05*old+.05*lost+.07*(uneven-.5))+bare*facing*(.9*max(0.,skinHere.a-.5)-1.7*max(0.,.47-skinHere.a)*(1.-.6*dry)+.1*skinHere.b),.3,1.);
    vec3 bx=cross(dy,normal),by=cross(normal,dx);float det=dot(dx,bx);
    if(abs(det)>1.e-16){
      vec3 eye=normalize(vViewPosition),bent=skinMM*vSkinScale*(fold.x*bx+fold.y*by)/det;
      // Folds are wide enough to shade in full. Only the fine lines go into the soft light.
      normal=normalize(normal-bent*min(1.,.7/max(1.e-4,length(bent))));
      vec3 was=normal;bent=(.3+.7*facing)*skinMM*vSkinScale*(r.x*bx+r.y*by)/det;
      normal=normalize(normal-bent*min(1.,.7/max(1.e-4,length(bent))));
      normal=normalize(normal+eye*max(0.,.08-dot(normal,eye)));
      #ifdef WHORL_RIDGE_DELTA
        whorlRidgeDelta+=normal-was;
      #else
        skinDelta=normal-was;
      #endif
    }
  }
}
#include <lights_physical_fragment>`

const nets=new Map()
// One net per seed, shared by every hand that asks for it.
async function netFor(seed){
  const id=seedOf(seed)
  let e=nets.get(id)
  if(!e){
    e={users:0};nets.set(id,e)
    e.made=inWorker({net:seed}).then(({bytes,size})=>{const t=new DataTexture(bytes,size,size);t.wrapS=t.wrapT=RepeatWrapping;t.generateMipmaps=true;t.minFilter=LinearMipmapLinearFilter;t.magFilter=LinearFilter;t.anisotropy=4;t.needsUpdate=true;return t})
  }
  e.users++
  const done=()=>{if(!--e.users){nets.delete(id);e.made.then(t=>t.dispose(),()=>{})}}
  try{return {t:await e.made,done}}catch(err){done();throw err}
}

// Add the fine skin to a hand. Bind it last: after ridges, creases and tone.
//
//   await addSkin(mesh,{whorl})                          with whorl-three
//   await addSkin(mesh,{side,unitsPerMM,landmarks})      on its own
//
// seed: a whole number up to 2^53, or a string. It varies everything below a little.
// depth      0 to 2, how strong the relief is
// age        0 a child, .35 a young adult, 1 very old. Lines, slack folds, age spots.
// dryness    0 oily, .35 ordinary, 1 dry and chalky
// freckles   0 to 1
// spots      0 to 1, age spots. Follows age unless given.
// pores      0 to 1, how dark they are
// shine      0 to 1
// veins      0 to 1, their color only
// redness    0 to 1, over the knuckles and in patches
// patches    0 to 1, skin without pigment, as in vitiligo
// Each can be changed at any time: skin.age=.8, or skin.set({age:.8,dryness:.6}).
// Only the spacing of the lines stays as it was when bound.
function checkLook(o){for(const k in o)if(!(k==='spots'&&o[k]==null)&&!(o[k]>=0&&o[k]<=1))throw RangeError(k+' must be between zero and one')}

// Call update() after posing: skin over a bent joint is drawn smooth.
export async function addSkin(mesh,{whorl,seed=0,depth=1,age=.35,dryness=.35,freckles=0,spots=null,pores=.5,shine=.5,veins=.3,redness=.5,patches=0,side,unitsPerMM,landmarks,include}={}){
  const {geometry:g,material:m}=mesh
  if(!g?.attributes.position||!m?.isMeshStandardMaterial||g.hasAttribute('skinChart'))throw Error('Use a Three.js mesh with a Standard or Physical material that has no skin yet')
  if(!(depth>=0&&depth<=2))throw RangeError('depth must be between zero and two')
  const look={age,dryness,freckles,spots,pores,shine,veins,redness,patches};checkLook(look)
  const hand=whorl?.hand??describeHand(mesh,{side,unitsPerMM,landmarks,include}),rnd=random(seedOf(seed)^0x51ab)
  const rest=g.attributes.position,position=new Float32Array(3*rest.count);for(let i=0;i<rest.count;i++){position[3*i]=rest.getX(i);position[3*i+1]=rest.getY(i);position[3*i+2]=rest.getZ(i)}
  if(!g.attributes.normal)g.computeVertexNormals()
  const lay=inWorker({skin:{position,index:g.index?Uint32Array.from(g.index.array):null},hand,seed:seedOf(seed)&65535,age:look.age}),net=await netFor(seed)
  let laid;try{laid=await lay;if(g.hasAttribute('skinChart')||mesh.geometry!==g||mesh.material!==m)throw Error('Mesh changed during fit')}catch(e){net.done();throw e}
  const {chart,field,knuckles,area}=laid,A=new BufferAttribute(chart,4),B=new BufferAttribute(field,4)
  g.setAttribute('skinChart',A);g.setAttribute('skinField',B)
  // Depths in millimetres: lines across, slanting lines, finest lines, pores.
  const deep={value:new Vector4()},ink={value:0},fold={value:1},J=knuckles.length,joints=knuckles.flatMap((j,i)=>[new Vector4(...j.at,j.kind+4*i),new Vector4(...j.run,0),new Vector4(...j.side,0)]),read=readBends(mesh,hand,knuckles),shift={value:new Vector2(rnd()*NET.mm,rnd()*NET.mm)}
  // What this seed makes of the settings: the same ones never give two people the same skin.
  const own=[0,0,0,0,0,0].map(()=>rnd()-.5),skinLook={value:new Vector4()},skinMarks={value:new Vector4()},skinShine={value:0},ease=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
  const spotted=()=>look.spots??Math.min(1,ease(.55,1,Math.min(1,Math.max(0,look.age+.08*own[0])))*(.7+.6*(own[3]+.5)))
  function dress(){
    const a=Math.min(1,Math.max(0,look.age+.08*own[0])),old=ease(.35,1,a),young=1-ease(0,.35,a),dry=(look.dryness+.14*own[1]-.35)/(look.dryness<.35?.35:.65),k=depth*(1-.5*young)
    deep.value.set(.044*(1+.5*old+.8*Math.max(0,dry)),.029*(1+.1*old+.8*Math.max(0,dry)),.024*(1+.6*Math.max(0,dry))*(1-.3*old),.04*(1+.25*Math.max(0,-dry))).multiplyScalar(k)
    ink.value=9*(1-.2*old)*(1+.5*Math.max(0,dry));fold.value=k*(1+.55*old)
    skinLook.value.set(old,Math.min(1,Math.max(-1,dry)),Math.min(1,look.freckles&&look.freckles*(1+.3*own[2])),spotted())
    skinMarks.value.set(Math.min(1,look.veins*(1+.5*old)*(1+.4*own[4])),look.patches,2*look.redness*(.8+.8*own[5]),2*look.pores);skinShine.value=look.shine-.5
  }
  const set=d=>{if(!(d>=0&&d<=2))throw RangeError('depth must be between zero and two');depth=d;dress()}
  set(depth)
  const prev=m.onBeforeCompile,key=m.customProgramCacheKey,cache=()=>key.call(m)+'/whorl-skin-6/'+J
  function hook(s,r){
    prev.call(this,s,r)
    Object.assign(s.uniforms,{skinNet:{value:net.t},skinMM:{value:hand.unitsPerMM},skinShift:shift,skinDeep:deep,skinInk:ink,skinFold:fold,skinJoints:{value:joints},skinLook,skinMarks,skinShine})
    s.vertexShader='uniform float skinMM;uniform vec4 skinJoints['+3*J+'];varying vec4 vSkinJoint;varying float vSkinBend;attribute vec4 skinChart;attribute vec4 skinField;varying vec4 vSkinChart;varying vec4 vSkinField;varying float vSkinScale;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vSkinChart=skinChart;vSkinField=vec4(skinField.xyz,skinField.w<1.?skinField.w:.5);
{vSkinJoint=vec4(0.);vSkinBend=0.;float near_=1.e9,next_=1.e9;for(int i=0;i<${J};i++){vec3 d_=position/skinMM-skinJoints[3*i].xyz;float l_=dot(d_,d_);if(l_<near_){next_=near_;near_=l_;vSkinJoint=vec4(dot(d_,skinJoints[3*i+1].xyz),dot(d_,skinJoints[3*i+2].xyz),skinJoints[3*i].w,0.);vSkinBend=skinJoints[3*i+1].w;}else next_=min(next_,l_);}
// Halfway between two joints neither has folds, so one never stops against the other.
vSkinJoint.w=clamp((sqrt(next_)-sqrt(near_))/4.,0.,1.);}
#ifdef USE_SKINNING
{mat3 s_=mat3(modelMatrix*skinMatrix);vSkinScale=max(length(s_[0]),max(length(s_[1]),length(s_[2])));}
#else
vSkinScale=length(modelMatrix[0].xyz);
#endif
`)
    let text=s.fragmentShader.replace('#include <lights_physical_pars_fragment>',ShaderChunk.lights_physical_pars_fragment)
    const light='reflectedLight.directDiffuse += irradiance * '
    if(text.split(light).length===2)text=text.replace(light,'reflectedLight.directDiffuse += skinDiffuse( irradiance, dotNL, geometryNormal, directLight.direction, directLight.color ) * ')
    s.fragmentShader=declarations+text.replace('#include <lights_physical_fragment>',()=>fragment)
  }
  m.onBeforeCompile=hook;m.customProgramCacheKey=cache;m.needsUpdate=true
  const update=()=>read().forEach((b,i)=>joints[3*i+1].w=b)
  update()
  const skin={
    hand,area,update,
    // How far each joint has closed, 0 to 1.
    get bends(){return joints.filter((_,i)=>i%3===1).map(v=>v.w)},
    get look(){return {...look,spots:spotted()}},
    set(o){const next={...look};for(const k in o){if(k==='depth')continue;if(!(k in look))throw Error('No setting called '+k);next[k]=o[k]}checkLook(next);Object.assign(look,next);if('depth' in o)set(o.depth);else dress()},
    get depth(){return depth},set depth(v){set(v)},
    dispose(){
      if(g.attributes.skinChart===A){g.deleteAttribute('skinChart');g.deleteAttribute('skinField')}
      if(m.onBeforeCompile===hook)m.onBeforeCompile=prev
      if(m.customProgramCacheKey===cache)m.customProgramCacheKey=key
      net.done();m.needsUpdate=true
    }
  }
  for(const k in look)Object.defineProperty(skin,k,{enumerable:true,get:()=>skin.look[k],set:v=>skin.set({[k]:v})})
  return skin
}
