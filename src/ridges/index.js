import {BufferAttribute,DataTexture,FloatType,Vector2,Vector3,Vector4,LinearFilter,LinearMipmapLinearFilter,NearestFilter,RepeatWrapping,RGBAFormat,ShaderChunk} from 'three'
import {fitHand,palmCoords,palmPoint} from './fit.js'
import {fromTips,detectHand,rigLandmarks,footLandmarks} from './landmarks.js'
import {grainTile} from './grain.js'
import {packPalm,palmTile,readLayer} from './pack.js'
import {printId,parsePrint,printFor,SPACINGS,spacingFor} from './print.js'
import {PARTS,partFor} from './parts.js'
import {span,OF_LIFE} from './pads.js'
export {fitHand,palmCoords,palmPoint,fromTips,detectHand,rigLandmarks,footLandmarks,readLayer,printId,parsePrint,printFor,SPACINGS,PARTS,partFor}

// Where a point lies on its digit's chart, in atlas coordinates. Skin just
// past the print's edge has a place too, though no print: coordinates that
// stop at the edge smear the ridges across every triangle that crosses it.
function place(attr,i,id,u,v,rows){
  attr.setXYZ(i,(id%3+u)/3,(Math.floor(id/3)+Math.min(v,.992))/rows,id+1)
}

function map(bytes,w,h){
  const t=new DataTexture(bytes,w,h)
  t.generateMipmaps=true
  t.minFilter=LinearMipmapLinearFilter
  t.magFilter=LinearFilter
  t.needsUpdate=true
  return t
}

function microMap(){
  const tile=grainTile(),g=new Float32Array(512*512),bytes=new Uint8Array(512*512*4)
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const band=(a,b)=>tile[((a*y+b*x)&511)*512+((a*x-b*y)&511)]
    g[y*512+x]=.65*band(1,0)+.26*band(2,1)+.09*band(5,3)
  }
  let dye=71921
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const i=y*512+x
    bytes[i*4]=128+.5*(g[512*y+((x+1)&511)]-g[512*y+((x-1)&511)])
    bytes[i*4+1]=128+.5*(g[((y+1)&511)*512+x]-g[((y-1)&511)*512+x])
    bytes[i*4+2]=g[i];bytes[i*4+3]=(dye=Math.imul(1664525,dye)+1013904223>>>0)>>>24
  }
  const t=map(bytes,512,512)
  t.wrapS=t.wrapT=RepeatWrapping
  return t
}

// All derivatives precede divergent branches. UVs stay on the bind mesh.
// Only the closest pixels sample a second periodic microstructure field.
const fragment=`
whorlRidgeDelta=vec3(0.);whorlFold=0.;whorlCrest=.5;whorlDull=0.;
{
  bool palm=vRidge.w<0.;
  vec2 size=vec2(textureSize(ridgeAtlas,0));
  // Two charts can lie on one point: a digit's pad, and the palm, which
  // runs on up the fingers. Halfway along a finger one hands over to the
  // other, and there both are drawn.
  // vRidge.xy is the place on the digit's chart and vRidgeLink.z how much
  // of the palm's print there is. The palm's place is worked out here.
  vec2 uvD=vRidge.xy,many=vec2(3.,size.y/size.x*3.*7./8.),uvP=whorlPalmAt();
  // Which digit's chart. Where a triangle's corners do not all agree there
  // is no place between them, and nothing of it is drawn.
  float slot=floor(vRidgeSlot.x+.5)-1.,whole=vRidgeSlot.x<.5?0.:1.-smoothstep(.002,.03,abs(vRidgeSlot.y-vRidgeSlot.x*vRidgeSlot.x));
  vec2 origin=vec2(mod(slot,3.),floor(slot/3.+.01));
  {
    // Over the end of a finger, where the chart's columns meet: go by the
    // flat coordinates centred there, which every triangle can cross.
    float near=vRidgeLink.z>0.||dot(vRidgeLink.xy,vRidgeLink.xy)<1.e-12?0.:smoothstep(.7,.8,uvD.y*many.y-origin.y);
    if(near>0.)uvD=mix(uvD,(origin+clamp(vec2(atan(vRidgeLink.x,vRidgeLink.y)/RIDGE_SPAN+.5,1.-length(vRidgeLink.xy)),.002,.998))/many,near);
  }
  vec2 sxD=dFdx(uvD)*size,syD=dFdy(uvD)*size,sxP=dFdx(uvP)*size,syP=dFdy(uvP)*size;
  uvD=clamp(uvD,(origin+.008)/many,(origin+.992)/many);
  vec2 uv=palm?uvP:uvD,sx=palm?sxP:sxD,sy=palm?syP:syD;
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  vec2 capXY=vRidgeLink.xy*size.y/many.y,capDx=dFdx(capXY),capDy=dFdy(capXY);
  // How much surface one pixel covers. A digit's ridges fade by size on
  // screen, in millimetres: a small digit's tile is denser than a large
  // one's, so texels would fade a toe's print long before a finger's.
  // 8.25 is a finger tile's texels per millimetre. The pad still goes by
  // texels, which is what its layer relief is drawn in.
  float texelsP=max(length(sxP),length(syP))/ridgeScale;
  float footD=max(8.25*max(length(dx),length(dy))/(ridgeMM*vRidgeScale),.25*max(length(sxD),length(syD))/ridgeScale);
  // A drawn print has wide lines, which hold up from as much further away.
  float grown=ridgeBold>0.?0.:1.;footD/=max(1.,ridgeBold);texelsP/=max(1.,ridgeBold);
  float footprint=palm?texelsP:footD;
  float area=smoothstep(0.,.8,vRidgeCoverage);
  roughnessFactor=mix(roughnessFactor,max(.52,roughnessFactor),area*ridgeFinish);
  // Stable material-space variation at three scales. Avoid screen noise.
  vec3 restMM=vSkinRest/ridgeMM;
  vec2 plane=restMM.xy+restMM.z*vec2(.57,-.78);
  float mottling=texture2D(ridgeCells,plane/3900.).a-.5;
  float vessels=texture2D(ridgeCells,(plane.yx+restMM.xz*.38)/740.).a-.5;
  float specks=texture2D(ridgeCells,(plane+restMM.yz*.32)/117.).a-.5;
  float warmth=.52*mottling+.29*vessels+.15*specks;
  float onD=vRidgeDigit*whole,onP=vRidgeLink.z;
  // The palm chart can wrap onto the back of a cupped thumb. The skin
  // chart knows which side this is, even where the palm faces sideways.
  #ifdef SKIN_PALM_EDGE
    onP*=SKIN_PALM_EDGE;
  #endif
  whorlPrintCover=clamp(onD+onP,0.,1.);
  // Rest-space grain stays put during posing. Take derivatives before
  // branching, and filter it out as a pixel grows wider than the grain.
  vec2 poresUV=plane/22.,poresX=dFdx(poresUV),poresY=dFdy(poresUV);
  float pixelMM=max(length(dx),length(dy))/(ridgeMM*vRidgeScale);
  // Pads are pinker than the hollow of the palm. Fingers are pads all along.
  float cushion=mix(smoothstep(.14,.9,abs(uvP.x*3.-2.5)*2.),.58,smoothstep(ridgeDigits.x,ridgeDigits.y,(uvP.y*size.y/size.x*3.-8./7.)*100.-10.));
  float flush=min(1.,1.5*max(0.,onD+onP))*(onD*.58+onP*cushion)/max(.001,onD+onP);
  diffuseColor.rgb*=1.+area*ridgeFinish*(vec3(.13,-.23,-.27)*warmth+
    vec3(.086,-.1,-.126)*flush+.079*specks+.055*vessels);
  roughnessFactor=clamp(roughnessFactor+area*ridgeFinish*(.071*specks+.038*mottling-.05*flush),.05,1.);
  float fadeD=1.-smoothstep(2.,5.,footD),fadeP=1.-smoothstep(3.,10.,texelsP);
  float fade=max(min(1.,2.5*onD)*fadeD,min(1.,2.5*onP)*fadeP);
  // Ridges start in the middle of each pad and spread until they meet.
  float swell=1.;
  if(ridgeGrowth<1.){
    float tileX=size.x/3.;
    vec2 at=uv*size/tileX;
    vec2 middle=palm?vec2(2.5,8./7.+.62):vec2(floor(at.x)+.5,floor(at.y*7./8.)*8./7.+.8);
    float away=length((at-middle)*(palm?vec2(1.):vec2(1.,.85)))/(palm?.95:.8)+.35*(mottling+vessels);
    swell=smoothstep(0.,.32,ridgeGrowth*1.5-max(0.,away));
    fade*=swell;onD*=swell;onP*=swell;
  }
  if(fade>.001){
    // Ridges are never all one height. Broad patches stand a little taller
    // or lower, and the slim middle of a finger carries them lower than the
    // pad and the palm do.
    float patchy=mix(1.,clamp(1.+.6*mottling+.3*vessels,.6,1.3),grown);
    // Ridges thin out toward a fold. On the palm the fold can come from
    // the layer slot; anywhere, from a layer that raised whorlValley. The
    // nearer the fold, the less of each ridge still stands: first its
    // flanks go, then its top, so a ridge narrows and sinks before it
    // ends. The skin's own variation shifts where, so neighbouring ridges
    // end at different places and not on one line. The edge of the printed
    // skin wears them down the same way.
    float uneven=1.1*vessels+.5*specks;
    float tile=size.x/3.;
    vec2 chart=(uvP*size-vec2(2.*tile,tile*8./7.))/tile,held=clamp(chart,.008,.992);
    float layer=palm?float(chart==clamp(chart,0.,1.)):0.;
    vec4 relief=textureGrad(ridgeAtlas,(held*tile+vec2(2.*tile,tile*8./7.))/size,sxP/size,syP/size);
    vec4 texel=textureGrad(ridgeAtlas,uvD,sxD/size,syD/size);
    float valley=max(relief.r*layer,clamp(whorlValley,0.,1.));
    float folded=clamp(smoothstep(.3,.95,valley)+.6*smoothstep(.25,.6,valley)*uneven,0.,1.);
    // Where both charts are, each ridge belongs to one of them.
    float ours=onP<=0.?1.:onD<=0.?0.:smoothstep(-.3,.3,onD-onP+1.4*vessels);
    // Two half covers make a whole one: neither chart's ridges wear thin there.
    float cover=min(1.,max(0.,onD)+max(0.,onP));
    float crest=.5;
    // Seen from near a ridge is round, a little broader than the furrow beside it, and neither is ever quite level along its way.
    float close=grown*(1.-smoothstep(.14,.75,footprint));
    vec2 climb=vec2(0.);
    vec2 slope=vec2(0.);
    float tipRelief=0.,tipGrazing=0.;
    if(onD>0.){
      float row=fract(uvD.y*size.y/(tile*8./7.));
      float worn=whorlWorn(folded,cover,uneven);
      slope=(texel.ba*255.-128.)/127.;
      slope*=abs(slope)*.11*whorlFlat(texel.r,close);
      float stand=ours*whorlStand(worn,texel.r)*patchy*mix(.6,1.,smoothstep(.36,.6,row))*fadeD*ridgeTall;
      slope*=stand;
      // Ease the relief around the cap and flanks in finger coordinates. Leave the print itself alone.
      float capEase=smoothstep(.645,.975,row);
      float flankEase=smoothstep(.77,1.95,abs(uvD.x*many.x-origin.x-.5)*RIDGE_SPAN)*smoothstep(.37,.65,row);
      tipRelief=grown*(capEase+flankEase-capEase*flankEase);
      // Use the unperturbed surface for the grazing angle so neighboring ridges fade together.
      tipGrazing=grown*ours*smoothstep(.36,.6,row)
        *(1.-smoothstep(.25,.82,dot(nonPerturbedNormal,normalize(vViewPosition))));
      slope*=1.-.46*tipRelief;
      crest+=(texel.r-.5)*min(1.,stand);
      climb+=vec2(dot(slope,sxD),dot(slope,syD));
    }
    if(onP>0.){
      float share=1.-ours;
      // Palm ridges come from a coarse phase grid, so they stay sharp at
      // any zoom. The atlas tile holds only another layer's relief.
      vec2 cells=vec2(textureSize(ridgePalm,0))-1.;
      float k=ridgePalmBox.z*100./tile;
      vec2 p=clamp((chart*100.-vec2(50.,10.)-ridgePalmBox.xy)*ridgePalmBox.z,vec2(0.),cells-.001);
      ivec2 c=ivec2(p);
      vec2 f=p-vec2(c);
      vec4 q=texelFetch(ridgePalm,c,0);
      bool blend=q.x>3.14159265;
      vec3 r=blend?ridgePalmBlend(c,f,ivec2(cells)-1):ridgePalmCell(c,f);
      // Near a ridge ending, its own exact field (see findEndings).
      vec4 ends=texelFetch(ridgeEndAt,c,0);
      if(ends.x>.5){
        RidgeEnd e[4];
        vec4 sum=vec4(0.);
        int many_=0;
        for(int i=0;i<4;i++){
          if(ends[i]<.5)break;
          vec3 h;
          e[i]=ridgeEnding(p,int(ends[i])-1,h);
          if(e[i].w>0.)sum+=e[i].w*vec4(ridgeSettle(h,e[i])-r,1.);
          many_++;
        }
        r+=sum.xyz/max(1.,sum.w);
        for(int i=0;i<many_;i++)if(e[i].w<1.&&min(e[i].amp.x,e[i].dip.x)-e[i].lift.x<.995)r=mix(r,ridgeSettle(r,e[i]),1.-e[i].w);
      }
      // The palm's chart is flat. On skin that leans away from it, along
      // the way the ridges repeat, they would come out too wide: a real
      // hand has no such ridges, so they wear away there instead.
      float lean_=dot(normalize(q.yz+1.e-9),vRidgeLink.xy);
      float worn=whorlWorn(folded,cover*(1.-smoothstep(.45,.75,lean_*lean_)),uneven);
      // Fade before the ridges alias, and flatten them inside folds.
      vec2 turn=q.yz*k;
      float cycles=length(vec2(dot(turn,sxP),dot(turn,syP)))/6.2831853;
      // Drawn, the palm's lines are fainter than the fingertips'.
      // Lines this wide would cut a fold into dashes, so they stop further from it.
      worn=max(worn,(1.-grown)*smoothstep(.03,.22,valley));
      float sharp=mix(.7,1.,grown)*(1.-smoothstep(.2,.45,cycles))*fadeP*share*whorlStand(worn,r.x);
      // Skin that carries little weight has shallower ridges: the inner
      // arch of a sole, the outer base of a thumb. A part says where.
      vec2 rest=(chart*100.-vec2(50.,10.)-ridgeRest.xy)*ridgeRest.zw;
      sharp*=1.-ridgeEase*exp(-dot(rest,rest));
      // And they sink toward the wrist, not evenly.
      float high=chart.y*100.-10.;
      float low=1.-smoothstep(ridgeTaper.y,ridgeTaper.x,high+24.*(mottling+.25*vessels));
      sharp*=1.-low*(1.-clamp(ridgeTaper.z+.3*smoothstep(-.45,.55,mottling+.3*vessels),0.,1.));
      sharp*=ridgeTall*patchy*mix(1.,.6,smoothstep(ridgeDigits.x,ridgeDigits.y,high));
      crest+=(r.x-.5)*min(1.,sharp);
      vec2 lean=ridgePalmHeight*max(1.,ridgeBold)*sharp*r.yz*k*whorlFlat(r.x,close);
      // Another layer's relief, which is not ours to wear down.
      vec2 drawn=(relief.ba*255.-128.)/127.;
      lean+=drawn*abs(drawn)*.11*layer*-min(0.,vRidge.w)*fadeP;
      climb+=vec2(dot(lean,sxP),dot(lean,syP));
    }
    // The palm is much larger than a fingertip. Its surface can already
    // be in clear view while the skin grain in the digit atlas is much
    // smaller than one pixel. Work in millimetres on the palm chart.
    float handPad=(1.-ours)*grown*step(1.5,ridgeScale)*min(1.,ridgeTall)*min(1.,1.6*onP)*fadeP;
    if(handPad>.001){
      vec2 mm=chart*100.;
      vec2 ux=sxP*(100./tile),uy=syP*(100./tile);
      float spanMM=max(length(ux),length(uy));
      // Diffuse mottling remains visible after the individual ridges
      // have merged. Use one point on the skin for all three scales.
      vec3 tone=whorlLump(mm*.62+71.);
      vec3 fleckField=whorlLump(mm*2.3+29.);
      float small=1.-smoothstep(.18,.38,spanMM);
      float flecks=.52*tone.x+.48*small*fleckField.x;
      float tint=handPad*(1.-smoothstep(.48,1.,spanMM));
      diffuseColor.rgb*=exp(tint*(vec3(-.012,-.108,-.094)*flecks+vec3(.042*small*fleckField.x)));
      roughnessFactor+=tint*(.05*flecks-.035*tone.x);
      float padClose=(1.-smoothstep(.095,.22,spanMM))*handPad*(1.-.63*folded);
      if(padClose>.001){
        mat2 slant=mat2(.47,.72,-.32,1.58);
        vec3 line=whorlLump(slant*mm+13.);
        float bend=line.x+.085*fleckField.x;
        float notch=exp(-55.*bend*bend)*smoothstep(.29,.9,tone.x+.23);
        vec2 grainSlope=.0062*2.3*fleckField.yz+.006*.62*tone.yz;
        grainSlope+=.007*110.*bend*notch*(line.yz*slant+.085*2.3*fleckField.yz);
        climb*=1.+padClose*(.28*fleckField.x+.15*tone.x-.45*notch);
        climb+=padClose*vec2(dot(grainSlope,ux),dot(grainSlope,uy));
        diffuseColor.rgb*=1.+padClose*(.035*notch+.049*fleckField.x);
        roughnessFactor+=padClose*(.065*fleckField.x+.075*notch-.11*smoothstep(.28,.8,fleckField.x+crest-.55));
      }
    }
    float fine=grown*(1.-smoothstep(.14,.6,footprint));
    float grain=0.;
    float macroPad=close*fade*ours*step(1.5,ridgeScale)*min(1.,ridgeTall);
    float pore=macroPad*texel.g;
    float facet=0.,split=0.,glaze=0.,fleck=0.,glint=0.;
    if(fine>.001){
      // Polar columns compress at the nail. Carry the fine skin in
      // the cap's tangent plane there, with no longitude seam or spokes.
      float dome=1.-smoothstep(.074,.184,length(vRidgeLink.xy));
      dome*=ours*grown*smoothstep(.73,.82,uvD.y*many.y-origin.y);
      float freq=(palm?16.:7.)/ridgeScale;
      vec4 micro=textureGrad(ridgeCells,uv*size*freq/512.,sx*freq/512.,sy*freq/512.);
      grain=fine*(micro.b-.53);
      vec2 speck=fade*fine*(micro.rg*255.-128.)/127.*freq*.0034*(.48+.52*crest);
      // The skin on top of a ridge is grainy, so its shine breaks into specks and the rest of it is dull.
      vec2 at=uv*size*freq*2.7/512.+.37;
      vec4 grit=textureGrad(ridgeCells,at,sx*freq*2.7/512.,sy*freq*2.7/512.);
      speck+=close*fade*(grit.rg*255.-128.)/127.*freq*.024*(.4+.6*smoothstep(.3,.7,crest));
      // Along its way a ridge swells and sinks a little every pore or two, and the furrow's floor is no more level.
      float every=(palm?11.:5.5)*ridgeScale;
      vec3 bead=whorlLump(uv*size/every)+.5*whorlLump(uv*size/(3.1*every)+17.);
      speck+=close*fade*bead.yz/every*.012;
      climb*=1.+.2*close*bead.x;
      // Broken reflections and short lines in the outer skin, fixed to
      // the digit. At a distance only the larger relief survives.
      if(macroPad>.001){
        float cap=smoothstep(.37,.85,crest);
        float humid=smoothstep(-.55,.65,bead.x+.6*grain);
        facet=macroPad*(micro.b-.51+.65*(grit.b-.51))*(.6+humid);
        // An uneven shallow cut may cross neighbouring ridges. Use the
        // slope of the same field for a lit edge and a shadow edge.
        vec2 coord=uvD*size/ridgeScale;
        mat2 axes=mat2(.088,.064,-.055,.15);
        vec3 line=whorlLump(axes*coord+7.);
        float d=line.x+.12*bead.x;
        float fold=exp(-65.*d*d)*smoothstep(.01,.8,bead.x+.17);
        split=macroPad*fold*(1.-.54*tipRelief);
        speck+=split*(.0085*130.*d)*(line.yz*axes+.12*bead.yz/(every/ridgeScale))/ridgeScale;
        // Small, smooth patches on the exposed crowns catch the key.
        // Break up the reflected light on the crowns using the filtered grain.
        // Fade it out where the polar chart converges.
        glint=(.13+.87*cap)*smoothstep(.568,.87,grit.b+.58*grain+.018*bead.x)*(1.-dome);
        float patches=whorlLump(coord*.56+12.).x;
        glaze=macroPad*cap*smoothstep(.12,.84,patches+.32*bead.x+1.5*grain);
        // Small pale flakes catch diffuse light on the dry ridges. Use
        // the filtered cell texture so the specks disappear with distance.
        fleck=macroPad*(.40+.60*cap)*(1.-humid*.63)
          *smoothstep(.726,.965,micro.a+.5*grain-.16*patches);
        speck*=1.+macroPad*(.21*bead.x+.12*cap-.32);
        climb*=1.+macroPad*(.21*bead.x-.22*cap-.32*fold);
      }
      vec2 breakUp=vec2(dot(speck,sx),dot(speck,sy));
      if(dome>.001){
        vec4 bits=textureGrad(ridgeCells,capXY*freq/512.,capDx*freq/512.,capDy*freq/512.);
        vec2 grainSlope=fine*(bits.rg*255.-128.)/127.*freq*.009;
        breakUp=mix(breakUp,fade*vec2(dot(grainSlope,capDx),dot(grainSlope,capDy)),dome);
        grain=mix(grain,fine*(bits.b-.53),dome);
        facet=mix(facet,macroPad*(bits.b-.51),dome);
        glaze*=1.-.75*dome;
        split*=1.-dome;
      }
      whorlDull=close*fade*(1.-smoothstep(.56,.8,grit.b+.5*grain)*smoothstep(.45,.8,crest));
      climb=climb*(1.+.52*grain)+breakUp;
    }
    // A trace of the same fine relief on drawn and grown lines. It
    // scatters the highlight, without painting dots across a cartoon.
    float printFinish=fade*smoothstep(0.,.8,whorlPrintCover)*min(1.,2.*ridgeTall);
    float tooth=printFinish*(1.-smoothstep(.02,.105,pixelMM));
    if(tooth>.001){
      vec4 cells=textureGrad(ridgeCells,poresUV,poresX,poresY);
      vec2 grad=(cells.rg*255.-128.)/127.*512.;
      climb+=tooth*mix(.0019,.0027,grown)*vec2(dot(grad,poresX),dot(grad,poresY));
      roughnessFactor+=tooth*(.09*(cells.b-.53)+.04*(cells.a-.5));
      grain+=tooth*mix(.27,.38,grown)*(cells.b-.53);
    }
    whorlFold=valley*fade;whorlCrest=crest;
    // A fold only flattens the ridges. Its colour belongs to the layer that
    // drew it: tinting it here made every crease read as a cut.
    // The outer skin lets light through, and a ridge is more of it: light
    // that comes back out through a ridge has gone further and lost more,
    // blue first and red last. So seen straight on a ridge is a little
    // darker and warmer than the furrow beside it. From the side the light
    // on its flanks says more. Even about the middle, so skin seen from too
    // far off for ridges keeps its color.
    float padFinish=printFinish;
    float padCloseUp=close*ours*step(1.5,ridgeScale)*padFinish;
    float onto=clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.);
    diffuseColor.rgb*=(1.+fade*.11*grain)*exp(-ridgeThick*(1.-.24*padCloseUp)*onto*onto*vec3(.14,.25,.35)*(crest-.5));
    // A furrow is a touch warmer: its light has been through the skin either side. Only a touch, or it reads as paint.
    diffuseColor.rgb*=exp((1.-.26*padCloseUp)*close*fade*(vec3(.02,.06,.075)-vec3(.05,.15,.19)*(1.-smoothstep(0.,.9,crest))));
    // The solved height field already contains the openings and their lips.
    // Leave the skin pigment continuous across them, even in shadow.
    diffuseColor.rgb*=1.+.32*facet+.18*split+.045*glaze;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.61,.57,.5),(.062+.12*min(.85,diffuseColor.r))*fleck);
    // Just broaden the reflection inside an opening. Dimming it again in
    // whorlDull would turn small interruptions in a highlight into dots.
    whorlDull=clamp(whorlDull-.54*glaze-.94*facet,0.,1.);
    roughnessFactor=clamp(roughnessFactor+printFinish*mix(.042,.025,grown)-.22*facet+.024*pore+.06*split-.082*glaze+.052*(.5-crest)+fade*.14*grain+.115*whorlDull+.044*macroPad,.05,1.);
    // Ridged skin has no other fine relief. Pores or noise in the mesh's
    // own normal map would cut every ridge highlight into dashes, so ease
    // that detail out wherever the ridges themselves are drawn.
    normal=normalize(mix(normal,nonPerturbedNormal,ridgeSmooth*fade));
    vec3 bx=cross(dy,normal),by=cross(normal,dx);
    float det=dot(dx,bx);
    if(abs(det)>1.e-16){
      vec3 bare=normal;
      roughnessFactor=max(roughnessFactor+padCloseUp*(.007-.218*glint),min(.22,roughnessFactor));
      climb*=1.-.075*padCloseUp;
      tipGrazing*=padFinish;
      roughnessFactor=min(1.,roughnessFactor+.065*tipGrazing);
      normal=normalize(normal-ridgeMM*vRidgeScale*(1.-.9*tipGrazing)*(climb.x*bx+climb.y*by)/det);
      // Seen edge on, relief can turn a normal away from the viewer, and
      // the highlight there blows up into sparks. Turn it back.
      vec3 eye=normalize(vViewPosition);
      normal=normalize(normal+eye*max(0.,.08-dot(normal,eye)));
      // Kept for the diffuse light, which sees less of the ridges; see whorlDiffuse.
      whorlRidgeDelta=normal-bare;
    }
  }
}`

// Declared ahead of main. One palm grid cell gives the crest height, 0 to 1,
// and its gradient per cell. Near a ridge ending the four nearest cells are
// blended so the ridge tapers. See findTrouble in pads.js.
const declarations=`
#define RIDGE_SPAN ${span.toFixed(4)}
uniform sampler2D ridgeAtlas,ridgeCells;
uniform highp sampler2D ridgePalm;
uniform float ridgeMM,ridgeScale,ridgeFinish,ridgeSmooth;
uniform vec3 ridgePalmBox;
uniform vec4 ridgePalmX,ridgePalmY;
vec2 whorlPalmAt(){vec4 p=vec4(vSkinRest,1.);return vec2(dot(ridgePalmX,p),dot(ridgePalmY,p));}
uniform vec4 ridgeRest;
uniform float ridgeEase,ridgeGrowth;
uniform vec3 ridgeTaper;
uniform highp sampler2D ridgeEndAt,ridgeEnds;
// Light enters skin and spreads under it, red furthest, for about a
// millimetre before it leaves: more than a ridge is wide. So the diffuse
// light sees the ridges only faintly and their furrows fill with warm
// light, while the gloss on top still follows every ridge. whorlDiffuse
// swaps the direct diffuse light for one lit by the normal with part of
// the ridges taken back out, per channel. Relief from other layers stays.
uniform float ridgeScatter,ridgeThick,ridgeTall,ridgeBold;
#define WHORL_RIDGE_DELTA 1
vec3 whorlRidgeDelta;
vec3 whorlDiffuse(vec3 irradiance,float dotNL,vec3 n,vec3 l,vec3 color){
  if(ridgeScatter<=0.||dot(whorlRidgeDelta,whorlRidgeDelta)<1.e-12)return irradiance;
  vec3 s=ridgeScatter*vec3(.85,.6,.45);
  vec3 nl=vec3(dot(normalize(n-s.r*whorlRidgeDelta),l),dot(normalize(n-s.g*whorlRidgeDelta),l),dot(normalize(n-s.b*whorlRidgeDelta),l));
  return max(irradiance+(clamp(nl,0.,1.)-dotNL)*color,0.);
}
const float ridgePalmHeight=.043;
uniform vec2 ridgeDigits;
// Smooth bumps, -1 to 1, one to a cell of p, and which way they climb.
vec3 whorlLump(vec2 p){
  ivec2 c=ivec2(floor(p));vec2 f=p-vec2(c),w=f*f*(3.-2.*f),d=6.*f*(1.-f);
  float a=texelFetch(ridgeCells,c&511,0).a,b=texelFetch(ridgeCells,(c+ivec2(1,0))&511,0).a,e=texelFetch(ridgeCells,(c+ivec2(0,1))&511,0).a,g=texelFetch(ridgeCells,(c+1)&511,0).a,k=a-b-e+g;
  return vec3(2.*(a+(b-a)*w.x+(e-a)*w.y+k*w.x*w.y)-1.,2.*d*vec2(b-a+k*w.y,e-a+k*w.x));
}
// How steep a ridge is at this height, against a plain wave: seen from near its foot is a little steeper than its top.
float whorlFlat(float height,float close){return mix(1.,mix(1.3,.86,smoothstep(.15,.8,height)),close);}
// How worn the ridges are, 0 to 1, from the fold they cross and how much of
// their chart covers this skin; and how much of a ridge still stands there.
float whorlWorn(float folded,float cover,float uneven){
  float bare=1.-clamp(cover,0.,1.);
  bare=clamp(bare+smoothstep(0.,.3,bare)*.8*uneven,0.,1.);
  return 1.-(1.-folded)*(1.-max(bare,smoothstep(.12,0.,cover)));
}
float whorlStand(float worn,float crest){
  float wear=1.15*worn-.15;
  return (1.-smoothstep(.35,1.,worn))*smoothstep(wear-.12,wear+.12,crest);
}
vec3 ridgePalmCell(ivec2 c,vec2 f){
  vec4 q=texelFetch(ridgePalm,c,0);
  float phase=q.x+f.y*q.z+(q.y+f.y*q.w)*f.x;
  // The same crest shaping as the digit tiles: broad tops, narrow furrows.
  float c0=.5+.5*cos(phase),steep=1.+.37*(6.*c0*(1.-c0)-1.);
  return vec3(c0+.37*(c0*c0*(3.-2.*c0)-c0),-.5*steep*sin(phase)*vec2(q.y+f.y*q.w,q.z+q.w*f.x));
}
vec3 ridgePalmBlend(ivec2 c,vec2 f,ivec2 last){
  vec2 s=2.*abs(f-.5),w=.5*s*s*(3.-2.*s);
  ivec2 e=clamp(c+ivec2(f.x<.5?-1:1,f.y<.5?-1:1),ivec2(0),last)-c;
  vec3 a=ridgePalmCell(c,f),b=ridgePalmCell(c+ivec2(e.x,0),f-vec2(e.x,0));
  vec3 d=ridgePalmCell(c+ivec2(0,e.y),f-vec2(0,e.y)),g=ridgePalmCell(c+e,f-vec2(e));
  vec3 r=mix(mix(a,b,w.x),mix(d,g,w.x),w.y);
  r.yz+=6.*s*(1.-s)*vec2(e)*vec2(mix(b.x-a.x,g.x-d.x,w.y),mix(d.x-a.x,g.x-b.x,w.x));
  return r;
}
// A height and its gradient, made lower and narrower by amp. See settle in
// pads.js.
vec3 ridgeThinned(vec3 h,float amp,vec2 dAmp){
  float x=max(h.x,1e-4),k=1.+1.5*(1.-amp),p=pow(x,k);
  return vec3(amp*p,amp*k*p/x*h.yz+dAmp*p*(1.-1.5*amp*log(x)));
}
// How far a ridge (amp) and the furrow of a fork (dip) stand near an ending,
// and how far the furrows round its tip close (lift), each with its
// gradient; and how much of the ending's own field to use.
struct RidgeEnd{vec3 amp,dip,lift;float w;};
vec3 ridgeSettle(vec3 h,RidgeEnd e){
  h=ridgeThinned(h,e.amp.x,e.amp.yz);
  h=vec3(1.-h.x-e.lift.x*(1.-h.x),-h.yz*(1.-e.lift.x)-e.lift.yz*(1.-h.x));
  h=ridgeThinned(h,e.dip.x,e.dip.yz);
  return vec3(1.-h.x,-h.yz);
}
// One ridge ending at palm cell point p, and in h the crest and gradient of
// its exact field. Same as endingAt in pads.js.
RidgeEnd ridgeEnding(vec2 p,int n,out vec3 h){
  vec4 t0=texelFetch(ridgeEnds,ivec2(0,n),0),t1=texelFetch(ridgeEnds,ivec2(1,n),0);
  float pitch=t0.w,eps=.15*pitch,phase=t0.x+dot(t0.yz,p),amp=1.,dip=1.,lift=0.,d=1e9;
  vec2 grad=t0.yz,gn=normalize(t0.yz),dAmp=vec2(0.),dDip=vec2(0.),dLift=vec2(0.);
  for(int i=0;i<2;i++){
    if(float(i)>=t1.z)break;
    vec4 q=texelFetch(ridgeEnds,ivec2(2+i,n),0);
    vec2 v=p-q.xy;
    float r2=dot(v,v);
    phase+=q.z*atan(v.y,v.x);
    grad+=q.z*vec2(-v.y,v.x)/(r2+eps*eps);
    d=min(d,sqrt(r2));
    // Along the ridge from its end, and across it, in ridge spacings.
    vec2 e=q.z*vec2(gn.y,-gn.x)/pitch,o=vec2(e.y,-e.x);
    float a=dot(v,e),b=dot(v,o),side=exp(-b*b/(.38*.38)),open=smoothstep(-.6,-.1,a);
    bool stops=q.w>.5;
    vec2 run=stops?vec2(-.4,2.1):vec2(-.2,.9);
    float x=clamp((a-run.x)/(run.y-run.x),0.,1.),y=clamp((a+.6)/.5,0.,1.),most=stops?1.:.5;
    float shut=1.-x*x*(3.-2.*x),cut=most*shut*open*side;
    vec2 dCut=most*side*((shut*12.*y*(1.-y)-open*6.*x*(1.-x)/(run.y-run.x))*e-shut*open*2.*b/(.38*.38)*o);
    if(stops){
      dAmp=dAmp*(1.-cut)-amp*dCut;amp*=1.-cut;
      float l=.25*exp(-b*b/(.42*.42)-(a-.1)*(a-.1)/.64);
      lift+=l;dLift-=l*2.*(b/(.42*.42)*o+(a-.1)/.64*e);
    }else{dDip=dDip*(1.-cut)-dip*dCut;dip*=1.-cut;}
  }
  float c0=.5+.5*cos(phase),steep=1.+.37*(6.*c0*(1.-c0)-1.);
  h=vec3(c0+.37*(c0*c0*(3.-2.*c0)-c0),-.5*steep*sin(phase)*grad);
  return RidgeEnd(vec3(amp,dAmp),vec3(dip,dDip),vec3(lift,dLift),1.-smoothstep(t1.x,t1.y,d));
}
// For other layers on this material (docs/layers.md). How folded the skin
// is at this fragment, 0 to 1. A layer raises it in main, ahead of the
// ridge block, and the ridges that cross the fold flatten: on a finger
// joint, a toe, the palm, anywhere the prints are drawn.
#define WHORL_VALLEY 1
float whorlValley=0.;
// What the ridge block found, for a layer that colours the skin after it:
// how folded the skin is here, 0 to 1, whichever layer folded it, and how
// high on a ridge, 0 in a furrow to 1 on a crest (.5 where there are none).
#define WHORL_FOLD 1
// whorlDull: how far the shine is broken up on a ridge seen from near.
#define WHORL_PRINT_COVER 1
float whorlFold=0.,whorlCrest=.5,whorlDull=0.,whorlPrintCover=0.;
// How much of the palm slot's relief
// is drawn at this fragment, 0 to 1: coverage times the fade
// with distance. Takes derivatives, so call it outside any branch.
#define WHORL_PALM_SHARE 1
float whorlPalmShare(){
  vec2 uv=whorlPalmAt(),size=vec2(textureSize(ridgeAtlas,0));
  float foot=max(length(dFdx(uv)*size),length(dFdy(uv)*size))/ridgeScale,tile=size.x/3.;
  vec2 chart=(uv*size-vec2(2.*tile,tile*8./7.))/tile;
  return vRidge.w<0.&&chart==clamp(chart,0.,1.)?-vRidge.w*(1.-smoothstep(3.,10.,foot)):0.;
}
`

const list=v=>v.isVector3?v.toArray():[...v]
const binds=new WeakMap()

// The learned landmark solver (the whorl-solve package), if it can be
// loaded here. A bare name is left for the runtime to resolve: Node and
// pages with an import map find it; elsewhere pass it as the solve option.
async function solver(){
  const name='whorl-solve'
  try{return (await import(/* @vite-ignore */ name)).solve}catch{return null}
}

// The slow work, off the main thread, on no more workers at once than the
// machine has cores to spare.
let busy=0;const waiting=[]
async function inWorker(job){
  while(busy>=Math.max(1,(globalThis.navigator?.hardwareConcurrency??4)-1))await new Promise(go=>waiting.push(go))
  const worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
  busy++
  try{
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=e=>reject(Error(e.message||'Could not load ridge worker'))
      worker.postMessage(job)
    })
  }finally{worker.terminate();busy--;waiting.shift()?.()}
}

// Bind once. Returns after the maps are grown; nothing runs per frame.
// With no landmarks and no recognised rig, the landmarks, the part and the
// side are solved from the mesh itself: pass whorl-solve's solve function
// as `solve`, or have the package where a bare import can find it.
export async function addRidges(mesh,{side,unitsPerMM=.001,landmarks,include,
  resolution=1,finish=.85,smooth=1,scatter=.6,thickness=2,height:stand=1.25,print,patterns,ridgeSpacing,printSeed,palmLayer=null,part,solve,flow,rings=0,shape='flat'}={},onFit){
  const {geometry:g,material:m}=mesh
  // A print ID fills in whatever was not given outright.
  const named=print==null?{}:parsePrint(print)
  patterns??=named.patterns;ridgeSpacing??=named.ridgeSpacing??1;printSeed??=named.printSeed??0
  if(!g?.attributes.position||!m?.isMeshStandardMaterial||g.hasAttribute('ridgeChart')||g.hasAttribute('ridgeCoverage')||
    side!=null&&!['left','right'].includes(side)||![1,2].includes(resolution)||!Number.isFinite(finish)||finish<0||finish>1||!Number.isFinite(smooth)||smooth<0||smooth>1||!Number.isFinite(scatter)||scatter<0||scatter>1)
    throw Error('Use an unbound Three.js mesh, Standard or Physical material and valid settings')
  if(!(thickness>=0&&thickness<=3))throw RangeError('thickness must be 0 to 3')
  if(!(stand>=0&&stand<=1.5))throw RangeError('height must be 0 to 1.5')
  if(rings&&!(rings>=3&&rings<=14))throw RangeError('rings must be 3 to 14, or 0 for ridges as they grow')
  if(shape!=='flat'&&shape!=='rounded')throw RangeError("ridges.shape must be 'flat' or 'rounded'")
  const tall={value:stand}
  readLayer(palmLayer,8)
  if(!g.attributes.normal)g.computeVertexNormals()
  let marks=null,solved=null
  if(landmarks)marks=landmarks.tips?fromTips(landmarks,side??'right'):landmarks.fingers?landmarks:
    landmarks.toes?footLandmarks(g,{...landmarks,include,unitsPerMM}):detectHand(g,side??'right',{...landmarks,include})
  else{
    // A rig's own joints are exact. Without one the solver finds them.
    let unnamed=null
    if(mesh.skeleton)try{marks=rigLandmarks(mesh,side??'right')}catch(e){unnamed=e}
    // A rig whose bone names say no side cannot tell a left hand from a
    // right one; the solver can, when it is there and no side was given.
    if(marks&&!marks.sided&&side==null){
      solve??=await solver()
      if(solve){
        solved=await solve(g,{unitsPerMM,include})
        side=solved.side;part??=solved.part
        marks=rigLandmarks(mesh,side)
      }
    }
    if(!marks){
      solve??=await solver()
      if(solve){
        solved=await solve(g,{unitsPerMM,include})
        const at=p=>new Vector3(...p),L=solved.landmarks
        marks={wrist:at(L.wrist),normal:at(L.normal),fingers:L.fingers.map(f=>f.map(at))}
        side??=solved.side;part??=solved.part
      }else if(unnamed)throw unnamed
      else marks=detectHand(g,side??'right',{include})
    }
  }
  side??='right'
  // Hand or foot: read it from the landmarks unless the caller says.
  part??=partFor(marks)
  const easy=PARTS[part]?.rest,sink=PARTS[part]?.taper,growth={value:1}
  const {samples,links,tips,rims,slopes,skin,profile,digits,frame,ends:pads}=fitHand(g,marks,unitsPerMM,include,part)
  // A named spacing becomes a number here, so the print ID records it.
  ridgeSpacing=spacingFor(ridgeSpacing,Math.sqrt(profile.width*profile.palm))
  // How many ridges start and stop on the way, and how much they wander, as a multiple of the usual.
  if(flow){
    const {ends=1,wander=1,coreDensity}=flow
    if(!(ends>=0&&ends<=2&&wander>=0&&wander<=2))throw RangeError('flow.ends and flow.wander must be 0 to 2')
    if(coreDensity!==undefined&&!(Number.isFinite(coreDensity)&&coreDensity>=1&&coreDensity<=1.3))throw RangeError('flow.coreDensity must be 1 to 1.3')
    flow=coreDensity===undefined?{ends,wander}:{ends,wander,coreDensity}
  }
  Object.assign(profile,{patterns,ridgeSpacing,printSeed,flow,rings,shape})
  const tiles=digits.length>5?3:2
  // The rest-space fit is final here. Other layers can start their own
  // surface calculations without waiting for the prints to finish.
  const hand={part,side,unitsPerMM,palm:frame,pads,landmarks:{wrist:list(marks.wrist),normal:list(marks.normal),
    fingers:marks.fingers.map(f=>f.map(list)),secondThumb:!!marks.secondThumb},
    solved:solved?{confidence:solved.confidence}:null}
  onFit?.(hand)
  // Every digit at once, each in a worker of its own, then the hand put together.
  const grown=await Promise.all(digits.map(d=>inWorker({side,profile,digits:[d],resolution,rows:tiles,alone:true})))
  const result=await inWorker({side,profile,digits,resolution,palmLayer,grown})
  if(g.hasAttribute('ridgeChart')||mesh.geometry!==g||mesh.material!==m)throw Error('Mesh changed during fit')
  const {packed,palm,width,height,info}=result
  const atlas=map(packed,width,height),cells=microMap()
  const palmMap=new DataTexture(palm.data,palm.width,palm.height,RGBAFormat,FloatType)
  palmMap.minFilter=palmMap.magFilter=NearestFilter
  palmMap.needsUpdate=true
  const endAt=new DataTexture(palm.endAt,palm.width,palm.height,RGBAFormat,FloatType)
  const ends=new DataTexture(palm.ends,4,palm.ends.length/16,RGBAFormat,FloatType)
  for(const t of [endAt,ends]){t.minFilter=t.magFilter=NearestFilter;t.needsUpdate=true}
  const chart=new BufferAttribute(new Float32Array(g.attributes.position.count*4),4)
  const coverage=new BufferAttribute(new Float32Array(chart.count*4),4)
  const rest=g.attributes.position,rows=digits.length>5?3:2
  for(let i=0;i<chart.count;i++)coverage.setXYZW(i,rest.getX(i),rest.getY(i),rest.getZ(i),0)
  for(const [i,,,,weight] of skin)coverage.setW(i,weight)
  for(const [i,id,u,v] of rims)place(chart,i,id,u,v,rows)
  // How much print, below zero for the palm's.
  for(const [i,id,,,w] of samples)chart.setW(i,id===5?-w:w)
  // Z: how much of the palm's print runs under a finger's own. X and Y: how
  // the skin leans away from the palm, or near a fingertip's end the flat
  // coordinates centred there, where no palm print reaches.
  const link=new BufferAttribute(new Float32Array(chart.count*3),3)
  for(const [i,x,y] of slopes)link.setXYZ(i,x,y,0)
  for(const [i,x,y] of tips)link.setXYZ(i,x,y,0)
  for(const [i,,,w] of links)link.setZ(i,w)
  // The palm chart is flat, so any point's place on it is a plain sum.
  const flat=(axis,scale,by,at)=>{const a=new Vector3(...axis);return new Vector4(...a.clone().multiplyScalar(scale/unitsPerMM).toArray(),at-scale*(a.dot(new Vector3(...frame.wrist))/unitsPerMM+by))}
  const palmX=flat(frame.across,.01/frame.width/3,frame.offset,2.5/3),palmY=flat(frame.forward,.01/frame.length*.875/rows,0,(1+.1*.875)/rows)
  g.setAttribute('ridgeLink',link);g.setAttribute('ridgeChart',chart);g.setAttribute('ridgeCoverage',coverage)
  // Three.js keeps one program, and the uniforms compiled with it, per
  // key on each material. Count binds so a second bind on the same
  // material never inherits the first one's disposed textures, and read
  // the host's key when asked so its later changes still show through.
  const prev=m.onBeforeCompile,key=m.customProgramCacheKey
  const turn=(binds.get(m)??0)+1
  binds.set(m,turn)
  const cache=()=>key.call(m)+'/whorl-11/'+turn
  function hook(shader,renderer){
    prev.call(this,shader,renderer)
    Object.assign(shader.uniforms,{ridgeAtlas:{value:atlas},ridgeCells:{value:cells},ridgePalm:{value:palmMap},ridgeEndAt:{value:endAt},ridgeEnds:{value:ends},
      ridgeMM:{value:unitsPerMM},ridgeScale:{value:resolution},ridgeFinish:{value:finish},ridgeSmooth:{value:smooth},ridgeScatter:{value:scatter},ridgeThick:{value:thickness},ridgeTall:tall,ridgeBold:{value:rings?info.reduce((s,i)=>s+i.pitch,0)/info.length/OF_LIFE:0},ridgePalmBox:{value:new Vector3(...palm.box)},
      ridgeRest:{value:easy?new Vector4(easy.at[0],easy.at[1],1/easy.size[0],1/easy.size[1]):new Vector4(0,0,1,1)},ridgeEase:{value:easy?easy.ease:0},
      ridgeTaper:{value:sink?new Vector3(sink.from,sink.to,sink.keep):new Vector3(-100,-200,1)},ridgeGrowth:growth,ridgePalmX:{value:palmX},ridgePalmY:{value:palmY},
      ridgeDigits:{value:new Vector2(...PARTS[part].region.digits.slice(1))}})
    // A rigged file often keeps its scale in the skeleton and not in the mesh, so ask the skin itself how large it is drawn.
    const vary='varying vec3 vSkinRest,vRidgeLink; varying vec4 vRidge; varying vec2 vRidgeSlot; varying float vRidgeCoverage,vRidgeScale,vRidgeDigit;\n'
    shader.vertexShader=vary+'attribute vec4 ridgeChart,ridgeCoverage; attribute vec3 ridgeLink;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvSkinRest=ridgeCoverage.xyz;vRidge=vec4(ridgeChart.xy,abs(ridgeChart.w),ridgeChart.w);vRidgeLink=vec3(ridgeLink.xy,ridgeLink.z+max(0.,-ridgeChart.w));vRidgeDigit=max(0.,ridgeChart.w);vRidgeSlot=vec2(ridgeChart.z,ridgeChart.z*ridgeChart.z);vRidgeCoverage=ridgeCoverage.w;\n#ifdef USE_SKINNING\n{mat3 s_=mat3(modelMatrix*skinMatrix);vRidgeScale=max(length(s_[0]),max(length(s_[1]),length(s_[2])));}\n#else\nvRidgeScale=length(modelMatrix[0].xyz);\n#endif\n')
    // The direct diffuse term, inlined so its light can see less of the
    // ridges. A host that inlined it already keeps its own changes.
    let text=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',ShaderChunk.lights_physical_pars_fragment)
    // What the light is multiplied by differs between Three.js versions (a
    // rougher diffuse since r187), so only the light itself is replaced.
    const diffuse='reflectedLight.directDiffuse += irradiance * '
    if(text.split(diffuse).length===2)text=text.replace(diffuse,
      'reflectedLight.directDiffuse += whorlDiffuse( irradiance, dotNL, geometryNormal, directLight.direction, directLight.color ) * ')
    shader.fragmentShader=vary+declarations+
      (text.includes('#include <lights_physical_fragment>')?
        text.replace('#include <lights_physical_fragment>',fragment+'\n#include <lights_physical_fragment>'):
        text.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+fragment))
  }
  m.onBeforeCompile=hook;m.customProgramCacheKey=cache;m.needsUpdate=true
  let disposed=false
  function dispose(){
    if(disposed)return
    disposed=true
    m.removeEventListener('dispose',dispose)
    if(m.onBeforeCompile===hook)m.onBeforeCompile=prev
    if(m.customProgramCacheKey===cache)m.customProgramCacheKey=key
    if(g.attributes.ridgeChart===chart){g.deleteAttribute('ridgeChart');g.deleteAttribute('ridgeLink');g.deleteAttribute('ridgeCoverage')}
    atlas.dispose();cells.dispose();palmMap.dispose();endAt.dispose();ends.dispose();m.needsUpdate=true
  }
  m.addEventListener('dispose',dispose)
  // Replace the palm relief in place. Pass null to clear it. No regrow.
  function setPalmLayer(layer){
    if(disposed)throw Error('Ridges were disposed')
    packPalm(packed,width,layer)
    atlas.needsUpdate=true
  }
  return {contract:6,
    // How far the ridges have grown, 0 bare skin to 1 whole. Set it each
    // frame to show them rising; nothing is rebuilt.
    get growth(){return growth.value},
    set growth(v){if(!(v>=0&&v<=1))throw RangeError('growth must be between zero and one');growth.value=v},
    // How far the ridges stand out: 0 leaves none, and the palm lines stay.
    get height(){return tall.value},
    set height(v){if(!(v>=0&&v<=1.5))throw RangeError('height must be 0 to 1.5');tall.value=v},
    print:printId({printSeed,ridgeSpacing,patterns}),info,hand,palm:{size:palmTile(width).tile,x:[-50,50],y:[-10,90]},setPalmLayer,dispose}
}
