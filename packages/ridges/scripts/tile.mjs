// Dumps one digit tile of the atlas as a PNG, to look at the chart itself.
// usage: node scripts/tile.mjs [slot] [resolution] [channel] [out.png]
import {deflateSync,crc32} from 'node:zlib'
import {writeFileSync} from 'node:fs'
import {prepare} from '../src/pack.js'
import {fitHand,fromTips} from '../src/index.js'
import {landmarks,sheet} from '../test/fixture.mjs'

export function png(gray,w,h){
  const raw=Buffer.alloc((w+1)*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw[y*(w+1)+1+x]=gray[y*w+x]
  const chunk=(type,data)=>{
    const body=Buffer.concat([Buffer.from(type),data]),out=Buffer.alloc(body.length+8)
    out.writeUInt32BE(data.length,0);body.copy(out,4);out.writeUInt32BE(crc32(body)>>>0,body.length+4)
    return out
  }
  const head=Buffer.alloc(13)
  head.writeUInt32BE(w,0);head.writeUInt32BE(h,4);head[8]=8
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])
}
if(process.argv[1].endsWith('tile.mjs')){
  const slot=+(process.argv[2]??1),resolution=+(process.argv[3]??1),channel=+(process.argv[4]??0)
  const {profile,digits}=fitHand(sheet(),fromTips(landmarks,'right'),1)
  const {packed,width}=prepare({side:'right',profile,digits,resolution})
  const tile=width/3,th=tile*8/7,x0=slot%3*tile,y0=Math.floor(slot/3)*th
  const gray=new Uint8Array(tile*th)
  // Flip so the fingertip is at the top.
  for(let y=0;y<th;y++)for(let x=0;x<tile;x++)gray[(th-1-y)*tile+x]=packed[4*((y0+y)*width+x0+x)+channel]
  const out=process.argv[5]??`shots/debug/tile${slot}.png`
  // Optional crop "x,y,w,h" (after the flip) and integer zoom.
  const [cx,cy,cw,ch]=(process.argv[6]??`0,0,${tile},${th}`).split(',').map(Number),zoom=+(process.argv[7]??1)
  const view=new Uint8Array(cw*zoom*ch*zoom)
  for(let y=0;y<ch*zoom;y++)for(let x=0;x<cw*zoom;x++)view[y*cw*zoom+x]=gray[(cy+Math.floor(y/zoom))*tile+cx+Math.floor(x/zoom)]
  writeFileSync(out,png(view,cw*zoom,ch*zoom))
  console.log(out,tile,th)
}
