// A generated relief and a shader shared by the Three.js package, the
// website's atlas worker and the parametric hand. No camera or photo data.
// The caller owns each new atlas. Call this exactly once before packing it.
export const studioMaterial={
  "map": {
    "depth": 0.251,
    "fine": 1.29,
    "seed": 32
  },
  "height": 0.74,
  "k": [
    -0.51,
    0.36,
    0.225
  ],
  "power": 2.42,
  "fill": 0.47,
  "rim": 1.5,
  "room": 0.32,
  "keyTone": "#fff7ee",
  "v": 0.94,
  "major": 1.31,
  "micro": 3.97,
  "cleft": 1.11,
  "swell": 3.16,
  "hair": 1.45,
  "knee": 0.079,
  "variation": 0.074,
  "occlusion": [
    0.29,
    0.24,
    0.149
  ],
  "tissue": 0.86,
  "span": 84,
  "roughness": 0.57,
  "specular": 0.806
}

function softenPaths({size:n,height,valley,folds:{relief,owner}},amount){
 if(!amount)return
 let seed=71131
 const grid=Float32Array.from({length:128*128},()=>((seed=(Math.imul(1664525,seed)+1013904223)|0)/2147483648))
 const mix=(a,b,t)=>a+(b-a)*t
 function sample(src,i,w,a,b){
  return mix(mix(src[i],src[i+1],a),mix(src[i+w],src[i+w+1],a),b)
 }
 function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j
  return sample(grid,i+128*j,128,u*u*(3-2*u),v*v*(3-2*v))
 }
 // Delay writes just far enough that no bilinear sample can read its own
 // output. This avoids taking four full-resolution copies in the editor.
 const reach=Math.ceil(1.36*amount*n/100),fields=[height,valley,relief,owner]
 const rows=Array.from({length:reach+1},()=>fields.map(()=>new Float32Array(n)))
 for(let y=0;y<n+reach;y++){
  if(y<n){
   const out=rows[y%rows.length],v=100*y/n
   for(let x=0;x<n;x++){
    const q=y*n+x
    if(!height[q]){
     for(let j=0;j<4;j++)out[j][x]=fields[j][q]
     continue
    }
    const u=100*x/n,scale=amount*n/100
    const px=x+scale*(noise(u*.6,v*.6)+.36*noise(u*1.2,v*1.2))
    const py=y+scale*(noise(u*.6+54,v*.6+12)+.36*noise(u*1.2+6,v*1.2))
    // The atlas has an empty margin. Clamp even on a coarse draft map.
    const sx=Math.min(n-1.00001,Math.max(0,px)),sy=Math.min(n-1.00001,Math.max(0,py))
    const ix=Math.floor(sx),iy=Math.floor(sy),index=iy*n+ix
    const strength=1+amount*1.35*noise(u*.77+11,v*.75+21)
    for(let j=0;j<4;j++)out[j][x]=sample(fields[j],index,n,sx-ix,sy-iy)*(j===3?1:strength)
   }
  }
  if(y>=reach){
   const row=rows[(y-reach)%rows.length]
   for(let j=0;j<4;j++)fields[j].set(row[j],(y-reach)*n)
  }
 }
}
// Approximate a Gaussian with three sliding box filters. The broad depression
// goes into the normal map, never into pigment or the joint close-up controls.
function broadFold(input,n){
 const radius=Math.max(1,Math.round(1.85*n/100)),weight=1/(2*radius+1)
 const a=new Float32Array(n*n),b=new Float32Array(n*n)
 function pass(src,dst,stride,step){
  for(let j=0;j<n;j++){
   const q=j*stride
   let sum=0
   for(let i=0;i<=radius;i++)sum+=src[q+i*step]
   for(let i=0;i<n;i++){
    dst[q+i*step]=sum*weight
    if(i>=radius)sum-=src[q+(i-radius)*step]
    if(i+radius+1<n)sum+=src[q+(i+radius+1)*step]
   }
  }
 }
 for(let k=0;k<3;k++){
  pass(k?b:input,a,n,1)
  pass(a,b,1,n)
 }
 return b
}
function ease(t){
 t=Math.max(0,Math.min(1,t))
 return t*t*(3-2*t)
}
// Bend gradually into a main fold. A little extra relief keeps the hairlines
// visible, but amplifying the narrow core by the same amount makes a cut.
export function shapeStudioPalm(data,opt=studioMaterial) {
 const size=data.size
 softenPaths(data,opt.variation)
 const {height:h,valley,folds:{relief:bed}}=data,wide=broadFold(bed,size)
 for(let y=0,i=0;y<size;y++){
  const taper=.65+.35*ease((100*y/size-12)/22)
  for(let x=0;x<size;x++,i++){
   const main=bed[i],fine=h[i]-main,near=ease((-main-.005)/.078)
   const micro=opt.micro+(opt.cleft-opt.micro)*near
   const primary=main*opt.major+wide[i]*opt.swell
   h[i]=taper*(primary+micro*fine/(1+.18*Math.abs(fine)/opt.knee))
   valley[i]=taper*Math.min(.985,valley[i]*opt.v*(opt.hair+(1-opt.hair)*near))
   bed[i]*=taper
  }
 }
 // Softly roll off large local slopes. The image stores two centered differences.
 const max=.104, delta=max*2
 for(let pass=0;pass<5;pass++){
  let changed=0
  for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++,i++){
   if(x>=2){
    const d=h[i]-h[i-2]
    if(Math.abs(d)>delta){const b=.5*(d-Math.sign(d)*delta);h[i]-=b;h[i-2]+=b;changed++}
   }
   if(y>=2){
    const d=h[i]-h[i-2*size]
    if(Math.abs(d)>delta){const b=.5*(d-Math.sign(d)*delta);h[i]-=b;h[i-2*size]+=b;changed++}
   }
  }
  if(!changed)break
 }
 return data
}
// Soft, hand-space variation only. No screen-space paint or photographic samples.
// Faint warmth over the pads, less colour in the central hollow, broken
// diffuse and roughness at several spatial frequencies in the palm chart.
export function studioShader(sh,tissue=studioMaterial.tissue,ratio=studioMaterial.height/.81,occlusion=studioMaterial.occlusion){
 // The flex texture already carries the broad fold depth in its alpha
 // channel. Sample it at rest too. Multiplying by growth keeps a disabled
 // crease fully invisible during a wipe, including in the colour bake.
 const guard='if(creaseFlex.w>0.){',fold='creaseShut=min(1.,creaseMore*creaseF.a)*creaseW;'
 if(!sh.fragmentShader.includes(guard)||!sh.fragmentShader.includes(fold))throw Error('Whorl crease shading hook moved')
 sh.uniforms.filmOcclusion={value:occlusion}
 sh.fragmentShader='uniform vec3 filmOcclusion;\n'+sh.fragmentShader
  .replace(guard,'if(creaseFlex.w>0. || creaseGrowth>0.){')
  .replace(fold,fold+`
     float bed=clamp(.45*creaseF.a/.145,0.,1.);
     float cavity=dot(filmOcclusion,vec3(bed*bed,bed*creaseT.b,creaseT.b));
     diffuseColor.rgb*=exp(-creaseW*creaseGrowth*cavity*vec3(.84,1.,.98));
  `)
 const insert='float handPad=(1.-ours)*grown*step'
 if(!sh.fragmentShader.includes(insert))throw Error('Whorl palm shading hook moved')
 sh.uniforms.filmTissue={value:tissue}
 const tall='sharp*=ridgeTall*patchy',grain='float handPad=(1.-ours)*grown*step(1.5,ridgeScale)*min(1.,ridgeTall)'
 if(!sh.fragmentShader.includes(tall)||!sh.fragmentShader.includes(grain))throw Error('Palm relief shader changed')
 const h=ratio.toFixed(8)
 sh.fragmentShader=sh.fragmentShader.replace(tall,'sharp*='+h+'*ridgeTall*patchy')
  .replace(grain,grain.replace('ridgeTall',h+'*ridgeTall'))
 sh.fragmentShader='uniform float filmTissue;\n'+sh.fragmentShader.replace(insert,`
 if(filmTissue>.0001 && layer>0. && onP>.001){
   vec2 pc=held*100.-vec2(50.,10.);
   float padGate=(1.-smoothstep(73.,87.,pc.y))*smoothstep(-6.,14.,pc.y);
   float tissueWeight=filmTissue*padGate*min(1.,onP*1.25)*(1.-ours);
   float weight=tissueWeight*fadeP;
   // Only the palmar surface gets the lift in pink and blue. Keep the same
   // color when zoomed out, including at the end of a fast camera move.
   diffuseColor.rgb*=exp(tissueWeight*vec3(.102,.135,.25));
   vec3 mott=whorlLump(pc*.207+14.);
   vec3 stain=whorlLump(pc*.56+22.);
   vec3 dots=whorlLump(pc*1.41-6.);
   vec2 d=pc+1.4*vec2(mott.x,stain.x);
   vec2 u=(d-vec2(-24.,32.))/vec2(15.,22.);
   vec2 a=(d-vec2(27.,34.))/vec2(13.,25.);
   vec2 b=(d-vec2(2.,68.))/vec2(33.,10.);
   vec2 h=(d-vec2(3.,43.))/vec2(17.,15.);
   float zones=.9*exp(-dot(u,u))+.64*exp(-dot(a,a))+.83*exp(-dot(b,b));
   float shallow=exp(-dot(h,h));
   float wash=.65*mott.x+.36*stain.x+.20*dots.x;
   vec3 red=vec3(.051,-.20,-.112);
   vec3 pale=vec3(.024,.046,.066);
   diffuseColor.rgb*=exp(weight*(red*(zones-.24+.77*wash)+pale*shallow+vec3(.045*stain.x+.033*dots.x)));
   roughnessFactor=clamp(roughnessFactor+weight*(.026*mott.x+.047*stain.x+.035*dots.x),.1,.98);
 }
 `+insert)
}

export function installStudio(m){
 const compile=m.onBeforeCompile,prior=m.customProgramCacheKey
 const roughness=m.roughness,specular=m.specularIntensity
 const next=function(shader,renderer) {
   compile.call(this,shader,renderer)
   studioShader(shader)
 }
 const cache=()=>prior.call(m)+'/studio/v1'
 m.roughness=studioMaterial.roughness
 if(m.isMeshPhysicalMaterial)m.specularIntensity=studioMaterial.specular
 m.onBeforeCompile=next
 m.customProgramCacheKey=cache
 m.needsUpdate=true
 return {dispose(){
   if(m.onBeforeCompile===next)m.onBeforeCompile=compile
   if(m.customProgramCacheKey===cache)m.customProgramCacheKey=prior
   if(m.roughness===studioMaterial.roughness)m.roughness=roughness
   if(m.isMeshPhysicalMaterial&&m.specularIntensity===studioMaterial.specular)m.specularIntensity=specular
   m.needsUpdate=true
 }}
}
