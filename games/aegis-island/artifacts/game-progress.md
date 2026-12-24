# Isle of Aegis: progress

**Intent:** a complete first playable of the flagship, publishable from the repo root.
**State:** all systems in the brief are playable from landing to the ending.

## Verified

- `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
- `pnpm qa` plays the production build in Chrome. Results are in `evidence.json`, frames in `qa/`.
- Scripted drives: the rover and the skiff each lap the ring road, and both climb from the Slag Gate to the nexus.
- Ten simulated minutes of skirmish with eight Chaos Bots, without an error.
- The ending: with the outer relays severed by script, the nexus breach, the full hold and the victory screen. Combat and hold tests ran with the player invulnerable, so difficulty still needs human playtesting.

## Visual scorecard

Scored by the author from the frames in `qa/` and `media/`, on D20's 0 to 3 scale. Average 2.4, lowest 2.

| Category | Score | Why |
| --- | --- | --- |
| Silhouette and readability | 3 | Relays, crater and Citadel read across the island. Eyes and lamps mark machines. |
| World and environment depth | 3 | Four regions plus caves, with roads, sea and horizon |
| Lighting and shadows | 3 | Moving sun, image-based light, night, lit interiors |
| Materials and surface response | 2 | Good up close. Large rock faces repeat at mid distance. |
| Colour and composition | 3 | The red and teal code holds everywhere |
| Animation and motion | 2 | Procedural gaits and recoil. People gesture little. |
| VFX and impact feedback | 2 | Layered bursts, tracers, decals and shake. No hitstop. |
| UI and HUD cohesion | 2 | Clean at desktop sizes. Tight below 640 px wide. |
| Camera and framing | 2 | Damped chase and cockpit views. No portrait layout. |
| Technical and performance health | 2 | No console errors and stable memory. Real GPU timing is untested. |

## Decisions

- Time of day starts in the morning. A day lasts 15 minutes and a night 5.5. Online, the clock comes from wall time so everyone sees the same sky.
- The first player in a room picks the seed and rules, and the longest-connected player runs the bots.
- Each client simulates the garrisons it woke and mirrors the rest.
- First visits on a software renderer start on Low.
- Changing graphics quality rebuilds the island in place and keeps the run.

## Known limits

- Frame rate on a real GPU is unmeasured. All QA ran on a software renderer. Resolution drops automatically when frames run long.
- High draws up to 5 million triangles in the rainforest. Medium is the default.
- Clients report their own hits. The hub caps damage, rate and range, but does not replay shots.
- Rooms live in one process. See the README.
- AEGIS says the district lights go out when the Citadel relay falls, but the tower and windows stay lit.

## Next

- Profile on real hardware and tune the Medium and High budgets.
- Touch and gamepad controls.
