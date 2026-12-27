import {BufferAttribute,DataTexture,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,ShaderChunk,Vector2,Vector3,Vector4} from 'three'
import {describeHand} from './hand.js'
import {readBends} from './bend.js'
import {NET,growNet} from './net.js'
import {layChart} from './chart.js'
import {random,seedOf} from './seed.js'
export {seedOf}

// The slow work, off the main thread. Where a page allows no worker it is done
// here instead: the page waits a second, but the hand still gets its skin.
async function work(job){
  try{return await inWorker(job)}
  catch(e){if(e.fit)throw e;return job.net!==undefined?growNet(job.net):layChart(job.skin,job.hand,job)}
}
async function inWorker(job){
  const worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
  try{
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(Object.assign(Error(data.error),{fit:true})):resolve(data)
      worker.onerror=e=>reject(Error(e.message||'Could not load skin worker'))
      worker.postMessage(job)
    })
  }finally{worker.terminate()}
}

const declarations=`
#define SKIN_BARE 1
// Missing chart attributes read zero until the optional skin worker is ready.
#define SKIN_PALM_EDGE (dot(vSkinChart,vSkinChart)>1.e-8?smoothstep(.12,.72,vSkinField.x):1.)
// 0 to 1: how much of the fine skin shows here. Lower it for nails and the like.
float skinBare=1.;
uniform sampler2D skinNet;uniform float skinMM;uniform vec2 skinShift;uniform vec4 skinDeep;uniform float skinInk,skinFold,skinGrowth;
// x how old past youth, y how dry (below zero is oily), z freckles, w age spots.
uniform vec4 skinLook;
// x veins, y patches without pigment, z redness, w how dark the pores are.
uniform vec4 skinMarks;
// How this person's color differs: x redder joints, y yellower between, z how blotchy, w a number of their own.
uniform vec4 skinOwn;uniform float skinShine,skinGrown;
float skinSoft(vec2 p){vec2 i=floor(p),f=p-i;f*=f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(12.99,78.23)),dot(i+vec2(1.,0.),vec2(12.99,78.23)),dot(i+vec2(0.,1.),vec2(12.99,78.23)),dot(i+1.,vec2(12.99,78.23))))*43758.55);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
varying vec4 vSkinChart;varying vec4 vSkinField;varying float vSkinScale;varying vec4 vSkinJoint;varying float vSkinBend;varying float vSkinRoot;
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
// Light under the skin. Set just before the lights are added up.
uniform vec4 skinLook2; // x how much light goes through, y how much oil, z how red, w how much stronger the color
vec3 skinFacet=vec3(0.),skinPlain=vec3(0.,0.,1.),skinWrap=vec3(0.),skinPast=vec3(0.),skinLit=vec3(0.);
float skinOn=0.,skinThick=30.,skinOil=0.,skinOilWide=.1,skinShade=-1.,skinPale=1.;
// What the lights leave out: light that enters skin beside a shadow's edge, or
// on the far side of a finger, and comes out here. Red gets furthest.
// Added to the matte light, so it works with any light and needs no second pass.
vec3 skinUnder(vec3 l,vec3 color){
  float shade=skinShade;skinShade=-1.;
  if(skinOn<=0.)return vec3(0.);
  if(shade<0.){skinLit=skinPast=color;shade=1.;}
  float x=dot(skinPlain,l),in_=max(0.,-x);
  // A light's edge blurred by the width of the wrap: exact for a box, and nothing outside it.
  vec3 near=max(vec3(0.),skinWrap-abs(x)),sum=skinPast*near*near/max(vec3(1.e-4),4.*skinWrap);
  // Straight through. A round finger is thin at its edge and thick in the middle, seen along the light.
  vec3 through=exp(-in_*skinThick/vec3(6.5,1.7,1.05))*(1.-exp(-9.*in_*vec3(1.,1.,1.)));
  sum+=skinLook2.x*mix(.4,1.,skinPale)*(.16+.3*in_)*through*skinPast;
  // The edge of a cast shadow is blurred by the same light, reddest where it is darkest.
  if(shade<1.)sum+=max(0.,x)*skinLit*(pow(vec3(shade),mix(vec3(1.),vec3(.5,.82,.95),min(1.,skinLook2.x)))-shade);
  return skinOn*sum;
}
// A thin film of oil over the dull outer skin: a second, tighter shine.
float skinFilm(vec3 n,vec3 v,vec3 l,float nl){
  if(skinOil<=0.||nl<=0.)return 0.;
  // The film lies in facets between the lines, and turns with them more than the soft light does.
  n=normalize(n+skinFacet);
  vec3 h=normalize(l+v);float nh=max(0.,dot(n,h)),vh=max(0.,dot(v,h)),nv=max(.05,dot(n,v)),a=skinOilWide*skinOilWide,d=nh*nh*(a-1.)+1.,f=1.-vh;
  return skinOil*nl*(.028+.972*f*f*f*f*f)*a/(3.14159*d*d)/(4.*mix(nl*nv,1.,.5*skinOilWide)+.05)*smoothstep(0.,.2,nl);
}
// The folds over a joint that has been closed ten thousand times a year. They
// run across the finger, bowed a little round the joint, and no two are alike:
// a few are strong and the rest faint, their spacing is uneven, and each stops
// somewhere of its own, so they never close into rings.
// at: along the finger and across it, mm. Gives the slope over that place and the depth, in mm.
vec3 skinFolds(vec2 at,float kind,float who,float n1,float n2,float foot){
  float tip=step(1.5,kind),gap=mix(1.5,1.05,tip),y=at.y+1.2*n1,arch=1.-.3*min(1.,y*y/72.),x=at.x+1.3*n1+.9*n2;
  float f=x/arch,i=floor(f/gap);
  vec4 r=fract(sin(vec4(12.9898,78.233,39.425,93.989)*(i+17.*who+61.*tip+skinOwn.w)+who)*43758.5453);
  float off=f-(i+.5+.62*(r.x-.5))*gap;
  // Strength, then where along the line it is strongest and how far it reaches from there.
  float on=mix(.12+.88*r.y*r.y,.4+.6*r.y,tip)*(1.-smoothstep(mix(2.5,2.,tip),mix(7.5,5.6,tip),abs(f)))*(1.-smoothstep(.45,1.,abs(y-3.4*(r.z-.5))/mix(3.6,8.5,r.w)));
  on*=clamp(1.+1.6*n2,.25,1.6);
  float w=mix(.15,.27,r.y)+.5*foot,g=exp(-off*off/(w*w)),deep=mix(.085,.038,tip)*on*.3/w;
  return vec3(deep*2.*off/(w*w)*g*vec2(1.,.6*x*y/72./arch)/arch,deep*g);
}
// How deep the lines go, from the four kinds the net holds.
float skinCut(vec4 t,vec4 k){return dot(t,k);}
vec4 skinHere=vec4(0.);
// Slope over the screen of one channel of the net, blurred, from three looks.
vec3 skinSlope(vec2 at,vec2 dx,vec2 dy,float e,float blur,vec4 k){
  const float L=${NET.mm.toFixed(2)};float lod=max(blur,log2(max(1.,max(length(dx),length(dy))*${(1024/NET.mm).toFixed(1)})));
  float h=dot(textureLod(skinNet,at/L,lod),k);
  vec2 s=-vec2(dot(textureLod(skinNet,(at+vec2(e,0.))/L,lod),k)-h,dot(textureLod(skinNet,(at+vec2(0.,e))/L,lod),k)-h)/e;
  return vec3(dot(s,dx),dot(s,dy),h);
}
// Crepe: the lines across, drawn out long and laid twice at a slant, so they cross in long diamonds.
// Young skin has only the one set, which costs half.
vec3 skinCrepe(vec2 at,vec2 dx,vec2 dy,float foot,vec2 deep){
  const mat2 A=mat2(.19,.17,-.12,.47),B=mat2(.14,-.17,.10,.31);
  vec3 r=skinSlope(A*at+5.,A*dx,A*dy,max(.05,.3*foot),.4,vec4(deep.x,0.,0.,0.));
  if(skinLook.x>.02)r+=skinSlope(B*at+23.,B*dx,B*dy,max(.05,.2*foot),.4,vec4(deep.y,0.,0.,0.));
  return r;
}
// Slope of the skin over the screen for one sheet, and in z the depth of line.
vec3 skinSheet(vec2 at,vec2 dx,vec2 dy,float foot,vec4 k){
  const float L=${NET.mm.toFixed(2)};
  // Two texels each way: a shorter step would show the texture's own grid.
  float e=max(.08,.6*foot);
  vec4 o=textureGrad(skinNet,at/L,dx/L,dy/L);
  skinHere=o;
  // Corners, where lines and pores meet, are not dark dots.
  k.b*=.68;
  float h=min(dot(o.rg,k.rg),.85*max(k.r,k.g))+.19*o.b*k.b,c=skinCut(o,k);
  vec2 s=-vec2(skinCut(textureGrad(skinNet,(at+vec2(e,0.))/L,dx/L,dy/L),k)-c,skinCut(textureGrad(skinNet,(at+vec2(0.,e))/L,dx/L,dy/L),k)-c)/e;
  return vec3(dot(s,dx),dot(s,dy),h);
}
`
const fragment=`{
  float knuck=max(0.,vSkinField.y),gap=max(0.,-vSkinField.y);
  vec2 ax=dFdx(vSkinChart.xy),ay=dFdy(vSkinChart.xy),bx_=dFdx(vSkinChart.zw),by_=dFdy(vSkinChart.zw);
  // Between two joints a triangle may have corners from both. Blended, their numbers name joints that are
  // not there, each with folds of its own, crowded into a dark speck. Such a triangle has no joint.
  float joint=fwidth(vSkinJoint.z)<2.e-4?vSkinJoint.w:0.;
  vec2 jp=vSkinJoint.xy,jx=dFdx(jp),jy=dFdy(jp);
  skinPlain=normal;
  #ifdef WHORL_RIDGE_DELTA
    skinPlain=normalize(normal-whorlRidgeDelta);
  #endif
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  float foot=max(length(dx),length(dy))/(skinMM*vSkinScale);
  float bare=clamp(skinBare,0.,1.)*skinGrowth;
  // Past one, the third part says how near the very end of a digit this is. No fine skin there.
  float digit=min(1.,vSkinField.z);
  float skinTip=clamp(vSkinField.z-1.,0.,1.);
  float ends=smoothstep(.14,1.,skinTip),flesh=bare*smoothstep(-1.,0.,vSkinField.w);bare*=1.-ends;skinOn=flesh;
  // Below nothing the skin has ended: the arm of a whole body, say.
  bare*=smoothstep(-1.,0.,vSkinField.w);
  #ifdef WHORL_PRINT_COVER
    // The fine skin carries across the margin until the print takes over.
    // Use the same clipped coverage as the ridges, including mixed triangles.
    bare*=1.-smoothstep(.16,.98,whorlPrintCover);
  #elif defined(WHORL_VALLEY)
    bare*=1.-smoothstep(.16,.98,vRidgeDigit+vRidgeLink.z);
  #endif
  // Relief fades out before it is too small to draw. Color does not.
  float cover=bare;bare*=1.-smoothstep(.5,1.6,foot);
  #if SKIN_DETAIL < 1
    bare=0.;
  #endif
  // On the palm side, where the prints end, the skin is far finer than on the back.
  bare*=1.-.75*smoothstep(.5,.78,vSkinField.x)*(1.-.7*digit);
  // The net drifts and turns as it goes, so its lines never keep one direction for long.
  float wander=skinSoft(vSkinChart.xy/7.)-.5,uneven=skinSoft(vSkinChart.xy/11.+40.);
  vec2 drift=vec2(1.6*wander,3.*(uneven-.5)+.7*wander),fx=dFdx(drift),fy=dFdy(drift);
  // Blood shows on the back and sides, right to the fingertips. The palm side has a color of its own.
  float sides=1.-smoothstep(.4,.68,vSkinField.x),tint=cover*sides;flesh*=sides;
  // Light spreads a few millimetres, which is far round a finger and a little way round the hand.
  // Stronger color at the same lightness, for drawn characters.
  if(skinLook2.w>0.)diffuseColor.rgb=max(vec3(0.),mix(vec3(dot(diffuseColor.rgb,vec3(.21,.72,.07))),diffuseColor.rgb,1.+.8*skinOn*skinLook2.w));
  skinPale=smoothstep(.05,.42,dot(diffuseColor.rgb,vec3(.21,.72,.07)));
  // The mound of the thumb is no finger: taken for one, it shone red like a bruise.
  float slim=digit*(1.-vSkinRoot);
  skinThick=mix(27.,15.,slim)*(1.-.2*ends);skinWrap=skinLook2.x*mix(.55,1.,skinPale)*mix(vec3(.24,.09,.05),vec3(.55,.2,.11),slim);
  // The ridged side is the oiliest: sweat has no hair to run down.
  // From further off the ridges are too small to draw, and scatter it wide.
  skinOil=skinOn*skinLook2.y*.5;skinOilWide=.022+.24*smoothstep(.02,.3,foot);
  float ridged=skinOn*(1.-sides);
  if(ridged>.01){
    // Blood under a palm is mottled, a few millimetres to a cloud, and never one even pink.
    float a=skinSoft(vSkinChart.zw/9.+20.),b=.5;
    #if SKIN_DETAIL > 0
      b=skinSoft(mat2(.8,.6,-.6,.8)*vSkinChart.zw/2.6+80.);
    #endif
    diffuseColor.rgb*=exp(ridged*skinMarks.z*(.7*(a-.5)+.5*(b-.5))*mix(vec3(-.06,-.13,-.1),vec3(-.05,-.27,-.21),skinPale));
    skinOil*=mix(1.,(.4+1.2*a)*(.6+.8*b),1.-sides);
  }
  if(max(cover,flesh)>.002){
    float old=skinLook.x,dry=max(0.,skinLook.y),oily=max(0.,-skinLook.y),big=knuck*(1.-digit);
    float light=dot(diffuseColor.rgb,vec3(.21,.72,.07)),pale=smoothstep(.06,.4,light);
    // The two sheets meet on the sides of the hand, along a ragged line.
    float t=smoothstep(.47,.53,vSkinField.x+.25*wander);
    // Pigment and blood are never even: soft clouds a few millimetres wide, and smaller ones in them.
    float mottle=skinSoft(mat2(.8,.6,-.6,.8)*vSkinChart.xy/4.6+50.)-.5,speck=0.;
    #if SKIN_DETAIL > 0
      speck=skinSoft(mat2(.6,.8,-.8,.6)*vSkinChart.xy/1.1+15.)-.5;
    #endif
    vec3 r=vec3(0.),fold=vec3(0.);
    float nailMargin=0.,islands=0.;
    // Supple brown and dark skin: its lines are faint and come and go. Dry or old skin has them everywhere.
    float supple=(1.-pale)*(1.-smoothstep(.1,.6,dry))*(1.-old)*(1.-.6*digit);
    if(bare>.002){
      // Between the last fold and the nail, the deep cross-lines lose
      // contrast before the finer grain. The tip field also covers thumbs.
      float lastJoint=joint*step(1.5,mod(vSkinJoint.z+.01,4.));
      float nearNail=mix(smoothstep(.025,.4,skinTip),1.,lastJoint*smoothstep(.25,7.5,jp.x));
      float smoothSkin=.88*slim*nearNail*(1.-.42*old-.26*dry)*(1.-.14*pale);
      islands=smoothstep(-.15,.22,.85*mottle+.65*speck+.14*wander);
      nailMargin=smoothSkin*bare*(.77+.4*islands);
      // Softer from further off, and in pale skin, which light passes through more.
      vec4 k=skinDeep*mix(vec4(1.1,1.1,1.25,1.2),vec4(1.),smoothstep(.03,.1,foot))*(1.-.15*smoothstep(.035,.13,foot))*(1.-.22*pale);
      // Fingers are nearly smooth but for fine lines across. The big knuckles are blocky, and deep all over.
      k*=mix(vec4(1.),mix(vec4(mix(.95,.6,smoothstep(.03,.085,foot)),.62,1.,.8),vec4(.85,.7,1.1,.9),pale),digit)*mix(vec4(1.),vec4(1.25,1.25,1.,1.),knuck*digit)*(1.+vec4(1.2,1.5,.2,.2)*big);
      // Skin drawn tight over a bent joint loses most of its lines.
      float tight=smoothstep(.08,.6,vSkinBend)*knuck*joint;k*=1.-.72*tight;
      // Nowhere is it equally strong for long.
      if(supple>.01)k*=mix(1.,.6+.55*smoothstep(.2,.8,.55*skinSoft(vSkinChart.xy/5.3+61.)+.45*skinSoft(vSkinChart.yx/2.1+23.)),supple);
      // Here the lines across lead, there the slanting ones.
      float lean=smoothstep(.25,.75,skinSoft(vSkinChart.xy/8.+9.));k*=vec4(mix(1.15,.6,lean)*(.7+.6*uneven),mix(.75,1.2,lean),1.,1.);
      // Lines narrower than about two pixels are not drawn as edges: they widen the shine instead, below.
      float fine=1.-.6*smoothstep(.06,.3,foot);
      if(t<1.)r+=(1.-t)*skinSheet(vSkinChart.xy+drift+skinShift,ax+fx,ay+fy,foot,k);
      if(t>0.)r+=t*skinSheet(vSkinChart.zw+drift+skinShift.yx+17.,bx_+fx,by_+fy,foot,k);
      r.xy*=fine*(1.-smoothSkin*(.68-.43*islands));
      r.z*=1.-.82*smoothSkin;
      // A finer net lies inside the first, turned against it, and under both the skin is softly uneven.
      #if SKIN_DETAIL > 1
      {const mat2 F=mat2(1.05,1.36,-1.36,1.05),S=mat2(.36,.3,-.3,.36);vec2 at=t<.5?vSkinChart.xy:vSkinChart.zw,sx=t<.5?ax:bx_,sy=t<.5?ay:by_;at+=drift;sx+=fx;sy+=fy;
        float inner=(1.-smoothstep(.06,.22,foot))*(1.-.6*tight)*(1.+mix(.5,1.2,pale)*digit)*skinDeep.x/.03;
        if(inner>.01)r+=vec3(1.,1.,.6)*skinSlope(F*at+7.,F*sx,F*sy,max(.08,foot),0.,inner*vec4(.0045,.006,0.,0.));
        r.xy+=skinSlope(S*at+3.,S*sx,S*sy,1.28,5.,vec4(.15,.15,0.,0.)*(1.+mix(.3,1.,pale)*digit)).xy;}
      // Down the sides of a finger long fine lines run its length.
      float flank=digit*smoothstep(.2,.4,vSkinField.x)*(1.-smoothstep(.6,.8,vSkinField.x))*(1.-smoothstep(.08,.25,foot));
      if(flank>.02){const mat2 L=mat2(.05,1.15,.2,-.04);vec2 at=t<.5?vSkinChart.xy:vSkinChart.zw,sx=t<.5?ax:bx_,sy=t<.5?ay:by_;r+=vec3(1.,1.,.4)*skinSlope(L*(at+.8*drift)+31.,L*sx,L*sy,max(.06,foot),.6,flank*skinDeep.x*vec4(.9,.25,0.,0.));}
      #endif
      // With age the skin gathers in long fine creases that cross, over everything finer.
      // They are shape, and only faintly darker inside.
      float loose=max(old,.75*gap*smoothstep(.03,.3,skinGrown));
      #if SKIN_DETAIL < 2
      loose=old;
      #endif
      if(loose>.1){vec2 deep=(loose-.1)*1.11*(1.-.7*tight)*(1.-.35*digit)*(1.+.9*gap)*vec2(.09*(.3+1.4*uneven),old>.02?.09*(.3+1.4*skinSoft(vSkinChart.xy/9.+70.)):0.);
        // No two creases keep an even distance for long.
        vec2 stray=vec2(1.,2.4)*vec2(wander,uneven-.5);if(old>.02)stray.y+=.9*(skinSoft(vSkinChart.xy/3.7+12.)-.5);else stray.y+=.9*mottle;
        if(t<1.)r+=(1.-t)*vec3(1.,1.,.07+.25*gap)*skinCrepe(vSkinChart.xy+stray,ax,ay,foot,deep);
        if(t>0.)r+=t*vec3(1.,1.,.07+.25*gap)*skinCrepe(vSkinChart.zw+stray,bx_,by_,foot,deep);}
      // Dry skin is stiff: each little face stands up plump between its lines.
      if(dry>.15){vec4 plump=smoothstep(.15,1.,dry)*(1.-.75*smoothstep(.1,.5,foot))*(1.-.6*tight)*(1.-.5*digit)*(.6+.8*uneven)*vec4(.13,.13,0.,0.);
        if(t<1.)r.xy+=(1.-t)*skinSlope(vSkinChart.xy+drift+skinShift,ax+fx,ay+fy,max(.12,foot),2.3,plump).xy;
        if(t>0.)r.xy+=t*skinSlope(vSkinChart.zw+drift+skinShift.yx+17.,bx_+fx,by_+fy,max(.12,foot),2.3,plump).xy;}
      #if SKIN_DETAIL > 1
      // From very near, the outermost skin is a crisscross of tiny flakes, and their edges catch the light.
      float flakes=1.-smoothstep(.032,.055,foot);
      if(flakes>0.){const mat2 C=mat2(2.5,1.1,-1.1,2.5);vec4 lift=flakes*(.6+.8*uneven)*(.45+.55*pale)*vec4(.018,.022,0.,0.);
        if(t<.5)r.xy+=skinSlope(C*vSkinChart.xy,C*ax,C*ay,.08,0.,lift).xy;else r.xy+=skinSlope(C*vSkinChart.zw,C*bx_,C*by_,.08,0.,lift).xy;}
      #endif
      if(joint>.01&&knuck>.01){
        float who=floor(vSkinJoint.z/4.+.01),kind=floor(vSkinJoint.z-4.*who+.5);
        if(kind>.5){vec3 f=skinFolds(jp,kind,who,wander,skinSoft(jp/2.3+7.*who)-.5,foot)*smoothstep(0.,1.,joint)*smoothstep(0.,.5,knuck)*skinFold*(1.-.88*smoothstep(.05,.85,vSkinBend));
        fold=bare*vec3(dot(f.xy,jx),dot(f.xy,jy),.27*f.z);}
      }
      // Let fine lines soften before the rest of the texture gives way to the pad.
      r*=bare*(1.-.5*smoothstep(0.,.65,skinTip));
    }
    // Color, from the deepest up: blood, veins, pigment, then the dry outer skin.
    vec3 shift=vec3(0.);
    float back=(1.-smoothstep(.3,.46,vSkinField.x)),cloud=max(-.2,vSkinField.w-.5)*smoothstep(-.5,.4,vSkinField.w); // Eased out where the skin ends, or a band of color would cross the wrist.
    shift+=(.13*(uneven-.5)+.1*mottle+.07*speck)*skinOwn.z*mix(vec3(.75,1.,1.15),vec3(.24,.7,.7),pale);
    // Over each joint an uneven oval: blood shows through light skin there, and pigment gathers in brown and dark skin.
    // How strong differs from joint to joint and from person to person.
    // On very light skin the red is wider and fainter: small and strong, it looks sore.
    float fair=smoothstep(.42,.62,light),oval=0.,rim=0.,ragged=.7*mottle+.2*speck+.5*wander;
    if(joint>.01){
      float who=floor(vSkinJoint.z/4.+.01),kind=floor(vSkinJoint.z-4.*who+.5),mine=fract(sin(who*12.9898+kind*4.1+skinOwn.w)*43758.5453);
      // Each spot of pigment keeps to its joint: strong on the fingers, faint on the big knuckles, lighter behind a nail.
      vec2 at=(jp-vec2(kind<.5?-1.:kind>1.5?1.-pale:0.,0.))/(kind<.5?vec2(13.,8.):kind<1.5?vec2(9.,8.):mix(vec2(9.,9.),vec2(6.,7.),pale));
      // Blood is ragged. Pigment is broad and soft, and much the same on every joint.
      float far=length(at)*mix(kind<.5?.95:.9,1.,pale)*(1.+mix(.12,.7,pale)*ragged)*(1.-.28*fair);oval=exp(-far*far)*mix((kind<.5?.2:.6)+.2*mine,.4+.9*mine,pale)*(kind>1.5?.6:kind>.5?mix(1.2,1.,pale):1.)*(1.-.4*fair)*joint;
      if(kind<.5)rim=smoothstep(.9,1.6,far)*(1.-smoothstep(1.8,3.,far))*joint;
    }
    float blood=skinMarks.z*skinOwn.x*(.3*oval*(1.+.4*mottle)+.34*slim*(.75+uneven)+.45*ends+.75*cloud*skinOwn.z+.22*mottle*skinOwn.z);
    // On very light skin yellow, or a greenish vein, soon looks like a bruise.
    float sallow=skinOwn.y*(1.-.85*fair)*(.55*gap+.4*rim+.35*max(0.,-cloud))*(1.-digit)*(1.-oval);
    shift+=blood*mix(vec3(-.05,-.1,-.08),vec3(-.17,-.43,-.36),pale)+sallow*mix(vec3(.05,.03,-.06),vec3(-.03,-.085,-.2),pale)*min(1.5,2.*skinMarks.z);
    shift-=oval*(1.-pale)*vec3(.27,.36,.4);
    if(SKIN_DETAIL>0&&skinMarks.x>.01){
      // The net again, turned along the hand and drawn very large, makes a fair web of veins.
      float v=textureLod(skinNet,(vSkinChart.yx+vec2(210.,65.)+skinShift)/${(NET.mm*24).toFixed(1)},1.2).r;
      v=smoothstep(.12,.62,v)*(1.-digit)*(1.-.8*knuck)*back*(.35+uneven);
      shift-=skinMarks.x*v*(1.-.7*oval)*mix(vec3(.2,.15,.1),vec3(.5,.24+.1*fair,.08),pale);
    }
    float patches=0.;vec2 rough=vec2(0.);
    // Turned, so no edge follows the grid under the noise.
    if(skinMarks.y+skinLook.z+skinLook.w>.01)rough=vec2(skinSoft(mat2(.8,.6,-.6,.8)*vSkinChart.xy/.8),skinSoft(mat2(.6,.8,-.8,.6)*vSkinChart.xy/.24+31.))-.5;
    if(skinMarks.y>.01){
      // Skin that has lost its pigment, as in vitiligo: fingertips, round the nails and the joints first, then
      // whole fingers, and the back of the hand last. One wandering edge, crisp on dark skin, never a speckle.
      vec2 q=mat2(.8,.6,-.6,.8)*vSkinChart.xy;float broad=skinSoft(q/6.3+9.)-.5,side=smoothstep(.36,.66,vSkinField.x+.16*broad);
      float w=.62*cloud+.45+.47*digit+.2*knuck+.2*ends+.24*broad+.1*(skinSoft(q.yx/2.3+5.)-.5)+.02*rough.x-.9*side,edge=mix(1.35,-.05,skinMarks.y),soft=mix(.014,.035,pale);
      patches=smoothstep(edge-soft,edge+soft,w);
      // A few round islands keep their color inside it, most of them near the edge, and fewer pale ones lie just outside.
      float near=1.-smoothstep(.0,.5,abs(w-edge));vec2 at=q+skinShift;
      if(w>edge)patches*=1.-smoothstep(.12,.3,skinSpots(at+90.,8.,.1+.3*near,vec2(1.2,3.4),.22*rough));
      else patches=max(patches,smoothstep(.12,.3,skinSpots(at+190.,9.,.22*near*near*(1.-side),vec2(.8,2.2),.22*rough)));
      patches*=1.-smoothstep(.62,.68,vSkinField.x);
    }
    if(skinLook.z>.01){float f=skinSpots(vSkinChart.xy+skinShift,2.6,skinLook.z*(.35+.9*uneven),vec2(.4,1.15),.8*rough)*back;shift-=f*(.35+.65*skinLook.z)*mix(vec3(.3,.36,.4),vec3(.22,.5,.72),pale);}
    if(skinLook.w>.01){
      // Age spots crowd together in some places and leave others clear. The lines cut through them.
      float crowd=smoothstep(.3,.75,.6*uneven+.4*skinSoft(vSkinChart.yx/19.+3.)),f=skinSpots(vSkinChart.xy+skinShift+300.,4.7,skinLook.w*(.45+1.1*crowd),vec2(.8,3.6),rough)*back;
      f*=1.-.45*bare*smoothstep(.15,.7,max(skinHere.r,skinHere.g));
      shift-=f*(.5+.95*skinLook.w)*mix(vec3(.4,.48,.52),vec3(.34,.62,.8),pale);
    }
    vec3 base=diffuseColor.rgb;
    diffuseColor.rgb*=exp(max(tint,flesh)*shift);
    if(patches>0.)diffuseColor.rgb=mix(diffuseColor.rgb,max(base,mix(base,mix(vec3(.6,.34,.25),vec3(.78,.49,.39),pale),mix(.95,.75,pale))*(1.+vec3(.1,.35,.4)*cloud-vec3(0.,.12,.1)*(uneven+knuck-.4))),skinOn*patches);
    skinPale=mix(skinPale,1.,skinOn*patches);
    // Keep the last joint and its folds independent of the nail margin.
    diffuseColor.rgb*=exp(nailMargin*skinMarks.z*vec3(.029,-.018,-.009));
    float inkPale=max(pale,patches),pore=smoothstep(.62,.95,skinHere.b)*bare;
    // Dry skin lifts in small pale flakes on the faces between its lines.
    float chalk=dry*bare*smoothstep(.35,.85,uneven)*(1.-smoothstep(.3,.46,skinHere.a));
    diffuseColor.rgb*=exp(-skinInk*(r.z*(1.-.6*digit)+fold.z)*mix(vec3(.95,1.15,1.2)*(1.-.1*supple),vec3(.13,.26,.25),inkPale)-skinMarks.w*pore*mix(vec3(.04,.055,.06),vec3(.016,.03,.035),inkPale));
    diffuseColor.rgb+=(.08*chalk*(1.-smoothstep(.05,.2,foot))+.03*dry*cover)*(vec3(.62,.58,.55)-diffuseColor.rgb)*step(diffuseColor.r,.62);
    // Shine: oily or thin old skin is glossier, dry skin is matte, and no two faces between the lines are quite alike.
    // Seen edge on, a single face is hidden by the ones beside it: no flecks there, and a softer shine.
    float near=1.-smoothstep(.03,.1,foot),facing=smoothstep(.25,.9,dot(normal,normalize(vViewPosition)));
    float shiny=clamp(roughnessFactor+cover*(.04+.06*(1.-facing)-.32*skinShine+.1*dry-.17*oily-.06*old*(1.-dry)+.1*(uneven-.5)+.08*mottle)+bare*facing*(.3*(skinHere.a-.5)+.1*skinHere.b+.1*skinHere.r)-.05*near*bare,min(roughnessFactor,.3),1.);
    // Relief too small to draw still scatters the light, so it makes the shine broader and dimmer.
    shiny=max(shiny-.059*nailMargin*(.40+.76*islands),min(.26,shiny));
    float rough2=shiny*shiny;roughnessFactor=min(1.,sqrt(sqrt(rough2*rough2+cover*(.015+.045*smoothstep(.05,.4,foot))*min(2.,skinDeep.x/.025))));
    // Oil gathers on the fingers and in the lines, and hardly at all on the dry skin over a joint.
    skinOil=skinOn*skinLook2.y*max(0.,.25+.55*uneven+.5*speck+.7*(skinHere.a-.5)*bare)*(1.-.65*knuck)*mix(.7,mix(1.8,1.2,pale),digit)*(1.-.6*dry)*(1.-mix(.8,.45,pale)*max(skinHere.r,.7*skinHere.g)*bare);
    #ifdef SKIN_DULL
      skinOil*=1.-.9*whorlDull;
    #endif
    // Pad ridges already shape the main reflection. Let the second,
    // much sharper lobe catch a few facets rather than coating the pad.
    // Deliberately glossy skin still gets the full film.
    float mattePad=0.;
    #ifdef SKIN_DULL
      // The pad continues a little past the last ridges under the nail.
      mattePad=smoothstep(.12,.85,max(ends,vRidgeDigit))*(1.-smoothstep(.04,.47,skinShine));
      skinOil*=1.-.82*mattePad;
    #endif
    float film=.4+.1*dry-.08*oily+.118*mattePad;film*=film;skinOilWide=min(1.,film*film+cover*(.004+.16*smoothstep(.015,.25,foot))*min(2.,skinDeep.x/.025));
    // With no relief to break it up, the shine is spread instead, or it would look like plastic.
    #if SKIN_DETAIL < 1
      skinOilWide+=.09*cover;skinOil*=.45;
    #endif
    vec3 bx=cross(dy,normal),by=cross(normal,dx);float det=dot(dx,bx);
    if(abs(det)>1.e-16){
      vec3 eye=normalize(vViewPosition),bent=skinMM*vSkinScale*(fold.x*bx+fold.y*by)/det;
      // Folds are wide enough to shade in full. Only the fine lines go into the soft light.
      normal=normalize(normal-bent*min(1.,.7/max(1.e-4,length(bent))));
      vec3 was=normal;bent=(.3+.7*facing)*skinMM*vSkinScale*(r.x*bx+r.y*by)/det;
      // Steep sides are eased, so no line has a hard rim to catch the light.
      normal=normalize(normal-bent/(1.+1.6*length(bent)));
      normal=normalize(normal+eye*max(0.,.08-dot(normal,eye)));
      skinFacet=mix(.4+.9*digit*(1.-smoothstep(.03,.085,foot)),.4,pale)*(normal-was);
      #ifdef WHORL_RIDGE_DELTA
        whorlRidgeDelta+=normal-was;
      #else
        skinDelta=normal-was;
      #endif
    }
  }
  #ifdef WHORL_PRINT_COVER
    // A fully ridged pad can skip the fine skin block above. Spread its
    // second reflection here too, retaining an intentionally glossy finish.
    float padFilm=smoothstep(.16,.98,whorlPrintCover)*(1.-smoothstep(.0,.45,skinShine));
    skinOil*=1.-.34*padFilm;
    skinOilWide+=.026*padFilm;
  #endif
  // Where the facets turn within a pixel their shine is spread by as much, so nothing sparkles as the hand moves.
  {vec3 f=normalize(normal+skinFacet),u=dFdx(f),v=dFdy(f);skinOilWide=min(1.,sqrt(skinOilWide*skinOilWide+.003+.02*smoothstep(.03,.09,foot)+min(.25,(dot(u,u)+dot(v,v)))));}
}
#include <lights_physical_fragment>`

// A term every light adds is written once, in the function they share. Area lights have their own, further up.
function once(text,at,to){const i=text.lastIndexOf(at);return i<0?text:text.slice(0,i)+to+text.slice(i+at.length)}
// A finger lit from behind lies in its own shadow. Look the shadow up again
// from a finger's width nearer the light: past the finger itself, but not
// past anything else in the way, so nothing glows behind a wall.
const SHADED=/directLight\.color \*= (\( directLight\.visible && receiveShadow \)) \? (getShadow\( directionalShadowMap\[ i \][^;]*?)directionalLightShadow\.shadowBias([^;]*?\)) : 1\.0;/
const past=(_,when,a,b)=>`skinShade = ${when} ? ${a}directionalLightShadow.shadowBias${b} : 1.0;
		skinLit = directLight.color; skinPast = directLight.color * skinShade;
		if ( ${when.slice(1,-1)} && skinOn > 0. && skinShade < 1. && dot( skinPlain, directLight.direction ) < .55 ) {
			vec3 skinRow = vec3( directionalShadowMatrix[ i ][ 0 ].z, directionalShadowMatrix[ i ][ 1 ].z, directionalShadowMatrix[ i ][ 2 ].z );
			skinPast = directLight.color * ${a}directionalLightShadow.shadowBias - ( skinThick + 3. ) * skinMM * vSkinScale * length( skinRow )${b};
		}
		directLight.color *= skinShade;`

const nets=new Map()
// One net per seed, shared by every hand that asks for it.
async function netFor(seed){
  const id=seedOf(seed)
  let e=nets.get(id)
  if(!e){
    e={users:0};nets.set(id,e)
    e.made=work({net:seed}).then(({bytes,size})=>{const t=new DataTexture(bytes,size,size);t.wrapS=t.wrapT=RepeatWrapping;t.generateMipmaps=true;t.minFilter=LinearMipmapLinearFilter;t.magFilter=LinearFilter;t.anisotropy=4;t.needsUpdate=true;return t})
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
// glow       0 to 1, light under the skin: soft red shadow edges, fingers that shine through
// vivid      0 to 1, stronger color at the same lightness, for drawn characters
// preset     'closeup', 'character', 'crowd' or 'cartoon'. Set when bound.
// patches    0 to 1, skin without pigment, as in vitiligo
// fade       set when bound: millimetres over which the skin ends at the open edge of a hand cut from a body
// Each can be changed at any time: skin.age=.8, or skin.set({age:.8,dryness:.6}).
// The spacing of the lines stays as it was when bound.
function checkLook(o){for(const k in o)if(!(k==='spots'&&o[k]==null)&&!(o[k]>=0&&o[k]<=1))throw RangeError(k+' must be between zero and one')}

// What a hand gets when it cannot have skin: the same handle, doing nothing,
// with the reason in skipped. The hand looks as it did before.
function without(mesh,reason,look,depth){
  console.warn('whorl-skin left '+(mesh?.name||'a hand')+' as it was: '+reason)
  let growth=1
  const skin={skipped:reason,get growth(){return growth},set growth(v){checkGrowth(v);growth=v},hand:null,area:null,bends:[],update(){},dispose(){},
    get look(){return {...look}},depth,set(o){const {depth:d=skin.depth,...rest}=o;checkDepth(d);checkNames(rest,look);checkLook({...look,...rest});Object.assign(look,rest);skin.depth=d}}
  for(const k in look)Object.defineProperty(skin,k,{enumerable:true,get:()=>look[k],set:v=>skin.set({[k]:v})})
  return skin
}
const checkGrowth=v=>{if(typeof v!=='number'||!(v>=0&&v<=1))throw RangeError('growth must be between zero and one')}
const checkDepth=d=>{if(!(d>=0&&d<=2))throw RangeError('depth must be between zero and two')}
const checkNames=(o,look)=>{for(const k in o)if(!(k in look))throw Error('No setting called '+k)}
// Why this mesh cannot take skin, or nothing if it can.
function refusal(mesh){
  const g=mesh?.geometry,m=mesh?.material
  if(!g?.attributes?.position?.count)return 'it is not a mesh with points'
  if(Array.isArray(m))return 'it has several materials; give the hand a mesh and material of its own'
  if(!m?.isMeshStandardMaterial)return 'its material is '+(m?.type??'missing')+', and skin needs MeshStandardMaterial or MeshPhysicalMaterial'
  if(g.hasAttribute('skinChart'))return 'it has skin already, or shares its geometry with a hand that has'
  if(/whorl-skin-/.test(m.customProgramCacheKey?.()))return 'its material is shared with a hand that has skin; give this one a clone'
  // A graphics card takes sixteen. Three.js only sends those the material uses.
  const maps=Object.values(m).some(v=>v?.isTexture),idle=k=>/^_|^texcoord/i.test(k)||(/^uv/.test(k)&&!maps)||(k==='color'&&!m.vertexColors)||(k==='tangent'&&!m.normalMap&&!m.anisotropy)
  if(Object.keys(g.attributes).filter(k=>!idle(k)).length>14)return 'it has too many vertex attributes to add two more'
}
// How much of the skin each point gets, 0 to 1, or nothing when the mesh is
// just a hand. On a whole body it ends softly a little way up the arm.
function reachOf(g,hand,include){
  const p=g.attributes.position,n=p.count,out=new Float32Array(n)
  if(include){let all=true;for(let i=0;i<n;i++)if(include(i))out[i]=1;else all=false;return all?null:out}
  const mm=hand.unitsPerMM,at=v=>new Vector3(...v).divideScalar(mm),wrist=at(hand.landmarks.wrist),q=new Vector3(),d=new Vector3(),size=Math.max(.5,hand.palm.width,hand.palm.length)
  let far=0;for(let i=0;i<n;i++){const l=q.fromBufferAttribute(p,i).divideScalar(mm).distanceToSquared(wrist);if(l>far)far=l}
  if(far<(500*size)**2)return null
  const bones=hand.landmarks.fingers.flatMap(f=>{const c=[wrist,...f.map(at)];if(c.length<5)c.push(c.at(-1).clone().multiplyScalar(2).sub(c.at(-2)));return c.slice(1).map((b,i)=>[c[i],b.clone().sub(c[i])])})
  for(let i=0;i<n;i++){
    q.fromBufferAttribute(p,i).divideScalar(mm);if(!(q.distanceTo(wrist)<400*size))continue
    let near=Infinity;for(const [a,run] of bones){d.subVectors(q,a);const t=Math.min(1,Math.max(0,d.dot(run)/(run.lengthSq()||1)));near=Math.min(near,d.addScaledVector(run,-t).length())}
    const t=Math.min(1,Math.max(0,(75*size-near)/(30*size)));out[i]=t*t*(3-2*t)
  }
  return out
}
// Samplers and varyings this material will use, so a hand with many maps
// keeps its look instead of failing to draw.
export function roomFor(s,r,more=1){
  const cap=r?.capabilities;if(!cap)return
  const names=(text,sort,kind)=>new Map([...text.matchAll(new RegExp('\\b'+sort+'\\s+(?:highp |mediump |lowp )?('+kind+')\\s+([^;]+);','g'))].flatMap(m=>m[2].split(',').map(n=>[n.trim().replace(/\W.*/s,''),m[1]])))
  const maps=Object.keys(s).filter(k=>/map$/i.test(k)&&s[k]===true),shade=maps.filter(k=>k!=='displacementMap'),lit=['numDirLightShadows','numSpotLightShadows','numPointLightShadows','numSpotLightMaps'].map(k=>s[k]||0),shadows=lit.reduce((a,b)=>a+b,0)
  const own=[...names(s.fragmentShader,'uniform','sampler\\w+').keys()].filter(k=>!(k in s)&&!(k in s.uniforms&&/Map$/.test(k)&&!s.uniforms[k]?.value)).length,textures=own+shade.length+(s.envMap&&!shade.includes('envMap')?1:0)+shadows+(s.numRectAreaLights>0?2:0)+(s.transmission?1:0)+1
  if(textures+more>cap.maxTextures)return 'its material already uses '+textures+' of the '+cap.maxTextures+' textures this graphics card can read at once'
  let rows=1+shadows+(s.vertexTangents?2:0)+(s.vertexColors?1:0)+3,loose=2+2*shade.length;for(const t of names(s.vertexShader,'varying','float|vec2|vec3|vec4').values())t==='float'?loose++:t==='vec2'?loose+=2:(rows++,t==='vec3'&&loose--)
  // Single numbers fill the gaps beside three-part ones.
  rows+=Math.max(0,Math.ceil(loose/4))
  if(rows>(cap.maxVaryings||30))return 'this graphics card cannot pass that many values to the material'
}

// Call update() after posing: skin over a bent joint is drawn smooth.
// A hand that cannot be fitted is left as it was, and skin.skipped says why.
// Only settings out of range throw.
// Where the hand will be seen. Each is a starting point: any setting given beside it wins.
// detail: 2 everything, 1 the lines and folds without the finest skin, 0 color and light alone.
export const PRESETS={
  closeup:{detail:2},
  character:{detail:1,depth:.9},
  crowd:{detail:0},
  cartoon:{detail:0,depth:.4,age:.1,veins:0,pores:0,shine:.3,redness:.6,glow:.8}
}
// This stage uses only the bind geometry. It can run in parallel with
// the print workers. Texture ownership and shader installation still
// belong to bindSkin once all the preceding layers have succeeded.
export function prepareChart(g,hand,{seed=0,age=.35,fade=0,include}={}){
  const rest=g.attributes.position,position=new Float32Array(3*rest.count)
  for(let i=0;i<rest.count;i++){position[3*i]=rest.getX(i);position[3*i+1]=rest.getY(i);position[3*i+2]=rest.getZ(i)}
  const show=reachOf(g,hand,include)
  const lay=work({skin:{position,index:g.index?Uint32Array.from(g.index.array):null,show},hand:{unitsPerMM:hand.unitsPerMM,palm:hand.palm,landmarks:hand.landmarks},seed:seedOf(seed)&65535,age,fade})
  lay.catch(()=>{})
  return {show,lay}
}
export async function addSkin(mesh,options={},prepared){
  const name=options.preset??'closeup';if(!Object.hasOwn(PRESETS,name))throw RangeError('preset must be one of '+Object.keys(PRESETS).join(', '))
  const given=Object.fromEntries(Object.entries(options).filter(([,v])=>v!==undefined));return bindSkin(mesh,{...PRESETS[name],...given,detail:PRESETS[name].detail},prepared)
}
async function bindSkin(mesh,{detail,whorl,seed=0,depth=1,age=.35,dryness=.35,freckles=0,spots=null,pores=.5,shine=.5,veins=.3,redness=.5,patches=0,glow=.5,vivid=0,fade=0,side,unitsPerMM,landmarks,include},prepared){
  checkDepth(depth);seedOf(seed);if(!(fade>=0&&fade<=200))throw RangeError('fade must be between zero and 200 millimetres')
  const look={age,dryness,freckles,spots,pores,shine,veins,redness,patches,glow,vivid};checkLook(look)
  const no=refusal(mesh);if(no)return without(mesh,no,look,depth)
  const {geometry:g,material:m}=mesh,rnd=random(seedOf(seed)^0x51ab)
  let hand,laid,net,read
  try{
    hand=whorl?.hand??describeHand(mesh,{side,unitsPerMM,landmarks,include})
    const f=hand.landmarks?.fingers
    if(hand.part&&hand.part!=='hand')throw Error('it is a '+hand.part+', and this skin is for hands')
    if(!hand.palm||!(f?.length>2)||f.some(c=>c.length<3||c.flat().some(v=>!Number.isFinite(v))))throw Error('it does not have a thumb and at least two fingers of three joints')
    if(!g.attributes.normal)g.computeVertexNormals()
    const {show,lay}=prepared??prepareChart(g,hand,{seed,age,fade,include})
    net=await netFor(seed);laid=await lay
    if(g.hasAttribute('skinChart')||mesh.geometry!==g||mesh.material!==m)throw Error('the mesh was changed while its skin was being fitted')
    read=readBends(mesh,hand,laid.knuckles,show)
  }catch(e){net?.done();return without(mesh,e.message,look,depth)}
  const {chart,field,knuckles,area}=laid,A=new BufferAttribute(chart,4),B=new BufferAttribute(field,4)
  g.setAttribute('skinChart',A);g.setAttribute('skinField',B)
  // Depths in millimetres: lines across, slanting lines, finest lines, pores.
  const deep={value:new Vector4()},ink={value:0},fold={value:1},grown={value:1},J=knuckles.length,joints=knuckles.flatMap((j,i)=>[new Vector4(...j.at,j.kind+4*i),new Vector4(...j.run,0),new Vector4(...j.side,i===0||(hand.landmarks.secondThumb&&i===J-2)?1:0)]),shift={value:new Vector2(rnd()*NET.mm,rnd()*NET.mm)}
  // What this seed makes of the settings: the same ones never give two people the same skin.
  const own=[0,0,0,0,0,0].map(()=>rnd()-.5),skinLook={value:new Vector4()},skinOwn={value:new Vector4(1+.5*(rnd()-.5),1+.8*(rnd()-.5),1+.7*(rnd()-.5),rnd()*97)},skinMarks={value:new Vector4()},skinShine={value:0},skinLook2={value:new Vector4(1,1,1,0)},skinGrown={value:0},ease=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
  const spotted=()=>look.spots??Math.min(1,ease(.55,1,Math.min(1,Math.max(0,look.age+.08*own[0])))*(.7+.6*(own[3]+.5)))
  function dress(){
    const a=Math.min(1,Math.max(0,look.age+.08*own[0])),old=ease(.35,1,a),young=1-ease(0,.35,a),dry=(look.dryness+.14*own[1]-.35)/(look.dryness<.35?.35:.65),k=depth*(1-.5*young)
    deep.value.set(.025*(1+.4*old+.6*Math.max(0,dry)),.024*(1+.2*old+.6*Math.max(0,dry)),.02*(1+.5*Math.max(0,dry))*(1-.3*old),.04*(1+.25*Math.max(0,-dry))).multiplyScalar(k)
    ink.value=20*(1-.2*old)*(1-.3*Math.max(0,dry));fold.value=k*(1+.55*old)
    skinLook.value.set(old,Math.min(1,Math.max(-1,dry)),Math.min(1,look.freckles&&look.freckles*(1+.3*own[2])),spotted())
    skinMarks.value.set(Math.min(1,look.veins*(1+.5*old)*(1+.4*own[4])),look.patches,2*look.redness*(.95+.3*own[5]),2*look.pores);skinShine.value=look.shine-.5;skinLook2.value.set(2*look.glow,1.05*look.shine*(1+.3*own[1]),1,look.vivid);skinGrown.value=a
  }
  const set=d=>{checkDepth(d);depth=d;dress()}
  set(depth)
  const prev=m.onBeforeCompile,key=m.customProgramCacheKey,cache=()=>key.call(m)+'/whorl-skin-15/'+detail+'/'+J
  function hook(s,r){
    prev.call(this,s,r)
    const full=roomFor(s,r);if(full){if(!skin.skipped)console.warn('whorl-skin left '+(mesh.name||'a hand')+' as it was: '+full);skin.skipped=full;return}
    Object.assign(s.uniforms,{skinNet:{value:net.t},skinMM:{value:hand.unitsPerMM},skinShift:shift,skinDeep:deep,skinInk:ink,skinFold:fold,skinGrowth:grown,skinJoints:{value:joints},skinLook,skinMarks,skinShine,skinGrown,skinOwn,skinLook2})
    s.vertexShader='uniform float skinMM;uniform vec4 skinJoints['+3*J+'];varying vec4 vSkinJoint;varying float vSkinBend;varying float vSkinRoot;attribute vec4 skinChart;attribute vec4 skinField;varying vec4 vSkinChart;varying vec4 vSkinField;varying float vSkinScale;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vSkinChart=skinChart;// A mesh that shares this material but was never bound reads all zeros, and shows no skin.
vSkinField=vec4(skinField.xyz,skinChart==vec4(0.)?-2.:skinField.w<1.?skinField.w:.5);
{vSkinJoint=vec4(0.);vSkinBend=0.;vSkinRoot=0.;float near_=1.e9,next_=1.e9;for(int i=0;i<${J};i++){vec3 d_=position/skinMM-skinJoints[3*i].xyz;float l_=dot(d_,d_);if(l_<near_){next_=near_;near_=l_;vSkinJoint=vec4(dot(d_,skinJoints[3*i+1].xyz),dot(d_,skinJoints[3*i+2].xyz),skinJoints[3*i].w,0.);vSkinBend=skinJoints[3*i+1].w;}else next_=min(next_,l_);
// The mound below the thumb's first joint: a digit by its bone, but as thick as the palm.
if(skinJoints[3*i+2].w>.5){float a_=dot(d_,skinJoints[3*i+1].xyz);vSkinRoot=max(vSkinRoot,(1.-smoothstep(-24.,5.,a_))*(1.-smoothstep(26.,38.,sqrt(max(0.,l_-a_*a_)))));}}
// Halfway between two joints neither has folds, so one never stops against the other.
vSkinJoint.w=clamp((sqrt(next_)-sqrt(near_)-2.)/4.,0.,1.);}
#ifdef USE_SKINNING
{mat3 s_=mat3(modelMatrix*skinMatrix);vSkinScale=max(length(s_[0]),max(length(s_[1]),length(s_[2])));}
#else
vSkinScale=length(modelMatrix[0].xyz);
#endif
`)
    let text=s.fragmentShader.replace('#include <lights_physical_pars_fragment>',ShaderChunk.lights_physical_pars_fragment)
    const light='reflectedLight.directDiffuse += irradiance * '
    if(text.split(light).length===2)text=text.replace(light,'reflectedLight.directDiffuse += skinDiffuse( irradiance, dotNL, geometryNormal, directLight.direction, directLight.color ) * ')
    // One more term beside each of the two that every light adds, whoever else has changed them.
    const matte='reflectedLight.directDiffuse +=',gloss='reflectedLight.directSpecular +=',paint=text.includes('material.diffuseContribution')?'material.diffuseContribution':'material.diffuseColor'
    text=once(text,matte,'reflectedLight.directDiffuse += skinUnder( directLight.direction, directLight.color ) * RECIPROCAL_PI * '+paint+';\n\t'+matte)
    text=once(text,gloss,'reflectedLight.directSpecular += directLight.color * skinFilm( geometryNormal, geometryViewDir, directLight.direction, dotNL );\n\t'+gloss)
    // A crowd goes without the second look at the shadow.
    if(detail)text=text.replace('#include <lights_fragment_begin>',()=>ShaderChunk.lights_fragment_begin.replace(SHADED,past))
    s.fragmentShader='#define SKIN_DETAIL '+detail+'\n'+(text.includes('whorlDull')?'#define SKIN_DULL\n':'')+declarations+(text.includes('skinRow')?'#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\nuniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];\n#endif\n':'')+text.replace('#include <lights_physical_fragment>',()=>fragment)
  }
  const update=()=>read().forEach((b,i)=>joints[3*i+1].w=b)
  update()
  const skin={
    // Why the skin is not drawn, or null. A card short of textures is only found out at the first frame.
    skipped:null,
    hand,area,update,
    // How far each joint has closed, 0 to 1.
    get bends(){return joints.filter((_,i)=>i%3===1).map(v=>v.w)},
    get look(){return {...look,spots:spotted()}},
    set(o){const {depth:d=depth,...rest}=o;checkNames(rest,look);checkLook({...look,...rest});checkDepth(d);Object.assign(look,rest);set(d)},
    get depth(){return depth},set depth(v){set(v)},
    // 0 leaves no trace of the skin, 1 is all of it. As on ridges and creases.
    get growth(){return grown.value},set growth(v){checkGrowth(v);grown.value=v},
    dispose(){
      if(g.attributes.skinChart===A){g.deleteAttribute('skinChart');g.deleteAttribute('skinField')}
      if(m.onBeforeCompile===hook)m.onBeforeCompile=prev
      if(m.customProgramCacheKey===cache)m.customProgramCacheKey=key
      net.done();m.needsUpdate=true
    }
  }
  m.onBeforeCompile=hook;m.customProgramCacheKey=cache;m.needsUpdate=true
  for(const k in look)Object.defineProperty(skin,k,{enumerable:true,get:()=>skin.look[k],set:v=>skin.set({[k]:v})})
  return skin
}
