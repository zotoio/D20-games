# Spec: Beach Cows (Stage 2 Playable Grey Box)

## Status
Completed (Stage 2 Grey Box — Stopped at `user-greybox-stop` for Playtest)

## Overview
Build the Stage 2 playable grey-box version of **Beach Cows** in `games/beach-cows` inside `zotoio/D20-games`, following [artifacts/d20-inception-brief.md](../../artifacts/d20-inception-brief.md) and [artifacts/d20-inception-plan.md](../../artifacts/d20-inception-plan.md).

`REQUIREMENTS_GATE: satisfied` — Andrew approved the inception brief and plan on 2026-12-28 ("Okay. Good to go."), added computer-controlled competing farmers carrying shotguns on the beach, gave final direction: "Just make it fun.", then requested Seaside Fair / Golden Bell narrative with a playable intro and clear leave/win conditions, and first-person camera ("Let's change it to be first person.").

**Stage Alignment (Open Game Studio / D20 §4):**
- **Stage 1 (Pitch)**: Captured in `artifacts/d20-inception-brief.md`.
- **Stage 2 (Grey box — executed now, subtasks 01–03)**: First-person playable grey box with farmyard → path → beach intro, Seaside Fair Golden Bell contest (8 feeds / ≥2 per cow / beat rivals / escort through marked gate), tide/seagull/rival shotgun loop, adaptive `@demos/audio` for intro + contest, win/lose/restart, 40-seed bot gates, and browser QA verification. **Stop at `user-greybox-stop` checkpoint for Andrew's playtest.**
- **Stages 3–8 (Deferred until after Andrew's playtest)**:
  - Stage 3: Fun check (user-only sign-off; three rounds, wants a fourth).
  - Stage 4: Game feel polish (squash/hit-stop/tuning after playtest feedback).
  - Stage 5: Lighting and reflections on boxes (`worlds-and-atmosphere`).
  - Stage 6: World art, characters, and biomes (no paid/slow `ai-asset-pipeline` work before Stage 3 passes).
  - Stage 7: Full VFX and adaptive audio mix polish.
  - Stage 8: Multi-round playtest and `zoto`-rendered intro video (MP4 + poster) embedded in `games/beach-cows/README.md`.

## Key Decisions
- **Reuse workspace packages**: Build on `@demos/core`, `@demos/audio`, `@demos/showcase-ui`, and `@demos/testkit` plus catalog `three`, `tone`, and `zod`. Add zero new third-party dependencies.
- **Strict layer stack**: Keep `src/content` and `src/world` free of Three.js and the DOM; run simulation at a fixed `1/60 s` step with `SeededRng` (no `Math.random` in rules/world) so unit tests and the D20 `run_bots.mjs` 40-seed harness run deterministically headlessly.
- **First-person camera**: Mouse look with pointer lock (click-drag / edge-turn fallback), WASD relative to facing, crosshair, FP hands with carried food, billboarded cow hunger bars/names, ground shotgun cones + floating SHOTGUN markers, and a glowing exit gate banner.
- **Seaside Fair narrative**: Playable farmyard → path → beach intro; persistent objectives; Golden Bell win via gate escort; explained lose states.
- **Stylized non-graphic rival farmers**: Two computer-controlled rival farmers forage food, feed cows for competing points, and telegraph shotgun blasts with a clear ground aim cone, audio warning, and lock-on window before firing a cartoonish knockback puff.
- **Basic adaptive soundtrack in Stage 2**: Wire `@demos/audio` + Tone.js for intro and contest moods.
- **Stop after Stage 2**: Defer detailed art, lighting/reflections, and `zoto` MP4 intro video until after Andrew's playtest.

## Requirements
1. Single-player **first-person** 3D browser game in `games/beach-cows` using Three.js with real-metre flat grey-box geometry and clear semantic colours.
2. Playable intro (~60–90s): farm breakfast feed → seagull raid through open gate → coastal path dash + seaweed → beach arrival with rival announcement.
3. Three data-driven cows with hunger meters; starving cows wander off.
4. Data-driven food types: tide-washed seaweed plus hay/grass; cyclic tide washes.
5. Seagulls steal food; defensive cows chase them away.
6. Competing farmers with telegraphed non-graphic shotguns.
7. Beach win: 8 feeds, ≥2 per cow, beat rival score, then lead ≥2 cows through the marked north gate before high tide; Golden Bell ending vignette. Lose on tide deadline / hearts / wandered cows with explained end card. Instant restart (`R`). Controls: mouse look + WASD + Space dash + E toss/feed + M mute. Passing 40-seed D20 bot gates.
8. Adaptive soundtrack via `@demos/audio` for intro and contest with mute toggle and clean `dispose()`.
9. Showcase integration, README with verbatim prompts + pending MP4 note, brief/progress docs, passing `pnpm check` & browser QA first-person screenshot, and a public-safe CRUX memory.

## Subtask Manifest

| ID | File | Subagent | Dependencies | Phase | Status |
|----|------|----------|-------------|-------|--------|
| 01 | `subtask-01-beach-cows-sim-and-content-20261228.md` | generalPurpose | — | 1 | Completed |
| 02 | `subtask-02-beach-cows-greybox-3d-and-audio-20261228.md` | generalPurpose | 01 | 2 | Completed |
| 03 | `subtask-03-beach-cows-qa-docs-and-memory-20261228.md` | generalPurpose | 02 | 3 | Completed |

## Subtask Dependency Graph

```mermaid
graph TD
    S01[01: Sim, Content & Bots] --> S02[02: Greybox 3D, Audio & HUD]
    S02 --> S03[03: QA, Docs & CRUX Memory]
```

## Execution Order

### Phase 1
| ID | Subagent | Description |
|----|----------|-------------|
| 01 | generalPurpose | Scaffold `games/beach-cows`, data tables, seeded beach world, fixed-step simulation (cows, food, tide, gulls, rival farmers with shotguns), and 40-seed bot gates |

### Phase 2 (after Phase 1)
| ID | Subagent | Description |
|----|----------|-------------|
| 02 | generalPurpose | Flat grey-box Three.js stage, `@demos/audio` adaptive soundtrack & musical SFX, HUD, controls, restart, showcase page, and `d20-game.json` |

### Phase 3 (after Phase 2)
| ID | Subagent | Description |
|----|----------|-------------|
| 03 | generalPurpose | Architecture/unit tests, browser Playwright QA & screenshots, README/brief/progress docs, and public-safe CRUX memory |

## Definition of Done
- [x] All Stage 2 subtasks (01–03) completed and verified
- [x] D20 40-seed bot balance check (`run_bots.mjs`) passes all gates
- [x] `pnpm check` (lint, typecheck, test, build, scan:public) and `pnpm check:plugins --require-installed` pass
- [x] Browser QA verifies the playable core loop cleanly and captures a gameplay screenshot
- [x] Game README includes Andrew's verbatim prompts and notes deferred lighting/art/MP4 intro video; public-safe CRUX memory saved and indexed

## Execution Notes
Stage 2 grey-box execution completed on `cursor/beach-cows-greybox-adad` (PR #24, preserved untouched for playtesting).

### Follow-Up Requirements (Stacked Branch `cursor/beach-cows-gloss-lineage-adad` / PR #26)
- Andrew: *"Make it pitch photo gloss and build. Another key mechanic is brushing cows to make them more friendly and therefore much more valuable. And for their lineage"*
- Andrew (2026-12-28 6:44 PM AEDT): *"Also, all cows must have highland style shape including horns and hair over eyes ready for brushing."*
  - Every cow and calf uses an unmistakable Scottish Highland cow silhouette: shaggy layered coat locks, wide curved sweeping Highland horns on adults (smaller curved horn buds on calves, with subtle deterministic lineage variation), and long fringe/hair hanging over the eyes ready for brushing.
  - Brushing (`F` / Left-Click) visibly parts and combs the eye fringe neat, sleekens the shaggy coat locks, and raises PBR `MeshPhysicalMaterial` `clearcoat` / specular sheen alongside Friendship (`0–100%`) and Fair Value (`$`).
  - Pitch-ready real-engine trailer (`videos/pitch-trailer.mp4`) captured directly from the production build and cut to a beat-locked 120 BPM sequenced coastal soundtrack (`scripts/pitch-music.mjs`, `scripts/pitch-video.mjs`).
