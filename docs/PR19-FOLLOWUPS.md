# PR #19 follow-ups (visual upgrade review)

## Context

Merged visual upgrade: https://github.com/zotoio/D20-games/pull/19 (`7c43165457cb71a9d732ed6a7e9c1c9f7dc5c6ab`). Two review threads stayed unresolved; this note records the conclusions and fixes.

## Isle of Aegis — rifle ADS vs reticle

**Finding:** https://github.com/zotoio/D20-games/pull/19#discussion_r5066505835

**Conclusion:** Valid. The holographic reticle / lens sat at local Y `0.105`, while `rifle.sight` stayed at `0.116`. `weaponRig()` mounts the ADS joint at `sight`, and `WeaponView.animate()` places the weapon at `-ads.y` when aiming, so the reticle sat ~0.011 m below the camera firing axis. Hitscan still follows the camera, so shots read high of the optic.

**Fix:** Shared `RIFLE_ADS_Y = 0.105` for `rifle.sight`, lens, and reticle. Regression: `games/aegis-island/tests/weapons.test.ts`.

## Helios Drift — shared contact-shadow teardown

**Finding:** https://github.com/zotoio/D20-games/pull/19#discussion_r5066505831

**Conclusion:** Valid. Module-global pilot and fauna shadow geometry/materials had no dispose path. `PilotRig.dispose()` and `Fauna.dispose()` freed other GPU objects but left those shared allocations on a still-live renderer.

**Fix:** `SharedContactShadow` in `@demos/render` (`packages/render/src/grade.ts`) with retain/release refcounting. Pilot and terrestrial fauna each retain once per live rig and release on dispose; the last release frees the GPU pair. Regression: `packages/render/tests/render.test.ts`. `SharedContactShadow` declares its readonly `opacity` field separately and assigns it in the constructor, so native Node can load the entry point. `games/helios-drift/tests/render-entry.test.ts` checks this with a separate Node process.

## Out of scope

Do not add generated TRELLIS.2 models or Stable Audio 3 sounds to showcase games here. Keep public-repo hygiene: no private machine details or secrets in notes or artifacts.
