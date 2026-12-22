// Write a palm layer as PNGs without a browser: the relief lit from one
// side, and the valley mask.  node scripts/preview.mjs [out dir] [key=value ...]
import {deflateSync} from 'node:zlib'
import {writeFileSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {palmCreases} from '../src/index.js'
import {legacyPalmLayer} from '../src/legacy/index.js'

const crc=(()=>{const t=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0})
  return b=>{let c=~0;for(const v of b)c=t[(c^v)&255]^(c>>>8);return ~c>>>0}})()
export function png(gray,n){
  const raw=Buffer.alloc(n*(n+1))
  // Row 0 of a layer is the wrist; put it at the bottom of the picture.
  for(let y=0;y<n;y++)Buffer.from(gray.buffer,gray.byteOffset+(n-1-y)*n,n).copy(raw,y*(n+1)+1)
  const chunk=(type,data)=>{const b=Buffer.concat([Buffer.from(type),data]),len=Buffer.alloc(4),sum=Buffer.alloc(4)
    len.writeUInt32BE(data.length);sum.writeUInt32BE(crc(b));return Buffer.concat([len,b,sum])}
  const head=Buffer.alloc(13);head.writeUInt32BE(n,0);head.writeUInt32BE(n,4);head[8]=8;head[9]=0
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])
}
export function shade({size:n,height:h},light=[-.55,.6,.58]){
  const out=new Uint8Array(n*n),k=n/100
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const gx=.5*k*(h[y*n+Math.min(n-1,x+1)]-h[y*n+Math.max(0,x-1)]),gy=.5*k*(h[Math.min(n-1,y+1)*n+x]-h[Math.max(0,y-1)*n+x])
    const l=Math.hypot(gx,gy,1)
    out[y*n+x]=clamp(255*(.12+.88*Math.max(0,(-gx*light[0]-gy*light[1]+light[2])/l))**.8)
  }
  return out
}
const clamp=v=>Math.max(0,Math.min(255,Math.round(v)))
if(process.argv[1].endsWith('preview.mjs')){
  const out=resolve(process.argv[2]||'renders/tmp'),opt=Object.fromEntries(process.argv.slice(3).map(a=>a.split('=')).map(([k,v])=>[k,isNaN(+v)?v:+v]))
  mkdirSync(out,{recursive:true})
  const t=performance.now(),layer=opt.legacy?legacyPalmLayer({size:opt.size||560}):palmCreases(opt)
  console.log('generated in',Math.round(performance.now()-t),'ms')
  let lo=0,steep=0
  const n=layer.size,k=n/100
  for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
    lo=Math.min(lo,layer.height[y*n+x])
    steep=Math.max(steep,.5*k*Math.abs(layer.height[y*n+x+1]-layer.height[y*n+x-1]),.5*k*Math.abs(layer.height[(y+1)*n+x]-layer.height[(y-1)*n+x]))
  }
  console.log('deepest',lo.toFixed(3),'mm, steepest',steep.toFixed(3),'mm per unit')
  writeFileSync(resolve(out,'layer-relief.png'),png(shade(layer),n))
  writeFileSync(resolve(out,'layer-valley.png'),png(Uint8Array.from(layer.valley,v=>clamp(255*v)),n))
}
