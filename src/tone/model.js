// The colour of a hand as a function of how much pigment it has.
//
// Everything is one number per point: how much of the back of the hand's
// melanin is still there, 1 on the back and near 0 in the middle of the
// palm. Colours here are linear RGB, 0 to 1.
export const luminance=c=>.2126*c[0]+.7152*c[1]+.0722*c[2]
export const lightness=c=>{const y=luminance(c);return y>216/24389?116*Math.cbrt(y)-16:y*24389/27}

// How light the palm is. Palms hold little melanin at any skin tone, so
// they differ far less between people than the rest of the skin does. A
// least squares fit to 15 people measured on the palm and the inner
// forearm: Table 1 of J. Biomed. Opt. 27(3) 036002 (2022),
// https://pmc.ncbi.nlm.nih.gov/articles/PMC8942554/
export const PAIRS=[[36.74,52.53],[39.14,60.97],[42.26,62.2],[43.89,56.93],[46.24,54.28],[56.22,62.99],[56.96,62.87],[57.69,54.61],[59.85,65.95],[61.5,65.78],[62.07,59.4],[63.35,59.68],[63.48,61.42],[63.74,67.87],[66.38,64.89]]
export function fit(pairs=PAIRS){
  const n=pairs.length,mx=pairs.reduce((s,p)=>s+p[0],0)/n,my=pairs.reduce((s,p)=>s+p[1],0)/n
  const slope=pairs.reduce((s,[x,y])=>s+(x-mx)*(y-my),0)/pairs.reduce((s,[x])=>s+(x-mx)**2,0)
  return {base:my-slope*mx,slope}
}
export const FIT=fit()
const forearmFit=L=>Math.max(L,FIT.base+FIT.slope*L)

// The forearm sample ends at L* 36.74. Extrapolating it to a dark hand
// washes out the palm. At back L* 26.6 the new swatch has L* 46, and the
// existing variation takes the center of the palm down to about 44.6.
// Ease back into the original fit by L* 44. See docs/tone.md.
function warmth(L){
  const t=Math.min(1,Math.max(0,(44-L)/(44-26.6)))
  return t*t*(3-2*t)
}
export const palmLightness=L=>forearmFit(L)-7.452*warmth(L)

// Skin with next to no melanin: a soft tan. The one photograph it was first
// read from (red/green 2.0, green/blue 1.6) made whole palms look orange in
// a render, so the hue is now set by eye, a good deal less saturated.
export const PALE=[.74,.445,.335]
export const thin=(c,amount)=>c.map((v,i)=>v*Math.max(1,PALE[i]/Math.max(v,1e-4))**amount)
// How far to step toward pale skin, 0 to 1, for the palm of a hand whose
// back is this colour. contrast scales the measured gap.
export function palmThinning(back,contrast=1){
  const L=lightness(back)
  return thinningTo(back,L+contrast*(palmLightness(L)-L))
}
function thinningTo(back,goal){
  if(goal<=lightness(back))return 0
  let lo=0,hi=1
  for(let i=0;i<40;i++){const mid=(lo+hi)/2;if(lightness(thin(back,mid))<goal)lo=mid;else hi=mid}
  return (lo+hi)/2
}

// Linear RGB tints before the log interpolation. The warm tint gives
// #7f6956 from #5a3626 at normal contrast. Keep the original undertone,
// even at the dark end, and normalize to the requested lightness.
const ROSE=[PALE[0],PALE[1]*1.16,PALE[2]*1.36],WARM=[.74,.61465,.41737]
export function palmColor(back,contrast=1,pull=.62){
  if(!contrast||!luminance(back))return back.slice()
  const palm=thin(back,palmThinning(back,contrast)),deep=Math.min(1,Math.max(0,Math.log(luminance(palm)/Math.max(luminance(back),1e-4))/1.1))
  const w=warmth(lightness(back)),tint=ROSE.map((v,i)=>v+(WARM[i]-v)*w)
  const k=luminance(palm)/luminance(tint),strength=(pull+(.62-pull)*w)*deep
  const c=palm.map((v,i)=>v*(tint[i]*k/Math.max(v,1e-4))**strength),l=luminance(palm)/luminance(c)
  return c.map(v=>v*l)
}

// Half-gone pigment is a more saturated brown than either end: the thumb
// side of the same photograph has more yellow in it than both the arm and
// the palm. A log-colour push, strongest half way.
export const BROWN=[.03,-.04,-.16]
// Blood near the surface, where pigment does not hide it: the fingertips.
export const BLOOD=[.01,-.17,-.13]

// The nail over its bed. Like the palm it holds little pigment, a shade
// darker than the palm, with blood behind it. Set by eye from photographs.
export function nailColor(back){
  // The nail bed is independent of the palm adjustment.
  const amount=thinningTo(back,forearmFit(lightness(back)))
  const deep=Math.min(1,amount*2),bed=thin(back,.8*amount)
  return bed.map((v,i)=>v*Math.exp([.02,-.2,-.06][i]*(1-.45*deep)))
}
