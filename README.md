# Whorl

Fingerprints, creases, skin and nails for any 3D hand. One call in Three.js. No textures, no UVs.

[![Two fingers with a white line down the middle: smooth on the left without Whorl, fingerprints and creases on the right with it](images/split.jpg)](https://whorl.britonbaker.com)

**[Try it in your browser](https://whorl.britonbaker.com)** · [One-file example](example/index.html) · [Options](#what-it-adds)

```
npm install whorl-three
```

```js
import {addWhorl} from 'whorl-three'

const whorl = await addWhorl(character)   // a loaded, rigged character
```

Or paste this to your coding agent:

> Add realistic skin detail to my character's hands with Whorl. Follow https://whorl.britonbaker.com/agents.md

That finds both hands by their bones, even when the whole body is one
mesh. Each character gets prints of its own, the same ones every time it loads.
`whorl.dispose()` puts everything back.

## What it adds

- **Ridges.** A different print on every finger, running on down into the palm.
- **Creases.** Palm lines, finger folds and knuckles. The ridges thin out beside them. Nails that are separate pieces of the mesh are looked for and get none ([how](docs/creases.md#nails-that-are-separate-pieces)).
- **Skin.** Pores, fine lines, folds over the knuckles and uneven shine on the back of the hand. Set age, dryness, freckles and more.
- **Nails.** A pink bed, a half moon, a cuticle and a pale edge, on a mesh that has none or on the ones it came with. Natural, buffed or painted. Skipped when your model has a skin texture.
- **Palm color.** Palms are paler than the backs of hands, and the darker the skin, the bigger the difference. Skipped when your model has a skin texture.

```js
import {addWhorl, printFor} from 'whorl-three'

await addWhorl(character, {print: 'W-7K3FQ2M9'})    // a person, by ID (whorl.print says which)
await addWhorl(character, {print: printFor('ana')}) // or by name: a player, an extra in a crowd
await addWhorl(character, {side: 'right'})          // one hand
await addWhorl(character, {style: 'stylized'})      // a faint, wide print and soft folds, for drawn characters
await addWhorl(character, {style: 'studio'})          // softer highlights, fine palm branches and warmer finger pads
await addWhorl(character, {age: 78, skin: {freckles: .3}}) // in years: skin, ridges and folds together
await addWhorl(character, {ridges: false})          // leave a layer out: here, palm lines and no prints
await addWhorl(character, {ridges: {resolution: 2}}) // close-ups
whorl.growth = t                                     // 0 bare to 1 whole, to show them grow
whorl.update()                                       // after posing: folds deepen as the hand closes. Pass seconds to ease them
whorl.hands[0].skin.dryness = .6                     // most skin settings change at once
whorl.hands[0].nails.polish('#8c1c2e')               // paint them; null takes it off
whorl.hands[0].aim(camera, 'index')                  // look straight at a fingertip, or 'palm', or 'back'
whorl.notes                                          // anything left out, and why
```

A mesh with no bones works too, given six points:

```js
await addWhorl(handMesh, {landmarks: {
  wrist: [x, y, z],
  tips: [thumb, index, middle, ring, little],   // three to eight digits
  normal: [x, y, z],                            // out of the palm
  space: 'world'                                // leave out if they are in the mesh's own space
}})
```

## Pick what fits

| You are making | Do this |
|---|---|
| Close-ups | `addWhorl(character, {ridges: {resolution: 2}})` |
| A game, or a character on a page | Add `await whorl.bake(renderer)`. The hands cost about a fifth as much to draw |
| A crowd | `await whorl.bake(renderer, {size: 512})`, then clone |
| Something outside Three.js, or with `WebGPURenderer` | Bake, then save a GLB |
| Drawn characters | `addWhorl(character, {style: 'stylized'})` |

Baking turns the hands into ordinary meshes with ordinary textures. It makes
the UVs itself.

```js
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'

await whorl.bake(renderer, {size: 4096})
const glb = await new GLTFExporter().parseAsync(character, {binary: true})
```

[More on baking](docs/bake.md)

### The Studio finish

Use `style: 'studio'` on a hand with a smooth palm to get the finish shown in the [film editor](https://whorl.britonbaker.com/studio/). It works with the same print IDs and layer switches. The default style is still `'real'`. The shape, pose, lighting and camera come from your scene.

```js
const surface = await addWhorl(character, {
  style: 'studio', print: 'W-0032', creases: { palmDepth: .25 }
})
```

`palmDepth` controls the relief of generated palm lines independently of finger folds. It accepts 0 to 2. Whorl leaves a supplied crease map or a detected carved palm in place. For the [parametric SDF hand](https://www.npmjs.com/package/whorl-hand), use `createStudioHand` from `whorl-hand/studio` to fit the nails and solve the matching shape as well.

## What it costs

On an RTX 3080 Ti at 1080p, all five layers together add about 0.5 ms a frame
with a whole hand in view and 0.7 ms with a palm filling the screen. Baked,
they add less than 0.1 ms.

It all grows once, when you call `addWhorl`. The prints and the skin grow in
workers, in one to three seconds. Laying the folds, the color and the nails on
then holds the page for about a second, so call it before the hand is seen.

Each hand has eight textures of its own: 24 MB of graphics memory, or 71 MB
with `ridges: {resolution: 2}`. If your material leaves no room for them, the
skin is left off, or all of Whorl, and `whorl.notes` says so.

## How a print is grown

Pick a loop, whorl or arch, and that sets which way the skin runs at every
point. Fill it with noise. Then let each point nudge its neighbors, over and
over, until stripes line up along the flow. Where stripes can't agree, a ridge
ends or splits, as on real skin.

## Good to know

- Three.js 0.181.2 to 0.188 with `WebGLRenderer`, and a standard, physical or toon material. Toon characters get the stylized look unless you ask for `style: 'real'`. `WebGPURenderer` can only draw hands that were [baked](docs/bake.md) first.
- Fingers need bones: two or three per finger, a thumb and at least two fingers. Names from Mixamo, VRM, Rigify, Epic, Unity, 3ds Max Biped, Source, Daz, Character Creator, MakeHuman, SMPL-X and WebXR are read (most of these were tried by renaming the bones of one character). Without bones, use `landmarks`.
- What an age looks like is set by eye, not measured.
- It is shading. The outline of the hand does not change, and it does not draw dirt, calluses or hair. A nail does not stick out past its fingertip.
- Phones have not been tested.
- Every print is made up. There is no way to load a real one, and please don't use Whorl to pass for someone or to get past a scanner.
- A new version can change what an ID looks like. Fix the version if a character's prints must stay the same.
- The [palm color model](docs/tone.md) estimates a starting point from the back of the hand. Real palms vary. Pass `palm: '#...'` to choose your own.

Tried on the Mixamo characters that come with the Three.js examples,
[GNM Body](https://github.com/google/GNM) by Google,
[Humanoit](https://github.com/azakhary/humanoit), and Blender's CC0
[human base meshes](https://www.blender.org/download/demo-files/) once rigged.

More: [ridges](docs/ridges.md), [creases](docs/creases.md), [skin](docs/skin.md), [color](docs/tone.md), [nails](docs/nails.md), [baking](docs/bake.md), [adding a layer of your own](docs/layers.md).

```
npm install && npm test
```

Made by Briton Baker, a designer, with help from AI agents.

MIT. Whorl began inside a fork of Humanoit, whose copyright line the license carries.
