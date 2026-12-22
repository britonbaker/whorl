// Module hook for scripts/test-three.mjs: sends every import of three, from
// this package or from whorl-three, to the release installed on the side.
import {pathToFileURL} from 'node:url'
let from
export function initialize({dir}){from=pathToFileURL(dir+'/').href}
export function resolve(spec,context,next){
  if(spec==='three'||spec.startsWith('three/'))return next(spec,{...context,parentURL:from})
  return next(spec,context)
}
