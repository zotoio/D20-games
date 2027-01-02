# Isle of Aegis: where things go

Read the [repo's architecture](../../ARCHITECTURE.md) first. This page says what to touch for each kind of change.

```
src/content   every weapon, machine, creature, vehicle, region, setting and line of dialogue, as data
src/world     island generation, weather, breeding, collision. No Three.js, no DOM
src/render    terrain, sky, foliage, effects, and models/ and creatures/ with one file per kind
src/audio     synthesised sound and score
src/net       WebSocket client
src/game      game.ts builds a run, systems/ holds the rules, the other folders hold what they act on
src/ui        HUD, map, and screens/ with one file per screen
src/app       start-up, frame loop, screen router
src/qa        hooks for scripts, loaded only in development or with ?qa=1
server/       WebSocket hub and message schemas. Imports nothing from src/
```

## One frame

`App.frame` calls `Game`, which runs each system's phases in the order of `src/game/systems/index.ts`:

1. `input`, once per frame.
2. For each fixed 1/60 s step: `targets`, `tick`, `settle`, `survey` (four times a second), `late`.
3. `animate` and `frame`, once per frame.

`src/game/system.ts` describes every phase. The comment in `systems/index.ts` says which orders matter.

## Recipes

After any of these, run `pnpm typecheck && pnpm test`. A forgotten step is reported by name.

| To add | Write | Then |
| --- | --- | --- |
| **Species** | A row in `src/content/species/<region>.ts` | Nothing. Variants, field guide, sounds and spawning follow |
| **Body plan** | `src/render/creatures/plans/<plan>.ts`, and the name in `Plan` (`content/species/types.ts`) | A line in `plans/index.ts` and in `GLOSS` (`creatures/index.ts`). Check its gait in `src/game/wildlife` |
| **Weather** | A row in `src/content/weather.ts` | A line in `LOOKS`, in the same file, saying when to call the sky that. The forecast and the settings page follow. Seeds then get different weather |
| **Setting** | A row in the matching file in `src/content/settings/` | Read it in a system's `configure`, or as `game.settings.<id>` |
| **Weapon** | A row in `src/content/weapons.ts` and a model in `src/render/models/weapons/` | A line in that folder's `index.ts`, ammunition and a place to find it in `content/crates.ts`, `content/caches.ts` or a conversation, and a limit in `server/protocol.mjs` |
| **Machine** | A row at the end of `src/content/enemies.ts` and a model in `src/render/models/enemies/` | A line in that folder's `index.ts`, and a squad (`PURSUIT`, `NEXUS_WAVES`) or a garrison in `src/world/places/` |
| **Machine attack or chassis** | A class in `src/game/enemies/attacks/` or `chassis/` | Its type in `content/enemies.ts` and a line in the folder's `index.ts` |
| **Vehicle** | A row in `src/content/vehicles.ts` and a model in `src/render/models/vehicles/` | A line in that folder's `index.ts`, and a parking spot in `src/world/places/` |
| **Item** | A row in `src/content/items.ts` | What it does, in `USES` (`src/game/systems/pack.ts`) |
| **Person** | `src/content/story/people/<name>.ts` and a line in `story/index.ts` | A spot in `src/world/places/` with the same id |
| **Place** | A function in `src/world/places/<name>.ts` | A line in `places/index.ts`, just before `scatter`, drawing from `rng.fork("<name>")` so existing islands keep their layout |
| **System** | A class in `src/game/systems/<name>.ts` | A line in `systems/index.ts`. It is then `game.sys.<name>` |
| **Screen** | A function in `src/ui/screens/<name>.ts` | A line in `screens/index.ts`. Open it with `app.open("<name>")`, or give it a `key` |

**A region** is the one addition that is more than a list entry. Start with rows in `content/biomes.ts` and `content/species/`, and the compiler lists the rest. The terrain that belongs to it is drawn in `src/world/worldgen.ts` and coloured in `src/render/terrain.ts`.

## The trailer

```bash
pnpm --filter aegis-island build
QA_GPU=1 pnpm --filter aegis-island film     # films every shot and joins them into videos/gameplay-trailer.mp4
```

`scripts/film.mjs` holds the shots. It steps the game a sixtieth of a second at a time and plays it through its own controls. `scripts/cut.mjs` joins the shots and records the sound the game asked for. From this folder, `node scripts/film.mjs caves,city` takes only the shots named again, and `FILM_DRAFT=1` makes a small, rough version without a graphics card. Joining needs `ffmpeg` on the path or in `FFMPEG`.

The TreeGen media pass uses the same clock and adaptive audio path: `QA_GPU=1 node scripts/film-intro.mjs` writes `videos/intro.mp4`, and `QA_GPU=1 node scripts/film-demo.mjs` writes `videos/gameplay-demo.mp4`.

## Things to keep in mind

- **Saves.** Ammunition, upgrades and items missing from an older save start fresh, so adding rows is safe. Renaming or removing an id breaks saves that hold it.
- **Multiplayer.** Machine kinds and states travel as an index, so new ones go at the end of their list. Raise `PROTOCOL` in `server/protocol.mjs` when old and new clients can no longer play together.
- **The server's copies.** The hub runs without the game's source, so it keeps its own relay list and weapon limits. `tests/contract.test.ts` checks them against the content tables.
- **Seeds.** World code draws from one stream in order. An extra draw in the middle moves everything after it. Fork a stream for new things.
