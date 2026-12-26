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
| `audio` | The score, the band, the noises, and the listener that turns sound into numbers |
| `view` | Joins the three: reads a race and tells the picture and the sound. Never changes the race |
| `ui`, `app` | Pages and HUD, and the thing that owns them all, with input, camera steering and storage |

`tests/architecture.test.ts` fails on an upward import, a loop, `Math.random` in world code, or a test for a particular id.

## The chart

The rules never see a bend. A place on the road is `s` metres along, `x` metres right of the middle and `y` metres above the deck, and Rapier's world is laid out in those terms: a straight flat deck with gravity pointing at it. `Track.place` bends a point back into the world for the picture. So a corkscrew is as steady as a straight, and a craft cannot fall off the outside of a loop.

`Track.pace` says how much shorter the inside of a bend is, and `Track.bend` how fast the road turns under a craft.

## The clearance

`Clearance` is a tube along every lane, 15 m high and banked with the road. Anything built beside the road asks it first. Architecture is solved on a ring of cells by wave function collapse, where cells inside the tube allow only empty tiles and arches that cross above it. `tests/world.test.ts` measures every building and plant on several seeds.

## From sound to light

`Audio.update` returns a `Beat`: a pulse, bass, mid, high and 16 bands, all 0 to 1. `View.soften` holds it to the comfort preset, and `Stage` writes it to uniforms that every material shares. With no sound, the same `Beat` is worked out from the score and the clock. The one thing that shows the music unheld is the small meter in the corner of the HUD.

## Who owns graphics memory

Each part of the picture has a `Bin` that keeps what it allocates and empties it in `dispose`. `Scenery` belongs to the app and outlives a race, so starting again is quick. The old world is let go only after the new one has been drawn once.

## Add something

| To add | Do this |
| --- | --- |
| A circuit | A row in `content/circuits.ts`. A new kind of land also needs a height map in `world/ground.ts` |
| A craft | A row in `content/crafts.ts`: handling, hull slices, pods, fins, thrusters. The model is built from it |
| A rival | A row in `content/rivals.ts` |
| An effect slider | A row in `content/effects.ts`, with a start and a ceiling for each preset. The drawer, the validation and the limits follow. Read it as `levels.<id>` |
| A tile of architecture | A tile with six sockets in `world/architecture.ts`, and a model in `render/buildings.ts` |
| A rule | A system in `game/systems`, and a line in its `index.ts` |
| A sound | A row in `audio/foley.ts`, and a line in `view/hearing.ts` for when it plays |

## Checking it

`window.__GAME_TEST_HOOKS__` is there in development or with `?qa=1`. `manual(true)` takes the clock, `step(seconds, draw)` runs it, `enter(circuit, seed, craft)` changes world, `race(true)` lets the computer drive, and `look()` measures the picture.
