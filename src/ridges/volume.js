// Compact implicit primitives in millimetres. The field is negative inside.
// Plain arrays only: this file runs inside the map worker, with no Three.js.
export const unit=x=>Math.min(1,Math.max(0,x))
export const ramp=(lo,hi,v)=>{const t=unit((v-lo)/(hi-lo));return t*t*(3-2*t)}
export function union(a,b,k){
 const s=k-Math.abs(a-b)
 return s>0?Math.min(a,b)-s*s/(4*k):Math.min(a,b)
}

// An elliptical section swept between two stations, given as [x,y,z].
// A linear radius change has its minimum slightly away from the
// orthogonal projection on the axis.
export function sweep(A,B,ra,rb,join,axis=null,aspect=1,belly=0){
 let u=B[0]-A[0],v=B[1]-A[1],w=B[2]-A[2]
 const len=Math.sqrt(u*u+v*v+w*w),inv=1/(len||1)
 u*=inv;v*=inv;w*=inv
 let h=0,i=0,j=0
 if(axis){
  const s=-(u*axis[0]+v*axis[1]+w*axis[2])
  h=axis[0]+u*s;i=axis[1]+v*s;j=axis[2]+w*s
  const n=1/(Math.sqrt(h*h+i*i+j*j)||1)
  h*=n;i*=n;j*=n
 }
 const x=A[0],y=A[1],z=A[2],ell=1/(aspect*aspect)-1
 const slope=Math.max(-.96,Math.min(.96,(rb-ra)/(len||1)))
 const shift=slope/Math.sqrt(1-slope*slope)
 function distance(X,Y,Z){
  const a=X-x,b=Y-y,c=Z-z
  const t=a*u+b*v+c*w,r=a*h+b*i+c*j
  const rr=Math.max(0,a*a+b*b+c*c-t*t+ell*r*r)
  const f=Math.min(len,Math.max(0,t+shift*Math.sqrt(rr)))
  const q=f/(len||1)
  // Evaluate a continuous shaft radius. Its two endpoints and all
  // adjacent joint centres stay fixed when the belly changes.
  return Math.sqrt(rr+(t-f)*(t-f))-ra-f*slope-4*q*(1-q)*belly
 }
 return {distance,join}
}
