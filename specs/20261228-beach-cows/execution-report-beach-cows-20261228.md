# Execution Report: Beach Cows (Stage 2 Playable Grey Box)

- **Spec**: `specs/20261228-beach-cows/spec-beach-cows-20261228.md`
- **Handoff Binding**: `specs/20261228-beach-cows/.zoto/spec-system/inception.spec-binding.json`
- **Checkpoint Reached**: `user-greybox-stop` (Stage 2 playable grey box complete; stopped for Andrew's playtest)
- **Date**: 2026-12-28

## Completed Subtasks

| ID | Deliverable | Verdict | Evidence |
|----|-------------|---------|----------|
| 01 | Data-driven content, seeded farm→path→beach world, fixed 1/60 s simulation (intro chapters, cows, seaweed/hay/grass, tide, seagulls, rival shotgun telegraph, Golden Bell gate win), and 40-seed bots | Verified | `games/beach-cows/src/game/sim.ts`, `pnpm --filter beach-cows bots` (6/6 gates PASS) |
| 02 | First-person grey-box Three.js stage (pointer lock + WASD), `@demos/audio` adaptive soundtrack for intro+contest, FP-readable HUD/objectives/exit markers, showcase page, and `d20-game.json` | Verified | `games/beach-cows/src/render/stage.ts`, `games/beach-cows/src/app/look.ts`, `games/beach-cows/d20-game.json` |
| 03 | Architecture/unit/audio Vitest suite, real-browser Playwright QA & first-person screenshot, README/brief/progress docs, and public-safe CRUX memory | Verified | `games/beach-cows/artifacts/qa/gameplay.png`, `games/beach-cows/README.md`, `memories/learning/beach-cows-greybox-decisions.memory.md` |

## Verification Summary

- **Bot balance gates (`pnpm --filter beach-cows bots`, 40 seeds)**:
  - `idle`: 0/40 wins, 3.00 hits/run, meanScore 21.95
  - `careful`: 40/40 wins, 0.13 hits/run, meanScore 401.55 (341–472)
  - `greedy`: 39/40 wins, 1.95 hits/run, meanScore 704.48 (458–804)
  - All 6 gates (`deterministic`, `no-endless-runs`, `idle-loses`, `careful-wins`, `risk-pays-sometimes`, `risk-costs-sometimes`) **PASS**.
- **Unit, architecture, and audio tests (`vitest`)**: 3 files, 18/18 tests **PASS**.
- **Real-browser Playwright QA (`pnpm --filter beach-cows qa`)**: scene draw, WASD movement, core feeding & rival warning loop, win end card, 3x restart with exact zero GPU geometry leak (`76 -> 76`), showcase landing page, and clean console (`[]`) **ALL PASS**.
- **Plugin & CRUX memory verification (`pnpm check:plugins --require-installed`)**: all 3 user-level plugins verified (`open-game-studio@1.2.0`, `crux-compress@2.11.8`, `zoto-spec-system@0.10.0`), 3 CRUX memories indexed, zero vendoring.

## Deferred Until After Andrew's Playtest

- Stage 3 fun sign-off (Andrew plays three rounds and gives feedback)
- Stage 4 game feel tuning pass
- Stage 5 lighting, sky dome, and shoreline water reflections
- Stage 6 detailed 3D cow/farmer/gull/beach art
- Stage 7 VFX and soundtrack mix polish
- Stage 8 rendered showcase intro video (MP4 + poster) embedded in `games/beach-cows/README.md`
