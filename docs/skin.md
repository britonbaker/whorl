# Skin

Pores and fine lines on the back of the hand and up the wrist, folds over the
finger joints, uneven shine, and the marks that make one person's skin unlike
another's. `addWhorl` lays it last. On its own:

```js
import {addRidges, addSkin} from 'whorl-three'

const whorl = await addRidges(mesh)
const skin = await addSkin(mesh, {whorl, seed: 'ana'})   // after ridges, creases and tone
skin.update()                                            // after posing: skin over a bent joint draws smooth
skin.dispose()
```

If you bind the layers yourself, give `addCreases` `knuckles: false`: the skin
draws the folds over the knuckles.

## Controls

Each can be given to `addSkin` or changed at any time on what it returns:
`skin.age = .8`, or several at once with `skin.set({age: .8, dryness: .6})`.
`skin.look` reads them all.

| Name | Range | Default | What it does |
| --- | --- | --- | --- |
| `depth` | 0 to 2 | 1 | Strength of all the relief |
| `age` | 0 to 1 | .35 | 0 a child, .35 a young adult, 1 very old. Long fine creases that cross, fewer fine lines, age spots |
| `dryness` | 0 to 1 | .35 | 0 oily, 1 dry: plump little faces between deeper lines, pale flakes, less shine |
| `shine` | 0 to 1 | .5 | How glossy the surface is |
| `pores` | 0 to 1 | .5 | How dark the pores are |
| `freckles` | 0 to 1 | 0 | Small spots of pigment |
| `spots` | 0 to 1 | follows `age` | Age spots, in clusters. Set to `null` to follow age again |
| `veins` | 0 to 1 | .3 | Color of the veins. Their shape is the mesh's business |
| `redness` | 0 to 1 | .5 | Over the knuckles, and in faint patches |
| `patches` | 0 to 1 | 0 | Skin without pigment, as in vitiligo |

`age` also sets how close the lines lie, and that part is fixed when the skin
is bound. Everything else follows at once, with no new shader. The seed varies
the settings a little, so two people with the same settings still differ.
None of them looks at the skin's color, apart from how a line or a mark shows on it.

## Other people's characters

`addSkin` does not throw for a hand it cannot fit. It leaves the mesh as it was,
warns once in the console, and returns the same handle with every control
harmless and the reason in `skin.skipped` (`null` when all is well). Only a
setting out of range throws, as a `RangeError`, or an unknown name given to `set`.

Refused: no points, a material that is not Standard or Physical (so not
`MeshToonMaterial`), several materials on one mesh, a geometry or material
shared with a hand that has skin, more than 14 vertex attributes in use, fewer
than a thumb and two fingers, no surface near the joints, feet. A material that
already uses every texture the graphics card can read is only found out at the
first frame: `skipped` is set then, and the hand draws without skin.

Works, and checked by `node scripts/odd.mjs renders/odd`: whole bodies, left and
right, metres to inches, three-finger cartoon hands made of separate parts, low-poly
and flat-shaded meshes, mirrored meshes, broken (NaN) points, color and normal
maps, pages that forbid workers.

- On a whole body only the hand takes skin, fading out 45 to 75 mm up the arm.
  One mesh takes one hand; to do both, give each a mesh and material of its own.
  A sleeve or cuff in the same mesh takes skin too: leave it out with `include: i => boolean`.
- A hand already cut from a body: give `fade: 25`, set when bound, and the skin
  ends softly over that many mm at the open edge of the arm. The default is 0.
- A rig may lack its little finger or last finger joints. Other names than
  Whorl knows need `landmarks`.

Hair is not drawn.

## Other people's characters

`addSkin` does not throw for a hand it cannot fit. It leaves the mesh as it was,
warns once in the console, and returns the same handle with every control
harmless and the reason in `skin.skipped` (`null` when all is well). Only a
setting out of range throws, as a `RangeError`, or an unknown name given to `set`.

Refused: no points, a material that is not Standard or Physical (so not
`MeshToonMaterial`), several materials on one mesh, a geometry or material
shared with a hand that has skin, more than 14 vertex attributes in use, fewer
than a thumb and two fingers, no surface near the joints, feet. A material that
already uses every texture the graphics card can read is only found out at the
first frame: `skipped` is set then, and the hand draws without skin.

Works, and tried: whole bodies, left and
right, metres to inches, three-finger cartoon hands made of separate parts, low-poly
and flat-shaded meshes, mirrored meshes, broken (NaN) points, color and normal
maps, pages that forbid workers.

- On a whole body only the hand takes skin, fading out 45 to 75 mm up the arm.
  One mesh takes one hand; to do both, give each a mesh and material of its own.
  A sleeve or cuff in the same mesh takes skin too: leave it out with `include: i => boolean`.
- A hand already cut from a body: give `fade: 25`, set when bound, and the skin
  ends softly over that many mm at the open edge of the arm. The default is 0.
- A rig may lack its little finger or last finger joints. Other names than
  Whorl knows need `landmarks`.

For nails, rings and the like, another layer can lower `skinBare` (0 to 1) right
after `#include <normal_fragment_maps>`, inside `#ifdef SKIN_BARE`.
