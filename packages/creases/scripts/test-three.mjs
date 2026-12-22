// Run the tests against another Three.js release, so both ends of the peer
// range get tested:  node scripts/test-three.mjs 0.181.2
// The release is installed once into .three/<version>, beside the package,
// and node_modules is left as it is.
import {spawnSync} from 'node:child_process'
import {existsSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
const version=process.argv[2]
if(!/^\d+\.\d+\.\d+$/.test(version??''))throw Error('usage: node scripts/test-three.mjs <three version>')
const root=fileURLToPath(new URL('..',import.meta.url)),dir=join(root,'.three',version)
const pkg=join(dir,'node_modules','three','package.json')
if(!existsSync(pkg)){
  const npm=spawnSync('npm',['install','--prefix',dir,'--no-save','--no-package-lock','--no-audit','--no-fund',`three@${version}`],{stdio:'inherit',shell:process.platform==='win32'})
  if(npm.status)process.exit(npm.status)
}
console.log('three',JSON.parse(readFileSync(pkg,'utf8')).version)
const hook=`import {register} from 'node:module';register(${JSON.stringify(new URL('./three-resolve.mjs',import.meta.url).href)},{data:{dir:${JSON.stringify(join(dir,'node_modules'))}}})`
const withHook=['--import',`data:text/javascript,${encodeURIComponent(hook)}`]
// What the tests will see, through the hook.
spawnSync(process.execPath,[...withHook,'--input-type=module','-e',"const {REVISION}=await import('three');console.log('three seen by the tests: r'+REVISION)"],{cwd:root,stdio:'inherit'})
const run=spawnSync(process.execPath,[...withHook,'--test','test/*.test.mjs',...process.argv.slice(3)],{cwd:root,stdio:'inherit'})
process.exit(run.status??1)
