# Fury Fluff — Progress Log

## Current Stage

- **Active stage:** D20 Stage 2 — Playable Grey Box (stopping after Stage 2 for Andrew's playtest)
- **Stage 1 (Pitch & Brief):** Complete — recorded delegated brief accurately in `design/game-brief.md`
- **Stage 2 (Grey Box + Bots + Adaptive Audio):** In progress
- **Stage 3 (Fun Check):** **NOT DONE / PENDING ANDREW'S PLAYTEST** — do not mark passed without Andrew playing
- **Stages 4–8 (Feel polish, Lighting, Real 3D Art, Full VFX, `zoto` GPU Intro Video MP4):** **DEFERRED** until after Andrew's playtest (`zoto` GPU is currently prioritized for an urgent video)

## Decisions Made

1. **Delegated concept provenance:** Preserved Andrew's exact prompt (`"Chase D20 bot to build something worthwhile, fluffy and angry"`) and noted that the concept was chosen for him rather than pre-approved in detail.
2. **Unused ports:** Assigned `127.0.0.1:5208` (dev) and `127.0.0.1:5209` (preview) to avoid conflicts with existing games (`5188`, `5200`/`5201`, `5204`/`5205`) and Beach Cows PR #24 (`5206`/`5207`).
3. **Hardware & stack probe (2026-12-28):** Ran D20 `probe_hardware.mjs` (linux x64, 16 GB RAM, no local NVIDIA GPU, Node `v22.24.0`, pnpm `10.33.4`, Python `3.12.3`, ffmpeg `6.1.1`) and `check_stack.mjs three tone --commercial` (`OK`). Reusing shared workspace packages (`@demos/core`, `@demos/audio`, `@demos/showcase-ui`, `@demos/testkit`) with zero new npm dependencies.
4. **Pure deterministic sim:** Keeping `src/content` and `src/world` free of Three.js and the DOM, and keeping `src/game/sim.ts` strictly deterministic (`SeededRng`, fixed `1/60 s` step) so D20's `run_bots.mjs` checks 40 seeds directly.
5. **User-level plugins only:** Verified `open-game-studio@1.2.0`, `crux-compress@2.11.8`, and `zoto-spec-system@0.10.0` installed at user level; zero plugin files vendored into `D20-games`.

## Pending / Deferred Items

- [ ] Andrew's Stage 3 Fun Check playtest (3 rounds — *"Did you want a fourth?"*)
- [ ] Detailed fur/meadow 3D art, lighting & reflections (Stages 5–6)
- [ ] Creative intro video MP4 rendered on `zoto` RTX 4090 with mixed adaptive audio (Stage 8; blocked on playtest + `zoto` GPU availability)
