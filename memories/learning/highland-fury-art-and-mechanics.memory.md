---
id: "d20hf03"
title: "Highland Fury unified game design, wool-felt art direction, and verification"
description: "Unified Beach Cows + Fury Fluff game in games/highland-fury (ports 5210/5211): approved wool-felt stop-motion organic-weird aesthetic, Highland cow brushing and cross-generation lineage pedigree, meadow restoration, Anger/Rage Charge, rival farmer & bull luring, and verification baseline."
type: "learning"
strength: 1
created: 2026-12-28
modified: 2026-12-28
source: "highland-fury-implementation"
tags: [highland-fury, art-direction, wool-felt, stop-motion, lineage, brushing, threejs, balance]
---

## Unified Game Scope (`games/highland-fury`)

- Merged the strongest systems from the Beach Cows and Fury Fluff prototypes into one playable 3D Three.js game (`games/highland-fury`, dev port `5210`, preview port `5211`) without modifying existing games.
- **Brushing & Cross-Generation Lineage:** All Gen 1 founders (`Mairi` × `Torquil`) and Gen 2 calves (`Bramble`, `Peatling`) share articulated Highland cow silhouettes (curved ivory-to-charcoal horns, blush-beige muzzles, stubby dark-charcoal hooves, wide expressive white eyes peeking beneath 11 shaggy eye-fringe locks). Brushing (`B` / Right-Click) physically parts the eye fringe, boosts friendliness and Seaside Fair worth, and propagates inherited pedigree multipliers (`1.0x -> 1.65x`) down to Gen 2 calves, viewable live in the `[L]` Highland Lineage & Pedigree panel.
- **Playable Intro & Core Loop:** Interactive 3-part intro (`farm_groom` → `farm_raid` → `coastal_path`) with a `Skip to Beach` button, transitioning into the coastal pasture loop: restore 8 scarred meadow patches with Golden Seeds, keep Herd Fair Value above competing farmers `Jed` & `Mae`, fend off scrappy robotic mowers, provoke Rival Bull `Barnacle` (`Q`) into crashing into mowers, manage Highland Anger / Rage Charge (`Space` / `Shift` calm), survive the surging tide & Final Wave, and escort the herd through the North Gate.

## Approved Visual Aesthetic (`"Organic, hq wierd"`)

- **Wool-Felt / Stop-Motion Handcrafted Look (zero glossy plastic):** High-roughness matte procedural textures (needle-felted wool coats in ginger, cinnamon, burnt-sienna, and honey-blonde; knit sweaters; tweed flat caps; weathered driftwood; coastal roof shingles; riveted galvanized matte tin with glowing red LED eyes and rust-orange wheels for robotic mowers; mossy wildflower turf and warm coastal sand) lit by overcast coastal daylight, muted slate-blue sea mist, and soft rim light.
- **Adaptive Audio (`@demos/audio` + Tone.js):** Sea-mist pink-noise wind bed, deadpan folk-weird plucks/drone, wooden bristle brush-swish & snort foley, `HarmonicEngine`, `LoopVoice`, and Rage Charge `DropRig`.

## Verification Baseline & Follow-up

- Verified with `pnpm --filter highland-fury test` (15/15), `pnpm --filter highland-fury bots` (6/6 40-seed D20 gates: `idle` 0/40, `careful` 40/40, `greedy` 26/40, 0 timeouts, 100% deterministic), `pnpm --filter highland-fury qa` (Playwright WebGL + 3 screenshots + GPU restart leak check + 0 console errors), `pnpm check` (`lint`, `typecheck`, `test`, `build`, `scan:public` 0 findings), `pnpm check:plugins --require-installed`, and `pnpm audit` (0 vulnerabilities).
- **Follow-up:** Render the optional pitch / intro MP4 separately on the local GPU host after playtest sign-off.
