// Builds dist/whorl.js (one file, worker embedded, three external) and
// dist/demo.html (one file, opens from disk).
import {buildSync} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname,resolve} from 'node:path'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const read=f=>readFileSync(resolve(root,f),'utf8')
const worker=buildSync({entryPoints:[resolve(root,'src/worker.js')],minify:true,format:'iife',bundle:true,write:false}).outputFiles[0].text
if(/THREE|Vector3|three/.test(worker))throw Error('The worker must not pull in Three.js')

const spawn="const worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})"
const source=read('src/index.js')
if(!source.includes(spawn)||!source.includes('}finally{worker.terminate()}'))throw Error('Worker call site moved')
const entry=source
  .replace(spawn,'const url=URL.createObjectURL(new Blob(['+JSON.stringify(worker)+'],{type:"text/javascript"}));const worker=new Worker(url)')
  .replace('}finally{worker.terminate()}','}finally{worker.terminate();URL.revokeObjectURL(url)}')
const bundle=(contents,resolveDir,external=[])=>buildSync({stdin:{contents,resolveDir},minify:true,format:'esm',bundle:true,write:false,external}).outputFiles[0].text
mkdirSync(resolve(root,'dist'),{recursive:true})
const lib=bundle(entry,resolve(root,'src'),['three','whorl-solve'])
writeFileSync(resolve(root,'dist/whorl.js'),lib)

const demo=read('demo/demo.js').replace("'../src/index.js'",JSON.stringify(resolve(root,'dist/whorl.js').replaceAll('\\','/')))
const js=bundle(demo,resolve(root,'demo'))
writeFileSync(resolve(root,'dist/demo.html'),read('demo/index.html')+'<script type=module>'+js.replaceAll('</script','<\\/script')+'</script>\n')
console.log('dist/whorl.js',lib.length,'bytes (worker',worker.length+')')
