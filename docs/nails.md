# Nails

> This page is about one layer on its own, `addNails`. With `addWhorl`, which most people want, its settings go under `nails: {}` and its handle is `whorl.hands[i].nails`. Start with [AGENTS.md](../AGENTS.md).

Draws fingernails: a curved plate with soft folds of skin round it, the pink
bed, a half moon, a thin cuticle and a pale free edge. The colors were set
against photographs of nails on light to dark hands.

```js
const whorl = await addWhorl(character, {nails: {polish: '#8c1c2e'}})

const {nails} = whorl.hands[0]
nails.polish('#f0c4cb', .6)   // a sheer coat
nails.polish(null)            // take it off
nails.shine = 2               // buffed
```

| Option | Default | |
| --- | --- | --- |
| `polish` | none | A color to paint them. `nails.polish(color, much)` changes it later; `much` is 0 to 1. |
| `shine` | `1` | 0 dull, 1 as nails are, 2 buffed. |
| `color` | from the skin | The color of the bed. |
| `seed` | from the print | The half moons and fine lines differ a little from hand to hand. |

## What it does with your mesh

- **No nails.** They are drawn on, sized to each finger. This is shading, so
  the outline stays smooth on a low-poly hand, and nothing is added to the
  mesh. They do not stick out past the fingertip.
- **Nails that are separate pieces**, lying on the finger in the same mesh.
  These are found and shaded where they are. The creases look for them by
  a rule of their own and draw no crease on them:
  [how](creases.md#nails-that-are-separate-pieces).
- **Nails or claws grown into the finger.** Left alone. If that is all of
  them, `whorl.notes` says so.
- **A color texture.** It usually has nails already, so none are drawn.
  `nails: true` draws them anyway, in the texture's own color.

Leave them out with `nails: false`. A mannequin or a robot may want that.
They work with `whorl.bake()`, `whorl.growth` and toon materials. Feet get none.
