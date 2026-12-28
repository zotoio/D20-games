# Helios Drift: where things go

Read the [repo's architecture](../../ARCHITECTURE.md) first. This page says how this game is put together and what to touch for each kind of change.

```
src/content   every ship, room, world, commodity, station, enemy, upgrade, encounter, key and setting, as data
src/world     planets, terrain, sites, orbits, routes, markets, scans and the walkable shape of a hull. No Three.js, no DOM
src/render    materials, sky, air, ground, effects, and models/ with one file per kind
src/audio     synthesised sounds, loops and score
src/game      the rules: game.ts runs systems/, which act on state.ts, ship.ts, crew.ts and place.ts. Three.js for vectors only
src/view      turns a running game into a picture and into sound. Reads the game and changes nothing in it
src/ui        HUD, charts, and screens/ with one file per page
src/app       start-up, frame loop, input, storage, which page is open
src/qa        hooks for scripts, loaded only in development or with ?qa=1
```

A file may import from its own folder and from lines above it. `render`, `audio` and `game` share a level and do not know each other. `view` is the only place where they meet, which is why the whole game can be played in a unit test (`tests/game.test.ts`).

## One frame

`App.frame` reads input, then hands time to `FixedLoop`, which calls `Game.update(1/60)` a clamped number of times. Each step runs every system once, in the order of `src/game/systems/index.ts`:

`clock` · `transit` · `boarding` · `rover` · `walking` · `flight` · `docking` · `veins` · `forage` · `mining` · `hold` · `scanner` · `enemies` · `fauna` · `combat` · `damage` · `life` · `encounters` · `lanes` · `trade` · `guide`

Then `View.frame` places the camera and draws, and `Hearing` sets the mix. A crossing changes how much ship time one step is worth (`clock.rate`). It never changes the step.

Systems call each other as `game.sys.<name>`. When they should not care who listens, they emit one of the events in `src/game/events.ts`. The view, the sound, the HUD and the save all hang off those events.

## Spaces

| Space | Origin | Used for |
| --- | --- | --- |
| Place | Core of the planet, or the ship at the start of a crossing, or the middle of the belt | Everything outside: `ship.pos`, `crew.pos` on foot, foes, rocks, stations |
| Ship | Main deck, x to starboard, y up, -z to the nose | Rooms, fixtures, `crew.pos` while aboard |
| System | The star, in gigametres | Orbits and routes only |

`ship.toLocal` and `ship.toWorld` go between the first two. A pilot walking the deck is simulated in ship space, so the hull can be doing anything at the time. Meshes sit in groups placed near the player, so their vertices stay small numbers even 60 km from a planet's core, and the depth buffer is logarithmic, so a cabin and a horizon can share a frame.

Planets are a cube projected onto a sphere, with a height function per biome (`src/world/terrain/`). The ground under a boot, the landing gear, a scan and the drawn mesh all ask the same function. There is no loading step between orbit and surface.

Interiors are boxes: rooms, doors, decks, rails and fixtures (`src/content/ships/`). `src/world/interior.ts` turns them into walls to push against and floors to stand on, `src/render/models/interior.ts` turns the same rows into panels, and the tests walk them.

## Recipes

After any of these, run `pnpm --filter helios-drift typecheck` and `test`. A forgotten registry line is a compile error that names it.

| To add | Write | Then |
| --- | --- | --- |
| **Commodity** | A row in `src/content/commodities.ts` | Name it in a biome's `deposits`, a station's `stocks` or a refining recipe |
| **Upgrade** | A row in `src/content/upgrades.ts` | Read its level where it matters, in `src/game/stats.ts`, and list it at a station |
| **Setting** | A row in `src/content/settings.ts` | Nothing. The default, the validation and the page follow. Read it as `settings.<id>` |
| **Key** | A row in `src/content/keys.ts` | `controls.take("<id>")` or `held`. The help page follows |
| **Station** | A row in `src/content/stations.ts` | Nothing. The kind decides the model and the market |
| **Ship** | `src/content/ships/<name>.ts` and an outer hull in `src/render/models/ships/<name>.ts` | A line in each folder's `index.ts`, and a station that sells it. `tests/interior.test.ts` then walks it from the seat to every room and down the ramp |
| **Fixture** | A row in `src/content/fixtures.ts` and a builder in `src/render/models/fixtures/` | A new `use` also needs a line in `uses` (`systems/boarding.ts`) |
| **World** | A row in `src/content/bodies.ts` | Nothing, if it uses an existing biome |
| **Biome** | A row file in `src/content/biomes/` and a height function in `src/world/terrain/` | A line in each `index.ts` |
| **Plant or ruin** | A builder in `src/render/models/scatter/index.ts` | A `scatter` row in a biome. If it is heavy, give it a lighter build and a distance in `LITE` in `src/view/world/growth.ts`. Optional `forage` on the row makes some instances edible |
| **Enemy** | A row in `src/content/enemies.ts` and a model in `src/render/models/enemies/` | A brain in `src/game/enemies/brains/` if none fits. Name it in a biome's `guards` or an encounter |
| **Animal** | A kind in `src/content/biomes/types.ts`, a row in `HUNTING` in `src/content/fauna.ts` and a model in `src/render/models/fauna.ts` (`buildFaunaSpecies(def, lite?)`) | Add it to a biome's `fauna`. `src/game/systems/fauna.ts` simulates it and `src/view/actors/fauna.ts` draws near/far LOD. Keep each build ≤ 30 000 triangles |
| **Forage** | A `forage` field on a biome `scatter` row | `src/game/systems/forage.ts` depletes and regrows (never when the suit is full); `src/world/forage.ts` aims; Growths draw ripe glow variants and skip depleted ids |
| **Encounter** | A row in `src/content/travel.ts` and a file in `src/game/encounters/` | A line in that folder's `index.ts` |
| **Page** | A file in `src/ui/screens/` | A line in `index.ts`. If a rule opens it, add its id to `ScreenId` in `events.ts` |
| **System** | A class in `src/game/systems/` | A line in `systems/index.ts`, placed where it should run |

## Things to keep in mind

- **Chance.** World generation draws from forks of the career's seed. Play draws from `game.rng`, itself forked from the seed and the time played. `Math.random` in `content`, `world` or `game` fails a test.
- **Names.** `world`, `game` and `view` may not mention a particular ship, world or station. If one row must behave differently, give the table a field.
- **Saves.** `state.ts` is a strict Zod schema and its inferred type is the state. Storage and files both go through `parseSave`, and a save that does not match is refused with the path that failed. Changing the shape means raising `VERSION` in `save.ts`.
- **Text.** Pages are built with `el()`, which only ever sets `textContent`. A ship's name out of an imported save cannot become markup.
- **Memory.** Whatever allocates on the GPU has a `dispose()`, and leaving a place calls it. `pnpm qa` leaves and resumes a career five times and compares counts.
- **Transparent order.** Sky shell 5, looming parent world 5.2, then clouds and effects. Bodies far off are drawn first, behind the air. See `src/render/sky.ts`.

## Checks

```bash
pnpm --filter helios-drift typecheck
pnpm --filter helios-drift test
pnpm --filter helios-drift build && pnpm --filter helios-drift qa
```

`qa` plays the production build in Chrome on its own port and writes `artifacts/evidence.json` and `artifacts/qa/`. It needs Playwright's Chromium (`pnpm --filter helios-drift exec playwright install chromium`) or `CHROME_PATH`. Open a dev build with `?qa=1&seed=1977` to use the same hooks from the console: `__GAME_TEST_HOOKS__.manual(true)`, then `step(seconds)`.

## The opening film

The film you see before the menu is a picture file and a score, both made from one cue sheet: `src/content/intro.ts`. It counts frames at 60 a second, with 28 to a beat, and holds the shots, the sections of the music and the moments the title, the eyes and the menu arrive.

- `src/media/intro.webm` is the film. Its picture ends in black at `CUES.black` and its sound carries on. The title card, the opening eyes and the menu after that are live, and follow the film's clock.
- `src/ui/film.ts` plays it, asks for a press where the browser will not start sound by itself, and skips. A film that fails to load goes straight to the menu. `App.watch` starts it, and `App.roll` moves the eyes each frame.
- `src/game/vista.ts` flies the ship behind the menu, and `src/content/title.ts` picks the world outside the window and where it sits.
- The film does not play with `?qa=1`, unless `&intro=1` is added, nor for people who ask for reduced motion.

To make it again, after `pnpm --filter helios-drift build`:

```bash
cd games/helios-drift
QA_GPU=1 node scripts/intro/film.mjs   # 38 shots from the running game, staged in shots.js. --sheet gives quick stills
node scripts/intro/assemble.mjs        # joins them, and lists every footstep and clank in scripts/intro/cues.json
node scripts/intro/score.mjs           # the soundtrack, synthesised from the cue sheet and that list
node scripts/intro/mux.mjs game        # src/media/intro.webm
QA_GPU=1 node scripts/intro/ending.mjs && node scripts/intro/mux.mjs watch   # an MP4 with the live ending, to share
```

Moving a shot in the cue sheet moves its music too. All of these need `ffmpeg` on the path or in `FFMPEG`.

## The trailer

```bash
pnpm --filter helios-drift build
QA_GPU=1 pnpm --filter helios-drift film     # one clip per ship, world and job, frame by frame, into artifacts/tmp/frames
pnpm --filter helios-drift cut               # edits them to the music, into artifacts/film
pnpm --filter helios-drift sync              # finds the cuts and the notes in the finished file and compares them
```

`scripts/music.mjs` works out the score at exactly 100 beats a minute, so a beat is 36 frames. `scripts/cut.mjs` holds the one table of cuts, counted in bars. It measures how fast each clip moves near a swap and speeds up both sides, never below true speed, until they match. `film horizon,cryo` films only the scenes named. All three need `ffmpeg` on the path or in `FFMPEG`.
