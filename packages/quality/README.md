# `@demos/quality`

Shared adaptive graphics for D20 browser games. The production gate and game template can depend on this package without importing game code.

## Auto preset

`probeQualityPreset(override, gpuRenderer)` still resolves a manual override immediately.

When the override is `auto`, call `bootAdaptiveQuality({ storageKey, gpuRenderer })`, `mapCapabilityToPreset(collectCapabilitySignals(gpuRenderer))`, or the async `probeCapability(gpuRenderer)`:

- GPU tier from `WEBGL_debug_renderer_info`, WebGPU adapter info, a small known-GPU table, then a micro-benchmark fallback
- `hardwareConcurrency` and `deviceMemory`
- viewport size × device pixel ratio, touch, and coarse pointer
- battery level, charging, Save-Data, and `prefers-reduced-motion` when the browser exposes them

The result is `mobile`, `low`, `medium`, `high`, or `ultra`. If the game canvas does not expose a renderer string, `extractGpuRenderer` probes a temporary context. A missing renderer on desktop stays Ultra rather than falling through to Medium.

## Runtime governor

`new AdaptiveSession({ storageKey, gpuRenderer })` or `new AdaptiveGovernor({ preset, override, basePixelRatio })` watches p90 frame time over about 2 seconds.

- Drop one step after 2 seconds below the target frame time
- Raise one step after 8 seconds well above the target
- Step order: resolution scale, DPR cap, post-FX, particles, shadows, draw distance/fog, then LOD bias
- If every knob is already cut and p90 is still below target, Auto demotes Ultra → High → Medium → Low
- Values ramp, so fog, far plane, resolution, and LOD bias do not pop
- Any override other than `auto` disables the governor

First-person hands stay at LOD0 in the game renderer. The governor only publishes `lodBias` for world meshes.

## Persistence

- Manual override: `loadQualityOverride` / `saveQualityOverride`
- Settled Auto level per device fingerprint: `loadSettledLevel` / `saveSettledLevel`
- Fingerprint: `deviceFingerprint({ gpuRenderer, viewportWidth, viewportHeight, devicePixelRatio })`

A manual override always wins over the settled level.

## QA renderer override

`?qaGpu=` feeds a renderer string into Auto detection so a capability matrix can emulate a phone or laptop GPU on a workstation. Normal play ignores it when the query is absent. `readQaGpuOverride()` returns that string.
