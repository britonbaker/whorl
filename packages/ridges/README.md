# Whorl

Grows fingerprints and palm prints on Three.js hands. No textures, no UVs.

```
npm install whorl-three three
```

```js
import {addRidges} from 'whorl-three'

const whorl = await addRidges(handMesh, {side: 'right'})
```

That is the whole setup. Render as usual, and get close with a light from
the side. `whorl.dispose()` puts the mesh back as it was.

**You need** Three.js 0.181.2 to 0.188.0 with `WebGLRenderer`, a
`MeshStandardMaterial` or `MeshPhysicalMaterial`, and one geometry and one
material per hand. Skinned and morphing meshes work.

**Units.** Metres by default. For centimetres pass `unitsPerMM: 0.1`, for
millimetres `1`.

## Finding the fingers

A skinned hand with common bone names (Mixamo, Epic, Rigify, VRM) is read by
itself. For any other mesh, give six points in mesh-local space, in the rest
pose:

```js
await addRidges(handMesh, {side: 'left', landmarks: {
  wrist: [x, y, z],
  tips: [thumb, index, middle, ring, little],
  normal: [x, y, z]              // out of the palm
}})
```

If the hand is part of a body, say which vertices are its own with
`include: i => boolean`.

## Choosing the prints

```js
await addRidges(hand, {print: 'W-0421'})                                       // a person, by ID
await addRidges(hand, {patterns: ['whorl', 'loop', 'arch', 'reverse', 'loop']}) // by finger, thumb first
await addRidges(hand, {ridgeSpacing: 1.5})                                     // wider ridges
await addRidges(hand, {resolution: 2})                                         // for close-ups
```

The same ID gives the same person on any mesh, for a given version of Whorl.

## Showing them grow

```js
whorl.growth = t    // 0 bare skin, 1 whole
```

`whorl-three/trace` replays the solver on one finger, step by step.

## With creases

```js
import {addCreases} from 'whorl-creases'
const creases = addCreases(handMesh, {whorl})
```

## Good to know

- It is shading, like a normal map. The outline of the hand does not change.
- Prints are grown once, in a worker, in about one to three seconds. Nothing runs on the CPU per frame.
- Ridges fade out when a pixel covers more than one, so they do not shimmer from far away.
- `WebGPURenderer` is not supported. Mobile has not been tested.

Every option, the layer contract and the known limits are in
[docs/reference.md](docs/reference.md) and [docs/layers.md](docs/layers.md).

MIT. Whorl began inside [Humanoit](https://github.com/azakhary/humanoit), whose
copyright line the licence carries.
