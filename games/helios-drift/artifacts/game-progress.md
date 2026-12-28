# Helios Drift: progress

**Intent:** a complete first playable of every pillar in the brief, from strapping in to owning the largest ship.
**State:** the whole loop is playable: scan, land, walk out, mine, trade, cross, fight, upgrade, repeat. It has been played by scripts and not yet by people.

## Verified

- `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm audit` pass at the root, for both games.
- `pnpm --filter helios-drift qa` plays the production build in headless Chrome. Results are in `evidence.json`, frames in `qa/`.
- The first part of that run uses real keys and a real mouse. The rest steps the game's clock by hand and places the ship or pilot between scenes, as a software-rendered frame takes about a second.
- The rules are also played without a browser in `tests/game.test.ts`: land, walk out, mine, sell, cross, arrive, fight, lose the ship, save and load.
- `tests/interior.test.ts` walks all four ships from the seat to every room, every fixture and the ground.

## Visual scorecard

Scored by the author from the frames in `qa/` and `media/`, on D20's 0 to 3 scale. Average 2.2, lowest 2.

| Category | Score | Why |
| --- | --- | --- |
| Silhouette and readability | 2 | The four hulls and five enemies are distinct. Dark hulls get lost against space. |
| World and environment depth | 3 | Orbit to ground without a cut, eight different grounds, a gas giant over its moon |
| Lighting and shadows | 2 | One hard sun and practical lamps aboard. No bounced light in rooms. |
| Materials and surface response | 2 | Panels, bark, ice and rock hold up close. Plains repeat at mid distance. |
| Colour and composition | 3 | Each world keeps to its three hues and one accent. Signal colours carry. |
| Animation and motion | 2 | Procedural walkers, gear, ramps and tools, and a pilot who walks, runs and sits. No other crew. |
| VFX and impact feedback | 2 | Torches, beams, bursts, frost and shake. Explosions are small. |
| UI and HUD cohesion | 2 | One palette from console to page. Small type at 960 pixels wide. |
| Camera and framing | 2 | Cockpit frames keep clear of the crosshair. The chase view is plain. |
| Technical and performance health | 2 | No console errors, stable memory, 0.9 million triangles at most in the QA run. |

## Decisions

- Helios Drift wildlife is a survival loop (see `docs/HELIOS-HUNTING.md`). The game simulates every animal and the view draws it, with the same population at every graphics quality. Idle paces are graze, glide or wander; animals flee or attack by kind. Kills drop organic resources and provisions; provisions restore health and ship supplies from the manifest. Biome scatter can carry `forage` so edible plants gather with the cutter without killing; ripe plants glow softly, deplete and regrow in-session, and stay if the suit is full. Fauna Kit models use higher close-up detail with a lite LOD past ~52 m (under the 30k-triangle cap). The surface guide tip and pause Controls cover forage and `B` for pulse before mining. Ships and surface stations are safe. Wildlife and forage are transient and are not written to saves.
- Shared pilot and terrestrial-fauna contact shadows use `SharedContactShadow` retain/release. Module globals without teardown (PR #19) leaked GPU geometry/materials across view dispose; the last release frees the pair (`docs/PR19-FOLLOWUPS.md`).
- Planets are built at about 1:100. Distances between them are real, and so are transit times. A crossing runs at an hour a second, or twelve asleep.
- A crossing is solved once, at launch, as burn, coast, flip and burn to where the target will be. The three profiles differ only in how much of it is under thrust.
- Trouble in a lane is rolled at launch from the career's seed and the lane's risk, so reloading does not change it.
- A lost ship costs its cargo and a fee, never the ship or its upgrades.
- Stations are pages, not places. The ship is where you live.
- Interiors are data that the walls, the picture and the tests all read, so what looks like a door is a door.
- Nothing can be used through a wall: a fixture answers only from its own room.
- Plants, rocks and ruins are picked one by one each frame: what the camera sees, plus what can drop a shadow into the 60 metres round the player that have shadows. Far trees, ferns and spores use lighter builds. Together these took the heaviest frame in the QA run from 6.6 to 0.9 million triangles.
- The game opens with a film of itself. The shots are the game's own places, ships and machines, filmed frame by frame with a scripted camera. Some light, exposure and poses were staged for the camera.
- The picture stops at black. The title, the opening eyes and the menu are live, so waking up in the seat has no seam and the film works at any window size.
- The music and the cuts come from one table, at 128.6 beats a minute, quickening to 180 for the run aboard. All 37 cuts in the finished file were measured to be on their frame.
- Browsers refuse sound before a press, so the film asks for one rather than play silent.
- The menu looks out on Cinder because its lava still shows on the night side.
- Firing gives a short local accent and never lights the view. A playtester was blinded by it: on cards where `pow()` of a negative number is NaN, one edge pixel of a bolt became a white screen through bloom. The shaders are guarded, bloom ignores broken pixels, glows dim as they fill the view, and QA fires every kind of gun with shaders made that strict. The later visual upgrade brought unguarded powers back, one of them in the sky that reflections come from, so on such cards every lit surface went black. The shader test now rejects any base that is not clamped.
- A world with moons is drawn in front of their sky and behind their clouds. Everything else in space is hidden by daylight.

## Known limits

- The only real GPU measured is an RTX 4090. At 1080p, high detail, it runs from 651 frames a second in the jungle to 1,448 in orbit without a frame limit. Laptops and older cards are unmeasured. Resolution drops automatically when frames run long.
- The film's track was mixed by measuring levels and spectra. Nobody had listened to it when this was written.
- The film is 25 MB and streams as it plays.
- Prices, fuel, combat and hazards were balanced by scripts and arithmetic, and need human play.
- Keys cannot be changed yet. There is no gamepad or touch control.
- Pages fit a phone, but playing needs a keyboard and mouse.
- The root `build` ships only the flagship, so this game is not on a hosted build yet.

## Next

- Playtest the first hour and tune prices and the fight with two raiders.
- Profile on a laptop with integrated graphics and set the three detail levels from that.
- Rebindable keys, on the pattern Isle of Aegis uses.
