# Working in this repo

A pnpm workspace of browser games following [zotoio/D20](https://github.com/zotoio/D20). [ARCHITECTURE.md](ARCHITECTURE.md) explains the layout and layers, and `games/aegis-island/ARCHITECTURE.md` has a recipe for each kind of addition. Read a game's `design/game-brief.md` before changing how it plays, and `artifacts/game-progress.md` for decisions already made.

## Rules

- Use pnpm, never npm. Add dependencies to the catalog in `pnpm-workspace.yaml` at their latest version and run `pnpm audit`.
- Imports only point down the layers. New content is a table row and, when it needs code, one file and one line in an `index.ts`. Do not test for a particular id in game code: add a field to the table.
- Dev and preview servers bind to `127.0.0.1`.
- No secrets in files, flags or client bundles.
- Simulation runs at a fixed 1/60 s step. World and loot code draws from `SeededRng`, never `Math.random`. Combat scatter and spawn picks may use `Math.random`.
- `src/content` and `src/world` stay free of Three.js and the DOM so they can be unit tested.
- Anything read from storage, a file or the network goes through a strict Zod schema first.
- Player names and other remote text reach the page through `textContent` only.
- Whatever allocates GPU memory has a `dispose()`. `pnpm qa` compares memory across restarts.
- Test hooks load only in development or with `?qa=1`.
- TypeScript is strip-only compatible: no parameter properties or enums, and imports carry `.ts`.

## Before you push

```bash
pnpm check && pnpm qa    # check = lint, typecheck, test, build
```

`window.__GAME_TEST_HOOKS__` (see `games/aegis-island/src/qa/hooks.ts`) drives the game from a script. Call `manual(true)`, then `step(seconds)`. A software-rendered frame takes about a second, so pass `false` as the second argument when you do not need the picture.
