// A contact sheet of generated people: one row per print ID, one fingertip
// per digit. usage: node scripts/sheet.mjs [first seed] [count] [out.png]
import {writeFileSync,mkdirSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {chromium} from 'playwright-core'
import {prepare} from '../src/pack.js'
import {fitHand,fromTips,printId} from '../src/index.js'
import {landmarks,sheet} from '../test/fixture.mjs'
import {png} from './tile.mjs'

const first=+(process.argv[2]??1),count=+(process.argv[3]??8),out=resolve(process.argv[4]??'shots/sheet/people.png')
const names=['thumb','index','middle','ring','little']
// The pad, cut from the middle of each tile and turned fingertip up.
const box={x:100,y:70,w:360,h:360}
const rows=[]
for(let seed=first;seed<first+count;seed++){
  const {profile,digits}=fitHand(sheet(),fromTips(landmarks,'right'),1)
  const {packed,width,info}=prepare({side:'right',profile:{...profile,printSeed:seed},digits})
  const tile=width/3,th=tile*8/7
  const cells=digits.map((digit,i)=>{
    const slot=digit.slot??i,x0=slot%3*tile,y0=Math.floor(slot/3)*th,gray=new Uint8Array(box.w*box.h)
    for(let y=0;y<box.h;y++)for(let x=0;x<box.w;x++)
      gray[y*box.w+x]=packed[4*((y0+th-1-box.y-y)*width+x0+box.x+x)]
    return {src:'data:image/png;base64,'+png(gray,box.w,box.h).toString('base64'),family:info[i].family}
  })
  rows.push({id:printId({printSeed:seed}),cells})
  console.log(rows.at(-1).id,info.map(o=>o.family).join(' '))
}
const html=`<body style="margin:0;background:#101012;color:#e8e6e1;font:15px/1.3 system-ui"><table style="border-spacing:10px">
<tr><td></td>${names.map(n=>`<td style="color:#8d8a84">${n}</td>`).join('')}</tr>
${rows.map(r=>`<tr><td style="font:600 17px ui-monospace,Consolas,monospace;padding-right:8px">${r.id}</td>${r.cells.map(c=>
  `<td><img src="${c.src}" width="180" height="180" style="display:block;border-radius:8px"><div style="color:#8d8a84;font-size:13px;padding-top:4px">${c.family}</div></td>`).join('')}</tr>`).join('\n')}
</table></body>`
mkdirSync(dirname(out),{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
const page=await browser.newPage({deviceScaleFactor:2})
await page.setContent(html)
writeFileSync(out,await page.locator('table').screenshot())
await browser.close()
console.log('saved',out)
