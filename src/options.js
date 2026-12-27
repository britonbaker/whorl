// What addWhorl takes, by name. A setting in the wrong place or spelled
// wrong is an error that says where it goes, not a setting quietly lost.
const TOP=['side','print','age','style','color','palm','landmarks','unitsPerMM','include','ridges','creases','tone','skin','nails']
const LAYERS={
  skin:['preset','age','shine','redness','glow','dryness','freckles','spots','pores','veins','patches','vivid','depth','fade','seed'],
  ridges:['height','thickness','ridgeSpacing','rings','shape','scatter','finish','smooth','resolution','patterns','flow','print','printSeed','palmLayer','part','solve'],
  creases:['depth','palmDepth','folds','fine','tone','shade','rare','knuckles','joints','styles','carved','carvedDepth','plates','layer','size','seed'],
  nails:['polish','shine','color','seed'],
  tone:['contrast','creases','blood','color','palm','seed','volar']
}
const MEANT={
  name:'print: printFor(name)',seed:'print: printFor(name)',id:'print',person:'print: printFor(name)',
  wrinkles:'age (in years), or skin: {age: 0 to 1}',freckle:'skin: {freckles}',dry:'skin: {dryness}',vitiligo:'skin: {patches}',gloss:'skin: {shine}',oil:'skin: {shine}',blood:'skin: {redness}',subsurface:'skin: {glow}',sss:'skin: {glow}',translucency:'skin: {glow}',scattering:'skin: {glow}',quality:'skin: {preset}',lod:'skin: {preset}',roughness:'skin: {shine}',
  spacing:'ridges: {ridgeSpacing}',density:'ridges: {ridgeSpacing}, smaller is denser',pattern:'ridges: {patterns}',strength:'ridges: {height} or creases: {depth}',opacity:'ridges: {height}',
  nail:'nails',fingernails:'nails',polish:'nails: {polish}',manicure:'nails: {polish}',varnish:'nails: {polish}',
  skinColor:'color',palmColor:'palm',hand:'side',hands:'side',scale:'unitsPerMM',units:'unitsPerMM',fingerprints:'ridges',prints:'ridges',lines:'creases',normal:'landmarks: {normal}',wrist:'landmarks: {wrist}',tips:'landmarks: {tips}'
}
function far(a,b){
  let row=Array.from({length:b.length+1},(_,i)=>i)
  for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next}
  return row[b.length]
}
function unknown(key,names,at){
  const where=at?`${at}: {${key}}`:key
  const near=names.map(n=>[far(key.toLowerCase(),n.toLowerCase()),n]).sort((a,b)=>a[0]-b[0])[0]
  let hint
  if(near[0]<=Math.max(1,key.length>5?2:1))hint=at?`${at}: {${near[1]}}`:near[1]
  else if(at&&TOP.includes(key))hint=`${key}, beside ${at} and not inside it`
  else hint=Object.keys(LAYERS).filter(l=>l!==at&&LAYERS[l].includes(key)).map(l=>`${l}: {${key}}`).join(' or ')||(MEANT[key]!==at?MEANT[key]:null)
  return Error(`Whorl has no option ${where}. ${hint?'Did you mean '+hint+'?':(at?at+' takes ':'It takes ')+names.join(', ')+'.'}`)
}
const plain=v=>v!=null&&typeof v==='object'&&!Array.isArray(v)
export function checkOptions(options){
  if(!plain(options))throw TypeError('The second argument to addWhorl is an object of options, like {age: 40}')
  for(const k in options)if(!TOP.includes(k))throw unknown(k,TOP)
  for(const [layer,names] of Object.entries(LAYERS)){
    const o=options[layer]
    if(o==null||typeof o==='boolean')continue
    if(!plain(o))throw TypeError(`${layer} is an object of settings, or false to leave it out`)
    for(const k in o)if(!names.includes(k))throw unknown(k,names,layer)
  }
  const {side,style,age,skin}=options
  if(side!=null&&side!=='left'&&side!=='right')throw Error("side must be 'left' or 'right'")
  if(style!=null&&style!=='real'&&style!=='studio'&&style!=='stylized')throw Error("style must be 'real', 'studio' or 'stylized'")
  if(age!=null&&!(age>=1&&age<=120))throw RangeError('age is in years, 1 to 120. For the 0 to 1 setting use skin: {age}')
  if(plain(skin)&&skin.age>1)throw RangeError(`skin: {age} runs from 0 to 1. For years, pass age: ${skin.age} beside skin`)
}
// A color Three.js cannot read would otherwise be ignored with a warning.
export function checkColor(name,v,Color){
  if(v==null||v.isColor||typeof v==='number'&&v>=0&&v<=0xffffff)return
  const text=typeof v==='string'?v.trim():''
  if(/^#([\da-f]{3}|[\da-f]{6})$/i.test(text)||/^(rgb|hsl)a?\([^)]+\)$/i.test(text)||text.toLowerCase() in Color.NAMES)return
  throw Error(`${name} is not a color: ${JSON.stringify(v)}. Use '#8d5b3e', a CSS color name, or a THREE.Color`)
}
const run=(points,x)=>{
  if(x<=points[0][0])return points[0][1]
  for(let i=1;i<points.length;i++)if(x<=points[i][0]){const [a,u]=points[i-1],[b,v]=points[i];return u+(v-u)*(x-a)/(b-a)}
  return points.at(-1)[1]
}
// What an age in years means for each layer. Set by eye, except that a
// child's ridges lie closer together, as a hand grows without adding any.
export function forAge(years){
  const old=run([[35,0],[60,.45],[80,1]],years)
  return {
    skin:{age:run([[2,0],[12,.1],[25,.35],[50,.62],[80,.95],[95,1]],years),spots:run([[45,0],[65,.12],[80,.25],[95,.4]],years)},
    ridges:{ridgeSpacing:Math.round(100*run([[5,.7],[16,1]],years))/100,height:1.25*(1-.3*old)},
    creases:{depth:1+.5*old}
  }
}
