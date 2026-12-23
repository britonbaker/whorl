// Any whole number up to 2^53, or any string, as 32 well mixed bits.
export function seedOf(id=0){
  if(typeof id==='number'&&!(Number.isSafeInteger(id)&&id>=0))throw RangeError('seed is a whole number from 0 to 2^53, or a string')
  let h=2166136261
  for(const c of typeof id+':'+id)h=Math.imul(h^c.codePointAt(0),16777619)
  h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909)
  return (h^h>>>16)>>>0
}
export function random(seed){
  let s=seed>>>0
  return ()=>{s=s+0x6D2B79F5>>>0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}
}
