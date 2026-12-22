import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {addCreases,palmCreases,describeHand} from 'whorl-creases'
import {legacyPalmLayer} from '../src/legacy/index.js'
import {buildHand,rig} from './hand.js'

const params=new URLSearchParams(location.search)
const state={layer:params.get('layer')||'new',whorl:params.get('whorl')||'0',view:params.get('view')||'hand',
  light:+(params.get('light')??-50),flex:+(params.get('flex')??0),wrist:+(params.get('wrist')??0)}
const label=document.querySelector('output')
const flip=params.get('side')==='left'?-1:1
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
document.querySelector('main').append(renderer.domElement)
renderer.toneMapping=T.NeutralToneMapping
renderer.toneMappingExposure=1.05
const scene=new T.Scene()
scene.background=new T.Color(0x0f1012)
const pmrem=new T.PMREMGenerator(renderer)
scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture
scene.environmentIntensity=.42
const camera=new T.PerspectiveCamera(26,1,5,4000)
const controls=new OrbitControls(camera,renderer.domElement)
const key=new T.DirectionalLight(0xfff1e2,2.6),fill=new T.DirectionalLight(0xdfe8ff,.5)
fill.position.set(.6*flip,-.2,1)
scene.add(key,fill)

const skin=()=>new T.MeshPhysicalMaterial({color:0xc98f76,roughness:.5,sheen:.35,sheenColor:new T.Color(0xff8a6a),sheenRoughness:.55})
// ?side=left mirrors the hand and ?units=0.001 builds it in metres, to
// check that neither changes the picture.
const hand=buildHand({side:params.get('side')||'right',unitsPerMM:+(params.get('units')||1)})
// Two copies of the hand: one with creases alone, one that also carries
// Whorl ridges. Whorl takes a moment to grow, so it binds on first use.
const alone=new T.SkinnedMesh(hand.geometry,skin()),shared=new T.SkinnedMesh(hand.geometry.clone(),skin())
alone.frustumCulled=shared.frustumCulled=false
alone.scale.setScalar(1/hand.unitsPerMM);shared.scale.setScalar(1/hand.unitsPerMM)
scene.add(alone,shared)
const rigs=[rig(alone,hand),rig(shared,hand)]
const bind={side:hand.side,unitsPerMM:hand.unitsPerMM,landmarks:hand.landmarks}
const frame=describeHand(alone,bind).palm
const layers={
  // Left undefined, addCreases makes the palm itself, to suit what it is bound with.
  new:()=>undefined,
  legacy:()=>legacyPalmLayer({side:hand.side,width:frame.width,length:frame.length})
}
const made={},handles=new Map()
let whorl=null,first=null

const views={
  hand:{at:[18,62,0],from:[18,62,640]},
  palm:{at:[3,47,6],from:[3,47,290]},
  close:{at:[-2,52,10],from:[-2,52,118]},
  thenar:{at:[20,34,12],from:[20,34,105]},
  fingers:{at:[4,128,4],from:[4,128,250]},
  wrist:{at:[2,6,8],from:[2,6,150]},
  rake:{at:[3,50,6],from:[-150,-60,190]},
  back:{at:[18,62,0],from:[18,62,-640]},
  knuckles:{at:[2,132,-4],from:[2,132,-230]},
  side:{at:[10,70,20],from:[-430,150,330]},
  curl:{at:[2,92,26],from:[-70,20,300]}
}
function look(name){
  const v=views[name]||views.hand
  camera.position.set(flip*v.from[0],v.from[1],v.from[2]);controls.target.set(flip*v.at[0],v.at[1],v.at[2]);controls.update()
}
function lights(){
  const a=state.light*Math.PI/180,el=40*Math.PI/180
  key.position.set(flip*Math.sin(a)*Math.cos(el),Math.cos(a)*Math.cos(el),Math.sin(el)*(camera.position.z<0?-1:1))
}
function draw(){renderer.render(scene,camera)}
// Pose both hands, then let the creases read the new pose off the mesh.
function pose(){
  for(const set of rigs)set({curl:state.flex/100,wrist:state.wrist/100})
  for(const handle of handles.values())handle.update()
}

async function apply(change={}){
  const before={...state}
  Object.assign(state,change)
  const mesh=state.whorl==='1'?shared:alone
  // ?order=before binds the creases first and the ridges second, to show
  // that either order gives the same picture.
  if(state.whorl==='1'&&!whorl&&params.get('order')==='before'&&state.layer!=='off'){
    made[state.layer]??=layers[state.layer]()
    handles.set(shared,addCreases(shared,{...bind,layer:made[state.layer]}))
    const {addRidges}=await import('whorl-three')
    whorl=await addRidges(shared,{...bind,resolution:+(params.get('resolution')||1)})
    handles.get(shared).attach(whorl)
    first=handles.get(shared)
  }
  if(state.whorl==='1'&&!whorl){
    label.textContent='Growing ridges…'
    const {addRidges}=await import('whorl-three')
    whorl=await addRidges(shared,{...bind,resolution:+(params.get('resolution')||1)})
  }
  alone.visible=mesh===alone;shared.visible=mesh===shared
  const keep=first&&handles.get(mesh)===first&&state.layer===before.layer
  first=keep?first:null
  if(!keep){handles.get(mesh)?.dispose();handles.delete(mesh)}
  if(keep)label.textContent=state.layer+' creases, bound before the ridges'
  else if(state.layer!=='off'){
    const t=performance.now()
    made[state.layer]??=layers[state.layer]()
    handles.set(mesh,addCreases(mesh,{...bind,whorl:mesh===shared?whorl:null,layer:made[state.layer]}))
    label.textContent=state.layer+' creases, '+(performance.now()-t).toFixed(0)+' ms'
  }else label.textContent='no creases'
  if(change.view||before.view!==state.view||!apply.done)look(state.view)
  apply.done=true
  pose()
  lights()
  for(const set of document.querySelectorAll('fieldset[data-key]'))
    for(const b of set.querySelectorAll('button'))b.setAttribute('aria-pressed',String(state[set.dataset.key]===b.dataset.value))
  draw()
}

function resize(){
  const box=renderer.domElement.parentElement.getBoundingClientRect()
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  renderer.setSize(box.width,box.height,false)
  camera.aspect=box.width/box.height;camera.updateProjectionMatrix();draw()
}
window.addEventListener('resize',resize)
controls.addEventListener('change',draw)
for(const set of document.querySelectorAll('fieldset[data-key]'))
  for(const b of set.querySelectorAll('button'))b.onclick=()=>apply({[set.dataset.key]:b.dataset.value})
document.querySelector('#light').value=state.light
document.querySelector('#light').oninput=e=>{state.light=+e.target.value;lights();draw()}
for(const k of ['flex','wrist']){
  document.querySelector('#'+k).value=state[k]
  document.querySelector('#'+k).oninput=e=>{state[k]=+e.target.value;pose();draw()}
}
resize()
// For scripts/shots.mjs and for poking at from the console.
window.study={renderer,scene,camera,controls,state,views,apply,draw,pose,alone,shared,handles,
  shot:(type='image/jpeg')=>{draw();return renderer.domElement.toDataURL(type,.95)},
  ready:apply().catch(e=>{label.textContent=e.message;console.error(e);throw e})}
