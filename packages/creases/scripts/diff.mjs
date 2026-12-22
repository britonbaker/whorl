// Largest and mean pixel difference between two images, 0 to 255.
//   node scripts/diff.mjs a.jpg b.jpg
import {chromium} from 'playwright-core'
import {readFileSync} from 'node:fs'

const [a,b]=process.argv.slice(2).map(f=>'data:image/jpeg;base64,'+readFileSync(f).toString('base64'))
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  const out=await page.evaluate(async urls=>{
    const data=[]
    for(const url of urls){
      const img=new Image();img.src=url;await img.decode()
      const c=new OffscreenCanvas(img.width,img.height),x=c.getContext('2d')
      x.drawImage(img,0,0);data.push(x.getImageData(0,0,c.width,c.height).data)
    }
    let max=0,sum=0
    for(let i=0;i<data[0].length;i++){const d=Math.abs(data[0][i]-data[1][i]);max=Math.max(max,d);sum+=d}
    return {max,mean:sum/data[0].length}
  },[a,b])
  console.log(`largest difference ${out.max} of 255, mean ${out.mean.toFixed(4)}`)
}finally{await browser.close()}
