# Ridges

> This page is about one layer on its own, `addRidges`. With `addWhorl`, which most people want, its settings go under `ridges: {}` and its handle is `whorl.hands[i].ridges`. Start with [AGENTS.md](../AGENTS.md).

Procedural fingerprints and palm prints for Three.js hands.

Whorl grows friction ridges on any hand mesh: loops, whorls and arches on
the fingertips, and flowing ridges across the palm and the rest of each
finger. It needs no UVs and no
texture files, and nothing runs per frame.

It draws ridges and nothing else. Creases, knuckle folds, hair and soft
tissue are separate packages that can share a hand with it; see
[docs/layers.md](layers.md).

Ridges alone or ridges with creases is your choice. Whorl on its own gives
a hand with prints and no folds. Add `addCreases`, also in this package, for the palm lines and
joint creases, and the ridges thin out and stop at each fold:

```js
const whorl = await addRidges(handMesh)           // ridges only
const creases = addCreases(handMesh, {whorl})     // optional: folds too
// creases.dispose() takes the folds away again and leaves the ridges.
```

## Use

```js
import {addRidges} from 'whorl-three'

const whorl = await addRidges(handMesh, {side: 'right'})
// Render as usual. To remove the effect: whorl.dispose()
```

The mesh needs a `MeshStandardMaterial` or `MeshPhysicalMaterial` and its
geometry in an open rest pose. Use one geometry and one material per hand.
Skinning and morph targets are fine: the prints ride on the bind mesh.

Whorl has to know where the fingers are. It tries, in order:

1. `landmarks` you pass in (below).
2. The skeleton, if the mesh is skinned and its bones use common Mixamo,
   Epic, Rigify or VRM finger names, or plain ones on a rig of one hand
   (`hand`, `index_proximal`, `index_middle`, `little_distal`). Such a rig
   does not say which hand it is: give `side`, or the solver works it out.
3. The learned solver, `whorl-solve`, a separate package that is not published yet: a small network
   that reads a bare hand or foot mesh and finds its joints, whether it is
   a hand or a foot, and which side. It takes about a second, once.
4. The shape itself, if the mesh is a single open hand with an open wrist.

```js
import {solve} from 'whorl-solve'
const whorl = await addRidges(handMesh, {solve})   // no landmarks, no rig
```

In Node, or on a page whose import map names `whorl-solve`, Whorl finds the
package itself and `solve` can be left out. The handle's `hand` says what was
solved, and `hand.solved.confidence` how sure the solver was. A `side` or
`part` you give still wins over the solved one.

For anything else, give six points in mesh-local coordinates:

```js
await addRidges(handMesh, {
  side: 'left',
  landmarks: {
    wrist: [x, y, z],
    tips: [thumb, index, middle, ring, little],   // three to eight
    normal: [x, y, z]                             // out of the palm
  }
})
```

If the hand is part of a larger mesh, pass `include: i => ...` to say which
vertices belong to it.

### Options

| Option | Default | |
| --- | --- | --- |
| `side` | `'right'` | `'left'` or `'right'`. When the solver finds the landmarks, it finds this too. |
| `unitsPerMM` | `0.001` | Mesh units per millimetre. `0.001` is metres, `1` is millimetres. |
| `resolution` | `1` | `2` for close-ups of the fingertips. Four times the texture memory. |
| `print` | none | A print ID such as `'W-0421'` or `'W-7K3FQ2M9'`. Sets the three options below; any of them given outright wins. |
| `patterns` | automatic | One per digit: `'loop'`, `'reverse'`, `'whorl'`, `'arch'` or `'auto'`. |
| `printSeed` | `0` | 0 to 1,099,511,627,775. A different person: the seed also picks each digit's pattern. Seed 0 is one fixed hand. |
| `ridgeSpacing` | `1` | 0.7 to 2.5, ridge pitch relative to an adult hand, or a name: `'child'`, `'fine'`, `'average'`, `'broad'`, `'sized'`. See [Ridge spacing](#ridge-spacing). |
| `finish` | `0.85` | 0 to 1. How much the skin's roughness and tone vary. |
| `smooth` | `1` | 0 to 1. How far the material's own normal-map detail is flattened under the prints. See below. |
| `scatter` | `0.6` | 0 to 1. How far light under the skin softens the ridges in the diffuse light. See [Light through the ridges](#light-through-the-ridges). |
| `height` | `1.25` | 0 to 1.5. How far the ridges stand out: 0 leaves none, .6 is worn. Can be changed later on the handle. |
| `rings` | `0` | 3 to 14 draws the print instead of growing it, for drawn characters: that many wide lines from the middle of each fingertip to its edge, and the same wide lines, fainter, over the palm and the lower fingers. They waver, swell, split and stop the way real ones do. 0 grows real ridges. `style: 'stylized'` uses 12, drawn faint; `{rings: 6, height: 1, thickness: 1.2}` is bold. Asking for a `ridgeSpacing` there grows them again. |
| `shape` | `'flat'` | With stylized lines, `'flat'` keeps the original broad tops and bases. `'rounded'` curves both the crests and the dips on each fingertip. The line paths, count, print ID and palm stay the same. Use `{style: 'stylized', ridges: {shape: 'rounded'}}` with `addWhorl`. The setting has no effect on grown ridges. |
| `thickness` | `2` | 0 to 3. A ridge is thicker skin, so seen straight on it is a little darker and warmer than the furrow beside it. 0 turns that off. |
| `flow` | optional | `ends` and `wander` run from 0 to 2 and default to 1. They control endings and deviations on seeded prints. `coreDensity` runs from 1 to 1.3 and defaults to 1.15 for fingers. Save these options separately from the print ID. |
| `landmarks`, `include` | | See above. |
| `part` | automatic | `'hand'` or `'foot'` (experimental). Left out, it comes from the solver, or Whorl reads it from the landmarks. See [Other body parts](#other-body-parts). |
| `solve` | `whorl-solve`, if found | The solver to use when there are no landmarks and no rig. |
| `palmLayer` | none | Relief from another package. See [docs/layers.md](layers.md). |

### Pores under the prints

A strong normal map on the base material can break the highlights on a
fingerprint into dashes. Whorl eases out that map where the ridges appear
and brings it back as they fade with distance. Set `smooth: 0` to keep
the original normals.

At close range, both grown and drawn ridges have a small amount of grain.
It follows the hand as it moves and fades when the camera pulls back.
With the skin layer enabled, the palm and fine skin use the same coverage
at the edge of a print. This keeps the skin visible where the palm turns
toward the back of the hand.

### Light through the ridges

Light enters skin and spreads under it for about a millimetre before it
leaves, red light furthest. A ridge is narrower than that, so in real skin
the soft diffuse light shows the ridges only faintly and their furrows fill
with warm light; the sharp detail comes from the gloss on top. Whorl lights
the direct diffuse term with part of the ridge relief taken back out, more
for red than for green and blue, and leaves the specular term the full
ridges. Relief from other layers, such as creases, is not softened. At
`scatter: 0` the ridges shade as an opaque surface would; at `1` the
furrows start to show orange lines. Needs a material whose lighting is
Three.js's physical model (Standard or Physical); a host that has already
inlined and changed that lighting keeps its change.

### Print IDs

A print ID names one generated person, so a look can be saved, shared and
brought back exactly:

```js
const whorl = await addRidges(handMesh, {print: 'W-0421'})
whorl.print   // 'W-0421'
```

| ID | Means |
| --- | --- |
| `W-0421` | Seed 421. The seed picks a loop, whorl or arch for each digit, at odds that roughly follow how often each turns up on that finger in people. |
| `W-7K3FQ2M9` | The same for seeds past 9999: eight letters and digits, a trillion people in all. |
| `W-0421-s115` | The same person with ridges 15% further apart. |
| `W-0421-wlarl` | Patterns given outright, thumb first: `w` whorl, `l` loop, `r` reverse loop, `a` arch, `x` automatic. |

`printFor('player-42')` gives the ID that belongs to a name, the same one every
time. `printId(options)` and `parsePrint(id)` convert both ways. The same ID gives
the same person on either hand and on any mesh; the left and right hands
of one ID differ, as a person's do.

An ID is only stable within a version of Whorl while it is in alpha: a
change to the generator changes what every ID looks like.

### How different two people are

We grew the right hands of 1,000 people and compared the fingertips with an
open-source fingerprint matcher, [SourceAFIS](https://sourceafis.machinezoo.com).
The same finger pressed again, turned, shifted and with noise added, scored 310
or more (400 tried). In 2.5 million comparisons of the same finger on two
different people, the highest score was 92, and in as many of different fingers, 81. The matcher's usual cutoff is 40, and 1 comparison in
447 passed it; on real prints its author expects about 1 in 10,000. So
people here are plainly different, though not yet as different as real ones.
Only fingertips were tested, not palms.

### Ridge spacing

How far apart the ridges are is the first thing that makes a print read as
the right size for its hand. `ridgeSpacing` takes a number or a name:

| Name | Spacing | Nominal index pad pitch | For |
| --- | --- | --- | --- |
| `'child'` | 0.72 | about 0.29 mm | A young child. |
| `'fine'` | 0.9 | about 0.36 mm | Smaller adult hands. |
| `'average'` | 1 | 0.40 mm | The default. |
| `'broad'` | 1.1 | about 0.44 mm | Larger adult hands. |
| `'sized'` | 0.7 to 1.3 | follows the mesh | Scales with the fitted hand or foot, as real ridges do: a hand grows without adding ridges, so they widen with it. |

Each digit and the palm keep their own pitch. The spacing scales them all together.

For a hand, pass `ridges: { flow: { coreDensity: 1.15 } }` to `addWhorl` or
`flow: { coreDensity: 1.15 }` to `addRidges`. A value of 1 removes the extra
density. Larger values tighten the loop or whorl where it turns back and
slightly open the band below it. This changes the flow before the solver
settles. The final spacing depends on the pattern and the surface. Arches,
toes and the simplified drawn rings keep their own spacing.

The fingertip chart now curves past the visible tip toward the nail to avoid
a pinch where the columns converge. This and the spacing adjustment can
change the appearance of a saved ID. Keep the same solver version to
reproduce an older print.

Ridges are not one width all over a hand, and neither are these. They are
closest near the nail, a quarter wider at the last joint, widest along the
lower fingers at about 0.56 mm, and closer again on the palm, around 0.5 mm.
The map follows [a study of 29 areas on the hands of 90 children and
teenagers](https://doi.org/10.26720/anthro.22.09.26.1), taken at its oldest
ages. `SPACINGS` exports the table. Whatever you pass, the print ID
records the number (`W-0421-s090`).

### Other body parts

Whorl is built around "digits, and a pad between them", not around hands.
Everything that makes a hand a hand is one entry in `src/ridges/parts.js`: digit
sizes, ridge pitch, pattern odds, whether one digit stands apart as a thumb
does, where the pad's prints stop, and the flow of ridges across it. The
fit, the print grower, the atlas, the shader, print IDs and the layer hooks
do not know which part they are drawing.

**Feet are experimental.** A foot is a second entry in that table: a print
on every toe, ridges across each toe below its pad and across the whole
sole from the heel to the toes, and an eddy under the ball of the big toe.
The ridges are shallower in the inner arch, the part of a sole that
carries the least weight: the same ridges, at about half their height.
It has been fitted to one foot model and looked at in still renders only,
and its ridge flow is a first sketch, not a study of real soles.

Give Whorl what a skeleton has, the ankle and two joints for each toe:

```js
await addRidges(footMesh, {
  side: 'right',
  landmarks: {
    ankle: [x, y, z],
    toes: [[base, next], ...]   // big toe first, five toes
  }
})
```

From those and the skin, Whorl works out the rest: which way the sole
faces, where the back of the heel is, and where each toe's pad lies. Rig
joints usually run along the top of a toe, well above its pad, and a lesser
toe often has one joint fewer than the real thing, so each pad is found
from the skin around the toe, not from the joints. `footLandmarks(geometry,
{ankle, toes, include, unitsPerMM})` returns the result if you want to look
at it; pass `normal` (out of the sole) to skip that part of the search.

You do not say whether a mesh is a hand or a foot. Whorl reads it from the
landmarks: a foot's pad is far longer than the row of its digits is wide.
`part` overrides the choice, and `partFor(landmarks)` tells you what it
would be. This chooses between the parts in the table. It does not invent
a part that is not there: a paw or a three-fingered hand needs its own
entry.

Skin goes to the digit it belongs to. Toes lie packed side by side, so each
vertex is given to the digit whose surface it is nearest and faces away
from, and only that digit's print can land on it. The same rule now runs
on hands.

To supply landmarks yourself, a foot takes the same shape a hand does:
`{wrist, normal, fingers}`, with the back of the heel at the level of the
sole as `wrist`, `normal` out of the sole, and three points per toe (base
joint, middle joint, last joint before the pad) in the middle of the toe.
The big toe bends once only: give the middle of its first segment as its
middle joint.

The option names keep their hand words (`wrist`, `fingers`, and `hand` and
`palm` on the handle) for both parts. `fromTips`, `rigLandmarks` and
`detectHand` are for hands. The palm slot for another layer's relief still
has a palm's extent, so it reaches only the heel end of a sole.

### What comes back

```js
whorl.print           // the print ID of what was grown
whorl.info            // per digit: pattern family, ridge pitch, pore count
whorl.hand            // the fitted hand as plain data, for other layers
whorl.growth          // 0 bare skin to 1 whole; set it each frame to show the ridges growing
whorl.contract        // version of the layer contract, currently 5
whorl.setPalmLayer()  // swap another package's palm relief in or out
whorl.dispose()       // put the material and geometry back
```

## What it costs

- **Download.** `dist/whorl.js` is 300 KB minified, 125 KB gzipped, with every layer, baking and the workers inside.
  Three.js is a peer dependency.
- **Start-up.** Ridges are grown once in a worker. On the development
  machine that took about one second at resolution 1 and two at resolution 2.
- **Memory.** One 1680 by 1280 RGBA texture at resolution 1 (about 11.5 MB
  with mipmaps; four times that at resolution 2), one 512 square grain
  texture and one 197 by 225 float texture for the palm and lower fingers.
- **Per frame.** No CPU work, no extra mesh, no extra pass. The cost is in
  the hand's fragment shader. On an RTX 3080 Ti at 1080p, ridges add
  about 0.13 ms with the whole hand in view and 0.29 ms with skin filling the
  screen. Phones have not been measured.
- **Attributes.** Three extra vertex attributes: two `vec4` and a `vec3`.

It is surface shading. It does not change the silhouette.

## Requirements

WebGL2. Three.js 0.181.2 to 0.188.0: tested at both ends of that range, in
Chrome on Windows. The single-file build needs permission to start a worker
from a blob URL. Mobile and WebGPU are untested.

## Develop

```
npm install
npm test          # Node only
npm run build     # dist/whorl.js and dist/demo.html (also runs on install)
```

The package entry is the single-file build, `dist/whorl.js`. The source is in
this repository, not in the package.

Open `dist/demo.html` from disk to look around. The demo hand is built in
code from a distance field, so the repository holds no model files.

In `src/ridges/`, `pads.js`, `pack.js`, `volume.js`, `plate.js` and `grain.js` run inside the worker and must not import Three.js. The
build fails if they do.

## Known limits

- Over the very end of a finger the print fades out, and on a coarse mesh
  the last few ridges follow the triangles.
- `smooth` cannot tell pores from creases. A crease that exists only in
  the material's normal map is flattened under the prints along with the
  pores. Lower `smooth`, or supply the crease as a palm layer.
- Palm ridges are plain ridges: no pores and no width variation yet.
- The palm print is projected flat onto the hand. It carries on up the
  lower finger segments as ridges running across each finger, which is
  right for an open rest pose and stretches if the fingers are curled in
  the bind pose. The base segment of the thumb has no ridges.
- Two people with the same pattern on a finger differ in the fine detail
  (where ridges end and fork) but little in the overall shape: every loop
  on a given finger sits in nearly the same place at the same tilt.
- Hands, and feet as an experiment. See [Other body parts](#other-body-parts).
  The foot solver has been run on one foot model and a synthetic one. It
  expects a bare foot in a flat rest pose with separate toes.
- Where a digit's print meets the pad's ridges, one row of triangles has no
  ridges. On a fine mesh it reads as a hairline; on a coarse one, a band.
- The synthetic print is an illustration. It does not reproduce any
  person's fingerprint.

## Provenance

This code was written inside a fork of [Humanoit](https://github.com/azakhary/humanoit)
(MIT) and split out from its `papillary` module. The LICENSE file carries
Humanoit's copyright line, and stays with every copy.
