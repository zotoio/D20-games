# Prism Overdrive: progress

**Intent:** a complete, showy first version of everything in the brief, from the first page to the results.
**State:** the whole loop is playable on three circuits and any seed. It has been played by scripts and bots, and not yet by people.

## Stops that were not held

The plugin asks for a person's yes at four points. This was built in one go, so none of them has been confirmed.

| Stop | State |
| --- | --- |
| Grey box, shown to the user | **Not confirmed** |
| Fun check: three rounds, and a wish for a fourth | **Not done.** Only a person can pass it |
| Feel, shown to the user | **Not confirmed** |
| Lighting on boxes, shown to the user | **Not confirmed** |

The order of work was kept: rules, physics, rivals and bots came first and ran without a picture. There is no `?grey` view.

## Verified

- `pnpm check` and `pnpm audit` pass at the root.
- `pnpm --filter prism-overdrive qa` plays the build in headless Chrome. Results are in `evidence.json`, frames in `qa/`. The first part uses real keys and clicks. After that the clock is stepped by hand and the computer drives, as a software-rendered frame takes about a second.
- Every circuit was looked at in every comfort preset, in a drift and in Overdrive: never black, never white.
- `pnpm --filter prism-overdrive bots 40`, 120 worlds. Standing still never finishes, careful always does, and drifting is always quicker:

| Circuit | Careful | Greedy | Greedy's place, on average | Greedy's wins |
| --- | --- | --- | --- | --- |
| Chromatic Canyon | 101 s | 90 s | 2.4 of 7 | 9 of 40 |
| Liquid Mirage | 108 s | 96 s | 2.5 of 7 | 6 of 40 |
| Astral Mobius | 132 s | 116 s | 2.4 of 7 | 7 of 40 |

- Hand steering was run with photographs of a hand played as a camera: upright, and tilted each way. QA runs it with a test card, and without a camera.

## Visual scorecard

Scored by the author from the frames in `qa/` and `media/`, on D20's 0 to 3 scale. Average 2.4, lowest 2.

| Category | Score | Why |
| --- | --- | --- |
| Silhouette and readability | 2 | Four hulls that cannot be mixed up. In a pack, in Overdrive, exhaust hides the craft for moments |
| World and environment depth | 3 | Three worlds that share no ground, sky or skyline |
| Lighting and shadows | 2 | Sky, sun and reflections agree. There are no shadow maps |
| Materials and surface response | 3 | Oil film, lacquer and cut glass that turn with the zones |
| Colour and composition | 3 | Planned harmonies that change key each lap, over a dark road |
| Animation and motion | 2 | Everything moves to the beat. Craft have no moving parts |
| VFX and impact feedback | 3 | Trails, shockwaves, shards and lens agree on what happened. No hitstop |
| UI and HUD cohesion | 2 | One voice from name to gauge. Small on a large screen |
| Camera and framing | 2 | The centre is kept clear. The cinematic view gets crowded in a pack |
| Technical and performance health | 2 | Clean console and steady memory. Real graphics cards are unmeasured |

## Decisions

- The rules and the physics live in the road's own coordinates, where every bend and loop is a straight.
- The race can only be lost by coming in behind. Walls, bad landings and slow hits cost speed.
- The lens fades to nothing round the point the road runs to, in every preset. QA compares pixels.
- Comfort presets are ceilings, not only starting values, and saved settings are held under them too.
- The analyser listens before the volume knob, so the world dances with the sound off.
- The best lap keeps its path and comes back as a ghost. A lap the computer drove is never kept.
- Hand steering is not remembered between visits, so the camera light never comes on by itself.
- `postprocessing` does not accept Three.js 0.188 yet, so this game asks for 0.187 through its own catalog. The other games are untouched.

## Known limits

- No real graphics card has been measured. Resolution and smoothing drop by themselves when frames run long.
- The frames QA samples on each circuit peak at 253 draw calls and 680,000 triangles. Busier stretches of Astral and Canyon came to about 300 and a million in earlier measurements, near D20's desktop limits. Phones are out of scope.
- The first download is about 2 MB compressed, mostly physics and Three.js. Trees add a 4 MB file on first use, and hand steering about 20 MB if turned on.
- Nobody has listened to the music. It was checked by its score, its spectrum and its levels.
- Handling, rivals and music levels were set by arithmetic and bots, and need human play.
- Hand steering needs trying with a real hand for a full race.
- Keys cannot be changed.
- The root `build` ships only the flagship, so this game is not on a hosted build yet.

## Next

- Three rounds by a person, and one question: did you want a fourth?
- Profile on a laptop with integrated graphics.
- Rebindable keys, on the pattern Isle of Aegis uses.
