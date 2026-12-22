import {prepare} from './pack.js'
self.onmessage=({data})=>{
  try{
    const result=prepare(data)
    self.postMessage(result,[result.packed.buffer,result.palm.data.buffer,result.palm.endAt.buffer,result.palm.ends.buffer])
  }catch(e){self.postMessage({error:e.message})}
}
