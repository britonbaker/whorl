// Hand Studio's periodic cell field, adapted for hairless finger pads.
// Sweat pores are already placed by the ridge solver, so omit follicles.
let tile
export function grainTile(){
 if(tile)return tile
 const width=512,n=32
 let seed=19417
 const rng=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
 const sites=Float32Array.from({length:n*n*4},rng)
 const out=new Uint8Array(width*width)
 for(let y=0;y<width;y++)for(let x=0;x<width;x++){
  const i=y*width+x
  const u=x/width*n,v=y/width*n
  const a=u+.052*Math.sin(v*3.92699+Math.sin(u*1.963495))+.019*(rng()-.5)
  const b=v+.063*Math.sin(u*3.14159+Math.cos(v*1.5708))+.022*(rng()-.5)
  const U=Math.floor(a),V=Math.floor(b)
  let nearest=9,next=9,site=0
  for(let j=V-1;j<=V+1;j++)for(let k=U-1;k<=U+1;k++){
   const id=4*((j&31)*n+(k&31))
   const dx=k+.09+sites[id]*.82-a,dy=j+.09+sites[id+1]*.82-b
   const d=dx*dx+dy*dy
   if(d<nearest){next=nearest;nearest=d;site=id}
   else if(d<next)next=d
  }
  const relief=sites[site+2]
  const height=Math.min(1,(Math.sqrt(next)-Math.sqrt(nearest))*(4.6+2.6*relief))
  const rim=(1-height)**2
  out[i]=Math.max(0,Math.min(255,176-85*nearest-(49+41*relief)*rim+22*(rng()-.5)))
 }
 return tile=out
}
