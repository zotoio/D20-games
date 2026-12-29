# Subtask: Grey-Box 3D Stage, Adaptive Audio, HUD & Showcase

## Metadata
- **Subtask ID**: 02
- **Feature**: Beach Cows
- **Assigned Subagent**: generalPurpose
- **Dependencies**: 01
- **Created**: 20261228

## Objective
Implement the flat grey-box Three.js 3D view, basic adaptive soundtrack and scale-tuned musical SFX using `@demos/audio` + Tone.js, responsive keyboard controls + instant restart, accessible `textContent`-only HUD, `?qa=1` test hooks, and `d20-game.json` showcase page.

## Deliverables Checklist
- [ ] Grey-box 3D stage (`src/render/stage.ts`) rendering the beach zones, animated tide water strip, player farmer, 3 cows with floating hunger bars & defensive chase indicators, seaweed/hay/grass food items, swooping seagulls with ground shadows, and competing farmers with blocky shotguns & clear ground warning aim cones; full GPU `dispose()`
- [ ] Adaptive soundtrack & musical SFX (`src/audio/score.ts`, `src/audio/sound.ts`) built on `@demos/audio` (`musicSeed`, `LiveSession`, `MusicalActionBus`, `LoopVoice`, `DropRig`) + Tone.js with mute toggle (`M`) and headless-safe start/dispose
- [ ] Clean HUD (`src/ui/hud.ts`, `src/ui/style.css`) using `textContent` only, showing score, timer, herd status, player hearts, carried food, tide/warning callouts, controls hint, and win/lose restart card
- [ ] App loop, input bindings (`WASD`/Arrows, `Space` dash, `E` toss/feed, `R` restart, `M` mute, `P`/`Esc` pause), showcase page (`src/showcase/main.ts`, `d20-game.json`), and `?qa=1` test hooks (`src/qa/hooks.ts`)

## Definition of Done
- [ ] Game builds cleanly (`pnpm --filter beach-cows build`) producing `dist/index.html` and `dist/play/index.html`
- [ ] GPU resources are disposed cleanly on restart without leaking geometries
- [ ] No linter or typecheck errors in created files

## Implementation Notes
- Keep grey-box flat semantic colours clear and readable (floor, walls/dunes, reward, danger, cows, gulls, rival farmers).
- Do not add detailed textures, lighting polish, or postprocessing — defer to Stages 5–7 after Andrew's playtest.
- Never write `innerHTML` / `outerHTML`; use `textContent` only.

## Testing Strategy
Run `pnpm --filter beach-cows typecheck && pnpm --filter beach-cows build`.

## Execution Notes
Pending execution.
