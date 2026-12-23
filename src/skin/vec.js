// The little vector arithmetic the fit needs, so the worker carries no Three.js.
export class Vec{
  constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z}
  set(x,y,z){this.x=x;this.y=y;this.z=z;return this}
  copy(v){return this.set(v.x,v.y,v.z)}
  clone(){return new Vec(this.x,this.y,this.z)}
  add(v){return this.addScaledVector(v,1)}
  sub(v){return this.addScaledVector(v,-1)}
  addScaledVector(v,s){return this.set(this.x+v.x*s,this.y+v.y*s,this.z+v.z*s)}
  multiplyScalar(s){return this.set(this.x*s,this.y*s,this.z*s)}
  divideScalar(s){return this.multiplyScalar(1/s)}
  negate(){return this.multiplyScalar(-1)}
  lerp(v,t){return this.set(this.x+(v.x-this.x)*t,this.y+(v.y-this.y)*t,this.z+(v.z-this.z)*t)}
  dot(v){return this.x*v.x+this.y*v.y+this.z*v.z}
  length(){return Math.sqrt(this.dot(this))}
  normalize(){return this.divideScalar(this.length()||1)}
  cross(v){return this.set(this.y*v.z-this.z*v.y,this.z*v.x-this.x*v.z,this.x*v.y-this.y*v.x)}
  projectOnPlane(n){return this.addScaledVector(n,-this.dot(n)/(n.dot(n)||1))}
  distanceToSquared(v){return (this.x-v.x)**2+(this.y-v.y)**2+(this.z-v.z)**2}
  distanceTo(v){return Math.sqrt(this.distanceToSquared(v))}
  fromArray(a,i=0){return this.set(a[i],a[i+1],a[i+2])}
  toArray(a=[],i=0){a[i]=this.x;a[i+1]=this.y;a[i+2]=this.z;return a}
}
