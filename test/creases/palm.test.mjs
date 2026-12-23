import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {palmCreases,palmTraits} from '../../src/creases/index.js'
// The crease layer this package replaced, kept in the repository (not the
// package) as a baseline.
import {legacyPalmLayer} from './legacy/index.js'
import {sample} from './fixture.mjs'
import {WRIST_END,canvas,stroke} from '../../src/creases/palm.js'

// The most the valley mask asks within a chart unit of a point.
const valleyAt=(layer,x,y)=>{
  const n=layer.size,at=(X,Y)=>layer.valley[Math.min(n-1,Math.max(0,Math.floor((Y+10)*n/100)))*n+Math.min(n-1,Math.max(0,Math.floor((X+50)*n/100)))]
  let most=0
  for(let a=-1;a<=1;a+=.25)for(let b=-1;b<=1;b+=.25)most=Math.max(most,at(x+a,y+b))
  return most
}

const layer=palmCreases({size:512})

test('a palm layer is a square of millimetres and a fold mask',()=>{
  assert.equal(layer.size,512)
  assert.ok(layer.height instanceof Float32Array&&layer.height.length===512*512)
  assert.ok(layer.valley instanceof Float32Array&&layer.valley.length===512*512)
  let low=0,high=0
  for(let i=0;i<layer.height.length;i++){
    const h=layer.height[i],v=layer.valley[i]
    assert.ok(Number.isFinite(h)&&v>=0&&v<=1)
    low=Math.min(low,h);high=Math.max(high,h)
  }
  // Folds go about a millimetre into the skin, and nothing rises beside
  // them: the skin between them stays level.
  assert.ok(low<-.5&&low>-1.3,`deepest ${low}`)
  assert.ok(high<=0,`highest ${high}`)
})

test('the same seed gives the same palm, another seed another',()=>{
  const again=palmCreases({size:512}),other=palmCreases({size:512,seed:7})
  assert.deepEqual(again.height,layer.height)
  let differ=0
  for(let i=0;i<other.height.length;i++)if(Math.abs(other.height[i]-layer.height[i])>.05)differ++
  assert.ok(differ>500,`${differ} texels differ`)
})

test('three flexion folds lie where a palm has them',()=>{
  const [distal,proximal,thenar]=layer.folds.stations
  // Chart units: X negative on the thumb side, Y 0 at the wrist, about 75 at the knuckles.
  for(const [x,y] of distal)assert.ok(y>58&&y<82&&x>-25,`distal fold at ${x}, ${y}`)
  for(const [x,y] of proximal)assert.ok(y>36&&y<62,`proximal fold at ${x}, ${y}`)
  for(const [x,y] of thenar)assert.ok(y>5&&y<56&&x<8,`thenar fold at ${x}, ${y}`)
  for(const fold of layer.folds.stations)for(const [x,y,nx,ny] of fold){
    // A fold is two strands in places, so look a little to either side.
    const floor=Math.min(...[-2,-1,0,1,2].map(s=>sample(layer,x+s*nx,y+s*ny)))
    assert.ok(floor<-.25,`fold floor at ${x.toFixed(1)}, ${y.toFixed(1)} is ${floor}`)
    // The skin beside a fold stands higher than its floor on both sides.
    // (Close in: further out another fold may cross.)
    for(const s of [-5,5])assert.ok(sample(layer,x+s*nx,y+s*ny)>floor+.15,`bank at ${x.toFixed(1)}, ${y.toFixed(1)}: ${sample(layer,x+s*nx,y+s*ny)} against ${floor}`)
  }
})

test('few deep folds, many faint lines',()=>{
  let deep=0,marked=0,faint=0
  for(let i=0;i<layer.height.length;i++){
    if(layer.height[i]<-.3)deep++
    if(layer.valley[i]>.6)marked++
    if(layer.valley[i]>.03&&layer.valley[i]<.4)faint++
  }
  const area=layer.height.length
  // Four folds of near equal strength, each a couple of millimetres wide.
  assert.ok(deep/area>.02&&deep/area<.06,`${(100*deep/area).toFixed(1)}% of the chart is deep`)
  assert.ok(marked/area<.045,`${(100*marked/area).toFixed(1)}% is strongly marked`)
  assert.ok(faint>3*marked,'fine lines cover more skin than the folds, at a fraction of the strength')
})

test('the relief is flat at the chart border, so no seam shows',()=>{
  const n=layer.size
  for(let i=0;i<n;i++)for(const q of [i,(n-1)*n+i,i*n,i*n+n-1])assert.ok(Math.abs(layer.height[q])<1e-4)
})

const steepest=({size:n,height:h})=>{
  let steep=0
  for(let j=1;j<n-1;j++)for(let i=1;i<n-1;i++){
    const q=j*n+i
    steep=Math.max(steep,Math.abs(h[q+1]-h[q-1]),Math.abs(h[q+n]-h[q-n]))
  }
  return .5*steep
}

test('given a slope budget, the map stays under it and keeps its folds',()=>{
  // Millimetres per texel. Deep folds on a big hand at a small size ask for more than this.
  const ask={size:512,depth:1.6,width:1.15,length:1.15,seed:2}
  const free=palmCreases(ask),held=palmCreases({...ask,slope:.1})
  assert.ok(steepest(free)>.1,`unheld it is ${steepest(free).toFixed(3)}`)
  assert.ok(steepest(held)<=.1,`held it is ${steepest(held).toFixed(4)}`)
  let a=0,b=0
  for(let i=0;i<free.height.length;i++){a=Math.min(a,free.height[i]);b=Math.min(b,held.height[i])}
  // The deepest point is a cleft, and the clefts are what give way first.
  assert.ok(b/a>.4&&b/a<1,`the deepest point keeps ${(100*b/a).toFixed(0)}% of its depth`)
  for(const [x,y] of held.folds.stations.flat())assert.ok(sample(held,x,y)<-.3,`fold at ${x.toFixed(1)}, ${y.toFixed(1)} is ${sample(held,x,y)}`)
  // A map already inside the budget is left as it is.
  assert.deepEqual(palmCreases({size:512,slope:.2}).height,layer.height)
  assert.throws(()=>palmCreases({slope:0}))
})

test('a fold runs up the lower palm and meets the thenar fold at the wrist',()=>{
  for(const seed of [0,1,2,3,4,5,6,8,9]){
    const made=palmCreases({size:512,seed}),{thenar,longitudinal}=made.folds.paths,{fate}=made.folds.traits
    const floor=([x,y])=>Math.min(...[-1.5,-.75,0,.75,1.5].flatMap(a=>[-1,0,1].map(b=>sample(made,x+a,y+b))))
    // The thenar fold is clear a few millimetres above the wrist, then runs
    // out into the first wrist crease: no deeper anywhere on the way than
    // the line above it, shallower at every step over its last few
    // millimetres, so its end is no notch, and nothing left past the crease.
    const [gone,whole]=WRIST_END
    const above=thenar.filter(([,y])=>y>whole&&y<whole+10).map(floor)
    for(const d of above)assert.ok(d<-.15,`seed ${seed}: thenar fold above the wrist is ${d}`)
    const end=thenar.filter(([,y])=>y<=whole)
    assert.ok(end.length>4&&end.at(-1)[1]<gone,`seed ${seed}: thenar fold reaches Y ${end.at(-1)[1]}`)
    for(const p of end)assert.ok(floor(p)>=Math.min(...above),`seed ${seed}: ${floor(p)} at Y ${p[1]}, deeper than the line above`)
    const last=end.filter(([,y])=>y<gone+4.5)
    for(let i=1;i<last.length;i++)assert.ok(floor(last[i])>=floor(last[i-1])-.01,`seed ${seed}: deeper at Y ${last[i][1]} (${floor(last[i])}) than above it (${floor(last[i-1])})`)
    for(const p of end.filter(([,y])=>y<gone))assert.ok(floor(p)>-.01,`seed ${seed}: ${floor(p)} left at Y ${p[1]}, past the first wrist crease`)
    // And it stops parting the ridges as it goes.
    for(const p of end.filter(([,y])=>y<gone-1))assert.ok(valleyAt(made,p[0],p[1])<.05,`seed ${seed}: valley ${valleyAt(made,p[0],p[1])} at Y ${p[1]}`)
    // Some people have no line up the middle of the palm.
    if(fate.kind==='absent'){assert.equal(longitudinal.length,0,`seed ${seed}`);continue}
    // Where there is one it climbs past the middle of the palm, from the
    // wrist, from the middle of the palm or from the heel of the hand.
    const [x0,y0]=longitudinal[0],[x1,y1]=longitudinal.at(-1)
    assert.ok(y1>42&&Math.abs(x1)<24,`seed ${seed}: it runs up to ${x1}, ${y1}`)
    if(fate.from!=='wrist'){assert.ok(y0>5,`seed ${seed}: from the ${fate.from}, it starts at Y ${y0}`);continue}
    // From the wrist it starts beside the thenar fold, and a clear one is
    // a clear fold in its lower half.
    assert.ok(Math.min(...thenar.map(([x,y])=>Math.hypot(x-x0,y-y0)))<4,`seed ${seed}: the two meet`)
    assert.ok(y0<3,`seed ${seed}: it starts at Y ${y0}`)
    if(fate.kind==='strong')for(const p of longitudinal.filter(([,y])=>y>8&&y<34))assert.ok(floor(p)<-.1,`seed ${seed}: floor at ${p} is ${floor(p)}`)
    // Higher up the two have parted.
    const [mx,my]=longitudinal.find(([,y])=>y>30)
    assert.ok(Math.min(...thenar.map(([x,y])=>Math.hypot(x-mx,y-my)))>2.5,`seed ${seed}: a V, not one line`)
  }
})

// The four folds, each by where it runs.
const span=path=>path.length?{x0:path[0][0],y0:path[0][1],x1:path.at(-1)[0],y1:path.at(-1)[1]}:null

// Chart position of texel q in a map of side n.
const chartX=(q,n)=>100*((q%n)+.5)/n-50,chartY=(q,n)=>100*(Math.floor(q/n)+.5)/n-10
// The outer base of the thumb (where whorl-three eases its ridges) and the
// heel of the hand, generously: everything else is the palm away from them.
const thumbBase=(x,y)=>Math.exp(-(((x+34)/23)**2+((y-27)/28)**2))
const awayFromShallow=(x,y)=>thumbBase(x,y)<.004&&y>=24
const sha=a=>createHash('sha1').update(Buffer.from(a.buffer)).digest('hex').slice(0,12)

test('seed 0 is the reference palm, and draws the same every time',()=>{
  // The height map palmCreases({size: 512}) makes, since folds stopped
  // raising a bank beside them.
  assert.equal(sha(layer.height),'e35745a6a1b6')
  const t=palmTraits(0)
  assert.equal(t.reference,true)
  assert.equal(t.form,'usual')
  assert.equal(palmTraits(0,{rare:true}),t,'and stays so with the rare forms allowed')
  assert.equal(layer.folds.traits,t)
})

test('the outer base of the thumb and the heel of the hand carry a net of thin, shallow creases',()=>{
  const N=512,h=layer.height
  const share=([x0,x1,y0,y1])=>{
    let n=0,k=0,deepest=0
    for(let q=0;q<N*N;q++){
      const x=chartX(q,N),y=chartY(q,N)
      if(x>x0&&x<x1&&y>y0&&y<y1){n++;if(h[q]<-.003)k++;deepest=Math.min(deepest,h[q])}
    }
    return {creased:k/n,deepest}
  }
  // Before the net, about 5% of the thumb mound and 15% of the heel was
  // creased this deep; the folds run 0.6 mm and more.
  const mound=share([-42,-26,16,38]),heel=share([-20,20,2,14])
  assert(mound.creased>.4,`thumb base ${mound.creased}`)
  assert(heel.creased>.3,`heel ${heel.creased}`)
  assert(mound.deepest>-.1,`as shallow as the fine lines: ${mound.deepest} mm`)
  // It parts the ridges only lightly: on average the middle of the thumb
  // base asks for a few per cent, about 1% before.
  let sum=0,n=0
  for(let q=0;q<N*N;q++)if(thumbBase(chartX(q,N),chartY(q,N))>.6){sum+=layer.valley[q];n++}
  assert(sum/n<.06,`valley ${sum/n}`)
})

test('a seed is a person: the folds lie and run differently from one palm to the next, within anatomy',()=>{
  const people=Array.from({length:600},(_,k)=>palmTraits(k+1))
  const share=f=>people.filter(f).length/people.length
  // Where the heart line ends.
  for(const [end,rate] of [['web',.3],['between',.3],['middle',.25],['index',.15]])assert.ok(Math.abs(share(t=>t.heart.end===end)-rate)<.06,`heart line ending ${end}: ${share(t=>t.heart.end===end)}`)
  // Head line slope and length, from nearly level to steep and from short to right across.
  const slopes=people.map(t=>t.head.slope),reaches=people.map(t=>t.head.reach)
  assert.ok(Math.min(...slopes)<.55&&Math.max(...slopes)>1.4)
  assert.ok(Math.min(...reaches)<8&&Math.max(...reaches)>38)
  assert.ok(Math.abs(share(t=>t.head.start==='separate')-.25)<.06)
  // The life line's swing, and the line up the middle: strong, faint, broken or none.
  const swings=people.map(t=>t.life.swing)
  assert.ok(Math.min(...swings)<.75&&Math.max(...swings)>1.2)
  for(const [kind,rate] of [['strong',.3],['faint',.3],['broken',.2],['absent',.2]])assert.ok(Math.abs(share(t=>t.fate.kind===kind)-rate)<.06,`fate ${kind}: ${share(t=>t.fate.kind===kind)}`)
  // Clean palms and busy ones.
  const busy=people.map(t=>t.busy)
  assert.ok(Math.min(...busy)<.55&&Math.max(...busy)>1.5)
  // And the maps follow. The heart line ends further toward the thumb when
  // it runs under the index finger than when it stops under the middle one.
  const drawn=Object.fromEntries([1,3,4,6,11,13,17,21].map(seed=>[seed,palmCreases({size:256,seed})]))
  const ends={}
  for(const [seed,made] of Object.entries(drawn)){
    const t=made.folds.traits,heart=span(made.folds.paths.distal),head=span(made.folds.paths.proximal)
    ;(ends[t.heart.end]??=[]).push(heart.x1)
    // The heart line always starts at the little-finger edge, the head line on the thumb side.
    assert.ok(heart.x0>40&&heart.y0>55&&heart.y0<72,`seed ${seed}: heart line from ${heart.x0}, ${heart.y0}`)
    assert.ok(head.x0<-38&&Math.abs(head.x1-t.head.reach)<3,`seed ${seed}: head line from ${head.x0} to ${head.x1}, reach ${t.head.reach}`)
    assert.equal(made.folds.paths.longitudinal.length===0,t.fate.kind==='absent')
  }
  assert.ok(Math.max(...ends.index)<Math.min(...ends.middle)-15,JSON.stringify(ends))
  // Heads that run as far fall as steeply as the person's does.
  // How far the head line has fallen from where it starts by the middle of the palm.
  const fall=seed=>{const h=drawn[seed].folds.paths.proximal,at=h.find(([x])=>x>-5)??h.at(-1);return h[0][1]-at[1]}
  const [steep,level]=[4,6]
  assert.ok(palmTraits(steep).head.slope>palmTraits(level).head.slope+.5&&fall(steep)>fall(level)+6,`steep ${fall(steep)}, level ${fall(level)}`)
})

test('both hands of one seed are one person, each drawn with its own small differences',()=>{
  const left=palmCreases({size:256,seed:9,side:'left'}),right=palmCreases({size:256,seed:9,side:'right'})
  assert.deepEqual(left.folds.traits,right.folds.traits)
  assert.notDeepEqual(left.height,right.height)
  for(const name of ['distal','proximal','thenar']){
    const a=span(left.folds.paths[name]),b=span(right.folds.paths[name])
    assert.ok(Math.hypot(a.x1-b.x1,a.y1-b.y1)<6,`${name}: ${JSON.stringify([a,b])}`)
  }
})

test('the rare forms are off unless asked for, and then come at about the rate they are met',()=>{
  let single=0,sydney=0
  for(let seed=1;seed<=4000;seed++){
    const off=palmTraits(seed),on=palmTraits(seed,{rare:true})
    assert.equal(off.form,'usual')
    if(on.form==='single')single++
    else if(on.form==='sydney')sydney++
    // Allowing them changes nothing else about a person.
    else assert.deepEqual(on,off)
  }
  assert.ok(single>40&&single<90,`${single} single folds in 4000`)
  assert.ok(sydney>160&&sydney<320,`${sydney} Sydney lines in 4000`)
  assert.throws(()=>palmTraits(3,{rare:1}),TypeError)
  assert.throws(()=>palmCreases({seed:3,rare:'yes'}),TypeError)
})

test('one transverse fold where heart and head lines merge, and a Sydney line',()=>{
  const seedOf=form=>{for(let s=1;;s++)if(palmTraits(s,{rare:true}).form===form)return s}
  const one=palmCreases({size:512,seed:seedOf('single'),rare:true}),{distal,proximal,thenar}=one.folds.paths
  // One fold for both: from beside the life line on the thumb side to the far edge of the palm.
  assert.deepEqual(distal,proximal)
  const across=span(distal)
  assert.ok(across.x0<-38&&across.x1>44&&across.y1>50&&across.y1<72,JSON.stringify(across))
  assert.ok(Math.hypot(thenar[0][0]-across.x0,thenar[0][1]-across.y0)<3,'it leaves the life line')
  for(const [x,y] of one.folds.stations[0])assert.ok(sample(one,x,y)<-.25,`fold at ${x.toFixed(1)}, ${y.toFixed(1)} is ${sample(one,x,y)}`)
  // A Sydney line: the head line runs right across to the far edge.
  const seed=seedOf('sydney'),sydney=palmCreases({size:256,seed,rare:true}),head=span(sydney.folds.paths.proximal)
  assert.ok(head.x1>44,`the head line ends at ${head.x1}`)
  assert.ok(span(palmCreases({size:256,seed}).folds.paths.proximal).x1<44,'not without rare')
})

// Walk a fold and look across it: the valley mask every 0.05 chart units
// out to four units either side, with where along the fold (0 to 1).
const across=(made,path,each)=>{
  const n=made.size,at=(x,y)=>{const i=Math.round((x+50)*n/100-.5),j=Math.round((y+10)*n/100-.5);return i<0||j<0||i>=n||j>=n?0:made.valley[j*n+i]}
  for(let i=1;i<path.length-2;i++){
    const [x,y]=path[i],[u,v]=path[i+1],l=Math.hypot(u-x,v-y),nx=-(v-y)/l,ny=(u-x)/l
    if(Math.abs(x)>40||y<2||y>80)continue
    const row=[];for(let s=-4;s<=4.001;s+=.05)row.push(at(x+s*nx,y+s*ny))
    each(row,i/(path.length-1))
  }
}
const sharp=palmCreases({size:1024})

test('from a distance a fold is one sweeping curve, with no corners',()=>{
  const many=[0,1,2,3,4,5,6,7,8,9,10,11,12].map(seed=>palmCreases({size:256,seed})).concat([62,60].map(seed=>palmCreases({size:256,seed,rare:true})))
  for(const made of many)for(const [name,path] of Object.entries(made.folds.paths)){
    const seed=made.folds.traits.reference?0:'n'
    // Paths are traced every 2.2 chart units. A fold may bend, tightly
    // where the thenar fold rounds the heel of the hand, but its bend
    // changes slowly: no kinks and no wiggle.
    let most=0,jump=0,last=null
    for(let i=1;i<path.length-2;i++){
      const a=Math.atan2(path[i][1]-path[i-1][1],path[i][0]-path[i-1][0]),b=Math.atan2(path[i+1][1]-path[i][1],path[i+1][0]-path[i][0])
      const turn=Math.atan2(Math.sin(b-a),Math.cos(b-a))
      most=Math.max(most,Math.abs(turn))
      if(last!==null)jump=Math.max(jump,Math.abs(turn-last))
      last=turn
    }
    assert.ok(most<.32,`seed ${seed}: the ${name} fold turns ${(most*180/Math.PI).toFixed(1)} degrees in one step`)
    assert.ok(jump<.25,`seed ${seed}: the ${name} fold's bend changes by ${(jump*180/Math.PI).toFixed(1)} degrees in one step`)
  }
  // And the furrows keep to it: along the body of each of the three
  // flexion folds there is a firm mark within 1.3 units of the path.
  for(const name of ['distal','proximal','thenar'])across(sharp,sharp.folds.paths[name],(row,t)=>{
    if(t<.15||t>.8)return
    let firm=0;for(let k=54;k<=106;k++)firm=Math.max(firm,row[k])
    assert.ok(firm>.6,`the ${name} fold has no furrow near its path at ${t.toFixed(2)}: ${firm.toFixed(2)}`)
  })
})

test('close up a fold is a braid of furrows, tight where the skin folds one way and loose where it does not',()=>{
  // Count the separate furrows across the fold: runs of firm valley.
  const strands=row=>{let n=0;for(let k=1;k<row.length;k++)if(row[k]>.55&&row[k-1]<=.55)n++;return n}
  let one=0,more=0,steady=[0,0],loose=[0,0]
  for(const seed of [0,1,2]){
    const made=seed?palmCreases({size:1024,seed}):sharp
    for(const path of Object.values(made.folds.paths))across(made,path,row=>{const n=strands(row);if(n===1)one++;else if(n>1)more++})
    // The distal fold is steady under the ring and little fingers and
    // loose where it runs out toward the index finger.
    across(made,made.folds.paths.distal,(row,t)=>{
      const n=strands(row)
      if(t>.3&&t<.6){steady[0]+=n>1;steady[1]++}
      if(t>.72&&t<.95){loose[0]+=n>1;loose[1]++}
    })
  }
  const share=more/(one+more)
  assert.ok(share>.25&&share<.8,`${(100*share).toFixed(0)}% of a fold's length shows two or more furrows side by side`)
  assert.ok(loose[0]/loose[1]>steady[0]/steady[1]+.15,`steady ${(steady[0]/steady[1]).toFixed(2)}, loose ${(loose[0]/loose[1]).toFixed(2)}`)
})

test('ridges run close to a fold before they thin',()=>{
  // The unbroken stretch of valley that holds the fold's line, across the
  // fold. A host starts to thin its ridges from about 0.1 and has lost
  // them by about 0.5. Round 6 measured 3.5 and 0.95 chart units here.
  const wide=[],bare=[]
  for(const path of Object.values(sharp.folds.paths))across(sharp,path,row=>{
    let peak=80;for(let k=50;k<=110;k++)if(row[k]>row[peak])peak=k
    for(const [th,into] of [[.1,wide],[.5,bare]]){
      let a=peak,b=peak
      if(row[peak]<=th){into.push(0);continue}
      while(a>0&&row[a-1]>th)a--;while(b<row.length-1&&row[b+1]>th)b++
      into.push((b-a+1)*.05)
    }
  })
  const mean=v=>v.reduce((a,b)=>a+b)/v.length
  assert.ok(mean(wide)>1.6&&mean(wide)<2.9,`ridges start to thin over ${mean(wide).toFixed(2)} units`)
  assert.ok(mean(bare)>.35&&mean(bare)<.75,`and are gone over ${mean(bare).toFixed(2)}`)
})

test('fine lines gather beside the folds and leave the open pads nearly bare, away from the thumb base and heel',()=>{
  for(const seed of [0,1,2]){
    const made=palmCreases({size:512,seed}),n=made.size,points=Object.values(made.folds.paths).flat()
    let near=[0,0],far=[0,0]
    for(let j=0;j<n;j+=2)for(let i=0;i<n;i+=2){
      const x=100*(i+.5)/n-50,y=100*(j+.5)/n-10
      if(Math.abs(x)>40||y<4||y>78)continue
      let d=Infinity
      for(const [u,v] of points)d=Math.min(d,Math.hypot(u-x,v-y))
      const marked=made.valley[j*n+i]>.08
      if(d>2.2&&d<7){near[0]+=marked;near[1]++}
      // Open pads, but not the thumb base and heel: they have a net of
      // their own (tested above).
      if(d>13&&awayFromShallow(x,y)){far[0]+=marked;far[1]++}
    }
    const a=near[0]/near[1],b=far[0]/far[1]
    assert.ok(a>2*b&&a>.02&&a<.2,`seed ${seed}: ${(100*a).toFixed(1)}% of the skin beside a fold is lined, ${(100*b).toFixed(1)}% of the open pads`)
  }
})

test('fine sets how strongly the small lines show',()=>{
  const none=palmCreases({size:512,fine:0}),half=palmCreases({size:512,fine:.5})
  const rough=l=>{let s=0;for(let i=0;i<l.height.length;i++)if(l.valley[i]>.03&&l.valley[i]<.4)s++;return s}
  assert.ok(rough(none)<rough(half)&&rough(half)<rough(layer))
  // The folds stay either way.
  for(const [x,y] of none.folds.stations.flat())assert.ok(sample(none,x,y)<-.2)
})

test('depth scales the relief and a larger hand gets deeper folds',()=>{
  const half=palmCreases({size:256,depth:.5}),full=palmCreases({size:256}),big=palmCreases({size:256,width:1.2,length:1.2})
  let a=0,b=0,c=0
  for(let i=0;i<full.height.length;i++){a=Math.min(a,half.height[i]);b=Math.min(b,full.height[i]);c=Math.min(c,big.height[i])}
  assert.ok(Math.abs(a/b-.5)<.02,`half depth gives ${a/b}`)
  assert.ok(Math.abs(c/b-1.2)<.03,`a hand 1.2 times the size gives ${c/b}`)
  const flat=palmCreases({size:64,depth:0})
  assert.ok(flat.height.every(h=>h===0))
})

test('left and right hands share the chart but not the lines',()=>{
  const left=palmCreases({size:256,side:'left'}),right=palmCreases({size:256,side:'right'})
  // The thumb side is negative X on both, so the folds sit in the same places.
  for(let k=0;k<3;k++)for(let s=0;s<3;s++){
    const [x,y]=left.folds.stations[k][s],[u,v]=right.folds.stations[k][s]
    assert.ok(Math.hypot(x-u,y-v)<6)
  }
  assert.notDeepEqual(left.height,right.height)
})

test('bad settings are refused',()=>{
  assert.throws(()=>palmCreases({size:4}))
  assert.throws(()=>palmCreases({size:5000}))
  assert.throws(()=>palmCreases({side:'up'}))
  assert.throws(()=>palmCreases({depth:-1}))
  assert.throws(()=>palmCreases({width:0}))
})

test('the old look is kept as a layer of the same kind',()=>{
  const old=legacyPalmLayer({size:256})
  assert.equal(old.size,256)
  assert.ok(old.height instanceof Float32Array&&old.height.length===256*256)
  let low=0
  for(const h of old.height){assert.ok(Number.isFinite(h));low=Math.min(low,h)}
  assert.ok(low<-.2&&low>-1.2)
  assert.ok(old.valley.every(v=>v>=0&&v<=1))
})

test('the valley of a palm line follows its drawn depth to nothing at its ends',()=>{
  // One line across the chart, 0.1 mm deep in the middle and running out
  // to nothing at both ends, marked as firmly as a fold's hairline is.
  const N=512,c=canvas(N),D=.1,env=x=>Math.sin(Math.PI*(x+30)/60)**2
  const pts=[];for(let x=-30;x<=30;x+=.25)pts.push({x,y:40,d:D*env(x),w:.6})
  stroke(c,pts,{level:1,mark:1,line:.2,e:.06})
  const at=(x,y)=>c.valley[Math.floor((y+10)*N/100)*N+Math.floor((x+50)*N/100)]
  // Across the line at x: the valley on the line, and how far either side it stays above a fifth of its full strength.
  const across=x=>{let r=0;while(r<5&&at(x,40+r)>.2)r+=100/N;return {peak:at(x,40),reach:r}}
  const body=across(0)
  assert.ok(body.peak>.75&&body.reach>.3,`body ${JSON.stringify(body)}`)
  for(const x of [-25,-20,-15,15,20,25]){
    const left=env(x),{peak,reach}=across(x)
    // No stronger than the depth left, and no wider than its square root
    // allows: no bare smudge outlasts the groove.
    assert.ok(peak<=left+.05,`x ${x}: valley ${peak.toFixed(3)} with ${left.toFixed(3)} of the depth left`)
    assert.ok(reach<=Math.sqrt(left)*body.reach+2*100/N,`x ${x}: ${reach.toFixed(2)} wide with ${left.toFixed(3)} of the depth left`)
  }
  assert.ok(across(-29.5).peak<.01&&across(29.5).peak<.01)
})
