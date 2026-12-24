# Working with other skin layers

Whorl draws friction ridges: fingerprints and palm prints. It does not draw
creases, folds, hair or anything that moves. Those belong to other packages.
This page is the contract that lets such a package line up with Whorl
without either one importing the other's internals.

Contract version: **6**, also readable as `whorl.contract`. It covers three
things.

Version 2 differs from 1 in one way: Whorl no longer darkens or roughens
the skin inside a valley. A layer written for version 1 that divided
Whorl's tint back out must stop doing so when `whorl.contract >= 2`.

Version 3 adds, and changes nothing a version 2 layer relied on:

- `whorlPalmShare()` in the fragment shader (section 3), which tells a
  layer how much of its palm relief Whorl is drawing at each pixel.
- `whorl.palm.size`, the side of the palm tile in texels (560 at
  resolution 1, 1120 at resolution 2). Build a layer at this size and it
  is not resampled.
- Whorl's ridges now run past the palm chart, up the lower finger
  segments. The slot itself is unchanged: it still covers X -50 to 50 and
  Y -10 to 90 and nothing outside.

Version 4 adds `whorlValley` (section 3): a layer can flatten the ridges
at any pixel, on any part of the surface. Nothing else changed.

Version 6 adds `whorlRidgeDelta` (section 3): fine relief from a layer can
share the soft light Whorl gives its ridges. Nothing else changed.

Version 5 changes how ridges answer a fold, both `whorlValley` and a
`valley` in the palm slot. They no longer fade evenly and stop on a line.
They thin out: each ridge narrows and sinks as the value rises, and ends a
little earlier or later than its neighbours. See "Flattening ridges
anywhere" for the profile a layer should now ask with. No names changed.

1. A shared description of the fitted hand.
2. A slot for palm relief, which Whorl composites with its ridges.
3. Rules for two packages patching the same material.

A layer package must also work when Whorl is absent. Nothing here is
required to render a crease; it is what makes the two agree when both are on.

## 1. The shared hand

`addRidges` resolves to a handle. `handle.hand` is plain JSON-safe data:

```js
{
  side: 'right',              // or 'left'
  unitsPerMM: 0.001,          // mesh units per millimetre
  landmarks: {                // mesh-local, bind pose
    wrist: [x, y, z],
    normal: [x, y, z],        // unit, out of the palm
    fingers: [[base, pip, dip, tip?], ...],   // thumb first
    secondThumb: false
  },
  pads: [{                    // the end of each digit, thumb first
    digit: 0,                 // 0 thumb to 4 little finger
    dip: [x, y, z],           // its last joint, moved to the middle of the finger
    axis: [x, y, z],          // unit, the way it points
    outward: [x, y, z],       // unit, the way its pad looks; the nail looks the other way
    R: 1,                     // how thick it is next to a person's
    under: 0                  // points on the underside of a nail that is part of the mesh
  }, ...],
  part: 'hand',               // which entry of src/parts.js was fitted: 'hand' or 'foot'
  palm: {                     // the palm chart frame
    wrist: [x, y, z],         // mesh units
    across: [x, y, z],        // unit, index knuckle toward little knuckle
    forward: [x, y, z],       // unit, wrist toward the knuckle line
    normal: [x, y, z],        // unit, out of the palm
    width: 1.02,              // knuckle span / 60 mm
    length: 0.97,             // wrist to knuckle line / 75 mm
    offset: -3.1              // mm, knuckle midpoint across from the wrist
  }
}
```

A layer can get the same object without binding ridges:

```js
import {fitHand, fromTips, rigLandmarks, detectHand} from 'whorl-three'
```

`fitHand(geometry, landmarks, unitsPerMM)` returns `{frame, ...}`, where
`frame` is the `palm` object above.

### The palm chart

The chart is a canonical palm, 100 by 100 units, the same for both hands.

| Axis | Range | Meaning |
| --- | --- | --- |
| X | -50 to 50 | Across the hand. **Negative is the thumb side**, on both hands. |
| Y | -10 to 90 | Along the hand. 0 is the wrist, about 75 is the knuckle line. |
| Z | | Out of the palm, in the same scale as X. |

60 units of X span the index to little knuckles and 75 units of Y reach from
the wrist to the knuckle line, whatever the real size of the hand. So a path
drawn at (X, Y) lands on the same anatomy on every hand.

```js
import {palmCoords, palmPoint} from 'whorl-three'
palmCoords(hand, meshLocalPoint)   // -> [X, Y, Z]
palmPoint(hand, [X, Y, Z])         // -> Vector3, mesh-local
```

A texel (i, j) of an N by N field sits at
`X = 100 * (i + 0.5) / N - 50`, `Y = 100 * (j + 0.5) / N - 10`.
Row 0 is at the wrist.

## 2. The palm layer slot

A palm layer is relief drawn on the palm chart:

```js
const layer = {
  size: 512,                         // 8 to 4096, any value; resampled
  height: new Float32Array(512*512), // millimetres, negative is into the skin
  valley: new Float32Array(512*512)  // optional, 0 to 1
}
```

- **height** is real millimetres on the real hand, not chart units.
- **valley** marks where skin is folded in. Whorl flattens its ridges there
  (they fade to 8% at `valley` 0.66 and above) and does nothing else: no
  change of colour or roughness. A fold at rest is the same colour as the
  skin around it, and it looks darker only through its shape. A layer
  that wants more than that draws it through its own hook. Leave `valley`
  out for relief that the ridges run straight over.

Give it at bind time, or swap it later:

```js
const whorl = await addRidges(mesh, {palmLayer: layer})
whorl.setPalmLayer(otherLayer)   // synchronous, no regrow
whorl.setPalmLayer(null)         // plain ridges again
```

Whorl draws its palm ridges in the shader from a small phase grid, so the
palm tile of its atlas holds nothing but this layer. `setPalmLayer` repacks
that one tile on the main thread. It does not regrow ridges. It is meant for edits and one-off changes, not for every
frame: it re-uploads the whole atlas.

Guarantees, each covered by a test in `test/pack.test.mjs`:

- A layer changes only the palm tile. Digit tiles are byte-identical.
- Binding with a layer and setting the same layer later give identical maps.
- Clearing the layer restores the plain palm exactly.
- A layer never changes the palm ridge field itself, only how strongly it shows.

Limits in version 2:

- Slope is stored per texel and clips at 0.11 mm per texel. At resolution 1
  a texel is about 0.18 mm, so walls steeper than about 32 degrees flatten.
  Resolution 2 doubles that.
- Relief and valleys fade out with the ridges as the hand gets small on
  screen (3 to 10 atlas texels per pixel). A layer that must hold its shape
  at a distance should draw through its own hook.
- Whorl does not draw the slot at full strength everywhere. It fades it at
  the wrist (Y -6 to 2), toward the sides of the hand, and with distance.
  `whorlPalmShare()` gives the exact amount, so a layer can draw the
  remainder through its own hook.
- The slot covers the palm only. Finger joints and the back of the hand
  have no slot. Draw those through your own hook, placed with
  `hand.landmarks`, and part the ridges under them with `whorlValley`.
- The slot is static. Relief that changes with pose is the layer's job.

## 3. Sharing a material

Whorl patches a `MeshStandardMaterial` or `MeshPhysicalMaterial` through
`onBeforeCompile`. Another layer may patch the same material, in either
order, if both follow these rules.

- **Chain.** Call the previous `onBeforeCompile` first, and extend the
  previous `customProgramCacheKey` rather than replacing it. Put both back
  on dispose, but only if they are still yours.
- **Names.** Whorl owns every GLSL name and geometry attribute starting
  with `ridge`, `vRidge`, `whorl` or `WHORL_`, plus `vSkinRest`. Pick another prefix.
- **Textures.** Whorl uses three texture units (`ridgeAtlas`,
  `ridgeCells`, `ridgePalm`). Going through the palm slot costs a layer none.
- **Attributes.** Whorl adds three attributes (`ridgeChart`, `ridgeLink`,
  `ridgeCoverage`). WebGL allows 16 in total, and a skinned mesh with
  morph targets is already close. Pack extra per-vertex data into a
  texture read by `gl_VertexID` if you need more than one.
- **Flattening ridges anywhere.** Whorl declares `float whorlValley`,
  starting at 0, and `#define WHORL_VALLEY 1` ahead of `main`. A layer
  raises it where its own relief folds the skin in:

  ```glsl
  #ifdef WHORL_VALLEY
    whorlValley = max(whorlValley, myFold);   // 0 to 1
  #endif
  ```

  Whorl then thins its ridges out there, exactly as it does for a
  `valley` in the palm slot, and changes nothing else. From about 0.1 a
  ridge starts to lose its flanks, by about 0.5 only a low narrow top is
  left, and by about 0.8 it is gone. The skin's own variation shifts those
  points by up to about a quarter, so neighbouring ridges end at different
  places.

  The taper is only as long as the ramp you give it. For ridges that
  taper into a crease, ask with soft shoulders: a narrow core at 1 (the
  groove itself, about half a millimetre) and a ramp down to 0 over a
  millimetre or more on each side. A band held at 1 with a short edge
  clears a flat strip with every ridge cut at the same place. It works on every chart: fingertips, the lower finger segments and
  the palm, and it is not tied to hands. It is the way to part ridges at a
  finger or toe joint crease.

  The write has to run before Whorl's block, which sits immediately
  before `#include <lights_physical_fragment>`. Code inserted at that same
  include lands after Whorl's when the layer is bound second, so use an
  earlier point: straight after `#include <normal_fragment_maps>` works in
  either bind order. Use `max`, so several layers can share it.
- **Fine relief in soft light.** Light spreads under the skin and washes out
  relief finer than about a millimetre, ridges and fine skin lines alike.
  Whorl keeps its own change to the normal in `vec3 whorlRidgeDelta` and
  takes part of it back out of the diffuse light (`scatter`). A layer can
  add its own fine relief to it, after changing `normal`:

  ```glsl
  #ifdef WHORL_RIDGE_DELTA
    whorlRidgeDelta += normal - before;   // before: normal, ahead of your change
  #endif
  ```

  Always add, never assign, and bind after Whorl: its block sets the value.
  Leave out folds and creases wider than about a millimetre.
- **What Whorl is drawing.** Whorl declares `float whorlPalmShare()` and
  `#define WHORL_PALM_SHARE 1` ahead of `main`. The function returns, from
  0 to 1, how much of the palm slot's relief Whorl draws at this fragment:
  its coverage of the surface times its fade with distance, and 0 outside
  the slot and in the row of triangles where the palm chart meets a digit's. A layer that also draws its palm relief itself should scale its
  own copy by one minus this, inside `#ifdef WHORL_PALM_SHARE`. The
  function takes screen derivatives, so call it outside any branch. It
  works whichever layer was bound first.
- **Where the normal changes.** Whorl edits `normal`, `diffuseColor` and
  `roughnessFactor` just before `#include <lights_physical_fragment>`.
  A layer that adds its own normal change at the same point composes with
  it: each one perturbs the normal the other left.
- **Whorl flattens what came before it.** Under the prints Whorl first
  eases `normal` back toward `nonPerturbedNormal`, by `smooth` times the
  ridge strength, so pores in the host's normal map do not cut the ridges.
  Relief that reaches `normal` ahead of Whorl's block is flattened with
  them. Relief given through the palm slot is added afterwards and is
  never flattened. A layer that edits `normal` itself should bind after
  Whorl, so its code lands after Whorl's, or the host sets `smooth: 0`.
- **Do not rewrite positions on the GPU** in a way Whorl cannot see. Its
  charts ride on the bind mesh, so skinning and morph targets are fine.

## Checking a layer against this contract

`test/fixture.mjs` has `groove()`, a minimal layer. A layer package should
have a test that builds its own layer, passes it through `readLayer(layer, tile)` from
`whorl-three` at tile sizes 560 and 1120, and checks it is
accepted and stays inside the slope limit it expects.
