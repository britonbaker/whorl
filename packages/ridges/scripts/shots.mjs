// Renders the built demo in Chrome and saves stills to shots/<name>/.
// usage: node scripts/shots.mjs [name] [size]
import {chromium} from 'playwright-core'
import {writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {dirname,resolve} from 'node:path'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const name=process.argv[2]||'latest',size=+process.argv[3]||900
const out=resolve(root,'shots',name)
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=d3d11']})
try{
  const page=await browser.newPage({viewport:{width:size,height:size}})
  page.on('console',m=>console.log('[page]',m.text().slice(0,300)))
  page.on('pageerror',e=>console.log('[error]',e.message))
  await page.goto(pathToFileURL(resolve(root,'dist/demo.html')).href)
  await page.waitForFunction(()=>window.study?.api,null,{timeout:30000})
  const views=[['hand','full',0],['palm','palm',49],['pad','pad',73],['core','pad',95],['thumb','thumb',70]]
  for(const [label,view,zoom] of views){
    const data=await page.evaluate(([view,zoom])=>{
      const button=document.querySelector('[data-view='+view+']')
      if(!button)return null
      button.click()
      document.querySelector('input').value=zoom
      const {renderer,scene,camera,draw,base,mat,mesh}=study
      draw()
      const jpg=m=>{mesh.material=m;renderer.render(scene,camera);return renderer.domElement.toDataURL('image/jpeg',.95).split(',')[1]}
      return {off:jpg(base),on:jpg(mat)}
    },[view,zoom])
    if(!data)continue
    for(const k of ['off','on'])writeFileSync(resolve(out,label+'_'+k+'.jpg'),Buffer.from(data[k],'base64'))
  }
  // Remove the ridges and bind another person's prints on the same
  // material, then the first again. A stale program keeps the old maps.
  const again=await page.evaluate(async()=>{
    const {renderer,scene,camera,mat,mesh}=study
    mesh.material=mat
    const shot=()=>{renderer.render(scene,camera);return renderer.domElement.toDataURL('image/png')}
    const before=shot()
    study.api.dispose()
    const bare=shot()
    study.api=await study.bind({printSeed:7})
    const other=shot()
    study.api.dispose()
    study.api=await study.bind()
    return {removed:bare!==before,changed:other!==before&&other!==bare,restored:shot()===before}
  })
  console.log('rebind',JSON.stringify(again))
  if(!again.removed||!again.changed||!again.restored)process.exitCode=1
  console.log('saved',out)
}finally{await browser.close()}
