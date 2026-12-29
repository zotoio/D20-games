---
id: "ffgb01"
title: "Fury Fluff Stage 2 grey-box prototype decisions"
description: "Delegated Stage 1-2 grey-box prototype for Fury Fluff (ports 5208/5209), calm-vs-anger core loop, @demos/audio adaptive band, 40-seed bot gates, and deferred art/zoto MP4 awaiting Andrew's playtest."
type: "learning"
strength: 1
created: 2026-12-28
modified: 2026-12-28
source: "fury-fluff-stage-2"
tags: [fury-fluff, greybox, d20, adaptive-audio, ports, playtest]
---

## Provenance & Stage Boundary

- Started from Andrew's verbatim prompt `"Chase D20 bot to build something worthwhile, fluffy and angry"` with delegated concept selection (no claim of detailed pre-approval).
- Deliberately stops after D20 `game-director` **Stage 2 (Playable Grey Box)** so Andrew can playtest the core loop before Stage 3+ fun check, detailed 3D art (Stages 5–6), or the `zoto` RTX 4090 intro MP4 (Stage 8). `zoto` was not used while an urgent video had GPU priority.

## Architecture & Port Decisions

- Lives in `games/fury-fluff` on loopback ports `5208` (dev) and `5209` (preview), avoiding existing games (`5188`, `5200`/`5201`, `5204`/`5205`) and Beach Cows (`5206`/`5207`).
- Zero new npm packages added; reuses `@demos/core`, `@demos/audio`, `@demos/showcase-ui`, `@demos/testkit`, `three`, `tone`, and `zod` from the workspace catalog.
- Core loop balances calm seed-ferrying/planting (`WASD`, `Shift` Deep Breath) against Anger-fueled `Puff-Charge` (`F` / Click, which knocks mowers and breaks crates while scattering held seeds) and `Q` Angry Squeak baiting of Rival Furious Fluffies along red dashed telegraphed charge lanes into robotic mowers.
- Pure deterministic 60 Hz sim (`src/game/sim.ts`) passes all 6 D20 `run_bots.mjs` gates across 40 seeds (`idle` 0/40, `careful` 40/40, `greedy` 15/40 with higher peak score).
- Adaptive soundtrack (`src/audio/band.ts`) uses `@demos/audio` (`musicSeed`, `LiveSession`, `MusicalActionBus`, `EnginePart`, `HarmonicEngine`, `LoopVoice`, `DropRig`) across intro and gameplay states.
