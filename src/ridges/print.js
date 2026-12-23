// A print ID names one person's prints, so a look can be saved, shared and
// brought back: W-<seed>, then -s<spacing in percent> and -<one letter per
// digit, thumb first> when those are not the defaults.
//   W-0421            seed 421, everything else automatic
//   W-7K3FQ2M9        seeds past 9999: eight letters and digits (no I, L, O or U)
//   W-0421-s115       the same person with ridges 15% further apart
//   W-0421-wlarl      patterns given: whorl, loop, arch, reverse loop, loop
// No Three.js here.

// How many people there are: every ID is a different one.
export const PEOPLE=32**8
// Random numbers, 0 to 1, that belong to one person and one use of them.
// The whole ID goes in, so no two people share a stream.
export function stream(person,use=0,part=0){
  let a=person>>>0,b=Math.floor(person/4294967296)|0,c=Math.imul(use+1,2654435761)^Math.imul(part+1,2246822519),d=1
  const next=()=>{const t=(a+b|0)+d|0;d=d+1|0;a=b^b>>>9;b=c+(c<<3)|0;c=(c<<21|c>>>11)+t|0;return (t>>>0)/4294967296}
  for(let i=0;i<15;i++)next()
  return next
}
const LETTER={auto:'x',loop:'l',reverse:'r',whorl:'w',arch:'a'}
const NAME=Object.fromEntries(Object.entries(LETTER).map(([k,v])=>[v,k]))

// Named ridge spacings, as a multiple of the part's own table (0.44 mm
// between ridges on an adult index finger at 1). Adult ridges are usually
// quoted at about 0.4 to 0.5 mm apart, finer on smaller hands; a child's
// are finer still, because a hand grows without adding ridges.
export const SPACINGS={child:.72,fine:.9,average:1,broad:1.1}
// Turn a name or a number into a spacing. 'sized' follows the fitted part:
// `size` is how large it is next to the adult the tables describe.
export function spacingFor(value=1,size=1){
  if(typeof value==='number')return value
  const scale=value==='sized'?Math.min(1.3,Math.max(.7,size)):SPACINGS[value]
  if(!(scale>0))throw RangeError('Unknown ridge spacing "'+value+'". Use a number, or one of: sized, '+Object.keys(SPACINGS).join(', '))
  return Math.round(scale*100)/100
}

// Eight characters that are hard to misread. I and L read as 1, O as 0.
const DIGITS='0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const long=n=>Array.from({length:8},(_,i)=>DIGITS[Math.floor(n/32**(7-i))%32]).join('')
const unlong=s=>[...s.toUpperCase().replace(/[IL]/g,'1').replace(/O/g,'0')].reduce((n,c)=>n*32+DIGITS.indexOf(c),0)

// The ID that belongs to a name: a player's, a character's, any text. The
// same name always gives the same prints.
export function printFor(name){
  let a=0xdeadbeef,b=0x41c6ce57
  for(const c of String(name)){const k=c.codePointAt(0);a=Math.imul(a^k,2654435761);b=Math.imul(b^k,1597334677)}
  a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909)
  b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909)
  return printId({printSeed:10000+(4294967296*(b>>>0&2097151)+(a>>>0))%(PEOPLE-10000)})
}

export function printId({printSeed=0,ridgeSpacing=1,patterns}={}){
  if(!Number.isInteger(printSeed)||printSeed<0||printSeed>=PEOPLE)throw RangeError('Print seed must be a whole number below '+PEOPLE)
  const spacing=Math.round(ridgeSpacing*100)
  if(!(spacing>=70&&spacing<=250))throw RangeError('Ridge spacing must be 0.7 to 2.5')
  const letters=(patterns??[]).map(p=>{
    if(!LETTER[p??'auto'])throw RangeError('Unsupported fingerprint pattern')
    return LETTER[p??'auto']
  }).join('')
  return 'W-'+(printSeed>9999?long(printSeed):String(printSeed).padStart(4,'0'))+(spacing===100?'':'-s'+String(spacing).padStart(3,'0'))+(/[^x]/.test(letters)?'-'+letters:'')
}

export function parsePrint(id){
  const m=/^W-(\d{1,4}|[0-9A-TV-Z]{8})(?:-s(\d{2,3}))?(?:-([xlrwa]{1,8}))?$/i.exec(String(id).trim())
  if(!m)throw RangeError('Not a print ID: expected something like W-0421, W-7K3FQ2M9 or W-0421-s115-wlarl. For a name, use printFor(name)')
  const out={printSeed:m[1].length===8?unlong(m[1]):+m[1],ridgeSpacing:m[2]?+m[2]/100:1}
  if(out.ridgeSpacing<.7||out.ridgeSpacing>2.5)throw RangeError('Ridge spacing must be 0.7 to 2.5')
  if(m[3])out.patterns=[...m[3].toLowerCase()].map(c=>NAME[c])
  return out
}
