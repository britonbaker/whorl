import {Color,Vector3} from 'three'
import {addRidges,parsePrint,printFor,printId,fromTips,rigLandmarks} from './ridges/index.js'
import {addCreases,palmCreases} from './creases/index.js'
import {installStudio,shapeStudioPalm,studioMaterial} from './studio.js'
import {addTone} from './tone/index.js'
import {addSkin,prepareChart,roomFor} from './skin/index.js'
import {addNails} from './nails/index.js'
import {DEPTH} from './creases/index.js'
import {toon} from './toon.js'
import {findHands,unitsFor,whyNone,cloneMaterial} from './character.js'
import {checkOptions,checkColor,forAge} from './options.js'
import {spots} from './view.js'
import {settleTips} from './tips.js'
import {bakeHand} from './bake/index.js'
export * from './ridges/index.js'
export {addCreases,palmCreases,digitCreases,STYLES} from './creases/index.js'
export {addTone,nailColor} from './tone/index.js'
export {addNails} from './nails/index.js'
export {addSkin} from './skin/index.js'
export {findHands} from './character.js'

// Everything, in one call.
//
//   const whorl = await addWhorl(character)
//
// `object` is a whole rigged character, a rigged hand, or any hand mesh with
// `landmarks`. Options for one layer go under its name: ridges, creases,
// tone, skin. creases: false, tone: false or skin: false leaves that layer out.
//
// 'studio' adds the film palm to an uncarved hand. The default is 'real'.
// 'stylized' is for drawn characters: fewer, wider
// ridges, the main folds only, and no pores or fine lines. Anything given
// under a layer's name wins over the style. A MeshToonMaterial is stylized
// unless you say otherwise.
//
// `age`, in years, sets the skin, the ridges and the folds to suit.
//
// `print` says whose hands these are. Left out, the character gets prints of
// its own, worked out from its name and shape, so they are the same next time.
// One wide shallow fold, the same all the way along.
const soft=(depth,width,{at=0,back=0,...more}={})=>({lines:[[at,depth,width,0,0]],...(back===undefined?{}:{back}),...more})
const LOOKS={
  real:{ridges:{},creases:{},skin:{}},
  studio:{ridges:{height:.81,scatter:.9,thickness:.64,flow:{coreDensity:1.15}},
    creases:{depth:.22,fine:studioMaterial.map.fine},skin:{shine:.272,redness:.587,glow:.539}},
  // As an animated film would draw it: a faint print of a few wide lines, never quite even, on the fingertips and fainter still on the palm, a little more color than in life, one soft fold at each joint, and light that goes a little way into the skin.
  stylized:{ridges:{rings:12,height:.46,thickness:.55,scatter:.88,finish:.15},
    creases:{fine:0,depth:.22,folds:1.6,tone:.3,size:512,knuckles:false,styles:{tip:soft(.5,2.4,{at:-3,girth:.9,shift:.07}),thumbtip:soft(.5,2.4,{at:-1,girth:.9}),middle:soft(.6,2.6),base:soft(.6,2.8,{girth:1.12,back:undefined}),thumb:soft(.5,2.6,{girth:1.15}),
      wrist:{lines:[[2.5,.17,1.6,0,0]],gain:4,wrap:[.75,1.35],reach:12,part:[.22,.29,.3],taper:[.22,.17,.17,.6,1],cleft:0,round:false,end:[0,1.4]}}},
    skin:{preset:'cartoon',glow:.6,redness:.6,shine:.4,vivid:.22,depth:0}}
}
export async function addWhorl(object,options={}){
  checkOptions(options);checkColor('color',options.color,Color);checkColor('palm',options.palm,Color)
  // What a loader hands back is not the character, but holds it.
  if(object&&!object.isObject3D&&object.scene?.isObject3D)object=object.scene
  if(!object?.isObject3D)throw TypeError('addWhorl needs a loaded character: a Three.js object such as gltf.scene, not '+(object===null?'null':Array.isArray(object)?'an array':typeof object?.then==='function'?'a promise (await it first)':typeof object))
  const print=typeof options.print==='number'?printId({printSeed:options.print}):options.print??ownPrint(object)
  parsePrint(print)
  if(object.isInstancedMesh||object.isBatchedMesh)throw Error('Whorl cannot draw on an InstancedMesh or BatchedMesh. Give each hand a Mesh of its own.')
  let {side,landmarks}=options;const notes=[]
  // A bare hand, or one mesh whose points are given.
  const alone=object.isMesh&&(landmarks||!object.isSkinnedMesh)
  if(landmarks&&!alone){
    const meshes=[];object.traverse(o=>{if(o.isMesh)meshes.push(o)})
    if(meshes.length!==1)throw Error('landmarks go with one mesh, and this object has '+meshes.length+'. Pass the hand mesh itself.')
    return addWhorl(meshes[0],{...options,print})
  }
  if(alone&&object.geometry?.hasAttribute('ridgeChart')&&!shared(object))throw Error('This mesh already has Whorl. Call dispose() on the first one before adding it again.')
  if(landmarks?.tips){landmarks=ownSpace(object,landmarks);side=sideFor(landmarks,side);checkNear(object,landmarks,options.include)
    if(!landmarks.exact){const settled=settleTips(object,landmarks,options.include,l=>options.unitsPerMM??unitsFor(fromTips(l,side??'right')));landmarks=settled.landmarks;notes.push(...settled.notes)}}
  const sides=side?[side]:['left','right'],found=alone?[{side:side??'right',mesh:object,undo(){}}]:findHands(object,sides)
  if(!found.length){const why=whyNone(object,sides);throw Error(/^this character already/.test(why)?'T'+why.slice(1):'No hands found: '+why)}
  // Both hands grow at once. If one cannot be done, everything is put back, last first.
  for(const h of found)if(h.guessed)notes.push(`The bones do not say which hand this is. From the way its fingers bend it is taken as a ${h.side} hand; pass side: '${h.side==='right'?'left':'right'}' if the print is on the back.`)
  const done=await Promise.allSettled(found.map(h=>one(h,{...options,landmarks,print},notes))),bad=done.find(d=>d.status==='rejected')
  if(bad){for(let i=found.length;i--;)done[i].value?done[i].value.dispose():found[i].undo();throw bad.reason}
  const hands=done.map(d=>d.value)
  return {
    hands,print,
    // Plain sentences about anything left out, and why.
    get notes(){return [...new Set([...notes,...hands.flatMap(h=>[h.skipped,h.skin?.skipped&&'Skin left off the '+h.side+' hand: '+h.skin.skipped+'.',h.nails?.skipped&&'Nails left off the '+h.side+' hand: '+h.nails.skipped+'.'].filter(Boolean))])]},
    // 0 bare skin to 1 whole.
    get growth(){return hands[0].ridges.growth},
    // An animation may step a little past either end. Farther off is a mistake, like 50 for half.
    set growth(v){if(typeof v!=='number'||!(v>=-.5&&v<=1.5))throw RangeError('growth must be a number from 0 to 1');v=Math.min(1,Math.max(0,v));for(const h of hands){h.ridges.growth=v;if(h.creases)h.creases.growth=v;if(h.skin)h.skin.growth=v;if(h.nails)h.nails.growth=v}},
    // After posing: folds deepen as the hand closes, and skin draws smooth over the knuckles. Optional.
    // The UV cut changes vertex indices. Live fold probes still refer to
    // the original mesh and are only valid again after undo().
    update(dt){for(const h of hands)if(!h.baked){h.creases?.update(dt);h.skin?.update()}},
    // Into ordinary textures: from here on the hands are plain meshes with plain materials, to save as a GLB, to clone, or to
    // draw in any renderer. {size: 4096} for close-ups. undo() brings the live ones back.
    async bake(renderer,options){const done=[];try{for(const h of hands)done.push(await h.bake(renderer,options))}catch(e){for(const d of done)d.undo();throw e}return {hands:done,undo(){for(const d of done)d.undo()}}},
    dispose(){for(const h of [...hands].reverse())h.dispose()}
  }
}

const vec=p=>p?.isVector3?p.clone():new Vector3(...p)
// Points given in the scene, {space: 'world'}, moved into the mesh's own space.
function ownSpace(mesh,l){
  if(!l.wrist||!Array.isArray(l.tips)||l.tips.length<3)throw Error('landmarks need a wrist and three to eight tips, thumb first')
  if(l.space==null||l.space==='mesh')return l
  if(l.space!=='world')throw Error("landmarks: {space} is 'mesh', the mesh's own coordinates, or 'world'")
  mesh.updateWorldMatrix(true,false)
  const into=mesh.matrixWorld.clone().invert(),p=v=>vec(v).applyMatrix4(into)
  return {...l,space:'mesh',wrist:p(l.wrist),tips:l.tips.map(p),...(l.normal?{normal:p(vec(l.wrist).add(vec(l.normal).setLength(vec(l.tips[2]).distanceTo(vec(l.wrist))))).sub(p(l.wrist)).normalize()}:{})}
}
// The way the palm faces and the order of the fingers say which hand it is.
function sideFor({wrist,tips,normal,secondThumb},side){
  if(!normal||secondThumb)return side
  const w=vec(wrist),t=tips.map(vec),turn=t[2].sub(w).cross(t.at(-1).clone().sub(t[1])).normalize().dot(vec(normal).normalize())
  if(Math.abs(turn)<.3)throw Error('landmarks: the normal must point straight out of the palm, square to the fingers')
  const is=turn>0?'right':'left'
  if(side&&side!==is)throw Error(`These landmarks are those of a ${is} hand, but side is '${side}'. Either side is wrong (leave it out and it is worked out), or normal points out of the back and not the palm, or the tips are not in order from thumb to little finger.`)
  return is
}
function checkNear(mesh,{wrist,tips},include=()=>true){
  const P=mesh.geometry.attributes.position,q=new Vector3(),w=vec(wrist),span=vec(tips[2]).distanceTo(w);if(!P)return
  tips.forEach((t,n)=>{
    const at=vec(t);let best=Infinity;for(let i=0;i<P.count;i++)if(include(i))best=Math.min(best,q.fromBufferAttribute(P,i).distanceToSquared(at)||Infinity)
    if(!(Math.sqrt(best)<.3*span)){
      mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox,f=v=>'['+v.toArray().map(x=>+x.toPrecision(3)).join(', ')+']'
      throw Error(`landmarks: tip ${n} (${f(at)}) is not on the mesh, whose points run from ${f(b.min)} to ${f(b.max)}. Landmarks are in the mesh's own coordinates, before its position, rotation and scale. For points in the scene add space: 'world'.`)
    }
  })
}

// Clones of a model share its geometry and material. Prints belong to one
// hand, so a second hand on the same ones gets copies until it is disposed.
const taken=new WeakMap(),OURS=['ridgeChart','ridgeCoverage','ridgeLink','creaseRest','creaseCarve','creaseSoft','tonePigment','skinChart','skinField']
const shared=mesh=>taken.has(mesh.geometry)&&taken.get(mesh.geometry).mesh!==mesh
function ownCopies(mesh){
  const g=mesh.geometry,m=mesh.material,mine=[]
  if(taken.has(g)){mesh.geometry=g.clone();for(const k of OURS)mesh.geometry.deleteAttribute(k)}
  if(taken.has(m)){const t=taken.get(m);mesh.material=cloneMaterial(m,t);mesh.material.color?.copy(t.color)}
  for(const x of [mesh.geometry,mesh.material]){mine.push(x);taken.set(x,{mesh,color:x.color?.clone(),onBeforeCompile:Object.hasOwn(x,'onBeforeCompile')?x.onBeforeCompile:null,customProgramCacheKey:Object.hasOwn(x,'customProgramCacheKey')?x.customProgramCacheKey:null})}
  return ()=>{
    for(const x of mine)taken.delete(x)
    if(mesh.geometry!==g){mesh.geometry.dispose();mesh.geometry=g}
    if(mesh.material!==m){mesh.material.dispose();mesh.material=m}
  }
}
// A material with many textures of its own can leave a graphics card no room
// for Whorl's. The hand then keeps its own look, where it would not be drawn at all.
function guard(m,host,hand){
  const prev=m.onBeforeCompile,key=m.customProgramCacheKey,cache=()=>key.call(m)+'/whorl-room'
  function hook(s,r){
    const {vertexShader,fragmentShader}=s;prev.call(this,s,r)
    const full=roomFor(s,r,0);hand.skipped=null
    if(!full)return
    s.vertexShader=vertexShader;s.fragmentShader=fragmentShader;host.call(this,s,r)
    hand.skipped=`Whorl left the ${hand.side} hand as it was: with Whorl ${full.replace('its material already','its material')}. Use fewer texture maps on it, or pack them together.`
    console.warn(hand.skipped)
  }
  m.onBeforeCompile=hook;m.customProgramCacheKey=cache;m.needsUpdate=true
  return {dispose(){if(m.onBeforeCompile===hook)m.onBeforeCompile=prev;if(m.customProgramCacheKey===cache)m.customProgramCacheKey=key;m.needsUpdate=true}}
}

async function one({side,mesh,cut,undo},{landmarks,unitsPerMM,include,print,age,color,palm,style=mesh.material.isMeshToonMaterial?'stylized':'real',ridges,creases,tone={},skin,nails},notes){
  if(Array.isArray(mesh.material))throw Error('Whorl needs one material on '+(mesh.name||'the hand')+', and it has '+mesh.material.length+'. Give the hand a mesh and material of its own.')
  const base=LOOKS[style],years=age==null?null:forAge(age),look=!years?base:{
    ridges:{...base.ridges,...years.ridges,ridgeSpacing:base.ridges.rings?1:(base.ridges.ridgeSpacing??1)*years.ridges.ridgeSpacing},
    creases:{...base.creases,depth:(base.creases.depth??DEPTH)*years.creases.depth},skin:base.skin&&{...base.skin,...years.skin}},mix=(a,b)=>b===false?false:b==null||b===true?(a===false&&b===true?{}:a):{...a,...b}
  // Whoever asks for a spacing wants ridges that are grown, not drawn.
  const asksSkin=skin,grows=ridges?.ridgeSpacing!=null&&ridges.rings==null
  // The other layers find their way by the ridges, so without them the ridges are laid flat.
  ridges=ridges===false?{...look.ridges,height:0,thickness:0}:mix(look.ridges,ridges);if(grows)ridges={...ridges,rings:0};creases=mix(look.creases,creases);skin=mix(look.skin,skin)
  // A toon material has no soft light for the skin to work with.
  if(mesh.material.isMeshToonMaterial&&style==='stylized'&&!asked(asksSkin))skin=false
  const studio=style==='studio'
  if(studio&&tone!==false)tone={blood:1.5,creases:.92,...(tone===true?{}:tone)}
  const was=mesh.material;let drawn=was.isMeshToonMaterial?toon(was):null;const as=f=>drawn?drawn.as(f):f()
  if(!drawn&&!mesh.material.isMeshStandardMaterial)throw Error('Whorl needs a MeshStandardMaterial, MeshPhysicalMaterial or MeshToonMaterial on '+(mesh.name||'the hand')+', which has a '+(mesh.material?.type??'missing material')+'. Convert it: mesh.material = new MeshStandardMaterial({color, map, normalMap})')
  const marks=landmarks?(landmarks.tips?fromTips(landmarks,side):landmarks):mesh.isSkinnedMesh?rigLandmarks(mesh,side):null
  const units=unitsPerMM??(marks?.fingers?unitsFor(marks):.001)
  // The creases and the skin's unevenness follow the print, so one ID is one person; left and right differ.
  const who=parsePrint(print).printSeed,seed=(who>9999?fold(who):who)*2+(side==='left'?1:0)
  // Host hook first, before anything is laid over it.
  const free=ownCopies(mesh);if(drawn&&mesh.material!==was)drawn=toon(mesh.material)
  const host=mesh.material.onBeforeCompile,hand={side,mesh,skipped:null,get baked(){return !!baked}}
  let baked=null;const on=[],keep=l=>{on.push(l);return l},off=()=>{while(on.length)on.pop().dispose();free()}
  try{
    if(drawn)keep(drawn.before())
    const surfaceOptions=skin&&{...(cut?{fade:25}:{}),seed:print+'/'+side,...skin}
    let prepared
    // Keep smaller machines on the sequential path. An include function
    // supplied by the host may depend on layers that are not ready yet.
    const early=skin&&!include&&!skin.include&&!skin.preset&&typeof Worker==='function'&&globalThis.navigator?.hardwareConcurrency>=8
    const fitted=early?h=>{if(h.part==='hand')prepared=prepareChart(mesh.geometry,h,surfaceOptions)}:null
    const own=keep(await as(()=>addRidges(mesh,{side,unitsPerMM:units,landmarks:marks??undefined,include,print,...(marks&&!landmarks?.toes?{part:'hand'}:{}),...ridges},fitted)))
    // Preserve authored layers, carved palms and disabled creases. A new
    // palm is shaped before its first upload, including on a changed host.
    const film=studio&&creases&&!drawn&&own.hand.part==='hand'&&creases.layer===undefined
    const folded=film?{
      seed:who,palmDepth:Math.min(2,studioMaterial.map.depth*creases.depth/.22),
      makePalm:({slope,...options})=>shapeStudioPalm(palmCreases(options))
    }:{}
    const lines=creases===false?null:keep(as(()=>addCreases(mesh,{whorl:own,include,seed,...(skin?{knuckles:false}:{}),...folded,...creases})))
    // A skin texture has its own palm color already, and its own veins and red knuckles.
    const painted=!!mesh.material.map
    if(painted&&tone!==false&&!asked(tone))notes.push('Palm color left off: the material has a color texture, which usually has pale palms already. tone: true puts it on anyway.')
    const shade=tone===false||(painted&&!asked(tone))?null:keep(as(()=>addTone(mesh,{whorl:own,seed,...(color!=null?{color}:{}),...(palm!=null?{palm}:{}),...(tone===true?{}:tone)})))
    // Skin never stops the rest: where it cannot be laid it says why, in skin.skipped.
    const fine=skin?await as(()=>addSkin(mesh,{whorl:own,...(painted?{veins:0,redness:0}:{}),...surfaceOptions},prepared)):null
    if(fine)keep(fine)
    // The same goes for nails: a painted hand mostly has them.
    if(painted&&nails==null)notes.push('Nails left off: the material has a color texture, which usually has nails already. nails: true draws them anyway.')
    const horn=nails===false||(painted&&nails==null)||own.hand.part!=='hand'?null:keep(as(()=>addNails(mesh,{whorl:own,tone:shade,seed,...(nails===true?{}:nails)})))
    if(film&&lines?.layer)keep(installStudio(mesh.material))
    if(drawn)keep(drawn.after())
    keep(guard(mesh.material,host,hand))
    const which=landmarks?null:rigWhich(mesh,side)
    return Object.assign(hand,{ridges:own,creases:lines,tone:shade,skin:fine,nails:horn,...spots(mesh,own,which??fingersOf(own)),async bake(renderer,options){
      if(drawn)throw Error('A drawn (toon) material cannot be baked: its shading is not a texture. Bake with a MeshStandardMaterial.')
      if(baked)throw Error('The '+side+' hand is baked already. Call undo() on that first.')
      const live=[mesh.geometry,mesh.material],b=await bakeHand(hand,renderer,options);mesh.geometry=b.geometry;mesh.material=b.material
      const result={side,mesh,maps:{color:b.color,normal:b.normal,orm:b.orm},pixelsPerMM:b.perMM,undo(){
        if(baked!==result)return
        baked=null;[mesh.geometry,mesh.material]=live
        b.geometry.dispose();b.material.dispose()
        for(const t of [b.color,b.normal,b.orm,...b.extra])t.dispose()
      }}
      return baked=result
    },dispose(){baked?.undo();off();undo()}})
  }catch(e){off();throw e}
}
// Which fingers these are, thumb 0 to little 4.
const rigWhich=(mesh,side)=>{try{return mesh.isSkinnedMesh?rigLandmarks(mesh,side).which:null}catch{return null}}
const fingersOf=r=>{const n=r.hand.landmarks.fingers.length;return n===4?[0,1,2,4]:n===3?[0,1,4]:[0,1,2,3,4,5,6,7].slice(0,n)}
// The other layers take a smaller number than a print has room for.
const fold=n=>10000+(Math.imul(n>>>0,2654435761)^Math.imul(n/4294967296,2246822519))%500000+500000
// Kept, because lifting the hands out changes the shape it is worked out from.
const own=new WeakMap()
export function ownPrint(object){
  if(own.has(object))return own.get(object)
  let text=object.name
  object.traverse(m=>{
    const p=m.isMesh&&m.geometry.attributes.position
    if(!p)return
    text+='|'+m.name+p.count
    for(let i=0;i<64;i++){const k=Math.floor(i*p.count/64);text+=','+[p.getX(k),p.getY(k),p.getZ(k)].map(v=>v.toPrecision(5))}
  })
  const print=printFor(text);own.set(object,print);return print
}
// Tone was asked for by name, not just left at its default.
const asked=t=>t===true||(t&&Object.keys(t).length>0)
