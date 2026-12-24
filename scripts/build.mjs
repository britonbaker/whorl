// Builds dist/whorl.js (everything in one file, its worker inside, three
// external), dist/trace.js and dist/demo.html (opens from disk).
import {build} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname,resolve} from 'node:path'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),at=f=>resolve(root,f),read=f=>readFileSync(at(f),'utf8')
const text=async o=>(await build({bundle:true,minify:true,write:false,target:'es2022',...o})).outputFiles[0].text
const WORKERS={ridges:'',skin:'',bake:''}
for(const k in WORKERS){WORKERS[k]=await text({entryPoints:[at(`src/${k}/worker.js`)],format:'iife'});if(/Vector3/.test(WORKERS[k]))throw Error('The worker must not pull in Three.js')}
const spawn="const worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})",end='}finally{worker.terminate()'
const inline={name:'worker',setup(b){b.onLoad({filter:/src[\\/](ridges|skin|bake)[\\/]index\.js$/},({path})=>{
  const of=path.match(/(ridges|skin|bake)[\\/]index\.js$/)[1],s=read(`src/${of}/index.js`);if(!s.includes(spawn)||!s.includes(end))throw Error('Worker call site moved')
  return {contents:s.replace(spawn,()=>'const url=URL.createObjectURL(new Blob(['+JSON.stringify(WORKERS[of])+'],{type:"text/javascript"}));const worker=new Worker(url)').replace(end,'}finally{worker.terminate();URL.revokeObjectURL(url)')}})}}
mkdirSync(at('dist'),{recursive:true})
const lib=await text({entryPoints:[at('src/index.js')],format:'esm',external:['three','whorl-solve'],plugins:[inline]})
writeFileSync(at('dist/whorl.js'),lib)
writeFileSync(at('dist/trace.js'),await text({entryPoints:[at('src/ridges/trace.js')],format:'esm'}))
const js=await text({stdin:{contents:read('demo/demo.js').replace("'../src/index.js'",JSON.stringify(at('dist/whorl.js').replaceAll('\\','/'))),resolveDir:at('demo')},format:'esm',external:['whorl-solve']})
writeFileSync(at('dist/demo.html'),read('demo/index.html')+'<script type=module>'+js.replaceAll('</script','<\\/script')+'</script>\n')
console.log('dist/whorl.js',Math.round(lib.length/1024)+' KB, workers',Object.values(WORKERS).map(w=>Math.round(w.length/1024)+' KB').join(' and '))
