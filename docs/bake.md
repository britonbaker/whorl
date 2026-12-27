# Baking

Whorl draws its detail live, in the material. Baking turns that into three
ordinary textures, so the hand becomes a plain mesh with a plain material.

```js
const whorl = await addWhorl(character)
const baked = await whorl.bake(renderer, {size: 2048})

baked.hands[0].maps          // {color, normal, orm}: orm is shadow, roughness and metal, as glTF packs them
baked.hands[0].pixelsPerMM   // how fine it came out
baked.undo()                 // the live hands again
```

It needs the `WebGLRenderer` you draw with. No UVs are needed: the hand is cut
along the sides of the fingers and laid flat in a worker. UVs the mesh already
had are kept, one set further on.

## Live or baked?

| | Live | Baked |
|---|---|---|
| Closest look | As close as you like | Until the texture runs out |
| Settings | Change any time | Fixed. `undo()`, change, bake again |
| Folds deepen as the hand closes | Yes, with `update()` | No. They stay as they were when baked |
| A frame with a palm filling 1080p, RTX 3080 Ti | 0.8 ms | 0.15 ms |
| Leaves Three.js | No | Yes, as a GLB |

Pose the hand and call `whorl.update()` before baking to choose how deep the
folds are. The rig still moves after baking. The pose probes pause for each
baked hand and resume when you call `baked.undo()`. If you use 0.7.1,
skip `whorl.update()` while baked, since the UV cut changes vertex indices.

## Size

A print's ridges are about half a millimeter apart.

| `size` | Pixels per mm, adult hand | For |
|---|---|---|
| 4096 | 16 | Fingertips up close |
| 2048 | 8 | A character's hands. Every ridge is there |
| 1024 | 4 | Hands at arm's length. Ridges only just show |
| 512 | 2 | Crowds: color, folds and knuckles, no ridges |

## Save a GLB

```js
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'

await whorl.bake(renderer, {size: 4096, small: true})
const glb = await new GLTFExporter().parseAsync(character, {binary: true})
```

`small: true` saves the relief as a JPEG instead of a PNG. The bones and the
skinning are kept. Animations are too, if you hand them to the exporter
(`animations: gltf.animations`).

## Good to know

- It takes 4 to 10 seconds, and the page goes on running meanwhile.
  It also works in a worker, with a `WebGLRenderer` on an `OffscreenCanvas`:
  that is how whorl.britonbaker.com hands a visitor's character back.
- Toon materials can't be baked: their shading isn't a texture.
- A see-through material keeps its opacity setting, but not see-through parts of its color texture.
- Each hand gets textures of its own. Bake one and clone it for a crowd.
- `dispose()` still puts everything back, baked or not.
