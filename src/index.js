import {addRidges,parsePrint,fromTips,rigLandmarks} from './ridges/index.js'
import {addCreases} from './creases/index.js'
import {addTone} from './tone/index.js'
import {findHands,unitsFor} from './character.js'
export * from './ridges/index.js'
export {addCreases,palmCreases,digitCreases,STYLES} from './creases/index.js'
export {addTone,nailColor} from './tone/index.js'
export {findHands} from './character.js'

// Everything, in one call.
//
//   const whorl = await addWhorl(character)
//
// `object` is a whole rigged character, a rigged hand, or any hand mesh with
// `landmarks`. Options for one layer go under its name: ridges, creases,
// tone. creases: false or tone: false leaves that layer out.
export async function addWhorl(object,options={}){
  const {side,print='W-0001'}=options,sides=side?[side]:['left','right']
  // A bare hand, or one mesh whose points are given.
  const alone=object.isMesh&&(options.landmarks||!object.isSkinnedMesh)
  const found=alone?[{side:side??'right',mesh:object,undo(){}}]:findHands(object,sides)
  if(!found.length)throw Error('No hands found. Whorl reads finger bones by name (Mixamo, VRM, Rigify, Epic). For another rig, pass one hand mesh with landmarks: {wrist, tips, normal}.')
  const hands=[]
  try{for(const h of found)hands.push(await one(h,{...options,print}))}
  catch(e){for(const h of found.slice(hands.length).reverse())h.undo();for(const h of hands.reverse())h.dispose();throw e}
  return {
    hands,
    // 0 bare skin to 1 whole.
    get growth(){return hands[0].ridges.growth},
    set growth(v){for(const h of hands)h.ridges.growth=v},
    // After posing: the joint creases deepen as the hand closes. Optional.
    update(dt){for(const h of hands)h.creases?.update(dt)},
    dispose(){for(const h of [...hands].reverse())h.dispose()}
  }
}

async function one({side,mesh,undo},{landmarks,unitsPerMM,include,print,color,palm,ridges={},creases={},tone={}}){
  if(!mesh.material.isMeshStandardMaterial)throw Error('Whorl needs a MeshStandardMaterial or MeshPhysicalMaterial on '+(mesh.name||'the hand'))
  const marks=landmarks?(landmarks.tips?fromTips(landmarks,side):landmarks):mesh.isSkinnedMesh?rigLandmarks(mesh,side):null
  const units=unitsPerMM??(marks?.fingers?unitsFor(marks):.001)
  // The creases and the skin's unevenness follow the print, so one ID is one person; left and right differ.
  const seed=(parsePrint(print).printSeed??0)*2+(side==='left'?1:0)
  const own=await addRidges(mesh,{side,unitsPerMM:units,landmarks:marks??undefined,include,print,...ridges})
  const lines=creases===false?null:addCreases(mesh,{whorl:own,include,seed,...creases})
  // A skin texture has its own palm color already.
  const shade=tone===false||(mesh.material.map&&!asked(tone))?null:addTone(mesh,{whorl:own,seed,...(color!=null?{color}:{}),...(palm!=null?{palm}:{}),...(tone===true?{}:tone)})
  return {side,mesh,ridges:own,creases:lines,tone:shade,dispose(){shade?.dispose();lines?.dispose();own.dispose();undo()}}
}
// Tone was asked for by name, not just left at its default.
const asked=t=>t===true||(t&&Object.keys(t).length>0)
