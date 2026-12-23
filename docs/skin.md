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
| `age` | 0 to 1 | .35 | 0 a child, .35 a young adult, 1 very old. Slack folds, fewer fine lines, age spots |
| `dryness` | 0 to 1 | .35 | 0 oily, 1 dry: deeper, darker lines, pale flakes, less shine |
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

Not drawn: hair.

For nails, rings and the like, another layer can lower `skinBare` (0 to 1) right
after `#include <normal_fragment_maps>`, inside `#ifdef SKIN_BARE`.
