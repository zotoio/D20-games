# Spec: Fury Fluff — Stage 1 & Stage 2 Grey-Box Prototype

- **Spec ID:** `20261228-fury-fluff-greybox`
- **Game path:** `games/fury-fluff/`
- **Scope:** D20 `game-director` Stage 1 (Pitch/Brief) and Stage 2 (Playable 3D Grey Box + Bot Balance Gates + Adaptive `@demos/audio` Soundtrack), stopping for Andrew's playtest.
- **Provenance:** Andrew's verbatim prompt `"Chase D20 bot to build something worthwhile, fluffy and angry"` with delegated concept selection; no claim of detailed pre-approval.

## Subtask Dependency Graph

```mermaid
flowchart LR
  S01[01: Brief & Scaffold] --> S02[02: Content & Seeded World]
  S02 --> S03[03: Deterministic Sim & Bots]
  S03 --> S04[04: 3D Grey-Box Renderer & HUD]
  S03 --> S05[05: Adaptive Audio Band]
  S04 --> S06[06: App, QA Hooks & Browser Playtest]
  S05 --> S06
  S06 --> S07[07: README, Manifest, Memory & Checks]
```

## Subtask Manifest

| # | Subtask | Deliverables | Status |
| --- | --- | --- | --- |
| 01 | Brief & Scaffold | `package.json` (ports 5208/5209), `vite.config.ts`, `tsconfig.json`, `index.html`, `play/index.html`, `design/game-brief.md`, `artifacts/game-progress.md`, `d20-game.json` | done |
| 02 | Content & Seeded World | `src/content/tuning.ts`, `src/content/entities.ts`, `src/content/palette.ts`, `src/world/meadow.ts` (Three-free, DOM-free, `SeededRng`) | pending |
| 03 | Deterministic Sim & Bots | `src/game/sim.ts`, `src/game/bots.ts`, `scripts/bots.mjs` passing all 6 D20 `run_bots.mjs` gates over 40 seeds | pending |
| 04 | 3D Grey-Box Renderer & HUD | `src/render/stage.ts` (flat semantic shapes, fluff puff scale, mower beacons, dashed rival charge lanes, disposable GPU resources), `src/ui/hud.ts`, `src/ui/style.css` (tutorial, title/win/lose screens, restart, reduced motion) | pending |
| 05 | Adaptive Audio Band | `src/audio/band.ts` using `@demos/audio` (`musicSeed`, `LiveSession`, `MusicalActionBus`, `EnginePart`, `HarmonicEngine`, `LoopVoice`, `DropRig`) with intro bed + musical gameplay SFX | pending |
| 06 | App, QA Hooks & Browser Playtest | `src/app/app.ts`, `src/app/storage.ts` (Zod-validated), `src/qa/hooks.ts`, `src/main.ts`, `src/showcase/main.ts`, `scripts/qa.mjs`, browser screenshot | pending |
| 07 | README, Manifest, Memory & Checks | `README.md` (verbatim prompt + pending `zoto` MP4 note), unit/architecture/bot tests, public-safe CRUX memory, `pnpm check` & `pnpm --filter fury-fluff qa` | pending |

## Definition of Done

- [ ] `games/fury-fluff` uses ports `5208`/`5209` and leaves Beach Cows and all existing games untouched.
- [ ] Pure downward layer architecture verified by `tests/architecture.test.ts` (no cycles, no upward imports, no Three/DOM in `content`/`world`, no `Math.random` in `content`/`world`/`game`).
- [ ] Complete 2–3 minute round playable start-to-finish with calm-vs-anger trade-off, seed planting, mower knocking, rival charge baiting, 3-step micro-tutorial, win/lose screens, and instant restart.
- [ ] Adaptive `@demos/audio` soundtrack plays on intro and gameplay with action sounds harmonizing into the music.
- [ ] D20 40-seed bot balance suite passes all 6 gates (`deterministic`, `no-endless-runs`, `idle-loses`, `careful-wins`, `risk-pays-sometimes`, `risk-costs-sometimes`).
- [ ] Playwright QA script verifies rendering, controls, planting, charging, win/lose/restart without GPU leaks, clean console, and captures a screenshot.
- [ ] `pnpm check` (`lint`, `typecheck`, `test`, `build`, `scan:public`) passes cleanly with zero secrets or private paths.
