const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const sq=x=>x*x
// Distance is squared. Tabulate the two falloffs below 8-bit precision.
const bankProfile=Float32Array.from({length:41474},(_,i)=>{
 const d=i/1024
 return .46*Math.exp(-1.53*d)+.54*Math.exp(-d*.225)
})
export function reliefMap(profile,N=512,side=0,paths=null){
 const radius=clamp((185/profile.size)*Math.sqrt(profile.depth),.81,1.27)
 const scale=N/100,found=new Float32Array(N*N),prior=found.slice()
 const px=x=>scale*(x+50),py=y=>scale*(y+10)
 function stamp(dst,x,y,w,h){
  const f=1/(w*w),r=4.5*w
  for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(N-1,y+r);j++)
   for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(N-1,x+r);i++){
    const d=(sq(i-x)+sq(j-y))*f
    const n=j*N+i
    dst[n]=Math.max(dst[n],h*(bankProfile[Math.round(d*1024)]??0))
   }
 }
 function trace(dst,path,width,phase=null){
  const n=path.length-2
  for(let i=1;i<n;i+=2){
   const a=path[i],b=path[i+1],u=path[i+2]-a,v=path[i+3]-b
   const steps=Math.max(1,Math.ceil(Math.hypot(u,v)*scale*1.65))
   for(let k=0;k<=steps;k++){
    const t=k/steps,p=(i-1+t*2)/(n-1)
    const w=phase===null?Math.min(1,Math.sin(p*Math.PI)*3)**.62:Math.sin(p*Math.PI)**.49
    let x=px(a+t*u),y=py(b+t*v)
    // Preserve observed paths. Only estimated folds taper unevenly,
    // divide into branches and change depth along their material length.
    let depth=1,span=1
    if(phase!==null){
     const roll=Math.sin(13*p+phase)+.58*Math.sin(29*p-.7*phase)+.29*Math.cos(63*p+phase)
     const gap=Math.exp(-sq((p-.48-.22*Math.sin(phase))/.071))
     // Uneven banks and small interruptions follow arc length, never pose.
     const grain=Math.sin(.83*x/scale+.62*y/scale+phase)+.47*Math.sin(2.31*y/scale-.96*x/scale)
     const bend=scale*.075*grain*w/Math.max(.001,Math.hypot(u,v))
     x-=v*bend;y+=u*bend
     depth=clamp(.98+.21*roll+.105*grain-.58*gap,.23,1.21)
     span=1.02+.18*roll-.21*gap
    }
    stamp(dst,x,y,width*radius*scale*(.65+.35*w)*span,w*path[0]*depth)

   }
  }
 }
 if(paths&&profile.lines?.length&&(profile.traceMix??1)===1)return profile.lines
 for(const line of profile.lines||[])trace(found,line,.157+.169*line[0])
 // At full trace weight the displacement contains only accepted paths.
 // This also makes erasing a path remove the underlying groove.
 const mix=profile.traceMix??1,out=new Uint8Array(N*N)
 const traced=!!profile.lines?.length
 if(traced&&mix===1){
  for(let j=0;j<out.length;j++)out[j]=Math.round(255*Math.min(1,found[j]))
  return out
 }
 const density=clamp(profile.fineFolds??1,0,2)
 const shape=(profile.width/profile.palm-1),thumb=(profile.digits[0]-1)
 const hand=profile.scanShape
 const flare=clamp((hand?.mound??0)*.32-(hand?.roots?.[0]?.[0]??0)*.095,-2.6,4.8)
 const height=clamp((hand?.roots?.[0]?.[1]??0)*.26,-4,3)
 const drift=shape*7+thumb*4+(profile.wrist-1)*4-.58*flare
 const arch=clamp(((hand?.bands?.[2]??1)-1)*21+shape*3,-2.2,2.2)
 const bias=side ? .72 : -.58
 function arc(power,width,A,B,C,D,n=56){
  const line=[power]
  for(let j=0;j<=n;j++){
   const t=j/n,r=1-t
   for(let i=0;i<2;i++)line.push(r*r*r*A[i]+3*r*r*t*B[i]+3*r*t*t*C[i]+t*t*t*D[i])
  }
  // Vary a fold's depth and direction over several scales. Branches
  // share a root and tangent with the parent and taper at the far end.
  const seed=A[0]*.9+D[1]*.24+shape*4+bias*1.71+drift*.21
  const sx=D[0]-A[0],sy=D[1]-A[1],inv=1/Math.max(1,Math.hypot(sx,sy))
  for(let j=0;j<=n;j++){
   const t=j/n,q=Math.sin(Math.PI*t)
   // Keep short lines on the same directional flow as the major folds.
   const drift=q*Math.min(1,1/(inv*52))*(.76*Math.sin(9*t+seed)+.26*Math.sin(17*t-seed)+.09*Math.cos(39*t+seed))
   line[2*j+1]-=drift*sy*inv;line[2*j+2]+=drift*sx*inv
  }
  if(paths){paths.push(line);return line}
  // Interrupted companion furrows sit on one bank of a deep fold.
  // Follow the local tangent around the thenar turn instead of the chord.
  if(power>.5)for(let section=0;section<3;section++){
   const start=3+section*15+Math.floor(4*Math.sin(seed+section)**2)
   const count=9+Math.floor(9*Math.cos(seed*.49+section)**2)
   const bank=[power*(.23+.16*Math.sin(seed+section)**2)]
   for(let j=start;j<=Math.min(n-1,start+count);j++){
    const k=2*j+1,t=(j-start)/count
    const dx=line[k+2]-line[k-2],dy=line[k+3]-line[k-1]
    const gap=(section===1?-1:1)*(.48+.95*Math.sin(t*Math.PI)+.17*Math.cos(seed+8*t))
    const m=gap/Math.max(.001,Math.hypot(dx,dy))
    bank.push(line[k]-dy*m,line[k+1]+dx*m)
   }
   trace(prior,bank,.20,seed+section)
  }
  trace(prior,line,width*(power>.5 ? .97 : 1.08),seed)
  if(power>.5)for(let j=0;j<9;j++){
   const start=4+Math.floor(j*5.12+1.5*Math.sin(seed+j*4.93)),fork=[power*(.24+.19*Math.cos(j+seed)**2)]
   const direction=Math.sin(j*17+seed)>0?1:-1
   const reach=Math.min(n-start,6+Math.floor(10*Math.abs(Math.sin(j*3+seed))))
   for(let k=0;k<=reach;k++){
    const m=start+k,t=k/reach
    const split=direction*Math.pow(t,1.55)*(1.38+3.1*Math.sin(seed+j)**2)+.12*t*Math.sin(6*t+seed)
    fork.push(line[2*m+1]-split*sy*inv,line[2*m+2]+split*sx*inv)
   }
   trace(prior,fork,.179+.031*Math.sin(seed+j),seed+j)
  }
  return line
 }
 // The transverse pair follows the pad arc and the thumb crease
 // departs from the web and turns around the base of the thumb.
 arc(.73,.505,[-17+bias,77+arch],[-6,66+arch],[17,58+bias],[42,67+arch])
 arc(.72,.465,[-35-flare,62+height],[-18,52+drift],[3,55+drift],[31,32+bias])
 arc(.74,.54,[-34-flare,62+height],[-12+drift,55+height],[1+drift,28],[-20,4])
 if(profile.secondThumb)arc(.73,.54,[34+flare,62+height],[12-drift,55+height],[-1-drift,28],[20,4])
 if(paths)return paths
 arc(.37,.206,[-17,72],[-5,73+arch],[-5,65],[10,64])
 arc(.39,.21,[-15,54],[-1,44],[6,46],[20,39+bias])
 arc(.37,.18,[-11,49],[-9,34],[-6,27],[-17,18])
 arc(.38,.22,[8,63],[23,60],[30,60],[40,63+arch])
 arc(.24,.23,[-10,9],[-1,25],[-6,43],[1,59])
 arc(.31,.24,[-20,70],[-9,63],[-4,63],[5,65])
 arc(.35,.19,[14,60],[19,68],[24,65],[27,74])
 arc(.35,.24,[-17,57],[-5,47],[-4,30],[-9,26])
 arc(.28,.25,[-26,11],[-6,25],[0,43],[13,63])
 arc(.34,.25,[-20,9],[-12,16],[-8,21],[-4,35])
 arc(.32,.24,[-34,58],[-20,53],[-11,59],[4,51])
 arc(.32,.21,[24,41],[26,39],[30,34],[34,33])
 arc(.25,.23,[28,15],[14,23],[6,43],[18,64])
 arc(.33,.24,[-25,71],[-14,68],[-9,68],[7,63])
 // Thenar fan and interrupted wrist folds follow the heel, fading before
 // they reach the central hollow. Small offsets distinguish the two palms.
 arc(.28,.23,[-31,54],[-16,45],[-16+bias,35],[-22,25])
 arc(.21,.19,[-30,45],[-20,35],[-23,29],[-28,23])
 arc(.26,.23,[-22,13],[-15+bias,10],[-9,8],[-5,5])
 arc(.29,.32,[-30,6],[-17,1+bias],[-6,7],[5,5])
 arc(.26,.26,[-4,5],[6,4+bias],[16,2],[28,8])
 arc(.22,.21,[4,59],[12,53],[19,54+bias],[30,47])
 // Short, oblique secondary compression marks span the heel and pads.
 for(let i=0;i<Math.round(42*density);i++){
  const seed=i*2.39996+bias
  const u=13*Math.sin(seed)+15*Math.cos(seed*.37)
  const v=37+28*Math.sin(seed*.7)
  const a=4.5+2.4*Math.cos(seed*.83),b=5*Math.sin(seed*2+.44)
  arc((.20+.14*Math.sin(seed)**2)*(.70+.30*density),.19,[u-a,v-b],[u-1,v-.3*b],[u+3,v+.6*b+1],[u+a,v+b],18)
 }
 // Small local fans of flexion lines cross the ridge field. Keep the
 // tips discontinuous, and carry the same pattern through pose changes.
 let state=0x521aba9b ^ (side?0x657:0)
 const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)
 for(let i=0;i<Math.round(118*density);i++){
  const x=random()*73-36,y=random()*75+4
  const theta=(y>58?.21*Math.sin(x*.14):x<-9?Math.atan2(y-33,x+41)+1.37:x>12?1.23:.46)
   +(random()-.5)*.87+(random()<.32?1.18:0)
  const count=1+Math.floor(4*random())
  for(let j=0;j<count;j++){
   const angle=theta+.16*j+.16*random(),l=1+random()**2*5
   const u=Math.cos(angle),v=Math.sin(angle),offset=j*(.54+random()),bend=(random()-.5)*l*.35
   const line=[(.12+.18*random())*(.66+.34*density)]
   for(let k=-5;k<=5;k++){
    const f=k/5,h=offset+bend*f*f
    line.push(x+u*l*f-v*h,y+v*l*f+u*h)
   }
   trace(prior,line,.093+.072*random(),random()*6.28)
  }
 }
 // Secondary folds branch into short, faded tributaries. Work in
 // millimetres so switching atlas quality does not change the hand.
 function filament(x,y,angle,length,width,power,order){
  const phase=random()*6.283,segments=Math.ceil(length*2)+2
  const curve=[power],bend=(random()-.5)*.72
  for(let k=0;k<=segments;k++){
   const t=k/segments,a=angle+bend*t+.16*Math.sin(5*t+phase)+.19*(random()-.5)
   curve.push(x,y)
   if(order&&k===Math.ceil(segments*.48)){
    const sign=random()<.5?-1:1
    filament(x,y,a+sign*(.37+random()*.76),length*(.27+.44*random()),width*.8,power*.76,order-1)
   }
   x+=Math.cos(a)*length/segments;y+=Math.sin(a)*length/segments
  }
  trace(prior,curve,width,phase)
 }
 // Keep existing tributaries as density rises. Vary the local direction
 // with the same pad geometry that places the main flexion lines.
 state=0x127a3e ^ (side?0x657:0)
 for(let k=0;k<Math.round(940*density);k++){
  const x=random()*82-41,y=random()*86-2
  const fan=profile.secondThumb&&x>6?1.54-Math.atan2((y-34-height)/profile.palm,(39-x+flare)/profile.width):x<-6?Math.atan2((y-34-height)/profile.palm,(x+39+flare)/profile.width)+1.6:x>12?1.17:.42
  const theta=(y>59+arch?.32*Math.sin(x*.17/profile.width):fan)+(random()-.5)*1.16
  const angle=theta+(random()<.3?1.27:0)
  filament(x,y,angle,1.6+random()**2*6,.075+random()*.058,(.07+random()*.114)*(.52+.48*density),k%4?1:2)
 }
 for(let j=0;j<out.length;j++){
  // Filter only the synthetic field. The thin lines are close to one texel
  // across and unfiltered maxima turn into sharp stair steps at grazing light.
  const core=prior[j]
  const near=j>=N&&j<out.length-N?(prior[j-N]+prior[j+N]+prior[j-1]+prior[j+1])*.25:core
  const smooth=.47*core+.53*near
  const synthetic=smooth*(1.035+.77*Math.exp(-4*smooth))
  const h=traced?synthetic*(1-mix)+found[j]*mix:synthetic
  out[j]=Math.round(255*Math.min(1,h))
 }
 return out
}
