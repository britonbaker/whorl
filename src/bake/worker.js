import {unwrap} from './unwrap.js'
self.onmessage=({data})=>{try{const r=unwrap(data);self.postMessage(r,[r.uv.buffer,r.index.buffer,r.from.buffer])}catch(e){self.postMessage({error:e.message})}}
