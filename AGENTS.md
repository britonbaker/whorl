# Add Whorl to a character's hands

Instructions for a coding agent. Whorl adds fingerprints, creases, fine skin
and palm color to hands in Three.js. One package, one call.

## 1. Check

- Three.js 0.181.2 to 0.188, drawn with `WebGLRenderer`. `WebGPURenderer` is not supported.
- The hands use `MeshStandardMaterial`, `MeshPhysicalMaterial` or `MeshToonMaterial`, one material per mesh. Convert them if not. Custom shaders, such as VRM's MToon, are not supported.

## 2. Install

```
npm install whorl-three
```

## 3. Call it once, after the model has loaded

```js
import {addWhorl} from 'whorl-three'

const whorl = await addWhorl(gltf.scene)
```

It finds both hands by bone name (Mixamo, VRM, Rigify, Epic), works out the
units, and lifts each hand out of a one-mesh body into its own skinned mesh on
the same skeleton. Animations keep working. It takes one to three seconds, in a
worker, so do not block the first frame on it.

- If it says no hands were found or a joint is missing, the rig has other names or too few finger bones. Pass the hand mesh alone with points in its own rest space: `addWhorl(handMesh, {side: 'right', landmarks: {wrist, tips: [thumb, index, middle, ring, little], normal}})`. `normal` points out of the palm.
- If prints land on the back of the hand, `side` or `normal` is wrong.
- Each character gets its own prints, the same on every load; `whorl.print` is its ID. Copies of one model share them, so in a crowd name each one: `{print: printFor('player-42')}`, with `printFor` imported from `whorl-three`.

## 4. When the pose changes (optional)

```js
whorl.update(deltaSeconds)   // folds deepen as the hand closes
```

## 5. Check your work

Render a fingertip close enough to fill the view, with a light from the side.
Ridges should be about half a millimeter apart and follow the finger. They fade
out on purpose when a pixel covers more than one, so from across a room you
will see the creases and the palm color, not the ridges.

## Options people ask for

- Close-ups: `{ridges: {resolution: 2}}`. Four times the texture memory.
- Cartoon or low-detail character: `{style: 'stylized'}`. Fewer, bolder ridges, main folds only and drawn a little darker, no pores. The default for `MeshToonMaterial`.
- Skin: `{skin: {age, dryness, shine, pores, freckles, veins, redness, patches}}`, each 0 to 1, and `depth` 0 to 2. Change later on `whorl.hands[i].skin`. If a hand could not take skin, `skin.skipped` says why and the other layers stay.
- Leave a layer out: `{creases: false}`, `{skin: false}` or `{tone: false}`.
- Palm color of your own: `{palm: '#b98a72'}`. Color is skipped when the material has a texture; `{tone: true}` forces it.
- Patterns by finger, thumb first: `{ridges: {patterns: ['whorl','loop','arch','reverse','loop']}}`.
- Show them growing: set `whorl.growth` from 0 to 1 over a few seconds.
- Remove: `whorl.dispose()`.
