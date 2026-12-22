import * as T from 'three'
import {MarchingCubes} from 'three/addons/objects/MarchingCubes.js'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {addRidges} from '../src/index.js'
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
document.querySelector('main').prepend(renderer.domElement)
renderer.toneMapping=T.ACESFilmicToneMapping
const scene=new T.Scene(),camera=new T.OrthographicCamera(-105,105,105,-105,.1,1000)
scene.background=new T.Color(0x171516)
const N=132
const mat=new T.MeshPhysicalMaterial({color:0xc88467,roughness:.24})
if(location.search.includes('alien'))mat.color.set(0x5f9c93)
const mc=new MarchingCubes(N,mat,false,false,160000)
// demo.html?alien: a narrow palm and six long fingers, to show that nothing
// here is tied to one human hand.
const alien=location.search.includes('alien')
const tips=alien?[[-70,66,0],[-51,150,0],[-32,172,0],[-10,183,0],[12,183,0],[34,170,0],[52,146,0]]:[[-83,94,0],[-36,166,0],[-12,179,0],[12,175,0],[36,156,0]]
const blend=(a,b,k)=>Math.min(a,b)-.25*k*Math.max(0,1-Math.abs(a-b)/k)**2
function sdf(x,y,z){
  let d=20*(Math.hypot(x/42,(y-43)/53,z/14)-1)
  d=blend(d,12*(Math.hypot(x/29,(y+10)/40,z/11)-1),6)
  d=blend(d,13*(Math.hypot((Math.abs(x)-24)/19,(y-38)/34,(z-5)/12)-1),5)
  for(const [tx,ty] of tips){
    const thumb=alien?tx<-60:Math.abs(tx)>50,px=thumb?Math.sign(tx)*35:tx*(alien?.72:.81),py=thumb?(alien?22:36):69
    const r=alien?(thumb?8.6:7.1):thumb?10.8:Math.abs(tx)<16?9.35:8.7
    const dx=tx-px,dy=ty-py,t=Math.min(1-r/Math.hypot(dx,dy),Math.max(0,((x-px)*dx+(y-py)*dy)/(dx*dx+dy*dy)))
    const b=Math.hypot(x-px-t*dx,y-py-t*dy,z*.98)-r*(1.16-.26*t+.084*Math.cos(14*t))
    d=blend(d,b,thumb?11:6)
  }
  return d
}
mc.isolation=0;mc.field.fill(-100)
for(let k=48;k<85;k++)for(let j=0;j<N;j++)for(let i=0;i<N;i++)
  mc.field[i+N*(j+N*k)]=-sdf((i/N-.5)*224,(j/N-.5)*224+78,(k/N-.5)*224)
mc.update()
const g0=new T.BufferGeometry()
// Three.js r188 indexes its marching cubes; before that they are a plain list.
const cubes=mc.geometry,used=cubes.index?cubes.drawRange.count:mc.count
g0.setAttribute('position',new T.BufferAttribute(cubes.attributes.position.array.slice(0,cubes.index?undefined:used*3),3))
if(cubes.index)g0.setIndex([...cubes.index.array.slice(0,used)])
const geo=mergeVertices(g0.scale(112,112,112).translate(0,78,0),.025)
geo.computeVertexNormals()
const vertex=new T.Vector3(),delta=.1
for(let i=0;i<geo.attributes.position.count;i++){
 const {x,y,z}=vertex.fromBufferAttribute(geo.attributes.position,i)
 vertex.set(sdf(x+delta,y,z)-sdf(x-delta,y,z),sdf(x,y+delta,z)-sdf(x,y-delta,z),sdf(x,y,z+delta)-sdf(x,y,z-delta)).normalize()
 geo.attributes.normal.setXYZ(i,vertex.x,vertex.y,vertex.z)
}
const mesh=new T.Mesh(geo,mat);scene.add(mesh)
scene.add(new T.HemisphereLight(0xffead8,0xbccafa,1.1))
function sun(x,y,z,p,c){const l=new T.DirectionalLight(c,p);l.position.set(x,y,z);scene.add(l)}
sun(-1,.6,.27,2.4,0xffead9);sun(1,.7,.1,1.8,0xffd8be);sun(.4,-.5,1,.55,0xe3edff)

const base=mat.clone(),canvas=renderer.domElement,zoom=document.querySelector('input'),label=document.querySelector('output')
let target=[-35,154],detail=true,ready=false
function draw(){
 const aspect=canvas.width/canvas.height,r=105/Math.pow(40,+zoom.value/100)*Math.max(1,1/aspect)
 const k=Math.min(1,(105-r/Math.max(1,1/aspect))/84)
 const x=target[0]*k,y=83+(target[1]-83)*k
 camera.left=-r*aspect;camera.right=r*aspect;camera.bottom=-r;camera.top=r;camera.updateProjectionMatrix()
 camera.position.set(x,y,300);camera.lookAt(x,y,0)
 mesh.material=(!ready||detail)?mat:base
 renderer.render(scene,camera)
 if(ready)label.textContent=(2*r).toFixed(1)+' mm'
}
function resize(){
 const box=canvas.parentElement.getBoundingClientRect()
 const scale=Math.min(devicePixelRatio,1450/Math.max(box.width,box.height))
 renderer.setSize(Math.round(box.width*scale),Math.round(box.height*scale),false);draw()
}
window.addEventListener('resize',resize)
zoom.oninput=draw
canvas.onwheel=e=>{e.preventDefault();zoom.value=+zoom.value-e.deltaY*.035;draw()}
document.querySelectorAll('[data-view]').forEach(btn=>btn.onclick=()=>{
 target=btn.dataset.view==='palm'?[0,48]:[-35,154]
 zoom.value=btn.dataset.view==='full'?0:btn.dataset.view==='palm'?49:73;draw()
})
const toggle=document.querySelector('#toggle')
toggle.onclick=()=>{detail=!detail;toggle.textContent=detail?'Ridges on':'Ridges off';toggle.setAttribute('aria-pressed',detail);draw()}
resize()
const ts=performance.now()
const bind=extra=>addRidges(mesh,{unitsPerMM:1,resolution:2,landmarks:{tips,wrist:[0,0,0],normal:[0,0,1]},...(alien?{patterns:Array(7).fill('whorl'),ridgeSpacing:1.5}:{patterns:['whorl','loop','arch','reverse','whorl']}),...extra})
bind().then(api=>{
 ready=true;draw();console.log('Ready ms',performance.now()-ts)
 window.study={renderer,scene,camera,api,draw,base,mat,mesh,bind}
}).catch(e=>{label.textContent=e.message;console.error(e)})
