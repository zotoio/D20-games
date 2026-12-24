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
| Animation and motion | 2 | Procedural walkers, gear, ramps and tools. No visible hands or crew. |
| VFX and impact feedback | 2 | Torches, beams, bursts, frost and shake. Explosions are small. |
| UI and HUD cohesion | 2 | One palette from console to page. Small type at 960 pixels wide. |
| Camera and framing | 2 | Cockpit frames keep clear of the crosshair. The chase view is plain. |
| Technical and performance health | 2 | No console errors, stable memory, 0.9 million triangles at most in the QA run. |

## Decisions

- Planets are built at about 1:100. Distances between them are real, and so are transit times. A crossing runs at an hour a second, or twelve asleep.
- A crossing is solved once, at launch, as burn, coast, flip and burn to where the target will be. The three profiles differ only in how much of it is under thrust.
- Trouble in a lane is rolled at launch from the career's seed and the lane's risk, so reloading does not change it.
- A lost ship costs its cargo and a fee, never the ship or its upgrades.
- Stations are pages, not places. The ship is where you live.
- Interiors are data that the walls, the picture and the tests all read, so what looks like a door is a door.
- Nothing can be used through a wall: a fixture answers only from its own room.
- Plants, rocks and ruins are picked one by one each frame: what the camera sees, plus what can drop a shadow into the 60 metres round the player that have shadows. Far trees, ferns and spores use lighter builds. Together these took the heaviest frame in the QA run from 6.6 to 0.9 million triangles.
- A world with moons is drawn in front of their sky and behind their clouds. Everything else in space is hidden by daylight.

## Known limits

- Frame rate on a real GPU is unmeasured. All QA ran on a software renderer. Resolution drops automatically when frames run long.
- Prices, fuel, combat and hazards were balanced by scripts and arithmetic, and need human play.
- Keys cannot be changed yet. There is no gamepad or touch control.
- Pages fit a phone, but playing needs a keyboard and mouse.
- The root `build` ships only the flagship, so this game is not on a hosted build yet.

## Next

- Playtest the first hour and tune prices and the fight with two raiders.
- Profile on real hardware and set the three detail levels from that.
- Rebindable keys, on the pattern Isle of Aegis uses.
