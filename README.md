# Whorl

Fingerprints, palm prints and creases for 3D hands in Three.js. No textures, no UVs.

![Many hands rising out of cloud, each with its own prints](images/sky.jpg)

```
npm install whorl-three whorl-creases three
```

```js
import {addRidges} from 'whorl-three'
import {addCreases} from 'whorl-creases'

const whorl = await addRidges(handMesh, {side: 'right', print: 'W-0421'})
const creases = addCreases(handMesh, {whorl})
```

[Try it live](https://whorl.britonbaker.com)

**Using a coding agent?** Paste this:

> Add realistic fingerprints and palm creases to my character's hands with Whorl. Follow https://whorl.britonbaker.com/agents.md

## How a print is grown

![A fingertip with a loop print](images/fingertip.jpg)

Pick a loop, whorl or arch, and that sets which way the skin runs at every
point. Fill it with noise. Then let each point nudge its neighbors, over and
over, until stripes line up along the flow. Where stripes can't agree, a ridge
ends or splits, as on real skin.

The result is a height map the hand's own material shades, so it takes light
like the rest of the skin.

## Packages

| | |
| --- | --- |
| [`whorl-three`](packages/ridges) | Ridges on the fingers and palm. |
| [`whorl-creases`](packages/creases) | Palm lines, joint creases and knuckles. Works alone or with the ridges, which thin out beside each fold. |

## Hands it has been tried on

- [GNM Body](https://github.com/google/GNM) by Google. Its finger bones are found by name. The hand above and on the site.
- [Humanoit](https://github.com/azakhary/humanoit), with its joints passed in.
- Blender's CC0 [human base meshes](https://www.blender.org/download/demo-files/), realistic and stylized, once rigged.

## Work on it

```
cd packages/ridges && npm install && npm test
cd ../creases && npm install && npm test
```

MIT. Whorl began inside a fork of Humanoit, whose copyright line the license carries.
