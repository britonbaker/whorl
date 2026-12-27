import test from 'node:test'
import assert from 'node:assert/strict'
import {addCreases,digitCreases,STYLES,JOINTS,DEPTH} from '../../src/creases/index.js'
import {jointGLSL,jointDeclGLSL,footJoints,handJoints} from '../../src/creases/joints.js'
import {BufferGeometry,Float32BufferAttribute} from 'three'
import {hand,bind,mesh,shader} from './fixture.mjs'

const creases=addCreases(mesh(),{...bind(),layer:null})
const {joints}=creases,{palm}=creases.hand
// Joint positions come back in the palm frame; the fixture is in millimetres.
const world=j=>[0,1,2].map(k=>palm.wrist[k]+j.at[0]*palm.across[k]+j.at[1]*palm.forward[k]+j.at[2]*palm.normal[k])
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const compile=m=>{const s=shader();m.material.onBeforeCompile(s,null);return s}

test('every finger joint, the thumb and the wrist get a crease',()=>{
  const count=k=>joints.filter(j=>j.style===k).length
  assert.equal(joints.length,15)
  assert.ok(joints.length<=JOINTS)
  assert.equal(count('base'),4)
  assert.equal(count('middle'),4)
  assert.equal(count('tip'),4)
  assert.equal(count('thumbtip'),1)
  assert.equal(count('thumb'),1)
  assert.equal(count('wrist'),1)
})

test('the last fold lies short of its joint, some 7 mm on a finger and 2 on the thumb',()=>{
  const chains=hand().landmarks.fingers,short=(j,f)=>dist(world(j),chains[f][2])-STYLES[j.style].lines[0][0]*j.size
  joints.filter(j=>j.style==='tip').forEach((j,i)=>{const mm=short(j,i+1);assert.ok(mm>5&&mm<9,`finger ${i+1}: ${mm}`)})
  const mm=short(joints.find(j=>j.style==='thumbtip'),0);assert.ok(mm>1&&mm<3.5,`thumb: ${mm}`)
})

test('the little finger folds just below its measured web, on either hand and at different widths',()=>{
  for(const sign of [-1,1])for(const width of [.9,1,1.1])for(const mm of [1,.001]){
    const point=(i,y)=>[sign*i*19*width*mm,y*mm,0]
    const fingers=Array.from({length:5},(_,i)=>[0,36,56,74].map(y=>point(i,y)))
    const marks={fingers,wrist:[0,-75*mm,0],normal:[0,0,1]}
    const params={unitsPerMM:mm,landmarks:marks,palm:{forward:[0,1,0],length:1,width}}
    const geo=new BufferGeometry(),p=[],n=[]
    // The web between ring and pinky ends 18 mm along the finger.
    for(let y=0;y<18;y+=1.5){p.push(...point(3.5,y+.5));n.push(0,0,1)}
    geo.setAttribute('position',new Float32BufferAttribute(p,3))
    geo.setAttribute('normal',new Float32BufferAttribute(n,3))
    const roots=handJoints(geo,params).filter(j=>j.style==='base')
    const little=roots.at(-1),ring=roots.at(-2)
    assert.ok(little.hinge<18&&little.hinge>14)
    assert.ok(Math.abs(dist(little.at,fingers[4][0])/mm-little.hinge)<1e-5)
    assert.ok(ring.hinge>18&&ring.hinge<20)
    const fallback=handJoints(geo,params,()=>false).filter(j=>j.style==='base')
    assert.equal(fallback.at(-1).hinge,fallback.at(-2).hinge)
    const explicit=digitCreases([{joints:fingers[4].slice(0,3),root:.6,webInset:.56}],{face:marks.normal,unitsPerMM:mm})
    assert.ok(Math.abs(explicit[0].hinge-21.6)<1e-6)
  }
})

test('creases sit on the joints they belong to',()=>{
  const chains=hand().landmarks.fingers
  const middles=joints.filter(j=>j.style==='middle'),bases=joints.filter(j=>j.style==='base')
  middles.forEach((j,i)=>assert.ok(dist(world(j),chains[i+1][1])<.5))
  bases.forEach((j,i)=>{
    // At the web: ahead of the knuckle, short of the next joint.
    const [knuckle,pip]=chains[i+1],along=dist(world(j),knuckle)/dist(pip,knuckle)
    assert.ok(along>=.3&&along<=.72,`finger ${i+1} base crease at ${along.toFixed(2)} of the first phalanx`)
    assert.ok(Math.abs(j.hinge-dist(world(j),knuckle))<1e-6)
  })
  const wrist=joints.find(j=>j.style==='wrist')
  assert.ok(wrist.at[1]<0&&wrist.at[1]>-12)
})

test('frames are unit, square and sized to the digit',()=>{
  for(const j of joints){
    const dot=j.axis[0]*j.up[0]+j.axis[1]*j.up[1]+j.axis[2]*j.up[2]
    assert.ok(Math.abs(Math.hypot(...j.axis)-1)<1e-6&&Math.abs(Math.hypot(...j.up)-1)<1e-6&&Math.abs(dot)<1e-6)
    assert.ok(j.up[2]>.9,'creases face the palm side')
    assert.ok(j.range>2&&j.size>.5&&j.size<1.6)
    if(j.style!=='wrist')assert.ok(j.radius>6&&j.radius<17,`radius ${j.radius}`)
  }
})

test('two creases on one digit never overlap',()=>{
  for(const a of joints)for(const b of joints){
    if(a===b||a.style==='wrist'||b.style==='wrist')continue
    const gap=dist(a.at,b.at),lined=Math.abs((b.at[0]-a.at[0])*a.axis[0]+(b.at[1]-a.at[1])*a.axis[1]+(b.at[2]-a.at[2])*a.axis[2])>.8*gap
    if(lined)assert.ok(a.range+b.range<=gap+1e-6,`${a.range}+${b.range} over a gap of ${gap}`)
  }
})

test('at rest the wrist creases are far fainter than a finger crease',()=>{
  const main=k=>Math.max(...STYLES[k].lines.map(l=>l[1]))
  const wrist=STYLES.wrist.lines,depths=wrist.map(l=>l[1])
  // Thin, loose skin: the line nearest the palm reads, the rest barely.
  for(const k of ['tip','middle','base','thumb'])assert.ok(depths[0]<.4*main(k),`wrist ${depths[0]} against ${main(k)}`)
  assert.ok(wrist[0][0]>wrist[1][0]&&wrist[1][0]>wrist[2][0],'ordered from the palm down the forearm')
  assert.ok(depths[1]<.5*depths[0]&&depths[2]<depths[1])
  // None runs unbroken from side to side, and the further ones break up more.
  const broken=wrist.map(l=>l[4])
  assert.ok(broken[0]>.3&&broken[1]>broken[0]&&broken[2]>broken[1]&&broken[2]<1)
  // A finger line comes and goes a little too, a main line no more than
  // the wrist line that reads, a faint one no more than half.
  for(const k of ['tip','middle','base','thumb'])for(const [,depth,,,b] of STYLES[k].lines)
    assert.ok(b>=.3&&b<=(depth>=.3?broken[0]:.5),`${k}: ${depth} mm deep, broken ${b}`)
  // Bent fully, the wrist comes up further than a finger does.
  assert.equal(STYLES.wrist.gain,4)
  assert.match(jointGLSL([STYLES.middle,STYLES.wrist],2),/if\(kind<0\.5\)\{gain=1\.5;[^}]*\}\s*else if\(kind<1\.5\)\{gain=4\.;/)
})

// The numbers the shader's one loop reads for a style, line by line.
function table(style){
  const src=jointGLSL([style],1),of=k=>[...src.match(new RegExp(`line${k}\\[\\d+\\]=vec4\\[\\d+\\]\\(((?:vec4\\([^)]*\\),?)+)\\)`))[1].matchAll(/vec4\(([^)]*)\)/g)].map(m=>m[1].split(',').map(Number))
  const per=k=>+src.match(new RegExp(`line${k}\\[1\\]=float\\[1\\]\\(([\\d.]+)\\)`))[1]
  const [A,B,C]=['A','B','C'].map(of)
  return {src,cleft:per('Cleft'),loose:per('Loose'),end:per('End'),lines:A.map(([off,depth,bank,bow],n)=>{
    const [broken,from,full,peak]=B[n],[core,reach,near,far]=C[n]
    return {off,depth,bank,bow,broken,from,full,peak,core,reach,near,far,ask:d=>from?smooth(from,full,d):Math.min(1,d/full)}})}
}
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
// whorl-three keeps max(.08,1-1.4*valley) of its ridges: gone from 0.66 up.
const GONE=.66

test('the shader draws every line of a style with its own numbers, and stops after the last',()=>{
  const names=Object.keys(STYLES),src=jointGLSL(names.map(k=>STYLES[k]),1),most=Math.max(...names.map(k=>STYLES[k].lines.length))
  assert.ok(src.includes(`for(int n=0;n<${most};n++){`)&&src.includes(`vec4 A=lineA[${most}*which+n]`)&&src.includes('if(A.y<=0.)break;'))
  for(const k of names){
    const {lines}=table(STYLES[k]);assert.equal(lines.length,STYLES[k].lines.length)
    lines.forEach((l,n)=>{const [off,depth,bank,bow,broken=0]=STYLES[k].lines[n];assert.ok(depth>0);assert.deepEqual([l.off,l.depth,l.bank,l.bow,l.broken],[off,depth,bank,bow,broken])})
  }
  // A style with fewer lines than another is padded with lines of no depth.
  const rows=src.match(/lineA\[\d+\]=vec4\[\d+\]\(((?:vec4\([^)]*\),?)+)\)/)[1].match(/vec4\([^)]*\)/g)
  names.forEach((k,s)=>{for(let n=0;n<most;n++)assert.equal(rows[s*most+n]==='vec4(0.,0.,0.,0.)',n>=STYLES[k].lines.length)})
})

test('a hand with no joint creases gets no empty table, which a browser would refuse',()=>{
  for(const styles of [[],[{...STYLES.tip,lines:[]}]])assert.ok(!/\[0\]|lineA/.test(jointGLSL(styles,1)))
})

test('a digit crease parts the ridges once it shows, and not at all along a line too shallow to see',()=>{
  assert.ok(jointGLSL([STYLES.middle],1).includes('creasePart=max(creasePart,creaseGrowth*part);'))
  for(const k of ['tip','middle','base','thumb']){
    const {lines}=table(STYLES[k])
    assert.equal(lines.length,STYLES[k].lines.length)
    lines.forEach(({from,full,ask},n)=>{
      const [,depth]=STYLES[k].lines[n],name=`${k} line ${n}`
      // The ask follows how deep the line is drawn, after the depth option:
      // nothing from a line that does not show among the ridges, growing
      // smoothly to all of it once the line reads.
      assert.ok(from>=.03&&from<full&&full<=.1,name)
      assert.equal(ask(0),0)
      // At the default depth, at rest, a clear main line asks fully where
      // it is deepest, and a faint one asks nothing: it would only leave a
      // bare stripe.
      if(depth>=.45)assert.equal(ask(depth*DEPTH),1,name)
      if(depth<.3)assert.equal(ask(depth*DEPTH),0,name)
      // Closing the joint deepens it until it asks, and drawn at full depth
      // every line asks fully.
      assert.ok(ask(depth*DEPTH*2.5)>.1,name)
      assert.equal(ask(depth),1,name)
    })
  }
})

test('the wrist parts ridges no more than it did, and carries no cleft',()=>{
  const {cleft,lines}=table(STYLES.wrist)
  assert.equal(lines.length,3)
  for(const [n,{from,full}] of lines.entries()){
    // At rest the strip only thins the ridges: it never reaches what clears them.
    // Its ask still grows straight from nothing, as it always has.
    assert.equal(from,0)
    assert.ok(STYLES.wrist.lines[n][1]/full<GONE)
  }
  assert.equal(cleft,0)
})

test('a fine sharp line runs along the bottom of each digit crease',()=>{
  for(const k of ['tip','middle','base','thumb']){
    const {src,cleft}=table(STYLES[k])
    assert.equal(cleft,1)
    assert.ok(src.includes('if(lineCleft[which]>0.)creaseCleft(s,ds,arc,darc,lineCleft[which]*creaseCleftDepth(d)*slim,size,'))
  }
  // Depth of the cleft in a crease d mm deep, as the shader works it out.
  const cleft=+jointDeclGLSL.match(/#define CLEFT ([\d.]+)/)[1]
  assert.ok(jointDeclGLSL.includes('float creaseCleftDepth(float d){return CLEFT*sqrt(min(1.,d/.25))*min(1.,d/.05);}'))
  const depth=d=>cleft*Math.sqrt(Math.min(1,d/.25))*Math.min(1,d/.05)
  // A few hundredths of a millimetre in a main line, less in a faint one, none where there is no crease.
  assert.ok(depth(.5)>=.025&&depth(.5)<=.05)
  assert.equal(depth(0),0)
  // At the default depth a main line has under half the cleft it had at
  // 0.22 (0.07 at full), when it read as a cut, and a faint line under
  // half of a main one's.
  const main=depth(.5*DEPTH),faint=depth(.14*DEPTH),before=.07*Math.sqrt(.5*.22/.25)
  assert.ok(main<.5*before&&main>.25*before,`main line cleft ${main}`)
  assert.ok(faint<.5*main&&faint>0,`faint line cleft ${faint}`)
  // It is soft-edged, wider than a slit, and comes and goes: each stroke
  // has its own depth, the weakest under a fifth of the strongest. The
  // width at close range sets its depth there, so it fades the same way
  // as it thins.
  const [,w,lo,hi,norm]=jointDeclGLSL.match(/w=([\d.]+)\+\.45\*fw,[^;]*;\s*float dd=d\*\(([\d.]+)\+([\d.]+)\*h1\)\*[^;]*\*([\d.]+)\/w;/).map(Number)
  assert.ok(w>=.12&&w<=.2,`cleft ${w} mm`)
  assert.ok(lo/(lo+hi)<.2&&(lo+hi)/2>=.6,`strokes ${lo} to ${lo+hi}`)
  assert.equal(norm,w)
  // It is relief only: it adds to the slope and to nothing that tints.
  const body=jointDeclGLSL.slice(jointDeclGLSL.indexOf('void creaseCleft('))
  assert.ok(body.includes('grad+=')&&!body.includes('fold'))
  // A style can turn it off or scale it.
  assert.equal(table({...STYLES.tip,cleft:0}).cleft,0)
  assert.equal(table({...STYLES.tip,cleft:.5}).cleft,.5)
})

// What a host that thins its ridges along a ramp is asked for, read back
// from the shader: per line a function of the distance from the line (mm).
function asks(style){
  const {src,lines}=table(style)
  const [,fast,slow]=src.match(/float x=max\(0\.,abs\(s\)-C\.x\*slim\),fw=length\(ds\),t=min\(1\.,x\/\(C\.y\*slim\+fw\)\),v=x\/\(C\.z\*slim\+fw\),u=x\/\(C\.w\*slim\+fw\);\s*part=max\(part,B\.w\*c\*\(1\.-t\*t\)\*\(1\.-t\*t\)\*\(([\d.]+)\/\(1\.\+v\*v\)\+([\d.]+)\/\(1\.\+u\*u\)\)\);/).map(Number)
  const out=lines.map(({core,reach,near,far,peak})=>{
    const ask=d=>{const x=Math.max(0,Math.abs(d)-core),t=Math.min(1,x/reach),v=x/near,u=x/far;return peak*(1-t*t)**2*(fast/(1+v*v)+slow/(1+u*u))}
    return {core,reach,peak,fast,slow,ask,out:level=>{let d=0;while(ask(d)>level)d+=.002;return d}}
  })
  return {src,lines:out}
}

test('a host that thins its ridges is asked with soft shoulders: a narrow core, then a long ramp',()=>{
  for(const k of ['tip','middle','base','thumb']){
    const {lines}=asks(STYLES[k])
    assert.equal(lines.length,STYLES[k].lines.length)
    lines.forEach(({core,reach,peak,fast,slow,ask,out},n)=>{
      const main=STYLES[k].lines[n][1]>=.3,name=`${k} line ${n}`
      assert.ok(Math.abs(fast+slow-1)<1e-6,name)
      // Full over the groove alone: a core well under half a millimetre.
      assert.equal(ask(0),peak)
      assert.equal(ask(core),peak)
      assert.equal(peak,main?1:.8)
      assert.ok(2*core>=.15&&2*core<=.5,`${name}: core ${2*core} mm`)
      // It only falls from there, to nothing at its reach, with no step.
      for(let d=core;d<core+reach;d+=.01){
        const a=ask(d),b=ask(d+.01)
        assert.ok(b<=a+1e-9&&a-b<.035,`${name} at ${d.toFixed(2)} mm`)
      }
      assert.equal(ask(core+reach),0)
      assert.equal(ask(core+reach+1),0)
      // Level at both ends: no kink where the core ends or the ramp does.
      assert.ok(peak-ask(core+.01)<.003*peak,name)
      assert.ok(ask(core+reach-.02)<.001,name)
      // whorl-three (contract 5): a ridge is gone from about 0.8, a low
      // narrow top at 0.5, and starts to thin at 0.1. No more than a
      // millimetre of skin is bare, and the thinning runs on well past it.
      assert.ok(2*out(.8)<=1,`${name}: ${(2*out(.8)).toFixed(2)} mm bare`)
      assert.ok(2*out(.5)<=1.05,`${name}: ${(2*out(.5)).toFixed(2)} mm to a low top`)
      if(main){
        assert.ok(out(.1)-out(.5)>=.8,`${name}: thins over ${(out(.1)-out(.5)).toFixed(2)} mm`)
        assert.ok(out(.1)>=1.2&&out(.1)<=1.6,`${name}: ${out(.1).toFixed(2)} mm`)
      }
    })
    // Main lines of different bank widths ask alike.
    const main=lines.filter((_,n)=>STYLES[k].lines[n][1]>=.3)
    for(const l of main)assert.deepEqual([l.core,l.reach,l.fast],[main[0].core,main[0].reach,main[0].fast])
  }
})

test('two soft asks that overlap take the larger, and close lines keep ridges between them',()=>{
  for(const k of ['tip','middle','base','thumb']){
    const {src,lines}=asks(STYLES[k]),offs=STYLES[k].lines.map(l=>l[0])
    // max, never a sum.
    assert.ok(!/part\+=/.test(src))
    assert.equal(src.match(/\bpart=(?!max\(part,|0\.)/g),null)
    // Halfway between two neighbours the ask is low: the ridges there are thinned, not cleared.
    const order=[...offs.keys()].sort((a,b)=>offs[a]-offs[b])
    for(let i=1;i<order.length;i++){
      const a=order[i-1],b=order[i],mid=(offs[b]-offs[a])/2
      const most=Math.max(lines[a].ask(mid),lines[b].ask(mid))
      assert.ok(most<.3,`${k}: ${most.toFixed(2)} halfway between lines ${(2*mid).toFixed(1)} mm apart`)
    }
  }
})

test('the wrist asks a ridge-thinning host for no more than it asks any other',()=>{
  const {lines}=asks(STYLES.wrist)
  assert.equal(lines.length,3)
  for(const [n,l] of lines.entries()){
    // At rest it reaches about half: a ridge is thinned there, not cleared.
    assert.equal(l.peak,1)
    assert.ok(STYLES.wrist.lines[n][1]/.3<.6)
    assert.ok(l.out(.5)<.25&&l.core+l.reach<.6)
  }
})

test('each bank of a digit crease is rounded and ends level with the skin',()=>{
  // The skin beside a crease stays level: nothing rises beside a line.
  for(const fn of ['void creaseLine(','void creaseWrinkle(']){
    const at=jointDeclGLSL.indexOf(fn),body=jointDeclGLSL.slice(at,jointDeclGLSL.indexOf('\n}',at))
    assert.equal((body.match(/grad\+=/g)||[]).length,1,fn)
    assert.ok(!/swell|exp\(-s\*s/.test(body),fn)
  }
  const bank=+jointDeclGLSL.match(/#define BANK ([\d.]+)/)[1],rise=+jointDeclGLSL.match(/#define RISE ([\d.]+)/)[1]
  const body=jointDeclGLSL.slice(jointDeclGLSL.indexOf('void creaseLine('),jointDeclGLSL.indexOf('void creaseWrinkle('))
  assert.ok(body.includes('k=max(0.,1.-r/(BANK*w)),g=RISE*d/w*k*k*k;'))
  // Slope of the bank s mm from the line, for a line d deep with banks w wide.
  const slope=(s,d,w)=>rise*d/w*Math.max(0,1-s/(bank*w))**3
  for(const k of ['tip','middle','base','thumb'])for(const [,d,w] of STYLES[k].lines){
    const edge=bank*w
    // Steepest beside the line, easing all the way out.
    for(let s=0;s<edge;s+=.02)assert.ok(slope(s+.02,d,w)<slope(s,d,w))
    // Level where it meets the skin, and no crease there: the slope arrives at zero without a step.
    assert.equal(slope(edge,d,w),0)
    assert.ok(slope(edge-.05,d,w)<.001*slope(0,d,w)+1e-4)
    // Not a tilted ribbon of one tone: halfway out the bank has an eighth of its slope.
    assert.ok(Math.abs(slope(edge/2,d,w)/slope(0,d,w)-.125)<1e-9)
    // No steeper beside the line than a wall the shading can hold, even
    // at depth 1; at the default depth a quarter of that.
    assert.ok(slope(0,d,w)<.75)
    // The bank sits inside the shoulder of the soft ask.
    const reach=asks(STYLES[k]).lines[0]
    assert.ok(edge<reach.core+reach.reach)
  }
  // Slack-skin wrinkles keep their long soft tails, and so do the lines of the wrist.
  const {src,loose}=table(STYLES.middle)
  assert.ok(/creaseWrinkle\(s,ds,\(/.test(src))
  assert.ok(src.includes('if(lineLoose[which]>.5)creaseWrinkle(s,ds,d,A.z*size*wide,grad,fold);else creaseLine(s,ds,d,A.z*size*wide,grad,fold);'))
  assert.equal(STYLES.wrist.round,false)
  assert.deepEqual([loose,table(STYLES.wrist).loose],[0,1])
  assert.ok(jointDeclGLSL.includes('void creaseWrinkle(')&&jointDeclGLSL.slice(jointDeclGLSL.indexOf('void creaseWrinkle(')).includes('exp(-(r-e)/w)'))
})

// Not a hand: five digits in a row with a short first one, an ankle, and
// styles of their own. Positions are borrowed from the fixture mesh so
// there is skin to measure.
function paw(){
  const {fingers,normal}=hand().landmarks
  const digits=[
    {joints:fingers[1].slice(0,2),tip:fingers[1][2],root:.5,styles:['pad']},
    ...[2,3,4].map(i=>({joints:fingers[i].slice(0,3),tip:fingers[i][3],root:'web',styles:['knuckle','pad']})),
    {joints:[fingers[0][0],fingers[0][1],fingers[0][2]],styles:[{style:'knuckle',girth:1.3},{style:'pad',shift:0}]}
  ]
  const styles={pad:{lines:[[0,.4,1.2,.01]],back:1},knuckle:{lines:[[-1,.5,1.4,0],[1,.3,1,0]],gain:2.5,wrap:[.6,1.2]},
    ankle:{lines:[[0,.2,.8,0,.5]],gain:3,wrap:[.7,1.3],reach:10}}
  return {digits,styles,normal}
}

test('any list of digits gets a crease round each joint',()=>{
  const {digits,styles,normal}=paw()
  const list=digitCreases(digits,{face:normal,unitsPerMM:1,geometry:hand().geometry,styles:{...STYLES,...styles}})
  // A root crease where asked, and one crease for every joint after the first.
  assert.deepEqual(list.map(j=>j.style),['base','pad','base','knuckle','pad','base','knuckle','pad','base','knuckle','pad','knuckle','pad'])
  for(const j of list){
    assert.ok(Math.abs(Math.hypot(...j.axis)-1)<1e-9&&j.radius>=4)
    assert.ok(Math.abs(j.axis[0]*j.up[0]+j.axis[1]*j.up[1]+j.axis[2]*j.up[2])<1e-9)
  }
  // The first digit's crease sits on its second joint; a shifted one sits back from it.
  assert.ok(dist(list[1].at,digits[0].joints[1])<1e-9)
  assert.ok(dist(list[4].at,digits[1].joints[2])<1e-9)
  assert.ok(Math.abs(list[0].hinge-.5*dist(digits[0].joints[0],digits[0].joints[1]))<1e-9)
  // Seeds differ, so no two creases wander alike.
  assert.equal(new Set(list.map(j=>j.seed)).size,list.length)
  assert.throws(()=>digitCreases([{joints:[[0,0,0]]}],{face:normal}))
  assert.throws(()=>digitCreases(digits,{}))
  assert.throws(()=>digitCreases([{joints:digits[1].joints,styles:['nope']}],{face:normal}))
})

test('a mesh that is not a hand takes its own frame, joints and styles',()=>{
  const {digits,styles,normal}=paw(),{palm}=creases.hand,m=mesh()
  // Any origin and three unit axes will do for a frame.
  const frame={wrist:palm.wrist,across:palm.across,forward:palm.forward,normal:palm.normal,width:1,length:1,offset:0}
  const list=[...digitCreases(digits,{face:normal,unitsPerMM:1,geometry:m.geometry,styles:{...STYLES,...styles}}),
    {style:'ankle',at:palm.wrist,axis:palm.forward,radius:25,range:15,size:1}]
  const foot=addCreases(m,{hand:{unitsPerMM:1,palm:frame},layer:null,joints:list,styles})
  assert.equal(foot.joints.length,14)
  assert.equal(foot.layer,null)
  const s=compile(m),f=s.fragmentShader
  // The shader is written for these joints and these styles, however many.
  assert.equal(s.uniforms.creaseJointCount.value,14)
  assert.equal(s.uniforms.creaseJointAt.value.length,14)
  assert.ok(f.includes('uniform vec4 creaseJointInfo[14];')&&f.includes('for(int i=0;i<14;i++)'))
  assert.equal(f.match(/gain=[\d.]+;wrap=/g).length,4,'base, pad, knuckle and ankle')
  assert.ok(f.includes('gain=2.5;wrap=vec2(0.6,1.2);side=vec2(1.05,1.5);rows=0.;')&&f.includes('gain=3.;wrap=vec2(0.7,1.3);side=vec2(1.05,1.5);rows=0.;'))
  // Styles are numbered in the order the joints use them.
  assert.deepEqual([...new Set(foot.joints.map(j=>j.style))],['base','pad','knuckle','ankle'])
  foot.joints.forEach(j=>assert.equal(j.kind,['base','pad','knuckle','ankle'].indexOf(j.style)))
  assert.equal(foot.joints.at(-1).reach,10)
  // Pose loads work the same way.
  foot.update()
  assert.equal(foot.loads.joints.length,14)
  foot.dispose()
})

test('a joint list can be longer than a hand needs, up to a limit',()=>{
  const {normal,fingers}=hand().landmarks,m=mesh()
  const digit=i=>({joints:fingers[1+i%4].slice(0,3),root:.5,seed:i})
  const many=addCreases(m,{...bind(),layer:null,joints:digitCreases([0,1,2,3,4,5,6].map(digit),{face:normal,unitsPerMM:1})})
  assert.equal(many.joints.length,21)
  assert.ok(compile(m).fragmentShader.includes('creaseJointInfo[21]'))
  many.dispose()
  const none=addCreases(m,{...bind(),layer:null,joints:[]})
  assert.equal(none.joints.length,0)
  assert.ok(compile(m).fragmentShader.includes('creaseJointInfo[1]'))
  none.dispose()
  const tooMany=digitCreases(Array.from({length:12},(_,i)=>digit(i)),{face:normal,unitsPerMM:1})
  assert.equal(tooMany.length,36)
  assert.throws(()=>addCreases(m,{...bind(),layer:null,joints:tooMany}),/at most 32/)
  assert.throws(()=>addCreases(m,{...bind(),layer:null,joints:[{style:'nope',at:[0,0,0],axis:[0,1,0],radius:8}]}),/style/)
  assert.throws(()=>addCreases(m,{...bind(),layer:null,joints:[{style:'tip',at:[0,0,0],axis:[0,1,0]}]}),/radius/)
  assert.ok(!m.geometry.hasAttribute('creaseRest'),'a refused bind leaves nothing behind')
})

test('a foot gets two creases a toe: under the bulb and where the toe meets the ball',()=>{
  // Five toes as whorl-three describes them: the base joint, a middle
  // point, and the joint before the pad. The sole faces down.
  const toes=[0,1,2,3,4].map(i=>{const x=-24+12*i,far=40-4*i;return [[x,20,100],[x,10,100+.6*far],[x,8,100+far]]})
  const foot={unitsPerMM:1,part:'foot',landmarks:{wrist:[0,0,-50],normal:[0,-1,0],fingers:toes}}
  const list=footJoints(null,foot)
  assert.equal(list.length,10)
  assert.deepEqual(list.map(j=>j.style),toes.flatMap(()=>['ball','toe']))
  toes.forEach(([base,middle,last],i)=>{
    const [root,fold]=[list[2*i],list[2*i+1]]
    // The fold under the bulb: half way between the last two points.
    assert.ok(dist(fold.at,[0,1,2].map(k=>.5*(middle[k]+last[k])))<1e-9)
    // The other lies between the base joint and that fold, nearer the fold.
    const whole=dist(base,fold.at),along=dist(base,root.at)
    assert.ok(along>.45*whole-1e-9&&along<.82*whole+1e-9,`toe ${i}: root crease ${(along/whole).toFixed(2)} of the way`)
    assert.ok(Math.abs(dist(base,root.at)+dist(root.at,fold.at)-whole)<1e-6,'on the line between them')
    // Both fold on the sole side.
    for(const j of [root,fold])assert.ok(j.up[1]<-.8,`up is ${j.up}`)
  })
  // The big toe bends once, like the rest here: no third crease, no heel.
  assert.ok(!list.some(j=>j.style==='wrist'||j.style==='middle'||j.style==='thumb'))
  // Neither reaches as far round the side as a finger crease: toes touch.
  assert.ok(STYLES.toe.wrap[1]<1.3&&STYLES.ball.wrap[1]<1.3)
  // A web crease keeps to its usual limits and style unless told otherwise.
  const plain=digitCreases([{joints:toes[0],root:'web'}],{face:[0,-1,0],unitsPerMM:1})
  assert.ok(Math.abs(dist(toes[0][0],plain[0].at)/dist(toes[0][0],toes[0][1])-.51)<.01)
  assert.equal(plain[0].style,'base')
})

test('a crease thins out to nothing where it ends round the digit, in depth, width and its ask of the ridges',()=>{
  const src=jointGLSL([STYLES.middle],1)
  // tail: 1 across the folding side, 0 where the crease has ended. Depth
  // follows it; widths follow its square root.
  assert.ok(src.includes('float tail=smoothstep(-.25,.25,q.y/radius)*(1.-smoothstep(wrap.x,wrap.y,abs(phi)))*(1.-smoothstep(side.x,side.y,abs(q.x)/radius)),slim=sqrt(tail);'))
  assert.ok(src.includes('float w=near*front*tail;')&&src.includes('float deep=w*size*(rest+gain*load),wide=(1.+.35*load)*slim;'))
  assert.ok(src.includes('creaseLine(s,ds,d,A.z*size*wide,'))
  // The ask, as a ridge-thinning host gets it, for the deepest line of a
  // middle joint closed all the way: drawn two and a half times as deep,
  // so deep that its strength alone would stay full almost to the end.
  const {lines}=asks(STYLES.middle),{ask:soft,core,reach}=lines[0],[,depth]=STYLES.middle.lines[0]
  const [,,full,from]=[1.1,.3,.085,.04],strength=d=>{const t=Math.min(1,Math.max(0,(d-from)/(full-from)));return t*t*(3-2*t)}
  const at=(tail,x)=>{const slim=Math.sqrt(tail),d=depth*DEPTH*2.5*tail
    return strength(d)*tail*soft(Math.max(0,Math.abs(x)-core*slim)/slim+core)}
  const wide=(tail,level)=>{let x=0;while(at(tail,x)>level)x+=.001;return x}
  let last={peak:Infinity,width:Infinity}
  for(const tail of [1,.7,.5,.3,.15,.05,.01]){
    const peak=at(tail,0),width=wide(tail,.3*at(1,0))
    // No stub: the line gets fainter and narrower together as it runs out.
    assert.ok(peak<=tail+1e-9&&peak<=last.peak,`tail ${tail}: peak ${peak}`)
    assert.ok(width<=Math.sqrt(tail)*wide(1,.3*at(1,0))+.002&&width<=last.width,`tail ${tail}: ${width} mm`)
    last={peak,width}
  }
  assert.ok(at(.3,0)<.35,'well before its end the ask is under a third')
  assert.equal(at(.01,0),0)
  assert.ok(core+reach>0)
})
test('the lines across the digits are drawn deeper than the rest, and the wrist is not',()=>{
  const src=jointGLSL([STYLES.tip,STYLES.wrist],2)
  assert.ok(src.includes('rest=creaseJointDeep;'));assert.equal(src.split('rest=1.;').length-1,1)
})
