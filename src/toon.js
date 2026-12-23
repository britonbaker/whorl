// MeshToonMaterial, for drawn characters. The layers are written against the
// standard material's shader. A toon shader has the same bones, so it is given
// the two things they look for before they bind, and tidied after.
const MARK='#include <lights_physical_fragment>',LIT='#include <lights_toon_fragment>'
export function toon(m){
  const wrap=(tag,edit)=>{
    const prev=m.onBeforeCompile,key=m.customProgramCacheKey,cache=()=>key.call(m)+tag
    function hook(s,r){prev.call(this,s,r);s.fragmentShader=edit(s.fragmentShader)}
    m.onBeforeCompile=hook;m.customProgramCacheKey=cache;m.needsUpdate=true
    return {dispose(){
      if(m.onBeforeCompile===hook)m.onBeforeCompile=prev
      if(m.customProgramCacheKey===cache)m.customProgramCacheKey=key
      m.needsUpdate=true
    }}
  }
  return {
    before:()=>wrap('/toon-in',t=>t.replace(LIT,'float roughnessFactor=1.;\n'+MARK+'\n'+LIT)),
    after:()=>wrap('/toon-out',t=>t.replace(MARK,'')),
    // Each layer asks for a standard material when it is called. Nothing is drawn while this says yes.
    as(bind){Object.defineProperty(m,'isMeshStandardMaterial',{value:true,configurable:true});try{return bind()}finally{delete m.isMeshStandardMaterial}}
  }
}
