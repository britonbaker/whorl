// Runs inside the map worker and, for palm layers, on the main thread.
// No Three.js here.
import {atlas,grow,palmField,OF_LIFE} from './pads.js'
import {grainTile} from './grain.js'

// The atlas is three tiles wide. Digits take a tile each; the palm takes
// the square tile at column 2 of the second row.
export const palmTile=width=>{const tile=width/3;return {tile,row:tile*8/7,col:2*tile}}

// Height gradient in mm per texel, with a signed square-root encoding.
const SLOPE=.11
const encode=x=>128+Math.round(127*Math.sign(x)*Math.sqrt(Math.min(1,Math.abs(x)/SLOPE)))

// A palm layer is relief from another package, drawn on the palm chart.
// See docs/layers.md. Resample it to the tile so its size is free.
export function readLayer(layer,tile){
  if(!layer)return null
  const {size,height,valley}=layer
  if(!Number.isInteger(size)||size<8||size>4096)throw RangeError('Palm layer size must be an integer from 8 to 4096')
  if(!(height instanceof Float32Array)||height.length!==size*size)throw TypeError('Palm layer height must be a Float32Array of size*size millimetres')
  if(valley&&valley.length!==size*size)throw TypeError('Palm layer valley must hold size*size values from 0 to 1')
  const out={height:new Float32Array(tile*tile),valley:new Float32Array(tile*tile)}
  const scale=size/tile
  for(let y=0;y<tile;y++){
    const fy=Math.min(size-1,Math.max(0,(y+.5)*scale-.5)),y0=Math.floor(fy),y1=Math.min(size-1,y0+1),ty=fy-y0
    for(let x=0;x<tile;x++){
      const fx=Math.min(size-1,Math.max(0,(x+.5)*scale-.5)),x0=Math.floor(fx),x1=Math.min(size-1,x0+1),tx=fx-x0
      const mix=a=>(a[y0*size+x0]*(1-tx)+a[y0*size+x1]*tx)*(1-ty)+(a[y1*size+x0]*(1-tx)+a[y1*size+x1]*tx)*ty
      const q=y*tile+x,h=mix(height)
      if(!Number.isFinite(h))throw RangeError('Palm layer height must be finite')
      out.height[q]=h
      if(valley)out.valley[q]=Math.min(1,Math.max(0,mix(valley)))
    }
  }
  return out
}

// Write the palm tile: R valley, BA height gradient of the layer. The palm
// ridges are drawn by the shader and flatten inside the layer's valleys.
export function packPalm(packed,width,layer){
  const {tile,row,col}=palmTile(width)
  const fit=readLayer(layer,tile)
  for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
    const q=y*tile+x,o=4*((row+y)*width+col+x)
    packed[o]=fit?Math.min(255,255*fit.valley[q]):0;packed[o+1]=0
    packed[o+2]=fit?encode(.5*(fit.height[y*tile+Math.min(tile-1,x+1)]-fit.height[y*tile+Math.max(0,x-1)])):128
    packed[o+3]=fit?encode(.5*(fit.height[Math.min(tile-1,y+1)*tile+x]-fit.height[Math.max(0,y-1)*tile+x])):128
  }
}

const tileAt=(map,slot,row)=>{const wide=map.image.width,tile=wide/3;return (Math.floor(slot/3)*tile*8/7+row)*wide+slot%3*tile}
const shoulder=r=>r+.37*(r*r*(3-2*r)-r)
// Only an interactive preview needs the other profile. Keep three bytes
// per affected texel, including a one-texel rim for the slope. The palm,
// folds, pore channel and areas outside the drawn pad are never swapped.
function reliefPatch(data,tile,slot,pitch){
  const high=data.length/tile,scale=.043*(pitch/OF_LIFE)
  let left=tile,right=-1,top=high,bottom=-1
  for(let y=0,i=0;y<high;y++)for(let x=0;x<tile;x++,i++)if(data[i]!==127.5){
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=y
  }
  if(right<left)return null
  left=Math.max(0,left-1);right=Math.min(tile-1,right+1)
  top=Math.max(0,top-1);bottom=Math.min(high-1,bottom+1)
  const width=right-left+1,height=bottom-top+1,bytes=new Uint8Array(3*width*height)
  // Round to float just as the full height field does before differencing.
  const h=i=>Math.fround(scale*(shoulder((data[i]??127.5)/255)-.5))
  for(let y=top,j=0;y<=bottom;y++)for(let x=left;x<=right;x++){
    const i=y*tile+x
    bytes[j++]=data[i]
    bytes[j++]=encode(.5*(h(i+1)-h(i-1)))
    bytes[j++]=encode(.5*(h(i+tile)-h(i-tile)))
  }
  return {left:left+slot%3*tile,top:top+Math.floor(slot/3)*high,width,height,bytes}
}
// Reversible swap. A second tap restores the previous map byte for byte.
export function swapRelief(packed,stride,patches){
  for(const patch of patches){
    if(!patch)continue
    const {left,top,width,height,bytes}=patch
    for(let y=top,j=0;y<top+height;y++){
      for(let i=4*(y*stride+left),end=i+4*width;i<end;i+=4){
        const red=packed[i],blue=packed[i+2],alpha=packed[i+3]
        packed[i]=bytes[j];packed[i+2]=bytes[j+1];packed[i+3]=bytes[j+2]
        bytes[j++]=red;bytes[j++]=blue;bytes[j++]=alpha
      }
    }
  }
}
function growAlone(map,{side,digits,profile,pairShapes}){
  const tile=map.image.width/3,high=tile*8/7,pixels=new map.image.data.constructor(tile*high)
  const alternate=pairShapes&&profile.rings?new Float32Array(tile*high):null
  const info=grow(map,{side,digits,profile,alternate})
  const [[slot,at]]=Object.entries(map.userData.fields)
  for(let y=0;y<high;y++){const o=tileAt(map,+slot,y);pixels.set(map.image.data.subarray(o,o+tile),y*tile)}
  const result={slot:+slot,pixels,at,info:info[0]}
  if(alternate)result.patch=reliefPatch(alternate,tile,+slot,info[0].pitch)
  return result
}
function gather(map,grown){
  const tile=map.image.width/3,high=tile*8/7,fields=map.userData.fields={}
  for(const {slot,pixels,at} of grown){fields[slot]=at;for(let y=0;y<high;y++)map.image.data.set(pixels.subarray(y*tile,(y+1)*tile),tileAt(map,slot,y))}
  return grown.map(g=>g.info)
}

// Pack a single hand. Digit R holds relief, BA its slope. At close-up
// resolution G carries sweat openings. The palm has its own field.
//
// The digits owe nothing to each other and are most of the work. With
// `alone` only the one digit given is grown; `grown` takes them back, in
// the order of `digits`. The result is the same to the byte.
export function prepare(field){
  const {side,digits,profile,resolution=1,palmLayer,grown,alone}=field
  const map=atlas(resolution,field.rows??(digits.length>5?3:2),profile.rings?Float32Array:Uint8Array)
  if(alone)return growAlone(map,field)
  const info=grown?gather(map,grown):grow(map,{side,digits,profile})
  const {data,width,height}=map.image
  const {tile,row,col}=palmTile(width)
  const packed=new Uint8Array(width*height*4)
  const grain=grainTile(),h=new Float32Array(width*height)
  // A drawn print stands as much higher as its lines are wider, and has no grain of its own.
  const taller=[];if(profile.rings)digits.forEach((b,i)=>taller[b.slot??b.d]=info[i].pitch/OF_LIFE)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(x>=col&&y>=row&&y<row+tile)continue
    const i=x+width*y,r=data[i]/255
    // Interpolate at half texels. Repeating a sample in a 2x2 block
    // leaves a staircase in both slopes when viewed at macro scale.
    const gx=Math.floor(x/resolution)&511,gy=Math.floor(y/resolution)&511
    let g=grain[gy*512+gx]
    if(resolution===2){
      const nx=(gx+(x&1))&511,ny=(gy+(y&1))&511
      g=(g+grain[gy*512+nx]+grain[ny*512+gx]+grain[ny*512+nx])*.25
    }
    const v=shoulder(r)
    const drawn=taller.length?taller[3*Math.floor(y/(tile*8/7))+Math.floor(x/tile)]??1:0
    h[i]=drawn?.043*drawn*(v-.5):(.043+.018*(g/255-.5))*(v-.5)+.017*(g/255-.55)
    packed[4*i]=data[i];packed[4*i+1]=resolution===2?0:g
  }
  if(resolution===2)for(const [slot,field] of Object.entries(map.userData.fields)){
    if(!field?.openings)continue
    for(const opening of field.openings){
      const q=opening>>>8,j=Math.floor(q/tile),i=tileAt(map,+slot,j)+q%tile
      packed[4*i+1]=opening&255
    }
  }
  for(let i=width+1;i<h.length-width-1;i++){
    packed[4*i+2]=encode(.5*(h[i+1]-h[i-1]))
    packed[4*i+3]=encode(.5*(h[i+width]-h[i-width]))
  }
  packPalm(packed,width,palmLayer)
  // Under a drawn print the palm has lines of its own, a little wider than the fingertips'.
  return {width,height,packed,palm:profile.rings?palmField(side,{...profile,join:[],wide:1.25*info.reduce((s,i)=>s+i.pitch,0)/info.length/OF_LIFE}):palmField(side,profile,map.userData.fields),info}
}
