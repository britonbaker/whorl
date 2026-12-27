import {BufferAttribute,BufferGeometry,Color,Texture,GLSL3,LinearFilter,LinearMipmapLinearFilter,Mesh,MeshPhysicalMaterial,MeshStandardMaterial,NearestFilter,NoBlending,NoToneMapping,OrthographicCamera,PlaneGeometry,ShaderMaterial,SRGBColorSpace,TangentSpaceNormalMap,Vector2,Vector4,WebGLRenderTarget} from 'three'
// Turns Whorl into ordinary textures: color, relief, and shine with shadow and metal. After that the hand is a plain mesh
// with a plain material. It can be saved as a GLB for Unity, Unreal, Godot or Blender, drawn by any renderer, or cloned.
//
//   await whorl.bake(renderer, {size: 4096})
//
// size: 2048 keeps every ridge; 4096 is for close-ups, 1024 or 512 for a crowd. small saves the relief as JPEG too, at about a
// third of the file. The hand is drawn flat, with the very shader it has on screen, so what is baked is what was seen.
async function layFlat(job){
  const worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
  try{
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=e=>reject(Error(e.message||'Could not load bake worker'))
      worker.postMessage(job)
    })
  }finally{worker.terminate()}
}
const plain=a=>{const o=new Float32Array(3*a.count);for(let i=0;i<a.count;i++){o[3*i]=a.getX(i);o[3*i+1]=a.getY(i);o[3*i+2]=a.getZ(i)}return o}
const pick=(a,from)=>{const n=a.itemSize,o=new BufferAttribute(new (a.array.constructor)(from.length*n),n,a.normalized);o.gpuType=a.gpuType??o.gpuType;for(let i=0;i<from.length;i++)for(let c=0;c<n;c++)o.array[i*n+c]=a.isInterleavedBufferAttribute?a.data.array[from[i]*a.data.stride+a.offset+c]:a.array[from[i]*n+c];return o}
// The same points, some of them twice where the skin is cut, with their place on the texture.
function recut(g,{uv,index,from}){
  const o=new BufferGeometry();for(const k in g.attributes)o.setAttribute(k,pick(g.attributes[k],from))
  for(const k in g.morphAttributes)o.morphAttributes[k]=g.morphAttributes[k].map(a=>pick(a,from))
  o.morphTargetsRelative=g.morphTargetsRelative;o.setIndex(new BufferAttribute(from.length<65536?Uint16Array.from(index):index,1));o.setAttribute('whorlFlat',new BufferAttribute(uv,2));return o
}
const FACING='normalize(vViewPosition)'
// The same material again, only drawn flat: where a point goes is its place on the texture, and what comes out is not light but what the light would have met.
function flatten(m,u){
  const flat=m.clone(),prev=m.onBeforeCompile,key=m.customProgramCacheKey;if(m.defines)flat.defines={...m.defines}
  flat.onBeforeCompile=function(s,r){
    prev.call(this,s,r);Object.assign(s.uniforms,u)
    s.vertexShader='attribute vec2 whorlFlat;uniform vec4 whorlTile;varying vec3 vWhorlOut;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
{vec3 o=normal;
#ifdef USE_SKINNING
o=(skinMatrix*vec4(o,0.)).xyz;
#endif
vWhorlOut=normalMatrix*o;gl_Position=vec4((whorlFlat*whorlTile.xy+whorlTile.zw)*2.-1.,0.,1.);}`)
    // Seen square on, everywhere.
    s.fragmentShader='uniform int whorlPart;varying vec3 vWhorlOut;\n'+s.fragmentShader.replaceAll(FACING,'normalize(vWhorlOut)').replace('#include <opaque_fragment>',`
{vec3 out_;if(whorlPart==1)out_=mix(1.055*pow(max(diffuseColor.rgb,vec3(0.)),vec3(1./2.4))-.055,12.92*diffuseColor.rgb,vec3(lessThanEqual(diffuseColor.rgb,vec3(.0031308))));
else if(whorlPart==2){float shade=1.;
#ifdef USE_AOMAP
shade=(texture2D(aoMap,vAoMapUv).r-1.)*aoMapIntensity+1.;
#endif
out_=vec3(shade,roughnessFactor,metalnessFactor);}
else{// The frame Three.js itself works out for a normal map on a mesh without tangents.
vec3 n=normalize(vWhorlOut),a=dFdx(-vViewPosition),b=dFdy(-vViewPosition),t=cross(b,n),w=cross(n,a);float d=max(dot(t,t),dot(w,w));
out_=vec3(0.,0.,1.);if(d>0.){mat3 f=mat3(t*inversesqrt(d),w*inversesqrt(d),n);if(abs(determinant(f))>1.e-4)out_=normalize(inverse(f)*normalize(normal));}out_=out_*.5+.5;}
gl_FragColor=vec4(clamp(out_,0.,1.),1.);}`).replace('#include <tonemapping_fragment>','').replace('#include <colorspace_fragment>','').replace('#include <fog_fragment>','').replace('#include <premultiplied_alpha_fragment>','').replace('#include <dithering_fragment>','')
  }
  flat.customProgramCacheKey=()=>key.call(m)+'/whorl-bake';return Object.assign(flat,{transparent:false,blending:NoBlending,alphaTest:0,depthTest:false,wireframe:false})
}
const paint=(fragmentShader,uniforms)=>new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({glslVersion:GLSL3,uniforms,depthTest:false,depthWrite:false,blending:NoBlending,vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'precision highp float;out vec4 o;'+fragmentShader}))

// One hand. → {mesh, color, normal, orm, perMM}
export async function bakeHand(hand,renderer,{size=2048,fine=2,small=false}={}){
  const {mesh}=hand,g=mesh.geometry,m=mesh.material
  if(!renderer?.isWebGLRenderer)throw Error('bake needs the WebGLRenderer that draws the character: whorl.bake(renderer). What comes out works in any renderer.')
  if(![512,1024,2048,4096,8192].includes(size)||size>renderer.capabilities.maxTextureSize)throw RangeError('size must be 512, 1024, 2048, 4096 or 8192, and no more than '+renderer.capabilities.maxTextureSize+' on this graphics card')
  const index=g.index?g.index.array:Uint32Array.from({length:g.attributes.position.count},(_,i)=>i)
  const cut=await layFlat({position:plain(g.attributes.position),normal:plain(g.attributes.normal),index:Uint32Array.from(index),hand:{landmarks:hand.ridges.hand.landmarks},unitsPerMM:hand.ridges.hand.unitsPerMM,gap:8/size})
  if(mesh.geometry!==g||mesh.material!==m)throw Error('The hand changed while it was being baked')
  const drawn=recut(g,cut),u={whorlTile:{value:new Vector4(1,1,0,0)},whorlPart:{value:0}}
  const target=(filter=NearestFilter)=>new WebGLRenderTarget(size,size,{depthBuffer:false,minFilter:filter,magFilter:filter,generateMipmaps:false}),big=target(),half=[target(),target()]
  const from={value:null},corner={value:new Vector2()},step={value:0}
  const shrink=paint(`uniform sampler2D from;uniform vec2 corner;uniform int fine;void main(){ivec2 p=ivec2(gl_FragCoord.xy-corner)*fine;vec4 s=vec4(0.);for(int y=0;y<fine;y++)for(int x=0;x<fine;x++){vec4 c=texelFetch(from,p+ivec2(x,y),0);s+=vec4(c.rgb,1.)*c.a;}o=s.a>0.?vec4(s.rgb/s.a,1.):vec4(0.);}`,{from,corner,fine:{value:fine}})
  // The skin goes on a little past each cut, so that no seam shows from afar.
  const bleed=paint(`uniform sampler2D from;void main(){ivec2 p=ivec2(gl_FragCoord.xy);o=texelFetch(from,p,0);if(o.a>0.)return;vec4 s=vec4(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec2 q=p+ivec2(x,y);if(q.x<0||q.y<0||q.x>=${size}||q.y>=${size})continue;vec4 c=texelFetch(from,q,0);s+=vec4(c.rgb,1.)*c.a;}if(s.a>0.)o=vec4(s.rgb/s.a,1.);}`,{from})
  // A rig can restore its native nail shader after Whorl has fitted the
  // skin. Render each primitive with its own shader into the same atlas.
  // The UV cut keeps the triangle order, including each group boundary.
  const grouped=Array.isArray(m),base=grouped?m[0]:m
  if(grouped)for(const h of g.groups)drawn.addGroup(h.start,h.count,h.materialIndex)
  const camera=new OrthographicCamera(-1,1,1,-1,0,1),flat=grouped?m.map(part=>flatten(part,u)):flatten(m,u)
  // The shader sees the hand from close by, whatever its scale.
  const look=new OrthographicCamera(-1,1,1,-1,0,1);mesh.updateWorldMatrix(true,false);look.position.setFromMatrixPosition(mesh.matrixWorld);look.updateMatrixWorld()
  // The mesh and the renderer are borrowed, and given back before anything is waited for: the page may draw at any time.
  const borrow=draw=>{
    const had={target:renderer.getRenderTarget(),face:renderer.getActiveCubeFace(),level:renderer.getActiveMipmapLevel(),clear:renderer.getClearColor(new Color()),alpha:renderer.getClearAlpha(),auto:renderer.autoClear,tone:renderer.toneMapping},{geometry,material,frustumCulled,visible}=mesh,mask=mesh.layers.mask,kids=mesh.children.filter(c=>c.visible)
    try{renderer.autoClear=true;renderer.toneMapping=NoToneMapping;renderer.setClearColor(0,0);Object.assign(mesh,{geometry:drawn,material:flat,frustumCulled:false,visible:true});mesh.layers.enableAll();for(const k of kids)k.visible=false;return draw()}
    finally{Object.assign(mesh,{geometry,material,frustumCulled,visible});mesh.layers.mask=mask;for(const k of kids)k.visible=true;renderer.setRenderTarget(had.target,had.face,had.level);renderer.setClearColor(had.clear,had.alpha);renderer.autoClear=had.auto;renderer.toneMapping=had.tone}
  }
  const maps=[]
  try{
    // The big shader takes a second or more to build, which is time the page can go on in.
    await borrow(()=>{renderer.setRenderTarget(big);return renderer.compileAsync(mesh,look)})
    for(const part of [0,1,2]){
      const drawnOn=borrow(()=>{
        u.whorlPart.value=part;const [a,b]=half
        for(let y=0;y<fine;y++)for(let x=0;x<fine;x++){
          u.whorlTile.value.set(fine,fine,-x,-y);renderer.setRenderTarget(big);renderer.render(mesh,look)
          const n=size/fine;from.value=big.texture;corner.value.set(x*n,y*n);a.viewport.set(x*n,y*n,n,n);a.scissor.set(x*n,y*n,n,n);a.scissorTest=true;renderer.setRenderTarget(a);renderer.render(shrink,camera)
        }
        a.viewport.set(0,0,size,size);a.scissorTest=false;let on=a,to=b;for(let i=0;i<8;i++){from.value=on.texture;renderer.setRenderTarget(to);renderer.render(bleed,camera);[on,to]=[to,on]}
        return on
      })
      const data=new Uint8Array(4*size*size);await renderer.readRenderTargetPixelsAsync(drawnOn,0,0,size,size,data)
      // Between the pieces: flat, or the average, so that far smaller versions stay clean.
      const rest=[0,0,0];let n=0;for(let i=0;i<data.length;i+=4*97)if(data[i+3]){n++;for(let c=0;c<3;c++)rest[c]+=data[i+c]}const fill=part?rest.map(v=>Math.round(v/Math.max(1,n))):[128,128,255];for(let i=0;i<data.length;i+=4)if(!data[i+3]){data[i]=fill[0];data[i+1]=fill[1];data[i+2]=fill[2];data[i+3]=255}else data[i+3]=255
      // A canvas, since that is what savers of files take. Color and shine are small as JPEG; relief must stay exact.
      const c=globalThis.document?Object.assign(document.createElement('canvas'),{width:size,height:size}):new OffscreenCanvas(size,size);c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.buffer),size,size),0,0)
      const t=new Texture(c);t.flipY=false;t.userData.mimeType=part||small?'image/jpeg':'image/png';t.name='whorl_'+hand.side+'_'+['normal','color','orm'][part];t.magFilter=LinearFilter;t.minFilter=LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(part===1)t.colorSpace=SRGBColorSpace;t.needsUpdate=true;maps.push(t)
    }
  }finally{for(const shader of grouped?flat:[flat])shader.dispose();for(const x of [big,...half])x.dispose();for(const p of [shrink,bleed]){p.geometry.dispose();p.material.dispose()}}
  if(mesh.geometry!==g||mesh.material!==m){for(const x of [drawn,...maps])x.dispose();throw Error('The hand changed while it was being baked')}
  const [normal,color,orm]=maps,geometry=drawn,extra=[];for(const k of OURS)geometry.deleteAttribute(k)
  geometry.deleteAttribute('uv3');for(const [k,to] of [['uv2','uv3'],['uv1','uv2'],['uv','uv1']])if(geometry.attributes[k]){geometry.setAttribute(to,geometry.attributes[k]);geometry.deleteAttribute(k)}
  geometry.setAttribute('uv',geometry.attributes.whorlFlat);geometry.deleteAttribute('whorlFlat')
  // Everything else about the material stays: its other textures keep the places they had, one set of UVs further on.
  geometry.clearGroups()
  const material=new (base.isMeshPhysicalMaterial?MeshPhysicalMaterial:MeshStandardMaterial)();material.copy(base)
  for(const k in material)if(material[k]?.isTexture&&!OWN.includes(k)){const t=material[k]=material[k].clone();t.channel++;extra.push(t)}
  Object.assign(material,{name:(base.name||'hand')+'_whorl',map:color,normalMap:normal,normalMapType:TangentSpaceNormalMap,roughnessMap:orm,metalnessMap:orm,aoMap:base.aoMap?orm:null,aoMapIntensity:1,bumpMap:null,roughness:1,metalness:1,vertexColors:false});material.color.set(0xffffff);material.normalScale.set(1,1)
  return {geometry,material,color,normal,orm,extra,perMM:cut.perMM*size}
}
const OWN=['map','normalMap','roughnessMap','metalnessMap','aoMap','bumpMap','envMap']
export const OURS=['ridgeChart','ridgeCoverage','ridgeLink','creaseRest','creaseCarve','creaseCarved','creaseSoft','tonePigment','skinChart','skinField']
