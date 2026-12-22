// Headless renders of the demo. Needs Chrome installed.
//   node scripts/shots.mjs out=renders/now layers=new,off whorl=0,1 views=hand,palm,close size=1300 light=-50
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {serve} from './serve.mjs'

// name=value; the value may itself hold = signs (query=side=left&units=0.001).
const arg=Object.fromEntries(process.argv.slice(2).map(a=>{const i=a.indexOf('=');return i<0?[a,'1']:[a.slice(0,i),a.slice(i+1)]}))
const list=(k,d)=>(arg[k]??d).split(',')
const out=resolve(arg.out??'renders/now'),size=+(arg.size??1300)
mkdirSync(out,{recursive:true})
const port=5180+Math.floor(Math.random()*400)
const server=await serve(port)
const browser=await chromium.launch({channel:'chrome',args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=d3d11','--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:size,height:size},deviceScaleFactor:1})
  page.on('console',m=>{if(m.type()==='error'||arg.log||m.text().startsWith('loads'))console.log('[page]',m.text().slice(0,2000))})
  page.on('pageerror',e=>console.log('[page error]',e.message))
  await page.goto(`http://127.0.0.1:${port}/demo/index.html?${arg.query??''}`)
  await page.waitForFunction(()=>window.study,null,{timeout:60000})
  await page.evaluate(()=>study.ready)
  console.log('page',await page.evaluate(()=>location.search+' '+document.querySelector('output').textContent))
  await page.addStyleTag({content:'nav,output{display:none}'})
  for(const whorl of list('whorl','0'))for(const layer of list('layers','new'))for(const view of list('views','hand,palm,close')){
    const light=+(arg.light??-50)
    const data=await page.evaluate(async s=>{await study.apply(s);if(s.view==='curl'||s.flex||s.wrist)console.log('loads '+JSON.stringify([...study.handles.values()].map(h=>h.loads)));return study.shot()},{whorl,layer,view,light,flex:+(arg.flex??0),wrist:+(arg.wrist??0)})
    const name=`${view}-${layer}${whorl==='1'?'-whorl':''}${arg.tag?'-'+arg.tag:''}.jpg`
    writeFileSync(resolve(out,name),Buffer.from(data.split(',')[1],'base64'))
    console.log(name)
  }
}finally{
  await browser.close()
  server.close()
}
