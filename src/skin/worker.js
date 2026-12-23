import {layChart} from './chart.js'
import {growNet} from './net.js'
self.onmessage=({data})=>{
  try{
    if(data.net!==undefined){const r=growNet(data.net);self.postMessage(r,[r.bytes.buffer])}
    else{const r=layChart(data.skin,data.hand,{seed:data.seed,age:data.age});self.postMessage(r,[r.chart.buffer,r.field.buffer])}
  }catch(e){self.postMessage({error:e.message})}
}
