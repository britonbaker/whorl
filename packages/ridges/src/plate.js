import {PARTS} from './parts.js'
export function tipShape(d,R,len,pads,tip=PARTS.hand.tip){
 const roll=tip.roll[d]*R
 const cap=tip.cap[d]*R*pads
 const end=len-tip.end[d]*R
 const h=tip.h[d]*R
 const width=tip.width[d]
 return {roll,cap,end,h,width}
}
