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
| `contrast` | `1` | Scales the difference in lightness. 0 uses the back colour, 1 uses the estimate, 2 doubles the difference. |
| `palm` | worked out | Choose the palm colour directly. Change it with `tone.set(back, contrast, palm)`. Pass `null` as the third argument to return to the estimate. |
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

The starting estimate for palm lightness is 46.5 + 0.262 × the lightness
of the back of the hand in CIELAB L*. It comes from a least squares fit to
15 pairs of palm and inner forearm measurements in [Phan et al., Table 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC8942554/).
The palm stays at least as light as the back.

That study's darkest forearm was 36.74 L*. At lower lightness the original
estimate made some palms look too pink and pale. We checked the demo hand
against paired measurements in the [International Skin Spectra Archive](https://www.nature.com/articles/s41597-025-04857-5).
For 13 subjects whose hand backs were within 4 L* of the demo colour,
the median palm measured 43.7 L*. We chose a warmer base swatch at 46 L*.
With variation from the skin shader, the centre of the unlit demo palm
measured about 44.6 L*. The adjustment fades out smoothly by 44 L* on the back.

With `color: '#5a3626'`, normal contrast now gives `palm: '#7f6956'`.
You can use an explicit palm colour to keep the same result across versions.

## Limits

- 15 people is few. Resampling them puts the slope anywhere from 0.07 to 0.46.
- They were measured on the inner forearm, not the back of the hand, which
  sees more sun and is usually darker.
- The darker preset uses a small reference sample. People with similar skin
  on the backs of their hands can have quite different palms.
- The colour of the creases, the red of the fingertips and the position of
  the transition at the wrist were matched by eye to photographs.
- The pink of light palms was set from three photographs of palms and one of a
  palm beside its wrist, not from measurements of people.
- Albedo is treated as if it were the measured skin colour.
- Freckles, dark patches on the palm and nail bands are not drawn.
