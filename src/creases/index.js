import {describeHand,palmFrame,palmCoords,palmPoint,fromTips,detectHand,rigLandmarks} from './hand.js'
import {patch,packLayer} from './material.js'
import {handJoints,footJoints,placeJoints,digitCreases,STYLES,JOINTS} from './joints.js'
import {bindPose} from './pose.js'
import {palmCreases,palmTraits} from './palm.js'
import {findCarved,carvedField,carvedOnSkin,carvedFlexion,palmFrameOf} from './carved.js'
import {findPlates} from './plates.js'
export {palmCreases,palmTraits,describeHand,palmFrame,palmCoords,palmPoint,fromTips,detectHand,rigLandmarks,packLayer,digitCreases,handJoints,footJoints,STYLES,JOINTS,findCarved}

// whorl-three clips slope at 0.11 mm per texel of its palm tile. Palms made
// for it stay a little under.
export const HOST_SLOPE=.104

// A palm carries its folds in its own shape once this much carved line
// lies on it (mm, depth weighted). The three main folds of a palm come to
// well over a hundred. A joint carries its creases once this much lies
// across it, on one side, as a multiple of the digit's radius. One clear
// line from side to side comes to about two; the back needs less.
const PALM_CARVED=50,FRONT_CARVED=1.6,BACK_CARVED=.5
// How much of the depth of creases sculpted into a mesh is drawn. Half:
// a sculpt cuts its creases deeper than a palm at rest shows them.
export const CARVED_DEPTH=.5
// How deep the creases are drawn, as a share of the depth the palm folds
// and joint styles are written at. A crease at rest reads at about this.
export const DEPTH=.19
// The lines across the fingers stand out more than the lines of a palm at
// rest: this many times deeper than depth says.
export const FOLDS=2.9

// Add creases to a hand mesh. One call covers both cases:
//
//   addCreases(mesh, {side, unitsPerMM, landmarks})   on its own
//   addCreases(mesh, {whorl})                         with whorl-three ridges
//
// Creases bound first and ridges later: creases.attach(whorl).
//
// With a whorl handle the palm relief goes through Whorl's palm layer
// slot, so ridges and creases share one texture and ridges flatten inside
// the folds. Everything Whorl has no slot for is drawn by this package's
// own shader hook either way.
export function addCreases(mesh,{whorl=null,hand=whorl?.hand,side,unitsPerMM,landmarks,include,plates=true,
  layer,depth=DEPTH,palmDepth=depth,makePalm=palmCreases,folds=FOLDS,fine,seed=0,rare=false,size,joints=true,styles,knuckles=true,tone=0,shade=.4,carved='auto',carvedDepth=CARVED_DEPTH}={}){
  const {geometry:g,material:m}=mesh
  if(!g?.attributes.position||!m?.isMeshStandardMaterial||g.hasAttribute('creaseRest'))
    throw Error('Use a Three.js mesh with a Standard or Physical material that has no creases yet')
  const host=w=>{
    if(w&&typeof w.setPalmLayer!=='function')throw TypeError('whorl must be the handle addRidges resolved to')
    // Contract 2: whorl-three leaves the colour of a fold alone.
    // Contract 3: it says how much of the palm relief it draws at each
    // pixel (whorlPalmShare), and this package draws the rest.
    // Contract 4: it parts its ridges wherever a layer says the skin
    // folds (whorlValley), which is how they part at a joint crease.
    if(w&&!(w.contract>=4))throw Error('whorl-creases needs whorl-three layer contract 4 or later')
  }
  host(whorl)
  if(!Number.isFinite(depth)||depth<0||depth>2)throw RangeError('depth must be between zero and two')
  if(!Number.isFinite(palmDepth)||palmDepth<0||palmDepth>2)throw RangeError('palmDepth must be between zero and two')
  if(!Number.isFinite(folds)||folds<0||folds>10)throw RangeError('folds must be between zero and ten')
  if(!(tone>=0&&tone<=1)||!(shade>=0&&shade<=1))throw RangeError('tone and shade must be between zero and one')
  if(carved!=='auto'&&typeof carved!=='boolean')throw TypeError("carved is 'auto', true or false")
  if(typeof rare!=='boolean')throw TypeError('rare is true or false')
  if(typeof plates!=='boolean'&&typeof plates!=='function')throw TypeError('plates is true, false or a function of the vertex number')
  const between=v=>{if(!(v>=0&&v<=1))throw RangeError('carvedDepth must be between zero and one');return v}
  between(carvedDepth)
  hand??=describeHand(mesh,{side,unitsPerMM,landmarks,include})
  // A nail that is a piece of its own does not fold: no crease is drawn on
  // it and nothing is measured off it. plates: true finds such pieces (see
  // plates.js), a function says which vertices they are, false leaves the
  // mesh as it is. From here on they are left out, as include leaves a
  // vertex out. A mesh without any goes on exactly as before.
  const loose=plates===true?findPlates(g,hand,include):[]
  if(typeof plates==='function'){
    const named=[]
    for(let i=0;i<g.attributes.position.count;i++)if(plates(i))named.push(i)
    if(named.length)loose.push(named)
  }
  if(loose.length){
    const nail=new Uint8Array(g.attributes.position.count),given=include
    for(const part of loose)for(const i of part)nail[i]=1
    include=i=>!nail[i]&&(!given||given(i))
  }
  // Which part of the body this is: whorl-three says 'hand' or 'foot'.
  // The fold map below is a palm's, and so is the wrist. Anything else
  // gets neither: a sole has no heart line and a heel does not fold.
  const palmar=(hand.part??'hand')==='hand'
  // joints: true for the joints of a hand, or your own list of joints
  // (see placeJoints and digitCreases), with any styles of your own.
  const placed=placeJoints(g,hand,Array.isArray(joints)?joints:joints?(palmar?handJoints:footJoints)(g,hand,include):[],{include,styles:{...STYLES,...styles}})
  const fitted=placed.joints
  // Creases the mesh already carries in its shape (see carved.js). Where
  // it does, nothing is drawn over them: the ridges are only asked to part
  // along the carved lines. 'auto' follows them once there are enough on
  // skin with ridges to be sure, true whatever is found, false never looks.
  let found=null,where=null
  // The shader hook needs normals; work them out now if the mesh has none,
  // so the carved lines can be bent away from the same ones.
  if(!g.attributes.normal)g.computeVertexNormals()
  if(carved!==false){
    found=findCarved(g,{unitsPerMM:hand.unitsPerMM,include})
    where=carvedOnSkin(found,hand,fitted,{palmar})
    if(!(carved===true?found.depth.length>0:where.enough))found=where=null
  }
  const palmCarved=where?.palm??0
  if(where)fitted.forEach((j,n)=>{j.carved={front:where.joints[n].front>=FRONT_CARVED*j.radius,back:where.joints[n].back>=BACK_CARVED*j.radius}})
  // The digits' own flexion creases among them always part the ridges.
  if(found)found.flexion=carvedFlexion(found,fitted,palmFrameOf(hand))
  // A palm made here follows its host. Fine lines hide among ridges; on
  // skin with none they are all there is to see, so they are drawn at well
  // under half strength. Made at the size of Whorl's palm tile, the map goes in texel
  // for texel. whorl-three stores slope per texel and clips at 0.11 mm, so
  // the map is made to stay under that.
  const make=host=>{
    if(!palmar||palmCarved>=PALM_CARVED)return null
    const tile=host?.palm?.size,n=size??Math.min(2048,Math.max(512,tile||1024))
    // A map larger than the tile is shrunk on the way in, which steepens it.
    return makePalm({side:hand.side,width:hand.palm.width,length:hand.palm.length,depth:palmDepth,seed,rare,
      fine:fine??(host?1:.4),size:n,...(host?{slope:HOST_SLOPE*Math.min(1,(tile||n)/n)}:{})})
  }
  // Whorl draws the palm relief when it is there. Otherwise this hook does.
  let made=layer===undefined,current=made?make(whorl):layer
  const carve=found&&carvedField(g,found,{unitsPerMM:hand.unitsPerMM,include,depth:carvedDepth,face:hand.palm.normal})
  const part=patch(mesh,hand,{layer:current,include,sharing:!!whorl,joints:fitted,styles:placed.styles,knuckles:knuckles?1:0,tone,shade,carve,carvedDepth})
  part.uniforms.creaseShare.value.w=depth;part.uniforms.creaseJointDeep.value=folds
  // Contract 5: whorl-three thins its ridges out along the ramp it is
  // given, so the joint creases ask with soft shoulders. An older host
  // cuts them on a line, and is asked for a clear strip.
  const ask=()=>{part.uniforms.creaseTaper.value=whorl?.contract>=5?1:0}
  ask()
  if(whorl)whorl.setPalmLayer(current)
  let pose=bindPose(mesh,hand,fitted,current,part.uniforms,part.mask)
  let disposed=false
  return {
    hand,
    get layer(){return current},
    // What the mesh carries in its own shape, or null: how much carved
    // line was found (mm, depth weighted), how much of it on the palm, and
    // how many pieces. Joints the mesh carries say so in joints[i].carved.
    carved:found&&{length:found.length,ridged:where.ridged,palm:palmCarved,palmFolds:palmar&&palmCarved>=PALM_CARVED,segments:found.depth.length},
    // How much of the depth of the carved lines is drawn, 0 to 1. Set it
    // at any time; 1 draws them as sculpted.
    get carvedDepth(){return part.uniforms.creaseCarvedDepth.value},
    set carvedDepth(v){
      if(disposed)throw Error('Creases were disposed')
      part.uniforms.creaseCarvedDepth.value=between(v)
    },
    // How far grown in the creases are, 0 to 1: everything this hook
    // draws, the palm relief it draws itself, the folds a pose deepens and
    // the joint creases, with their shade, their colour and what they ask
    // the ridges to give way. 0 leaves no trace, 1 is the full look. A
    // uniform: set it every frame if you like, nothing recompiles.
    get growth(){return part.uniforms.creaseGrowth.value},
    set growth(v){
      if(disposed)throw Error('Creases were disposed')
      if(typeof v!=='number'||!(v>=0&&v<=1))throw RangeError('growth must be between zero and one')
      part.uniforms.creaseGrowth.value=v
    },
    // Where the joint creases were placed, in the palm frame (mm).
    joints:fitted,
    // The nail plates left without creases: a list of vertex numbers for
    // each. Vertices named through the plates option come as one list.
    plates:loose,
    // Call after the pose changes (after matrices are current) to deepen
    // the creases the pose has closed. Pass elapsed seconds to have skin
    // settle over a few frames; leave it out to follow the pose exactly.
    update(dt){
      if(disposed)throw Error('Creases were disposed')
      pose.update(dt)
    },
    // Current load on every crease, 0 to 1: {joints: [...], folds: [distal, proximal, thenar]}.
    get loads(){return pose.loads},
    // Hand the palm relief to whorl-three ridges bound after these
    // creases, or pass null to draw it here again.
    attach(next){
      if(disposed)throw Error('Creases were disposed')
      host(next)
      if(whorl&&whorl!==next)try{whorl.setPalmLayer(null)}catch{}
      whorl=next||null
      part.share(!!whorl)
      ask()
      // A palm made here is made again for its new host.
      if(made){
        current=make(whorl)
        part.setLayer(current)
        pose=bindPose(mesh,hand,fitted,current,part.uniforms,part.mask)
      }
      if(whorl)whorl.setPalmLayer(current)
    },
    // Swap the palm relief. Pass null to clear it. Any {size, height,
    // valley} layer works, including one from another package.
    setLayer(next){
      if(disposed)throw Error('Creases were disposed')
      current=next;made=false
      part.setLayer(next)
      if(whorl)whorl.setPalmLayer(next)
      pose=bindPose(mesh,hand,fitted,current,part.uniforms,part.mask)
    },
    dispose(){
      if(disposed)return
      disposed=true
      part.dispose()
      if(whorl)try{whorl.setPalmLayer(null)}catch{}
    }
  }
}
