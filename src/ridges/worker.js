import {prepare} from './pack.js'
const buffers=(o,out=new Set())=>{if(ArrayBuffer.isView(o))out.add(o.buffer);else if(o&&typeof o==='object')for(const v of Object.values(o))buffers(v,out);return out}
self.onmessage=({data})=>{
  try{const result=prepare(data);self.postMessage(result,[...buffers(result)])}
  catch(e){self.postMessage({error:e.message})}
}
