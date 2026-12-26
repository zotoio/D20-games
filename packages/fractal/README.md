# @demos/fractal

Continuous fractal zooms and pooled procedural chunks, free of Three.js and the DOM so game rules, shaders and tests share the same maths.

## The parts

| Part | What it does |
| --- | --- |
| `layersAt(seed, depth, look?, out?)` | Evaluates `LAYERS` (4) overlapping fractal sheets at any non-negative `depth`. Each sheet fades in from weight 0, zooms through `SPAN`, and fades back to 0 before taking a new shape, so a zoom can run forever without floating-point precision loss or pops |
| `packLayers(layers, a, b)` | Packs `FractalLayer[]` into two flat `Float32Array` buffers (`LAYERS * 4` floats each) for GLSL `vec4[LAYERS]` uniforms without allocating |
| `FRACTAL_GLSL` | Drop-in GLSL chunk defining `uSheetA`, `uSheetB`, `fractalSheet(vec2, vec4, vec4)` and `fractalZoom(vec2) -> vec3(glow, edge, hue)`. Every division and `atan` is guarded against `0` and `NaN` |
| `sampleSheet`, `sampleField` | TypeScript mirror of `FRACTAL_GLSL` for unit tests and gameplay rules that sample the fractal field |
| `Chunks<T>` | Fixed-size ring pool of deterministically seeded procedural chunks (`restart`, `push`, `at`, iterable). Allocates once and reuses slots in place, with each chunk `k` seeded from `${seed}/${k}` |

## Use it in a game

```ts
import { blankLayer, Chunks, FRACTAL_GLSL, LAYERS, layersAt, packLayers } from "@demos/fractal";

// Pre-allocate once.
const layers = Array.from({ length: LAYERS }, blankLayer);
const packA = new Float32Array(LAYERS * 4);
const packB = new Float32Array(LAYERS * 4);

// Each frame: zero allocations.
layersAt(world.seed, zoomDepth, (gen) => ({ fold: 6, hue: (gen * 0.13) % 1 }), layers);
packLayers(layers, packA, packB);

// Pooled procedural segments ahead of the player.
const stretches = new Chunks(12, () => ({ a: 0, b: 0 }), (slot, k, rng) => {
  slot.a = k * 160;
  slot.b = slot.a + 160;
});
stretches.restart(world.seed);
stretches.push();
```

`games/prism-overdrive` uses `@demos/fractal` in `src/world/course.ts` (`Chunks<Stretch>`) and `src/render/sky.ts` (`FRACTAL_GLSL`, `layersAt`, `packLayers`).
