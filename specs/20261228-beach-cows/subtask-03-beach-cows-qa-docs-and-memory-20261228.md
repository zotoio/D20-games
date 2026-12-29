# Subtask: Tests, Browser QA, Documentation & CRUX Memory

## Metadata
- **Subtask ID**: 03
- **Feature**: Beach Cows
- **Assigned Subagent**: generalPurpose
- **Dependencies**: 02
- **Created**: 20261228

## Objective
Add unit/architecture/safety tests, run Playwright browser QA verifying the core loop and capturing gameplay screenshots, write `games/beach-cows/README.md`, `design/game-brief.md`, and `artifacts/game-progress.md`, and save + index a public-safe CRUX memory.

## Deliverables Checklist
- [ ] Architecture, safety, simulation, and audio unit tests (`tests/architecture.test.ts`, `tests/game.test.ts`, `tests/audio.test.ts`)
- [ ] Browser QA script (`scripts/qa.mjs`) verifying rendering, movement, feeding, tide/gull/rival farmer activity, win/lose end state, clean restart without GPU memory leaks, clean console, and gameplay screenshot capture
- [ ] `games/beach-cows/README.md` with Andrew's verbatim initial prompt lines, competing-farmers update, run instructions, controls, grey-box scope, and explicit note that detailed art/lighting and the `zoto`-rendered MP4 intro video will be added after playtest
- [ ] `games/beach-cows/design/game-brief.md` and `games/beach-cows/artifacts/game-progress.md` recording Stage 2 completion and pending Stage 3–8 items
- [ ] Public-safe CRUX memory under `memories/` with `.crux/memory-index.yml` rebuilt and verified by `pnpm check:plugins`

## Definition of Done
- [ ] `pnpm check` (lint, typecheck, test, build, scan:public) passes with zero findings
- [ ] `pnpm --filter beach-cows qa` and `pnpm --filter beach-cows bots` pass cleanly
- [ ] `pnpm check:plugins --require-installed` passes with zero memory drift or vendored duplicates

## Implementation Notes
- Save a gameplay screenshot to `games/beach-cows/artifacts/qa/gameplay.png` (and copy to `/opt/cursor/artifacts/beach-cows-greybox.png` for the PR body).
- Keep all docs and memories strictly public-safe (zero secrets or private machine paths).

## Testing Strategy
Run `pnpm --filter beach-cows test`, `pnpm --filter beach-cows qa`, `pnpm check`, and `pnpm check:plugins --require-installed`.

## Execution Notes
Pending execution.
