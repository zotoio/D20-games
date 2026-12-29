# Fury Fluff — Progress Log

## Current Stage

- **Active stage:** D20 Stage 2 — Playable Grey Box (**COMPLETE — stopped here for Andrew's playtest**)
- **Stage 1 (Pitch & Brief):** Complete — recorded delegated brief accurately in `design/game-brief.md`
- **Stage 2 (Grey Box + 40-Seed Bots + Adaptive Audio + Browser QA):** Complete
  - 40-seed D20 `run_bots.mjs`: `idle` 0/40 wins, `careful` 40/40 wins (0.40 hits/run, mean score 9033.2), `greedy` 15/40 wins (1.85 hits/run, best score 11361, 13/40 seeds beating careful) — **6/6 gates PASSED**
  - Unit, architecture, audio, and storage tests: **12/12 PASSED**
  - Playwright browser playtest QA (`scripts/qa.mjs`): **9/9 checks PASSED**, 0 console/page errors, flat GPU geometry count across restart (6 → 6), screenshot saved to `artifacts/media/greybox-gameplay.png`
- **Stage 3 (Fun Check):** **NOT DONE / PENDING ANDREW'S PLAYTEST** — awaiting Andrew playing three rounds (*"Did you want a fourth?"*)
- **Stages 4–8 (Feel polish, Lighting, Real 3D Art, Full VFX, `zoto` GPU Intro Video MP4):** **DEFERRED** until after Andrew's playtest (`zoto` GPU is currently prioritized for an urgent video)

## Decisions Made

1. **Delegated concept provenance:** Preserved Andrew's exact prompt (`"Chase D20 bot to build something worthwhile, fluffy and angry"`) and noted that the concept was chosen for him rather than pre-approved in detail.
2. **Unused ports:** Assigned `127.0.0.1:5208` (dev) and `127.0.0.1:5209` (preview) to avoid conflicts with existing games (`5188`, `5200`/`5201`, `5204`/`5205`) and Beach Cows PR #24 (`5206`/`5207`).
3. **Hardware & stack probe (2026-12-28):** Ran D20 `probe_hardware.mjs` (linux x64, 16 GB RAM, no local NVIDIA GPU, Node `v22.24.0`, pnpm `10.33.4`, Python `3.12.3`, ffmpeg `6.1.1`) and `check_stack.mjs three tone --commercial` (`OK`). Reused shared workspace packages (`@demos/core`, `@demos/audio`, `@demos/showcase-ui`, `@demos/testkit`) with zero new npm dependencies.
4. **Pure deterministic sim & data-driven tables:** `src/content`, `src/world`, and `src/game` stay completely free of Three.js, DOM, `Math.random`, and hardcoded entity IDs (verified by `tests/architecture.test.ts`).
5. **User-level plugins only:** Verified `open-game-studio@1.2.0`, `crux-compress@2.11.8`, and `zoto-spec-system@0.10.0` installed at user level; zero plugin files vendored into `D20-games`.

## Pending / Deferred Items

- [ ] Andrew's Stage 3 Fun Check playtest (3 rounds — *"Did you want a fourth?"*)
- [ ] Detailed fur/meadow 3D art, lighting & reflections (Stages 5–6)
- [ ] Creative intro video MP4 rendered on `zoto` RTX 4090 with mixed adaptive audio (Stage 8; blocked on playtest + `zoto` GPU availability)
