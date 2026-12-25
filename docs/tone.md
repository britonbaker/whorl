# Palm color

> This page is about one layer on its own, `addTone`. With `addWhorl`, which most people want, its settings go under `tone: {}` and its handle is `whorl.hands[i].tone`. Start with [AGENTS.md](../AGENTS.md).

Palms are paler than the backs of hands, and the darker the skin the bigger
the difference. A hand painted in one flat colour gets this wrong for most
people. This layer colours the palm from the colour of the back.

```js
import {addRidges} from 'whorl-three'
import {addTone} from 'whorl-three'

const whorl = await addRidges(mesh)
const tone = addTone(mesh, {whorl, color: '#5a3827'})   // the back of the hand
tone.palm             // the palm colour it chose
tone.set('#e0ae90')   // another person; nothing is rebuilt
tone.dispose()
```

| Option | Default | |
| --- | --- | --- |
| `whorl` | none | The handle from `addRidges`. Friction ridges grow on the same skin that is pale, so its fit says where the palm side is. |
| `color` | the material's | Colour of the back of the hand. |
| `contrast` | `1` | 0 is one flat colour, 1 the measured average, up to 2. |
| `palm` | worked out | A palm colour of your own, for skin that is not a person's. `tone.set(back, contrast, palm)` changes it later. |
| `creases` | `1` | How much pigment gathers in the folds. Needs Whorl, which says where they are. |
| `blood` | `1` | How red the fingertips and pads are. |
| `seed` | `0` | Moves the uneven patches about. |
| `volar` | from Whorl | Without Whorl: one number per vertex, 1 on the palm side. |

`tone.nail` is a matching nail colour for whatever draws the nails.

## The model

One number per point says how much of the back of the hand's pigment is
left. It is 1 on the back, a little more over the joints, and near 0 in the
middle of the palm. It fades in over about a centimetre at the
palm's outer sides, the mound of the thumb included, and over the wrist. Folds and the
furrows between ridges hold more. Everything scales with how pigmented the
hand is. On light skin the folds are a little darker and warmer instead.
A light palm is as light as the back but a little pinker, most of all on the
fingertips and pads.

How light the palm is comes from two fitted numbers: palm L* = 46.5 +
0.262 x L* of the skin elsewhere, never darker than that skin. It is a
least squares fit to 15 people, Table 1 of
[J. Biomed. Opt. 27(3) 036002](https://pmc.ncbi.nlm.nih.gov/articles/PMC8942554/).

## Limits

- 15 people is few. Resampling them puts the slope anywhere from 0.07 to 0.46.
- They were measured on the inner forearm, not the back of the hand, which
  sees more sun and is usually darker.
- Hues, creases and knuckles on dark skin were matched by eye to photographs of six dark hands. No published measurements of palm color were found.
- Only lightness was measured in people. The hues, the crease colour and the
  red of the fingertips are set by eye. Where the palm turns brown was matched by
  eye to photographs of five dark-skinned hands.
- The pink of light palms was set from three photographs of palms and one of a
  palm beside its wrist, not from measurements of people.
- Albedo is treated as if it were the measured skin colour.
- Freckles, dark patches on the palm and nail bands are not drawn.
