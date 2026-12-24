// What a fingernail looks like, in GLSL, set by eye against photographs. It needs the uniforms nailTint, nailPolish and nailOwn.
export const LOOK=`// Signed distance to the plate in millimetres, negative on it: straight
// sides, a round root and a gently curved free edge.
const float nailFree=.905;
float nailEdgeOf(vec2 q,vec2 size,float corner){
  vec2 c=vec2(abs(q.x)*size.x,(q.y-.5)*size.y),h=vec2(size.x*(1.-.07*(1.-clamp(q.y,0.,1.))),.5*size.y);
  float r=mix(.72,corner,smoothstep(.42,.58,q.y))*size.x;
  vec2 e=abs(c)-h+r;
  return length(max(e,0.))+min(max(e.x,e.y),0.)-r;
}
float nailEdge(vec2 q,vec2 size){return nailEdgeOf(q,size,.6);}
// The same for a plate of its own, as smooth-nails.js cuts it (form and edge there): both ends are arcs, the sides draw in toward
// the root and run into the free end in one round, and the wider the nail the straighter its root.
float nailRim(vec2 q,vec2 size){
  float t=clamp((size.x-4.4)/2.8,0.,1.),m=smoothstep(.42,.58,q.y),r=mix(mix(.36,.27,t),mix(.54,.46,t),m)*size.x;
  vec2 e=abs(vec2(q.x*size.x,(q.y-.5)*size.y))-vec2(size.x*(1.-mix(.11,.07,t)*(1.-clamp(q.y,0.,1.))),.5*size.y-size.x*mix(mix(.3,.13,t),mix(.36,.27,t),m)*min(1.3,q.x*q.x))+r;
  return length(max(e,0.))+min(max(e.x,e.y),0.)-r;
}
float nailDot(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
// Smooth noise around 0, half a unit either way.
float nailNoise(vec2 p){vec2 i=floor(p),f=p-i;f*=f*(3.-2.*f);return mix(mix(nailDot(i),nailDot(i+vec2(1.,0.)),f.x),mix(nailDot(i+vec2(0.,1.)),nailDot(i+1.),f.x),f.y)-.5;}
// Fades out what has gone too fine to draw: so many of it to a millimeter, so many millimeters to a pixel.
float nailHush(float many,float px){return 1.-smoothstep(.2,.55,many*px);}
// What a nail looks like at one place on it, after photos of real ones.
//   skin: the color of the skin there; q: across, 0 in the middle and 1 at its side, and along, 0 at the root and 1 at its end;
//   mm: the same in millimeters; who: which finger, thumb first; rim: how far in from its outline, less than nothing on it;
//   off: where along it lets go of its bed; px: millimeters to a pixel. rough and slope: how dull it is and how it is tilted
vec3 nailLook(vec3 skin,vec2 q,vec2 mm,float who,float rim,float off,float px,out float rough,out vec2 slope){
  float s=who*7.3+nailOwn.x*31.,x=mm.x,y=mm.y,fair=smoothstep(.03,.4,dot(skin,vec3(.21,.72,.07))),root=1.-smoothstep(.12,.36,q.y);
  // The plate is clear. What shows is the bed, and that is a shade of this skin: pinker and cooler than fair skin, a warm brown pink on dark.
  vec3 pink=min(mix(nailTint,vec3(dot(nailTint,vec3(.3,.6,.1))),.26)*1.34,vec3(.92));
  pink=pow(max(skin,vec3(.004)),vec3(.42))*pow(pink,vec3(.58))*mix(vec3(1.,1.02,1.08),vec3(.94,.81,.88),fair);
  // Blood shows through unevenly, in soft patches and in faint streaks along it, and most toward the end of the bed.
  float patch_=nailNoise(vec2(x*.42+s,y*.3))+.6*nailNoise(vec2(x*1.1,y*.55+s)),streak=nailNoise(vec2(x*4.5+s,y*.22))*nailHush(4.5,px);
  vec3 bed=pink*(1.-.12*q.x*q.x)*(1.+patch_*vec3(.05,-.13,-.1)+streak*vec3(.015,-.035,-.025))*mix(vec3(1.),vec3(1.,.88,.88),smoothstep(.25,.8,q.y));
  // The half moon is the end of the root, white because it is still soft. It is biggest on the thumb and less on each finger after
  // that. Some hands show more of it than others, many hardly any, and it never sits quite straight.
  float big=(who<.5?.23:who<1.5?.165:who<2.5?.17:who<3.5?.12:.05)*(.72+.5*nailOwn.x),at=q.x/.93,front=big*pow(max(0.,1.-at*at),.62)+.035*nailNoise(vec2(x*.35+s,2.))+.012*sin(s)*q.x;
  bed=mix(bed,min(mix(pink,vec3(dot(pink,vec3(.3,.6,.1))),.34)*1.16+.05,vec3(.93)),mix(.12,.62,fract(nailOwn.x*7.31))*(1.-smoothstep(-.03,.035,q.y-front))*smoothstep(.0,.05,big));
  // The last of the bed is a thin band, deeper in color.
  off+=.016*nailNoise(vec2(x*.6+s,4.))+.007*nailNoise(vec2(x*2.6+s,5.));
  bed*=mix(vec3(1.),vec3(.96,.8,.78),.5*exp(-pow((q.y-off+.022)/.02,2.)));
  // Past it there is air behind the plate, and that is what makes it white. It is clear horn, a little gray, thinner in some lines
  // than in others, and what is behind it comes through.
  float free=smoothstep(off-.012,off+.022,q.y),air=free*clamp(mix(.3,.5,fair)+.26*nailNoise(vec2(x*1.3+s,y*.5))+.14*nailNoise(vec2(x*5.+s,y*.12))*nailHush(5.,px),.12,.8);
  bed=mix(bed,mix(pink*1.04,mix(vec3(.66,.6,.5),vec3(.78,.74,.64),fair),.62),air);
  // Lines run along it, none like the next, and it ripples a little. They break its shine up. Too fine to draw, they make it duller.
  float fine=nailHush(14.,px),mid=nailHush(6.,px);
  slope=vec2(.06*nailNoise(vec2(x*14.+s,y*.1))*fine+.04*nailNoise(vec2(x*6.+s,y*.07+9.))*mid+.035*nailNoise(vec2(x*1.1+s,y*.2)),.04*nailNoise(vec2(x*.4+s,y*.8))+.02*nailNoise(vec2(x*1.8,y*4.+s))*nailHush(4.,px));
  rough=.34+.05*(1.-fine)+.04*(1.-mid)+.03*patch_;
  // The cuticle: a thin dry film the fold leaves on it, yellowish, with a ragged edge.
  float edge=rim+.12*nailNoise(vec2(x*1.5+s,y*1.5))+.07*nailNoise(vec2(x*5.,y*5.+s)),film=smoothstep(-.52,-.36,edge)*root;
  bed=mix(bed,mix(skin,vec3(.62,.44,.28)*(.25+.75*dot(skin,vec3(.33))/.4),.45),.8*film);rough=mix(rough,.6,film);
  rough=clamp(rough*mix(1.9,1.,min(nailOwn.y,1.))*mix(1.,.45,max(nailOwn.y-1.,0.)),.06,1.);
  // Polish covers all of it but a hair's breadth at the root.
  float coat=nailPolish.w*(1.-root*smoothstep(-.35,-.2,rim));slope*=1.-.85*coat;rough=mix(rough,.09,coat);
  return mix(bed,nailPolish.rgb,coat);
}
`
