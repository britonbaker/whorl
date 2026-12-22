// A print ID names one person's prints, so a look can be saved, shared and
// brought back: W-<seed>, then -s<spacing in percent> and -<one letter per
// digit, thumb first> when those are not the defaults.
//   W-0421            seed 421, everything else automatic
//   W-0421-s115       the same person with ridges 15% further apart
//   W-0421-wlarl      patterns given: whorl, loop, arch, reverse loop, loop
// No Three.js here.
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

export function printId({printSeed=0,ridgeSpacing=1,patterns}={}){
  if(!Number.isInteger(printSeed)||printSeed<0||printSeed>9999)throw RangeError('Print seed must be 0 to 9999')
  const spacing=Math.round(ridgeSpacing*100)
  if(!(spacing>=70&&spacing<=250))throw RangeError('Ridge spacing must be 0.7 to 2.5')
  const letters=(patterns??[]).map(p=>{
    if(!LETTER[p??'auto'])throw RangeError('Unsupported fingerprint pattern')
    return LETTER[p??'auto']
  }).join('')
  return 'W-'+String(printSeed).padStart(4,'0')+(spacing===100?'':'-s'+String(spacing).padStart(3,'0'))+(/[^x]/.test(letters)?'-'+letters:'')
}

export function parsePrint(id){
  const m=/^W-(\d{1,4})(?:-s(\d{2,3}))?(?:-([xlrwa]{1,8}))?$/i.exec(String(id).trim())
  if(!m)throw RangeError('Not a print ID: expected something like W-0421 or W-0421-s115-wlarl')
  const out={printSeed:+m[1],ridgeSpacing:m[2]?+m[2]/100:1}
  if(out.ridgeSpacing<.7||out.ridgeSpacing>2.5)throw RangeError('Ridge spacing must be 0.7 to 2.5')
  if(m[3])out.patterns=[...m[3].toLowerCase()].map(c=>NAME[c])
  return out
}
