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
- **Miniature Coastal Diorama & Tactile Materials (`org1.jpg`):** Sculpted pasture-to-beach heightfield (`src/world/terrain.ts`), multi-zone mossy/heather/sand/surf terrain, painted coastal sky dome + PMREM environment map, warm golden `PCFSoftShadowMap` sunlight, animated GLSL rolling whitecap ocean surf tied to `tideZ`, misty sea-cliff headlands, gabled shingled croft huts, 1,350+ instanced swaying 3D coastal grass tufts, lumpy fuzzy moss cushions, miniature wildflowers, scattered beach pebbles, and a motion-safe miniature tilt-shift pass. Wool-felt surfaces use `MeshPhysicalMaterial` (`roughness: 0.92`, `sheen: 0.85`, `sheenRoughness: 0.88`), cow eyes exclusively use glossy clearcoat (`roughness: 0.08`, `clearcoat: 1.0`), mowers use riveted weathered tin (`metalness: 0.65`, `roughness: 0.62`, emissive red LEDs).
- **5-State Adaptive Audio (`@demos/audio` + Tone.js):** `croft` (windswept coastal intro), `grooming` (warm offbeat folk-weird groove), `raid` (urgent weathered-tin clatter + `HarmonicEngine`), `rage` (2-bar `LoopVoice` + `DropRig` ultra-bass drop), and `fanfare` (victory lead), plus optional Web Audio Qwen3-TTS voice-line playback (strictly NO Stable Audio 3).
- **Zero-404 Rigged Diorama GLB Loader (`public/assets/manifest.json`):** Strictly Zod-validated manifest (`OptionalAssetManifestSchema`) supporting incoming ComfyUI (+ LoRA) → TRELLIS.2 → Blender 5.2.1 → SkinTokens GLBs (`highland-cow.glb`, `farmer.glb`, `robo-mower.glb`, `seagull.glb`, `coastal-hut.glb`, `farmer-brush.glb`) via `GLTFLoader` + `SkeletonUtils.clone` + `THREE.AnimationMixer` (`idle`, `walk`, `charge`, `brush`, `flap`) + `Cow_Fringe_Brushable` bone/node binding + automatic wool-felt/eye/tin PBR enhancement, plus optional ComfyUI maps, Qwen3-TTS quips, and `public/media/intro.mp4`.

## Verification Baseline

- Verified with `pnpm --filter highland-fury test` (4 files, 21 tests: architecture/safety, Gen 1->3 lineage/brushing/rage, 5-state audio, terrain heightfield, and rigged GLB loader hooks), `pnpm --filter highland-fury bots` (6/6 40-seed D20 gates: `idle` 0/40, `careful` 40/40, `greedy` 23/40, 0 timeouts, 100% deterministic), `pnpm --filter highland-fury qa` (13/13 Playwright WebGL checks + 5 screenshots including beach/surf & Golden Bell Ceremony + GPU restart leak check + 0 console errors), `pnpm check` (`lint`, `typecheck`, `test`, `build`, `scan:public` 0 findings), `pnpm check:plugins --require-installed`, and `pnpm audit` (0 vulnerabilities).
