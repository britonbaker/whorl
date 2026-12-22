import {reliefMap} from './relief.js'

// The crease layer as it shipped inside the Humanoit papillary module,
// kept as a baseline to compare against. relief.js is the original
// generator, unchanged. The shaping below is what ridge-prep.js did to
// its output before packing.
function box(src,n,radius){
  const pass=new Float32Array(n*n),out=new Float32Array(n*n),w=2*radius+1
  for(let y=0;y<n;y++){
    let sum=0
    for(let x=-radius;x<n;x++){
      if(x+radius<n)sum+=src[y*n+x+radius]
      if(x>radius)sum-=src[y*n+x-radius-1]
      if(x>=0)pass[y*n+x]=sum/w
    }
  }
  for(let x=0;x<n;x++){
    let sum=0
    for(let y=-radius;y<n;y++){
      if(y+radius<n)sum+=pass[(y+radius)*n+x]
      if(y>radius)sum-=pass[(y-radius-1)*n+x]
      if(y>=0)out[y*n+x]=sum/w
    }
  }
  return out
}

export function legacyPalmLayer({side='right',size=560,depth=1,width=1,length=1,fineFolds=1}={}){
  const profile={size:185*length,depth:width,width,palm:length,wrist:Math.sqrt(width),digits:[1,1,1,1,1],fineFolds}
  const bytes=reliefMap(profile,size,side==='left'?0:5)
  const r=Float32Array.from(bytes,v=>v/255)
  const near=box(r,size,Math.round(.004*size))
  const rounded=box(near,size,Math.round(.004*size))
  const broad=box(rounded,size,Math.round(.011*size))
  const roll=box(broad,size,Math.round(.014*size))
  const height=new Float32Array(size*size),valley=new Float32Array(size*size)
  for(let i=0;i<r.length;i++){
    const fold=depth*(.31*r[i]+.89*rounded[i]+.24*broad[i])
    height[i]=-.42*fold+depth*.39*(roll[i]-rounded[i])
    valley[i]=Math.min(1,fold)
  }
  return {size,height,valley}
}
