# How Prism Overdrive is put together

The [repo's page](../../ARCHITECTURE.md) has the rules every game follows. This one covers what is particular to this game.

## Layers

`content` → `world` → `render`, `audio`, `game` → `view` → `ui` → `app` → `qa`

| Folder | Holds |
| --- | --- |
| `content` | Tables: circuits, craft, rivals, effects and comfort, tuning, keys, palettes. No Three.js, no DOM |
| `world` | Everything that follows from a seed: road, clearance, ground, architecture, plants. No Three.js, no DOM |
| `game` | The rules of a race. Runs without a picture or sound, which is how tests and bots use it |
| `render` | Materials, meshes and the lens. Knows about worlds, and nothing about races |
| `audio` | The score, the band with the engine in it, the noises, and the listener that turns sound into numbers |
| `view` | Joins the three: reads a race and tells the picture and the sound. Never changes the race |
| `ui`, `app` | Pages and HUD, and the thing that owns them all, with input, camera steering and storage |

`tests/architecture.test.ts` fails on an upward import, a loop, `Math.random` in world code, or a test for a particular id.

## The chart and procedural rifts

The rules never see a bend. A place on the road is `s` metres along, `x` metres right of the middle and `y` metres above the deck, and Rapier's world is laid out in those terms: a straight flat deck with gravity pointing at it. `Surface` is the shared interface implemented by both `Track` (the base circuit) and `Course` (the circuit with an optional procedural rift overlay). `Track.place` / `Course.place` bends a point back into world space for the picture. So a corkscrew, rift twist, or closed tube is as steady as a straight.

`Track.pace` says how much shorter the inside of a bend is, and `Track.bend` how fast the road turns under a craft.

When a rift opens (`game/systems/rifting.ts`), `Course` (`world/course.ts`) generates pooled `Stretch` segments ahead of the player via `@demos/fractal`'s `Chunks<T>`, blending curvature-bounded quintic offsets, rolls, strewn gates/pads/crystals/pillars and active portal physics laws (`tube`, `flight`, `well`, `mirror`), then lands smoothly back on the circuit. On the GPU, `render/kit.ts` tags base circuit materials `TORN` and `RiftRoad` materials `WOVEN` so both render cleanly on opposite sides of a jagged screen-space tear (`uTear` / `tearEdge`) while `Sky` renders `@demos/fractal`'s NaN-safe `FRACTAL_GLSL` zoom inside the aperture. `RiftRoad` reuses a fixed ring buffer of vertices and capped instanced meshes; `Arms` (`render/arms.ts`) renders pooled kinetic bolts, wrath darts, psychic missiles and shader-driven themed portals.

## Combat, kaleidoscope split, and Tour

- **Kaleidoscope split (`game/systems/splitting.ts`).** Triggers deep in a rift or on a drop, computing up to `SPLIT.most` (6) beat-stepped mirrored echo poses. `View` renders them with `CraftModel.makeEcho()`, sharing geometry and materials (zero extra GPU allocations, no extra engine audio voices — `choir` gently lifts the existing engine part's upper harmonic layer).
- **Psychic offence vs kinetic defence (`psyche.ts`, `fates.ts`, `wrathing.ts`, `gunning.ts`).** `Psyche` targets calm rivals for Mind push (`Q`, hurling them into cliffs or off-track via `Fates`) and Portal missiles (`E`, opening a themed portal the player can steer through to trigger a mechanical law shift). Wronged rivals may return enraged (`Wrathing`), telegraphing their attack before firing darts; psychic powers fizzle against angry rivals so defense requires kinetic fire (`F`, `Gunning`) or a boosted ram.
- **Multi-phase Tour & Shop (`content/tour.ts`, `content/shop.ts`, `game/systems/scoring.ts`).** Built on `@demos/campaign` and persisted through a strict Zod schema in `app/storage.ts`. Winning a non-final stage calls `Race.advance()` (`Course.shift`) seamlessly mid-race without stopping music or reloading; clearing the final stage opens the between-phase Shop (`ui/panels.ts`).

## The clearance

`Clearance` is a tube along every lane, 15 m high and banked with the road. Anything built beside the road asks it first. Architecture is solved on a ring of cells by wave function collapse, where cells inside the tube allow only empty tiles and arches that cross above it. `tests/world.test.ts` measures every building and plant on several seeds.

## The player in the band

[`@demos/audio`](../../packages/audio/README.md) has the rules for music that answers to play. `content/tune.ts` turns a circuit and a seed into a track, and `content/acts.ts` says which notes each event takes.

- **The loop is a rule of the race.** `game/systems/looping.ts` owns the `LiveSession`, scores the loop and fills the gauge. It counts its own beats, so bots, tests and a muted race score the same. When music is playing, `hear` keeps the two in step.
- **The engine is a part in the score.** `Score.at` writes its note next to the bass, and `Music` plays it on the sequencer's clock, through the acid line's bus, echo and hall. There is no engine sound outside that. A note that would come late is left out, so it is never heard off the beat.
- **Events are short sounds in tune.** `audio/foley.ts` plays them once each, and holds nothing that runs on.

## From sound to light

`Audio.update` returns a `Beat`: a pulse, bass, mid, high and 16 bands, all 0 to 1. `View.soften` holds it to the comfort preset, and `Stage` writes it to uniforms that every material shares. With no sound, the same `Beat` is worked out from the score and the clock. The one thing that shows the music unheld is the small meter in the corner of the HUD.

## Who owns graphics memory

Each part of the picture has a `Bin` that keeps what it allocates and empties it in `dispose`. `Scenery` belongs to the app and outlives a race, so starting again is quick. The old world is let go only after the new one has been drawn once.

## Add something

| To add | Do this |
| --- | --- |
| A circuit | A row in `content/circuits.ts`. A new kind of land also needs a height map in `world/ground.ts` |
| A dimension, portal or law | A row in `content/dimensions.ts` (`DIMENSIONS`, `PORTALS`, `LAWS`) |
| A shop upgrade | A row in `content/shop.ts` (`SHOP`), with its `perk`, `each`, `group` and `prices` |
| A craft | A row in `content/crafts.ts`: handling, hull slices, pods, fins, thrusters. The model is built from it |
| A rival | A row in `content/rivals.ts` |
| An effect slider | A row in `content/effects.ts`, with a start and a ceiling for each preset. The drawer, the validation and the limits follow. Read it as `levels.<id>` |
| A tile of architecture | A tile with six sockets in `world/architecture.ts`, and a model in `render/buildings.ts` |
| A rule | A system in `game/systems`, and a line in its `index.ts` |
| A sound | A row in `content/acts.ts` for its notes, one in `audio/foley.ts` for what it is made of, and a line in `view/hearing.ts` for when it plays |

## Checking it

`window.__GAME_TEST_HOOKS__` is there in development or with `?qa=1`. `manual(true)` takes the clock, `step(seconds, draw)` runs it, `enter(circuit, seed, craft)` changes world, `race(true)` lets the computer drive, and `look()` measures the picture.
