# `@demos/quality`

Shared adaptive graphics for D20 browser games. The production gate and game template can depend on this package without importing game code.

Import from `@demos/quality`. The package has no runtime dependency beyond `zod` from the workspace catalog.

## Recommended game integration

```ts
import {
  AdaptiveSession,
  extractGpuRenderer,
  QUALITY_OVERRIDE_LABELS,
  QUALITY_OVERRIDES,
  type AdaptiveView,
  type QualityOverride,
} from "@demos/quality";

const session = new AdaptiveSession({
  storageKey: "my-game/quality",
  gpuRenderer: extractGpuRenderer(renderer.getContext()),
});

// Settings UI: Auto / Mobile / Low / Medium / High / Ultra
for (const id of QUALITY_OVERRIDES) {
  addOption(id, QUALITY_OVERRIDE_LABELS[id]);
}

function setQuality(override: QualityOverride) {
  session.setOverride(override, extractGpuRenderer(renderer.getContext()));
}

function frame(dtSec: number) {
  const adaptive = session.step(dtSec);
  applyPreset(session.preset);
  applyAdaptive(adaptive.view, adaptive.pixelRatio);
}
```

`AdaptiveSession.step` publishes `window.__ADAPTIVE_QUALITY__` for QA, including `frameCount`, a recent `frameTrace` of game-loop intervals in milliseconds, `targetFps`, and `fpsPolicy`. First-person hands stay at LOD0 in the game renderer; `view.lodBias` is for world meshes only.

## Auto preset

`probeQualityPreset(override, gpuRenderer)` still resolves a manual override immediately.

When the override is `auto`, call `bootAdaptiveQuality({ storageKey, gpuRenderer })`, `mapCapabilityToPreset(collectCapabilitySignals(gpuRenderer))`, or the async `probeCapability(gpuRenderer)`:

- GPU tier from `WEBGL_debug_renderer_info`, WebGPU adapter info, a small known-GPU table, then a micro-benchmark fallback
- `hardwareConcurrency` and `deviceMemory`
- viewport size × device pixel ratio, touch, and coarse pointer
- battery level, charging, Save-Data, and `prefers-reduced-motion` when the browser exposes them

The result is `mobile`, `low`, `medium`, `high`, or `ultra`. If the game canvas does not expose a renderer string, `extractGpuRenderer` probes a temporary context. A missing renderer on desktop stays Ultra rather than falling through to Medium.

`bootAdaptiveQualityAsync` also reads WebGPU, the benchmark fallback, and the Battery API. Prefer it at startup when the game can await a probe.

## Runtime governor

`new AdaptiveSession({ storageKey, gpuRenderer })` or `new AdaptiveGovernor({ preset, override, basePixelRatio })` watches p90 frame time over about 2 seconds, and p99 hitches above 48 ms.

- Drop one step after 2 seconds below the target frame time, or sooner when p99 hitches while p90 is also off target
- Raise one step after 8 seconds at or above the target frame rate, and only while p99 still has headroom
- Step order: resolution scale, DPR cap, post-FX, particles, shadows, draw distance/fog, then LOD bias
- If every knob is already cut and p90 is still below target, Auto demotes Ultra → High → Medium → Low
- Values ramp, so fog, far plane, resolution, and LOD bias do not pop
- Any override other than `auto` disables quality stepping. A manual tier still wins.
- Optional `fpsPolicy: "pace"` applies on a mobile device, including when the player picks Low or another manual tier. It locks 40 fps, then 30 fps, before quality steps drop. Desktop stays on the quality policy and 60 fps.

`AdaptiveView` fields the game should apply:

| Field | Meaning |
| --- | --- |
| `resolutionScale` | Multiplier on the capped pixel ratio |
| `dprCap` | Current DPR ceiling |
| `postScale` | `1` keeps post-FX; below `0.5` use the lite path |
| `particleScale` | Particle / foliage density multiplier |
| `shadowScale` | Below `0.75`, disable dynamic shadows |
| `farScale` / `fogScale` | Draw distance and fog density multipliers |
| `lodBias` | World LOD bias; keep first-person hands at LOD0 |

`pixelRatio` on the session frame is the value to pass to `renderer.setPixelRatio`.

## Persistence

- Manual override: `loadQualityOverride` / `saveQualityOverride`
- Settled Auto level per device fingerprint: `loadSettledLevel` / `saveSettledLevel`
- Fingerprint: `deviceFingerprint({ gpuRenderer, viewportWidth, viewportHeight, devicePixelRatio })`

A manual override always wins over the settled level. `AdaptiveSession` writes the settled preset and governor step after Auto converges.

## Settings labels

`QUALITY_OVERRIDES` is `["auto", "mobile", "low", "medium", "high", "ultra"]`.
`QUALITY_OVERRIDE_LABELS` maps those ids to Auto, Mobile, Low, Medium, High, and Ultra.

## QA renderer override

`?qaGpu=` feeds a renderer string into Auto detection so a capability matrix can emulate a phone or laptop GPU on a workstation. Normal play ignores it when the query is absent. `readQaGpuOverride()` returns that string.
