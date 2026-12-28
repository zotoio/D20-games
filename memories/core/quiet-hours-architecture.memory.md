---
id: "d20qh03"
title: "Quiet Hours architecture, 19 surreal mechanics, and branching narrative state"
description: "games/quiet-hours architectural decisions: 5-Act / 19-mechanic pure simulation registry, persistent narrative flags and Borrowed Hours NPC rewind memory, 4 distinct endings, Munsell charcoal/watercolour WebGL renderer, and procedural WebAudio."
type: "core"
strength: 1
created: 2026-12-28
modified: 2026-12-28
source: "quiet-hours-initial-build"
tags: [quiet-hours, narrative, munsell, webgl, webaudio, accessibility, branching]
---

## Game Overview & Layer Architecture

- `games/quiet-hours/` is a standalone D20 browser game (`dev` port `5206`, `start` port `5207`) built with zero new external dependencies (`@demos/core`, `@demos/showcase-ui`, `zod`, `@fontsource/*`).
- Strict downward layer stack enforced by `tests/architecture.test.ts`: `content -> narrative -> world -> render/audio/game -> ui -> app -> qa -> main.ts`. All dialogue, prose, reactive callbacks, Borrowed Hours rewind variants, and endings are centralized in `src/narrative/` and exported to `DIALOGUE_SCRIPT.md`.
- `src/content` and `src/world` contain zero DOM, WebGL, or `Math.random` calls; all 19 mechanics run on a fixed 1/60 s step via `FixedLoop` and `SeededRng`.

## Narrative State & 19 Mechanics

- Persistent state (`NarrativeState`, strict Zod save/load) tracks `truthsSpoken`, `debtsSettled`, `halvesReunited`, `hoursBorrowed`, `roomsRemembered`, `npcMemories` (including `rewindsWitnessed` for Act V's **Borrowed Hours** where Nora remembers each rewind), `emotionalState`, and per-scene outcomes across all 5 Acts.
- All 19 mechanics are registered in a typed `Record<MechanicId, MechanicFactory>` under `src/world/mechanics/`:
  - Act I: `booked_floor`, `split_shift`, `drifting_stop`, `choir_of_machines`
  - Act II: `misheard_street`, `wrong_lyric_weather`, `peeled_number`, `one_digit`, `missing_stair`
  - Act III: `switchboard_city`, `you_are_the_smell`, `ink_ground`, `symmetry_thief`
  - Act IV: `salt_and_silence`, `echo_cartographer`, `tide_ledger`, `unreliable_lighthouse`
  - Act V: `borrowed_hours`, `local_gravity_garden`
- Four distinct endings resolve in Scene 19 (`local_gravity_garden`): `shared_harbour`, `honest_morning`, `borrowed_loop`, and `quiet_fracture`.

## Visual, Audio & Safety Invariants

- Low-key **Ultra** default (`graphicsQuality: "ultra"`, with `"high"` and `"standard"` fallbacks) charcoal ink + cotton-paper tooth/fibres + domain-warped Munsell gouache WebGL renderer (`src/render/paper-gl.ts` + `src/render/ink-canvas.ts`) adapts smoothly across `overbooked` (`5PB`), `dissociated` (`5BG`), `unspoken_storm` (`5YR` + indigo), and `grounded` (`5GY` + terracotta), with full GPU `dispose()` verified leak-free in Playwright QA.
- Pure procedural Ultra WebAudio score & tactile foley (`src/audio/`): synthetic coastal convolution reverb, slapback delay, multi-harmonic felt piano, bowed glass, rain-on-glass droplets, distant foghorn — zero Stable Audio 3, zero TTS/spoken voiceover.
- `tests/narrative.test.ts` runs an automated zero-therapy-speak / anti-cliché audit across all centralized dialogue/prose strings and verifies `DIALOGUE_SCRIPT.md` stays synchronized with `src/narrative/`.
- Accessibility: dyslexia-friendly typography, high-contrast ink mode, reduced motion, and full keyboard + pointer controls.
- Placeholder documented in `games/quiet-hours/README.md` for the `zoto`-rendered intro MP4.
