# Creases

> This page is about one layer on its own, `addCreases`. With `addWhorl`, which most people want, its settings go under `creases: {}` and its handle is `whorl.hands[i].creases`. Start with [AGENTS.md](../AGENTS.md).

Procedural creases for Three.js hand meshes: the folds of the palm, the creases at every finger joint and across the wrist, and the wrinkles over the knuckles. No texture files. It works on a hand by itself, and together with whorl-three ridges when both are bound to one mesh.

```
npm install whorl-three
```

Three.js 0.181.2 to 0.188, WebGL2, plain ES modules.

## Quick start

```js
import {addCreases} from 'whorl-three'

// mesh: one hand, with a MeshStandardMaterial or MeshPhysicalMaterial.
// Points are [x, y, z] in mesh space, at rest.
const creases = addCreases(mesh, {
  side: 'right',
  unitsPerMM: 0.001,   // mesh units per millimeter: 0.001 for meters, 1 for millimeters
  landmarks: {wrist, tips: [thumb, index, middle, ring, little]}
})
```

Landmarks can be left out for a skinned hand whose bones have the usual names (`RightHand`, `RightHandIndex1`, ... or `rightIndexProximal`, ...), which are read from the skeleton, and for a mesh of a hand alone, open at the wrist, which is measured from its shape. The most reliable is every joint: `landmarks: {wrist, normal, fingers: [[base, joint, joint, tip], ...]}`, thumb first, `normal` the way the palm faces.

A hand needs a thumb and two to seven fingers, as in whorl-three. Fewer or more than four fingers take landmarks (tips or joints): the skeleton and shape readers look for five digits.

If the hand moves, call `creases.update()` after posing it (see [Pose](#pose)). Nothing runs per frame otherwise.

## With whorl-three ridges

Pass the handle `addRidges` resolved to:

```js
import {addRidges} from 'whorl-three'
import {addCreases} from 'whorl-three'

const whorl = await addRidges(mesh, {side, unitsPerMM, landmarks})
const creases = addCreases(mesh, {whorl})
```

The creases then use the ridges' hand fit, the palm relief goes into the ridges' palm layer slot (`whorl.setPalmLayer`), and the finger, thumb and wrist creases ask the ridges to part along them (`whorlValley`). How firmly a line asks follows how deep it is drawn after `depth` and pose, so the ridges part only where a line shows: a faint line too shallow to see leaves them whole until its joint closes and deepens it. It needs whorl-three at layer contract 4 or later (`whorl.contract >= 4`); an older handle is refused.

Either order works. With the creases bound first, hand the palm over once the ridges exist:

```js
const creases = addCreases(mesh, {side, unitsPerMM, landmarks})
const whorl = await addRidges(mesh, {side, unitsPerMM, landmarks})
creases.attach(whorl)
```

To give the ridges the palm relief and nothing else, the layer is plain data:

```js
import {palmCreases, HOST_SLOPE} from 'whorl-three'

// 560 for ridges at resolution 1, 1120 at resolution 2
const palmLayer = palmCreases({side, size: 560, slope: HOST_SLOPE})
const whorl = await addRidges(mesh, {side, unitsPerMM, landmarks, palmLayer})
```

`slope` is the steepest step the map may hold, in millimeters per texel; `HOST_SLOPE` (0.104) fits whorl-three's palm tile. Given a budget, the hairlines in the folds are made shallower until the map fits, and the folds themselves only if that is not enough.

## Options

`addCreases(mesh, options)`:

| Option | Default | What it does |
| --- | --- | --- |
| `whorl` | none | The handle from whorl-three's `addRidges`. Shares its hand fit and puts the palm relief in its slot. |
| `side`, `unitsPerMM`, `landmarks`, `include` | `'right'`, `0.001` | Describe the hand when there is no `whorl`. `include(i)` returns false for vertices that are not this hand. |
| `hand` | from `whorl`, or fitted | A ready hand description (`describeHand`), to skip the fit. |
| `folds` | `2.9` | How many times deeper than `depth` the lines across the fingers and toes are drawn, 0 to 10. They stand out more than the lines of a palm. The wrist is left alone. |
| `depth` | `0.19` (`DEPTH`) | Scales every crease, 0 to 2: palm folds, joint, wrist and knuckle creases, and how firmly they ask ridges to part. At the default a crease is a soft line in the surface. 1 is the full depth the styles and the palm generator are written at, which reads deep for a hand at rest. With whorl-three, a palm steeper than its slope limit has its fine lines eased first, then its folds. `palmCreases` on its own defaults to 1. |
| `fine` | `1` with `whorl`, `0.4` alone | Strength of the small lines on the palm, 0 to 2: the fine lines, the furrows of each fold, frays and lesser creases. |
| `seed` | `0` | Whose palm it is. See [A seed is a person](#a-seed-is-a-person). |
| `rare` | `false` | Let a seed draw one of the rarer palms: a single transverse fold (about 1.5% of seeds) or a Sydney line (about 6%). |
| `size` | the ridges' palm tile, or `1024` | Palm map resolution, 64 to 4096. |
| `tone` | `0` | Darkening and reddening of the skin inside a fold at rest, 0 to 1. Off by default: a crease is the color of the skin beside it. |
| `shade` | `0.4` | Occlusion in a crease the pose has closed, 0 to 1. At 1 a fully closed fold loses about a fifth of its light. Nothing at rest. |
| `layer` | generated | Your own palm layer `{size, height, valley}`, or `null` for no palm relief. |
| `joints` | `true` | Finger, thumb and wrist creases (toe creases on a foot). `false` for none, or your own list: see [Other digits](#other-digits-toes-or-anything-jointed). |
| `styles` | none | Crease styles of your own, by name, added to the built-in `STYLES`. |
| `knuckles` | `true` | Wrinkles on the back of the finger joints. |
| `carved` | `'auto'` | Follow creases sculpted into the mesh instead of drawing over them: `'auto'` once enough are found on the palm side, `true` whatever is found, `false` never. See [Sculpted creases](#a-mesh-with-its-creases-sculpted-in). |
| `carvedDepth` | `0.5` | How much of the depth of sculpted creases is drawn, 0 to 1. 1 is the mesh as sculpted. |
| `plates` | `true` | Nails that are separate pieces of the mesh get no creases. `true` looks for them, `false` does not look, and a function `i => boolean` says which vertices are nail instead of looking. See [Nails that are separate pieces](#nails-that-are-separate-pieces). |

`addCreases` returns:

- `hand`: the hand description (side, scale, landmarks, palm frame).
- `layer`: the palm layer in use. `setLayer(next)` swaps it, `null` clears it.
- `joints`: where each joint crease was placed, in the palm frame in millimeters, with its `style` and, on a sculpted mesh, which sides the mesh carries (`carved`).
- `carved`: what the mesh carries in its shape, `{length, ridged, palm, palmFolds, segments}` (millimeters, depth weighted), or `null` when it is not followed. `carvedDepth` reads and sets the share of their depth drawn.
- `plates`: the nail plates left without creases, one list of vertex numbers for each, or `[]`. See [Nails that are separate pieces](#nails-that-are-separate-pieces).
- `update(dt?)` and `loads`: see [Pose](#pose).
- `attach(whorl)`: hand the palm to ridges bound afterwards; `attach(null)` takes it back.
- `dispose()`: removes everything this package added.

Other exports: `palmCreases`, `palmTraits`, `HOST_SLOPE`, `DEPTH`, `CARVED_DEPTH`, `describeHand`, `palmFrame`, `palmCoords`, `palmPoint`, `fromTips`, `detectHand`, `rigLandmarks`, `packLayer`, `digitCreases`, `handJoints`, `footJoints`, `findCarved`, `STYLES`, `JOINTS`.

## Pose

Creases deepen when the joint they belong to closes. After posing the hand, once its matrices are current:

```js
creases.update()      // follow the pose exactly
creases.update(dt)    // or pass seconds since the last call: skin closes quickly and lets go slowly
```

It needs no knowledge of the rig. At bind time it picks pairs of skin points on either side of each crease, and `update` reads how far they have come together through skinning and morph targets (`mesh.getVertexPosition`): about 50 points on the CPU per call. Finger and thumb creases get up to one and a half times deeper (more with lower `folds`: they start fainter) and a third wider, the wrist creases up to five times deeper, the palm folds up to 2.3 times. A closed crease also darkens a little where its banks meet (`shade`). Knuckle wrinkles pull flat as the joint bends. `creases.loads` reports the current values, 0 to 1.

## What you get

- **Palm.** Four main folds: under the fingers (heart line), across the middle (head line), around the thumb mound to the wrist (life line), and one up the middle of the lower palm. The thumb-mound fold and the one up the palm run out into the first wrist crease rather than ending in a notch. Each fold is drawn as the sum of many folds, because skin folds a little differently every time the hand closes: from a distance one sweeping furrow with no corners, dipping into skin that stays level beside it; close up a braid of short furrows that overlap, part and join. Where the skin always folds the same way the braid is tight and deepest; at the ends of folds, the middle of the palm and around the thumb mound it is looser and shallower. A dozen lesser creases are lighter braids of the same kind. Fine lines gather beside the folds and where folds meet.
- **Thumb base and heel.** The outer base of the thumb and the heel of the hand carry a net of thin, shallow, irregular creases: crossing at a slant on the thumb mound and running mostly across the hand at the heel.
- **Fingers and thumb.** A double crease at the middle joint, a single one with a faint companion at the end joint, and a crease at the root of each finger, placed where the mesh's finger webs are. Each is a soft groove dipping into level skin, with rounded banks and a shallow line at its bottom. Every line comes and goes a little along its length, so none reads as a cut. Nothing rises beside a crease.
- **Wrist.** Three faint creases. At rest the one nearest the palm reads and the others are barely there; they come up when the wrist bends. With ridges bound, the ridged skin of the palm ends along the one nearest the palm.
- **Knuckles.** Short irregular wrinkles over the back of each finger joint.

No crease changes the color of the skin at rest: a fold reads through its shape alone. `tone` adds a tint if you want one.

### A seed is a person

A seed picks a person first, `palmTraits(seed)`, and the palm is drawn from that, within anatomy:

- **Heart line (distal transverse fold):** where it ends (curving up into the index–middle web, between the index and middle fingers, under the middle finger, or running on under the index), how much it curves, how high it sits and how deep it is.
- **Head line (proximal transverse fold):** its slope, from nearly level to steep toward the heel; its length, from ending mid-palm to nearly reaching the far edge; and whether it leaves the life line joined to it (about three in four) or starts a few millimeters above it.
- **Life line (thenar fold):** how wide it swings round the thumb mound, and where it and the head line leave the edge of the palm.
- **The line up the middle of the lower palm:** strong (about 30%), faint (30%), broken (20%) or absent (20%), rising from the wrist, from the middle of the palm or curving in from the heel.
- **Lesser creases and fine lines:** how many, and how busy the palm is, with the occasional extra line some people have (under the ring finger, across the heel toward the little finger, an arc above the heart line).
- **Rare forms, only with `rare: true`:** a single transverse fold where heart and head lines merge (about 1.5% of seeds; reported in roughly 1–4% of people, more in some populations), and a Sydney line, a head line running right across the palm (6% of seeds; reported from a few percent to about one in ten).

Seed `0` is the reference palm. The left and right hands with one seed are one person's. `addWhorl` gives the left hand the next seed, so its two palms differ; `creases: {seed: 7}` gives both the same person's. Turning `rare` on changes only the seeds that land on a rare form. `palmTraits(seed, {rare})` returns the person without drawing the palm, and `layer.folds.traits` has the person a palm was drawn from.

## A mesh with its creases sculpted in

Some hand meshes have their creases cut into the geometry. Drawing folds over those would make two sets of creases that do not line up, so `addCreases` looks at the shape of the mesh first (`carved: 'auto'`). Where it finds enough carved line on the palm side, it follows the mesh's own lines instead of drawing its own:

- **Palm.** With 50 mm or more of carved line on the palm (depth weighted), no fold map is made: `creases.layer` is `null`, and with ridges bound they are asked to part along the carved lines. A `layer` you pass is still used.
- **Joints.** A joint whose folding side carries carved line of half the digit's radius or more gets no drawn crease; the same on its back for the knuckle wrinkles. `creases.joints[i].carved` says `{front, back}`.
- **Shallower than sculpted** (`carvedDepth`, default 0.5). The surface is not moved: near each carved line the normal is turned part of the way toward the skin without it, so the crease shades as if it were that share as deep. Set `creases.carvedDepth` at any time.
- **Ridges part as deep as the line is drawn.** A carved line asks the ridges to part according to its depth times `carvedDepth`. Very shallow lines (fine wrinkles) ask for nothing, lesser lines thin the ridges, main lines and every flexion crease of a digit part them fully. Each parting fades out over the last 3 mm of its line. Where lines cross, each point follows the line that asks most there.

Lines are found as narrow valleys: the mesh is smoothed at two widths (about 1 and 2 mm), and the difference keeps grooves while canceling the overall shape of the hand. A mesh whose median edge is longer than 1.1 mm cannot hold a groove narrow enough to find and is taken to carry none. `findCarved(geometry, {unitsPerMM, include})` shows what a mesh carries. On a mesh of 100,000 skin vertices the search takes about 0.4 s at bind.

## Nails that are separate pieces

Some hands come with their nails as pieces of their own: a small curved sheet over each fingertip, in the same mesh as the skin, with no triangle joining the two. A nail does not fold, so no crease is drawn on such a piece: no joint crease, no knuckle wrinkle and no palm line. Its shape is not searched for sculpted creases, and the joints are measured without it. For the creases, its vertices are left out as `include` leaves a vertex out. `creases.plates` lists what was taken, one list of vertex numbers for each piece.

With ridges bound, the palm relief is drawn through the ridges' palm slot, and where that slot reaches is the ridges' to decide, not this option's. It covers the palm. On the hands with nail pieces that were tried, no vertex of a nail piece lay in it.

Nothing in a mesh says which of its pieces are nails, so a piece is judged by where it lies and by its shape. A piece is all the vertices that triangles join, and vertices in the same place (to a thousandth of a millimeter) count as one. A mesh in one piece has no such nail, and nothing about it changes. In a mesh of several pieces, one is taken for a nail when all of this holds:

- **It lies at the end of a digit.** None of its vertices is further from the digit's last segment than that segment is long. The last segment runs from the last joint to the fingertip. Joints read from a skeleton come without a fingertip: there it is taken to run on from the last joint, as long as the segment before it.
- **It is a thin sheet.** Through the sheet, its vertices spread less than 0.08 of the segment's length, and less than half of what they spread across it.
- **It is as wide as a nail.** Across the sheet, they spread 0.06 of the segment's length or more. An evenly meshed sheet about a fifth as wide as the segment is long does.

Spread is the root mean square along the piece's own three main axes: the least is through the sheet, the middle one across it.

Every other piece is skin, as it would be without this:

- **A finger that is a piece of its own keeps its creases.** A finger segment lies as near to the end of the digit and is as wide, but it is round. The Three.js mannequin, Xbot.glb, is made of such pieces, and none of them is taken.
- **A sleeve, a patch on the back of the hand or a ring at the root of a finger is not taken.** It is skin to this layer, as before. `include` is the way to leave such a piece out, of every layer.
- **Whatever is thin, flat, as wide as a nail and that near a fingertip is taken,** nail or not. A thin ring worn on the outer half of a finger can be.

What is not found:

- A nail joined to the skin by triangles, or with a vertex in the same place as one of the skin. It is part of the skin's piece.
- A long, deeply curved or thick nail, as a claw is. On a test finger whose last segment is 23 mm long, a nail was still taken that reached 20 mm past the fingertip, or wrapped a third of the way round the finger, or was a closed piece 3 mm thick. One that reached 22 mm past the fingertip, wrapped 140 degrees round, or was 4 mm thick was not.
- Anything on a `hand` described without landmarks. There are no digits to judge by.
- Nail pieces that are open sheets, on a hand with no bones and no `landmarks`. Such a hand is measured from its shape first, and that stops at the loose sheets with `Ambiguous hand`, with or without this search. Give `landmarks`.
- Toenails, on the one foot tried. On a foot the same is done from the toes. The foot was one made up for testing, a block with five round toes, with a sheet laid on each toe in several sizes, and no sheet was taken. A foot's landmarks come without toe tips, so the last segment is taken as long as the one before it. That came to 6 to 9 mm on toes 6.5 to 11 mm in radius, and part of every sheet lay further from the segment than that. Name toenails with `plates`, as below.

A loose piece of skin that is flat, as wide as a nail and at a fingertip cannot be told from a nail, and is taken for one.

To decide it yourself:

```js
addCreases(mesh, {whorl, plates: false})                       // do not look: every piece is skin

const nail = mesh.geometry.attributes._nail                    // say, a mark of your own on the nail's vertices
addCreases(mesh, {whorl, plates: i => nail.getX(i) > 0.5})     // these are nail, and nothing is looked for

await addWhorl(handMesh, {creases: {plates: false}})           // the same through addWhorl
```

A function is asked about every vertex of the mesh the creases are on. What it names gets no creases, whether it is joined to the skin or not, and comes as one list in `creases.plates`. `addWhorl` lifts a hand out of a one-mesh body into a mesh of its own, where the vertices are numbered anew, so there a function is for a hand that is a mesh by itself.

## Other digits: toes, or anything jointed

A joint crease does not need a hand. A joint is a point, the direction its digit runs, the side that folds, a radius and a style, and `joints` takes any list of them. `digitCreases` makes that list from digits:

```js
import {addCreases, digitCreases} from 'whorl-three'

const joints = digitCreases([
  // from where the digit leaves the body outward; every joint after the first gets a crease
  {joints: [knuckle, joint], tip, root: 'web', styles: ['pad']},
  {joints: [knuckle, joint, joint], tip, root: 'web'},
  // ...
], {face: soleNormal, unitsPerMM, geometry: mesh.geometry})

const creases = addCreases(mesh, {
  hand: {unitsPerMM, palm: {wrist: origin, across, forward, normal: soleNormal, width: 1, length: 1, offset: 0}},
  layer: null,                                  // no palm relief
  joints: [...joints, {style: 'ankle', at, axis, radius: 30, range: 15, size: 1}],
  styles: {
    pad:   {lines: [[0, 0.4, 1.2, 0.01]], back: 1},
    ankle: {lines: [[0, 0.2, 0.8, 0, 0.5]], gain: 3, wrap: [0.7, 1.3], reach: 10}
  }
})
```

- `root` puts a crease at the root of the digit: a fraction of the first segment, or `'web'` to find where the webs to its neighbors are. `span: [lo, hi]` keeps a web crease between two fractions of the first segment (0.3 and 0.72 unless given), and `rootStyle` names its style (`'base'` unless given).
- A style is its crease lines (offset along the digit, depth, bank width, bow and how broken, in millimeters for a digit of 8.5 mm radius), how much they deepen when the joint closes (`gain`), how far round the digit they reach (`wrap`), how far to the side they may be drawn (`side`, in radii), rows of wrinkles over the back of the joint (`back`), how ridges are asked to thin toward each line (`taper`, `part`), rounded banks (`round`) and the fine line at the bottom of each crease (`cleft`). Built in: `tip`, `middle`, `base`, `thumb` and `wrist` for a hand, `toe` and `ball` for a foot. `src/joints.js` documents the fields.
- The frame under `hand.palm` is only a coordinate system here: any origin and three unit axes.
- Pose deepening and the ridge parting work for these joints as for a hand's.

With whorl-three bound to a foot (`whorl.hand.part === 'foot'`), `addCreases(mesh, {whorl})` makes no palm fold map and no wrist, and places two creases on each toe (`footJoints`): one under the bulb, where the pad meets the rest of the toe (style `toe`), and one where the toe meets the ball of the foot (style `ball`). A `layer` you pass is still used.

## Cost

- One `vec4` vertex attribute (`creaseRest`), two more (`creaseCarve`, `creaseSoft`) when sculpted creases are followed.
- Two textures: the palm map (RGBA half float with mips: about 3 MB at 560, 11 MB at 1024, 13 MB at 1120) and a half-size map for pose.
- Joint creases are evaluated per pixel from one frame per joint: 15 on a hand, at most 32 (`JOINTS`). The shader is written for the joints and styles of the bind; vertices far from every joint skip the loop.
- About 0.4 s on the main thread to generate a palm at 1024 or 1120, a little more with a slope budget.
- Looking for nail plates, at bind: 5 to 20 ms on a hand of 60,000 vertices in one piece, 20 to 120 ms on one of 70,000 with five plates (in Node, on a desktop PC that was doing other work too).
- GLSL names start with `crease` or `vCrease`. The hook chains `onBeforeCompile`, extends `customProgramCacheKey`, and puts both back on `dispose()`.

## Limits

- **Pose deepening is shading only.** A closed joint gets a deeper, wider crease; the silhouette does not change.
- **Alone, the palm is plainer than a real one.** With no ridges, the skin between the folds has only the fine lines, drawn at under half strength. It is a palm for middle distance.
- **Fine creases are grooves, not light lines.** In raking light the fine creases of a real palm are bright hairlines; here they are faint grooves.
- **A fold's look depends on the light.** Folds read through shading alone, so a fold on skin that turns toward the light is soft.
- **Sculpted creases are followed, not remade.** `carvedDepth` makes them shallower by shading, so a crease seen edge on keeps its sculpted silhouette. Creases painted into a normal map are not found, only creases in the geometry.
- **A nail is known only as a separate piece.** A nail modeled into the skin is skin to this layer, unless `plates` names its vertices. See [Nails that are separate pieces](#nails-that-are-separate-pieces) for what is and is not taken for one.
- **A foot is only its toes:** no lines across the ball of the foot, none in the arch, no ankle.
- **One bind per mesh,** with one frame and at most 32 joints: a body mesh with two hands and two feet cannot have all four.
- **No wrinkles over the large knuckles** at the roots of the fingers, and nothing on the back of the hand.

## License

MIT, see `LICENSE`. Part of this code began in a fork of [Humanoit](https://github.com/azakhary/humanoit) (MIT), whose copyright line the license carries.
