# How this repo is put together

```
packages/core      seeded random numbers, noise, fixed timestep, Munsell colour system, content tables, typed events
packages/audio     turns play into music: seeded tracks, engine parts, tuned actions, a live looper, build and drop
packages/hosting   multi-host subdomain router, d20-game.json catalog schemas, HTTP Range streaming, WS hub dispatch, public build scanner
packages/fractal   continuous layered fractal zooms (TS + NaN-safe GLSL) and pooled deterministic procedural chunks
packages/campaign  pure multi-phase, multi-stage campaign and between-phase upgrade shop state
packages/testkit   reads a source tree's imports, so tests can check its layers and find loops
apps/landing       Munsell-styled d20.zoto.io studio showcase (catalog, video theater, screenshot lightbox, copyable prompts)
games/<slug>       one game each, complete in itself (with d20-game.json for landing showcase metadata)
templates/game     what `pnpm new-game` copies
api/ws.mjs         hosted entry point for the flagship's multiplayer hub
scripts/           build-all, multi-host server, runtime staging, public build scan, flagship runner, game generator
Dockerfile         hardened non-root multi-stage container serving d20.zoto.io and *.d20.zoto.io
docs/HOSTING.md    DNS, nested-subdomain TLS, nginx reverse proxy, and deployment guide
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

This makes `games/tide-runner` with a small playable game, `d20-game.json` showcase manifest, tests, a browser check and its own port. Fill in `design/game-brief.md` first, then replace the example content.

On the next `pnpm build && pnpm host` (or container rebuild), the multi-host server discovers `games/tide-runner` automatically, publishes its card on `https://d20.zoto.io`, and routes `https://tide-runner.d20.zoto.io` with zero nginx or server changes. See [docs/HOSTING.md](docs/HOSTING.md).

To ship it from the root flagship scripts, set `"flagship"` in `package.json` to its slug. If it has a multiplayer hub, `pnpm build` tells you what to change in `api/ws.mjs`.

## Add a dependency

Versions live once, in the `catalog` in `pnpm-workspace.yaml`. Add the latest version there and write `"catalog:"` in the workspace that needs it.

## Lint

Biome's recommended rules, lint only. The rules turned off in `biome.json` are style choices this code makes on purpose, or ones that misfire on it: `noFocusedTests` takes the canvas helper `fit()` for a skipped test, and `noApproximativeNumericConstant` would alter the noise gradients, and with them every island.
