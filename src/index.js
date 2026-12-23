import {addRidges,parsePrint,printFor,fromTips,rigLandmarks} from './ridges/index.js'
import {addCreases} from './creases/index.js'
import {addTone} from './tone/index.js'
import {addSkin} from './skin/index.js'
import {findHands,unitsFor} from './character.js'
export * from './ridges/index.js'
export {addCreases,palmCreases,digitCreases,STYLES} from './creases/index.js'
export {addTone,nailColor} from './tone/index.js'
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
// `style` is 'real', or 'stylized' for drawn characters: fewer, bolder
// ridges, the main folds only, and no pores or fine lines. Anything given
// under a layer's name wins over the style.
//
// `print` says whose hands these are. Left out, the character gets prints of
// its own, worked out from its name and shape, so they are the same next time.
const LOOKS={
  real:{ridges:{},creases:{},skin:{}},
  stylized:{ridges:{ridgeSpacing:1.7,thickness:1.5,scatter:.35,finish:.5},creases:{fine:0},skin:false}
}
export async function addWhorl(object,options={}){
  if(!LOOKS[options.style??'real'])throw Error("style must be 'real' or 'stylized'")
  const {side,print=ownPrint(object)}=options,sides=side?[side]:['left','right']
  // A bare hand, or one mesh whose points are given.
  const alone=object.isMesh&&(options.landmarks||!object.isSkinnedMesh)
  const found=alone?[{side:side??'right',mesh:object,undo(){}}]:findHands(object,sides)
  if(!found.length)throw Error('No hands found. Whorl reads finger bones by name (Mixamo, VRM, Rigify, Epic). For another rig, pass one hand mesh with landmarks: {wrist, tips, normal}.')
  // Both hands grow at once. If one cannot be done, everything is put back, last first.
  const done=await Promise.allSettled(found.map(h=>one(h,{...options,print}))),bad=done.find(d=>d.status==='rejected')
  if(bad){for(let i=found.length;i--;)done[i].value?done[i].value.dispose():found[i].undo();throw bad.reason}
  const hands=done.map(d=>d.value)
  return {
    hands,print,
    // 0 bare skin to 1 whole.
    get growth(){return hands[0].ridges.growth},
    set growth(v){for(const h of hands){h.ridges.growth=v;if(h.creases)h.creases.growth=v;h.fade?.(v)}},
    // After posing: folds deepen as the hand closes, and skin draws smooth over the knuckles. Optional.
    update(dt){for(const h of hands){h.creases?.update(dt);h.skin?.update()}},
    dispose(){for(const h of [...hands].reverse())h.dispose()}
  }
}

async function one({side,mesh,undo},{landmarks,unitsPerMM,include,print,color,palm,style='real',ridges,creases,tone={},skin}){
  const look=LOOKS[style],mix=(a,b)=>b===false?false:b==null||b===true?(a===false&&b===true?{}:a):{...a,...b}
  ridges=mix(look.ridges,ridges);creases=mix(look.creases,creases);skin=mix(look.skin,skin)
  if(!mesh.material.isMeshStandardMaterial)throw Error('Whorl needs a MeshStandardMaterial or MeshPhysicalMaterial on '+(mesh.name||'the hand'))
  const marks=landmarks?(landmarks.tips?fromTips(landmarks,side):landmarks):mesh.isSkinnedMesh?rigLandmarks(mesh,side):null
  const units=unitsPerMM??(marks?.fingers?unitsFor(marks):.001)
  // The creases and the skin's unevenness follow the print, so one ID is one person; left and right differ.
  const who=parsePrint(print).printSeed,seed=(who>9999?fold(who):who)*2+(side==='left'?1:0)
  if(skin&&!room(mesh))skin=false
  const on=[],keep=l=>{on.push(l);return l},off=()=>{while(on.length)on.pop().dispose()}
  try{
    const own=keep(await addRidges(mesh,{side,unitsPerMM:units,landmarks:marks??undefined,include,print,...ridges}))
    const lines=creases===false?null:keep(addCreases(mesh,{whorl:own,include,seed,...(skin?{knuckles:false}:{}),...creases}))
    // A skin texture has its own palm color already, and its own veins and red knuckles.
    const painted=!!mesh.material.map
    const shade=tone===false||(painted&&!asked(tone))?null:keep(addTone(mesh,{whorl:own,seed,...(color!=null?{color}:{}),...(palm!=null?{palm}:{}),...(tone===true?{}:tone)}))
    const fine=skin?await tryskin(mesh,{whorl:own,seed:print+'/'+side,...(painted?{veins:0,redness:0}:{}),...skin}):null
    if(fine)keep(fine)
    return {side,mesh,ridges:own,creases:lines,tone:shade,skin:fine,fade:fine&&fader(fine),dispose(){off();undo()}}
  }catch(e){off();throw e}
}
// Skin is the last touch: a hand it cannot be laid on keeps everything else.
async function tryskin(mesh,options){
  try{return await addSkin(mesh,options)}catch(e){if(e instanceof RangeError)throw e;left(mesh,e.message);return null}
}
const left=(mesh,why)=>console.warn('Whorl left the fine skin off '+(mesh.name||'a hand')+': '+why)
// Whorl's layers read eight textures, and WebGL promises sixteen. Keep three for shadows and surroundings.
function room(mesh){
  const taken=Object.values(mesh.material).filter(t=>t?.isTexture).length
  if(taken>5)left(mesh,'its material already has '+taken+' textures')
  return taken<=5
}
// Growth brings the skin in with the ridges.
function fader(skin){
  let full=null
  return v=>{
    full??={depth:skin.depth,...skin.look}
    const part={depth:full.depth*v};for(const k of ['pores','freckles','spots','veins','redness','patches'])part[k]=full[k]*v
    skin.set(part);if(v===1)full=null
  }
}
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
