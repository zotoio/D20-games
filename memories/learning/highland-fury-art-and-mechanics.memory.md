---
id: "d20hf03"
title: "Highland Fury unified game design, wool-felt art direction, and verification"
description: "Unified Beach Cows + Fury Fluff game in games/highland-fury (ports 5210/5211) pushed to max polish: approved wool-felt stop-motion organic-weird aesthetic, Gen 1->2->3 lineage perks, stop-motion particle & impact feel, 5-state adaptive audio, Golden Bell Award Ceremony, and optional zero-404 zoto asset hooks."
type: "learning"
strength: 2
created: 2026-12-28
modified: 2026-12-28
source: "highland-fury-max-polish"
tags: [highland-fury, art-direction, wool-felt, stop-motion, lineage, brushing, threejs, tonejs, balance]
---

## Unified Game Scope (`games/highland-fury`)

- Merged the strongest systems from the Beach Cows and Fury Fluff prototypes into one playable 3D Three.js game (`games/highland-fury`, dev port `5210`, preview port `5211`) without modifying existing games.
- **Gen 1 → Gen 2 → Gen 3 Brushing, Lineage & Gameplay Perks:** Founders `Mairi` (*Salt-Whisperer*) × `Torquil` (*Fog-Browed*) → Gen 2 calves `Bramble` (*Moss-Horned*) & `Peatling` (*Tide-Staring*) → Gen 3 grand-calf `Heather` (*Wool-Titan*). All share articulated wool-felt Highland cow silhouettes (curved ivory-to-charcoal horns, blush-beige muzzles, stubby charcoal hooves, wide white eyes beneath 11 shaggy eye-fringe locks). Brushing (`B` / Right-Click) physically parts the eye fringe, spawns flying wool tufts, advances Coat Grade (`Tangled` → `Combed` → `Show-Fluffed` → `Golden Fleece`), unlocks Calm-aura radius perks, and cascades inherited pedigree multipliers down Gen 1 → Gen 2 → Gen 3, culminating in the **Seaside Fair Golden Bell Award Ceremony** judging ledger.
- **Stop-Motion Craft & Zero Glossy Plastic (`org1.jpg`):** Matte procedural textures (`roughness 0.78–0.96`), pooled stop-motion particles (wool tufts, mower tin bolts/sparks, hoof dust, gull feathers, splinters, petals), motion-safe hit-stop & micro-shake, swaying sea-grass, rising multi-band sea-foam tide line, basalt cairns, crooked driftwood signposts, and soft contact shadows. Strictly NO TRELLIS.2 models and NO Stable Audio 3 sounds.
- **5-State Adaptive Audio (`@demos/audio` + Tone.js):** `croft` (windswept coastal intro), `grooming` (warm offbeat folk-weird groove), `raid` (urgent weathered-tin clatter + `HarmonicEngine`), `rage` (2-bar `LoopVoice` + `DropRig` ultra-bass drop), and `fanfare` (victory lead), plus optional Web Audio Qwen3-TTS voice-line playback.
- **Zero-404 Optional Runtime Asset Hooks (`public/assets/manifest.json`):** Strictly Zod-validated manifest (`OptionalAssetManifestSchema`) enabling drop-in Blender 5.2.1 hero GLBs (roughness-clamped via `GLTFLoader`), ComfyUI matte PBR maps, Qwen3-TTS OGG quips, and `public/media/intro.mp4` modal playback while staying 100% self-contained and deterministic by default.

## Verification Baseline

- Verified with `pnpm --filter highland-fury test` (unit + architecture + Gen 1->3 lineage + 5-state audio + Zod manifest), `pnpm --filter highland-fury bots` (6/6 40-seed D20 gates: `idle` 0/40, `careful` 40/40, `greedy` 23/40, 0 timeouts, 100% deterministic), `pnpm --filter highland-fury qa` (Playwright WebGL + 4 screenshots including Golden Bell Ceremony + GPU restart leak check + 0 console errors), `pnpm check` (`lint`, `typecheck`, `test`, `build`, `scan:public` 0 findings), `pnpm check:plugins --require-installed`, and `pnpm audit` (0 vulnerabilities).
