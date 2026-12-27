import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,MeshStandardMaterial,MeshToonMaterial} from 'three'
import {addWhorl} from '../src/index.js'
import {unwrap} from '../src/bake/unwrap.js'
import {prepare} from '../src/ridges/pack.js'
import {landmarks,sheet} from './ridges/fixture.mjs'
// A closed hand made of capsules and a flattened ball, as one skin of triangles (surface nets).
const JOINTS=[[[-25,30,0],[-50,60,0],[-66,80,0],[-80,95,0]],[[-30,90,0],[-32,125,0],[-34,148,0],[-35,166,0]],[[-10,94,0],[-11,135,0],[-12,160,0],[-12,180,0]],[[11,92,0],[12,130,0],[12,155,0],[12,174,0]],[[30,84,0],[33,115,0],[35,138,0],[36,156,0]]]
function solid(step=3.5){
  const d=(p)=>{let m=1e9;const u=[p[0]/42,(p[1]-45)/56,p[2]/14];m=(Math.hypot(...u)-1)*14
    for(const j of JOINTS)for(let k=0;k<3;k++){const a=j[k],b=j[k+1],e=b.map((v,c)=>v-a[c]),r=p.map((v,c)=>v-a[c]),t=Math.max(0,Math.min(1,(r[0]*e[0]+r[1]*e[1]+r[2]*e[2])/(e[0]**2+e[1]**2+e[2]**2)));m=Math.min(m,Math.hypot(...r.map((v,c)=>v-t*e[c]))-8)}
    // The arm.
    return Math.min(m,Math.max((Math.hypot(p[0]/24,p[2]/13)-1)*13,p[1]-30,-60-p[1]))}
  const lo=[-100,-70,-22],n=[60,78,14],at=(i,j,k)=>i+n[0]*(j+n[1]*k),D=new Float32Array(n[0]*n[1]*n[2])
  for(let k=0;k<n[2];k++)for(let j=0;j<n[1];j++)for(let i=0;i<n[0];i++)D[at(i,j,k)]=d([lo[0]+i*step,lo[1]+j*step,lo[2]+k*step])
  const cell=new Map(),position=[],index=[]
  for(let k=0;k<n[2]-1;k++)for(let j=0;j<n[1]-1;j++)for(let i=0;i<n[0]-1;i++){let c=0;const s=[0,0,0]
    for(let e=0;e<8;e++)for(let q=0;q<3;q++){if(e>>q&1)continue;const f=e|1<<q,A=[i+(e&1),j+(e>>1&1),k+(e>>2)],B=[i+(f&1),j+(f>>1&1),k+(f>>2)],a=D[at(...A)],b=D[at(...B)];if(a<0===b<0)continue;const t=a/(a-b);c++;for(let w=0;w<3;w++)s[w]+=A[w]+t*(B[w]-A[w])}
    if(c){cell.set(at(i,j,k),position.length/3);for(let w=0;w<3;w++)position.push(lo[w]+step*s[w]/c)}}
  for(let k=1;k<n[2]-1;k++)for(let j=1;j<n[1]-1;j++)for(let i=1;i<n[0]-1;i++)for(let q=0;q<3;q++){const o=[0,0,0];o[q]=1;const a=D[at(i,j,k)],b=D[at(i+o[0],j+o[1],k+o[2])];if(a<0===b<0)continue
    const u=[0,0,0],v=[0,0,0];u[(q+1)%3]=1;v[(q+2)%3]=1;const c=(x,y)=>cell.get(at(i-x*u[0]-y*v[0],j-x*u[1]-y*v[1],k-x*u[2]-y*v[2])),f=[c(0,0),c(1,0),c(1,1),c(0,1)],g=a<0?f:[...f].reverse();index.push(g[0],g[1],g[2],g[0],g[2],g[3])}
  const normal=new Float32Array(position.length);for(let i=0;i<position.length;i+=3){const p=position.slice(i,i+3),g=[0,1,2].map(c=>{const a=[...p],b=[...p];a[c]+=.5;b[c]-=.5;return d(a)-d(b)}),l=Math.hypot(...g)||1;g.forEach((v,c)=>normal[i+c]=v/l)}
  return {position:Float32Array.from(position),normal,index:Uint32Array.from(index)}
}
test('a hand laid flat covers every triangle once, unturned and hardly stretched',()=>{
  const m=solid(),r=unwrap({...m,hand:{landmarks:{wrist:landmarks.wrist,normal:landmarks.normal,fingers:JOINTS}},unitsPerMM:1}),U=r.uv
  assert.equal(r.index.length,m.index.length);for(let i=0;i<r.index.length;i++)assert.equal(r.from[r.index[i]],m.index[i])
  for(const v of U)assert(v>=0&&v<=1);assert(r.charts.length>=12,'palm, back and ten sides of digits');for(const c of r.charts){assert(c.turned<.01,JSON.stringify(c));assert(c.stretch<.2,JSON.stringify(c))}
  // No two triangles on the same spot.
  const S=1024,own=new Int32Array(S*S).fill(-1);let twice=0,filled=0;for(let t=0;t<r.index.length;t+=3){const [a,b,c]=[0,1,2].map(e=>[U[2*r.index[t+e]]*S,U[2*r.index[t+e]+1]*S]),A=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(Math.abs(A)<1e-9)continue
    for(let y=Math.floor(Math.min(a[1],b[1],c[1]));y<=Math.max(a[1],b[1],c[1]);y++)for(let x=Math.floor(Math.min(a[0],b[0],c[0]));x<=Math.max(a[0],b[0],c[0]);x++){const w=[[b,c],[c,a],[a,b]].map(([p,q])=>((q[0]-p[0])*(y+.5-p[1])-(q[1]-p[1])*(x+.5-p[0]))/A);if(w.some(v=>v<=1e-3))continue;if(own[y*S+x]>=0)twice++;else{own[y*S+x]=t;filled++}}}
  assert(twice<filled*.004,`${twice} of ${filled} covered twice`);assert(filled>S*S*.4,`only ${(filled/S/S*100).toFixed()}% used`)
})
function workers(t){const old=globalThis.Worker;t.after(()=>{globalThis.Worker=old});globalThis.Worker=class{postMessage(d){queueMicrotask(()=>this.onmessage({data:prepare(d)}))}terminate(){}}}
const where={side:'left',unitsPerMM:1,landmarks,print:'W-0421',skin:false}
test('baking says what it needs, and leaves the hand as it was',async t=>{
  workers(t);const mesh=new Mesh(sheet(),new MeshStandardMaterial()),w=await addWhorl(mesh,where),was=[mesh.geometry,mesh.material]
  await assert.rejects(w.bake(),/whorl\.bake\(renderer\)/);await assert.rejects(w.bake({isWebGLRenderer:true,capabilities:{maxTextureSize:4096}},{size:3000}),/512, 1024, 2048/)
  await assert.rejects(w.bake({isWebGLRenderer:true,capabilities:{maxTextureSize:4096}},{size:8192}),/no more than 4096/);assert.deepEqual([mesh.geometry,mesh.material],was);w.dispose()
  const drawn=await addWhorl(new Mesh(sheet(),new MeshToonMaterial()),where);await assert.rejects(drawn.bake({isWebGLRenderer:true,capabilities:{maxTextureSize:4096}}),/toon/);drawn.dispose()
})

test('pose updates skip only the baked hand, and undo cannot cancel a later bake',async t=>{
  // Exercise the real bake/undo lifecycle. Substitute the UV worker and
  // WebGL readback so the test also runs on a machine without a GPU.
  workers(t)
  const mesh=new Mesh(sheet(),new MeshStandardMaterial()),live=[mesh.geometry,mesh.material]
  const w=await addWhorl(mesh,where),hand=w.hands[0]
  t.after(()=>w.dispose())
  const canvas=globalThis.OffscreenCanvas,image=globalThis.ImageData
  t.after(()=>{
    if(canvas===undefined)delete globalThis.OffscreenCanvas;else globalThis.OffscreenCanvas=canvas
    if(image===undefined)delete globalThis.ImageData;else globalThis.ImageData=image
  })
  globalThis.OffscreenCanvas=class{getContext(){return {putImageData(){}}}}
  globalThis.ImageData=class{}
  globalThis.Worker=class{
    postMessage({position,index}){
      const count=position.length/3,from=Uint32Array.from({length:count},(_,i)=>count-1-i)
      const data={from,index:index.map(i=>from[i]),uv:new Float32Array(count*2),perMM:.01}
      queueMicrotask(()=>this.onmessage({data}))
    }
    terminate(){}
  }
  const r={isWebGLRenderer:true,capabilities:{maxTextureSize:512,getMaxAnisotropy:()=>1},
    getRenderTarget(){},getActiveCubeFace(){},getActiveMipmapLevel(){},getClearColor:c=>c,getClearAlpha(){},
    setClearColor(){},setRenderTarget(){},compileAsync(){},render(){},readRenderTargetPixelsAsync(){}}
  let probes=0,second=0
  const original=hand.creases.update
  hand.creases.update=()=>{probes++}
  t.after(()=>{hand.creases.update=original})
  // A second live hand in the same object should continue to animate.
  const other={creases:{update(){second++}},dispose(){}}
  w.update();assert.equal(probes,1)
  const a=await w.bake(r,{size:512})
  assert.equal(hand.baked,true);assert.notEqual(mesh.geometry,live[0])
  w.hands.push(other);w.update();w.hands.pop()
  assert.deepEqual([probes,second],[1,1])
  a.undo();assert.equal(hand.baked,false);assert.equal(mesh.geometry,live[0])
  w.update();assert.equal(probes,2)
  const b=await w.bake(r,{size:512}),current=mesh.geometry
  a.undo();assert.equal(mesh.geometry,current);assert.equal(hand.baked,true)
  w.update();assert.equal(probes,2)
  b.undo();assert.equal(mesh.geometry,live[0]);assert.equal(mesh.material,live[1])
  w.update();assert.equal(probes,3)
})
