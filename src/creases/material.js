import {BufferAttribute,DataTexture,DataUtils,HalfFloatType,LinearFilter,LinearMipmapLinearFilter,RGBAFormat,Vector3,Vector4} from 'three'
import {jointGLSL,jointDeclGLSL,carvedAskGLSL} from './joints.js'
import {ASK} from './carved.js'

const num=n=>(n=+n.toFixed(5),Number.isInteger(n)?n+'.':String(n))

const ramp=(lo,hi,v)=>{const t=Math.min(1,Math.max(0,(v-lo)/(hi-lo)));return t*t*(3-2*t)}

// Pack a palm layer ({size, height in mm, valley 0..1}, the same object
// whorl-three accepts in its palm slot) for this package's own shader.
// RG: height gradient in mm per chart unit. B: valley. A: free.
// Returns every mip level as floats; the first is the full map.
export function packLayer(layer){
  const {size:n,height:h,valley}=layer
  if(!Number.isInteger(n)||n<8||n>4096||!(h instanceof Float32Array)||h.length!==n*n||(valley&&valley.length!==n*n))
    throw TypeError('A palm layer is {size, height: Float32Array(size*size), valley?}')
  const data=new Float32Array(n*n*4)
  const k=.5*n/100
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const q=y*n+x,o=4*q
    data[o]=k*(h[y*n+Math.min(n-1,x+1)]-h[y*n+Math.max(0,x-1)])
    data[o+1]=k*(h[Math.min(n-1,y+1)*n+x]-h[Math.max(0,y-1)*n+x])
    data[o+2]=valley?Math.min(1,Math.max(0,valley[q])):0
    data[o+3]=1
  }
  return mips(data,n)
}

// Averaging the gradient is the gradient of the averaged height, so each
// level shades like the relief seen from further away.
function mips(data,size){
  const levels=[{data,size}]
  while(size>1){
    const half=Math.max(1,size>>1),next=new Float32Array(half*half*4)
    for(let y=0;y<half;y++)for(let x=0;x<half;x++)for(let c=0;c<4;c++){
      const x1=Math.min(size-1,2*x+1),y1=Math.min(size-1,2*y+1)
      next[4*(y*half+x)+c]=.25*(data[4*(2*y*size+2*x)+c]+data[4*(2*y*size+x1)+c]+data[4*(y1*size+2*x)+c]+data[4*(y1*size+x1)+c])
    }
    levels.push({data:next,size:half})
    data=next;size=half
  }
  return levels
}

// The major folds alone, at half size, for deepening with pose.
// RG: gradient. B: which fold, 1 to 3. A: how far inside the fold.
export function packFolds(layer){
  const {relief,owner}=layer.folds,N=layer.size,n=N>>1,h=new Float32Array(n*n),data=new Float32Array(n*n*4),k=.5*n/100
  const sum=(a,x,y)=>.25*(a[2*y*N+2*x]+a[2*y*N+2*x+1]+a[(2*y+1)*N+2*x]+a[(2*y+1)*N+2*x+1])
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)h[y*n+x]=sum(relief,x,y)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const o=4*(y*n+x)
    data[o]=k*(h[y*n+Math.min(n-1,x+1)]-h[y*n+Math.max(0,x-1)])
    data[o+1]=k*(h[Math.min(n-1,y+1)*n+x]-h[Math.max(0,y-1)*n+x])
    data[o+2]=sum(owner,x,y)
    data[o+3]=Math.min(1,Math.max(0,-h[y*n+x]/.45))
  }
  return mips(data,n)
}

const half=floats=>{const out=new Uint16Array(floats.length);for(let i=0;i<out.length;i++)out[i]=DataUtils.toHalfFloat(floats[i]);return out}
function texture(levels,blank){
  if(!levels){
    const t=new DataTexture(half(blank),1,1,RGBAFormat,HalfFloatType)
    t.minFilter=t.magFilter=LinearFilter;t.needsUpdate=true
    return t
  }
  const chain=levels.map(({data,size})=>({data:half(data),width:size,height:size}))
  const t=new DataTexture(chain[0].data,chain[0].width,chain[0].height,RGBAFormat,HalfFloatType)
  t.mipmaps=chain
  t.generateMipmaps=false
  t.minFilter=LinearMipmapLinearFilter
  t.magFilter=LinearFilter
  t.anisotropy=4
  t.needsUpdate=true
  return t
}
const palmTexture=layer=>texture(layer&&packLayer(layer),[0,0,0,1])
const foldTexture=layer=>texture(layer?.folds&&packFolds(layer),[0,0,2,0])

// Where the palm chart applies on this mesh: palm-facing skin between the
// wrist and the finger bases. One weight per vertex, or -1 where the
// caller's include() left the vertex out altogether.
function palmMask(geometry,hand,include){
  const {position,normal}=geometry.attributes,{palm,unitsPerMM}=hand
  const wrist=new Vector3(...palm.wrist),across=new Vector3(...palm.across),forward=new Vector3(...palm.forward),face=new Vector3(...palm.normal)
  const out=new Float32Array(position.count),q=new Vector3(),n=new Vector3()
  for(let i=0;i<position.count;i++){
    if(include&&!include(i)){out[i]=-1;continue}
    q.fromBufferAttribute(position,i).sub(wrist).divideScalar(unitsPerMM)
    n.fromBufferAttribute(normal,i).normalize()
    const x=(q.dot(across)-palm.offset)/palm.width,y=q.dot(forward)/palm.length,z=q.dot(face)/palm.width
    const mound=ramp(4,26,hand.landmarks?.secondThumb?Math.abs(x):-x)*ramp(78,54,y)
    // The palm has its edges and the back of the hand to stop the chart,
    // so a steep slope inside it, as on the thumb mound, still counts.
    out[i]=ramp(.04,.3,n.dot(face))*ramp(49,38,Math.abs(x))*ramp(-12,-7,y)*ramp(90,80,y)
      *ramp(-32,-18,z)*ramp(58+18*mound,42+16*mound,z)
  }
  return out
}

// A crease at rest is the colour of the skin around it and reads through
// its shape alone. TONE is an optional tint for a look that wants one
// (the tone option, off by default). SHADE is the little light a fold
// loses once a pose has actually closed it.
const TONE=[.24,.4,.42],DULL=.22,SHADE=[.15,.2,.21]

let binds=0

// Where the creases are and how deep, worked out early: straight after
// the surface normal is set up, ahead of every layer that patches the
// material at the lighting setup. Another layer's ridges have to know
// where the skin folds before they are drawn (whorl-three: whorlValley),
// whichever of the two was bound first. Nothing is changed here but this
// package's own globals and that one value.
//
// All derivatives precede divergent branches. Chart coordinates ride on
// the bind mesh, so skinning and morph targets carry the creases along.
const early=(styles,count,carved)=>`
{
  vec2 creaseXY=vCreasePalm.xy;${carved?`
  // Distance to the nearest line the mesh carries, and its change across a pixel.
  float creaseCD=vCreaseCarve.x,creaseCF=length(vec2(dFdx(creaseCD),dFdy(creaseCD)));`:''}
  vec2 creaseDX=dFdx(creaseXY),creaseDY=dFdy(creaseXY);
  float creaseZX=dFdx(vCreasePalm.z),creaseZY=dFdy(vCreasePalm.z);
  // Height gradient per pixel, in millimetres, and how folded the skin is.
  vec2 creaseG=vec2(0.);
  // How far ridges drawn by another layer should part at this pixel. Only
  // the joint creases ask: a palm fold parts the ridges through the host's
  // palm slot, which carries its own valley.
  float creasePart=0.;
  float creaseW=vCreasePalm.w;
  // How much of the palm relief a host is drawing at this pixel. A host
  // does not draw it everywhere: whorl-three leaves it out where its
  // finger charts take over, near the wrist, and as the hand gets small
  // on screen. This hook draws whatever is left.
  float creaseHost=creaseShare.z;
  #ifdef WHORL_PALM_SHARE
  creaseHost*=whorlPalmShare();
  #endif
  // creaseGrowth scales everything this hook draws, colours and asks, 0
  // to 1, so creases grow in with ridges that grow. The palm relief a
  // host draws grows with the host, and the host's share counts what has
  // yet to grow there as drawn, so only what is left here is scaled.
  float creaseMine=(creaseShare.x+creaseShare.z-creaseHost)*creaseGrowth;
  if(creaseW>.001){
    vec4 creaseT=textureGrad(creasePalm,(creaseXY+vec2(50.,10.))*.01,creaseDX*.01,creaseDY*.01);
    creaseG+=creaseW*creaseMine*vec2(dot(creaseT.rg,creaseDX),dot(creaseT.rg,creaseDY));
    creaseV=creaseT.b*creaseW*creaseShare.y*creaseGrowth;
    // Folds the pose has closed run deeper, each by its own amount.
    if(creaseFlex.w>0.){
      vec4 creaseF=textureGrad(creaseFolds,(creaseXY+vec2(50.,10.))*.01,creaseDX*.01,creaseDY*.01);
      float creaseMore=creaseGrowth*(creaseFlex.x*clamp(2.-creaseF.b,0.,1.)+creaseFlex.y*clamp(1.-abs(creaseF.b-2.),0.,1.)+creaseFlex.z*clamp(creaseF.b-2.,0.,1.));
      creaseG+=creaseW*creaseMore*vec2(dot(creaseF.rg,creaseDX),dot(creaseF.rg,creaseDY));
      creaseShut=min(1.,creaseMore*creaseF.a)*creaseW;
    }
  }
  ${jointGLSL(styles,count)}${carved?`
  // Lines the mesh carries in its own shape: nothing is drawn, the ridges
  // are only asked to part along them.
  float creaseCK=smoothstep(${num(ASK[0])},${num(ASK[1])},vCreaseCarve.y*creaseCarvedDepth);
  if(creaseCK>.001)creasePart=max(creasePart,creaseGrowth*creaseCarved*creaseCarvedAsk(creaseCD,creaseCF,creaseCK));`:''}
  creaseSlope=creaseG;
  #ifdef WHORL_VALLEY
  whorlValley=max(whorlValley,creasePart);
  #endif
}`

// Colour and roughness, at the lighting setup.
const colour=`
{
  float creaseInk=creaseTone*pow(creaseV,1.8);
  diffuseColor.rgb*=1.-vec3(${TONE})*creaseInk-creaseShade*vec3(${SHADE})*creaseShut;
  roughnessFactor=clamp(roughnessFactor+${DULL}*creaseInk,.05,1.);
}`

// The relief itself goes in later than the colour: after everything that
// patches the material ahead of the lighting setup, whichever order the
// hooks were bound in. whorl-three eases the normal back toward the plain
// surface under its prints and would flatten a crease that got in first.
const relief=`
{
  vec3 creasePX=dFdx(-vViewPosition),creasePY=dFdy(-vViewPosition);
  vec3 creaseBX=cross(creasePY,normal),creaseBY=cross(normal,creasePX);
  float creaseDet=dot(creasePX,creaseBX);
  // Where nothing is drawn the normal is left exactly as it came.
  if(abs(creaseDet)>1.e-16&&(creaseSlope.x!=0.||creaseSlope.y!=0.)){
    // Skin a pose has bunched up carries a steeper relief. Stop short of
    // a wall, where the shading would break up.
    vec3 creaseTilt=creaseMM*vCreaseScale*(creaseSlope.x*creaseBX+creaseSlope.y*creaseBY)/creaseDet;
    normal=normalize(normal-creaseTilt*min(1.,1.7/max(1.e-6,length(creaseTilt))));
  }
}`

const vertex=count=>`
  vec3 creaseQ=(creaseRest.xyz-creaseWrist)/creaseFrame.x;
  vCreasePalm=vec4((dot(creaseQ,creaseAcross)-creaseFrame.w)/creaseFrame.y,dot(creaseQ,creaseForward)/creaseFrame.z,dot(creaseQ,creaseFace)/creaseFrame.y,max(0.,creaseRest.w));
  #ifdef USE_SKINNING
  {mat3 s_=mat3(modelMatrix*skinMatrix);vCreaseScale=max(length(s_[0]),max(length(s_[1]),length(s_[2])));}
  #else
  vCreaseScale=length(modelMatrix[0].xyz);
  #endif
  // Whether any joint crease can reach this vertex. The fragment shader
  // skips its joint loop where this is zero, which is most of the hand.
  vec3 creaseAt=vec3(dot(creaseQ,creaseAcross),dot(creaseQ,creaseForward),dot(creaseQ,creaseFace));
  vCreaseJointW=0.;
  for(int i=0;i<${count};i++){
    if(i>=creaseJointCount)break;
    vec3 q=creaseAt-creaseJointAt[i].xyz,axis=creaseJointAxis[i].xyz;
    float v=dot(q,axis);
    vCreaseJointW=max(vCreaseJointW,step(abs(v),creaseJointAxis[i].w)*step(length(q-v*axis),1.75*creaseJointAt[i].w));
  }
  vCreaseJointW*=step(0.,creaseRest.w);`

// Patch the material and add one vertex attribute, or two or three when
// the mesh carries creases of its own (carve, from carvedField: field, the
// line that asks most and its depth, two floats a vertex, and bend, how
// far the normal turns to lose the carved lines, three). Returns the
// pieces the public handle drives. Owns every GLSL name starting with
// crease or vCrease, and the creaseRest, creaseCarve and creaseSoft
// attributes.
export function patch(mesh,hand,{layer,include,joints=[],styles=[],knuckles=1,tone=0,shade=1,sharing=false,carve=null,carvedDepth=1}={}){
  const {geometry:g,material:m}=mesh
  if(!g.attributes.normal)g.computeVertexNormals()
  const rest=g.attributes.position,mask=palmMask(g,hand,include)
  const attr=new BufferAttribute(new Float32Array(rest.count*4),4)
  for(let i=0;i<rest.count;i++)attr.setXYZW(i,rest.getX(i),rest.getY(i),rest.getZ(i),mask[i])
  g.setAttribute('creaseRest',attr)
  const carved=carve?new BufferAttribute(carve.field,2):null,soft=carve?.bend?new BufferAttribute(carve.bend,3):null
  if(carved)g.setAttribute('creaseCarve',carved)
  if(soft)g.setAttribute('creaseSoft',soft)
  // Uniform arrays are as long as the joint list; GLSL has no empty array.
  const count=Math.max(1,joints.length)
  const {palm}=hand,pad=fill=>Array.from({length:count},(_,i)=>new Vector4(...(fill(joints[i])??[0,0,0,0])))
  const uniforms={
    creasePalm:{value:palmTexture(layer)},
    creaseFolds:{value:foldTexture(layer)},
    // How much deeper each palm fold runs: distal, proximal, thenar. w: any.
    creaseFlex:{value:new Vector4(0,0,0,0)},
    creaseMM:{value:hand.unitsPerMM},
    creaseWrist:{value:new Vector3(...palm.wrist)},
    creaseAcross:{value:new Vector3(...palm.across)},
    creaseForward:{value:new Vector3(...palm.forward)},
    creaseFace:{value:new Vector3(...palm.normal)},
    creaseFrame:{value:new Vector4(hand.unitsPerMM,palm.width,palm.length,palm.offset)},
    // x: palm relief drawn here. y: palm fold mask read here.
    // z: a host draws the palm relief. w: joint creases.
    creaseShare:{value:new Vector4(sharing?0:1,1,sharing?1:0,1)},
    creaseKnuckle:{value:knuckles},
    // How many times deeper than the rest the lines across the digits are.
    creaseJointDeep:{value:1},
    // 1 when the host thins its ridges along a ramp (whorl-three contract 5).
    creaseTaper:{value:0},
    creaseTone:{value:tone},
    creaseShade:{value:shade},
    // How far grown in everything drawn here is, 0 (no trace) to 1.
    creaseGrowth:{value:1},
    // 1 while lines the mesh carries ask the ridges to part.
    creaseCarved:{value:1},
    // How much of the carved lines' depth is drawn, 0 to 1.
    creaseCarvedDepth:{value:carvedDepth},
    creaseJointCount:{value:joints.length},
    creaseJointAt:{value:pad(j=>j&&[...j.at,j.radius])},
    creaseJointAxis:{value:pad(j=>j&&[...j.axis,j.range])},
    creaseJointUp:{value:pad(j=>j&&[...j.up,j.kind])},
    // x: seed, y: flexion from 0 to 1, z: size, w: which side the mesh
    // carries in its own shape (1 folding side, 2 back)
    creaseJointInfo:{value:pad(j=>j&&[j.seed,0,j.size,(j.carved?.front?1:0)+(j.carved?.back?2:0)])}
  }
  const previous=m.onBeforeCompile,key=m.customProgramCacheKey
  // Three.js reuses a compiled program, uniforms included, whenever the
  // key repeats. A fresh key per bind keeps a rebind from inheriting the
  // uniforms of the bind before it.
  const id=++binds
  const cache=function(){return key.call(this)+'/creases-1/'+id}
  function hook(shader,renderer){
    previous.call(this,shader,renderer)
    Object.assign(shader.uniforms,uniforms)
    const vary=`varying vec4 vCreasePalm; varying float vCreaseScale,vCreaseJointW;${carved?' varying vec2 vCreaseCarve;':''}
      uniform vec4 creaseFrame; uniform int creaseJointCount; uniform vec4 creaseJointAt[${count}],creaseJointAxis[${count}],creaseJointUp[${count}];\n`
    // A carved line drawn shallower: the normal turned part way to the
    // normal of the skin without it, before morphs and skinning.
    const normals='#include <beginnormal_vertex>',bent=soft&&shader.vertexShader.includes(normals)
    shader.vertexShader=vary+'attribute vec4 creaseRest; uniform vec3 creaseWrist,creaseAcross,creaseForward,creaseFace;\n'+(carved?'attribute vec2 creaseCarve;\n':'')+
      (bent?'attribute vec3 creaseSoft; uniform float creaseCarved,creaseCarvedDepth;\n':'')+
      shader.vertexShader.replace(normals,bent?normals+'\n  objectNormal=normalize(objectNormal+creaseCarved*(1.-creaseCarvedDepth)*creaseSoft);':normals)
        .replace('#include <begin_vertex>','#include <begin_vertex>\n'+vertex(count)+(carved?'\n  vCreaseCarve=creaseCarve;':''))
    const lights='#include <lights_physical_fragment>',begin='#include <lights_fragment_begin>',maps='#include <normal_fragment_maps>'
    let body=shader.fragmentShader
    const first=early(styles,count,!!carved)
    if(body.includes(lights)&&body.includes(begin))body=body.replace(maps,maps+'\n'+first).replace(lights,colour+'\n'+lights).replace(begin,relief+'\n'+begin)
    else body=body.replace(maps,maps+'\n'+first+colour+relief)
    shader.fragmentShader=vary+`uniform sampler2D creasePalm,creaseFolds; uniform float creaseMM,creaseKnuckle,creaseJointDeep,creaseTone,creaseShade,creaseGrowth,creaseTaper,creaseCarved,creaseCarvedDepth; uniform vec4 creaseShare,creaseFlex; uniform vec4 creaseJointInfo[${count}];
      // creaseV: how folded the skin is at rest. creaseShut: how far a pose has closed it.
      vec2 creaseSlope=vec2(0.); float creaseV=0.,creaseShut=0.;\n`+jointDeclGLSL+'\n'+(carved?carvedAskGLSL+'\n':'')+body
  }
  m.onBeforeCompile=hook;m.customProgramCacheKey=cache;m.needsUpdate=true
  function setLayer(next){
    uniforms.creasePalm.value.dispose();uniforms.creaseFolds.value.dispose()
    uniforms.creasePalm.value=palmTexture(next);uniforms.creaseFolds.value=foldTexture(next)
  }
  function dispose(){
    // If another layer hooked in after this one, the hook cannot be
    // taken out of the chain. Zero its effect instead.
    uniforms.creaseShare.value.set(0,0,0,0);uniforms.creaseFlex.value.set(0,0,0,0);uniforms.creaseCarved.value=0
    setLayer(null)
    if(m.onBeforeCompile===hook)m.onBeforeCompile=previous
    if(m.customProgramCacheKey===cache)m.customProgramCacheKey=key
    if(g.attributes.creaseRest===attr)g.deleteAttribute('creaseRest')
    if(carved&&g.attributes.creaseCarve===carved)g.deleteAttribute('creaseCarve')
    if(soft&&g.attributes.creaseSoft===soft)g.deleteAttribute('creaseSoft')
    m.needsUpdate=true
  }
  // Hand the palm relief over to a host that draws it, or take it back.
  function share(on){
    const w=uniforms.creaseShare.value.w
    uniforms.creaseShare.value.set(on?0:1,1,on?1:0,w)
  }
  return {uniforms,setLayer,share,dispose,hook,mask}
}
