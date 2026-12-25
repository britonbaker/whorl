# Skin

> This page is about one layer on its own, `addSkin`. With `addWhorl`, which most people want, its settings go under `skin: {}` and its handle is `whorl.hands[i].skin`. Start with [AGENTS.md](../AGENTS.md).

Pores and fine lines on the back of the hand and up the wrist, folds over the
finger joints, light that goes a little way into the skin, uneven oil, and the
marks that make one person's skin unlike another's. `addWhorl` lays it last. On its own:

```js
import {addRidges, addSkin} from 'whorl-three'

const whorl = await addRidges(mesh)
const skin = await addSkin(mesh, {whorl, seed: 'ana'})   // after ridges, creases and tone
skin.update()                                            // after posing: skin over a bent joint draws smooth
skin.dispose()
```

If you bind the layers yourself, give `addCreases` `knuckles: false`: the skin
draws the folds over the knuckles.

## Start from where the hand will be seen

```js
await addWhorl(character, {skin: {preset: 'character', age: .6}})   // anything given beside a preset wins
```

| `preset` | For | What it draws | Cost, RTX 3080 Ti at 1080p |
| --- | --- | --- | --- |
| `closeup` (default) | A hero hand, a finger filling the screen | Everything | .19 ms |
| `character` | A game character, a hand at arm's length | Lines, folds and color, without the finest skin | .16 ms |
| `crowd` | Many hands, phones | Color, light and shine. No relief | .06 ms |
| `cartoon` | Stylized hands | As `crowd`, with clean color and more light under the skin | .06 ms |

The preset is set when bound, because each has a shader of its own.

## Controls

Each can be given to `addSkin` or changed at any time on what it returns:
`skin.age = .8`, or several at once with `skin.set({age: .8, shine: .3})`.
`skin.look` reads them all. These five are all most hands need.

| Name | Range | Default | What it does |
| --- | --- | --- | --- |
| `age` | 0 to 1 | .35 | 0 a child, .35 a young adult, 1 very old. Long fine creases that cross, fewer fine lines, age spots |
| `depth` | 0 to 2 | 1 | Strength of all the relief |
| `shine` | 0 to 1 | .5 | How oily the skin looks |
| `redness` | 0 to 1 | .5 | Blood: over the knuckles, in the fingertips, and in soft clouds over back and palm |
| `glow` | 0 to 1 | .5 | Light under the skin: soft red shadow edges, and fingers that shine through when lit from behind |

Fine tuning:

| Name | Range | Default | What it does |
| --- | --- | --- | --- |
| `dryness` | 0 to 1 | .35 | 0 oily, 1 dry: plump little faces between deeper lines, pale flakes, less shine |
| `veins` | 0 to 1 | .3 | Color of the veins. Their shape is the mesh's business |
| `pores` | 0 to 1 | .5 | How dark the pores are |
| `freckles` | 0 to 1 | 0 | Small spots of pigment |
| `spots` | 0 to 1 | follows `age` | Age spots, in clusters. Set to `null` to follow age again |
| `patches` | 0 to 1 | 0 | Skin without pigment, as in vitiligo |
| `vivid` | 0 to 1 | 0 | Stronger color at the same lightness, for drawn characters. `style: 'stylized'` uses .22 |

## Light

Two things are added to what every Three.js light already does, in the same
material: no second pass, no extra texture, no change to the scene.

- Light that goes into the skin beside a shadow's edge, or on the far side of a
  finger, comes out here, red furthest. Less of it on dark skin. A hand's own
  shadow does not stop the glow, but a wall does. That works for directional lights;
  behind point and spot lights that cast shadows the glow stays faint.
- A thin film of oil over the duller skin: a second, tighter shine. It is
  uneven, drier over the joints, and spreads as the hand gets smaller, so it does
  not glitter.

If your own shader already wraps light round the skin, take that out. Neither
can be baked, since both depend on the light.

For an age in years use `addWhorl(character, {age: 78})`: 8 is about .06 here,
25 is .35, 50 is .62 and 80 is .95, with fewer age spots than `spots` gives when
it follows `age`.

`age` also sets how close the lines lie, and that part is fixed when the skin
is bound. Everything else follows at once, with no new shader. The seed varies
the settings a little, so two people with the same settings still differ.
None of them looks at the skin's color, apart from how a line or a mark shows on it.

## Other people's characters

`addSkin` does not throw for a hand it cannot fit. It leaves the mesh as it was,
warns once in the console, and returns the same handle with every control
harmless and the reason in `skin.skipped` (`null` when all is well). Only a
setting out of range throws, as a `RangeError`, or an unknown name given to `set`.

Refused: no points, a material that is not Standard or Physical (`addWhorl`
also takes `MeshToonMaterial`), several materials on one mesh, a geometry or material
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

Hair is not drawn.

For nails, rings and the like, another layer can lower `skinBare` (0 to 1) right
after `#include <normal_fragment_maps>`, inside `#ifdef SKIN_BARE`.
