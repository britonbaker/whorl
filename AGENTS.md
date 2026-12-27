# Add Whorl to a character's hands

Instructions for a coding agent. Whorl adds fingerprints, creases, fine skin,
nails and palm color to hands in Three.js. One package, one call.

## 1. Check

- Three.js 0.181.2 to 0.188, drawn with `WebGLRenderer`. `WebGPURenderer` can only draw hands that were baked first (`docs/bake.md`).
- The hands use `MeshStandardMaterial`, `MeshPhysicalMaterial` or `MeshToonMaterial`, one material per mesh. Convert them if not. Custom shaders, such as VRM's MToon, are not supported.

## 2. Install

```
npm install whorl-three
```

## 3. Call it once, after the model has loaded

```js
import {addWhorl} from 'whorl-three'

const whorl = await addWhorl(gltf.scene)
console.log(whorl.print, whorl.notes)   // notes: plain sentences about anything left out, and why
```

It finds both hands by their bones, works out the units, and lifts each hand
out of a one-mesh body into its own skinned mesh on the same skeleton.
Animations keep working. The promise resolves when the hands are ready, after
one to three seconds in workers, so do not hold the first frame for it. A
browser without a graphics card, as in many test runs, can take 15 seconds or
more: wait for the promise (set a flag after it), not for a fixed time. If
something is wrong the promise rejects, so in a test also listen for
`pageerror`, or you will wait for a flag that never comes.

A wrong or misplaced option is an error that says what to write instead. Read
the message before you change anything else.

**No bones?** Pass the hand mesh and points on it. Leave `side` out: it is
worked out from the points.

```js
await addWhorl(handMesh, {landmarks: {
  space: 'world',                                // points as they are in the scene; leave out for the mesh's own space
  wrist: [x, y, z],                              // middle of the wrist
  tips: [thumb, index, middle, ring, little],    // fingertips, in this order
  normal: [x, y, z]                              // straight out of the palm
}})
```

To find the points, render the model from the palm side, look at the picture,
and turn the pixel over the wrist and over each fingertip into a point:

```js
raycaster.setFromCamera(new THREE.Vector2(2 * x / width - 1, 1 - 2 * y / height), camera)
const {point, face} = raycaster.intersectObject(handMesh)[0]   // point: in the scene, so use space: 'world'
```

Then `aim` at every finger in turn (step 7) and look: each needs one whole
print, and the thumb must be the thumb. Do not guess the points from the
vertices.

For `normal`, take the direction from the palm to that camera. Points that do
not belong to one hand are an error. Fingertips that sit short of the end of a
finger are moved there, and `whorl.notes` says how far (`exact: true` in
`landmarks` keeps them). An arm on the same mesh is fine. The size of the hand
and which hand it is are worked out: do not pass `unitsPerMM` or `side`.

## 4. Whose hands

```js
await addWhorl(character, {age: 78, skin: {dryness: .8, freckles: .2}})  // an old gardener
await addWhorl(character, {age: 8})                                      // a child
await addWhorl(character, {print: printFor('player-42')})                // prints of their own, the same on every load
```

`age` is in years and sets the skin, the ridges and the folds together. Under
16 the ridges are also closer together, down to .7 of the adult spacing at 5.
Anything you give a layer wins over it. Clones of one model share a print
unless each has a `name` or a `print`. Whorl does not change the shape of the
hand, and does not draw dirt, calluses or hair.

## 5. When the pose changes

```js
whorl.update()               // once, after posing a hand that then stays still
whorl.update(deltaSeconds)   // every frame, after `mixer.update`, on a moving hand: folds ease in and out
```

This deepens the folds as the hand closes, and draws the skin tight over bent
joints. Prints and skin follow the bones without it, so leave it out if nothing
moves.

## 6. Cheaper, or out of Three.js

Skip this for a character seen up close, or one whose settings change. Else:

```js
await whorl.bake(renderer)                 // game or page: about a fifth of the cost
await whorl.bake(renderer, {size: 512})    // crowds: then clone the character
```

`renderer` is the `WebGLRenderer` you draw with. Baking puts everything into
ordinary textures, so `GLTFExporter` can save the character for Blender or a
game engine, and folds no longer deepen with the pose. `undo()` on what it
returns brings the live hands back. Sizes and limits: `docs/bake.md`.

## 7. Check your work

Let Whorl place the camera. Do not work out finger positions from bones.

```js
const hand = whorl.hands.find(h => h.side === 'right')
hand.aim(camera, 'index')                 // straight at the pad of the index finger, 24 mm across the view
hand.aim(camera, 'palm')                  // the whole hand; 'back' for the other side
hand.aim(camera, 'back', {width: 60})     // 60 mm of skin across the view
hand.at('index')                          // {position, normal, up, mm} in the scene, as posed now
```

Names: `thumb`, `index`, `middle`, `ring`, `little`, `palm`, `back`. `mm` is
how long one millimeter of the hand is in the scene. Call `aim` every frame,
after the animation has been updated, to follow a moving hand, and turn off
anything else that moves the camera, such as OrbitControls. Other parts of the
body can still pass in front. In a fist the pads face the palm, so open the
hand first.

Ridges need a light from the side, or a close-up is dark or flat:

```js
const light = new THREE.DirectionalLight(0xffffff, 3)
scene.add(light, light.target)
const a = hand.aim(camera, 'index')
light.position.copy(a.position).addScaledVector(a.normal, 300 * a.mm).addScaledVector(a.up, 300 * a.mm)
light.target.position.copy(a.position)
```

To go back to a wide view, `const wide = camera.clone()` before the first
`aim`, then `camera.copy(wide, false)`, `camera.updateProjectionMatrix()` and turn
the controls on again. `aim` changes `camera.up` and `camera.near` as well as
the position, so moving the camera back is not enough.

Then check:

- On `index`, about 50 ridges from top to bottom of the view, curving around a loop, whorl or arch. More on a child, about 30 on `stylized`.
- On `palm`, palm lines and a fold at each finger joint. Ridges are too fine to see from here, and fade out on purpose.
- `whorl.notes` is empty, or says something you meant.

## Options

| Option | |
| --- | --- |
| `age` | years, 1 to 120 |
| `print` | an ID like `'W-7K3FQ2M9'`, a whole number, or `printFor(name)` |
| `style` | `'real'`, `'studio'` for the film finish on smooth palms (set `creases.palmDepth` from 0 to 2 for separate palm relief), or `'stylized'` for fewer, bolder ridges and no pores. Stylized is the default on `MeshToonMaterial` |
| `side` | `'left'` or `'right'`, for one hand only |
| `color`, `palm` | color of the back of the hand, and of the palm |
| `landmarks` | for a mesh without bones |
| `include` | `i => boolean`, to keep Whorl to some of the mesh's vertices |
| `unitsPerMM` | mesh units in a millimeter. Worked out unless you say |
| `skin` | `{preset}`: `'closeup'`, `'character'`, `'crowd'` or `'cartoon'`. Then `{age, shine, redness, glow}`, each 0 to 1, and `{depth}` 0 to 2. More in [docs/skin.md](docs/skin.md) |
| `ridges` | `{height}` 0 to 1.5, `{ridgeSpacing}` .7 to 2.5, `{patterns: ['whorl','loop','arch','reverse','loop']}` thumb first, `{resolution: 2}` for close-ups |
| `creases` | `{depth}`, `{fine}`, each 0 to 2. The usual depth is .19 |
| `nails` | `{polish: '#8c1c2e'}`, `{shine}` 0 dull, 1 natural, 2 buffed. Left off when the material has a color texture; `true` draws them anyway. More in [docs/nails.md](docs/nails.md) |
| `tone` | palm color: `{contrast}` 0 to 2. Left off when the material has a color texture; `true` puts it on anyway |

- Leave a layer out with `false`. `{ridges: false}` is a hand with palm lines and no prints.
- Skin and ridge height can change later: `hand.skin.age = .8` (0 to 1 here, not years), `hand.ridges.height = .5`.
- Nails too: `hand.nails.polish('#8c1c2e')`, `hand.nails.polish(null)`, `hand.nails.shine = 2`.
- Show it growing: set `whorl.growth` from 0 to 1 over a few seconds.
- Remove: `whorl.dispose()`. It puts back the mesh, material and geometry you had.

## If it does not work

- **No hands found:** the message lists the bone names it saw. Use `landmarks`.
- **A layer is missing:** read `whorl.notes`, after the first frame has been drawn. A material with many texture maps can leave a graphics card no room.
- **Prints on the back of the hand:** `normal` points the wrong way.
- **GLTFLoader changes bone names:** `mixamorig:RightHand` becomes `mixamorigRightHand`. Whorl reads either.
- **Crease lines across a nail, or none on a flat piece at a fingertip:** a nail that is a separate piece of the mesh is found by where it lies and its shape, and gets no creases. `whorl.hands[0].creases.plates` lists what was taken. `creases: {plates: false}` stops the search. On a hand that is a mesh by itself, `creases: {plates: i => boolean}` names the nail's vertices instead. More in `docs/creases.md`.
- On the Three.js mannequin, Xbot.glb, torn scraps on the right middle finger's last joint are the file's own: that joint is in it twice. Look at the left hand.
