# Three.js DCE

A **library** [dynamic core extension](index): it shares the [three.js](https://threejs.org/) 3D library with every extension that draws in three dimensions.

| | |
|---|---|
| id | `three` |
| package | `@kwirthmagnify/kwirth-dce-three` |
| sides | front only |
| source | `dces/three` in the kwirth repo |

three.js weighs around 580 KB, and each extension that bundled it added that much to what the browser downloads. With the DCE it is there once. The [Topology](/0.6.31/guide/extensions/plugins/topology) channel requires it, so it is installed wherever Topology is; the desktop app brings both.

## What it provides

```ts
interface IThree {
    readonly id: string
    readonly THREE: typeof import('three')
}
```

**`THREE`** is the library's whole namespace, untouched: you use it as the three.js documentation says.

## Consuming it

```json
"requiresExtension": [{ "extensionType": "dce", "id": "three", "minVersion": "0.1.0" }]
```

```ts
import { getDce } from '@kwirthmagnify/kwirth-common-front'
import type * as ThreeNamespace from 'three'   // types only: 'three' and '@types/three' as devDependencies

// The package does not carry types, so declare the part you use
interface IThree {
    readonly id: string
    readonly THREE: typeof ThreeNamespace
}

const { THREE } = getDce<IThree>('three')

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000)
```

Kwirth loads every DCE **before** any plugin, so reading it at module level is safe.
