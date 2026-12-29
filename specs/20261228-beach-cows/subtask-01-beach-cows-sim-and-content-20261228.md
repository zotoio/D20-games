# Subtask: Beach Cows Simulation, Content Tables & Bot Balance

## Metadata
- **Subtask ID**: 01
- **Feature**: Beach Cows
- **Assigned Subagent**: generalPurpose
- **Dependencies**: None
- **Created**: 20261228

## Objective
Scaffold `games/beach-cows` in the monorepo and implement the pure, Three.js-free, DOM-free data tables, seeded beach layout, fixed-step `1/60 s` simulation (3 cows, tide, seaweed/hay/grass, food-stealing seagulls, defensive cow chases, competing farmers with telegraphed non-graphic shotguns, win/lose/score), and deterministic 40-seed bot harness (`idle`, `careful`, `greedy`).

## Deliverables Checklist
- [ ] Workspace package scaffold at `games/beach-cows` (`package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `play/index.html`, `public/icon.svg`) wired on loopback ports `5206`/`5207`
- [ ] Data-driven content tables under `src/content/` (`rules.ts`, `foods.ts`, `cows.ts`, `rivals.ts`, `audio.ts`) with zero Three.js/DOM imports and strict Zod schema for any persisted settings/high-score storage
- [ ] Seeded beach world generator (`src/world/beach.ts`) using `SeededRng` with real-metre zones (dunes/grass, dry sand, wet tide zone, shallow water)
- [ ] Fixed-step `1/60 s` simulation (`src/game/sim.ts`, `src/game/events.ts`, `src/game/bots.ts`) implementing cows, hunger/wandering off, food pickup/feeding, tide washing away shoreline food, seagulls stealing food, defensive cows chasing seagulls, competing farmers collecting/feeding and telegraphing stylized non-graphic shotgun knockback blasts, win/lose, and score
- [ ] Deterministic 40-seed D20 bot harness (`scripts/bots.mjs`) passing `run_bots.mjs` gates (`deterministic`, `no-endless-runs`, `idle-loses`, `careful-wins`, `risk-pays-sometimes`, `risk-costs-sometimes`)

## Definition of Done
- [ ] Code implemented cleanly with strip-only compatible TypeScript (`.ts` imports, no enums or parameter properties)
- [ ] Targeted simulation and bot checks pass deterministically across 40 seeds
- [ ] No linter or typecheck errors in created files

## Implementation Notes
- Keep `src/content`, `src/world`, and `src/game` free of Three.js and DOM imports.
- Never use `Math.random()` in `content`, `world`, or `game` simulation code; draw from `SeededRng`.
- Never branch on a particular content id string in game code; read row fields from tables.

## Testing Strategy
Run `node ~/.cursor/plugins/local/open-game-studio/skills/greybox-and-feel/scripts/run_bots.mjs games/beach-cows/src/game/sim-bots.ts --seeds 40` and targeted vitest tests.

## Execution Notes
Pending execution.
