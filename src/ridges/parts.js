import {ramp} from './volume.js'

// What makes a hand a hand, gathered in one place. The rest of Whorl works
// on "digits, and a pad between them": it fits charts to whatever digits
// and frame it is given, grows prints from a direction field, and draws
// them. Another part with the same build, a foot, is a second entry here
// with its own sizes, ridge pitch, pattern odds and flow across the pad,
// plus landmarks for it (src/landmarks.js). Nothing else should need to
// know which part it is drawing.
//
// Runs in the worker as well. No Three.js here.
export const PARTS={
  hand:{
    // The pad chart is 100 units square. `span` units separate the base
    // joints of the first and last long digit, and `reach` units run from
    // the root landmark (the wrist) to the line between them.
    span:60,reach:75,
    // Which line sets the chart's direction: 'span', the line through the
    // digit bases, or 'root', the line from the root landmark to the middle
    // of them.
    axis:'span',
    // Digit 0 stands apart from the rest (a thumb): it is left out of the
    // span, it keeps its own pattern table row, and nothing below its pad
    // carries prints. Without this, every digit is one of a row.
    opposed:true,
    // Where the pad's prints stop, in chart units. `side`: how far out
    // from the middle. `top`: where the pad ends below the digits.
    // `root`: the fade at the root end. `digits`: where the lower digit
    // segments may start, and the band over which they take over.
    // `back` and `front`: how far behind and in front of the root
    // landmark, along the pad's normal, skin still counts. `lift` moves
    // the front limit out over a mound on the digit-0 side: X from and to,
    // Y from and to, and how much more at each end of the limit. `far`
    // drops anything farther than that from the root. `skin` is the reach
    // of the soft tissue around the prints: along (two ramps), across, deep.
    // `girth`: how far from a digit's axis, in its own radii, its pad
    // chart still holds, and where it lets go.
    region:{side:[49,36],top:[90,80],root:[-6,2],digits:[62,66,76],back:[-32,-18],front:[58,42],
      lift:[4,26,78,54,18,16],far:265,skin:[-18,3,245,211,124,104,48,33],girth:[12,8]},
    // The grid the pad's ridges grow on: X from, Y from, X to, Y to. It
    // reaches past the pad far enough to carry the lower digit segments.
    box:[-70,-10,70,150],
    // Per digit, the short one (thumb) first, for an adult at scale 1:
    // middle segment length in mm, pad radius, and pad length in mm.
    shaft:[30,29.6,31.8,27.3,23.1],
    radius:[1.15,1,1.03,.943,.826],
    pad:[23,18.8,20.1,17.3,14.6],
    // The end of each digit: sideways roll, cap radius, where the cap
    // starts, how far the pad stands out, and how wide it is.
    tip:{roll:[.265,.254,.135,-.18,-.24],cap:[6.65,6.46,6.49,6.45,6.32],end:[1.24,1.09,1.12,1.17,1.18],
      h:[.74,.66,.64,.68,.62],width:[1.16,1.083,1.094,1.067,1.065]},
    // Ridge spacing in mm at the core of each fingertip, left hand then
    // right, and on the pad. Ridges are not one width all over a hand. They
    // are closest at the fingertips, widest along the lower fingers, and
    // closer again on the palm. The skin of a fingertip is nearly full size
    // early, while a growing finger mostly gets longer and its ridges
    // spread. The sizes are a near adult's, after Kralik and others 2022,
    // 29 areas of 90 hands, doi.org/10.26720/anthro.22.09.26.1.
    pitch:[.425,.4,.395,.382,.38,.42,.402,.39,.385,.383],
    padPitch:.52,
    // How much wider they run than at the core, `t` mm up from a digit's
    // last joint: less toward the nail, more toward the joint and past it.
    along:(t,{len,end,shaft})=>.98+.02*ramp(end,.6*len,t)+.07*ramp(.45*len,-.05*len,t)+.3*ramp(-.02*len,-.45*shaft,t),
    // The same across the pad, against `padPitch`: at chart point (u, v),
    // and on the lower segments of the digits.
    across:(u,v)=>.93+.11*Math.exp(-(((u+25)/24)**2+((v-35)/30)**2))+.06*Math.exp(-(((u-30)/19)**2+((v-25)/33)**2))+.03*ramp(46,79,v),
    segments:1.08,
    // How often each digit shows a [whorl, arch, reverse loop] when the
    // seed chooses; the rest are plain loops. Rough odds from people:
    // whorls mostly on the thumb and ring finger, arches and reverse loops
    // mostly on the index.
    odds:[[.35,.03,.01],[.3,.11,.2],[.19,.08,.02],[.42,.02,.01],[.15,.01,.01]],
    // Skin that carries little weight has shallower ridges. On a hand that
    // is the outer base of the thumb, which is smooth but for its folds:
    // where it is on the chart, how far it reaches, and how much of the
    // ridge height goes at its middle.
    rest:{at:[-34,27],size:[23,28],ease:.62},
    // Toward the root of the pad the ridges get lower until they are hard
    // to see: full height above `from`, `keep` of it below `to`, in chart Y.
    // Patches here and there hold on to more.
    taper:{from:60,to:20,keep:.1},
    // Ridge direction across the pad at chart point (u, v): a fan around
    // the thumb pad, a sweep across the outer heel, arches below the
    // fingers. `hand` is 1 on the left and -1 on the right.
    flow(u,v,hand){
      const fan=.85*Math.exp(-(((u+25)/24)**2+((v-35)/30)**2))
      const heel=.66*Math.exp(-(((u-30)/19)**2+((v-25)/33)**2))
      const upper=ramp(46,79,v)
      const turn=Math.atan2(v-31,u+39)+Math.PI/2
      const base=.3+.18*Math.sin(v*.073+hand*.36)+.08*Math.sin(.11*u-.046*v)
      return base+fan*Math.atan2(Math.sin(turn-base),Math.cos(turn-base))+
        heel*(1.25-base)+upper*(.31*Math.sin(u*.29+hand*.25)-base)
    }
  },
  // Experimental. The sole of a foot and its five toes, from the heel.
  // Fitted to one foot model so far, and the ridge flow is a first sketch:
  // straight across the heel and the arch, an eddy under the ball of the
  // big toe, arches below the toes.
  //
  // Landmarks: the root is the back of the heel at the level of the sole,
  // the normal points out of the sole, and the toes come big toe first.
  // Each toe is three points: its base joint, a middle joint, and the last
  // joint before the pad. The big toe bends once only, so give the middle
  // of its first segment as the middle joint.
  foot:{
    span:60,reach:150,axis:'root',opposed:false,
    shaft:[15.7,13.6,11.6,8,6],
    radius:[1.6,1,.95,.9,.85],
    pad:[23,11,10.5,9.5,8.5],
    tip:{roll:[.06,0,0,0,0],cap:[6.6,6.4,6.4,6.4,6.3],end:[1.2,1.1,1.1,1.15,1.15],
      h:[.7,.66,.64,.64,.62],width:[1.2,1.08,1.08,1.07,1.06]},
    pitch:[.5,.46,.45,.44,.43,.5,.46,.45,.44,.43],
    padPitch:.56,
    // Arches are far more common on toes than on fingers.
    odds:[[.3,.15,.02],[.15,.25,.05],[.15,.3,.03],[.2,.25,.03],[.15,.3,.02]],
    // A toe is fatter around its joints than a finger of the same pad
    // width, so its chart holds further out.
    region:{side:[56,46],top:[186,174],root:[-6,2],digits:[136,140,150],back:[-40,-26],front:[30,20],
      far:260,skin:[-25,-5,240,215,80,65,60,45],girth:[16,12.5]},
    box:[-70,-12,70,196],
    // Skin that carries little weight has shallower ridges. On a sole that
    // is the inner arch: where it is on the chart, how far it reaches, and
    // how much of the ridge height goes at its middle.
    rest:{at:[-22,72],size:[20,30],ease:.55},
    flow(u,v,hand){
      const base=-.1+.09*Math.sin(v*.031+hand*.36)+.05*Math.sin(.07*u-.027*v)
      const eddy=.9*Math.exp(-(((u+24)/17)**2+((v-128)/19)**2))
      const turn=Math.atan2(v-128,u+24)+Math.PI/2
      const outer=.5*Math.exp(-(((u-26)/18)**2+((v-112)/26)**2))
      const upper=ramp(138,162,v)
      // Blend as doubled angles: a ridge has a line, not a heading, and
      // this way the eddy closes with no seam.
      let x=Math.cos(2*base),y=Math.sin(2*base)
      const mix=(w,a)=>{x+=w*(Math.cos(2*a)-x);y+=w*(Math.sin(2*a)-y)}
      mix(eddy,turn);mix(outer,.45);mix(upper,.3*Math.sin(u*.21+hand*.25))
      return .5*Math.atan2(y,x)
    }
  }
}
// Which part a set of landmarks describes, so a caller need not say. A
// foot's pad is far longer than the row of its digits is wide; a hand's is
// about as long as it is wide. The first digit is left out, since a thumb
// stands apart.
export function partFor(landmarks){
  const at=p=>p?.isVector3?p.toArray():p
  const rows=landmarks.fingers,last=rows.length-1-Number(!!landmarks.secondThumb)
  const a=at(rows[1][0]),b=at(rows[last][0]),root=at(landmarks.wrist)
  const span=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])
  const reach=Math.hypot((a[0]+b[0])/2-root[0],(a[1]+b[1])/2-root[1],(a[2]+b[2])/2-root[2])
  return reach>2.2*span?'foot':'hand'
}
export function partNamed(name='hand'){
  const part=PARTS[name]
  if(!part)throw RangeError('Unknown part "'+name+'". Known: '+Object.keys(PARTS).join(', '))
  return part
}
