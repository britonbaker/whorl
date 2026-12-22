// Static server for the demo. node scripts/serve.mjs [port]
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {dirname,resolve,extname,sep} from 'node:path'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.css':'text/css'}
export function serve(port=5179){
  const server=createServer(async(req,res)=>{
    let path=decodeURIComponent(new URL(req.url,'http://x').pathname)
    if(path==='/')path='/demo/index.html'
    const file=resolve(root,'.'+path)
    if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return}
    try{
      const body=await readFile(file)
      res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream','cache-control':'no-store'}).end(body)
    }catch{res.writeHead(404).end('Not found')}
  })
  return new Promise(done=>server.listen(port,'127.0.0.1',()=>done(server)))
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const port=+process.argv[2]||5179
  await serve(port)
  console.log('Demo at http://127.0.0.1:'+port+'/')
}
