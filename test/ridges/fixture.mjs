import {PlaneGeometry} from 'three'
export const landmarks={wrist:[0,0,0],normal:[0,0,1],tips:[[-80,95,0],[-35,166,0],[-12,180,0],[12,174,0],[36,156,0]]}
export const sheet=()=>new PlaneGeometry(180,190,60,64).translate(0,95,0)
export const hash=(packed,width,skip=()=>false)=>{
  let h=2166136261
  for(let y=0,i=0;y<packed.length/4/width;y++)for(let x=0;x<width;x++,i+=4){
    if(skip(x,y))continue
    for(let c=0;c<4;c++)h=Math.imul(h^packed[i+c],16777619)
  }
  return (h>>>0).toString(16)
}
// A stand-in for a crease package: one straight groove across the palm.
export function groove(size=128,depth=.3){
  const height=new Float32Array(size*size),valley=new Float32Array(size*size)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const d=((y+.5)/size-.6)/.02,v=Math.exp(-d*d)
    height[y*size+x]=-depth*v;valley[y*size+x]=v
  }
  return {size,height,valley}
}
