# How this repo is put together

```
packages/core      seeded random numbers, noise, fixed timestep, content tables, typed events
packages/audio     turns play into music: seeded tracks, engine parts, tuned actions, a live looper, build and drop
packages/fractal   continuous layered fractal zooms (TS + NaN-safe GLSL) and pooled deterministic procedural chunks
packages/campaign  pure multi-phase, multi-stage campaign and between-phase upgrade shop state
packages/testkit   reads a source tree's imports, so tests can check its layers and find loops
games/<slug>       one game each, complete in itself
templates/game     what `pnpm new-game` copies
api/ws.mjs         hosted entry point for the flagship's multiplayer hub
scripts/           flagship runner, game generator
origin.ci.ts       checks that run on every pull request
```

## Rules every game follows

**Layers.** Source folders form a stack, and a file may only import from its own folder or a lower one:

`content` → `world` → `render`, `audio`, `net` → `game` → `ui` → `app` → `qa`

Each game's `tests/architecture.test.ts` lists its stack and fails on an upward import, a loading cycle, or a folder with no place in the list.

**Content is data.** What exists and how strong it is lives in typed tables under `src/content`. Code reads a row's fields and never asks which row it has. If two rows need to behave differently, give the table a field that says how.

**Kinds are registries.** Anything that needs code per kind (a model, a body, an attack, a screen) is one file per kind plus one line in an `index.ts`. Those lists are typed `Record<Kind, …>`, so a missing entry is a compile error that names it.

**Systems own the rules.** A game is an ordered list of small systems. They reach each other as `game.sys.<name>`, and announce things on `game.bus` when they should not care who listens.

**Tests cover what types cannot.** Links written as text, such as a landmark id in a conversation, are checked by tests against a generated world.

## Add a game

```bash
pnpm new-game tide-runner "Tide Runner"
```

This makes `games/tide-runner` with a small playable game, tests, a browser check and its own port. Fill in `design/game-brief.md` first, then replace the example content.

To ship it from the root scripts, set `"flagship"` in `package.json` to its slug. If it has a multiplayer hub, `pnpm build` tells you what to change in `api/ws.mjs`.

## Add a dependency

Versions live once, in the `catalog` in `pnpm-workspace.yaml`. Add the latest version there and write `"catalog:"` in the workspace that needs it.

## Lint

Biome's recommended rules, lint only. The rules turned off in `biome.json` are style choices this code makes on purpose, or ones that misfire on it: `noFocusedTests` takes the canvas helper `fit()` for a skipped test, and `noApproximativeNumericConstant` would alter the noise gradients, and with them every island.
