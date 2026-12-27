import {BufferAttribute,Color,Vector3,Vector4} from 'three'
import {palmColor,palmThinning,palmLightness,lightness,thin,luminance,nailColor,BROWN,BLOOD} from './model.js'
export {palmColor,palmThinning,palmLightness,lightness,thin,nailColor}

const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const glsl=v=>'vec3('+v.map(x=>x.toFixed(4)).join(',')+')'

// The skin as a net: points in the same place are one, so a UV seam is not an
// edge, and each knows its neighbors and how far off they are in millimetres.
function skinNet(g,unitsPerMM){
  const p=g.attributes.position,n=p.count,index=g.index?.array??Uint32Array.from({length:n},(_,i)=>i)
  let size=1;while(size<2*n)size*=2
  const of=new Int32Array(n).fill(-1),at=new Int32Array(n),slot=new Int32Array(size).fill(-1),Q=new Float64Array(3*n);let N=0
  for(let t=0;t<index.length;t++){
    const i=index[t];if(of[i]>=0)continue
    const x=Math.round(p.getX(i)*1e7),y=Math.round(p.getY(i)*1e7),z=Math.round(p.getZ(i)*1e7)
    let h=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791))&(size-1),j
    while((j=slot[h])>=0&&!(Q[3*j]===x&&Q[3*j+1]===y&&Q[3*j+2]===z))h=(h+1)&(size-1)
    if(j<0){j=slot[h]=N++;at[j]=i;Q[3*j]=x;Q[3*j+1]=y;Q[3*j+2]=z}
    of[i]=j
  }
  const start=new Int32Array(N+1)
  for(let t=0;t<index.length;t++)start[of[index[t]]+1]+=2
  for(let i=0;i<N;i++)start[i+1]+=start[i]
  const stop=start.slice(0,N),to=new Int32Array(start[N]),far=new Float64Array(start[N])
  for(let t=0;t+2<index.length;t+=3)for(let k=0;k<3;k++){
    const u=of[index[t+k]],v=of[index[t+(k+1)%3]];if(u===v)continue
    let e=start[u];while(e<stop[u]&&to[e]!==v)e++
    if(e<stop[u])continue
    const a=at[u],b=at[v],x=p.getX(a)-p.getX(b),y=p.getY(a)-p.getY(b),z=p.getZ(a)-p.getZ(b),d=Math.sqrt(x*x+y*y+z*z)/unitsPerMM
    to[stop[u]]=v;far[stop[u]++]=d;to[stop[v]]=u;far[stop[v]++]=d
  }
  return {n,N,of,start,stop,to,far}
}

// Distance over the skin from the edge of the ridged side, in millimetres:
// positive inside it, negative on the back. inside is 0 or 1 per vertex.
function fromEdge({n,N,of,start,stop,to,far},inside,reach=60){
  const side=new Uint8Array(N)
  for(let i=0;i<n;i++)if(of[i]>=0&&inside[i])side[of[i]]=1
  // Dijkstra in buckets a quarter of a millimetre wide.
  const D=new Float32Array(N).fill(Infinity),step=.25,buckets=Array.from({length:Math.ceil(reach/step)+2},()=>[])
  const push=(i,d)=>{d=Math.fround(d);if(d<D[i]&&d<=reach){D[i]=d;buckets[Math.floor(d/step)].push(i)}}
  for(let i=0;i<N;i++)for(let e=start[i];e<stop[i];e++)if(side[to[e]]!==side[i])push(i,far[e]/2)
  for(let q=0;q<buckets.length;q++)for(let b=0;b<buckets[q].length;b++){
    const i=buckets[q][b]
    if(Math.floor(D[i]/step)!==q)continue
    for(let e=start[i];e<stop[i];e++)if(side[to[e]]===side[i])push(to[e],D[i]+far[e])
  }
  const out=new Float32Array(n)
  for(let i=0;i<n;i++)if(of[i]>=0){const d=Math.min(reach,D[of[i]]);out[i]=side[of[i]]?d:-d}
  return out
}

export const edgeDistance=(g,inside,unitsPerMM,reach)=>fromEdge(skinNet(g,unitsPerMM),inside,reach)

// A print stops short of the very end of a finger, but the pale skin goes on
// up to the nail. Take in the pad side of every digit past its last joint.
// Gives back which points lie on the back of a fingertip.
function reachTips(g,start,hand){
  const p=g.attributes.position,mm=hand.unitsPerMM,q=new Vector3(),near=[],back=new Uint8Array(p.count)
  for(const [,b,c] of hand.landmarks.fingers){
    const end=new Vector3(...c),axis=end.clone().sub(new Vector3(...b)).normalize(),pad=new Vector3()
    near.length=0
    for(let i=0;i<p.count;i++){
      q.fromBufferAttribute(p,i).sub(end).divideScalar(mm)
      const a=q.dot(axis);if(a<2||a>34)continue
      q.addScaledVector(axis,-a);if(q.length()>13)continue
      // Skin under a nail is palm skin too, but it lies on the back: the pad is read short of any nail.
      near.push([i,q.clone()]);if(start[i]>.5&&a<11)pad.add(q)
    }
    if(!pad.lengthSq())continue
    pad.normalize()
    for(const [i,v] of near){const to=v.dot(pad);if(to>0)start[i]=1;else if(to<-.3*v.length())back[i]=1}
  }
  return back
}

// How much a point belongs to the front of the thumb, from the mound at its
// root to its tip: all of it that looks out of the palm or towards the
// fingers. No print says so, as bare skin lies between the thumb's and the palm's.
function thumbFront(hand){
  const mm=hand.unitsPerMM,[a,b,c]=hand.landmarks.fingers[0].map(v=>new Vector3(...v).divideScalar(mm))
  const face=new Vector3(...hand.palm.normal),look=face.clone().multiplyScalar(.82).addScaledVector(new Vector3(...hand.palm.across),.57)
  const bones=[[a,b],[b,c]].map(([from,to])=>{const axis=to.clone().sub(from),length=axis.length();return {from,axis:axis.normalize(),length}})
  const v=new Vector3(),near=new Vector3(),axis=new Vector3(),side=new Vector3()
  return q=>{
    let far=Infinity,t=0
    bones.forEach(({from,axis,length},k)=>{
      v.copy(q).divideScalar(mm).sub(from)
      const s=Math.min(k?2.4:1,Math.max(0,v.dot(axis)/length)),off=v.addScaledVector(axis,-s*length).length()
      if(off<far){far=off;t=k+s;near.copy(v)}
    })
    const on=smooth(0,.4,t)*(1-smooth(2.8,3.3,t)),reach=smooth(.8,1.2,t)
    if(!on||!(far>0))return 0
    axis.copy(bones[0].axis).lerp(bones[1].axis,reach).normalize();side.copy(look).projectOnPlane(axis).normalize()
    // Beside the nail the brown comes further round.
    const nail=.3*smooth(1.9,2.5,t)
    // The web between the thumb and the first finger is brown behind.
    const behind=-.5-.4*reach
    return on*smooth(behind,behind+.4,near.dot(face)/far)*smooth(nail-.75,nail+.3,near.dot(side)/far)*(1-smooth(26-9*reach,34-10*reach,far))
  }
}

// Smooth value noise over the hand, a few centimetres to a lump.
function cloud(x,y,z,seed){
  const h=(i,j,k)=>{let n=Math.imul(i,374761393)^Math.imul(j,668265263)^Math.imul(k,1274126177)^Math.imul(seed+1,2246822519);n=Math.imul(n^n>>>13,1274126177);return ((n^n>>>16)>>>0)/4294967296-.5}
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),s=t=>t*t*(3-2*t),u=s(x-i),v=s(y-j),w=s(z-k),m=(a,b,t)=>a+(b-a)*t
  return m(m(m(h(i,j,k),h(i+1,j,k),u),m(h(i,j+1,k),h(i+1,j+1,k),u),v),m(m(h(i,j,k+1),h(i+1,j,k+1),u),m(h(i,j+1,k+1),h(i+1,j+1,k+1),u),v),w)
}

// Two numbers per vertex: how much of the pigment is left, and how much
// blood shows. The first is over 1 where the back is darkest, on the joints.
export function pigmentMap(g,start,hand,{seed=0,fade=1}={}){
  const p=g.attributes.position,n=p.count,out=new Float32Array(n*2),mm=hand?.unitsPerMM??.001
  const palmar=hand&&(hand.part??'hand')==='hand'
  const back=palmar?reachTips(g,start,hand):null
  // Bare strips lie between one print and the next, along a finger and at
  // its root. Close them: grow the ridged side by 8 mm and take 8 mm off.
  // A little finger is thin enough to be closed all round: not its back.
  const net=skinNet(g,mm),grown=fromEdge(net,Uint8Array.from(start,v=>v>.5),30)
  const closed=fromEdge(net,Uint8Array.from(grown,v=>v>-8))
  const d=fromEdge(net,Uint8Array.from(closed,(v,i)=>v>8&&!back?.[i])),q=new Vector3(),r=new Vector3()
  const frame=palmar&&{w:new Vector3(...hand.palm.wrist),x:new Vector3(...hand.palm.across),y:new Vector3(...hand.palm.forward)}
  const front=palmar?thumbFront(hand):()=>0
  const digits=palmar?hand.landmarks.fingers.map(f=>{const c=f.map(v=>new Vector3(...v));return {c,axis:c[2].clone().sub(c[1]).normalize()}}):[]
  for(let i=0;i<n;i++){
    q.fromBufferAttribute(p,i)
    const X=q.x/mm,Y=q.y/mm,Z=q.z/mm
    const lumps=cloud(X/23,Y/23,Z/23,seed)+.5*cloud(X/9,Y/9,Z/9,seed+7)
    const thumb=front(q)
    let wide=9,past=3,wrist=0,x=0,y=99
    if(frame){
      r.copy(q).sub(frame.w).divideScalar(mm);x=r.dot(frame.x);y=r.dot(frame.y)
      // A dark hand's palm is pale to its very sides. Only there does the brown come in, softly.
      const palm=1-smooth(62,84,y)
      wide=9-3*palm;past=3+5*palm
      wrist=1-smooth(-9,21,y+5*lumps)
    }
    const from=d[i]+wide*.55*lumps
    let left=(1-smooth(-past,wide,from))*(1-thumb)
    left=1-(1-left)*(1-wrist)
    // Never quite even inside the palm either.
    left=left+(1-left)*Math.max(0,.07+.16*lumps)
    let blood=0,joint=0
    for(const [k,{c,axis}] of digits.entries()){
      const a=r.copy(q).sub(c[2]).divideScalar(mm).dot(axis),off=Math.sqrt(Math.max(0,r.lengthSq()-a*a))
      if(off<15)blood=Math.max(blood,smooth(-5,17,a)*(1-smooth(12,15,off)))
      // Loose, folded skin over the joints is the darkest on the back: a spot of its own on each finger joint, and only
      // a hint on the big knuckles, with lighter skin between.
      if(d[i]<0)for(const [m,j] of c.entries()){
        if(k===0&&m===0)continue
        const e=r.copy(q).sub(j).divideScalar(mm).lengthSq()/(m===0?11:m===1?9:7)**2
        joint=Math.max(joint,(m===0?.07:m===1?.2:.13)*Math.exp(-e*.9))
      }
    }
    left+=joint*(1-thumb)*smooth(0,-5,d[i])
    if(frame){
      // The pads of the palm: below the thumb, along the outer heel, under the fingers.
      const pad=(a,b,s,t)=>Math.exp(-(((x-a)/s)**2)-(((y-b)/t)**2))
      blood=Math.max(blood,.32*pad(-24,34,17,20),.36*pad(29,30,13,24),.34*pad(3,68,30,9))
    }
    // A soft band of pigment lies along the folds of the fingers, on the
    // ridged side: the darkest marks there are on a dark palm. The fold
    // before a fingertip lies some 6 mm short of its joint. The root of the
    // thumb has fine wrinkles, but no such band.
    if(left<1)for(const [d,{c}] of digits.entries())for(const k of d?[1,2]:[2]){
      r.copy(q).sub(c[k]).divideScalar(mm);const u=c[k].clone().sub(c[k-1]).normalize(),a=r.dot(u)
      if(r.lengthSq()-a*a<196)left+=(1-left)*(k===1?.34:.24)*Math.exp(-(((a+(k===1?.5:d?6:1.7))/(k===1?4.2:3))**2))
    }
    out[2*i]=1-fade*(1-left);out[2*i+1]=blood*smooth(-3,5,d[i])*(1+.8*lumps)
  }
  return out
}

// Colour a hand from the colour of its back.
//
//   const tone=addTone(mesh,{whorl,color:'#5a3827'})
//
// Without Whorl, pass volar: one number per vertex, 1 on the palm side.
export function addTone(mesh,{whorl,color,palm:chosen,contrast=1,creases=1,blood=1,seed=0,unitsPerMM,volar}={}){
  const {geometry:g,material:m}=mesh
  if(!g?.attributes.position||!m?.isMeshStandardMaterial||g.hasAttribute('tonePigment'))throw Error('Use a Three.js mesh with a Standard or Physical material that has no tone yet')
  const check=(name,v)=>{if(!(v>=0&&v<=2))throw RangeError(name+' must be between zero and two')}
  check('contrast',contrast);check('creases',creases);check('blood',blood)
  if(!Number.isInteger(seed))throw RangeError('seed is a whole number')
  const n=g.attributes.position.count,cover=g.attributes.ridgeChart,
    // Where a finger's pad print hands over to the palm's, each covers part.
    under=g.attributes.ridgeLink
  if(!volar&&!cover)throw Error('Bind whorl-three first, or pass volar')
  if(volar&&volar.length!==n)throw RangeError('volar needs one number per vertex')
  const hand=whorl?.hand??(unitsPerMM?{unitsPerMM,part:'none'}:null)
  const start=volar?Float32Array.from(volar):Float32Array.from({length:n},(_,i)=>Math.min(1,Math.abs(cover.getW(i))+(under?.getZ(i)??0)))
  const map=pigmentMap(g,start,hand,{seed}),attr=new BufferAttribute(map,2)
  const gain={value:new Vector3()},amount={value:new Vector4()}
  g.setAttribute('tonePigment',attr)
  let back,palmNow
  function set(next,scale=contrast,own=chosen){
    check('contrast',scale)
    if(next!=null)m.color.set(next)
    contrast=scale;chosen=own;back=m.color.toArray()
    // An explicit colour takes precedence until the caller resets it to null.
    const palm=palmNow=chosen!=null?new Color(chosen).toArray():palmColor(back,contrast)
    gain.value.fromArray(palm.map((v,i)=>Math.log(v/Math.max(back[i],1e-4))))
    // How pigmented the hand is, from none to deep. All that pigment does,
    // in the creases, on the joints and in the furrows, goes by this.
    const deep=Math.min(1,Math.max(0,Math.log(luminance(palm)/Math.max(luminance(back),1e-4))/1.1))
    amount.value.set(deep,creases,blood,(1-smooth(.1,.6,deep))*(.4+.6*smooth(60,78,lightness(back))))
    return tone
  }
  const prev=m.onBeforeCompile,key=m.customProgramCacheKey
  const cache=()=>key.call(m)+'/whorl-tone-7'
  function hook(shader,renderer){
    prev.call(this,shader,renderer)
    shader.uniforms.toneGain=gain;shader.uniforms.toneAmount=amount
    shader.vertexShader='attribute vec2 tonePigment; varying vec2 vTonePigment;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTonePigment=tonePigment;')
    // After the ridges and creases have been worked out, ahead of the light.
    shader.fragmentShader='uniform vec3 toneGain; uniform vec4 toneAmount; varying vec2 vTonePigment;\n'+shader.fragmentShader.replace('#include <lights_physical_fragment>',`{
  float left=vTonePigment.x,deep=toneAmount.x;
  #ifdef WHORL_FOLD
    // Pigment gathers where the palm folds.
    // A finger crease clears a strip of ridges much wider than its line, and
    // evenly. Painted whole it would read as a pen mark, so it takes less.
    float jointed=smoothstep(0.,.25,whorlValley);
    float fold=whorlFold*whorlFold*(1.-.6*jointed);
    left+=(1.-min(left,1.))*.26*toneAmount.y*fold;
  #endif
  left=max(left,0.);
  // The loose skin over the joints holds far more pigment than the rest of
  // the back; on light skin it is a touch redder.
  float extra=max(0.,left-1.);left+=2.4*extra*smoothstep(0.,.05,extra);
  float half_=4.*clamp(left,0.,1.)*(1.-clamp(left,0.,1.));
  vec3 shift=(1.-left)*toneGain+deep*half_*${glsl(BROWN)};
  // Pigment hides blood. On light skin the palm is as light as the back but
  // a little pinker, most of all on the fingertips and pads: read from
  // photographs of light palms, by hue alone, so its lightness stays put.
  float pale=toneAmount.w;
  shift+=toneAmount.z*pale*(1.-min(left,1.))*vec3(.04,-.018,.005);
  shift+=toneAmount.z*vTonePigment.y*pale*(1.-min(left,1.))*vec3(.02,-.13,-.04);
  shift+=toneAmount.z*vTonePigment.y*(.25+.55*deep)*(1.-min(left,1.))*${glsl(BLOOD)};
  shift+=extra*(1.-smoothstep(.1,.6,deep))*vec3(-.05,-.42,-.36)+toneAmount.z*vTonePigment.y*deep*(1.-min(left,1.))*vec3(0.,.04,.06);
  #ifdef WHORL_FOLD
    // On dark skin the folds of the palm are soft purple brown lines, never black.
    shift+=toneAmount.y*deep*(1.-min(left,1.))*(mix(smoothstep(.3,.95,whorlFold),.42*whorlFold*whorlFold*whorlFold,jointed)*vec3(-.2,-.27,-.23)+mix(sqrt(max(0.,whorlFold)),whorlFold,jointed)*vec3(-.13,-.19,-.17));
    // On light skin a fold has no pigment to show. It is a little darker
    // and warmer than the skin beside it, as on photographed palms.
    shift+=toneAmount.y*(1.-smoothstep(.1,.75,deep))*pow(whorlFold,1.5)*vec3(-.02,-.08,-.085);
  #endif
  diffuseColor.rgb*=exp(shift);
}
#include <lights_physical_fragment>`)
  }
  m.onBeforeCompile=hook;m.customProgramCacheKey=cache;m.needsUpdate=true
  const hex=c=>'#'+new Color(...c.map(v=>Math.min(1,v))).getHexString()
  const tone={
    set,map,
    get back(){return hex(back)},
    get palm(){return hex(palmNow)},
    // For whatever draws the nails: this layer leaves them alone.
    get nail(){return hex(nailColor(back))},
    dispose(){
      if(g.attributes.tonePigment===attr)g.deleteAttribute('tonePigment')
      if(m.onBeforeCompile===hook)m.onBeforeCompile=prev
      if(m.customProgramCacheKey===cache)m.customProgramCacheKey=key
      m.needsUpdate=true
    }
  }
  return set(color)
}
